#!/usr/bin/env node
"use strict";
/*
 * Four rounds of glyph-to-Lucide swaps turned text like "×" and "+" into SVG
 * icons. A button keeps a name in the accessibility tree only if the swap left
 * an aria-label, a title, or a visible text child behind; an SVG alone is
 * announced as "button". Nothing in the suite could see that, because the state
 * assertions only checked which icon was painted.
 *
 * This scans every button construction in src/ and fails when one receives an
 * icon and has neither a name attribute nor text. It is a source scan rather
 * than a mounted DOM pass so it covers all 390 modules, including surfaces no
 * test opens; the trade-off, stated plainly, is that it reads the sixteen lines
 * after `createEl("button", …)`, so a button whose icon is added by a helper
 * called much later is outside its reach.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
const WINDOW = 16;

const ICON_CALL = /setIcon\(|taskIcon\(|paintIcon\(/;
const NAME = /aria-label|ariaLabel|title:/;
// A visible text child is a name, whether it is a literal or a label variable;
// a placeholder `text: ""` is not a name.
const TEXT_CHILD = /\btext:\s*(?:["'`][^"'`]|[A-Za-z_$[{])/;

function scan() {
  const failures = [];
  let iconButtons = 0;
  for (const file of fs.readdirSync(SRC).filter((name) => name.endsWith(".js"))) {
    const lines = fs.readFileSync(path.join(SRC, file), "utf8").split("\n");
    lines.forEach((line, index) => {
      if (!/createEl\((["'])button\1/.test(line)) return;
      const window = lines.slice(index, index + WINDOW).join("\n");
      if (!ICON_CALL.test(window)) return;
      iconButtons += 1;
      if (NAME.test(window) || TEXT_CHILD.test(window)) return;
      failures.push(`${file}:${index + 1} ${line.trim().slice(0, 80)}`);
    });
  }
  return { failures, iconButtons };
}

test("every icon-only button carries an accessible name", () => {
  const { failures, iconButtons } = scan();
  assert.deepEqual(failures, [], "icon-only buttons with no aria-label, title or text");
  // The scan must not go quiet: roughly seventy buttons receive an icon today.
  assert.ok(iconButtons >= 40, "the icon-button scan found only " + iconButtons + " buttons; its detection drifted");
});

test("the scan sees a nameless icon button", () => {
  // The detector itself is pinned: if this stops matching, the guard above is
  // passing for the wrong reason.
  const sample = [
    'const b = bar.createEl("button", { cls: "qt-x" });',
    'setIcon(b, "x");',
  ].join("\n");
  const window = sample;
  assert.ok(/createEl\((["'])button\1/.test(sample));
  assert.ok(ICON_CALL.test(window));
  assert.ok(!NAME.test(window));
  assert.ok(!TEXT_CHILD.test(window));
});
