"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { Plugin: QT, obsidian } = load();
const M = require("../src/review-sidebar-model");
const { ReviewSidebarView } = require("../src/review-sidebar");

const byClass = (dom, cls) =>
  dom.all.filter((el) => el.meta && typeof el.meta.cls === "string" && el.meta.cls.split(/\s+/).includes(cls));

async function setup(notes, extra) {
  const app = makeApp(notes || []);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reviewSidebar = { ...M.normalizeReviewSidebarSettings(undefined), showPomodoro: false, ...(extra || {}) };
  plugin.reviewCalendarSnapshot = () => ({
    today: "2026-11-08",
    notes: [{ kind: "note", path: "Notes/Cell.md", title: "Cell", set: "Review", due: "2026-11-08", priority: "normal", minutes: 2 }],
  });
  plugin.getNoteQueue = () => ({ all: [], counts: { due: 1 } });
  plugin.reviewCalendarSettings = () => ({ noteMinutes: 2 });
  const dom = makeDom();
  const view = new ReviewSidebarView({ app }, plugin);
  view.contentEl = dom.root;
  await view.onOpen();
  return { app, plugin, dom, view };
}

test("review sidebar: the List/Calendar switch is a tablist with a labelled panel", async () => {
  const { dom, view } = await setup();
  const tablist = byClass(dom, "qt-review-sidebar-tabs").pop();
  assert.equal(tablist.meta.attrs.role, "tablist");
  assert.equal(tablist.meta.attrs["aria-label"], "Review sidebar view");

  const tabs = byClass(dom, "qt-review-sidebar-tab").slice(-2);
  assert.equal(tabs.length, 2, "both tabs are drawn");
  for (const tab of tabs) assert.equal(tab.meta.attrs.role, "tab");
  const list = tabs.find((tab) => tab.meta.text === undefined || tab.meta.text === "");
  const selected = byClass(dom, "qt-review-sidebar-tab").filter((tab) => tab.meta.attrs["aria-selected"] === "true");
  assert.equal(selected.length, 1, "exactly one tab is selected");
  assert.equal(selected[0].meta.attrs.id, "qt-review-sidebar-tab-list");

  const panel = byClass(dom, "qt-review-sidebar-panel").pop();
  assert.ok(panel, "the list content sits in a panel");
  assert.equal(panel.meta.attrs.role, "tabpanel");
  assert.equal(panel.meta.attrs["aria-labelledby"], "qt-review-sidebar-tab-list");

  view.tab = "calendar";
  view.render("tab:calendar");
  const after = byClass(dom, "qt-review-sidebar-panel").pop();
  assert.equal(after.meta.attrs["aria-labelledby"], "qt-review-sidebar-tab-calendar");
  const calendarTab = byClass(dom, "qt-review-sidebar-tab").filter((tab) => tab.meta.attrs.id === "qt-review-sidebar-tab-calendar").pop();
  assert.equal(calendarTab.meta.attrs["aria-selected"], "true");
  assert.ok(list, "the list tab exists");
});

test("review sidebar: the Sort, Show and Extra time labels name their controls", async () => {
  const { dom } = await setup();
  const pairs = [
    ["qt-review-sidebar-sort", "Sort"],
    ["qt-review-sidebar-filter", "Show"],
    ["qt-review-sidebar-extra-hours", "Extra time"],
  ];
  for (const [id, label] of pairs) {
    const labels = dom.all.filter((el) => el.meta && el.meta.tag === "label" && el.meta.attrs && el.meta.attrs.for === id);
    assert.equal(labels.length, 1, `${label} is tied to #${id}`);
    assert.equal(labels[0].meta.text, label);
    const control = dom.all.find((el) => el.meta && el.meta.tag !== "label" && el.meta.attrs && el.meta.attrs.id === id);
    assert.ok(control, `#${id} is drawn`);
    assert.ok(!control.meta.attrs["aria-label"], `${label} is named once, by its visible label`);
  }
});

test("review sidebar: the stat explanations are readable, not only in a tooltip", async () => {
  const { dom } = await setup();
  const labels = byClass(dom, "qt-review-sidebar-stat-label");
  assert.equal(labels.length, 4, "all four stats are drawn");
  for (const label of labels) {
    const id = (label.meta.attrs || {})["aria-describedby"];
    if (!id) continue;
    const text = dom.all.find((el) => el.meta && el.meta.attrs && el.meta.attrs.id === id);
    assert.ok(text, `the explanation ${id} is in the document`);
    assert.ok(typeof text.meta.text === "string" && text.meta.text.length > 10, "it says something");
  }
  const overdue = labels.find((label) => /^overdue/.test(String(label.meta.text || "")));
  assert.ok(overdue, "the overdue stat is drawn");
  assert.ok(overdue.meta.attrs["aria-describedby"], "the overdue stat describes itself");
});

test("review sidebar: removing a note from review offers Undo and restores it", async () => {
  const { app, plugin, dom, view } = await setup([
    {
      path: "Notes/Cell.md",
      fm: { note_review: true },
      text: "---\nnote_review: true\n---\n\nCell.\n",
    },
  ]);
  const file = app.files.find((f) => f.path === "Notes/Cell.md");
  assert.ok(file, "the note exists");
  const fire = async (el) => {
    const handler = (el.handlers || []).filter((h) => h.ev === "click").pop();
    assert.ok(handler, "the control has a click handler");
    await handler.fn({ stopPropagation() {} });
  };
  const more = dom.all.filter((el) => el.meta && el.meta.attrs && el.meta.attrs["aria-label"] === "Actions for Cell").pop();
  assert.ok(more, "the row offers its actions");
  await fire(more);
  const remove = dom.all.filter((el) => el.meta && el.meta.text === "Remove from review").pop();
  assert.ok(remove, "the expanded row offers removal");
  await fire(remove);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(file.fm.note_review_excluded, true, "the note is hidden from review");
  const notice = obsidian.noticeObjects
    .slice()
    .reverse()
    .find((entry) => /Removed “Cell” from review/.test(entry.message));
  assert.ok(notice, "the removal is reported once, with its own notice");
  const undo = notice.noticeEl.children.find((el) => el.cls === "qt-notice-undo");
  assert.ok(undo, "the notice offers Undo");
  assert.equal(undo.text, "Undo");
  await undo.handlers.find((h) => h.ev === "click").fn({});
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(file.fm.note_review_excluded, false, "Undo puts the note back in review");
  assert.ok(view);
});
