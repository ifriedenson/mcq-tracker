"use strict";
/*
 * Progress dashboard data. Pure helpers over question notes, cards and the study log,
 * so the Insights page and the tests share one calculation. Everything stays local.
 */
const { str } = require("./util");
const { isDue } = require("./filters");
const { isStudyable } = require("./study-status");
const { computeStats, creditSummary, overallStats, parseHistory, weakestRow } = require("./stats");
const { studySummary } = require("./focus");
const { courseKey, knowledgeSummary } = require("./analytics");
const courseIdentity = require("./course-identity");
const { creditOf } = require("./history");
const fsrs = require("./fsrs");
const fsrsLib = require("./fsrs-lib");
const { t, tp } = require("./strings");

/** Mastery bands for one question, weakest first. Untried notes stay visible at the start. */
const MASTERY_BANDS = [
  { id: "untried", get label() { return t("progress_0001"); } },
  { id: "weak", get label() { return t("progress_0002"); } },
  { id: "developing", get label() { return t("progress_0003"); } },
  { id: "strong", get label() { return t("progress_0004"); } },
  { id: "mastered", get label() { return t("progress_0005"); } },
];

/** The finite mastery windows the page offers. 0 means all time. */
const MASTERY_WINDOWS = [7, 30];

/** Kept beside the counts so Today, Progress and the embed explain the same pool rule. */
/** Read at render time so a language switch reaches every place that shows it. */
function masteryPoolNote() {
  return t("progress-pool_0001");
}

function dayKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function normalizeDay(value) {
  if (value instanceof Date) return dayKey(value);
  const text = str(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : dayKey(new Date());
}

function mondayOf(value) {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

/** 0 (all time) or a finite window up to one year. Anything else falls back to all time. */
function masteryWindowDays(value) {
  const days = Math.round(Number(value) || 0);
  return days > 0 && days <= 365 ? days : 0;
}

/** The inclusive first day of a window that ends today. */
function masterySince(today, days) {
  return dayKey(addDays(new Date(`${normalizeDay(today)}T00:00:00`), -(days - 1)));
}

/** All-time accuracy from the counters, or windowed accuracy from dated history rows. */
function accuracyOf(question, options) {
  const opts = options || {};
  const days = masteryWindowDays(opts.days);
  if (days) {
    const today = normalizeDay(opts.today);
    const since = masterySince(today, days);
    let attempts = 0;
    let credit = 0;
    for (const entry of parseHistory(question && question.fm && question.fm.history)) {
      const day = str(entry.when).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < since || day > today) continue;
      if (entry.result !== "correct" && entry.result !== "incorrect" && entry.score === null) continue;
      attempts++;
      credit += creditOf(entry);
    }
    return attempts ? credit / attempts : null;
  }
  const summary = creditSummary(question && question.fm);
  return summary.attempts ? summary.credit / summary.attempts : null;
}

/**
 * Current FSRS recall for a question, when its scheduler is FSRS and the stored
 * state has a stability estimate. Non-FSRS notes return null rather than a
 * guessed value, so the ladder/SM-2 behavior stays exactly as it was.
 */
function memoryOf(question, options) {
  const opts = options || {};
  const fm = question && question.fm;
  if (!fm || fm.scheduler !== "fsrs") return null;
  const state = fsrs.decodeSrs(fm.srs);
  if (!state || !(state.stability > 0) || !(state.last_review instanceof Date)) return null;
  const today = normalizeDay(opts.today);
  const at = new Date(`${today}T12:00:00`);
  if (isNaN(at.getTime())) return null;
  const elapsed = Math.max(0, (at.getTime() - state.last_review.getTime()) / 86400000);
  const retrievability = fsrsLib.forgetting_curve(fsrsLib.default_w, elapsed, state.stability);
  return {
    retrievability: Math.max(0, Math.min(1, Number(retrievability) || 0)),
    stability: state.stability,
    elapsedDays: Math.round(elapsed * 100) / 100,
    lastReview: dayKey(state.last_review),
  };
}

/**
 * untried | weak (<60%) | developing (60–79%) | strong (80–99%) | mastered
 * (100% and current FSRS recall at least 90%). FSRS memory can hold a perfect
 * historical score at Strong; it never promotes a weaker accuracy band.
 */
function masteryBandOf(question, options) {
  const accuracy = accuracyOf(question, options);
  if (accuracy === null) return "untried";
  const memory = memoryOf(question, options);
  if (accuracy >= 1) return memory && memory.retrievability < 0.9 ? "strong" : "mastered";
  if (accuracy >= 0.8) return "strong";
  if (accuracy >= 0.6) return "developing";
  return "weak";
}

/** Counts and shares for each band. A question with no attempts counts as untried. */
function buildMastery(questions, options) {
  const opts = options || {};
  const list = Array.isArray(questions) ? questions : [];
  const days = masteryWindowDays(opts.days);
  const today = normalizeDay(opts.today);
  const counts = new Map(MASTERY_BANDS.map((band) => [band.id, 0]));
  let memoryAware = 0;
  let memoryHeld = 0;
  for (const question of list) {
    const id = masteryBandOf(question, { days, today });
    counts.set(id, (counts.get(id) || 0) + 1);
    const memory = memoryOf(question, { today });
    if (!memory) continue;
    memoryAware++;
    if (accuracyOf(question, { days, today }) >= 1 && memory.retrievability < 0.9) memoryHeld++;
  }
  const total = list.length;
  const bands = MASTERY_BANDS.map((band) => {
    const count = counts.get(band.id) || 0;
    const label = days && band.id === "untried" ? t("progress-recent_0001") : band.label;
    return { id: band.id, label, count, pct: total ? count / total : 0 };
  });
  const tried = total - (counts.get("untried") || 0);
  return {
    total,
    tried,
    mastered: counts.get("mastered") || 0,
    bands,
    days,
    since: days ? masterySince(today, days) : "",
    memoryAware,
    memoryHeld,
  };
}

/**
 * Mastered questions now against the previous window of the same length.
 * All time compares the last 7 days with the 7 days before it. A previous
 * window with no attempts is not a useful baseline, so callers can say so.
 */
function buildMasteryTrend(questions, options) {
  const opts = options || {};
  const today = normalizeDay(opts.today);
  const selected = masteryWindowDays(opts.days);
  const days = selected || 7;
  const current = buildMastery(questions, { days, today });
  const previousEnd = dayKey(addDays(new Date(`${today}T00:00:00`), -days));
  const previous = buildMastery(questions, { days, today: previousEnd });
  const delta = current.mastered - previous.mastered;
  return {
    days,
    allTime: !selected,
    current,
    previous,
    delta,
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
    hasComparison: previous.tried > 0,
  };
}

/** A plain-language one-line summary of a mastery trend. */
function masteryTrendText(trend) {
  if (!trend) return "";
  const previous = t("progress_0006", { days: trend.days });
  if (!trend.hasComparison) return t("progress_0007", { previous });
  const period = trend.allTime ? t("progress_0009") : "";
  if (!trend.delta) return t("progress_0008", { period, previous });
  const signed = `${trend.delta > 0 ? "+" : ""}${trend.delta}`;
  return t("progress_0010", { signed, period, previous });
}

function registryCourses(courses) {
  return courseIdentity.registryOf(courses);
}

function registryLabel(course) {
  return str(course && (course.name || course.code)).trim();
}

/**
 * Distinct course scopes for the mastery picker, sorted. The calendar registry
 * is included first, so a registered subject is selectable even before a note
 * has a `course` property. Registered aliases and codes resolve to one name.
 */
function masteryScopes(questions, courses) {
  const registry = registryCourses(courses);
  const seen = new Map();
  const add = (value) => {
    const label = str(value).trim();
    if (!label) return;
    const resolved = courseIdentity.resolveCourse(registry, label);
    const display = resolved ? registryLabel(resolved) : label;
    const key = resolved
      ? `registry:${courseIdentity.normalizeText(resolved.id || resolved.name || resolved.code)}`
      : `raw:${courseKey(label)}`;
    if (!key.endsWith(":") && !seen.has(key)) seen.set(key, display);
  };
  for (const course of registry) add(registryLabel(course));
  for (const question of Array.isArray(questions) ? questions : []) add(question.fm && question.fm.course);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The questions inside one course scope. An empty scope means every question. */
function scopeQuestions(questions, scope, courses) {
  const list = Array.isArray(questions) ? questions : [];
  const value = str(scope).trim();
  if (!value) return list;
  const registry = registryCourses(courses);
  if (registry.length) {
    return list.filter((question) => courseIdentity.sameCourse(registry, question.fm && question.fm.course, value));
  }
  const key = courseKey(value);
  return key ? list.filter((question) => courseKey(question.fm && question.fm.course) === key) : list;
}

/** Questions in one mastery band. An unknown band returns nothing rather than guessing. */
function bandQuestions(questions, band, options) {
  if (!MASTERY_BANDS.some((entry) => entry.id === band)) return [];
  const opts = options || {};
  const days = masteryWindowDays(opts.days);
  const today = normalizeDay(opts.today);
  return (Array.isArray(questions) ? questions : []).filter((question) => masteryBandOf(question, { days, today }) === band);
}

/** Monday-first study weeks, oldest first. Attempts come from history; minutes from the study log. */
function buildWeeks(questions, sessions, today, count) {
  const weeks = Math.max(1, Math.min(26, Math.round(Number(count) || 4)));
  const todayKey = normalizeDay(today);
  const first = mondayOf(new Date(`${todayKey}T00:00:00`));
  first.setDate(first.getDate() - 7 * (weeks - 1));
  const rows = Array.from({ length: weeks }, (_value, index) => {
    const start = addDays(first, index * 7);
    return { start: dayKey(start), attempts: 0, correct: 0, credit: 0, accuracy: null, minutes: 0, activeDays: 0, days: new Set() };
  });
  const indexOf = (day) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > todayKey) return -1;
    const index = Math.round((mondayOf(new Date(`${day}T00:00:00`)) - first) / (7 * 86400000));
    return index >= 0 && index < rows.length ? index : -1;
  };
  for (const question of Array.isArray(questions) ? questions : []) {
    for (const entry of parseHistory(question.fm && question.fm.history)) {
      const day = str(entry.when).slice(0, 10);
      const index = indexOf(day);
      if (index < 0) continue;
      rows[index].attempts++;
      if (entry.result === "correct") rows[index].correct++;
      rows[index].credit += creditOf(entry);
      rows[index].days.add(day);
    }
  }
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const day = str(session.date).slice(0, 10);
    const index = indexOf(day);
    if (index < 0) continue;
    rows[index].minutes += Math.max(0, Number(session.minutes) || 0);
    rows[index].days.add(day);
  }
  return rows.map((row) => {
    const { days, ...rest } = row;
    return {
      ...rest,
      accuracy: row.attempts ? row.credit / row.attempts : null,
      activeDays: days.size,
    };
  });
}

/** This week against last week. Deltas are null until there is a previous week to compare. */
function buildMomentum(weeks) {
  const list = Array.isArray(weeks) ? weeks : [];
  const current = list.length ? list[list.length - 1] : null;
  const previous = list.length > 1 ? list[list.length - 2] : null;
  if (!current) return null;
  const accuracyDelta = previous && current.accuracy !== null && previous.accuracy !== null ? Math.round((current.accuracy - previous.accuracy) * 100) : null;
  return {
    current,
    previous,
    attemptsDelta: previous ? current.attempts - previous.attempts : null,
    minutesDelta: previous ? current.minutes - previous.minutes : null,
    accuracyDelta,
  };
}

/** Practice accuracy and study minutes per course, largest first. A course with no questions still shows its time. */
function buildCourses(questions, sessions, limit) {
  const rows = new Map();
  const ensure = (label) => {
    const name = str(label).trim() || "No course";
    const key = courseKey(name) || "nocourse";
    if (!rows.has(key)) rows.set(key, { course: name, notes: 0, seen: 0, attempts: 0, correct: 0, credit: 0, minutes: 0 });
    return rows.get(key);
  };
  for (const question of Array.isArray(questions) ? questions : []) {
    const row = ensure(question.fm && question.fm.course);
    row.notes++;
    const summary = creditSummary(question.fm);
    if (summary.attempts) row.seen++;
    row.attempts += summary.attempts;
    row.correct += summary.correct;
    row.credit += summary.credit;
  }
  for (const session of Array.isArray(sessions) ? sessions : []) {
    ensure(session.course).minutes += Math.max(0, Number(session.minutes) || 0);
  }
  const out = [...rows.values()].map((row) => ({
    ...row,
    accuracy: row.attempts ? row.credit / row.attempts : null,
  }));
  out.sort((a, b) => b.notes - a.notes || b.minutes - a.minutes || a.course.localeCompare(b.course));
  return out.slice(0, Math.max(1, Math.round(Number(limit) || 6)));
}

/** Counts behind the next-step buttons. Hidden items are reported, never queued. */
function buildNext(questions, cards, today) {
  const visible = (Array.isArray(questions) ? questions : []).filter((question) => isStudyable(question.fm, today));
  const visibleCards = (Array.isArray(cards) ? cards : []).filter((card) => isStudyable(card.fm, today));
  return {
    due: visible.filter((question) => isDue(question.fm, today)).length,
    fresh: visible.filter((question) => !Number(question.fm && question.fm.attempts)).length,
    hidden: (Array.isArray(questions) ? questions : []).length - visible.length,
    dueCards: visibleCards.filter((card) => isDue(card.fm, today)).length,
    freshCards: visibleCards.filter((card) => !Number(card.fm && card.fm.attempts)).length,
    weak: weakestRow(computeStats(visible, "skill")),
  };
}

/** The whole progress page in one snapshot: today's goal, weekly momentum, mastery and next steps. */
function buildProgress(options) {
  const opts = options || {};
  const today = normalizeDay(opts.today);
  const questions = Array.isArray(opts.questions) ? opts.questions : [];
  const cards = Array.isArray(opts.cards) ? opts.cards : [];
  const studyLog = opts.studyLog || { sessions: [], dailyGoalMinutes: 60 };
  const study = studySummary(studyLog, today);
  const weeks = buildWeeks(questions, studyLog.sessions, today, opts.weeks || 4);
  const masteryScope = str(opts.masteryScope).trim();
  const masteryDays = masteryWindowDays(opts.masteryDays);
  const courses = opts.courses || null;
  const scopedMastery = scopeQuestions(questions, masteryScope, courses);
  const goalMinutes = study.goalMinutes || 0;
  const overall = overallStats(questions);
  const frq = opts.frq || null;
  return {
    today,
    overall,
    knowledge: knowledgeSummary(overall, frq),
    frq,
    study,
    goal: {
      minutes: study.todayMinutes,
      goalMinutes,
      pct: study.goalPct,
      remaining: Math.max(0, goalMinutes - study.todayMinutes),
      streak: study.streak,
      sessionsToday: study.sessionsToday,
    },
    weeks,
    momentum: buildMomentum(weeks),
    mastery: buildMastery(scopedMastery, { days: masteryDays, today }),
    masteryTrend: buildMasteryTrend(scopedMastery, { days: masteryDays, today }),
    masteryScope,
    masteryDays,
    masteryScopes: masteryScopes(questions, courses),
    courses: buildCourses(questions, studyLog.sessions, opts.courseLimit || 6),
    next: buildNext(questions, cards, today),
  };
}

module.exports = {
  MASTERY_BANDS,
  MASTERY_WINDOWS,
  masteryPoolNote,
  accuracyOf,
  bandQuestions,
  buildCourses,
  buildMastery,
  buildMasteryTrend,
  masteryTrendText,
  buildMomentum,
  buildNext,
  buildProgress,
  buildWeeks,
  masteryBandOf,
  masteryScopes,
  memoryOf,
  masteryWindowDays,
  scopeQuestions,
};
