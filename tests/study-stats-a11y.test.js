"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");

const { T } = load();
const S = T.studyStats;

function statsData() {
  return S.buildStudyStats({
    cards: [],
    questions: [
      {
        file: { path: "Questions/q.md", basename: "q" },
        fm: { title: "Question", history: ["2026-10-30|correct|12|A|1||q|", "2026-11-02|incorrect|20|B|2||q|"] },
      },
    ],
    notes: [],
    now: new Date(2026, 10, 4, 12),
    settings: { heatmapWeeks: 4 },
    fsrsRetention: 0.9,
  });
}

async function render() {
  const data = statsData();
  const dom = makeDom();
  const view = new T.StudyStatsView({}, { studyStatsEnabled: () => true, studyStatsSnapshot: () => data });
  view.contentEl = dom.root;
  view.render();
  return { dom, view, data };
}

const byClass = (dom, cls) =>
  dom.all.filter((own) => own.meta && typeof own.meta.cls === "string" && own.meta.cls.split(/\s+/).includes(cls));

test("study statistics: the KPI row reads in Title Case like the headings beside it", async () => {
  const { dom } = await render();
  const labels = byClass(dom, "qt-study-stat-label").map((own) => own.meta.text);
  assert.deepEqual(labels, ["Reviews", "Card reviews", "Study days", "Memory now", "Leeches"]);
});

test("study statistics: a future heatmap day is not a control and says what it is", async () => {
  const { dom } = await render();
  const cells = byClass(dom, "qt-study-stats-heatmap-cell");
  const future = cells.filter((own) => own.classes.has("is-future"));
  assert.ok(future.length, "the window reaches into days that have not happened");
  for (const cell of future) {
    assert.equal(cell.meta.attrs["aria-disabled"], "true", "the day is marked unavailable");
    assert.match(cell.meta.attrs["aria-label"], /future day, nothing recorded yet/);
    assert.equal(cell.meta.attrs.role, "gridcell", "it is a cell of the chart, not a control");
    assert.equal(cell.meta.attrs.tabindex, undefined, "and it is not a keyboard stop");
    assert.equal(cell.handlers.length, 0, "nothing is wired to it");
  }
  const past = cells.filter((own) => !own.classes.has("is-future"));
  assert.ok(past.length);
  for (const cell of past) {
    assert.equal(cell.meta.attrs.role, "gridcell");
    assert.equal(cell.meta.attrs.tabindex, "0");
    assert.match(cell.meta.attrs["aria-label"], /^[A-Z][a-z]{2} \d{1,2}: \d+ review/, "the day is written, not keyed");
    assert.doesNotMatch(cell.meta.attrs["aria-label"], /\d{4}-\d{2}-\d{2}/, "no ISO date in the reading");
  }
});

test("study statistics: the selected heatmap day is stated in words, and an unreviewed day says so", async () => {
  const { dom, view } = await render();
  assert.equal(view.selectedHeatDay, "", "no day is selected before the first click");
  const past = byClass(dom, "qt-study-stats-heatmap-cell").filter((own) => !own.classes.has("is-future"));
  const empty = past.find((own) => /: 0 reviews/.test(own.meta.attrs["aria-label"]));
  assert.ok(empty, "a day with no reviews is drawn");
  empty.handlers.filter((entry) => entry.ev === "click").forEach((entry) => entry.fn({}));
  assert.equal(view.selectedHeatDay, empty.meta.attrs["data-date"], "clicking opens that day");
  const panel = byClass(dom, "qt-study-stats-day-detail").at(-1);
  assert.ok(panel, "the detail panel opens");
  const text = panel.children.map((child) => child.__own.meta.text).join(" ");
  assert.match(text, /No reviews recorded on [A-Z][a-z]{2} \d{1,2}\./, "the empty day is named in words");
  assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/);

  const stats = byClass(dom, "qt-study-stats-heatmap-cell").filter((own) => !own.classes.has("is-future"));
  const again = stats.find((own) => own.meta.attrs["data-date"] === view.selectedHeatDay);
  again.handlers.filter((entry) => entry.ev === "click").forEach((entry) => entry.fn({}));
  assert.equal(view.selectedHeatDay, "", "clicking the same day closes it");
});
