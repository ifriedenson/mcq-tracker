"use strict";
/*
 * The study-task mirror is the one place the plugin must keep text glyphs: the
 * checklist line it writes is read by the Tasks plugin, so `📅 ⏰ 🔁 ⏫` are
 * file format, not interface. Four rounds of "no text glyphs in chrome" make
 * that exception look like an oversight to the next sweep, and changing it
 * would silently break Tasks compatibility for anyone with a mirror note.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const TM = require("../src/task-mirror");

test("the mirror writes Tasks-compatible emoji, not interface icons", () => {
  const line = TM.studyTaskLine({
    title: "Lab report",
    due: "2026-12-05",
    time: "15:00",
    priority: "high",
    repeat: "weekly",
    tags: ["bio"],
    course: "Biology",
  });
  assert.equal(line, "- [ ] Lab report 📅 2026-12-05 ⏰ 15:00 ⏫ 🔁 every week #bio · Biology");
  // The exact characters, not a decorative replacement.
  for (const glyph of ["📅", "⏰", "⏫", "🔁"]) {
    assert.ok(line.includes(glyph), "the mirror keeps " + glyph + " for Tasks");
  }
  // No markup a plugin would have to parse out.
  assert.doesNotMatch(line, /<|&nbsp;|&amp;/);
});

test("a due-queue line keeps its date glyph too", () => {
  const line = TM.dueItemLine(
    { title: "Enzymes", path: "Questions/Enzymes.md", dueDate: "2026-12-05", meta: "Question · Biology" },
    "2026-12-05"
  );
  assert.equal(line, "- [ ] [[Questions/Enzymes.md|Enzymes]] 📅 2026-12-05 · Question · Biology");
});

test("a title cannot smuggle schedule glyphs into the note", () => {
  // The glyph is stripped so the line cannot carry two due markers; the bare
  // digits stay as ordinary title words, where the parser ignores them.
  const line = TM.studyTaskLine({ title: "Read 📅 2026-01-01 the chapter" });
  assert.equal(line, "- [ ] Read 2026-01-01 the chapter");
  assert.ok(!line.includes("📅"));
});
