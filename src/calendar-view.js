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
  SHORT_DAY_KEY,
} = require("./calendar-model");
const { isAttachedToExam, recommendApResource, recommendStudyResource, resourceTitle } = require("./ap-exam-resources");
const { isAttachedToStudySlot } = require("./ap-resource-notes");
const calendarPlanner = require("./calendar-planner");
const timeBlocks = require("./time-blocks");
const calendarMerge = require("./calendar-merge");
const calendarWeek = require("./calendar-week");
const { t, tp } = require("./strings");

// Day-cell dot tooltips name the layer in the active language.
const LAYER_TITLE_KEYS = { planned: "calendar-view_0164", events: "calendar-view_0165", review: "calendar-view_0166", tasks: "calendar-view_0167" }; // i18n-allow-dynamic: key comes from the layer map above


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
  if (!count) return t("calendar-view_0102");
  return count === 1 ? t("calendar-view_0103") : t("calendar-view_0104", { count });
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
    el.setAttr("aria-label", t("calendar-view_0057", { timeRange }));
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
    activate(item, t("calendar-view_0161", { timeRange }));
    const node = item.createDiv({ cls: "uni-timeline-node uni-timeline-break-node" });
    renderBreakIcon(node, icon);
    const card = item.createDiv({ cls: "uni-event-card uni-break-event-card" });
    const header = card.createDiv({ cls: "uni-event-header" });
    header.createSpan({ cls: "uni-event-time", text: timeRange });
    header.createSpan({ cls: "uni-break-card-duration-badge", text: label });
    const titleRow = card.createDiv({ cls: "uni-event-title-row uni-break-event-title-row" });
    titleRow.createSpan({ cls: "uni-event-title uni-break-event-title", text: t("calendar-view_0018") });
    return;
  }

  if (style === "line") {
    const item = timeline.createDiv({ cls: "uni-timeline-item uni-timeline-break-line-item" });
    activate(item, t("calendar-view_0161", { timeRange }));
    const node = item.createDiv({ cls: "uni-timeline-node uni-timeline-break-line-node" });
    renderBreakIcon(node, icon);
    const labelRow = item.createDiv({ cls: "uni-timeline-break-line-label" });
    labelRow.createSpan({ cls: "uni-timeline-break-line-text", text: label });
    return;
  }

  const gapRow = timeline.createDiv({ cls: `uni-timeline-gap style-${style === "text" ? "text" : "pill"}` });
  activate(gapRow, t("calendar-view_0161", { timeRange }));
  const pill = gapRow.createSpan({ cls: "uni-timeline-gap-pill" });
  renderBreakIcon(pill, icon);
  pill.createSpan({ text: t("calendar-view_0019", { label }) });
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
    ? t("calendar-view_0064")
    : event.dtend
      ? `${formatTime(settings, event.dtstart)} – ${formatTime(settings, event.dtend)}`
      : formatTime(settings, event.dtstart);
  header.createDiv({ cls: "uni-event-time", text: time });

  if (ongoing) {
    const countdown = header.createDiv({ cls: "uni-event-countdown" });
    setIcon(countdown, "clock");
    const minsLeft = Math.max(1, Math.round((event.dtend - now) / 60000));
    const text = countdown.createSpan({ text: tp("calendar-view_0065", minsLeft) });
    if (opts.liveNodes) opts.liveNodes.push({ node: text, event });
  }

  if (event.termReadingWeek) {
    const readingLabel = str(event.termReadingLabel).trim();
    header.createDiv({
      cls: "uni-event-term-badge",
      text:
        readingLabel && readingLabel.toLowerCase() !== "reading week"
          ? t("calendar-view_0067", { label: readingLabel })
          : t("calendar-view_0066"),
    });
  }
  header.createDiv({ cls: "uni-event-type-badge", text: classTypeLabel(settings, details.category) });
  card.createDiv({ cls: "uni-event-title", text: str(event.summary) || t("calendar-view_0074") });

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
  badge.setAttr("title", foreign ? t("calendar-view_0068") : exists ? t("calendar-view_0069") : t("calendar-view_0070"));
  setIcon(badge, exists ? "file-text" : "plus");
  badge.createSpan({ text: foreign ? t("calendar-view_0071") : exists ? t("calendar-view_0072") : t("calendar-view_0073") });

  if (!foreign && !details.isExam && plugin.logCalendarLecture) {
    const attend = left.createEl("button", { text: t("calendar-view_0020"), cls: "qt-link" });
    attend.addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.logCalendarLecture(event, key, true);
    });
    const absent = left.createEl("button", { text: t("calendar-view_0021"), cls: "qt-link" });
    absent.addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.logCalendarLecture(event, key, false);
    });
  }
  if (!foreign && details.isExam && plugin.setExamOverride) {
    left.createEl("button", { text: t("calendar-view_0022"), cls: "qt-link" }).addEventListener("click", async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      await plugin.setExamOverride(event, false);
    });
  }

  const label = str(event.summary) || t("calendar-view_0160");
  const noteAction = foreign ? t("calendar-view_0075") : exists ? t("calendar-view_0076") : t("calendar-view_0077");
  const readingSuffix = event.termReadingWeek ? t("calendar-view_0078") : "";
  card.setAttr("aria-label", t("calendar-view_0162", { action: noteAction, label, suffix: readingSuffix }));

  const open = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (e && e.preventDefault) e.preventDefault();
    plugin
      .openClassNote(event, key)
      .then(() => plugin.refreshCalendarViews())
      .catch((err) => new Notice(t("calendar-view_0081", { detail: errorDetail(err) }), 9000));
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
  header.createDiv({ cls: "uni-planner-title", text: t("calendar-view_0023") });
  header.createDiv({ cls: "uni-planner-summary", text: calendarPlanner.planSummaryLine(plan.summary) });
  card.createDiv({
    cls: "uni-planner-hint",
    text: t("calendar-view_0080", { start: plan.windowStart, end: plan.windowEnd }),
  });

  if (plan.blocks.length) {
    const list = card.createDiv({ cls: "uni-planner-list" });
    for (const block of plan.blocks) {
      const row = list.createDiv({ cls: `uni-planner-block${block.overlap ? " is-overlap" : ""}` });
      row.createSpan({ cls: "uni-planner-time", text: `${block.start}–${block.end}` });
      row.createSpan({ cls: "uni-planner-block-title", text: block.title });
      const overlapBit = block.overlap ? t("calendar-view_0170") : "";
      const meta = [block.course, timeBlocks.durationLabel(block.minutes), overlapBit].filter(Boolean).join(" · ");
      if (meta) row.createSpan({ cls: "uni-planner-meta", text: meta });
      const remove = row.createEl("button", { cls: "qt-link", text: t("calendar-view_0024"), attr: { "aria-label": t("calendar-view_0082", { title: block.title }) } });
      remove.addEventListener("click", async (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        await plugin.deleteWithUndo({ label: block.title, remove: () => plugin.removeTimeBlock(block.id), onChange: () => plugin.refreshCalendarViews() });
      });
    }
  } else {
    card.createDiv({ cls: "uni-planner-empty", text: t("calendar-view_0025") });
  }

  const slots = card.createDiv({ cls: "uni-planner-slots" });
  slots.createDiv({ cls: "uni-planner-slots-title", text: t("calendar-view_0026") });
  if (plan.slots.length) {
    for (const slot of plan.slots) {
      const chip = slots.createEl("button", { cls: "uni-planner-slot" });
      chip.setAttr("title", t("calendar-view_0084", { start: slot.start, end: slot.end }));
      chip.createSpan({ text: `${slot.start}–${slot.end}` });
      chip.createSpan({
        cls: "uni-planner-slot-meta",
        text:
          timeBlocks.durationLabel(slot.minutes) + (slot.subject ? t("calendar-view_0083", { subject: slot.subject }) : ""),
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
    slots.createDiv({ cls: "uni-planner-empty", text: t("calendar-view_0027") });
  }

  const classes = plan.classes.filter((row) => !row.allDay);
  if (classes.length) {
    const after = card.createDiv({ cls: "uni-planner-slots" });
    after.createDiv({ cls: "uni-planner-slots-title", text: t("calendar-view_0028") });
    for (const item of classes) {
      const chip = after.createEl("button", { cls: "uni-planner-slot" });
      chip.setAttr("title", t("calendar-view_0085", { title: item.title }));
      chip.createSpan({ text: `${item.end} · ${item.title}` });
      chip.createSpan({ cls: "uni-planner-slot-meta", text: t("calendar-view_0029") });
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
  actions.createEl("button", { text: t("calendar-view_0030") }).addEventListener("click", () => plugin.activateStudyWorkspace("timeBlocks"));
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
    const free = badges.createEl("button", { cls: "uni-schedule-badge-free", text: t("calendar-view_0086", { gap: gapLabel(freeMinutes) }) });
    free.setAttr("type", "button");
    free.setAttr("title", t("calendar-view_0058"));
    free.addEventListener("click", () => plugin.openStudySlot(slots));
  }

  const planner = opts.plans === false || !plugin.timeBlocksEnabled ? null : plugin.calendarPlannerDay(key, events);
  if (!events.length) {
    const empty = section.createDiv({ cls: "uni-empty-schedule" });
    empty.createDiv({ cls: "uni-empty-schedule-icon", text: "🎓", attr: { "aria-hidden": "true" } });
    empty.createDiv({
      cls: "uni-empty-schedule-title uni-empty-schedule-text",
      text: opts.emptyTitle || (term && term.readingWeek ? term.readingLabel || t("calendar-view_0066") : t("calendar-view_0087")),
    });
    empty.createDiv({
      cls: "uni-empty-schedule-subtext",
      text: term && term.readingWeek ? t("calendar-view_0088") : t("calendar-view_0089"),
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
  card.createDiv({ cls: "uni-merged-title", text: opts.title || t("calendar-view_0097") });
  const body = card.createDiv({ cls: "uni-merged-list" });
  for (const row of list) {
    const jump = row.layer === "tasks" ? opts.onOpenTasks : row.layer === "review" ? opts.onOpenReview : null;
    const jumpTarget = row.layer === "tasks" ? t("calendar-view_0090") : t("calendar-view_0091");
    const line = jump
      ? body.createEl("button", {
          cls: `uni-merged-row is-${row.layer} is-link`,
          attr: { "aria-label": t("calendar-view_0092", { title: row.title, target: jumpTarget }) },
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
  bar.setAttr("aria-label", t("calendar-view_0059"));
  for (const layer of calendarMerge.LAYERS) {
    const on = layers[layer.id] !== false;
    const chip = bar.createEl("button", { cls: `uni-layer-chip${on ? " is-active" : ""}`, text: layer.label });
    chip.setAttr("type", "button");
    chip.setAttr("aria-pressed", on ? "true" : "false");
    chip.setAttr("title", (on ? t("calendar-view_0153") : t("calendar-view_0154")) + " " + t(layer.ariaKey)); // i18n-allow-dynamic: ariaKey is one of the calendar-merge_0006-0010 literals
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
    return t("calendar-view_0093");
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
        t("calendar-view_0150"),
        t("calendar-view_0151"),
        t("calendar-view_0152"),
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
        t("calendar-view_0094"),
        t("calendar-view_0095"),
        t("calendar-view_0096"),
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
        title: t("calendar-view_0097"),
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
        title: t("calendar-view_0097"),
        onOpenTasks: () => this.plugin.activateTaskList(),
        onOpenReview: () => this.plugin.openDueQueue(),
      });
      this.renderExamPanel(el, this.plugin.calendarEvents());
    } else if (this.mode === "week") {
      this.renderWeekCard(el, events, merged);
      this.renderExamPanel(el, this.plugin.calendarEvents());
    } else {
      const card = el.createDiv({ cls: "uni-month-card" });
      this.renderMonthHeader(card, t("calendar-view_0101"), "upcoming");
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
    for (const [id, key] of [["month", "calendar-view_0098"], ["week", "calendar-view_0099"], ["day", "calendar-view_0100"], ["upcoming", "calendar-view_0101"]]) {
      const button = modes.createEl("button", { cls: "uni-filter-btn", text: t(key) }); // i18n-allow-dynamic: key is always one of the mode literals above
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
      const dayName = t(SHORT_DAY_KEY[label]); // i18n-allow-dynamic: label is always one of the SHORT_DAY_KEY literals
      const head = weekdays.createDiv({ text: str(dayName).slice(0, 2) });
      head.setAttr("role", "columnheader");
      head.setAttr("aria-label", str(dayName));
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
        const week = day.createSpan({ cls: "uni-day-week", text: t("calendar-view_0171", { n: term.week }) });
        week.setAttr("aria-hidden", "true");
      }
      if (term) day.setAttr("title", termWeekLabel(term));

      const dayEvents = eventsOnDay(events, cell.key);
      const termText = term ? `, ${termWeekLabel(term)}` : "";
      const ariaClasses = dayEvents.length ? `, ${classesCount(dayEvents.length)}` : "";
      const baseAria = t("calendar-view_0163", { day: dayHeading(cell.key), term: termText, classes: ariaClasses });
      day.setAttr("aria-label", baseAria);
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
          const layerKey = LAYER_TITLE_KEYS[layer];
          dot.setAttr("title", t("calendar-view_0168", { count: layerCounts[layer], layer: layerKey ? t(layerKey) : layer })); // i18n-allow-dynamic: key comes from LAYER_TITLE_KEYS above
        }
        const extra = layerCounts.planned + layerCounts.events + layerCounts.review + layerCounts.tasks;
        if (extra) day.setAttr("aria-label", t("calendar-view_0169", { base: baseAria, extra }));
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
      live.node.setText(tp("calendar-view_0065", Math.max(1, Math.round((live.event.dtend - now) / 60000))));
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
    panel.createDiv({ cls: "uni-exam-panel-title", text: t("calendar-view_0031") });
    for (const exam of exams) {
      const item = panel.createDiv({ cls: "uni-exam-item" });
      const row = item.createEl("button", { cls: "uni-exam-row" });
      const name = str(exam.summary) || t("calendar-model_0007");
      row.setAttr("aria-label", t("calendar-view_0060", { name }));
      row.createDiv({ cls: "uni-exam-name", text: name });
      row.createDiv({
        cls: "uni-exam-when",
        text: `${formatDateValue(settings.dateFormat, exam.dateKey)} · ${examCountdown(exam, new Date())}`,
      });
      row.addEventListener("click", () => {
        this.plugin
          .openClassNote(exam, exam.dateKey)
          .then(() => this.plugin.refreshCalendarViews())
          .catch((err) => new Notice(t("calendar-view_0081", { detail: errorDetail(err) }), 9000));
      });
      const resource = this.attachedResource(exam);
      if (!resource) continue;
      const resourceRow = item.createDiv({ cls: "uni-exam-resource" });
      resourceRow.createSpan({ cls: "uni-exam-resource-name", text: t("calendar-view_0105", { name: resourceTitle(resource) }) });
      const open = resourceRow.createEl("button", { cls: "uni-exam-resource-open", text: t("calendar-view_0032") });
      open.setAttr("aria-label", t("calendar-view_0061", { name }));
      open.addEventListener("click", () => this.openResource(resource));
      const add = resourceRow.createEl("button", { cls: "uni-exam-resource-open", text: t("calendar-view_0033") });
      add.setAttr("aria-label", t("calendar-view_0062", { name }));
      add.addEventListener("click", () =>
        this.plugin
          .addApResourceToClassNote(exam, exam.dateKey, resource)
          .catch((err) => new Notice(t("calendar-view_0106", { detail: errorDetail(err) }), 9000)),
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
      this.headerButton(controls, "chevron-left", t("calendar-view_0107"), () => this.shiftMonth(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", t("calendar-view_0108"), () => this.shiftMonth(1));
    } else if (mode === "day") {
      this.headerButton(controls, "chevron-left", t("calendar-view_0109"), () => this.shiftDay(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", t("calendar-view_0110"), () => this.shiftDay(1));
    } else if (mode === "week") {
      this.headerButton(controls, "chevron-left", t("calendar-view_0111"), () => this.shiftWeek(-1));
      this.todayButton(controls);
      this.headerButton(controls, "chevron-right", t("calendar-view_0112"), () => this.shiftWeek(1));
      this.headerButton(controls, "image-down", t("calendar-view_0113"), () => this.plugin.exportWeekImage(), "uni-export-btn");
    } else {
      this.todayButton(controls);
    }

    this.breakButton(controls);
    this.headerButton(controls, "refresh-cw", t("calendar-view_0114"), (button) => this.sync(button), "uni-sync-btn");
    this.headerButton(controls, "settings", t("calendar-view_0115"), () => this.plugin.openSettings(), "uni-settings-btn");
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
    const button = controls.createEl("button", { cls: "uni-nav-btn uni-today-btn", text: t("calendar-view_0034") });
    button.setAttr("title", t("calendar-view_0063"));
    button.addEventListener("click", () => this.goToday());
    return button;
  }

  /** Quick on/off for the break markers, without opening settings. */
  breakButton(controls) {
    const gaps = (this.plugin.settings.calendar && this.plugin.settings.calendar.timelineGaps) || {};
    const enabled = gaps.enabled === true;
    const label = enabled ? t("calendar-view_0116") : t("calendar-view_0117");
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
          failures.push({ name: str(source.name).trim() || t("calendar-view_0148"), message: str(e && e.message) || t("calendar-view_0149") });
        }
      }
      this.plugin.invalidateCalendar();
      if (!failures.length) new Notice(t("calendar-view_0001"));
      else {
        const head = failures.length === attempted ? t("calendar-view_0118") : t("calendar-view_0119", { failed: failures.length, total: attempted });
        new Notice(t("calendar-view_0120", { head, name: failures[0].name, message: failures[0].message }), 9000);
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
            title: str(event.summary) || t("calendar-view_0074"),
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
    this.renderMonthHeader(card, t("calendar-view_0121", { label: layout.label }), "week");

    const head = card.createDiv({ cls: "uni-week-head" });
    head.createDiv({ cls: "uni-week-gutter-head" });
    for (const day of layout.days) {
      const button = head.createEl("button", {
        cls: `uni-week-day-head${day.isToday ? " is-today" : ""}${day.key === this.selectedKey ? " is-selected" : ""}`,
        attr: { "aria-label": t("calendar-view_0122", { day: dayHeading(day.key) }), title: t("calendar-view_0122", { day: dayHeading(day.key) }) },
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
            "aria-label": `${block.title}${block.time ? `, ${block.time}` : ""}, ${dayHeading(day.key)}`, // i18n-allow-dynamic: data-only composition (titles, times, dates)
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
        title: t("calendar-view_0097"),
        onOpenTasks: () => this.plugin.activateTaskList(),
        onOpenReview: () => this.plugin.openDueQueue(),
      });
    }
    if (!shown) renderEmptyState(container, t("calendar-view_0123"), t("calendar-view_0124"), "", null);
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
    contentEl.createEl("h2", { cls: "uni-modal-title", text: t("calendar-view_0035") });
    const settings = this.plugin.calendarSettings();
    const buffer = Math.max(0, Math.min(60, Math.round(Number(settings.studySlotBufferMinutes) || 0)));
    const slots = this.slots
      .map((slot) => ({ ...slot, usable: slot.minutes - buffer }))
      .filter((slot) => slot.usable >= 5);

    if (!slots.length) {
      contentEl.createEl("p", {
        cls: "setting-item-description",
        text: t("calendar-view_0036", { buffer }),
      });
      contentEl.createEl("button", { text: t("calendar-view_0037") }).addEventListener("click", () => this.close());
      return;
    }

    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: tp("calendar-view_0125", buffer),
    });
    const body = contentEl.createDiv({ cls: "uni-study-slot" });
    let slot = slots[0];

    const draw = () => {
      body.empty();
      if (slots.length > 1) {
        body.createDiv({ cls: "uni-study-slot-label", text: t("calendar-view_0038") });
        const pick = body.createEl("select", { cls: "dropdown" });
        pick.setAttribute("aria-label", t("calendar-view_0127"));
        slots.forEach((candidate, index) => {
          pick.createEl("option", {
            value: String(index),
            text: t("calendar-view_0126", { start: formatTime(settings, candidate.start), end: formatTime(settings, candidate.end), gap: gapLabel(candidate.usable) }),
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
          text: t("calendar-view_0126", { start: formatTime(settings, slot.start), end: formatTime(settings, slot.end), gap: gapLabel(slot.usable) }),
        });
      }

      body.createDiv({ cls: "uni-study-slot-label", text: t("calendar-view_0039") });
      const durations = [5, 10, 20].filter((minutes) => minutes <= slot.usable);
      if (!durations.length) {
        body.createDiv({ cls: "uni-study-slot-empty", text: t("calendar-view_0040") });
        return;
      }
      const quickDefaults = this.plugin.settings.quickDefaults || { minutes: 5 };
      let minutes = durations.includes(quickDefaults.minutes) ? quickDefaults.minutes : durations[0];
      const durationRow = body.createDiv({ cls: "uni-study-slot-durations" });
      const buttons = [];
      for (const value of durations) {
        const button = durationRow.createEl("button", { text: t("calendar-view_0041", { value }), cls: value === minutes ? "is-selected" : "" });
        button.addEventListener("click", () => {
          minutes = value;
          for (const b of buttons) b.toggleClass("is-selected", b === button);
          start.setText(t("calendar-view_0002", { minutes }));
        });
        buttons.push(button);
      }

      body.createDiv({ cls: "uni-study-slot-label", text: t("calendar-view_0042") });
      const choices = [
        { id: "current", label: t("calendar-view_0043") },
        { id: "due", label: t("calendar-view_0044") },
      ];
      if (slot.subject) choices.push({ id: "course", label: t("calendar-view_0129", { subject: slot.subject }) });
      let filter = "current";
      const select = body.createEl("select", { cls: "dropdown" });
      select.setAttribute("aria-label", t("calendar-view_0128"));
      for (const choice of choices) {
        const count = this.plugin.quickPracticePool(choice.id, slot.subject).length;
        select.createEl("option", { value: choice.id, text: `${choice.label} (${count})` });
      }
      select.value = filter;

      this.renderStudyResource(body, slot, draw);

      let pool = this.plugin.quickPracticePool(filter, slot.subject);
      const hint = body.createDiv({ cls: "uni-study-slot-count", text: tp("calendar-view_0130", pool.length) });
      const start = body.createEl("button", { text: t("calendar-view_0045", { minutes }), cls: "mod-cta" });
      const refresh = () => {
        pool = this.plugin.quickPracticePool(filter, slot.subject);
        hint.setText(tp("calendar-view_0130", pool.length));
        start.disabled = !pool.length;
      };
      select.addEventListener("change", () => {
        filter = select.value;
        refresh();
      });
      start.disabled = !pool.length;
      start.addEventListener("click", async () => {
        if (!pool.length) {
          new Notice(t("calendar-view_0003"));
          return;
        }
        this.close();
        await this.plugin.startQuickPractice({
          minutes,
          pool,
          mode: filter === "due" ? "due" : undefined,
          label: filter === "course" ? slot.subject : filter === "due" ? t("calendar-view_0131") : t("calendar-view_0132"),
        });
      });
      const cancel = body.createEl("button", { text: t("calendar-view_0046") });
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
    body.createDiv({ cls: "uni-study-slot-label", text: t("calendar-view_0047") });
    const row = body.createDiv({ cls: "uni-study-slot-resource" });
    const kindLabel = attached ? t("calendar-view_0133") : t("calendar-view_0134");
    const staleLabel = resource.stale ? t("calendar-view_0135") : "";
    row.createDiv({
      cls: "uni-study-slot-resource-name",
      text: t("calendar-view_0136", { kind: kindLabel, name: resourceTitle(resource), stale: staleLabel }),
    });
    if (!attached) {
      row.createEl("button", { text: t("calendar-view_0048"), cls: "qt-link" }).addEventListener("click", async () => {
        if (p.attachApResourceToStudySlot) await p.attachApResourceToStudySlot(resource.path, slot);
        redraw();
      });
    } else {
      row.createEl("button", { text: t("calendar-view_0049"), cls: "qt-link" }).addEventListener("click", async () => {
        if (p.detachApResourceFromStudySlot) await p.detachApResourceFromStudySlot(resource.path);
        redraw();
      });
    }
    row.createEl("button", { text: t("calendar-view_0050"), cls: "qt-link" }).addEventListener("click", () => {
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
    contentEl.createEl("h2", { cls: "uni-modal-title", text: t("calendar-view_0051") });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("calendar-view_0052"),
    });

    const vault = this.app.vault;
    const icsFiles = (typeof vault.getFiles === "function" ? vault.getFiles() : []).filter((f) => /\.ics$/i.test(f.path || f.name || ""));
    let pick = icsFiles.length ? icsFiles[0].path : "";
    const fileSetting = new Setting(contentEl).setName(t("calendar-view_0004")).setDesc(icsFiles.length ? t("calendar-view_0138") : t("calendar-view_0139"));
    if (icsFiles.length) {
      fileSetting.addDropdown((d) => {
        for (const f of icsFiles) d.addOption(f.path, f.path);
        d.setValue(pick).onChange((v) => (pick = v));
      });
    }
    fileSetting.addButton((b) =>
      b.setButtonText(t("calendar-view_0005")).onClick(async () => {
        if (!pick) return new Notice(t("calendar-view_0006"));
        try {
          await this.plugin.addCalendarFileSource(pick);
          this.close();
          this.onDone();
        } catch (e) {
          new Notice(t("calendar-view_0137", { detail: errorDetail(e) }), 9000);
        }
      })
    );

    let url = "";
    new Setting(contentEl)
      .setName(t("calendar-view_0007"))
      .setDesc(t("calendar-view_0008"))
      .addText((text) => text.setPlaceholder(t("calendar-view_0009")).onChange((v) => (url = v)))
      .addButton((b) =>
        b.setButtonText(t("calendar-view_0010")).onClick(async () => {
          if (!url.trim()) return new Notice(t("calendar-view_0011"));
          try {
            await this.plugin.addCalendarUrlSource(url);
            this.close();
            this.onDone();
          } catch (e) {
            new Notice(str(e && e.message) || t("calendar-view_0140"));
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
    contentEl.createEl("h2", { cls: "uni-modal-title", text: t("calendar-view_0053") });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("calendar-view_0054"),
    });
    const now = new Date();
    const season = now.getMonth() <= 4 ? t("calendar-view_0141") : now.getMonth() <= 7 ? t("calendar-view_0142") : t("calendar-view_0143");
    const draft = { label: t("calendar-view_0144", { season, year: now.getFullYear() }), start: "", end: "" };

    new Setting(contentEl)
      .setName(t("calendar-view_0012"))
      .setDesc(t("calendar-view_0013"))
      .addText((text) => text.setValue(draft.label).onChange((value) => {
        draft.label = value;
      }));
    new Setting(contentEl)
      .setName(t("calendar-view_0014"))
      .setDesc(t("calendar-view_0015"))
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.start).onChange((value) => {
          draft.start = value;
        });
      });
    new Setting(contentEl)
      .setName(t("calendar-view_0016"))
      .setDesc(t("calendar-view_0017"))
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.end).onChange((value) => {
          draft.end = value;
        });
      });

    const actions = contentEl.createDiv({ cls: "modal-button-container" });
    actions.createEl("button", { text: t("calendar-view_0055") }).addEventListener("click", () => this.close());
    actions
      .createEl("button", { cls: "mod-cta", text: t("calendar-view_0056") })
      .addEventListener("click", async () => {
        const result = await this.plugin.rolloverSemester(draft);
        if (!result) return;
        const courses = tp("calendar-view_0145", result.stamped);
        const asLabel = result.label ? t("calendar-view_0146", { label: result.label }) : "";
        new Notice(t("calendar-view_0147", { courses, asLabel, start: result.start }), 8000);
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
