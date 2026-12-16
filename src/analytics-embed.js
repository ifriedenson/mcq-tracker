"use strict";
const { fmtPct } = require("./stats");
const { fmtClock, shortDay } = require("./util");
const { BREAKDOWN_FIELDS, fieldLabelFor } = require("./analytics");
const { masteryPoolNote, masteryTrendText } = require("./progress");
const { paintMeter } = require("./meter");
const { t, tp } = require("./strings");

/* Default English confidence labels stored in settings; the display shows the
   translated default while any custom label the learner typed stays as typed. */
const CONFIDENCE_DEFAULT_KEYS = {
  "Guessing": "analytics_conf_1",
  "Probably Right": "analytics_conf_2",
  "Confident": "analytics_conf_3",
};

function confidenceLabel(label) {
  const key = CONFIDENCE_DEFAULT_KEYS[label];
  return key ? t(key) : label; // i18n-allow-dynamic: key comes from CONFIDENCE_DEFAULT_KEYS above
}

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

const LABEL_KEYS = {
  overview: "analytics-embed_section_overview",
  stats: "analytics-embed_section_stats",
  mastery: "analytics-embed_section_mastery",
  heatmap: "analytics-embed_section_heatmap",
  calibration: "analytics-embed_section_calibration",
  retention: "analytics-embed_section_retention",
  weak: "analytics-embed_section_weak",
  skips: "analytics-embed_section_skips",
  grades: "analytics-embed_section_grades",
  courses: "analytics-embed_section_courses",
  exam: "analytics-embed_section_exam",
};

/** A dashboard section name in the current language. */
function labelForMetric(metric) {
  const key = LABEL_KEYS[metric] || LABEL_KEYS.overview;
  return t(key); // i18n-allow-dynamic: key recorded in LABEL_KEYS above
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
  tile(tiles, t("analytics-embed_0026"), String(o.attempts), t("analytics-embed_0027", { seen: o.seen, notes: o.notes }));
  tile(tiles, t("analytics-embed_0028"), fmtPct(o.accuracy), o.attempts ? t("analytics-embed_0029", { time: fmtClock(Math.round(o.avgSeconds)) }) : t("analytics-embed_0030"));
  tile(tiles, t("analytics-embed_0031"), `${data.study.todayMinutes} min`, tp("analytics-embed_0032", data.study.streak, { count: data.study.streak }));
  tile(tiles, t("analytics-embed_0033"), String(data.cardStats.due), tp("analytics-embed_0034", data.cardStats.total, { count: data.cardStats.total }));
  tile(tiles, t("analytics-embed_0035"), String(o.skipped), o.skipped ? t("analytics-embed_0036") : t("analytics-embed_0037"));
}

function renderHeatmap(container, data) {
  const days = data.heatmap.flatMap((week) => week.days);
  const active = days.filter((day) => !day.future && (day.minutes || day.attempts)).length;
  const minutes = days.reduce((n, day) => n + day.minutes, 0);
  heading(container, labelForMetric("heatmap"));
  container.createDiv({
    cls: "qt-hint",
    text: t("analytics-embed_heat_summary", {
      weeks: data.heatmap.length,
      days: tp("analytics-embed_heat_day", active),
      minutes: tp("analytics-embed_heat_minute", minutes),
    }),
  });
  const heat = container.createDiv({ cls: "qt-dash-heat" });
  // One grouped reading instead of 187 stops: a chart, not a keypad. The
  // summary is the same sentence the reader can see above it.
  heat.setAttr("role", "group");
  heat.setAttr("tabindex", "0");
  heat.setAttr(
    "aria-label",
    t("analytics-embed_heat_reading", {
      weeks: data.heatmap.length,
      days: tp("analytics-embed_heat_day", active),
      minutes: tp("analytics-embed_heat_minute", minutes),
    })
  );
  for (const week of data.heatmap) {
    const column = heat.createDiv({ cls: "qt-dash-week" });
    for (const day of week.days) {
      const cell = column.createDiv({ cls: `qt-dash-day is-level-${day.level}${day.future ? " is-future" : ""}` });
      const when = shortDay(day.date);
      cell.setAttr("title", `${when}: ${tp("analytics-embed_day_min", day.minutes)} · ${tp("analytics-embed_day_attempt", day.attempts)}`);
      if (day.future) {
        /* A day that has not happened yet is decoration, not a reading of zero. */
        cell.setAttr("aria-hidden", "true");
      } else {
        cell.setAttr("role", "img");
        cell.setAttr("aria-label", `${when}: ${tp("analytics-embed_day_minute", day.minutes)}, ${tp("analytics-embed_day_attempt", day.attempts)}`);
      }
    }
  }
  const legend = container.createDiv({ cls: "qt-dash-legend" });
  legend.createSpan({ cls: "qt-hint", text: t("analytics-embed_0001") });
  for (let i = 0; i < 5; i++) legend.createSpan({ cls: `qt-dash-day is-level-${i}`, attr: { "aria-hidden": "true" } });
  legend.createSpan({ cls: "qt-hint", text: t("analytics-embed_0002") });
}

function renderCalibration(container, data) {
  heading(container, labelForMetric("calibration"));
  const calibration = data.calibration;
  const unrated = calibration && calibration.unrated ? calibration.unrated : { attempts: 0, accuracy: null };
  if (!calibration || (!calibration.total && !unrated.attempts)) {
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0003") });
    return;
  }
  if (calibration.total) {
    const list = container.createDiv({ cls: "qt-ins-list" });
    for (const bucket of calibration.buckets) {
      const label = confidenceLabel(bucket.label);
      const line = list.createDiv({ cls: "qt-ins-row qt-cal-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: label });
      main.createDiv({ cls: "qt-hint", text: t("analytics-embed_cal_bucket", { attempts: tp("analytics-embed_attempt", bucket.attempts) }) });
      const band = bucket.accuracy === null ? "" : bucket.accuracy < 0.6 ? "is-low" : bucket.accuracy < 0.8 ? "is-mid" : "is-high";
      paintMeter(line, {
        pct: Math.round((bucket.accuracy || 0) * 100),
        band,
        label: t("analytics-embed_meter_accuracy", { label }),
        text: fmtPct(bucket.accuracy),
        valueText: bucket.accuracy === null ? t("analytics-embed_cal_none") : fmtPct(bucket.accuracy),
      });
    }
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0004") });
  }
  if (unrated.attempts) {
    container.createDiv({
      cls: "qt-hint",
      text: t("analytics-embed_cal_unrated", {
        attempts: tp("analytics-embed_attempt", unrated.attempts),
        pct: fmtPct(unrated.accuracy),
      }),
    });
  }
}

function renderRetention(container, data) {
  heading(container, labelForMetric("retention"));
  const retention = data.retention;
  if (!retention || !retention.attempts) {
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0005") });
    return;
  }
  const chart = container.createDiv({ cls: "qt-trend" });
  for (const week of retention.weeks) {
    const column = chart.createDiv({ cls: "qt-trend-col" });
    const label = week.attempts
      ? t("analytics-embed_trend_week", {
        day: shortDay(week.start),
        pct: fmtPct(week.accuracy),
        attempts: tp("analytics-embed_trend_attempt", week.attempts),
      })
      : t("analytics-embed_trend_none", { day: shortDay(week.start) });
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
    text: t("analytics-embed_retention_line", {
      pct: fmtPct(retention.accuracy),
      attempts: tp("analytics-embed_retention_attempt", retention.attempts),
    }),
  });
}

function renderBreakdown(container, data, hooks) {
  const field = data.field || "skill";
  heading(container, data.fieldLabel || fieldLabelFor(field));
  const rows = (data.breakdown || data.skills || []).filter((row) => row.accuracy !== null).slice(0, 5);
  if (!rows.length) {
    container.createDiv({
      cls: "qt-hint",
      text: t("analytics-embed_0006", {
        field: field === "domain" ? t("analytics-embed_dim_domain") : field === "difficulty" ? t("analytics-embed_dim_difficulty") : t("analytics-embed_dim_skill"),
      }),
    });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  for (const row of rows) {
    const line = list.createDiv({ cls: "qt-ins-row" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: row.value });
    main.createDiv({
      cls: "qt-hint",
      text: t("analytics-embed_row_hint", {
        attempts: tp("analytics-embed_attempt", row.attempts),
        notes: tp("analytics-embed_note", row.notes),
        skipped: row.skipped ? ` · ${tp("analytics-embed_skip", row.skipped)}` : "",
      }),
    });
    const band = row.accuracy < 0.6 ? "is-low" : row.accuracy < 0.8 ? "is-mid" : "is-high";
    paintMeter(line, {
      pct: Math.round(row.accuracy * 100),
      band,
      label: t("analytics-embed_meter_accuracy", { label: row.value }),
      text: fmtPct(row.accuracy),
      valueText: fmtPct(row.accuracy),
    });
    if (hooks && hooks.onPractice) {
      const go = line.createEl("button", { text: t("analytics-embed_0007") });
      go.setAttr(
        "aria-label",
        t("analytics-embed_practice_row", {
          field: field === "domain" ? t("analytics-embed_dim_domain") : field === "difficulty" ? t("analytics-embed_dim_difficulty") : t("analytics-embed_dim_skill"),
          value: row.value,
        })
      );
      go.addEventListener("click", () => hooks.onPractice(field, row.value));
    }
  }
}

function renderSkips(container, data) {
  heading(container, labelForMetric("skips"));
  const rows = data.skippedRows || [];
  if (!rows.length) {
    container.createDiv({
      cls: "qt-hint",
      text: t("analytics-embed_0008"),
    });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  for (const row of rows) {
    const line = list.createDiv({ cls: "qt-ins-row" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: row.value });
    const skipBit = tp("analytics-embed_0018", row.skipped);
    const skipAttemptBit = tp("analytics-embed_attempt", row.attempts);
    main.createDiv({ cls: "qt-hint", text: t("analytics-embed_0019", { skips: skipBit, accuracy: fmtPct(row.accuracy), attempts: skipAttemptBit }) });
    line.createSpan({ cls: "qt-ins-pct", text: t("analytics-embed_0020", { pct: Math.round(row.skipRate * 100) }) });
  }
  container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0009") });
}

function renderGrade(container, data) {
  heading(container, labelForMetric("grades"));
  const grades = data.grades;
  const gradebook = data.gradebook && Array.isArray(data.gradebook.courses) ? data.gradebook.courses.filter((row) => row.current !== null) : [];
  if ((!grades || !grades.overall.attempts) && !gradebook.length) {
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0010") });
    return;
  }
  const pair = container.createDiv({ cls: "qt-dash-stats" });
  if (grades && grades.overall.attempts) {
    const box = pair.createDiv({ cls: "qt-dash-exam qt-grade-snapshot" });
    box.createDiv({ cls: "qt-dash-value", text: grades.overall.grade });
    box.createDiv({
      cls: "qt-today-meta",
      text: t("analytics-embed_grade_meta", {
        pct: fmtPct(grades.overall.accuracy),
        attempts: tp("analytics-embed_attempt", grades.overall.attempts),
      }),
    });
    box.createDiv({ cls: "qt-hint", text: t("analytics-embed_0011") });
    for (const row of grades.courses) {
      const line = box.createDiv({ cls: "qt-grade-row" });
      line.createSpan({ cls: "qt-ins-name", text: row.course });
      line.createSpan({ cls: "qt-hint", text: t("analytics-embed_0021", { accuracy: fmtPct(row.accuracy), attempts: tp("analytics-embed_attempt", row.attempts) }) });
      line.createSpan({ cls: "qt-dash-value", text: row.grade });
    }
  }
  if (gradebook.length) {
    const box = pair.createDiv({ cls: "qt-dash-exam qt-grade-snapshot" });
    const gpaBit = data.gradebook.gpa === null || data.gradebook.gpa === undefined ? "" : t("analytics-embed_0022", { gpa: data.gradebook.gpa });
    box.createDiv({ cls: "qt-dash-value", text: gradebook.slice(0, 3).map((row) => row.letter).join(" · ") });
    box.createDiv({ cls: "qt-today-meta", text: t("analytics-embed_0023", { courses: tp("analytics-embed_gb_course", gradebook.length), gpa: gpaBit }) });
    box.createDiv({ cls: "qt-hint", text: t("analytics-embed_0012") });
    for (const row of gradebook.slice(0, 6)) {
      const line = box.createDiv({ cls: "qt-grade-row" });
      line.createSpan({ cls: "qt-ins-name", text: row.course });
      line.createSpan({ cls: "qt-hint", text: t("analytics-embed_0024", { current: row.current, graded: tp("analytics-embed_graded", row.graded) }) });
      line.createSpan({ cls: "qt-dash-value", text: row.letter });
    }
  }
  container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0013") });
}

function renderCourses(container, data) {
  heading(container, labelForMetric("courses"));
  if (!data.byCourse.length) {
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0014") });
    return;
  }
  const list = container.createDiv({ cls: "qt-ins-list" });
  const max = Math.max(...data.byCourse.map(([, minutes]) => minutes), 1);
  for (const [course, minutes] of data.byCourse) {
    const line = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
    const main = line.createDiv({ cls: "qt-ins-main" });
    main.createDiv({ cls: "qt-ins-name", text: course });
    main.createDiv({ cls: "qt-hint", text: tp("analytics-embed_0025", minutes) });
    paintMeter(line, {
      pct: Math.round((minutes / max) * 100),
      band: "is-high",
      label: t("analytics-embed_0015", { course }),
      valueText: tp("analytics-embed_0025", minutes),
    });
  }
}

function renderExam(container, data) {
  heading(container, labelForMetric("exam"));
  if (!data.plan) {
    container.createDiv({ cls: "qt-hint", text: t("analytics-embed_0016") });
    return;
  }
  const plan = data.plan;
  const box = container.createDiv({ cls: "qt-dash-exam" });
  box.createDiv({ cls: "qt-today-kicker", text: plan.daysLeft === 0 ? t("analytics-embed_0038") : tp("analytics-embed_0039", plan.daysLeft, { count: plan.daysLeft }) });
  box.createDiv({ cls: "qt-today-title", text: plan.course });
  box.createDiv({
    cls: "qt-today-meta",
    text: t("analytics-embed_readiness", {
      readiness: plan.readiness,
      due: plan.due,
      fresh: plan.fresh,
      cards: plan.cardsDue,
    }),
  });
}

/** A compact copy of the Progress tab's bands, using the saved scope and window. */
function renderMastery(container, data, hooks, controls) {
  const mastery = data.mastery;
  if (!mastery) return;
  const scope = String(data.masteryScope || "").trim();
  const windowPart = data.masteryDays ? t("analytics-embed_window_days", { days: data.masteryDays }) : t("analytics-embed_window_all");
  const scopePart = scope ? t("analytics-embed_scope_in", { scope }) : "";
  const windowText = data.masteryDays ? t("analytics-embed_window_in_days", { days: data.masteryDays }) : "";
  const practiceWindow = data.masteryDays ? t("analytics-embed_window_from_days", { days: data.masteryDays }) : "";
  const title = heading(container, `${labelForMetric("mastery")} · ${windowPart}`);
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
      ? t("analytics-embed_mastery_summary", {
        tried: mastery.tried,
        questions: tp("analytics-embed_mastery_q", mastery.total),
        scope: scopePart,
        window: windowText,
      })
      : scope
        ? t("analytics-embed_mastery_none_scope", { scope })
        : t("analytics-embed_mastery_none"),
  });
  if (mastery.memoryAware) {
    container.createDiv({
      cls: "qt-hint",
      text: t("analytics-embed_memory", {
        questions: tp("analytics-embed_memory_q", mastery.memoryAware),
        scores: tp("analytics-embed_memory_s", mastery.memoryHeld, { strong: t("analytics-embed_band_strong") }),
      }),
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
      .map((band) => `${band.label}: ${tp("analytics-embed_band_count", band.count)} (${fmtPct(band.pct)})`)
      .join(" · ")
  );
  for (const band of mastery.bands) {
    if (!band.count) continue;
    const seg = stack.createDiv({ cls: `qt-progress-seg is-${band.id}` });
    seg.setCssProps({ "--qt-pct": `${band.pct * 100}%` });
    seg.setAttr("title", `${band.label}: ${tp("analytics-embed_band_count", band.count)} (${fmtPct(band.pct)})`);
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
    const go = line.createEl("button", { text: t("analytics-embed_0017"), cls: "qt-link" });
    go.setAttr(
      "aria-label",
      t("analytics-embed_mastery_go", {
        questions: tp("analytics-embed_go_q", band.count, { label: band.label.toLowerCase() }),
        scope: scopePart,
        window: practiceWindow,
      })
    );
    const label = `${band.label}${scope ? ` · ${scope}` : ""}${data.masteryDays ? t("analytics-embed_last_days", { days: data.masteryDays }) : t("analytics-embed_all_time")}`;
    go.addEventListener("click", () => hooks.onMasteryPractice(band.id, label));
  }
  container.createDiv({
    cls: "qt-hint",
    text: masteryPoolNote(),
  });
}

/** Draw one embed. `data` is the output of buildDashboard plus an optional `plan`. */
function renderDashboardEmbed(container, data, options, hooks) {
  const opts = options || {};
  const metric = DASHBOARD_METRICS.includes(opts.metric) ? opts.metric : "overview";
  const course = String(data.course || opts.course || "").trim();
  const sectionName = labelForMetric(metric);
  // The middle dot is punctuation, not a word: it needs no catalogue entry.
  const title = String(opts.title || "").trim() || (course ? `${sectionName} · ${course}` : sectionName);
  container.createEl("h2", { cls: "qt-dash-embed-title", text: title });

  const days = data.heatmap.flatMap((week) => week.days);
  const minutes = days.reduce((n, day) => n + day.minutes, 0);
  const gradebookRows = data.gradebook && Array.isArray(data.gradebook.courses) ? data.gradebook.courses.filter((row) => row.current !== null) : [];
  const hasActivity = data.overall.notes || data.cardStats.total || minutes || gradebookRows.length;
  if (!hasActivity && !(metric === "exam" && data.plan)) {
    container.createDiv({
      cls: "qt-empty",
      text: course ? t("analytics-embed_0040", { course }) : t("analytics-embed_0041"),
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
  LABEL_KEYS,
  labelForMetric,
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
