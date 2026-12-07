"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("every audited form control carries an accessible name", () => {
  const names = fs
    .readdirSync("src")
    .filter((name) => /modal.*\.js$/.test(name))
    .map((name) => path.join("src", name));
  names.push("src/modals.js", "src/calendar-view.js", "src/pdf-annotator-sidebar.js", "src/settings-tab.js");

  const missing = [];
  for (const file of names) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (!/createEl\("(input|select|textarea)"/.test(line)) return;
      const block = lines.slice(index, index + 5).join("\n");
      if (/aria-label|aria-labelledby|placeholder|type:\s*"(checkbox|file)"|\.type\s*=\s*"(checkbox|file)"|\.hidden\s*=\s*true/.test(block)) return;
      missing.push(`${path.basename(file)}:${index + 1}`);
    });
  }
  assert.deepEqual(missing, [], "visible modal, PDF, calendar and settings controls are named");
});

test("the audited dialogs keep their specific accessible names", () => {
  const frag = (file) => JSON.parse(fs.readFileSync(path.join("tools", "i18n-frag", file), "utf8"));
  const expected = [
    ["src/modals.js", /input\.setAttribute\("aria-label", this\.title \|\| "Name"\)/, null],
    ["src/assignments-modal.js", /input\.setAttribute\("aria-label", label\)/, null],
    ["src/assignments-modal.js", /due\.setAttribute\("aria-label", t\("assignments-modal_0010"\)\)/, ["assignments-modal.json", "assignments-modal_0010", "Due date"]],
    ["src/frq-import-modal.js", /course\.setAttribute\("aria-label", t\("frq-import-modal_0015"\)\)/, ["frq-import-modal.json", "frq-import-modal_0015", "Course for this batch"]],
    ["src/pdf-ink-modal.js", /textEl\.setAttribute\("aria-label", t\("pdf-ink-modal_0064"\)\)/, ["pdf-ink-modal.json", "pdf-ink-modal_0064", "Annotation text"]],
    ["src/pdf-annotator-sidebar.js", /search\.setAttribute\("aria-label", t\("pdf-annotator-sidebar_0014"\)\)/, ["pdf-annotator-sidebar.json", "pdf-annotator-sidebar_0014", "Search annotations"]],
    ["src/calendar-view.js", /select\.setAttribute\("aria-label", t\("calendar-view_0128"\)\)/, ["calendar-view.json", "calendar-view_0128", "Questions for this session"]],
  ];
  for (const [file, pattern, pin] of expected) {
    assert.match(fs.readFileSync(file, "utf8"), pattern, `${file} keeps its control label`);
    if (pin) assert.equal(frag(pin[0])[pin[1]].en, pin[2], `${file} keeps its English name`);
  }
});
