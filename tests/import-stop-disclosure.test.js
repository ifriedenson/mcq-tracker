"use strict";
/*
 * Owner decision D3: the stop controls stay inside the collapsed "Advanced
 * import controls" disclosure on the running screen. No Stop is promoted to the
 * running bar. These tests pin that shape so a later tidy-up cannot move them.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");
const { makePdfRuntime, makeTrackedApp, textPdf } = require("./helpers/real-pdf");

const runtime = makePdfRuntime();
obsidian.loadPdfJs = async () => runtime;

const { T, Plugin: QT } = load();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const REPLY = `---
number: 1
answer: B
answer_source: pdf
---

## Question
What is 2 + 2?

## Answer Choices
- A. 3
- B. 4

## Answer
**Correct Answer: B**
`;

function attach(modal) {
  const dom = makeDom();
  modal.contentEl = dom.root;
  modal.modalEl = dom.root;
  return dom;
}

function file(name, bytes) {
  return { name, async arrayBuffer() { return bytes; } };
}

function descendants(el) {
  const out = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      out.push(child);
      walk(child);
    }
  };
  walk(el);
  return out;
}

async function waitFor(check, label, ms) {
  const end = Date.now() + (Number(ms) > 0 ? Number(ms) : 5000);
  while (Date.now() < end) {
    if (check()) return;
    await sleep(15);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function runningScreen(multi) {
  const state = makeTrackedApp([]);
  const plugin = new QT(state.app);
  await plugin.onload();
  plugin.settings.ai.enabled = true;
  plugin.settings.ai.backend = "api";
  plugin.settings.ai.api.provider = "anthropic";
  plugin.settings.ai.api.keys.anthropic = "sk-test";
  plugin.settings.ai.api.model = "claude-sonnet-4-5";
  plugin.settings.importOptions = { capture: false, pagePics: false };
  plugin.settings.importDefaults = {};
  plugin.settings.importFolder = "";
  plugin.settings.questionFolder = "Questions";
  plugin.verifyDraftQuestions = async () => {};
  let release;
  plugin.aiChat = () => new Promise((resolve) => { release = () => resolve(REPLY); });
  obsidian.modals.length = 0;
  const bytes = await textPdf();
  const files = multi ? [file("Unit A.pdf", bytes), file("Unit B.pdf", bytes)] : [file("Unit A.pdf", bytes)];
  const modal = new T.PdfImportModal(state.app, plugin, { files });
  const dom = attach(modal);
  modal.onOpen();
  const started = modal.start();
  await waitFor(() => typeof release === "function", "the pending import");
  return { dom, modal, release, started };
}

test("stop disclosure: it exists, is collapsed, and holds every stop control", async () => {
  const { dom, release, started } = await runningScreen(true);
  try {
    const details = dom.all.find((el) => el.classes.has("qt-import-advanced"));
    assert.ok(details, "the running screen keeps an advanced-import disclosure");
    assert.equal(details.meta.tag, "details", "it is a real disclosure, not a styled div");
    assert.equal(details.meta.attrs && details.meta.attrs.open, undefined, "it starts collapsed");

    const summary = (details.children || [])[0];
    assert.equal(summary.meta.tag, "summary", "the first child is the disclosure's toggle");
    assert.match(summary.meta.text, /Advanced import controls/i);

    const labels = descendants(details)
      .filter((el) => el.meta.tag === "button")
      .map((el) => el.meta.text);
    assert.ok(labels.includes("Undo everything"), "Undo stays behind the disclosure");
    assert.ok(labels.includes("Finish this file, then stop"), "the multi-file stop stays behind it");
    assert.ok(labels.includes("Discard this file"), "the discard control stays behind it");
    for (const stop of ["Undo everything", "Finish this file, then stop", "Discard this file"]) {
      const node = descendants(details).find((el) => el.meta.tag === "button" && el.meta.text === stop);
      let parent = node.parent;
      let inside = false;
      while (parent) {
        if (parent === details) { inside = true; break; }
        parent = parent.parent;
      }
      assert.ok(inside, `${stop} is inside the disclosure`);
    }
  } finally {
    release();
    await started;
  }
});

test("stop disclosure: nothing stop-shaped is promoted to the running bar", async () => {
  const { dom, release, started } = await runningScreen(true);
  try {
    const bar = dom.all.find((el) => el.classes.has("qt-import-bar-wrap"));
    assert.ok(bar, "the running bar is drawn");
    assert.deepEqual((bar.children || []).map((el) => el.meta.tag), ["div"], "the bar holds only its fill");
    assert.equal(descendants(bar).filter((el) => el.meta.tag === "button").length, 0, "no button sits in the bar");

    const stopWords = /^(undo|stop|discard|finish)\b/i;
    const details = dom.all.find((el) => el.classes.has("qt-import-advanced"));
    const outside = dom.all
      .filter((el) => el.meta.tag === "button" && stopWords.test(String(el.meta.text || "").trim()))
      .filter((el) => {
        let parent = el.parent;
        while (parent) {
          if (parent === details) return false;
          parent = parent.parent;
        }
        return true;
      });
    assert.deepEqual(outside.map((el) => el.meta.text), [], "no stop control lives outside the disclosure");

    const addMore = dom.all.find((el) => el.meta.tag === "button" && /^Add more files/.test(String(el.meta.text || "")));
    assert.ok(addMore, "the only running-bar action is Add more files");
  } finally {
    release();
    await started;
  }
});
