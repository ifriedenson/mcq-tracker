"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const whatsNew = T.whatsNew;
const welcome = T.welcome;

async function setup() {
  const app = makeApp([]);
  const plugin = new QT(app, require("../manifest.json"));
  await plugin.onload();
  return { app, plugin };
}

test("what's new: every release lists only new features and fixes", () => {
  const manifest = require("../manifest.json");
  const release = whatsNew.releaseFor(manifest.version);
  assert.ok(release, "the manifest version has bundled notes");
  assert.equal(whatsNew.latestRelease().version, release.version);
  // Process words never belong in the update window: a user wants to know what
  // was added or fixed, not how it was tested, checked, measured or proven.
  const PROCESS_WORDS = /\b(tests?|tested|testing|checks?|checked|checking|verif(y|ies|ied|ication)|measures?|measured|measurement|evidence|proof|proves?|proven|suite|coverage|lint|screenshots?|benchmarks?)\b/i;
  for (const entry of whatsNew.RELEASES) {
    assert.match(entry.version, /^\d+\.\d+\.\d+$/);
    assert.ok(entry.date.length > 5, "the release has a date");
    assert.ok(entry.title.length > 3, "the release has a title");
    assert.ok(Array.isArray(entry.bullets), entry.version + " lists bullets");
    assert.ok(entry.bullets.length >= 1 && entry.bullets.length <= 5,
      entry.version + " keeps the update window short (" + entry.bullets.length + " bullets)");
    for (const line of entry.bullets) {
      assert.equal(typeof line, "string", entry.version + " bullet is text");
      // One line a person can scan in the popup, not a paragraph of evidence.
      assert.ok(line.length >= 20 && line.length <= 120,
        entry.version + " bullet stays one short line: " + line);
      assert.ok(!/%/.test(line), entry.version + " bullet carries no percentage: " + line);
      assert.ok(!PROCESS_WORDS.test(line),
        entry.version + " bullet names a feature or a fix, never process: " + line);
      assert.ok(!/\bbecause\b/i.test(line),
        entry.version + " bullet states what changed, not why: " + line);
    }
    // The old evidence surface is gone: no summary paragraph, no per-item bodies.
    assert.equal(entry.summary, undefined, entry.version + " has no paragraph summary");
    assert.equal(entry.highlights, undefined, entry.version + " has no numbered highlights");
  }
});

test("what's new: a first install stays quiet, then an update shows once", async () => {
  const { app } = await setup();
  assert.equal(whatsNew.whatsNewShouldShow(app, "1.307.11"), false, "a first install is owned by the welcome guide");

  welcome.markWelcomeSeen(app, "1.307.10");
  assert.equal(whatsNew.whatsNewShouldShow(app, "1.307.11"), true, "a previous version unlocks the update note");
  assert.equal(whatsNew.whatsNewShouldShow(app, "1.307.10"), false, "the same version does not repeat");

  const state = whatsNew.markWhatsNewSeen(app, "1.307.11");
  assert.equal(state.seenVersion, "1.307.11");
  assert.ok(state.seenAt.length > 10);
  assert.equal(whatsNew.whatsNewShouldShow(app, "1.307.11"), false, "the note is dismissed for this version");
});

test("what's new: an unknown version has no note and no popup", async () => {
  const { app } = await setup();
  welcome.markWelcomeSeen(app, "1.295.0");
  assert.equal(whatsNew.releaseFor("9.9.9"), null);
  assert.equal(whatsNew.whatsNewShouldShow(app, "9.9.9"), false);
});

test("what's new: startup schedules the note for an existing install", async () => {
  const original = global.activeWindow.setTimeout;
  const timers = [];
  global.activeWindow.setTimeout = (fn, ms) => {
    timers.push({ fn, ms });
    return timers.length;
  };
  try {
    const app = makeApp([]);
    welcome.markWelcomeSeen(app, "1.296.0");
    app.workspace.onLayoutReady = (callback) => callback();
    const before = obsidian.modals.length;
    const plugin = new QT(app, require("../manifest.json"));
    await plugin.onload();

    assert.equal(obsidian.modals.length, before, "the update note waits for the workspace");
    const scheduled = timers.filter((timer) => timer.ms === 1600);
    assert.equal(scheduled.length, 1, "one update note is scheduled");
    scheduled[0].fn();
    assert.equal(obsidian.modals.length, before + 1);
    assert.ok(obsidian.modals.at(-1) instanceof T.WhatsNewModal);
  } finally {
    global.activeWindow.setTimeout = original;
  }
});

test("what's new: the command opens the bundled note and the modal marks it seen", async () => {
  const { app, plugin } = await setup();
  const release = whatsNew.releaseFor(plugin.manifest.version);
  const command = plugin.commands.find((entry) => entry.id === "open-whats-new");
  assert.ok(command, "the command is registered");
  const before = obsidian.modals.length;
  command.callback();
  assert.equal(obsidian.modals.length, before + 1);
  assert.ok(obsidian.modals.at(-1) instanceof T.WhatsNewModal);

  const dom = makeDom();
  const modal = new T.WhatsNewModal(app, plugin, release, { automatic: true });
  modal.containerEl = dom.root;
  modal.modalEl = dom.root;
  modal.contentEl = dom.root;
  modal.titleEl = dom.root;
  modal.open();

  assert.ok(dom.find(`Updated to ${release.version}`).length);
  assert.ok(dom.find(release.title).length);
  assert.ok(dom.find("Open practice").length);
  for (const line of release.bullets) assert.ok(dom.find(line).length, line);
  // The popup is a plain list, not numbered cards with a paragraph each.
  const list = dom.all.find((element) => element.classes && element.classes.has("qt-whats-new-bullets"));
  assert.ok(list, "the bullets render as a list");
  assert.equal(list.children.length, release.bullets.length, "one list item per bullet");
  assert.equal(dom.all.filter((element) => element.classes && element.classes.has("qt-whats-new-number")).length, 0);
  assert.match(dom.texts().join(" "), /Show what's new/);

  await dom.click("Got it");
  assert.equal(whatsNew.loadWhatsNewState(app).seenVersion, release.version);
});

test("what's new: the feedback link and its note keep a gap", () => {
  // Rendered in a real window, the link and the note ran together as
  // "Leave feedbackOpens the feedback form…" because the row had no layout.
  const fs = require("node:fs");
  const path = require("node:path");
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  const rule = css.match(/\.qt-whats-new-feedback\s*\{[^}]*\}/);
  assert.ok(rule, "the feedback row has a rule");
  assert.match(rule[0], /display:\s*flex/);
  assert.match(rule[0], /gap:/);
  const note = css.match(/\.qt-whats-new-feedback-note\s*\{[^}]*\}/);
  assert.ok(note, "the note beside the link has a rule");
});
