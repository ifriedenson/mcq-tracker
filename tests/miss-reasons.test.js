"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

test("miss reasons: a history question hides the math-only chips", () => {
  const history = T.errorTypesForQuestion(
    { subject: "ap-world-history", test: "AP World History" },
    T.DEFAULT_SETTINGS.errorTypes
  );
  assert.deepEqual(history, ["careless", "content gap", "misread", "ran out of time", "guessed"]);
  assert.ok(!history.includes("unit error"), "no unit error for history");
  assert.ok(!history.includes("wrong formula"), "no wrong formula for history");
});

test("miss reasons: a calculus question keeps the full list", () => {
  const calc = T.errorTypesForQuestion(
    { subject: "ap-calculus-ab", test: "AP Calculus AB" },
    T.DEFAULT_SETTINGS.errorTypes
  );
  assert.ok(calc.includes("unit error"), "calculus keeps unit error");
  assert.ok(calc.includes("wrong formula"), "calculus keeps wrong formula");
});

test("miss reasons: a customized settings list is never narrowed", () => {
  const custom = ["careless", "custom reason"];
  assert.deepEqual(T.errorTypesForQuestion({ subject: "ap-world-history" }, custom), custom);
});

test("miss reasons: the incorrect page shows the narrowed chips for history", async () => {
  const app = makeApp([
    { path: "Questions/history.md", fm: { answer: "B", subject: "ap-world-history", test: "AP World History" } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.PracticeView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  view.state = "result";
  view.result = {
    file,
    correct: false,
    chosen: "A",
    key: "B",
    mode: "mcq",
    seconds: 10,
    summary: { streak: 0, correctCount: 0, attempts: 1, nextReview: "tomorrow" },
    errorType: "",
    flagged: false,
    sections: T.parseSections(file.text),
    fm: file.fm,
    conf: 2,
  };
  view.render();
  const chips = dom.all.filter((el) => el.classes.has("qt-chip")).map((el) => el.meta.text);
  assert.ok(chips.includes("careless"), "universal chips stay");
  assert.ok(!chips.includes("unit error"), "history incorrect page hides unit error");
  assert.ok(!chips.includes("wrong formula"), "history incorrect page hides wrong formula");
});
