"use strict";
/*
 * Bluebook-style testing tools for the Practice view.
 *
 * This module is pure data and state: it holds the official tool list used by
 * the drawer, the SAT math reference sheet, the highlight model, the option
 * eliminator, the question menu summary, zoom levels and the keyboard map.
 * Nothing here touches the DOM, so every rule can be tested directly.
 *
 * The tool list mirrors the tools College Board documents for Bluebook:
 * testing timer, calculator, reference sheet, highlights and notes, mark for
 * review, line reader, option eliminator, question menu, zoom and colour
 * contrast, plus the expanded passage view. This plugin draws its own versions;
 * no College Board or Desmos code, data or artwork is bundled.
 */

const { str } = require("./util");
const { t, tp } = require("./strings");

/* ---------------------------------------------------------------- catalogue */

/* Getter labels so a language switch reaches a panel that is already drawn. */
const BLUEBOOK_TOOLS = [
  {
    id: "timer",
    get label() { return t("practice-tools_0001"); },
    get short() { return t("practice-tools_short_timer"); },
    get description() { return t("practice-tools_desc_timer"); },
    icon: "timer",
  },
  {
    id: "eliminator",
    get label() { return t("practice-tools_0002"); },
    get short() { return t("practice-tools_short_eliminator"); },
    get description() { return t("practice-tools_desc_eliminator"); },
    icon: "strikethrough",
  },
  {
    id: "highlights",
    get label() { return t("practice-tools_0003"); },
    get short() { return t("practice-tools_short_highlights"); },
    get description() { return t("practice-tools_desc_highlights"); },
    icon: "highlighter",
  },
  {
    id: "lineReader",
    get label() { return t("practice-tools_0004"); },
    get short() { return t("practice-tools_short_linereader"); },
    get description() { return t("practice-tools_desc_linereader"); },
    icon: "scan-line",
  },
  {
    id: "calculator",
    get label() { return t("practice-tools_0005"); },
    get short() { return t("practice-tools_short_calculator"); },
    get description() { return t("practice-tools_desc_calculator"); },
    icon: "calculator",
  },
  {
    id: "reference",
    get label() { return t("practice-tools_0006"); },
    get short() { return t("practice-tools_short_reference"); },
    get description() { return t("practice-tools_desc_reference"); },
    icon: "book-open",
  },
  {
    id: "review",
    get label() { return t("practice-tools_0007"); },
    get short() { return t("practice-tools_short_flag"); },
    get description() { return t("practice-tools_desc_flag"); },
    icon: "bookmark",
  },
  {
    id: "navigator",
    get label() { return t("practice-tools_0008"); },
    get short() { return t("practice-tools_short_questions"); },
    get description() { return t("practice-tools_desc_questions"); },
    icon: "list",
  },
  {
    id: "zoom",
    get label() { return t("practice-tools_0009"); },
    get short() { return t("practice-tools_short_zoom"); },
    get description() { return t("practice-tools_desc_zoom"); },
    icon: "zoom-in",
  },
  {
    id: "contrast",
    get label() { return t("practice-tools_0010"); },
    get short() { return t("practice-tools_short_contrast"); },
    get description() { return t("practice-tools_desc_contrast"); },
    icon: "contrast",
  },
  {
    id: "expand",
    get label() { return t("practice-tools_0011"); },
    get short() { return t("practice-tools_short_expand"); },
    get description() { return t("practice-tools_desc_expand"); },
    icon: "maximize-2",
  },
  {
    id: "help",
    get label() { return t("practice-tools_0012"); },
    get short() { return t("practice-tools_short_help"); },
    get description() { return t("practice-tools_desc_help"); },
    icon: "help-circle",
  },
];

const TOOL_IDS = BLUEBOOK_TOOLS.map((tool) => tool.id).concat(["shortcuts", "assistive", "break"]);

/* --------------------------------------------------------------- shortcuts */

/** Keycaps as they read in the help panel; `practiceToolShortcut` matches them. */
const TOOL_SHORTCUTS = [
  { keys: "F1", action: "help", get label() { return t("practice-tools_0013"); } },
  { keys: "Ctrl/⌘ + Alt + C", action: "calculator", get label() { return t("practice-tools_0014"); } },
  { keys: "Ctrl/⌘ + Alt + R", action: "reference", get label() { return t("practice-tools_0015"); } },
  { keys: "Ctrl/⌘ + Alt + G", action: "navigator", get label() { return t("practice-tools_0016"); } },
  { keys: "Ctrl/⌘ + Alt + Shift + D", action: "help", get label() { return t("practice-tools_0017"); } },
  { keys: "Ctrl/⌘ + Alt + T", action: "timer", get label() { return t("practice-tools_0018"); } },
  { keys: "Ctrl/⌘ + Alt + V", action: "review", get label() { return t("practice-tools_0019"); } },
  { keys: "Ctrl/⌘ + Alt + O", action: "eliminator", get label() { return t("practice-tools_0020"); } },
  { keys: "Ctrl/⌘ + L", action: "line-reader", get label() { return t("practice-tools_0021"); } },
  { keys: "Ctrl/⌘ + H", action: "highlights", get label() { return t("practice-tools_0022"); } },
  { keys: "Ctrl/⌘ + Plus", action: "zoom-in", get label() { return t("practice-tools_0023"); } },
  { keys: "Ctrl/⌘ + Minus", action: "zoom-out", get label() { return t("practice-tools_0024"); } },
  { keys: "Ctrl/⌘ + 0", action: "zoom-reset", get label() { return t("practice-tools_0025"); } },
];

/** Modifier-free keys that belong to the question itself, never to a tool. */
function practiceToolShortcut(event) {
  if (!event) return "";
  const key = String(event.key || "").toLowerCase();
  const mod = event.ctrlKey === true || event.metaKey === true;
  const alt = event.altKey === true;
  const shift = event.shiftKey === true;
  if (key === "f1") return "help";
  if (mod && !alt && (key === "+" || key === "=")) return "zoom-in";
  if (mod && !alt && key === "-") return "zoom-out";
  if (mod && !alt && key === "0") return "zoom-reset";
  if (mod && alt) {
    if (shift && key === "d") return "help";
    if (shift) return "";
    if (key === "c") return "calculator";
    if (key === "r") return "reference";
    if (key === "g") return "navigator";
    if (key === "t") return "timer";
    if (key === "v") return "review";
    if (key === "o") return "eliminator";
    return "";
  }
  if (mod && !shift && key === "h") return "highlights";
  if (mod && !shift && key === "l") return "line-reader";
  return "";
}

/* --------------------------------------------------------------------- zoom */

const ZOOM_LEVELS = [50, 75, 90, 100, 110, 125, 150, 200];
const ZOOM_MIN = 50;
const ZOOM_MAX = 200;

function normalizeZoom(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 100;
  const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(n)));
  let best = ZOOM_LEVELS[0];
  for (const level of ZOOM_LEVELS) {
    if (Math.abs(level - clamped) < Math.abs(best - clamped)) best = level;
  }
  return best;
}

function zoomIn(value) {
  const current = normalizeZoom(value);
  return ZOOM_LEVELS.find((level) => level > current) || current;
}

function zoomOut(value) {
  const current = normalizeZoom(value);
  const lower = ZOOM_LEVELS.filter((level) => level < current);
  return lower.length ? lower[lower.length - 1] : current;
}

function zoomLabel(value) {
  return `${normalizeZoom(value)}%`;
}

/* ------------------------------------------------------------------- timer */

const TIMER_WARNING_SECONDS = 300;

/** True once, when a countdown first reaches the five-minute mark. */
function shouldWarnFive(secondsLeft, warned, totalSeconds) {
  const left = Number(secondsLeft);
  // A session that is only five minutes long starts at this warning and needs no "five minutes left" line.
  if (totalSeconds !== undefined) {
    const total = Number(totalSeconds);
    if (!Number.isFinite(total) || total <= TIMER_WARNING_SECONDS) return false;
  }
  return warned !== true && Number.isFinite(left) && left > 0 && left <= TIMER_WARNING_SECONDS;
}

/** A hidden timer stays hidden until the five-minute mark, then comes back. */
function timerVisible(hidden, secondsLeft) {
  if (hidden !== true) return true;
  const left = Number(secondsLeft);
  return Number.isFinite(left) && left <= TIMER_WARNING_SECONDS;
}

/* ----------------------------------------------------- option eliminator */

function isEliminated(letters, letter) {
  const key = str(letter).trim().toUpperCase();
  if (!key) return false;
  return !!(letters && typeof letters.has === "function" && letters.has(key));
}

/** Adds or removes a crossed-out letter. Returns true when it is now crossed out. */
function toggleEliminated(letters, letter) {
  const key = str(letter).trim().toUpperCase();
  if (!letters || typeof letters.add !== "function" || !key) return false;
  if (letters.has(key)) {
    letters.delete(key);
    return false;
  }
  letters.add(key);
  return true;
}

function clearEliminated(letters) {
  const size = letters && typeof letters.size === "number" ? letters.size : 0;
  if (letters && typeof letters.clear === "function") letters.clear();
  return size;
}

function eliminatedLetters(letters) {
  if (!letters || typeof letters.forEach !== "function") return [];
  const out = [];
  letters.forEach((letter) => out.push(letter));
  return out.sort();
}

/* --------------------------------------------------------------- highlights */

const HIGHLIGHT_COLORS = [
  { id: "yellow", get label() { return t("practice-tools_0026"); }, value: "#f6df6b" },
  { id: "green", get label() { return t("practice-tools_0027"); }, value: "#8fe3a6" },
  { id: "blue", get label() { return t("practice-tools_0028"); }, value: "#9fd2ff" },
  { id: "pink", get label() { return t("practice-tools_0029"); }, value: "#f7b2cf" },
];

const HIGHLIGHT_STYLES = ["highlight", "underline"];

function normalizeHighlightColor(value) {
  const id = str(value).trim().toLowerCase();
  return HIGHLIGHT_COLORS.some((color) => color.id === id) ? id : "yellow";
}

function normalizeHighlightStyle(value) {
  const id = str(value).trim().toLowerCase();
  return HIGHLIGHT_STYLES.includes(id) ? id : "highlight";
}

function nextHighlightId(list) {
  let max = 0;
  for (const item of Array.isArray(list) ? list : []) {
    const n = Number(String(item && item.id ? item.id : "").replace(/^hl-/, ""));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `hl-${max + 1}`;
}

/** Adds a highlight, or updates the one already covering the same text. */
function addHighlight(list, entry) {
  if (!Array.isArray(list)) return null;
  const source = entry || {};
  const quote = str(source.quote).replace(/\s+/g, " ").trim();
  if (!quote) return null;
  const section = source.section === "stimulus" ? "stimulus" : "question";
  const existing = list.find((item) => item.quote === quote && item.section === section);
  if (existing) {
    if (source.color) existing.color = normalizeHighlightColor(source.color);
    if (source.style) existing.style = normalizeHighlightStyle(source.style);
    if (typeof source.note === "string") existing.note = source.note;
    return existing;
  }
  const highlight = {
    id: nextHighlightId(list),
    quote,
    color: normalizeHighlightColor(source.color),
    style: normalizeHighlightStyle(source.style),
    note: typeof source.note === "string" ? source.note : "",
    section,
  };
  list.push(highlight);
  return highlight;
}

function updateHighlight(list, id, patch) {
  const target = Array.isArray(list) ? list.find((item) => item.id === id) : null;
  if (!target) return false;
  const next = patch || {};
  if (typeof next.note === "string") target.note = next.note;
  if (next.color) target.color = normalizeHighlightColor(next.color);
  if (next.style) target.style = normalizeHighlightStyle(next.style);
  return true;
}

function removeHighlight(list, id) {
  if (!Array.isArray(list)) return 0;
  const at = list.findIndex((item) => item.id === id);
  if (at < 0) return 0;
  list.splice(at, 1);
  return 1;
}

function highlightsForSection(list, section) {
  const name = section === "stimulus" ? "stimulus" : "question";
  return (Array.isArray(list) ? list : []).filter((item) => item.section === name);
}

/**
 * Short probe strings for one stored quote. Selections can run across several
 * rendered text nodes, so a highlight falls back to the first few words that
 * do sit inside one node.
 */
function quoteProbes(quote) {
  const full = str(quote).replace(/\s+/g, " ").trim();
  if (!full) return [];
  const out = [full];
  if (full.length > 40) out.push(full.slice(0, 40).trim());
  if (full.length > 24) out.push(full.slice(0, 24).trim());
  return out.filter((text, index) => text.length >= 4 && out.indexOf(text) === index);
}

/**
 * Non-overlapping matches for a set of quotes in one text string. Longer
 * matches win when two quotes start at the same place.
 */
function findQuoteRanges(text, quotes) {
  const hay = str(text);
  if (!hay) return [];
  const found = [];
  for (const quote of Array.isArray(quotes) ? quotes : []) {
    const probes = quoteProbes(quote);
    for (const probe of probes) {
      let from = 0;
      let at = hay.indexOf(probe, from);
      if (at < 0) continue;
      while (at >= 0) {
        found.push({ quote, match: probe, index: at, length: probe.length });
        from = at + 1;
        at = hay.indexOf(probe, from);
      }
      break;
    }
  }
  found.sort((a, b) => a.index - b.index || b.length - a.length);
  const picked = [];
  let end = -1;
  for (const range of found) {
    if (range.index < end) continue;
    picked.push(range);
    end = range.index + range.length;
  }
  return picked;
}

/* ------------------------------------------------------------ question menu */

function navigatorRows(items) {
  return (Array.isArray(items) ? items : []).map((item, index) => {
    const number = Number(item && item.number) || index + 1;
    const answered = item && item.answered === true;
    const flagged = item && item.flagged === true;
    const current = item && item.current === true;
    const status = answered ? "answered" : current ? "current" : "skipped";
    return {
      path: str(item && item.path),
      number,
      answered,
      flagged,
      current,
      status,
      label: t("practice-tools_0030", { number }),
    };
  });
}

function navigatorSummary(items) {
  const list = Array.isArray(items) ? items : [];
  let answered = 0;
  let flagged = 0;
  let skipped = 0;
  for (const item of list) {
    if (item && item.answered === true) answered++;
    else if (!(item && item.current === true)) skipped++;
    if (item && item.flagged === true) flagged++;
  }
  return { total: list.length, answered, flagged, skipped };
}

/* ---------------------------------------------------------- reference sheet */

/*
 * The standard formulas listed on the SAT math reference sheet, grouped the
 * way students look them up. Written for this plugin from standard mathematics.
 */
function satReferenceSheet() {
  return [
    {
      group: t("practice-tools_group_area"),
      items: [
        { name: t("practice-tools_name_circle_area"), formula: "A = πr²" },
        { name: t("practice-tools_name_circumference"), formula: "C = 2πr" },
        { name: t("practice-tools_name_rectangle"), formula: "A = ℓw" },
        { name: t("practice-tools_name_triangle"), formula: "A = ½bh" },
        { name: t("practice-tools_name_trapezoid"), formula: "A = ½(b₁ + b₂)h" },
        { name: t("practice-tools_name_arc"), formula: "s = (θ/360) · 2πr" },
        { name: t("practice-tools_name_sector"), formula: "A = (θ/360) · πr²" },
      ],
    },
    {
      group: t("practice-tools_group_volume"),
      items: [
        { name: t("practice-tools_name_rectsolid"), formula: "V = ℓwh" },
        { name: t("practice-tools_name_cylinder"), formula: "V = πr²h" },
        { name: t("practice-tools_name_sphere"), formula: "V = (4/3)πr³" },
        { name: t("practice-tools_name_cone"), formula: "V = (1/3)πr²h" },
        { name: t("practice-tools_name_pyramid"), formula: "V = (1/3)Bh" },
      ],
    },
    {
      group: t("practice-tools_group_triangles"),
      items: [
        { name: t("practice-tools_name_pythagoras"), formula: "a² + b² = c²" },
        { name: t("practice-tools_name_triangle45"), formula: "x, x, x√2" },
        { name: t("practice-tools_name_triangle30"), formula: "x, x√3, 2x" },
      ],
    },
    {
      group: t("practice-tools_group_angles"),
      items: [
        { name: t("practice-tools_name_angle_triangle"), formula: "180°" },
        { name: t("practice-tools_name_angle_circle"), formula: t("practice-tools_formula_angle_circle") },
        { name: t("practice-tools_name_degrees"), formula: t("practice-tools_formula_degrees") },
      ],
    },
    {
      group: t("practice-tools_group_quadratics"),
      items: [
        { name: t("practice-tools_name_quadratic"), formula: "x = (−b ± √(b² − 4ac)) / 2a" },
        { name: t("practice-tools_name_discriminant"), formula: "b² − 4ac" },
        { name: t("practice-tools_name_vertex"), formula: "x = −b / 2a" },
      ],
    },
    {
      group: t("practice-tools_group_growth"),
      items: [
        { name: t("practice-tools_name_product"), formula: "xᵃ · xᵇ = xᵃ⁺ᵇ" },
        { name: t("practice-tools_name_power"), formula: "(xᵃ)ᵇ = xᵃᵇ" },
        { name: t("practice-tools_name_growth"), formula: "y = a(1 + r)ᵗ" },
        { name: t("practice-tools_name_decay"), formula: "y = a(1 − r)ᵗ" },
      ],
    },
    {
      group: t("practice-tools_group_statistics"),
      items: [
        { name: t("practice-tools_name_mean"), formula: t("practice-tools_formula_mean") },
        { name: t("practice-tools_name_probability"), formula: t("practice-tools_formula_probability") },
        { name: t("practice-tools_name_rate"), formula: t("practice-tools_formula_rate") },
      ],
    },
  ];
}

/* --------------------------------------------------------------- directions */

function practiceToolDirections() {
  return [
    t("practice-tools_dir_flag"),
    t("practice-tools_dir_eliminator"),
    t("practice-tools_dir_highlights"),
    t("practice-tools_dir_linereader"),
    t("practice-tools_dir_local"),
  ];
}

module.exports = {
  BLUEBOOK_TOOLS,
  TOOL_IDS,
  TOOL_SHORTCUTS,
  get PRACTICE_TOOL_DIRECTIONS() { return practiceToolDirections(); },
  HIGHLIGHT_COLORS,
  HIGHLIGHT_STYLES,
  get SAT_REFERENCE_SHEET() { return satReferenceSheet(); },
  TIMER_WARNING_SECONDS,
  ZOOM_LEVELS,
  ZOOM_MAX,
  ZOOM_MIN,
  addHighlight,
  clearEliminated,
  eliminatedLetters,
  findQuoteRanges,
  highlightsForSection,
  isEliminated,
  navigatorRows,
  navigatorSummary,
  nextHighlightId,
  normalizeHighlightColor,
  normalizeHighlightStyle,
  normalizeZoom,
  practiceToolShortcut,
  quoteProbes,
  removeHighlight,
  shouldWarnFive,
  timerVisible,
  toggleEliminated,
  updateHighlight,
  zoomIn,
  zoomLabel,
  zoomOut,
};
