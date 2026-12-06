"use strict";
// First-run onboarding for someone who has never used Obsidian: four words in
// plain sentences, exactly one real question, then stop for the day. The tour
// is offered to an empty vault, skipped (and said so) where question notes
// already exist, and the full command surface stays hidden until the example
// has been answered.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const firstRun = T.firstRun;
const welcome = T.welcome;

function emptyApp() {
  return makeApp([]);
}

function populatedApp() {
  return makeApp([{ path: "Questions/BIO-Q01.md" }]);
}

function openModal(plugin, options) {
  const dom = makeDom();
  const modal = new T.WelcomeModal(plugin.app, plugin, options);
  modal.containerEl = dom.root;
  modal.modalEl = dom.root;
  modal.contentEl = dom.root;
  modal.titleEl = dom.root;
  modal.open();
  return { dom, modal };
}

async function setup(app) {
  const plugin = new QT(app, require("../manifest.json"));
  await plugin.onload();
  return plugin;
}

test("first run: an empty vault is offered the tour, a vault with questions is not", async () => {
  const empty = emptyApp();
  assert.equal(firstRun.vaultHasQuestionNotes(empty), false);
  assert.equal(firstRun.firstRunShouldShow(empty), true, "an empty vault gets the tour");

  const populated = populatedApp();
  assert.equal(firstRun.vaultHasQuestionNotes(populated), true);
  assert.equal(firstRun.firstRunShouldShow(populated), false, "a vault that already holds questions skips it");
  assert.match(firstRun.FIRST_RUN_SKIP_NOTE, /already has question notes/, "the skip is said out loud");
});

test("first run: four plain words, one real question, and no command surface yet", async () => {
  const app = emptyApp();
  const plugin = await setup(app);
  const { dom } = openModal(plugin, { firstRun: true });

  assert.ok(dom.find("Your first five minutes").length);
  assert.ok(dom.find("Start with one question").length);
  for (const entry of firstRun.FIRST_RUN_TERMS) {
    assert.ok(dom.find(entry.term).length, entry.term + " is explained");
    assert.ok(dom.find(entry.plain).length, entry.term + " has its plain sentence");
  }
  assert.equal(firstRun.FIRST_RUN_TERMS.length, 4);
  assert.ok(dom.find(welcome.WELCOME_EXAMPLE.question).length, "the built-in example is the one question");
  assert.ok(dom.find("Answer this question").length);
  assert.ok(dom.find(firstRun.FIRST_RUN_COME_BACK).length, "it says to come back tomorrow");

  // The full guide waits until that question has been answered.
  for (const hidden of ["Choose modules", "More workflows", "Open practice", "Try the example question"]) {
    assert.equal(dom.find(hidden).length, 0, `${hidden} is deferred`);
  }
});

test("first run: answering unlocks the full guide and is recorded once", async () => {
  const app = emptyApp();
  const plugin = await setup(app);
  let opened = 0;
  plugin.openWelcomeExample = async () => {
    opened++;
  };
  const { dom } = openModal(plugin, { firstRun: true });
  await dom.click("Answer this question");
  assert.equal(opened, 1, "the one question is what gets opened");
  assert.equal(firstRun.firstRunAnswered(app), true);
  assert.equal(firstRun.firstRunShouldShow(app), false, "the tour is not offered again");

  const again = openModal(plugin);
  assert.ok(again.dom.find("Choose modules").length, "the command surface is there afterwards");
  assert.ok(again.dom.find("More workflows").length);
});

test("first run: skip dismisses it without asking the question", async () => {
  const app = emptyApp();
  const plugin = await setup(app);
  const { dom } = openModal(plugin, { firstRun: true });
  await dom.click("Skip for now");
  assert.equal(firstRun.loadFirstRunState(app).seen, true);
  assert.equal(firstRun.firstRunShouldShow(app), false);

  const everything = openModal(plugin, { firstRun: true });
  await everything.dom.click("Show me everything instead");
  assert.ok(everything.dom.find("Choose modules").length, "the escape hatch lands on the full guide");
});

test("first run: the plugin never opens a modal while loading", async () => {
  const app = populatedApp();
  obsidian.modals.length = 0;
  obsidian.notices.length = 0;
  await setup(app);
  assert.equal(obsidian.modals.length, 0, "startup opens nothing by itself");
  assert.equal(firstRun.firstRunShouldShow(app), false);
});
