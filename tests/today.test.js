"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();

const NOTES = [
  { path: "Questions/due.md", fm: { attempts: 3, next_review: "2020-01-01", answer: "B" } },
  { path: "Questions/new.md", fm: { answer: "C" } },
  { path: "Questions/later.md", fm: { attempts: 2, next_review: "2099-01-01", answer: "A" } },
];

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
}

async function setup() {
  const app = makeApp(NOTES);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.calls = [];
  plugin.startQuickPractice = async (opts) => plugin.calls.push(opts);
  plugin.activateQuickPractice = async () => {};
  plugin.activateView = async () => {};
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  return { app, plugin, dom, view };
}

test("today: the 60-second refresh updates counts without rebuilding the DOM", async () => {
  const { plugin, dom, view } = await setup();
  view.render();
  const root = dom.root.__own.children[0];
  const count = view.countEl;
  assert.equal(count.__own.meta.text, "1 due · 1 new · 3 questions");
  let renders = 0;
  const original = view.render;
  view.render = () => {
    renders += 1;
    return original.call(view);
  };
  plugin.getQuestions = () => [
    { file: { path: "Questions/one.md" }, fm: { attempts: 1, next_review: "2020-01-01" } },
    { file: { path: "Questions/two.md" }, fm: { attempts: 1, next_review: "2020-01-02" } },
  ];
  view.refreshLive(new Date());
  assert.equal(renders, 0, "the tick does not call render");
  assert.equal(dom.root.__own.children[0], root, "the mounted root is the same element");
  assert.equal(count.__own.meta.text, "2 due · 0 new · 2 questions");
});

test("today: shows due/new counts and starts a five-minute session with due questions", async () => {
  const { plugin, dom, view } = await setup();
  view.render();

  assert.ok(dom.texts().includes("Today"));
  assert.ok(dom.texts().includes("1 due · 1 new · 3 questions"));
  await dom.click("Start 5 minutes");

  const call = plugin.calls.at(-1);
  assert.equal(call.minutes, 5);
  assert.equal(call.mode, "due");
  assert.equal(call.pool.length, 1);
  assert.equal(call.pool[0].file.path, "Questions/due.md");
});

test("today: shows the selected mastery window and starts its band", async () => {
  const app = makeApp([
    { path: "Questions/recent.md", fm: { course: "Alpha", attempts: 1, correct_count: 1, history: [`${daysAgo(1)}|correct|10|A|1|`] } },
    { path: "Questions/old.md", fm: { course: "Alpha", attempts: 1, correct_count: 0, history: [`${daysAgo(13)}|incorrect|10|A|1|`] } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.masteryScope = "Alpha";
  plugin.settings.masteryDays = 7;
  const started = [];
  plugin.practiceQuestionPool = async (pool, label) => started.push({ paths: pool.map((q) => q.file.path), label });
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(dom.texts().includes("Question mastery · Last 7 days"));
  assert.ok(dom.texts().some((text) => /Band counts include hidden/.test(text)), "the band/practice difference is stated in Today");
  assert.ok(dom.texts().some((text) => /1 of 2 questions in Alpha tried in the last 7 days/.test(text)));
  assert.ok(dom.texts().includes("+1 mastered vs the previous 7 days."));
  const button = dom.all.find((el) => el.meta && el.meta.attrs && /^Practice 1 mastered question in Alpha from the last 7 days$/.test(String(el.meta.attrs["aria-label"] || "")));
  assert.ok(button, "the mastery band has a practice button");
  await button.handlers.find((h) => h.ev === "click").fn({});
  assert.deepEqual(started, [{ paths: ["Questions/recent.md"], label: "Mastered · Alpha · last 7 days" }]);

  await dom.click("Last 30 days");
  assert.equal(plugin.settings.masteryDays, 30);
  assert.equal(plugin.saved.masteryDays, 30);
  assert.ok(dom.texts().some((text) => /2 of 2 questions in Alpha tried in the last 30 days/.test(text)));
  assert.ok(dom.texts().includes("No earlier attempts in the previous 30 days to compare."));
});

test("today: hidden questions are not counted as due, new or available", async () => {
  const app = makeApp([{ path: "Questions/hidden.md", fm: { answer: "C", study_status: "excluded" } }]);
  const plugin = new QT(app);
  await plugin.onload();
  let opened = 0;
  plugin.openStudyStatusManager = () => opened++;
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(dom.texts().includes("0 due · 0 new · 0 questions · 1 hidden"));
  assert.ok(dom.texts().includes("All questions are hidden"));
  await dom.click("Manage hidden items");
  assert.equal(opened, 1);
});

test("today: falls back to all questions when none are due", async () => {
  const app = makeApp([{ path: "Questions/new.md", fm: { answer: "C" } }]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.calls = [];
  plugin.startQuickPractice = async (opts) => plugin.calls.push(opts);
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(dom.texts().includes("0 due · 1 new · 1 question"));
  await dom.click("Start 5 minutes");
  assert.equal(plugin.calls.at(-1).mode, "smart");
  assert.equal(plugin.calls.at(-1).pool.length, 1);
});

test("today: shows the next class and exam from an enabled calendar", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.calendar.enabled = true;
  const now = new Date();
  const classStart = new Date(now.getTime() + 60 * 60 * 1000);
  const classEnd = new Date(classStart.getTime() + 60 * 60 * 1000);
  const examStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 9, 0);
  const examEnd = new Date(examStart.getTime() + 2 * 60 * 60 * 1000);
  plugin.calendarEvents = () => [
    { uid: "class", summary: "Linear Algebra", description: "Room 204", allDay: false, dtstart: classStart, dtend: classEnd, dateKey: dayKey(classStart) },
    { uid: "exam", summary: "Calculus Final Exam", allDay: false, dtstart: examStart, dtend: examEnd, dateKey: dayKey(examStart) },
  ];
  view.render();

  const texts = dom.texts();
  assert.ok(texts.includes("Next up"));
  assert.ok(texts.includes("Next class"));
  assert.ok(texts.includes("Linear Algebra"));
  assert.ok(texts.includes("Next exam"));
  assert.ok(texts.some((t) => /Final Exam/.test(t)));
});

test("today: the next-exam card uses the merged exam list", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.calendar.enabled = true;
  plugin.calendarEvents = () => [];
  plugin.getExams = () => [{ id: "manual", uid: "manual-1", title: "Manual Final", date: "2099-12-31", course: "MATH 101", source: "manual" }];
  view.render();

  assert.ok(dom.texts().includes("Next exam"));
  assert.ok(dom.texts().includes("Manual Final"));
});

test("today: shows one due list when questions and cards are both due", async () => {
  const app = makeApp([
    ...NOTES,
    {
      path: "Cards/Biology/cell.md",
      noFm: true,
      fm: { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" },
      text: "## Front\nWhat is a cell?\n\n## Back\nThe basic unit of life.",
    },
  ]);
  app.files[3].fm = { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" };
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.cards.enabled = true;
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(dom.texts().includes("Due across modules"));
  assert.ok(dom.texts().some((text) => /2 questions · 1 flashcard due or new/.test(text)));
  assert.ok(dom.texts().includes("cell"));
  assert.ok(dom.texts().includes("Open due queue"));
});

test("today: questions-only due offers one-click practice without the modal", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.cards.enabled = true;
  view.render();
  assert.ok(dom.texts().includes("Due across modules"));
  const practice = dom.all.find((o) => o.meta.tag === "button" && o.meta.text === "Practice 2 questions");
  assert.ok(practice, "a direct practice button names the due count");
  assert.ok(practice.classes.has("qt-primary"), "the only action is primary");
  assert.equal(dom.all.filter((o) => o.meta.tag === "button" && o.meta.text === "Start mixed review").length, 0);
  for (const handler of practice.handlers.filter((h) => h.ev === "click")) await handler.fn({});
  assert.equal(plugin.calls.length, 1, "one click starts practice");
  assert.equal(plugin.calls[0].mode, "smart");
  assert.equal(plugin.calls[0].pool.length, 2);
});

test("today: cards-only due offers one-click review without the modal", async () => {
  const app = makeApp([
    { path: "Questions/later.md", fm: { attempts: 2, next_review: "2099-01-01", answer: "A" } },
    {
      path: "Cards/Biology/cell.md",
      noFm: true,
      fm: { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" },
      text: "## Front\nWhat is a cell?\n\n## Back\nThe basic unit of life.",
    },
  ]);
  app.files[1].fm = { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" };
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.cards.enabled = true;
  plugin.calls = [];
  plugin.reviewCards = async (pool) => plugin.calls.push(pool);
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();
  assert.ok(dom.texts().includes("Due across modules"));
  const review = dom.all.find((o) => o.meta.tag === "button" && o.meta.text === "Review 1 card");
  assert.ok(review, "a direct review button names the due count");
  for (const handler of review.handlers.filter((h) => h.ev === "click")) await handler.fn({});
  assert.equal(plugin.calls.length, 1, "one click starts the review");
  assert.equal(plugin.calls[0].length, 1);
  assert.ok(dom.texts().includes("Open due queue"), "the full queue stays one click away");
});

test("today: pending typed answers are visible and can be retried", async () => {
  const app = makeApp([
    ...NOTES,
    {
      path: "Cards/Biology/cell.md",
      noFm: true,
      fm: { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" },
      text: "## Front\nPowerhouse of the cell\n\n## Back\nmitochondria",
    },
  ]);
  app.files[3].fm = { card_id: "cell", item_type: "card", deck: "Biology", attempts: 1, next_review: "2020-01-02" };
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.cards.enabled = true;
  const card = plugin.getCards().find((c) => c.file.path === "Cards/Biology/cell.md");
  card.body = { front: "Powerhouse of the cell", back: "mitochondria" };
  plugin.queueCardGrade(card, "powerhouse", "standard");
  let flushed = 0;
  let reviewed = "";
  plugin.flushPendingCardGrades = async () => {
    flushed++;
    return { graded: 1, remaining: 0, disabled: false };
  };
  plugin.reviewCard = async (c) => (reviewed = c.file.path);

  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(dom.texts().includes("Pending AI grade"));
  assert.ok(dom.texts().includes("Powerhouse of the cell"));
  assert.ok(dom.texts().includes("Grade pending"));
  await dom.click("Review");
  assert.equal(reviewed, "Cards/Biology/cell.md");
  await dom.click("Grade pending");
  assert.equal(flushed, 1);
});

test("today: shows a review task and the nearest assignment deadline", async () => {
  const today = dayKey(new Date());
  const app = makeApp([
    ...NOTES,
    {
      path: "Assignments/essay.md",
      fm: { assignment: true, assignment_id: "essay", title: "Essay draft", course: "Biology", type: "essay", due: today, status: "todo" },
      text: "---\nassignment: true\nassignment_id: essay\n---\n\n- [ ] Essay draft 📅 " + today + "\n",
    },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  let opened = 0;
  plugin.activateAssignments = async () => opened++;
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  const texts = dom.texts();
  assert.ok(texts.includes("Tasks"));
  assert.ok(texts.includes("Review 1 due item"));
  assert.ok(texts.includes("Essay draft"));
  await dom.click("Open Assignments");
  assert.equal(opened, 1);
});

test("today: explains when the MCQ module is off", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.mcqEnabled = false;
  view.render();
  assert.ok(dom.texts().some((t) => /MCQ Tracker is off/.test(t)));
});

test("today: groups sections into a responsive dashboard grid", async () => {
  const { dom, view } = await setup();
  view.render();
  assert.ok(dom.all.some((el) => el.meta && el.meta.cls === "qt-today-header"));
  assert.ok(dom.all.some((el) => el.meta && el.meta.cls === "qt-today-grid"));
  assert.ok(dom.all.some((el) => el.meta && el.meta.cls === "qt-today-panel qt-today-panel-wide"));
  assert.ok(dom.all.some((el) => el.meta && el.meta.cls === "qt-today-panel"));
});

test("today: desktop CSS fills the pane and uses container-query breakpoints", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  const viewSource = fs.readFileSync(path.join(__dirname, "..", "src", "today-view.js"), "utf8");
  assert.ok(viewSource.includes('addClass("qt-root-today")'), "the Today root carries the container-query class");
  const rule = (css.match(/\.qt-today \{[^}]*\}/) || [])[0] || "";
  assert.match(rule, /max-width:\s*none/);
  assert.match(rule, /width:\s*100%/);
  assert.match(rule, /min-height:\s*100%/);
  assert.match(rule, /margin:\s*0;/);

  const override = (css.match(/\.qt-wrap\.qt-today \{[^}]*\}/) || [])[0] || "";
  assert.match(override, /max-width:\s*none/);
  assert.match(override, /margin:\s*0;/);
  assert.match(override, /width:\s*100%/);
  assert.ok(css.indexOf(".qt-wrap.qt-today {") > css.indexOf(".qt-wrap {"), "the Today override follows the shared wrapper");

  assert.match(css, /\.qt-today-panel > \.qt-today-card \{\s*flex:/);

  const root = (css.match(/\.qt-root\.qt-root-today \{[^}]*\}/) || [])[0] || "";
  assert.match(root, /container-name:\s*qt-today/);
  assert.match(root, /container-type:\s*inline-size/);
  assert.match(root, /max-width:\s*none/);
  assert.match(root, /width:\s*100%/);
  assert.match(root, /margin:\s*0;/);
  assert.match(root, /padding:\s*0;/);

  const grid = (css.match(/\.qt-today-grid \{[^}]*\}/) || [])[0] || "";
  assert.match(grid, /align-items:\s*stretch/);
  assert.match(grid, /grid-auto-rows:/);

  const blocks = [
    [700, 6],
    [1050, 4],
    [1400, 3],
  ];
  for (const [width, span] of blocks) {
    const start = css.indexOf(`@container qt-today (min-width: ${width}px)`);
    assert.ok(start > 0, `a ${width}px container breakpoint exists`);
    const block = css.slice(start, start + 400);
    assert.match(block, new RegExp(`grid-column:\\s*span ${span};`));
  }

  const single = css.indexOf("@container qt-today (max-width: 699.98px)");
  assert.ok(single > 0, "the single-column container breakpoint exists");
  assert.match(css.slice(single, single + 400), /grid-template-columns:\s*minmax\(0, 1fr\)/);

  const todayRules = [...css.matchAll(/\.qt-today(?:\.[\w-]+)?\s*\{[^}]*\}/g)].map((match) => match[0]);
  assert.ok(todayRules.length > 0);
  for (const todayRule of todayRules) {
    assert.doesNotMatch(todayRule, /max-width:\s*(?!none)\d/);
    assert.doesNotMatch(todayRule, /margin:\s*(0\s+)?auto/);
  }

  assert.ok(css.includes("@media (min-width: 1600px)"), "the window media query stays as a fallback");
});


test("today: a registry-only mastery subject keeps its picker and empty state", async () => {
  const app = makeApp([{ path: "Questions/unfiled.md", fm: { attempts: 1, correct_count: 1 } }]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.calendar.courses = [
    { id: "bio", name: "Biology", code: "BIO 101", folder: "Courses/Bio", aliases: [] },
  ];
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();
  const picker = dom.all.find((el) => el.meta && el.meta.tag === "select" && el.handlers.some((h) => h.ev === "change"));
  assert.ok(picker, "Today offers the registry subject");
  picker.value = "Biology";
  await picker.handlers.find((h) => h.ev === "change").fn({});
  assert.equal(plugin.settings.masteryScope, "Biology");
  assert.ok(dom.texts().some((text) => /No questions in Biology yet\./.test(text)));
  assert.ok(dom.all.some((el) => el.meta && el.meta.tag === "select" && el.handlers.some((h) => h.ev === "change")), "the picker stays after selecting an empty registry subject");
});

test("today: an empty vault shows the 3-step starter checklist with inline buttons", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const calls = [];
  plugin.openPdfImport = async () => calls.push("import");
  plugin.openQuizGenerator = async () => calls.push("generate");
  plugin.activateCards = async () => calls.push("cards");
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  const texts = dom.texts();
  assert.ok(texts.includes("Get started in 3 steps"));
  assert.ok(texts.some((t) => /1\. Pick a PDF/.test(t)));
  assert.ok(texts.some((t) => /2\. Generate questions/.test(t)));
  assert.ok(texts.some((t) => /3\. Review 5 flashcards/.test(t)));
  assert.ok(texts.includes("0 of 5 reviewed"));

  await dom.click("Import a file");
  await dom.click("Generate questions");
  await dom.click("Open flashcards");
  assert.deepEqual(calls, ["import", "generate", "cards"]);
});

test("today: the starter checklist disappears once questions exist", async () => {
  const app = makeApp([{ path: "Questions/q1.md", fm: { answer: "B" } }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  assert.ok(!dom.texts().includes("Get started in 3 steps"));
  assert.ok(dom.texts().includes("Start 5 minutes"));
});

test("today: the starter checklist ticks off finished steps and counts reviewed flashcards", async () => {
  const app = makeApp([]);
  for (let i = 0; i < 6; i++) {
    app.files.push({
      path: `Cards/Bio/c${i}.md`,
      fm: { card_id: `c${i}`, item_type: "card", deck: "Bio", attempts: i < 2 ? 1 : 0, next_review: "2020-01-01" },
      text: `## Front\nQ${i}\n\n## Back\nA${i}`,
    });
  }
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();

  const texts = dom.texts();
  assert.ok(texts.includes("Get started in 3 steps"));
  assert.ok(texts.some((t) => /✓ 1\. Pick a PDF/.test(t)));
  assert.ok(!texts.some((t) => /✓ 2\. Generate questions/.test(t)));
  assert.ok(texts.includes("2 of 5 reviewed"));
  assert.ok(!texts.some((t) => /✓ 3\. Review 5 flashcards/.test(t)));
});

test("today: each due row opens its note in one click", async () => {
  const app = makeApp([
    { path: "Questions/due.md", fm: { attempts: 3, next_review: "2020-01-01", answer: "B" } },
    { path: "Questions/new.md", fm: { answer: "C" } },
    { path: "Questions/later.md", fm: { attempts: 2, next_review: "2099-01-01", answer: "A" } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.cards.enabled = true;
  const dom = makeDom();
  const view = new T.TodayView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.render();
  const rows = dom.all.filter((o) => o.meta.tag === "button" && o.classes && o.classes.has("qt-due-row"));
  assert.ok(rows.length >= 2, `due rows are buttons, found ${rows.length}`);
  for (const row of rows) {
    const attrs = row.meta.attrs || row.meta.attr || {};
    assert.ok(attrs["aria-label"] && attrs["aria-label"].startsWith("Open "), "each row names the note it opens");
  }
  const first = rows[0];
  for (const handler of first.handlers.filter((h) => h.ev === "click")) await handler.fn({});
  assert.ok(app.opened.includes("Questions/due.md"), `the row opens its note: ${app.opened.join(", ")}`);
});

function liveByClass(root, cls) {
  for (const child of root.children || []) {
    if (child.classes && child.classes.has(cls)) return child;
    const hit = liveByClass(child, cls);
    if (hit) return hit;
  }
  return null;
}

test("today: a repaint hands focus and the scroll offset back", async () => {
  const { dom, view } = await setup();
  view.render();
  const focusin = dom.root.handlers.find((entry) => entry.ev === "focusin");
  assert.ok(focusin, "the pane watches for focus changes");
  const start = liveByClass(view.contentEl, "qt-today-start");
  assert.ok(start, "the Start button is drawn");
  focusin.fn({ target: start });
  const wrap = view.contentEl.children[0];
  wrap.scrollTop = 180;
  view.render();
  const rebuilt = liveByClass(view.contentEl, "qt-today-start");
  assert.notEqual(rebuilt, start, "the repaint drew a new button");
  assert.equal(rebuilt.focused, true, "the rebuilt button keeps the keyboard");
  assert.equal(view.contentEl.children[0].scrollTop, 180, "the reader stays where they were");
});

test("today: a day rollover patches the date and the grid without rebuilding the frame", async () => {
  const { dom, view } = await setup();
  view.render();
  const hero = liveByClass(view.contentEl, "qt-today-start");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  view.refreshLive(tomorrow);
  const after = liveByClass(view.contentEl, "qt-today-start");
  assert.equal(after.__own, hero.__own, "the frame's nodes survive midnight");
  assert.equal(
    view.dateEl.meta.text,
    tomorrow.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }),
    "the date is patched in place"
  );
  assert.equal(view.liveDay, dayKey(tomorrow));
  assert.ok(dom.texts().length, "the grid is still drawn");
});

test("today: a class appearing on the tick redraws only the Next up card", async () => {
  const { plugin, dom, view } = await setup();
  plugin.settings.calendar.enabled = true;
  plugin.calendarEvents = () => [];
  view.render();
  const hero = liveByClass(view.contentEl, "qt-today-start");
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  plugin.calendarEvents = () => [
    { uid: "class", summary: "Linear Algebra", description: "Room 204", allDay: false, dtstart: start, dtend: end, dateKey: dayKey(start) },
  ];
  view.refreshLive(now);
  assert.equal(liveByClass(view.contentEl, "qt-today-start").__own, hero.__own, "the frame is not repainted");
  assert.ok(dom.texts().includes("Next class"), "the Next up card appears");
  assert.ok(dom.texts().includes("Linear Algebra"));
  assert.ok(view.nextClassWhenEl, "the new card is tracked for the next tick");
});

test("today: the heading leads its header and the count announces changes", async () => {
  const { dom, view } = await setup();
  view.render();
  const dateRec = view.dateEl.__own;
  const children = (dateRec.parent.children || []).map((child) => child.__own || child);
  const heading = children.findIndex((child) => child.meta.tag === "h2");
  const date = children.indexOf(dateRec);
  assert.ok(heading >= 0, "the pane has its h2");
  assert.ok(heading < date, `the heading comes before the date in the DOM: ${children.map((c) => c.meta.tag).join(",")}`);
  assert.equal(view.countEl.__own.meta.attrs.role, "status", "the count is a live region");
  assert.equal(view.countEl.__own.meta.attrs["aria-live"], "polite");
});

test("today: the mastery filter is named by its visible label", async () => {
  const { dom, plugin, view } = await setup();
  plugin.settings.calendar = plugin.settings.calendar || {};
  plugin.settings.calendar.courses = ["Cell Biology"];
  plugin.getQuestions = () => [{ file: { path: "Questions/bio.md" }, fm: { attempts: 1, course: "Cell Biology" } }];
  view.render();
  const select = dom.all.find((el) => el.classes && el.classes.has("qt-select") && el.meta.attrs && el.meta.attrs.id);
  assert.ok(select, "the mastery filter is drawn");
  const label = dom.all.find((el) => el.meta.tag === "label" && el.meta.attrs && el.meta.attrs.for === select.meta.attrs.id);
  assert.ok(label, "the visible words are a real label tied to the select");
  assert.equal(label.meta.text, "Show mastery for");
  assert.equal(select.meta.attrs["aria-labelledby"], label.meta.attrs.id, "the select is named by the visible label");
  assert.equal(select.meta.attrs["aria-label"], undefined, "the name comes from the label, not a duplicate");
});

test("today: a grade run reports its outcome inline, not only in a notice", async () => {
  const { plugin, view } = await setup();
  plugin.cardsEnabled = () => true;
  plugin.getCards = () => [{ file: { path: "Cards/a.md" }, fm: {} }];
  plugin.pendingCardGrades = () => [{ path: "Cards/a.md", front: "Front" }];
  plugin.flushPendingCardGrades = async () => ({ graded: 2, remaining: 0 });
  view.render();
  await view.gradePending();
  assert.ok(view.gradeStatusEl, "the pane keeps a status line for the grade run");
  assert.equal(view.gradeStatusEl.__own.meta.text, "Graded 2 pending answers.");
  assert.equal(view.gradeStatusEl.__own.meta.attrs.role, "status");
  assert.equal(view.gradeStatusEl.__own.meta.attrs["aria-live"], "polite");
});

test("today: the focus course field asks for no autofill and keeps its name", async () => {
  const { dom, view } = await setup();
  view.render();
  const input = dom.all.find((el) => el.classes && el.classes.has("qt-focus-course"));
  assert.ok(input, "the focus card draws its course field");
  assert.equal(input.meta.attrs.name, "focus-course");
  assert.equal(input.meta.attrs.autocomplete, "off");
  assert.equal(input.meta.attrs["aria-label"], "Course for this focus session");
});
