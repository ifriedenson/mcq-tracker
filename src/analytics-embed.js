"use strict";
const { fmtPct } = require("./stats");
const { fmtClock } = require("./util");
const { BREAKDOWN_FIELDS, FIELD_LABELS } = require("./analytics");
const { MASTERY_POOL_NOTE, masteryTrendText } = require("./progress");
const { paintMeter } = require("./meter");

const DASHBOARD_METRICS = ["overview", "stats", "mastery", "heatmap", "calibration", "retention", "weak", "skips", "grades", "courses", "exam"];
const ALIASES = {
  overview: "overview",
  dashboard: "overview",
  all: "overview",
  stats: "stats",
  summary: "stats",
  mastery: "mastery",
  bands: "mastery",
  heatmap: "heatmap",
  activity: "heatmap",
  calibration: "calibration",
  confidence: "calibration",
  retention: "retention",
  retain: "retention",
  trend: "retention",
  weak: "weak",
  skills: "weak",
  skips: "skips",
  skip: "skips",
  grade: "grades",
  grades: "grades",
  courses: "courses",
  course: "courses",
  exam: "exam",
  exams: "exam",
};

const LABELS = {
  overview: "Study dashboard",
  stats: "Study stats",
  mastery: "Question mastery",
  heatmap: "Study heatmap",
  calibration: "Confidence calibration",
  retention: "Retention trend",
  weak: "Weak spots",
  skips: "Logged skips",
  grades: "Grade snapshot",
  courses: "Study time by course",
  exam: "Next exam",
};

/* Days read as people write them, with the ISO key kept only as a fallback. */
const DAY_FORMAT = (() => {
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  } catch (e) {
    return null;
  }
})();

function shortDay(iso) {
  const text = String(iso || "").slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match || !DAY_FORMAT) return text;
  return DAY_FORMAT.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** Read a `mcq-dashboard` block. Unknown metrics fall back to the overview. */
function parseDashboardBlock(source) {
  const opts = { metric: "overview", weeks: 12, course: "", field: "skill", title: "" };
  for (const line of String(source || "").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "metric") opts.metric = ALIASES[value.toLowerCase()] || "overview";
    else if (key === "weeks") {
      const n = Math.round(Number(value));
      if (Number.isFinite(n)) opts.weeks = Math.max(1, Math.min(26, n));
    } else if (key === "course") opts.course = value;
    else if (key === "masterydays") {
      const days = Math.round(Number(value));
      if (value !== "" && days >= 0 && days <= 365) opts.masteryDays = days;
    } else if (key === "field") opts.field = BREAKDOWN_FIELDS.includes(value.toLowerCase()) ? value.toLowerCase() : "skill";
    else if (key === "title") opts.title = value;
  }
  return opts;
}

function heading(container, text) {
  return container.createEl("h3", { cls: "qt-today-section", text });
}

function tile(container, label, value, hint) {
  const box = container.createDiv({ cls: "qt-dash-stat" });
  box.createDiv({ cls: "qt-dash-value", text: value });
  box.createDiv({ cls: "qt-dash-label", text: label });
  if (hint) box.createDiv({ cls: "qt-hint", text: hint });
}

function renderStats(container, data) {
  const o = data.overall;
  const tiles = container.createDiv({ cls: "qt-dash-stats" });
  tile(tiles, "Attempts", String(o.attempts), `${o.seen} of ${o.notes} questions tried`);
  tile(tiles, "Accuracy", fmtPct(o.accuracy), o.attempts ? `${fmtClock(Math.round(o.avgSeconds))} per question` : "No attempts yet");
  tile(tiles, "Study today", `${data.study.todayMinutes} min`, `${data.study.streak} day streak`);
  tile(tiles, "Cards due", String(data.cardStats.due), `${data.cardStats.total} cards in decks`);
  tile(tiles, "Logged skips", String(o.skipped), o.skipped ? "Not counted as wrong" : "None logged");
}

function renderHeatmap(container, data) {
  const days = data.heatmap.flatMap((week) => week.days);
  const active = days.filter((day) => !day.future && (day.minutes || day.attempts)).length;
  const minutes = days.reduce((n, day) => n + day.minutes, 0);
  heading(container, "Study heatmap");
  container.createDiv({
    cls: "qt-hint",
    text: `Last ${data.heatmap.length} weeks · ${active} active day${active === 1 ? "" : "s"} · ${minutes} logged minute${minutes === 1 ? "" : "s"}`,
  });
  const heat = container.createDiv({ cls: "qt-dash-heat" });
  for (const week of data.heatmap) {
    const column = heat.createDiv({ cls: "qt-dash-week" });
    for (const day of week.days) {
      const cell = column.createDiv({ cls: `qt-dash-day is-level-${day.level}${day.future ? " is-future" : ""}` });
      const when = shortDay(day.date);
      cell.setAttr("title", `${when}: ${day.minutes} study min · ${day.attempts} attempt${day.attempts === 1 ? "" : "s"}`);
      if (day.future) {
        /* A day that has not happened yet is decoration, not a reading of zero. */
        cell.setAttr("aria-hidden", "true");
      } else {
        cell.setAttr("aria-label", `${when}: ${day.minutes} study minutes, ${day.attempts} attempts`);
      }
    }
  }
  const legend = container.createDiv({ cls: "qt-dash-legend" });
  legend.createSpan({ cls: "qt-hint", text: "Less" });
  for (let i = 0; i < 5; i++) legend.createSpan({ cls: `qt-dash-day is-level-${i}`, attr: { "aria-hidden": "true" } });
  legend.createSpan({ cls: "qt-hint", text: "More" });
}

function renderCalibration(container, data) {
  heading(container, "Confidence calibration");
  const calibration = data.calibration;
  const unrated = calibration && calibration.unrated ? calibration.unrated : { attempts: 0, accuracy: null };
  if (!calibration || (!calibration.total && !unrated.attempts)) {
    container.createDiv({ cls: "qt-hint", text: "No confidence ratings yet. Rate how sure you are when you answer." });
    return;
  }
  if (calibration.total) {
    const list = container.createDiv({ cls: "qt-ins-list" });
    for (const bucket of calibration.buckets) {
      const line = list.createDiv({ cls: "qt-ins-row qt-cal-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: bucket.label });
      main.createDiv({ cls: "qt-hint", text: `${bucket.attempts} attempt${bucket.attempts === 1 ? "" : "s"} at this level` });
      const band = bucket.accuracy === null ? "" : bucket.accuracy < 0.6 ? "is-low" : bucket.accuracy < 0.8 ? "is-mid" : "is-high";
      paintMeter(line, {
        pct: Math.round((bucket.accuracy || 0) * 100),
        band,
        label: `${bucket.label} accuracy`,
        text: fmtPct(bucket.accuracy),
        valueText: bucket.accuracy === null ? "no attempts at this level" : fmtPct(bucket.accuracy),
      });
    }
    container.createDiv({ cls: "qt-hint", text: "Bars show how often you were right when you chose each confidence level." });
  }
  if (unrated.attempts) {
    container.createDiv({
      cls: "qt-hint",
      text: `${unrated.attempts} attempt${unrated.attempts === 1 ? "" : "s"} had no confidence rating (${fmtPct(unrated.accuracy)} correct); unrated attempts are not a confidence level.`,
    });
  }
}

function renderRetention(container, data) {
  heading(container, "Retention trend");
  const retention = data.retention;
  if (!retention || !retention.attempts) {
    container.createDiv({ cls: "qt-hint", text: "No repeat attempts yet. Retention shows up after you revisit a question." });
    return;
  }
  const chart = container.createDiv({ cls: "qt-trend" });
  for (const week of retention.weeks) {
    const column = chart.createDiv({ cls: "qt-trend-col" });
    const label = week.attempts ? `${shortDay(week.start)}: ${fmtPct(week.accuracy)} of ${week.attempts} review attempts` : `${shortDay(week.start)}: no review attempts`;
    column.setAttr("title", label);
    column.setAttr("role", "img");
    column.setAttr("aria-label", label);
    const bar = column.createDiv({ cls: "qt-trend-bar" });
    const band = week.accuracy === null ? "" : week.accuracy < 0.6 ? "is-low" : week.accuracy < 0.8 ? "is-mid" : "is-high";
    bar.createDiv({ cls: `qt-meter-fill ${band}` }).setCssProps({ "--qt-pct": `${Math.round((week.accuracy || 0) * 100)}%` });
    column.createDiv({ cls: "qt-hint qt-trend-lab", text: week.accuracy === null ? "" : fmtPct(week.accuracy) });
  }
  container.createDiv({
    cls: "qt-hint",
    text: `${fmtPct(retention.accuracy)} over ${retention.attempts} review attempt${retention.attempts === 1 ? "" : "s"}. The first try on each question is excluded.`,
  });
}

function renderBreakdown(container, data, hooks) {
  const field = data.field || "skill";
  heading(container, data.fieldLabel || FIELD_LABELS[field] || "Weak spots");
  const rows = (data.breakdown || data.skills || []).filter((row) => row.accuracy !== null).slice(0, 5);
  if (!rows.length) {
    container.createDiv({ cls: "qt-hint", text: `No attempted ${field} values yet.` });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  for (const row of rows) {
    const line = list.createDiv({ cls: "qt-ins-row" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: row.value });
    main.createDiv({ cls: "qt-hint", text: `${row.attempts} attempt${row.attempts === 1 ? "" : "s"} · ${row.notes} note${row.notes === 1 ? "" : "s"}${row.skipped ? ` · ${row.skipped} logged skip${row.skipped === 1 ? "" : "s"}` : ""}` });
    const band = row.accuracy < 0.6 ? "is-low" : row.accuracy < 0.8 ? "is-mid" : "is-high";
    paintMeter(line, {
      pct: Math.round(row.accuracy * 100),
      band,
      label: `${row.value} accuracy`,
      text: fmtPct(row.accuracy),
      valueText: fmtPct(row.accuracy),
    });
    if (hooks && hooks.onPractice) {
      const go = line.createEl("button", { text: "Practice" });
      go.setAttr("aria-label", `Practice ${field}: ${row.value}`);
      go.addEventListener("click", () => hooks.onPractice(field, row.value));
    }
  }
}

function renderSkips(container, data) {
  heading(container, "Logged skips");
  const rows = data.skippedRows || [];
  if (!rows.length) {
    container.createDiv({
      cls: "qt-hint",
      text: "No logged skips yet. Use “Don’t know” in practice to record that a question is not in memory yet. It lowers the next review without counting as a wrong answer.",
    });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  for (const row of rows) {
    const line = list.createDiv({ cls: "qt-ins-row" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: row.value });
    main.createDiv({ cls: "qt-hint", text: `${row.skipped} logged skip${row.skipped === 1 ? "" : "s"} · ${fmtPct(row.accuracy)} accuracy on ${row.attempts} attempt${row.attempts === 1 ? "" : "s"}` });
    line.createSpan({ cls: "qt-ins-pct", text: `${Math.round(row.skipRate * 100)}% skipped` });
  }
  container.createDiv({ cls: "qt-hint", text: "Skips are not wrong answers: accuracy and streaks stay untouched. The plain Skip button still records nothing." });
}

function renderGrade(container, data) {
  heading(container, "Grade snapshot");
  const grades = data.grades;
  const gradebook = data.gradebook && Array.isArray(data.gradebook.courses) ? data.gradebook.courses.filter((row) => row.current !== null) : [];
  if ((!grades || !grades.overall.attempts) && !gradebook.length) {
    container.createDiv({ cls: "qt-hint", text: "No practice or assignment grade yet. Answer a question or add a graded assignment to start the snapshot." });
    return;
  }
  const pair = container.createDiv({ cls: "qt-dash-stats" });
  if (grades && grades.overall.attempts) {
    const box = pair.createDiv({ cls: "qt-dash-exam qt-grade-snapshot" });
    box.createDiv({ cls: "qt-dash-value", text: grades.overall.grade });
    box.createDiv({ cls: "qt-today-meta", text: `${fmtPct(grades.overall.accuracy)} practice accuracy · ${grades.overall.attempts} attempts` });
    box.createDiv({ cls: "qt-hint", text: "Practice accuracy on questions, not the weighted assignment gradebook." });
    for (const row of grades.courses) {
      const line = box.createDiv({ cls: "qt-grade-row" });
      line.createSpan({ cls: "qt-ins-name", text: row.course });
      line.createSpan({ cls: "qt-hint", text: `${fmtPct(row.accuracy)} · ${row.attempts} attempts` });
      line.createSpan({ cls: "qt-dash-value", text: row.grade });
    }
  }
  if (gradebook.length) {
    const box = pair.createDiv({ cls: "qt-dash-exam qt-grade-snapshot" });
    const gpa = data.gradebook.gpa === null || data.gradebook.gpa === undefined ? "" : ` · GPA ${data.gradebook.gpa}`;
    box.createDiv({ cls: "qt-dash-value", text: gradebook.slice(0, 3).map((row) => row.letter).join(" · ") });
    box.createDiv({ cls: "qt-today-meta", text: `${gradebook.length} weighted course${gradebook.length === 1 ? "" : "s"}${gpa}` });
    box.createDiv({ cls: "qt-hint", text: "Assignment categories and weights, separate from practice accuracy." });
    for (const row of gradebook.slice(0, 6)) {
      const line = box.createDiv({ cls: "qt-grade-row" });
      line.createSpan({ cls: "qt-ins-name", text: row.course });
      line.createSpan({ cls: "qt-hint", text: `${row.current}% · ${row.graded} graded` });
      line.createSpan({ cls: "qt-dash-value", text: row.letter });
    }
  }
  container.createDiv({ cls: "qt-hint", text: "Two different measures: practice accuracy checks recall; the gradebook tracks graded coursework. Neither replaces the other." });
}

function renderCourses(container, data) {
  heading(container, "Study time by course");
  if (!data.byCourse.length) {
    container.createDiv({ cls: "qt-hint", text: "Log a focus session or some study time to see course totals." });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  const max = Math.max(...data.byCourse.map(([, minutes]) => minutes), 1);
  for (const [course, minutes] of data.byCourse) {
    const line = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: course });
    main.createDiv({ cls: "qt-hint", text: `${minutes} minute${minutes === 1 ? "" : "s"}` });
    paintMeter(line, {
      pct: Math.round((minutes / max) * 100),
      band: "is-high",
      label: `${course} study time`,
      valueText: `${minutes} minute${minutes === 1 ? "" : "s"}`,
    });
  }
}

function renderExam(container, data) {
  heading(container, "Next exam");
  if (!data.plan) {
    container.createDiv({ cls: "qt-hint", text: "No upcoming exam matches a course in this dashboard." });
    return;
  }
  const plan = data.plan;
  const box = container.createDiv({ cls: "qt-dash-exam" });
  box.createDiv({ cls: "qt-today-kicker", text: plan.daysLeft === 0 ? "Exam today" : `${plan.daysLeft} day${plan.daysLeft === 1 ? "" : "s"} away` });
  box.createDiv({ cls: "qt-today-title", text: plan.course });
  box.createDiv({ cls: "qt-today-meta", text: `Readiness ${plan.readiness}% · ${plan.due} due · ${plan.fresh} new · ${plan.cardsDue} cards` });
}

/** A compact copy of the Progress tab's bands, using the saved scope and window. */
function renderMastery(container, data, hooks, controls) {
  const mastery = data.mastery;
  if (!mastery) return;
  const windowLabel = data.masteryDays ? `Last ${data.masteryDays} days` : "All time";
  const scope = String(data.masteryScope || "").trim();
  const scopeLabel = scope ? ` in ${scope}` : "";
  const windowText = data.masteryDays ? ` in the last ${data.masteryDays} days` : "";
  const practiceWindow = data.masteryDays ? ` from the last ${data.masteryDays} days` : "";
  const title = heading(container, `Question mastery · ${windowLabel}`);
  const trend = data.masteryTrend;
  if (trend && trend.hasComparison) {
    const arrow = trend.direction === "up" ? "↑" : trend.direction === "down" ? "↓" : "→";
    const trendText = masteryTrendText(trend);
    const delta = title.createSpan({ cls: `qt-mastery-arrow is-${trend.direction}`, text: `${arrow} ${Math.abs(trend.delta)}` });
    delta.setAttr("role", "img");
    delta.setAttr("aria-label", trendText);
    title.setAttr("title", trendText);
  }
  container.createDiv({
    cls: "qt-hint",
    text: mastery.total
      ? `${mastery.tried} of ${mastery.total} question${mastery.total === 1 ? "" : "s"}${scopeLabel} tried${windowText}.`
      : scope
        ? `No questions in ${scope} yet.`
        : "No question notes yet.",
  });
  if (mastery.memoryAware) {
    container.createDiv({
      cls: "qt-hint",
      text: `${mastery.memoryAware} question${mastery.memoryAware === 1 ? "" : "s"} use FSRS memory. Mastered needs 100% practice accuracy and at least 90% current recall; ${mastery.memoryHeld} perfect score${mastery.memoryHeld === 1 ? " is" : "s are"} held at Strong by lower recall.`,
    });
  }
  if (controls) controls(container);
  if (!mastery.total) return;
  const stack = container.createDiv({ cls: "qt-progress-stack" });
  stack.setAttr("role", "img");
  stack.setAttr(
    "aria-label",
    mastery.bands
      .filter((band) => band.count)
      .map((band) => `${band.label}: ${band.count} question${band.count === 1 ? "" : "s"} (${fmtPct(band.pct)})`)
      .join(" · ")
  );
  for (const band of mastery.bands) {
    if (!band.count) continue;
    const seg = stack.createDiv({ cls: `qt-progress-seg is-${band.id}` });
    seg.setCssProps({ "--qt-pct": `${band.pct * 100}%` });
    seg.setAttr("title", `${band.label}: ${band.count} question${band.count === 1 ? "" : "s"} (${fmtPct(band.pct)})`);
    /* The legend below is the readable copy of this bar. */
    seg.setAttr("aria-hidden", "true");
  }
  const legend = container.createDiv({ cls: "qt-progress-legend" });
  for (const band of mastery.bands) {
    const line = legend.createDiv({ cls: "qt-progress-legend-row" });
    line.createSpan({ cls: `qt-progress-swatch is-${band.id}`, attr: { "aria-hidden": "true" } });
    line.createSpan({ cls: "qt-progress-legend-label", text: band.label });
    line.createSpan({ cls: "qt-progress-legend-count", text: `${band.count} · ${fmtPct(band.pct)}` });
    if (!band.count || !(hooks && hooks.onMasteryPractice)) continue;
    const go = line.createEl("button", { text: "Practice", cls: "qt-link" });
    go.setAttr("aria-label", `Practice ${band.count} ${band.label.toLowerCase()} question${band.count === 1 ? "" : "s"}${scopeLabel}${practiceWindow}`);
    const label = `${band.label}${scope ? ` · ${scope}` : ""}${data.masteryDays ? ` · last ${data.masteryDays} days` : " · all time"}`;
    go.addEventListener("click", () => hooks.onMasteryPractice(band.id, label));
  }
  container.createDiv({
    cls: "qt-hint",
    text: MASTERY_POOL_NOTE,
  });
}

/** Draw one embed. `data` is the output of buildDashboard plus an optional `plan`. */
function renderDashboardEmbed(container, data, options, hooks) {
  const opts = options || {};
  const metric = DASHBOARD_METRICS.includes(opts.metric) ? opts.metric : "overview";
  const course = String(data.course || opts.course || "").trim();
  const title = String(opts.title || "").trim() || `${LABELS[metric]}${course ? ` · ${course}` : ""}`;
  container.createEl("h2", { cls: "qt-dash-embed-title", text: title });

  const days = data.heatmap.flatMap((week) => week.days);
  const minutes = days.reduce((n, day) => n + day.minutes, 0);
  const gradebookRows = data.gradebook && Array.isArray(data.gradebook.courses) ? data.gradebook.courses.filter((row) => row.current !== null) : [];
  const hasActivity = data.overall.notes || data.cardStats.total || minutes || gradebookRows.length;
  if (!hasActivity && !(metric === "exam" && data.plan)) {
    container.createDiv({
      cls: "qt-empty",
      text: course ? `No study activity for ${course} yet.` : "No study activity yet.",
    });
    return;
  }

  const show = (id) => metric === "overview" || metric === id;
  if (show("stats")) renderStats(container, data);
  if (show("mastery")) renderMastery(container, data, hooks);
  if (show("heatmap")) renderHeatmap(container, data);
  if (show("calibration")) renderCalibration(container, data);
  if (show("retention")) renderRetention(container, data);
  if (show("grades")) renderGrade(container, data);
  if (show("weak")) renderBreakdown(container, data, hooks);
  if (show("skips")) renderSkips(container, data);
  if (show("courses")) renderCourses(container, data);
  if (show("exam")) renderExam(container, data);
}

module.exports = {
  DASHBOARD_METRICS,
  LABELS,
  parseDashboardBlock,
  renderBreakdown,
  renderCalibration,
  renderDashboardEmbed,
  renderGrade,
  renderHeatmap,
  renderMastery,
  renderRetention,
  renderSkips,
};
