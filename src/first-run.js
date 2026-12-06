"use strict";
/*
 * First-run onboarding for someone who has never used Obsidian.
 *
 * One Tally answer said setup was easy but "I didn't know what obsidian was
 * before this", so the first five minutes explain four words in plain
 * sentences, ask the reader to answer exactly one real question from the
 * built-in example, and tell them to stop for the day. The full command
 * surface stays hidden until that question has been answered.
 *
 * Per-device only, like the rest of onboarding: nothing here touches a note.
 * A vault that already holds question notes skips all of it, and the plugin
 * says so instead of showing a tour to someone who does not need one.
 */
const { str } = require("./util");

const FIRST_RUN_STORAGE_KEY = "mcqTrackerFirstRun";

const FIRST_RUN_TERMS = [
  { term: "A vault", plain: "A vault is just a folder on your computer. Everything Obsidian shows you lives inside that one folder." },
  { term: "A folder", plain: "Folders inside the vault keep notes together. The questions this plugin writes go into a folder called Questions." },
  { term: "A note", plain: "A note is one text file. Each question is its own note, so you can open it, read it and edit it like any other." },
  { term: "A plugin", plain: "A plugin is an add-on to Obsidian. This one turns those notes into practice, marks your answers and brings a question back later." },
];

const FIRST_RUN_COME_BACK = "That is the whole first day. Come back tomorrow and Today will bring this question back, so you can see what remembering it looks like.";

const FIRST_RUN_SKIP_NOTE = "This vault already has question notes, so the first-run setup is skipped. Open welcome guide any time from the command palette.";

function normalizeFirstRunState(value) {
  let src = value;
  if (typeof src === "string") {
    try {
      src = JSON.parse(src);
    } catch (e) {
      src = null;
    }
  }
  if (!src || typeof src !== "object") return { seen: false, answeredAt: "" };
  return {
    seen: src.seen === true,
    answeredAt: typeof src.answeredAt === "string" ? src.answeredAt : "",
  };
}

function loadFirstRunState(app) {
  try {
    const raw = app && app.loadLocalStorage ? app.loadLocalStorage(FIRST_RUN_STORAGE_KEY) : null;
    return normalizeFirstRunState(raw);
  } catch (e) {
    return normalizeFirstRunState(null);
  }
}

function saveFirstRunState(app, state) {
  if (!app || !app.saveLocalStorage) return;
  try {
    app.saveLocalStorage(FIRST_RUN_STORAGE_KEY, normalizeFirstRunState(state));
  } catch (e) {
    // Restricted workspaces can refuse storage; the tour still works for this run.
  }
}

function markFirstRunSeen(app) {
  const state = loadFirstRunState(app);
  state.seen = true;
  saveFirstRunState(app, state);
  return state;
}

/** The reader opened the example and answered it; the full surface may show. */
function markFirstRunAnswered(app) {
  const state = loadFirstRunState(app);
  state.answeredAt = new Date().toISOString();
  saveFirstRunState(app, state);
  return state;
}

function firstRunAnswered(app) {
  return !!loadFirstRunState(app).answeredAt;
}

/** A question note is a Markdown note whose properties carry a question_id. */
function isQuestionNote(file, app) {
  if (!file || !/\.md$/i.test(str(file.path))) return false;
  const cache = app && app.metadataCache;
  const fm = cache && typeof cache.getFileCache === "function" ? (cache.getFileCache(file) || {}).frontmatter : null;
  if (fm) return !!str(fm.question_id).trim() || str(fm.type).trim() === "question";
  return !!str(file.fm && file.fm.question_id).trim();
}

function vaultHasQuestionNotes(app) {
  const vault = app && app.vault;
  const files = vault && typeof vault.getMarkdownFiles === "function" ? vault.getMarkdownFiles() : [];
  return files.some((file) => isQuestionNote(file, app));
}

/**
 * Whether the first-run tour should be offered: never seen it, never answered
 * the example, and nothing in the vault already makes the tour pointless.
 */
function firstRunShouldShow(app) {
  if (loadFirstRunState(app).seen) return false;
  if (firstRunAnswered(app)) return false;
  return !vaultHasQuestionNotes(app);
}

module.exports = {
  FIRST_RUN_COME_BACK,
  FIRST_RUN_SKIP_NOTE,
  FIRST_RUN_STORAGE_KEY,
  FIRST_RUN_TERMS,
  firstRunAnswered,
  firstRunShouldShow,
  isQuestionNote,
  loadFirstRunState,
  markFirstRunAnswered,
  markFirstRunSeen,
  normalizeFirstRunState,
  saveFirstRunState,
  vaultHasQuestionNotes,
};
