"use strict";
/* Review calendar: due-date grid and next-7-day workload. */
const { ItemView, Notice, Platform } = require("obsidian");
const { VIEW_TYPE_REVIEW_CALENDAR } = require("./constants");
const { addDays, calendarCells, workloadLabel } = require("./review-calendar");
const { localDate, str } = require("./util");
const { makeKeyboardClickable, focusFingerprint, focusMatches } = require("./view-helpers");
const { t, tp } = require("./strings");

const WEEK_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function weekLabels(weekStartsOn) {
  return weekStartsOn === "sunday" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : WEEK_LABELS;
}

function dayLabel(key) {
  const date = new Date(`${key}T12:00:00`);
  if (isNaN(date.getTime())) return key;
  return `${DAY_NAMES[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function startOfWeek(key, weekStartsOn) {
  const date = new Date(`${key}T12:00:00`);
  if (isNaN(date.getTime())) return key;
  const offset = weekStartsOn === "sunday" ? date.getDay() : (date.getDay() + 6) % 7;
  return addDays(key, -offset);
}

class ReviewCalendarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.cursor = new Date();
    this.selected = "";
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
    this.focusClaimed = false;
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    this.focusClaimed = true;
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
    return VIEW_TYPE_REVIEW_CALENDAR;
  }

  getDisplayText() {
    return t("review-calendar-view_0001");
  }

  getIcon() {
    return "calendar-clock";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.selected = localDate();
    this.render();
  }

  async onClose() {}

  settings() {
    return this.plugin.reviewCalendarSettings();
  }

  isMobileAgenda() {
    return Platform.isMobile === true && Platform.isPhone !== false;
  }

  selectDay(key, focusKey) {
    this.selected = key;
    const date = new Date(`${key}T12:00:00`);
    if (!isNaN(date.getTime())) this.cursor = new Date(date.getFullYear(), date.getMonth(), 1);
    this.render(focusKey || "");
  }

  /** The one cell of a day strip that Tab reaches: the selected day, else the first. */
  stripTabKey(keys) {
    return keys.includes(this.selected) ? this.selected : keys[0];
  }

  /**
   * Arrow keys walk a day strip: a day at a time sideways, a week at a time up
   * and down. The cell that ends up selected is also the one Tab stops on.
   */
  onStripKey(event, keys, index, prefix) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event && event.key];
    if (!delta) return;
    const next = keys[index + delta];
    if (!next) return;
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    this.selectDay(next, `${prefix}:${next}`);
  }

  shiftDay(delta) {
    this.selectDay(addDays(this.selected, delta));
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const scroll = el.children && el.children[0] ? Number(el.children[0].scrollTop) || 0 : 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.focusClaimed = false;
    this.paint();
    const wrapEl = el.children && el.children[0];
    if (scroll && wrapEl) wrapEl.scrollTop = scroll;
    // An explicit key wins over the fingerprint, so a day the reader arrowed to
    // is not replaced by the remembered node.
    if (!this.focusClaimed) this.restoreFocus(print);
    this.focusKey = "";
  }

  paint() {
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-review-calendar qt-screen" });
    // One status node lives across paints (it is moved, not recreated), so a
    // selected-day change is announced instead of a fresh node saying nothing.
    if (!this.announceEl) {
      this.announceEl = root.createDiv({ cls: "qt-sr-only", attr: { role: "status", "aria-live": "polite" } });
    } else {
      root.appendChild(this.announceEl);
    }
    if (!this.plugin.reviewCalendarEnabled()) {
      this.renderOff(root);
      return;
    }
    const snapshot = this.plugin.reviewCalendarSnapshot({ days: 400 });
    const today = snapshot.today;
    if (!this.selected || !/^\d{4}-\d{2}-\d{2}$/.test(this.selected)) this.selected = today;
    const head = root.createDiv({ cls: "qt-review-calendar-head qt-screen-head" });
    head.createEl("h2", { text: t("review-calendar-view_0001") });
    head.createDiv({ cls: "qt-hint", text: t("review-calendar-view_0002") });

    const stats = root.createDiv({ cls: "qt-review-calendar-stats qt-summary-strip" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(snapshot.totals.notes, "notes due");
    stat(snapshot.totals.cards, "cards due");
    stat(snapshot.next7.total, "next 7 days");
    stat(workloadLabel(snapshot.next7.minutes), "estimated work");

    if (this.isMobileAgenda()) {
      this.renderMobile(root, snapshot);
      return;
    }

    const actions = root.createDiv({ cls: "qt-row qt-review-calendar-actions qt-toolbar" });
    actions.createEl("button", { text: t("review-calendar-view_0003"), cls: "mod-cta" }).addEventListener("click", () => this.addNote());
    actions.createEl("button", { text: t("review-calendar-view_0004") }).addEventListener("click", () => this.addFolder());
    actions.createEl("button", { text: t("review-calendar-view_0005") }).addEventListener("click", () => this.shiftMonth(-1));
    actions.createEl("button", { text: t("review-calendar-view_0006") }).addEventListener("click", () => this.goToday());
    actions.createEl("button", { text: t("review-calendar-view_0007") }).addEventListener("click", () => this.shiftMonth(1));

    this.renderWorkload(root, snapshot);
    this.renderMonth(root, snapshot);
    this.renderSelected(root, snapshot);
  }

  renderOff(root) {
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: t("review-calendar-view_0008") });
    card.createDiv({ cls: "qt-onboard-text", text: t("review-calendar-view_0009") });
    card.createEl("button", { text: t("review-calendar-view_0010"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  renderMobile(root, snapshot) {
    root.addClass("qt-day-agenda-phone");
    const actions = root.createDiv({ cls: "qt-row qt-review-calendar-actions qt-day-agenda-actions" });
    actions.createEl("button", { text: t("review-calendar-view_0011"), cls: "mod-cta", attr: { "aria-label": t("review-calendar-view_0012") } }).addEventListener("click", () => this.addNote());
    actions.createEl("button", { text: t("review-calendar-view_0013"), attr: { "aria-label": t("review-calendar-view_0014") } }).addEventListener("click", () => this.addFolder());
    actions.createEl("button", { text: t("review-calendar-view_0015") }).addEventListener("click", () => this.goToday());

    const agenda = root.createDiv({ cls: "qt-day-agenda qt-review-agenda" });
    this.renderDayNav(agenda, snapshot);
    this.renderDayWeek(agenda, snapshot);
    this.renderSelected(agenda, snapshot, "Due this day");
  }

  renderDayNav(root, snapshot) {
    const nav = root.createDiv({ cls: "qt-day-agenda-nav" });
    nav.createEl("button", { cls: "qt-day-agenda-step", text: t("review-calendar-view_0016") }).addEventListener("click", () => this.shiftDay(-1));
    const title = nav.createDiv({ cls: "qt-day-agenda-title" });
    title.createDiv({ cls: "qt-day-agenda-date", text: dayLabel(this.selected) });
    const day = (snapshot.days || []).find((item) => item.date === this.selected);
    title.createDiv({
      cls: "qt-day-agenda-sub",
      text: day && day.total ? `${day.total} item${day.total === 1 ? "" : "s"} · ${workloadLabel(day.minutes)}` : "No work due",
    });
    nav.createEl("button", { cls: "qt-day-agenda-step", text: t("review-calendar-view_0017") }).addEventListener("click", () => this.shiftDay(1));
  }

  renderDayWeek(root, snapshot) {
    const settings = this.settings();
    const labels = weekLabels(settings.weekStartsOn);
    const start = startOfWeek(this.selected, settings.weekStartsOn);
    const byDay = new Map((snapshot.days || []).map((day) => [day.date, day]));
    const week = root.createDiv({ cls: "qt-day-agenda-week" });
    const keys = Array.from({ length: 7 }, (_cell, index) => addDays(start, index));
    const tabKey = this.stripTabKey(keys);
    for (const [index, key] of keys.entries()) {
      const cell = week.createDiv({ cls: "qt-day-agenda-day" });
      if (key === snapshot.today) {
        cell.addClass("is-today");
        cell.setAttr("aria-current", "date");
      }
      if (key === this.selected) cell.addClass("is-selected");
      cell.setAttr("aria-pressed", key === this.selected ? "true" : "false");
      cell.setAttr("data-date", key);
      cell.createDiv({ cls: "qt-day-agenda-day-label", text: labels[index] });
      cell.createDiv({ cls: "qt-day-agenda-day-number", text: String(Number(key.slice(8))) });
      const total = byDay.has(key) ? byDay.get(key).total : 0;
      cell.setAttr("aria-label", t("review-calendar-view_0028", { label: dayLabel(key), total }));
      cell.createDiv({ cls: "qt-day-agenda-day-count", text: String(total) });
      makeKeyboardClickable(cell, () => this.selectDay(key, `agenda:${key}`));
      cell.setAttr("tabindex", key === tabKey ? "0" : "-1");
      cell.addEventListener("keydown", (event) => this.onStripKey(event, keys, index, "agenda"));
      this.claimFocus(`agenda:${key}`, cell);
    }
  }

  renderWorkload(root, snapshot) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("review-calendar-view_0018") });
    const row = card.createDiv({ cls: "qt-review-calendar-week" });
    const keys = snapshot.next7.days.map((day) => day.date);
    const tabKey = this.stripTabKey(keys);
    for (const [index, day] of snapshot.next7.days.entries()) {
      const cell = row.createDiv({ cls: "qt-review-calendar-day" });
      if (day.date === snapshot.today) {
        cell.addClass("is-today");
        cell.setAttr("aria-current", "date");
      }
      cell.setAttr("aria-pressed", day.date === this.selected ? "true" : "false");
      cell.setAttr("data-date", day.date);
      cell.createDiv({ cls: "qt-review-calendar-day-label", text: day.date.slice(5) });
      cell.createDiv({ cls: "qt-review-calendar-day-count", text: String(day.total) });
      cell.createDiv({ cls: "qt-review-calendar-day-minutes", text: workloadLabel(day.minutes) });
      makeKeyboardClickable(cell, () => this.selectDay(day.date, `week:${day.date}`), {
        label: `${dayLabel(day.date)}, ${day.total} due`,
      });
      cell.setAttr("tabindex", day.date === tabKey ? "0" : "-1");
      cell.addEventListener("keydown", (event) => this.onStripKey(event, keys, index, "week"));
      this.claimFocus(`week:${day.date}`, cell);
    }
  }

  renderMonth(root, snapshot) {
    const settings = this.settings();
    const card = root.createDiv({ cls: "qt-study-card" });
    const title = card.createDiv({ cls: "qt-review-calendar-month-title" });
    title.createEl("h3", { text: `${MONTHS[this.cursor.getMonth()]} ${this.cursor.getFullYear()}` });
    const grid = card.createDiv({ cls: "qt-review-calendar-grid" });
    const labels = weekLabels(settings.weekStartsOn);
    for (const label of labels) grid.createDiv({ cls: "qt-review-calendar-weekday", text: label });
    const cells = calendarCells(snapshot, this.cursor.getFullYear(), this.cursor.getMonth(), settings.weekStartsOn, new Date());
    const keys = cells.map((cell) => cell.key);
    const tabKey = this.stripTabKey(keys);
    for (const [index, cell] of cells.entries()) {
      const day = grid.createDiv({ cls: "qt-review-calendar-cell" });
      if (!cell.inMonth) day.addClass("is-other-month");
      if (cell.isToday) {
        day.addClass("is-today");
        day.setAttr("aria-current", "date");
      }
      if (cell.key === this.selected) day.addClass("is-selected");
      day.setAttr("aria-pressed", cell.key === this.selected ? "true" : "false");
      day.setAttr("data-date", cell.key);
      day.createDiv({ cls: "qt-review-calendar-cell-day", text: String(cell.day) });
      if (cell.total) day.createDiv({ cls: "qt-review-calendar-cell-count", text: `${cell.total}` });
      makeKeyboardClickable(day, () => this.selectDay(cell.key, `month:${cell.key}`), {
        label: t("review-calendar-view_0027", { day: dayLabel(cell.key), total: cell.total }),
      });
      day.setAttr("tabindex", cell.key === tabKey ? "0" : "-1");
      day.addEventListener("keydown", (event) => this.onStripKey(event, keys, index, "month"));
      this.claimFocus(`month:${cell.key}`, day);
    }
  }

  renderSelected(root, snapshot, title) {
    const card = root.createDiv({ cls: root.hasClass("qt-day-agenda") ? "qt-study-card qt-day-agenda-list" : "qt-study-card" });
    card.createEl("h3", { text: title || dayLabel(this.selected) });
    const day = (snapshot.days || []).find((item) => item.date === this.selected);
    if (!day || !day.total) {
      card.addClass("is-empty");
      card.createDiv({ cls: "qt-study-empty", text: t("review-calendar-view_0019") });
      this.announceDay(dayLabel(this.selected), 0);
      return;
    }
    this.announceDay(dayLabel(this.selected), day.total);
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of [...day.notes, ...day.cards]) {
      const item = list.createDiv({ cls: "qt-study-row qt-day-agenda-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.title });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("review-calendar-view_0020", {
          what:
            row.kind === "note"
              ? t("review-calendar-view_0020-note", { set: row.set })
              : t("review-calendar-view_0020-card", { deck: row.deck || t("review-calendar-view_0020-deck") }),
          when: row.isNew ? t("review-calendar-view_0020-new") : t("review-calendar-view_0020-due", { due: row.due }),
          load: workloadLabel(row.minutes),
        }),
      });
      const buttons = item.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("review-calendar-view_0021") }).addEventListener("click", () => this.openPath(row.path));
    }
  }

  /** Writes the selected day into the persistent status node, once per change. */
  announceDay(label, total) {
    if (!this.announceEl) return;
    const text = total ? `${label}: ${total} item${total === 1 ? "" : "s"} due.` : `${label}: nothing due.`;
    if (this.announceText === text) return;
    this.announceText = text;
    this.announceEl.setText(text);
  }

  openPath(path) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (file) this.plugin.app.workspace.getLeaf("tab").openFile(file);
  }

  async addNote() {
    const result = await this.plugin.addActiveNoteToReview();
    if (result) new Notice(result);
    this.render();
  }

  async addFolder() {
    const result = await this.plugin.addActiveFolderToReview();
    if (result) new Notice(result);
    this.render();
  }

  shiftMonth(delta) {
    this.cursor = new Date(this.cursor.getFullYear(), this.cursor.getMonth() + delta, 1);
    this.render();
  }

  goToday() {
    const now = new Date();
    this.cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    this.selected = localDate();
    this.render();
  }
}

module.exports = {
  ReviewCalendarView,
};
