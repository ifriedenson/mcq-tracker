"use strict";
/*
 * Bundled release notes and per-device "already seen" state. No network, no vault notes.
 *
 * Written for the person who just updated: each release lists only what is new
 * or what was fixed. Never tests, checks, verification, screenshots, numbers or
 * reasons — the release note in `docs/release-notes/` keeps the evidence for
 * anyone who wants it, and `tests/whats-new.test.js` fails on that vocabulary
 * so the popup cannot drift back into process notes.
 */
const { loadWelcomeState } = require("./welcome");

const WHATS_NEW_STORAGE_KEY = "mcqTrackerWhatsNew";

const RELEASES = [
  {
    version: "1.310.2",
    date: "December 9, 2026",
    title: "A smaller plugin that fits Obsidian Sync",
    bullets: [
      "The plugin file is now under 5 MB, so Obsidian Sync Standard can sync it.",
      "The English and Spanish string tables travel compressed and unpack when first used.",
      "Your notes, settings and review schedule are untouched; there is nothing to do.",
    ],
  },
  {
    version: "1.310.1",
    date: "December 8, 2026",
    title: "The audit fixes, verified on screen",
    bullets: [
      "Spanish screens found in a real-window pass are now keyed: exam footer, hub, review and settings labels.",
      "The settings navigation follows a mid-session language switch both ways.",
      "English stays exactly as it was apart from one grammar fix.",
    ],
  },
  {
    version: "1.310.0",
    date: "December 8, 2026",
    title: "The interface speaks Spanish",
    bullets: [
      "Pick Espa\u00f1ol under Settings \u2192 Global and every screen, command and notice switches over.",
      "Leave it on Same as Obsidian and the plugin follows Obsidian's own language.",
      "English stays exactly as it was; your notes and settings do not change.",
    ],
  },
  {
    version: "1.309.2",
    date: "December 7, 2026",
    title: "A finished import keeps its bar",
    bullets: [
      "The Created note screen now keeps a full progress bar that reads Import complete.",
      "The last release was driven again in a real window with nothing regressing.",
      "Phone and desktop layouts came back exactly as they were.",
    ],
  },
  {
    version: "1.309.1",
    date: "December 6, 2026",
    title: "Import finishes, heatmap days fit a thumb",
    bullets: [
      "The import bar now runs to the end and says Import complete before the success screen.",
      "Study statistics heatmap days are 24 px targets, so a phone tap lands on the day you meant.",
      "The 26-week statistics heatmap takes keyboard focus and says how to scroll it sideways.",
    ],
  },
  {
    version: "1.309.0",
    date: "December 6, 2026",
    title: "A Continue press, a keyboard timeline, readable grids",
    bullets: [
      "Module over now waits for your Continue press, and Continue is the control in focus.",
      "A running import keeps the keyboard on its heading instead of dropping it on the page.",
      "In the day timeline, Tab reaches every block; arrows move it and Shift with arrows resizes it.",
      "Enter opens a block's editor, the resize handle has its own keys, and a status line calls out changes.",
      "Study statistics and the dashboard heatmap now read as tables and named groups to a screen reader.",
    ],
  },
  {
    version: "1.308.13",
    date: "December 6, 2026",
    title: "Time warnings, one last check, a typed move",
    bullets: [
      "A timed exam warns you before the end, twice, and the clock turns red as time runs low.",
      "The finish button asks once, so a completed set of answers is not sent by a stray press.",
      "A block or a task can be moved by typing a day in Edit, and Undo works the same as after a drag.",
      "The pause button beside the practice clock is easier to hit.",
    ],
  },
  {
    version: "1.308.12",
    date: "December 6, 2026",
    title: "No screen changes this time",
    bullets: [
      "No screen changes this time: the notes no longer list practice work that had already shipped.",
    ],
  },
  {
    version: "1.308.11",
    date: "December 6, 2026",
    title: "The import says where it is",
    bullets: [
      "The import bar is a real progress reading, and it says which step it is on in words.",
      "A failed import is announced as it appears instead of quietly replacing the screen.",
      "The import window explains the queue button and the overnight option on the page, not in a tooltip.",
    ],
  },
  {
    version: "1.308.10",
    date: "December 6, 2026",
    title: "The import window knows its name",
    bullets: [
      "The import panel says “Import questions”, so a reader landing in the window knows where they are.",
      "Reopening the import window puts the keyboard back into the import instead of the window body.",
    ],
  },
  {
    version: "1.308.8",
    date: "December 6, 2026",
    title: "A quieter timed test",
    bullets: [
      "The exam screen leads with a page heading, and its setup fields sit in named groups.",
      "Each question button says Question 3, whether it is answered or marked, and which one you are on.",
      "A new section says it has started, and the running clock stays silent instead of reading twice a second.",
      "Remove says why it is unavailable while only one section is set up.",
    ],
  },
  {
    version: "1.308.7",
    date: "December 6, 2026",
    title: "Assignments that name themselves",
    bullets: [
      "Every Open, Mark done and Grade button names the assignment it acts on.",
      "The gradebook counts read as one sentence: 1 open, 0 overdue, 0 graded, 1 course.",
      "Switching Open, All or Graded says how many assignments are showing, or that none are.",
    ],
  },
  {
    version: "1.308.6",
    date: "December 6, 2026",
    title: "Statistics that say the day",
    bullets: [
      "A heatmap day that has not happened yet says so, and is no longer a button that answers nothing.",
      "Choosing a day names it in words, and a day with no reviews says none were recorded.",
      "The summary row reads Reviews, Card reviews, Study days, Memory now and Leeches, like the headings.",
    ],
  },
  {
    version: "1.308.5",
    date: "December 6, 2026",
    title: "Dashboard notes you can hear",
    bullets: [
      "A dashboard embed now has a real heading, and each Practice button names the row it starts.",
      "Heatmap and retention dates are written as dates, and future days are no longer read as empty ones.",
      "Every bar in the embed says what it is for and how far along it is, including the mastery bar.",
      "The empty skips hint says Don’t know instead of showing asterisks.",
    ],
  },
  {
    version: "1.308.4",
    date: "December 6, 2026",
    title: "Insights that say what they show",
    bullets: [
      "The five Insights sections are a real tab strip: arrow keys move between them and each one is announced as open.",
      "Every bar on Insights now says what it is for and how far along it is, not just a colour.",
      "The mastery bar is read as one sentence, with the legend underneath as its plain copy.",
      "Error-log groups have headings and real lists, and Show all opens and closes in place.",
    ],
  },
  {
    version: "1.308.3",
    date: "December 6, 2026",
    title: "A first five minutes that assumes nothing",
    bullets: [
      "A new first run explains a vault, a folder, a note and a plugin, then asks one real question.",
      "A vault that already has questions skips the tour and says so.",
      "What can this do? on Today lists every surface in plain words, with AI rows marked.",
    ],
  },
  {
    version: "1.308.2",
    date: "December 6, 2026",
    title: "The in-app browser is gone",
    bullets: [
      "The Web browser view and its command are removed; links open in your browser.",
      "Its settings page, styles and bookmarks panel are gone with it.",
      "A browser section left in your settings is ignored and left untouched.",
    ],
  },
  {
    version: "1.308.1",
    date: "December 6, 2026",
    title: "One place to send feedback",
    bullets: [
      "The update notice now offers Leave feedback, opening the feedback form in your browser.",
      "Settings has one Send feedback button, with the same form behind it.",
      "The local survey form and the guide's feedback button are gone.",
    ],
  },
  {
    version: "1.308.0",
    date: "December 6, 2026",
    title: "Eight screens read better with a screen reader",
    bullets: [
      "Practice, Study workspace and Reference announce their controls and results.",
      "Flashcard chips, labels and row titles are named the way they look.",
      "The Review sidebar and Review calendar say which day and tab is chosen.",
      "The Study agent and Web browser announce search results and private tabs.",
    ],
  },
  {
    version: "1.307.45",
    date: "December 4, 2026",
    title: "The transcriber recipe now covers Macs",
    bullets: [
      "The build recipe now covers macOS as well as Linux.",
      "A Mac section lists the Xcode command-line tools and how to get CMake.",
      "A downloaded build's Gatekeeper warning is explained, with the command to clear it.",
      "Homebrew's whisper-cpp is offered as the simpler alternative to a source build.",
    ],
  },
  {
    version: "1.307.44",
    date: "December 4, 2026",
    title: "A question without a passage fits the screen",
    bullets: [
      "A question without a passage no longer hangs past the right edge of a narrow screen.",
    ],
  },
  {
    version: "1.307.43",
    date: "December 3, 2026",
    title: "Big stimuli stay readable and in place",
    bullets: [
      "A wide table scrolls sideways instead of squeezing words into single letters.",
      "A long passage in a practice exam no longer scrolls the timer and finish button away.",
      "A capped picture keeps its border inside the pane at every width.",
      "The layout harness runs only when a browser is pointed at it.",
    ],
  },
  {
    version: "1.307.41",
    date: "December 3, 2026",
    title: "Tall stimuli keep the timer in reach",
    bullets: [
      "Long passages, wide tables and code blocks stay inside a narrow practice pane.",
      "A tall stimulus no longer scrolls the phone timer and answer tools away.",
      "Figures scale to the pane, and a wide table scrolls instead of pushing it sideways.",
    ],
  },
  {
    version: "1.307.40",
    date: "November 29, 2026",
    title: "Narrow panes keep stimulus inside",
    bullets: [
      "Long passages and tables fit a narrow phone pane with no sideways overflow.",
      "Stimulus figures, tables and code blocks wrap or scroll inside the pane.",
      "The phone timer and tools keep their size instead of squeezing together.",
    ],
  },
  {
    version: "1.307.39",
    date: "November 29, 2026",
    title: "Stimulus panes and smarter miss tags",
    bullets: [
      "Long passages keep full height beside the question on a laptop.",
      "The practice header and answer bar wrap inside a narrow pane.",
      "Miss reasons follow the subject, hiding math-only tags elsewhere.",
      "A finished filter set ends on a summary with a missed-only retry.",
    ],
  },
  {
    version: "1.307.38",
    date: "November 29, 2026",
    title: "Faster startup, clearer notes",
    bullets: [
      "The plugin loads less code at startup and enables faster.",
      "Icon-only buttons keep their screen-reader names.",
      "Update notes now list only new features and fixes.",
    ],
  },
  {
    version: "1.307.37",
    date: "November 29, 2026",
    title: "A shorter What's New",
    bullets: [
      "What's New shows a few short bullet points instead of long numbered cards.",
      "The plugin loads less code at startup and enables faster.",
      "Icon-only buttons keep their screen-reader names.",
    ],
  },
  {
    version: "1.307.36",
    date: "November 25, 2026",
    title: "Share one folder of questions",
    bullets: [
      "Share a folder of question notes as one ZIP from the practice home.",
      "Pick a folder and see how many notes it holds before exporting.",
      "Import a shared ZIP with the same rules as a full study bundle.",
    ],
  },
  {
    version: "1.307.35",
    date: "November 24, 2026",
    title: "Build the transcriber in one command",
    bullets: [
      "A one-command recipe builds the local transcriber on Linux and macOS.",
      "The build stays in a scratch folder and never enters the plugin.",
      "The recipe uses the same pinned version the installer names.",
    ],
  },
  {
    version: "1.307.34",
    date: "November 23, 2026",
    title: "A real recording, end to end",
    bullets: [
      "Local transcription now reads WAV recordings directly.",
      "Transcripts can be compiled into study notes.",
      "A real recording was transcribed from start to finish.",
    ],
  },
  {
    version: "1.307.14",
    date: "November 16, 2026",
    title: "One calendar",
    bullets: [
      "Classes, planned blocks, local events, due reviews and dated tasks share one calendar.",
      "Layer chips hide whatever you do not need.",
      "Month cells, the day view and Upcoming show the same rows.",
    ],
  },
  {
    version: "1.307.13",
    date: "November 16, 2026",
    title: "One pane, one row",
    bullets: [
      "Each hub is one pane again, without stacked empty rows.",
      "The calendar header now fits a narrow pane.",
      "Muted labels are easier to read in both themes.",
    ],
  },
  {
    version: "1.307.12",
    date: "November 16, 2026",
    title: "Pixels, not assertions",
    bullets: [
      "Long conversation titles end with an ellipsis.",
      "The chat library search fills the drawer.",
      "This chat and Filter keep their labels in a narrow pane.",
      "Undo notices stay readable in both themes.",
    ],
  },
  {
    version: "1.307.11",
    date: "November 16, 2026",
    title: "The drawer above the conversation",
    bullets: [
      "The chat library no longer opens under the composer.",
      "Row actions are compact and long titles truncate.",
      "Archived rows are easier to read.",
      "What's New scrolls instead of clipping its last card.",
    ],
  },
];

function cleanVersion(value) {
  const text = String(value || "")
    .trim()
    .replace(/^v/i, "");
  return /^\d+\.\d+\.\d+$/.test(text) ? text : "";
}

function normalizeWhatsNewState(value) {
  let src = value;
  if (typeof src === "string") {
    try {
      src = JSON.parse(src);
    } catch (e) {
      src = null;
    }
  }
  if (!src || typeof src !== "object") return { seenVersion: "", seenAt: "" };
  return {
    seenVersion: cleanVersion(src.seenVersion),
    seenAt: typeof src.seenAt === "string" ? src.seenAt : "",
  };
}

function releaseFor(version) {
  const wanted = cleanVersion(version);
  if (!wanted) return null;
  return RELEASES.find((release) => release.version === wanted) || null;
}

function latestRelease() {
  return RELEASES[0] || null;
}

function loadWhatsNewState(app) {
  try {
    const raw = app && app.loadLocalStorage ? app.loadLocalStorage(WHATS_NEW_STORAGE_KEY) : null;
    return normalizeWhatsNewState(raw);
  } catch (e) {
    return normalizeWhatsNewState(null);
  }
}

function saveWhatsNewState(app, state) {
  if (!app || !app.saveLocalStorage) return;
  try {
    app.saveLocalStorage(WHATS_NEW_STORAGE_KEY, normalizeWhatsNewState(state));
  } catch (e) {
    // Storage can be unavailable in a restricted workspace; the popup still works for this run.
  }
}

/**
 * An update shows once. A first install does not: the Start here note owns onboarding.
 * Existing installs already carry a welcome version, which acts as the first baseline.
 */
function whatsNewShouldShow(app, version) {
  const current = cleanVersion(version);
  if (!releaseFor(current)) return false;
  const seen = loadWhatsNewState(app).seenVersion || cleanVersion(loadWelcomeState(app).seenVersion);
  return !!seen && seen !== current;
}

function markWhatsNewSeen(app, version) {
  const current = cleanVersion(version);
  if (!current) return loadWhatsNewState(app);
  const state = { seenVersion: current, seenAt: new Date().toISOString() };
  saveWhatsNewState(app, state);
  return state;
}

module.exports = {
  RELEASES,
  WHATS_NEW_STORAGE_KEY,
  cleanVersion,
  latestRelease,
  loadWhatsNewState,
  markWhatsNewSeen,
  normalizeWhatsNewState,
  releaseFor,
  saveWhatsNewState,
  whatsNewShouldShow,
};
