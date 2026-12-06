"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");

test("the design token layer defines every foundation family", () => {
  for (const prefix of [
    "--qt-type-",
    "--qt-space-",
    "--qt-radius-",
    "--qt-shadow-",
    "--qt-duration-",
    "--qt-ease-",
  ]) {
    assert.match(css, new RegExp(prefix), `${prefix} tokens are present`);
  }
  assert.match(css, /--qt-type-2xs:/);
  assert.match(css, /--qt-type-5xl:/);
  assert.match(css, /--qt-space-16:/);
  assert.match(css, /--qt-radius-pill:/);
  assert.match(css, /--qt-shadow-3:/);
});

test("semantic and focus tokens resolve on the Obsidian theme body", () => {
  assert.match(css, /body \{[\s\S]*--qt-focus-outline: 2px solid var\(--interactive-accent\)/);
  assert.match(css, /body \{[\s\S]*--qt-focus-ring: 0 0 0 2px var\(--background-primary\)/);
  assert.match(css, /--qt-success-text: color-mix\(in srgb, var\(--color-green\)/);
  assert.match(css, /body\.theme-light \{[\s\S]*--qt-accent-fill: color-mix/);
  assert.match(css, /body\.theme-dark\.theme-dark \{[\s\S]*--qt-accent-fill: color-mix/);
});

test("reduced motion is expressed through tokens, not forced declarations", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /--qt-duration-base: 0ms/);
  assert.match(css, /--qt-iteration-loop: 1/);
  assert.doesNotMatch(css, /animation:[^;]*!important/);
});

test("the shared focus ring and narrow control rules stay in place", () => {
  assert.match(css, /\.qt-root\.qt-root :is\(button, \[role="button"\], summary, a, input, select, textarea\):focus-visible/);
  assert.match(css, /\.qt-ui\.qt-ui :is\(button, \[role="button"\], summary, a, input, select, textarea\):focus-visible/);
  assert.match(css, /\.qt-root summary,[\s\S]*min-height: 44px/);
  assert.match(css, /\.qt-screen \.qt-cards-filter \.qt-chips \{[\s\S]*flex-wrap: wrap/);
});

test("settings and calendar controls meet the 44px contract", () => {
  assert.match(css, /\.qt-settings-layout \.qt-settings-category,[\s\S]*min-height: 44px/);
  assert.match(css, /\.qt-settings-layout \.qt-settings-tabs \{[\s\S]*flex-wrap: wrap/);
  assert.match(css, /\.uni-calendar-container \.uni-nav-btn \{[\s\S]*min-height: 44px/);
  assert.match(css, /\.qt-settings-layout button,[\s\S]*min-height: 44px/);
});

test("the heatmap exposes data cells rather than hundreds of buttons", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "study-stats-view.js"), "utf8");
  assert.match(source, /grid\.setAttr\("role", "grid"\)/);
  assert.match(source, /column\.setAttr\("role", "row"\)/);
  assert.match(source, /role: "gridcell"/);
});

test("hub tabs use the token layer and stay touch-sized without a hidden scroller", () => {
  assert.match(css, /\.qt-hub-tabs \{[\s\S]*flex-wrap: wrap/);
  assert.doesNotMatch(css, /\.qt-hub-tabs \{[\s\S]*overflow-x: auto/);
  assert.match(css, /\.qt-hub-tab \{[\s\S]*border-radius: var\(--qt-radius-sm\)/);
  assert.match(css, /\.qt-hub-tab \{[\s\S]*font-size: var\(--qt-type-sm\)/);
  assert.match(css, /\.qt-hub-tab \{[\s\S]*min-height: 32px/);
  assert.match(css, /\.qt-hub-tab \{[\s\S]*min-height: var\(--qt-touch-target\)/);
});

test("danger and success soft surfaces survive themes without their rgb channels", () => {
  assert.match(css, /--qt-danger-soft: rgba\(var\(--color-red-rgb, 255, 59, 48\)/);
  assert.match(css, /--qt-success-soft: rgba\(var\(--color-green-rgb, 52, 199, 89\)/);
});

test("the task row keeps its actions in one aligned column with a real hit target", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "task-list-view.js"), "utf8");
  assert.match(source, /const actions = row\.createDiv\(\{ cls: "qt-task-list-actions" \}\)/);
  assert.match(source, /const checkWrap = row\.createEl\("label", \{ cls: "qt-task-check-wrap" \}\)/);
  assert.equal((source.match(/actions\.createEl\("button"/g) || []).length, 3, "star, repeat and delete sit in the actions column");
  assert.match(source, /taskIcon\(remove, "x", "qt-task-ic"\)/);
  assert.match(css, /\.qt-task-list-actions \{[\s\S]*display: flex/);
  assert.match(css, /\.qt-task-list-actions button \{[\s\S]*min-height: 32px[\s\S]*min-width: 32px/);
  assert.match(css, /\.qt-task-check-wrap \{[\s\S]*height: 32px[\s\S]*width: 32px/);
  assert.match(css, /\.qt-task-list-top \{[\s\S]*grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(css, /\.qt-task-list-add-button \{[\s\S]*min-height: 32px/);
  assert.match(css, /\.qt-task-list-date:focus,\s*\n\.qt-task-list-date:focus-visible,\s*\n\.qt-task-list-date:focus-within \{[\s\S]*outline: var\(--qt-focus-outline\)/);
  assert.match(css, /\.qt-task-list-date::-webkit-datetime-edit:focus[\s\S]*outline: none/);
  assert.match(css, /\.qt-notice-undo \{[\s\S]*min-height: 24px/);
  assert.match(css, /\.qt-notice-undo:hover \{[\s\S]*background: var\(--background-modifier-hover\)/);
  assert.match(css, /\.qt-notice-undo:focus-visible \{[\s\S]*outline: var\(--qt-focus-outline\)/);
  assert.match(css, /@media \(pointer: coarse\) \{[\s\S]*\.qt-notice-undo \{[\s\S]*min-height: var\(--qt-touch-target\)/);
  // The add row wraps by itself instead of through a viewport query: in a
  // sidebar the pane is narrow while the window is wide, so a max-width
  // media query never fires there.
  assert.match(css, /\.qt-task-list-add-row \{[^}]*display: flex[^}]*flex-wrap: wrap/);
  assert.match(css, /@container \(max-width: 340px\) \{\s*\.qt-task-list-row \{[^}]*grid-template-columns: auto minmax\(0, 1fr\)/);
  // Two class names on purpose: `.qt-wrap button` (class + element)
  // outranks a lone class, so the 32px floor needs the scoped selector.
  assert.match(css, /\.qt-task-list \.qt-task-list-add-button \{[^}]*min-height: 32px/);
  assert.doesNotMatch(css, /\.qt-task-list-row\.is-done \{\s*opacity:/);
  assert.match(css, /\.qt-task-list-row\.is-done \.qt-task-list-title \{[\s\S]*color: var\(--text-normal\)/);
  // Measured in a 300px sidebar: a single ellipsized line cut the hint to
  // "e.g. tomo...", so it clamps at two lines and keeps its whole sentence.
  assert.match(css, /\.qt-task-list-hint \{[\s\S]*?-webkit-line-clamp: 2/);
  assert.doesNotMatch(css, /\.qt-task-list-hint \{[^}]*white-space: nowrap/);
  // Dark overrode the row with `border-color`, boxing every overdue row in red
  // where light shows only the left accent.
  assert.match(css, /body\.theme-dark \.qt-task-list-row\.is-overdue \{[^}]*border-left-color: var\(--color-red\)/);
  assert.doesNotMatch(css, /body\.theme-dark \.qt-task-list-row\.is-overdue \{[^}]*[^-]border-color:/);
});

test("narrow exam surfaces wrap instead of bursting out of the pane", () => {
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*\.qt-exam-bar \{[\s\S]*flex-wrap: wrap/);
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*\.qt-exam-tool-label \{[\s\S]*display: none/);
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*\.qt-exam-foot \{[\s\S]*flex-wrap: wrap/);
});

test("dim-muted dark themes keep link and secondary text above AA", () => {
  assert.match(css, /body\.theme-dark \.qt-exam \.qt-choice-mark,[\s\S]*color: var\(--text-normal\)/);
  assert.match(css, /body\.theme-dark \{[\s\S]*--qt-link: color-mix\(in srgb, var\(--text-accent-hover/);
  assert.match(css, /body\.theme-dark \.qt-hint,[\s\S]*color: var\(--text-normal\)/);
  for (const cls of [".qt-label", ".qt-meta", ".qt-empty", ".qt-paused", ".qt-field label"]) {
    assert.ok(css.includes(`body.theme-dark ${cls}`), `${cls} borrows normal ink in dark`);
  }
  for (const cls of [
    ".qt-task-list-badge",
    ".qt-task-list-count",
    ".qt-task-list-hint",
    ".qt-task-list-empty",
    ".qt-task-pill",
  ]) {
    assert.ok(css.includes(`body.theme-dark ${cls}`), `${cls} borrows normal ink in dark`);
  }
  assert.match(
    css,
    /body\.theme-dark \.qt-task-pill\.is-overdue \{[\s\S]*color: color-mix\(in srgb, var\(--color-red\) 58%, var\(--text-normal\)\)/
  );
});

test("the chat library drawer stays readable and reachable", () => {
  // Row actions are chips, not stretched bars, and Delete reads as destructive.
  assert.match(css, /\.qt-chat-library-actions button \{[^}]*flex: 0 0 auto/);
  assert.match(css, /\.qt-chat-library-actions \{[^}]*justify-content: flex-end/);
  assert.match(css, /\.qt-chat-library-actions \.qt-chat-library-delete \{[^}]*color: var\(--text-error\)/);
  // A long conversation title truncates instead of running into the timestamp.
  assert.match(css, /\.qt-chat-library-row button\.qt-chat-library-open \{[^}]*display: block[^}]*text-overflow: ellipsis/);
  // Archived rows keep normal ink: 0.7 opacity measured 3.89:1 in Primary light.
  const archived = css.match(/\.qt-chat-library-row\.is-archived button\.qt-chat-library-open \{([^}]*)\}/);
  assert.ok(archived, "archived rows have a style block");
  assert.match(archived[1], /color: var\(--text-normal\)/);
  assert.doesNotMatch(archived[1], /opacity:\s*0?\.\d/);
  // The sticky composer moves back into the flow while the drawer is open, and
  // the chat surface scrolls, so no conversation is hidden behind it.
  assert.match(css, /\.qt-chat-tab-panel\.is-library-open \.qt-agent-composer \{[^}]*position: static/);
  assert.match(css, /\.qt-agent-chat \{[^}]*overflow-y: auto/);
  // Label+select pairs wrap as whole fields in a narrow pane.
  assert.match(css, /\.qt-chat-project-field \{[^}]*display: flex/);
  assert.match(css, /\.qt-chat-library-project > button \{[^}]*flex: 0 0 auto/);
  // The search field fills the drawer and its chip shares the field height.
  assert.match(css, /\.qt-chat-library-search input\[type="text"\] \{[^}]*flex: 1 1 auto/);
  assert.match(css, /\.qt-chat-library-search \.qt-chip \{[^}]*height: 32px/);
});

test("the flashcard tick and the agent opt-in keep a real pointer target", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "cards-view.js"), "utf8");
  // The label is created immediately before the box, so the bind is the parent.
  assert.match(source, /createEl\("label", \{ cls: "qt-cards-select-wrap" \}\);[\s\S]{0,120}?createEl\("input", \{/);
  assert.match(css, /\.qt-cards-select-wrap \{[^}]*height: 32px[^}]*width: 32px/);
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\), \(max-width: 760px\) \{[\s\S]*\.qt-cards-select-wrap[^}]*width: var\(--qt-touch-target\)[^}]*height: var\(--qt-touch-target\)/);
  assert.match(css, /\.qt-agent-search-toggle \{[^}]*min-height: 32px/);
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\), \(max-width: 760px\) \{[\s\S]*\.qt-agent-search-toggle \{[^}]*min-height: var\(--qt-touch-target\)/);
});

test("the What's New dialog scrolls instead of clipping its last card", () => {
  assert.match(css, /\.qt-whats-new-modal \{[^}]*max-height: 86vh/);
  assert.match(css, /\.qt-whats-new-modal \.modal-content \{[^}]*overflow-y: auto/);
});

test("feel-better polish rules stay in the token layer", () => {
  // Balanced headings and orphan-free body text are wrapping-only changes.
  assert.match(css, /text-wrap: balance/);
  assert.match(css, /text-wrap: pretty/);
  // Crisp macOS text at the plugin root.
  assert.match(css, /-webkit-font-smoothing: antialiased/);
  // Tactile press feedback: exactly 0.96, motion-safe, exact properties only.
  assert.match(css, /button\.qt-task-list-star[\s\S]*:active[\s\S]*transform: scale\(0\.96\)/);
  assert.match(css, /prefers-reduced-motion: no-preference[\s\S]*transform: scale\(0\.96\)/);
  assert.doesNotMatch(css, /:active[^}]*scale\(0\.9[^6]/);
  // Dynamic counters use tabular numerals so values do not shift layout.
  assert.match(css, /\.qt-study-progress \{[^}]*font-variant-numeric: tabular-nums/);
});

test("motion stays token-driven and cross-links stay honest", () => {
  // No hardcoded animation loops: the import shimmer rides the same duration
  // and iteration tokens the reduced-motion collapse zeroes out.
  assert.doesNotMatch(css, /animation:[^;]*1\.2s[^;]*infinite/);
  assert.match(css, /qt-import-shimmer var\(--qt-duration-pulse\)/);
  assert.doesNotMatch(css, /transition: width 0\.4s/);
  // Calendar jump rows are real buttons with a link affordance, and the
  // empty-schedule glyph is a Lucide icon, not an emoji.
  assert.match(css, /button\.uni-merged-row\.is-link[\s\S]*cursor: pointer/);
  assert.match(css, /\.uni-empty-schedule-icon svg/);
});

test("icon chrome and due rows keep the list look", () => {
  // Browser glyph buttons are icon-only with centered icons; due rows are
  // buttons that keep the list-row look instead of the control look.
  assert.match(css, /\.qt-web-browser-button\.is-icon[\s\S]*display: inline-flex/);
  assert.match(css, /button\.qt-due-row[\s\S]*background: none/);
  assert.match(css, /button\.qt-due-row:hover[\s\S]*background: var\(--background-modifier-hover\)/);
});

test("colour literals stay limited to the mix endpoints", () => {
  // A new feature that writes #3b82f6 into styles.css quietly opts out of the
  // token layer and of every theme the user runs. The only raw literals allowed
  // are the two absolute endpoints a color-mix() needs, and each must be used.
  const ALLOWED = {
    "#000": "dark endpoint for a color-mix() on an accent fill",
    "#fff": "light endpoint for --qt-on-accent and the dark link mix",
  };
  const found = new Set((css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).map((hex) => hex.toLowerCase()));
  const unexpected = [...found].filter((hex) => !Object.prototype.hasOwnProperty.call(ALLOWED, hex));
  assert.deepEqual(unexpected, [], `raw colours outside the token layer: ${unexpected.join(", ")}`);
  for (const hex of Object.keys(ALLOWED)) {
    assert.ok(found.has(hex), `${hex} is listed as allowed but no longer used`);
  }
});

test("the shared icon span replaces text glyphs", () => {
  // One unscoped sizing rule for every Lucide ×/+/− replacement span.
  assert.match(css, /\.qt-ic \{[\s\S]*display: inline-flex/);
  assert.match(css, /\.qt-ic svg \{[\s\S]*height: 14px/);
});

test("the focus day calendar fits a 300px pane instead of forcing a scroller", () => {
  // Seven 44px cells overflowed the ~212px track at the 300px sidebar floor
  // (measured in Chromium: pane scrollWidth 365 against clientWidth 300).
  assert.match(css, /\.qt-focus-grid \{[^}]*grid-template-columns: repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.qt-focus-date \{[^}]*min-width: 0/);
  assert.match(css, /@container \(max-width: 360px\) \{\s*\.qt-wrap \.qt-focus-grid \{ gap: 1px; grid-auto-rows: 32px; \}/);
  assert.match(css, /\.qt-wrap \.qt-focus-date \{ min-height: 32px; aspect-ratio: auto; \}/);
  assert.match(css, /\.qt-wrap \.qt-focus-month \{ order: -1; flex: 1 1 100%; text-align: center; \}/);
  assert.match(css, /\.qt-wrap \.qt-focus-task-label \{ flex: 1 1 100%; \}/);
  // Squares made every cell 118px tall in a wide pane; the row is fixed instead.
  assert.match(css, /\.qt-focus-grid \{[^}]*grid-auto-rows: 44px[^}]*max-width: 476px/);
  assert.match(css, /\.qt-focus-date \{[^}]*min-height: 44px/);
  assert.doesNotMatch(css, /^\.qt-focus-date \{[^}]*aspect-ratio/m);
  // White on the raw accent is 3.43:1 light and 4.26:1 dark; the fill is a
  // token resolved per theme, never the raw accent.
  assert.match(css, /\.qt-focus-date\.is-today \{[^}]*background: var\(--qt-accent-ink\)/);
  assert.match(css, /body\.theme-light \{[\s\S]*--qt-accent-ink: var\(--qt-accent-fill\)/);
  assert.match(css, /body\.theme-dark \{[\s\S]*--qt-accent-ink: color-mix\(in srgb, var\(--interactive-accent\) 88%, #000\)/);
  // A 300px sidebar kept 57px of viewport padding and 29px day targets; a
  // container cannot style itself, so the cards bleed out to a 9px margin.
  assert.match(css, /\.qt-wrap \.qt-focus-card \{ padding: 8px; margin-left: -20px; margin-right: -20px; \}/);
  assert.doesNotMatch(css, /\.qt-wrap\.qt-screen\.qt-focus-day \{ padding-left/);
  assert.match(css, /\.qt-wrap \.qt-focus-due \{ white-space: normal; overflow-wrap: anywhere; max-width: 100%; \}/);
});

test("month grids expose real rows without moving a cell, and their cells take the shared ring", () => {
  // The weekday row and every week are ARIA rows inside the month grid; the
  // grid keeps its 7 columns because both rows are display: contents.
  assert.match(css, /:is\(\.uni-calendar-container, \.uni-schedule-embed\) \.uni-weekdays-row \{\n  display: contents;/);
  assert.match(css, /:is\(\.uni-calendar-container, \.uni-schedule-embed\) \.uni-week \{\n  display: contents;\n\}/);
  // Keyboard-focusable gridcells (the study heatmap) draw the shared focus ring.
  assert.match(css, /:where\(\.qt-root, \.qt-ui\) :is\(button, \[role="button"\], \[role="gridcell"\], summary, a, input, select, textarea\):focus-visible \{/);
});
