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
      { id: "practice", label: "Open the practice screen", plain: "Choose what to practise, then work through it one question at a time.", command: "open-practice-view" },
      { id: "quick", label: "Practise for five minutes", plain: "Start a short session straight away, with nothing to set up.", command: "quick-practice" },
      { id: "timed", label: "Take a timed test", plain: "Answer a set of questions against a clock, the way an exam works.", command: "timed-test" },
      { id: "weak", label: "See your weak spots", plain: "The questions and skills your own answers say you get wrong most.", command: "weak-spots" },
      { id: "errors", label: "Read your error log", plain: "Every answer you marked with a reason for missing it.", command: "error-log" },
    ],
  },
  {
    id: "notes",
    title: "Get questions in",
    plain: "Your questions live in ordinary notes. There are several ways to make them.",
    items: [
      { id: "paste", label: "Paste questions as text", plain: "Type or paste a question you already have; no AI is needed.", command: "quick-add" },
      { id: "file", label: "Turn a PDF, PowerPoint or Word file into questions", plain: "The file's text is sent to your own AI provider, or to the OpenCode agent on desktop.", command: "import-pdf", needsAi: true },
      { id: "clipboard", label: "Import a quiz from the clipboard", plain: "Copy a quiz from a page or document and paste it in.", command: "import-quiz-clipboard" },
      { id: "cards", label: "Import flashcards from a file", plain: "Quizlet, Kahoot, Moodle, QTI, CSV, Markdown and .apkg files, all read on this computer.", command: "import-cards" },
    ],
  },
  {
    id: "remember",
    title: "Remember things",
    plain: "Flashcards and mixed review repeat what you have already met.",
    items: [
      { id: "flashcards", label: "Review flashcards", plain: "Cards, vocabulary and cloze deletions scheduled for today.", command: "open-cards" },
      { id: "mixed", label: "Mix questions and cards", plain: "One session that draws from both.", command: "mixed-review" },
      { id: "card", label: "Make one flashcard", plain: "Front, back, deck; a normal note you can edit later.", command: "new-card" },
      { id: "quiz", label: "Generate a quiz from a note", plain: "Your notes become new questions; this needs AI turned on.", command: "generate-quiz", needsAi: true },
    ],
  },
  {
    id: "plan",
    title: "Plan your week",
    plain: "Classes, exams, study time and what is due today in one place.",
    items: [
      { id: "today", label: "See today", plain: "What is due, what is new and what is next.", command: "open-today" },
      { id: "calendar", label: "Open the calendar", plain: "Classes and exams from a schedule file you import.", command: "open-calendar" },
      { id: "tasks", label: "Open your task list", plain: "Study tasks with due dates, beside your notes.", command: "open-task-list" },
      { id: "planner", label: "Plan study time", plain: "Blocks of time on a day, with tasks inside them.", command: "open-plan-hub" },
    ],
  },
  {
    id: "grades",
    title: "Keep track of grades",
    plain: "A local gradebook for the courses you are taking.",
    items: [
      { id: "assignments", label: "Open grades", plain: "Weighted course grades, a final-score estimate and a GPA.", command: "open-assignments" },
      { id: "assignment", label: "Add one assignment", plain: "A name, a course, a score and a weight.", command: "new-assignment" },
    ],
  },
  {
    id: "lookup",
    title: "Look things up",
    plain: "Reference material that works without an account or a network.",
    items: [
      { id: "reference", label: "Open the reference tools", plain: "Formulas, constants, units, graphs and the periodic table.", command: "open-reference" },
      { id: "ap", label: "Open the AP resources", plain: "Course pages, exam formats and released questions for eight AP courses.", command: "open-ap-resources" },
    ],
  },
  {
    id: "help",
    title: "Ask for help",
    plain: "The guide and the tutor chat, when you want them.",
    items: [
      { id: "guide", label: "Open the welcome guide", plain: "The short tour: what a vault is, one example question, then stop for the day.", command: "open-welcome" },
      { id: "note", label: "Open the Start here note", plain: "The same guide as a note you can keep, edit or delete.", command: "open-welcome-note" },
      { id: "tutor", label: "Ask the tutor", plain: "Chat about a note or a question; this needs AI turned on.", command: "open-study-agent", needsAi: true },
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
