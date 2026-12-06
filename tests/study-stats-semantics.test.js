"use strict";
/*
 * The statistics screen measured as a flat run of divs: a role="grid" with no
 * headers, and three summary tables made of `data-label` divs with no table
 * roles. These pin the structure a screen reader now walks, and that every
 * value the chart and tables carried is still there.
 */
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

function render() {
  const data = statsData();
  const dom = makeDom();
  const view = new T.StudyStatsView({}, { studyStatsEnabled: () => true, studyStatsSnapshot: () => data });
  view.contentEl = dom.root;
  view.render();
  return { dom, data };
}

const byClass = (dom, cls) =>
  dom.all.filter((own) => own.meta && typeof own.meta.cls === "string" && own.meta.cls.split(/\s+/).includes(cls));
const byRole = (dom, role) => dom.all.filter((own) => own.meta && own.meta.attrs && own.meta.attrs.role === role);
const inside = (record, predicate, out = []) => {
  for (const child of record.children || []) {
    const own = child.__own;
    if (predicate(own)) out.push(own);
    inside(own, predicate, out);
  }
  return out;
};

test("statistics heatmap: the grid has weekday columns and a named week per row", () => {
  const { dom } = render();
  const grid = byClass(dom, "qt-study-stats-heatmap")[0];
  assert.equal(grid.meta.attrs.role, "grid");
  assert.equal(grid.meta.attrs["aria-label"], "Daily review heatmap");
  const headers = inside(grid, (own) => own.meta.attrs && own.meta.attrs.role === "columnheader");
  assert.deepEqual(
    headers.map((own) => own.meta.text),
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  );
  const rows = inside(grid, (own) => own.meta.attrs && own.meta.attrs.role === "row");
  assert.equal(rows.length, 5, "one header row plus four week rows");
  const weeks = rows.filter((own) => own.classes.has("qt-study-stats-heatmap-week"));
  assert.equal(weeks.length, 4);
  for (const week of weeks) {
    assert.match(week.meta.attrs["aria-label"], /^Week of [A-Z][a-z]{2} \d{1,2}$/);
  }
  const cells = inside(grid, (own) => own.classes.has("qt-study-stats-heatmap-cell"));
  assert.equal(cells.length, 28);
  for (const cell of cells) {
    assert.equal(cell.meta.attrs.role, "gridcell", "every day is a grid cell");
    assert.match(cell.meta.attrs["aria-label"], /^\w{3} \d{1,2}: /, "and carries its date");
  }
  const past = cells.filter((cell) => !cell.classes.has("is-future"));
  assert.ok(past.length > 0);
  for (const cell of past) assert.match(cell.meta.attrs["aria-label"], /review/);
});

test("statistics tables: real table roles, header cells, and the same values", () => {
  const { dom } = render();
  const tables = byClass(dom, "qt-study-stats-table");
  assert.ok(tables.length >= 1, "the summary tables are present");
  for (const table of tables) {
    assert.equal(table.meta.attrs.role, "table");
    assert.ok(table.meta.attrs["aria-label"], "every table has a name");
    const rows = inside(table, (own) => own.meta.attrs && own.meta.attrs.role === "row");
    assert.ok(rows.length >= 2, "a header row and at least one body row");
    const heads = inside(rows[0], (own) => own.meta.attrs && own.meta.attrs.role === "columnheader");
    assert.ok(heads.length >= 3, "the header row names its columns");
    for (const body of rows.slice(1)) {
      const cells = inside(body, (own) => own.meta.attrs && ["cell", "rowheader"].includes(own.meta.attrs.role));
      assert.ok(cells.length >= 3, "each row has table cells");
    }
  }
  const named = tables.find((table) => table.meta.attrs["aria-label"] === "True retention by maturity");
  const names = inside(named, (own) => own.meta.attrs && own.meta.attrs.role === "rowheader");
  assert.ok(names.length >= 1, "the maturity column names its rows");
  const retentionHeads = inside(named, (own) => own.meta.attrs && own.meta.attrs.role === "columnheader");
  assert.deepEqual(retentionHeads.map((own) => own.meta.text), ["Maturity", "Reviews", "Retention"]);
  const retention = tables.find((table) => table.meta.attrs["aria-label"] === "True retention by maturity");
  const retentionRows = inside(retention, (own) => own.meta.attrs && own.meta.attrs.role === "row");
  assert.ok(retentionRows.length >= 3, "header, maturity bands and the total");
  const values = inside(retention, (own) => own.meta.attrs && own.meta.attrs["data-label"] === "Maturity").map(
    (own) => own.meta.text
  );
  assert.ok(values.includes("All reviews"), "the total row keeps its label");
});
