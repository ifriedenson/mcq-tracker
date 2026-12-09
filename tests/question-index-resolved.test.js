"use strict";
/*
 * The first view can ask for questions while Obsidian has not resolved the
 * metadata cache yet. A scan taken then finds no frontmatter, and before this
 * test the empty index was kept for the whole session: a vault with questions
 * opened on "0 questions" until a note changed.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp } = require("./helpers/fake");

const { Plugin: QT } = load();

test("question index: a scan before the cache resolves is not kept", async () => {
  const app = makeApp([{ path: "Questions/Q1.md" }]);
  const readCache = app.metadataCache.getFileCache;
  let cacheReady = false;
  app.metadataCache.getFileCache = (file) => (cacheReady ? readCache(file) : { frontmatter: null, headings: [] });

  const plugin = new QT(app, require("../manifest.json"));
  await plugin.onload();

  // The session starts with an empty index, exactly as a cold start does.
  assert.equal(plugin.getQuestions().length, 0, "no frontmatter means no questions yet");
  assert.equal(plugin._questionIndex.size, 0);

  // Obsidian finishes parsing: the note now has frontmatter.
  cacheReady = true;
  assert.equal(typeof app.handlers["cache:resolved"], "function", "the plugin waits for the cache to resolve");
  app.handlers["cache:resolved"]();

  assert.equal(plugin.getQuestions().length, 1, "the resolved cache is read without a restart");
});

test("question index: a resolved cache with the same count does not rebuild views", async () => {
  const app = makeApp([{ path: "Questions/Q1.md" }]);
  const plugin = new QT(app, require("../manifest.json"));
  await plugin.onload();

  assert.equal(plugin.getQuestions().length, 1);
  let renders = 0;
  const leaf = { view: { render: () => { renders += 1; } } };
  app.workspace.getLeavesOfType = () => [leaf];

  app.handlers["cache:resolved"]();

  assert.equal(renders, 0, "an unchanged count leaves the open view alone");
});
