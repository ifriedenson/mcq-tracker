"use strict";
// The feedback survey has exactly two doors: the once-per-version update notice
// and one button in Settings. Everything else that used to offer a second
// feedback path (the welcome guide's button, the Start here note's link and the
// in-settings local survey form) is gone, and this file fails if one returns.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const FEEDBACK_URL = "https://tally.so/r/PRDe1d";
const root = path.join(__dirname, "..");
const source = (name) => fs.readFileSync(path.join(root, "src", name), "utf8");
const SRC_FILES = fs.readdirSync(path.join(root, "src")).filter((name) => name.endsWith(".js"));

async function setup() {
  const app = makeApp([]);
  const plugin = new QT(app, require("../manifest.json"));
  await plugin.onload();
  return { app, plugin };
}

/** Records what a click would open instead of launching a browser. */
function captureWindowOpen() {
  const opened = [];
  const previous = globalThis.window;
  globalThis.window = { open: (url) => opened.push(url) };
  return {
    opened,
    restore: () => {
      if (previous === undefined) delete globalThis.window;
      else globalThis.window = previous;
    },
  };
}

test("feedback: the update notice links to the form and names itself", async () => {
  const { plugin } = await setup();
  const release = T.whatsNew.releaseFor(plugin.manifest.version);
  const dom = makeDom();
  const modal = new T.WhatsNewModal(plugin.app, plugin, release, { automatic: true });
  modal.containerEl = dom.root;
  modal.modalEl = dom.root;
  modal.contentEl = dom.root;
  modal.titleEl = dom.root;
  modal.open();

  const link = dom.all.find((own) => own.meta && own.meta.tag === "a" && own.meta.text === "Leave feedback");
  assert.ok(link, "the notice offers a Leave feedback link");
  const attrs = link.meta.attrs || {};
  assert.equal(attrs.href, FEEDBACK_URL, "the link points at the feedback form");
  assert.equal(attrs.title, FEEDBACK_URL, "hovering shows the URL");
  assert.equal(attrs["aria-label"], "Leave feedback (opens the feedback form in your browser)");
  assert.equal(attrs.target, "_blank");
  assert.match(attrs.rel || "", /noopener/);

  const { opened, restore } = captureWindowOpen();
  try {
    const click = link.handlers.find((handler) => handler.ev === "click");
    assert.ok(click, "the link is clickable, so the keyboard can reach it too");
    click.fn({ preventDefault() {} });
    assert.deepEqual(opened, [FEEDBACK_URL], "the click opens the form in the browser");
  } finally {
    restore();
  }
});

test("feedback: that notice still appears once per version change", async () => {
  const { app } = await setup();
  const version = require("../manifest.json").version;
  assert.equal(T.whatsNew.whatsNewShouldShow(app, version), false, "a first install stays quiet");
  T.welcome.markWelcomeSeen(app, "1.307.45");
  assert.equal(T.whatsNew.whatsNewShouldShow(app, version), true, "the update shows once");
  T.whatsNew.markWhatsNewSeen(app, version);
  assert.equal(T.whatsNew.whatsNewShouldShow(app, version), false, "and not again for the same version");
});

test("feedback: settings has one Send feedback button and no local survey form", async () => {
  const { plugin } = await setup();
  const dom = makeDom();
  obsidian.settingNames.length = 0;
  T.settingsGlobal.renderGlobalSettings(dom.root, plugin, () => {}, "about", () => {}, () => {});

  const names = obsidian.settingNames;
  const sendRows = names.filter((name) => name === "Send feedback");
  assert.equal(sendRows.length, 1, "exactly one Send feedback row");
  for (const gone of ["Feedback survey", "How is MCQ Tracker working for you?", "What do you use it for?", "Copy the feedback"]) {
    assert.equal(names.includes(gone), false, `${gone} is gone`);
  }

  const text = source("settings-global.js");
  assert.equal((text.match(/setButtonText\(t\("settings-global_0040"\)\)/g) || []).length, 1);
  assert.match(text, /setButtonText\(t\("settings-global_0040"\)\)\.onClick\(\(\) => openExternal\(links\.feedback\)\)/);
  assert.equal(require("../src/i18n-en")["settings-global_0040"], "Send feedback");
  assert.equal(T.support.normalizeSupport({}).feedbackUrl, FEEDBACK_URL, "the button's default URL is the form");
  assert.equal(T.support.supportLinks({}).feedback, FEEDBACK_URL);
});

test("feedback: the survey URL lives in one place and nowhere else", () => {
  const offenders = SRC_FILES.filter((name) => source(name).includes("tally.so"));
  assert.deepEqual(offenders, ["support.js"], "only the URL table names the form");
  assert.equal((source("support.js").match(/tally\.so/g) || []).length, 1);

  assert.equal(source("welcome-modal.js").includes("Send feedback"), false, "the welcome guide offers no feedback button");
  assert.equal(T.welcome.welcomeNoteMarkdown().includes("tally.so"), false, "the Start here note carries no survey link");
  assert.match(T.welcome.welcomeNoteMarkdown(), /Settings → Global → About/, "it points at the one place instead");
  assert.equal(source("whats-new-modal.js").includes("tally.so"), false, "the notice reuses the constant");
});
