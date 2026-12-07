"use strict";
/*
 * The completed path: a file goes through the deterministic stub provider,
 * the review is accepted, and the run ends on a success screen with the bar
 * reading 100 and the notes really written. No network, no key.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeDom } = require("./helpers/fake");
const { makePdfRuntime, makeTrackedApp, textPdf } = require("./helpers/real-pdf");

const runtime = makePdfRuntime();
obsidian.loadPdfJs = async () => runtime;

const { T, Plugin: QT } = load();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SHORT_REPLY = `---
number: 1
answer: B
answer_source: pdf
---

## Question
What is 2 + 2?

## Answer Choices
- A. 3
- B. 4

## Answer
**Correct Answer: B**
`;

function enableAi(plugin) {
  plugin.settings.ai.enabled = true;
  plugin.settings.ai.backend = "api";
  plugin.settings.ai.api.provider = "anthropic";
  plugin.settings.ai.api.keys.anthropic = "sk-test";
  plugin.settings.ai.api.model = "claude-sonnet-4-5";
}

async function setup() {
  const state = makeTrackedApp([]);
  const plugin = new QT(state.app);
  await plugin.onload();
  enableAi(plugin);
  plugin.settings.importOptions = { capture: false, pagePics: false };
  plugin.settings.importDefaults = {};
  plugin.settings.importFolder = "";
  plugin.settings.questionFolder = "Questions";
  plugin.verifyDraftQuestions = async () => {};
  state.plugin = plugin;
  obsidian.modals.length = 0;
  obsidian.notices.length = 0;
  obsidian.noticeObjects.length = 0;
  return state;
}

function attach(modal) {
  const dom = makeDom();
  modal.contentEl = dom.root;
  modal.modalEl = dom.root;
  return dom;
}

function file(name, bytes) {
  return {
    name,
    async arrayBuffer() {
      return bytes;
    },
  };
}

const attrs = (own) => (own.meta && (own.meta.attrs || own.meta.attr)) || {};
const byClass = (dom, cls) => dom.last((own) => own.classes && own.classes.has(cls));

async function waitFor(check, label, ms) {
  const end = Date.now() + (Number(ms) > 0 ? Number(ms) : 5000);
  while (Date.now() < end) {
    if (check()) return;
    await sleep(15);
  }
  throw new Error(`timed out waiting for ${label}`);
}

test("import completes: the bar finishes, the notes are written, the success screen says so", async () => {
  const state = await setup();
  const bytes = await textPdf();
  let calls = 0;
  state.plugin.aiChat = async () => {
    calls++;
    return SHORT_REPLY;
  };

  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf", bytes)] });
  const dom = attach(modal);
  modal.onOpen();
  const started = modal.start();

  await waitFor(() => (dom.texts() || []).some((t) => /Found 1 question/.test(t)), "the review screen");
  await started;

  // The running reading is real, and it stops short of 100 while work remains.
  const runningBar = byClass(dom, "qt-import-bar-wrap");
  assert.ok(runningBar, "the running screen has the bar");
  const during = Number(attrs(runningBar)["aria-valuenow"]);
  assert.ok(during > 0 && during < 100, `the running bar is a fraction, got ${during}`);

  // Review counts: one question found, one to add.
  assert.ok(dom.texts().includes("Found 1 question"), "the review names the count");
  const selection = byClass(dom, "qt-import-selection");
  assert.equal(selection.meta.text, "Add 1 of 1 question.");
  assert.equal(calls, 1, "one provider call for one page");

  dom.click("Create 1 note");
  await waitFor(() => (dom.texts() || []).some((t) => /Created 1 note/.test(t)), "the success screen");

  // The completion screen keeps a bar, and it reads 100.
  const doneBar = byClass(dom, "qt-import-bar-wrap");
  assert.ok(doneBar, "the completion keeps the reading on screen");
  assert.equal(attrs(doneBar).role, "progressbar");
  assert.equal(attrs(doneBar)["aria-valuenow"], "100", "the bar finishes at 100");
  assert.equal(attrs(doneBar)["aria-valuetext"], "Import complete.");
  const doneFill = byClass(dom, "qt-import-bar-fill");
  assert.equal(attrs(doneFill)["aria-hidden"], "true", "the fill is not a second reading");
  // The live window rebuilds the screen, so the reading must be on the
  // finished screen itself and not left on a detached node.
  const attached = (record) => {
    let node = record;
    while (node) {
      if (node === dom.root.__own) return true;
      node = node.parent;
    }
    return false;
  };
  assert.ok(attached(doneBar), "the 100 bar is on the success screen, not detached");
  assert.ok(attached(doneFill), "the fill is on the success screen, not detached");

  // No failure anywhere on the finished screen.
  assert.equal(byClass(dom, "qt-error"), undefined, "no error line is drawn");
  assert.equal(modal.reviewing, false, "the review is behind it");

  // The notes are really in the vault, and they carry the question.
  const notes = [...state.files.entries()].filter(([path]) => /\.md$/i.test(path) && path.startsWith("Questions"));
  assert.equal(notes.length, 1, "exactly one question note was written");
  const [notePath, note] = notes[0];
  assert.match(notePath, /-Q01\.md$/, "the note is numbered");
  assert.match(note.text, /question_id:/, "the note carries its id");
  assert.match(note.text, /What is 2 \+ 2\?/, "the note carries the question");
  assert.match(note.text, /answer: B/i, "and the answer");

  // The success screen counts the one note it made.
  assert.ok(dom.texts().includes("Created 1 note"), "the success heading counts the note");
});
