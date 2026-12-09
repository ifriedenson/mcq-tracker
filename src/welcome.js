const { t } = require("./strings");
"use strict";
/*
 * First-run guide data and per-device onboarding state. Nothing here touches a vault note.
 *
 * Every label and every sentence reaches the screen through the string table,
 * and it resolves through a getter rather than once at load: the guide can open
 * in Spanish after a mid-session language switch, and a key that is missing in
 * the active language throws instead of showing English.
 */
const WELCOME_STORAGE_KEY = "mcqTrackerWelcome";
const WELCOME_NOTE_PATH = "MCQ Tracker Start here.md";
// The properties block is note identity, not copy: it never changes with language.
const WELCOME_NOTE_FRONTMATTER = "---\nmcq_tracker_welcome: true\n---\n\n";

const WELCOME_MODULE_INFO = [
  {
    id: "mcq",
    get label() {
      return t("welcome_0001");
    },
    get description() {
      return t("welcome-content_0001");
    },
  },
  {
    id: "cards",
    get label() {
      return t("welcome_0002");
    },
    get description() {
      return t("welcome-content_0002");
    },
  },
  {
    id: "calendar",
    get label() {
      return t("welcome_0003");
    },
    get description() {
      return t("welcome-content_0003");
    },
  },
  {
    id: "assignments",
    get label() {
      return t("welcome_0004");
    },
    get description() {
      return t("welcome-content_0004");
    },
  },
  {
    id: "ai",
    get label() {
      return t("welcome_0005");
    },
    get description() {
      return t("welcome-content_0005");
    },
  },
  {
    id: "reference",
    get label() {
      return t("welcome_0006");
    },
    get description() {
      return t("welcome-content_0006");
    },
  },
];

const WELCOME_PRESETS = [
  {
    id: "ap",
    get label() {
      return t("welcome_0007");
    },
    get description() {
      return t("welcome-content_0007");
    },
    adaptive: true,
    adaptiveFrequency: true,
    modules: { mcq: true, cards: true, calendar: true, assignments: true, ai: false, reference: true },
  },
  {
    id: "sat",
    get label() {
      return t("welcome_0008");
    },
    get description() {
      return t("welcome-content_0008");
    },
    adaptive: true,
    modules: { mcq: true, cards: false, calendar: false, assignments: true, ai: false, reference: false },
  },
  {
    id: "university",
    get label() {
      return t("welcome_0009");
    },
    get description() {
      return t("welcome-content_0009");
    },
    adaptive: true,
    adaptiveFrequency: true,
    modules: { mcq: true, cards: true, calendar: true, assignments: true, ai: false, reference: false },
  },
  {
    id: "language",
    get label() {
      return t("welcome_0010");
    },
    get description() {
      return t("welcome-content_0010");
    },
    adaptiveFrequency: true,
    modules: { mcq: true, cards: true, calendar: false, assignments: false, ai: false, reference: false },
  },
  {
    id: "stem",
    get label() {
      return t("welcome_0011");
    },
    get description() {
      return t("welcome-content_0011");
    },
    adaptive: true,
    modules: { mcq: true, cards: false, calendar: false, assignments: true, ai: false, reference: true },
  },
  {
    id: "flashcards",
    get label() {
      return t("welcome_0012");
    },
    get description() {
      return t("welcome-content_0012");
    },
    adaptiveFrequency: true,
    modules: { mcq: false, cards: true, calendar: false, assignments: false, ai: false, reference: false },
  },
  {
    id: "off",
    get label() {
      return t("welcome_0013");
    },
    get description() {
      return t("welcome-content_0013");
    },
    modules: { mcq: false, cards: false, calendar: false, assignments: false, ai: false, reference: false },
  },
];

const WELCOME_SETUP_STEPS = [
  {
    id: "example",
    get title() {
      return t("welcome-content_0014");
    },
    get body() {
      return t("welcome-content_0017");
    },
  },
  {
    id: "answer",
    get title() {
      return t("welcome-content_0015");
    },
    get body() {
      return t("welcome-content_0018");
    },
  },
  {
    id: "review",
    get title() {
      return t("welcome-content_0016");
    },
    get body() {
      return t("welcome-content_0019");
    },
  },
];

const WELCOME_EXAMPLE = {
  get question() {
    return t("welcome-content_0020");
  },
  get choices() {
    return [t("welcome-content_0021"), t("welcome-content_0022"), t("welcome-content_0023"), t("welcome-content_0024")];
  },
  answer: "A",
  get explanation() {
    return t("welcome-content_0025");
  },
  get course() {
    return t("welcome-content_0026");
  },
  get skill() {
    return t("welcome-content_0027");
  },
  // Stored in the question note as a machine value; not shown, so not translated.
  difficulty: "easy",
};

const WELCOME_STEPS = [
  {
    id: "import",
    get title() {
      return t("welcome-content_0028");
    },
    get body() {
      return t("welcome-content_0034");
    },
    get button() {
      return t("welcome-content_0040");
    },
    action: "import",
  },
  {
    id: "practice",
    get title() {
      return t("welcome-content_0029");
    },
    get body() {
      return t("welcome-content_0035");
    },
    get button() {
      return t("welcome-content_0041");
    },
    action: "practice",
  },
  {
    id: "today",
    get title() {
      return t("welcome-content_0030");
    },
    get body() {
      return t("welcome-content_0036");
    },
    get button() {
      return t("welcome-content_0042");
    },
    action: "today",
  },
  {
    id: "card",
    get title() {
      return t("welcome-content_0031");
    },
    get body() {
      return t("welcome-content_0037");
    },
    get button() {
      return t("welcome-content_0043");
    },
    action: "card",
  },
  {
    id: "calendar",
    get title() {
      return t("welcome-content_0032");
    },
    get body() {
      return t("welcome-content_0038");
    },
    get button() {
      return t("welcome-content_0044");
    },
    action: "calendar",
  },
  {
    id: "settings",
    get title() {
      return t("welcome-content_0033");
    },
    get body() {
      return t("welcome-content_0039");
    },
    get button() {
      return t("welcome-content_0045");
    },
    action: "settings",
  },
];

function welcomeNoteMarkdown() {
  return WELCOME_NOTE_FRONTMATTER + t("welcome-content_0047");
}

function emptyWelcomeState() {
  return { seenVersion: "", dismissed: false, completed: [] };
}

function normalizeWelcomeState(value) {
  const src = value && typeof value === "object" ? value : {};
  const completed = Array.isArray(src.completed) ? src.completed.filter((id) => WELCOME_STEPS.some((step) => step.id === id)) : [];
  return {
    seenVersion: String(src.seenVersion || ""),
    dismissed: src.dismissed === true,
    completed: [...new Set(completed)],
  };
}

function loadWelcomeState(app) {
  try {
    const raw = app && app.loadLocalStorage ? app.loadLocalStorage(WELCOME_STORAGE_KEY) : null;
    return normalizeWelcomeState(raw);
  } catch (e) {
    return emptyWelcomeState();
  }
}

function saveWelcomeState(app, state) {
  if (!app || !app.saveLocalStorage) return;
  app.saveLocalStorage(WELCOME_STORAGE_KEY, normalizeWelcomeState(state));
}

function welcomeShouldShow(app) {
  return !loadWelcomeState(app).seenVersion;
}

function markWelcomeSeen(app, version) {
  const state = loadWelcomeState(app);
  state.seenVersion = String(version || "seen");
  state.dismissed = true;
  saveWelcomeState(app, state);
  return state;
}

function markWelcomeStep(app, stepId) {
  const state = loadWelcomeState(app);
  if (WELCOME_STEPS.some((step) => step.id === stepId) && !state.completed.includes(stepId)) {
    state.completed.push(stepId);
    saveWelcomeState(app, state);
  }
  return state;
}

function moduleSummary(modules) {
  const on = WELCOME_MODULE_INFO.filter((m) => modules && modules[m.id]).map((m) => m.label);
  return on.length ? on.join(", ") : t("welcome-content_0046");
}

module.exports = {
  WELCOME_MODULE_INFO,
  WELCOME_NOTE_FRONTMATTER,
  WELCOME_NOTE_PATH,
  WELCOME_PRESETS,
  WELCOME_SETUP_STEPS,
  WELCOME_EXAMPLE,
  WELCOME_STEPS,
  WELCOME_STORAGE_KEY,
  emptyWelcomeState,
  loadWelcomeState,
  markWelcomeSeen,
  markWelcomeStep,
  moduleSummary,
  normalizeWelcomeState,
  saveWelcomeState,
  welcomeNoteMarkdown,
  welcomeShouldShow,
};
