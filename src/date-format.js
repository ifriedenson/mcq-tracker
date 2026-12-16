"use strict";
/*
 * Dates in the plugin's own language, not the operating system's.
 *
 * A reader who picked Español wants "9 de diciembre de 2026", even when the
 * computer is set to English (or to a third language). Intl ships inside the
 * Obsidian runtime, so this needs no dependency and no download.
 */
const { currentLanguage, t } = require("./strings");

// Catalogue keys for the month names and short weekdays shared with the main
// calendar. They are read through t() at call time, so a live language switch
// shows the new names without a restart.
const MONTH_KEYS = [
  "calendar-model_0011", "calendar-model_0012", "calendar-model_0013", "calendar-model_0014",
  "calendar-model_0015", "calendar-model_0016", "calendar-model_0017", "calendar-model_0018",
  "calendar-model_0019", "calendar-model_0020", "calendar-model_0021", "calendar-model_0022",
];
const SHORT_DAY_KEYS = ["calendar-model_0023", "calendar-model_0024", "calendar-model_0025", "calendar-model_0026", "calendar-model_0027", "calendar-model_0028", "calendar-model_0029"]; // Mon..Sun

/** The Intl locale for one of the plugin's two languages. */
function localeFor(lang) {
  return String(lang || "").toLowerCase().startsWith("es") ? "es-ES" : "en-US";
}

/** The locale the plugin currently shows its text in. */
function activeLocale() {
  return localeFor(currentLanguage());
}

/**
 * `December 9, 2026` / `9 de diciembre de 2026` from an ISO date or a Date.
 * An unreadable value is returned as the text it came in as.
 */
function formatLongDate(value, lang) {
  const date = value instanceof Date ? value : new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return new Intl.DateTimeFormat(localeFor(lang || currentLanguage()), {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

/** `Wednesday, December 9` / `miércoles, 9 de diciembre` for a day header. */
function formatWeekdayDate(value, lang) {
  const date = value instanceof Date ? value : new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return new Intl.DateTimeFormat(localeFor(lang || currentLanguage()), {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

/** `December 2026` / `diciembre de 2026` for a month heading. */
function formatMonthYear(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  const month = t(MONTH_KEYS[date.getMonth()]); // i18n-allow-dynamic: MONTH_KEYS are shipped literal keys
  return t("calendar-model_0037", { month, year: date.getFullYear() });
}

/** Short weekday headers, Monday-first (default) or Sunday-first, in the plugin language. */
function shortWeekdayLabels(weekStartsOn) {
  const labels = SHORT_DAY_KEYS.map((key) => t(key)); // i18n-allow-dynamic: SHORT_DAY_KEYS are shipped literal keys
  return weekStartsOn === "sunday" ? [labels[6], ...labels.slice(0, 6)] : labels;
}

module.exports = { activeLocale, formatLongDate, formatMonthYear, formatWeekdayDate, localeFor, shortWeekdayLabels };
