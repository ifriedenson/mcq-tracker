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
    title: "Answer questions",
    plain: "Work through the questions in your vault and see what you still get wrong.",
    items: [
      { id: "practice", label: t("capability-map_0001"), plain: "Choose what to practise, then work through it one question at a time.", command: "open-practice-view" },
      { id: "quick", label: t("capability-map_0002"), plain: "Start a short session straight away, with nothing to set up.", command: "quick-practice" },
      { id: "timed", label: t("capability-map_0003"), plain: "Answer a set of questions against a clock, the way an exam works.", command: "timed-test" },
      { id: "weak", label: t("capability-map_0004"), plain: "The questions and skills your own answers say you get wrong most.", command: "weak-spots" },
      { id: "errors", label: t("capability-map_0005"), plain: "Every answer you marked with a reason for missing it.", command: "error-log" },
    ],
  },
  {
    id: "notes",
    title: "Get questions in",
    plain: "Your questions live in ordinary notes. There are several ways to make them.",
    items: [
      { id: "paste", label: t("capability-map_0006"), plain: "Type or paste a question you already have; no AI is needed.", command: "quick-add" },
      { id: "file", label: t("capability-map_0007"), plain: "The file's text is sent to your own AI provider, or to the OpenCode agent on desktop.", command: "import-pdf", needsAi: true },
      { id: "clipboard", label: t("capability-map_0008"), plain: "Copy a quiz from a page or document and paste it in.", command: "import-quiz-clipboard" },
      { id: "cards", label: t("capability-map_0009"), plain: "Quizlet, Kahoot, Moodle, QTI, CSV, Markdown and .apkg files, all read on this computer.", command: "import-cards" },
    ],
  },
  {
    id: "remember",
    title: "Remember things",
    plain: "Flashcards and mixed review repeat what you have already met.",
    items: [
      { id: "flashcards", label: t("capability-map_0010"), plain: "Cards, vocabulary and cloze deletions scheduled for today.", command: "open-cards" },
      { id: "mixed", label: t("capability-map_0011"), plain: "One session that draws from both.", command: "mixed-review" },
      { id: "card", label: t("capability-map_0012"), plain: "Front, back, deck; a normal note you can edit later.", command: "new-card" },
      { id: "quiz", label: t("capability-map_0013"), plain: "Your notes become new questions; this needs AI turned on.", command: "generate-quiz", needsAi: true },
    ],
  },
  {
    id: "plan",
    title: "Plan your week",
    plain: "Classes, exams, study time and what is due today in one place.",
    items: [
      { id: "today", label: t("capability-map_0014"), plain: "What is due, what is new and what is next.", command: "open-today" },
      { id: "calendar", label: t("capability-map_0015"), plain: "Classes and exams from a schedule file you import.", command: "open-calendar" },
      { id: "tasks", label: t("capability-map_0016"), plain: "Study tasks with due dates, beside your notes.", command: "open-task-list" },
      { id: "planner", label: t("capability-map_0017"), plain: "Blocks of time on a day, with tasks inside them.", command: "open-plan-hub" },
    ],
  },
  {
    id: "grades",
    title: "Keep track of grades",
    plain: "A local gradebook for the courses you are taking.",
    items: [
      { id: "assignments", label: t("capability-map_0018"), plain: "Weighted course grades, a final-score estimate and a GPA.", command: "open-assignments" },
      { id: "assignment", label: t("capability-map_0019"), plain: "A name, a course, a score and a weight.", command: "new-assignment" },
    ],
  },
  {
    id: "lookup",
    title: "Look things up",
    plain: "Reference material that works without an account or a network.",
    items: [
      { id: "reference", label: t("capability-map_0020"), plain: "Formulas, constants, units, graphs and the periodic table.", command: "open-reference" },
      { id: "ap", label: t("capability-map_0021"), plain: "Course pages, exam formats and released questions for eight AP courses.", command: "open-ap-resources" },
    ],
  },
  {
    id: "help",
    title: "Ask for help",
    plain: "The guide and the tutor chat, when you want them.",
    items: [
      { id: "guide", label: t("capability-map_0022"), plain: "The short tour: what a vault is, one example question, then stop for the day.", command: "open-welcome" },
      { id: "note", label: t("capability-map_0023"), plain: "The same guide as a note you can keep, edit or delete.", command: "open-welcome-note" },
      { id: "tutor", label: t("capability-map_0024"), plain: "Chat about a note or a question; this needs AI turned on.", command: "open-study-agent", needsAi: true },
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
