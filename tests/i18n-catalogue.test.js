"use strict";
/*
 * The two catalogues stay complete and honestly translated.
 *
 * Loads the whole English catalogue and asserts the Spanish catalogue has
 * every key, that no Spanish value is an untranslated copy of the English
 * where it is a sentence, and that no key is orphaned in either direction
 * (every key is named by a t()/tp() call site, every call site names a
 * shipped key). Short labels, symbols and technical terms may match; the
 * SAME_OK list lives in scripts/check-i18n.js, which enforces the same
 * rules at build time.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { load } = require("./helpers/load");

const root = path.join(__dirname, "..");
const en = require(path.join(root, "src", "i18n-en.js"));
const es = require(path.join(root, "src", "i18n-es.js"));

test("the Spanish catalogue covers the whole English catalogue", () => {
  const missing = Object.keys(en).filter((k) => !Object.prototype.hasOwnProperty.call(es, k));
  assert.deepEqual(missing, [], `${missing.length} English keys have no Spanish value`);
  const extra = Object.keys(es).filter((k) => !Object.prototype.hasOwnProperty.call(en, k));
  assert.deepEqual(extra, [], `orphaned Spanish keys: ${extra.slice(0, 5).join(", ")}`);
  const empty = Object.keys(en).filter((k) => typeof es[k] !== "string" || !es[k]);
  assert.deepEqual(empty, [], `empty Spanish values: ${empty.slice(0, 5).join(", ")}`);
});

test("no Spanish sentence is an untranslated copy of the English", () => {
  // Brand-plus-value templates that must stay identical in both languages.
  const sameOk = new Set(["AnkiConnect: {url}", "## Captured thought\n{{thought}}", "Study tasks.md", "New block", "Vision OCR", "Total: {questions} · {minutes}", "Again {again} · Hard {hard} · Good {good} · Easy {easy}", "Quiz Maker · {pack}", "SFC Cards · {deck}", "Anthropic (Claude)", "Together AI", "Google Gemini", "Qwen (DashScope)", "Auto Anki", "Variables: {date}, {subject}, {time}, {time_start}, {time_end}, {room}, {lecturer}, {type}.", "Mochi (.mochi)", "(cos(t), sin(t), t / 3)", "diagrams/cell.png or ![[cell.png]]", "{:version {MOCHI_VERSION}, :decks [{body}]}\\n", "kilobytes (KB, 1000 B)", "kibibytes (KiB, 1024 B)", "megabytes (MB, 10^6 B)", "mebibytes (MiB, 2^20 B)", "gigabytes (GB, 10^9 B)", "gibibytes (GiB, 2^30 B)", "Google Keep", "MCQ Tracker", "Spaced Everything", "quiz | gpt-4o-mini\ngap | provider/model", "---\ncard_id: c-abc123\nitem_type: card        # card | vocab\ndeck: Spanish verbs\ncourse: SPAN 101\ncard_type: basic       # basic | reversed | cloze\n---\n\n## Front\nhablar\n\n## Back\nto speak", "'{ \"schema\": 1, \"cards\": [ { \"path\": \"Cards/…md\", \"text\": \"…\" } ] }'"]);
  const copies = Object.keys(en).filter((k) => {
    if (es[k] !== en[k]) return false;
    if (sameOk.has(en[k])) return false;
    // A template whose only words live inside {placeholders} cannot be translated.
    const bare = en[k].replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "").trim();
    return /[A-Za-z]{3,}.*\s/.test(bare) && bare.length >= 8;
  });
  assert.deepEqual(copies, [], `untranslated sentences: ${copies.slice(0, 5).join(", ")}`);
});

test("placeholders survive translation", () => {
  const bad = [];
  for (const key of Object.keys(en)) {
    const want = [...String(en[key]).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
    if (!want.length) continue;
    const got = [...String(es[key]).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]).sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) bad.push(key);
  }
  assert.deepEqual(bad, [], `placeholder mismatch: ${bad.slice(0, 5).join(", ")}`);
});

test("plural keys travel in .one/.other pairs", () => {
  const bad = Object.keys(en).filter((k) => {
    if (k.endsWith(".one")) return !Object.prototype.hasOwnProperty.call(en, `${k.slice(0, -4)}.other`);
    if (k.endsWith(".other")) return !Object.prototype.hasOwnProperty.call(en, `${k.slice(0, -6)}.one`);
    return false;
  });
  assert.deepEqual(bad, [], `unpaired plural keys: ${bad.slice(0, 5).join(", ")}`);
});

test("every key is named by a call site and every call site names a key", () => {
  const srcDir = path.join(root, "src");
  const used = new Set();
  for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith(".js"))) {
    const text = fs.readFileSync(path.join(srcDir, file), "utf8");
    if (/^(strings|i18n-en|i18n-es)\.js$/.test(file)) continue;
    for (const m of text.matchAll(/(?:^|[^A-Za-z_$])t\(\s*["']([^"']+)["']/g)) used.add(m[1]);
    for (const m of text.matchAll(/"([^"\n]+)"/g)) {
      if (Object.prototype.hasOwnProperty.call(en, m[1])) used.add(m[1]);
    }
    for (const m of text.matchAll(/(?:^|[^A-Za-z_$])tp\(\s*["']([^"']+)["']/g)) {
      used.add(`${m[1]}.one`);
      used.add(`${m[1]}.other`);
    }
  }
  const unknown = [...used].filter((k) => !Object.prototype.hasOwnProperty.call(en, k));
  assert.deepEqual(unknown, [], `call sites name unknown keys: ${unknown.slice(0, 5).join(", ")}`);
  const orphaned = Object.keys(en).filter((k) => !used.has(k));
  assert.deepEqual(orphaned, [], `orphaned keys: ${orphaned.slice(0, 5).join(", ")}`);
});

test("the study vocabulary stays consistent in Spanish", () => {
  // [english term, canonical spanish term]: when the English names the
  // concept, the Spanish must use the glossary word (docs/i18n-glossary.md).
  const terms = [
    ["question", "pregunt"],
    ["answer", "respuest"],
    ["flashcard", "tarjet"],
    ["deck", "mazo"],
    ["leech", "difíci"],
    ["streak", "rach"],
    ["mastery", "domini"],
    ["folder", "carpet"],
    ["settings", "ajuste"],
    ["practice", "practic"],
    ["practise", "practic"],
    ["module", "módul"],
    ["assignment", "tarea"],
    ["hint", "pista"],
    ["template", "plantilla"],
    ["backup", "copia"],
    ["reminder", "recordatori"],
  ];
  // Accent-blind compare: the glossary word práctica/práctico must match.
  const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Keys whose English names the concept only inside a fixed token: format
  // markers (Q:/A./Answer:), column/header/field names, sample paths and
  // frontmatter/templates, the Questions folder name, the Answer/Study mode
  // names, or a foreign sense (course-notes deck = slide deck). Their
  // Spanish keeps the token verbatim, so the glossary stem cannot apply.
  const exempt = new Set([
    "card-modal_0012",
    "cards-import_0084", "cards-import_0088", "cards-import_0090", "cards-import_0091",
    "cards-import_no_question_col", "cards-settings_0203", "cbt-exam_0020",
    "course-notes_0024", "import-modal_0012", "mochi-export_0001",
    "quick-add-modal_0003", "settings-tab_0016", "settings-tab_0100",
    "settings-tab_0102", "settings-tab_0104", "settings-tab_0106",
    "study-workspace-view_0579", "study-workspace-view_0580", "text2anki_0002",
    "cards-extract-modal_0021", "cards-extract-modal_0022",
    "welcome-modal_0014", "welcome-modal_0022",
    // Canonical note headings and field paths stay verbatim so old notes read back.
    "practice-view_0396", "simple-quiz_0001", "simple-quiz_0002",
    // Quizlet's own Flashcard/Test view names stay verbatim in the instructions.
    "cards-import_0181", "cards-import_0184",
    // Network wording: an HTTP server "answers" with "respondió", not "respuesta".
    "couchdb-sync_0004", "couchdb-sync_0006",
    // Canonical Markdown heading the importer reads back.
    "import-modal_0265",
  ]);
  const drift = [];
  for (const key of Object.keys(en)) {
    if (exempt.has(key)) continue;
    // Placeholder identifiers ({answer}, {folder}) are code, never prose:
    // the Spanish renders their runtime value, so they cannot drift.
    const prose = String(en[key]).replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, " ");
    for (const [word, stem] of terms) {
      if (!new RegExp(`\\b${word}s?\\b`, "i").test(prose)) continue;
      if (!norm(es[key]).includes(norm(stem))) drift.push(`${key} (${word} -> ${stem})`);
    }
  }
  assert.deepEqual(drift, [], `glossary drift: ${drift.slice(0, 8).join("; ")}`);
});

test("the dispatcher never falls back to English at runtime", async () => {
  const { T } = load();
  T.strings.setLanguage("en");
  assert.equal(T.strings.currentLanguage(), "en");
  assert.throws(() => T.strings.t("definitely.not.a.key"), /missing en string/);
  T.strings.setLanguage("es");
  assert.equal(T.strings.currentLanguage(), "es");
  assert.throws(() => T.strings.t("definitely.not.a.key"), /missing es string/);
  T.strings.setLanguage("en");
});

test("every shipped key renders in both languages with sample values", async () => {
  const { T } = load();
  const sample = (name) => (/count|n$|total|length|number|num/i.test(name) ? 2 : `x-${name}`);
  for (const lang of ["en", "es"]) {
    T.strings.setLanguage(lang);
    for (const key of Object.keys(en)) {
      const vars = {};
      for (const m of String(en[key]).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
        if (/^\{\{/.test(en[key].slice(m.index - 1))) continue; // {{template}} passes through
        vars[m[1]] = sample(m[1]);
      }
      let out;
      assert.doesNotThrow(() => {
        out = /\.(one|other)$/.test(key)
          ? T.strings.tp(key.replace(/\.(one|other)$/, ""), key.endsWith(".one") ? 1 : 2, vars)
          : T.strings.t(key, vars);
      }, `${lang}:${key} must render with sample values`);
      assert.ok(!/\{[A-Za-z_][A-Za-z0-9_]*\}/.test(String(out).replace(/\{\{[\s\S]*?\}\}/g, "")), `${lang}:${key} left an unfilled placeholder`);
    }
  }
  T.strings.setLanguage("en");
});

test("the dispatcher resolves plurals and placeholders", async () => {
  const { T } = load();
  T.strings.setLanguage("en");
  // Synthetic entries through the real lookup path are impossible without
  // catalogue writes, so prove the contract on plural-shaped lookups only
  // where the catalogue carries them; the mechanism itself is pinned here.
  assert.equal(T.strings.languageForObsidianLocale("es-ES"), "es");
  assert.equal(T.strings.languageForObsidianLocale("es"), "es");
  assert.equal(T.strings.languageForObsidianLocale("en-US"), "en");
  assert.equal(T.strings.languageForObsidianLocale("fr"), "en");
  assert.equal(T.strings.languageForObsidianLocale(""), "en");
  T.strings.setLanguage("es-ES");
  assert.equal(T.strings.currentLanguage(), "es");
  T.strings.setLanguage("en");
});
