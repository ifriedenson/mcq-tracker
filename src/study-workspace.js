"use strict";
/*
 * Local study-workflow data for the MIT-plugin parity rows that do not belong
 * in Practice, Cards, Calendar or Assignments. The implementations here are
 * original and dependency-free; no third-party source is copied.
 */
const { boundedText, clampInt, hashString, localDate, str } = require("./util");
const { t } = require("./strings");
const { addDays, dayValue } = require("./study-tools");
const courseIdentity = require("./course-identity");
const { fencedQuizBlocks, parseQuizBlock } = require("./quiz-block");
const readAloud = require("./read-aloud");
const timeBlocks = require("./time-blocks");
const citations = require("./citations");
const lectureCompiler = require("./lecture-compiler");
const courseHealth = require("./course-health");
const audioBookmarks = require("./audio-bookmarks");
const feynmanAi = require("./feynman-ai");
const readingLibrary = require("./reading-library");
const pdfAnnotationIndex = require("./pdf-annotation-index");

const MAX_TEXT = 12000;
const MAX_TITLE = 200;
const MAX_FEYNMAN = 100;
const MAX_EXCERPTS = 500;
const MAX_SUBJECTS = 80;
const MAX_ABSENCES = 500;
const MAX_PLANS = 80;
const MAX_TOPICS = 80;
const MAX_QUIZ_ROWS = 500;
const MAX_QUIZ_ATTEMPTS = 500;
const MAX_GRADES = 500;
const MAX_TASKS = 500;
const MAX_ANNOTATIONS = 500;
const MAX_SOCRATIC = 100;
const MAX_VOCAB = 1000;
const VOCAB_LADDER = [1, 3, 7, 21, 60, 120];

// Each step reads its label at use time, so a language switch is live.
const FEYNMAN_STEPS = [
  { toString: () => t("study-workspace_0001") },
  { toString: () => t("study-workspace_0002") },
  { toString: () => t("study-workspace_0003") },
  { toString: () => t("study-workspace_0004") },
];
const FEYNMAN_KEYS = ["explain", "gaps", "simplify", "teach"];
const FEYNMAN_DIMENSIONS = ["clarity", "accuracy", "simplicity"];
const FLOW_STATUSES = ["inbox", "review", "understood"];
const RECALL_MODES = ["headings", "fragments"];
const SOCRATIC_STEPS = [
  { key: "clarify", get title() { return t("study-workspace_0005"); }, get prompt() { return t("study-workspace_0010"); } },
  { key: "assumptions", get title() { return t("study-workspace_0006"); }, get prompt() { return t("study-workspace_0011"); } },
  { key: "evidence", get title() { return t("study-workspace_0007"); }, get prompt() { return t("study-workspace_0012"); } },
  { key: "counterexample", get title() { return t("study-workspace_0008"); }, get prompt() { return t("study-workspace_0013"); } },
  { key: "synthesis", get title() { return t("study-workspace_0009"); }, get prompt() { return t("study-workspace_0014"); } },
];

function enabledValue(value) {
  if (value === false) return false;
  if (value === true) return true;
  if (value && typeof value === "object" && value.enabled === false) return false;
  return true;
}

function numberValue(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function idFor(prefix, parts) {
  return `${prefix}-${hashString(parts.join("|"))}`;
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

/* ---- Feynman Learning ---------------------------------------------------- */

function normalizeFeynmanScores(value) {
  const source = asObject(value);
  const out = {};
  for (const key of FEYNMAN_DIMENSIONS) out[key] = clampInt(numberValue(source[key], 0), 0, 5);
  return out;
}

function normalizeFeynmanSession(value) {
  const source = asObject(value);
  const topic = boundedText(source.topic, MAX_TITLE);
  if (!topic) return null;
  const answers = {};
  const rawAnswers = asObject(source.answers);
  for (let i = 0; i < FEYNMAN_KEYS.length; i++) {
    const key = FEYNMAN_KEYS[i];
    answers[key] = boundedText(rawAnswers[key] || source[key], MAX_TEXT);
  }
  const step = clampInt(numberValue(source.step, 0), 0, FEYNMAN_STEPS.length);
  const completed = source.completed === true || step >= FEYNMAN_STEPS.length;
  const aiScores = normalizeFeynmanScores(source.aiScores);
  const hasAi = Object.values(aiScores).every((value) => value > 0);
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("feynman", [topic, source.course || "", source.createdAt || 0]),
    topic,
    course: boundedText(source.course, MAX_TITLE),
    step: completed ? FEYNMAN_STEPS.length : step,
    answers,
    scores: normalizeFeynmanScores(source.scores),
    aiScores: hasAi ? aiScores : null,
    aiAverage: hasAi ? feynmanAi.feynmanAiAverage(aiScores) : 0,
    aiFeedback: boundedText(source.aiFeedback, 2000),
    aiScoredAt: Math.max(0, Math.round(numberValue(source.aiScoredAt, 0))),
    completed,
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
    updatedAt: Math.max(0, Math.round(numberValue(source.updatedAt, 0))),
  };
}

function normalizeFeynmanSettings(value) {
  const source = asObject(value);
  const sessions = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.sessions) ? source.sessions : []) {
    const session = normalizeFeynmanSession(raw);
    if (!session || seen.has(session.id)) continue;
    seen.add(session.id);
    sessions.push(session);
    if (sessions.length >= MAX_FEYNMAN) break;
  }
  return { enabled: enabledValue(value), sessions };
}

function createFeynmanSession(input, now) {
  const source = asObject(input);
  const topic = boundedText(source.topic, MAX_TITLE);
  if (!topic) return null;
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeFeynmanSession({
    ...source,
    id: idFor("feynman", [topic, source.course || "", stamp]),
    createdAt: stamp,
    updatedAt: stamp,
  });
}

function feynmanAverage(scores) {
  const values = FEYNMAN_DIMENSIONS.map((key) => Number(scores && scores[key]) || 0).filter((value) => value > 0);
  if (!values.length) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

function feynmanWeakPoints(scores) {
  return FEYNMAN_DIMENSIONS.filter((key) => Number(scores && scores[key]) > 0 && Number(scores[key]) <= 3);
}

function feynmanStepKey(step) {
  return FEYNMAN_KEYS[clampInt(numberValue(step, 0), 0, FEYNMAN_KEYS.length - 1)];
}

/* ---- Study Flow ---------------------------------------------------------- */

function normalizeFlowStatus(value) {
  const status = str(value).trim().toLowerCase();
  return FLOW_STATUSES.includes(status) ? status : "inbox";
}

function normalizeFlowExcerpt(value) {
  const source = asObject(value);
  const quote = boundedText(source.quote, MAX_TEXT);
  if (!quote) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("excerpt", [source.sourcePath || "", quote, source.createdAt || 0]),
    sourcePath: boundedText(source.sourcePath, 500),
    quote,
    understanding: boundedText(source.understanding, MAX_TEXT),
    card: boundedText(source.card, MAX_TEXT),
    status: normalizeFlowStatus(source.status),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
    reviewedAt: Math.max(0, Math.round(numberValue(source.reviewedAt, 0))),
  };
}

function normalizeStudyFlow(value) {
  const source = asObject(value);
  const excerpts = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.excerpts) ? source.excerpts : []) {
    const excerpt = normalizeFlowExcerpt(raw);
    if (!excerpt || seen.has(excerpt.id)) continue;
    seen.add(excerpt.id);
    excerpts.push(excerpt);
    if (excerpts.length >= MAX_EXCERPTS) break;
  }
  return { enabled: enabledValue(value), excerpts };
}

function createFlowExcerpt(input, now) {
  const source = asObject(input);
  const quote = boundedText(source.quote, MAX_TEXT);
  if (!quote) return null;
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeFlowExcerpt({
    ...source,
    id: idFor("excerpt", [source.sourcePath || "", quote, stamp]),
    createdAt: stamp,
  });
}

function flowStats(excerpts) {
  const list = Array.isArray(excerpts) ? excerpts : [];
  return {
    total: list.length,
    inbox: list.filter((entry) => entry.status === "inbox").length,
    review: list.filter((entry) => entry.status === "review").length,
    understood: list.filter((entry) => entry.status === "understood").length,
    withCards: list.filter((entry) => str(entry.card).trim()).length,
  };
}

/* ---- Subject Manager ----------------------------------------------------- */

function normalizeSubjectProject(value) {
  const source = asObject(value);
  const title = boundedText(source.title, MAX_TITLE);
  if (!title) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("project", [title, source.due || "", source.createdAt || 0]),
    title,
    due: dayValue(source.due),
    done: source.done === true,
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeSubject(value) {
  const source = asObject(value);
  const name = boundedText(source.name, MAX_TITLE);
  if (!name) return null;
  const color = /^#[0-9a-f]{6}$/i.test(str(source.color).trim()) ? str(source.color).trim().toLowerCase() : "#7c9cf5";
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("subject", [name]),
    name,
    folder: boundedText(source.folder, 500).replace(/^\/+|\/+$/g, ""),
    color,
    notes: boundedText(source.notes, MAX_TEXT),
    projects: (Array.isArray(source.projects) ? source.projects : []).map(normalizeSubjectProject).filter(Boolean).slice(0, 50),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeAbsence(value) {
  const source = asObject(value);
  const subject = boundedText(source.subject, MAX_TITLE);
  const date = dayValue(source.date);
  if (!subject || !date) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("absence", [subject, date, source.reason || ""]),
    subject,
    date,
    reason: boundedText(source.reason, MAX_TITLE),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeSubjectManager(value) {
  const source = asObject(value);
  const subjects = [];
  const absences = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.subjects) ? source.subjects : []) {
    const subject = normalizeSubject(raw);
    if (!subject || seen.has(subject.id)) continue;
    seen.add(subject.id);
    subjects.push(subject);
    if (subjects.length >= MAX_SUBJECTS) break;
  }
  const absenceKeys = new Set();
  for (const raw of Array.isArray(source.absences) ? source.absences : []) {
    const absence = normalizeAbsence(raw);
    if (!absence || absenceKeys.has(absence.id)) continue;
    absenceKeys.add(absence.id);
    absences.push(absence);
    if (absences.length >= MAX_ABSENCES) break;
  }
  return { enabled: enabledValue(value), subjects, absences };
}

function createSubject(input, now) {
  const subject = normalizeSubject(input);
  if (!subject) return null;
  return { ...subject, createdAt: Math.max(0, Math.round(numberValue(now, Date.now()))) };
}

function createSubjectProject(input, now) {
  const project = normalizeSubjectProject(input);
  if (!project) return null;
  return { ...project, createdAt: Math.max(0, Math.round(numberValue(now, Date.now()))) };
}

function createAbsence(input, now) {
  const absence = normalizeAbsence(input);
  if (!absence) return null;
  return { ...absence, createdAt: Math.max(0, Math.round(numberValue(now, Date.now()))) };
}

function subjectSummary(subjects, absences, lectures, options) {
  const settings = options && options.settings ? options.settings : options;
  const lectureList = Array.isArray(lectures) ? lectures : [];
  const absenceList = Array.isArray(absences) ? absences : [];
  return (Array.isArray(subjects) ? subjects : []).map((subject) => {
    const identity = courseIdentity.courseDetails(settings, subject);
    const subjectLectures = lectureList.filter((lecture) => courseIdentity.sameCourse(settings, lecture.course, subject));
    const subjectAbsences = absenceList
      .filter((absence) => courseIdentity.sameCourse(settings, absence.subject, subject))
      .sort((a, b) => b.date.localeCompare(a.date));
    const projects = Array.isArray(subject.projects) ? subject.projects : [];
    const open = projects.filter((project) => !project.done);
    const totalSessions = subjectLectures.length + subjectAbsences.length;
    return {
      ...subject,
      name: identity.name || subject.name,
      courseId: identity.id,
      folder: identity.folder || subject.folder,
      color: identity.color || subject.color,
      lectures: subjectLectures.length,
      lastLecture: subjectLectures.slice().sort((a, b) => b.date.localeCompare(a.date))[0] || null,
      absences: subjectAbsences.length,
      lastAbsence: subjectAbsences[0] || null,
      openProjects: open.length,
      doneProjects: projects.length - open.length,
      nextProject: open.filter((project) => project.due).sort((a, b) => a.due.localeCompare(b.due))[0] || null,
      attendance: totalSessions ? Math.round((subjectLectures.length / totalSessions) * 100) : null,
    };
  });
}

/* ---- Topic planner (Lerntracker-style) ---------------------------------- */

function normalizeTopic(value, index) {
  const source = asObject(value);
  const name = boundedText(source.name, MAX_TITLE);
  if (!name) return null;
  const targetPasses = clampInt(numberValue(source.targetPasses, 3), 1, 20);
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("topic", [name, index || 0]),
    name,
    passes: clampInt(numberValue(source.passes, 0), 0, targetPasses),
    targetPasses,
  };
}

function normalizePlan(value) {
  const source = asObject(value);
  const course = boundedText(source.course, MAX_TITLE);
  if (!course) return null;
  const topics = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.topics) ? source.topics : []) {
    const topic = normalizeTopic(raw, topics.length);
    if (!topic || seen.has(topic.id)) continue;
    seen.add(topic.id);
    topics.push(topic);
    if (topics.length >= MAX_TOPICS) break;
  }
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("plan", [course, source.examDate || "", source.createdAt || 0]),
    course,
    examDate: dayValue(source.examDate),
    bufferDays: clampInt(numberValue(source.bufferDays, 2), 0, 60),
    targetPasses: clampInt(numberValue(source.targetPasses, 3), 1, 20),
    topics,
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizePlanner(value) {
  const source = asObject(value);
  const plans = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.plans) ? source.plans : []) {
    const plan = normalizePlan(raw);
    if (!plan || seen.has(plan.id)) continue;
    seen.add(plan.id);
    plans.push(plan);
    if (plans.length >= MAX_PLANS) break;
  }
  return { enabled: enabledValue(value), plans };
}

function createPlannerPlan(input, now) {
  const source = asObject(input);
  if (!boundedText(source.course, MAX_TITLE)) return null;
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  const topics = (Array.isArray(source.topics) ? source.topics : [])
    .map((topic, index) => normalizeTopic(typeof topic === "string" ? { name: topic } : topic, index))
    .filter(Boolean);
  return normalizePlan({
    ...source,
    id: idFor("plan", [source.course, source.examDate || "", stamp]),
    targetPasses: source.targetPasses,
    topics: topics.map((topic) => ({ ...topic, targetPasses: source.targetPasses || topic.targetPasses })),
    createdAt: stamp,
  });
}

function planProgress(plan) {
  const topics = Array.isArray(plan && plan.topics) ? plan.topics : [];
  if (!topics.length) return { passes: 0, target: 0, percent: 0, complete: false };
  const passes = topics.reduce((sum, topic) => sum + (Number(topic.passes) || 0), 0);
  const target = topics.reduce((sum, topic) => sum + (Number(topic.targetPasses) || plan.targetPasses || 1), 0);
  return { passes, target, percent: target ? Math.max(0, Math.min(100, Math.round((passes / target) * 100))) : 0, complete: passes >= target };
}

function daysBetween(start, end) {
  const a = dayValue(start);
  const b = dayValue(end);
  if (!a || !b) return 0;
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((new Date(by, bm - 1, bd) - new Date(ay, am - 1, ad)) / 86400000);
}

/**
 * Allocate the remaining topic passes to the days before the exam, leaving the
 * configured buffer untouched. One topic pass is scheduled per study day; if
 * there are more passes than days, the earliest topics repeat on later days.
 */
function allocatePlan(plan, today) {
  const source = plan && typeof plan === "object" ? plan : {};
  const start = dayValue(today) || localDate();
  const exam = dayValue(source.examDate);
  const buffer = clampInt(numberValue(source.bufferDays, 0), 0, 60);
  const topics = (Array.isArray(source.topics) ? source.topics : []).map((topic) => ({
    name: str(topic.name).trim(),
    remaining: Math.max(0, (Number(topic.targetPasses) || 1) - (Number(topic.passes) || 0)),
  })).filter((topic) => topic.name && topic.remaining > 0);
  const studyEnd = exam ? addDays(exam, -buffer) : "";
  const days = [];
  if (exam && studyEnd && studyEnd >= start) {
    let cursor = 0;
    for (let day = start; day <= studyEnd; day = addDays(day, 1)) {
      let picked = "";
      for (let tries = 0; tries < topics.length; tries++) {
        const candidate = topics[cursor % topics.length];
        cursor++;
        if (candidate.remaining > 0) {
          picked = candidate.name;
          candidate.remaining--;
          break;
        }
      }
      if (!picked && !topics.some((topic) => topic.remaining > 0)) break;
      days.push({ date: day, topics: picked ? [picked] : [] });
    }
  }
  return {
    start,
    studyEnd,
    examDate: exam,
    bufferDays: buffer,
    daysLeft: exam ? Math.max(0, daysBetween(start, exam)) : 0,
    studyDays: days.filter((day) => day.topics.length).length,
    days,
    remaining: topics.reduce((sum, topic) => sum + topic.remaining, 0),
    complete: topics.length === 0 && !!exam,
  };
}

function planSummary(plan, today) {
  const allocation = allocatePlan(plan, today);
  const progress = planProgress(plan);
  return {
    ...allocation,
    ...progress,
    course: str(plan && plan.course),
    examDate: str(plan && plan.examDate),
    nextDay: allocation.days.find((day) => day.topics.length) || null,
  };
}

/* ---- Recall Scheduler ---------------------------------------------------- */

function normalizeRecallReviews(value) {
  const source = asObject(value);
  const out = {};
  for (const [key, raw] of Object.entries(source)) {
    const state = asObject(raw);
    const due = dayValue(state.due);
    if (!key || !due) continue;
    out[key] = {
      due,
      interval: clampInt(numberValue(state.interval, 1), 1, 3650),
      reviews: Math.max(0, Math.round(numberValue(state.reviews, 0))),
      last: dayValue(state.last) || "",
    };
  }
  return out;
}

function normalizeRecallScheduler(value) {
  const source = asObject(value);
  const mode = RECALL_MODES.includes(str(source.mode).trim().toLowerCase()) ? str(source.mode).trim().toLowerCase() : "headings";
  return {
    enabled: enabledValue(value),
    mode,
    folder: boundedText(source.folder, 500).replace(/^\/+|\/+$/g, ""),
    limit: clampInt(numberValue(source.limit, 20), 1, 100),
    reviews: normalizeRecallReviews(source.reviews),
  };
}

function stripFrontmatter(text) {
  return str(text).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

function parseRecallUnits(text, filePath, mode) {
  const kind = RECALL_MODES.includes(mode) ? mode : "headings";
  const body = stripFrontmatter(text).replace(/\r\n?/g, "\n");
  const cleanPath = str(filePath).trim();
  const units = [];
  if (kind === "headings") {
    const lines = body.split("\n");
    const sections = [];
    let current = null;
    for (const line of lines) {
      const match = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
      if (match) {
        if (current) sections.push(current);
        current = { title: match[2].replace(/[*_`]/g, "").trim(), lines: [] };
      } else if (current) {
        current.lines.push(line);
      }
    }
    if (current) sections.push(current);
    for (let index = 0; index < sections.length; index++) {
      const section = sections[index];
      const sectionBody = section.lines.join("\n").trim();
      if (section.title.length < 3 || sectionBody.length < 20) continue;
      units.push({
        key: `recall-${hashString([cleanPath, kind, section.title, index].join("|"))}`,
        path: cleanPath,
        kind,
        title: section.title.slice(0, MAX_TITLE),
        body: sectionBody.slice(0, MAX_TEXT),
      });
    }
    return units;
  }
  const blocks = body.split(/\n{2,}/);
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index].trim();
    if (block.length < 40 || /^#{1,6}\s/.test(block) || /^```/.test(block)) continue;
    const firstLine = block.split("\n")[0].replace(/^[-*+]\s+/, "").replace(/[*_`]/g, "").trim();
    units.push({
      key: `recall-${hashString([cleanPath, kind, firstLine, index].join("|"))}`,
      path: cleanPath,
      kind,
      title: (firstLine || "Fragment").slice(0, MAX_TITLE),
      body: block.slice(0, MAX_TEXT),
    });
  }
  return units;
}

function recallDueUnits(units, reviews, today) {
  const day = dayValue(today) || localDate();
  return (Array.isArray(units) ? units : [])
    .filter((unit) => {
      const state = reviews && reviews[unit.key];
      return !state || !state.due || state.due <= day;
    })
    .sort((a, b) => {
      const ad = (reviews && reviews[a.key] && reviews[a.key].due) || "";
      const bd = (reviews && reviews[b.key] && reviews[b.key].due) || "";
      if (ad !== bd) return ad.localeCompare(bd);
      return a.title.localeCompare(b.title);
    });
}

function reviewRecallUnit(unit, grade, today) {
  const key = str(unit && unit.key).trim();
  if (!key) return null;
  const day = dayValue(today) || localDate();
  const value = ["again", "hard", "good", "easy"].includes(str(grade).toLowerCase()) ? str(grade).toLowerCase() : "good";
  const previous = arguments[3] && typeof arguments[3] === "object" ? arguments[3] : {};
  const current = Number(previous.interval) || 1;
  const ladder = [1, 3, 7, 21, 60, 120];
  let interval = 1;
  if (value === "hard") interval = Math.max(1, current);
  else if (value === "good") interval = ladder[Math.min(ladder.length - 1, Math.max(0, ladder.indexOf(current)) + 1)] || 3;
  else if (value === "easy") interval = ladder[Math.min(ladder.length - 1, Math.max(0, ladder.indexOf(current)) + 2)] || 7;
  return {
    key,
    due: addDays(day, interval),
    interval,
    reviews: Math.max(0, Number(previous.reviews) || 0) + 1,
    last: day,
  };
}

function recallStats(reviews, today) {
  const day = dayValue(today) || localDate();
  const values = Object.values(reviews && typeof reviews === "object" ? reviews : {});
  return {
    tracked: values.length,
    due: values.filter((state) => !state.due || state.due <= day).length,
    learned: values.filter((state) => Number(state.reviews) > 0).length,
  };
}

function normalizeQuizIndex(value) {
  const source = asObject(value);
  return {
    enabled: enabledValue(value),
    folder: boundedText(source.folder, 500).replace(/^\/+|\/+$/g, ""),
    limit: clampInt(numberValue(source.limit, 50), 1, 200),
    recordAttempts: source.recordAttempts === true,
    attempts: normalizeQuizAttempts(source.attempts),
  };
}

function quizResult(value) {
  if (!value || typeof value !== "object") return null;
  const percentage = clampInt(numberValue(value.percentage, 0), 0, 100);
  return {
    percentage,
    passed: value.passed === true,
    score: Math.max(0, Math.round(numberValue(value.score, 0))),
    totalPoints: Math.max(0, Math.round(numberValue(value.totalPoints, 0))),
  };
}

function normalizeQuizAttempt(value) {
  const source = asObject(value);
  const path = boundedText(source.path, 500);
  const id = boundedText(source.id, 160);
  const total = clampInt(numberValue(source.total, 0), 0, 200);
  if (!path || !id || !total) return null;
  const correct = clampInt(numberValue(source.correct, 0), 0, total);
  const missed = [];
  for (const raw of Array.isArray(source.missed) ? source.missed : []) {
    const label = boundedText(raw, 160);
    if (label) missed.push(label);
    if (missed.length >= 200) break;
  }
  const folder = path.includes("/") ? path.split("/")[0] : "General";
  return {
    path,
    id,
    at: Math.max(0, Math.round(numberValue(source.at, 0))),
    total,
    correct,
    percentage: Math.round((correct / total) * 100),
    missed,
    topic: boundedText(source.topic, 120) || folder || "General",
  };
}

function normalizeQuizAttempts(value) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const attempt = normalizeQuizAttempt(raw);
    if (attempt) out.push(attempt);
  }
  return out.sort((a, b) => a.at - b.at).slice(-MAX_QUIZ_ATTEMPTS);
}

/** Build one compact attempt from a completed inline quiz and its graded selections. */
function buildQuizAttempt(path, id, questions, selections, now) {
  const list = Array.isArray(questions) ? questions : [];
  const picks = selections && typeof selections === "object" ? selections : {};
  let total = 0;
  let correct = 0;
  const missed = [];
  list.forEach((question, index) => {
    if (!question || question.valid === false) return;
    total += 1;
    const pick = picks[index];
    if (pick && typeof pick === "object" && pick.correct === true) correct += 1;
    else missed.push(boundedText(question.question, 160) || `Question ${index + 1}`);
  });
  if (!total) return null;
  return normalizeQuizAttempt({ path, id, at: now || Date.now(), total, correct, missed });
}

/** Scan parsed notes for quiz blocks and the existing opt-in quizResults data. */
function collectQuizIndex(entries, options) {
  const opts = options && typeof options === "object" ? options : {};
  const limit = clampInt(numberValue(opts.limit, 50), 1, 200);
  const rows = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const path = str(entry && entry.path).trim();
    const text = str(entry && entry.text);
    if (!path || !text) continue;
    const fm = asObject(entry.fm);
    const blocks = [...fencedQuizBlocks(text), ...fencedQuizBlocks(text, "quiz-definition")];
    for (let index = 0; index < blocks.length; index++) {
      let parsed;
      try {
        parsed = parseQuizBlock(blocks[index]);
      } catch (e) {
        continue;
      }
      if (!parsed.questions.length) continue;
      const id = str(parsed.id).trim() || `untitled-${rows.length + 1}`;
      const levels = {};
      const types = {};
      for (const question of parsed.questions) {
        const level = str(question.level).trim() || "Unlevelled";
        const type = str(question.type).trim() || "choice";
        levels[level] = (levels[level] || 0) + 1;
        types[type] = (types[type] || 0) + 1;
      }
      rows.push({
        path,
        id,
        title: str(parsed.questions[0].question).slice(0, 160),
        count: parsed.questions.length,
        levels,
        types,
        result: quizResult(fm.quizResults && fm.quizResults[id]),
      });
      if (rows.length >= MAX_QUIZ_ROWS) break;
    }
    if (rows.length >= MAX_QUIZ_ROWS) break;
  }
  const attempts = normalizeQuizAttempts(opts.attempts);
  const byQuiz = new Map();
  for (const attempt of attempts) {
    const key = `${attempt.path}::${attempt.id}`;
    const entry = byQuiz.get(key) || { count: 0, first: null, last: null };
    entry.count += 1;
    if (!entry.first || attempt.at < entry.first.at) entry.first = attempt;
    if (!entry.last || attempt.at >= entry.last.at) entry.last = attempt;
    byQuiz.set(key, entry);
  }
  for (const row of rows) {
    const entry = byQuiz.get(`${row.path}::${row.id}`);
    row.attempts = entry ? entry.count : 0;
    row.firstAttempt = entry ? entry.first.percentage : null;
    row.lastAttempt = entry ? entry.last.percentage : null;
  }
  const results = rows.map((row) => row.result).filter(Boolean);
  const firsts = [...byQuiz.values()].map((entry) => entry.first).filter(Boolean);
  const firstCorrect = firsts.reduce((sum, attempt) => sum + attempt.correct, 0);
  const firstTotal = firsts.reduce((sum, attempt) => sum + attempt.total, 0);
  const topicStats = {};
  for (const attempt of attempts) {
    const topic = attempt.topic || "General";
    if (!topicStats[topic]) topicStats[topic] = { correct: 0, total: 0 };
    topicStats[topic].correct += attempt.correct;
    topicStats[topic].total += attempt.total;
  }
  const topics = Object.entries(topicStats)
    .map(([topic, counts]) => ({ topic, correct: counts.correct, total: counts.total, percentage: Math.round((counts.correct / counts.total) * 100) }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
  const wrongCounts = new Map();
  for (const attempt of attempts) {
    for (const label of attempt.missed) wrongCounts.set(label, (wrongCounts.get(label) || 0) + 1);
  }
  const wrongAnswers = [...wrongCounts.entries()]
    .map(([question, count]) => ({ question, count }))
    .sort((a, b) => b.count - a.count || a.question.localeCompare(b.question))
    .slice(0, 10);
  const levels = {};
  const types = {};
  for (const row of rows) {
    for (const [key, count] of Object.entries(row.levels)) levels[key] = (levels[key] || 0) + count;
    for (const [key, count] of Object.entries(row.types)) types[key] = (types[key] || 0) + count;
  }
  return {
    rows: rows.slice(0, limit),
    stats: {
      quizzes: rows.length,
      questions: rows.reduce((sum, row) => sum + row.count, 0),
      withResults: results.length,
      passed: results.filter((result) => result.passed).length,
      average: results.length ? Math.round(results.reduce((sum, result) => sum + result.percentage, 0) / results.length) : 0,
      levels,
      types,
      attempts: attempts.length,
      firstAttempt: firstTotal ? Math.round((firstCorrect / firstTotal) * 100) : 0,
      topics,
      wrongAnswers,
    },
  };
}


/* ---- Course hub (Hold Course-style dashboard) --------------------------- */

function normalizeGrade(value) {
  const source = asObject(value);
  const course = boundedText(source.course, MAX_TITLE);
  const title = boundedText(source.title, MAX_TITLE);
  if (!course || !title) return null;
  const weight = numberValue(source.weight, 1);
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("grade", [course, title, source.date || "", source.score || 0]),
    course,
    title,
    score: clampInt(numberValue(source.score, 0), 0, 100),
    weight: Math.round(Math.max(0.1, Math.min(100, weight)) * 100) / 100,
    date: dayValue(source.date),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeCourseHub(value) {
  const source = asObject(value);
  const grades = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.grades) ? source.grades : []) {
    const grade = normalizeGrade(raw);
    if (!grade || seen.has(grade.id)) continue;
    seen.add(grade.id);
    grades.push(grade);
    if (grades.length >= MAX_GRADES) break;
  }
  return { enabled: enabledValue(value), grades };
}

function createGrade(input, now) {
  const source = asObject(input);
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeGrade({ ...source, createdAt: stamp });
}

function letterGrade(score) {
  const value = Number(score);
  if (!Number.isFinite(value)) return "—";
  if (value >= 90) return "A";
  if (value >= 80) return "B";
  if (value >= 70) return "C";
  if (value >= 60) return "D";
  return "F";
}

/** Combine the independent subject, lecture and grade data without writing any of it back. */
function courseDashboard(subjects, lectures, absences, grades, options) {
  const settings = options && options.settings ? options.settings : options;
  const courses = new Map();
  const ensure = (input) => {
    const info = courseIdentity.courseDetails(settings, input);
    const key = info.id || info.name.toLowerCase();
    if (!key) return null;
    if (!courses.has(key)) {
      courses.set(key, {
        name: info.name,
        courseId: info.id,
        id: info.id,
        color: info.color || "#7c9cf5",
        folder: info.folder || "",
        credits: info.credits,
        totalTopics: info.totalTopics,
        gradeRows: [],
        lectureRows: [],
        absenceRows: [],
      });
    }
    return courses.get(key);
  };
  for (const registered of courseIdentity.registryOf(settings)) ensure(registered);
  for (const subject of Array.isArray(subjects) ? subjects : []) {
    const course = ensure(subject && subject.name);
    if (!course) continue;
    const registered = courseIdentity.resolveCourse(settings, subject);
    if (!registered && /^#[0-9a-f]{6}$/i.test(str(subject.color))) course.color = str(subject.color).toLowerCase();
    if (!registered && str(subject.folder)) course.folder = str(subject.folder);
  }
  const lectureList = Array.isArray(lectures) ? lectures : [];
  const absenceList = Array.isArray(absences) ? absences : [];
  for (const lecture of lectureList) {
    const course = ensure(lecture && lecture.course);
    if (course) course.lectureRows.push(lecture);
  }
  for (const absence of absenceList) {
    const course = ensure(absence && absence.subject);
    if (course) course.absenceRows.push(absence);
  }
  for (const grade of Array.isArray(grades) ? grades : []) {
    const course = ensure(grade && grade.course);
    if (course) course.gradeRows.push(grade);
  }
  return [...courses.values()].map((course) => {
    const ownLectures = course.lectureRows.slice().sort((a, b) => b.date.localeCompare(a.date));
    const ownAbsences = course.absenceRows.slice().sort((a, b) => b.date.localeCompare(a.date));
    const ownGrades = course.gradeRows.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt);
    const weight = ownGrades.reduce((sum, grade) => sum + grade.weight, 0);
    const weighted = weight ? Math.round((ownGrades.reduce((sum, grade) => sum + grade.score * grade.weight, 0) / weight) * 10) / 10 : 0;
    return {
      name: course.name,
      course: course.name,
      courseId: course.courseId,
      id: course.id,
      color: course.color,
      folder: course.folder,
      credits: course.credits,
      totalTopics: course.totalTopics,
      lectures: ownLectures.length,
      absences: ownAbsences.length,
      lastLecture: ownLectures[0] || null,
      lastAbsence: ownAbsences[0] || null,
      grades: ownGrades,
      graded: ownGrades.length,
      weighted,
      letter: ownGrades.length ? letterGrade(weighted) : "—",
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---- Study tasks (Better Task-style planning and local reminders) -------- */

const MAX_TAGS = 4;
const MAX_TAG = 24;

/** One tag: no leading hash, no spaces, no doubled dashes, bounded length. */
function tagValue(value) {
  return str(value)
    .trim()
    .replace(/^#+/, "")
    .replace(/[\s,]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, MAX_TAG);
}

/** Tags from a list or a comma/space separated string; four at most, case-insensitively unique. */
function tagList(value) {
  const raw = Array.isArray(value) ? value : str(value).split(/[\s,]+/);
  const tags = [];
  const seen = new Set();
  for (const item of raw) {
    const tag = tagValue(item);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function priorityValue(value) {
  return str(value).trim().toLowerCase() === "high" ? "high" : "";
}

/** HH:MM for a task's due time, or "" when it has none. */
function timeValue(value) {
  const clean = str(value).trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(clean) ? clean : "";
}

/** The three narrow repeat rules: every day, every weekday, every week. */
function repeatValue(value) {
  const clean = str(value).trim().toLowerCase();
  if (clean === "daily" || clean === "weekly") return clean;
  if (clean === "weekday" || clean === "weekdays") return "weekday";
  return "";
}

function normalizeStudyTask(value) {
  const source = asObject(value);
  const title = boundedText(source.title, MAX_TITLE);
  if (!title) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("task", [title, source.course || "", source.due || "", source.createdAt || 0]),
    title,
    course: boundedText(source.course, MAX_TITLE),
    tags: tagList(source.tags),
    due: dayValue(source.due),
    time: timeValue(source.time),
    done: source.done === true,
    doneAt: dayValue(source.doneAt),
    priority: priorityValue(source.priority),
    repeat: repeatValue(source.repeat),
    source: boundedText(source.source, 40) || "manual",
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeStudyTasks(value) {
  const source = asObject(value);
  const tasks = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.tasks) ? source.tasks : []) {
    const task = normalizeStudyTask(raw);
    if (!task || seen.has(task.id)) continue;
    seen.add(task.id);
    tasks.push(task);
    if (tasks.length >= MAX_TASKS) break;
  }
  return {
    enabled: enabledValue(value),
    tasks,
    mirrorNote: boundedText(source.mirrorNote, 200),
    agenda: source.agenda === true,
  };
}

function createStudyTask(input, now) {
  const source = asObject(input);
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeStudyTask({ ...source, createdAt: stamp });
}

/** Generate one task per topic pass and spread them evenly before the exam. */
function planExamTasks(input, today, now) {
  const source = asObject(input);
  const course = boundedText(source.course, MAX_TITLE);
  const exam = dayValue(source.examDate);
  const start = dayValue(source.startDate) || dayValue(today) || localDate();
  if (!course || !exam || exam <= start) return [];
  const rawTopics = Array.isArray(source.topics) ? source.topics : str(source.topics).split(/\n|,/);
  const topics = rawTopics.map((topic) => boundedText(typeof topic === "string" ? topic : topic && topic.name, MAX_TITLE)).filter(Boolean);
  if (!topics.length) return [];
  const passes = clampInt(numberValue(source.passes, 2), 1, 3);
  const last = addDays(exam, -1);
  const days = [];
  for (let day = start; day && day <= last; day = addDays(day, 1)) days.push(day);
  if (!days.length) return [];
  const total = Math.min(MAX_TASKS, topics.length * passes);
  const tasks = [];
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  for (let index = 0; index < total; index++) {
    const pass = Math.floor(index / topics.length) + 1;
    const topic = topics[index % topics.length];
    const due = days[Math.min(days.length - 1, Math.floor((index * days.length) / total))];
    tasks.push(normalizeStudyTask({
      title: passes === 1 ? `Study ${topic}` : `Study ${topic} (pass ${pass})`,
      course,
      due,
      source: "exam",
      createdAt: stamp + index,
    }));
  }
  return tasks.filter(Boolean);
}

function isHighPriority(task) {
  return !!task && priorityValue(task.priority) === "high";
}

/** Open-task order: high priority first, then due date, then oldest. */
function compareStudyTasks(a, b) {
  const left = a || {};
  const right = b || {};
  const priority = (isHighPriority(right) ? 1 : 0) - (isHighPriority(left) ? 1 : 0);
  if (priority) return priority;
  return (left.due || "9999-12-31").localeCompare(right.due || "9999-12-31") || (left.createdAt || 0) - (right.createdAt || 0);
}

/** A YYYY-MM-DD day as a UTC millisecond stamp, for whole-day arithmetic. */
function dayNumber(day) {
  const text = dayValue(day);
  if (!text) return NaN;
  const [year, month, date] = text.split("-").map(Number);
  return Date.UTC(year, month - 1, date);
}

/** The next Monday-to-Friday day after this one: Friday and the weekend land on Monday. */
function nextWeekday(day) {
  let next = addDays(day, 1);
  for (let step = 0; next && step < 7; step++) {
    const [year, month, date] = next.split("-").map(Number);
    const weekday = new Date(year, month - 1, date).getDay();
    if (weekday !== 0 && weekday !== 6) return next;
    next = addDays(next, 1);
  }
  return next;
}

/**
 * Next instance for a repeating task finished today: daily +1, every weekday
 * skips the weekend, weekly +7 (so it keeps the weekday of its due date). The
 * due time, course, tags and priority come along; the finished task keeps its
 * own row, so the same completion can never schedule two successors.
 */
function repeatFollowUp(task, today) {
  const source = task && typeof task === "object" ? task : null;
  const repeat = source ? repeatValue(source.repeat) : "";
  if (!repeat || source.done !== true) return null;
  const day = dayValue(today) || localDate();
  // Advance from the due date, not from today, so an overdue weekly task keeps
  // the weekday it was set on. daily and weekly land strictly after today, and
  // no rule schedules an instance in the past; a weekday rule may land on today
  // itself, because today is a real instance when it is the next weekday (a
  // Friday or weekend due date finished on Monday keeps that Monday).
  const base = dayValue(source.due) || day;
  let due = "";
  if (repeat === "weekly") {
    const gap = Math.floor((dayNumber(day) - dayNumber(base)) / 86400000);
    due = addDays(base, 7 * (gap < 0 ? 1 : Math.floor(gap / 7) + 1));
  } else if (repeat === "daily") {
    due = addDays(base > day ? base : day, 1);
  } else {
    // The next weekday after the due date is the next instance, and it may be
    // today. Only a natural date already in the past rolls forward, and then
    // strictly past today so a long-overdue rule never lands on a finished day.
    const natural = nextWeekday(base);
    due = !natural ? "" : natural >= day ? natural : nextWeekday(day);
  }
  if (!due) return null;
  return {
    title: source.title,
    course: source.course,
    tags: Array.isArray(source.tags) ? source.tags.slice() : [],
    due,
    time: str(source.time),
    priority: priorityValue(source.priority),
    repeat,
    source: "repeat",
  };
}

/** True when an open copy of this successor is already queued. */
function hasFollowUp(tasks, followUp) {
  const wanted = followUp && typeof followUp === "object" ? followUp : {};
  return (Array.isArray(tasks) ? tasks : []).some(
    (task) =>
      task &&
      !task.done &&
      str(task.title) === str(wanted.title) &&
      dayValue(task.due) === dayValue(wanted.due) &&
      repeatValue(task.repeat) === repeatValue(wanted.repeat)
  );
}

const AGENDA_SECTION_CAP = 20;

function agendaDayTitle(key) {
  const day = dayValue(key);
  if (!day) return "";
  const [year, month, date] = day.split("-").map(Number);
  const at = new Date(year, month - 1, date, 12);
  if (Number.isNaN(at.getTime())) return day;
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return `${names[at.getDay()]}, ${MONTH_SHORT[month - 1]} ${date}`;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function compareAgendaTasks(a, b) {
  const dueA = dayValue(a && a.due) || "\uffff";
  const dueB = dayValue(b && b.due) || "\uffff";
  if (dueA !== dueB) return dueA < dueB ? -1 : 1;
  const timeA = str(a && a.time);
  const timeB = str(b && b.time);
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;
  return str(a && a.title).localeCompare(str(b && b.title));
}

/**
 * Group open plugin tasks into an agenda: overdue, today, one section per
 * upcoming day, later, no-date, then today's done tasks. Later and no-date
 * sections are capped at AGENDA_SECTION_CAP with a total count. Pure.
 */
function agendaSections(tasks, today) {
  const day = dayValue(today) || localDate();
  const open = (Array.isArray(tasks) ? tasks : []).filter((task) => task && !task.done);
  const doneToday = (Array.isArray(tasks) ? tasks : []).filter((task) => task && task.done && (!task.doneAt || task.doneAt === day));
  const overdue = open.filter((task) => dayValue(task.due) && dayValue(task.due) < day).sort(compareAgendaTasks);
  const dueToday = open.filter((task) => dayValue(task.due) === day).sort(compareAgendaTasks);
  const upcoming = new Map();
  for (const task of open) {
    const due = dayValue(task.due);
    if (!due || due <= day) continue;
    if (!upcoming.has(due)) upcoming.set(due, []);
    upcoming.get(due).push(task);
  }
  const upcomingDays = [...upcoming.keys()].sort();
  const sections = [];
  if (overdue.length) sections.push({ id: "overdue", title: "Overdue", titleKey: "study-workspace_agenda_overdue", tasks: overdue, total: overdue.length });
  if (dueToday.length) sections.push({ id: "today", title: "Today", titleKey: "study-workspace_agenda_today", tasks: dueToday, total: dueToday.length });
  for (const key of upcomingDays.slice(0, 7)) {
    const rows = upcoming.get(key).sort(compareAgendaTasks);
    sections.push({ id: `day-${key}`, title: agendaDayTitle(key), key, tasks: rows, total: rows.length });
  }
  const laterKeys = upcomingDays.slice(7);
  const later = laterKeys.flatMap((key) => upcoming.get(key)).sort(compareAgendaTasks);
  if (later.length) {
    sections.push({ id: "later", title: "Later", titleKey: "study-workspace_agenda_later", tasks: later.slice(0, AGENDA_SECTION_CAP), total: later.length, capped: later.length > AGENDA_SECTION_CAP });
  }
  const noDate = open.filter((task) => !dayValue(task.due)).sort(compareAgendaTasks);
  if (noDate.length) {
    sections.push({ id: "nodate", title: "No date", titleKey: "study-workspace_agenda_nodate", tasks: noDate.slice(0, AGENDA_SECTION_CAP), total: noDate.length, capped: noDate.length > AGENDA_SECTION_CAP });
  }
  if (doneToday.length) sections.push({ id: "done", title: "Done today", titleKey: "study-workspace_agenda_done", tasks: doneToday.slice().sort(compareAgendaTasks), total: doneToday.length });
  return sections;
}

function taskSummary(tasks, today) {
  const day = dayValue(today) || localDate();
  const list = Array.isArray(tasks) ? tasks : [];
  const open = list.filter((task) => !task.done).sort(compareStudyTasks);
  return {
    total: list.length,
    open: open.length,
    done: list.length - open.length,
    overdue: open.filter((task) => task.due && task.due < day).length,
    dueToday: open.filter((task) => task.due === day).length,
    upcoming: open.filter((task) => !task.due || task.due > day).length,
    next: open[0] || null,
  };
}

function dueStudyTasks(tasks, today) {
  const day = dayValue(today) || localDate();
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => !task.done && task.due && task.due <= day)
    .sort((a, b) => a.due.localeCompare(b.due) || a.createdAt - b.createdAt);
}

/* ---- Selection annotations (Pick Me-style note index) ------------------- */

function normalizeAnnotation(value) {
  const source = asObject(value);
  const quote = boundedText(source.quote, MAX_TEXT);
  if (!quote) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("annotation", [source.sourcePath || "", quote, source.createdAt || 0]),
    sourcePath: boundedText(source.sourcePath, 500),
    quote,
    question: boundedText(source.question, MAX_TEXT),
    answer: boundedText(source.answer, MAX_TEXT),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeAnnotations(value) {
  const source = asObject(value);
  const annotations = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.annotations) ? source.annotations : []) {
    const annotation = normalizeAnnotation(raw);
    if (!annotation || seen.has(annotation.id)) continue;
    seen.add(annotation.id);
    annotations.push(annotation);
    if (annotations.length >= MAX_ANNOTATIONS) break;
  }
  return { enabled: enabledValue(value), annotations };
}

function createAnnotation(input, now) {
  const source = asObject(input);
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeAnnotation({ ...source, createdAt: stamp });
}

/* ---- Deep Notes (guided Socratic sessions) ----------------------------- */

function normalizeDeepNotesSession(value) {
  const source = asObject(value);
  const topic = boundedText(source.topic, MAX_TITLE);
  if (!topic) return null;
  const answers = {};
  const rawAnswers = asObject(source.answers);
  for (const step of SOCRATIC_STEPS) answers[step.key] = boundedText(rawAnswers[step.key] || source[step.key], MAX_TEXT);
  const step = clampInt(numberValue(source.step, 0), 0, SOCRATIC_STEPS.length);
  const completed = source.completed === true || step >= SOCRATIC_STEPS.length;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("socratic", [topic, source.createdAt || 0]),
    topic,
    course: boundedText(source.course, MAX_TITLE),
    step: completed ? SOCRATIC_STEPS.length : step,
    answers,
    completed,
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
    updatedAt: Math.max(0, Math.round(numberValue(source.updatedAt, 0))),
  };
}

function normalizeDeepNotes(value) {
  const source = asObject(value);
  const sessions = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.sessions) ? source.sessions : []) {
    const session = normalizeDeepNotesSession(raw);
    if (!session || seen.has(session.id)) continue;
    seen.add(session.id);
    sessions.push(session);
    if (sessions.length >= MAX_SOCRATIC) break;
  }
  return { enabled: enabledValue(value), sessions };
}

function createDeepNotesSession(input, now) {
  const source = asObject(input);
  const topic = boundedText(source.topic, MAX_TITLE);
  if (!topic) return null;
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeDeepNotesSession({ ...source, id: idFor("socratic", [topic, source.course || "", stamp]), createdAt: stamp, updatedAt: stamp });
}

function deepNotesStepKey(step) {
  return SOCRATIC_STEPS[clampInt(numberValue(step, 0), 0, SOCRATIC_STEPS.length - 1)].key;
}


/* ---- Retention forecast (read-only Retain-style view) ------------------ */

function retentionForecast(cards, options) {
  const opts = options && typeof options === "object" ? options : {};
  const today = dayValue(opts.today) || localDate();
  const days = clampInt(numberValue(opts.days, 30), 1, 90);
  const list = (Array.isArray(cards) ? cards : []).filter((card) => card && card.fm);
  const forecast = [];
  const counts = new Map();
  for (let offset = 0; offset < days; offset++) {
    const date = addDays(today, offset);
    forecast.push({ date, count: 0 });
    counts.set(date, 0);
  }
  const rows = [];
  let due = 0;
  let fresh = 0;
  let scheduled = 0;
  let overdue = 0;
  for (const card of list) {
    const fm = asObject(card.fm);
    const attempts = Math.max(0, Math.round(numberValue(fm.attempts, 0)));
    const rawDue = str(fm.next_review || fm.due).slice(0, 10);
    const cardDue = dayValue(rawDue);
    const isNew = attempts === 0;
    const isDue = isNew || !cardDue || cardDue <= today;
    if (isNew) fresh++;
    if (isDue) due++;
    if (!isNew && !isDue) scheduled++;
    if (cardDue && cardDue < today && !isNew) overdue++;
    if (isDue) {
      const key = today;
      counts.set(key, (counts.get(key) || 0) + 1);
    } else if (cardDue && counts.has(cardDue)) {
      counts.set(cardDue, (counts.get(cardDue) || 0) + 1);
    }
    rows.push({
      path: str(card.file && card.file.path),
      deck: str(card.deck) || "Unsorted",
      course: str(card.course),
      due: isDue ? today : cardDue,
      attempts,
      fresh: isNew,
    });
  }
  for (const entry of forecast) entry.count = counts.get(entry.date) || 0;
  return {
    total: list.length,
    due,
    fresh,
    scheduled,
    overdue,
    forecast,
    rows: rows.sort((a, b) => (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31") || a.path.localeCompare(b.path)),
  };
}

/* ---- Vocabulary dictionary (FSRS Vocabulary-style local module) -------- */

function normalizeVocabWord(value) {
  const source = asObject(value);
  const term = boundedText(source.term, MAX_TITLE);
  if (!term) return null;
  return {
    id: str(source.id).trim().slice(0, 160) || idFor("vocab", [term, source.definition || "", source.createdAt || 0]),
    term,
    definition: boundedText(source.definition, MAX_TEXT),
    example: boundedText(source.example, MAX_TEXT),
    media: boundedText(source.media, 500),
    language: boundedText(source.language, MAX_TITLE),
    due: dayValue(source.due),
    interval: clampInt(numberValue(source.interval, 0), 0, 3650),
    reviews: Math.max(0, Math.round(numberValue(source.reviews, 0))),
    correct: clampInt(numberValue(source.correct, 0), 0, Math.max(0, Math.round(numberValue(source.reviews, 0)))),
    streak: Math.max(0, Math.round(numberValue(source.streak, 0))),
    lapses: Math.max(0, Math.round(numberValue(source.lapses, 0))),
    lastGrade: ["again", "hard", "good", "easy"].includes(str(source.lastGrade)) ? str(source.lastGrade) : "",
    last: dayValue(source.last),
    createdAt: Math.max(0, Math.round(numberValue(source.createdAt, 0))),
  };
}

function normalizeVocabulary(value) {
  const source = asObject(value);
  const words = [];
  const seen = new Set();
  for (const raw of Array.isArray(source.words) ? source.words : []) {
    const word = normalizeVocabWord(raw);
    if (!word || seen.has(word.id)) continue;
    seen.add(word.id);
    words.push(word);
    if (words.length >= MAX_VOCAB) break;
  }
  return { enabled: enabledValue(value), words };
}

function createVocabWord(input, now) {
  const source = asObject(input);
  const stamp = Math.max(0, Math.round(numberValue(now, Date.now())));
  return normalizeVocabWord({ ...source, createdAt: stamp });
}

function looksLikeMedia(value) {
  return /^(?:!?\[\[|https?:\/\/)/i.test(value) || /\.(?:png|jpe?g|gif|webp|svg|mp3|wav|m4a|mp4|pdf)$/i.test(value);
}

/** Parse `term | definition | example | media` or `term :: definition` lines. */
function parseVocabLines(text) {
  const words = [];
  const issues = [];
  const lines = str(text).replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s*\|\s*|\s*::\s*/).map((part) => part.trim());
    if (parts.length < 2 || !parts[0] || !parts[1]) {
      issues.push(t("study-workspace_0015", { line: index + 1 }));
      continue;
    }
    const word = { term: parts[0], definition: parts[1] };
    if (parts[2]) word.example = parts[2];
    if (parts[3] && looksLikeMedia(parts[3])) word.media = parts[3];
    else if (parts.length > 3) word.example = [parts[2], ...parts.slice(3)].filter(Boolean).join(" | ");
    words.push(word);
  }
  return { words, issues };
}

function reviewVocabWord(word, grade, today) {
  const previous = word && typeof word === "object" ? word : {};
  const key = str(previous.id).trim();
  if (!key) return null;
  const day = dayValue(today) || localDate();
  const value = ["again", "hard", "good", "easy"].includes(str(grade).toLowerCase()) ? str(grade).toLowerCase() : "good";
  const current = Number(previous.interval) || 0;
  let interval = 1;
  if (value === "hard") interval = Math.max(1, current);
  else if (value === "good") interval = VOCAB_LADDER[Math.min(VOCAB_LADDER.length - 1, Math.max(0, VOCAB_LADDER.indexOf(current) + 1))] || 1;
  else if (value === "easy") interval = VOCAB_LADDER[Math.min(VOCAB_LADDER.length - 1, Math.max(0, VOCAB_LADDER.indexOf(current) + 2))] || 3;
  const reviews = Math.max(0, Number(previous.reviews) || 0) + 1;
  const correct = value === "again"
    ? Math.max(0, Number(previous.correct) || 0)
    : Math.min(reviews, Math.max(0, Number(previous.correct) || 0) + 1);
  const streak = value === "again" ? 0 : Math.max(0, Number(previous.streak) || 0) + 1;
  const lapses = Math.max(0, Number(previous.lapses) || 0) + (value === "again" ? 1 : 0);
  return {
    ...previous,
    due: addDays(day, interval),
    interval,
    reviews,
    correct,
    streak,
    lapses,
    lastGrade: value,
    last: day,
  };
}

function vocabSummary(words, today) {
  const day = dayValue(today) || localDate();
  const list = Array.isArray(words) ? words : [];
  const reviews = list.reduce((sum, word) => sum + Math.max(0, Number(word.reviews) || 0), 0);
  const correct = list.reduce((sum, word) => sum + Math.max(0, Number(word.correct) || 0), 0);
  return {
    total: list.length,
    due: list.filter((word) => !word.due || word.due <= day).length,
    fresh: list.filter((word) => !Number(word.reviews)).length,
    learned: list.filter((word) => Number(word.reviews) > 0).length,
    reviews,
    correct,
    accuracy: reviews ? Math.round((correct / reviews) * 100) : 0,
    withMedia: list.filter((word) => !!word.media).length,
  };
}

function normalizeRetention(value) {
  return { enabled: enabledValue(value) };
}

function normalizeStudyWorkspaceSettings(value) {
  const source = asObject(value);
  return {
    feynmanLearning: normalizeFeynmanSettings(source.feynmanLearning),
    recallScheduler: normalizeRecallScheduler(source.recallScheduler),
    lerntracker: normalizePlanner(source.lerntracker),
    studyFlow: normalizeStudyFlow(source.studyFlow),
    subjectManager: normalizeSubjectManager(source.subjectManager),
    quizIndex: normalizeQuizIndex(source.quizIndex),
    courseHub: normalizeCourseHub(source.courseHub),
    studyTasks: normalizeStudyTasks(source.studyTasks),
    annotations: normalizeAnnotations(source.annotations),
    deepNotes: normalizeDeepNotes(source.deepNotes),
    retention: normalizeRetention(source.retention),
    vocabulary: normalizeVocabulary(source.vocabulary),
    readAloud: readAloud.normalizeReadAloudSettings(source.readAloud),
    lectureCompiler: lectureCompiler.normalizeLectureCompilerSettings(source.lectureCompiler),
    courseHealth: courseHealth.normalizeCourseHealthSettings(source.courseHealth),
    audioBookmarks: audioBookmarks.normalizeAudioBookmarkSettings(source.audioBookmarks),
    feynmanAi: feynmanAi.normalizeFeynmanAiSettings(source.feynmanAi),
    pdfAnnotationIndex: pdfAnnotationIndex.normalizePdfAnnotationIndexSettings(source.pdfAnnotationIndex),
    readingLibrary: readingLibrary.normalizeLibrary(source.readingLibrary),
    timeBlocks: timeBlocks.normalizeTimeBlocks(source.timeBlocks),
    citations: citations.normalizeCitationSettings(source.citations),
  };
}

module.exports = {
  FEYNMAN_DIMENSIONS,
  FEYNMAN_KEYS,
  FEYNMAN_STEPS,
  FLOW_STATUSES,
  MAX_ABSENCES,
  MAX_EXCERPTS,
  MAX_ANNOTATIONS,
  MAX_FEYNMAN,
  MAX_GRADES,
  MAX_PLANS,
  MAX_SOCRATIC,
  MAX_TASKS,
  MAX_VOCAB,
  VOCAB_LADDER,
  MAX_QUIZ_ROWS,
  MAX_SUBJECTS,
  MAX_TOPICS,
  RECALL_MODES,
  SOCRATIC_STEPS,
  allocatePlan,
  buildQuizAttempt,
  collectQuizIndex,
  normalizeQuizAttempts,
  courseDashboard,
  createAbsence,
  normalizeAbsence,
  createAnnotation,
  createDeepNotesSession,
  createFeynmanSession,
  createFlowExcerpt,
  createGrade,
  createPlannerPlan,
  compareStudyTasks,
  createStudyTask,
  createSubject,
  createSubjectProject,
  createVocabWord,
  daysBetween,
  deepNotesStepKey,
  dueStudyTasks,
  isHighPriority,
  letterGrade,
  normalizeVocabWord,
  normalizeVocabulary,
  feynmanAverage,
  feynmanStepKey,
  feynmanWeakPoints,
  flowStats,
  normalizeAnnotations,
  normalizeCourseHub,
  normalizeDeepNotes,
  normalizeDeepNotesSession,
  normalizeFeynmanSession,
  normalizeFeynmanSettings,
  normalizeFlowExcerpt,
  normalizeGrade,
  normalizePlanner,
  normalizeQuizIndex,
  normalizeRecallScheduler,
  normalizeRetention,
  normalizeStudyFlow,
  parseVocabLines,
  retentionForecast,
  reviewVocabWord,
  normalizeStudyTask,
  normalizeStudyTasks,
  normalizeStudyWorkspaceSettings,
  normalizeSubjectManager,
  parseRecallUnits,
  planExamTasks,
  priorityValue,
  planProgress,
  planSummary,
  recallDueUnits,
  recallStats,
  hasFollowUp,
  agendaSections,
  agendaDayTitle,
  nextWeekday,
  repeatFollowUp,
  repeatValue,
  reviewRecallUnit,
  subjectSummary,
  tagList,
  tagValue,
  taskSummary,
  timeBlocks,
  vocabSummary,
};
