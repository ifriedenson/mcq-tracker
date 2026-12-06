"use strict";
/*
 * The import dialog's own readings: the progress bar, the announced failure,
 * the review count, the truncated titles and the two explanations that used to
 * live only in a tooltip.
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

const LONG_QUESTION = "A patient arrives with a long and deliberately winding history that keeps going well past one hundred and thirty characters, which is the point of this question.";

const LONG_REPLY = SHORT_REPLY.replace("What is 2 + 2?", LONG_QUESTION);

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
  plugin.aiChat = async () => SHORT_REPLY;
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

test("import dialog: the running bar is the progress reading", async () => {
  const state = await setup();
  const bytes = await textPdf();
  let release;
  state.plugin.aiChat = () => new Promise((resolve) => { release = () => resolve(SHORT_REPLY); });

  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf", bytes)] });
  const dom = attach(modal);
  modal.onOpen();
  const started = modal.start();
  await waitFor(() => typeof release === "function", "the pending AI request");

  const bar = byClass(dom, "qt-import-bar-wrap");
  assert.ok(bar, "the running screen draws the bar");
  assert.equal(attrs(bar).role, "progressbar", "the bar is a progress reading, not decoration");
  assert.equal(attrs(bar)["aria-label"], "Import progress");
  assert.equal(attrs(bar)["aria-valuemin"], "0");
  assert.equal(attrs(bar)["aria-valuemax"], "100");
  const now = Number(attrs(bar)["aria-valuenow"]);
  assert.ok(Number.isFinite(now) && now > 0 && now <= 100, "it carries a real value");
  assert.ok((attrs(bar)["aria-valuetext"] || "").trim().length > 0, "and the step it is on, in words");

  const fill = byClass(dom, "qt-import-bar-fill");
  assert.equal(attrs(fill)["aria-hidden"], "true", "the fill is not a second reading");

  const addMoreHint = byClass(dom, "qt-import-addmore-hint");
  assert.ok(addMoreHint, "the queue button's meaning is on the screen");
  assert.match(addMoreHint.meta.text, /queue behind this one/);

  release();
  await started;
});

test("import dialog: a failed import is announced, not only drawn", async () => {
  const state = await setup();
  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf")] });
  const dom = attach(modal);
  modal.onOpen();

  modal.showError("Please check your API key in the settings.");
  const error = byClass(dom, "qt-error");
  assert.ok(error, "the failure is on screen");
  assert.equal(attrs(error).role, "alert", "and it is announced when it appears");
  assert.match(error.meta.text, /API key/);
  assert.ok(dom.texts().includes("Couldn't import"), "the heading still says what failed");
});

test("import dialog: the review count is announced and long titles keep their text", async () => {
  const state = await setup();
  const bytes = await textPdf();
  state.plugin.aiChat = async () => LONG_REPLY;

  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf", bytes)] });
  const dom = attach(modal);
  modal.onOpen();
  await modal.start();

  const selection = byClass(dom, "qt-import-selection");
  assert.ok(selection, "the review shows the selection count");
  assert.equal(attrs(selection).role, "status", "the count is a status line");
  assert.equal(attrs(selection)["aria-live"], "polite");
  assert.equal(selection.meta.text, "Add 1 of 1 question.");

  const title = byClass(dom, "qt-imp-title");
  assert.ok(title, "the review row has a title");
  assert.match(title.meta.text, /…$/, "a long title is cut with a real ellipsis");
  assert.doesNotMatch(title.meta.text, /\\.\\.\\.$/, "not three periods");
  assert.ok(attrs(title).title.endsWith(LONG_QUESTION), "the whole question stays one hover away");
  assert.match(attrs(title).title, /^1\. /, "and keeps its number");

  const check = dom.last((own) => own.meta && own.meta.tag === "input");
  assert.ok(attrs(check)["aria-label"].endsWith(LONG_QUESTION), "the checkbox is named by the whole question");
});

test("import dialog: the batch notice bar carries the progress too", async () => {
  const state = await setup();
  const bytes = await textPdf();
  state.plugin.aiChat = async () => SHORT_REPLY;

  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf", bytes), file("Unit B.pdf", bytes)] });
  const dom = attach(modal);
  modal.onOpen();
  const started = modal.startBatch();
  await waitFor(() => modal.progress && modal.progress.track, "the progress notice");

  const track = modal.progress.track;
  assert.equal(track.attrs.role, "progressbar", "the notice's bar is named and readable");
  assert.equal(track.attrs["aria-label"], "Import progress");
  const fill = modal.progress.fill;
  assert.equal(fill.attrs["aria-hidden"], "true", "its fill is decoration");

  modal.progress.update("Importing 1 of 2", "Reading the file", 0.5);
  assert.equal(track.attrs["aria-valuenow"], "50", "the value follows the work");
  assert.match(track.attrs["aria-valuetext"], /Reading the file/, "and says which step that is");

  await started;
});

test("import dialog: the overnight button explains itself on the screen", async () => {
  const state = await setup();
  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf")] });
  const dom = attach(modal);
  modal.onOpen();

  const hint = byClass(dom, "qt-import-overnight-hint");
  assert.ok(hint, "the overnight option has visible words");
  assert.match(hint.meta.text, /blind check/);
  assert.match(hint.meta.text, /log note/);
  assert.equal(dom.find("Start overnight").length, 1, "and its button is still there");
});

test("import dialog: Start puts the keyboard on the running screen", async () => {
  const state = await setup();
  const bytes = await textPdf();
  let release;
  state.plugin.aiChat = () => new Promise((resolve) => { release = () => resolve(SHORT_REPLY); });

  const modal = new T.PdfImportModal(state.app, state.plugin, { files: [file("Unit A.pdf", bytes)] });
  const dom = attach(modal);
  modal.onOpen();
  let claimed = 0;
  const original = modal.claimRunningFocus.bind(modal);
  modal.claimRunningFocus = () => { claimed++; original(); };
  const started = modal.start();
  await waitFor(() => typeof release === "function", "the pending AI request");

  assert.equal(claimed, 1, "Start hands focus to the rebuilt screen exactly once");
  assert.equal(attrs(modal.headerEl).tabindex, "-1", "the heading is a programmatic focus target");
  assert.match(modal.headerEl.meta.text, /Importing/, "and it is the screen's own heading");

  release();
  await started;
});
