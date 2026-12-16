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
  const importBars = ["import-modal_0029", "import-modal_0057", "import-modal_0060"];
  const importFrag = JSON.parse(fs.readFileSync(path.join(root, "tools", "i18n-frag", "import-modal.json"), "utf8"));
  for (const key of importBars) {
    assert.match(s, new RegExp(`"aria-label": t\\("${key}"\\)`), `${key} still names its bar`);
    assert.equal(importFrag[key].en, "Import progress", `${key} keeps its English name`);
  }
  assert.match(s, /qt-import-selection", attr: \{ role: "status", "aria-live": "polite" \}/, "the review count stays a status line");
  assert.equal((s.match(/cls: "qt-error", attr: \{ role: "alert" \}/g) || []).length, 2, "both failure screens stay announced");
  assert.match(s, /qt-import-addmore-hint/, "the queue button keeps its visible sentence");
  assert.match(s, /qt-import-overnight-hint/, "the overnight option keeps its visible sentence");
});

test("the swept views keep the accessible names the review added", () => {
  const frag = (file) => JSON.parse(fs.readFileSync(path.join(root, "tools", "i18n-frag", file), "utf8"));
  // Converted names pin the t() call site plus the English the catalogue keeps.
  const enPins = [
    ["exam-view.json", "exam-view_0033", "Pick questions"],
    ["exam-view.json", "exam-view_0039", "Saved blueprint"],
    ["exam-view.json", "exam-view_0014", "Sections"],
    ["insights-view.json", "insights-view_0037", "Show mastery for"],
    ["insights-view.json", "insights-view_0005", "Insights sections"],
    ["local-events-view.json", "local-events-view_0002", "Category"],
    ["local-events-view.json", "local-events-view_0004", "Colour"],
    ["local-events-view.json", "local-events-view_0006", "Repeat"],
    ["local-events-view.json", "local-events-view_0008", "Description"],
    ["practice-view.json", "practice-view_0026", "Filter preset"],
    ["practice-view.json", "practice-view_0075", "Session length"],
    ["practice-view.json", "practice-view_0078", "Session length value"],
    ["ai-connection-form.json", "ai-connection-form_0003", "AI provider"],
    ["ai-connection-form.json", "ai-connection-form_0010", "API key"],
    ["ai-connection-form.json", "ai-connection-form_0015", "Model"],
    ["ai-connection-form.json", "ai-connection-form_0019", "Model name"],
    ["reference-view.json", "reference-view_0186", "AP course"],
    ["reference-view.json", "reference-view_0196", "Exam"],
    ["reference-view.json", "reference-view_0202", "Target AP score"],
    ["study-stats-view.json", "study-stats-view_0028", "{when}: future day, nothing recorded yet"],
    ["view-helpers.json", "view-helpers_0002", "Match item {index}"],
  ];
  const expected = [
    ["exam-view.js", [/aria-label": t\("exam-view_0077", \{ n: i \+ 1 \}\)/, /aria-label": t\("exam-view_0078", \{ n: i \+ 1 \}\)/, /aria-label": t\("exam-view_0033"\)/, /aria-label": t\("exam-view_0039"\)/]],
    ["insights-view.js", [/aria-label": t\("insights-view_0037"\)/, /"aria-label": t\("insights-view_0005"\)/, /role: "tablist"/, /"role", "tabpanel"/]],
    ["today-view.js", [/aria-labelledby": scopeLabelId/]],
    ["local-events-view.js", [/aria-label": label/, /aria-label": t\("local-events-view_0002"\)/, /aria-label": t\("local-events-view_0004"\)/, /aria-label": t\("local-events-view_0006"\)/, /aria-label": t\("local-events-view_0008"\)/]],
    ["practice-view.js", [/aria-label": t\("practice-view_0026"\)/, /aria-labelledby": "qt-practice-mode-label"/, /aria-label": t\("practice-view_0075"\)/, /aria-label": t\("practice-view_0078"\)/]],
    ["ai-connection-form.js", [/aria-label": t\("ai-connection-form_0003"\)/, /aria-label": t\("ai-connection-form_0010"\)/, /aria-label": t\("ai-connection-form_0015"\)/, /aria-label": t\("ai-connection-form_0019"\)/]],
    ["reference-view.js", [/qt-ref-punnett-field[\s\S]{0,200}"aria-label": label/, /aria-label": t\("reference-view_0186"\)/, /aria-label": t\("reference-view_0196"\)/, /aria-label": t\("reference-view_0202"\)/]],
    ["study-workspace-view.js", [/aria-label": label/, /aria-label": t\(SCORE_LABELS\[dimension\]\)/, /label: t\("study-workspace-view_0964", \{ n: index \+ 1 \}\)/]],
    ["study-stats-view.js", [/aria-disabled", "true"/, /t\("study-stats-view_0028", \{ when \}\)/, /shortDay\(day\.date\)/, /t\("study-stats-view_0039", \{ day: shortDay\(this\.selectedHeatDay\) \}\)/]],
    ["assignments-view.js", [/t\("assignments-view_0028", \{ title: a\.title \}\)/, /t\("assignments-view_0024", \{ counts: counts\.join/, /tp\("assignments-view_0059", count\)/, /role: "status", "aria-live": "polite"/]],
    ["exam-view.js", [/t\("exam-view_0098", \{ n: i \+ 1 \}\)/, /aria-current", current/, /aria-live", "off"/, /role: "group", "aria-label": t\("exam-view_0014"\)/, /t\("exam-view_0124", \{ n: next \+ 1, total: this\.sections\.length, name: this\.sections\[next\]\.name \}\)/]],
    ["import-window.js", [/setAttribute\("role", "region"\)/, /setAttribute\("aria-label", t\("import-window_0001"\)\)/, /tabindex/ , /focusPanel\(session\)/]],
    ["view-helpers.js", [/aria-label": t\("view-helpers_0002", \{ index: i \+ 1 \}\)/]],
  ];
  for (const [file, patterns] of expected) {
    const text = source(file);
    for (const pattern of patterns) assert.match(text, pattern, `${file} keeps ${pattern}`);
  }
  for (const [file, key, en] of enPins) {
    assert.equal(frag(file)[key].en, en, `${key} keeps its English name`);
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
