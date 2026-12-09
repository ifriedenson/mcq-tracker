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
const { t } = require("./strings");
const { str } = require("./util");

const FIRST_RUN_STORAGE_KEY = "mcqTrackerFirstRun";

// The copy is read through getters, not stored: plugin.js and the welcome
// modal read these exports after the language may already have switched, and
// a value frozen at require time would stay English.
const FIRST_RUN_TERMS_COPY = [
  { termKey: "first-run-content_0001", plainKey: "first-run-content_0002" },
  { termKey: "first-run-content_0003", plainKey: "first-run-content_0004" },
  { termKey: "first-run-content_0005", plainKey: "first-run-content_0006" },
  { termKey: "first-run-content_0007", plainKey: "first-run-content_0008" },
];

function firstRunTerms() {
  return FIRST_RUN_TERMS_COPY.map((entry) => ({
    term: t(entry.termKey), // i18n-allow-dynamic: keys are the literals above
    plain: t(entry.plainKey), // i18n-allow-dynamic: keys are the literals above
  }));
}

function firstRunComeBack() {
  return t("first-run-content_0009");
}

function firstRunSkipNote() {
  return t("first-run-content_0010");
}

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
  get FIRST_RUN_COME_BACK() {
    return firstRunComeBack();
  },
  get FIRST_RUN_SKIP_NOTE() {
    return firstRunSkipNote();
  },
  FIRST_RUN_STORAGE_KEY,
  get FIRST_RUN_TERMS() {
    return firstRunTerms();
  },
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
