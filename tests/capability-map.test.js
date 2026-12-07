"use strict";
// The capability map is one view that says what the plugin can do in words that
// do not assume Obsidian, with one button per row that starts the thing it
// names. Every row has to resolve to a real palette command, and the rows that
// need AI have to say so on their face.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const en = require("../src/i18n-en");
const map = T.capabilityMap;
const { CapabilityMapView } = T.capabilityMapView;
const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const source = (name) => fs.readFileSync(path.join(root, "src", name), "utf8");

async function boot() {
  const plugin = new QT(makeApp([]), require("../manifest.json"));
  await plugin.onload();
  return plugin;
}

test("capability map: every row names a live command and says what it does", async () => {
  const plugin = await boot();
  const ids = new Set(plugin.commands.map((command) => command.id));
  const items = map.capabilityItems();
  assert.ok(items.length >= 18, `the map lists the shipped surfaces (${items.length} rows)`);
  for (const item of items) {
    assert.ok(item.label && item.label.length > 3, item.id + " has a label");
    assert.ok(item.plain && item.plain.length > 20, item.id + " has a plain sentence");
    assert.ok(ids.has(item.command), `${item.id} starts a real command (${item.command})`);
  }
});

test("capability map: the shipped surfaces are all there and the AI rows are marked", async () => {
  const plugin = await boot();
  const ids = new Set(plugin.commands.map((command) => command.id));
  for (const required of ["open-practice-view", "quick-practice", "open-today", "open-cards", "open-calendar", "open-assignments", "open-reference", "open-study-agent", "open-welcome", "import-pdf"]) {
    assert.ok(ids.has(required), `${required} exists`);
    assert.ok(map.capabilityItems().some((item) => item.command === required), `${required} is on the map`);
  }
  const ai = map.capabilityAiItems();
  assert.ok(ai.length >= 3, "the AI rows are named");
  for (const item of ai) assert.equal(item.needsAi, true);
  assert.ok(ai.some((item) => item.command === "import-pdf"));

  assert.ok(plugin.views["question-tracker-capability-map"], "the view is registered");
  assert.ok(plugin.commands.some((command) => command.id === "open-capability-map"), "the palette reaches it");
  assert.equal(typeof plugin.openCapabilityMap, "function");
});

test("capability map: the view draws a named 44 px button per row and runs it", async () => {
  const item = map.capabilityItems()[0];
  const hits = [];
  const stub = {
    commands: map.capabilityItems().map((row) => ({ id: row.command, callback: () => hits.push(row.command) })),
  };
  const view = new CapabilityMapView({ app: {} }, stub);
  const dom = makeDom();
  view.contentEl = dom.root;
  await view.onOpen();

  assert.ok(dom.find("What this can do").length);
  for (const group of map.CAPABILITY_GROUPS) assert.ok(dom.find(group.title).length, group.title + " is a section");
  const buttons = dom.all.filter((own) => own.classes && own.classes.has("qt-capability-item"));
  assert.equal(buttons.length, map.capabilityItems().length, "one button per row");
  for (const button of buttons) {
    assert.ok(button.meta.text && button.meta.text.length > 3, "every button is its own name");
    assert.equal((button.meta.attrs || {}).type, "button");
  }
  const first = buttons[0];
  await first.handlers.find((handler) => handler.ev === "click").fn({});
  assert.deepEqual(hits, [item.command]);

  assert.match(css, /\.qt-capability-item\s*\{[^}]*min-height:\s*44px/, "rows meet the 44 px target");
  assert.match(css, /\.qt-first-run-start\s*\{[^}]*min-height:\s*44px/, "the first question button does too");
});

test("capability map: Today and the palette both reach it", () => {
  assert.match(source("today-view.js"), /t\("today-view_0006"\)/, "Today carries the door");
  assert.equal(en["today-view_0006"], "What can this do?");
  assert.match(source("today-view.js"), /openCapabilityMap/);
  assert.match(source("plugin.js"), /id: "open-capability-map"/);
  assert.equal(/the most powerful|everything you need|revolutionary/i.test(source("capability-map.js")), false, "no marketing voice");
});
