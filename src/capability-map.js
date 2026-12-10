const { t, tp } = require("./strings");
"use strict";
/*
 * One plain-language map of what the plugin can do, grouped the way a reader
 * who has never used Obsidian thinks about it. Every row names a command the
 * palette already has, so a row is a real door rather than a description of
 * one, and a row that needs AI says so on its face.
 *
 * This is not the README and not a landing page: no marketing, no feature
 * counts, no "powerful". If a row cannot be reached by one click it does not
 * belong here.
 */
const CAPABILITY_GROUPS = [
  {
    id: "practice",
    get title() { return t("capability-map_0025"); },
    get plain() { return t("capability-map_0026"); },
    items: [
      { id: "practice", label: t("capability-map_0001"), get plain() { return t("capability-map_0039"); }, command: "open-practice-view" },
      { id: "quick", label: t("capability-map_0002"), get plain() { return t("capability-map_0040"); }, command: "quick-practice" },
      { id: "timed", label: t("capability-map_0003"), get plain() { return t("capability-map_0041"); }, command: "timed-test" },
      { id: "weak", label: t("capability-map_0004"), get plain() { return t("capability-map_0042"); }, command: "weak-spots" },
      { id: "errors", label: t("capability-map_0005"), get plain() { return t("capability-map_0043"); }, command: "error-log" },
    ],
  },
  {
    id: "notes",
    get title() { return t("capability-map_0027"); },
    get plain() { return t("capability-map_0028"); },
    items: [
      { id: "paste", label: t("capability-map_0006"), get plain() { return t("capability-map_0044"); }, command: "quick-add" },
      { id: "file", label: t("capability-map_0007"), get plain() { return t("capability-map_0045"); }, command: "import-pdf", needsAi: true },
      { id: "clipboard", label: t("capability-map_0008"), get plain() { return t("capability-map_0046"); }, command: "import-quiz-clipboard" },
      { id: "cards", label: t("capability-map_0009"), get plain() { return t("capability-map_0047"); }, command: "import-cards" },
    ],
  },
  {
    id: "remember",
    get title() { return t("capability-map_0029"); },
    get plain() { return t("capability-map_0030"); },
    items: [
      { id: "flashcards", label: t("capability-map_0010"), get plain() { return t("capability-map_0048"); }, command: "open-cards" },
      { id: "mixed", label: t("capability-map_0011"), get plain() { return t("capability-map_0049"); }, command: "mixed-review" },
      { id: "card", label: t("capability-map_0012"), get plain() { return t("capability-map_0050"); }, command: "new-card" },
      { id: "quiz", label: t("capability-map_0013"), get plain() { return t("capability-map_0051"); }, command: "generate-quiz", needsAi: true },
    ],
  },
  {
    id: "plan",
    get title() { return t("capability-map_0031"); },
    get plain() { return t("capability-map_0032"); },
    items: [
      { id: "today", label: t("capability-map_0014"), get plain() { return t("capability-map_0052"); }, command: "open-today" },
      { id: "calendar", label: t("capability-map_0015"), get plain() { return t("capability-map_0053"); }, command: "open-calendar" },
      { id: "tasks", label: t("capability-map_0016"), get plain() { return t("capability-map_0054"); }, command: "open-task-list" },
      { id: "planner", label: t("capability-map_0017"), get plain() { return t("capability-map_0055"); }, command: "open-plan-hub" },
    ],
  },
  {
    id: "grades",
    get title() { return t("capability-map_0033"); },
    get plain() { return t("capability-map_0034"); },
    items: [
      { id: "assignments", label: t("capability-map_0018"), get plain() { return t("capability-map_0056"); }, command: "open-assignments" },
      { id: "assignment", label: t("capability-map_0019"), get plain() { return t("capability-map_0057"); }, command: "new-assignment" },
    ],
  },
  {
    id: "lookup",
    get title() { return t("capability-map_0035"); },
    get plain() { return t("capability-map_0036"); },
    items: [
      { id: "reference", label: t("capability-map_0020"), get plain() { return t("capability-map_0058"); }, command: "open-reference" },
      { id: "ap", label: t("capability-map_0021"), get plain() { return t("capability-map_0059"); }, command: "open-ap-resources" },
    ],
  },
  {
    id: "help",
    get title() { return t("capability-map_0037"); },
    get plain() { return t("capability-map_0038"); },
    items: [
      { id: "guide", label: t("capability-map_0022"), get plain() { return t("capability-map_0060"); }, command: "open-welcome" },
      { id: "note", label: t("capability-map_0023"), get plain() { return t("capability-map_0061"); }, command: "open-welcome-note" },
      { id: "tutor", label: t("capability-map_0024"), get plain() { return t("capability-map_0062"); }, command: "open-study-agent", needsAi: true },
    ],
  },
];

/** Every row, flattened, for a count or a scan. */
function capabilityItems() {
  const out = [];
  for (const group of CAPABILITY_GROUPS) for (const item of group.items) out.push(Object.assign({ group: group.id }, item));
  return out;
}

/** The AI rows, named, so the map can say plainly what needs a provider. */
function capabilityAiItems() {
  return capabilityItems().filter((item) => item.needsAi === true);
}

module.exports = {
  CAPABILITY_GROUPS,
  capabilityAiItems,
  capabilityItems,
};
