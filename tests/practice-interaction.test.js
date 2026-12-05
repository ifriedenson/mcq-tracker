"use strict";
/* Practice answers announce their pressed state, and Submit moves focus to the
   verdict instead of dropping it on a button that no longer exists. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");
const { T, Plugin: QT } = load();

async function setup() {
  const app = makeApp([
    {
      path: "Questions/closed.md",
      fm: { question_id: "closed-1", answer: "B" },
    },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.PracticeView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  await view.loadQuestion({ file, fm: file.fm }, true);
  view.render();
  return { app, plugin, dom, view, file };
}

function choiceButtons(dom) {
  return dom.all.filter((el) => el.meta && el.classes.has("qt-choice") && el.meta.tag === "button");
}

async function click(el) {
  for (const handler of el.handlers.filter((entry) => entry.ev === "click")) await handler.fn({});
}

test("practice: the pressed state follows the answer instead of the first choice", async () => {
  const { dom } = await setup();
  const choices = choiceButtons(dom);
  assert.ok(choices.length >= 2, "the question shows its choices");
  assert.equal(choices[0].meta.attrs["aria-pressed"], "false");

  await click(choices[0]);
  const afterFirst = choiceButtons(dom);
  assert.equal(afterFirst[0].meta.attrs["aria-pressed"], "true", "the chosen choice is pressed");
  assert.equal(afterFirst[1].meta.attrs["aria-pressed"], "false");

  await click(afterFirst[1]);
  const afterSecond = choiceButtons(dom);
  assert.equal(afterSecond[0].meta.attrs["aria-pressed"], "false", "the first choice released");
  assert.equal(afterSecond[1].meta.attrs["aria-pressed"], "true", "the second choice is pressed");
});

test("practice: Submit hands focus to the verdict and marks it as a status", async () => {
  const { dom, view } = await setup();
  view.sel = "B";
  view.conf = 2;
  await view.submit();
  assert.equal(view.state, "result");
  const title = dom.all.filter((el) => el.meta && el.classes.has("qt-banner-title")).pop();
  assert.ok(title, "the result banner is drawn");
  assert.equal(title.meta.attrs.tabindex, "-1");
  assert.equal(title.focused, true, "focus moves from the gone Submit button to the verdict");
  const banner = dom.all.filter((el) => el.meta && el.classes.has("qt-resbar")).pop();
  assert.equal(banner.meta.attrs.role, "status");
  assert.equal(banner.meta.attrs["aria-live"], "polite");
});
