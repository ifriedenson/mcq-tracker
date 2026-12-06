"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { Plugin: QT } = load();
const { InsightsView } = require("../src/insights-view");

const day = "2026-10-20T10:00";
const note = (path, extra) => ({
  path,
  fm: {
    course: "CHEM 101",
    skill: "stoichiometry",
    domain: "Reactions",
    difficulty: "medium",
    attempts: 4,
    correct_count: 2,
    time_spent_total: 240,
    result: "incorrect",
    last_error_type: "careless",
    "date attempted": day,
    history: ["d|incorrect|50|A|1|careless", "d|correct|40|B|1|"],
    answer: "B",
    ...(extra || {}),
  },
});

async function setup(notes) {
  const app = makeApp(notes);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new InsightsView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  return { app, plugin, dom, view };
}

const records = (dom) => dom.all.filter((own) => own.meta);
const byRole = (dom, role) => records(dom).filter((own) => own.meta.attrs && own.meta.attrs.role === role);
const byClass = (dom, cls) =>
  records(dom).filter((own) => typeof own.meta.cls === "string" && own.meta.cls.split(/\s+/).includes(cls));
const byText = (dom, text) => records(dom).filter((own) => own.meta.text === text).at(-1);
const byButton = (dom, text) => records(dom).filter((own) => own.meta.tag === "button" && own.meta.text === text).at(-1);
const byTag = (dom, tag, text) => records(dom).filter((own) => own.meta.tag === tag && own.meta.text === text).at(-1);
const fire = (record, ev) => record.handlers.filter((entry) => entry.ev === ev).forEach((entry) => entry.fn({}));

/** Every recorded descendant of one recorded element that matches. */
function inside(record, predicate, out = []) {
  for (const child of record.children || []) {
    const own = child.__own;
    if (predicate(own)) out.push(own);
    inside(own, predicate, out);
  }
  return out;
}

test("insights: the five sections are a tablist with one selected tab and a labelled panel", async () => {
  const { dom, view } = await setup([note("Questions/Q1.md")]);
  view.render();

  const strip = byRole(dom, "tablist").at(-1);
  assert.ok(strip, "the section strip is a tablist");
  assert.equal(strip.meta.attrs["aria-label"], "Insights sections");

  const tabs = inside(strip, (own) => own.meta.attrs && own.meta.attrs.role === "tab");
  assert.deepEqual(
    tabs.map((tab) => tab.meta.text),
    ["Overview", "Progress", "Weak spots", "Concepts", "Error log"],
    "all five sections are tabs"
  );
  for (const tab of tabs) assert.equal(tab.meta.attrs["aria-controls"], "qt-ins-panel", "each tab names the panel");

  const panel = () => byRole(dom, "tabpanel").at(-1);
  assert.equal(panel().meta.attrs.id, "qt-ins-panel");
  assert.equal(panel().meta.attrs["aria-labelledby"], "qt-ins-tab-overview");

  const selected = tabs.filter((tab) => tab.meta.attrs["aria-selected"] === "true");
  assert.equal(selected.length, 1, "exactly one section is selected");
  assert.equal(selected[0].meta.attrs.id, "qt-ins-tab-overview");
  assert.deepEqual(
    tabs.filter((tab) => tab.meta.attrs.tabindex === "0").map((tab) => tab.meta.text),
    ["Overview"],
    "only the selected tab is in the tab order"
  );

  fire(byButton(dom, "Weak spots"), "click");
  assert.equal(panel().meta.attrs["aria-labelledby"], "qt-ins-tab-weak", "the panel follows the chosen tab");
  assert.equal(byText(dom, "Weak spots").focused, true, "the chosen tab keeps the keyboard");
  assert.equal(byText(dom, "Weak spots").meta.attrs["aria-selected"], "true");

  const arrow = (text, key) =>
    byButton(dom, text)
      .handlers.filter((entry) => entry.ev === "keydown")
      .forEach((entry) => entry.fn({ key, preventDefault() {} }));
  arrow("Weak spots", "ArrowRight");
  assert.equal(panel().meta.attrs["aria-labelledby"], "qt-ins-tab-concepts", "ArrowRight walks to the next section");
  assert.equal(byText(dom, "Concepts").focused, true, "the arrowed-to tab takes focus");

  arrow("Concepts", "Home");
  assert.equal(panel().meta.attrs["aria-labelledby"], "qt-ins-tab-overview", "Home returns to the first section");
  arrow("Overview", "End");
  assert.equal(panel().meta.attrs["aria-labelledby"], "qt-ins-tab-errors", "End goes to the last section");
});

test("insights: every meter is a progressbar with its own values and name", async () => {
  const { dom, view } = await setup([note("Questions/Q1.md"), note("Questions/Q2.md", { correct_count: 4 })]);
  view.tab = "progress";
  view.render();

  const bars = byRole(dom, "progressbar");
  assert.ok(bars.length >= 1, "the progress page draws meters");
  for (const bar of bars) {
    assert.equal(bar.meta.attrs["aria-valuemin"], "0");
    assert.equal(bar.meta.attrs["aria-valuemax"], "100");
    assert.match(bar.meta.attrs["aria-valuenow"], /^\d+$/, "the bar carries its value");
    assert.ok(Number(bar.meta.attrs["aria-valuenow"]) <= 100, "the value is a percentage");
    assert.ok(bar.meta.attrs["aria-label"], "the bar carries its own name");
  }
  const courseBar = bars.find((bar) => /CHEM 101/.test(bar.meta.attrs["aria-label"]));
  assert.ok(courseBar, "the course meter names the course");

  view.tab = "weak";
  view.render();
  const weakBars = byRole(dom, "progressbar");
  assert.ok(weakBars.length >= 1, "the weak-spots rows keep their meters as progressbars");
  assert.ok(
    weakBars.find((bar) => /accuracy/.test(bar.meta.attrs["aria-label"])),
    "each row bar is named by the row it belongs to"
  );
});

test("insights: the break-down chips are pressed toggles in a named group", async () => {
  const { dom, view } = await setup([note("Questions/Q1.md")]);
  view.tab = "overview";
  view.render();

  const overview = byRole(dom, "group").find((group) => group.meta.attrs["aria-label"] === "Break the overview down by");
  assert.ok(overview, "the field chips sit in a named group");
  const fieldChips = inside(overview, (own) => own.meta.tag === "button");
  assert.equal(fieldChips.length, 3);
  for (const chip of fieldChips) assert.ok(["true", "false"].includes(chip.meta.attrs["aria-pressed"]));
  assert.equal(fieldChips.filter((chip) => chip.meta.attrs["aria-pressed"] === "true").length, 1, "one field is pressed");

  fire(byButton(dom, "Difficulty"), "click");
  const after = byRole(dom, "group").filter((group) => group.meta.attrs["aria-label"] === "Break the overview down by").at(-1);
  const pressed = inside(after, (own) => own.meta.tag === "button" && own.meta.attrs["aria-pressed"] === "true");
  assert.deepEqual(pressed.map((chip) => chip.meta.text), ["Difficulty"], "the press follows the choice");

  view.tab = "weak";
  view.render();
  const weakGroup = byRole(dom, "group").find((group) => group.meta.attrs["aria-label"] === "Break the list down by");
  assert.ok(weakGroup, "the list chips sit in a named group");
  for (const chip of inside(weakGroup, (own) => own.meta.tag === "button")) {
    assert.ok(["true", "false"].includes(chip.meta.attrs["aria-pressed"]));
  }

  view.tab = "progress";
  view.render();
  assert.equal(byButton(dom, "12 weeks").meta.attrs["aria-pressed"], "true", "the chart range reports its press");
  assert.equal(byButton(dom, "4 weeks").meta.attrs["aria-pressed"], "false");
});

test("insights: the mastery bar is one named image and the legend is its readable copy", async () => {
  const { dom, view } = await setup([note("Questions/Q1.md")]);
  view.tab = "progress";
  view.render();

  const stack = byClass(dom, "qt-progress-stack").at(-1);
  assert.ok(stack, "the mastery stack is drawn");
  assert.equal(stack.meta.attrs.role, "img");
  assert.match(stack.meta.attrs["aria-label"], /question/, "the bar reads as a sentence, not a colour");
  const segments = inside(stack, (own) => own.meta.cls && String(own.meta.cls).includes("qt-progress-seg"));
  assert.ok(segments.length);
  for (const segment of segments) {
    assert.equal(segment.meta.attrs["aria-hidden"], "true", "the segments are the legend's decoration");
    assert.ok(segment.meta.attrs.title, "the pointer tooltip is kept");
  }
});

test("insights: error-log groups are a heading over a list, and Show all is a disclosure", async () => {
  const notes = Array.from({ length: 9 }, (_, index) => note(`Questions/QC${index}.md`));
  const { dom, view } = await setup(notes);
  view.tab = "errors";
  view.render();

  const head = byTag(dom, "h4", "careless");
  assert.equal(head.meta.tag, "h4", "the group is a real heading");
  assert.equal(head.meta.attrs.id, "qt-ins-group-careless");
  const list = byClass(dom, "qt-ins-notes").at(-1);
  assert.ok(list, "the group's notes are a list");
  assert.equal(list.meta.tag, "ul");
  assert.equal(list.meta.attrs.id, "qt-ins-notes-careless");
  assert.equal(inside(list, (own) => own.meta.tag === "li").length, 8, "eight notes are shown first");

  const box = byClass(dom, "qt-ins-group").at(-1);
  assert.equal(box.meta.attrs.role, "group");
  assert.equal(box.meta.attrs["aria-labelledby"], "qt-ins-group-careless");

  const more = byButton(dom, "Show all 9");
  assert.ok(more, "the rest are behind a disclosure");
  assert.equal(more.meta.attrs["aria-expanded"], "false");
  assert.equal(more.meta.attrs["aria-controls"], "qt-ins-notes-careless");

  fire(more, "click");
  assert.equal(inside(byClass(dom, "qt-ins-notes").at(-1), (own) => own.meta.tag === "li").length, 9);
  const fewer = byButton(dom, "Show fewer");
  assert.equal(fewer.meta.attrs["aria-expanded"], "true", "the open disclosure says it is open");
  assert.equal(fewer.focused, true, "the toggle keeps the keyboard");

  fire(fewer, "click");
  assert.equal(inside(byClass(dom, "qt-ins-notes").at(-1), (own) => own.meta.tag === "li").length, 8);
  assert.equal(byButton(dom, "Show all 9").meta.attrs["aria-expanded"], "false");
});
