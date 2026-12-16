"use strict";
/* Sidebar review schedule: due list, estimates, manual target, calendar and Pomodoro. */
const { ItemView, Notice, Platform, setIcon } = require("obsidian");
const { VIEW_TYPE_REVIEW_SIDEBAR } = require("./constants");
const { normalizeReviewSidebarSettings, buildReviewSidebar, adjacentPath, workloadLabel } = require("./review-sidebar-model");
const { monthCells, monthLabel, addUtcDays, todayKey, validDayKey, formatDayLabel } = require("./utc-dates");
const { makeKeyboardClickable } = require("./view-helpers");
const { t, tp } = require("./strings");
const { activeLocale } = require("./date-format");

/* Pomodoro phase names come from the same catalogue keys the Pomodoro view uses. */
const POMODORO_PHASE_KEYS = { work: "pomodoro-view_phase_work", short: "pomodoro-view_phase_short", long: "pomodoro-view_phase_long" };

function pomodoroPhaseLabel(data) {
  const key = POMODORO_PHASE_KEYS[data && data.phase] || POMODORO_PHASE_KEYS.work;
  return t(key); // i18n-allow-dynamic: phase key comes from POMODORO_PHASE_KEYS above
}

/** "December 2026" in the plugin language (UTC month index, 0-based). */
function monthTitle(year, month) {
  try {
    return new Intl.DateTimeFormat(activeLocale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month, 1)));
  } catch (error) {
    return monthLabel(year, month);
  }
}

const SORT_KEYS = { due: "review-sidebar_0050", title: "review-sidebar_0051", time: "review-sidebar_0052", priority: "review-sidebar_0053" };
const FILTER_KEYS = { all: "review-sidebar_0054", due: "review-sidebar_0055", upcoming: "review-sidebar_0056", overdue: "review-sidebar_0057" };
const GRADE_LABELS = [["again", "cards_0001"], ["hard", "cards_0002"], ["good", "cards_0003"], ["easy", "cards_0004"]];

class ReviewSidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "list";
    this.cursor = new Date();
    this.selectedDay = "";
    this.expandedPath = "";
    /* The control a click rebuilt gets the keyboard back (Focus day pattern). */
    this.focusKey = "";
    /* Pomodoro strip nodes the one-second tick patches; null when the strip
       is off this tab, which now means the tick rebuilds nothing here. */
    this.timerRefs = null;
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  refreshTimer() {
    const refs = this.timerRefs;
    if (!refs) return;
    if (!this.plugin.pomodoroEnabled()) return;
    const data = this.plugin.pomodoroSnapshot();
    if (!data) return;
    refs.label.setText(pomodoroPhaseLabel(data));
    refs.clock.setText(data.display);
    refs.start.setText(data.running ? t("review-sidebar_0037") : data.remaining < data.phaseSeconds ? t("review-sidebar_0038") : t("review-sidebar_0039"));
    refs.start.setAttr("aria-pressed", data.running ? "true" : "false");
  }

  getViewType() {
    return VIEW_TYPE_REVIEW_SIDEBAR;
  }

  getDisplayText() {
    return t("review-sidebar_0006");
  }

  getIcon() {
    return "calendar-check";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  async onClose() {
    this.contentEl.empty();
  }

  settings() {
    return normalizeReviewSidebarSettings(this.plugin.settings.reviewSidebar);
  }

  isNarrow() {
    return Platform.isMobile === true || (this.contentEl && this.contentEl.clientWidth > 0 && this.contentEl.clientWidth < 360);
  }

  snapshot() {
    const config = this.settings();
    return this.plugin.reviewCalendarSnapshot({ days: Math.max(35, config.upcomingDays + 7) });
  }

  model() {
    const config = this.settings();
    return buildReviewSidebar(this.snapshot(), this.plugin.getNoteQueue({ limit: 0 }), {
      settings: config,
      today: todayKey(new Date()),
      noteMinutes: this.plugin.reviewCalendarSettings().noteMinutes,
    });
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.timerRefs = null;
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-review-sidebar qt-screen" });
    const config = this.settings();
    if (!config.enabled) {
      const card = root.createDiv({ cls: "qt-onboard-card" });
      card.createEl("h3", { text: t("review-sidebar_0003") });
      card.createDiv({ cls: "qt-onboard-text", text: t("review-sidebar_0004") });
      card.createEl("button", { text: t("review-sidebar_0005"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
      return;
    }

    const head = root.createDiv({ cls: "qt-review-sidebar-head qt-screen-head" });
    const title = head.createDiv();
    title.createEl("h2", { text: t("review-sidebar_0006") });
    title.createDiv({ cls: "qt-hint", text: t("review-sidebar_0007") });
    const headActions = head.createDiv({ cls: "qt-review-sidebar-head-actions" });
    const calendarButton = headActions.createEl("button", { cls: "qt-icon-button", attr: { "aria-label": t("review-sidebar_0008"), title: t("review-sidebar_0048") } });
    setIcon(calendarButton, "calendar-days");
    calendarButton.addEventListener("click", () => this.plugin.activateReviewCalendar());
    const addButton = headActions.createEl("button", { cls: "qt-icon-button", attr: { "aria-label": t("review-sidebar_0009"), title: t("review-sidebar_0049") } });
    setIcon(addButton, "plus");
    addButton.addEventListener("click", async () => {
      const result = await this.plugin.addActiveNoteToReview();
      if (result) new Notice(t("review-sidebar_0001", { result }));
      this.render();
    });

    const tabs = root.createDiv({ cls: "qt-review-sidebar-tabs", attr: { role: "tablist", "aria-label": t("review-sidebar_0010") } });
    for (const [id, label, icon] of [["list", t("review-sidebar_0046"), "list"], ["calendar", t("review-sidebar_0047"), "calendar-days"]]) {
      const button = tabs.createEl("button", {
        cls: "qt-review-sidebar-tab",
        attr: {
          role: "tab",
          id: `qt-review-sidebar-tab-${id}`,
          "aria-selected": this.tab === id ? "true" : "false",
          "aria-controls": "qt-review-sidebar-panel",
        },
      });
      setIcon(button, icon);
      button.createSpan({ text: label });
      if (this.tab === id) button.addClass("is-active");
      button.addEventListener("click", () => {
        this.tab = id;
        this.render(`tab:${id}`);
      });
      this.claimFocus(`tab:${id}`, button);
    }

    const panel = root.createDiv({
      cls: "qt-review-sidebar-panel",
      attr: { id: "qt-review-sidebar-panel", role: "tabpanel", "aria-labelledby": `qt-review-sidebar-tab-${this.tab}` },
    });

    if (this.tab === "calendar") {
      this.renderCalendar(panel);
      return;
    }

    const data = this.model();
    this.renderStats(panel, data);
    this.renderToolbar(panel);
    if (this.selectedDay) {
      const selected = panel.createDiv({ cls: "qt-review-sidebar-selected" });
      selected.createSpan({ text: formatDayLabel(this.selectedDay, { weekday: "short", month: "short", day: "numeric", locale: activeLocale() }) });
      selected.createEl("button", { cls: "qt-link", text: t("review-sidebar_0011") }).addEventListener("click", () => {
        this.selectedDay = "";
        this.render();
      });
    }
    this.renderList(panel, data);
    if (config.showPomodoro) this.renderPomodoro(panel);
  }

  renderStats(root, data) {
    const stats = root.createDiv({ cls: "qt-review-sidebar-stats" });
    const stat = (value, label, hint) => {
      const card = stats.createDiv({ cls: "qt-review-sidebar-stat" });
      card.createDiv({ cls: "qt-review-sidebar-stat-value", text: String(value) });
      const name = card.createDiv({ cls: "qt-review-sidebar-stat-label", text: label });
      if (hint) {
        const id = `qt-review-sidebar-stat-hint-${label.replace(/[^a-z0-9]+/gi, "-")}`;
        card.setAttr("title", hint);
        card.createDiv({ cls: "qt-sr-only", attr: { id }, text: hint });
        name.setAttr("aria-describedby", id);
      }
    };
    stat(data.counts.overdue, t("review-sidebar_0058"), t("review-sidebar_0063"));
    stat(data.counts.due, t("review-sidebar_0059"), t("review-sidebar_0064"));
    stat(data.settings.showEstimates ? workloadLabel(data.minutes) : "—", t("review-sidebar_0060"));
    stat(data.settings.showEstimates ? workloadLabel(data.targetMinutes) : "—", data.settings.overrideMode === "replace" ? t("review-sidebar_0061") : t("review-sidebar_0062"));
  }

  renderToolbar(root) {
    const config = this.settings();
    const bar = root.createDiv({ cls: "qt-review-sidebar-toolbar" });
    const sortWrap = bar.createDiv({ cls: "qt-review-sidebar-select" });
    sortWrap.createEl("label", { text: t("review-sidebar_0012"), attr: { for: "qt-review-sidebar-sort" } });
    const sort = sortWrap.createEl("select", { cls: "dropdown", attr: { id: "qt-review-sidebar-sort", name: "review-sort" } });
    for (const value of Object.keys(SORT_KEYS)) sort.createEl("option", { value, text: t(SORT_KEYS[value]) }); // i18n-allow-dynamic: value is always one of the SORT_KEYS literals above
    sort.value = config.sort;
    sort.addEventListener("change", async () => {
      this.plugin.settings.reviewSidebar = { ...this.plugin.settings.reviewSidebar, sort: sort.value };
      await this.plugin.save();
      this.render("focus:sort");
    });
    this.claimFocus("focus:sort", sort);
    const filterWrap = bar.createDiv({ cls: "qt-review-sidebar-select" });
    filterWrap.createEl("label", { text: t("review-sidebar_0013"), attr: { for: "qt-review-sidebar-filter" } });
    const filter = filterWrap.createEl("select", { cls: "dropdown", attr: { id: "qt-review-sidebar-filter", name: "review-filter" } });
    for (const value of Object.keys(FILTER_KEYS)) filter.createEl("option", { value, text: t(FILTER_KEYS[value]) }); // i18n-allow-dynamic: value is always one of the FILTER_KEYS literals above
    filter.value = config.filter;
    filter.addEventListener("change", async () => {
      this.plugin.settings.reviewSidebar = { ...this.plugin.settings.reviewSidebar, filter: filter.value };
      await this.plugin.save();
      this.render("focus:filter");
    });
    this.claimFocus("focus:filter", filter);

    const time = bar.createDiv({ cls: "qt-review-sidebar-time" });
    time.createEl("label", { text: t("review-sidebar_0014"), attr: { for: "qt-review-sidebar-extra-hours" } });
    const hours = time.createEl("input", { cls: "qt-input", attr: { id: "qt-review-sidebar-extra-hours", type: "number", min: "0", max: "24" } });
    hours.setAttr("name", "qt-review-extra-hours");
    hours.setAttr("autocomplete", "off");
    hours.setAttr("inputmode", "numeric");
    hours.value = String(config.overrideHours);
    hours.addEventListener("change", async () => {
      this.plugin.settings.reviewSidebar = normalizeReviewSidebarSettings({ ...config, overrideHours: hours.value });
      await this.plugin.save();
      this.render("focus:hours");
    });
    this.claimFocus("focus:hours", hours);
    time.createSpan({ text: "h" });
    const minutes = time.createEl("input", { cls: "qt-input", attr: { type: "number", min: "0", max: "59", "aria-label": t("review-sidebar_0015") } });
    minutes.setAttr("name", "qt-review-extra-minutes");
    minutes.setAttr("autocomplete", "off");
    minutes.setAttr("inputmode", "numeric");
    minutes.value = String(config.overrideMinutes);
    minutes.addEventListener("change", async () => {
      this.plugin.settings.reviewSidebar = normalizeReviewSidebarSettings({ ...config, overrideMinutes: minutes.value });
      await this.plugin.save();
      this.render("focus:minutes");
    });
    this.claimFocus("focus:minutes", minutes);
    time.createSpan({ text: "m" });
    const mode = time.createEl("select", { cls: "dropdown", attr: { "aria-label": t("review-sidebar_0016") } });
    mode.createEl("option", { value: "add", text: t("review-sidebar_0017") });
    mode.createEl("option", { value: "replace", text: t("review-sidebar_0018") });
    mode.value = config.overrideMode;
    mode.addEventListener("change", async () => {
      this.plugin.settings.reviewSidebar = { ...config, overrideMode: mode.value };
      await this.plugin.save();
      this.render("focus:mode");
    });
    this.claimFocus("focus:mode", mode);
  }

  visibleRows(data) {
    if (!this.selectedDay) return data.rows;
    return data.rows.filter((row) => row.due === this.selectedDay);
  }

  renderList(root, data) {
    const rows = this.visibleRows(data);
    if (!rows.length) {
      const empty = root.createDiv({ cls: "qt-study-card qt-review-sidebar-empty" });
      empty.createEl("h3", { text: this.selectedDay ? t("review-sidebar_0040") : t("review-sidebar_0041") });
      empty.createDiv({ cls: "qt-study-empty", text: this.selectedDay ? t("review-sidebar_0042") : t("review-sidebar_0043", { days: data.settings.upcomingDays }) });
      return;
    }
    const groups = [];
    const index = new Map();
    for (const row of rows) {
      const label = row.status === "overdue" ? t("review-sidebar_0044") : row.status === "due" ? t("review-sidebar_0045") : row.due;
      if (!index.has(label)) {
        index.set(label, { label, rows: [], minutes: 0 });
        groups.push(index.get(label));
      }
      index.get(label).rows.push(row);
      index.get(label).minutes += row.minutes;
    }
    for (const group of groups) {
      const section = root.createDiv({ cls: "qt-review-sidebar-section" });
      const header = section.createDiv({ cls: "qt-review-sidebar-section-head" });
      header.createSpan({ cls: "qt-review-sidebar-section-title", text: group.label });
      header.createSpan({ cls: "qt-review-sidebar-section-count", text: `${group.rows.length} · ${workloadLabel(group.minutes)}` });
      const list = section.createDiv({ cls: "qt-review-sidebar-list" });
      for (const row of group.rows) this.renderRow(list, row);
    }
  }

  renderRow(list, row) {
    const item = list.createDiv({ cls: `qt-review-sidebar-row is-${row.status}` });
    const main = item.createDiv({ cls: "qt-review-sidebar-row-main" });
    const titleRow = main.createDiv({ cls: "qt-review-sidebar-row-title-row" });
    const title = titleRow.createEl("button", { cls: "qt-review-sidebar-row-title", text: row.title });
    title.setAttr("aria-label", t("review-sidebar_0028", { title: row.title }));
    title.addEventListener("click", () => this.openPath(row.path));
    if (row.isNew) titleRow.createSpan({ cls: "qt-review-sidebar-badge", text: t("review-sidebar_0019") });
    const meta = main.createDiv({ cls: "qt-review-sidebar-row-meta" });
    const dueLabel = row.status === "overdue" ? t("review-sidebar_0029", { days: Math.abs(row.days) }) : row.status === "due" ? t("review-sidebar_0030") : t("review-sidebar_0031", { due: row.due });
    meta.setText([row.set, dueLabel, workloadLabel(row.minutes), this.algorithmFor(row.path)].filter(Boolean).join(" · "));
    if (row.isNew) meta.setText([row.set, t("review-sidebar_0032"), workloadLabel(row.minutes), this.algorithmFor(row.path)].filter(Boolean).join(" · "));

    const actions = item.createDiv({ cls: "qt-review-sidebar-row-actions" });
    const review = actions.createEl("button", { cls: "qt-review-sidebar-review", text: t("review-sidebar_0020") });
    review.setAttr("aria-label", t("review-sidebar_0033", { title: row.title }));
    review.addEventListener("click", (event) => {
      event.stopPropagation();
      this.openForReview(row.path);
    });
    const more = actions.createEl("button", { cls: "qt-icon-button", attr: { "aria-label": t("review-sidebar_0034", { title: row.title }), title: t("review-sidebar_0035") } });
    setIcon(more, "more-horizontal");
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      this.expandedPath = this.expandedPath === row.path ? "" : row.path;
      this.render(`more:${row.path}`);
    });
    this.claimFocus(`more:${row.path}`, more);
    if (this.expandedPath === row.path) {
      const detail = item.createDiv({ cls: "qt-review-sidebar-row-detail" });
      const grades = detail.createDiv({ cls: "qt-review-sidebar-grades" });
      for (const [grade, labelKey] of GRADE_LABELS) {
        const button = grades.createEl("button", { cls: `qt-review-sidebar-grade is-${grade}`, text: t(labelKey) }); // i18n-allow-dynamic: labelKey always names a GRADE_LABELS literal
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          this.grade(row.path, grade);
        });
        this.claimFocus(`grade:${row.path}:${grade}`, button);
      }
      const secondary = detail.createDiv({ cls: "qt-review-sidebar-secondary" });
      const postpone = secondary.createEl("button", { text: t("review-sidebar_0021") });
      postpone.addEventListener("click", (event) => {
        event.stopPropagation();
        this.postpone(row.path);
      });
      this.claimFocus(`postpone:${row.path}`, postpone);
      secondary.createEl("button", { text: t("review-sidebar_0022"), cls: "qt-danger" }).addEventListener("click", (event) => {
        event.stopPropagation();
        this.remove(row.path);
      });
    }
    makeKeyboardClickable(item, () => this.openPath(row.path), { label: t("review-sidebar_0028", { title: row.title }) });
  }

  algorithmFor(path) {
    try {
      const file = this.plugin.app.vault.getAbstractFileByPath(path);
      const fm = file ? (this.plugin.app.metadataCache.getFileCache(file) || {}).frontmatter || {} : {};
      if (fm.scheduler === "fsrs" || fm.srs) return "FSRS";
      if (fm.sm2) return "SM-2";
    } catch (error) {
      /* metadata is optional */
    }
    return "";
  }

  renderCalendar(root) {
    const data = this.model();
    const config = this.settings();
    const counts = new Map();
    for (const row of data.rows) counts.set(row.due, (counts.get(row.due) || 0) + 1);
    const card = root.createDiv({ cls: "qt-study-card qt-review-sidebar-calendar" });
    const head = card.createDiv({ cls: "qt-review-sidebar-calendar-head" });
    const prev = head.createEl("button", { cls: "qt-icon-button", attr: { "aria-label": t("review-sidebar_0023") } });
    setIcon(prev, "chevron-left");
    prev.addEventListener("click", () => this.shiftMonth(-1, "focus:cal-prev"));
    head.createEl("h3", { text: monthTitle(this.cursor.getUTCFullYear(), this.cursor.getUTCMonth()) });
    const next = head.createEl("button", { cls: "qt-icon-button", attr: { "aria-label": t("review-sidebar_0024") } });
    setIcon(next, "chevron-right");
    next.addEventListener("click", () => this.shiftMonth(1, "focus:cal-next"));
    const today = head.createEl("button", { cls: "qt-link", text: t("review-sidebar_0025") });
    today.addEventListener("click", () => {
      const now = new Date();
      this.cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      this.selectedDay = todayKey(now);
      this.render("focus:cal-today");
    });
    this.claimFocus("focus:cal-prev", prev);
    this.claimFocus("focus:cal-next", next);
    this.claimFocus("focus:cal-today", today);
    const grid = card.createDiv({ cls: "qt-review-sidebar-calendar-grid" });
    const labels = config.weekStartsOn === "sunday"
      ? ["calendar-model_0029", "calendar-model_0023", "calendar-model_0024", "calendar-model_0025", "calendar-model_0026", "calendar-model_0027", "calendar-model_0028"]
      : ["calendar-model_0023", "calendar-model_0024", "calendar-model_0025", "calendar-model_0026", "calendar-model_0027", "calendar-model_0028", "calendar-model_0029"];
    for (const labelKey of labels) grid.createDiv({ cls: "qt-review-sidebar-calendar-weekday", text: t(labelKey) }); // i18n-allow-dynamic: labelKey always names a weekday key from the list above
    for (const cell of monthCells(this.cursor.getUTCFullYear(), this.cursor.getUTCMonth(), config.weekStartsOn, new Date())) {
      const button = grid.createEl("button", { cls: "qt-review-sidebar-calendar-cell", attr: { "aria-label": formatDayLabel(cell.key, { weekday: "long", month: "long", day: "numeric", locale: activeLocale() }) } });
      if (!cell.inMonth) button.addClass("is-other-month");
      if (cell.isToday) button.addClass("is-today");
      if (cell.key === this.selectedDay) button.addClass("is-selected");
      button.createSpan({ cls: "qt-review-sidebar-calendar-day", text: String(cell.day) });
      const count = counts.get(cell.key) || 0;
      if (count) button.createSpan({ cls: "qt-review-sidebar-calendar-count", text: String(count) });
      button.addEventListener("click", () => {
        this.selectedDay = cell.key;
        this.tab = "list";
        this.render(`day:${cell.key}`);
      });
      this.claimFocus(`day:${cell.key}`, button);
    }
  }

  shiftMonth(delta, focusKey) {
    this.cursor = new Date(Date.UTC(this.cursor.getUTCFullYear(), this.cursor.getUTCMonth() + delta, 1));
    this.render(focusKey);
  }

  async openPath(path) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!file) {
      new Notice(t("review-sidebar_0002"));
      return;
    }
    await this.plugin.app.workspace.getLeaf("tab").openFile(file);
  }

  async openForReview(path) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!file) return;
    await this.plugin.app.workspace.getLeaf("tab").openFile(file);
    if (this.plugin.openNoteReviewForFile) this.plugin.openNoteReviewForFile(file);
    else this.plugin.refreshNoteReviewDock();
  }

  async grade(path, grade) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!file) return;
    try {
      await this.plugin.recordNoteReview(file, grade, 0);
      this.expandedPath = "";
      this.render();
    } catch (error) {
      new Notice(error && error.message ? error.message : t("review-sidebar_0065"));
    }
  }

  async postpone(path) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!file) return;
    await this.plugin.postponeNoteReview(file, 1);
    this.expandedPath = "";
    this.render();
  }

  async remove(path) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!file) return;
    const readExcluded = () => {
      try {
        const fm = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter || {};
        return fm.note_review_excluded === true;
      } catch (error) {
        return false;
      }
    };
    this.expandedPath = "";
    if (typeof this.plugin.deleteWithUndo !== "function") {
      await this.plugin.removeNoteFromReview(file);
      this.render();
      return;
    }
    await this.plugin.deleteWithUndo({
      label: file.basename,
      text: t("review-sidebar_0036", { name: file.basename }),
      capture: () => ({ excluded: readExcluded() }),
      remove: () => this.plugin.removeNoteFromReview(file, { silent: true }),
      restore: (before) => this.plugin.setNoteReviewExcluded(file, before.excluded === true),
      onChange: () => this.render(),
    });
  }

  renderPomodoro(root) {
    const data = this.plugin.pomodoroSnapshot();
    if (!data || !this.plugin.pomodoroEnabled()) return;
    const card = root.createDiv({ cls: "qt-review-sidebar-pomodoro" });
    const head = card.createDiv({ cls: "qt-review-sidebar-pomodoro-head" });
    const icon = head.createSpan({ cls: "qt-review-sidebar-pomodoro-icon" });
    setIcon(icon, "timer");
    const label = head.createSpan({ cls: "qt-review-sidebar-pomodoro-label" });
    const clock = head.createSpan({ cls: "qt-review-sidebar-pomodoro-clock" });
    const actions = card.createDiv({ cls: "qt-review-sidebar-pomodoro-actions" });
    const start = actions.createEl("button", {
      text: data.running ? t("review-sidebar_0037") : data.remaining < data.phaseSeconds ? t("review-sidebar_0038") : t("review-sidebar_0039"),
      cls: "mod-cta",
    });
    start.setAttr("aria-pressed", data.running ? "true" : "false");
    start.addEventListener("click", () => {
      this.plugin.togglePomodoro().catch(() => {});
      this.render("focus:pomodoro-start");
    });
    const reset = actions.createEl("button", { text: t("review-sidebar_0026") });
    reset.addEventListener("click", () => {
      this.plugin.resetPomodoro().catch(() => {});
      this.render("focus:pomodoro-reset");
    });
    const skip = actions.createEl("button", { text: t("review-sidebar_0027") });
    skip.addEventListener("click", () => {
      this.plugin.skipPomodoro().catch(() => {});
      this.render("focus:pomodoro-skip");
    });
    this.timerRefs = { label, clock, start };
    this.refreshTimer();
    this.claimFocus("focus:pomodoro-start", start);
    this.claimFocus("focus:pomodoro-reset", reset);
    this.claimFocus("focus:pomodoro-skip", skip);
  }
}

module.exports = {
  ReviewSidebarView,
};
