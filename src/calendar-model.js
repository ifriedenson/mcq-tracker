"use strict";
/*
 * Calendar domain model: class details, colors, visibility filters, date grids,
 * note templates and subject-to-folder mapping.
 *
 * Class-detail parsing, category detection and subject cleaning are ported and
 * modified from University Schedule and Calendar
 * (https://github.com/Cesemess/obsidian-uni-calendar, MIT, Copyright (c) 2026 Cesemess),
 * baseline commit 35778e473a1d7ad7827c83c065b0f61dcbefdbc5. Labels are English-first;
 * see NOTICES.md.
 */
const { str } = require("./util");
const { dateKey, normalizeWeekParity, parseDateKey } = require("./calendar-ics");
const { t, tp } = require("./strings");

const pad2 = (n) => String(n).padStart(2, "0");

const DEFAULT_NOTE_TEMPLATE = `---
subject: "{subject}"
course: "{subject}"
date: {date}
time: "{time}"
room: "{room}"
lecturer: "{lecturer}"
type: "{type}"
calendar_uid: {event_id}
calendar_date: {iso_date}
tags:
  - university
  - lecture-notes
---

# {subject}

> 📍 **Room:** {room} | 👤 **Lecturer:** {lecturer} | ⏰ **Time:** {time}

## Lecture Notes


## Questions to practice
- [ ]
`;

// Labels are getters: t() at module load would freeze the first language.
const CLASS_CATEGORIES = [
  { id: "wyklad", get label() { return t("calendar-model_0001"); }, color: "#3b82f6" },
  { id: "cwiczenia", get label() { return t("calendar-model_0002"); }, color: "#10b981" },
  { id: "laboratorium", get label() { return t("calendar-model_0003"); }, color: "#8b5cf6" },
  { id: "lektorat", get label() { return t("calendar-model_0004"); }, color: "#06b6d4" },
  { id: "projekt", get label() { return t("calendar-model_0005"); }, color: "#f59e0b" },
  { id: "seminarium", get label() { return t("calendar-model_0006"); }, color: "#ec4899" },
  { id: "egzamin", get label() { return t("calendar-model_0007"); }, color: "#ef4444" },
  { id: "inne", get label() { return t("calendar-model_0008"); }, color: "#6b7280" },
];

const CATEGORY_BY_ID = Object.fromEntries(CLASS_CATEGORIES.map((c) => [c.id, c]));

// [id, label] pairs with a live label getter, so the dropdown follows the
// active language while the array shape stays a pair for existing callers.
function breakIconOption(id, key) {
  const entry = [id, ""];
  Object.defineProperty(entry, 1, {
    get() {
      return t(key); // i18n-allow-dynamic: key is a shipped break-icon label key
    },
    enumerable: true,
  });
  return entry;
}
const BREAK_ICON_OPTIONS = [
  breakIconOption("coffee", "calendar-settings_0141"),
  breakIconOption("food", "calendar-settings_0142"),
  breakIconOption("pause", "calendar-settings_0143"),
  breakIconOption("hourglass", "calendar-settings_0144"),
  breakIconOption("walk", "calendar-settings_0145"),
  breakIconOption("book", "calendar-settings_0146"),
  breakIconOption("music", "calendar-settings_0147"),
  breakIconOption("sun", "calendar-settings_0148"),
  breakIconOption("moon", "calendar-settings_0149"),
  breakIconOption("spark", "calendar-settings_0150"),
  breakIconOption("battery", "calendar-settings_0151"),
  breakIconOption("clock", "calendar-settings_0152"),
  breakIconOption("leaf", "calendar-settings_0153"),
  breakIconOption("smile", "calendar-settings_0154"),
];
const BREAK_ICON_IDS = BREAK_ICON_OPTIONS.map(([id]) => id);
const BREAK_STYLES = ["pill", "line", "card", "text"];

const DEFAULT_CALENDAR_SETTINGS = {
  enabled: true, // calendar module is on by default; turn off under Settings, Global, Modules
  sources: [], // { id, name, type: "file"|"url", path, url, content, hidden, lastSync }
  noteFolder: "",
  eventNoteFolder: "", // read-only Full Calendar event notes; empty turns interop off
  noteNameFormat: "{date} - {subject}",
  noteTemplate: DEFAULT_NOTE_TEMPLATE,
  cleanSubjectNames: true,
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: "YYYY-MM-DD",
  excludedSubjects: [],
  excludedKeywords: [],
  subjectFolders: {},
  courses: [], // { id, name, code, folder, color, semester, instructor, credits, totalTopics, aliases }
  examOverrides: {}, // { "calendar_uid|YYYY-MM-DD": true|false }
  classColors: {},
  subjectColors: {},
  classNames: {},
  semesterStart: "", // YYYY-MM-DD; empty keeps term tools off
  semesterEnd: "", // optional YYYY-MM-DD; classes after this date are not drawn
  readingWeeks: [], // { start, end, label } date or inclusive range
  autoSync: false, // URL feeds are refreshed on startup only when this is on
  calendarMaxWidth: 0, // 0 fills the pane; a positive value centers a narrower calendar
  studySlotBufferMinutes: 5, // kept free before the next class in a study slot
  layers: { classes: true, planned: true, events: true, review: true, tasks: true }, // merged calendar layers
  timelineGaps: {
    enabled: false, // breaks are opt-in, like the original calendar
    style: "pill", // pill | line | card | text
    icon: "coffee",
    minMinutes: 15,
    maxMinutes: 0, // 0 = no upper limit
  },
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Display names for MONTHS/WEEKDAYS indexes. The arrays above stay English:
// weekdayLabels() output and Routines-style parsing are pinned by tests.
const MONTH_KEY = { January: "calendar-model_0011", February: "calendar-model_0012", March: "calendar-model_0013", April: "calendar-model_0014", May: "calendar-model_0015", June: "calendar-model_0016", July: "calendar-model_0017", August: "calendar-model_0018", September: "calendar-model_0019", October: "calendar-model_0020", November: "calendar-model_0021", December: "calendar-model_0022" };
const SHORT_DAY_KEY = { Mon: "calendar-model_0023", Tue: "calendar-model_0024", Wed: "calendar-model_0025", Thu: "calendar-model_0026", Fri: "calendar-model_0027", Sat: "calendar-model_0028", Sun: "calendar-model_0029" };
const FULL_DAY_KEY = { Monday: "calendar-model_0030", Tuesday: "calendar-model_0031", Wednesday: "calendar-model_0032", Thursday: "calendar-model_0033", Friday: "calendar-model_0034", Saturday: "calendar-model_0035", Sunday: "calendar-model_0036" }; // i18n-allow-dynamic: values are always the literals above
const WEEKDAYS = { monday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], sunday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };

const subjectKey = (s) => str(s).trim().toLowerCase().replace(/\s+/g, " ");
const normalizeFolder = (p) => str(p).trim().replace(/^\/+|\/+$/g, "");
const COURSE_COLOR_RE = /^#[0-9a-f]{6}$/i;

/**
 * The course registry: one row per course the learner wants to keep. Names,
 * codes and folders stay readable, and credits are reused by Assignments when
 * that course has no explicit assignment credit setting.
 */
function normalizeCourseRegistry(value) {
  const out = [];
  const ids = new Set();
  for (const raw of Array.isArray(value) ? value : []) {
    const name = str(raw && raw.name).trim();
    const code = str(raw && raw.code).trim();
    if (!name && !code) continue;
    const base = (code || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
    let id = str(raw.id).trim() || base;
    let suffix = 2;
    while (ids.has(id)) id = `${base}-${suffix++}`;
    ids.add(id);
    const credits = Math.round(Number(raw.credits));
    const totalTopics = Math.round(Number(raw.totalTopics));
    const aliases = [...new Set((Array.isArray(raw.aliases) ? raw.aliases : []).map((value) => str(value).trim()).filter(Boolean))].slice(0, 50);
    out.push({
      id,
      name: name || code,
      code,
      folder: normalizeFolder(raw.folder),
      color: COURSE_COLOR_RE.test(str(raw.color).trim()) ? str(raw.color).trim().toLowerCase() : "",
      semester: str(raw.semester).trim(),
      instructor: str(raw.instructor).trim(),
      credits: Number.isFinite(credits) ? Math.max(0, Math.min(30, credits)) : 3,
      totalTopics: Number.isFinite(totalTopics) ? Math.max(0, Math.min(500, totalTopics)) : 0,
      aliases,
    });
  }
  return out;
}

/**
 * The semester transition, and nothing else: stamp `semester` on every course
 * that has none, leave labelled courses alone, and never touch a note. The
 * registry already stores the field, so this only fills it in.
 */
function rolloverCourses(value, label) {
  const stamp = str(label).trim().slice(0, 60);
  let stamped = 0;
  const courses = normalizeCourseRegistry(value).map((course) => {
    if (!stamp || course.semester) return course;
    stamped++;
    return { ...course, semester: stamp };
  });
  return { courses, stamped, skipped: courses.length - stamped };
}

function registeredCourseKeys(course) {
  return [course && course.name, course && course.code, cleanSubjectTitle(course && course.name), cleanSubjectTitle(course && course.code)]
    .map(subjectKey)
    .filter(Boolean);
}

/** A course row by exact name/code, then by a code prefix such as `CHEM 101 - Lecture`. */
function findRegisteredCourse(settings, subject) {
  const key = subjectKey(subject);
  if (!key) return null;
  const clean = subjectKey(cleanSubjectTitle(subject));
  const courses = settings && Array.isArray(settings.courses) ? settings.courses : [];
  for (const course of courses) {
    if (registeredCourseKeys(course).some((candidate) => candidate === key || candidate === clean)) return course;
  }
  for (const course of courses) {
    const code = subjectKey(course.code);
    if (code && (key.startsWith(`${code} `) || key.startsWith(`${code}-`) || key.startsWith(`${code}:`))) return course;
  }
  return null;
}

function registeredCourseFolder(settings, subject) {
  const course = findRegisteredCourse(settings, subject);
  return course ? normalizeFolder(course.folder) : "";
}

function registeredCourseColor(settings, subject) {
  const course = findRegisteredCourse(settings, subject);
  return course && course.color ? course.color : "";
}

/** Merges saved settings into defaults without dropping new fields. */
function mergeCalendarSettings(saved) {
  const out = Object.assign({}, DEFAULT_CALENDAR_SETTINGS, saved && typeof saved === "object" ? saved : {});
  out.sources = (Array.isArray(out.sources) ? out.sources : [])
    .filter((s) => s && (s.type === "url" ? s.url : s.content))
    .map((s, i) => ({
      id: str(s.id) || `src${i}`,
      name: str(s.name) || (s.type === "url" ? t("calendar-model_0044") : t("calendar-model_0045")),
      type: s.type === "url" ? "url" : "file",
      path: normalizeFolder(s.path),
      url: str(s.url),
      content: str(s.content),
      hidden: s.hidden === true,
      lastSync: Number(s.lastSync) || 0,
    }));
  out.excludedSubjects = (Array.isArray(out.excludedSubjects) ? out.excludedSubjects : []).map(str).filter(Boolean);
  out.excludedKeywords = (Array.isArray(out.excludedKeywords) ? out.excludedKeywords : []).map(str).filter(Boolean);
  out.subjectFolders = plainObject(out.subjectFolders);
  out.courses = normalizeCourseRegistry(out.courses);
  out.layers = (() => {
    const raw = plainObject(out.layers);
    const layers = {};
    for (const id of ["classes", "planned", "events", "review", "tasks"]) layers[id] = raw[id] !== false;
    return layers;
  })();
  out.examOverrides = normalizeExamOverrides(out.examOverrides);
  out.eventNoteFolder = normalizeFolder(out.eventNoteFolder);
  out.classColors = plainObject(out.classColors);
  out.subjectColors = plainObject(out.subjectColors);
  out.classNames = plainObject(out.classNames);
  out.semesterStart = normalizeTermDate(out.semesterStart);
  out.semesterEnd = normalizeTermDate(out.semesterEnd);
  if (out.semesterStart && out.semesterEnd && out.semesterEnd < out.semesterStart) {
    out.semesterStart = "";
    out.semesterEnd = "";
  }
  out.readingWeeks = normalizeReadingWeeks(out.readingWeeks);
  const buffer = Math.round(Number(out.studySlotBufferMinutes));
  out.studySlotBufferMinutes = Number.isFinite(buffer) && buffer >= 0 && buffer <= 60 ? buffer : 5;
  const maxWidth = Math.round(Number(out.calendarMaxWidth));
  out.calendarMaxWidth = Number.isFinite(maxWidth) ? Math.max(0, Math.min(1600, maxWidth)) : 0;
  const gaps = out.timelineGaps && typeof out.timelineGaps === "object" ? out.timelineGaps : {};
  const gapMin = Math.round(Number(gaps.minMinutes));
  const gapMax = Math.round(Number(gaps.maxMinutes));
  out.timelineGaps = {
    enabled: gaps.enabled === true,
    style: BREAK_STYLES.includes(gaps.style) ? gaps.style : "pill",
    icon: BREAK_ICON_IDS.includes(gaps.icon) ? gaps.icon : "coffee",
    minMinutes: Number.isFinite(gapMin) && gapMin >= 1 ? gapMin : 15,
    maxMinutes: Number.isFinite(gapMax) && gapMax >= 0 ? gapMax : 0,
  };
  if (!WEEKDAYS[out.firstDayOfWeek]) out.firstDayOfWeek = "monday";
  if (!["24h", "12h"].includes(out.timeFormat)) out.timeFormat = "24h";
  if (!["YYYY-MM-DD", "DD.MM.YYYY", "DD/MM/YYYY", "MM/DD/YYYY"].includes(out.dateFormat)) out.dateFormat = "YYYY-MM-DD";
  if (!out.noteNameFormat.trim()) out.noteNameFormat = DEFAULT_CALENDAR_SETTINGS.noteNameFormat;
  if (!out.noteTemplate.trim()) out.noteTemplate = DEFAULT_NOTE_TEMPLATE;
  return out;
}

/** A strict local calendar date key, or an empty string for anything malformed. */
function normalizeTermDate(value) {
  const key = str(value).trim();
  const parsed = parseDateKey(key);
  return parsed && dateKey(parsed) === key ? key : "";
}

/** Date or inclusive date range followed by an optional label, one per line. */
function parseReadingWeekLine(line) {
  const text = str(line).trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:\s*(?:~|–|—|\.\.|\bto\b)\s*(\d{4}-\d{2}-\d{2}))?(?:\s+(.*))?$/i.exec(text);
  if (!match) return null;
  const start = normalizeTermDate(match[1]);
  const end = normalizeTermDate(match[2] || match[1]);
  if (!start || !end || end < start) return null;
  const label = str(match[3]).trim().slice(0, 80);
  return { start, end, label };
}

/** Normalizes reading-week lines/objects and drops duplicates and invalid ranges. */
function normalizeReadingWeeks(value) {
  const raw = Array.isArray(value) ? value : str(value).split(/\r?\n/);
  const out = [];
  const seen = new Set();
  for (const entry of raw) {
    const parsed =
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? parseReadingWeekLine(
            `${str(entry.start).trim()}${str(entry.end).trim() && str(entry.end).trim() !== str(entry.start).trim() ? ` ~ ${str(entry.end).trim()}` : ""}${str(entry.label).trim() ? ` ${str(entry.label).trim()}` : ""}`
          )
        : parseReadingWeekLine(entry);
    if (!parsed) continue;
    const key = `${parsed.start}|${parsed.end}|${parsed.label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(parsed);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

const termDayNumber = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;

/**
 * Week 1 starts on the configured semester start date, not on the first Monday.
 * Returns null until a start date is set, so every term feature stays inactive.
 */
function termWeekInfo(settings, key) {
  const startKey = normalizeTermDate(settings && settings.semesterStart);
  if (!startKey) return null;
  const start = parseDateKey(startKey);
  const date = parseDateKey(key);
  if (!start || !date) return null;
  const endKey = normalizeTermDate(settings && settings.semesterEnd);
  const end = endKey ? parseDateKey(endKey) : null;
  const inTerm = date >= start && (!end || date <= end);
  const week = Math.floor((termDayNumber(date) - termDayNumber(start)) / 7) + 1;
  const readingWeek = inTerm
    ? (normalizeReadingWeeks(settings && settings.readingWeeks).find((entry) => key >= entry.start && key <= entry.end) || null)
    : null;
  return { start: startKey, end: endKey, week, inTerm, readingWeek, readingLabel: readingWeek ? readingWeek.label : "" };
}

/** `Week 6`, `Week 7 · Reading week` or a clear out-of-term label. */
function termWeekLabel(info) {
  if (!info) return "";
  if (!info.inTerm) return info.end && info.start && info.week > 0 ? t("calendar-model_0039") : t("calendar-model_0040");
  const base = t("calendar-model_0041", { n: info.week });
  if (!info.readingWeek) return base;
  return t("calendar-model_0042", { base, label: info.readingLabel || t("calendar-model_0043") });
}

/**
 * Hides non-exam classes outside the configured semester. Classes inside a reading
 * week stay visible with a marker so they can be struck through, but next-class
 * selection skips them. Exams are never hidden or suspended.
 */
function applyTermWeeks(settings, events) {
  const start = normalizeTermDate(settings && settings.semesterStart);
  if (!start) return Array.isArray(events) ? events : [];
  const out = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (isExamEvent(event)) {
      out.push(event);
      continue;
    }
    const info = termWeekInfo(settings, event.dateKey);
    if (!info || !info.inTerm) continue;
    const parity = normalizeWeekParity(event.weekParity);
    if (parity && (info.week % 2 === 1 ? "odd" : "even") !== parity) continue;
    const copy = Object.assign({}, event, { termWeek: info.week });
    if (info.readingWeek) {
      copy.termReadingWeek = true;
      copy.termReadingLabel = info.readingLabel;
    }
    out.push(copy);
  }
  return out;
}

function plainObject(v) {
  const out = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, val] of Object.entries(v)) if (str(val).trim()) out[k] = str(val).trim();
  }
  return out;
}

/** Values placed into a note template; `{course}` is the same as `{subject}`. */
function noteVariables(settings, event, key) {
  const details = event.details || parseClassDetails(event.summary, event.description, event.location);
        const rawSubject = str(event.summary) || "Class"; // NOTE-FORMAT CANONICAL: written into class notes via renderNoteTemplate
  const subject = settings.cleanSubjectNames ? cleanSubjectTitle(rawSubject) : rawSubject;
  const registered = findRegisteredCourse(settings, rawSubject);
  const allDay = event.allDay === true;
  const start = event.dtstart ? formatTime(settings, event.dtstart) : "";
  const end = event.dtend ? formatTime(settings, event.dtend) : "";
  return {
    subject,
    course: subject,
    course_name: registered ? registered.name : subject,
    course_code: registered ? registered.code : "",
    semester: registered ? registered.semester : "",
    credits: registered ? registered.credits : "",
    date: formatDateValue(settings.dateFormat, key),
    iso_date: key,
    time: allDay ? "All day" : end ? `${start}–${end}` : start, // NOTE-FORMAT CANONICAL: written into class notes via renderNoteTemplate
    time_start: allDay ? "" : start,
    time_end: allDay ? "" : end,
    room: str(details.room),
    lecturer: str(details.lecturer) || (registered ? registered.instructor : ""),
    instructor: str(details.lecturer) || (registered ? registered.instructor : ""),
    type: classTypeLabel(settings, details.category),
    description: str(event.description),
    event_id: str(event.uid),
  };
}

/** Replaces `{token}` placeholders. Values lose newlines and double quotes so YAML stays valid. */
function renderNoteTemplate(template, vars) {
  return str(template).replace(/\{(\w+)\}/g, (match, token) => {
    const key = token.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(vars, key)) return match;
    return str(vars[key]).replace(/\r?\n/g, " ").replace(/"/g, "'");
  });
}

function noteFileName(settings, event, key) {
  const vars = noteVariables(settings, event, key);
  const safe = { ...vars };
  for (const k of Object.keys(safe)) safe[k] = sanitizeFileName(safe[k], "");
  const name = sanitizeFileName(renderNoteTemplate(settings.noteNameFormat || "{date} - {subject}", safe), `${key} - ${vars.subject}`);
  return `${name || key}.md`;
}

function noteContent(settings, event, key) {
  const text = renderNoteTemplate(settings.noteTemplate || DEFAULT_NOTE_TEMPLATE, noteVariables(settings, event, key));
  return text.endsWith("\n") ? text : t("calendar-model_0009", { text });
}

/** Strips characters Obsidian (and Windows) reject in a file name. */
function sanitizeFileName(name, fallback) {
  const clean = str(name)
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 120)
    .trim();
  return clean || str(fallback);
}

function formatDateValue(format, key) {
  const d = parseDateKey(key) || new Date();
  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  if (format === "DD.MM.YYYY") return `${day}.${m}.${y}`;
  if (format === "DD/MM/YYYY") return `${day}/${m}/${y}`;
  if (format === "MM/DD/YYYY") return `${m}/${day}/${y}`;
  return `${y}-${m}-${day}`;
}

function formatTime(settings, date) {
  if (!date) return "";
  const minutes = pad2(date.getMinutes());
  if (settings.timeFormat === "12h") {
    const hours = date.getHours();
    return `${hours % 12 || 12}:${minutes} ${hours < 12 ? t("calendar-model_0048") : t("calendar-model_0049")}`;
  }
  return `${pad2(date.getHours())}:${minutes}`;
}

function classTypeLabel(settings, category) {
  const id = str(category) || "inne";
  const custom = (settings.classNames || {})[id];
  if (str(custom).trim()) return str(custom).trim();
  if (id.endsWith("_egzamin")) {
    const base = CATEGORY_BY_ID[id.replace(/_egzamin$/, "")];
    return t("calendar-model_0050", { base: base ? base.label : t("calendar-model_0010") });
  }
  return (CATEGORY_BY_ID[id] || CATEGORY_BY_ID.inne).label;
}

/* --------------------------------------------------------- class details */

const LECTURER_LABELS = ["Lecturer", "Instructor", "Professor", "Teacher", "Dozent", "Lehrende", "Enseignant", "Docente", "Преподаватель", "Лектор", "教师", "老师", "讲师", "担当教員", "講師", "교수", "강사", "Prowadzący", "Wykładowca"];
const ROOM_LABELS = ["Room", "Location", "Hall", "Building", "Venue", "Raum", "Gebäude", "Hörsaal", "Salle", "Bâtiment", "Amphi", "Aula", "Edificio", "Lugar", "Аудитория", "Корпус", "Кабинет", "教室", "地点", "教学楼", "講義室", "場所", "강의실", "장소", "Sala", "Miejsce", "Budynek"];
const REMARK_LABELS = ["Remarks", "Notes", "Info", "Hinweise", "Anmerkungen", "Remarques", "Informations", "Notas", "Observaciones", "Note", "Примечания", "备注", "说明", "備考", "비고", "Uwagi", "Notatki"];
const GROUP_LABELS = ["Group", "Groups", "Section", "Gruppe", "Groupe", "Grupo", "Gruppo", "Группа", "组", "班级", "グループ", "분반", "그룹", "Grupa", "Grupy"];

/** Reads `Lecturer: A. Smith` / `Room - 204` style lines from an event description. */
function extractLabelValue(text, labels) {
  const lines = str(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    for (const label of labels) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`^${escaped}(?:[:\\s–—-]+|$)`, "i");
      if (re.test(line)) {
        const value = line.replace(re, "").trim();
        if (value) return value;
      }
    }
  }
  return "";
}

const hasAny = (text, needles) => needles.some((n) => text.includes(n));

function detectCategory(group, text) {
  if (hasAny(group, ["lekt", "lang", "sprach"]) || hasAny(text, ["lektorat", "language course", "foreign language", "sprachkurs", "cours de langue", "curso de idiomas", "lingua straniera", "иностранный язык", "外语", "語学", "어학"])) return "lektorat";
  if (hasAny(group, ["wyk", "lec", "vorl"]) || hasAny(text, ["wykład", "lecture", "vorlesung", "cours magistral", "clase magistral", "lezione", "лекция", "讲座", "理论课", "講義", "강의"])) return "wyklad";
  if (hasAny(group, ["lab", "prac", "prak"]) || /\blab\b/.test(text) || hasAny(text, ["laboratorium", "laboratory", "praktikum", "laboratorio", "лабораторная", "实验", "実習", "실습"])) return "laboratorium";
  if (hasAny(group, ["ćw", "cw", "ex", "tut", "üb"]) || hasAny(text, ["ćwiczenia", "exercises", "tutorial", "übung", "travaux dirigés", "prácticas", "esercitazione", "практика", "习题", "演習", "연습"])) return "cwiczenia";
  if (hasAny(group, ["sem"]) || hasAny(text, ["seminarium", "seminar", "séminaire", "seminario", "研讨", "ゼミ", "세미나"])) return "seminarium";
  if (hasAny(group, ["proj"]) || hasAny(text, ["projekt", "project", "projet", "proyecto", "progetto", "проект", "项目", "プロジェクト", "프로젝트"])) return "projekt";
  return "inne";
}

const EXAM_WORDS = ["egzamin", "kolokwium", "zaliczenie", "exam", "midterm", "final", "klausur", "prüfung", "examen", "partiel", "esame", "prova", "экзамен", "зачет", "сессия", "考试", "期末", "期中", "試験", "テスト", "시험", "중간고사", "기말고사"];
const NON_EXAM_PHRASES = [
  /\bfinal\s+(project|presentation|portfolio|paper|essay|review)\b/i,
  /\b(test|exam|quiz)\s+(prep|preparation|review|practice|corrections?)\b/i,
  /\b(practice|mock)\s+(test|exam|quiz)\b/i,
  /\bproject\s+(presentation|showcase)\b/i,
];

function detectExam(text) {
  const clean = str(text).replace(/\s+/g, " ").trim();
  if (NON_EXAM_PHRASES.some((re) => re.test(clean))) return false;
  if (hasAny(clean.toLowerCase(), EXAM_WORDS)) return true;
  return /\btest\b/.test(clean.toLowerCase());
}

function normalizeExamOverrides(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    const id = str(key).trim().slice(0, 240);
    if (!id) continue;
    if (raw === true || raw === "true") out[id] = true;
    else if (raw === false || raw === "false") out[id] = false;
  }
  return out;
}

function eventKey(event) {
  const date = str(event && event.dateKey).trim();
  const uid = str(event && event.uid).trim();
  return uid && date ? `${uid}|${date}` : `${str(event && event.summary).trim()}|${date}`;
}

/**
 * Class details from an event: who teaches it, where, which kind of class it is and
 * whether it is an exam. The category ids match the upstream plugin so colors and
 * custom labels keep the same meaning.
 */
function parseClassDetails(summary, description, location) {
  const desc = str(description);
  const text = `${str(summary)} ${desc}`.toLowerCase();
  const group = extractLabelValue(desc, GROUP_LABELS).toLowerCase();
  const lecturer = extractLabelValue(desc, LECTURER_LABELS);
  let room = str(location).trim();
  if (!room) room = extractLabelValue(desc, ROOM_LABELS);
  const remarks = extractLabelValue(desc, REMARK_LABELS);
  if (!room && remarks) room = remarks;
  let category = detectCategory(group, text);
  const isExam = detectExam(`${text} ${remarks.toLowerCase()}`);
  if (isExam) {
    if (category === "lektorat") category = "lektorat_egzamin";
    else if (category === "inne") category = "egzamin";
    else if (category !== "egzamin") category = `${category}_egzamin`;
  }
  return { lecturer, room, group, remarks, category, isExam };
}

const CLEAN_SUBJECT_PATTERNS = [
  /^(egzamin(\s+poprawkowy)?|kolokwium|zaliczenie|exam|retake\s+exam|klausur|prüfung|examen|partiel|test)\s*[:\-–—]\s*/gi,
  /\s*-\s*(I|II|III|1|2|3)\s*(termin|term|prüfungstermin)$/gi,
  /\s*\((wyk(ład)?|lec(ture)?|vorlesung|vl|cm)\)/gi,
  /\s*\((lab(oratorium|oratory)?|praktikum|pr|tp)\)/gi,
  /\s*\((ćw(iczenia)?|cw(iczenia)?|ex(ercises)?|tut(orial)?|übung|ue|üb|td)\)/gi,
  /\s*\((lekt(orat)?|lang(uage)?|sprachkurs)\)/gi,
  /\s*\((proj(ekt|ect)?|projet)\)/gi,
  /\s*\((sem(inarium|inar)?|séminaire)\)/gi,
  /\s*\[[WwLlCcPpSsEe]\]/g,
  /\s*-\s*(wykład|ćwiczenia|laboratorium|projekt|seminarium|lektorat|egzamin|kolokwium|zaliczenie|lecture|laboratory|exercises|tutorial|seminar|project|exam|vorlesung|übung|praktikum|klausur|cours|travaux\s+dirigés|travaux\s+pratiques|examen)/gi,
];

/** "Matematyka (WYK)" -> "Matematyka"; falls back to the raw title when nothing is left. */
function cleanSubjectTitle(rawTitle) {
  const raw = str(rawTitle).trim();
  if (!raw) return "";
  let cleaned = raw;
  for (const re of CLEAN_SUBJECT_PATTERNS) cleaned = cleaned.replace(re, "");
  cleaned = cleaned.replace(/\s{2,}/g, " ").trim();
  return cleaned || raw;
}

function classColor(settings, details, subject) {
  const registered = registeredCourseColor(settings, subject);
  if (registered) return registered;
  const category = str(details && details.category) || "inne";
  const byCategory = (settings.classColors || {})[category];
  if (byCategory) return byCategory;
  const base = category.replace(/_egzamin$/, "");
  if ((settings.classColors || {})[base]) return settings.classColors[base];
  const bySubject = (settings.subjectColors || {})[subjectKey(subject)];
  if (bySubject) return bySubject;
  return (CATEGORY_BY_ID[base] || CATEGORY_BY_ID.inne).color;
}

function isExamEvent(event, overrides) {
  const override = overrides && Object.prototype.hasOwnProperty.call(overrides, eventKey(event)) ? overrides[eventKey(event)] : undefined;
  if (override === false) return false;
  if (override === true) return true;
  if (event && event.examOverride === false) return false;
  if (event && event.examOverride === true) return true;
  if (event && event.isExam === true) return true;
  const details = event.details || parseClassDetails(event.summary, event.description, event.location);
  return details.isExam;
}

/* -------------------------------------------------------------- filtering */

/** Removes excluded subjects and keyword-matching events. Hidden sources are removed earlier. */
function visibleEvents(settings, events) {
  const excluded = new Set((settings.excludedSubjects || []).map(subjectKey).filter(Boolean));
  const words = (settings.excludedKeywords || []).map((k) => str(k).toLowerCase().trim()).filter(Boolean);
  return (events || []).filter((ev) => {
    const subject = str(ev.summary);
    if (excluded.has(subjectKey(subject)) || excluded.has(subjectKey(cleanSubjectTitle(subject)))) return false;
    if (!words.length) return true;
    const haystack = `${subject} ${str(ev.description)} ${str(ev.location)}`.toLowerCase();
    return !words.some((w) => haystack.includes(w));
  });
}

function eventsOnDay(events, key) {
  return (events || []).filter((ev) => ev.dateKey === key).sort((a, b) => a.dtstart - b.dtstart);
}

/* ----------------------------------------------------------- month layout */

/** Six weeks of cells; `firstDay` is "monday" or "sunday". */
function monthGrid(year, month, firstDay, today) {
  const start = new Date(year, month, 1);
  const offset = firstDay === "sunday" ? start.getDay() : (start.getDay() + 6) % 7;
  const todayKey = dateKey(today || new Date());
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, 1 - offset + i);
    const key = dateKey(d);
    cells.push({ date: d, key, day: d.getDate(), inMonth: d.getMonth() === month, isToday: key === todayKey });
  }
  return cells;
}

function weekdayLabels(firstDay) {
  return (WEEKDAYS[firstDay] || WEEKDAYS.monday).slice();
}

function monthLabel(year, month) {
  return t("calendar-model_0037", { month: t(MONTH_KEY[MONTHS[month]]), year }); // i18n-allow-dynamic: MONTHS[month] is always one of the MONTHS literals
}

/** `Wednesday, October 23, 2026`, the date heading the original calendar uses. */
function dayHeading(key) {
  const d = parseDateKey(key);
  if (!d) return key;
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return t("calendar-model_0038", { weekday: t(FULL_DAY_KEY[names[d.getDay()]]), month: t(MONTH_KEY[MONTHS[d.getMonth()]]), day: d.getDate(), year: d.getFullYear() }); // i18n-allow-dynamic: names index the FULL_DAY_KEY/MONTH_KEY literals
}

/** `1h 30m`, `1h` or `45m`, the label the original break marker uses. */
function gapLabel(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours > 0) return rest > 0 ? t("calendar-model_0051", { hours, rest }) : t("calendar-model_0052", { hours });
  return t("calendar-model_0053", { rest });
}

/**
 * Free periods between timed classes, from the end of one class to the start of the
 * next. Overlapping classes are merged so their shared time is not counted twice;
 * all-day events and days with fewer than two timed classes have no free periods.
 * `minMinutes` and `maxMinutes` only filter the returned slots (0 means no limit).
 */
function freeSlots(events, options) {
  const opts = options || {};
  const minMinutes = Math.max(0, Math.round(Number(opts.minMinutes) || 0));
  const maxMinutes = Math.max(0, Math.round(Number(opts.maxMinutes) || 0));
  const timed = (Array.isArray(events) ? events : [])
    .filter((ev) => !ev.allDay && ev.dtstart && ev.dtend && typeof ev.dtstart.getTime === "function" && typeof ev.dtend.getTime === "function")
    .map((ev) => [ev.dtstart.getTime(), ev.dtend.getTime()])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);
  if (timed.length < 2) return [];

  const slots = [];
  let currentEnd = timed[0][1];
  for (let i = 1; i < timed.length; i++) {
    const [start, end] = timed[i];
    if (start <= currentEnd) {
      currentEnd = Math.max(currentEnd, end);
      continue;
    }
    const minutes = Math.round((start - currentEnd) / 60000);
    if (minutes > 0 && minutes >= minMinutes && (maxMinutes === 0 || minutes <= maxMinutes)) {
      slots.push({ start: new Date(currentEnd), end: new Date(start), minutes });
    }
    currentEnd = end;
  }
  return slots;
}

/** Total unbooked minutes between the first and last timed class of the day. */
function dayFreeMinutes(events) {
  return freeSlots(events).reduce((total, slot) => total + slot.minutes, 0);
}

/**
 * Interleaves break entries with events for one day. The free periods come from the
 * same `freeSlots` engine as the header total; the settings only decide which of
 * those periods are drawn as markers.
 */
function timelineEntries(events, settings) {
  const list = (Array.isArray(events) ? events.slice() : []).sort((a, b) => {
    if (a.allDay && !b.allDay) return -1;
    if (!a.allDay && b.allDay) return 1;
    const at = a.dtstart && typeof a.dtstart.getTime === "function" ? a.dtstart.getTime() : 0;
    const bt = b.dtstart && typeof b.dtstart.getTime === "function" ? b.dtstart.getTime() : 0;
    return at - bt;
  });
  const gaps = (settings && settings.timelineGaps) || {};
  const enabled = gaps.enabled === true;
  const minMinutes = Math.max(1, Math.round(Number(gaps.minMinutes) || 15));
  const maxMinutes = Math.max(0, Math.round(Number(gaps.maxMinutes) || 0));
  const slots = enabled ? freeSlots(list, { minMinutes, maxMinutes }) : [];
  const slotByEnd = new Map(slots.map((slot) => [slot.end.getTime(), slot]));
  const entries = [];

  for (const event of list) {
    const start = event.dtstart && typeof event.dtstart.getTime === "function" ? event.dtstart : null;
    if (!event.allDay && start) {
      const slot = slotByEnd.get(start.getTime());
      if (slot) {
        slotByEnd.delete(start.getTime());
        entries.push({ kind: "gap", start: slot.start, end: slot.end, minutes: slot.minutes, nextEvent: event });
      }
    }
    entries.push({ kind: "event", event });
  }
  return entries;
}

/* ------------------------------------------------------------- countdowns */

function byStart(a, b) {
  return a.dtstart - b.dtstart;
}

/**
 * What the calendar should show at the top of the view: the class happening now,
 * otherwise the next one.
 */
function nextClassStatus(events, now) {
  const at = now || new Date();
  const timed = (events || []).filter((ev) => !ev.allDay && ev.dtstart && ev.dtend && !ev.termReadingWeek).sort(byStart);
  const ongoing = timed.find((ev) => ev.dtstart <= at && at < ev.dtend);
  if (ongoing) return { state: "ongoing", event: ongoing, startsInMs: 0, endsInMs: ongoing.dtend - at };
  const next = timed.find((ev) => ev.dtstart > at);
  if (!next) return { state: "none", event: null, startsInMs: 0, endsInMs: 0 };
  return { state: "next", event: next, startsInMs: next.dtstart - at, endsInMs: 0 };
}

/** "1 h 05 m", "12 min", "now". */
function humanizeDuration(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 1) return t("calendar-model_0054");
  if (minutes < 60) return t("calendar-model_0055", { n: minutes });
  return t("calendar-model_0056", { h: Math.floor(minutes / 60), mm: pad2(minutes % 60) });
}

function examCountdown(event, now) {
  const at = now || new Date();
  const startOfToday = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const examDay = new Date(event.dtstart.getFullYear(), event.dtstart.getMonth(), event.dtstart.getDate());
  const days = Math.round((examDay - startOfToday) / (24 * 60 * 60 * 1000));
  if (days < 0) return t("calendar-model_0057");
  if (days === 0) return t("calendar-model_0058");
  if (days === 1) return t("calendar-model_0059");
  return t("calendar-model_0060", { n: days });
}

/** Future exams, soonest first, without duplicates from recurring feeds. */
function upcomingExams(events, now, limit, overrides) {
  const at = now || new Date();
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const seen = new Set();
  const out = [];
  for (const ev of (events || []).slice().sort(byStart)) {
    if (!ev.dtstart || ev.dtstart < start || !isExamEvent(ev, overrides)) continue;
    const key = `${subjectKey(ev.summary)}|${ev.dateKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
    if (limit && out.length >= limit) break;
  }
  return out;
}

/** Whole-word/phrase test so "Calculus" does not also match "Precalculus". */
function containsPhrase(text, phrase) {
  const needle = str(phrase).trim();
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(str(text));
}

/**
 * Whether an exam belongs to a course. Exam feeds usually name the course in
 * the summary ("Calculus - Final Exam"), but some use a short code or the
 * reverse order, so accept either side of the phrase.
 */
function examMatchesCourse(event, course) {
  const clean = cleanSubjectTitle(course);
  const key = subjectKey(clean);
  if (!key) return false;
  // "MATH 221 - Linear Algebra" should match an exam called "MATH 221 Final"
  // as well as one that uses the full course name.
  const parts = clean
    .split(/\s*[-–—:/]\s*/)
    .map((part) => subjectKey(part))
    .filter((part) => part.length >= 3);
  const keys = [...new Set([key, ...parts])];
  const names = [event.summary, event.course, event.subject].map((value) => subjectKey(value)).filter(Boolean);
  return names.some((name) => keys.some((candidate) => containsPhrase(name, candidate) || containsPhrase(candidate, name)));
}

/** The soonest future exam for a course, or null when the course is unknown/no exam is scheduled. */
function nextExamForCourse(events, course, now) {
  if (!subjectKey(course)) return null;
  return upcomingExams(events, now).find((event) => examMatchesCourse(event, course)) || null;
}

/**
 * A graduated pre-exam ramp: T-14, T-7, T-3 and T-1. An item whose next review
 * would land after the exam is pulled to the next checkpoint, so a long interval
 * becomes several retrieval opportunities instead of one day-before cram. A
 * checkpoint that is already today is skipped; the attempt being recorded is
 * itself the review for that day, and forcing a second same-day review would
 * only create an immediate due item.
 */
const EXAM_CAP_DAYS = [14, 7, 3, 1];

function examReviewCap(event, now) {
  if (!event) return null;
  const at = now || new Date();
  const today = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const parsedDay = event.dateKey ? parseDateKey(event.dateKey) : null;
  const examDay = event.dtstart
    ? new Date(event.dtstart.getFullYear(), event.dtstart.getMonth(), event.dtstart.getDate())
    : parsedDay;
  if (!examDay || isNaN(examDay.getTime())) return null;
  if (examDay < today) return null;
  for (const offsetDays of EXAM_CAP_DAYS) {
    const checkpoint = new Date(examDay.getFullYear(), examDay.getMonth(), examDay.getDate() - offsetDays);
    if (checkpoint <= today) continue;
    return {
      date: dateKey(checkpoint),
      examDate: dateKey(examDay),
      name: str(event.summary).trim() || t("calendar-model_0007"),
      stage: `T-${offsetDays}`,
      offsetDays,
    };
  }
  return null;
}

/* ---------------------------------------------------- folder + note paths */

/**
 * Explicit subject mapping first, then a folder whose name matches the cleaned
 * subject (exact beats partial). Falls back to the configured note folder.
 */
function resolveSubjectFolder(settings, subject, folders, event) {
  const list = (folders || []).map(normalizeFolder).filter(Boolean);
  const key = subjectKey(subject);
  const clean = subjectKey(cleanSubjectTitle(subject));
  const registered = registeredCourseFolder(settings, subject);
  if (registered) return registered;
  for (const [mapped, folder] of Object.entries(settings.subjectFolders || {})) {
    if (subjectKey(mapped) === key || subjectKey(mapped) === clean) {
      const target = normalizeFolder(folder);
      if (target) return target; // the folder is created when the first note is written
    }
  }
  const base = normalizeFolder(settings.noteFolder);
  const scoped = base ? list.filter((f) => f === base || f.startsWith(`${base}/`)) : list;
  const pool = scoped.length ? scoped : list;
  let best = "";
  let bestScore = 0;
  for (const folder of pool) {
    const name = subjectKey(folder.split("/").pop());
    if (!name) continue;
    if (name === key || name === clean) return folder;
    if (clean.length >= 3 && name.length >= 3 && (name.includes(clean) || clean.includes(name))) {
      const score = Math.min(name.length, clean.length);
      if (score > bestScore) {
        bestScore = score;
        best = folder;
      }
    }
  }
  if (best) return best;
  return base;
}

module.exports = {
  DEFAULT_NOTE_TEMPLATE,
  DEFAULT_CALENDAR_SETTINGS,
  CLASS_CATEGORIES,
  BREAK_ICON_OPTIONS,
  MONTHS,
  subjectKey,
  normalizeFolder,
  normalizeCourseRegistry,
  rolloverCourses,
  findRegisteredCourse,
  registeredCourseFolder,
  registeredCourseColor,
  mergeCalendarSettings,
  noteVariables,
  renderNoteTemplate,
  noteFileName,
  noteContent,
  sanitizeFileName,
  formatDateValue,
  formatTime,
  classTypeLabel,
  extractLabelValue,
  parseClassDetails,
  cleanSubjectTitle,
  classColor,
  isExamEvent,
  visibleEvents,
  normalizeTermDate,
  normalizeReadingWeeks,
  termWeekInfo,
  termWeekLabel,
  applyTermWeeks,
  eventsOnDay,
  monthGrid,
  weekdayLabels,
  SHORT_DAY_KEY,
  monthLabel,
  dayHeading,
  gapLabel,
  freeSlots,
  dayFreeMinutes,
  timelineEntries,
  nextClassStatus,
  humanizeDuration,
  examCountdown,
  upcomingExams,
  examMatchesCourse,
  nextExamForCourse,
  EXAM_CAP_DAYS,
  examReviewCap,
  eventKey,
  normalizeExamOverrides,
  detectExam,
  resolveSubjectFolder,
};
