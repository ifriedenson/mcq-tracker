"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");

function blockAt(marker) {
  const start = css.indexOf(marker);
  assert.ok(start >= 0, `missing ${marker}`);
  let depth = 0;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${marker}`);
}

test("laptop layout: the 701-1100 px container query covers the cramped views", () => {
  const laptop = blockAt("@container (min-width: 701px) and (max-width: 1100px)");
  for (const selector of [
    ".qt-ins-row",
    ".qt-ref-tabs",
    ".qt-ref-canvas",
    ".qt-assignment-task-actions",
  ]) {
    assert.ok(laptop.includes(selector), `${selector} is not in the laptop container query`);
  }
  assert.doesNotMatch(
    laptop,
    /\.qt-split \{[^}]*grid-template-rows/,
    "the exam panes keep two full-height columns at laptop widths: a 42% passage row cut a long source off mid-line",
  );
});

test("laptop layout: a long passage keeps its pane full height and the exam chrome wraps", () => {
  const stack = blockAt("@container (max-width: 700px)");
  assert.match(stack, /\.qt-split \{[^}]*grid-template-rows: minmax\(0, 38%\)/, "only the narrowest panes stack the passage above the question");
  assert.match(stack, /\.qt-split-handle \{\s*display: none/, "the drag handle is hidden where the panes stack");
  const chrome = blockAt("@container (max-width: 1100px)");
  assert.match(chrome, /\.qt-exam-bar \{[^}]*flex-wrap: wrap/, "the exam header wraps by pane width");
  assert.match(chrome, /\.qt-exam-foot \{[^}]*flex-wrap: wrap/, "the answer bar wraps by pane width");
  assert.match(chrome, /\.qt-exam-foot \.qt-foot-right \{[^}]*margin-left: auto/, "the answer actions stay right-aligned once they wrap");
});

test("narrow panes: long stimulus content wraps or scrolls instead of bursting the pane", () => {
  const stack = blockAt("@container (max-width: 700px)");
  assert.match(stack, /\.qt-pane \{[^}]*min-width: 0/, "stacked panes can shrink to the pane width");
  assert.match(css, /\.qt-choice,\s*\.qt-choice-text \{[^}]*min-width: 0/, "choice text can shrink beside its letter");
  assert.match(css, /\.qt-table-wrap \{[^}]*overflow-x: auto/, "a wrapped stimulus table scrolls instead of bursting the pane");
  assert.match(css, /\.qt-stimulus pre,[\s\S]*?white-space: pre-wrap/, "pre blocks wrap instead of bursting the pane");
});

test("laptop layout: the passage seam is a custom property the stacked rules can drop", () => {
  assert.match(
    css,
    /\.qt-split \{[^}]*grid-template-columns: minmax\(0, var\(--qt-split, 50%\)\)/,
    "a dragged seam feeds the columns through --qt-split",
  );
  const stack = blockAt("@container (max-width: 700px)");
  assert.match(stack, /\.qt-split \{[^}]*grid-template-columns: minmax\(0, 1fr\)/, "the stacked split sets its own columns");
});

test("laptop layout: dashboard stats use deliberate laptop columns", () => {
  const mid = blockAt("@container (min-width: 701px) and (max-width: 899px)");
  assert.match(mid, /\.qt-dash-stats \{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  const wide = blockAt("@container (min-width: 900px) and (max-width: 1100px)");
  assert.match(wide, /\.qt-dash-stats \{[^}]*repeat\(5, minmax\(0, 1fr\)\)/);
});

test("laptop layout: card, reference and assignment rows can wrap", () => {
  assert.match(css, /\.qt-cards-tools \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\.qt-ref-tabs \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\.qt-assignment-task \{[^}]*flex-wrap: wrap/);
  assert.doesNotMatch(css, /\.qt-assignment-task-title \{[^}]*white-space: nowrap/);
});
