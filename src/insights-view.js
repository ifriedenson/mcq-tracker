"use strict";
const { ItemView, Notice } = require("obsidian");
const { WEAK_MIN_ATTEMPTS, computeStats, errorLog, fmtPct, overallStats, trendBy, trendDelta, weakestRow, weeklyAccuracy } = require("./stats");
const { fmtClock, localDate, str } = require("./util");
const { makeKeyboardClickable, focusFingerprint, focusMatches } = require("./view-helpers");
const { paintMeter } = require("./meter");
const { STAT_FIELDS } = require("./constants");
const { folderLabel, officialIdOf } = require("./filters");
const { buildDashboard } = require("./analytics");
const { courseHealthReport } = require("./course-health");
const { courseDashboard } = require("./study-workspace");
const { conceptMasteryRows } = require("./concept-mastery");
const knowledgeRecord = require("./knowledge-record");
const { renderBreakdown, renderCalibration, renderGrade, renderHeatmap, renderRetention, renderSkips } = require("./analytics-embed");
const { masteryPoolNote, MASTERY_WINDOWS, bandQuestions, buildProgress, masteryScopes, masteryTrendText, masteryWindowDays, scopeQuestions: questionsInScope } = require("./progress");
const { facetsOf, rankFacets } = require("./mastery-picker");
const { t, tp } = require("./strings");

/* ------------------------------------------- weak spots and error log */

/* Catalogue keys for the adaptive facet kinds (shared with Practice). */
const ADAPTIVE_FACET_KEYS = {
  skill: "practice-view_0392",
  unit: "practice-view_0393",
  topic: "insights-view_0241",
  subtopic: "insights-view_0242",
  test: "practice-view_0389",
  exam: "insights-view_0243",
  course: "practice-view_0388",
  section: "practice-view_0390",
  tags: "insights-view_0244",
};

/** Display name for one adaptive facet kind in the live language. */
function adaptiveFacetLabel(kind) {
  const key = ADAPTIVE_FACET_KEYS[kind];
  return key ? t(key) : kind; // i18n-allow-dynamic: key comes from the table above
}

/* Default English confidence labels stored in settings; the display shows the
   translated default while any custom label the learner typed stays as typed. */
const CONFIDENCE_DEFAULT_KEYS = {
  "Guessing": "analytics_conf_1",
  "Probably Right": "analytics_conf_2",
  "Confident": "analytics_conf_3",
};

/** The dashboard calibration with the default confidence labels in the live language. */
function localizedCalibration(data) {
  const calibration = data && data.calibration;
  if (!calibration || !Array.isArray(calibration.buckets)) return data;
  const buckets = calibration.buckets.map((bucket) => {
    const key = CONFIDENCE_DEFAULT_KEYS[bucket.label];
    return key ? Object.assign({}, bucket, { label: t(key) }) : bucket; // i18n-allow-dynamic: key comes from CONFIDENCE_DEFAULT_KEYS above
  });
  return Object.assign({}, data, { calibration: Object.assign({}, calibration, { buckets }) });
}

/** A ranked facet as a readable row name, with its course when it has one. */
function adaptiveFacetName(row) {
  const label = adaptiveFacetLabel(row.kind);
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
      label: adaptiveFacetLabel(row.kind),
      scopeLabel: courseNames.get(row.scope) || row.scope,
      pool: scoped.filter((question) =>
        facetsOf(question).some((facet) => facet.kind === row.kind && facet.value === row.value && facet.scope === row.scope)
      ),
    }));
}

const VIEW_TYPE_INSIGHTS = "question-tracker-insights";

/* The five sections, in the order the tab strip draws them. */
const INSIGHTS_TABS = [
  ["overview", "insights-view_tab_overview"],
  ["progress", "insights-view_tab_progress"],
  ["weak", "insights-view_tab_weak"],
  ["concepts", "insights-view_tab_concepts"],
  ["errors", "insights-view_tab_errors"],
];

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
    return t("insights-view_0003");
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
      root.createDiv({ cls: "qt-hint", text: t("insights-view_0002") });
      return;
    }
    const head = root.createDiv({ cls: "qt-screen-head" });
    head.createEl("h2", { text: t("insights-view_0003") });
    head.createDiv({ cls: "qt-screen-subtitle", text: t("insights-view_0004") });
    const tabs = root.createDiv({
      cls: "qt-row qt-small-row qt-tabbar",
      attr: { role: "tablist", "aria-label": t("insights-view_0005") },
    });
    for (const [id, key] of INSIGHTS_TABS) {
      const active = this.tab === id;
      const b = tabs.createEl("button", {
        text: t(key), // i18n-allow-dynamic: key is always one of the INSIGHTS_TABS literals above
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
      else panel.createDiv({ cls: "qt-empty", text: t("insights-view_0006") });
      this.renderFrqWeak(panel);
      return;
    }
    if (this.tab === "concepts") {
      this.renderKnowledgeRecord(panel);
      this.renderConcepts(panel, questions);
      return;
    }
    if (!questions.length) {
      panel.createDiv({ cls: "qt-empty", text: t("insights-view_0007") });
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

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0008") });
    root.createDiv({
      cls: "qt-hint",
      text: t("insights-view_0009"),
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
    const gradedBit = gradedCourses.length ? tp("insights-view_0194", gradedCourses.length) : "";
    summary(
      t("insights-view_0186"),
      practiceGrade ? practiceGrade.grade : gradedCourses.length ? gradedCourses.slice(0, 3).map((row) => row.letter).join(" · ") : "—",
      practiceGrade
        ? t("insights-view_0191", { accuracy: fmtPct(practiceGrade.accuracy), courses: gradedBit })
        : gradedCourses.length
          ? tp("insights-view_0192", gradedCourses.length)
          : t("insights-view_0193")
    );
    summary(
      t("insights-view_0187"),
      health && health.total ? `${health.good}/${health.total}` : "—",
      health && health.total ? t("insights-view_0195", { watch: health.watch, atRisk: health.atRisk }) : t("insights-view_0196")
    );
    const memoryCards = data.memory && data.memory.cards ? data.memory.cards : 0;
    const retentionBit = data.retention && data.retention.attempts ? t("insights-view_0198", { accuracy: fmtPct(data.retention.accuracy) }) : "";
    summary(
      t("insights-view_0188"),
      memoryCards ? fmtPct(data.memory.now) : "—",
      memoryCards
        ? tp("insights-view_0197", memoryCards, { retention: retentionBit })
        : t("insights-view_0199")
    );
    const dueDays = data.forward.days.filter((day) => day.count).length;
    const dueDaysBit = tp("insights-view_0201", dueDays);
    summary(
      t("insights-view_0189"),
      String(data.forward.total),
      tp("insights-view_0200", data.cardStats.due, { days: dueDaysBit })
    );
    const readiness =
      plan && plan.readiness !== null && plan.readiness !== undefined && Number.isFinite(Number(plan.readiness))
        ? Number(plan.readiness)
        : null;
    const readinessWhen = plan ? (plan.daysLeft === 0 ? t("insights-view_0204") : tp("insights-view_0205", plan.daysLeft)) : "";
    summary(
      t("insights-view_0190"),
      readiness === null ? "—" : `${Math.round(readiness)}%`,
      plan ? t("insights-view_0202", { course: plan.course, when: readinessWhen }) : t("insights-view_0203")
    );

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0010") });
    if (!health || !health.total) {
      root.createDiv({ cls: "qt-hint qt-dash-watch-note", text: t("insights-view_0011") });
    } else if (!health.watch && !health.atRisk) {
      root.createDiv({
        cls: "qt-hint qt-dash-watch-note",
        text: tp("insights-view_0084", health.total),
      });
    } else {
      root.createDiv({
        cls: "qt-hint",
        text: tp("insights-view_0085", health.warnings, { good: health.good, watch: health.watch, atRisk: health.atRisk }),
      });
      const healthList = root.createDiv({ cls: "qt-ins-list" });
      for (const row of health.rows.filter((entry) => entry.status !== "good")) {
        const line = healthList.createDiv({ cls: "qt-ins-row" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const statusText = row.status === "at-risk" ? t("insights-view_0086") : t("insights-view_0087");
        main.createDiv({ cls: "qt-ins-name", text: t("insights-view_0088", { name: row.name, status: statusText }) });
        for (const check of row.checks.filter((entry) => entry.level === "warn").slice(0, 3)) main.createDiv({ cls: "qt-hint", text: check.text });
      }
    }

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0012") });
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0013") });
    const tiles = root.createDiv({ cls: "qt-dash-stats qt-dash-activity" });
    const tile = (label, value, hint) => {
      const box = tiles.createDiv({ cls: "qt-dash-stat" });
      box.createDiv({ cls: "qt-dash-value", text: value });
      box.createDiv({ cls: "qt-dash-label", text: label });
      if (hint) box.createDiv({ cls: "qt-hint", text: hint });
    };
    const frqBit = data.frq && data.frq.attempts ? t("insights-view_0139", { n: data.frq.attempts }) : "";
    const attemptsHint = tp("insights-view_0138", o.notes, { seen: o.seen, frq: frqBit });
    const accuracyFrqBit = data.frq && data.frq.attempts ? t("insights-view_0141", { avg: fmtPct(data.frq.average) }) : "";
    const accuracyHint = data.knowledge.attempts ? t("insights-view_0140", { acc: fmtPct(o.accuracy), frq: accuracyFrqBit }) : t("insights-view_0142");
    tile(t("insights-view_0128"), String(data.knowledge.attempts), attemptsHint);
    tile(t("insights-view_0129"), fmtPct(data.knowledge.accuracy), accuracyHint);
    tile(t("insights-view_0130"), `${data.study.todayMinutes} min`, tp("insights-view_0143", data.study.streak));
    tile(t("insights-view_0131"), String(data.cardStats.due), t("insights-view_0144", { total: data.cardStats.total }));
    if (data.memory && data.memory.cards) tile(t("insights-view_0132"), fmtPct(data.memory.now), tp("insights-view_0145", data.memory.cards));
    tile(t("insights-view_0133"), String(data.forward.total), tp("insights-view_0146", data.forward.days.filter((day) => day.count).length));
    if (data.assignments) tile(t("insights-view_0134"), String(data.assignments.open), data.assignments.overdue ? t("insights-view_0147", { overdue: data.assignments.overdue, total: data.assignments.total }) : t("insights-view_0148", { today: data.assignments.dueToday, total: data.assignments.total }));
    tile(t("insights-view_0135"), String(o.skipped), o.skipped ? t("insights-view_0149") : t("insights-view_0150"));
    renderGrade(root, data);

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0014") });
    const loggedMinutes = tp("insights-view_0090", studyMinutes);
    root.createDiv({
      cls: "qt-hint",
      text: tp("insights-view_0089", activeDays, { minutes: loggedMinutes }),
    });
    const heat = root.createDiv({ cls: "qt-dash-heat" });
    for (const week of data.heatmap) {
      const col = heat.createDiv({ cls: "qt-dash-week" });
      for (const day of week.days) {
        const cell = col.createDiv({ cls: `qt-dash-day is-level-${day.level}${day.future ? " is-future" : ""}` });
        cell.setAttr("title", tp("insights-view_0091", day.attempts, { date: day.date, minutes: day.minutes }));
        cell.setAttr("aria-label", t("insights-view_0092", { date: day.date, minutes: day.minutes, attempts: day.attempts }));
      }
    }
    const legend = root.createDiv({ cls: "qt-dash-legend" });
    legend.createSpan({ cls: "qt-hint", text: t("insights-view_0015") });
    for (let i = 0; i < 5; i++) legend.createSpan({ cls: `qt-dash-day is-level-${i}` });
    legend.createSpan({ cls: "qt-hint", text: t("insights-view_0016") });

    renderCalibration(root, localizedCalibration(data));
    renderRetention(root, data);

    const chips = root.createDiv({ cls: "qt-chips", attr: { role: "group", "aria-label": t("insights-view_0017") } });
    for (const [field, key] of [["skill", "insights-view_0093"], ["domain", "insights-view_0094"], ["difficulty", "insights-view_0095"]]) {
      const chip = chips.createEl("button", { text: t(key), // i18n-allow-dynamic: key is always one of the field label keys above
        cls: "qt-chip" });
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
      root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0018") });
      const list = root.createDiv({ cls: "qt-ins-list" });
      const max = Math.max(...data.byCourse.map(([, minutes]) => minutes), 1);
      for (const [course, minutes] of data.byCourse) {
        const row = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
        const main = row.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: course });
        main.createDiv({ cls: "qt-hint", text: tp("insights-view_0096", minutes) });
        paintMeter(row, {
          pct: Math.round((minutes / max) * 100),
          band: "is-high",
          label: t("insights-view_0019", { course }),
          valueText: tp("insights-view_0239", minutes),
        });
      }
    }

    if (plan) {
      root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0020") });
      const box = root.createDiv({ cls: "qt-dash-exam" });
      box.createDiv({
        cls: "qt-today-kicker",
        text: plan.daysLeft === 0 ? t("insights-view_0024") : tp("insights-view_0025", plan.daysLeft, { n: plan.daysLeft }),
      });
      box.createDiv({ cls: "qt-today-title", text: plan.course });
      box.createDiv({
        cls: "qt-today-meta",
        text: t("insights-view_0021", {
          readiness: readiness === null ? "—" : t("insights-view_0021-pct", { pct: Math.round(readiness) }),
          due: plan.due,
          fresh: plan.fresh,
          cards: plan.cardsDue,
          topics: plan.topics
            ? t("insights-view_0021-topics", {
              m: plan.topics.mastered,
              d: plan.topics.declared,
              p: plan.topics.pct,
            })
            : "",
        }),
      });
      box.createEl("button", { text: t("insights-view_0022"), cls: "mod-cta" }).addEventListener("click", () => p.startStudyPlan(plan, false));
    }

    root.createDiv({ cls: "qt-hint qt-dash-privacy", text: t("insights-view_0023") });
  }

  /** First run: explain what fills the dashboard and offer the smallest useful actions. */
  renderOverviewEmpty(root, { questions, data, gradebook }) {
    const p = this.plugin;
    const card = root.createDiv({ cls: "qt-dash-empty" });
    card.createDiv({ cls: "qt-today-kicker", text: t("insights-view_0218") });
    card.createEl("h3", { text: t("insights-view_0025") });
    card.createDiv({
      cls: "qt-hint qt-dash-empty-copy",
      text: t("insights-view_0026"),
    });
    const facts = card.createDiv({ cls: "qt-dash-empty-facts" });
    let factCount = 0;
    const fact = (text) => {
      facts.createSpan({ text });
      factCount++;
    };
    if (data.overall.notes) fact(tp("insights-view_0219", data.overall.notes));
    if (data.cardStats.total) fact(tp("insights-view_0220", data.cardStats.total));
    if (gradebook && gradebook.courses && gradebook.courses.length) {
      fact(tp("insights-view_0221", gradebook.courses.length));
    }
    if (!factCount) fact(t("insights-view_0222"));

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
    if (canPractice) action(t("insights-view_0223"), () => p.practiceWith({}, "unseen"));
    if (canReview) action(t("insights-view_0224"), () => p.activateCards());
    if (canLog) action(t("insights-view_0029"), () => p.openFocusLog());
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
        text: t("insights-view_0027"),
      });
      return;
    }

    const hero = root.createDiv({ cls: "qt-progress-hero" });
    const ring = hero.createDiv({ cls: "qt-progress-ring" });
    ring.setCssProps({ "--qt-pct": `${progress.goal.pct}%` });
    ring.setAttr("role", "img");
    ring.setAttr("aria-label", t("insights-view_0151", { minutes: progress.goal.minutes, goal: progress.goal.goalMinutes }));
    const face = ring.createDiv({ cls: "qt-progress-ring-face" });
    face.createDiv({ cls: "qt-progress-ring-value", text: String(progress.goal.minutes) });
    face.createDiv({ cls: "qt-progress-ring-label", text: t("insights-view_0097", { minutes: progress.goal.goalMinutes }) });
    const heroMain = hero.createDiv({ cls: "qt-progress-hero-main" });
    heroMain.createDiv({ cls: "qt-today-kicker", text: t("insights-view_0028") });
    heroMain.createDiv({ cls: "qt-today-title", text: progress.goal.remaining ? t("insights-view_0098", { minutes: progress.goal.remaining }) : t("insights-view_0099") });
    heroMain.createDiv({
      cls: "qt-today-meta",
      text: tp("insights-view_0100", progress.goal.sessionsToday, { streak: progress.goal.streak, minutes: progress.study.weekMinutes }),
    });
    const heroRow = heroMain.createDiv({ cls: "qt-row qt-small-row" });
    heroRow.createEl("button", { text: t("insights-view_0029") }).addEventListener("click", () => p.openFocusLog());
    heroRow
      .createEl("button", { text: t("insights-view_0030"), cls: "mod-cta" })
      .addEventListener("click", () => p.startFocusSession(25, p.settings.studyLog.lastCourse));

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0031") });
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0032") });
    const momentum = progress.momentum;
    const tiles = root.createDiv({ cls: "qt-dash-stats" });
    const tile = (label, value, delta, unit, hint) => {
      const box = tiles.createDiv({ cls: "qt-dash-stat" });
      const deltaSign = delta > 0 ? "+" : "";
      box.createDiv({ cls: "qt-dash-value", text: value });
      box.createDiv({ cls: "qt-dash-label", text: label });
      if (delta === null || delta === undefined) box.createDiv({ cls: "qt-hint", text: t("insights-view_0033") });
      else if (!delta) box.createDiv({ cls: "qt-progress-delta", text: t("insights-view_0034") });
      else box.createDiv({ cls: `qt-progress-delta ${delta > 0 ? "is-up" : "is-down"}`, text: t("insights-view_0101", { sign: deltaSign, delta, unit }) });
      if (hint) box.createDiv({ cls: "qt-hint", text: hint });
    };
    const masteryDaysBit = progress.masteryDays ? t("insights-view_0155", { days: progress.masteryDays }) : "";
    const masteryHint = t("insights-view_0156", { mastered: progress.mastery.mastered, total: progress.mastery.total, days: masteryDaysBit });
    if (momentum) {
      const weekAttemptsHint = tp("insights-view_0152", momentum.current.attempts);
      const activeDaysHint = tp("insights-view_0153", momentum.current.activeDays);
      const goalHint = t("insights-view_0154", { minutes: progress.goal.goalMinutes });
      tile(t("insights-view_0129"), fmtPct(momentum.current.accuracy), momentum.accuracyDelta, " pts", weekAttemptsHint);
      tile(t("insights-view_0128"), String(momentum.current.attempts), momentum.attemptsDelta, "", activeDaysHint);
      tile(t("insights-view_0137"), `${momentum.current.minutes} min`, momentum.minutesDelta, " min", goalHint);
    }
    tile(
      t("insights-view_0136"),
      progress.mastery.total ? fmtPct(progress.mastery.total ? progress.mastery.mastered / progress.mastery.total : null) : "-",
      null,
      "",
      masteryHint
    );

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0035") });
    const mastery = progress.mastery;
    if (progress.masteryScopes.length) {
      const scopeRow = root.createDiv({ cls: "qt-progress-scope" });
      scopeRow.createSpan({ cls: "qt-hint", text: t("insights-view_0036") });
      const picker = scopeRow.createEl("select", { cls: "qt-select", attr: { "aria-label": t("insights-view_0037") } });
      picker.createEl("option", { value: "", text: t("insights-view_0038") });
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
      const chip = windowRow.createEl("button", { text: days ? t("insights-view_0168", { days }) : t("insights-view_0169"), cls: "qt-chip" });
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
    const scopeLabel = progress.masteryScope ? t("insights-view_0170", { scope: progress.masteryScope }) : "";
    const windowLabel = progress.masteryDays ? t("insights-view_0171", { days: progress.masteryDays }) : "";
    const practiceWindow = progress.masteryDays ? t("insights-view_0172", { days: progress.masteryDays }) : "";
    root.createDiv({
      cls: "qt-hint",
      text: mastery.total
        ? tp("insights-view_0173", mastery.total, { tried: mastery.tried, scope: scopeLabel, window: windowLabel })
        : progress.masteryScope
          ? t("insights-view_0174", { scope: progress.masteryScope })
          : t("insights-view_0175"),
    });
    if (!progress.masteryScopes.length) {
      root.createDiv({ cls: "qt-hint", text: t("insights-view_0039") });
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
          .map((band) => tp("insights-view_0176", band.count, { label: band.label, pct: fmtPct(band.pct) }))
          .join(" · ")
      );
      for (const band of mastery.bands) {
        if (!band.count) continue;
        const seg = stack.createDiv({ cls: `qt-progress-seg is-${band.id}` });
        seg.setCssProps({ "--qt-pct": `${band.pct * 100}%` });
        seg.setAttr("title", tp("insights-view_0176", band.count, { label: band.label, pct: fmtPct(band.pct) }));
        /* The legend below is the readable copy of this bar. */
        seg.setAttr("aria-hidden", "true");
      }
      const legend = root.createDiv({ cls: "qt-progress-legend" });
      for (const band of mastery.bands) {
        const line = legend.createDiv({ cls: "qt-progress-legend-row" });
        line.createSpan({ cls: `qt-progress-swatch is-${band.id}` });
        line.createSpan({ cls: "qt-progress-legend-label", text: band.label });
        line.createSpan({ cls: "qt-progress-legend-count", text: t("insights-view_0102", { count: band.count, pct: fmtPct(band.pct) }) });
        if (!band.count) continue;
        const go = line.createEl("button", { text: t("insights-view_0040"), cls: "qt-link" });
        const bandLabel = band.label.toLowerCase();
        go.setAttr(
          "aria-label",
          tp("insights-view_0177", band.count, { label: bandLabel, scope: scopeLabel, window: practiceWindow })
        );
        go.addEventListener("click", () => {
          const pool = bandQuestions(questionsInScope(questions, progress.masteryScope, registry), band.id, { days: progress.masteryDays, today: now });
          const windowText = progress.masteryDays ? t("insights-view_0178", { days: progress.masteryDays }) : t("insights-view_0179");
          const poolScope = progress.masteryScope ? t("insights-view_0180", { scope: progress.masteryScope }) : "";
          p.practiceQuestionPool(pool, t("insights-view_0181", { label: band.label, scope: poolScope, window: windowText }));
        });
      }
      root.createDiv({ cls: "qt-hint", text: masteryPoolNote() });
    }

    this.renderAdaptiveFocus(root, questions, progress.masteryScope, registry);

    const range = root.createDiv({ cls: "qt-chips" });
    for (const weeks of [4, 8, 12]) {
      const chip = range.createEl("button", { text: t("insights-view_0041", { weeks }), cls: "qt-chip" });
      if (this.progressWeeks === weeks) chip.addClass("is-selected");
      chip.setAttr("aria-pressed", this.progressWeeks === weeks ? "true" : "false");
      chip.addEventListener("click", () => {
        this.progressWeeks = weeks;
        this.render();
      });
    }
    renderHeatmap(root, dash);

    if (progress.courses.length) {
      root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0042") });
      root.createDiv({ cls: "qt-hint", text: t("insights-view_0043") });
      const list = root.createDiv({ cls: "qt-ins-list" });
      for (const row of progress.courses) {
        const line = list.createDiv({ cls: "qt-ins-row qt-dash-course" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const courseName = row.course === "No course" ? t("insights-view_0240") : row.course;
        main.createDiv({ cls: "qt-ins-name", text: courseName });
        main.createDiv({
          cls: "qt-hint",
          text: row.attempts
            ? tp("insights-view_0182", row.attempts, { minutes: row.minutes })
            : tp("insights-view_0183", row.notes, { minutes: row.minutes }),
        });
        const band = row.accuracy === null ? "" : row.accuracy < 0.6 ? "is-low" : row.accuracy < 0.8 ? "is-mid" : "is-high";
        paintMeter(line, {
          pct: Math.round((row.accuracy || 0) * 100),
          band,
          label: t("insights-view_0184", { course: courseName }),
          text: fmtPct(row.accuracy),
          valueText: row.accuracy === null ? t("insights-view_0185") : fmtPct(row.accuracy),
        });
        if (row.notes && row.course !== "No course") {
          line.createEl("button", { text: t("insights-view_0044") }).addEventListener("click", () => p.practiceWith({ course: [row.course] }, "smart"));
        }
      }
    }

    if (progress.frq && progress.frq.attempts) {
      root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0045") });
      root.createDiv({
        cls: "qt-hint",
        text: tp("insights-view_0103", progress.frq.attempts, { avg: fmtPct(progress.frq.average / 100) }),
      });
      const frqList = root.createDiv({ cls: "qt-ins-list" });
      for (const row of progress.frq.courses.slice(0, 6)) {
        const line = frqList.createDiv({ cls: "qt-ins-row" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-ins-name", text: row.course });
        main.createDiv({ cls: "qt-hint", text: tp("insights-view_0104", row.attempts, { band: row.band }) });
        const band = row.average < 60 ? "is-low" : row.average < 80 ? "is-mid" : "is-high";
        paintMeter(line, {
          pct: Math.round(row.average),
          band,
          label: t("insights-view_0217", { course: row.course }),
          text: fmtPct(row.average / 100),
          valueText: fmtPct(row.average / 100),
        });
      }
    }

    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0046") });
    const next = progress.next;
    const box = root.createDiv({ cls: "qt-progress-next" });
    if (next.weak) {
      const line = box.createDiv({ cls: "qt-progress-next-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: t("insights-view_0105", { value: next.weak.value }) });
      main.createDiv({
        cls: "qt-hint",
        text: tp("insights-view_0106", next.weak.attempts, { accuracy: fmtPct(next.weak.accuracy) }),
      });
      line.createEl("button", { text: t("insights-view_0047"), cls: "mod-cta" }).addEventListener("click", () => p.practiceWith({ skill: [next.weak.value] }, "smart"));
    } else {
      box.createDiv({ cls: "qt-hint", text: t("insights-view_0048") });
    }
    box.createDiv({
      cls: "qt-hint",
      text: tp("insights-view_0107", next.dueCards, { due: next.due, fresh: next.fresh, hidden: next.hidden }),
    });
    const row = box.createDiv({ cls: "qt-row qt-small-row" });
    if (next.due) row.createEl("button", { text: t("insights-view_0108", { due: next.due }), cls: "mod-cta" }).addEventListener("click", () => p.practiceWith({}, "due"));
    if (next.fresh) row.createEl("button", { text: t("insights-view_0109", { fresh: next.fresh }) }).addEventListener("click", () => p.practiceWith({}, "unseen"));
    if (cards.length) row.createEl("button", { text: next.dueCards ? t("insights-view_0245") : t("insights-view_0246") }).addEventListener("click", () => p.activateCards());

    root.createDiv({ cls: "qt-hint qt-dash-privacy", text: t("insights-view_0049") });
  }

  /**
   * What Adaptive mastery would work through next: the selector's own ranked
   * facets for the chosen scope, with the evidence behind each row.
   */
  renderAdaptiveFocus(root, questions, scope, registry) {
    const scoped = questionsInScope(questions, scope, registry);
    const rows = adaptiveFocusRows(questions, scoped, 6);
    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0050") });
    root.createDiv({
      cls: "qt-hint",
      text: t("insights-view_0051"),
    });
    if (!rows.length) {
      root.createDiv({
        cls: "qt-hint",
        text: scoped.length
          ? t("insights-view_0229")
          : t("insights-view_0230"),
      });
      return;
    }
    const list = root.createDiv({ cls: "qt-ins-list qt-adaptive-focus" });
    for (const row of rows) {
      const line = list.createDiv({ cls: "qt-ins-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: adaptiveFacetName(row) });
      const facts = [
        tp("insights-view_0225", row.attempts, { questions: tp("insights-view_0226", row.questions) }),
      ];
      if (row.skipped) facts.push(t("insights-view_0227", { count: row.skipped }));
      if (row.pace !== null && row.pace !== undefined) facts.push(t("insights-view_0228", { pct: Math.round(row.pace * 100) }));
      main.createDiv({ cls: "qt-hint", text: facts.join(" · ") });
      const band = row.effective < 0.6 ? "is-low" : row.effective < 0.8 ? "is-mid" : "is-high";
      paintMeter(line, {
        pct: Math.round(row.effective * 100),
        band,
          label: t("insights-view_0157", { name: adaptiveFacetName(row) }),
        text: fmtPct(row.effective),
        valueText: fmtPct(row.effective),
      });
      if (!row.pool.length) continue;
      const go = line.createEl("button", { text: t("insights-view_0052") });
      const scope = row.scopeLabel || row.scope;
      const goScope = scope ? t("insights-view_0158", { scope }) : "";
      go.setAttr("aria-label", t("insights-view_0159", { label: row.label.toLowerCase(), value: row.value, scope: goScope }));
      go.addEventListener("click", () => this.plugin.practiceQuestionPool(row.pool, t("insights-view_0160", { name: adaptiveFacetName(row) })));
    }
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0053") });
  }

  renderWeak(root, questions) {
    const p = this.plugin;
    const st = p.settings;
    const o = overallStats(questions);
    root.createDiv({
      cls: "qt-count",
      text: o.attempts
        ? tp("insights-view_0161", o.attempts, { seen: o.seen, notes: o.notes, accuracy: fmtPct(o.accuracy), seconds: fmtClock(Math.round(o.avgSeconds)) })
        : t("insights-view_0162", { notes: o.notes }),
    });

    this.renderWeekly(root, questions);

    const weak = weakestRow(computeStats(questions, "skill"));
    if (weak && weak.accuracy < 1) {
      const weakNote = weak.attempts < WEAK_MIN_ATTEMPTS ? t("insights-view_0112") : "";
      const b = root.createEl("button", { cls: "mod-cta qt-primary", text: t("insights-view_0110", { value: weak.value }) });
      root.createDiv({
        cls: "qt-hint",
        text: tp("insights-view_0111", weak.attempts, { accuracy: fmtPct(weak.accuracy), note: weakNote }),
      });
      b.addEventListener("click", () => p.practiceWith({ skill: [weak.value] }, "smart"));
    } else {
      root.createDiv({
        cls: "qt-hint",
        text: weak
          ? t("insights-view_0163")
          : t("insights-view_0164"),
      });
    }

    const STAT_FIELD_KEYS = { skill: "insights-view_0093", domain: "insights-view_0094", difficulty: "insights-view_0095", folder: "insights-view_0123" };
    const chips = root.createDiv({ cls: "qt-chips", attr: { role: "group", "aria-label": t("insights-view_0054") } });
    for (const [key] of STAT_FIELDS) {
      const c = chips.createEl("button", { text: t(STAT_FIELD_KEYS[key] || STAT_FIELD_KEYS.skill), // i18n-allow-dynamic: key is always one of the stat field keys above
        cls: "qt-chip" });
      if (this.field === key) c.addClass("is-selected");
      c.setAttr("aria-pressed", this.field === key ? "true" : "false");
      c.addEventListener("click", () => {
        this.field = key;
        this.render();
      });
    }

    const rows = computeStats(questions, this.field);
    if (!rows.length) {
      root.createDiv({ cls: "qt-hint", text: t("insights-view_0055") });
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
      const trendText = delta === null ? "" : delta === 0 ? t("insights-view_0231") : delta > 0 ? t("insights-view_0232", { points: Math.abs(delta) }) : t("insights-view_0233", { points: Math.abs(delta) });
      main.createDiv({
        cls: "qt-hint",
        text: r.attempts
          ? `${tp("insights-view_0234", r.notes)} · ${t("insights-view_0235", { seen: r.seen, avg: fmtClock(Math.round(r.avgSeconds)) })}${trendText}`
          : `${tp("insights-view_0234", r.notes)} · ${t("insights-view_0236")}`,
      });
      const band = r.accuracy === null ? "" : r.accuracy < 0.6 ? "is-low" : r.accuracy < 0.8 ? "is-mid" : "is-high";
      paintMeter(row, {
        pct: Math.round((r.accuracy || 0) * 100),
        band,
        label: t("insights-view_0056", { name }),
        text: fmtPct(r.accuracy),
        valueText: r.accuracy === null ? t("insights-view_0236") : fmtPct(r.accuracy),
      });
      const go = row.createEl("button", { text: t("insights-view_0057") });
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
    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0058") });
    root.createDiv({
      cls: "qt-hint",
      text: t("insights-view_0059"),
    });
    if (!cfg.enabled) {
      const empty = root.createDiv({ cls: "qt-empty qt-knowledge-empty" });
      empty.createDiv({ cls: "qt-hint", text: t("insights-view_0060") });
      const button = empty.createEl("button", { cls: "mod-cta", text: t("insights-view_0061") });
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await plugin.enableKnowledgeRecord();
          this.render();
        } catch (e) {
          // A failed build used to leave the button disabled for good, so the
          // only control on an empty panel stopped responding with no way back.
          button.disabled = false;
          new Notice(t("insights-view_0113", { detail: (e && e.message) || e }), 8000);
        }
      });
      return;
    }
    const record = plugin.knowledgeRecord || knowledgeRecord.emptyRecord();
    const summary = knowledgeRecord.recordSummary(record, new Date());
    if (!summary.concepts) {
      const empty = root.createDiv({ cls: "qt-empty qt-knowledge-empty" });
      empty.createDiv({ cls: "qt-hint", text: t("insights-view_0062") });
      const button = empty.createEl("button", { cls: "mod-cta", text: t("insights-view_0063") });
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await plugin.rebuildKnowledgeRecord();
          this.render();
        } catch (e) {
          button.disabled = false;
          new Notice(t("insights-view_0113", { detail: (e && e.message) || e }), 8000);
        }
      });
      return;
    }

    const kpis = root.createDiv({ cls: "qt-knowledge-kpis" });
    for (const [value, key] of [
      [summary.notes, "insights-view_0124"],
      [summary.concepts, "insights-view_0125"],
      [summary.known, "insights-view_0126"],
      [summary.due, "insights-view_0127"],
    ]) {
      const card = kpis.createDiv({ cls: "qt-knowledge-kpi" });
      card.createEl("b", { text: String(value) });
      card.createSpan({ text: t(key) }); // i18n-allow-dynamic: key is always one of the KPI label keys above
    }
    if (summary.missing) {
      root.createDiv({
        cls: "qt-hint qt-knowledge-missing",
        text: tp("insights-view_0114", summary.missing),
      });
    }
    const actions = root.createDiv({ cls: "qt-knowledge-actions" });
    const rebuild = actions.createEl("button", { text: t("insights-view_0064") });
    rebuild.addEventListener("click", async () => {
      rebuild.disabled = true;
      try {
        await plugin.rebuildKnowledgeRecord();
        this.render();
      } catch (e) {
        new Notice(t("insights-view_0115", { detail: (e && e.message) || e }), 8000);
        rebuild.disabled = false;
      }
    });
    const copy = actions.createEl("button", { text: t("insights-view_0065") });
    copy.addEventListener("click", () => plugin.copyLearnerDigest());

    const rows = knowledgeRecord.noteRows(record, new Date()).slice(0, 8);
    if (rows.length) {
      root.createDiv({ cls: "qt-label", text: t("insights-view_0066") });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-notes" });
      for (const row of rows) {
        const line = list.createDiv({ cls: `qt-ins-row qt-knowledge-note is-${row.band}` });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const link = main.createEl("a", { cls: `qt-link is-${row.band}`, text: row.label });
        makeKeyboardClickable(link, () => this.openKnowledgeNote(row.path), { role: "link" });
        if (row.missing) line.addClass("is-missing");
        const conceptMissing = row.missing ? t("insights-view_0117") : "";
        main.createDiv({
          cls: "qt-hint",
          text: t("insights-view_0116", { known: row.known, total: row.total, tested: row.tested, due: row.due, missing: conceptMissing }),
        });
        const band = row.band === "strong" ? "is-high" : row.band === "developing" ? "is-mid" : row.band === "weak" ? "is-low" : "";
        const covered = `${Math.round(row.coverage * 100)}%`;
        paintMeter(line, {
          pct: Math.round(row.coverage * 100),
          band,
          label: t("insights-view_0213", { label: row.label }),
          text: covered,
          valueText: covered,
        });
      }
    }

    const misconceptions = knowledgeRecord.topMisconceptions(record, 6);
    if (misconceptions.length) {
      root.createDiv({ cls: "qt-label", text: t("insights-view_0067") });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-misconceptions" });
      for (const row of misconceptions) {
        const line = list.createDiv({ cls: `qt-ins-row qt-knowledge-misconception is-${row.open ? "open" : "fixed"}` });
        const main = line.createDiv({ cls: "qt-ins-main" });
        const title = main.createDiv({ cls: "qt-knowledge-mis-title" });
        title.createSpan({ cls: "qt-knowledge-mis-label", text: row.label });
        title.createSpan({ cls: `qt-knowledge-state is-${row.open ? "open" : "fixed"}`, text: row.open ? t("insights-view_0214") : t("insights-view_0215") });
        const misconceptionConcepts = row.concepts.length ? t("insights-view_0119", { concepts: row.concepts.join(", ") }) : "";
        main.createDiv({
          cls: "qt-hint",
          text: tp("insights-view_0118", row.count, { notes: row.notes.length, concepts: misconceptionConcepts }),
        });
      }
    }

    const weak = knowledgeRecord
      .allConcepts(record)
      .filter((concept) => concept.attempts > 0)
      .sort((a, b) => b.incorrect - a.incorrect || b.partial - a.partial || a.label.localeCompare(b.label))
      .slice(0, 6);
    if (weak.length) {
      root.createDiv({ cls: "qt-label", text: t("insights-view_0068") });
      const list = root.createDiv({ cls: "qt-ins-list qt-knowledge-weak" });
      for (const concept of weak) {
        const line = list.createDiv({ cls: "qt-ins-row qt-knowledge-concept" });
        const main = line.createDiv({ cls: "qt-ins-main" });
        main.createDiv({ cls: "qt-knowledge-concept-label", text: concept.label });
        const conceptMissingNote = concept.missingNote ? t("insights-view_0216") : "";
        const conceptTag = concept.lastError ? t("insights-view_0165", { tag: knowledgeRecord.tagLabel(concept.lastError).toLowerCase() }) : "";
        main.createDiv({
          cls: "qt-hint",
          text: t("insights-view_0120", { label: concept.noteLabel, missing: conceptMissingNote, correct: concept.correct, attempts: concept.attempts, tag: conceptTag }),
        });
      }
    }
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0069") });
  }

  openKnowledgeNote(path) {
    const file = this.app.vault.getAbstractFileByPath(path) || (this.app.metadataCache.getFirstLinkpathDest ? this.app.metadataCache.getFirstLinkpathDest(path, "") : null);
    if (file) this.app.workspace.getLeaf("tab").openFile(file);
    else new Notice(t("insights-view_0001", { path }));
  }

  /** Mastery per source note, weakest first. A local list, not an upload. */
  renderConcepts(root, questions) {
    const rows = conceptMasteryRows(questions);
    root.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0070") });
    root.createDiv({
      cls: "qt-hint",
      text: t("insights-view_0071"),
    });
    if (!rows.length) {
      root.createDiv({
        cls: "qt-empty",
        text: t("insights-view_0072"),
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
          else root.createDiv({ cls: "qt-hint", text: t("insights-view_0121", { path: row.path }) });
        },
        { role: "link" }
      );
      main.createDiv({
        cls: "qt-hint",
        text: row.attempts
          ? tp("insights-view_0166", row.attempts, { questions: row.questions, accuracy: fmtPct(row.accuracy) })
          : t("insights-view_0167", { questions: row.questions }),
      });
      const band = row.band === "weak" ? "is-low" : row.band === "developing" ? "is-mid" : row.band === "strong" ? "is-high" : "";
      paintMeter(line, {
        pct: Math.round((row.accuracy || 0) * 100),
        band,
        label: t("insights-view_0184", { course: row.label }),
        text: row.accuracy === null ? "—" : fmtPct(row.accuracy),
        valueText: row.accuracy === null ? t("insights-view_0185") : fmtPct(row.accuracy),
      });
    }
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0073") });
  }

  /** Accuracy for each of the last 8 weeks, as a small bar chart. */
  renderWeekly(root, questions) {
    const weeks = weeklyAccuracy(questions, new Date(), 8);
    if (weeks.filter((w) => w.attempts).length < 2) return; // one week isn't a trend
    root.createDiv({ cls: "qt-label", text: t("insights-view_0074") });
    const chart = root.createDiv({ cls: "qt-trend" });
    for (const w of weeks) {
      const col = chart.createDiv({ cls: "qt-trend-col" });
      col.setAttr("title", w.attempts ? t("insights-view_0237", { start: w.start, pct: fmtPct(w.accuracy), attempts: w.attempts }) : t("insights-view_0238", { start: w.start }));
      const bar = col.createDiv({ cls: "qt-trend-bar" });
      const band = w.accuracy === null ? "" : w.accuracy < 0.6 ? "is-low" : w.accuracy < 0.8 ? "is-mid" : "is-high";
      bar.createDiv({ cls: `qt-meter-fill ${band}` }).setCssProps({ "--qt-pct": `${Math.round((w.accuracy || 0) * 100)}%` });
      col.createDiv({ cls: "qt-hint qt-trend-lab", text: w.accuracy === null ? "" : fmtPct(w.accuracy) });
    }
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0075") });
  }

  /** Missed FRQ rubric criteria from saved attempts. Scheduler routing is still open. */
  async renderFrqWeak(root) {
    if (!this.plugin.getFrqWeakSpotRows) return;
    const box = root.createDiv({ cls: "qt-frq-weak" });
    box.createEl("h3", { cls: "qt-today-section", text: t("insights-view_0076") });
    let rows = [];
    try {
      rows = await this.plugin.getFrqWeakSpotRows();
    } catch (e) {
      rows = [];
    }
    if (!rows.length) {
      box.createDiv({ cls: "qt-hint", text: t("insights-view_0077") });
      return;
    }
    box.createDiv({
      cls: "qt-hint",
      text: t("insights-view_0078"),
    });
    for (const row of rows.slice(0, 6)) {
      const line = box.createDiv({ cls: "qt-ins-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: row.criterion });
      main.createDiv({
        cls: "qt-hint",
        text: tp("insights-view_0122", row.attempts, { course: row.course, misses: row.misses }),
      });
      const go = line.createEl("button", { text: t("insights-view_0079"), cls: "qt-link" });
      go.addEventListener("click", () => this.plugin.openFrqGrader(row.path ? { path: row.path } : undefined));
    }
    box.createEl("button", { cls: "mod-cta qt-primary", text: t("insights-view_0080") }).addEventListener("click", () => this.plugin.openFrqGrader());
  }

  renderErrors(root, questions) {
    const p = this.plugin;
    const groups = errorLog(questions);
    if (!groups.length) {
      root.createDiv({
        cls: "qt-hint",
        text: t("insights-view_0081"),
      });
      return;
    }
    root.createDiv({ cls: "qt-hint", text: t("insights-view_0082") });
    const exportSheet = root.createEl("button", { text: t("insights-view_0083"), cls: "qt-link" });
    exportSheet.addEventListener("click", () => p.exportReviewSheet());
    for (const g of groups) {
      const key = g.type || "(none)";
      const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "none";
      const headId = `qt-ins-group-${slug}`;
      const listId = `qt-ins-notes-${slug}`;
      const box = root.createDiv({ cls: "qt-ins-group", attr: { role: "group", "aria-labelledby": headId } });
      const head = box.createDiv({ cls: "qt-fset-head" });
      head.createEl("h4", { cls: "qt-ins-name", text: g.type || t("insights-view_0206"), attr: { id: headId } });
      head.createSpan({
        cls: "qt-hint",
        text: g.type ? tp("insights-view_0207", g.notes.length, { total: g.total }) : tp("insights-view_0208", g.notes.length),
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
        const more = box.createEl("button", { text: expanded ? t("insights-view_0209") : tp("insights-view_0210", g.notes.length), cls: "qt-link" });
        more.setAttr("aria-expanded", expanded ? "true" : "false");
        more.setAttr("aria-controls", listId);
        this.claimFocus(`showall:${key}`, more);
        more.addEventListener("click", () => {
          this.showAll[key] = !expanded;
          this.render(`showall:${key}`);
        });
      }
      const go = box.createEl("button", { text: g.type ? tp("insights-view_0211", g.notes.length) : t("insights-view_0212") });
      go.addEventListener("click", () => p.practiceWith(g.type ? { last_error_type: [g.type] } : {}, "missed"));
    }
  }
}

module.exports = {
  VIEW_TYPE_INSIGHTS,
  InsightsView,
};
