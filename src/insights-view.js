"use strict";
const { ItemView, Notice } = require("obsidian");
const { WEAK_MIN_ATTEMPTS, computeStats, errorLog, fmtPct, overallStats, trendBy, trendDelta, weakestRow, weeklyAccuracy } = require("./stats");
const { fmtClock, localDate, str } = require("./util");
const { makeKeyboardClickable, focusFingerprint, focusMatches } = require("./view-helpers");
const { STAT_FIELDS } = require("./constants");
const { folderLabel, officialIdOf } = require("./filters");
const { buildDashboard } = require("./analytics");
const { courseHealthReport } = require("./course-health");
const { courseDashboard } = require("./study-workspace");
const { conceptMasteryRows } = require("./concept-mastery");
const knowledgeRecord = require("./knowledge-record");
const { renderBreakdown, renderCalibration, renderGrade, renderHeatmap, renderRetention, renderSkips } = require("./analytics-embed");
const { MASTERY_POOL_NOTE, MASTERY_WINDOWS, bandQuestions, buildProgress, masteryScopes, masteryTrendText, masteryWindowDays, scopeQuestions: questionsInScope } = require("./progress");
const { facetsOf, rankFacets } = require("./mastery-picker");

/* ------------------------------------------- weak spots and error log */

const ADAPTIVE_FACET_LABELS = {
  skill: "Skill",
  unit: "Unit",
  topic: "Topic",
  subtopic: "Subtopic",
  test: "Test",
  exam: "Exam",
  course: "Course",
  section: "Section",
  tags: "Tag",
};

/** A ranked facet as a readable row name, with its course when it has one. */
function adaptiveFacetName(row) {
  const label = ADAPTIVE_FACET_LABELS[row.kind] || row.kind;
  const scope = row.scopeLabel || row.scope;
  return scope && row.kind !== "course" ? `${label}: ${row.value} · ${scope}` : `${label}: ${row.value}`;
}

/**
 * The adaptive selector's own ranking for one scope, limited to facets with
 * real attempts, each resolved to the questions it would draw from.
 */
function adaptiveFocusRows(questions, scoped, limit) {
  if (!Array.isArray(scoped) || !scoped.length) return [];
  // Facet scopes are normalised to lower case; show the course as the note spells it.
  const courseNames = new Map();
  for (const question of scoped) {
    const course = question && question.fm ? question.fm.course : "";
    for (const raw of Array.isArray(course) ? course : [course]) {
      const text = str(raw).trim();
      if (text) courseNames.set(text.toLowerCase().replace(/\s+/g, " "), text);
    }
  }
  return rankFacets(scoped, questions)
    .filter((row) => row.attempts > 0)
    .slice(0, Math.max(1, Number(limit) || 6))
    .map((row) => ({
      ...row,
      label: ADAPTIVE_FACET_LABELS[row.kind] || row.kind,
      scopeLabel: courseNames.get(row.scope) || row.scope,
      pool: scoped.filter((question) =>
        facetsOf(question).some((facet) => facet.kind === row.kind && facet.value === row.value && facet.scope === row.scope)
      ),
    }));
}

const VIEW_TYPE_INSIGHTS = "question-tracker-insights";

/* The five sections, in the order the tab strip draws them. */
const INSIGHTS_TABS = [
  ["overview", "Overview"],
  ["progress", "Progress"],
  ["weak", "Weak spots"],
  ["concepts", "Concepts"],
  ["errors", "Error log"],
];

/**
 * One meter: a track AT reads as a progressbar with its own values, instead of
 * a colour-only bar with the number as loose text beside it.
 */
function paintMeter(host, { pct, band, label, text, valueText }) {
  const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const meter = host.createDiv({ cls: "qt-ins-meter" });
  meter.setAttr("role", "progressbar");
  meter.setAttr("aria-valuemin", "0");
  meter.setAttr("aria-valuemax", "100");
  meter.setAttr("aria-valuenow", String(value));
  meter.setAttr("aria-label", label);
  if (valueText) meter.setAttr("aria-valuetext", valueText);
  meter.createDiv({ cls: "qt-meter-track" }).createDiv({ cls: `qt-meter-fill ${band || ""}` }).setCssProps({ "--qt-pct": `${value}%` });
  if (text) meter.createSpan({ cls: "qt-ins-pct", text });
  return meter;
}

class InsightsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "overview"; // overview | progress | weak | concepts | errors
    this.overviewField = "skill";
    this.progressWeeks = 12;
    this.masteryScope = str(plugin.settings && plugin.settings.masteryScope);
    this.masteryDays = masteryWindowDays(plugin.settings && plugin.settings.masteryDays);
    this.field = "skill";
    this.showAll = {};
    this.timer = null;
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
  }

  tabElementId(id) {
    return `qt-ins-tab-${id}`;
  }

  paneElementId() {
    return "qt-ins-panel";
  }

  /** Switches section and hands the keyboard to the tab that was chosen. */
  showTab(id) {
    if (id) this.tab = id;
    this.render(`tab:${this.tab}`);
  }

  /** Arrow/Home/End walk the strip, as a tablist does. */
  onTabKey(event, id) {
    if (!event || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    const ids = INSIGHTS_TABS.map(([key]) => key);
    const at = Math.max(0, ids.indexOf(id));
    const next =
      event.key === "Home"
        ? ids[0]
        : event.key === "End"
          ? ids[ids.length - 1]
          : event.key === "ArrowRight"
            ? ids[(at + 1) % ids.length]
            : ids[(at - 1 + ids.length) % ids.length];
    this.showTab(next);
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  wireFocusTracking() {
    if (this.focusWired || !this.contentEl || typeof this.contentEl.addEventListener !== "function") return;
    this.focusWired = true;
    this.contentEl.addEventListener("focusin", (event) => {
      const print = focusFingerprint(event && event.target);
      if (print) this.focusPrint = print;
    });
  }

  restoreFocus(print) {
    if (!print) return;
    const hit = focusMatches(this.contentEl, print, [])[0];
    if (hit && typeof hit.focus === "function") hit.focus();
  }
  getViewType() {
    return VIEW_TYPE_INSIGHTS;
  }
  getDisplayText() {
    return "Insights";
  }
  getIcon() {
    return "bar-chart-2";
  }
  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.registerEvent(this.app.metadataCache.on("changed", () => this.later()));
    this.render();
  }
  async onClose() {
    try {
      if (this.timer) {
        if (typeof activeWindow !== 'undefined' && activeWindow) activeWindow.clearTimeout(this.timer);
        else clearTimeout(this.timer);
      }
    } catch (e) { /* never block unload */ }
    this.timer = null;
  }
  later() {
    if (this.timer) return;
    const w = (typeof activeWindow !== 'undefined' && activeWindow) ? activeWindow : null;
    const set = w && typeof w.setTimeout === 'function' ? w.setTimeout.bind(w) : setTimeout;
    this.timer = set(() => {
      this.timer = null;
      this.render();
    }, 600);
  }

  /** Course health from the same subject, lecture, grade and planner data as Study Workspace. */
  courseHealth() {
    const p = this.plugin;
    if (!p.studyWorkspaceSettings) return null;
    const data = p.studyWorkspaceSettings();
    if (data.courseHealth && data.courseHealth.enabled === false) return null;
    const settings = p.calendarSettings ? p.calendarSettings() : undefined;
    const courses = courseDashboard(
      data.subjectManager.subjects,
      p.studyToolsSettings ? p.studyToolsSettings().lectureLog.lectures : [],
      data.subjectManager.absences,
      data.courseHub.grades,
      { settings }
    );
    return courseHealthReport({
      courses,
      plans: data.lerntracker.plans,
      tasks: data.studyTasks.tasks,
      exams: p.getExams ? p.getExams({ includePast: true }) : [],
      settings,
      today: localDate(),
      ...data.courseHealth,
    });
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const top = Number(el.scrollTop) || 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.paint();
    if (top) el.scrollTop = top;
    if (!this.focusKey) this.restoreFocus(print);
    this.focusKey = "";
  }

  paint() {
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-ins qt-screen" });
    if (this.plugin.mcqEnabled && !this.plugin.mcqEnabled()) {
      root.createDiv({ cls: "qt-hint", text: "The MCQ Tracker module is off. Turn it on in Settings, Global." });
      return;
    }
    const head = root.createDiv({ cls: "qt-screen-head" });
    head.createEl("h2", { text: "Insights" });
    head.createDiv({ cls: "qt-screen-subtitle", text: "Practice, courses, memory and the next step, calculated locally." });
    const tabs = root.createDiv({
      cls: "qt-row qt-small-row qt-tabbar",
      attr: { role: "tablist", "aria-label": "Insights sections" },
    });
    for (const [id, label] of INSIGHTS_TABS) {
      const active = this.tab === id;
      const b = tabs.createEl("button", {
        text: label,
        attr: {
          role: "tab",
          id: this.tabElementId(id),
          "aria-controls": this.paneElementId(),
          "aria-selected": active ? "true" : "false",
          tabindex: active ? "0" : "-1",
        },
      });
      if (active) b.addClass("mod-cta");
      b.addEventListener("click", () => this.showTab(id));
      b.addEventListener("keydown", (event) => this.onTabKey(event, id));
      this.claimFocus(`tab:${id}`, b);
    }
    const panel = root.createDiv({ cls: "qt-ins-panel" });
    panel.setAttr("role", "tabpanel");
    panel.setAttr("id", this.paneElementId());
    panel.setAttr("aria-labelledby", this.tabElementId(this.tab));
    const questions = this.plugin.getQuestions();
    if (this.tab === "progress") {
      this.renderProgress(panel, questions);
      return;
    }
    if (this.tab === "overview") {
      this.renderOverview(panel, questions);
      return;
    }
    if (this.tab === "weak") {
      if (questions.length) this.renderWeak(panel, questions);
      else panel.createDiv({ cls: "qt-empty", text: "No question notes found yet." });
      this.renderFrqWeak(panel);
      return;
    }
    if (this.tab === "concepts") {
      this.renderKnowledgeRecord(panel);
      this.renderConcepts(panel, questions);
      return;
    }
    if (!questions.length) {
      panel.createDiv({ cls: "qt-empty", text: "No question notes found yet." });
      return;
    }
    this.renderErrors(panel, questions);
  }

  /** One local dashboard: grades, course health, FSRS memory, due load, readiness, heatmap and course time. */
  renderOverview(root, questions) {
    const p = this.plugin;
    const cards = p.getCards ? p.getCards() : [];
    const frq = p.getFrqKnowledge ? p.getFrqKnowledge() : null;
    const gradebook = p.assignmentStats ? p.assignmentStats() : null;
    const data = p.dashboardSnapshot
      ? p.dashboardSnapshot({ field: this.overviewField, weeks: 12, today: new Date() })
      : buildDashboard({
          questions,
          cards,
          frq,
          gradebook,
          assignments: gradebook ? gradebook.summary : null,
          studyLog: p.settings.studyLog,
          confidenceLabels: p.settings.confidenceLabels,
          field: this.overviewField,
          today: new Date(),
        });
    const o = data.overall;
    const plan = p.studyPlan ? p.studyPlan() : null;
    const health = this.courseHealth();
    const activeDays = data.heatmap.reduce((n, week) => n + week.days.filter((d) => !d.future && (d.minutes || d.attempts)).length, 0);
    const studyMinutes = data.heatmap.reduce((n, week) => n + week.days.reduce((m, d) => m + d.minutes, 0), 0);
    const hasActivity = Boolean(
      o.seen ||
        data.knowledge.attempts ||
        studyMinutes ||
        (data.memory && data.memory.cards) ||
        (health && health.total) ||
        (gradebook && gradebook.summary && gradebook.summary.graded)
    );
    if (!hasActivity) {
      this.renderOverviewEmpty(root, { questions, data, gradebook });
      return;
    }

    root.createEl("h3", { cls: "qt-today-section", text: "At a glance" });
    root.createDiv({
      cls: "qt-hint",
      text: "Grades, course health, FSRS memory, the next seven days of reviews and exam readiness in one place.",
    });
    const glance = root.createDiv({ cls: "qt-dash-stats" });
    const summary = (label, value, hint) => {
      const box = glance.createDiv({ cls: "qt-dash-stat" });
      box.createDiv({ cls: "qt-dash-value", text: value });
      box.createDiv({ cls: "qt-dash-label", text: label });
      box.createDiv({ cls: "qt-hint", text: hint });
    };
    const gradedCourses = data.gradebook && Array.isArray(data.gradebook.courses) ? data.gradebook.courses.filter((row) => row.current !== null) : [];
    const practiceGrade = data.grades && data.grades.overall && data.grades.overall.attempts ? data.grades.overall : null;
    summary(
      "Grades",
      practiceGrade ? practiceGrade.grade : gradedCourses.length ? gradedCourses.slice(0, 3).map((row) => row.letter).join(" · ") : "—",
      practiceGrade
        ? `${fmtPct(practiceGrade.accuracy)} practice${gradedCourses.length ? ` · ${gradedCourses.length} graded course${gradedCourses.length === 1 ? "" : "s"}` : ""}`
        : gradedCourses.length
          ? `${gradedCourses.length} weighted gradebook course${gradedCourses.length === 1 ? "" : "s"}`
          : "Nothing graded yet"
    );
    summary(
      "Course health",
      health && health.total ? `${health.good}/${health.total}` : "—",
      health && health.total ? `${health.watch} to watch · ${health.atRisk} at risk` : "No courses tracked yet"
    );
    const memoryCards = data.memory && data.memory.cards ? data.memory.cards : 0;
    summary(
      "FSRS depth",
      memoryCards ? fmtPct(data.memory.now) : "—",
      memoryCards
        ? `${memoryCards} card${memoryCards === 1 ? "" : "s"}${data.retention && data.retention.attempts ? ` · ${fmtPct(data.retention.accuracy)} on repeats` : ""}`
        : "No stability estimates yet"
    );
    const dueDays = data.forward.days.filter((day) => day.count).length;
    summary(
      "Due load",
      String(data.forward.total),
      `${data.cardStats.due} card${data.cardStats.due === 1 ? "" : "s"} due now · ${dueDays} day${dueDays === 1 ? "" : "s"} ahead`
    );
    const readiness =
      plan && plan.readiness !== null && plan.readiness !== undefined && Number.isFinite(Number(plan.readiness))
        ? Number(plan.readiness)
        : null;
    summary(
      "Readiness",
      readiness === null ? "—" : `${Math.round(readiness)}%`,
      plan ? `${plan.course} · ${plan.daysLeft === 0 ? "exam today" : `${plan.daysLeft} day${plan.daysLeft === 1 ? "" : "s"} away`}` : "No exam in the plan window"
    );

    root.createEl("h3", { cls: "qt-today-section", text: "Courses to watch" });
    if (!health || !health.total) {
      root.createDiv({ cls: "qt-hint qt-dash-watch-note", text: "Add a subject, a lecture or a grade item in Study Workspace to build course health." });
    } else if (!health.watch && !health.atRisk) {
      root.createDiv({
        cls: "qt-hint qt-dash-watch-note",
        text: `All ${health.total} course${health.total === 1 ? "" : "s"} clear: no warning in grades, attendance, overdue tasks or upcoming exams.`,
      });
    } else {
      root.createDiv({
        cls: "qt-hint",
        text: `${health.good} good · ${health.watch} to watch · ${health.atRisk} at risk · ${health.warnings} warning${health.warnings === 1 ? "" : "s"}. Checks run locally.`,
      });
      const healthList = root.createDiv({ cls: "qt-ins-list" });
      for (const row of health.rows.filter((entry) => entry.status !== "good")) {
        const line = healthList.createDiv({ cls: "qt-ins-row" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: `${row.name} · ${row.status === "at-risk" ? "At risk" : "Watch"}` });
        for (const check of row.checks.filter((entry) => entry.level === "warn").slice(0, 3)) main.createDiv({ cls: "qt-hint", text: check.text });
      }
    }

    root.createEl("h3", { cls: "qt-today-section", text: "Study activity" });
    root.createDiv({ cls: "qt-hint", text: "Practice volume, accuracy, focus time and review load from your notes." });
    const tiles = root.createDiv({ cls: "qt-dash-stats qt-dash-activity" });
    const tile = (label, value, hint) => {
      const box = tiles.createDiv({ cls: "qt-dash-stat" });
      box.createDiv({ cls: "qt-dash-value", text: value });
      box.createDiv({ cls: "qt-dash-label", text: label });
      if (hint) box.createDiv({ cls: "qt-hint", text: hint });
    };
    tile("Attempts", String(data.knowledge.attempts), `${o.seen} of ${o.notes} questions tried${data.frq && data.frq.attempts ? ` · ${data.frq.attempts} FRQ` : ""}`);
    tile("Accuracy", fmtPct(data.knowledge.accuracy), data.knowledge.attempts ? `${fmtPct(o.accuracy)} on questions${data.frq && data.frq.attempts ? ` · ${fmtPct(data.frq.average)} on FRQ` : ""}` : "No attempts yet");
    tile("Study today", `${data.study.todayMinutes} min`, `${data.study.streak} day streak`);
    tile("Cards due", String(data.cardStats.due), `${data.cardStats.total} cards in decks`);
    if (data.memory && data.memory.cards) tile("Memory now", fmtPct(data.memory.now), `${data.memory.cards} FSRS card${data.memory.cards === 1 ? "" : "s"} with a stability estimate`);
    tile("Due next 7 days", String(data.forward.total), `${data.forward.days.filter((day) => day.count).length} scheduled day${data.forward.days.filter((day) => day.count).length === 1 ? "" : "s"}`);
    if (data.assignments) tile("Assignments", String(data.assignments.open), data.assignments.overdue ? `${data.assignments.overdue} overdue · ${data.assignments.total} total` : `${data.assignments.dueToday} due today · ${data.assignments.total} total`);
    tile("Logged skips", String(o.skipped), o.skipped ? "Not counted as wrong" : "None logged");
    renderGrade(root, data);

    root.createEl("h3", { cls: "qt-today-section", text: "Study heatmap" });
    root.createDiv({
      cls: "qt-hint",
      text: `Last 12 weeks · ${activeDays} active day${activeDays === 1 ? "" : "s"} · ${studyMinutes} logged minute${studyMinutes === 1 ? "" : "s"}`,
    });
    const heat = root.createDiv({ cls: "qt-dash-heat" });
    for (const week of data.heatmap) {
      const col = heat.createDiv({ cls: "qt-dash-week" });
      for (const day of week.days) {
        const cell = col.createDiv({ cls: `qt-dash-day is-level-${day.level}${day.future ? " is-future" : ""}` });
        cell.setAttr("title", `${day.date}: ${day.minutes} study min · ${day.attempts} attempt${day.attempts === 1 ? "" : "s"}`);
        cell.setAttr("aria-label", `${day.date}: ${day.minutes} study minutes, ${day.attempts} attempts`);
      }
    }
    const legend = root.createDiv({ cls: "qt-dash-legend" });
    legend.createSpan({ cls: "qt-hint", text: "Less" });
    for (let i = 0; i < 5; i++) legend.createSpan({ cls: `qt-dash-day is-level-${i}` });
    legend.createSpan({ cls: "qt-hint", text: "More" });

    renderCalibration(root, data);
    renderRetention(root, data);

    const chips = root.createDiv({ cls: "qt-chips", attr: { role: "group", "aria-label": "Break the overview down by" } });
    for (const [field, label] of [["skill", "Skill"], ["domain", "Domain"], ["difficulty", "Difficulty"]]) {
      const chip = chips.createEl("button", { text: label, cls: "qt-chip" });
      if (this.overviewField === field) chip.addClass("is-selected");
      chip.setAttr("aria-pressed", this.overviewField === field ? "true" : "false");
      chip.addEventListener("click", () => {
        this.overviewField = field;
        this.render();
      });
    }
    renderBreakdown(root, data, {
      onPractice: (field, value) => p.practiceWith({ [field]: [value] }, "smart"),
    });
    renderSkips(root, data);

    if (data.byCourse.length) {
      root.createEl("h3", { cls: "qt-today-section", text: "Study time by course" });
      const list = root.createDiv({ cls: "qt-ins-list" });
      const max = Math.max(...data.byCourse.map(([, minutes]) => minutes), 1);
      for (const [course, minutes] of data.byCourse) {
        const row = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
        const main = row.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: course });
        main.createDiv({ cls: "qt-hint", text: `${minutes} minute${minutes === 1 ? "" : "s"}` });
        paintMeter(row, {
          pct: Math.round((minutes / max) * 100),
          band: "is-high",
          label: `${course} study time`,
          valueText: `${minutes} minute${minutes === 1 ? "" : "s"}`,
        });
      }
    }

    if (plan) {
      root.createEl("h3", { cls: "qt-today-section", text: "Next exam" });
      const box = root.createDiv({ cls: "qt-dash-exam" });
      box.createDiv({ cls: "qt-today-kicker", text: plan.daysLeft === 0 ? "Exam today" : `${plan.daysLeft} day${plan.daysLeft === 1 ? "" : "s"} away` });
      box.createDiv({ cls: "qt-today-title", text: plan.course });
      box.createDiv({ cls: "qt-today-meta", text: `Readiness ${readiness === null ? "—" : `${Math.round(readiness)}%`} · ${plan.due} due · ${plan.fresh} new · ${plan.cardsDue} cards${plan.topics ? ` · ${plan.topics.mastered}/${plan.topics.declared} topics mastered (${plan.topics.pct}%)` : ""}` });
      box.createEl("button", { text: "Start 10 min", cls: "mod-cta" }).addEventListener("click", () => p.startStudyPlan(plan, false));
    }

    root.createDiv({ cls: "qt-hint qt-dash-privacy", text: "Everything on this dashboard is calculated locally; nothing is uploaded." });
  }

  /** First run: explain what fills the dashboard and offer the smallest useful actions. */
  renderOverviewEmpty(root, { questions, data, gradebook }) {
    const p = this.plugin;
    const card = root.createDiv({ cls: "qt-dash-empty" });
    card.createDiv({ cls: "qt-today-kicker", text: "Your study snapshot" });
    card.createEl("h3", { text: "A few minutes of practice fills this in" });
    card.createDiv({
      cls: "qt-hint qt-dash-empty-copy",
      text: "Answer a question, review a card or log a focus session. Grades, memory and study trends appear here once there is something to measure.",
    });
    const facts = card.createDiv({ cls: "qt-dash-empty-facts" });
    let factCount = 0;
    const fact = (text) => {
      facts.createSpan({ text });
      factCount++;
    };
    if (data.overall.notes) fact(`${data.overall.notes} question${data.overall.notes === 1 ? "" : "s"} ready`);
    if (data.cardStats.total) fact(`${data.cardStats.total} card${data.cardStats.total === 1 ? "" : "s"} ready`);
    if (gradebook && gradebook.courses && gradebook.courses.length) {
      fact(`${gradebook.courses.length} course${gradebook.courses.length === 1 ? "" : "s"} in the gradebook`);
    }
    if (!factCount) fact("No notes yet");

    const canPractice = questions.length && typeof p.practiceWith === "function";
    const canReview = data.cardStats.total && typeof p.activateCards === "function";
    const canLog = typeof p.openFocusLog === "function";
    if (!canPractice && !canReview && !canLog) return;
    const actions = card.createDiv({ cls: "qt-dash-empty-actions" });
    let primary = true;
    const action = (text, handler) => {
      const button = actions.createEl("button", { text, cls: primary ? "mod-cta" : "" });
      button.addEventListener("click", handler);
      primary = false;
    };
    if (canPractice) action("Practice a question", () => p.practiceWith({}, "unseen"));
    if (canReview) action("Review cards", () => p.activateCards());
    if (canLog) action("Log study time", () => p.openFocusLog());
  }

  /** A goal-first progress page: today's target, weekly momentum, mastery and the next step. */
  renderProgress(root, questions) {
    const p = this.plugin;
    const cards = p.getCards ? p.getCards() : [];
    const now = new Date();
    const studyLog = p.settings.studyLog;
    const registry = p.settings && p.settings.calendar ? p.settings.calendar.courses : [];
    const scopes = masteryScopes(questions, registry);
    if (this.masteryScope && !scopes.some((scope) => scope.toLowerCase() === this.masteryScope.toLowerCase())) this.masteryScope = "";
    const frq = p.getFrqKnowledge ? p.getFrqKnowledge() : null;
    const progress = p.progressSnapshot
      ? p.progressSnapshot({ weeks: this.progressWeeks, masteryScope: this.masteryScope, masteryDays: this.masteryDays, today: now, courses: registry })
      : buildProgress({ questions, cards, frq, studyLog, today: now, weeks: this.progressWeeks, masteryScope: this.masteryScope, masteryDays: this.masteryDays, courses: registry });
    const dash = p.dashboardSnapshot
      ? p.dashboardSnapshot({ field: this.overviewField, today: now, weeks: this.progressWeeks })
      : buildDashboard({ questions, cards, studyLog, field: this.overviewField, today: now, weeks: this.progressWeeks });
    if (!questions.length && !cards.length && !progress.study.weekMinutes && !progress.frq.attempts) {
      root.createDiv({
        cls: "qt-empty",
        text: "Nothing to chart yet. Answer a question, review a card, save an FRQ attempt or log a focus session and this page fills in.",
      });
      return;
    }

    const hero = root.createDiv({ cls: "qt-progress-hero" });
    const ring = hero.createDiv({ cls: "qt-progress-ring" });
    ring.setCssProps({ "--qt-pct": `${progress.goal.pct}%` });
    ring.setAttr("role", "img");
    ring.setAttr("aria-label", `${progress.goal.minutes} of ${progress.goal.goalMinutes} study minutes today`);
    const face = ring.createDiv({ cls: "qt-progress-ring-face" });
    face.createDiv({ cls: "qt-progress-ring-value", text: String(progress.goal.minutes) });
    face.createDiv({ cls: "qt-progress-ring-label", text: `of ${progress.goal.goalMinutes} min` });
    const heroMain = hero.createDiv({ cls: "qt-progress-hero-main" });
    heroMain.createDiv({ cls: "qt-today-kicker", text: "Today's study goal" });
    heroMain.createDiv({ cls: "qt-today-title", text: progress.goal.remaining ? `${progress.goal.remaining} min to go` : "Goal reached" });
    heroMain.createDiv({
      cls: "qt-today-meta",
      text: `${progress.goal.streak} day streak · ${progress.study.weekMinutes} min in the last 7 days · ${progress.goal.sessionsToday} session${progress.goal.sessionsToday === 1 ? "" : "s"} today`,
    });
    const heroRow = heroMain.createDiv({ cls: "qt-row qt-small-row" });
    heroRow.createEl("button", { text: "Log study time" }).addEventListener("click", () => p.openFocusLog());
    heroRow
      .createEl("button", { text: "Start 25-minute focus", cls: "mod-cta" })
      .addEventListener("click", () => p.startFocusSession(25, p.settings.studyLog.lastCourse));

    root.createEl("h3", { cls: "qt-today-section", text: "This week" });
    root.createDiv({ cls: "qt-hint", text: "Monday to today, next to last week. Deltas compare the two." });
    const momentum = progress.momentum;
    const tiles = root.createDiv({ cls: "qt-dash-stats" });
    const tile = (label, value, delta, unit, hint) => {
      const box = tiles.createDiv({ cls: "qt-dash-stat" });
      box.createDiv({ cls: "qt-dash-value", text: value });
      box.createDiv({ cls: "qt-dash-label", text: label });
      if (delta === null || delta === undefined) box.createDiv({ cls: "qt-hint", text: "First week" });
      else if (!delta) box.createDiv({ cls: "qt-progress-delta", text: "No change vs last week" });
      else box.createDiv({ cls: `qt-progress-delta ${delta > 0 ? "is-up" : "is-down"}`, text: `${delta > 0 ? "+" : ""}${delta}${unit} vs last week` });
      if (hint) box.createDiv({ cls: "qt-hint", text: hint });
    };
    if (momentum) {
      tile("Accuracy", fmtPct(momentum.current.accuracy), momentum.accuracyDelta, " pts", `${momentum.current.attempts} attempt${momentum.current.attempts === 1 ? "" : "s"} this week`);
      tile("Attempts", String(momentum.current.attempts), momentum.attemptsDelta, "", `${momentum.current.activeDays} active day${momentum.current.activeDays === 1 ? "" : "s"}`);
      tile("Study time", `${momentum.current.minutes} min`, momentum.minutesDelta, " min", `Goal is ${progress.goal.goalMinutes} min a day`);
    }
    tile(
      "Mastery",
      progress.mastery.total ? fmtPct(progress.mastery.total ? progress.mastery.mastered / progress.mastery.total : null) : "-",
      null,
      "",
      `${progress.mastery.mastered} of ${progress.mastery.total} mastered${progress.masteryDays ? ` in the last ${progress.masteryDays} days` : ""}`
    );

    root.createEl("h3", { cls: "qt-today-section", text: "Question mastery" });
    const mastery = progress.mastery;
    if (progress.masteryScopes.length) {
      const scopeRow = root.createDiv({ cls: "qt-progress-scope" });
      scopeRow.createSpan({ cls: "qt-hint", text: "Show mastery for" });
      const picker = scopeRow.createEl("select", { cls: "qt-select", attr: { "aria-label": "Show mastery for" } });
      picker.createEl("option", { value: "", text: "All questions" });
      for (const scope of progress.masteryScopes) picker.createEl("option", { value: scope, text: scope });
      picker.value = progress.masteryScope;
      picker.addEventListener("change", () => {
        this.masteryScope = picker.value;
        if (p.settings) {
          p.settings.masteryScope = this.masteryScope;
          p.save();
        }
        this.render();
      });
    }
    const windowRow = root.createDiv({ cls: "qt-chips qt-progress-window" });
    for (const days of [0, ...MASTERY_WINDOWS]) {
      const chip = windowRow.createEl("button", { text: days ? `Last ${days} days` : "All time", cls: "qt-chip" });
      if (progress.masteryDays === days) chip.addClass("is-selected");
      chip.setAttr("aria-pressed", progress.masteryDays === days ? "true" : "false");
      chip.addEventListener("click", () => {
        this.masteryDays = days;
        if (p.settings) {
          p.settings.masteryDays = days;
          p.save();
        }
        this.render();
      });
    }
    const scopeLabel = progress.masteryScope ? ` in ${progress.masteryScope}` : "";
    const windowLabel = progress.masteryDays ? ` in the last ${progress.masteryDays} days` : "";
    const practiceWindow = progress.masteryDays ? ` from the last ${progress.masteryDays} days` : "";
    root.createDiv({
      cls: "qt-hint",
      text: mastery.total
        ? `${mastery.tried} of ${mastery.total} question${mastery.total === 1 ? "" : "s"}${scopeLabel} tried${windowLabel}. Mastery is practice accuracy on each note, weakest band first.`
        : progress.masteryScope
          ? `No questions in ${progress.masteryScope} yet.`
          : "No question notes yet. Every question you try lands in a band here.",
    });
    if (!progress.masteryScopes.length) {
      root.createDiv({ cls: "qt-hint", text: "Add a course property to question notes to compare mastery by subject." });
    }
    if (mastery.total) {
      const trend = progress.masteryTrend;
      const change = trend && trend.hasComparison && trend.direction !== "same" ? ` is-${trend.direction}` : "";
      root.createDiv({ cls: `qt-progress-delta qt-mastery-trend${change}`, text: masteryTrendText(trend) });
      const stack = root.createDiv({ cls: "qt-progress-stack" });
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
      const legend = root.createDiv({ cls: "qt-progress-legend" });
      for (const band of mastery.bands) {
        const line = legend.createDiv({ cls: "qt-progress-legend-row" });
        line.createSpan({ cls: `qt-progress-swatch is-${band.id}` });
        line.createSpan({ cls: "qt-progress-legend-label", text: band.label });
        line.createSpan({ cls: "qt-progress-legend-count", text: `${band.count} · ${fmtPct(band.pct)}` });
        if (!band.count) continue;
        const go = line.createEl("button", { text: "Practice", cls: "qt-link" });
        go.setAttr(
          "aria-label",
          `Practice ${band.count} ${band.label.toLowerCase()} question${band.count === 1 ? "" : "s"}${scopeLabel}${practiceWindow}`
        );
        go.addEventListener("click", () => {
          const pool = bandQuestions(questionsInScope(questions, progress.masteryScope, registry), band.id, { days: progress.masteryDays, today: now });
          const windowText = progress.masteryDays ? ` · last ${progress.masteryDays} days` : " · all time";
          p.practiceQuestionPool(pool, `${band.label}${progress.masteryScope ? ` · ${progress.masteryScope}` : ""}${windowText}`);
        });
      }
      root.createDiv({ cls: "qt-hint", text: MASTERY_POOL_NOTE });
    }

    this.renderAdaptiveFocus(root, questions, progress.masteryScope, registry);

    const range = root.createDiv({ cls: "qt-chips" });
    for (const weeks of [4, 8, 12]) {
      const chip = range.createEl("button", { text: `${weeks} weeks`, cls: "qt-chip" });
      if (this.progressWeeks === weeks) chip.addClass("is-selected");
      chip.setAttr("aria-pressed", this.progressWeeks === weeks ? "true" : "false");
      chip.addEventListener("click", () => {
        this.progressWeeks = weeks;
        this.render();
      });
    }
    renderHeatmap(root, dash);

    if (progress.courses.length) {
      root.createEl("h3", { cls: "qt-today-section", text: "Course progress" });
      root.createDiv({ cls: "qt-hint", text: "Practice accuracy per course, with the study time you logged against it." });
      const list = root.createDiv({ cls: "qt-ins-list" });
      for (const row of progress.courses) {
        const line = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: row.course });
        main.createDiv({
          cls: "qt-hint",
          text: row.attempts
            ? `${row.attempts} attempt${row.attempts === 1 ? "" : "s"} · ${row.minutes} min studied`
            : `${row.notes} note${row.notes === 1 ? "" : "s"} · not tried yet · ${row.minutes} min studied`,
        });
        const band = row.accuracy === null ? "" : row.accuracy < 0.6 ? "is-low" : row.accuracy < 0.8 ? "is-mid" : "is-high";
        paintMeter(line, {
          pct: Math.round((row.accuracy || 0) * 100),
          band,
          label: `${row.course} practice accuracy`,
          text: fmtPct(row.accuracy),
          valueText: row.accuracy === null ? "not tried yet" : fmtPct(row.accuracy),
        });
        if (row.notes && row.course !== "No course") {
          line.createEl("button", { text: "Practice" }).addEventListener("click", () => p.practiceWith({ course: [row.course] }, "smart"));
        }
      }
    }

    if (progress.frq && progress.frq.attempts) {
      root.createEl("h3", { cls: "qt-today-section", text: "Free-response practice" });
      root.createDiv({
        cls: "qt-hint",
        text: `${progress.frq.attempts} saved FRQ attempt${progress.frq.attempts === 1 ? "" : "s"} averaging ${fmtPct(progress.frq.average / 100)}. This uses the same practice-accuracy scale as questions, not a predicted AP score.`,
      });
      const frqList = root.createDiv({ cls: "qt-ins-list" });
      for (const row of progress.frq.courses.slice(0, 6)) {
        const line = frqList.createDiv({ cls: "qt-ins-row" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: row.course });
        main.createDiv({ cls: "qt-hint", text: `${row.attempts} attempt${row.attempts === 1 ? "" : "s"} · ${row.band}` });
        const band = row.average < 60 ? "is-low" : row.average < 80 ? "is-mid" : "is-high";
        paintMeter(line, {
          pct: Math.round(row.average),
          band,
          label: `${row.course} free-response average`,
          text: fmtPct(row.average / 100),
          valueText: fmtPct(row.average / 100),
        });
      }
    }

    root.createEl("h3", { cls: "qt-today-section", text: "Next up" });
    const next = progress.next;
    const box = root.createDiv({ cls: "qt-progress-next" });
    if (next.weak) {
      const line = box.createDiv({ cls: "qt-progress-next-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: `Weakest skill: ${next.weak.value}` });
      main.createDiv({
        cls: "qt-hint",
        text: `${fmtPct(next.weak.accuracy)} correct over ${next.weak.attempts} attempt${next.weak.attempts === 1 ? "" : "s"}`,
      });
      line.createEl("button", { text: "Practice", cls: "mod-cta" }).addEventListener("click", () => p.practiceWith({ skill: [next.weak.value] }, "smart"));
    } else {
      box.createDiv({ cls: "qt-hint", text: "Your weakest skill shows up once questions have a skill property and some attempts." });
    }
    box.createDiv({
      cls: "qt-hint",
      text: `${next.due} due · ${next.fresh} new · ${next.hidden} hidden · ${next.dueCards} card${next.dueCards === 1 ? "" : "s"} due`,
    });
    const row = box.createDiv({ cls: "qt-row qt-small-row" });
    if (next.due) row.createEl("button", { text: `Review ${next.due} due`, cls: "mod-cta" }).addEventListener("click", () => p.practiceWith({}, "due"));
    if (next.fresh) row.createEl("button", { text: `Practice ${next.fresh} new` }).addEventListener("click", () => p.practiceWith({}, "unseen"));
    if (cards.length) row.createEl("button", { text: next.dueCards ? "Review flashcards" : "Open flashcards" }).addEventListener("click", () => p.activateCards());

    root.createDiv({ cls: "qt-hint qt-dash-privacy", text: "Everything on this page is calculated locally from your notes; nothing is uploaded." });
  }

  /**
   * What Adaptive mastery would work through next: the selector's own ranked
   * facets for the chosen scope, with the evidence behind each row.
   */
  renderAdaptiveFocus(root, questions, scope, registry) {
    const scoped = questionsInScope(questions, scope, registry);
    const rows = adaptiveFocusRows(questions, scoped, 6);
    root.createEl("h3", { cls: "qt-today-section", text: "Adaptive focus" });
    root.createDiv({
      cls: "qt-hint",
      text: "The order Adaptive mastery would work through: credit-weighted accuracy per course, unit, skill, test or tag. Slower and skipped answers raise a row, and another course's results never count for it.",
    });
    if (!rows.length) {
      root.createDiv({
        cls: "qt-hint",
        text: scoped.length
          ? "Answer a few questions and the areas Adaptive mastery would target appear here."
          : "No questions in this scope yet.",
      });
      return;
    }
    const list = root.createDiv({ cls: "qt-ins-list qt-adaptive-focus" });
    for (const row of rows) {
      const line = list.createDiv({ cls: "qt-ins-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: adaptiveFacetName(row) });
      const facts = [
        `${row.attempts} attempt${row.attempts === 1 ? "" : "s"} over ${row.questions} question${row.questions === 1 ? "" : "s"}`,
      ];
      if (row.skipped) facts.push(`${row.skipped} skipped`);
      if (row.pace !== null && row.pace !== undefined) facts.push(`${Math.round(row.pace * 100)}% of target time`);
      main.createDiv({ cls: "qt-hint", text: facts.join(" · ") });
      const band = row.effective < 0.6 ? "is-low" : row.effective < 0.8 ? "is-mid" : "is-high";
      paintMeter(line, {
        pct: Math.round(row.effective * 100),
        band,
        label: `${adaptiveFacetName(row)} credit-weighted accuracy`,
        text: fmtPct(row.effective),
        valueText: fmtPct(row.effective),
      });
      if (!row.pool.length) continue;
      const go = line.createEl("button", { text: "Practice" });
      const scope = row.scopeLabel || row.scope;
      go.setAttr("aria-label", `Practice ${row.label.toLowerCase()} ${row.value}${scope ? ` in ${scope}` : ""}`);
      go.addEventListener("click", () => this.plugin.practiceQuestionPool(row.pool, `Adaptive focus · ${adaptiveFacetName(row)}`));
    }
    root.createDiv({ cls: "qt-hint", text: "Read-only: this is the selector's ranking. Review dates and the FSRS queue are untouched." });
  }

  renderWeak(root, questions) {
    const p = this.plugin;
    const st = p.settings;
    const o = overallStats(questions);
    root.createDiv({
      cls: "qt-count",
      text: o.attempts
        ? `${o.attempts} attempt${o.attempts === 1 ? "" : "s"} on ${o.seen} of ${o.notes} questions · ${fmtPct(o.accuracy)} correct · ${fmtClock(Math.round(o.avgSeconds))} per question`
        : `${o.notes} questions, none attempted yet.`,
    });

    this.renderWeekly(root, questions);

    const weak = weakestRow(computeStats(questions, "skill"));
    if (weak && weak.accuracy < 1) {
      const b = root.createEl("button", { cls: "mod-cta qt-primary", text: `Practice my weakest skill: ${weak.value}` });
      root.createDiv({
        cls: "qt-hint",
        text: `${fmtPct(weak.accuracy)} correct over ${weak.attempts} attempt${weak.attempts === 1 ? "" : "s"}${weak.attempts < WEAK_MIN_ATTEMPTS ? " (not many yet, so this may change)" : ""}.`,
      });
      b.addEventListener("click", () => p.practiceWith({ skill: [weak.value] }, "smart"));
    } else {
      root.createDiv({
        cls: "qt-hint",
        text: weak
          ? "Every skill you've tried is at 100%. Nothing to fix yet."
          : "Your weakest skill shows up here once your notes have a skill property and you've answered some questions.",
      });
    }

    const chips = root.createDiv({ cls: "qt-chips", attr: { role: "group", "aria-label": "Break the list down by" } });
    for (const [key, label] of STAT_FIELDS) {
      const c = chips.createEl("button", { text: label, cls: "qt-chip" });
      if (this.field === key) c.addClass("is-selected");
      c.setAttr("aria-pressed", this.field === key ? "true" : "false");
      c.addEventListener("click", () => {
        this.field = key;
        this.render();
      });
    }

    const rows = computeStats(questions, this.field);
    if (!rows.length) {
      root.createDiv({ cls: "qt-hint", text: "None of your notes have a value for this yet." });
      return;
    }
    const trends = trendBy(questions, this.field, new Date());
    const list = root.createDiv({ cls: "qt-ins-list" });
    for (const r of rows) {
      const row = list.createDiv({ cls: "qt-ins-row" });
      const main = row.createDiv({ cls: "qt-ins-main" });
      const name = this.field === "folder" ? folderLabel(r.value, st.questionFolder) : r.value;
      main.createDiv({ cls: "qt-ins-name", text: name });
      const delta = trendDelta(trends.get(r.value));
      const trendText = delta === null ? "" : delta === 0 ? " · steady lately" : ` · ${delta > 0 ? "up" : "down"} ${Math.abs(delta)} points in the last 2 weeks`;
      main.createDiv({
        cls: "qt-hint",
        text: r.attempts
          ? `${r.notes} note${r.notes === 1 ? "" : "s"} · ${r.seen} tried · ${fmtClock(Math.round(r.avgSeconds))} on average${trendText}`
          : `${r.notes} note${r.notes === 1 ? "" : "s"} · not tried yet`,
      });
      const band = r.accuracy === null ? "" : r.accuracy < 0.6 ? "is-low" : r.accuracy < 0.8 ? "is-mid" : "is-high";
      paintMeter(row, {
        pct: Math.round((r.accuracy || 0) * 100),
        band,
        label: `${name} accuracy`,
        text: fmtPct(r.accuracy),
        valueText: r.accuracy === null ? "not tried yet" : fmtPct(r.accuracy),
      });
      const go = row.createEl("button", { text: "Practice" });
      go.addEventListener("click", () => p.practiceWith({ [this.field]: [r.value] }, "smart"));
    }
  }

  /**
   * Grill-inspired knowledge record, in this plugin's own UI: concept coverage,
   * the misconceptions the error tags reveal, and the concepts to revisit.
   */
  renderKnowledgeRecord(root) {
    const plugin = this.plugin;
    if (!plugin.knowledgeRecordSettings) return;
    const cfg = plugin.knowledgeRecordSettings();
    root.createEl("h3", { cls: "qt-today-section", text: "Knowledge record" });
    root.createDiv({
      cls: "qt-hint",
      text: "What your notes teach, linked to the practice you have done. Built locally from headings, terms and error tags; your notes remain the source of truth.",
    });
    if (!cfg.enabled) {
      const empty = root.createDiv({ cls: "qt-empty qt-knowledge-empty" });
      empty.createDiv({ cls: "qt-hint", text: "Off by default. Building the record reads note structure on this device and writes a small JSON index. Nothing is sent anywhere." });
      const button = empty.createEl("button", { cls: "mod-cta", text: "Build my knowledge record" });
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await plugin.enableKnowledgeRecord();
          this.render();
        } catch (e) {
          // A failed build used to leave the button disabled for good, so the
          // only control on an empty panel stopped responding with no way back.
          button.disabled = false;
          new Notice(`The knowledge record could not be built: ${(e && e.message) || e}. Nothing was changed; try again.`, 8000);
        }
      });
      return;
    }
    const record = plugin.knowledgeRecord || knowledgeRecord.emptyRecord();
    const summary = knowledgeRecord.recordSummary(record, new Date());
    if (!summary.concepts) {
      const empty = root.createDiv({ cls: "qt-empty qt-knowledge-empty" });
      empty.createDiv({ cls: "qt-hint", text: "No concepts are indexed yet. Build the record to read headings and terms from your notes." });
      const button = empty.createEl("button", { cls: "mod-cta", text: "Build now" });
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await plugin.rebuildKnowledgeRecord();
          this.render();
        } catch (e) {
          button.disabled = false;
          new Notice(`The knowledge record could not be built: ${(e && e.message) || e}. Nothing was changed; try again.`, 8000);
        }
      });
      return;
    }

    const kpis = root.createDiv({ cls: "qt-knowledge-kpis" });
    for (const [value, label] of [
      [summary.notes, "Notes"],
      [summary.concepts, "Concepts"],
      [summary.known, "Known"],
      [summary.due, "Due"],
    ]) {
      const card = kpis.createDiv({ cls: "qt-knowledge-kpi" });
      card.createEl("b", { text: String(value) });
      card.createSpan({ text: label });
    }
    if (summary.missing) {
      root.createDiv({
        cls: "qt-hint qt-knowledge-missing",
        text: `${summary.missing} source note${summary.missing === 1 ? "" : "s"} missing. Their concepts are retained as owed until the note returns or is removed.`,
      });
    }
    const actions = root.createDiv({ cls: "qt-knowledge-actions" });
    const rebuild = actions.createEl("button", { text: "Rebuild record" });
    rebuild.addEventListener("click", async () => {
      rebuild.disabled = true;
      try {
        await plugin.rebuildKnowledgeRecord();
        this.render();
      } catch (e) {
        new Notice(`The knowledge record could not be rebuilt: ${(e && e.message) || e}. Nothing was changed; try again.`, 8000);
        rebuild.disabled = false;
      }
    });
    const copy = actions.createEl("button", { text: "Copy learner digest" });
    copy.addEventListener("click", () => plugin.copyLearnerDigest());

    const rows = knowledgeRecord.noteRows(record, new Date()).slice(0, 8);
    if (rows.length) {
      root.createDiv({ cls: "qt-label", text: "Coverage by note" });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-notes" });
      for (const row of rows) {
        const line = list.createDiv({ cls: `qt-ins-row qt-knowledge-note is-${row.band}` });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const link = main.createEl("a", { cls: `qt-link is-${row.band}`, text: row.label });
        makeKeyboardClickable(link, () => this.openKnowledgeNote(row.path), { role: "link" });
        if (row.missing) line.addClass("is-missing");
        main.createDiv({
          cls: "qt-hint",
          text: `${row.known}/${row.total} concepts known · ${row.tested} tested · ${row.due} due${row.missing ? " · source missing" : ""}`,
        });
        const band = row.band === "strong" ? "is-high" : row.band === "developing" ? "is-mid" : row.band === "weak" ? "is-low" : "";
        const covered = `${Math.round(row.coverage * 100)}%`;
        paintMeter(line, {
          pct: Math.round(row.coverage * 100),
          band,
          label: `${row.label} concept coverage`,
          text: covered,
          valueText: covered,
        });
      }
    }

    const misconceptions = knowledgeRecord.topMisconceptions(record, 6);
    if (misconceptions.length) {
      root.createDiv({ cls: "qt-label", text: "Misconceptions" });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-misconceptions" });
      for (const row of misconceptions) {
        const line = list.createDiv({ cls: `qt-ins-row qt-knowledge-misconception is-${row.open ? "open" : "fixed"}` });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const title = main.createDiv({ cls: "qt-knowledge-mis-title" });
        title.createSpan({ cls: "qt-knowledge-mis-label", text: row.label });
        title.createSpan({ cls: `qt-knowledge-state is-${row.open ? "open" : "fixed"}`, text: row.open ? "Open" : "Fixed" });
        main.createDiv({
          cls: "qt-hint",
          text: `${row.count} miss${row.count === 1 ? "" : "es"} across ${row.notes.length} note${row.notes.length === 1 ? "" : "s"}${row.concepts.length ? ` · ${row.concepts.join(", ")}` : ""}`,
        });
      }
    }

    const weak = knowledgeRecord
      .allConcepts(record)
      .filter((concept) => concept.attempts > 0)
      .sort((a, b) => b.incorrect - a.incorrect || b.partial - a.partial || a.label.localeCompare(b.label))
      .slice(0, 6);
    if (weak.length) {
      root.createDiv({ cls: "qt-label", text: "Concepts to revisit" });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-weak" });
      for (const concept of weak) {
        const line = list.createDiv({ cls: "qt-ins-row qt-knowledge-concept" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-knowledge-concept-label", text: concept.label });
        main.createDiv({
          cls: "qt-hint",
          text: `${concept.noteLabel}${concept.missingNote ? " (source missing)" : ""} · ${concept.correct}/${concept.attempts} right${concept.lastError ? ` · ${knowledgeRecord.tagLabel(concept.lastError).toLowerCase()}` : ""}`,
        });
      }
    }
    root.createDiv({ cls: "qt-hint", text: "The record is a local index, not a second schedule: a concept's due date is projected from the questions linked to its note. Edit a note and rebuild to refresh it." });
  }

  openKnowledgeNote(path) {
    const file = this.app.vault.getAbstractFileByPath(path) || (this.app.metadataCache.getFirstLinkpathDest ? this.app.metadataCache.getFirstLinkpathDest(path, "") : null);
    if (file) this.app.workspace.getLeaf("tab").openFile(file);
    else new Notice(`That source note is no longer in the vault: ${path}`);
  }

  /** Mastery per source note, weakest first. A local list, not an upload. */
  renderConcepts(root, questions) {
    const rows = conceptMasteryRows(questions);
    root.createEl("h3", { cls: "qt-today-section", text: "Concept mastery" });
    root.createDiv({
      cls: "qt-hint",
      text: "One row per note that generated practice items, weakest first. The meter is practice accuracy on that note's linked questions; open a note to reread it.",
    });
    if (!rows.length) {
      root.createDiv({
        cls: "qt-empty",
        text: "No linked practice yet. Generate practice from a course note, or write questions with source_note, and they are grouped here.",
      });
      return;
    }
    const list = root.createDiv({ cls: "qt-ins-list qt-concept-list" });
    for (const row of rows) {
      const line = list.createDiv({ cls: `qt-ins-row qt-concept is-${row.band}` });
      const main = line.createDiv({ cls: "qt-ins-main" });
      const link = main.createEl("a", { text: row.label, cls: `qt-link qt-concept-link is-${row.band}` });
      makeKeyboardClickable(
        link,
        () => {
          const file = this.app.vault.getAbstractFileByPath(row.path) || (this.app.metadataCache.getFirstLinkpathDest ? this.app.metadataCache.getFirstLinkpathDest(row.path, "") : null);
          if (file) this.app.workspace.getLeaf("tab").openFile(file);
          else root.createDiv({ cls: "qt-hint", text: `That source note is no longer in the vault: ${row.path}` });
        },
        { role: "link" }
      );
      main.createDiv({
        cls: "qt-hint",
        text: row.attempts
          ? `${row.questions} question${row.questions === 1 ? "" : "s"} · ${fmtPct(row.accuracy)} correct over ${row.attempts} attempt${row.attempts === 1 ? "" : "s"}`
          : `${row.questions} question${row.questions === 1 ? "" : "s"} · not tried yet`,
      });
      const band = row.band === "weak" ? "is-low" : row.band === "developing" ? "is-mid" : row.band === "strong" ? "is-high" : "";
      paintMeter(line, {
        pct: Math.round((row.accuracy || 0) * 100),
        band,
        label: `${row.label} practice accuracy`,
        text: row.accuracy === null ? "—" : fmtPct(row.accuracy),
        valueText: row.accuracy === null ? "not tried yet" : fmtPct(row.accuracy),
      });
    }
    root.createDiv({ cls: "qt-hint", text: "Mastery is practice accuracy, not a grade. A note with no attempts stays visible but sits at the end." });
  }

  /** Accuracy for each of the last 8 weeks, as a small bar chart. */
  renderWeekly(root, questions) {
    const weeks = weeklyAccuracy(questions, new Date(), 8);
    if (weeks.filter((w) => w.attempts).length < 2) return; // one week isn't a trend
    root.createDiv({ cls: "qt-label", text: "Accuracy by week" });
    const chart = root.createDiv({ cls: "qt-trend" });
    for (const w of weeks) {
      const col = chart.createDiv({ cls: "qt-trend-col" });
      col.setAttr("title", w.attempts ? `Week of ${w.start}: ${fmtPct(w.accuracy)} of ${w.attempts} attempts` : `Week of ${w.start}: no attempts`);
      const bar = col.createDiv({ cls: "qt-trend-bar" });
      const band = w.accuracy === null ? "" : w.accuracy < 0.6 ? "is-low" : w.accuracy < 0.8 ? "is-mid" : "is-high";
      bar.createDiv({ cls: `qt-meter-fill ${band}` }).setCssProps({ "--qt-pct": `${Math.round((w.accuracy || 0) * 100)}%` });
      col.createDiv({ cls: "qt-hint qt-trend-lab", text: w.accuracy === null ? "" : fmtPct(w.accuracy) });
    }
    root.createDiv({ cls: "qt-hint", text: "Each bar is one week, oldest on the left." });
  }

  /** Missed FRQ rubric criteria from saved attempts. Scheduler routing is still open. */
  async renderFrqWeak(root) {
    if (!this.plugin.getFrqWeakSpotRows) return;
    const box = root.createDiv({ cls: "qt-frq-weak" });
    box.createEl("h3", { cls: "qt-today-section", text: "FRQ criteria to review" });
    let rows = [];
    try {
      rows = await this.plugin.getFrqWeakSpotRows();
    } catch (e) {
      rows = [];
    }
    if (!rows.length) {
      box.createDiv({ cls: "qt-hint", text: "Saved FRQ attempts will show missed rubric criteria here." });
      return;
    }
    box.createDiv({
      cls: "qt-hint",
      text: "Built from criteria marked short in your saved AP FRQ attempts. This is a practice signal, not a score prediction.",
    });
    for (const row of rows.slice(0, 6)) {
      const line = box.createDiv({ cls: "qt-ins-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: row.criterion });
      main.createDiv({
        cls: "qt-hint",
        text: `${row.course} · short in ${row.misses} of ${row.attempts} attempt${row.attempts === 1 ? "" : "s"}`,
      });
      const go = line.createEl("button", { text: "Practice", cls: "qt-link" });
      go.addEventListener("click", () => this.plugin.openFrqGrader(row.path ? { path: row.path } : undefined));
    }
    box.createEl("button", { cls: "mod-cta qt-primary", text: "Open AP FRQ practice" }).addEventListener("click", () => this.plugin.openFrqGrader());
  }

  renderErrors(root, questions) {
    const p = this.plugin;
    const groups = errorLog(questions);
    if (!groups.length) {
      root.createDiv({
        cls: "qt-hint",
        text: "No missed questions yet. When you miss one, pick why on the result screen and it will be grouped here.",
      });
      return;
    }
    root.createDiv({ cls: "qt-hint", text: "Questions whose latest attempt was a miss, grouped by the reason you gave." });
    const exportSheet = root.createEl("button", { text: "Export due review sheet", cls: "qt-link" });
    exportSheet.addEventListener("click", () => p.exportReviewSheet());
    for (const g of groups) {
      const key = g.type || "(none)";
      const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "none";
      const headId = `qt-ins-group-${slug}`;
      const listId = `qt-ins-notes-${slug}`;
      const box = root.createDiv({ cls: "qt-ins-group", attr: { role: "group", "aria-labelledby": headId } });
      const head = box.createDiv({ cls: "qt-fset-head" });
      head.createEl("h4", { cls: "qt-ins-name", text: g.type || "No reason picked", attr: { id: headId } });
      head.createSpan({
        cls: "qt-hint",
        text: g.type ? `${g.notes.length} still missed · ${g.total} in all` : `${g.notes.length} still missed`,
      });
      const expanded = Boolean(this.showAll[key]);
      const shown = expanded ? g.notes : g.notes.slice(0, 8);
      const list = box.createEl("ul", { cls: "qt-ins-notes", attr: { id: listId } });
      for (const q of shown) {
        const row = list.createEl("li", { cls: "qt-ins-note" });
        const a = row.createEl("a", { text: officialIdOf(q.fm) || str(q.fm.question_id) || q.file.basename, cls: "qt-link" });
        makeKeyboardClickable(a, () => this.app.workspace.getLeaf("tab").openFile(q.file), { role: "link" });
        const bits = [q.fm.skill, q.fm.difficulty, str(q.fm["date attempted"]).slice(0, 10)].filter(Boolean).join(" · ");
        if (bits) row.createSpan({ cls: "qt-hint", text: bits });
      }
      if (g.notes.length > shown.length || expanded) {
        const more = box.createEl("button", { text: expanded ? "Show fewer" : `Show all ${g.notes.length}`, cls: "qt-link" });
        more.setAttr("aria-expanded", expanded ? "true" : "false");
        more.setAttr("aria-controls", listId);
        this.claimFocus(`showall:${key}`, more);
        more.addEventListener("click", () => {
          this.showAll[key] = !expanded;
          this.render(`showall:${key}`);
        });
      }
      const go = box.createEl("button", { text: g.type ? `Practice these (${g.notes.length})` : `Practice all missed` });
      go.addEventListener("click", () => p.practiceWith(g.type ? { last_error_type: [g.type] } : {}, "missed"));
    }
  }
}

module.exports = {
  VIEW_TYPE_INSIGHTS,
  InsightsView,
};
