"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");
const { T, Plugin: QT } = load();

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function setup() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.TaskListView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  return { app, plugin, dom, view };
}

function byLabel(dom, label) {
  return dom.all
    .filter((o) => {
      const attrs = o.meta.attrs || o.meta.attr;
      return attrs && attrs["aria-label"] === label;
    })
    .pop();
}

test("the sidebar task list shows open work first with overdue and due-today labels", async () => {
  const { plugin, dom, view } = await setup();
  await plugin.addStudyTask({ title: "Past task", due: day(-2) });
  await plugin.addStudyTask({ title: "Today task", due: day(0), course: "Biology" });
  const done = await plugin.addStudyTask({ title: "Finished task", due: day(1) });
  await plugin.updateStudyTask(done.id, { done: true });
  view.render();
  const texts = dom.texts();
  assert.ok(texts.includes("Past task"));
  assert.ok(texts.includes("Today task"));
  assert.ok(texts.includes("Finished task"));
  assert.ok(texts.some((text) => /^Overdue · /.test(text)), "overdue rows say so");
  assert.ok(texts.some((text) => /Due today/.test(text)));
  assert.ok(texts.some((text) => /^2 open · 1 overdue · 1 due today$/.test(text)), dom.texts().join(" | "));
  assert.ok(texts.includes("2/3"), "the header shows open of total");
  const order = texts.indexOf("Past task") < texts.indexOf("Today task");
  assert.ok(order, "overdue work comes before upcoming work");
  assert.ok(texts.indexOf("Today task") < texts.indexOf("Finished task"), "completed work sorts last");
});

test("the sidebar task list completes, reopens and deletes a task", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Review cells" });
  view.render();
  await view.toggle(task);
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).done, true);
  view.render();
  assert.ok(dom.texts().includes("0 open · 0 overdue · 0 due today"));
  await view.toggle(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id));
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).done, false);
  await plugin.removeStudyTask(task.id);
  view.render();
  assert.equal(plugin.settings.studyTasks.tasks.length, 0);
  assert.ok(dom.texts().includes("No tasks yet. Add one above, or generate exam tasks in the Study Workspace."));
});

test("deleting a task from its row offers an Undo that restores every field", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Keep me", tags: "#bio", priority: "high", repeat: "weekly", due: day(3) });
  view.render();
  const remove = byLabel(dom, "Delete Keep me");
  assert.ok(remove, "the row has a delete control");
  await remove.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.length, 0, "the row is gone");
  assert.ok(obsidian.notices.includes("Deleted “Keep me”."), obsidian.notices.join(" | "));

  const notice = obsidian.noticeObjects.find((entry) => entry.message === "Deleted “Keep me”.");
  const undo = notice.noticeEl.children.find((el) => el.cls === "qt-notice-undo");
  assert.ok(undo, "the notice carries an Undo control");
  assert.equal(undo.text, "Undo");
  await undo.handlers.find((h) => h.ev === "click").fn({});
  const restored = plugin.settings.studyTasks.tasks.find((entry) => entry.id === task.id);
  assert.ok(restored, "Undo puts the task back");
  assert.deepEqual(restored.tags, ["bio"]);
  assert.equal(restored.priority, "high");
  assert.equal(restored.repeat, "weekly");
  assert.equal(restored.due, task.due);
  assert.equal(undo.disabled, true, "the same control cannot restore twice");
});

test("the sidebar task list says when the Tasks module is off", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.studyTasks = { enabled: false, tasks: [] };
  view.render();
  assert.ok(dom.texts().includes("Tasks are off"));
});

test("tasks can be tagged when they are added, and tags filter the list", async () => {
  const { plugin, dom, view } = await setup();
  const exam = await plugin.addStudyTask({ title: "Read chapter", tags: "#Exam, bio exam, exam" });
  assert.deepEqual(exam.tags, ["Exam", "bio"], "tags lose their hash and duplicates; spaces separate tags");
  await plugin.addStudyTask({ title: "Buy milk", tags: "home" });
  view.render();
  assert.ok(dom.texts().includes("#Exam"));
  assert.ok(dom.texts().includes("#bio"));
  await dom.click("#Exam");
  dom.all.length = 0;
  view.render();
  assert.ok(dom.texts().includes("Read chapter"));
  assert.ok(!dom.texts().includes("Buy milk"), "filtering hides other tags");
  await dom.click("#Exam");
  dom.all.length = 0;
  view.render();
  assert.ok(dom.texts().includes("Buy milk"), "clicking the active tag clears the filter");
});

test("an existing task can be tagged from its row", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Review cells" });
  view.render();
  const edit = byLabel(dom, "Edit tags for Review cells");
  assert.ok(edit, "the row offers a tag editor");
  for (const handler of edit.handlers.filter((h) => h.ev === "click")) await handler.fn({});
  const input = byLabel(dom, "Tags for Review cells");
  assert.ok(input, "the tag field appears in the row");
  assert.equal(input.meta.tag, "input", "the field is a text input");
  input.value = "cells #biology";
  const keydown = input.handlers.find((h) => h.ev === "keydown");
  await keydown.fn({ key: "Enter", preventDefault() {} });
  assert.deepEqual(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).tags, ["cells", "biology"]);
  view.render();
  assert.ok(dom.texts().includes("#biology"));
});

test("a tag added to a task never gains a second hash and stays bounded", async () => {
  const { plugin } = await setup();
  const task = await plugin.addStudyTask({ title: "Long tags", tags: "one, two, three, four, five" });
  assert.deepEqual(task.tags, ["one", "two", "three", "four"], "at most four tags are kept");
  await plugin.updateStudyTask(task.id, { tags: "##deep work" });
  assert.deepEqual(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).tags, ["deep", "work"]);
});

test("the task list opens in the right sidebar", async () => {
  const { app, plugin } = await setup();
  const opened = [];
  const leaf = {
    view: null,
    setViewState: async (state) => {
      opened.push(state.type);
      leaf.view = new T.TaskListView(leaf, plugin);
      leaf.view.contentEl = makeDom().root;
      await leaf.view.onOpen();
    },
  };
  let rightCalls = 0;
  app.workspace.getLeavesOfType = () => [];
  app.workspace.getRightLeaf = (split) => {
    rightCalls += split === false ? 1 : 10;
    return leaf;
  };
  app.workspace.revealLeaf = async () => {};
  const view = await plugin.activateTaskList();
  assert.equal(opened[0], "question-tracker-task-list");
  assert.equal(rightCalls, 1, "the existing right sidebar is reused without a new split");
  assert.ok(view, "the view opened");
  // The tab title is catalogue text now, so it follows the chosen language.
  assert.equal(view.getDisplayText(), require("../src/i18n-en")["view-titles_0001"]);
  assert.equal(require("../src/i18n-es")["view-titles_0001"], "Lista de tareas");
});

test("the task list command and ribbon entry are registered with the view", async () => {
  const { plugin } = await setup();
  assert.ok(plugin.commands.some((command) => command.id === "open-task-list"));
  assert.ok(plugin.views["question-tracker-task-list"]);
});

test("adding a task with Enter keeps the cursor in the new-task box", async () => {
  const { plugin, dom, view } = await setup();
  view.render();
  const input = byLabel(dom, "New task");
  assert.ok(input, "the new-task box exists");
  input.value = "Buy milk";
  const keydown = input.handlers.find((h) => h.ev === "keydown");
  await keydown.fn({ key: "Enter", preventDefault() {} });
  for (let i = 0; i < 100 && !(byLabel(dom, "New task") || {}).focused; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(plugin.settings.studyTasks.tasks.some((task) => task.title === "Buy milk"), "Enter adds the task");
  assert.equal(byLabel(dom, "New task").focused, true, "the fresh box is focused for the next task");
});

test("the Study Workspace task queue deletes through the same Undo notice", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const task = await plugin.addStudyTask({ title: "Workspace task", tags: "#chem", due: day(2) });
  const view = new T.StudyWorkspaceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.containerEl = dom.root;
  view.renderTasks(dom.root);
  const remove = dom.all.find((o) => {
    const attrs = o.meta.attrs || o.meta.attr;
    return attrs && attrs["aria-label"] === "Delete Workspace task";
  });
  assert.ok(remove, "the workspace queue row has a delete control");
  await remove.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.length, 0, "the row is gone");
  const notice = obsidian.noticeObjects.find((entry) => entry.message === "Deleted “Workspace task”.");
  assert.ok(notice, obsidian.notices.join(" | "));
  const undo = notice.noticeEl.children.find((el) => el.cls === "qt-notice-undo");
  assert.ok(undo, "the workspace delete offers the same Undo");
  await undo.handlers.find((h) => h.ev === "click").fn({});
  const restored = plugin.settings.studyTasks.tasks.find((entry) => entry.id === task.id);
  assert.ok(restored, "Undo puts the workspace task back");
  assert.deepEqual(restored.tags, ["chem"]);
  assert.equal(restored.due, task.due);
});

test("completing a task offers an Undo that reopens it and removes a repeat's successor", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Daily drill", repeat: "daily", due: day(-1) });
  view.render();
  const box = byLabel(dom, "Complete Daily drill");
  assert.ok(box, "the row has a completion checkbox");
  await box.handlers.find((h) => h.ev === "change").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).done, true);
  assert.equal(plugin.settings.studyTasks.tasks.length, 2, "a daily task schedules its successor");

  const label = "Completed \u201cDaily drill\u201d.";
  assert.ok(obsidian.notices.includes(label), obsidian.notices.join(" | "));
  const notice = obsidian.noticeObjects.find((entry) => entry.message === label);
  const undo = notice.noticeEl.children.find((el) => el.cls === "qt-notice-undo");
  assert.ok(undo, "the notice carries an Undo control");
  await undo.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).done, false, "Undo reopens the task");
  assert.equal(plugin.settings.studyTasks.tasks.length, 1, "and takes the successor with it");
  assert.equal(undo.disabled, true, "the same control cannot restore twice");
});

test("starring and repeating a task each leave an Undo that puts the field back", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Review cells" });
  view.render();
  const star = byLabel(dom, "Mark Review cells high priority");
  assert.ok(star, "the row offers the star");
  await star.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).priority, "high");
  const starNotice = obsidian.noticeObjects.find((entry) => entry.message === "High priority for \u201cReview cells\u201d.");
  assert.ok(starNotice, obsidian.notices.join(" | "));
  await starNotice.noticeEl.children.find((el) => el.cls === "qt-notice-undo").handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).priority, "");

  view.render();
  const repeat = byLabel(dom, "Repeat for Review cells: off");
  assert.ok(repeat, "the row offers the repeat cycle");
  await repeat.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).repeat, "daily");
  const repeatNotice = obsidian.noticeObjects.find((entry) => entry.message === "Repeat for \u201cReview cells\u201d set to daily.");
  assert.ok(repeatNotice, obsidian.notices.join(" | "));
  await repeatNotice.noticeEl.children.find((el) => el.cls === "qt-notice-undo").handlers.find((h) => h.ev === "click").fn({});
  assert.equal(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).repeat, "");
});

test("the tag editor button uses the plus icon, not a glyph", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Review cells" });
  view.render();
  const edit = byLabel(dom, "Edit tags for Review cells");
  assert.ok(edit, "the row offers tag editing");
  assert.equal(edit.meta.text, "", "the button carries no + glyph text");
  assert.ok(
    edit.children.some((kid) => kid.meta.icon === "plus"),
    "the button draws the plus icon"
  );
});

test("the row delete button uses the x icon, not a glyph", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Review cells" });
  view.render();
  const remove = byLabel(dom, "Delete Review cells");
  assert.ok(remove, "the row offers delete");
  assert.equal(remove.meta.text, "", "the delete button carries no glyph text");
  assert.ok(
    remove.children.some((kid) => kid.meta.icon === "x"),
    "the delete button draws the x icon"
  );
  assert.ok(plugin.settings.studyTasks.tasks.some((row) => row.id === task.id));
});

test("a repaint keeps the reader's scroll position in a long list", async () => {
  const { plugin, dom, view } = await setup();
  for (let i = 0; i < 12; i++) await plugin.addStudyTask({ title: `Task ${i}` });
  view.render();
  dom.root.scrollTop = 240;
  view.render();
  assert.equal(dom.root.scrollTop, 240, "completing a task deep in the list no longer jumps to the top");
});

test("the count is a sentence for assistive technology, not a bare fraction", async () => {
  const { plugin, dom, view } = await setup();
  await plugin.addStudyTask({ title: "One" });
  const done = await plugin.addStudyTask({ title: "Two" });
  await plugin.updateStudyTask(done.id, { done: true });
  view.render();
  const badge = dom.all.find((o) => o.classes.has("qt-task-list-badge"));
  assert.equal(badge.meta.text, "1/2");
  assert.equal((badge.meta.attrs || {})["aria-hidden"], "true", "the fraction is decoration");
  const spoken = dom.all.find((o) => o.classes.has("qt-sr-only") && /open of/.test(o.meta.text || ""));
  assert.ok(spoken, "the pane carries the spoken count");
  assert.equal(spoken.meta.text, "1 open of 2 tasks");
});

test("row tag chips expose whether they are filtering", async () => {
  const { plugin, dom, view } = await setup();
  await plugin.addStudyTask({ title: "Tagged task", tags: "#bio" });
  view.render();
  const chip = () => dom.all.filter((o) => o.classes.has("qt-task-row-chip")).pop();
  assert.equal((chip().meta.attrs || {})["aria-pressed"], "false");
  assert.equal(chip().meta.attrs["aria-label"], "Show tasks tagged #bio");
  await chip().handlers.find((h) => h.ev === "click").fn({});
  assert.equal(chip().meta.attrs["aria-pressed"], "true");
  assert.ok(chip().classes.has("is-active"));
});

test("adding a task with no name explains why nothing happened", async () => {
  const { dom, view } = await setup();
  view.render();
  const add = dom.all.find((o) => o.meta.tag === "button" && o.meta.text === "Add");
  await add.handlers.find((h) => h.ev === "click").fn({});
  const preview = dom.all.filter((o) => o.classes.has("qt-task-list-preview")).pop();
  assert.equal(preview.meta.text, "Give the task a name first.");
  assert.equal(pluginTaskCount(dom), 0);
});

/** No tasks were created by an empty submit. */
function pluginTaskCount(dom) {
  return dom.all.filter((o) => o.classes.has("qt-task-list-row")).length;
}

test("Escape leaves the tag editor without saving through the blur", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Escapes the editor", tags: "#bio" });
  view.render();
  await byLabel(dom, "Edit tags for Escapes the editor").handlers.find((h) => h.ev === "click").fn({});
  const input = byLabel(dom, "Tags for Escapes the editor");
  input.value = "#astronomy";
  await input.handlers.find((h) => h.ev === "keydown").fn({ key: "Escape" });
  await input.handlers.find((h) => h.ev === "blur").fn({});
  assert.deepEqual(plugin.settings.studyTasks.tasks.find((row) => row.id === task.id).tags, ["bio"]);
});

test("due pills show a local date instead of the ISO key", async () => {
  const { plugin, dom, view } = await setup();
  const task = await plugin.addStudyTask({ title: "Dated task", due: day(3) });
  view.render();
  const pill = dom.all.find((o) => o.classes.has("qt-task-due"));
  assert.ok(pill.meta.text.startsWith("Due "), pill.meta.text);
  assert.ok(!pill.meta.text.includes(task.due), `expected a local date, got ${pill.meta.text}`);
});
