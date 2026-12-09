"use strict";
/*
 * Dates in the plugin's own language, not the operating system's.
 *
 * A reader who picked Español wants "9 de diciembre de 2026", even when the
 * computer is set to English (or to a third language). Intl ships inside the
 * Obsidian runtime, so this needs no dependency and no download.
 */
const { currentLanguage } = require("./strings");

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

module.exports = { activeLocale, formatLongDate, formatWeekdayDate, localeFor };
