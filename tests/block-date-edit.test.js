"use strict";
/*
 * D5: a block or a task changes day two ways — dragging it in Week, or typing
 * the day in its Edit form. Both go through the plugin's shared move, so the
 * stored block is the same and the Undo offer is the same. These tests drive
 * both paths and compare them, including what Undo puts back.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

async function setup() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.timeBlocks = { ...plugin.settings.timeBlocks, enabled: true };
  return { app, plugin };
}

const snapshot = (plugin) => JSON.parse(JSON.stringify(plugin.settings.timeBlocks));

async function click(el) {
  assert.ok(el, "expected control");
  const handler = el.handlers.find((entry) => entry.ev === "click");
  assert.ok(handler, "expected a click handler");
  await handler.fn({});
}

function undoButton(message) {
  const notice = obsidian.noticeObjects.filter((entry) => entry.message === message).pop();
  assert.ok(notice, `notice ${message} (${obsidian.notices.join(" | ")})`);
  const undo = notice.noticeEl.children.find((el) => el.cls === "qt-notice-undo");
  assert.ok(undo, "the notice carries an Undo");
  return undo;
}

function mounted(app, plugin) {
  const view = new T.StudyWorkspaceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  return { view, dom };
}

test("a typed block date stores exactly what the Week drop stores", async () => {
  const typed = await setup();
  const dropped = await setup();
  const one = await typed.plugin.addTimeBlock({ title: "Morning review", date: "2026-11-16", start: "09:00", end: "10:00" });
  const two = await dropped.plugin.addTimeBlock({ title: "Morning review", date: "2026-11-16", start: "09:00", end: "10:00" });

  const { view, dom } = mounted(dropped.app, dropped.plugin);
  view.timeBlockView = "week";
  view.timeBlockDate = "2026-11-16";
  view.renderTimeBlocks(dom.root);
  const columns = dom.all.filter((el) => el.classes && el.classes.has("qt-time-blocks-week-day"));
  assert.equal(columns.length, 7, "a week has seven drop targets");
  const wednesday = columns[2];
  const drop = wednesday.handlers.find((entry) => entry.ev === "drop");
  assert.ok(drop, "the week column accepts a drop");
  await drop.fn({ preventDefault() {}, dataTransfer: { getData: () => JSON.stringify({ blockId: two.id }) } });
  assert.equal(dropped.plugin.settings.timeBlocks.blocks[0].date, "2026-11-18", "the drop moved the block");

  await typed.plugin.moveTimeBlockToDate(one.id, "2026-11-18");
  assert.equal(typed.plugin.settings.timeBlocks.blocks[0].date, "2026-11-18", "the typed date moved the block");
  // Ids and creation stamps are per-plugin; everything a move owns must match.
  const shape = (plugin) => plugin.settings.timeBlocks.blocks.map((row) => ({ date: row.date, title: row.title, start: row.start, end: row.end, type: row.type, tasks: row.tasks.map((task) => task.title) }));
  assert.deepEqual(shape(typed.plugin), shape(dropped.plugin), "one stored block, whichever way the day was set");
  assert.deepEqual({ ...snapshot(typed.plugin), blocks: null }, { ...snapshot(dropped.plugin), blocks: null }, "the rest of the planner is untouched");
  assert.ok(obsidian.notices.includes("Moved “Morning review” to 2026-11-18."), obsidian.notices.join(" | "));
});

test("Undo after a typed move and after a drop restores the same planner", async () => {
  const typed = await setup();
  const dropped = await setup();
  const one = await typed.plugin.addTimeBlock({ title: "Cell respiration", date: "2026-11-16", start: "09:00", end: "10:00" });
  const two = await dropped.plugin.addTimeBlock({ title: "Cell respiration", date: "2026-11-16", start: "09:00", end: "10:00" });
  const before = snapshot(typed.plugin);

  await typed.plugin.moveTimeBlockToDate(one.id, "2026-11-18");
  const typedUndo = undoButton("Moved “Cell respiration” to 2026-11-18.");
  await click(typedUndo);
  assert.deepEqual(snapshot(typed.plugin), before, "a typed move undoes to its old day");

  const { view, dom } = mounted(dropped.app, dropped.plugin);
  view.timeBlockView = "week";
  view.timeBlockDate = "2026-11-16";
  view.renderTimeBlocks(dom.root);
  const wednesday = dom.all.filter((el) => el.classes && el.classes.has("qt-time-blocks-week-day"))[2];
  await wednesday.handlers.find((entry) => entry.ev === "drop").fn({ preventDefault() {}, dataTransfer: { getData: () => JSON.stringify({ blockId: two.id }) } });
  const dropUndo = undoButton("Moved “Cell respiration” to 2026-11-18.");
  await click(dropUndo);
  const shape = (plugin) => plugin.settings.timeBlocks.blocks.map((row) => ({ date: row.date, title: row.title, start: row.start, end: row.end }));
  assert.deepEqual(shape(dropped.plugin), shape(typed.plugin), "the two Undos leave the same state");
  assert.equal(dropped.plugin.settings.timeBlocks.blocks[0].date, "2026-11-16");
});

test("an unchanged, empty or impossible day is a no-op, with no Undo offer", async () => {
  const { plugin } = await setup();
  const block = await plugin.addTimeBlock({ title: "Problem set", date: "2026-11-16", start: "09:00", end: "10:00" });
  const before = snapshot(plugin);
  const notices = obsidian.notices.length;
  assert.equal(await plugin.moveTimeBlockToDate(block.id, "2026-11-16"), null, "the same day changes nothing");
  assert.equal(await plugin.moveTimeBlockToDate(block.id, ""), null, "a cleared day changes nothing");
  assert.equal(await plugin.moveTimeBlockToDate("no-such-block", "2026-11-18"), null, "an unknown block changes nothing");
  assert.equal(await plugin.moveTimeBlockToDate(block.id, "not-a-day"), null, "a malformed day changes nothing");
  assert.deepEqual(snapshot(plugin), before);
  assert.equal(obsidian.notices.length, notices, "nothing is announced for a no-op");
});

test("the block Edit form has a date field, moves on save and offers Undo", async () => {
  const { app, plugin } = await setup();
  const block = await plugin.addTimeBlock({ title: "Morning review", date: "2026-11-16", start: "09:00", end: "10:00" });
  const before = snapshot(plugin);
  const { view, dom } = mounted(app, plugin);
  view.timeBlockDate = "2026-11-16";
  view.timeBlockEditId = block.id; // the Edit toggle's state, without a full repaint
  view.renderTimeBlocks(dom.root);
  assert.equal(dom.field("Edit block Morning review").meta.attrs["aria-expanded"], "true", "the open form says so");
  const date = dom.field("Date");
  assert.ok(date, "the Edit form carries a Date field");
  assert.equal(date.value, "2026-11-16", "the field starts on the block's day");
  date.value = "2026-11-18";
  await dom.clickLast("Save block");
  assert.equal(plugin.settings.timeBlocks.blocks[0].date, "2026-11-18", "saving the form moved the block");
  assert.match(view.message, /Block saved and moved to 2026-11-18/, "the form says where the block went");
  await click(undoButton("Moved “Morning review” to 2026-11-18."));
  assert.deepEqual(snapshot(plugin), before);
});

test("a task row's Edit form moves the task to the typed day, and Undo puts it back", async () => {
  const { app, plugin } = await setup();
  const block = await plugin.addTimeBlock({ title: "Morning review", date: "2026-11-16", start: "09:00", end: "10:00" });
  await plugin.addTimeBlockTask(block.id, { title: "Read notes" });
  const taskId = plugin.settings.timeBlocks.blocks.find((row) => row.id === block.id).tasks[0].id;
  const before = snapshot(plugin);
  const { view, dom } = mounted(app, plugin);
  view.timeBlockDate = "2026-11-16";
  view.timeBlockTaskEditId = block.id + ":" + taskId; // the Edit toggle's state, without a full repaint
  view.renderTimeBlocks(dom.root);
  const day = dom.field("Day");
  assert.ok(day, "the task Edit form carries a Day field");
  assert.equal(day.value, "2026-11-16");
  day.value = "2026-11-18";
  await dom.clickLast("Save task");
  const source = plugin.settings.timeBlocks.blocks.find((row) => row.id === block.id);
  assert.equal(source.tasks.length, 0, "the task left the source block");
  const target = plugin.settings.timeBlocks.blocks.filter((row) => row.date === "2026-11-18" && row.untimed);
  assert.equal(target.length, 1, "the target day has its Unscheduled block");
  assert.equal(target[0].tasks[0].title, "Read notes");
  await click(undoButton("Moved “Read notes” to 2026-11-18."));
  assert.deepEqual(snapshot(plugin), before, "Undo restores the task inside its old block");
});

test("the two drag drops stay on the shared moves (source guard)", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "study-workspace-view.js"), "utf8");
  assert.match(source, /payload\.taskId\) await this\.plugin\.moveTimeBlockTaskToDate/);
  assert.match(source, /payload\.blockId\) await this\.plugin\.moveTimeBlockToDate/);
  const pluginSource = fs.readFileSync(path.join(__dirname, "..", "src", "plugin.js"), "utf8");
  assert.match(pluginSource, /async moveTimeBlockToDate\(id, date\)/);
  assert.match(pluginSource, /async moveTimeBlockTaskToDate\(blockId, taskId, date\)/);
  assert.doesNotMatch(source, /payload\.blockId\) await this\.plugin\.updateTimeBlock\(payload\.blockId, \{ date/);
});
