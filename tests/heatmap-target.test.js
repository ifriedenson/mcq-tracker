"use strict";
/*
 * The statistics heatmap's day cells are real controls: each non-future cell is
 * a focusable gridcell that opens the day. A rendered pass found them 12 px,
 * under WCAG 2.5.8's 24 px minimum target, and the 26-week strip scrolls, so
 * the grid itself has to be a keyboard stop that says the strip scrolls.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const source = fs.readFileSync(path.join(__dirname, "..", "src", "study-stats-view.js"), "utf8");

function block(selector) {
  const index = css.indexOf(selector + " {");
  assert.ok(index >= 0, `${selector} is present`);
  return css.slice(index, css.indexOf("}", index));
}

function px(source, property) {
  const m = new RegExp(`${property}:\\s*([\\d.]+)px`).exec(source);
  assert.ok(m, `${property} is a px value`);
  return Number(m[1]);
}

test("the heatmap day cell meets the 24 px minimum target", () => {
  const rule = block(".qt-study-stats-heatmap-cell");
  assert.ok(px(rule, "min-width") >= 24, `min-width is ${px(rule, "min-width")}px`);
  assert.ok(px(rule, "min-height") >= 24, `min-height is ${px(rule, "min-height")}px`);
  assert.match(rule, /cursor: pointer/, "the cell is still a control");
});

test("a future day stays a non-focusable reading", () => {
  const future = block(".qt-study-stats-heatmap-cell.is-future");
  assert.match(future, /cursor: default/, "a future day is not a click target");
  const branch = source.slice(source.indexOf("if (day.future)"), source.indexOf("cell.setAttr(\"aria-label\", tp(\"study-stats-view_0038\""));
  assert.match(branch, /aria-disabled/, "and it still says it is disabled");
  assert.doesNotMatch(branch, /makeKeyboardClickable/, "and it is never made a stop");
});

test("the scrolling heatmap grid is a keyboard stop that says it scrolls", () => {
  assert.match(source, /grid\.setAttr\("tabindex", "0"\)/, "the grid takes focus so arrow keys scroll it");
  assert.match(source, /grid\.setAttr\("aria-describedby", hintId\)/, "focus reads the scroll sentence");
  assert.match(source, /t\("study-stats-view_0012"\)/, "the sentence exists");
  assert.equal(require("../src/i18n-en")["study-stats-view_0012"], "Scroll sideways to see earlier weeks.");
  const rule = block(".qt-study-stats-heatmap");
  assert.match(rule, /overflow-x: auto/, "and the strip really scrolls");
});

test("the 360 px stats floor is reset before a narrow pane reaches it", () => {
  const floor = block(".qt-screen .qt-study-stats-row");
  assert.equal(px(floor, "min-width"), 360, "the wide-layout floor exists");
  const resetAt = css.indexOf("min-width: 0;", css.indexOf(".qt-screen .qt-study-stats-row {", css.indexOf(".qt-screen .qt-study-stats-row {") + 1));
  assert.ok(resetAt > 0, "a later stats-row rule resets the floor");
  const before = css.slice(0, resetAt);
  const query = before.lastIndexOf("@container qt-screen (max-width:");
  assert.ok(query > 0, "the reset sits inside a container query");
  assert.match(before.slice(query, query + 60), /max-width: 460px/, "the container query covers a 360 px pane");
});
