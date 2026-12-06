"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { Plugin: QT } = load();
const { WebBrowserView } = require("../src/web-browser-view");

async function mount() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  await plugin.updateWebBrowser({ enabled: true });
  const dom = makeDom();
  const view = new WebBrowserView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  await view.onOpen();
  return { dom, view };
}

test("browser: the private-tab notice is a note like the page hints", async () => {
  const { dom } = await mount();
  const openPrivate = dom.all
    .filter((el) => el.meta && el.meta.attrs && el.meta.attrs["aria-label"] === "Private tab")
    .pop();
  assert.ok(openPrivate, "the private-tab button is drawn");
  for (const handler of openPrivate.handlers.filter((h) => h.ev === "click")) handler.fn({});
  const notes = dom.all.filter(
    (el) => el.classes && el.classes.has("qt-web-browser-private-note") && (el.meta.attrs || {}).role === "note",
  );
  assert.ok(notes.length, "the private-tab notice carries role=note");
  assert.match(String(notes.at(-1).meta.text || ""), /Private tab/, "it still says what a private tab does");
});
