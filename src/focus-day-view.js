"use strict";
/*
 * Focus day: one pane combining a small month calendar, the Pomodoro timer
 * and a quick session task list. The calendar opens a daily note for any
 * clicked day, the timer drives the shared Pomodoro state, and the task
 * list is a session scratchpad that never writes to a note.
 */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_FOCUS_DAY } = require("./constants");
const { dueChipLabel, extractTaskWhen } = require("./task-dates");
const { phaseLabel } = require("./pomodoro");
const { t, tp, currentLanguage } = require("./strings");
const { formatMonthYear, localeFor, shortWeekdayLabels } = require("./date-format");
const {
  addFocusTask,
  deleteFocusTask,
  focusDailyNotePath,
  focusMonthGrid,
  focusTodayKey,
  normalizeFocusTasks,
  shiftFocusMonth,
  toggleFocusTask,
  validFocusDateKey,
} = require("./focus-day");

/** A full, localised date for a day button's accessible name. */
function fullDateLabel(key) {
  const [year, month, day] = String(key || "").split("-").map(Number);
  if (!year || !month || !day) return String(key || "");
  try {
    return new Intl.DateTimeFormat(localeFor(currentLanguage()), { dateStyle: "full" }).format(new Date(year, month - 1, day));
  } catch (error) {
    return String(key);
  }
}

class FocusDayView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    const now = new Date();
    this.year = now.getFullYear();
    this.month = now.getMonth();
    this.tasks = [];
    this.taskSeq = 0;
    this.adjusting = false;
    this.focusKey = "";
  }

  getViewType() {
    return VIEW_TYPE_FOCUS_DAY;
  }

  getDisplayText() {
    return t("focus-day-view_0002");
  }

  getIcon() {
    return "calendar-days";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  async onClose() {}

  /**
   * `focusKey` names the control a click rebuilt, so that control gets the
   * focus back after the pane is emptied and drawn again. A render with no key
   * (a plugin refresh, the timer) moves nothing.
   */
  render(focusKey) {
    this.focusKey = focusKey || "";
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-focus-day qt-screen" });
    // The pane's own heading is for assistive technology: the leaf title is a
    // div, and the three cards below keep their h2 headings.
    root.createEl("h1", { cls: "qt-sr-only", text: t("focus-day-view_0002") });
    this.renderCalendar(root);
    this.renderTimer(root);
    this.renderTasks(root);
  }

  /** Give focus to the rebuilt control whose key the click asked for. */
  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  renderCalendar(root) {
    const card = root.createDiv({ cls: "qt-focus-card qt-focus-calendar" });
    card.createEl("h2", { text: t("focus-day-view_0003"), cls: "qt-focus-title" });
    const nav = card.createDiv({ cls: "qt-focus-nav" });
    const prev = nav.createEl("button", { text: t("focus-day-view_0004"), attr: { "aria-label": t("focus-day-view_0005") } });
    prev.addEventListener("click", () => {
      const earlier = shiftFocusMonth(this.year, this.month, -1);
      this.year = earlier.year;
      this.month = earlier.month;
      this.render("focus:month-prev");
    });
    nav.createDiv({ cls: "qt-focus-month", text: formatMonthYear(new Date(this.year, this.month, 1)) });
    const next = nav.createEl("button", { text: t("focus-day-view_0006"), attr: { "aria-label": t("focus-day-view_0007") } });
    next.addEventListener("click", () => {
      const later = shiftFocusMonth(this.year, this.month, 1);
      this.year = later.year;
      this.month = later.month;
      this.render("focus:month-next");
    });
    this.claimFocus("focus:month-prev", prev);
    this.claimFocus("focus:month-next", next);
    // A month of day buttons is a labelled group, not an ARIA grid: a grid
    // needs rows and gridcells, and the weekday strip only repeats what each
    // button's full-date name already says.
    const grid = card.createDiv({ cls: "qt-focus-grid", attr: { role: "group", "aria-label": formatMonthYear(new Date(this.year, this.month, 1)) } });
    for (const name of shortWeekdayLabels("monday")) grid.createDiv({ cls: "qt-focus-dow", text: name, attr: { "aria-hidden": "true" } });
    const today = focusTodayKey();
    for (const cell of focusMonthGrid(this.year, this.month, today)) {
      if (cell.blank) {
        grid.createDiv({ cls: "qt-focus-date is-empty", attr: { "aria-hidden": "true" } });
        continue;
      }
      const day = grid.createEl("button", {
        cls: `qt-focus-date${cell.today ? " is-today" : ""}`,
        text: cell.label,
        attr: { "aria-label": cell.today ? t("focus-day-view_0035", { date: fullDateLabel(cell.key) }) : fullDateLabel(cell.key) },
      });
      if (cell.today) day.setAttr("aria-current", "date");
      day.addEventListener("click", () => this.openDay(cell.key));
    }
    this.messageEl = card.createDiv({ cls: "qt-hint qt-focus-message", attr: { "aria-live": "polite" } });
  }

  async openDay(dateKey) {
    if (!this.plugin || typeof this.plugin.openDailyNote !== "function") {
      new Notice(t("focus-day-view_0001"));
      return null;
    }
    try {
      const result = await this.plugin.openDailyNote(dateKey);
      if (!result) return null;
      this.say(result.created ? t("focus-day-view_0036", { path: result.path }) : t("focus-day-view_0037", { path: result.path }));
      this.clearDayMessageSoon();
      return result;
    } catch (error) {
      this.say(t("focus-day-view_0038", { detail: error && error.message ? error.message : error }));
      return null;
    }
  }

  say(text) {
    if (this.messageEl) this.messageEl.setText(text);
  }

  /** Success confirmations fade like Deadline's: errors stay until the next action. */
  clearDayMessageSoon() {
    this.messageToken = (this.messageToken || 0) + 1;
    const token = this.messageToken;
    setTimeout(() => {
      if (this.messageToken === token && this.messageEl) this.messageEl.setText("");
    }, 3000);
  }

  renderTimer(root) {
    const card = root.createDiv({ cls: "qt-focus-card qt-focus-timer" });
    card.createEl("h2", { text: t("focus-day-view_0008"), cls: "qt-focus-title" });
    if (!this.plugin.pomodoroEnabled()) {
      card.createDiv({ cls: "qt-hint", text: t("focus-day-view_0009") });
      card.createEl("button", { text: t("focus-day-view_0010") }).addEventListener("click", () => this.plugin.openSettings());
      return;
    }
    const data = this.plugin.pomodoroSnapshot();
    const phaseEl = card.createDiv({ cls: "qt-focus-phase", text: phaseLabel(data.phase) });
    const clockEl = card.createDiv({ cls: "qt-focus-clock", text: data.display });
    const progress = card.createDiv({
      cls: "qt-meter-track qt-focus-progress",
      attr: {
        role: "progressbar",
        "aria-label": t("focus-day-view_0025", { label: data.label }),
        "aria-valuemin": "0",
        "aria-valuemax": String(data.phaseSeconds),
        "aria-valuenow": String(Math.min(data.phaseSeconds, Math.max(0, data.phaseSeconds - data.remaining))),
        "aria-valuetext": t("focus-day-view_0026", { display: data.display }),
      },
    });
    const elapsed = Math.min(data.phaseSeconds, Math.max(0, data.phaseSeconds - data.remaining));
    const percent = data.phaseSeconds ? Math.round((elapsed / data.phaseSeconds) * 1000) / 10 : 0;
    const fill = progress.createDiv({ cls: `qt-meter-fill qt-focus-progress-fill${data.running ? " is-running" : ""}${data.phase === "work" ? "" : " is-break"}` });
    fill.style.width = `${percent}%`;
    const statusEl = card.createDiv({
      cls: "qt-hint",
      text: tp("focus-day-view_status", data.workSessions, { completed: data.completed, state: data.running ? t("focus-day-view_running") : t("focus-day-view_paused") }),
    });
    const actions = card.createDiv({ cls: "qt-row qt-focus-actions" });
    const primary = actions.createEl("button", {
      text: data.running ? t("focus-day-view_0027") : data.remaining < data.phaseSeconds ? t("focus-day-view_0028") : t("focus-day-view_0029"),
      cls: "mod-cta",
    });
    primary.addEventListener("click", async () => {
      if (data.running) await this.plugin.pausePomodoro();
      else await this.plugin.startPomodoro();
      this.render("focus:primary");
    });
    this.timerRefs = { phaseEl, clockEl, progress, fill, statusEl };
    this.timerRunning = data.running;
    this.lastPhase = data.phase;
    const reset = actions.createEl("button", { text: t("focus-day-view_0011") });
    reset.addEventListener("click", async () => {
      await this.plugin.resetPomodoro();
      this.render("focus:reset");
    });
    const skip = actions.createEl("button", { text: t("focus-day-view_0012") });
    skip.addEventListener("click", async () => {
      await this.plugin.skipPomodoro();
      this.render("focus:skip");
    });
    const adjust = actions.createEl("button", { text: this.adjusting ? t("focus-day-view_0039") : t("focus-day-view_0040") });
    adjust.addEventListener("click", () => {
      this.adjusting = !this.adjusting;
      this.render("focus:adjust");
    });
    this.claimFocus("focus:primary", primary);
    this.claimFocus("focus:reset", reset);
    this.claimFocus("focus:skip", skip);
    this.claimFocus("focus:adjust", adjust);
    if (this.adjusting) this.renderAdjust(card, data.settings);
    else {
      card.createDiv({
        cls: "qt-hint",
        text: t("focus-day-view_0030", { work: data.settings.workMinutes, short: data.settings.shortBreakMinutes, long: data.settings.longBreakMinutes, every: data.settings.longBreakEvery }),
      });
    }
  }

  /**
   * The Pomodoro tick runs every second. Patching these nodes keeps the clock
   * accurate without emptying the pane, which would destroy the quick-task
   * input, an open Adjust form and keyboard focus on every tick. A running
   * state change still re-renders, because the primary button's handler is
   * bound to start or pause at render time.
   */
  refreshTimer() {
    const refs = this.timerRefs;
    if (!refs || !this.plugin.pomodoroEnabled()) {
      this.render();
      return;
    }
    const data = this.plugin.pomodoroSnapshot();
    if (data.running !== this.timerRunning) {
      this.render();
      return;
    }
    refs.phaseEl.setText(phaseLabel(data.phase));
    refs.clockEl.setText(data.display);
    const elapsed = Math.min(data.phaseSeconds, Math.max(0, data.phaseSeconds - data.remaining));
    const percent = data.phaseSeconds ? Math.round((elapsed / data.phaseSeconds) * 1000) / 10 : 0;
    refs.fill.style.width = `${percent}%`;
    if (typeof refs.fill.toggleClass === "function") refs.fill.toggleClass("is-break", data.phase !== "work");
    else if (refs.fill.classList) refs.fill.classList.toggle("is-break", data.phase !== "work");
    const set = (name, value) => {
      if (typeof refs.progress.setAttr === "function") refs.progress.setAttr(name, value);
      else if (typeof refs.progress.setAttribute === "function") refs.progress.setAttribute(name, value);
    };
    set("aria-valuenow", String(elapsed));
    set("aria-valuetext", t("focus-day-view_0026", { display: data.display }));
    refs.statusEl.setText(tp("focus-day-view_status", data.workSessions, { completed: data.completed, state: data.running ? t("focus-day-view_running") : t("focus-day-view_paused") }),
    );
    if (this.lastPhase && data.phase !== this.lastPhase) this.say(t("focus-day-view_0031", { phase: phaseLabel(data.phase) }));
    this.lastPhase = data.phase;
  }

  renderAdjust(card, settings) {
    const form = card.createDiv({ cls: "qt-focus-adjust" });
    const fields = [
      { key: "workMinutes", label: t("focus-day-view_0013"), value: settings.workMinutes },
      { key: "shortBreakMinutes", label: t("focus-day-view_0014"), value: settings.shortBreakMinutes },
      { key: "longBreakMinutes", label: t("focus-day-view_0015"), value: settings.longBreakMinutes },
    ];
    const inputs = {};
    for (const field of fields) {
      const row = form.createDiv({ cls: "qt-focus-adjust-row" });
      // The label wraps the control, so clicking "Focus (min)" focuses the field.
      const fieldLabel = row.createEl("label", { cls: "qt-focus-adjust-field" });
      fieldLabel.createSpan({ text: t("focus-day-view_0032", { label: field.label }) });
      inputs[field.key] = fieldLabel.createEl("input", {
        type: "number",
        cls: "qt-input",
        attr: { "aria-label": t("focus-day-view_0033", { label: field.label }), min: "1", max: "180", name: field.key, autocomplete: "off" },
      });
      inputs[field.key].value = String(field.value);
    }
    const buttons = form.createDiv({ cls: "qt-row qt-focus-actions" });
    buttons.createEl("button", { text: t("focus-day-view_0016"), cls: "mod-cta" }).addEventListener("click", async () => {
      const durations = {};
      for (const field of fields) durations[field.key] = Number(inputs[field.key].value);
      await this.plugin.setPomodoroDurations(durations);
      this.adjusting = false;
      this.render("focus:adjust");
    });
    buttons.createEl("button", { text: t("focus-day-view_0017") }).addEventListener("click", () => {
      this.adjusting = false;
      this.render("focus:adjust");
    });
  }

  renderTasks(root) {
    const card = root.createDiv({ cls: "qt-focus-card qt-focus-tasks" });
    card.createEl("h2", { text: t("focus-day-view_0018"), cls: "qt-focus-title" });
    card.createDiv({ cls: "qt-hint", text: t("focus-day-view_0019") });
    const form = card.createDiv({ cls: "qt-focus-add" });
    const input = form.createEl("input", {
      type: "text",
      cls: "qt-input",
      attr: { placeholder: t("focus-day-view_0020"), "aria-label": t("focus-day-view_0021"), name: "qt-focus-task", autocomplete: "off" },
    });
    const add = () => {
      const text = input.value;
      if (!String(text || "").trim()) return;
      this.taskSeq += 1;
      const when = extractTaskWhen(text);
      this.tasks = addFocusTask(this.tasks, when.title || text, `focus-${Date.now()}-${this.taskSeq}`, when.due, when.time);
      // Keep the cursor in the box so the next task needs no mouse, like Deadline.
      this.render("focus:add");
    };
    form.createEl("button", { text: t("focus-day-view_0022"), cls: "mod-cta" }).addEventListener("click", add);
    this.claimFocus("focus:add", input);
    input.addEventListener("keydown", (event) => {
      if (!event || event.key !== "Enter") return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      add();
    });
    this.tasks = normalizeFocusTasks(this.tasks);
    if (!this.tasks.length) {
      card.createDiv({ cls: "qt-focus-empty", text: t("focus-day-view_0023") });
      return;
    }
    const list = card.createDiv({ cls: "qt-focus-list" });
    for (const task of this.tasks) {
      const row = list.createDiv({ cls: `qt-focus-task${task.done ? " is-done" : ""}` });
      // The checkbox and its text share one label, so the text is a hit target.
      const taskLabel = row.createEl("label", { cls: "qt-focus-task-label" });
      const box = taskLabel.createEl("input", { type: "checkbox", attr: { "aria-label": task.text } });
      box.checked = task.done;
      box.addEventListener("change", () => {
        this.tasks = toggleFocusTask(this.tasks, task.id);
        this.render(`focus:task:${task.id}`);
      });
      this.claimFocus(`focus:task:${task.id}`, box);
      taskLabel.createDiv({ cls: "qt-focus-task-text", text: task.text });
      const chip = dueChipLabel(task.due, "", task.time);
      if (chip) row.createDiv({ cls: "qt-focus-due", text: chip });
      // A stray click must not cost the task: the row goes at once and the
      // shared notice's Undo puts it back, like every other delete in the
      // plugin. This list is a session scratchpad, so the snapshot is the
      // view's own list rather than settings.
      row.createEl("button", { text: t("focus-day-view_0024"), attr: { "aria-label": t("focus-day-view_0034", { task: task.text }) } }).addEventListener("click", () =>
        this.plugin.deleteWithUndo({
          label: task.text,
          capture: () => this.tasks,
          restore: (snapshot) => {
            this.tasks = normalizeFocusTasks(snapshot);
          },
          remove: () => {
            this.tasks = deleteFocusTask(this.tasks, task.id);
          },
          onChange: () => this.render("focus:add"),
        }),
      );
    }
  }
}

module.exports = { FocusDayView };
