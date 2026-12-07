"use strict";
/*
 * The embed's 26-week heatmap measured as 187 divs with aria-label but no role
 * and no tabindex. A reading-view chart is now one focusable group with a
 * written summary, and its days are labelled images rather than 187 tab stops.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");

const enCatalogue = require("../src/i18n-en.js");

const { T } = load();

function data() {
  const questions = [
    {
      file: { path: "Q/bio.md", basename: "bio" },
      fm: {
        question_id: "Q",
        course: "Biology",
        attempts: 4,
        correct_count: 2,
        history: ["2026-10-20|correct|10|A|1|", "2026-10-22|incorrect|10|B|2|", "2026-10-26|incorrect|10|C|1|", "2026-10-27|correct|10|A|1|"],
      },
    },
  ];
  return T.buildDashboard({
    questions,
    cards: [],
    studyLog: { sessions: [{ date: "2026-10-27", minutes: 40, course: "Biology" }], dailyGoalMinutes: 60 },
    today: "2026-10-28",
  });
}

const byClass = (dom, cls) =>
  dom.all.filter((own) => own.meta && typeof own.meta.cls === "string" && own.meta.cls.split(/\s+/).includes(cls));
const inside = (record, predicate, out = []) => {
  for (const child of record.children || []) {
    const own = child.__own;
    if (predicate(own)) out.push(own);
    inside(own, predicate, out);
  }
  return out;
};

test("dashboard embed: the heatmap is one focusable group with a written summary", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "heatmap" });
  const heat = byClass(dom, "qt-dash-heat")[0];
  assert.ok(heat, "the heatmap is drawn");
  assert.equal(heat.meta.attrs.role, "group");
  assert.equal(heat.meta.attrs.tabindex, "0", "one stop reaches the chart");
  assert.match(heat.meta.attrs["aria-label"], /^Study heatmap, last \d+ weeks: \d+ active day/);
  assert.match(heat.meta.attrs["aria-label"], /logged minute/);
});

test("dashboard embed: days are labelled images, and future days stay decoration", () => {
  const dom = makeDom();
  T.renderDashboardEmbed(dom.root, data(), { metric: "heatmap" });
  const heat = byClass(dom, "qt-dash-heat")[0];
  const days = inside(heat, (own) => own.classes.has("qt-dash-day"));
  assert.ok(days.length >= 84, "twelve weeks of days are drawn");
  const future = days.filter((own) => own.classes.has("is-future"));
  const past = days.filter((own) => !own.classes.has("is-future"));
  assert.ok(future.length > 0 && past.length > 0);
  for (const day of past) {
    assert.equal(day.meta.attrs.role, "img", "a day is a labelled reading");
    assert.match(day.meta.attrs["aria-label"], /^\w{3} \d{1,2}: \d+ study minutes?, \d+ attempts?$/);
    assert.equal(day.meta.attrs.tabindex, undefined, "and it is not one of 187 tab stops");
  }
  for (const day of future) {
    assert.equal(day.meta.attrs["aria-hidden"], "true");
    assert.equal(day.meta.attrs.role, undefined);
    assert.equal(day.meta.attrs["aria-label"], undefined);
  }
  const stops = days.filter((day) => day.meta.attrs.tabindex !== undefined);
  assert.equal(stops.length, 0, "only the group is a stop");
  // i18n: the reading is built with tp(), so one day/minute reads singular.
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "analytics-embed.js"), "utf8");
  assert.ok(source.includes('tp("analytics-embed_day_attempt"'), "the day reading pluralizes through the catalogue");
  assert.equal(enCatalogue["analytics-embed_day_attempt.one"], "{count} attempt");
  assert.equal(enCatalogue["analytics-embed_day_attempt.other"], "{count} attempts");
  assert.equal(enCatalogue["analytics-embed_day_minute.one"], "{count} study minute");
  assert.equal(enCatalogue["analytics-embed_day_minute.other"], "{count} study minutes");
});
