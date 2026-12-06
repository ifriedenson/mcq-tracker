"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");
const { T, Plugin: QT } = load();

const day = "2026-10-20T10:00";
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const NOTES = [
  { path: "Questions/sat/Q1.md", fm: { skill: "grammar", domain: "Conventions", difficulty: "hard", attempts: 6, correct_count: 2, time_spent_total: 300, result: "incorrect", last_error_type: "careless", "date attempted": day, history: ["d|incorrect|50|A|1|careless"], answer: "B" } },
  { path: "Questions/sat/sub/Q2.md", fm: { skill: "vocab", domain: "Words", difficulty: "medium", attempts: 4, correct_count: 4, time_spent_total: 120, result: "correct", answer: "C" } },
  { path: "Questions/other/Q3.md", fm: { skill: "grammar", domain: "Conventions", difficulty: "easy", answer: "D" } },
  { path: "Questions/other/Q4.md", fm: { skill: "logic", domain: "Words", difficulty: "easy", answer: "A", result: "incorrect", "date attempted": day } },
];

async function setup() {
  const app = makeApp(NOTES);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.calls = [];
  plugin.practiceWith = async (f, m) => plugin.calls.push([f, m]);
  plugin.activateView = async () => ({});
  plugin.activateInsights = async () => {};
  plugin.activateTest = async () => {};
  const dom = makeDom();
  return { app, plugin, dom };
}
function makeView(Cls, plugin, app, dom) {
  const v = new Cls({ app }, plugin);
  v.app = app;
  v.contentEl = dom.root;
  return v;
}

test("practice result: shows the source and lets a miss reread the exact page", async () => {
  const { app, plugin, dom } = await setup();
  const file = app.files.find((f) => f.path === "Questions/sat/Q1.md");
  file.fm.source_pdf = "Papers/Exam.pdf";
  file.fm.source_page = 4;
  let opened = null;
  plugin.openSource = async (fm, path) => {
    opened = { fm, path };
    return true;
  };
  const v = makeView(T.PracticeView, plugin, app, dom);
  v.state = "result";
  v.result = {
    file,
    correct: false,
    chosen: "A",
    key: "B",
    mode: "mcq",
    seconds: 12,
    summary: { streak: 0, correctCount: 2, attempts: 6, nextReview: "tomorrow" },
    errorType: "",
    flagged: false,
    sections: T.parseSections(file.text),
    fm: file.fm,
    conf: 1,
  };
  v.render();
  assert.ok(dom.texts().includes("Source"));
  assert.ok(dom.texts().some((text) => /Exam\.pdf · page 4/.test(text)));
  await dom.click("Reread this");
  assert.equal(opened.path, "Questions/sat/Q1.md");
  assert.equal(opened.fm.source_page, 4);
});

test("practice view: shows and clears the practice-this-note-only banner", async () => {
  const { app, plugin, dom } = await setup();
  plugin.settings.practicePath = "Questions/sat/Q1.md";
  const v = makeView(T.PracticeView, plugin, app, dom);
  v.render();
  assert.ok(dom.texts().includes("Practising only Q1"));
  await dom.click("Practice all notes");
  assert.equal(plugin.settings.practicePath, "");
});

test("weak spots: shows the weakest skill and starts practising it", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "weak";
  v.render();
  assert.ok(dom.texts().includes("Practice my weakest skill: grammar"));
  await dom.click("Practice my weakest skill: grammar");
  assert.deepEqual(plugin.calls.at(-1), [{ skill: ["grammar"] }, "smart"]);
  for (const field of ["Domain", "Difficulty", "Folder", "Skill"]) {
    await dom.click(field);
    v.render();
  }
  await dom.click("Practice");
  assert.equal(plugin.calls.at(-1)[1], "smart");
});

test("error log: groups misses and starts practising a group", async () => {
  const { app, plugin, dom } = await setup();
  plugin.exportReviewSheet = async () => plugin.calls.push("review-sheet");
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "errors";
  v.render();
  assert.ok(dom.texts().includes("careless"));
  assert.ok(dom.texts().includes("No reason picked"));
  await dom.click("Export due review sheet");
  assert.equal(plugin.calls.at(-1), "review-sheet");
  await dom.click("Practice these (1)");
  assert.deepEqual(plugin.calls.at(-1), [{ last_error_type: ["careless"] }, "missed"]);
  await dom.click("Practice all missed");
  assert.deepEqual(plugin.calls.at(-1), [{}, "missed"]);
});

test("insights overview: shows the study heatmap, course time and weak skills", async () => {
  const { app, plugin, dom } = await setup();
  plugin.settings.studyLog = {
    sessions: [
      { date: "2026-10-27", minutes: 40, course: "sat" },
      { date: "2026-10-28", minutes: 25, course: "sat" },
    ],
    dailyGoalMinutes: 60,
  };
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "overview";
  v.render();
  const texts = dom.texts();
  assert.ok(texts.includes("Overview"));
  assert.ok(texts.includes("At a glance"));
  assert.ok(texts.includes("Study activity"));
  const activity = dom.all.find((el) => el.classes && el.classes.has("qt-dash-activity"));
  assert.ok(activity, "activity tiles sit in their own named grid");
  assert.equal(activity.children.length, 7, "every overview activity tile is kept");
  assert.ok(texts.includes("Study heatmap"));
  assert.ok(texts.includes("Study time by course"));
  assert.ok(texts.includes("Confidence calibration"));
  assert.ok(texts.includes("Retention trend"));
  assert.ok(texts.includes("Weak spots"));
  assert.ok(texts.includes("Study today"));
  assert.ok(texts.some((t) => /65 logged minutes/.test(t)));
  assert.ok(texts.some((t) => /sat/.test(t)));
  await dom.click("Domain");
  assert.ok(dom.texts().includes("Domain breakdown"));
  await dom.click("Weak spots");
  assert.equal(v.tab, "weak");
});

test("insights opens on Overview with grades, course health, FSRS depth, due load and readiness together", async () => {
  const { app, plugin, dom } = await setup();
  plugin.studyPlan = () => ({ course: "Biology", daysLeft: 3, readiness: 55, due: 1, fresh: 0, cardsDue: 0, topics: null });
  plugin.studyWorkspaceSettings = () => ({
    subjectManager: { subjects: [{ name: "Biology" }], absences: [] },
    courseHub: { grades: [{ course: "Biology", score: 90, weight: 1, date: "2026-10-01", createdAt: 1 }] },
    lerntracker: { plans: [] },
    studyTasks: { tasks: [] },
    courseHealth: { enabled: true, attendanceThreshold: 75, examWindowDays: 14, minSessions: 3 },
  });
  plugin.studyToolsSettings = () => ({ lectureLog: { lectures: [] } });
  const v = makeView(T.InsightsView, plugin, app, dom);
  assert.equal(v.tab, "overview", "Insights opens on Overview");
  v.render();
  const texts = dom.texts();
  for (const label of ["At a glance", "Grades", "Course health", "FSRS depth", "Due load", "Readiness"]) {
    assert.ok(texts.includes(label), `${label} is part of the combined dashboard`);
  }
  assert.ok(texts.includes("0/1"), "course health shows good/total");
  assert.ok(texts.includes("1 to watch · 0 at risk"));
  assert.ok(texts.includes("Biology · 3 days away"), "readiness names the exam course and countdown");
  assert.ok(texts.includes("55%"), "readiness shows its percentage");
  assert.ok(texts.includes("Courses to watch"));
  assert.ok(texts.some((text) => /No lectures or absences logged for this course/.test(text)));
  assert.ok(texts.includes("Next exam"), "the existing next-exam section is still below");
});

test("insights overview: missing readiness never renders a null percentage", async () => {
  const { app, plugin, dom } = await setup();
  plugin.studyPlan = () => ({ course: "Biology", daysLeft: 3, readiness: null, due: 1, fresh: 0, cardsDue: 0, topics: null });
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.render();
  const texts = dom.texts();
  assert.ok(texts.includes("Readiness"));
  assert.ok(!texts.some((t) => /null%/.test(t)), "an unknown readiness is a dash, not null%");
  assert.ok(texts.includes("—"), "the missing readiness uses the shared placeholder");
});

test("insights overview: first run is onboarding, not a wall of zero tiles", async () => {
  const app = makeApp([{ path: "Q/a.md", fm: {} }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.render();
  const texts = dom.texts();
  assert.equal(v.tab, "overview");
  assert.ok(texts.includes("Your study snapshot"));
  assert.ok(texts.includes("A few minutes of practice fills this in"));
  assert.ok(texts.includes("Practice a question"));
  assert.ok(!texts.includes("At a glance"), "the zero dashboard waits for real activity");
  assert.ok(!texts.includes("FSRS depth"));
  assert.equal(dom.all.filter((el) => el.classes && el.classes.has("qt-dash-empty")).length, 1);
});

test("insights progress: shows the goal, weekly momentum, mastery and next steps", async () => {
  const { app, plugin, dom } = await setup();
  plugin.settings.studyLog = {
    sessions: [{ date: "2026-10-27", minutes: 30, course: "sat" }],
    dailyGoalMinutes: 60,
  };
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.render();
  await dom.click("Progress");
  assert.equal(v.tab, "progress");
  const texts = dom.texts();
  assert.ok(texts.includes("Today's study goal"));
  assert.ok(texts.includes("This week"));
  assert.ok(texts.includes("Question mastery"));
  assert.ok(texts.includes("Course progress"));
  assert.ok(texts.includes("Next up"));
  assert.ok(texts.some((t) => /60 min to go|Goal reached/.test(t)));
  assert.ok(texts.some((t) => /Questions|4 ·|sat/.test(t)) || texts.includes("sat"));
});

test("insights progress: mastery scopes to a course and a band starts practice", async () => {
  const app = makeApp([
    { path: "Q/a.md", fm: { course: "Alpha", attempts: 2, correct_count: 0 } },
    { path: "Q/b.md", fm: { course: "Alpha", attempts: 2, correct_count: 2 } },
    { path: "Q/c.md", fm: { course: "Beta", attempts: 1, correct_count: 0 } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  const started = [];
  plugin.practiceQuestionPool = async (pool, label) => started.push({ paths: pool.map((q) => q.file.path), label });
  const dom = makeDom();
  const v = new T.InsightsView({ app }, plugin);
  v.app = app;
  v.contentEl = dom.root;
  v.tab = "progress";
  v.masteryScope = "Alpha";
  v.render();
  assert.ok(dom.texts().some((text) => /2 of 2 questions in Alpha tried/.test(text)));
  assert.ok(dom.texts().some((text) => /Band counts include hidden/.test(text)), "the band/practice difference is stated in Progress");
  assert.ok(dom.all.some((el) => el.meta && el.meta.tag === "option" && el.meta.text === "Beta"));
  const button = dom.all.find((el) => el.meta && el.meta.attrs && /Practice 1 needs work question in Alpha/.test(String(el.meta.attrs["aria-label"] || "")));
  assert.ok(button, "the needs-work band has a practice button");
  await button.handlers.find((h) => h.ev === "click").fn({});
  assert.deepEqual(started, [{ paths: ["Q/a.md"], label: "Needs work · Alpha · all time" }]);
  const picker = dom.all.find((el) => el.meta && el.meta.tag === "select" && el.handlers.some((h) => h.ev === "change"));
  picker.value = "Beta";
  await picker.handlers.find((h) => h.ev === "change").fn({});
  assert.equal(v.masteryScope, "Beta");
  assert.equal(plugin.settings.masteryScope, "Beta");
  assert.equal(plugin.saved.masteryScope, "Beta");
  assert.ok(dom.texts().some((text) => /1 of 1 question in Beta tried/.test(text)));
  const dom2 = makeDom();
  const v2 = new T.InsightsView({ app }, plugin);
  v2.app = app;
  v2.contentEl = dom2.root;
  v2.tab = "progress";
  v2.render();
  assert.equal(v2.masteryScope, "Beta");
  assert.ok(dom2.texts().some((text) => /1 of 1 question in Beta tried/.test(text)));
});

test("insights progress: a 30-day mastery window filters the bands and their practice pool", async () => {
  const app = makeApp([
    { path: "Q/recent.md", fm: { course: "Alpha", attempts: 1, correct_count: 1, history: [`${daysAgo(1)}T10:00:00|correct|10|A|1|`] } },
    { path: "Q/old.md", fm: { course: "Alpha", attempts: 1, correct_count: 0, history: [`${daysAgo(40)}T10:00:00|incorrect|10|A|1|`] } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  const started = [];
  plugin.practiceQuestionPool = async (pool, label) => started.push({ paths: pool.map((q) => q.file.path), label });
  const dom = makeDom();
  const v = new T.InsightsView({ app }, plugin);
  v.app = app;
  v.contentEl = dom.root;
  v.tab = "progress";
  v.masteryScope = "Alpha";
  v.render();
  assert.equal(v.masteryDays, 0);
  assert.ok(dom.texts().some((text) => /2 of 2 questions in Alpha tried\./.test(text)));
  assert.ok(dom.texts().includes("No earlier attempts in the previous 7 days to compare."));
  await dom.click("Last 30 days");
  assert.equal(v.masteryDays, 30);
  assert.equal(plugin.settings.masteryDays, 30);
  assert.equal(plugin.saved.masteryDays, 30);
  assert.ok(dom.texts().some((text) => /1 of 2 questions in Alpha tried in the last 30 days/.test(text)));
  assert.ok(dom.texts().includes("+1 mastered vs the previous 30 days."));
  const button = dom.all.find((el) => el.meta && el.meta.attrs && /^Practice 1 mastered question in Alpha from the last 30 days$/.test(String(el.meta.attrs["aria-label"] || "")));
  assert.ok(button, "the mastered band practice button uses the 30-day window");
  await button.handlers.find((h) => h.ev === "click").fn({});
  assert.deepEqual(started, [{ paths: ["Q/recent.md"], label: "Mastered · Alpha · last 30 days" }]);
  const dom2 = makeDom();
  const v2 = new T.InsightsView({ app }, plugin);
  v2.app = app;
  v2.contentEl = dom2.root;
  v2.tab = "progress";
  v2.render();
  assert.equal(v2.masteryDays, 30);
  assert.ok(dom2.texts().some((text) => /1 of 2 questions tried in the last 30 days/.test(text)));
});

test("insights progress: the 7-day mastery window persists and filters its practice pool", async () => {
  const app = makeApp([
    { path: "Q/recent.md", fm: { course: "Alpha", attempts: 1, correct_count: 1, history: [`${daysAgo(1)}T10:00:00|correct|10|A|1|`] } },
    { path: "Q/old.md", fm: { course: "Alpha", attempts: 1, correct_count: 1, history: [`${daysAgo(10)}T10:00:00|correct|10|A|1|`] } },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  const started = [];
  plugin.practiceQuestionPool = async (pool, label) => started.push({ paths: pool.map((q) => q.file.path), label });
  const dom = makeDom();
  const v = new T.InsightsView({ app }, plugin);
  v.app = app;
  v.contentEl = dom.root;
  v.tab = "progress";
  v.masteryScope = "Alpha";
  v.render();
  assert.equal(v.masteryDays, 0);
  await dom.click("Last 7 days");
  assert.equal(v.masteryDays, 7);
  assert.equal(plugin.settings.masteryDays, 7);
  assert.equal(plugin.saved.masteryDays, 7);
  assert.ok(dom.texts().some((text) => /1 of 2 questions in Alpha tried in the last 7 days/.test(text)));
  assert.ok(dom.texts().includes("No change in mastered questions vs the previous 7 days."));
  const button = dom.all.find((el) => el.meta && el.meta.attrs && /^Practice 1 mastered question in Alpha from the last 7 days$/.test(String(el.meta.attrs["aria-label"] || "")));
  assert.ok(button, "the mastered band practice button uses the 7-day window");
  await button.handlers.find((h) => h.ev === "click").fn({});
  assert.deepEqual(started, [{ paths: ["Q/recent.md"], label: "Mastered · Alpha · last 7 days" }]);
  const dom2 = makeDom();
  const v2 = new T.InsightsView({ app }, plugin);
  v2.app = app;
  v2.contentEl = dom2.root;
  v2.tab = "progress";
  v2.render();
  assert.equal(v2.masteryDays, 7);
  assert.ok(dom2.texts().some((text) => /1 of 2 questions tried in the last 7 days/.test(text)));
});

test("plugin: a mastery band pool starts an exact quick session", async () => {
  const { plugin } = await setup();
  let session = null;
  plugin.activateView = async () => ({ startQuick: async (...args) => (session = args) });
  const pool = plugin.getQuestions().slice(0, 2);
  await plugin.practiceQuestionPool(pool, "Needs work");
  assert.equal(session[0], "count");
  assert.equal(session[1], 2);
  assert.equal(session[2].pool.length, 2);
  assert.equal(session[2].label, "Needs work");
  assert.equal(await plugin.practiceQuestionPool([], "Nothing"), null);
});

test("weak spots and error log have friendly empty states", async () => {
  const app = makeApp([{ path: "Q/a.md", fm: {} }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "weak";
  v.render();
  assert.ok(dom.texts().some((t) => /none attempted yet/.test(t)));
  v.tab = "errors";
  v.render();
  assert.ok(dom.texts().some((t) => /No missed questions yet/.test(t)));
});

test("timed test: builds a test, scores it, logs only the answered questions, and reviews", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recorded = [];
  plugin.recordAttempt = async (file, a) => plugin.recorded.push([file.basename, a.correct, a.chosen, a.conf]);
  plugin.setErrorType = async (file, type) => plugin.recorded.push(["error", file.basename, type]);
  const v = makeView(T.TestView, plugin, app, dom);
  v.render(); // setup screen
  await v.begin(3, 5, "random");
  assert.equal(v.phase, "test");
  assert.equal(v.items.length, 3);
  assert.equal(v.allowedSeconds, 300);
  v.render();
  v.go(1);
  v.go(2);
  // answer two of the three: first correct, second wrong
  const keyOf = (it) => it.key;
  v.items[0].sel = keyOf(v.items[0]);
  v.items[1].sel = keyOf(v.items[1]) === "A" ? "B" : "A";
  v.items[0].flagged = true;
  let asked = 0;
  plugin.askConfirm = async () => (asked++, true);
  await v.tryFinish();
  assert.equal(asked, 1); // one blank question
  assert.equal(v.phase, "review");
  assert.equal(v.result.total, 3);
  assert.equal(v.result.answered, 2);
  assert.equal(v.result.correct, 1);
  assert.equal(v.result.sections.length, 1);
  assert.deepEqual([v.result.sections[0].correct, v.result.sections[0].total], [1, 3]);
  assert.equal(plugin.recorded.length, 2);
  assert.ok(plugin.recorded.every((r) => r[3] === 0)); // no confidence rating in a test
  assert.equal(v.items[2].correct, null);
  // review in every filter, with the details open
  for (const label of ["All", "Missed", "Marked", "Blank"]) {
    await dom.click(label);
    v.items.forEach((_x, i) => v.expanded.add(i));
    v.render();
  }
  v.filter = "all";
  v.render();
  const missed = v.items.findIndex((it) => it.answered && !it.correct);
  assert.ok(missed >= 0);
  await dom.click("careless");
  assert.deepEqual(plugin.recorded.at(-1), ["error", v.items[missed].file.basename, "careless"]);
});

test("timed test: shuffles choices and reports a pass mark", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recordAttempt = async () => {};
  const v = makeView(T.TestView, plugin, app, dom);
  v.render();
  assert.ok(dom.texts().some((text) => /Shuffle answer choices/.test(text)));
  await v.begin(1, 5, "random", { from: 1, to: 1, shuffleChoices: true, passScore: 80 });
  assert.equal(v.items.length, 1);
  const it = v.items[0];
  assert.deepEqual([...it.optionOrder].sort(), ["A", "B", "C", "D"]);
  assert.equal(v.passScore, 80);
  const saved = JSON.parse(JSON.stringify(plugin.settings.testSession));
  assert.deepEqual(saved.items[0].order, it.optionOrder);
  assert.equal(saved.passScore, 80);
  const dom2 = makeDom();
  const v2 = makeView(T.TestView, plugin, app, dom2);
  plugin.settings.testSession = saved;
  await v2.onOpen();
  assert.equal(v2.phase, "test");
  assert.deepEqual(v2.items[0].optionOrder, it.optionOrder);
  assert.equal(v2.passScore, 80);
  v2.items[0].sel = v2.items[0].key;
  await v2.finish(false);
  assert.equal(v2.result.passScore, 80);
  assert.equal(v2.result.passed, true);
  assert.ok(dom2.texts().some((text) => /Pass mark 80%/.test(text)), "the review states the pass mark");
  assert.ok(dom2.texts().some((text) => /Passed/.test(text)), "the review states the outcome");

  const dom3 = makeDom();
  const v3 = makeView(T.TestView, plugin, app, dom3);
  await v3.begin(1, 5, "random", { from: 1, to: 1, passScore: 100 });
  v3.items[0].sel = v3.items[0].key === "A" ? "B" : "A";
  await v3.finish(false);
  assert.equal(v3.result.passed, false);
  assert.ok(dom3.texts().some((text) => /Not passed/.test(text)), "a failed pass mark is shown");

  const dom4 = makeDom();
  const v4 = makeView(T.TestView, plugin, app, dom4);
  await v4.begin(4, 5, "random", { from: 1, to: 4, passScore: 40 });
  v4.items.forEach((item, index) => (item.sel = index < 2 ? item.key : item.key === "A" ? "B" : "A"));
  await v4.finish(false);
  assert.equal(v4.result.passed, true, "a pass mark below 70% still passes at 50%");
  assert.ok(dom4.all.some((el) => el.meta && el.meta.cls === "qt-banner is-correct"), "the passing banner stays green below the old 70% visual rule");
});

test("timed test: sections split the questions and run their own timers", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recordAttempt = async () => {};
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(4, 10, "random", { from: 1, to: 4, sections: [
    { name: "Reading", count: 2, minutes: 4 },
    { name: "Writing", count: 2, minutes: 6 },
  ] });
  assert.equal(v.phase, "test");
  assert.deepEqual(v.sections.map((s) => [s.name, s.count, s.start, s.end]), [
    ["Reading", 2, 0, 2],
    ["Writing", 2, 2, 4],
  ]);
  assert.deepEqual(v.items.map((it) => it.section), [0, 0, 1, 1]);
  assert.equal(v.allowedSeconds, 600);
  v.render();
  assert.equal(v.navBtns.length, 2, "only the current section is in the number bar");
  assert.ok(v.timerEl, "the section timer is on screen");
  v.sections[0].endAt = Date.now() - 1000;
  v.tick();
  assert.equal(v.sectionIdx, 1);
  assert.equal(v.idx, 2);
  assert.equal(v.phase, "test");
  v.items[0].sel = v.items[0].key;
  v.items[2].sel = v.items[2].key;
  await v.finish(false);
  assert.deepEqual(v.result.sections.map((s) => [s.name, s.correct, s.total]), [
    ["Reading", 1, 2],
    ["Writing", 1, 2],
  ]);
  assert.ok(dom.texts().includes("By section"));
});

test("timed test: confidence ratings are stored and reported", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recorded = [];
  plugin.recordAttempt = async (file, a) => plugin.recorded.push([file.basename, a.correct, a.chosen, a.conf]);
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(3, 5, "random");
  v.items[0].sel = v.items[0].key;
  v.items[0].conf = 3;
  v.items[1].sel = v.items[1].key === "A" ? "B" : "A";
  v.items[1].conf = 1;
  plugin.askConfirm = async () => true;
  await v.tryFinish();
  assert.deepEqual(plugin.recorded.map((entry) => entry[3]), [3, 1]);
  assert.equal(v.result.confidence.rated, 2);
  assert.equal(v.result.confidence.levels[2].total, 1);
  assert.equal(v.result.confidence.levels[2].correct, 1);
  assert.equal(v.result.confidence.levels[0].total, 1);
  assert.equal(v.result.confidence.levels[0].correct, 0);
  assert.ok(v.result.avgSeconds >= 0);
  assert.ok(dom.texts().includes("Confidence calibration"));
});

test("timed test: the setup screen can add sections and saves blueprints", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.TestView, plugin, app, dom);
  v.render();
  assert.ok(dom.texts().includes("Sections"));
  assert.ok(dom.texts().includes("Add section"));
  assert.ok(dom.texts().includes("Save blueprint"));
  await dom.click("Add section");
  assert.equal(v.sectionsDraft.length, 2);
  assert.equal(v.sectionsDraft.reduce((sum, section) => sum + section.count, 0), 20);
});

test("timed test: cancelling the 'finish with blanks' question keeps the test going", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 3, "random");
  plugin.askConfirm = async () => false;
  await v.tryFinish();
  assert.equal(v.phase, "test");
});

test("timed test: the clock running out ends the test", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recordAttempt = async () => {};
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 3, "random");
  v.deadline = Date.now() - 1000;
  v.tick();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(v.phase, "review");
  assert.equal(v.result.timeUp, true);
});

test("timed test: with nothing matching, it stays on the setup screen", async () => {
  const { app, plugin, dom } = await setup();
  plugin.settings.filters = { skill: ["does-not-exist"] };
  const v = makeView(T.TestView, plugin, app, dom);
  obsidian.notices.length = 0;
  await v.begin(2, 3, "random");
  assert.equal(v.phase, "setup");
  assert.match(obsidian.notices.at(-1), /No questions with an answer key/);
});

test("practice view: filters show counts, and the folder filter can switch to a search box", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.PracticeView, plugin, app, dom);
  v.state = "idle";
  v.render();
  const texts = dom.texts();
  assert.ok(texts.includes("Question folder"));
  assert.ok(texts.includes("Questions/sat") || texts.includes("sat")); // relative or full path
  assert.ok(texts.includes("Search")); // switch to the search box
  assert.ok(texts.includes("Timed test"));
  assert.ok(texts.includes("Weak spots & errors"));
  assert.equal(dom.all.filter((el) => el.classes && el.classes.has("qt-home-actions")).length, 2);
  await dom.click("Search");
  assert.equal(plugin.settings.folderFilterStyle, "search");
  v.render();
  assert.ok(dom.texts().includes("Show buttons"));
  await dom.click("Show buttons");
  assert.equal(plugin.settings.folderFilterStyle, "buttons");
});

test("quick practice: offers a setup screen and starts a time-limited session", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.PracticeView, plugin, app, dom);
  v.startQuickSetup();
  assert.ok(dom.texts().includes("Quick Practice"));
  await dom.click("Start Quick Practice");
  assert.equal(v.state, "question");
  assert.equal(v.quickSession.kind, "time");
  assert.equal(v.quickSession.paths.length, 4);
  assert.equal(plugin.settings.quickSession.index, 0);
});

test("quick practice: header shows the band and mastery window label", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.PracticeView, plugin, app, dom);
  const q = plugin.getQuestions()[0];
  await v.startQuick("count", 1, { pool: [q], label: "Mastered · Alpha · last 7 days" });
  assert.equal(v.quickSession.label, "Mastered · Alpha · last 7 days");
  assert.equal(plugin.settings.quickSession.label, "Mastered · Alpha · last 7 days");
  assert.ok(dom.texts().some((text) => text.includes("Mastered · Alpha · last 7 days")));
});

test("quick practice: serializes, resumes, and pauses a session without spending paused time", () => {
  const { buildQuickQueue, createQuickSession, packQuickSession, pauseQuickSession, quickRemainingSeconds, unpackQuickSession, resumeQuickSession } = T;
  const items = [{ file: { path: "Q/a.md" } }, { file: { path: "Q/b.md" } }];
  const session = createQuickSession(items, { kind: "time", value: 2, mode: "smart", label: "Mastered · Alpha · last 7 days" }, 100000);
  assert.deepEqual(session.paths, ["Q/a.md", "Q/b.md"]);
  assert.equal(session.label, "Mastered · Alpha · last 7 days");
  assert.equal(quickRemainingSeconds(session, 100000), 120);
  pauseQuickSession(session, 110000);
  assert.equal(quickRemainingSeconds(session, 200000), 110);
  const saved = packQuickSession(session);
  const restored = unpackQuickSession(saved, 200000);
  assert.equal(restored.label, "Mastered · Alpha · last 7 days");
  assert.equal(restored.runningSince, 0);
  resumeQuickSession(restored, 200000);
  assert.equal(quickRemainingSeconds(restored, 200000), 110);
  assert.equal(buildQuickQueue(items, "random", "2026-10-27", 5).length, 2);
});

test("practice view: a folder filter that no longer holds notes is marked", async () => {
  const { app, plugin, dom } = await setup();
  plugin.settings.filters = { folder: ["Old/renamed"] };
  const v = makeView(T.PracticeView, plugin, app, dom);
  v.render();
  assert.ok(dom.all.some((o) => o.meta && o.meta.cls === "qt-fchip" && o.meta.tag === "button"));
});

test("folder search suggestions match any part of the path and exclude chosen ones", async () => {
  const { app } = await setup();
  const picked = [];
  const input = { value: "typed" };
  const opts = [{ value: "Questions/sat", count: 2 }, { value: "Questions/other", count: 2 }, { value: "/", count: 1 }];
  const s = new T.FolderFilterSuggest(app, input, () => opts, (v) => picked.push(v), "Questions");
  assert.deepEqual(s.getSuggestions("SAT").map((o) => o.value), ["Questions/sat"]);
  assert.equal(s.getSuggestions("").length, 3);
  s.close = () => {};
  s.selectSuggestion(opts[1]);
  assert.deepEqual(picked, ["Questions/other"]);
  assert.equal(input.value, "");
});

test("find by ID lists official ids and opens the chosen note", async () => {
  const { app, plugin } = await setup();
  app.files[0].fm.official_question_id = "37e5c794";
  const m = new T.FindQuestionModal(app, plugin);
  m.app = app;
  const items = m.getItems();
  assert.equal(items.length, 4);
  assert.match(m.getItemText(items[0]), /37e5c794/);
  m.onChooseItem(items[0]);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(app.opened, ["Questions/sat/Q1.md"]);
});

test("practice a folder: the picker lists folders with note counts", async () => {
  const { app, plugin } = await setup();
  const picked = [];
  const m = new T.QuestionFolderModal(app, plugin, (f) => picked.push(f));
  const items = m.getItems();
  assert.ok(items.some((o) => o.value === "Questions/sat" && o.count === 2));
  assert.match(m.getItemText(items.find((o) => o.value === "Questions/sat")), /\(2\)/);
  m.onChooseItem(items[0]);
  assert.equal(picked.length, 1);
});

test("import done screen: duplicates can be trashed, and problem notes are listed", async () => {
  const { app, plugin, dom } = await setup();
  const modal = Object.create(T.PdfImportModal.prototype);
  modal.app = app;
  modal.plugin = plugin;
  modal.contentEl = dom.root;
  modal.close = () => {};
  const r = {
    made: 2,
    ai: 0,
    noAnswer: 0,
    skipped: [],
    images: 0,
    ids: [],
    dupes: [{ path: "Questions/other/Q3.md", id: "zzz", other: "Questions/sat/Q1.md" }, { path: "", id: "skip1", other: "Questions/sat/Q1.md", skipped: true }],
    issues: [{ path: "Questions/other/Q4.md", problems: ["No answer", "Missing figure"] }],
  };
  modal.showAgentDone(r, "Questions/other");
  const t = dom.texts();
  assert.ok(t.includes("Created 2 notes"));
  assert.ok(t.some((x) => /Skipped 1 already in your vault/.test(x)));
  assert.ok(t.some((x) => /repeats a question you already have/.test(x)));
  assert.ok(t.some((x) => /Needs a look \(1 note\)/.test(x)));
  assert.ok(t.includes("No answer (1)"));
  assert.ok(t.includes("Practice all 2 notes in this folder"));
  assert.ok(t.includes("Delete this import"), "the done screen offers one delete for the whole import");
  let deleted = null;
  plugin.deleteImportFolder = async (folder) => { deleted = folder; };
  await dom.click("Delete this import");
  assert.equal(deleted, "Questions/other");
  await dom.click(/Move the 1 repeat to the trash/);
  assert.deepEqual(app.trashed, ["Questions/other/Q3.md"]);
  assert.equal(r.made, 1);
  assert.equal(r.dupes.length, 1);
});

test("import done screen: a silent system trash still removes the repeat it reports", async () => {
  const { app, plugin, dom } = await setup();
  const modal = Object.create(T.PdfImportModal.prototype);
  modal.app = app;
  modal.plugin = plugin;
  modal.contentEl = dom.root;
  modal.close = () => {};
  // A Linux vault set to system trash: trashFile resolves and removes nothing.
  app.fileManager.trashFile = async () => {};
  const r = {
    made: 1,
    ai: 0,
    noAnswer: 0,
    skipped: [],
    images: 0,
    ids: [],
    issues: [],
    dupes: [{ path: "Questions/other/Q3.md", id: "zzz", other: "Questions/sat/Q1.md" }],
  };
  modal.showAgentDone(r, "Questions/other");
  await dom.click(/Move the 1 repeat to the trash/);
  assert.equal(app.vault.getAbstractFileByPath("Questions/other/Q3.md"), null, "the note really left the vault");
  assert.deepEqual(app.trashCalls, [{ path: "Questions/other/Q3.md", system: true }], "it fell back to the vault's own trash");
  assert.equal(r.made, 0);
  assert.deepEqual(r.dupes, []);
  const after = dom.texts();
  assert.ok(after.some((x) => /Moved 1 repeat to the trash/.test(x)), "the screen reports the move it made");
  assert.ok(!after.some((x) => /The copied source and any empty folders this attempt created were removed/.test(x)), "it no longer claims the import came up empty");
  assert.ok(after.some((x) => /The notes they repeated were left alone/.test(x)));
});

test("timed test: closing Obsidian mid-test saves it, and reopening picks it up", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(3, 10, "random");
  v.items[0].sel = "A";
  v.items[0].conf = 3;
  v.items[1].flagged = true;
  v.go(1);
  assert.ok(plugin.saved.testSession, "the test in progress is saved");
  assert.equal(plugin.saved.testSession.items.length, 3);
  assert.equal(plugin.saved.testSession.items[0].sel, "A");
  assert.equal(plugin.saved.testSession.idx, 1);
  const saved = JSON.parse(JSON.stringify(plugin.saved.testSession));
  await v.onClose();

  // a fresh window, as after restarting Obsidian
  const dom2 = makeDom();
  const v2 = makeView(T.TestView, plugin, app, dom2);
  plugin.settings.testSession = saved;
  obsidian.notices.length = 0;
  await v2.onOpen();
  assert.equal(v2.phase, "test");
  assert.equal(v2.items.length, 3);
  assert.equal(v2.items[0].sel, "A");
  assert.equal(v2.items[0].conf, 3);
  assert.equal(v2.items[1].flagged, true);
  assert.equal(v2.idx, 1);
  assert.equal(v2.deadline, saved.deadline);
  assert.match(obsidian.notices.at(-1), /Picked your timed test back up/);
});

test("timed test: a test whose time ran out while Obsidian was closed is marked on reopening", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recorded = [];
  plugin.recordAttempt = async (file, a) => plugin.recorded.push([file.basename, a.chosen]);
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 5, "random");
  v.items[0].sel = "A";
  await v.persist();
  plugin.settings.testSession.deadline = Date.now() - 60000; // ran out a minute ago
  const v2 = makeView(T.TestView, plugin, app, makeDom());
  await v2.onOpen();
  assert.equal(v2.phase, "review");
  assert.equal(v2.result.timeUp, true);
  assert.equal(plugin.recorded.length, 1);
  assert.equal(plugin.settings.testSession, null);
});

test("timed test: finishing clears the saved test, and a stale or broken one is ignored", async () => {
  const { app, plugin, dom } = await setup();
  plugin.recordAttempt = async () => {};
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 5, "random");
  assert.ok(plugin.settings.testSession);
  v.items[0].sel = "A";
  v.items[1].sel = "B";
  await v.finish(false);
  assert.equal(plugin.settings.testSession, null);
  assert.equal(plugin.saved.testSession, null);

  plugin.settings.testSession = { v: 1, items: [{ path: "Gone/note.md", sel: "A" }], deadline: Date.now() + 60000, startedAt: Date.now(), allowedSeconds: 60 };
  const v2 = makeView(T.TestView, plugin, app, makeDom());
  await v2.onOpen();
  assert.equal(v2.phase, "setup", "a test whose notes are all gone isn't resumed");
  assert.equal(plugin.settings.testSession, null);
});

test("weak spots: shows the weekly chart and trend text once there is history", async () => {
  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T09:00`;
  };
  const history = [...[20, 21, 22, 23].map((n) => `${daysAgo(n)}|incorrect|5|A|3|`), ...[1, 2, 3].map((n) => `${daysAgo(n)}|correct|5|A|3|`)];
  const app = makeApp([{ path: "Q/a.md", fm: { skill: "grammar", attempts: 7, correct_count: 3, time_spent_total: 70, history } }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "weak";
  v.render();
  const t = dom.texts();
  assert.ok(t.includes("Accuracy by week"));
  assert.ok(t.some((x) => /up 100 points in the last 2 weeks/.test(x)), t.join(" | "));
});

test("timed test: opens the way Obsidian opens a tab (view.open) and shows the setup screen, not a blank tab", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.TestView, plugin, app, dom);
  assert.equal(typeof v.open, "function", "TestView must not shadow View.open()");
  await v.open(dom.root);
  assert.ok(dom.texts().includes("Timed test"), "the setup screen should be drawn");
  assert.ok(dom.texts().includes("Start the test"));
  await v.close();
});

test("views never shadow Obsidian's built-in View methods (a shadowed open() leaves a blank tab)", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const reserved = ["open", "close", "load", "unload", "onload", "onunload", "onOpen", "onClose", "getViewType", "getDisplayText", "getIcon", "getState", "setState", "addChild", "removeChild", "addAction", "scope", "navigation", "containerEl", "contentEl", "titleEl", "headerEl", "actionsEl", "leaf", "app"];
  const dir = path.join(__dirname, "..", "src");
  for (const f of ["exam-view.js", "practice-view.js", "insights-view.js"]) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const name of reserved) {
      const re = new RegExp(`this\\.${name}\\s*=(?!=)`);
      if (f !== "x" && re.test(src) && !["leaf", "app", "contentEl"].includes(name)) assert.fail(`${f} assigns this.${name}, which shadows Obsidian's View.${name}`);
    }
  }
});

test("timed test: an optional question range restricts the pool before picking", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 5, "random", { from: 2, to: 3 });
  assert.equal(v.phase, "test");
  assert.equal(v.items.length, 2);
  assert.deepEqual(
    v.items.map((it) => it.file.path).sort(),
    ["Questions/other/Q3.md", "Questions/sat/sub/Q2.md"],
    "only questions 2 and 3 were eligible"
  );
  assert.equal(T.sliceQuestionRange(["a", "b", "c", "d"], 2, 3).join(""), "bc");
  assert.equal(T.sliceQuestionRange(["a", "b", "c"], 2, 0).join(""), "bc", "an empty end means the last question");
  assert.deepEqual(T.sliceQuestionRange(["a", "b"], 3, 4), []);
});

test("timed test: an FRQ prompt joins the session and opens the grader with its response", async () => {
  const app = makeApp([
    NOTES[0],
    {
      path: "AP FRQs/AP Biology/Cells.md",
      fm: { type: "ap_frq", ap_course: "ap-biology", course: "AP Biology", title: "Cells", max_points: 2 },
      text: [
        "---",
        "type: ap_frq",
        "ap_course: ap-biology",
        "course: AP Biology",
        "title: Cells",
        "max_points: 2",
        "---",
        "",
        "## Question",
        "Explain how a cell maintains homeostasis.",
        "",
        "## Rubric",
        "- [1] Claim: states a defensible claim.",
        "- [1] Evidence: supports it with specific evidence.",
        "",
      ].join("\n"),
    },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.moduleOff = () => false;
  plugin.recorded = [];
  plugin.recordAttempt = async (file, a) => plugin.recorded.push([file.basename, a.correct]);
  plugin.calls = [];
  plugin.openFrqGrader = (options) => plugin.calls.push(options);
  const dom = makeDom();
  const v = makeView(T.TestView, plugin, app, dom);
  await v.begin(2, 5, "random", { from: 1, to: 1, frq: 1 }, [{ name: "Mixed", count: 2, minutes: 5 }]);
  assert.equal(v.items.length, 2);
  const frqIndex = v.items.findIndex((it) => it.mode === "frq");
  assert.ok(frqIndex >= 0);
  assert.equal(v.items[frqIndex].note.title, "Cells");
  assert.equal(plugin.settings.testSession.items.some((row) => row.frq === true), true, "FRQ survives a saved session");
  const mcq = v.items.find((it) => it.mode !== "frq");
  mcq.sel = mcq.key;
  v.items[frqIndex].sel = "A cell uses a membrane and transport proteins.";
  await v.persist();
  const saved = JSON.parse(JSON.stringify(plugin.settings.testSession));
  const dom2 = makeDom();
  const v2 = makeView(T.TestView, plugin, app, dom2);
  plugin.settings.testSession = saved;
  await v2.onOpen();
  assert.equal(v2.phase, "test", "the mixed session is restored");
  assert.equal(v2.items.filter((it) => it.mode === "frq").length, 1);
  assert.equal(v2.items[frqIndex].sel, "A cell uses a membrane and transport proteins.");
  await v2.finish(false);
  assert.equal(v2.result.total, 1);
  assert.equal(v2.result.correct, 1);
  assert.equal(v2.result.frqTotal, 1);
  assert.equal(v2.result.frqAnswered, 1);
  assert.equal(plugin.recorded.length, 1, "the FRQ is not logged as an MCQ attempt");
  assert.ok(dom2.texts().some((text) => /1 written response to grade/.test(text)));
  v2.expanded.add(frqIndex);
  v2.render();
  await dom2.click("Grade this response");
  assert.equal(plugin.calls.at(-1).path, "AP FRQs/AP Biology/Cells.md");
  assert.equal(plugin.calls.at(-1).answer, "A cell uses a membrane and transport proteins.");
});


test("insights progress: the registry supplies a scope before a note has a course", async () => {
  const app = makeApp([{ path: "Q/unfiled.md", fm: { attempts: 1, correct_count: 1 } }]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.calendar.courses = [
    { id: "bio", name: "Biology", code: "BIO 101", folder: "Courses/Bio", aliases: [] },
    { id: "calc", name: "MATH 101 - Calculus", code: "MATH 101", folder: "Courses/Math", aliases: ["Calc"] },
  ];
  const dom = makeDom();
  const v = new T.InsightsView({ app }, plugin);
  v.app = app;
  v.contentEl = dom.root;
  v.tab = "progress";
  v.render();
  assert.ok(dom.all.some((el) => el.meta && el.meta.tag === "option" && el.meta.text === "Biology"));
  assert.ok(dom.all.some((el) => el.meta && el.meta.tag === "option" && el.meta.text === "MATH 101 - Calculus"));
  const picker = dom.all.find((el) => el.meta && el.meta.tag === "select" && el.handlers.some((h) => h.ev === "change"));
  picker.value = "Biology";
  await picker.handlers.find((h) => h.ev === "change").fn({});
  assert.equal(v.masteryScope, "Biology");
  assert.equal(plugin.settings.masteryScope, "Biology");
  assert.ok(dom.texts().some((text) => /No questions in Biology yet\./.test(text)));
});

test("insights progress: the adaptive focus ranks course-scoped facets and starts that pool", async () => {
  const history = (prefix, result) =>
    Array.from({ length: 4 }, (_v, i) => `2026-10-0${i + 1}|${result}|10|A|2||${prefix}-${i}`);
  const app = makeApp([
    {
      path: "Questions/chem-unit2.md",
      fm: {
        course: "CHEM 101",
        unit: 2,
        skill: "stoichiometry",
        attempts: 4,
        correct_count: 0,
        target_seconds: 10,
        history: history("chem", "incorrect"),
      },
    },
    {
      path: "Questions/bio-unit2.md",
      fm: {
        course: "BIO 201",
        unit: 2,
        skill: "cell respiration",
        attempts: 4,
        correct_count: 4,
        target_seconds: 10,
        history: history("bio", "correct"),
      },
    },
  ]);
  const plugin = new QT(app);
  await plugin.onload();
  let started = null;
  plugin.practiceQuestionPool = async (pool, label) => {
    started = { paths: pool.map((question) => question.file.path), label };
  };
  const dom = makeDom();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.tab = "progress";
  v.render();
  const texts = dom.texts();
  assert.ok(texts.includes("Adaptive focus"));
  assert.ok(texts.includes("Unit: 2 · CHEM 101"));
  assert.ok(texts.includes("Unit: 2 · BIO 201"));
  assert.ok(texts.indexOf("Unit: 2 · CHEM 101") < texts.indexOf("Unit: 2 · BIO 201"), "the weaker course's unit ranks first");
  const go = dom.last((el) => el.meta && el.meta.attrs && el.meta.attrs["aria-label"] === "Practice unit 2 in CHEM 101");
  assert.ok(go, "the weak facet has its own practice control");
  for (const handler of go.handlers.filter((entry) => entry.ev === "click")) await handler.fn({});
  assert.deepEqual(started.paths, ["Questions/chem-unit2.md"]);
  assert.equal(started.label, "Adaptive focus · Unit: 2 · CHEM 101");
});

function findIn(node, predicate) {
  const hits = [];
  for (const child of node.children || []) {
    if (predicate(child)) hits.push(child);
    hits.push(...findIn(child, predicate));
  }
  return hits;
}

test("insights: a tab switch and a vault-change repaint keep focus on the tab", async () => {
  const { app, plugin, dom } = await setup();
  const v = makeView(T.InsightsView, plugin, app, dom);
  v.render();
  const progressTab = () => findIn(v.contentEl, (el) => el.meta && el.meta.tag === "button" && el.textContent === "Progress").at(-1);
  const before = progressTab();
  assert.ok(before, "the Insights tabs are drawn");
  const focusin = dom.root.handlers.find((entry) => entry.ev === "focusin");
  assert.ok(focusin, "the view watches for focus changes");
  focusin.fn({ target: before });
  for (const handler of before.handlers.filter((entry) => entry.ev === "click")) await handler.fn({});
  const after = progressTab();
  assert.notEqual(after.__own, before.__own, "the tab switch redrew the tabs");
  assert.equal(after.focused, true, "the pressed tab keeps the keyboard");

  // A vault metadata change repaints through the same path (later() -> render()).
  focusin.fn({ target: after });
  v.render();
  assert.equal(progressTab().focused, true, "a background repaint keeps the keyboard");
});
