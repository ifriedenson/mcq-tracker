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
  return { id, labelKey: module.labelKey, get label() { return t(module.labelKey); }, module: id, icon: module.icon }; // i18n-allow-dynamic: module.labelKey is always one of the study-tool-settings labelKey literals
}

const CATEGORIES = [
  {
    id: "practice",
    labelKey: "settings-categories_0001", get label() { return t("settings-categories_0001"); },
    icon: "list-checks",
    descriptionKey: "settings-categories_0023", get description() { return t("settings-categories_0023"); },
    pages: [
      { id: "mcq-practice", labelKey: "settings-categories_0002", get label() { return t("settings-categories_0002"); }, module: "mcq", tab: "practice", icon: "play" },
      { id: "mcq-review", labelKey: "settings-categories_0003", get label() { return t("settings-categories_0003"); }, module: "mcq", tab: "review", icon: "repeat" },
      { id: "mcq-daily", labelKey: "settings-categories_0004", get label() { return t("settings-categories_0004"); }, module: "mcq", tab: "daily", icon: "sun" },
      { id: "note-review", labelKey: "settings-categories_0005", get label() { return t("settings-categories_0005"); }, module: "note-review", icon: "notebook" },
      { id: "review-sidebar", labelKey: "settings-categories_0006", get label() { return t("settings-categories_0006"); }, module: "review-sidebar", icon: "calendar-check" },
      { id: "review-calendar", labelKey: "settings-categories_0007", get label() { return t("settings-categories_0007"); }, module: "review-calendar", icon: "calendar-clock" },
      { id: "study-stats", labelKey: "settings-categories_0008", get label() { return t("settings-categories_0008"); }, module: "study-stats", icon: "bar-chart-3" },
      { id: "mcq-about", labelKey: "settings-categories_0009", get label() { return t("settings-categories_0009"); }, module: "mcq", tab: "about", icon: "download" },
    ],
  },
  {
    id: "memory",
    labelKey: "settings-categories_0010", get label() { return t("settings-categories_0010"); },
    icon: "layers",
    descriptionKey: "settings-categories_0024", get description() { return t("settings-categories_0024"); },
    pages: [
      { id: "cards", labelKey: "settings-categories_0011", get label() { return t("settings-categories_0011"); }, module: "cards", icon: "layers" },
      toolPage("recall-scheduler"),
      toolPage("retention"),
      toolPage("scheduler-fit"),
      toolPage("card-archive"),
      toolPage("quiz-index"),
    ],
  },
  {
    id: "planning",
    labelKey: "settings-categories_0012", get label() { return t("settings-categories_0012"); },
    icon: "graduation-cap",
    descriptionKey: "settings-categories_0025", get description() { return t("settings-categories_0025"); },
    pages: [
      { id: "calendar", labelKey: "settings-categories_0013", get label() { return t("settings-categories_0013"); }, module: "calendar", icon: "graduation-cap" },
      { id: "assignments", labelKey: "settings-categories_0014", get label() { return t("settings-categories_0014"); }, module: "assignments", icon: "clipboard-list" },
      { id: "pomodoro", labelKey: "settings-categories_0015", get label() { return t("settings-categories_0015"); }, module: "pomodoro", icon: "timer" },
      { id: "local-events", labelKey: "settings-categories_0016", get label() { return t("settings-categories_0016"); }, module: "local-events", icon: "calendar-plus" },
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
    labelKey: "settings-categories_0017", get label() { return t("settings-categories_0017"); },
    icon: "notebook-pen",
    descriptionKey: "settings-categories_0026", get description() { return t("settings-categories_0026"); },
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
      { id: "reference", labelKey: "settings-categories_0018", get label() { return t("settings-categories_0018"); }, module: "reference", icon: "book-open" },
    ],
  },
  {
    id: "agent",
    labelKey: "settings-categories_0019", get label() { return t("settings-categories_0019"); },
    icon: "sparkles",
    descriptionKey: "settings-categories_0027", get description() { return t("settings-categories_0027"); },
    pages: [{ id: "mcq-ai", labelKey: "settings-categories_0020", get label() { return t("settings-categories_0020"); }, module: "mcq", tab: "ai", icon: "sparkles" }],
  },
  {
    id: "app",
    labelKey: "settings-categories_0021", get label() { return t("settings-categories_0021"); },
    icon: "settings",
    descriptionKey: "settings-categories_0028", get description() { return t("settings-categories_0028"); },
    pages: [
      { id: "global", labelKey: "settings-categories_0022", get label() { return t("settings-categories_0022"); }, module: "global", icon: "toggle-left" },
    ],
  },
];

/*
 * The copies keep a live label: Object.assign and object spread evaluate
 * getters, so the getter is defined on the copy after the plain fields land.
 */
function copyPage(category, page) {
  const copy = Object.assign({}, page, { category: category.id, labelKey: page.labelKey });
  Object.defineProperty(copy, "label", {
    enumerable: true,
    configurable: true,
    get() {
      return t(page.labelKey); // i18n-allow-dynamic: page.labelKey is always one of the settings-categories labelKey literals
    },
  });
  return copy;
}
const SETTINGS_PAGES = CATEGORIES.flatMap((category) => category.pages.map((page) => copyPage(category, page)));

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
