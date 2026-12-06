"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp } = require("./helpers/fake");
const { obsidian } = require("./helpers/load");

const { T, Plugin: QT } = load();
const C = T.reviewCalendar;

function note(path, fm) {
  return { file: { path, basename: path.replace(/^.*\//, "").replace(/\.md$/i, "") }, fm: fm || {} };
}

test("workload estimate folds overdue work into today and uses the configured minutes", () => {
  const notes = [
    note("Notes/New.md", { tags: ["review"] }),
    note("Notes/Overdue.md", { tags: ["review"], attempts: 2, next_review: "2026-10-28" }),
    note("Notes/Future.md", { tags: ["review"], attempts: 1, next_review: "2026-11-03" }),
  ];
  const cards = [
    { file: { path: "Cards/One.md", basename: "One" }, fm: { next_review: "2026-10-30", attempts: 3 }, deck: "Deck" },
  ];
  const data = C.buildReviewForecast({
    notes,
    cards,
    today: "2026-11-01",
    days: 7,
    settings: { noteMinutes: 1.5, cardMinutes: 2, showCards: true },
    sets: [{ name: "Review", folders: ["Notes"], tags: ["review"], priority: "normal" }],
  });
  assert.equal(data.overdue, 2);
  assert.equal(data.next7.days[0].total, 3);
  assert.equal(data.next7.days[0].minutes, 5);
  assert.equal(data.next7.days[2].total, 1);
  assert.equal(data.next7.minutes, 6.5);
  assert.equal(data.totals.notes, 3);
  assert.equal(data.totals.cards, 1);
  assert.equal(C.workloadLabel(0), "no work");
  assert.equal(C.workloadLabel(95), "1 h 35 min");
});

test("calendar cells include leading and trailing days across a month boundary", () => {
  const cells = C.calendarCells({ days: [] }, 2026, 10, "monday", new Date(2026, 10, 1));
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].key, "2026-10-26");
  assert.equal(cells.find((cell) => cell.key === "2026-11-01").inMonth, true);
  assert.equal(cells.find((cell) => cell.key === "2026-11-01").isToday, true);
  assert.equal(cells[cells.length - 1].key, "2026-12-06");
});

test("main-note detection picks the note with the most outgoing links, then the path", () => {
  const main = C.pickMainNote([
    { path: "Course/Intro.md", links: ["a", "b"] },
    { path: "Course/Home.md", links: ["a", "b", "c"] },
    { path: "Course/Empty.md", links: [] },
  ]);
  assert.equal(main.path, "Course/Home.md");
  assert.equal(main.links, 3);
  const tie = C.pickMainNote([{ path: "B.md", links: 1 }, { path: "A.md", links: 1 }]);
  assert.equal(tie.path, "A.md");
});

test("plugin registers the new views, commands and settings modules", async () => {
  const app = makeApp([{ path: "Notes/Unit.md", fm: { question_id: undefined, tags: ["review"] }, text: "# Unit\n\nA note." }]);
  const plugin = new QT(app);
  await plugin.onload();
  assert.ok(plugin.views["question-tracker-review-calendar"]);
  assert.ok(plugin.views["question-tracker-study-stats"]);
  assert.ok(plugin.views["question-tracker-local-events"]);
  const ids = plugin.commands.map((command) => command.id);
  for (const id of ["open-review-calendar", "review-calendar-add-note", "review-calendar-add-folder", "open-study-stats", "open-local-events", "new-local-event", "open-next-due-note"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(T.SETTINGS_MODULES.some((module) => module.id === "note-review"));
  assert.ok(T.SETTINGS_MODULES.some((module) => module.id === "review-calendar"));
  assert.ok(T.SETTINGS_MODULES.some((module) => module.id === "study-stats"));
  assert.ok(T.SETTINGS_MODULES.some((module) => module.id === "local-events"));
});

test("adding a folder deduplicates sets and keeps the existing one", () => {
  const first = C.addFolderSet([], "Course", "Course notes");
  assert.equal(first.added, true);
  assert.equal(first.sets[0].folders[0], "Course");
  const second = C.addFolderSet(first.sets, "Course", "Another name");
  assert.equal(second.added, false);
  assert.equal(second.sets.length, 1);
});

const { makeDom } = require("./helpers/fake");
const { ReviewCalendarView } = require("../src/review-calendar-view");

function liveCell(root, label) {
  for (const child of root.children || []) {
    if (child.getAttribute && child.getAttribute("aria-label") === label) return child;
    const hit = liveCell(child, label);
    if (hit) return hit;
  }
  return null;
}

async function mountedCalendar() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.reviewCalendarSnapshot = () =>
    C.buildReviewForecast({
      notes: [note("Notes/A.md", { tags: ["review"], attempts: 1, next_review: "2026-12-05" })],
      cards: [],
      today: "2026-12-05",
      days: 400,
      settings: { noteMinutes: 2, cardMinutes: 2, showCards: true },
      sets: [{ name: "Review", folders: ["Notes"], tags: ["review"], priority: "normal" }],
    });
  const dom = makeDom();
  const view = new ReviewCalendarView({ app }, plugin);
  view.contentEl = dom.root;
  await view.onOpen();
  return { dom, view };
}

test("review calendar: choosing a day keeps focus on that day's cell", async () => {
  const { dom, view } = await mountedCalendar();
  const grid = view.contentEl.children[0];
  const cell = (() => {
    const stack = [grid];
    while (stack.length) {
      const node = stack.pop();
      for (const child of node.children || []) {
        if (child.classes && child.classes.has("qt-review-calendar-cell")) return child;
        stack.push(child);
      }
    }
    return null;
  })();
  assert.ok(cell, "the month grid is drawn");
  const label = cell.getAttribute("aria-label");
  const focusin = dom.root.handlers.find((entry) => entry.ev === "focusin");
  assert.ok(focusin, "the view watches for focus changes");
  focusin.fn({ target: cell });
  view.render();
  const rebuilt = liveCell(view.contentEl, label);
  assert.notEqual(rebuilt, cell, "the repaint drew a new cell");
  assert.equal(rebuilt.focused, true, "the same day keeps the keyboard");
});

test("review calendar: the month grid is one tab stop and the arrows walk it", async () => {
  const { view } = await mountedCalendar();
  const find = (node, predicate, out) => {
    const hits = out || [];
    for (const child of node.children || []) {
      if (predicate(child)) hits.push(child);
      find(child, predicate, hits);
    }
    return hits;
  };
  const cells = () => find(view.contentEl, (el) => el.classes && el.classes.has("qt-review-calendar-cell"));
  const stops = () => cells().filter((cell) => cell.getAttribute("tabindex") === "0");
  assert.ok(cells().length >= 28 && cells().length % 7 === 0, "the month still draws whole weeks");
  assert.equal(stops().length, 1, "the whole grid is one tab stop");
  assert.equal(stops()[0].getAttribute("data-date"), view.selected, "the tab stop is the selected day");

  const start = stops()[0];
  const keydown = start.handlers.filter((entry) => entry.ev === "keydown").at(-1);
  assert.ok(keydown, "the cell handles its own keys");
  const before = view.selected;
  const date = new Date(`${before}T12:00:00`);
  date.setDate(date.getDate() + 1);
  const next = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  keydown.fn({ key: "ArrowRight", preventDefault() {} });
  assert.equal(view.selected, next, "the arrow moves the selected day");
  assert.equal(stops().length, 1, "the new day is the only tab stop");
  assert.equal(stops()[0].getAttribute("data-date"), next);
  const focused = cells().find((cell) => cell.focused === true);
  assert.ok(focused, "the keyboard lands somewhere in the grid");
  assert.equal(focused.getAttribute("data-date"), next, "the keyboard lands on the day it moved to");
});

test("review calendar: a day cell announces how many items are due", async () => {
  const { view } = await mountedCalendar();
  const find = (node, predicate, out) => {
    const hits = out || [];
    for (const child of node.children || []) {
      if (predicate(child)) hits.push(child);
      find(child, predicate, hits);
    }
    return hits;
  };
  const cells = find(view.contentEl, (el) => el.getAttribute && el.getAttribute("data-date") === "2026-12-05");
  assert.ok(cells.length, "the due day is drawn in the month grid and the week strip");
  for (const cell of cells) {
    const label = cell.getAttribute("aria-label");
    assert.match(label, /December 5/, label);
    assert.match(label, /1 due/, `the count is announced: ${label}`);
  }
});

test("review calendar: the day steps are named by their visible words and the day heading is a date", async () => {
  obsidian.Platform.isMobile = true;
  obsidian.Platform.isPhone = true;
  const { view } = await mountedCalendar();
  obsidian.Platform.isMobile = false;
  obsidian.Platform.isPhone = false;
  const all = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      all.push(child);
      walk(child);
    }
  };
  walk(view.contentEl);
  const prev = all.find((el) => el.meta && el.meta.tag === "button" && String(el.textContent).trim() === "Previous day");
  assert.ok(prev, "the day steps carry their visible words");
  const label = prev.getAttribute("aria-label");
  assert.ok(!label || label === "Previous day", `the name is the visible words: ${label}`);
  const desktop = await mountedCalendar();
  const desktopAll = [];
  const walkDesktop = (node) => {
    for (const child of node.children || []) {
      desktopAll.push(child);
      walkDesktop(child);
    }
  };
  walkDesktop(desktop.view.contentEl);
  const headings = desktopAll.filter((el) => el.meta && el.meta.tag === "h3").map((el) => String(el.textContent));
  assert.ok(
    headings.some((text) => /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), [A-Z][a-z]+ \d{1,2}$/.test(text)),
    `the selected day is named as a date, not its key: ${headings.join(" | ")}`
  );
});

test("review calendar: today's cell is marked as the current date, not just coloured", async () => {
  const { view } = await mountedCalendar();
  const all = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      all.push(child);
      walk(child);
    }
  };
  walk(view.contentEl);
  const today = all.filter((el) => el.getAttribute && el.getAttribute("aria-current") === "date");
  assert.ok(today.length, "today is marked as the current date");
  assert.ok(today.every((el) => /^\d{4}-\d{2}-\d{2}$/.test(el.getAttribute("data-date") || "")), "the marked cell is a real day");
});
