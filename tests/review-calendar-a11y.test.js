"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const C = T.reviewCalendar;
const { ReviewCalendarView } = require("../src/review-calendar-view");

function note(path, fm) {
  return { file: { path, basename: path.replace(/^.*\//, "").replace(/\.md$/i, "") }, fm: fm || {} };
}

async function mountedCalendar() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.reviewCalendarSnapshot = () =>
    C.buildReviewForecast({
      notes: [note("Notes/A.md", { tags: ["review"], attempts: 1, next_review: "2026-12-05" })],
      cards: [],
      today: "2026-12-05",
      days: 400,
      settings: { noteMinutes: 2, cardMinutes: 2, showCards: true },
      sets: [{ name: "Review", folders: ["Notes"], tags: ["review"], priority: "normal" }],
    });
  const dom = makeDom();
  const view = new ReviewCalendarView({ app }, plugin);
  view.contentEl = dom.root;
  await view.onOpen();
  return { dom, view };
}

const find = (node, predicate, out) => {
  const hits = out || [];
  for (const child of node.children || []) {
    if (predicate(child)) hits.push(child);
    find(child, predicate, hits);
  }
  return hits;
};

test("review calendar: every day strip marks the selected day as pressed", async () => {
  const { view } = await mountedCalendar();
  const cells = find(view.contentEl, (el) => el.classes && el.classes.has("qt-review-calendar-cell"));
  const pressed = cells.filter((cell) => cell.getAttribute("aria-pressed") === "true");
  assert.equal(pressed.length, 1, "exactly one cell is pressed");
  assert.equal(pressed[0].getAttribute("data-date"), view.selected, "the pressed cell is the selected day");
  assert.equal(cells.filter((cell) => cell.getAttribute("aria-pressed") === "false").length, cells.length - 1);

  const week = find(view.contentEl, (el) => el.classes && el.classes.has("qt-review-calendar-day"));
  assert.equal(week.filter((cell) => cell.getAttribute("aria-pressed") === "true").length, 1, "the week strip agrees");

  view.selectDay(cells.find((cell) => cell.getAttribute("data-date") !== view.selected).getAttribute("data-date"), "");
  const after = find(view.contentEl, (el) => el.classes && el.classes.has("qt-review-calendar-cell"));
  const nowPressed = after.filter((cell) => cell.getAttribute("aria-pressed") === "true");
  assert.equal(nowPressed.length, 1);
  assert.equal(nowPressed[0].getAttribute("data-date"), view.selected);
});

test("review calendar: the selected day is announced through one node that survives the repaint", async () => {
  const { view } = await mountedCalendar();
  const statuses = () => find(view.contentEl, (el) => el.classes && el.classes.has("qt-sr-only"));
  const first = statuses().find((el) => (el.getAttribute && el.getAttribute("role")) === "status");
  assert.ok(first, "the calendar keeps a status node");
  assert.equal(first.getAttribute("aria-live"), "polite");
  assert.match(first.meta.text, /: (nothing due|\d+ items? due)\.$/, "it says what the selected day holds");

  const before = first.meta.text;
  const other = find(view.contentEl, (el) => el.classes && el.classes.has("qt-review-calendar-cell")).find(
    (cell) => cell.getAttribute("data-date") !== view.selected,
  );
  view.selectDay(other.getAttribute("data-date"), "");
  const again = statuses().find((el) => (el.getAttribute && el.getAttribute("role")) === "status");
  assert.equal(again, first, "the same node is moved into the new paint, not recreated");
  assert.notEqual(again.meta.text, before, "the announcement follows the selection");
});
