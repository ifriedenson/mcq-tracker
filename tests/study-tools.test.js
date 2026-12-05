"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const ST = T.studyTools;
const C = T.cornell;

async function setup(saved) {
  const plugin = new QT(makeApp([]));
  if (saved) plugin.saved = saved;
  await plugin.onload();
  return plugin;
}

test("study tools: each independent module defaults on and can be switched off", () => {
  const defaults = ST.normalizeStudyToolsSettings({});
  assert.deepEqual(Object.keys(defaults), ["cornellNotes", "lectureLog", "studyGoals"]);
  assert.equal(defaults.cornellNotes.enabled, true);
  assert.equal(defaults.lectureLog.enabled, true);
  assert.equal(defaults.studyGoals.enabled, true);
  const off = ST.normalizeStudyToolsSettings({
    cornellNotes: { enabled: false },
    lectureLog: { enabled: false },
    studyGoals: { enabled: false },
  });
  assert.equal(off.cornellNotes.enabled, false);
  assert.equal(off.lectureLog.enabled, false);
  assert.equal(off.studyGoals.enabled, false);
});

test("lecture log: parses bulk lines, rejects bad dates and finds the next lecture", () => {
  const parsed = ST.parseLectureLines("Biology | 2026-11-02 | Respiration | glycolysis\nChemistry | 2026-13-01 | Bad date");
  assert.equal(parsed.lectures.length, 1);
  assert.equal(parsed.lectures[0].title, "Respiration");
  assert.match(parsed.issues.join(" "), /real YYYY-MM-DD/);
  assert.equal(ST.nextLecture(parsed.lectures, "2026-11-01").title, "Respiration");
  assert.equal(ST.nextLecture(parsed.lectures, "2026-11-03"), null);
});

test("study goals: progress, completion and an exam-plan shortcut", () => {
  const goal = ST.createStudyGoal({ title: "Finish unit 3", course: "Biology", targetMinutes: 60, due: "2026-11-03" }, 1);
  assert.equal(ST.goalPercent(goal), 0);
  assert.equal(ST.goalSummary([goal]).open, 1);
  const exam = ST.examGoalFromPlan({ course: "Biology", daysLeft: 4 }, "2026-10-31");
  assert.equal(exam.title, "Biology exam prep");
  assert.equal(exam.due, "2026-11-04");
  assert.equal(exam.targetMinutes, 180);
  assert.equal(ST.formatStudyMinutes(75), "1h 15m");
});

test("Cornell notes: parses cues and summary and explains malformed blocks", () => {
  const parsed = C.parseCornellNote(`Title: Respiration\nCourse: Biology\nCue: What is glycolysis?\nNote: Splits glucose into pyruvate.\nCue: Where is the Krebs cycle?\nNote: Mitochondrial matrix.\nSummary: Respiration makes ATP.`);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.title, "Respiration");
  assert.equal(parsed.cues.length, 2);
  assert.equal(parsed.summary, "Respiration makes ATP.");
  const bad = C.parseCornellNote("Note: orphan\nCue: no answer");
  assert.equal(bad.valid, false);
  assert.match(bad.issues.join(" "), /Cue: line/);
  assert.match(bad.issues.join(" "), /no Note/);
  assert.match(C.cornellTemplate("Cells", "Biology"), /Cue: What is the main idea\?/);
  assert.match(C.buildCornellNote("Cells", "Biology"), /cornell: true/);
});

test("plugin: separate switches gate the Study Tools view and the Cornell block", async () => {
  const plugin = await setup();
  assert.equal(plugin.studyToolsEnabled(), true);
  plugin.settings.cornellNotes.enabled = false;
  const view = new T.StudyToolsView({ app: plugin.app }, plugin);
  const dom = makeDom();
  view.contentEl = dom.root;
  view.render();
  assert.ok(dom.texts().includes("Study Tools"));
  assert.ok(dom.texts().includes("Goals"));
  assert.ok(!dom.texts().includes("Cornell notes"));
  const block = makeDom();
  plugin.codeBlocks["cornell-note"]("Title: Cells\nCue: What?\nNote: Answer.", block.root, {});
  assert.ok(block.texts().some((text) => /Cornell notes are off/.test(text)));

  plugin.settings.lectureLog.enabled = false;
  plugin.settings.studyGoals.enabled = false;
  view.render();
  assert.ok(dom.texts().some((text) => /Study Tools are off/.test(text)));
});

test("plugin: goals and lectures persist locally and a Cornell note is created", async () => {
  const plugin = await setup();
  const goal = await plugin.addStudyGoal({ title: "Read chapter 4", course: "Biology", targetMinutes: 30 });
  assert.ok(goal);
  await plugin.addStudyGoalProgress(goal.id, 15);
  assert.equal(plugin.studyToolsSettings().studyGoals.goals[0].minutes, 15);
  const lecture = await plugin.addStudyLecture({ course: "Biology", date: "2026-11-02", title: "Respiration" });
  assert.ok(lecture);
  assert.equal(plugin.studyToolsSettings().lectureLog.lectures.length, 1);
  const file = await plugin.createCornellNote({ title: "Respiration", course: "Biology" });
  assert.match(file.path, /Study Tools\/Cornell\/Respiration\.md/);
  assert.match(file.text, /```cornell-note/);
  const restarted = new QT(makeApp([]));
  restarted.saved = plugin.saved;
  await restarted.onload();
  assert.equal(restarted.studyToolsSettings().studyGoals.goals.length, 1);
  assert.equal(restarted.studyToolsSettings().lectureLog.lectures.length, 1);
});

test("Today: the study-tools card appears only when a goal or lecture is available", async () => {
  const plugin = await setup();
  plugin.settings.studyGoals.goals = [
    ST.createStudyGoal({ title: "Finish chapter 2", targetMinutes: 60, due: "2099-01-01" }, 1),
  ];
  const view = new T.TodayView({ app: plugin.app }, plugin);
  const dom = makeDom();
  view.contentEl = dom.root;
  view.render();
  assert.ok(dom.texts().includes("Study Tools"));
  assert.ok(dom.texts().some((text) => /Finish chapter 2/.test(text)));
  assert.ok(dom.texts().some((text) => /Open Study Tools/.test(text)));

  plugin.settings.studyGoals.enabled = false;
  const after = makeDom();
  view.contentEl = after.root;
  view.render();
  assert.ok(!after.texts().some((text) => /Finish chapter 2/.test(text)));
});

function toolsView(plugin) {
  const dom = makeDom();
  const view = new T.StudyToolsView({ app: plugin.app }, plugin);
  view.app = plugin.app;
  view.contentEl = dom.root;
  return { dom, view };
}

test("study tools: one pane heading, a real tablist and labels tied to their fields", async () => {
  const plugin = await setup();
  const { dom, view } = toolsView(plugin);
  view.tab = "goals";
  view.render();
  const heading = dom.all.find((o) => o.meta.tag === "h1");
  assert.equal(heading.meta.text, "Study Tools");
  assert.ok(heading.classes.has("qt-sr-only"), "the pane heading is visually hidden");

  const nav = dom.all.find((o) => o.classes.has("qt-study-tabs"));
  assert.equal(nav.meta.attrs.role, "tablist");
  const tabs = dom.all.filter((o) => o.meta.attrs && o.meta.attrs.role === "tab");
  assert.equal(tabs.length, 4);
  const selected = tabs.filter((o) => o.meta.attrs["aria-selected"] === "true");
  assert.equal(selected.length, 1);
  assert.equal(selected[0].meta.text, "Goals");
  assert.equal(selected[0].meta.attrs.tabindex, "0");
  assert.equal(tabs.filter((o) => o.meta.attrs.tabindex === "-1").length, 3);
  const panel = dom.all.find((o) => o.meta.attrs && o.meta.attrs.role === "tabpanel");
  assert.equal(panel.meta.attrs["aria-labelledby"], "qt-study-tab-goals");

  const label = dom.all.find((o) => o.meta.tag === "label" && o.meta.text === "Goal");
  const field = dom.all.find((o) => o.meta.tag === "input" && o.meta.attrs && o.meta.attrs.id === label.meta.attrs.for);
  assert.ok(field, "the Goal label points at its input");
  assert.equal(field.meta.attrs.autocomplete, "off");
  const target = dom.all.find((o) => o.meta.attrs && o.meta.attrs.name === "qt-study-target-minutes");
  assert.equal(target.meta.attrs.inputmode, "numeric");
  assert.equal(target.meta.attrs.min, "1");
  assert.equal(target.meta.attrs.max, "600");
});

test("study tools: the rebuilt tab keeps focus and arrow keys move between tabs", async () => {
  const plugin = await setup();
  const { dom, view } = toolsView(plugin);
  view.render();
  await dom.all.find((o) => o.meta.attrs && o.meta.attrs.id === "qt-study-tab-goals").handlers.find((h) => h.ev === "click").fn({});
  const goals = dom.all.filter((o) => o.meta.attrs && o.meta.attrs.id === "qt-study-tab-goals").pop();
  assert.equal(goals.meta.attrs["aria-selected"], "true");
  assert.equal(goals.focused, true, "the rebuilt Goals tab keeps focus");
  goals.handlers.find((h) => h.ev === "keydown").fn({ key: "ArrowRight", preventDefault() {} });
  assert.equal(view.tab, "lectures");
});

test("study tools: goal actions name their goal, keep focus and date their due day locally", async () => {
  const plugin = await setup();
  await plugin.addStudyGoal({ title: "Unit 3 review", targetMinutes: 60, due: "2026-12-20" });
  const { dom, view } = toolsView(plugin);
  view.tab = "goals";
  view.render();
  const plus = dom.all.filter((o) => o.meta.text === "+15m").pop();
  assert.equal(plus.meta.attrs["aria-label"], "Add 15 minutes to Unit 3 review");
  await plus.handlers.find((h) => h.ev === "click").fn({});
  assert.equal(dom.all.filter((o) => o.meta.text === "+15m").pop().focused, true, "the rebuilt control keeps focus");
  const due = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(2026, 11, 20));
  assert.ok(dom.texts().some((text) => text.includes(`due ${due}`)), dom.texts().join(" | "));
  assert.ok(!dom.texts().some((text) => text.includes("due 2026-12-20")), "no raw ISO date in the row");
});

test("study tools: a message and bulk issues are live regions, and hidden lines are counted", async () => {
  const plugin = await setup();
  const { dom, view } = toolsView(plugin);
  view.tab = "lectures";
  view.issues = Array.from({ length: 10 }, (_, i) => `Line ${i + 1} has no date.`);
  view.message = "Added 0 lectures.";
  view.render();
  const message = dom.all.find((o) => o.classes.has("qt-study-message"));
  assert.equal(message.meta.attrs.role, "status");
  assert.equal(message.meta.attrs["aria-live"], "polite");
  const issues = dom.all.find((o) => o.classes.has("qt-study-issues"));
  assert.equal(issues.meta.attrs.role, "status");
  assert.equal(issues.children.length, 9, "eight issues plus the remainder line");
  assert.ok(dom.texts().includes("And 2 more lines that were not added."));
});
