"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

function mcqItem(extra) {
  return {
    file: { path: "Questions/q.md", basename: "q" },
    fm: {},
    mode: "mcq",
    sections: {
      question: "Which one?",
      stimulus: "",
      choices: [
        { letter: "A", text: "one" },
        { letter: "B", text: "two" },
      ],
      answer: "A",
    },
    key: "A",
    sel: "",
    conf: 0,
    flagged: false,
    seconds: 0,
    ...(extra || {}),
  };
}

/** A running test with a real clock, on the fake DOM the other exam tests use. */
async function running(items, minutes) {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const v = new T.TestView({ app }, plugin);
  v.contentEl = dom.root;
  v.phase = "test";
  const now = Date.now();
  v.startedAt = now;
  v.allowedSeconds = (minutes || 10) * 60;
  v.deadline = now + v.allowedSeconds * 1000;
  v.items = items;
  v.idx = 0;
  v.sections = [{ name: "Section A", start: 0, end: items.length, count: items.length, endAt: v.deadline }];
  v.sectionIdx = 0;
  v.render();
  return { app, plugin, dom, view: v };
}

function timeStatus(dom) {
  return dom.all.find((own) => own.classes && own.classes.has("qt-timer-status"));
}

/** Records what the live region is told, instead of only its last text. */
function announceSpy(view, dom) {
  const el = timeStatus(dom);
  const said = [];
  el.setText = (text) => {
    said.push(text);
    el.meta.text = text;
  };
  return said;
}

function setLeft(view, seconds) {
  view.deadline = Date.now() + seconds * 1000;
  view.sections[0].endAt = view.deadline;
}

test("timed test: the time-warning region is a polite status node, not the ticking clock", async () => {
  const { dom } = await running([mcqItem({ sel: "A" })]);
  const el = timeStatus(dom);
  assert.ok(el, "a .qt-timer-status node is rendered");
  const attrs = (el.meta && (el.meta.attrs || el.meta.attr)) || {};
  assert.equal(attrs.role, "status");
  assert.equal(attrs["aria-live"], "polite");
  const clock = dom.all.find((own) => own.classes && own.classes.has("qt-timer"));
  assert.ok(clock && clock !== el, "the clock stays separate and aria-live=off");
});

test("timed test: five minutes left is announced once", async () => {
  const { dom, view } = await running([mcqItem({ sel: "A" })]);
  const said = announceSpy(view, dom);
  setLeft(view, 299);
  view.tick();
  assert.deepEqual(said, ["Five minutes left."]);
  view.tick();
  view.tick();
  assert.deepEqual(said, ["Five minutes left."], "a repeated tick does not repeat the warning");
});

test("timed test: rejoining past five minutes announces only the one-minute mark", async () => {
  const { dom, view } = await running([mcqItem({ sel: "A" })]);
  const said = announceSpy(view, dom);
  setLeft(view, 55);
  view.tick();
  assert.deepEqual(said, ["One minute left."], "one tick, one announcement, the urgent mark");
  setLeft(view, 30);
  view.tick();
  assert.deepEqual(said, ["One minute left."], "and it is not said again");
});

test("timed test: a repaint moves the status node instead of recreating it", async () => {
  const { dom, view } = await running([mcqItem({ sel: "A" })]);
  const said = announceSpy(view, dom);
  setLeft(view, 290);
  view.tick();
  const el = timeStatus(dom);
  assert.deepEqual(said, ["Five minutes left."]);
  view.render();
  assert.equal(timeStatus(dom), el, "same node after the repaint");
  view.tick();
  assert.deepEqual(said, ["Five minutes left."], "the repaint does not repeat the warning");
});

test("timed test: starting the next section early does not repeat the warning", async () => {
  const { dom, view } = await running([mcqItem({ sel: "A" }), mcqItem({ sel: "B" })]);
  const said = announceSpy(view, dom);
  const now = Date.now();
  view.sections = [
    { name: "A", start: 0, end: 1, count: 1, endAt: now + 4 * 60 * 1000 },
    { name: "B", start: 1, end: 2, count: 1, endAt: now + 9 * 60 * 1000 },
  ];
  view.deadline = now + 4 * 60 * 1000;
  view.sectionIdx = 0;
  view.tick();
  assert.deepEqual(said, ["Five minutes left."]);
  view.advanceSection(true);
  assert.equal(view.sectionIdx, 1, "the manual advance moved to section B");
  view.tick();
  assert.deepEqual(said, ["Five minutes left."], "the second section does not repeat it");
});

test("timed test: no warning and no submit while the test is paused", async () => {
  const { dom, view } = await running([mcqItem({ sel: "A" })]);
  const said = announceSpy(view, dom);
  let finished = 0;
  view.finish = async () => {
    finished++;
  };
  setLeft(view, 55);
  view.paused = true;
  view.tick();
  assert.deepEqual(said, [], "paused: nothing announced");
  setLeft(view, -5);
  view.tick();
  assert.equal(finished, 0, "paused: no auto-submit");
  view.paused = false;
  view.phase = "saving";
  view.tick();
  assert.deepEqual(said, [], "not in the test phase: nothing announced");
});

test("timed test: at zero the test still submits itself", async () => {
  const { view } = await running([mcqItem({ sel: "A" })]);
  const calls = [];
  view.finish = async (timeUp) => {
    calls.push(timeUp);
  };
  setLeft(view, -1);
  view.tick();
  assert.deepEqual(calls, [true], "auto-submit still happens when the clock runs out");
});

test("finish: nothing blank asks once with the real count and Keep going", async () => {
  const { view } = await running([mcqItem({ sel: "A" }), mcqItem({ sel: "B" })]);
  const asked = [];
  let finished = 0;
  let focused = 0;
  view.plugin.askConfirm = async (title, body, okText, cancelText) => {
    asked.push({ title, body, okText, cancelText });
    return false;
  };
  view.finish = async () => {
    finished++;
  };
  view.finishBtn = {
    focus: () => {
      focused++;
    },
  };
  await view.tryFinish();
  assert.deepEqual(asked, [{ title: "Submit?", body: "All 2 are answered.", okText: "Submit", cancelText: "Keep going" }]);
  assert.equal(finished, 0, "Keep going does not submit");
  assert.equal(focused, 1, "focus goes back to the test");
  assert.deepEqual(
    view.items.map((it) => it.sel),
    ["A", "B"],
    "every answer is still there",
  );
  assert.equal(view.phase, "test");
});

test("finish: confirming the question submits", async () => {
  const { view } = await running([mcqItem({ sel: "A" }), mcqItem({ sel: "B" }), mcqItem({ sel: "A" })]);
  const asked = [];
  view.plugin.askConfirm = async (title, body, okText, cancelText) => {
    asked.push({ title, body, okText, cancelText });
    return true;
  };
  let finished = 0;
  view.finish = async () => {
    finished++;
  };
  await view.tryFinish();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].body, "All 3 are answered.", "the count is the real one");
  assert.equal(finished, 1);
});

test("finish: a blank answer keeps the existing warning, not the new one", async () => {
  const { view } = await running([mcqItem({ sel: "A" }), mcqItem({ sel: "" })]);
  const asked = [];
  view.plugin.askConfirm = async (title, body, okText, cancelText) => {
    asked.push({ title, body, okText, cancelText });
    return false;
  };
  let finished = 0;
  view.finish = async () => {
    finished++;
  };
  await view.tryFinish();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].title, "Finish the test?");
  assert.match(asked[0].body, /1 item has no answer/);
  assert.equal(asked[0].okText, "Finish");
  assert.equal(asked[0].cancelText, undefined, "the blank case keeps its plain Cancel");
  assert.equal(finished, 0);
});
