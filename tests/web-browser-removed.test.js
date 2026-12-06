"use strict";
// The web browser was removed outright in 1.308.2, not put behind a setting.
// A study plugin should not host remote browsing, and the view was writing the
// URLs and search terms it visited into data.json. These cases fail if any part
// of the surface comes back, and they prove an existing data.json that still
// carries a `webBrowser` block stays readable, silent and undestroyed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, obsidian } = require("./helpers/load");
const { makeApp } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const root = path.join(__dirname, "..");
const source = (name) => fs.readFileSync(path.join(root, "src", name), "utf8");

async function boot(saved) {
  const plugin = new QT(makeApp([]));
  plugin.saved = saved;
  await plugin.onload();
  return plugin;
}

test("browser: the view, the command and the settings page are gone", async () => {
  const plugin = await boot({});
  assert.equal(plugin.views["question-tracker-web-browser"], undefined, "no browser view is registered");
  assert.equal(plugin.commands.some((command) => command.id === "open-web-browser"), false, "no command opens it");
  assert.equal(typeof plugin.openWebBrowser, "undefined");
  assert.equal(typeof plugin.webBrowserEnabled, "undefined");
  assert.equal(typeof plugin.webBrowserSettings, "undefined");
  assert.equal(typeof plugin.updateWebBrowser, "undefined");
  assert.equal(Object.prototype.hasOwnProperty.call(T.DEFAULT_SETTINGS, "webBrowser"), false, "no default block");
  assert.equal(Object.prototype.hasOwnProperty.call(T.settingsCategories || {}, "web-browser"), false);
  const pages = T.studyToolSettings.STUDY_TOOL_SETTINGS_PAGE_IDS;
  assert.equal(pages.includes("web-browser"), false, "no study-tool settings page");
});

test("browser: a saved webBrowser block loads silently and is left in data.json", async () => {
  const saved = {
    simpleSettings: false,
    webBrowser: { enabled: true, home: "https://example.com", search: "bing", bookmarks: [{ url: "https://example.com/" }], history: [{ url: "https://example.com/", at: "2026-12-01T00:00:00Z" }] },
    practiceSize: 10,
  };
  obsidian.notices.length = 0;
  const plugin = await boot(saved);
  assert.equal(obsidian.notices.length, 0, "nothing warns the user about the old key");
  assert.equal(plugin.settings.practiceSize, 10, "the rest of the settings load as before");
  await plugin.save();
  assert.deepEqual(plugin.saved.webBrowser, saved.webBrowser, "the old block is neither read nor destroyed");
  assert.equal(plugin.saved.practiceSize, 10);
});

test("browser: no source file or stylesheet mentions the removed surface", () => {
  const files = fs.readdirSync(path.join(root, "src")).filter((name) => name.endsWith(".js"));
  const hits = files.filter((name) => /web-browser|webBrowser|WEB_BROWSER|WebBrowser/.test(source(name)));
  assert.deepEqual(hits, [], "src/ carries no browser wiring");
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.equal(/qt-web-browser/.test(css), false, "the browser styles are gone");
  for (const gone of ["web-browser.js", "web-browser-view.js"]) {
    assert.equal(fs.existsSync(path.join(root, "src", gone)), false, `${gone} is deleted`);
  }
});
