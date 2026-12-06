"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T } = load();
const E = T.localEvents;
const { after } = require("node:test");

after(() => {
  obsidian.Platform.isMobile = false;
  obsidian.Platform.isPhone = false;
});

test("monthly recurrence clamps to short months and returns to the anchor day", () => {
  const event = E.normalizeEvent({ title: "Rent", date: "2026-01-31", repeat: "monthly" }, new Date(2026, 0, 1));
  assert.deepEqual(E.expandRecurrence(event, "2026-01-01", "2026-06-30"), [
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
    "2026-05-31",
    "2026-06-30",
  ]);
});

test("yearly recurrence handles leap day and returns to 29 February", () => {
  const event = E.normalizeEvent({ title: "Leap", date: "2024-02-29", repeat: "yearly" }, new Date(2024, 0, 1));
  assert.deepEqual(E.expandRecurrence(event, "2024-01-01", "2028-12-31"), [
    "2024-02-29",
    "2025-02-28",
    "2026-02-28",
    "2027-02-28",
    "2028-02-29",
  ]);
});

test("daily and weekly recurrence use calendar days across DST", () => {
  const daily = E.normalizeEvent({ title: "Daily", date: "2026-03-07", repeat: "daily" }, new Date(2026, 2, 1));
  assert.deepEqual(E.expandRecurrence(daily, "2026-03-07", "2026-03-10"), ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"]);
  const weekly = E.normalizeEvent({ title: "Weekly", date: "2026-03-01", repeat: "weekly" }, new Date(2026, 2, 1));
  assert.deepEqual(E.expandRecurrence(weekly, "2026-03-01", "2026-03-22"), ["2026-03-01", "2026-03-08", "2026-03-15", "2026-03-22"]);
});

test("recurrence honours repeatUntil and repeatEvery", () => {
  const event = E.normalizeEvent(
    { title: "Every other", date: "2026-01-01", repeat: "daily", repeatEvery: 2, repeatUntil: "2026-01-06" },
    new Date(2026, 0, 1)
  );
  assert.deepEqual(E.expandRecurrence(event, "2026-01-01", "2026-01-31"), ["2026-01-01", "2026-01-03", "2026-01-05"]);
  assert.deepEqual(E.eventsOnDate([event], "2026-01-02"), []);
});

test("local event CRUD keeps categories, colour and recurrence independent", () => {
  let settings = E.normalizeLocalEventsSettings(undefined);
  const created = E.upsertLocalEvent(settings, { title: "Study", date: "2026-11-01", category: "study" }, new Date(2026, 10, 1));
  settings = created.settings;
  assert.equal(settings.events.length, 1);
  assert.equal(created.event.category, "study");
  assert.match(created.event.color, /^#[0-9a-f]{6}$/);
  const edited = E.upsertLocalEvent(settings, { ...created.event, title: "Study group", repeat: "weekly" }, new Date(2026, 10, 1));
  assert.equal(edited.settings.events.length, 1);
  assert.equal(edited.settings.events[0].title, "Study group");
  assert.equal(edited.settings.events[0].repeat, "weekly");
  const removed = E.removeLocalEvent(edited.settings, created.event.id);
  assert.equal(removed.removed, true);
  assert.equal(removed.settings.events.length, 0);
});

test("local events keep a trimmed location", () => {
  const event = E.normalizeEvent({ title: "Lab", date: "2026-11-01", location: "  Room 204  " }, new Date(2026, 10, 1));
  assert.equal(event.location, "Room 204");
  assert.equal(E.normalizeEvent({ title: "Online", date: "2026-11-01" }, new Date(2026, 10, 1)).location, "");
  const settings = E.upsertLocalEvent(E.normalizeLocalEventsSettings(undefined), { ...event, location: "Library" }, new Date(2026, 10, 1));
  assert.equal(settings.settings.events[0].location, "Library");
});

test("month grid has whole weeks and marks today", () => {
  const cells = E.monthCells(2026, 10, "monday", new Date(2026, 10, 1));
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.find((cell) => cell.key === "2026-11-01").isToday, true);
  assert.equal(cells[0].key, "2026-10-26");
});

/* ------------------------------------------------ repaint focus */

function localPlugin(app) {
  return {
    app,
    localEventsEnabled: () => true,
    settings: {
      localEvents: {
        weekStartsOn: "monday",
        events: [
          {
            id: "study-group",
            title: "Study group",
            date: "2026-11-03",
            startTime: "10:00",
            endTime: "11:00",
            category: "study",
            color: "#4f9d69",
            repeat: "none",
          },
        ],
      },
    },
    deleteLocalEvent: async () => {},
    openSettings: () => {},
  };
}

function findIn(node, predicate) {
  const hits = [];
  for (const child of node.children || []) {
    if (predicate(child)) hits.push(child);
    hits.push(...findIn(child, predicate));
  }
  return hits;
}

function focusedBy(view, predicate) {
  return findIn(view.contentEl, (el) => el.classes && predicate(el)).at(-1);
}

async function clickElement(el) {
  for (const handler of el.handlers.filter((entry) => entry.ev === "click")) await handler.fn({});
}

function watchFocus(dom, target) {
  const focusin = dom.root.handlers.find((entry) => entry.ev === "focusin");
  assert.ok(focusin, "the view watches for focus changes");
  focusin.fn({ target });
}

async function mountedLocalEvents() {
  obsidian.Platform.isMobile = false;
  obsidian.Platform.isPhone = false;
  const app = makeApp([]);
  const view = new T.LocalEventsView({ app }, localPlugin(app));
  const dom = makeDom();
  view.contentEl = dom.root;
  view.selected = "2026-11-01";
  view.cursor = new Date(2026, 10, 1);
  view.render();
  return { dom, view };
}

test("local events: the category filter keeps focus on the pressed tab", async () => {
  const { dom, view } = await mountedLocalEvents();
  const tabs = () => findIn(view.contentEl, (el) => el.classes && el.classes.has("qt-local-events-tab") && el.textContent === "Study");
  const before = tabs().at(-1);
  assert.ok(before, "the category tabs are drawn");
  watchFocus(dom, before);
  await clickElement(before);
  const after = tabs().at(-1);
  assert.notEqual(after.__own, before.__own, "the repaint drew a new tab");
  assert.equal(after.focused, true, "the pressed filter keeps the keyboard");
  assert.equal(view.filter, "study");
});

test("local events: choosing a day and changing the month keep focus on the control", async () => {
  const { dom, view } = await mountedLocalEvents();
  const cell = () =>
    findIn(view.contentEl, (el) => el.classes && el.classes.has("qt-local-events-cell") && el.getAttribute("aria-label") === "Tuesday, November 3").at(-1);
  const day = cell();
  assert.ok(day, "the day cell is drawn");
  watchFocus(dom, day);
  await clickElement(day);
  const rebuiltDay = cell();
  assert.notEqual(rebuiltDay.__own, day.__own, "the repaint drew a new day cell");
  assert.equal(rebuiltDay.focused, true, "the chosen day keeps the keyboard");
  assert.equal(view.selected, "2026-11-03");

  const nextMonth = () => findIn(view.contentEl, (el) => el.meta.tag === "button" && el.textContent === "Next month").at(-1);
  const button = nextMonth();
  watchFocus(dom, button);
  await clickElement(button);
  const rebuiltButton = nextMonth();
  assert.notEqual(rebuiltButton.__own, button.__own, "the repaint drew a new month control");
  assert.equal(rebuiltButton.focused, true, "the month control keeps the keyboard");
});

test("local events: phone day navigation keeps focus on Prev and Next", async () => {
  obsidian.Platform.isMobile = true;
  obsidian.Platform.isPhone = true;
  const app = makeApp([]);
  const view = new T.LocalEventsView({ app }, localPlugin(app));
  const dom = makeDom();
  view.contentEl = dom.root;
  view.selected = "2026-11-01";
  view.render();
  const next = () => findIn(view.contentEl, (el) => el.meta.tag === "button" && el.textContent === "Next day").at(-1);
  const button = next();
  assert.ok(button, "the phone agenda draws its day steps");
  watchFocus(dom, button);
  await clickElement(button);
  const rebuilt = next();
  assert.notEqual(rebuilt.__own, button.__own, "the agenda redrew the step");
  assert.equal(rebuilt.focused, true, "the day step keeps the keyboard");
  assert.equal(view.selected, "2026-11-02");
});

test("local events: the month grid is one tab stop and the arrows walk it", async () => {
  const { view } = await mountedLocalEvents();
  const cells = () => findIn(view.contentEl, (el) => el.classes && el.classes.has("qt-local-events-cell"));
  const stops = () => cells().filter((cell) => cell.getAttribute("tabindex") === "0");
  assert.equal(stops().length, 1, "the whole grid is one tab stop");
  assert.equal(stops()[0].getAttribute("data-date"), "2026-11-01", "the tab stop is the selected day");

  const start = stops()[0];
  const keydown = start.handlers.filter((entry) => entry.ev === "keydown").at(-1);
  assert.ok(keydown, "the cell handles its own keys");
  keydown.fn({ key: "ArrowDown", preventDefault() {} });
  assert.equal(view.selected, "2026-11-08", "the arrow moves a week at a time");
  assert.equal(stops().length, 1, "the new day is the only tab stop");
  const focused = cells().find((cell) => cell.focused === true);
  assert.ok(focused, "the keyboard lands somewhere in the grid");
  assert.equal(focused.getAttribute("data-date"), "2026-11-08", "the keyboard lands on the day it moved to");
  assert.equal(focused.getAttribute("tabindex"), "0");
});

test("local events: the category filter is a pressed toggle in a named group", async () => {
  const { view } = await mountedLocalEvents();
  const tabs = () => findIn(view.contentEl, (el) => el.classes && el.classes.has("qt-local-events-tab"));
  const group = findIn(view.contentEl, (el) => el.getAttribute && el.getAttribute("role") === "group").at(-1);
  assert.ok(group, "the categories are one group");
  assert.equal(group.getAttribute("aria-label"), "Event category");
  const study = tabs().find((tab) => tab.textContent === "Study");
  const all = tabs().find((tab) => tab.textContent === "All");
  assert.equal(study.getAttribute("aria-pressed"), "false");
  assert.equal(all.getAttribute("aria-pressed"), "true", "All is the current filter");

  await clickElement(study);
  const rebuilt = tabs().find((tab) => tab.textContent === "Study");
  assert.equal(rebuilt.getAttribute("aria-pressed"), "true", "the pressed category follows the filter");
  assert.equal(tabs().find((tab) => tab.textContent === "All").getAttribute("aria-pressed"), "false");
});

test("local events: the day steps carry their words and the selected day is named as a date", () => {
  obsidian.Platform.isMobile = true;
  obsidian.Platform.isPhone = true;
  const app = makeApp([]);
  const view = new T.LocalEventsView({ app }, localPlugin(app));
  const dom = makeDom();
  view.contentEl = dom.root;
  view.selected = "2026-11-01";
  view.render();
  const buttons = findIn(view.contentEl, (el) => el.meta.tag === "button" && /day$/.test(String(el.textContent).trim()));
  obsidian.Platform.isMobile = false;
  obsidian.Platform.isPhone = false;
  assert.ok(buttons.some((el) => String(el.textContent).trim() === "Previous day"), "the day steps read as words");
  assert.ok(buttons.every((el) => !el.getAttribute("aria-label")), "no label overrides the visible words");
  obsidian.Platform.isMobile = false;
  obsidian.Platform.isPhone = false;
  const desktop = makeDom();
  const desktopView = new T.LocalEventsView({ app }, localPlugin(app));
  desktopView.contentEl = desktop.root;
  desktopView.selected = "2026-11-01";
  desktopView.render();
  const headings = findIn(desktopView.contentEl, (el) => el.meta.tag === "h3").map((el) => String(el.textContent));
  assert.ok(headings.some((text) => /Sunday, November 1/.test(text)), `the selected day is a date: ${headings.join(" | ")}`);
  assert.ok(!headings.includes("2026-11-01"), "the raw key is not used as a heading");
});
