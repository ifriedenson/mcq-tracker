"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");

const { T } = load();

const enCatalogue = require("../src/i18n-en.js");

const q = (path, fm) => ({ file: { path, basename: path.split("/").pop().replace(/\.md$/, "") }, fm: Object.assign({ question_id: "Q" }, fm) });

function data() {
  const questions = [
    q("Q/bio.md", {
      course: "Biology",
      skill: "cells",
      attempts: 4,
      correct_count: 2,
      history: ["2026-10-20|correct|10|A|1|", "2026-10-22|incorrect|10|B|2|", "2026-10-26|incorrect|10|C|1|", "2026-10-27|correct|10|A|1|"],
    }),
    q("Q/bio2.md", { course: "Biology", skill: "enzymes", attempts: 2, correct_count: 1, history: ["2026-10-21|incorrect|10|B|1|", "2026-10-27|correct|10|A|1|"] }),
  ];
  const dash = T.buildDashboard({
    questions,
    cards: [],
    studyLog: { sessions: [{ date: "2026-10-27", minutes: 40, course: "Biology" }], dailyGoalMinutes: 60 },
    today: "2026-10-28",
  });
  dash.calibration = T.buildCalibration(questions, ["Guessing", "Unsure", "Confident"]);
  dash.mastery = T.buildMastery(questions);
  return dash;
}

const byClass = (dom, cls) =>
  dom.all.filter((own) => own.meta && typeof own.meta.cls === "string" && own.meta.cls.split(/\s+/).includes(cls));

function inside(record, predicate, out = []) {
  for (const child of record.children || []) {
    const own = child.__own;
    if (predicate(own)) out.push(own);
    inside(own, predicate, out);
  }
  return out;
}

test("the dashboard embed titles itself with a heading above the sections", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "overview", title: "Bio dashboard" });
  const title = dom.all.find((own) => own.meta.tag === "h2" && own.meta.text === "Bio dashboard");
  assert.ok(title, "the embed title is a heading, not a div");
  const sections = dom.all.filter((own) => own.meta.tag === "h3").map((own) => own.meta.text);
  assert.ok(sections.includes("Study heatmap"), "the sections sit under it");
  assert.equal(dom.all.filter((own) => own.meta.cls === "qt-dash-embed-title" && own.meta.tag !== "h2").length, 0);
});

test("the heatmap reads days as dates, keeps future days out of the reading and hides the legend swatches", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "heatmap" });
  const cells = byClass(dom, "qt-dash-day").filter((own) => !own.classes.has("is-level-0") || own.meta.attrs);
  const dated = cells.filter((own) => own.meta.attrs && own.meta.attrs["aria-label"]);
  assert.ok(dated.length > 0, "past days carry a reading");
  for (const cell of dated) {
    assert.doesNotMatch(cell.meta.attrs["aria-label"], /\d{4}-\d{2}-\d{2}/, "no ISO date in the reading");
    assert.match(cell.meta.attrs["aria-label"], /^[A-Z][a-z]{2} \d{1,2}: /, "the day is written, not keyed");
  }
  assert.ok(
    dated.some((cell) => /^Oct 27: 40 study minutes/.test(cell.meta.attrs["aria-label"])),
    "the day with the logged session says so in words"
  );
  const future = cells.filter((own) => own.classes.has("is-future"));
  assert.ok(future.length > 0, "the window reaches into days that have not happened");
  for (const cell of future) {
    assert.equal(cell.meta.attrs["aria-hidden"], "true", "a future day is decoration");
    assert.equal(cell.meta.attrs["aria-label"], undefined, "and it is not read as a zero");
  }
  const legend = byClass(dom, "qt-dash-legend").at(-1);
  const swatches = inside(legend, (own) => own.classes.has("qt-dash-day"));
  assert.equal(swatches.length, 5);
  for (const swatch of swatches) assert.equal(swatch.meta.attrs["aria-hidden"], "true", "the colour key is decoration");
});

test("the retention columns name their week instead of relying on a tooltip", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "retention" });
  const columns = byClass(dom, "qt-trend-col");
  assert.ok(columns.length > 0, "the retention chart is drawn");
  for (const column of columns) {
    assert.equal(column.meta.attrs.role, "img");
    assert.ok(column.meta.attrs["aria-label"], "each column reads as a sentence");
    assert.equal(column.meta.attrs["aria-label"], column.meta.attrs.title, "the tooltip and the reading agree");
    assert.doesNotMatch(column.meta.attrs["aria-label"], /\d{4}-\d{2}-\d{2}/);
    assert.match(column.meta.attrs["aria-label"], /review attempts?/);
  }
  // i18n: the column reading is built with tp(), so one attempt reads singular.
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "analytics-embed.js"), "utf8");
  assert.ok(source.includes('tp("analytics-embed_retention_attempt"'), "the retention reading pluralizes through the catalogue");
  assert.equal(enCatalogue["analytics-embed_retention_attempt.one"], "{count} review attempt");
  assert.equal(enCatalogue["analytics-embed_retention_attempt.other"], "{count} review attempts");
});

test("every practice button in the embed names the row it starts", () => {
  const dom = makeDom();
  const started = [];
  T.renderDashboardEmbed(dom.root, data(), { metric: "weak" }, { onPractice: (field, value) => started.push({ field, value }) });
  const buttons = dom.all.filter((own) => own.meta.tag === "button" && own.meta.text === "Practice");
  assert.ok(buttons.length > 0, "the weak-spot rows draw a practice button");
  for (const button of buttons) {
    assert.match(button.meta.attrs["aria-label"], /^Practice skill: /, "the name leads with the visible word and the row");
  }
  const first = buttons[0];
  first.handlers.filter((entry) => entry.ev === "click").forEach((entry) => entry.fn({}));
  assert.equal(started.length, 1);
  assert.equal(started[0].field, "skill");
  assert.ok(first.meta.attrs["aria-label"].endsWith(started[0].value));
});

test("every meter in the embed is a progressbar with its own values", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "overview" });
  const bars = dom.all.filter((own) => own.meta.attrs && own.meta.attrs.role === "progressbar");
  assert.ok(bars.length >= 3, "calibration, weak spots and courses all draw bars");
  for (const bar of bars) {
    assert.equal(bar.meta.attrs["aria-valuemin"], "0");
    assert.equal(bar.meta.attrs["aria-valuemax"], "100");
    assert.match(bar.meta.attrs["aria-valuenow"], /^\d+$/);
    assert.ok(bar.meta.attrs["aria-label"], "each bar is named by its row");
  }
  assert.ok(bars.some((bar) => /accuracy/.test(bar.meta.attrs["aria-label"])));
  assert.ok(bars.some((bar) => /study time/.test(bar.meta.attrs["aria-label"])));
});

test("the mastery trend and bar read as sentences, and the skips hint has no markdown", () => {
  const dom = makeDom();
  const withTrend = data();
  withTrend.masteryTrend = { hasComparison: true, direction: "up", delta: 1, text: "+1 mastered vs the previous window." };
  T.renderDashboardEmbed(dom.root, withTrend, { metric: "mastery" });
  const heading = dom.all.find((own) => own.meta.tag === "h3" && /^Question mastery/.test(String(own.meta.text)));
  const arrow = inside(heading, (own) => own.classes.has("qt-mastery-arrow")).at(-1);
  assert.ok(arrow, "the trend is drawn");
  assert.equal(arrow.meta.attrs.role, "img");
  assert.equal(arrow.meta.attrs["aria-label"], heading.meta.attrs.title, "the arrow is read as its sentence");

  const stack = byClass(dom, "qt-progress-stack").at(-1);
  assert.equal(stack.meta.attrs.role, "img");
  assert.match(stack.meta.attrs["aria-label"], /question/);
  const segments = inside(stack, (own) => own.classes.has("qt-progress-seg"));
  assert.ok(segments.length);
  for (const segment of segments) assert.equal(segment.meta.attrs["aria-hidden"], "true");

  const skips = makeDom();
  T.renderDashboardEmbed(skips.root, data(), { metric: "skips" });
  const hint = skips.texts().find((text) => /No logged skips yet/.test(text));
  assert.ok(hint, "the empty skips hint is drawn");
  assert.doesNotMatch(hint, /\*\*/, "no literal markdown reaches the reader");
  assert.match(hint, /Don’t know/);
});
