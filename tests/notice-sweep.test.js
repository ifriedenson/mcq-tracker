"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The failures below are local vault or settings writes: a raw runtime string
// ("EACCES: permission denied...") leaves the user with no idea what to do next.
// Modal forms cannot be driven by the fake DOM, so this guard pins the message
// each path renders. The behavioural tests cover the paths that can be driven.
const EXPECTED = [
  ["src/agent-view.js", 't("agent-view_0052", { detail: errorDetail(error) })', "agent-view_0052", "Could not insert the reply: {detail}. The note was not changed; open it and try again."],
  ["src/assignments-modal.js", 't("assignments-modal_0008", { detail: errorDetail(e) })', "assignments-modal_0008", "Could not save the assignment: {detail}. Your edits are still on the form; fix anything it asks for, then try again."],
  // Converted to a catalogue key: the call site plus the exact catalogue
  // English pin the operation and the next step instead of raw source text.
  ["src/calendar-view.js", 't("calendar-view_0137", { detail: errorDetail(e) })', "calendar-view_0137", "Could not add that .ics file: {detail}. Check the file is a calendar export, then try again."],
  ["src/card-modal.js", 't("card-modal_0048", { detail: errorDetail(e) })', "card-modal_0048", "Could not create the card: {detail}. Your fields are still filled in; fix anything it asks for, then try again."],
  ["src/chat-panel.js", 't("chat-panel_0145", { detail: errorDetail(e) })', "chat-panel_0145", "Could not save the chat: {detail}. The transcript is still here; try Save chat again."],
  ["src/exam-modal.js", 't("exam-modal_0019", { error: errorDetail(e) })', "exam-modal_0019", "Could not create the exam note: {error}. Your details are still on the form; fix anything it asks for, then try again."],
  ["src/image-occlusion-modal.js", 't("image-occlusion-modal_0023", { detail: errorDetail(e) })', "image-occlusion-modal_0023", "Could not create the image occlusion cards: {detail}. The image and masks are unchanged; try again."],
  ["src/local-events-view.js", 't("local-events-view_0031", { detail: errorDetail(e) })', "local-events-view_0031", "Could not save the event: {detail}. Your details are still on the form; fix anything it asks for, then try again."],
  ["src/mixed-review.js", 't("mixed-review_0029", { detail })', "mixed-review_0029", "Could not save this review: {detail}. The review was not recorded; try again."],
  ["src/plugin.js", 't("plugin_0523", { detail: errorDetail(e) })', "plugin_0523", "Could not undo that change: {detail}. Nothing was changed; try again."],
  ["src/plugin.js", 't("plugin_0503", { detail: errorDetail(e) })', "plugin_0503", "Could not save the simple-quiz result: {detail}. Your score is still on screen; check that the plugin can write its settings, then try again."],
  ["src/practice-view.js", 't("practice-view_0190", { detail: errorDetail(e) })', "practice-view_0190", "Could not save this review: {detail}. The review was not recorded; press the grade again."],
  ["src/practice-view.js", 't("practice-view_0198", { detail: errorDetail(e) })', "practice-view_0198", "Could not update this item: {detail}. Nothing was changed; try again."],
  ["src/practice-view.js", 't("practice-view_0203", { detail: errorDetail(e) })', "practice-view_0203", "Could not log this skip: {detail}. Nothing was changed; try Skip again."],
  ["src/quick-ask-modal.js", 't("quick-ask-modal_0030", { detail: errorDetail(e) })', "quick-ask-modal_0030", "Could not insert the answer: {detail}. The note was not changed; copy the answer and add it yourself."],
  ["src/settings-tab.js", 't("settings-tab_0267", { error: errorDetail(e) })', "settings-tab_0267", "Could not check OpenCode: {error}. Check the program path below, then press Check again."],
  ["src/settings-tab.js", 't("settings-tab_0268", { error: errorDetail(e) })', "settings-tab_0268", "OpenCode setup did not finish: {error}. Check the status below, then try again."],
  ["src/settings-tab.js", 't("settings-tab_0270", { error: errorDetail(e) })', "settings-tab_0270", "Could not save that provider key: {error}. Check that OpenCode's config folder is writable, then try again."],
  ["src/study-status-modal.js", 't("study-status-modal_0017", { detail: errorDetail(e) })', "study-status-modal_0017", "Could not restore that item: {detail}. Nothing was changed; try again."],
  ["src/table-controls-view.js", 't("table-controls-view_0007", { detail: errorDetail(error) })', "table-controls-view_0007", "The table action failed: {detail}. Nothing was changed; try again."],
  ["src/calendar-view.js", 't("calendar-view_0081", { detail: errorDetail(err) })', "calendar-view_0081", "Could not open the class note: {detail}. Check the note still exists in this vault, then try again."],
  ["src/calendar-view.js", 't("calendar-view_0106", { detail: errorDetail(err) })', "calendar-view_0106", "Could not add the resource to the class note: {detail}. Check the resource is still attached, then try again."],
  ["src/calendar-settings.js", 't("calendar-settings_0131", { detail: errorDetail(e) })', "calendar-settings_0131", "Could not sync that schedule: {detail}. Check the source still exists, then try again."],
  ["src/cards-view.js", 't("cards-view_0149", { detail: errorDetail(e) })', "cards-view_0149", "Could not save this review: {detail}. The review was not recorded; press the grade again."],
  ["src/cards-view.js", 't("cards-view_0150", { detail: errorDetail(e) })', "cards-view_0150", "Could not update this card: {detail}. Nothing was changed; try again."],
  ["src/plugin.js", 't("plugin_0462", { detail: errorDetail(e) })', "plugin_0462", "Could not check that answer by calculation: {detail}. The note was not changed; try again."],
  ["src/plugin.js", 't("plugin_0473", { detail: errorDetail(e) })', "plugin_0473", "Could not start the note quiz: {detail}. Check the note has a quiz block, then try again."],
  ["src/plugin.js", 't("plugin_0474", { detail: errorDetail(e) })', "plugin_0474", "Could not export the archive: {detail}. Check the destination folder is writable, then try again."],
  ["src/table-controls-view.js", 't("table-controls-view_0007", { detail: errorDetail(error) })', "table-controls-view_0007", "The table action failed: {detail}. Nothing was changed; try again."],
];

// These notices sit on request paths (AI sends, calendar download, Text2Anki).
// Their upstream errors are already human-readable, and this pass does not
// change network behaviour, so they keep the shared message text.
const NETWORK = [
  "Quick Chat could not send.",
  "Could not download that calendar.",
  "Could not verify that answer.",
  "Text2Anki could not send the selection.",
  "new Notice(str(e && e.message ? e.message : e), 9000);",
  // Keyed forms of two request-path fallbacks above: the shared message moved
  // into the i18n catalogue during conversion, with its English pinned below
  // so the exemption cannot drift. Both sit on request paths whose upstream
  // errors are already human-readable (calendar download, AI answer check).
  't("calendar-view_0140")',
  't("plugin_0554")',
  't("plugin_1051")',
  't("quick-chat-modal_0009")',
];

const en = require("../src/i18n-en.js");

test("notices: every local failure path keeps its operation and its next step", () => {
  for (const row of EXPECTED) {
    const text = fs.readFileSync(path.join(__dirname, "..", row[0]), "utf8");
    if (row.length === 2) {
      assert.ok(text.includes(row[1]), `${row[0]} keeps: ${row[1]}`);
      continue;
    }
    const [file, callSite, key, enText] = row;
    assert.ok(text.includes(callSite), `${file} keeps the call: ${callSite}`);
    assert.equal(en[key], enText, `${file} keeps the operation and next step in ${key}`);
  }
});

test("notices: no plugin notice interpolates a raw exception again", () => {
  const dir = path.join(__dirname, "..", "src");
  const offenders = [];
  for (const name of fs.readdirSync(dir).filter((entry) => entry.endsWith(".js"))) {
    const text = fs.readFileSync(path.join(dir, name), "utf8");
    text.split("\n").forEach((line, index) => {
      if (/new Notice\(\s*str\(\s*(?:e|err|error)[^)]*\)\s*(?:\|\||,)/.test(line)) offenders.push(`${name}:${index + 1}: ${line.trim()}`);
      if (/new Notice\(\s*(?:e|err|error)\.message/.test(line)) offenders.push(`${name}:${index + 1}: ${line.trim()}`);
    });
  }
  const stragglers = offenders.filter((line) => !NETWORK.some((allowed) => line.includes(allowed)));
  assert.deepEqual(stragglers, [], `raw exception notices remain:\n${stragglers.join("\n")}`);
  // Five matching lines: the Quick Chat message survives once raw in
  // src/quick-chat-modal.js (the agent-view.js copy is keyed through
  // errorDetail + agent-view_0059), plus the calendar download and the AI
  // answer check in their keyed catalogue forms.
  assert.equal(offenders.length, 5, `unexpected raw-notice count: ${offenders.length}`);
  // The keyed exemptions above must stay the shared request-path messages.
  assert.equal(en["calendar-view_0140"], "Could not download that calendar.");
  assert.equal(en["plugin_0554"], "Could not verify that answer.");
  assert.equal(en["plugin_1051"], "Text2Anki could not send the selection.");
  assert.equal(en["quick-chat-modal_0009"], "Quick Chat could not send.");
});
