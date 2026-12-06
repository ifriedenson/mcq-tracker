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

test("practice: the confidence gate is named and the chips report their press", async () => {
  const { dom, view } = await setup();
  view.sel = "B";
  view.render();
  const submitOf = () => dom.all.filter((el) => el.meta && el.classes.has("qt-submit")).pop();
  const gateOf = () => dom.all.filter((el) => el.meta && el.meta.attrs && el.meta.attrs.id === "qt-submit-gate").pop();
  assert.equal(submitOf().meta.attrs["aria-describedby"], "qt-submit-gate");
  assert.equal(submitOf().disabled, true, "Submit waits for a confidence");
  assert.match(gateOf().meta.text || "", /Choose how sure you are/, "the gate says why Submit is off");
  const chips = () => dom.all.filter((el) => el.meta && el.classes.has("qt-conf") && el.meta.tag === "button").slice(-3);
  assert.equal(chips()[0].meta.attrs["aria-pressed"], "false");
  await click(chips()[1]);
  assert.equal(chips()[1].meta.attrs["aria-pressed"], "true", "the chip reports its press");
  assert.equal(chips()[0].meta.attrs["aria-pressed"], "false");
  assert.equal(gateOf().meta.text, "", "the gate clears once a confidence is chosen");
  assert.equal(submitOf().disabled, false, "Submit is enabled");
});

test("practice: crossing a choice out toggles the same control without a rebuild", async () => {
  const { dom, view } = await setup();
  const marks = () => dom.all.filter((el) => el.meta && el.classes.has("qt-choice-mark"));
  const mark = marks()[1];
  assert.ok(mark, "the cross-out control is drawn");
  const nodes = dom.all.length;
  await click(mark);
  assert.equal(dom.all.length, nodes, "no node is rebuilt");
  assert.equal(mark.meta.attrs["aria-pressed"], "true", "the control reports the crossed state");
  assert.equal(mark.meta.attrs["aria-label"], "Bring back choice B");
  assert.equal(marks()[1], mark, "the same element is still the control");
  assert.equal(view.toolLetters(view.current.file.path).has("B"), true);
  await click(mark);
  assert.equal(mark.meta.attrs["aria-pressed"], "false", "pressing again brings it back");
  assert.equal(view.toolLetters(view.current.file.path).has("B"), false);
});

test("practice: the question menu is a modal dialog that takes and returns focus", async () => {
  const { dom, view } = await setup();
  const pill = dom.all.filter((el) => el.meta && el.classes.has("qt-question-pill")).pop();
  assert.ok(pill, "the pill is drawn");
  await click(pill);
  const box = dom.all.filter((el) => el.meta && el.classes.has("qt-question-nav")).pop();
  assert.ok(box, "the menu opens");
  assert.equal(box.meta.attrs.role, "dialog");
  assert.equal(box.meta.attrs["aria-modal"], "true");
  assert.equal(box.meta.attrs["aria-labelledby"], "qt-question-nav-title");
  const current = dom.all.filter((el) => el.meta && el.classes.has("qt-question-nav-num") && el.focused);
  assert.equal(current.length, 1, "the question the reader is on takes focus");
  const esc = box.handlers.find((entry) => entry.ev === "keydown");
  assert.ok(esc, "the menu handles Escape");
  esc.fn({ key: "Escape" });
  assert.equal(view.navOpen, false, "Escape closes the menu");
  const rebuiltPill = dom.all.filter((el) => el.meta && el.classes.has("qt-question-pill")).pop();
  assert.equal(rebuiltPill.focused, true, "focus returns to the pill");
});

test("practice: Tab stays inside the open question menu", async () => {
  const { dom } = await setup();
  const pill = dom.all.filter((el) => el.meta && el.classes.has("qt-question-pill")).pop();
  await click(pill);
  const box = dom.all.filter((el) => el.meta && el.classes.has("qt-question-nav")).pop();
  assert.ok(box, "the question menu is open");
  const cells = dom.all.filter((el) => el.meta && el.classes.has("qt-question-nav-num"));
  const first = cells[0];
  const keydowns = box.handlers.filter((entry) => entry.ev === "keydown");
  assert.ok(keydowns.length, "the dialog watches the keyboard");
  let prevented = 0;
  for (const entry of keydowns) entry.fn({ key: "Tab", shiftKey: false, preventDefault: () => { prevented += 1; } });
  assert.equal(prevented, 1, "the dialog handles Tab itself");
  assert.equal(first.focused, true, "the first cell takes the keyboard");
});

test("practice: the filter chips report their press and the folder field is a named search box", async () => {
  const { dom, plugin, view } = await setup();
  view.state = "idle";
  plugin.settings.filters = { folder: ["Questions"] };
  view.render();
  const chips = dom.all.filter((el) => el.classes && el.classes.has("qt-fchip"));
  assert.ok(chips.length, "the filter chips are drawn");
  for (const chip of chips) {
    assert.ok(chip.meta.attrs && chip.meta.attrs["aria-pressed"] !== undefined, "every chip reports whether it is pressed");
  }
  const selected = chips.filter((chip) => chip.classes.has("is-selected"));
  assert.ok(selected.length, "the saved folder is shown as selected");
  for (const chip of selected) assert.equal(chip.meta.attrs["aria-pressed"], "true", "a selected chip is pressed");
  const rest = chips.filter((chip) => !chip.classes.has("is-selected"));
  for (const chip of rest) assert.equal(chip.meta.attrs["aria-pressed"], "false", "an unselected chip is not pressed");

  plugin.settings.folderFilterStyle = "search";
  view.render();
  const search = dom.all.find((el) => el.classes && el.classes.has("qt-fsearch"));
  assert.ok(search, "the folder search box is drawn");
  assert.equal(search.meta.attrs.name, "question-folder-filter");
  assert.equal(search.meta.attrs.autocomplete, "off");
  assert.match(search.meta.attrs.placeholder, /…$/, "the placeholder uses a real ellipsis");
  const label = dom.all.find((el) => el.meta.tag === "label" && el.meta.attrs && el.meta.attrs.for === search.meta.attrs.id);
  assert.ok(label, "the visible folder label points at the search box");
});

test("practice: the question timer is a labelled timer", async () => {
  const { dom } = await setup();
  const timers = dom.all.filter((el) => el.classes && el.classes.has("qt-timer"));
  assert.ok(timers.length, "the question shows its timer");
  for (const timer of timers) {
    assert.equal(timer.meta.attrs.role, "timer");
    assert.equal(timer.meta.attrs["aria-label"], "Time on this question");
  }

});

test("practice: the module-over screen announces itself as a status", async () => {
  const { dom, view } = await setup();
  const panel = makeDom();
  view.contentEl = panel.root;
  view.renderModuleOver(panel.root.createDiv({ cls: "qt-wrap" }));
  if (view.moduleOverTimer) clearTimeout(view.moduleOverTimer);
  const body = panel.all.find((el) => el.classes && el.classes.has("qt-module-over-body"));
  assert.ok(body, "the module-over screen is drawn");
  assert.equal(body.meta.attrs.role, "status");
  assert.equal(body.meta.attrs["aria-live"], "polite");
  assert.ok(dom, "the question was mounted before the screen replaced it");
});

test("practice: every free-text field carries a name and does not invite autofill", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const lines = fs.readFileSync(path.join(__dirname, "..", "src", "practice-view.js"), "utf8").split("\n");
  const missing = [];
  lines.forEach((line, index) => {
    if (!/createEl\("(input|textarea)"/.test(line)) return;
    const block = lines.slice(index, index + 8).join("\n");
    if (/type:\s*"(checkbox|file)"/.test(block)) return;
    if (!/name:/.test(block)) missing.push(`${index + 1}: no name`);
    if (!/autocomplete:\s*"off"/.test(block)) missing.push(`${index + 1}: autofill`);
    if (/\.\.\./.test(block)) missing.push(`${index + 1}: three dots`);
  });
  assert.deepEqual(missing, [], "every field is named, not autofilled and uses a real ellipsis");
});
