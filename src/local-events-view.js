"use strict";
const { QtModal } = require("./a11y");
/* Local event calendar: CRUD, categories, colour tabs and recurrence. */
const { ItemView, Modal, Notice, Platform } = require("obsidian");
const { VIEW_TYPE_LOCAL_EVENTS } = require("./constants");
const { LOCAL_EVENT_CATEGORIES, addDaysKey, eventsInRange, eventsOnDate, monthCells, todayKey } = require("./local-events");
const { formatMonthYear, formatWeekdayDate, shortWeekdayLabels } = require("./date-format");
const { errorDetail, str } = require("./util");
const { makeKeyboardClickable, focusFingerprint, focusMatches } = require("./view-helpers");
const { t, tp } = require("./strings");

/** Display word for a stored repeat id ("none", "daily", "weekly", ...). */
function repeatLabel(value) {
  if (value === "daily") return t("local-events-view_0037");
  if (value === "weekly") return t("local-events-view_0038");
  if (value === "monthly") return t("local-events-view_0039");
  if (value === "yearly") return t("local-events-view_0040");
  return t("local-events-view_0036");
}

/** Display word for a stored category id, lowercased for the meta line. */
function categoryText(id) {
  const found = LOCAL_EVENT_CATEGORIES.find((item) => item.id === id);
  return found ? found.label.toLowerCase() : str(id);
}

function eventMeta(event) {
  const time = event.startTime ? `${event.startTime}${event.endTime ? `–${event.endTime}` : ""} · ` : "";
  const location = event.location ? ` · ${event.location}` : "";
  const repeat = event.repeat !== "none" ? t("local-events-view_0034", { repeat: repeatLabel(event.repeat).toLowerCase() }) : "";
  const until = event.repeatUntil ? t("local-events-view_0035", { until: event.repeatUntil }) : "";
  return `${time}${categoryText(event.category)}${location}${repeat}${until}`;
}

function dayLabel(key) {
  const date = new Date(`${key}T12:00:00`);
  if (isNaN(date.getTime())) return key;
  return formatWeekdayDate(date);
}

function startOfWeek(key, weekStartsOn) {
  const date = new Date(`${key}T12:00:00`);
  if (isNaN(date.getTime())) return key;
  const offset = weekStartsOn === "sunday" ? date.getDay() : (date.getDay() + 6) % 7;
  return addDaysKey(key, -offset);
}

class LocalEventModal extends QtModal {
  constructor(app, plugin, event) {
    super(app);
    this.plugin = plugin;
    this.event = event || null;
    this.result = null;
  }

  onOpen() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h2", { text: this.event ? t("local-events-view_0041") : t("local-events-view_0016") });
    const form = el.createDiv({ cls: "qt-local-event-form" });
    const field = (label, type, value, placeholder) => {
      const row = form.createDiv({ cls: "qt-study-field" });
      row.createEl("label", { text: label });
      const input = row.createEl("input", { cls: "qt-input", attr: { "aria-label": label } });
      input.type = type || "text";
      input.value = value || "";
      if (placeholder) input.placeholder = placeholder;
      return input;
    };
    const current = this.event || {};
    const title = field(t("local-events-view_0042"), "text", current.title, t("local-events-view_0043"));
    const date = field(t("local-events-view_0044"), "date", current.date || todayKey(new Date()));
    const start = field(t("local-events-view_0045"), "time", current.startTime);
    const end = field(t("local-events-view_0046"), "time", current.endTime);
    const location = field(t("local-events-view_0047"), "text", current.location, t("local-events-view_0048"));
    const categoryRow = form.createDiv({ cls: "qt-study-field" });
    categoryRow.createEl("label", { text: t("local-events-view_0001") });
    const category = categoryRow.createEl("select", { cls: "dropdown", attr: { "aria-label": t("local-events-view_0002") } });
    for (const item of LOCAL_EVENT_CATEGORIES) category.createEl("option", { value: item.id, text: item.label });
    category.value = current.category || this.plugin.settings.localEvents.defaultCategory || "study";
    const colorRow = form.createDiv({ cls: "qt-study-field" });
    colorRow.createEl("label", { text: t("local-events-view_0003") });
    const color = colorRow.createEl("input", { cls: "qt-input", attr: { "aria-label": t("local-events-view_0004") } });
    color.type = "color";
    color.value = current.color || "#4f9d69";
    const repeatRow = form.createDiv({ cls: "qt-study-field" });
    repeatRow.createEl("label", { text: t("local-events-view_0005") });
    const repeat = repeatRow.createEl("select", { cls: "dropdown", attr: { "aria-label": t("local-events-view_0006") } });
    for (const value of ["none", "daily", "weekly", "monthly", "yearly"]) {
      repeat.createEl("option", { value, text: repeatLabel(value) });
    }
    repeat.value = current.repeat || "none";
    const every = field(t("local-events-view_0049"), "number", String(current.repeatEvery || 1));
    every.min = "1";
    every.max = "365";
    const until = field(t("local-events-view_0050"), "date", current.repeatUntil);
    const notesRow = form.createDiv({ cls: "qt-study-field qt-study-field-wide" });
    notesRow.createEl("label", { text: t("local-events-view_0007") });
    const notes = notesRow.createEl("textarea", { cls: "qt-study-bulk", attr: { "aria-label": t("local-events-view_0008") } });
    notes.rows = 3;
    notes.value = current.notes || "";
    const actions = el.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("local-events-view_0009") }).addEventListener("click", () => this.close());
    actions.createEl("button", { text: t("local-events-view_0010"), cls: "mod-cta" }).addEventListener("click", async () => {
      const value = {
        id: current.id,
        title: title.value,
        date: date.value,
        startTime: start.value,
        endTime: end.value,
        location: location.value,
        category: category.value,
        color: color.value,
        repeat: repeat.value,
        repeatEvery: every.value,
        repeatUntil: until.value,
        notes: notes.value,
      };
      try {
        await this.plugin.saveLocalEvent(value);
        this.close();
      } catch (e) {
        new Notice(t("local-events-view_0031", { detail: errorDetail(e) }), 9000);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

class LocalEventsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.cursor = new Date();
    this.filter = "all";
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
    return VIEW_TYPE_LOCAL_EVENTS;
  }

  getDisplayText() {
    return t("local-events-view_0014");
  }

  getIcon() {
    return "calendar-plus";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.selected = todayKey(new Date());
    this.render();
  }

  async onClose() {}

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
    this.selectDay(addDaysKey(this.selected, delta));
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
    const root = el.createDiv({ cls: "qt-wrap qt-local-events qt-screen" });
    if (!this.plugin.localEventsEnabled()) {
      const card = root.createDiv({ cls: "qt-onboard-card" });
      card.createEl("h3", { text: t("local-events-view_0011") });
      card.createDiv({ cls: "qt-onboard-text", text: t("local-events-view_0012") });
      card.createEl("button", { text: t("local-events-view_0013"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
      return;
    }
    const settings = this.plugin.settings.localEvents;
    const head = root.createDiv({ cls: "qt-local-events-head qt-screen-head" });
    head.createEl("h2", { text: t("local-events-view_0014") });
    head.createDiv({ cls: "qt-hint", text: t("local-events-view_0015") });
    const mobile = this.isMobileAgenda();
    const actions = root.createDiv({ cls: `qt-row qt-local-events-actions${mobile ? " qt-day-agenda-actions" : " qt-toolbar"}` });
    actions.createEl("button", { text: t("local-events-view_0016"), cls: "mod-cta" }).addEventListener("click", () => this.openNew());
    if (mobile) {
      actions.createEl("button", { text: t("local-events-view_0017") }).addEventListener("click", () => this.goToday());
    } else {
      actions.createEl("button", { text: t("local-events-view_0018") }).addEventListener("click", () => this.shiftMonth(-1));
      actions.createEl("button", { text: t("local-events-view_0019") }).addEventListener("click", () => this.goToday());
      actions.createEl("button", { text: t("local-events-view_0020") }).addEventListener("click", () => this.shiftMonth(1));
    }

    const tabs = root.createDiv({ cls: "qt-local-events-tabs", attr: { role: "group", "aria-label": t("local-events-view_0021") } });
    for (const [id, label] of [["all", t("local-events-view_0054")], ...LOCAL_EVENT_CATEGORIES.map((item) => [item.id, item.label])]) {
      const button = tabs.createEl("button", { cls: "qt-local-events-tab", text: label });
      if (this.filter === id) button.addClass("is-active");
      button.setAttr("aria-pressed", this.filter === id ? "true" : "false");
      button.addEventListener("click", () => {
        this.filter = id;
        this.render();
      });
    }

    const events = (settings.events || []).filter((event) => this.filter === "all" || event.category === this.filter);
    if (mobile) {
      this.renderMobileAgenda(root, settings, events);
      return;
    }
    const first = new Date(this.cursor.getFullYear(), this.cursor.getMonth(), 1);
    const last = new Date(this.cursor.getFullYear(), this.cursor.getMonth() + 1, 0);
    const rows = eventsInRange(events, this.key(first), this.key(last));
    const byDay = new Map();
    for (const row of rows) {
      if (!byDay.has(row.key)) byDay.set(row.key, []);
      byDay.get(row.key).push(row.event);
    }

    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: formatMonthYear(new Date(this.cursor.getFullYear(), this.cursor.getMonth(), 1)) });
    const grid = card.createDiv({ cls: "qt-local-events-grid" });
    const weekStartsOn = settings.weekStartsOn === "sunday" ? "sunday" : "monday";
    const labels = shortWeekdayLabels(weekStartsOn);
    for (const label of labels) grid.createDiv({ cls: "qt-local-events-weekday", text: label });
    const cells = monthCells(this.cursor.getFullYear(), this.cursor.getMonth(), weekStartsOn, new Date());
    const keys = cells.map((cell) => cell.key);
    const tabKey = this.stripTabKey(keys);
    for (const [index, cell] of cells.entries()) {
      const day = grid.createDiv({ cls: "qt-local-events-cell" });
      if (!cell.inMonth) day.addClass("is-other-month");
      if (cell.isToday) day.addClass("is-today");
      if (cell.key === this.selected) day.addClass("is-selected");
      day.setAttr("data-date", cell.key);
      day.createDiv({ cls: "qt-local-events-day", text: String(cell.day) });
      const dayEvents = byDay.get(cell.key) || [];
      for (const event of dayEvents.slice(0, 3)) {
        const tab = day.createDiv({ cls: "qt-local-events-tab-item", text: event.title });
        if (tab.style) tab.style.backgroundColor = event.color;
        makeKeyboardClickable(
          tab,
          (ev) => {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            this.openEdit(event.id);
          },
          { label: event.title || t("local-events-view_0051") }
        );
      }
      makeKeyboardClickable(day, () => this.selectDay(cell.key, `day:${cell.key}`), { label: dayLabel(cell.key) });
      day.setAttr("tabindex", cell.key === tabKey ? "0" : "-1");
      day.addEventListener("keydown", (event) => this.onStripKey(event, keys, index, "day"));
      this.claimFocus(`day:${cell.key}`, day);
    }

    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: dayLabel(this.selected) });
    const selectedEvents = (byDay.get(this.selected) || []).slice();
    if (!selectedEvents.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: t("local-events-view_0022") });
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const event of selectedEvents) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      const title = main.createDiv({ cls: "qt-study-row-title", text: event.title });
      if (title.style) title.style.color = event.color;
      main.createDiv({ cls: "qt-study-row-meta", text: eventMeta(event) });
      if (event.notes) main.createDiv({ cls: "qt-study-row-meta", text: event.notes });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("local-events-view_0023") }).addEventListener("click", () => this.openEdit(event.id));
      buttons
        .createEl("button", { text: t("local-events-view_0024"), cls: "qt-danger", attr: { "aria-label": t("local-events-view_0032", { title: event.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: event.title, remove: () => this.plugin.deleteLocalEvent(event.id), onChange: () => this.render() });
        });
    }
  }

  renderMobileAgenda(root, settings, events) {
    root.addClass("qt-day-agenda-phone");
    const weekStart = startOfWeek(this.selected, settings.weekStartsOn);
    const weekEnd = addDaysKey(weekStart, 6);
    const counts = new Map();
    for (const row of eventsInRange(events, weekStart, weekEnd)) counts.set(row.key, (counts.get(row.key) || 0) + 1);
    const selectedEvents = eventsOnDate(events, this.selected);
    const agenda = root.createDiv({ cls: "qt-day-agenda qt-local-events-agenda" });
    const nav = agenda.createDiv({ cls: "qt-day-agenda-nav" });
    nav.createEl("button", { cls: "qt-day-agenda-step", text: t("local-events-view_0025") }).addEventListener("click", () => this.shiftDay(-1));
    const title = nav.createDiv({ cls: "qt-day-agenda-title" });
    title.createDiv({ cls: "qt-day-agenda-date", text: dayLabel(this.selected) });
    title.createDiv({
      cls: "qt-day-agenda-sub",
      text: selectedEvents.length ? tp("local-events-view_0052", selectedEvents.length) : t("local-events-view_0053"),
    });
    nav.createEl("button", { cls: "qt-day-agenda-step", text: t("local-events-view_0026") }).addEventListener("click", () => this.shiftDay(1));

    const labels = shortWeekdayLabels(settings.weekStartsOn);
    const week = agenda.createDiv({ cls: "qt-day-agenda-week" });
    for (let index = 0; index < 7; index++) {
      const key = addDaysKey(weekStart, index);
      const cell = week.createDiv({ cls: "qt-day-agenda-day" });
      if (key === todayKey(new Date())) cell.addClass("is-today");
      if (key === this.selected) cell.addClass("is-selected");
      cell.setAttr("aria-label", dayLabel(key));
      cell.createDiv({ cls: "qt-day-agenda-day-label", text: labels[index] });
      cell.createDiv({ cls: "qt-day-agenda-day-number", text: String(Number(key.slice(8))) });
      const total = counts.get(key) || 0;
      cell.createDiv({ cls: "qt-day-agenda-day-count", text: total ? String(total) : "·" });
      makeKeyboardClickable(cell, () => this.selectDay(key));
    }

    const listCard = agenda.createDiv({ cls: "qt-study-card qt-day-agenda-list" });
    if (!selectedEvents.length) listCard.addClass("is-empty");
    listCard.createEl("h3", { text: t("local-events-view_0027") });
    if (!selectedEvents.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: t("local-events-view_0028") });
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const event of selectedEvents) {
      const row = list.createDiv({ cls: "qt-study-row qt-day-agenda-row qt-day-agenda-event" });
      if (row.style) row.style.borderLeftColor = event.color;
      row.createDiv({
        cls: "qt-day-agenda-time",
        text: event.startTime ? `${event.startTime}${event.endTime ? `–${event.endTime}` : ""}` : t("local-events-view_0033"),
      });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      const eventTitle = main.createDiv({ cls: "qt-study-row-title", text: event.title });
      if (eventTitle.style) eventTitle.style.color = event.color;
      main.createDiv({ cls: "qt-study-row-meta", text: eventMeta(event) });
      if (event.notes) main.createDiv({ cls: "qt-study-row-meta", text: event.notes });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("local-events-view_0029") }).addEventListener("click", () => this.openEdit(event.id));
      buttons
        .createEl("button", { text: t("local-events-view_0030"), cls: "qt-danger", attr: { "aria-label": t("local-events-view_0032", { title: event.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: event.title, remove: () => this.plugin.deleteLocalEvent(event.id), onChange: () => this.render() });
        });
    }
  }

  key(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  openNew() {
    new LocalEventModal(this.plugin.app, this.plugin, null).open();
  }

  openEdit(id) {
    const event = (this.plugin.settings.localEvents.events || []).find((item) => item.id === id);
    if (event) new LocalEventModal(this.plugin.app, this.plugin, event).open();
  }

  shiftMonth(delta) {
    this.cursor = new Date(this.cursor.getFullYear(), this.cursor.getMonth() + delta, 1);
    this.render();
  }

  goToday() {
    const now = new Date();
    this.cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    this.selected = todayKey(now);
    this.render();
  }
}

module.exports = {
  LocalEventModal,
  LocalEventsView,
};
