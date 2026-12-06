"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const { ImportWindowView } = require("../src/import-window");

async function mounted() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.importSession = null;
  const dom = makeDom();
  const view = new ImportWindowView({ app }, plugin);
  view.contentEl = dom.root;
  return { app, plugin, dom, view };
}

const attrs = (own) => (own.meta && (own.meta.attrs || own.meta.attr)) || {};

test("import window: the panel is a named, focusable region", async () => {
  const { dom, view } = await mounted();
  const panel = view.createPanel();
  assert.ok(panel, "the panel is created");
  assert.ok(dom.all.some((own) => own.classes && own.classes.has("qt-import-panel")), "it carries the panel class");
  const record = dom.all.filter((own) => own.classes && own.classes.has("qt-import-panel")).at(-1);
  assert.equal(attrs(record).role, "region");
  assert.equal(attrs(record)["aria-label"], "Import questions", "the window says what it holds");
  assert.equal(attrs(record).tabindex, "-1", "and it can take the keyboard without joining the tab order");
});

test("import window: reopening puts the keyboard back into the import", async () => {
  const { dom, view, plugin } = await mounted();
  const panel = dom.root.createDiv({ cls: "qt-import-panel" });
  view.namePanel(panel);
  const session = {
    modal: { closed: false, rebuildForWindow() {} },
    panelEl: panel,
    view: null,
    leaf: null,
    closed: false,
  };
  plugin.importSession = session;

  await view.onOpen();
  assert.equal(session.panelEl, panel, "the same panel is re-attached, not rebuilt");
  assert.equal(panel.focused, true, "the reopened import takes focus instead of leaving it on the body");
});
