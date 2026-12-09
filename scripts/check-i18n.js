#!/usr/bin/env node
"use strict";
/*
 * Fails the build when the two language catalogues disagree or a Spanish
 * string is missing: a missing `es` key must fail here, never print English
 * at runtime (src/strings.js throws on a missing key instead of falling
 * back). Also proves every t()/tp() call site names a shipped key and that
 * no shipped key is orphaned, and that no raw English literal is left in a
 * converted user-facing position.
 *
 * Usage: node scripts/check-i18n.js
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const en = require(path.join(root, "src", "i18n-en.js"));
const es = require(path.join(root, "src", "i18n-es.js"));

const failures = [];
const fail = (msg) => failures.push(msg);

// Values that are legitimately identical in both languages: short labels,
// symbols, brand/technical terms. Anything longer with a space must differ.
const SAME_OK = new Set([
  "OK",
  "PDF",
  "ZIP",
  "CSV",
  "PNG",
  "ICS",
  "URL",
  "JSON",
  "API",
  "AI",
  "IA",
  "AP",
  "Anki",
  "Obsidian",
  "Markdown",
  "Canvas",
  "Pomodoro",
  "Markdown",
  // Brand-plus-value templates that must stay identical.
  "AnkiConnect: {url}",
  // Code defaults mirrored verbatim (translating them would fork behavior).
  "## Captured thought\n{{thought}}",
  "Study tasks.md",
  "New block",
  "Vision OCR",
  "'{ \"schema\": 1, \"cards\": [ { \"path\": \"Cards/…md\", \"text\": \"…\" } ] }'",
  "Total: {questions} · {minutes}",
  "Again {again} · Hard {hard} · Good {good} · Easy {easy}",
  "Quiz Maker · {pack}",
  "SFC Cards · {deck}",
  "Anthropic (Claude)",
  "Together AI",
  "Google Gemini",
  "Qwen (DashScope)",
  "Auto Anki",
  "Variables: {date}, {subject}, {time}, {time_start}, {time_end}, {room}, {lecturer}, {type}.",
  "Mochi (.mochi)",
  "(cos(t), sin(t), t / 3)",
  "diagrams/cell.png or ![[cell.png]]",
  "{:version {MOCHI_VERSION}, :decks [{body}]}\\n",
  "kilobytes (KB, 1000 B)",
  "kibibytes (KiB, 1024 B)",
  "megabytes (MB, 10^6 B)",
  "mebibytes (MiB, 2^20 B)",
  "gigabytes (GB, 10^9 B)",
  "gibibytes (GiB, 2^30 B)",
  "Google Keep",
  "MCQ Tracker",
  "Spaced Everything",
  "quiz | gpt-4o-mini\ngap | provider/model",
  "---\ncard_id: c-abc123\nitem_type: card        # card | vocab\ndeck: Spanish verbs\ncourse: SPAN 101\ncard_type: basic       # basic | reversed | cloze\n---\n\n## Front\nhablar\n\n## Back\nto speak",
]);

/**
 * Every disagreement between the two complete readable catalogues. Exported so
 * a test can prove a missing Spanish key still fails the check, without
 * touching the repository files.
 */
function compareCatalogues(enTable, esTable) {
  const problems = [];
  const enKeys = Object.keys(enTable).sort();
  const esKeys = Object.keys(esTable).sort();

  for (const key of enKeys) {
    if (!Object.prototype.hasOwnProperty.call(esTable, key)) {
      problems.push(`missing Spanish value for key "${key}"`);
    }
  }
  for (const key of esKeys) {
    if (!Object.prototype.hasOwnProperty.call(enTable, key)) {
      problems.push(`orphaned Spanish key "${key}" (no English entry)`);
    }
    if (typeof esTable[key] !== "string" || !esTable[key]) {
      problems.push(`Spanish value for key "${key}" is empty`);
    }
  }

  for (const key of enKeys) {
    if (!Object.prototype.hasOwnProperty.call(esTable, key)) continue;
    if (typeof enTable[key] !== "string" || !enTable[key]) problems.push(`English value for key "${key}" is empty`);
    // A template whose only words live inside {placeholders} cannot be translated.
    const bare = enTable[key].replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "").trim();
    if (enTable[key] === esTable[key] && /[A-Za-z]{3,}.*\s/.test(bare) && bare.length >= 8 && !SAME_OK.has(enTable[key])) {
      problems.push(`key "${key}" ships the English sentence as its Spanish value: ${JSON.stringify(enTable[key]).slice(0, 80)}`);
    }
    if (/\{[A-Za-z_][A-Za-z0-9_]*\}/.test(enTable[key])) {
      const want = [...enTable[key].matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
      const got = [...String(esTable[key]).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
      if (JSON.stringify(want) !== JSON.stringify(got)) {
        problems.push(`key "${key}" placeholders differ: en {${want}} vs es {${got}}`);
      }
    }
  }

  // Plural keys travel in .one/.other pairs.
  for (const key of enKeys) {
    if (key.endsWith(".one") && !Object.prototype.hasOwnProperty.call(enTable, key.slice(0, -4) + ".other")) {
      problems.push(`plural key "${key}" has no .other sibling`);
    }
    if (key.endsWith(".other") && !Object.prototype.hasOwnProperty.call(enTable, key.slice(0, -6) + ".one")) {
      problems.push(`plural key "${key}" has no .one sibling`);
    }
  }
  return problems;
}

const enKeys = Object.keys(en).sort();
for (const problem of compareCatalogues(en, es)) fail(problem);

// Every literal t()/tp() call site names a shipped key (plurals name the stem).
const srcFiles = fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js"));
// Infrastructure files hold no user-facing copy of their own.
const INFRA = new Set(["strings.js", "i18n-en.js", "i18n-es.js"]);
const used = new Set();
// Open-only patterns: [^)]* swallows nested t()/tp() calls (the outer match
// eats the inner call through its closing paren), so only match the key.
const tRef = /(?:^|[^A-Za-z_$])t\(\s*["']([^"']+)["']/g;
const tpRef = /(?:^|[^A-Za-z_$])tp\(\s*["']([^"']+)["']/g;
for (const file of srcFiles) {
  if (INFRA.has(file)) continue;
  const text = fs.readFileSync(path.join(root, "src", file), "utf8");
  for (const m of text.matchAll(tRef)) used.add(m[1]);
  for (const m of text.matchAll(tpRef)) {
    used.add(`${m[1]}.one`);
    used.add(`${m[1]}.other`);
  }
  // Keys can also travel by name through small wrappers (graph-table's
  // syntax(key, vars)): any string literal that names a shipped key counts.
  for (const m of text.matchAll(/"([^"\n]+)"/g)) {
    if (Object.prototype.hasOwnProperty.call(en, m[1])) used.add(m[1]);
  }
  if (INFRA.has(file)) continue;
  // Non-literal lookups defeat the orphan audit. Lines carrying
  // `i18n-allow-dynamic` name keys recorded from literal call sites.
  const scanLines = text.split("\n");
  for (const m of text.matchAll(/(?:^|[^A-Za-z_$])(t|tp)\(\s*[A-Za-z_$`\d]/g)) {
    const line = scanLines[text.slice(0, m.index).split("\n").length - 1] || "";
    if (/i18n-allow-dynamic/.test(line)) continue;
    fail(`${file}: non-literal i18n lookup ${JSON.stringify(m[0].trim())}`);
  }
  // Callback parameters colliding with the strings import throw at runtime.
  // Variant A: (t)=> / (tp)=> shadowing with a literal t("/tp(" call inside
  // phones the component (import-modal folder setup). Variant B (inverse):
  // any other param name with the body phoning bare t.set/t.inputEl as if
  // t were the component (settings-tab study-commands box). Brace-match
  // every single-param arrow; nested arrow bodies belong to the inner
  // callback and are excluded from the outer body before testing.
  const arrows = [];
  for (const m of text.matchAll(/\(\s*([A-Za-z_$][\w$]*)\s*\)\s*=>/g)) {
    let i = m.index + m[0].length;
    while (text[i] === " " || text[i] === "\n" || text[i] === "\t" || text[i] === "\r") i++;
    let end = i;
    if (text[i] === "{") {
      let depth = 0;
      let j = i;
      for (; j < text.length; j++) {
        if (text[j] === "{") depth++;
        if (text[j] === "}") {
          depth--;
          if (!depth) break;
        }
      }
      end = j + 1;
    } else {
      let j = i;
      let open = 0;
      for (; j < text.length; j++) {
        if (text[j] === "(") open++;
        if (text[j] === ")") {
          if (!open) break;
          open--;
        }
        if ((text[j] === ";" || text[j] === "\n") && !open) break;
      }
      end = j;
    }
    arrows.push({ param: m[1], start: m.index, end, body: text.slice(i, end) });
  }
  const ownBody = (entry) => {
    let body = entry.body;
    for (const inner of arrows) {
      if (inner !== entry && inner.start >= entry.start && inner.end <= entry.end) {
        body = body.split(text.slice(inner.start, inner.end)).join("");
      }
    }
    return body;
  };
  for (const entry of arrows) {
    const line = scanLines[text.slice(0, entry.start).split("\n").length - 1] || "";
    const brief = JSON.stringify(line.trim().slice(0, 100));
    if (entry.param === "t" || entry.param === "tp") {
      const body = ownBody(entry);
      if (/\bt\(\s*["']/.test(body) || /\btp\(\s*["']/.test(body)) {
        fail(`${file}: callback parameter "${entry.param}" shadows the i18n import but its body calls t()/tp() (${brief}) — rename the parameter`);
      }
    } else {
      const stripped = ownBody(entry).replace(/\(\s*(t|tp)\s*\)\s*=>/g, "");
      if (/(^|[^a-zA-Z_$.])t\s*\.\s*(set|inputEl|addOption)/.test(stripped)) {
        fail(`${file}: callback parameter "${entry.param}" leaves a bare t.set/t.inputEl component call (${brief}) — use the named parameter`);
      }
    }
    // Variant C: a Setting-callback parameter phoning .get()/.set(). Setting
    // components have getValue/setValue but no .get/.set, so param.get( or
    // param.set( always means the callback shadowed an outer row spec
    // (study-tool-settings numberField). Test the full body: nested uses
    // still resolve to the shadowed component and must be caught too.
    if (/\.(addText|addTextArea|addToggle|addDropdown|addSlider)\(\s*$/.test(text.slice(0, entry.start))) {
      const err = new RegExp(`\\b${entry.param}\\.(get|set)\\(`);
      if (err.test(entry.body)) {
        const line = scanLines[text.slice(0, entry.start).split("\n").length - 1] || "";
        fail(`${file}: Setting callback parameter "${entry.param}" calls .${entry.body.match(err)[1]}() but components have no such method (${JSON.stringify(line.trim().slice(0, 100))}) — the callback shadows an outer spec, rename it`);
      }
    }
  }
}
for (const key of used) {
  if (!Object.prototype.hasOwnProperty.call(en, key)) fail(`call site names unknown key "${key}"`);
}
for (const key of enKeys) {
  if (!used.has(key)) fail(`orphaned key "${key}" (no t()/tp() call site)`);
}

// Raw literals left in converted user-facing positions. Files still awaiting
// conversion are listed in RAW_EXEMPT with their owner batch; the list must
// shrink to zero — a stale entry (file fully converted) fails too.
const RAW_EXEMPT = new Set([]);
const rawPatterns = [
  /new Notice\(\s*["'`]/,
  /\.setText\(\s*["'`]/,
  /text:\s*["'`]/,
  /\.(setName|setDesc|setPlaceholder|setButtonText|setHeading|setTooltip|setCta)\(\s*["'`]/,
  /aria-label:\s*["'`]/,
  /"aria-label":\s*["'`]/,
  /addCommand\(\{[^}\n]*name:\s*["'`]/,
  /\.addOption\([^)\n]*,\s*["'`]/,
  /\.setAttr\(\s*"(?:aria-label|title|placeholder)"\s*,\s*["'`]/,
  /\.setAttribute\(\s*"(?:aria-label|title|placeholder)"\s*,\s*["'`]/,
  /\.placeholder\s*=\s*["'`]/,
  /\.appendText\(\s*["'`]/,
  /\b(?:confirm|prompt)\(\s*["'`]/,
  /(?:addRibbonIcon|addModuleRibbon)\([^)\n]*,\s*["'`]/,
];
// A catalogue key used as a value (STATUS_LABELS maps, key registries):
// lowercase stem + underscore words, never prose (prose has spaces/capitals).
const isKeyLiteral = (lit) => /^[a-z][a-z0-9.-]*_[a-z0-9][a-z0-9_.]*$/.test(lit);
// Every rawPatterns hit whose line carries no English words of its own is
// data, not prose: empty literals, dynamic-only templates, symbols, counts.
const rawHits = (text) => {
  const hits = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    // Dynamic data compositions carry an explicit marker (same marker the
    // non-literal lookup audit honours): their words are variable names.
    if (/i18n-allow-dynamic/.test(line)) continue;
    for (const pattern of rawPatterns) {
      const rx = new RegExp(pattern.source, "g");
      for (const m of line.matchAll(rx)) {
        const rest = line.slice(m.index + m[0].length);
        if (/^\s*t\(/.test(rest)) continue;
        // Judge the literal itself, not the code after it: attribute names
        // like cls or aria-label carry 3-letter runs but are not prose.
        const quote = m[0][m[0].length - 1];
        if (rest[0] === quote) continue; // empty literal (text: "") carries no prose
        let lit = "";
        let i = 0;
        while (i < rest.length && rest[i] !== quote) {
          if (rest[i] === "\\" && i + 1 < rest.length) { lit += "  "; i += 2; continue; }
          lit += rest[i];
          i += 1;
        }
        const words = quote === "`" ? lit.replace(/\$\{[^}]*\}/g, "") : lit;
        if (!/[A-Za-z]{3,}/.test(words)) continue;
        if (isKeyLiteral(lit)) continue; // catalogue keys travel as values
        hits.push(`${pattern} :: ${trimmed.slice(0, 120)}`);
      }
    }
  }
  return hits;
};
const hasRaw = (text) => rawHits(text).length > 0;
for (const file of srcFiles) {
  const text = fs.readFileSync(path.join(root, "src", file), "utf8");
  if (RAW_EXEMPT.has(file)) {
    if (!hasRaw(text)) fail(`${file}: converted but still exempt — remove it from RAW_EXEMPT`);
    continue;
  }
  const hits = rawHits(text);
  if (hits.length) fail(`${file}: raw English literal in a user-facing position (${hits[0]}) — convert or exempt`);
}

module.exports = { compareCatalogues };

if (require.main === module) {
  if (failures.length) {
    for (const f of failures.slice(0, 40)) console.error(`check-i18n: ${f}`);
    console.error(`check-i18n: ${failures.length} problem(s)`);
    process.exit(1);
  }
  console.log(`check-i18n: ${enKeys.length} keys, en/es agree, every key used, no raw literals.`);
}
