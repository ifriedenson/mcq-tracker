"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

const paper = {
  path: "Assignments/paper.md",
  fm: {
    assignment: true,
    assignment_id: "paper",
    title: "Paper",
    course: "Biology",
    type: "essay",
    due: "2027-03-01",
    status: "todo",
    points: 100,
    estimate: 45,
  },
  text: "---\nassignment: true\nassignment_id: paper\ntitle: Paper\ncourse: Biology\ntype: essay\ndue: 2027-03-01\nstatus: todo\npoints: 100\nestimate: 45\n---\n\n# Paper\n\n- [ ] Paper 📅 2027-03-01 ⏱️ 45m\n",
};

const quiz = {
  path: "Assignments/quiz.md",
  fm: {
    assignment: true,
    assignment_id: "quiz",
    title: "Quiz 4",
    course: "Biology",
    type: "quiz",
    due: "2026-11-20",
    status: "submitted",
    points: 20,
    score: 18,
  },
  text: "---\nassignment: true\nassignment_id: quiz\ntitle: Quiz 4\ncourse: Biology\ntype: quiz\ndue: 2026-11-20\nstatus: submitted\npoints: 20\nscore: 18\n---\n\n# Quiz 4\n\n- [x] Quiz 4 📅 2026-11-20\n",
};

async function mounted(notes) {
  const app = makeApp(notes);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.assignments.courses = [{ name: "Biology", credits: 4, target: 90, finalWeight: 20 }];
  const dom = makeDom();
  const view = new T.AssignmentsView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();
  return { app, plugin, dom, view };
}

const withClass = (dom, cls) => dom.all.filter((own) => own.classes && own.classes.has(cls));
const buttons = (dom) => dom.all.filter((own) => own.meta && own.meta.tag === "button");
const attrs = (own) => own.meta.attrs || own.meta.attr || {};

test("assignments: every task action names the assignment it acts on", async () => {
  const { dom } = await mounted([paper]);
  const labels = buttons(dom).map((own) => attrs(own)["aria-label"]).filter(Boolean);
  assert.ok(labels.includes("Open assignment: Paper"), "Open says which note it opens");
  assert.ok(labels.includes("Mark done: Paper"), "Mark done says which note it finishes");
  assert.ok(labels.includes("Grade: Paper"), "Grade says which note it scores");
});

test("assignments: the summary counts read as one sentence, not four runs of digits", async () => {
  const { dom } = await mounted([paper]);
  const summary = withClass(dom, "qt-assignment-summary")[0];
  assert.ok(summary, "the counts are a summary line");
  assert.equal(attrs(summary).role, "group");
  assert.equal(attrs(summary)["aria-label"], "Gradebook counts: 1 open, 0 overdue, 0 graded, 1 course.");
  assert.equal(summary.children.length, 4, "the four counts stay visible");
  for (const item of summary.children) {
    assert.equal(attrs(item.__own)["aria-hidden"], "true", "the spoken copy replaces the loose spans");
  }
});

test("assignments: a filter change is announced with its count, and an empty filter says so", async () => {
  const { dom } = await mounted([paper]);
  const statuses = () => withClass(dom, "qt-sr-only").filter((own) => attrs(own).role === "status");
  assert.equal(statuses().length, 1, "one status node carries the filter result");
  assert.equal(attrs(statuses()[0])["aria-live"], "polite");
  assert.equal(statuses()[0].meta.text, "Showing 1 open assignment.");

  const node = statuses()[0];
  await dom.click("Graded");
  assert.equal(statuses().length, 1, "the repaint moves the node instead of adding another");
  assert.equal(statuses()[0], node, "the same node is reused");
  assert.equal(statuses()[0].meta.text, "No graded assignments.");

  await dom.click("All");
  assert.equal(statuses()[0].meta.text, "Showing 1 assignment.");
});
