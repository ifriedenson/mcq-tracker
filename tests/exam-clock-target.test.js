"use strict";
/*
 * The pause/resume control beside the exam clock is an icon-only button. The
 * render pass in a real Obsidian window measured it 22 px wide, under WCAG
 * 2.5.8's 24 px minimum target; these guards keep both axes at or above it.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");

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

test("the exam clock's pause target meets the 24 px minimum", () => {
  const rule = block(".qt-exam-clock .qt-icon-btn");
  assert.ok(px(rule, "min-width") >= 24, `min-width is ${px(rule, "min-width")}px`);
  assert.ok(px(rule, "min-height") >= 24, `min-height is ${px(rule, "min-height")}px`);
});

test("the mobile practice bar keeps its 44 px target", () => {
  const rule = block(".qt-mobile .qt-m-bar .qt-icon-btn");
  assert.ok(px(rule, "min-width") >= 44);
});
