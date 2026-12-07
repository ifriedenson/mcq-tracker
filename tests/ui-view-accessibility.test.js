"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");

const root = path.join(__dirname, "..");
const { T } = load();
const source = (file) => fs.readFileSync(path.join(root, "src", file), "utf8");

test("every view and panel form control carries an accessible name", () => {
  const names = fs
    .readdirSync(path.join(root, "src"))
    .filter((name) => /(view|panel|dock|explorer|empty-state)\.js$/.test(name))
    .map((name) => path.join("src", name));
  names.push("src/view-helpers.js");
  names.push("src/ai-connection-form.js");

  const missing = [];
  for (const file of names) {
    const lines = fs.readFileSync(path.join(root, file), "utf8").split("\n");
    lines.forEach((line, index) => {
      if (!/createEl\("(input|select|textarea)"/.test(line)) return;
      const block = lines.slice(index, index + 7).join("\n");
      if (/aria-label|aria-labelledby|placeholder|type:\s*"(checkbox|file)"|\.type\s*=\s*"(checkbox|file)"|\.hidden\s*=\s*true/.test(block)) return;
      missing.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(missing, [], "visible view and panel controls are named");
});

test("the practice pane keeps the names, timers and labels the audit added", () => {
  const s = source("practice-view.js");
  assert.equal((s.match(/role: "timer"/g) || []).length, 2, "both countdowns stay timers");
  assert.match(s, /attr: \{ role: "tablist" \}/, "the phone passage strip stays a tablist");
  assert.equal((s.match(/setAttr\("role", "tabpanel"\)/g) || []).length, 2, "both strips keep a labelled panel");
  assert.ok((s.match(/autocomplete: "off"/g) || []).length >= 6, "every free-text field still refuses autofill");
  assert.match(s, /attr: key === "folder" && asSearch \? \{ for: `\$\{labelId\}-field` \}/, "the folder field stays pointed at by its label");
});

test("the import dialog keeps its progress readings and announcements", () => {
  const s = source("import-modal.js");
  assert.equal((s.match(/role: "progressbar"/g) || []).length, 3, "the batch row, running and success bars stay named progress readings");
  assert.equal((s.match(/"aria-label": "Import progress"/g) || []).length, 3, "each one says what it measures");
  assert.match(s, /qt-import-selection", attr: \{ role: "status", "aria-live": "polite" \}/, "the review count stays a status line");
  assert.equal((s.match(/cls: "qt-error", attr: \{ role: "alert" \}/g) || []).length, 2, "both failure screens stay announced");
  assert.match(s, /qt-import-addmore-hint/, "the queue button keeps its visible sentence");
  assert.match(s, /qt-import-overnight-hint/, "the overnight option keeps its visible sentence");
});

test("the swept views keep the accessible names the review added", () => {
  const expected = [
    ["exam-view.js", [/aria-label": `Questions in section \$\{i \+ 1\}`/, /aria-label": `Minutes in section \$\{i \+ 1\}`/, /aria-label": "Pick questions"/, /aria-label": "Saved blueprint"/]],
    ["insights-view.js", [/aria-label": "Show mastery for"/, /"aria-label": "Insights sections"/, /role: "tablist"/, /"role", "tabpanel"/]],
    ["today-view.js", [/aria-labelledby": scopeLabelId/]],
    ["local-events-view.js", [/aria-label": label/, /aria-label": "Category"/, /aria-label": "Colour"/, /aria-label": "Repeat"/, /aria-label": "Description"/]],
    ["practice-view.js", [/aria-label": "Filter preset"/, /aria-labelledby": "qt-practice-mode-label"/, /aria-label": "Session length"/, /aria-label": "Session length value"/]],
    ["ai-connection-form.js", [/aria-label": "AI provider"/, /aria-label": "API key"/, /aria-label": "Model"/, /aria-label": "Model name"/]],
    ["reference-view.js", [/qt-ref-punnett-field[\s\S]{0,200}"aria-label": label/, /aria-label": "AP course"/, /aria-label": "Exam"/, /aria-label": "Target AP score"/]],
    ["study-workspace-view.js", [/aria-label": label/, /aria-label": SCORE_LABELS\[dimension\]/, /label: `Read sentence \$\{index \+ 1\} aloud`/]],
    ["study-stats-view.js", [/aria-disabled", "true"/, /future day, nothing recorded yet/, /shortDay\(day\.date\)/, /No reviews recorded on/]],
    ["assignments-view.js", [/Open assignment: \$\{a\.title\}/, /Gradebook counts:/, /Showing \$\{count\}/, /role: "status", "aria-live": "polite"/]],
    ["exam-view.js", [/Question \$\{i \+ 1\}/, /aria-current", current/, /aria-live", "off"/, /role: "group", "aria-label": "Sections"/, /Section \$\{next \+ 1\} of/]],
    ["import-window.js", [/setAttribute\("role", "region"\)/, /"Import questions"/, /tabindex/ , /focusPanel\(session\)/]],
    ["view-helpers.js", [/aria-label": `Match item \$\{i \+ 1\}`/]],
  ];
  for (const [file, patterns] of expected) {
    const text = source(file);
    for (const pattern of patterns) assert.match(text, pattern, `${file} keeps ${pattern}`);
  }
});

test("every meter is drawn by the shared helper, so each one is a progressbar", () => {
  const files = fs
    .readdirSync(path.join(root, "src"))
    .filter((name) => /\.js$/.test(name) && name !== "meter.js")
    .filter((name) => /cls: "qt-ins-meter"/.test(source(name)));
  assert.deepEqual(files, [], "a bar outside src/meter.js would drop its progressbar role and values");
  const helper = source("meter.js");
  assert.match(helper, /setAttr\("role", "progressbar"\)/);
  assert.match(helper, /aria-valuenow/);
});

test("a strip drawn with qt-tabbar is a tablist with tabs, a panel and a roving tab stop", () => {
  const files = fs
    .readdirSync(path.join(root, "src"))
    .filter((name) => /-view\.js$/.test(name))
    .filter((name) => /qt-tabbar/.test(source(name)));
  assert.ok(files.length, "the section strips using qt-tabbar are still found");
  const missing = [];
  for (const file of files) {
    const text = source(file);
    for (const [what, pattern] of [
      ["a tablist role", /role: "tablist"|"role", "tablist"/],
      ["tab roles", /role: "tab"/],
      ["a tabpanel", /role: "tabpanel"|"role", "tabpanel"/],
      ["a selected tab", /aria-selected/],
      ["which panel each tab owns", /aria-controls/],
      ["one tab stop for the strip", /tabindex/],
    ]) {
      if (!pattern.test(text)) missing.push(`${file}: ${what}`);
    }
  }
  assert.deepEqual(missing, [], "a strip classed qt-tabbar is a real tablist");
});

test("the keyboard helper makes a non-button control focusable and activatable", () => {
  const dom = makeDom();
  const el = dom.root.createDiv({ cls: "qt-test-control" });
  let calls = 0;
  T.makeKeyboardClickable(el, () => calls++, { label: "Open day" });
  const own = el.__own;
  assert.equal(own.meta.attrs.role, "button");
  assert.equal(own.meta.attrs.tabindex, "0");
  assert.equal(own.meta.attrs["aria-label"], "Open day");

  own.handlers.find((handler) => handler.ev === "click").fn({});
  assert.equal(calls, 1, "a pointer click still activates");
  const key = (value) =>
    own.handlers.filter((handler) => handler.ev === "keydown").forEach((handler) => handler.fn({ key: value, preventDefault() {} }));
  key("Enter");
  assert.equal(calls, 2, "Enter activates");
  key(" ");
  assert.equal(calls, 3, "Space activates");
  key("Tab");
  assert.equal(calls, 3, "Tab is left to move focus");
});

test("view links keep their link role while becoming keyboard operable", () => {
  const dom = makeDom();
  const link = dom.root.createEl("a", { text: "Open source" });
  T.makeKeyboardClickable(link, () => {}, { role: "link" });
  assert.equal(link.__own.meta.attrs.role, "link");
  assert.equal(link.__own.meta.attrs.tabindex, "0");
});

test("the audited views use the keyboard helper on their custom controls", () => {
  const expected = [
    ["local-events-view.js", 3],
    ["review-calendar-view.js", 3],
    ["study-stats-view.js", 1],
    ["study-workspace-view.js", 2],
    ["insights-view.js", 3],
    ["practice-view.js", 1],
  ];
  for (const [file, count] of expected) {
    const text = source(file);
    assert.match(text, /require\("\.\/view-helpers"\)/, `${file} imports the shared helper`);
    assert.equal((text.match(/makeKeyboardClickable\(/g) || []).length, count, `${file} keeps ${count} keyboard controls`);
  }
});
