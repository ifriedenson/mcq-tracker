"use strict";
const { QtModal } = require("./a11y");
/*
 * Calendar view, the `uni-schedule` embed and the "add schedule" dialog.
 *
 * The month card, day cells, timeline, event cards and note badges are adapted
 * from University Schedule and Calendar (MIT, Copyright (c) 2026 Cesemess),
 * https://github.com/Cesemess/obsidian-uni-calendar @ 35778e4. The markup and
 * class names follow that plugin so the calendar looks the same; see NOTICES.md.
 */
const { ItemView, Modal, Notice, Setting, setIcon } = require("obsidian");
const { focusFingerprint, focusMatches } = require("./view-helpers");
const { VIEW_TYPE_CALENDAR } = require("./constants");
const { addDays, errorDetail, str } = require("./util");
const { dateKey } = require("./calendar-ics");
const {
  classColor,
  classTypeLabel,
  dayFreeMinutes,
  dayHeading,
  eventsOnDay,
  examCountdown,
  formatDateValue,
  formatTime,
  freeSlots,
  gapLabel,
  monthLabel,
  timelineEntries,
  termWeekInfo,
  termWeekLabel,
  upcomingExams,
  parseClassDetails,
  weekdayLabels,
} = require("./calendar-model");
const { isAttachedToExam, recommendApResource, recommendStudyResource, resourceTitle } = require("./ap-exam-resources");
const { isAttachedToStudySlot } = require("./ap-resource-notes");
const calendarPlanner = require("./calendar-planner");
const timeBlocks = require("./time-blocks");
const calendarMerge = require("./calendar-merge");
const calendarWeek = require("./calendar-week");


function detailsOf(event) {
  if (!event.details) event.details = parseClassDetails(event.summary, event.description, event.location);
  return event.details;
}

/** Applies the user's maximum calendar width to the view or an embed. */
function applyCalendarWidth(el, settings) {
  if (!el || !el.style) return;
  const width = Math.max(0, Math.min(1600, Math.round(Number(settings && settings.calendarMaxWidth) || 0)));
  el.style.maxWidth = width ? `${width}px` : "";
  el.style.marginLeft = width ? "auto" : "";
  el.style.marginRight = width ? "auto" : "";
}

function classesCount(count) {
  if (!count) return "No classes";
  return count === 1 ? "1 class" : `${count} classes`;
}

const BREAK_ICONS = {
  coffee: "coffee",
  food: "utensils",
  pause: "pause",
  hourglass: "hourglass",
  walk: "footprints",
  book: "book-open",
  music: "music",
  sun: "sun",
  moon: "moon",
  spark: "zap",
  battery: "battery-charging",
  clock: "clock",
  leaf: "leaf",
  smile: "smile",
};

function renderBreakIcon(container, icon) {
  const span = container.createSpan({ cls: "uni-timeline-gap-icon" });
  setIcon(span, BREAK_ICONS[icon] || "coffee");
}

/** One free-period marker between two classes, in the configured style. */
function renderGapMarker(timeline, gap, settings, onStudy) {
  const gaps = settings.timelineGaps || {};
  const style = gaps.style || "pill";
  const icon = gaps.icon || "coffee";
  const label = gapLabel(gap.minutes);
  const timeRange = `${formatTime(settings, gap.start)} – ${formatTime(settings, gap.end)}`;

  const activate = (el, title) => {
    el.setAttr("title", title);
    if (!onStudy) return;
    el.setAttr("role", "button");
    el.setAttr("tabindex", "0");
    el.setAttr("aria-label", `Study during the free period, ${timeRange}`);
    el.addEventListener("click", () => onStudy(gap));
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      onStudy(gap);
    });
  };

  if (style === "card") {
    const item = timeline.createDiv({ cls: "uni-timeline-item uni-timeline-break-item" });
    activate(item, `Free period: ${timeRange}. Click to study.`);
    const node = item.createDiv({ cls: "uni-timeline-node uni-timeline-break-node" });
    renderBreakIcon(node, icon);
    const card = item.createDiv({ cls: "uni-event-card uni-break-event-card" });
    const header = card.createDiv({ cls: "uni-event-header" });
    header.createSpan({ cls: "uni-event-time", text: timeRange });
    header.createSpan({ cls: "uni-break-card-duration-badge", text: label });
    const titleRow = card.createDiv({ cls: "uni-event-title-row uni-break-event-title-row" });
    titleRow.createSpan({ cls: "uni-event-title uni-break-event-title", text: "Free period / Break" });
    return;
  }

  if (style === "line") {
    const item = timeline.createDiv({ cls: "uni-timeline-item uni-timeline-break-line-item" });
    activate(item, `Free period: ${timeRange}. Click to study.`);
    const node = item.createDiv({ cls: "uni-timeline-node uni-timeline-break-line-node" });
    renderBreakIcon(node, icon);
    const labelRow = item.createDiv({ cls: "uni-timeline-break-line-label" });
    labelRow.createSpan({ cls: "uni-timeline-break-line-text", text: label });
    return;
  }

  const gapRow = timeline.createDiv({ cls: `uni-timeline-gap style-${style === "text" ? "text" : "pill"}` });
  activate(gapRow, `Free period: ${timeRange}. Click to study.`);
  const pill = gapRow.createSpan({ cls: "uni-timeline-gap-pill" });
  renderBreakIcon(pill, icon);
  pill.createSpan({ text: ` ${label}` });
}

/**
 * The original calendar shows only the weeks the month needs, not a fixed six.
 * This mirrors its leading/trailing day maths while leaving `monthGrid` alone.
 */
function compactMonthCells(year, month, firstDayOfWeek, now) {
  const first = new Date(year, month, 1);
  const start = firstDayOfWeek === "sunday" ? first.getDay() : (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();
  const todayKey = dateKey(now || new Date());
  const cells = [];
  const push = (date, inMonth) => {
    const key = dateKey(date);
    cells.push({ key, day: date.getDate(), inMonth, isToday: key === todayKey });
  };
  for (let i = start; i > 0; i--) push(new Date(year, month - 1, daysInPrev - i + 1), false);
  for (let day = 1; day <= daysInMonth; day++) push(new Date(year, month, day), true);
  const remaining = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
  for (let day = 1; day <= remaining; day++) push(new Date(year, month + 1, day), false);
  return cells;
}

function noteExists(plugin, event, key) {
  try {
    return !!plugin.findCalendarNote(event, key);
  } catch (e) {
    return false;
  }
}

/** Free periods with the subject of the next class, used by the study-slot chooser. */
function studySlotsFor(events) {
  const timed = (events || [])
    .filter((ev) => !ev.allDay && ev.dtstart && ev.dtend)
    .sort((a, b) => a.dtstart - b.dtstart);
  return freeSlots(events).map((slot) => ({
    start: slot.start,
    end: slot.end,
    minutes: slot.minutes,
    subject: (timed.find((ev) => ev.dtstart >= slot.end) || {}).summary || "",
  }));
}

/** One event card, with the original plugin's header, meta line and note badge. */
function renderEventCard(plugin, timeline, event, key, options) {
  const opts = options || {};
  const settings = plugin.calendarSettings();
  const details = detailsOf(event);
  const color = classColor(settings, details, event.summary);

  const item = timeline.createDiv({ cls: "uni-timeline-item" });
  const node = item.createDiv({ cls: "uni-timeline-node" });
  node.style.backgroundColor = color;

  const card = item.createDiv({ cls: "uni-event-card" });
  card.style.setProperty("--event-color", color);
  if (event.termReadingWeek) card.addClass("is-reading-week");
  card.setAttr("role", "button");
  card.setAttr("tabindex", "0");

  const now = new Date();
  const ongoing =
    key === dateKey(now) && !event.allDay && event.dtstart && event.dtend && now >= event.dtstart && now < event.dtend;
  if (ongoing) card.addClass("is-ongoing");

  const header = card.createDiv({ cls: "uni-event-header" });
  const time = event.allDay
    ? "All day"
    : event.dtend
      ? `${formatTime(settings, event.dtstart)} – ${formatTime(settings, event.dtend)}`
      : formatTime(settings, event.dtstart);
  header.createDiv({ cls: "uni-event-time", text: time });

  if (ongoing) {
    const countdown = header.createDiv({ cls: "uni-event-countdown" });
    setIcon(countdown, "clock");
    const text = countdown.createSpan({ text: `${Math.max(1, Math.round((event.dtend - now) / 60000))} min left` });
    if (opts.liveNodes) opts.liveNodes.push({ node: text, event });
  }

  if (event.termReadingWeek) {
    const readingLabel = str(event.termReadingLabel).trim();
    header.createDiv({
      cls: "uni-event-term-badge",
      text: readingLabel && readingLabel.toLowerCase() !== "reading week" ? `Reading week · ${readingLabel}` : "Reading week",
    });
  }
  header.createDiv({ cls: "uni-event-type-badge", text: classTypeLabel(settings, details.category) });
  card.createDiv({ cls: "uni-event-title", text: str(event.summary) || "Class" });

  const meta = card.createDiv({ cls: "uni-event-meta" });
  if (details.room) {
    const room = meta.createSpan({ cls: "uni-event-meta-item" });
    setIcon(room, "map-pin");
    room.createSpan({ text: details.room });
  }
  if (details.lecturer) {
    const lecturer = meta.createSpan({ cls: "uni-event-meta-item" });
    setIcon(lecturer, "user");
    lecturer.createSpan({ text: details.lecturer });
  }

  const status = card.createDiv({ cls: "uni-note-status" });
  const left = status.createDiv({ cls: "uni-note-status-left" });
  status.createDiv({ cls: "uni-note-status-right" });

  const foreign = !!event.sourcePath;
  const exists = foreign || noteExists(plugin, event, key);
  const badge = left.createDiv({ cls: `uni-note-status-badge is-clickable ${exists ? "has-note" : "missing-note"}` });
  badge.setAttr("title", foreign ? "Open event note" : exists ? "Open note" : "Click to create note");
  setIcon(badge, exists ? "file-text" : "plus");
  badge.createSpan({ text: foreign ? "Event note" : exists ? "Note exists" : "Missing note" });

  if (!foreign && !details.isExam && plugin.logCalendarLecture) {
    const attend = left.createEl("button", { text: "Attended", cls: "qt-link" });
    attend.addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.logCalendarLecture(event, key, true);
    });
    const absent = left.createEl("button", { text: "Absent", cls: "qt-link" });
    absent.addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.logCalendarLecture(event, key, false);
    });
  }
  if (!foreign && details.isExam && plugin.setExamOverride) {
    left.createEl("button", { text: "Not an exam", cls: "qt-link" }).addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.setExamOverride(event, false);
    });
  }

  const label = str(event.summary) || "this class";
  card.setAttr("aria-label", `${foreign ? "Open event note for" : exists ? "Open note for" : "Create note for"} ${label}${event.termReadingWeek ? ", reading week class" : ""}`);

  const open = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (e && e.preventDefault) e.preventDefault();
    plugin
      .openClassNote(event, key)
      .then(() => plugin.refreshCalendarViews())
      .catch((err) => new Notice(`Could not open the class note: ${errorDetail(err)}. Check the note still exists in this vault, then try again.`, 9000));
  };
  const onKey = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    open(e);
  };
  badge.addEventListener("click", open);
  card.addEventListener("click", open);
  card.addEventListener("keydown", (e) => {
    if (e.target && e.target !== card) return;
    onKey(e);
  });
  return card;
}

/** The Kairos layer inside the calendar day: planned blocks and free slots. */
function renderDayPlanner(plugin, section, key, plan) {
  if (!plan) return null;
  const card = section.createDiv({ cls: "uni-planner-card" });
  const header = card.createDiv({ cls: "uni-planner-header" });
  header.createDiv({ cls: "uni-planner-title", text: "Study plan" });
  header.createDiv({ cls: "uni-planner-summary", text: calendarPlanner.planSummaryLine(plan.summary) });
  card.createDiv({
    cls: "uni-planner-hint",
    text: `Planning window ${plan.windowStart}–${plan.windowEnd}. Classes stay read-only; blocks belong to Time blocks and are never written to the calendar.`,
  });

  if (plan.blocks.length) {
    const list = card.createDiv({ cls: "uni-planner-list" });
    for (const block of plan.blocks) {
      const row = list.createDiv({ cls: `uni-planner-block${block.overlap ? " is-overlap" : ""}` });
      row.createSpan({ cls: "uni-planner-time", text: `${block.start}–${block.end}` });
      row.createSpan({ cls: "uni-planner-block-title", text: block.title });
      const meta = [block.course, timeBlocks.durationLabel(block.minutes), block.overlap ? "overlaps a class" : ""].filter(Boolean).join(" · ");
      if (meta) row.createSpan({ cls: "uni-planner-meta", text: meta });
      const remove = row.createEl("button", { cls: "qt-link", text: "Remove", attr: { "aria-label": `Remove planned block ${block.title}` } });
      remove.addEventListener("click", async (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        await plugin.deleteWithUndo({ label: block.title, remove: () => plugin.removeTimeBlock(block.id), onChange: () => plugin.refreshCalendarViews() });
      });
    }
  } else {
    card.createDiv({ cls: "uni-planner-empty", text: "No blocks planned for this day yet." });
  }

  const slots = card.createDiv({ cls: "uni-planner-slots" });
  slots.createDiv({ cls: "uni-planner-slots-title", text: "Free slots" });
  if (plan.slots.length) {
    for (const slot of plan.slots) {
      const chip = slots.createEl("button", { cls: "uni-planner-slot" });
      chip.setAttr("title", `Plan a study block for ${slot.start}–${slot.end}`);
      chip.createSpan({ text: `${slot.start}–${slot.end}` });
      chip.createSpan({
        cls: "uni-planner-slot-meta",
        text: `${timeBlocks.durationLabel(slot.minutes)}${slot.subject ? " · before " + slot.subject : ""}`,
      });
      chip.addEventListener("click", async () => {
        const result = await plugin.planBlockFromCalendarSlot(key, slot);
        if (!result.ok) {
          new Notice(result.message);
          return;
        }
        plugin.refreshCalendarViews();
      });
    }
  } else {
    slots.createDiv({ cls: "uni-planner-empty", text: "No free slot of 30 minutes or more is left in the planning window." });
  }

  const classes = plan.classes.filter((row) => !row.allDay);
  if (classes.length) {
    const after = card.createDiv({ cls: "uni-planner-slots" });
    after.createDiv({ cls: "uni-planner-slots-title", text: "After a class" });
    for (const item of classes) {
      const chip = after.createEl("button", { cls: "uni-planner-slot" });
      chip.setAttr("title", `Plan a review block after ${item.title}`);
      chip.createSpan({ text: `${item.end} · ${item.title}` });
      chip.createSpan({ cls: "uni-planner-slot-meta", text: "Plan a review block" });
      chip.addEventListener("click", async () => {
        const result = await plugin.planBlockAfterClass(key, item);
        if (!result.ok) {
          new Notice(result.message);
          return;
        }
        plugin.refreshCalendarViews();
      });
    }
  }

  const actions = card.createDiv({ cls: "uni-planner-actions" });
  actions.createEl("button", { text: "Open Time blocks" }).addEventListener("click", () => plugin.activateStudyWorkspace("timeBlocks"));
  return card;
}

/** The original `renderScheduleTimeline`: section header, empty state, timeline. */
function renderDaySection(plugin, container, key, options) {
  const opts = options || {};
  const settings = plugin.calendarSettings();
  const events = eventsOnDay(opts.events || plugin.calendarEvents(opts.now), key);
  const term = termWeekInfo(settings, key);
  const termLabel = termWeekLabel(term);
  const section = container.createDiv({ cls: "uni-schedule-section" });
  const header = section.createDiv({ cls: "uni-schedule-header" });
  if (opts.title !== false) {
    const title = header.createDiv({ cls: "uni-schedule-date-title" });
    title.createSpan({ text: dayHeading(key) });
    if (termLabel) title.createSpan({ cls: `uni-term-badge${term && !term.inTerm ? " is-out-of-term" : ""}`, text: termLabel });
  }
  const badges = header.createDiv({ cls: "uni-schedule-badges" });
  if (opts.title === false && termLabel) badges.createDiv({ cls: "uni-term-badge", text: termLabel });
  badges.createDiv({ cls: "uni-schedule-badge-count", text: classesCount(events.length) });
  const freeMinutes = dayFreeMinutes(events);
  const slots = studySlotsFor(events);
  if (freeMinutes > 0) {
    const free = badges.createEl("button", { cls: "uni-schedule-badge-free", text: `${gapLabel(freeMinutes)} free` });
    free.setAttr("type", "button");
    free.setAttr("title", "Free time between the first and last class. Click to study.");
    free.addEventListener("click", () => plugin.openStudySlot(slots));
  }

  const planner = opts.plans === false || !plugin.timeBlocksEnabled ? null : plugin.calendarPlannerDay(key, events);
  if (!events.length) {
    const empty = section.createDiv({ cls: "uni-empty-schedule" });
    empty.createDiv({ cls: "uni-empty-schedule-icon", text: "🎓", attr: { "aria-hidden": "true" } });
    empty.createDiv({
      cls: "uni-empty-schedule-title uni-empty-schedule-text",
      text: opts.emptyTitle || (term && term.readingWeek ? term.readingLabel || "Reading week" : "No classes scheduled for this day."),
    });
    empty.createDiv({
      cls: "uni-empty-schedule-subtext",
      text: term && term.readingWeek ? "No classes this week. Use the break to review." : "Enjoy your free time or review your notes!",
    });
    if (planner) renderDayPlanner(plugin, section, key, planner);
    return section;
  }

  const timeline = section.createDiv({ cls: "uni-timeline" });
  for (const entry of timelineEntries(events, settings)) {
    if (entry.kind === "gap") {
      renderGapMarker(timeline, entry, settings, (gap) =>
        plugin.openStudySlot([
          { start: gap.start, end: gap.end, minutes: gap.minutes, subject: (gap.nextEvent && gap.nextEvent.summary) || "" },
        ])
      );
    } else {
      renderEventCard(plugin, timeline, entry.event, key, { liveNodes: opts.liveNodes });
    }
  }
  if (planner) renderDayPlanner(plugin, section, key, planner);
  return section;
}

/** The non-class rows for one day: local events, review due, dated tasks.
 * Task rows jump to the task list and review rows to the due queue (the page
 * links where you would go next); other layers have no single target and
 * stay static text, never a dead link. */
function renderMergedRows(container, rows, options) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return null;
  const opts = options || {};
  const card = container.createDiv({ cls: "uni-merged-card" });
  card.createDiv({ cls: "uni-merged-title", text: opts.title || "Also today" });
  const body = card.createDiv({ cls: "uni-merged-list" });
  for (const row of list) {
    const jump = row.layer === "tasks" ? opts.onOpenTasks : row.layer === "review" ? opts.onOpenReview : null;
    const line = jump
      ? body.createEl("button", {
          cls: `uni-merged-row is-${row.layer} is-link`,
          attr: { "aria-label": `${row.title}: open ${row.layer === "tasks" ? "the task list" : "the due queue"}` },
        })
      : body.createDiv({ cls: `uni-merged-row is-${row.layer}` });
    if (jump) line.addEventListener("click", jump);
    const dot = line.createDiv({ cls: "uni-merged-dot" });
    if (row.color) dot.style.backgroundColor = row.color;
    line.createSpan({ cls: "uni-merged-row-title", text: row.title });
    if (row.time) line.createSpan({ cls: "uni-merged-row-time", text: row.time });
    if (row.meta) line.createSpan({ cls: "uni-merged-row-meta", text: row.meta });
  }
  return card;
}

/** Layer chips: which stores the one calendar draws. */
function renderLayerChips(plugin, container, layers) {
  const bar = container.createDiv({ cls: "uni-layer-bar" });
  bar.setAttr("role", "group");
  bar.setAttr("aria-label", "Calendar layers");
  for (const layer of calendarMerge.LAYERS) {
    const on = layers[layer.id] !== false;
    const chip = bar.createEl("button", { cls: `uni-layer-chip${on ? " is-active" : ""}`, text: layer.label });
    chip.setAttr("type", "button");
    chip.setAttr("aria-pressed", on ? "true" : "false");
    chip.setAttr("title", `${on ? "Hide" : "Show"} ${layer.aria}`);
    chip.addEventListener("click", async () => {
      const current = calendarMerge.normalizeLayers(plugin.settings.calendar && plugin.settings.calendar.layers);
      current[layer.id] = !on;
      plugin.settings.calendar = Object.assign({}, plugin.settings.calendar, { layers: current });
      await plugin.save();
      plugin.refreshCalendarViews();
    });
  }
  return bar;
}

function renderEmptyState(container, title, description, buttonText, onClick) {
  const empty = container.createDiv({ cls: "uni-empty-schedule" });
  setIcon(empty.createDiv({ cls: "uni-empty-schedule-icon", attr: { "aria-hidden": "true" } }), "calendar");
  empty.createDiv({ cls: "uni-empty-schedule-title", text: title });
  empty.createDiv({ cls: "uni-empty-schedule-desc", text: description });
  if (buttonText && onClick) {
    const button = empty.createEl("button", { cls: "uni-keyword-btn uni-action-btn uni-empty-add-btn", text: buttonText });
    button.addEventListener("click", onClick);
  }
}

/** Reads `date: today|tomorrow|YYYY-MM-DD` from a `uni-schedule` block. */
function parseScheduleBlock(source, now) {
  const at = now || new Date();
  let key = dateKey(at);
  for (const line of str(source).split(/\r?\n/)) {
    const m = /^\s*date\s*:\s*(\S+)/i.exec(line);
    if (!m) continue;
    const value = m[1].toLowerCase();
    if (value === "today" || value === "dzisiaj") key = dateKey(at);
    else if (value === "tomorrow" || value === "jutro") key = dateKey(addDays(at, 1));
    else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) key = value;
  }
  return { dateKey: key };
}

/* ------------------------------------------------------------------- view */

class CalendarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.cursor = new Date();
    this.mode = "month"; // month | day | upcoming
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
    this.selectedKey = dateKey(new Date());
    this.liveNodes = [];
    this.liveSignature = "";
    this.range = null;
    this._focusKey = "";
    this.focusClaimed = false;
  }

  getViewType() {
    return VIEW_TYPE_CALENDAR;
  }
  getDisplayText() {
    return "Schedule & Calendar";
  }
  getIcon() {
    return "graduation-cap";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    // Re-read only when a schedule file itself changes, not on every note edit.
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (!file || !/\.ics$/i.test(file.path || "")) return;
        this.plugin.refreshCalendarFileSources().then(() => this.render());
      })
    );
    // Keep a running class countdown honest without rebuilding the whole view.
    this.registerInterval(activeWindow.setInterval(() => this.refreshLive(), 30000));
    this.render();
  }

  async onClose() {}

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const print = this.focusPrint;
    this.focusPrint = "";
    this.focusClaimed = false;
    this.paint();
    // An explicit key wins over the fingerprint: the cell it names is the one
    // the reader moved to, and refocusing the remembered node would undo it.
    if (!this.focusClaimed) this.restoreFocus(print);
    this.focusKey = "";
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    this.focusClaimed = true;
    if (el && typeof el.focus === "function") el.focus();
  }

  /**
   * The control that had focus, remembered as a fingerprint so a repaint can
   * hand the keyboard back to it. Day cells already restore focus by key;
   * this covers the mode buttons, layer chips, navigation and settings.
   */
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

  paint() {
    const el = this.contentEl;
    const top = el.scrollTop || 0;
    this.liveNodes = [];
    el.empty();
    el.addClass("uni-calendar-container");
    applyCalendarWidth(el, this.plugin.calendarSettings());

    if (!this.plugin.calendarEnabled()) {
      renderEmptyState(
        el,
        "Calendar is off",
        "Turn on the calendar module in Settings, Calendar, to import a class schedule.",
        "Open settings",
        () => this.plugin.openSettings()
      );
      el.scrollTop = top;
      return;
    }

    // The cache window follows the month being viewed, not just today. Upcoming is
    // always relative to today and therefore uses the current window, and the
    // week grid reads the week that holds the selected day.
    const weekStart = this.mode === "week" ? calendarWeek.weekStartKey(this.selectedKey, this.plugin.calendarSettings().firstDayOfWeek) : "";
    const range = this.mode === "upcoming" ? new Date() : this.mode === "week" ? new Date(`${weekStart}T12:00:00`) : this.cursor;
    this.range = range;
    const allEvents = this.plugin.calendarEvents(range);
    const layers = calendarMerge.enabledLayers(this.plugin, this.plugin.calendarSettings().layers);
    const events = layers.classes ? allEvents : [];
    const days = this.mode === "upcoming" ? 14 : this.mode === "day" ? 1 : this.mode === "week" ? 7 : 49;
    const monthFirst = new Date(this.cursor.getFullYear(), this.cursor.getMonth(), 1);
    const startKey =
      this.mode === "upcoming"
        ? dateKey(new Date())
        : this.mode === "day"
          ? this.selectedKey
          : this.mode === "week"
            ? weekStart
            : dateKey(addDays(monthFirst, -7));
    const endKey = dateKey(addDays(new Date(`${startKey}T12:00:00`), days - 1));
    const merged = calendarMerge.collect(this.plugin, { events: allEvents, startKey, endKey, layers });
    this.merged = merged;
    // The old empty state promised classes only, but this one calendar draws
    // five layers. It stands in only when a month has no .ics source and
    // nothing from any other layer either; week and day always draw their grid
    // so the week-timetable command opens a timetable even in an empty vault.
    if (this.mode === "month" && merged.byDay.size === 0 && !this.plugin.calendarSources().some((source) => !source.hidden)) {
      const card = el.createDiv({ cls: "uni-month-card" });
      this.renderMonthHeader(card, monthLabel(this.cursor.getFullYear(), this.cursor.getMonth()), "month");
      renderEmptyState(
        el,
        "No university schedule added yet",
        "Add an .ics file to your vault, or a public calendar feed, to see your classes and exams here.",
        "Add a schedule",
        () => this.plugin.openCalendarImport()
      );
      el.scrollTop = top;
      return;
    }
    this.renderModes(el);
    renderLayerChips(this.plugin, el, layers);
    if (this.mode === "month") {
      this.renderMonthCard(el, events, merged);
      renderDaySection(this.plugin, el, this.selectedKey, { title: true, events, now: range, liveNodes: this.liveNodes, plans: layers.planned });
      renderMergedRows(el, merged.extras(this.selectedKey), {
        title: "Also today",
        onOpenTasks: () => this.plugin.activateTaskList(),
        onOpenReview: () => this.plugin.openDueQueue(),
      });
      // Exams are always "from today", even while browsing another month.
      this.renderExamPanel(el, this.plugin.calendarEvents());
    } else if (this.mode === "day") {
      const card = el.createDiv({ cls: "uni-month-card" });
      this.renderMonthHeader(card, dayHeading(this.selectedKey), "day");
      renderDaySection(this.plugin, el, this.selectedKey, { title: false, events, now: range, liveNodes: this.liveNodes, plans: layers.planned });
      renderMergedRows(el, merged.extras(this.selectedKey), {
        title: "Also today",
        onOpenTasks: () => this.plugin.activateTaskList(),
        onOpenReview: () => this.plugin.openDueQueue(),
      });
      this.renderExamPanel(el, this.plugin.calendarEvents());
    } else if (this.mode === "week") {
      this.renderWeekCard(el, events, merged);
      this.renderExamPanel(el, this.plugin.calendarEvents());
    } else {
      const card = el.createDiv({ cls: "uni-month-card" });
      this.renderMonthHeader(card, "Upcoming", "upcoming");
      this.renderUpcoming(el, events, merged);
      this.renderExamPanel(el, this.plugin.calendarEvents());
    }
    this.liveSignature = this.ongoingSignature(events);
    if (this._focusKey) {
      const key = this._focusKey;
      this._focusKey = "";
      this.focusDay(key);
      this.focusClaimed = true;
    }
    el.scrollTop = top;
  }

  renderModes(container) {
    const modes = container.createDiv({ cls: "uni-calendar-modes" });
    for (const [id, label] of [["month", "Month"], ["week", "Week"], ["day", "Day"], ["upcoming", "Upcoming"]]) {
      const button = modes.createEl("button", { cls: "uni-filter-btn", text: label });
      if (this.mode === id) button.addClass("is-active");
      button.addEventListener("click", () => {
        this.mode = id;
        this.render();
      });
    }
  }

  renderMonthCard(container, events, merged) {
    const settings = this.plugin.calendarSettings();
    const card = container.createDiv({ cls: "uni-month-card" });
    this.renderMonthHeader(card, monthLabel(this.cursor.getFullYear(), this.cursor.getMonth()), "month");

    const grid = card.createDiv({ cls: "uni-days-grid" });
    grid.setAttr("role", "grid");
    grid.setAttr("aria-label", monthLabel(this.cursor.getFullYear(), this.cursor.getMonth()));
    // The weekday names are the grid's column headers, and each week is a row.
    // Both are `display: contents` in the stylesheet, so the 7-column grid looks
    // exactly the same while the table structure a grid needs really exists.
    const weekdays = grid.createDiv({ cls: "uni-weekdays-row" });
    weekdays.setAttr("role", "row");
    for (const label of weekdayLabels(settings.firstDayOfWeek)) {
      const head = weekdays.createDiv({ text: str(label).slice(0, 2) });
      head.setAttr("role", "columnheader");
      head.setAttr("aria-label", str(label));
    }

    const cells = compactMonthCells(this.cursor.getFullYear(), this.cursor.getMonth(), settings.firstDayOfWeek);
    // One cell is in the tab order: the selected day, or the first day drawn when
    // the month being browsed does not contain it. The arrows move from there.
    const tabKey = cells.some((cell) => cell.key === this.selectedKey) ? this.selectedKey : (cells.find((cell) => cell.inMonth) || cells[0]).key;
    let week = null;
    for (const [index, cell] of cells.entries()) {
      if (index % 7 === 0) {
        week = grid.createDiv({ cls: "uni-week" });
        week.setAttr("role", "row");
      }
      const day = week.createDiv({ cls: "uni-day-cell" });
      const term = termWeekInfo(settings, cell.key);
      if (!cell.inMonth) day.addClass("is-other-month");
      if (cell.isToday) day.addClass("is-today");
      if (cell.key === this.selectedKey) day.addClass("is-selected");
      if (term && term.readingWeek) day.addClass("is-reading-week");
      day.setAttr("data-date", cell.key);
      day.setAttr("role", "gridcell");
      day.setAttr("tabindex", cell.key === tabKey ? "0" : "-1");
      day.setAttr("aria-selected", cell.key === this.selectedKey ? "true" : "false");
      day.createSpan({ text: String(cell.day) });
      if (term && term.inTerm && index % 7 === 0) {
        const week = day.createSpan({ cls: "uni-day-week", text: `W${term.week}` });
        week.setAttr("aria-hidden", "true");
      }
      if (term) day.setAttr("title", termWeekLabel(term));

      const dayEvents = eventsOnDay(events, cell.key);
      const termText = term ? `, ${termWeekLabel(term)}` : "";
      day.setAttr("aria-label", `${dayHeading(cell.key)}${termText}${dayEvents.length ? `, ${classesCount(dayEvents.length)}` : ""}`);
      const layerCounts = calendarMerge.countsForDay(merged, cell.key);
      if (dayEvents.length || layerCounts.planned || layerCounts.events || layerCounts.review || layerCounts.tasks) {
        // The dots are colour only; the cell's own label names the counts, so
        // they are decoration for a screen reader.
        const dots = day.createDiv({ cls: "uni-event-dots-container", attr: { "aria-hidden": "true" } });
        for (const event of dayEvents.slice(0, 3)) {
          const dot = dots.createDiv({ cls: "uni-event-dot" });
          dot.style.backgroundColor = classColor(settings, detailsOf(event), event.summary);
        }
        for (const layer of ["planned", "events", "review", "tasks"]) {
          if (!layerCounts[layer]) continue;
          const dot = dots.createDiv({ cls: `uni-event-dot is-layer-${layer}` });
          dot.setAttr("title", `${layerCounts[layer]} ${layer}`);
        }
        const extra = layerCounts.planned + layerCounts.events + layerCounts.review + layerCounts.tasks;
        if (extra) day.setAttr("aria-label", `${dayHeading(cell.key)}${termText}${dayEvents.length ? `, ${classesCount(dayEvents.length)}` : ""}, ${extra} more`);
      }

      day.addEventListener("click", () => this.selectDay(cell));
      day.addEventListener("keydown", (e) => this.onDayKey(e, cell));
    }
  }

  /** Arrow keys move the selected day; Enter/Space opens that day's schedule. */
  onDayKey(event, cell) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.selectDay(cell, true);
      return;
    }
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const target = new Date(`${cell.key}T12:00:00`);
    if (Number.isNaN(target.getTime())) return;
    target.setDate(target.getDate() + delta);
    const key = dateKey(target);
    this.selectDay(
      { key, inMonth: target.getFullYear() === this.cursor.getFullYear() && target.getMonth() === this.cursor.getMonth() },
      true
    );
  }

  focusDay(key) {
    const node = this.contentEl.querySelector && this.contentEl.querySelector(`[data-date="${key}"]`);
    if (node && node.focus) node.focus();
  }

  /** Re-render only when a class starts or ends; otherwise just update the countdown text. */
  refreshLive() {
    if (this.mode === "week") {
      if (!this._weekNow) return;
      const current = new Date();
      if (dateKey(current) !== this._weekNow.key) {
        this.render();
        return;
      }
      const { dayStart, hourHeight, node } = this._weekNow;
      const minutes = current.getHours() * 60 + current.getMinutes();
      const top = ((minutes - dayStart * 60) / 60) * hourHeight;
      if (node && node.style) node.style.top = `${Math.max(0, top)}px`;
      return;
    }
    if (this.selectedKey !== dateKey(new Date())) return;
    const now = new Date();
    const events = this.plugin.calendarEvents(this.range || this.cursor);
    if (this.ongoingSignature(events) !== this.liveSignature) {
      this.render();
      return;
    }
    for (const live of this.liveNodes) {
      if (!live.node || !live.event || !live.event.dtend) continue;
      live.node.setText(`${Math.max(1, Math.round((live.event.dtend - now) / 60000))} min left`);
    }
  }

  ongoingSignature(events) {
    const now = new Date();
    return (events || [])
      .filter((ev) => ev.dateKey === this.selectedKey && !ev.allDay && ev.dtstart && ev.dtend && now >= ev.dtstart && now < ev.dtend)
      .map((ev) => `${ev.uid || ev.summary}|${ev.dtstart.getTime()}`)
      .join("|");
  }

  /** Restored from the pre-UI-port view: the next exams and their countdowns. */
  renderExamPanel(container, events) {
    const exams = upcomingExams(events, new Date(), 5);
    if (!exams.length) return;
    const settings = this.plugin.calendarSettings();
    const panel = container.createDiv({ cls: "uni-exam-panel" });
    panel.createDiv({ cls: "uni-exam-panel-title", text: "Upcoming exams" });
    for (const exam of exams) {
      const item = panel.createDiv({ cls: "uni-exam-item" });
      const row = item.createEl("button", { cls: "uni-exam-row" });
      const name = str(exam.summary) || "Exam";
      row.setAttr("aria-label", `Open note for ${name}`);
      row.createDiv({ cls: "uni-exam-name", text: name });
      row.createDiv({
        cls: "uni-exam-when",
        text: `${formatDateValue(settings.dateFormat, exam.dateKey)} · ${examCountdown(exam, new Date())}`,
      });
      row.addEventListener("click", () => {
        this.plugin
          .openClassNote(exam, exam.dateKey)
          .then(() => this.plugin.refreshCalendarViews())
          .catch((err) => new Notice(`Could not open the class note: ${errorDetail(err)}. Check the note still exists in this vault, then try again.`, 9000));
      });
      const resource = this.attachedResource(exam);
      if (!resource) continue;
      const resourceRow = item.createDiv({ cls: "uni-exam-resource" });
      resourceRow.createSpan({ cls: "uni-exam-resource-name", text: `Attached: ${resourceTitle(resource)}` });
      const open = resourceRow.createEl("button", { cls: "uni-exam-resource-open", text: "Open" });
      open.setAttr("aria-label", `Open the resource attached to ${name}`);
      open.addEventListener("click", () => this.openResource(resource));
      const add = resourceRow.createEl("button", { cls: "uni-exam-resource-open", text: "Add to note" });
      add.setAttr("aria-label", `Add the attached resource to the class note for ${name}`);
      add.addEventListener("click", () =>
        this.plugin
          .addApResourceToClassNote(exam, exam.dateKey, resource)
          .catch((err) => new Notice(`Could not add the resource to the class note: ${errorDetail(err)}. Check the resource is still attached, then try again.`, 9000)),
      );
    }
  }

  /** Only an explicitly bound resource appears beside its exam; generic matches stay on Today. */
  attachedResource(exam) {
    const p = this.plugin;
    if (!p.referenceEnabled || !p.referenceEnabled() || !p.getApResourceNotes) return null;
    const picked = recommendApResource(exam, p.getApResourceNotes());
    return picked && isAttachedToExam(picked, exam) ? picked : null;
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

  renderMonthHeader(card, title, mode) {
    const header = card.createDiv({ cls: "uni-month-header" });
    header.createDiv({ cls: "uni-month-title", text: title });
    const controls = header.createDiv({ cls: "uni-header-controls" });

    if (mode === "month") {
      this.headerButton(controls, "chevron-left", "Previous month", () => this.shiftMonth(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", "Next month", () => this.shiftMonth(1));
    } else if (mode === "day") {
      this.headerButton(controls, "chevron-left", "Previous day", () => this.shiftDay(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", "Next day", () => this.shiftDay(1));
    } else if (mode === "week") {
      this.headerButton(controls, "chevron-left", "Previous week", () => this.shiftWeek(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", "Next week", () => this.shiftWeek(1));
      this.headerButton(controls, "image-down", "Export the week as a PNG image", () => this.plugin.exportWeekImage(), "uni-export-btn");
    } else {
      this.todayButton(controls);
    }

    this.breakButton(controls);
    this.headerButton(controls, "refresh-cw", "Refresh schedule", (button) => this.sync(button), "uni-sync-btn");
    this.headerButton(controls, "settings", "Calendar settings", () => this.plugin.openSettings(), "uni-settings-btn");
    return header;
  }

  headerButton(controls, icon, label, onClick, extraClass) {
    const button = controls.createEl("button", { cls: `uni-nav-btn ${extraClass || ""}`.trim() });
    button.setAttr("aria-label", label);
    button.setAttr("title", label);
    setIcon(button, icon);
    button.addEventListener("click", () => onClick(button));
    return button;
  }

  todayButton(controls) {
    const button = controls.createEl("button", { cls: "uni-nav-btn uni-today-btn", text: "Today" });
    button.setAttr("title", "Today");
    button.addEventListener("click", () => this.goToday());
    return button;
  }

  /** Quick on/off for the break markers, without opening settings. */
  breakButton(controls) {
    const gaps = (this.plugin.settings.calendar && this.plugin.settings.calendar.timelineGaps) || {};
    const enabled = gaps.enabled === true;
    const label = enabled ? "Hide breaks between classes" : "Show breaks between classes";
    const button = controls.createEl("button", { cls: `uni-nav-btn${enabled ? " is-active" : ""}` });
    button.setAttr("aria-label", label);
    button.setAttr("title", label);
    button.setAttr("aria-pressed", enabled ? "true" : "false");
    setIcon(button, BREAK_ICONS[gaps.icon] || "coffee");
    button.addEventListener("click", async () => {
      await this.toggleBreaks();
    });
    return button;
  }

  async toggleBreaks() {
    const calendar = this.plugin.settings.calendar || (this.plugin.settings.calendar = {});
    if (!calendar.timelineGaps) calendar.timelineGaps = {};
    calendar.timelineGaps.enabled = !calendar.timelineGaps.enabled;
    await this.plugin.save();
    this.render();
    this.plugin.refreshCalendarViews();
  }

  async sync(button) {
    if (button) button.addClass("is-syncing");
    const failures = [];
    let attempted = 0;
    try {
      for (const source of this.plugin.calendarSources()) {
        if (source.hidden) continue;
        attempted++;
        // One dead feed must not stop the others: report it and keep going.
        try {
          await this.plugin.syncCalendarSource(source.id);
        } catch (e) {
          failures.push({ name: str(source.name).trim() || "a feed", message: str(e && e.message) || "could not be read." });
        }
      }
      this.plugin.invalidateCalendar();
      if (!failures.length) new Notice("Schedule updated.");
      else {
        const head = failures.length === attempted ? "Could not refresh any calendar feed." : `Schedule updated, but ${failures.length} of ${attempted} feeds could not refresh.`;
        new Notice(`${head} ${failures[0].name}: ${failures[0].message}`, 9000);
      }
      this.render();
    } finally {
      if (button) button.removeClass("is-syncing");
    }
  }

  selectDay(cell, focus) {
    this.selectedKey = cell.key;
    if (!cell.inMonth) {
      this.cursor = new Date(Number(cell.key.slice(0, 4)), Number(cell.key.slice(5, 7)) - 1, 1);
    }
    this._focusKey = focus ? cell.key : "";
    // Stay in the month view: the date's schedule is redrawn beneath the grid.
    const top = this.contentEl.scrollTop || 0;
    this.render();
    this.contentEl.scrollTop = top;
  }

  /** One real-clock Monday–Sunday grid over every enabled layer. */
  renderWeekCard(container, events, merged) {
    const settings = this.plugin.calendarSettings();
    const startKey = calendarWeek.weekStartKey(this.selectedKey, settings.firstDayOfWeek);
    const keys = calendarWeek.weekDayKeys(startKey);
    const rowsByDay = new Map(keys.map((key) => [key, (merged.byDay.get(key) || []).slice()]));
    if (merged.layers.classes) {
      for (const key of keys) {
        for (const event of eventsOnDay(events, key)) {
          const startMin = calendarWeek.dayMinutes(event.dtstart);
          if (startMin === null) continue;
          const endMin = calendarWeek.dayMinutes(event.dtend);
          rowsByDay.get(key).push({
            layer: "classes",
            title: str(event.summary) || "Class",
            time: `${formatTime(settings, event.dtstart)}${event.dtend ? ` \u2013 ${formatTime(settings, event.dtend)}` : ""}`,
            startMin,
            endMin: endMin !== null && endMin > startMin ? endMin : startMin + calendarWeek.LONG_EVENT_MINUTES,
            color: classColor(settings, detailsOf(event), event.summary),
          });
        }
      }
    }
    const layout = calendarWeek.buildWeek({
      startKey,
      firstDayOfWeek: settings.firstDayOfWeek,
      rowsByDay,
      now: new Date(),
    });

    const card = container.createDiv({ cls: "uni-month-card uni-week-card" });
    this.renderMonthHeader(card, `Week of ${layout.label}`, "week");

    const head = card.createDiv({ cls: "uni-week-head" });
    head.createDiv({ cls: "uni-week-gutter-head" });
    for (const day of layout.days) {
      const button = head.createEl("button", {
        cls: `uni-week-day-head${day.isToday ? " is-today" : ""}${day.key === this.selectedKey ? " is-selected" : ""}`,
        attr: { "aria-label": `Open ${dayHeading(day.key)}`, title: `Open ${dayHeading(day.key)}` },
      });
      button.createSpan({ cls: "uni-week-weekday", text: day.weekday });
      button.createSpan({ cls: "uni-week-date", text: String(day.dayOfMonth) });
      button.addEventListener("click", () => {
        this.selectedKey = day.key;
        this.mode = "day";
        this.render();
      });
    }

    const body = card.createDiv({ cls: "uni-week-body" });
    body.style.setProperty("--uni-week-hour", `${layout.hourHeight}px`);
    body.style.setProperty("--uni-week-height", `${(layout.dayEnd - layout.dayStart) * layout.hourHeight}px`);
    const gutter = body.createDiv({ cls: "uni-week-gutter" });
    for (const hour of layout.hours) {
      gutter.createDiv({ cls: "uni-week-hour-label", text: formatTime(settings, new Date(2026, 0, 5, hour, 0)) });
    }
    let nowNode = null;
    for (const day of layout.days) {
      const col = body.createDiv({ cls: `uni-week-day${day.isToday ? " is-today" : ""}${day.key === this.selectedKey ? " is-selected" : ""}` });
      col.setAttr("data-date", day.key);
      for (const hour of layout.hours) {
        const line = col.createDiv({ cls: "uni-week-hour" });
        line.setAttr("data-hour", String(hour));
      }
      if (day.allDay.length) {
        const strip = col.createDiv({ cls: "uni-week-allday" });
        for (const row of day.allDay.slice(0, 4)) {
          strip.createSpan({
            cls: `uni-week-allday-chip is-layer-${row.layer}`,
            text: row.title,
            attr: { title: `${row.title}${row.time ? ` \u00b7 ${row.time}` : ""}` },
          });
        }
        if (day.allDay.length > 4) strip.createSpan({ cls: "uni-week-allday-more", text: `+${day.allDay.length - 4}` });
      }
      for (const block of day.blocks) {
        const node = col.createEl("button", {
          cls: `uni-week-block is-layer-${block.layer}`,
          attr: {
            "aria-label": `${block.title}${block.time ? `, ${block.time}` : ""}, ${dayHeading(day.key)}`,
            title: `${block.title}${block.time ? ` \u00b7 ${block.time}` : ""}${block.meta ? ` \u00b7 ${block.meta}` : ""}`,
          },
        });
        node.style.top = `${block.top}px`;
        node.style.height = `${block.height}px`;
        node.style.left = `${block.left}%`;
        node.style.width = `${block.width}%`;
        if (block.color) node.style.borderLeftColor = block.color;
        node.createSpan({ cls: "uni-week-block-title", text: block.title });
        if (block.time) node.createSpan({ cls: "uni-week-block-time", text: block.time });
        node.addEventListener("click", () => {
          this.selectedKey = day.key;
          this.mode = "day";
          this.render();
        });
      }
      if (day.isToday && layout.now) {
        const line = col.createDiv({ cls: "uni-week-now" });
        line.style.top = `${layout.now.top}px`;
        line.setAttr("aria-hidden", "true");
        nowNode = line;
      }
    }
    this._weekNow = nowNode ? { node: nowNode, key: layout.now.key, dayStart: layout.dayStart, hourHeight: layout.hourHeight } : null;
  }

  renderUpcoming(container, events, merged) {
    const now = new Date();
    const source = events || [];
    let shown = 0;
    for (let i = 0; i < 14; i++) {
      const key = dateKey(addDays(now, i));
      const extras = merged && merged.extras ? merged.extras(key) : [];
      if (!eventsOnDay(source, key).length && !extras.length) continue;
      shown++;
      renderDaySection(this.plugin, container, key, { title: true, events: source, now, liveNodes: this.liveNodes, plans: merged ? merged.layers.planned : true });
      renderMergedRows(container, extras, {
        title: "Also today",
        onOpenTasks: () => this.plugin.activateTaskList(),
        onOpenReview: () => this.plugin.openDueQueue(),
      });
    }
    if (!shown) renderEmptyState(container, "Nothing scheduled", "No classes, events or review work in the next two weeks.", "", null);
  }

  goToday() {
    const now = new Date();
    this.cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    this.selectedKey = dateKey(now);
    this.render();
  }

  shiftMonth(delta) {
    this.cursor = new Date(this.cursor.getFullYear(), this.cursor.getMonth() + delta, 1);
    const today = new Date();
    this.selectedKey =
      this.cursor.getFullYear() === today.getFullYear() && this.cursor.getMonth() === today.getMonth()
        ? dateKey(today)
        : dateKey(this.cursor);
    this.render();
  }

  shiftDay(delta) {
    const current = new Date(`${this.selectedKey}T12:00:00`);
    const base = Number.isNaN(current.getTime()) ? new Date() : current;
    const next = addDays(base, delta);
    this.selectedKey = dateKey(next);
    this.cursor = new Date(next.getFullYear(), next.getMonth(), 1);
    this.render();
  }

  shiftWeek(delta) {
    const startKey = calendarWeek.weekStartKey(this.selectedKey, this.plugin.calendarSettings().firstDayOfWeek);
    const next = addDays(new Date(`${startKey}T12:00:00`), Number(delta) * 7 || 0);
    this.selectedKey = dateKey(next);
    this.cursor = new Date(next.getFullYear(), next.getMonth(), 1);
    this.render();
  }
}

/* ----------------------------------------------------------- study slots */

class StudySlotModal extends QtModal {
  constructor(app, plugin, slots) {
    super(app);
    this.plugin = plugin;
    this.slots = slots || [];
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { cls: "uni-modal-title", text: "Study in your free time" });
    const settings = this.plugin.calendarSettings();
    const buffer = Math.max(0, Math.min(60, Math.round(Number(settings.studySlotBufferMinutes) || 0)));
    const slots = this.slots
      .map((slot) => ({ ...slot, usable: slot.minutes - buffer }))
      .filter((slot) => slot.usable >= 5);

    if (!slots.length) {
      contentEl.createEl("p", {
        cls: "setting-item-description",
        text: `No free period has at least 5 minutes after the ${buffer}-minute buffer before the next class.`,
      });
      contentEl.createEl("button", { text: "Close" }).addEventListener("click", () => this.close());
      return;
    }

    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: `Short sessions use your current question filters. ${buffer} minute${buffer === 1 ? "" : "s"} before the next class stay free.`,
    });
    const body = contentEl.createDiv({ cls: "uni-study-slot" });
    let slot = slots[0];

    const draw = () => {
      body.empty();
      if (slots.length > 1) {
        body.createDiv({ cls: "uni-study-slot-label", text: "Free period" });
        const pick = body.createEl("select", { cls: "dropdown" });
        pick.setAttribute("aria-label", "Free period");
        slots.forEach((candidate, index) => {
          pick.createEl("option", {
            value: String(index),
            text: `${formatTime(settings, candidate.start)} – ${formatTime(settings, candidate.end)} · ${gapLabel(candidate.usable)} usable`,
          });
        });
        pick.value = String(slots.indexOf(slot));
        pick.addEventListener("change", () => {
          slot = slots[Number(pick.value)] || slots[0];
          draw();
        });
      } else {
        body.createDiv({
          cls: "uni-study-slot-window",
          text: `${formatTime(settings, slot.start)} – ${formatTime(settings, slot.end)} · ${gapLabel(slot.usable)} usable`,
        });
      }

      body.createDiv({ cls: "uni-study-slot-label", text: "Session length" });
      const durations = [5, 10, 20].filter((minutes) => minutes <= slot.usable);
      if (!durations.length) {
        body.createDiv({ cls: "uni-study-slot-empty", text: "This free period is too short for a 5-minute session after the buffer." });
        return;
      }
      const quickDefaults = this.plugin.settings.quickDefaults || { minutes: 5 };
      let minutes = durations.includes(quickDefaults.minutes) ? quickDefaults.minutes : durations[0];
      const durationRow = body.createDiv({ cls: "uni-study-slot-durations" });
      const buttons = [];
      for (const value of durations) {
        const button = durationRow.createEl("button", { text: `${value} min`, cls: value === minutes ? "is-selected" : "" });
        button.addEventListener("click", () => {
          minutes = value;
          for (const b of buttons) b.toggleClass("is-selected", b === button);
          start.setText(`Start ${minutes} minutes`);
        });
        buttons.push(button);
      }

      body.createDiv({ cls: "uni-study-slot-label", text: "Questions" });
      const choices = [
        { id: "current", label: "My current filters" },
        { id: "due", label: "Due for review" },
      ];
      if (slot.subject) choices.push({ id: "course", label: `Next class: ${slot.subject}` });
      let filter = "current";
      const select = body.createEl("select", { cls: "dropdown" });
      select.setAttribute("aria-label", "Questions for this session");
      for (const choice of choices) {
        const count = this.plugin.quickPracticePool(choice.id, slot.subject).length;
        select.createEl("option", { value: choice.id, text: `${choice.label} (${count})` });
      }
      select.value = filter;

      this.renderStudyResource(body, slot, draw);

      let pool = this.plugin.quickPracticePool(filter, slot.subject);
      const hint = body.createDiv({ cls: "uni-study-slot-count", text: `${pool.length} question${pool.length === 1 ? "" : "s"} available` });
      const start = body.createEl("button", { text: `Start ${minutes} minutes`, cls: "mod-cta" });
      const refresh = () => {
        pool = this.plugin.quickPracticePool(filter, slot.subject);
        hint.setText(`${pool.length} question${pool.length === 1 ? "" : "s"} available`);
        start.disabled = !pool.length;
      };
      select.addEventListener("change", () => {
        filter = select.value;
        refresh();
      });
      start.disabled = !pool.length;
      start.addEventListener("click", async () => {
        if (!pool.length) {
          new Notice("No questions match this filter.");
          return;
        }
        this.close();
        await this.plugin.startQuickPractice({
          minutes,
          pool,
          mode: filter === "due" ? "due" : undefined,
          label: filter === "course" ? slot.subject : filter === "due" ? "due review" : "your filters",
        });
      });
      const cancel = body.createEl("button", { text: "Cancel" });
      cancel.addEventListener("click", () => this.close());
    };

    draw();
  }

  /** One saved resource for this block: attached first, then a course match. */
  renderStudyResource(body, slot, redraw) {
    const p = this.plugin;
    if (!p.referenceEnabled || !p.referenceEnabled() || !p.getApResourceNotes) return;
    const entries = p.getApResourceNotes();
    const resource = recommendStudyResource(slot, entries);
    if (!resource) return;
    const attached = isAttachedToStudySlot(resource, slot);
    body.createDiv({ cls: "uni-study-slot-label", text: "Resource" });
    const row = body.createDiv({ cls: "uni-study-slot-resource" });
    row.createDiv({
      cls: "uni-study-slot-resource-name",
      text: `${attached ? "Attached" : "Suggested"}: ${resourceTitle(resource)}${resource.stale ? " (stale)" : ""}`,
    });
    if (!attached) {
      row.createEl("button", { text: "Attach to this block", cls: "qt-link" }).addEventListener("click", async () => {
        if (p.attachApResourceToStudySlot) await p.attachApResourceToStudySlot(resource.path, slot);
        redraw();
      });
    } else {
      row.createEl("button", { text: "Detach", cls: "qt-link" }).addEventListener("click", async () => {
        if (p.detachApResourceFromStudySlot) await p.detachApResourceFromStudySlot(resource.path);
        redraw();
      });
    }
    row.createEl("button", { text: "Open", cls: "qt-link" }).addEventListener("click", () => {
      const app = this.plugin.app;
      const file = app.vault.getAbstractFileByPath(resource.path);
      if (file) app.workspace.getLeaf("tab").openFile(file);
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

/* -------------------------------------------------------------- add dialog */

class CalendarImportModal extends QtModal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone || (() => {});
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { cls: "uni-modal-title", text: "Add a schedule" });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Import a .ics file that is already in your vault, or paste a public calendar feed. For a Google Calendar, use Settings, Integrate calendar, Secret address in iCal format (private), or the public calendar address.",
    });

    const vault = this.app.vault;
    const icsFiles = (typeof vault.getFiles === "function" ? vault.getFiles() : []).filter((f) => /\.ics$/i.test(f.path || f.name || ""));
    let pick = icsFiles.length ? icsFiles[0].path : "";
    const fileSetting = new Setting(contentEl).setName("Schedule file").setDesc(icsFiles.length ? "Choose an .ics file from your vault." : "No .ics files in the vault yet. Drop one into any folder first.");
    if (icsFiles.length) {
      fileSetting.addDropdown((d) => {
        for (const f of icsFiles) d.addOption(f.path, f.path);
        d.setValue(pick).onChange((v) => (pick = v));
      });
    }
    fileSetting.addButton((b) =>
      b.setButtonText("Add file").onClick(async () => {
        if (!pick) return new Notice("Add an .ics file to your vault first.");
        try {
          await this.plugin.addCalendarFileSource(pick);
          this.close();
          this.onDone();
        } catch (e) {
          new Notice(`Could not add that .ics file: ${errorDetail(e)}. Check the file is a calendar export, then try again.`, 9000);
        }
      })
    );

    let url = "";
    new Setting(contentEl)
      .setName("Calendar feed URL")
      .setDesc("A public https:// or webcal:// link that returns an .ics file. Google share links are converted for you.")
      .addText((t) => t.setPlaceholder("https://.../basic.ics").onChange((v) => (url = v)))
      .addButton((b) =>
        b.setButtonText("Add feed").onClick(async () => {
          if (!url.trim()) return new Notice("Paste a calendar URL first.");
          try {
            await this.plugin.addCalendarUrlSource(url);
            this.close();
            this.onDone();
          } catch (e) {
            new Notice(str(e && e.message) || "Could not download that calendar.");
          }
        })
      );
  }

  onClose() {
    this.contentEl.empty();
  }
}

/* ------------------------------------------------------- semester rollover */

/**
 * Starting the next term is three fields, not a migration: stamp the semester
 * label on courses that never had one, and point the term window at the new
 * dates. No note is moved or rewritten and no old event is deleted.
 */
class SemesterRolloverModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { cls: "uni-modal-title", text: "Start the next semester" });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Courses without a semester get the label you type. The calendar then starts on the new date; notes, lecture history and imported events are left exactly where they are.",
    });
    const now = new Date();
    const season = now.getMonth() <= 4 ? "Spring" : now.getMonth() <= 7 ? "Summer" : "Fall";
    const draft = { label: `${season} ${now.getFullYear()}`, start: "", end: "" };

    new Setting(contentEl)
      .setName("Semester label for courses that have none")
      .setDesc("Existing labels are kept; this only fills in the blank ones.")
      .addText((text) => text.setValue(draft.label).onChange((value) => {
        draft.label = value;
      }));
    new Setting(contentEl)
      .setName("New semester starts")
      .setDesc("Week 1 counts from this date, and classes before it are hidden until they are in term again.")
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.start).onChange((value) => {
          draft.start = value;
        });
      });
    new Setting(contentEl)
      .setName("New semester ends")
      .setDesc("Optional. Exams are never hidden.")
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.end).onChange((value) => {
          draft.end = value;
        });
      });

    const actions = contentEl.createDiv({ cls: "modal-button-container" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    actions
      .createEl("button", { cls: "mod-cta", text: "Start the next semester" })
      .addEventListener("click", async () => {
        const result = await this.plugin.rolloverSemester(draft);
        if (!result) return;
        const courses = `${result.stamped} course${result.stamped === 1 ? "" : "s"}`;
        const label = result.label ? ` as \u201c${result.label}\u201d` : "";
        new Notice(`Stamped ${courses}${label}. The calendar now starts ${result.start}.`, 8000);
        this.close();
      });
  }
}

module.exports = {
  VIEW_TYPE_CALENDAR,
  CalendarView,
  CalendarImportModal,
  SemesterRolloverModal,
  StudySlotModal,
  applyCalendarWidth,
  parseScheduleBlock,
  renderDaySection,
};
