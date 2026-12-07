"use strict";
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_TODAY } = require("./constants");
const { pendingGradeCounts } = require("./card-grade-queue");
const { fmtDate, str } = require("./util");
const { isDue } = require("./filters");
const { isStudyable } = require("./study-status");
const { cleanSubjectTitle, examCountdown, formatDateValue, formatTime, humanizeDuration, isExamEvent, nextClassStatus, parseClassDetails, upcomingExams } = require("./calendar-model");
const { recommendApResource, resourceTitle } = require("./ap-exam-resources");
const { dailyDone, dailyStreak, normalizeDailyQuiz } = require("./daily-quiz");
const { adaptiveDailyCount, normalizeQuickAdaptive } = require("./adaptive-session");
const { elapsedFocusMs, focusRemainingMs, formatFocusClock } = require("./focus");
const { buildDailyTasks, formatEstimate, workload } = require("./assignments");
const { renderMastery } = require("./analytics-embed");
const { focusFingerprint, focusMatches } = require("./view-helpers");
const { MASTERY_WINDOWS, bandQuestions, buildMastery, buildMasteryTrend, masteryScopes, masteryTrendText, masteryWindowDays, scopeQuestions } = require("./progress");
const { formatStudyMinutes, goalPercent, goalSummary, nextLecture, normalizeStudyToolsSettings } = require("./study-tools");
const { t, tp } = require("./strings");

/** Gives each mounted pane's field ids a unique suffix. */
let todayPaneSeq = 0;

/*
 * The phone-sized entry point: what is due, what is next, and one large
 * Start 5 minutes button. It deliberately does not own a review UI; Quick
 * Practice and the practice view already do that.
 */
class TodayView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    /* Only used to give this pane's field ids a unique suffix. */
    this.uid = ++todayPaneSeq;
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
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
    return VIEW_TYPE_TODAY;
  }
  getDisplayText() {
    return "Today";
  }
  getIcon() {
    return "sun";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.contentEl.addClass("qt-root-today");
    this.render();
    // Counts and the next event move while the tab stays open; only their text is updated.
    this.registerInterval(activeWindow.setInterval(() => this.refreshLive(), 60000));
    this.registerInterval(activeWindow.setInterval(() => this.tickFocus(), 1000));
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const scroll = el.children && el.children[0] ? Number(el.children[0].scrollTop) || 0 : 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.paint();
    const wrapEl = el.children && el.children[0];
    if (scroll && wrapEl) wrapEl.scrollTop = scroll;
    if (!this.focusKey) this.restoreFocus(print);
    this.focusKey = "";
  }

  paint() {
    const p = this.plugin;
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-today" });
    this.nextClassKickerEl = null;
    this.nextClassWhenEl = null;
    this.nextExamMetaEl = null;

    if (p.mcqEnabled && !p.mcqEnabled()) {
      const card = root.createDiv({ cls: "qt-today-card" });
      card.createEl("h3", { text: t("today-view_0001") });
      card.createDiv({ cls: "qt-today-meta", text: t("today-view_0002") });
      card.createEl("button", { text: t("today-view_0003"), cls: "mod-cta qt-primary" }).addEventListener("click", () => p.openSettings());
      return;
    }

    const now = new Date();
    const questions = p.getQuestions();
    const today = fmtDate(now);
    const visible = questions.filter((q) => isStudyable(q.fm, today));
    const hidden = questions.length - visible.length;
    const due = visible.filter((q) => isDue(q.fm, today));
    const fresh = visible.filter((q) => !Number(q.fm.attempts));
    const hiddenText = hidden ? ` · ${hidden} hidden` : "";

    const header = root.createDiv({ cls: "qt-today-header" });
    this.liveDay = today;
    // The heading comes first in the DOM; CSS orders the date above it visually.
    header.createEl("h2", { text: t("today-view_0004") });
    this.dateEl = header.createDiv({ cls: "qt-today-date", text: now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) });
    const hiddenBit = hidden ? t("today-view_0079-hidden", { count: hidden }) : "";
    this.countEl = header.createDiv({
      cls: "qt-today-count",
      text: tp("today-view_0079", visible.length, { due: due.length, fresh: fresh.length, hidden: hiddenBit }),
      attr: { role: "status", "aria-live": "polite" },
    });
    const manage = header.createDiv({ cls: "qt-row qt-small-row" });
    manage.createEl("button", { text: t("today-view_0005"), cls: "qt-link" }).addEventListener("click", () => p.openStudyStatusManager());
    manage.createEl("button", { text: t("today-view_0006"), cls: "qt-link qt-today-map" }).addEventListener("click", () => {
      if (typeof p.openCapabilityMap === "function") p.openCapabilityMap();
    });

    if (visible.length) {
      const pool = due.length ? due : visible;
      const mode = due.length ? "due" : "smart";
      const label = due.length ? "questions due today" : "available questions";
      const hero = root.createDiv({ cls: "qt-today-hero" });
      const start = hero.createEl("button", { text: t("today-view_0007"), cls: "mod-cta qt-primary qt-today-start" });
      start.addEventListener("click", () => p.startQuickPractice({ minutes: 5, pool, mode, label }));
      const more = hero.createDiv({ cls: "qt-today-actions" });
      more.createEl("button", { text: t("today-view_0008") }).addEventListener("click", () => p.activateQuickPractice());
      more.createEl("button", { text: t("today-view_0009") }).addEventListener("click", () => p.activateView());
    }

    const grid = root.createDiv({ cls: "qt-today-grid" });
    this.gridEl = grid;
    this.paintGrid(grid, now);
  }

  /** The panels under the header. A day rollover redraws these, never the frame. */
  paintGrid(grid, now) {
    const p = this.plugin;
    const today = fmtDate(now);
    const questions = p.getQuestions();
    const visible = questions.filter((q) => isStudyable(q.fm, today));
    const hidden = questions.length - visible.length;
    const due = visible.filter((q) => isDue(q.fm, today));
    const fresh = visible.filter((q) => !Number(q.fm.attempts));
    if (!visible.length && !hidden) {
      this.renderStarterChecklist(grid, p);
    } else if (!visible.length) {
      const panel = grid.createDiv({ cls: "qt-today-panel qt-today-panel-full" });
      const card = panel.createDiv({ cls: "qt-today-card" });
      card.createEl("h3", { text: t("today-view_0010") });
      card.createDiv({
        cls: "qt-today-meta",
        text: t("today-view_0011"),
      });
      card
        .createEl("button", { text: t("today-view_0012"), cls: "mod-cta qt-primary" })
        .addEventListener("click", () => p.openStudyStatusManager());
    }

    this.renderReminder(grid, today, due, fresh);
    this.renderAttendancePrompt(grid, now);
    this.renderMasteryCard(grid, questions, today);
    const plan = this.renderStudyPlan(grid);
    this.renderReadings(grid);
    this.renderFrqReview(grid, plan);
    this.renderDaily(grid, today);
    this.renderTasks(grid, today, due, visible);
    this.renderFocus(grid, today);
    this.renderStudyTools(grid, today);
    this.renderDueQueue(grid);
    this.renderCards(grid);
    this.renderNext(grid, now);
  }

  /** First-run checklist: one short loop (import, generate, review) instead of settings-toggling. */
  renderStarterChecklist(root, p) {
    const REVIEW_GOAL = 5;
    const questions = p.getQuestions();
    const cards = typeof p.getCards === "function" ? p.getCards() : [];
    const reviewed = cards.filter((c) => Number(c && c.fm && c.fm.attempts) > 0).length;
    const picked = questions.length > 0 || cards.length > 0;
    const generated = questions.length > 0;
    const reviewedDone = reviewed >= REVIEW_GOAL;

    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-full" });
    const card = panel.createDiv({ cls: "qt-today-card" });
    card.createEl("h3", { text: t("today-view_0013") });
    card.createDiv({ cls: "qt-today-meta", text: t("today-view_0014") });

    const steps = [
      {
        title: "Pick a PDF",
        hint: "Choose a lecture PDF to study.",
        done: picked,
        button: "Import a file",
        run: () => p.openPdfImport(),
      },
      {
        title: "Generate questions",
        hint: "Turn your material into quiz questions.",
        done: generated,
        button: "Generate questions",
        run: () => p.openQuizGenerator(),
      },
      {
        title: "Review 5 flashcards",
        hint: reviewedDone ? `${reviewed} reviewed \u2014 nice work.` : `${Math.min(reviewed, REVIEW_GOAL)} of ${REVIEW_GOAL} reviewed`,
        done: reviewedDone,
        button: "Open flashcards",
        run: () => p.activateCards(),
      },
    ];
    steps.forEach((step, i) => {
      const row = card.createDiv({ cls: "qt-row qt-small-row" });
      const main = row.createDiv({ cls: "qt-today-task-main" });
      main.createDiv({ cls: "qt-today-task-title", text: `${step.done ? "\u2713 " : ""}${i + 1}. ${step.title}` });
      main.createDiv({ cls: "qt-today-meta", text: step.hint });
      row.createEl("button", { text: step.button, cls: "mod-cta" }).addEventListener("click", () => step.run());
    });
  }

  /** The 60-second tick updates live text instead of rebuilding every panel. */
  refreshLive(now) {
    const at = now instanceof Date && !isNaN(now.getTime()) ? now : new Date();
    const p = this.plugin;
    const today = fmtDate(at);
    if (this.liveDay && this.liveDay !== today) return this.refreshDay(at);
    if (p.mcqEnabled && !p.mcqEnabled()) return this.render();
    this.refreshCounts(today);
    this.refreshNext(at);
  }

  /** The header date and the due/new counts, patched from the instance state. */
  refreshCounts(today) {
    const p = this.plugin;
    const questions = p.getQuestions();
    const visible = questions.filter((q) => isStudyable(q.fm, today));
    const hidden = questions.length - visible.length;
    const due = visible.filter((q) => isDue(q.fm, today));
    const fresh = visible.filter((q) => !Number(q.fm.attempts));
    const hiddenText = hidden ? ` · ${hidden} hidden` : "";
    if (this.countEl) {
      const hiddenRefresh = hidden ? t("today-view_0079-hidden", { count: hidden }) : "";
      this.countEl.setText(tp("today-view_0079", visible.length, { due: due.length, fresh: fresh.length, hidden: hiddenRefresh }));
    }
  }

  /** Midnight: the header and the panel grid roll over, the frame nodes stay. */
  refreshDay(at) {
    const today = fmtDate(at);
    this.liveDay = today;
    if (this.dateEl) {
      this.dateEl.setText(at.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
    }
    this.refreshCounts(today);
    this.nextClassKickerEl = null;
    this.nextClassWhenEl = null;
    this.nextExamMetaEl = null;
    this.nextPanel = null;
    if (!this.gridEl) return this.render();
    this.gridEl.empty();
    this.paintGrid(this.gridEl, at);
  }

  /** The merged exam list, so a manual exam is visible before it reaches a calendar feed. */
  nextExam(now) {
    const p = this.plugin;
    if (typeof p.getExams === "function") {
      const rows = p.getExams({ today: fmtDate(now), horizonDays: 3650 }) || [];
      const exam = rows[0];
      if (exam) {
        const dateKey = str(exam.date || exam.dateKey).slice(0, 10);
        const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
        const dtstart = (exam.calendarEvent && exam.calendarEvent.dtstart) ||
          (parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])) : now);
        return {
          ...exam,
          summary: exam.title || exam.summary,
          dateKey,
          dtstart,
          uid: (exam.calendarEvent && exam.calendarEvent.uid) || exam.uid || "",
        };
      }
    }
    const events = p.calendarEvents ? p.calendarEvents() || [] : [];
    return upcomingExams(events, now, 1)[0];
  }

  /** Update the existing next-class/exam cards, or rebuild if their shape changed. */
  refreshNext(now) {
    const p = this.plugin;
    if (!p.calendarEnabled || !p.calendarEnabled()) return;
    const events = p.calendarEvents() || [];
    const settings = p.calendarSettings();
    const classStatus = nextClassStatus(events.filter((ev) => !isExamEvent(ev)), now);
    const exam = this.nextExam(now);
    if (!!classStatus.event !== !!this.nextClassWhenEl || !!exam !== !!this.nextExamMetaEl) {
      return this.repaintNext(now, classStatus, exam);
    }
    if (classStatus.event && this.nextClassKickerEl && this.nextClassWhenEl) {
      const event = classStatus.event;
      const details = event.details || parseClassDetails(event.summary, event.description, event.location);
      const when = classStatus.state === "ongoing"
        ? t("today-view_0101", { time: formatTime(settings, event.dtend) })
        : t("today-view_0102", { start: formatTime(settings, event.dtstart), end: formatTime(settings, event.dtend), duration: humanizeDuration(classStatus.startsInMs) });
      this.nextClassKickerEl.setText(classStatus.state === "ongoing" ? t("today-view_0103") : t("today-view_0104"));
      this.nextClassWhenEl.setText([when, details.room].filter(Boolean).join(" · "));
    }
    if (exam && this.nextExamMetaEl) {
      this.nextExamMetaEl.setText(t("today-view_0080", { date: formatDateValue(settings.dateFormat, exam.dateKey), countdown: examCountdown(exam, now) }));
    }
  }

  /**
   * A class or exam appeared/vanished between ticks: redraw the Next up panel
   * where it stands instead of repainting the whole pane around it.
   */
  repaintNext(now, classStatus, exam) {
    this.nextClassKickerEl = null;
    this.nextClassWhenEl = null;
    this.nextExamMetaEl = null;
    if (!classStatus.event && !exam) {
      if (this.nextPanel && typeof this.nextPanel.remove === "function") this.nextPanel.remove();
      this.nextPanel = null;
      return;
    }
    if (!this.gridEl) return this.render();
    if (!this.nextPanel) this.nextPanel = this.gridEl.createDiv({ cls: "qt-today-panel" });
    this.nextPanel.empty();
    this.drawNextCards(this.nextPanel, now, classStatus, exam);
  }

  /** A quiet local nudge. OS delivery is opt-in and never uses the network. */
  renderReminder(root, today, due, fresh) {
    const p = this.plugin;
    if (!p.reminderInfo) return;
    const info = p.reminderInfo();
    if (!info.visible) return;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-full" });
    const card = panel.createDiv({ cls: "qt-today-card qt-reminder-card" });
    card.createDiv({ cls: "qt-today-kicker", text: t("today-view_0015") });
    card.createDiv({ cls: "qt-today-title", text: info.text });
    card.createDiv({
      cls: "qt-today-meta",
      text: t("today-view_0081", { time: `${String(info.hour).padStart(2, "0")}:00`, delivery: info.osNotifications ? t("today-view_0081-sent") : t("today-view_0081-none") }),
    });
    const row = card.createDiv({ cls: "qt-row qt-small-row" });
    if (info.counts.daily) {
      row.createEl("button", { text: t("today-view_0016"), cls: "mod-cta" }).addEventListener("click", () => p.startDailyQuiz());
    } else if (due.length) {
      row.createEl("button", { text: t("today-view_0017"), cls: "mod-cta" }).addEventListener("click", () =>
        p.startQuickPractice({ minutes: 5, pool: due, mode: "due", label: t("today-view_0018") })
      );
    }
    row.createEl("button", { text: t("today-view_0019") }).addEventListener("click", () => p.dismissTodayReminder());
  }

  /** Optional after-class attendance prompt. It only reads calendar + lecture data. */
  renderAttendancePrompt(root, now) {
    const p = this.plugin;
    if (typeof p.attendancePrompt !== "function") return;
    const rows = p.attendancePrompt(now);
    if (!rows.length) return;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-wide" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0020") });
    const card = panel.createDiv({ cls: "qt-today-card" });
    card.createDiv({ cls: "qt-today-meta", text: t("today-view_0021") });
    for (const row of rows) {
      const line = card.createDiv({ cls: "qt-row qt-small-row" });
      line.createDiv({ cls: "qt-today-title", text: `${row.course} · ${row.title}` });
      line.createEl("button", { text: t("today-view_0022"), cls: "qt-link" }).addEventListener("click", async () => {
        await p.logCalendarLecture(row.event, row.date, true);
        this.render();
      });
      line.createEl("button", { text: t("today-view_0023"), cls: "qt-link" }).addEventListener("click", async () => {
        await p.logCalendarLecture(row.event, row.date, false);
        this.render();
      });
    }
  }

  /** The Progress tab's selected scope and window, with exact band practice. */
  renderMasteryCard(root, questions, today) {
    const p = this.plugin;
    const settings = p.settings || {};
    const registry = settings.calendar ? settings.calendar.courses : [];
    const savedScope = String(settings.masteryScope || "").trim();
    const scopes = masteryScopes(questions, registry);
    const scope = savedScope && scopes.some((entry) => entry.toLowerCase() === savedScope.toLowerCase()) ? savedScope : "";
    const days = masteryWindowDays(settings.masteryDays);
    const pool = scopeQuestions(questions, scope, registry);
    const mastery = buildMastery(pool, { days, today });
    if (!mastery.total && !scope) return;
    const trend = buildMasteryTrend(pool, { days, today });
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-wide" });
    const controls = (container) => {
      if (scopes.length) {
        const scopeRow = container.createDiv({ cls: "qt-progress-scope" });
        const scopeId = `qt-today-mastery-scope-${this.uid}`;
        const scopeLabelId = `${scopeId}-label`;
        scopeRow.createEl("label", { cls: "qt-hint", text: t("today-view_0024"), attr: { for: scopeId, id: scopeLabelId } });
        const picker = scopeRow.createEl("select", { cls: "qt-select", attr: { id: scopeId, "aria-labelledby": scopeLabelId } });
        picker.createEl("option", { value: "", text: t("today-view_0025") });
        for (const entry of scopes) picker.createEl("option", { value: entry, text: entry });
        picker.value = scope;
        picker.addEventListener("change", () => {
          p.settings.masteryScope = picker.value;
          p.save();
          this.render();
        });
      }
      const range = container.createDiv({ cls: "qt-chips qt-progress-window" });
      for (const option of [0, ...MASTERY_WINDOWS]) {
        const chip = range.createEl("button", { text: option ? tp("today-view_0099", option) : t("today-view_0100"), cls: "qt-chip" });
        if (days === option) chip.addClass("is-selected");
        chip.setAttr("aria-pressed", days === option ? "true" : "false");
        chip.addEventListener("click", () => {
          p.settings.masteryDays = option;
          p.save();
          this.render();
        });
      }
      const change = trend.hasComparison && trend.direction !== "same" ? ` is-${trend.direction}` : "";
      container.createDiv({ cls: `qt-progress-delta qt-mastery-trend${change}`, text: masteryTrendText(trend) });
      const actions = container.createDiv({ cls: "qt-row qt-small-row" });
      actions.createEl("button", { text: t("today-view_0026"), cls: "qt-link" }).addEventListener("click", () => p.activateInsights("progress"));
    };
    renderMastery(
      panel,
      { mastery, masteryScope: scope, masteryDays: days },
      {
        onMasteryPractice: (band, label) => {
          p.practiceQuestionPool(bandQuestions(pool, band, { days, today }), label);
        },
      },
      controls
    );
  }

  renderStudyPlan(root) {
    const p = this.plugin;
    if (!p.studyPlan) return null;
    const plan = p.studyPlan();
    if (!plan) return null;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-side" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0027") });
    const card = panel.createDiv({ cls: "qt-today-card qt-plan-card" });
    card.createDiv({
      cls: "qt-today-kicker",
      text: plan.daysLeft === 0 ? t("today-view_0029") : tp("today-view_0030", plan.daysLeft, { n: plan.daysLeft }),
    });
    card.createDiv({ cls: "qt-today-title", text: plan.course });
    card.createDiv({
      cls: "qt-today-meta",
      text: t("today-view_0028", {
        readiness:
          plan.readiness === null ? t("today-view_0028-na") : t("today-view_0028-pct", { pct: plan.readiness }),
        due: plan.due,
        fresh: plan.fresh,
        cards: plan.cardsDue,
        frq: plan.frqTotal ? t("today-view_0028-frq", { n: plan.frqDue }) : "",
        topics: plan.topics
          ? t("today-view_0028-topics", { m: plan.topics.mastered, d: plan.topics.declared, p: plan.topics.pct })
          : "",
      }),
    });
    const evidence = plan.readinessEvidence
      ? plan.readinessEvidence.map((row) =>
          t("today-view_0031", {
            label: row.label,
            value: row.value === null ? "—" : row.value,
            detail: row.detail ? t("today-view_0031-detail", { detail: row.detail }) : "",
          })
        )
      : [t("today-view_0032", { a: plan.attempted, b: plan.total })];
    if (!plan.readinessEvidence && plan.accuracy !== null)
      evidence.push(t("today-view_0033", { pct: Math.round(plan.accuracy * 100) }));
    if (!plan.readinessEvidence && plan.weakSkill) evidence.push(t("today-view_0034", { skill: plan.weakSkill }));
    card.createDiv({ cls: "qt-toggle-hint", text: evidence.join(" · ") });
    if (plan.workItems && plan.workItems.length) {
      card.createDiv({ cls: "qt-toggle-hint", text: plan.workItems.map((item) => `${item.label}${item.detail ? ` · ${item.detail}` : ""}`).join(" · ") });
    }
    if (plan.frqTotal) {
      const next = plan.frqNext;
      card.createDiv({
        cls: "qt-toggle-hint",
        text: next
          ? `FRQ: ${next.title} · ${next.missed.length ? `${next.missed.length} missed rubric line${next.missed.length === 1 ? "" : "s"}` : "no missed rubric lines"}`
          : "FRQ prompts for this course are scheduled for later this week.",
      });
    }
    const row = card.createDiv({ cls: "qt-row qt-small-row" });
    row.createEl("button", { text: t("today-view_0029"), cls: "mod-cta" }).addEventListener("click", () => p.startStudyPlan(plan, false));
    row.createEl("button", { text: t("today-view_0030") }).addEventListener("click", () => p.startStudyPlan(plan, true));
    if (typeof p.openCourseOverview === "function") {
      row.createEl("button", { text: t("today-view_0031") }).addEventListener("click", () => p.openCourseOverview(plan.course));
    }
    if (plan.frqNext) {
      row.createEl("button", { text: t("today-view_0078") }).addEventListener("click", () => p.openFrqGrader({ path: plan.frqNext.path }));
    }
    return plan;
  }

  /** Today's reading chunk, when a reading-plan block has registered itself. */
  renderReadings(root) {
    const p = this.plugin;
    if (typeof p.getReadingPlans !== "function") return;
    const rows = p.getReadingPlans().filter((row) => row.todayChunk > 0 || row.behindPages > 0);
    if (!rows.length) return;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-side" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0076") });
    const card = panel.createDiv({ cls: "qt-today-card" });
    for (const row of rows.slice(0, 4)) {
      card.createDiv({ cls: "qt-today-kicker", text: row.course || t("today-view_0035-course") });
      card.createDiv({ cls: "qt-today-title", text: row.title || t("today-view_0035-title") });
      card.createDiv({
        cls: "qt-today-meta",
        text: t("today-view_0043", {
          pages: row.todayChunk
            ? t("today-view_0043-pages", { n: row.todayChunk })
            : t("today-view_0043-none"),
          behind: row.behindPages ? t("today-view_0043-behind", { n: row.behindPages }) : "",
          due: row.dueDate ? t("today-view_0043-due", { when: row.dueDate }) : "",
        }),
      });
    }
  }

  /** Due FRQ prompts when the exam plan is not already showing them. */
  renderFrqReview(root, plan) {
    const p = this.plugin;
    if (!p.getFrqReviewQueue || (plan && plan.frqTotal)) return;
    let due = [];
    try {
      due = p.getFrqReviewQueue({}).filter((row) => row.due);
    } catch (e) {
      due = [];
    }
    if (!due.length) return;
    const panel = root.createDiv({ cls: "qt-today-panel" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0035") });
    const card = panel.createDiv({ cls: "qt-today-card qt-frq-review" });
    card.createDiv({
      cls: "qt-today-kicker",
      text: due.length === 1 ? "1 free-response prompt due" : `${due.length} free-response prompts due`,
    });
    card.createDiv({ cls: "qt-today-meta", text: t("today-view_0036") });
    for (const row of due.slice(0, 3)) {
      const line = card.createDiv({ cls: "qt-ins-row" });
      const main = line.createDiv({ cls: "qt-ins-main" });
      main.createDiv({ cls: "qt-ins-name", text: row.title });
      main.createDiv({
        cls: "qt-hint",
        text: tp("today-view_0082", row.missed.length, { course: row.course, score: row.percent === null ? t("today-view_0082-na") : `${Math.round(row.percent)}%` }),
      });
      line.createEl("button", { text: t("today-view_0037"), cls: "qt-link" }).addEventListener("click", () => p.openFrqGrader({ path: row.path }));
    }
    const actions = card.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("today-view_0038"), cls: "mod-cta" }).addEventListener("click", () => p.openFrqGrader());
  }

  /** The opt-in daily quiz, with its own streak so it never competes with study-time streaks. */
  renderDaily(root, today) {
    const p = this.plugin;
    const daily = normalizeDailyQuiz(p.settings.dailyQuiz);
    if (!daily.enabled) return;
    const streak = dailyStreak(daily, today);
    const done = dailyDone(daily, today);
    const plan = adaptiveDailyCount(p.getQuestions(), daily, { today, settings: normalizeQuickAdaptive(p.settings.quickAdaptive) });
    const count = plan.value;
    const panel = root.createDiv({ cls: "qt-today-panel" });
    const card = panel.createDiv({ cls: "qt-today-card qt-daily-card" });
    card.createDiv({ cls: "qt-today-kicker", text: t("today-view_0039") });
    card.createDiv({
      cls: "qt-today-title",
      text: done ? "Today is complete" : `${count} question${count === 1 ? "" : "s"} today`,
    });
    const freezeText = daily.freezeEnabled ? tp("today-view_0083-freeze", daily.freezes) : "";
    const doneText = done ? t("today-view_0083-done") : "";
    card.createDiv({
      cls: "qt-today-meta",
      text: tp("today-view_0083", streak, { best: daily.best, freeze: freezeText, done: doneText }),
    });
    card
      .createEl("button", { text: done ? t("today-view_0084") : t("today-view_0016"), cls: "mod-cta qt-primary" })
      .addEventListener("click", () => p.startDailyQuiz());
  }

  /** Local goals and the upcoming lecture, only when their independent modules are on. */
  renderStudyTools(root, today) {
    const p = this.plugin;
    if (typeof p.studyToolsEnabled !== "function" || !p.studyToolsEnabled()) return;
    const data = normalizeStudyToolsSettings(p.settings);
    const summary = data.studyGoals.enabled ? goalSummary(data.studyGoals.goals) : null;
    const lecture = data.lectureLog.enabled ? nextLecture(data.lectureLog.lectures, today) : null;
    if ((!summary || !summary.next) && !lecture) return;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-wide qt-today-study-tools" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0040") });
    const card = panel.createDiv({ cls: "qt-today-card" });
    if (lecture) {
      card.createDiv({ cls: "qt-today-kicker", text: t("today-view_0041") });
      card.createDiv({ cls: "qt-today-title", text: lecture.title });
      card.createDiv({
        cls: "qt-today-meta",
        text: `${lecture.course} · ${lecture.date}${lecture.topics ? ` · ${lecture.topics}` : ""}`,
      });
    }
    if (summary && summary.next) {
      const goal = summary.next;
      card.createDiv({ cls: "qt-today-kicker", text: lecture ? t("today-view_0044") : t("today-view_0045") });
      card.createDiv({ cls: "qt-today-title", text: goal.title });
      card.createDiv({
        cls: "qt-today-meta",
        text: t("today-view_0042", {
          course: goal.course ? t("today-view_0042-course", { course: goal.course }) : "",
          spent: formatStudyMinutes(goal.minutes),
          target: formatStudyMinutes(goal.targetMinutes),
          due: goal.due ? t("today-view_0042-due", { when: goal.due }) : "",
        }),
      });
      const bar = card.createDiv({ cls: "qt-study-bar" });
      bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${goalPercent(goal)}%`;
    }
    const row = card.createDiv({ cls: "qt-row qt-small-row" });
    row.createEl("button", { text: t("today-view_0077"), cls: "mod-cta" }).addEventListener("click", () => p.activateStudyTools());
  }

  /** One mixed list when both modules have due work; the dedicated buttons stay below. */
  renderDueQueue(root) {
    const p = this.plugin;
    if (!p.cardsEnabled || !p.cardsEnabled() || !p.getDueQueue) return;
    const queue = p.getDueQueue({ limit: 5 });
    const pending = pendingGradeCounts(p.pendingCardGrades ? p.pendingCardGrades() : []);
    const counts = queue.shown || queue.counts;
    const cardCount = counts.cards + counts.vocab;
    if (!counts.questions && !cardCount) return;
    const panel = root.createDiv({ cls: "qt-today-panel qt-today-panel-wide" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0074") });
    const parts = [];
    if (counts.questions) parts.push(tp("today-view_0085-q", counts.questions));
    if (cardCount) parts.push(tp("today-view_0085-c", cardCount));
    const deferredBit = queue.deferred ? t("today-view_0085-deferred", { count: queue.deferred }) : "";
    panel.createDiv({
      cls: "qt-today-count",
      text: t("today-view_0085", { parts: parts.join(" · "), deferred: deferredBit }),
    });
    const list = panel.createDiv({ cls: "qt-due-list" });
    for (const item of queue.items) {
      // One click to the note itself; the buttons below start the sessions.
      const row = list.createEl("button", {
        cls: `qt-due-row qt-due-${item.type}`,
        attr: { "aria-label": t("today-view_0086", { title: item.title }) },
      });
      const main = row.createDiv({ cls: "qt-due-main" });
      main.createDiv({ cls: "qt-due-title", text: item.title });
      main.createDiv({ cls: "qt-due-meta", text: item.meta });
      row.createSpan({ cls: `qt-due-badge${item.isNew ? " is-new" : ""}`, text: item.isNew ? t("today-view_0087") : t("today-view_0088") });
      if (pending.get(item.path)) row.createSpan({ cls: "qt-due-badge is-pending", text: t("today-view_0075") });
      row.addEventListener("click", () => this.openResource(item));
    }
    const actions = panel.createDiv({ cls: "qt-row" });
    const both = counts.questions > 0 && cardCount > 0;
    if (both) actions.createEl("button", { text: t("today-view_0046"), cls: "mod-cta qt-primary" }).addEventListener("click", () => p.openMixedReview());
      if (counts.questions) {
        actions
          .createEl("button", { text: tp("today-view_0089", counts.questions), cls: both ? "mod-cta" : "mod-cta qt-primary" })
        .addEventListener("click", async () => {
          const full = p.getDueQueue({ limit: 100 });
          const pool = ((full && full.all) || []).filter((item) => item.type === "question").map((item) => item.source);
          if (!pool.length) {
            p.openDueQueue();
            return;
          }
          await p.startQuickPractice({ minutes: 5, pool, mode: "smart", label: t("today-view_0047") });
        });
    }
      if (cardCount) {
        actions
          .createEl("button", { text: tp("today-view_0090", cardCount), cls: both ? "" : "mod-cta qt-primary" })
        .addEventListener("click", async () => {
          const full = p.getDueQueue({ limit: 100 });
          const pool = ((full && full.all) || []).filter((item) => item.type !== "question").map((item) => item.source);
          if (!pool.length) {
            p.openDueQueue();
            return;
          }
          await p.reviewCards(pool);
        });
    }
    actions.createEl("button", { text: t("today-view_0048") }).addEventListener("click", () => p.openDueQueue());
  }

  renderCards(root) {
    const p = this.plugin;
    if (!p.cardsEnabled || !p.cardsEnabled()) return;
    const cards = p.getCards ? p.getCards() : [];
    const pending = p.pendingCardGrades ? p.pendingCardGrades() : [];
    const pendingByPath = pendingGradeCounts(pending);
    const today = fmtDate(new Date());
    const due = cards.filter(
      (c) => isStudyable(c.fm, today) && (!Number(c.fm.attempts) || (!!c.fm.next_review && String(c.fm.next_review).slice(0, 10) <= today))
    ).length;
    const panel = root.createDiv({ cls: "qt-today-panel" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0049") });
    const card = panel.createDiv({ cls: "qt-today-card" });
    card.createDiv({ cls: "qt-today-kicker", text: due ? "Ready to review" : "All caught up" });
    card.createDiv({
      cls: "qt-today-title",
      text: due ? `${due} flashcard${due === 1 ? "" : "s"} due or new` : `${cards.length} flashcard${cards.length === 1 ? "" : "s"} in your decks`,
    });
    card.createDiv({ cls: "qt-today-meta", text: t("today-view_0050") });
    if (pending.length) {
      const box = card.createDiv({ cls: "qt-today-pending" });
      box.createDiv({ cls: "qt-today-kicker", text: pending.length === 1 ? "Pending AI grade" : `${pending.length} pending AI grades` });
      box.createDiv({ cls: "qt-today-meta", text: t("today-view_0051") });
      const list = box.createDiv({ cls: "qt-pending-list" });
      const seen = new Set();
      const pendingCards = [];
      for (const entry of pending) {
        if (seen.has(entry.path)) continue;
        seen.add(entry.path);
        pendingCards.push(entry);
      }
      for (const entry of pendingCards.slice(0, 3)) {
        const line = list.createDiv({ cls: "qt-pending-row" });
        line.createSpan({ cls: "qt-pending-name", text: entry.front || entry.path.split("/").pop().replace(/\.md$/, "") });
        const n = pendingByPath.get(entry.path) || 0;
        if (n > 1) line.createSpan({ cls: "qt-pending-count", text: t("today-view_0052", { n }) });
        const card = cards.find((c) => c.file.path === entry.path);
        if (card) {
          const review = line.createEl("button", { text: t("today-view_0053"), cls: "qt-link" });
          review.addEventListener("click", () => p.reviewCard(card));
        }
      }
      if (pendingCards.length > 3) list.createDiv({ cls: "qt-pending-more", text: t("today-view_0091", { count: pendingCards.length - 3 }) });
      this.gradeStatusEl = card.createDiv({ cls: "qt-today-meta", attr: { role: "status", "aria-live": "polite" } });
      if (this.gradeMessage) this.gradeStatusEl.setText(this.gradeMessage);
      const actions = box.createDiv({ cls: "qt-row" });
      const grade = actions.createEl("button", { text: t("today-view_0054"), cls: "mod-cta" });
      grade.addEventListener("click", () => this.gradePending(grade));
    }
    const row = card.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: due ? "Review flashcards" : "Open flashcards", cls: "mod-cta qt-primary" }).addEventListener("click", () => p.activateCards());
    if (due) row.createEl("button", { text: t("today-view_0055") }).addEventListener("click", () => p.openNewCard());
  }

  async gradePending(button) {
    const p = this.plugin;
    if (!p || typeof p.flushPendingCardGrades !== "function") return;
    if (button) button.disabled = true;
    let message = "";
    try {
      const r = await p.flushPendingCardGrades();
      if (r.disabled) message = "Turn on AI features and the Cards AI fallback first.";
      else if (r.remaining) message = `Graded ${r.graded}; ${r.remaining} answer${r.remaining === 1 ? "" : "s"} still waiting.`;
      else if (r.graded) message = `Graded ${r.graded} pending answer${r.graded === 1 ? "" : "s"}.`;
      else message = "No typed answers are waiting for an AI grade.";
    } catch (e) {
      message = (e && e.message) || "Could not grade pending answers.";
    }
    this.gradeMessage = message;
    this.render();
    // Written after the repaint so the live region already exists when it changes.
    if (this.gradeStatusEl && message) this.gradeStatusEl.setText(message);
    if (message) new Notice(message, 6000);
  }

  /** One small task card: due practice plus the nearest assignment deadlines. */
  renderTasks(root, today, due, visible) {
    const p = this.plugin;
    if (!p.assignmentsEnabled || !p.assignmentsEnabled()) return;
    const assignments = p.getAssignments ? p.getAssignments() : [];
    const cardsDue =
      p.cardsEnabled && p.cardsEnabled()
        ? (p.getCards ? p.getCards() : []).filter(
            (c) => isStudyable(c.fm, today) && (!Number(c.fm.attempts) || (!!c.fm.next_review && String(c.fm.next_review).slice(0, 10) <= today))
          ).length
        : 0;
    const tasks = buildDailyTasks({ reviewCount: due.length + cardsDue, assignments, today });
    if (!tasks.length) return;
    const work = workload(assignments, { today });
    const panel = root.createDiv({ cls: "qt-today-panel" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0056") });
    const card = panel.createDiv({ cls: "qt-today-card qt-tasks-card" });
    for (const task of tasks) {
      const row = card.createDiv({ cls: `qt-today-task is-${task.kind}` });
      const main = row.createDiv({ cls: "qt-today-task-main" });
      main.createDiv({ cls: "qt-today-task-title", text: task.title });
      main.createDiv({ cls: "qt-today-meta", text: task.meta });
      if (task.kind === "review") {
        if (due.length) {
          row.createEl("button", { text: t("today-view_0057"), cls: "mod-cta" }).addEventListener("click", () =>
            p.startQuickPractice({ minutes: 5, pool: due, mode: "due", label: t("today-view_0058") })
          );
        }
      } else if (task.assignment) {
        row.createEl("button", { text: t("today-view_0059"), cls: "qt-link" }).addEventListener("click", () => p.openAssignmentNote(task.assignment));
      }
    }
    if (work.total) {
      const todayEst = formatEstimate(work.todayMinutes) || "0m";
      const weekEst = formatEstimate(work.weekMinutes) || "0m";
      const overdueBit = work.overdueMinutes ? t("today-view_0092-overdue", { mins: formatEstimate(work.overdueMinutes) }) : "";
      card.createDiv({
        cls: "qt-today-meta",
        text: t("today-view_0092", { today: todayEst, week: weekEst, overdue: overdueBit }),
      });
    }
    const actions = card.createDiv({ cls: "qt-row qt-small-row" });
    actions.createEl("button", { text: t("today-view_0060") }).addEventListener("click", () => p.activateAssignments());
  }

  renderFocus(root, today) {
    const p = this.plugin;
    if (!p.studySummary) return;
    const summary = p.studySummary(today);
    const panel = root.createDiv({ cls: "qt-today-panel" });
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0061") });
    const card = panel.createDiv({ cls: "qt-today-card qt-focus-card" });
    const focus = p.focus;
    if (focus) {
      card.createDiv({ cls: "qt-today-kicker", text: focus.course ? t("today-view_0093", { course: focus.course }) : t("today-view_0094") });
      this.focusClockEl = card.createDiv({ cls: "qt-focus-clock" });
      const row = card.createDiv({ cls: "qt-row qt-small-row" });
      row.createEl("button", { text: focus.runningSince ? "Pause" : "Resume", cls: "mod-cta" }).addEventListener("click", () =>
        focus.runningSince ? p.pauseFocusSession() : p.resumeFocusSession()
      );
      row.createEl("button", { text: t("today-view_0062") }).addEventListener("click", () => p.finishFocusSession());
      row.createEl("button", { text: t("today-view_0063"), cls: "qt-link" }).addEventListener("click", () => p.discardFocusSession());
      this.tickFocus();
    } else {
      this.focusClockEl = null;
      card.createDiv({ cls: "qt-today-kicker", text: t("today-view_0064") });
      card.createDiv({
        cls: "qt-today-meta",
        text: t("today-view_0095", { today: summary.todayMinutes, goal: summary.goalMinutes, streak: summary.streak }),
      });
      const course = card.createEl("input", {
        cls: "qt-focus-course",
        attr: {
          placeholder: t("today-view_0065"),
          "aria-label": t("today-view_0066"),
          name: "focus-course",
          autocomplete: "off",
          spellcheck: "false",
        },
      });
      course.value = p.settings.studyLog.lastCourse || "";
      const options = card.createDiv({ cls: "qt-focus-options" });
      for (const minutes of [15, 25, 45]) {
        options.createEl("button", { text: t("today-view_0067", { minutes }), cls: `qt-focus-start${minutes === 25 ? " mod-cta" : ""}` }).addEventListener("click", () =>
          p.startFocusSession(minutes, course.value)
        );
      }
      card.createEl("button", { text: t("today-view_0068"), cls: "qt-link qt-focus-log" }).addEventListener("click", () => p.openFocusLog());
    }
    if (summary.weekMinutes || summary.todayMinutes) {
      card.createDiv({ cls: "qt-toggle-hint", text: t("today-view_0096", { week: summary.weekMinutes, pct: summary.goalPct }) });
    }
    const courses = Object.entries(summary.byCourse).filter(([name]) => name !== "No course").sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (courses.length) card.createDiv({ cls: "qt-toggle-hint", text: courses.map(([name, mins]) => `${name}: ${mins} min`).join(" · ") });
  }

  tickFocus() {
    if (!this.focusClockEl) return;
    const focus = this.plugin.focus;
    if (!focus) return;
    const left = focusRemainingMs(focus, Date.now());
    const elapsed = elapsedFocusMs(focus, Date.now());
    const tickClock = formatFocusClock(elapsed);
    const tickRest = left > 0 ? t("today-view_0097-left", { clock: formatFocusClock(left) }) : t("today-view_0097-elapsed", { clock: formatFocusClock(elapsed) });
    this.focusClockEl.setText(t("today-view_0097", { elapsed: tickClock, rest: tickRest }));
  }

  renderNext(root, now) {
    const p = this.plugin;
    if (!p.calendarEnabled || !p.calendarEnabled()) return;
    const events = p.calendarEvents() || [];
    const settings = p.calendarSettings();
    const classStatus = nextClassStatus(events.filter((ev) => !isExamEvent(ev)), now);
    const exam = this.nextExam(now);
    if (!classStatus.event && !exam) return;

    const panel = root.createDiv({ cls: "qt-today-panel" });
    this.nextPanel = panel;
    this.drawNextCards(panel, now, classStatus, exam);
  }

  /** The Next up cards, drawn into a panel that may be rebuilt on its own. */
  drawNextCards(panel, now, classStatus, exam) {
    const p = this.plugin;
    const settings = p.calendarSettings();
    panel.createEl("h3", { cls: "qt-today-section", text: t("today-view_0069") });
    if (classStatus.event) {
      const event = classStatus.event;
      const details = event.details || parseClassDetails(event.summary, event.description, event.location);
      const card = panel.createDiv({ cls: "qt-today-card" });
      this.nextClassKickerEl = card.createDiv({ cls: "qt-today-kicker", text: classStatus.state === "ongoing" ? "In class now" : "Next class" });
      card.createDiv({ cls: "qt-today-title", text: cleanSubjectTitle(event.summary) || event.summary || "Class" });
      const when = classStatus.state === "ongoing"
        ? `Until ${formatTime(settings, event.dtend)}`
        : `${formatTime(settings, event.dtstart)}–${formatTime(settings, event.dtend)} · ${humanizeDuration(classStatus.startsInMs)}`;
      this.nextClassWhenEl = card.createDiv({ cls: "qt-today-meta", text: [when, details.room].filter(Boolean).join(" · ") });
    }
    if (exam) {
      const card = panel.createDiv({ cls: "qt-today-card" });
      card.createDiv({ cls: "qt-today-kicker", text: t("today-view_0070") });
      card.createDiv({ cls: "qt-today-title", text: cleanSubjectTitle(exam.summary) || exam.summary || "Exam" });
      this.nextExamMetaEl = card.createDiv({ cls: "qt-today-meta", text: t("today-view_0080", { date: formatDateValue(settings.dateFormat, exam.dateKey), countdown: examCountdown(exam, now) }) });
      const resource =
        p.referenceEnabled && p.referenceEnabled() && p.getApResourceNotes
          ? recommendApResource(exam, p.getApResourceNotes())
          : null;
      if (resource) {
        const attached = !!(resource.examUid && exam.uid && resource.examUid === exam.uid);
        const row = card.createDiv({ cls: "qt-today-resource" });
        const attachedBit = attached ? t("today-view_0098-attached") : t("today-view_0098-saved");
      const staleBit = resource.stale ? t("today-view_0098-stale") : "";
      row.createDiv({ cls: "qt-today-meta", text: t("today-view_0098", { kind: attachedBit, stale: staleBit, title: resourceTitle(resource) }) });
        if (!attached && p.attachApResourceToExam) {
          row.createEl("button", { text: t("today-view_0071"), cls: "qt-link" }).addEventListener("click", () => this.attachResource(resource, exam));
        }
        if (attached && p.detachApResourceFromExam) {
          row.createEl("button", { text: t("today-view_0072"), cls: "qt-link" }).addEventListener("click", () => this.detachResource(resource));
        }
        row.createEl("button", { text: t("today-view_0073"), cls: "qt-link" }).addEventListener("click", () => this.openResource(resource));
      }
    }
  }

  async attachResource(entry, exam) {
    if (!this.plugin.attachApResourceToExam) return;
    try {
      await this.plugin.attachApResourceToExam(entry.path, exam);
      this.render();
    } catch (err) {
      new Notice(err && err.message ? err.message : "Could not attach that resource.");
    }
  }

  async detachResource(entry) {
    if (!this.plugin.detachApResourceFromExam) return;
    try {
      await this.plugin.detachApResourceFromExam(entry.path);
      this.render();
    } catch (err) {
      new Notice(err && err.message ? err.message : "Could not detach that resource.");
    }
  }

  openResource(entry) {
    if (!this.app || !entry) return;
    const file = this.app.vault.getAbstractFileByPath(entry.path);
    if (file) {
      this.app.workspace.getLeaf("tab").openFile(file);
      return;
    }
    if (this.app.workspace.openLinkText) this.app.workspace.openLinkText(entry.path, "", false);
  }
}

module.exports = {
  VIEW_TYPE_TODAY,
  TodayView,
};
