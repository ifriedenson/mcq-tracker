"use strict";
/*
 * Settings navigation, level one: categories. Level two: pages.
 *
 * A page names the settings renderer that already exists (`module`), and
 * optionally the tab inside it (`tab`). The MCQ Tracker module keeps its five
 * tabs, but each one is its own destination here instead of a second tab row,
 * so nothing is rendered twice and no settings store changes shape.
 */
const { STUDY_TOOL_SETTINGS_MODULES } = require("./study-tool-settings");
const { t, tp } = require("./strings");

const STUDY_TOOL_BY_ID = Object.fromEntries(STUDY_TOOL_SETTINGS_MODULES.map((module) => [module.id, module]));

/** Builds a page for an existing study-tool settings module. */
function toolPage(id) {
  const module = STUDY_TOOL_BY_ID[id];
  if (!module) throw new Error(`settings: no study tool settings module named "${id}"`);
  return { id, label: module.label, module: id, icon: module.icon };
}

const CATEGORIES = [
  {
    id: "practice",
    label: t("settings-categories_0001"),
    icon: "list-checks",
    description: "Run questions, review what is due, and read how practice is going.",
    pages: [
      { id: "mcq-practice", label: t("settings-categories_0002"), module: "mcq", tab: "practice", icon: "play" },
      { id: "mcq-review", label: t("settings-categories_0003"), module: "mcq", tab: "review", icon: "repeat" },
      { id: "mcq-daily", label: t("settings-categories_0004"), module: "mcq", tab: "daily", icon: "sun" },
      { id: "note-review", label: t("settings-categories_0005"), module: "note-review", icon: "notebook" },
      { id: "review-sidebar", label: t("settings-categories_0006"), module: "review-sidebar", icon: "calendar-check" },
      { id: "review-calendar", label: t("settings-categories_0007"), module: "review-calendar", icon: "calendar-clock" },
      { id: "study-stats", label: t("settings-categories_0008"), module: "study-stats", icon: "bar-chart-3" },
      { id: "mcq-about", label: t("settings-categories_0009"), module: "mcq", tab: "about", icon: "download" },
    ],
  },
  {
    id: "memory",
    label: t("settings-categories_0010"),
    icon: "layers",
    description: "Flashcards, recall schedules and the pace of spaced review.",
    pages: [
      { id: "cards", label: t("settings-categories_0011"), module: "cards", icon: "layers" },
      toolPage("recall-scheduler"),
      toolPage("retention"),
      toolPage("scheduler-fit"),
      toolPage("card-archive"),
      toolPage("quiz-index"),
    ],
  },
  {
    id: "planning",
    label: t("settings-categories_0012"),
    icon: "graduation-cap",
    description: "Courses, calendar, assignments, time and the study plan for the week.",
    pages: [
      { id: "calendar", label: t("settings-categories_0013"), module: "calendar", icon: "graduation-cap" },
      { id: "assignments", label: t("settings-categories_0014"), module: "assignments", icon: "clipboard-list" },
      { id: "pomodoro", label: t("settings-categories_0015"), module: "pomodoro", icon: "timer" },
      { id: "local-events", label: t("settings-categories_0016"), module: "local-events", icon: "calendar-plus" },
      toolPage("study-goals"),
      toolPage("topic-planner"),
      toolPage("study-flow"),
      toolPage("study-tasks"),
      toolPage("time-blocks"),
      toolPage("courses"),
      toolPage("subjects"),
      toolPage("course-health"),
      toolPage("course-templates"),
      toolPage("study-nudge"),
    ],
  },
  {
    id: "notes",
    label: t("settings-categories_0017"),
    icon: "notebook-pen",
    description: "Writing, reading, documents and the study tools that read your notes.",
    pages: [
      toolPage("cornell"),
      toolPage("lecture-log"),
      toolPage("lecture-notes"),
      toolPage("deep-notes"),
      toolPage("feynman"),
      toolPage("feynman-ai"),
      toolPage("vocabulary"),
      toolPage("reading-library"),
      toolPage("citations"),
      toolPage("annotations"),
      toolPage("pdf-annotations"),
      toolPage("advanced-tables"),
      toolPage("read-aloud"),
      toolPage("audio-bookmarks"),
      toolPage("vault-search"),
      toolPage("study-map"),
      toolPage("quiz-maker"),
      toolPage("sat-math"),
      toolPage("cbt-exam"),
      toolPage("sfc-cards"),
      { id: "reference", label: t("settings-categories_0018"), module: "reference", icon: "book-open" },
    ],
  },
  {
    id: "agent",
    label: t("settings-categories_0019"),
    icon: "sparkles",
    description: "The assistant: backend, models, commands, memory and what it may see.",
    pages: [{ id: "mcq-ai", label: t("settings-categories_0020"), module: "mcq", tab: "ai", icon: "sparkles" }],
  },
  {
    id: "app",
    label: t("settings-categories_0021"),
    icon: "settings",
    description: "Plugin-wide switches and modules.",
    pages: [
      { id: "global", label: t("settings-categories_0022"), module: "global", icon: "toggle-left" },
    ],
  },
];

const SETTINGS_PAGES = CATEGORIES.flatMap((category) => category.pages.map((page) => Object.assign({}, page, { category: category.id })));

/*
 * Simple settings is the beginner path: the pages needed to practise, review,
 * ask the assistant and switch the main modules on. Optional tools and the
 * specialist pages stay in the full tree. A main module that is already on
 * keeps its own page visible, so turning on Cards does not hide its settings.
 */
const SIMPLE_PAGE_IDS = new Set(["mcq-practice", "mcq-review", "mcq-ai", "global"]);
const SIMPLE_MODULE_PAGES = [
  ["cards", "cards", "cardsEnabled"],
  ["calendar", "calendar", "calendarEnabled"],
  ["assignments", "assignments", "assignmentsEnabled"],
];

function simpleSettingsEnabled(plugin) {
  return !!(plugin && plugin.settings && plugin.settings.simpleSettings === true);
}

/** The category/page tree for the current settings mode. */
function settingsCategoriesFor(plugin) {
  if (!simpleSettingsEnabled(plugin)) return CATEGORIES;
  const pageIds = new Set(SIMPLE_PAGE_IDS);
  for (const [moduleId, pageId, getter] of SIMPLE_MODULE_PAGES) {
    let enabled = false;
    try {
      enabled = typeof plugin[getter] === "function" && !!plugin[getter]();
    } catch (e) {
      enabled = false;
    }
    if (enabled) pageIds.add(pageId);
  }
  return CATEGORIES.map((category) =>
    Object.assign({}, category, { pages: category.pages.filter((page) => pageIds.has(page.id)) })
  ).filter((category) => category.pages.length > 0);
}

function settingsPageVisible(plugin, pageId) {
  return settingsCategoriesFor(plugin).some((category) => category.pages.some((page) => page.id === pageId));
}

const SETTINGS_PAGE_BY_ID = Object.fromEntries(SETTINGS_PAGES.map((page) => [page.id, page]));

/** The first page that renders a module, used when a caller only knows the module id. */
const FIRST_PAGE_BY_MODULE = {};
for (const page of SETTINGS_PAGES) {
  if (!FIRST_PAGE_BY_MODULE[page.module]) FIRST_PAGE_BY_MODULE[page.module] = page.id;
}

function categoryForPage(pageId) {
  const page = SETTINGS_PAGE_BY_ID[pageId];
  return CATEGORIES.find((category) => page && category.id === page.category) || CATEGORIES[0];
}

function pageForModule(moduleId) {
  return FIRST_PAGE_BY_MODULE[moduleId] || SETTINGS_PAGES[0].id;
}

module.exports = {
  SETTINGS_CATEGORIES: CATEGORIES,
  SETTINGS_PAGES,
  SETTINGS_PAGE_BY_ID,
  SIMPLE_PAGE_IDS,
  categoryForPage,
  pageForModule,
  settingsCategoriesFor,
  settingsPageVisible,
  simpleSettingsEnabled,
};
