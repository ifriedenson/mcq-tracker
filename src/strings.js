"use strict";
/*
 * Language dispatcher for the plugin's two complete catalogues.
 *
 * `src/i18n-en.js` holds every user-facing English string, `src/i18n-es.js`
 * every Spanish one, both as flat key -> string tables built from
 * `tools/i18n-frag/*.json` by `tools/i18n-merge.mjs`. This file holds no copy
 * of its own: it requires the English table eagerly (English is the default
 * language) and the Spanish table lazily the first time Spanish is chosen,
 * through static literal requires so `scripts/check-no-dynamic-code.js`
 * stays green and the startup budget counts only this tiny dispatcher.
 *
 * There is deliberately no fallback: `t()` throws on a missing key instead
 * of printing English, so a gap fails loudly in tests instead of shipping a
 * half-translated mix. `scripts/check-i18n.js` (part of `npm run check`)
 * proves the two tables carry exactly the same keys before that can happen.
 *
 * In the repository each catalogue is the readable key -> string table. In the
 * shipped bundle `scripts/build.js` replaces it with a compressed payload, and
 * `i18n-pack.js` decodes that payload on first use. Either shape arrives here.
 */
const { unpack } = require("./i18n-pack");

let tables = { en: null, es: null };
let current = "en";

function activeTable() {
  return tables[current];
}

/** First use loads the English table (a static literal require, lazily run). */
function ensureLoaded(lang) {
  if (lang === "es") {
    if (!tables.es) tables.es = unpack(require("./i18n-es"));
  } else if (!tables.en) {
    tables.en = unpack(require("./i18n-en"));
  }
}

function lookup(key, lang) {
  ensureLoaded(lang);
  const table = tables[lang];
  if (!table) throw new Error(`mcq-tracker: language "${lang}" is not loaded`);
  if (!Object.prototype.hasOwnProperty.call(table, key)) {
    throw new Error(`mcq-tracker: missing ${lang} string for key "${key}"`);
  }
  return table[key];
}

function fill(value, vars) {
  if (!vars) return value;
  // Single braces are i18n placeholders; double braces belong to the note
  // template engine ({{date}}, {{course}}) and pass through untouched.
  return String(value).replace(/(?<!\{)\{([A-Za-z_][A-Za-z0-9_]*)\}(?!\})/g, (m, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) {
      throw new Error(`mcq-tracker: missing value for {${name}}`);
    }
    return String(vars[name]);
  });
}

/** The user-facing string for `key`, with `{name}` placeholders from `vars`. */
function t(key, vars) {
  if (typeof key !== "string" || !key) {
    throw new Error("mcq-tracker: t() needs a literal string key");
  }
  return fill(lookup(key, current), vars);
}

/**
 * Plural-aware lookup: reads `key + ".one"` for exactly 1 and
 * `key + ".other"` otherwise, with `{count}` available to both.
 */
function tp(key, count, vars) {
  if (typeof key !== "string" || !key) {
    throw new Error("mcq-tracker: tp() needs a literal string key");
  }
  if (!Number.isFinite(count)) {
    throw new Error(`mcq-tracker: tp("${key}") needs a finite count`);
  }
  const n = Math.floor(count);
  const text = lookup(n === 1 ? `${key}.one` : `${key}.other`, current);
  return fill(text, Object.assign({ count: n }, vars));
}

function normalizeLang(lang) {
  const base = String(lang || "").toLowerCase().split(/[-_]/)[0];
  return base === "es" ? "es" : "en";
}

/** Which of the two languages an Obsidian locale string asks for. */
function languageForObsidianLocale(locale) {
  return normalizeLang(locale);
}

function currentLanguage() {
  return current;
}

/** Preload a table explicitly (the first t() would load English anyway). */
function initStrings(lang) {
  ensureLoaded(lang || "en");
  return tables[lang || "en"];
}

/**
 * Switch the active language. Loading Spanish is a static literal require
 * (lazy, runs once); switching back to English needs no loading at all.
 */
function setLanguage(lang) {
  const next = normalizeLang(lang);
  if (next === "es" && !tables.es) tables.es = unpack(require("./i18n-es"));
  if (next === "en") initStrings();
  current = next;
  return current;
}

module.exports = {
  t,
  tp,
  setLanguage,
  currentLanguage,
  languageForObsidianLocale,
  initStrings,
};
