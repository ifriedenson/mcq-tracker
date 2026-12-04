"use strict";
/*
 * Stimulus MCQs rendered end to end and measured by a real layout engine.
 *
 * Each case is produced by the shipping views (PracticeView renders the
 * question, its passage tab, the armed answer bar and the review page;
 * TestView renders the timed test), serialized into an Obsidian-shaped leaf
 * with the plugin's own styles.css and measured in headless Chromium at a
 * phone width and a desktop width.
 *
 * The assertions are observable: the document does not scroll sideways, the
 * stimulus, its pane and the question scroller stay inside their own box, the
 * practice bar and the armed answer bar stay on screen, a wide image is capped
 * to the pane, and no answer choice's text runs under its letter label.
 *
 * The cases run only when QT_CHROME (or CHROME) points at a browser, and they
 * give up after four minutes, so a machine that merely has a Chrome installed
 * cannot turn `npm test` into a stalled browser session.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const MOBILE = { mobile: true, width: 390, height: 844 };
const DESKTOP = { mobile: false, width: 1280, height: 900 };
const KINDS = ["long-passage", "wide-table", "wide-image", "long-choices"];

const CASES = [];
for (const kind of KINDS) {
  for (const state of ["question", "passage", "armed", "review", "review-passage"]) {
    CASES.push(Object.assign({ kind, state, label: `phone ${state}` }, MOBILE));
  }
  CASES.push(Object.assign({ kind, state: "question", label: "desktop question" }, DESKTOP));
  CASES.push(Object.assign({ kind, state: "test", surface: "exam", label: "exam phone" }, MOBILE));
  CASES.push(Object.assign({ kind, state: "test", surface: "exam", label: "exam desktop" }, DESKTOP));
}

test("stimulus practice and timed tests stay inside the pane and keep their bar", { timeout: 240000 }, async (t) => {
  if (!process.env.QT_CHROME && !process.env.CHROME) {
    t.skip("set QT_CHROME to a chrome/chrome-headless-shell binary to run the layout harness");
    return;
  }
  const browser = await import(path.join("..", "tools", "stimulus-render", "browser.mjs"));
  if (!browser.chromePath()) {
    t.skip("no Chromium found; set QT_CHROME to a chrome/chrome-headless-shell binary");
    return;
  }
  const fixtures = await import(path.join("..", "tools", "stimulus-render", "fixtures.mjs"));
  const results = await fixtures.measureBatch(CASES);
  assert.equal(results.length, CASES.length, "every fixture and surface was measured");

  const failures = [];
  for (const item of results) {
    for (const problem of fixtures.stimulusProblems(item.metrics, { width: item.width })) {
      failures.push(`${item.kind} · ${item.label}: ${problem}`);
    }
  }
  // Eight columns with long cell text cannot fit 390 px readably: the table
  // must scroll inside its wrapper instead of squeezing every word to letters.
  const tables = results.filter((item) => item.kind === "wide-table" && item.width <= 480 && item.metrics.table && item.metrics.table.w > 0);
  assert.equal(tables.length, 3, "the passage tab, the review passage and the timed test measured the wide table");
  for (const item of tables) {
    const { table } = item.metrics;
    assert.ok(table.w > table.wrap.clientWidth + 1,
      `${item.label}: the wide table fits ${table.wrap.clientWidth}px instead of scrolling`);
    assert.ok(table.minCellWidth >= 48,
      `${item.label}: a table column shrank to ${table.minCellWidth}px`);
  }
  assert.deepEqual(failures, [], `${failures.length} measured layout problem(s)`);
});
