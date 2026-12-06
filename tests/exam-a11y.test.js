"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

function mcqItem(extra) {
  return {
    file: { path: "Questions/q.md", basename: "q" },
    fm: {},
    mode: "mcq",
    sections: {
      question: "Which one?",
      stimulus: "",
      choices: [
        { letter: "A", text: "one" },
        { letter: "B", text: "two" },
      ],
      answer: "A",
    },
    sel: "",
    conf: 0,
    flagged: false,
    seconds: 0,
    ...(extra || {}),
  };
}

async function view(phase, setup) {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const v = new T.TestView({ app }, plugin);
  v.contentEl = dom.root;
  v.phase = phase;
  if (setup) setup(v);
  v.render();
  return { app, plugin, dom, view: v };
}

const attrs = (own) => (own.meta && (own.meta.attrs || own.meta.attr)) || {};
const withClass = (dom, cls) => dom.all.filter((own) => own.classes && own.classes.has(cls));
const tag = (dom, name) => dom.all.filter((own) => own.meta && own.meta.tag === name);

function timed(items, sections) {
  return view("test", (v) => {
    const now = Date.now();
    v.startedAt = now;
    v.deadline = now + 10 * 60 * 1000;
    v.allowedSeconds = 600;
    v.sections = sections || [
      { name: "Section A", start: 0, end: items.length, count: items.length, endAt: now + 10 * 60 * 1000 },
    ];
    v.sectionIdx = 0;
    v.idx = 0;
    v.items = items;
  });
}

test("timed test: the screen title is a page heading, not a third-level one", async () => {
  const setup = await view("setup");
  assert.ok(tag(setup.dom, "h2").some((own) => own.meta.text === "Timed test"), "the setup screen leads with h2");
  assert.equal(tag(setup.dom, "h3").filter((own) => own.meta.text === "Timed test").length, 0);

  const review = await view("review", (v) => {
    v.items = [mcqItem({ key: "A" })];
    v.result = {
      timeUp: false,
      total: 1,
      correct: 1,
      passScore: 0,
      passed: null,
      frqTotal: 0,
      answered: 1,
      frqAnswered: 0,
      usedSeconds: 30,
      allowed: 600,
      confidence: null,
      sections: [],
    };
  });
  assert.ok(tag(review.dom, "h2").some((own) => own.meta.text === "Test finished"), "the review screen leads with h2");
});

test("timed test: every navigator button names its question and its state", async () => {
  const items = [mcqItem({ sel: "A" }), mcqItem({ flagged: true }), mcqItem()];
  const { dom } = await timed(items);
  const nav = withClass(dom, "qt-tnav-btn");
  assert.equal(nav.length, 3);
  for (const [index, button] of nav.entries()) {
    assert.equal(attrs(button)["aria-label"], `Question ${index + 1}`, "the name is the question, not a bare number");
  }
  assert.equal(attrs(nav[0])["aria-current"], "true");
  assert.equal(attrs(nav[1])["aria-current"], "false");
  const described = (index) => dom.all.find((own) => attrs(own).id === attrs(nav[index])["aria-describedby"]);
  assert.equal(described(0).meta.text, "Answered", "the answered state is spoken beside the name");
  assert.equal(described(1).meta.text, "Not answered, marked for review");
  assert.equal(described(2).meta.text, "Not answered");
});

test("timed test: a section that starts on its own is announced through one status node", async () => {
  const now = Date.now();
  const items = [mcqItem(), mcqItem(), mcqItem(), mcqItem()];
  const { dom, view: v } = await timed(items, [
    { name: "Section A", start: 0, end: 2, count: 2, endAt: now + 60 * 1000 },
    { name: "Section B", start: 2, end: 4, count: 2, endAt: now + 120 * 1000 },
  ]);
  /* The time warnings have their own status node; this pin is about the
     section announcement, which must still be a single node across paints. */
  const status = () =>
    withClass(dom, "qt-sr-only").filter((own) => attrs(own).role === "status" && !(own.classes && own.classes.has("qt-timer-status")));
  assert.equal(status().length, 1, "one status node carries the section change");
  assert.equal(withClass(dom, "qt-timer-status").length, 1, "the time warnings have a second, separate status node");
  assert.equal(attrs(status()[0])["aria-live"], "polite");
  const node = status()[0];
  v.advanceSection(true);
  assert.equal(status().length, 1);
  assert.equal(status()[0], node, "the repaint moves the node instead of adding another");
  assert.equal(status()[0].meta.text, "Section 2 of 2: Section B.");
});

test("timed test: the running clock is explicitly not a live region", async () => {
  const { dom } = await timed([mcqItem()]);
  const clock = withClass(dom, "qt-timer")[0];
  assert.ok(clock, "the clock is drawn");
  assert.equal(attrs(clock)["aria-live"], "off", "a 500 ms rewrite must not be announced");
});

test("timed test setup: the fields are grouped, and a disabled Remove explains itself", async () => {
  const setup = await view("setup");
  const groups = setup.dom.all.filter((own) => attrs(own).role === "group").map((own) => attrs(own)["aria-label"]);
  for (const name of ["Sections", "Test options", "Question range", "Written responses"]) {
    assert.ok(groups.includes(name), `the ${name} fields sit in a named group`);
  }
  const hint = setup.dom.all.filter((own) => own.classes && own.classes.has("qt-section-remove-hint"));
  assert.equal(hint.length, 1);
  assert.match(hint[0].meta.text, /at least one section, so Remove is unavailable/, "the disabled control says why");
  const remove = tag(setup.dom, "button").find((own) => own.meta.text === "Remove");
  assert.ok(remove, "a single section still offers Remove");
  assert.equal(remove.disabled, true);
  assert.equal(attrs(remove).title, "A test needs at least one section");
});
