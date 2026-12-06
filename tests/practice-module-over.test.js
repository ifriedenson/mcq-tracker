"use strict";
/*
 * The "This Module Is Over" hand-off waits for the reader. It used to leave
 * after 2,200 ms; the owner chose to drop the timer, so these tests fail if an
 * advance happens without a press, if a press advances more than once, or if
 * the Continue button does not take the keyboard when the screen appears.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

const byClass = (dom, cls) => dom.all.filter((el) => el.classes.has(cls));

async function clickEl(el) {
  assert.ok(el, "the element exists");
  for (const handler of el.handlers.filter((item) => item.ev === "click")) await handler.fn({});
}

async function setup() {
  const app = makeApp([{ path: "Questions/one.md", fm: { answer: "B", choices: 4 } }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.PracticeView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  await view.loadQuestion({ file, fm: file.fm }, true);
  view.render();
  return { app, plugin, dom, view };
}

/** Counts how often the screen hands control back, without changing what it does. */
function spyAdvance(view) {
  const calls = { n: 0 };
  const original = view.endPracticeSession.bind(view);
  view.endPracticeSession = (...args) => {
    calls.n++;
    return original(...args);
  };
  return calls;
}

test("module over: the screen appears, announces itself and focuses Continue", async () => {
  const { dom, view } = await setup();
  view.finishReview();
  assert.equal(view.state, "moduleOver");
  const body = byClass(dom, "qt-module-over-body")[0];
  assert.ok(body, "the hand-off renders");
  assert.equal(body.meta.attrs.role, "status", "it is announced");
  assert.equal(body.meta.attrs["aria-live"], "polite");
  assert.ok(byClass(dom, "qt-module-over-go")[0], "Continue is on the screen");
  assert.equal(byClass(dom, "qt-module-over-go")[0].focused, true, "Continue takes the keyboard");
  assert.match(byClass(dom, "qt-module-over-line").map((el) => el.meta.text).join(" "), /Continue when you're ready/);
  assert.equal(byClass(dom, "qt-module-over-dots").length, 0, "no moving-on marker is left behind");
});

test("module over: no timer advances it, at any elapsed time", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { view } = await setup();
  const calls = spyAdvance(view);
  view.finishReview();
  assert.equal(view.state, "moduleOver");
  for (const ms of [2200, 60_000, 3_600_000, 86_400_000]) {
    t.mock.timers.tick(ms);
    assert.equal(view.state, "moduleOver", `it is still waiting after ${ms} ms`);
  }
  assert.equal(calls.n, 0, "nothing handed control back on its own");
});

test("module over: one press advances once and only once", async () => {
  const { dom, view } = await setup();
  const calls = spyAdvance(view);
  view.finishReview();
  const cont = byClass(dom, "qt-module-over-go")[0];
  await clickEl(cont);
  assert.equal(calls.n, 1, "the press advanced exactly once");
  assert.equal(view.state, "idle", "the practice session ends");
  await clickEl(cont);
  assert.equal(calls.n, 1, "a press on the stale button does not advance again");
});
