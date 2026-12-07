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
  "Study tasks.md",
  "New block",
  "Vision OCR",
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

const enKeys = Object.keys(en).sort();
const esKeys = Object.keys(es).sort();

for (const key of enKeys) {
  if (!Object.prototype.hasOwnProperty.call(es, key)) {
    fail(`missing Spanish value for key "${key}"`);
  }
}
for (const key of esKeys) {
  if (!Object.prototype.hasOwnProperty.call(en, key)) {
    fail(`orphaned Spanish key "${key}" (no English entry)`);
  }
  if (typeof es[key] !== "string" || !es[key]) {
    fail(`Spanish value for key "${key}" is empty`);
  }
}

for (const key of enKeys) {
  if (!Object.prototype.hasOwnProperty.call(es, key)) continue;
  if (typeof en[key] !== "string" || !en[key]) fail(`English value for key "${key}" is empty`);
  // A template whose only words live inside {placeholders} cannot be translated.
  const bare = en[key].replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "").trim();
  if (en[key] === es[key] && /[A-Za-z]{3,}.*\s/.test(bare) && bare.length >= 8 && !SAME_OK.has(en[key])) {
    fail(`key "${key}" ships the English sentence as its Spanish value: ${JSON.stringify(en[key]).slice(0, 80)}`);
  }
  if (/\{[A-Za-z_][A-Za-z0-9_]*\}/.test(en[key])) {
    const want = [...en[key].matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
    const got = [...String(es[key]).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) {
      fail(`key "${key}" placeholders differ: en {${want}} vs es {${got}}`);
    }
  }
}

// Plural keys travel in .one/.other pairs.
for (const key of enKeys) {
  if (key.endsWith(".one") && !Object.prototype.hasOwnProperty.call(en, key.slice(0, -4) + ".other")) {
    fail(`plural key "${key}" has no .other sibling`);
  }
  if (key.endsWith(".other") && !Object.prototype.hasOwnProperty.call(en, key.slice(0, -6) + ".one")) {
    fail(`plural key "${key}" has no .one sibling`);
  }
}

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
const RAW_EXEMPT = new Set([
  "agent-edit-history-modal.js",
  "agent-edit-review-modal.js",
  "agent-edit-review.js",
  "agent-view.js",
  "ai-connection-form.js",
  "ai-import-modal.js",
  "ai-tool-review-modal.js",
  "analytics-embed.js",
  "anki-connect.js",
  "assignments-modal.js",
  "assignments-view.js",
  "auto-anki-modal.js",
  "calculation-preview-modal.js",
  "calculator.js",
  "calendar-settings.js",
  "calendar-view.js",
  "canvas-kanban-view.js",
  "canvas-presentations-view.js",
  "canvas-query-view.js",
  "canvas-query.js",
  "card-archive.js",
  "card-generator-modal.js",
  "card-modal.js",
  "cards-extract-modal.js",
  "cards-import.js",
  "cards-settings.js",
  "cards-view.js",
  "cbt-exam.js",
  "chat-branches.js",
  "chat-memory-modal.js",
  "chat-panel.js",
  "chat-pdf-modal.js",
  "chat-pdf.js",
  "complex.js",
  "cornell-view.js",
  "course-health.js",
  "course-notes.js",
  "daily-quiz-settings.js",
  "document-cards.js",
  "document-review-modal.js",
  "due-queue.js",
  "epub-reader-modal.js",
  "exam-view.js",
  "flagged-answers-modal.js",
  "focus-day-view.js",
  "frq-modal.js",
  "geometry-panel.js",
  "graph-3d-panel.js",
  "hotkey-audit-modal.js",
  "hub-view.js",
  "image-occlusion-modal.js",
  "import-complete-modal.js",
  "import-health-modal.js",
  "import-modal.js",
  "local-events-view.js",
  "mixed-review.js",
  "modals.js",
  "note-review-dock.js",
  "note-review-modal.js",
  "ocr-modal.js",
  "paper-scanner.js",
  "pdf-annotation-modal.js",
  "pdf-annotator-sidebar.js",
  "pdf-editor-modal.js",
  "pdf-ink-modal.js",
  "pdf.js",
  "plugin.js",
  "pomodoro-view.js",
  "practice-view.js",
  "quick-add-modal.js",
  "quick-ask-modal.js",
  "quiz-block.js",
  "quiz-clipboard.js",
  "quiz-generator-modal.js",
  "quiz-maker.js",
  "quizport-view.js",
  "reading-companion.js",
  "reading-view.js",
  "recent-files-view.js",
  "reference-settings.js",
  "reference-view.js",
  "review-calendar-view.js",
  "review-sidebar-settings.js",
  "review-sidebar.js",
  "sat-math.js",
  "settings-global.js",
  "settings-tab.js",
  "sfc-cards.js",
  "simple-flashcards-view.js",
  "simple-note-quiz-modal.js",
  "source-recall.js",
  "spaced-everything-modal.js",
  "study-blocks.js",
  "study-map.js",
  "study-match-modal.js",
  "study-stats-view.js",
  "study-status-modal.js",
  "study-tool-settings.js",
  "study-tools-view.js",
  "study-workspace-view.js",
  "table-controls-view.js",
  "table-csv-modal.js",
  "tag-timer-view.js",
  "tally-view.js",
  "task-list-view.js",
  "text-timer-view.js",
  "today-view.js",
  "transcript-modal.js",
  "vault-search.js",
  "vector-panel.js",
  "view-helpers.js",
  "weak-spot-modal.js",
  "welcome-modal.js",
  "whats-new-modal.js",
]);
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
  /\b(?:confirm|prompt)\(\s*["'`]/,
  /(?:addRibbonIcon|addModuleRibbon)\([^)\n]*,\s*["'`]/,
];
const hasRaw = (text) => {
  const stripped = text
    .split("\n")
    .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
    .join("\n");
  return rawPatterns.some((pattern) => pattern.test(stripped));
};
for (const file of srcFiles) {
  const text = fs.readFileSync(path.join(root, "src", file), "utf8");
  if (RAW_EXEMPT.has(file)) {
    if (!hasRaw(text)) fail(`${file}: converted but still exempt — remove it from RAW_EXEMPT`);
    continue;
  }
  const stripped = text
    .split("\n")
    .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
    .join("\n");
  for (const pattern of rawPatterns) {
    const m = pattern.exec(stripped);
    if (m) {
      fail(`${file}: raw English literal in a user-facing position (${pattern}) — convert or exempt`);
      break;
    }
  }
}

if (failures.length) {
  for (const f of failures.slice(0, 40)) console.error(`check-i18n: ${f}`);
  console.error(`check-i18n: ${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`check-i18n: ${enKeys.length} keys, en/es agree, every key used, no raw literals.`);
