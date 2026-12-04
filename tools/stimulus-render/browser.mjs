/*
 * Launches a local Chromium (or chrome-headless-shell) with the DevTools
 * protocol on a private port and measures a page at a given viewport.
 *
 * No dependencies: Node's global WebSocket speaks CDP. The binary is found in
 * this order — QT_CHROME, CHROME, a `chrome-headless-shell`/`chrome`/
 * `chromium` on PATH, then the common Playwright and Puppeteer cache folders.
 * `QT_CHROME_LIBS` prepends a folder to LD_LIBRARY_PATH, which is how a
 * downloaded browser runs on a machine without the matching system packages.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CANDIDATES = [
  process.env.QT_CHROME,
  process.env.CHROME,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/opt/google/chrome/chrome",
  "/tmp/chromium",
];

function findIn(dir, depth) {
  if (!dir || depth < 0 || !fs.existsSync(dir)) return null;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && /^(chrome-headless-shell|chrome|chromium)$/.test(entry.name)) return full;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findIn(path.join(dir, entry.name), depth - 1);
    if (found) return found;
  }
  return null;
}

export function chromePath() {
  for (const candidate of CANDIDATES) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  for (const dir of [
    path.join(os.homedir(), ".cache/ms-playwright"),
    path.join(os.homedir(), ".cache/puppeteer"),
    "/tmp/chrome",
  ]) {
    const found = findIn(dir, 6);
    if (found) return found;
  }
  return null;
}

/** Rejects when `promise` has not settled within `ms`, so a stalled browser fails instead of hanging. */
function withDeadline(promise, ms, label, onTimeout) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (onTimeout) onTimeout();
      reject(new Error(`${label} did not finish within ${ms}ms`));
    }, ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

/** Opening or answering a stalled DevTools socket is the one wait that can hang forever. */
const CONNECT_TIMEOUT_MS = 20000;
const COMMAND_TIMEOUT_MS = 30000;
const RUN_TIMEOUT_MS = 180000;

export function chromeLibs() {
  return process.env.QT_CHROME_LIBS || "";
}

export async function withBrowser(fn) {
  const bin = chromePath();
  if (!bin) throw new Error("no Chromium binary found; set QT_CHROME to one");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "qt-stimulus-"));
  const env = { ...process.env };
  if (chromeLibs()) env.LD_LIBRARY_PATH = chromeLibs() + (env.LD_LIBRARY_PATH ? ":" + env.LD_LIBRARY_PATH : "");
  // A browser without system fonts measures every glyph as zero wide; a
  // portable download ships a font set next to it, so point fontconfig there.
  if (process.env.QT_FONTS && fs.existsSync(process.env.QT_FONTS)) {
    env.FONTCONFIG_FILE = process.env.QT_FONTS;
    env.FONTCONFIG_PATH = path.dirname(process.env.QT_FONTS);
  }
  const child = spawn(bin, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-features=Translate,MediaRouter",
    "--mute-audio",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { env, stdio: ["ignore", "pipe", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chromium did not open DevTools: " + buf.slice(-400))), 30000);
    const read = (chunk) => {
      buf += String(chunk);
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    };
    child.stderr.on("data", read);
    child.stdout.on("data", read);
    child.on("error", reject);
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error("Chromium exited early: " + code)); });
  });

  const ws = new WebSocket(wsUrl);
  const stop = () => { try { child.kill("SIGKILL"); } catch { /* already gone */ } };
  let next = 1;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    } else if (msg.method) {
      for (const listener of listeners) listener(msg);
    }
  });
  await withDeadline(new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  }), CONNECT_TIMEOUT_MS, "the DevTools websocket", stop);
  const send = (method, params = {}, sessionId) => {
    const id = next++;
    const answer = new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    return withDeadline(answer, COMMAND_TIMEOUT_MS, `the ${method} command`, () => {
      pending.delete(id);
      stop();
    });
  };
  try {
    return await withDeadline(fn({ send, on: (listener) => listeners.push(listener) }), RUN_TIMEOUT_MS, "the browser run", stop);
  } finally {
    ws.close();
    child.kill("SIGKILL");
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

/** One browser for many pages: `fn(measure)` where measure(page, options) awaits the value. */
export async function withMeasurer(fn) {
  return withBrowser(async ({ send, on }) => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    const measure = async (page, { width, height, expression }) => {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
      const loaded = new Promise((resolve) => {
        const timer = setTimeout(resolve, 10000);
        on((msg) => {
          if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
            clearTimeout(timer);
            resolve();
          }
        });
      });
      await send("Page.navigate", { url: "file://" + path.resolve(page) }, sessionId);
      await loaded;
      await new Promise((resolve) => setTimeout(resolve, 250));
      const out = await send("Runtime.evaluate", {
        expression, returnByValue: true, awaitPromise: true, userGesture: true,
      }, sessionId);
      if (out.exceptionDetails) {
        throw new Error(out.exceptionDetails.text + "\n" + (out.exceptionDetails.exception?.description || ""));
      }
      return out.result?.value;
    };
    return fn(measure);
  });
}

/** Renders a page at a viewport and writes a PNG of the visible frame. */
export async function capturePage(page, { width, height, out }) {
  return withBrowser(async ({ send, on }) => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    const loaded = new Promise((resolve) => {
      const timer = setTimeout(resolve, 10000);
      on((msg) => {
        if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    await send("Page.navigate", { url: "file://" + path.resolve(page) }, sessionId);
    await loaded;
    await new Promise((resolve) => setTimeout(resolve, 250));
    const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true }, sessionId);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(shot.data, "base64"));
    return out;
  });
}

/** Loads a file:// page at a viewport and returns the value of `expression`. */
export async function measurePage(page, { width, height, expression }) {
  return withBrowser(async ({ send, on }) => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile: false,
    }, sessionId);
    const loaded = new Promise((resolve) => {
      const timer = setTimeout(resolve, 10000);
      on((msg) => {
        if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    await send("Page.navigate", { url: "file://" + path.resolve(page) }, sessionId);
    await loaded;
    await new Promise((resolve) => setTimeout(resolve, 300));
    const out = await send("Runtime.evaluate", {
      expression, returnByValue: true, awaitPromise: true, userGesture: true,
    }, sessionId);
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.text + "\n" + (out.exceptionDetails.exception?.description || ""));
    }
    return out.result?.value;
  });
}
