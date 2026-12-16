"use strict";
/*
 * Cards and vocabulary: the note model, deck/course resolution and queue.
 *
 * A card is an ordinary Markdown note. Review state is written to the same
 * tracking properties as questions, so one scheduler (the ladder or FSRS)
 * handles both and no separate database is needed.
 */
const { str } = require("./util");
const { isDue, nextReviewTime } = require("./filters");
const { isStudyable } = require("./study-status");
const { ANSWER_MODES, GRADING_STRICTNESS, normalizeAnswerMode, normalizeStrictness, parseVariants } = require("./card-grading");
const { DEFAULT_ANKI_CONNECT, normalizeAnkiConnect } = require("./anki-connect");
const { DEFAULT_PLAIN_CARDS, inferPlainCard, normalizePlainCards, plainDeckName } = require("./plain-cards");
const { DEFAULT_SM2, normalizeSm2 } = require("./sm2");
const { adaptiveIntervalDays } = require("./card-learning");
const { DEFAULT_COUCHDB, normalizeCouchDb } = require("./couchdb-sync");
const { t, tp } = require("./strings");

const CARD_TYPES = ["basic", "reversed", "cloze", "image-occlusion"];
const CARD_TYPE_LABELS = {
  get basic() { return t("cards_0005"); },
  get reversed() { return t("cards_0006"); },
  get cloze() { return t("cards_0007"); },
  get "image-occlusion"() { return t("cards_0008"); },
};
const CARD_GRADES = ["again", "hard", "good", "easy"];
const CARD_ITEM_TYPES = ["card", "flashcard", "vocab", "vocabulary"];
const CARD_SCHEDULERS = ["ladder", "sm2", "fsrs"];
const REVEAL_ANIMATIONS = ["instant", "fade", "flip"];

const GRADE_INFO = {
  again: { label: t("cards_0001"), correct: false, conf: 0, rating: 1 },
  hard: { label: t("cards_0002"), correct: true, conf: 1, rating: 2 },
  good: { label: t("cards_0003"), correct: true, conf: 2, rating: 3 },
  easy: { label: t("cards_0004"), correct: true, conf: 3, rating: 4 },
};

const normalizeFolder = (p) => str(p).trim().replace(/^\/+|\/+$/g, "");
const lower = (v) => str(v).trim().toLowerCase();

/** Optional presentation only: instant is the safe default and never animates. */
function normalizeRevealAnimation(value) {
  const v = lower(value);
  return REVEAL_ANIMATIONS.includes(v) ? v : "instant";
}

/**
 * The one-shot class for an answer that has just been revealed, or "" for an
 * instant reveal. Reduced motion and browsers without CSS transitions always
 * fall back to instant, so the answer is never hidden by an unsupported effect.
 */
function revealAnimationClass(value, env) {
  const mode = normalizeRevealAnimation(value);
  if (mode === "instant") return "";
  const e = env || {};
  if (e.reducedMotion === true) return "";
  if (e.supportsTransition === false) return "";
  return `qt-cards-reveal-${mode}`;
}

/** Empty means inherit the global scheduler. */
function normalizeSchedulerChoice(value) {
  const v = lower(value);
  return CARD_SCHEDULERS.includes(v) ? v : "";
}

/** A deck's ladder timing. Empty means inherit the global interval list. */
function normalizeDeckIntervals(value) {
  const raw = Array.isArray(value) ? value : str(value).split(/[,\s]+/);
  const seen = new Set();
  for (const part of raw) {
    const n = Math.round(Number(part));
    if (Number.isFinite(n) && n > 0 && n <= 3650) seen.add(n);
  }
  return [...seen].sort((a, b) => a - b).slice(0, 20);
}

/** Empty (0) means inherit the global FSRS retention. */
function normalizeDeckRetention(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(0.95, Math.max(0.85, n));
}

function normalizeDecks(list) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== "object") continue;
    const name = str(raw.name).trim();
    if (!name) continue;
    const key = lower(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      folder: normalizeFolder(raw.folder),
      course: str(raw.course).trim(),
      answerMode: normalizeAnswerMode(raw.answerMode || raw.answer_mode, ""),
      gradingStrictness: normalizeStrictness(raw.gradingStrictness || raw.grading_strictness, ""),
      scheduler: normalizeSchedulerChoice(raw.scheduler),
      intervals: normalizeDeckIntervals(raw.intervals),
      fsrsRetention: normalizeDeckRetention(raw.fsrsRetention || raw.fsrs_retention),
      sm2: normalizeSm2(raw.sm2),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Merges saved card settings into defaults without dropping new fields or user data. */
function mergeCardSettings(saved, defaults) {
  const base = Object.assign(
    {
      enabled: true,
      newCardFolder: "Cards",
      defaultDeck: "General",
      reviewLimit: 20,
      order: "due",
      answerMode: "flip",
      revealAnimation: "instant",
      gradingStrictness: "standard",
      aiGrading: false,
      sameDayReviews: false,
      adaptiveFrequency: false,
      fileExplorerDue: false,
      decks: [],
      csvMappings: {},
      ankiConnect: { ...DEFAULT_ANKI_CONNECT, excalidraw: { ...DEFAULT_ANKI_CONNECT.excalidraw } },
      couchdb: { ...DEFAULT_COUCHDB },
      plainMarkdown: { ...DEFAULT_PLAIN_CARDS },
    },
    defaults || {}
  );
  const src = saved && typeof saved === "object" ? saved : {};
  const out = Object.assign({}, base, src);
  out.enabled = src.enabled !== false;
  out.newCardFolder = normalizeFolder(src.newCardFolder === undefined ? base.newCardFolder : src.newCardFolder);
  out.defaultDeck = str(src.defaultDeck === undefined ? base.defaultDeck : src.defaultDeck).trim();
  out.reviewLimit = Math.min(100, Math.max(1, Math.round(Number(src.reviewLimit) || base.reviewLimit || 20)));
  out.order = src.order === "all" ? "all" : "due";
  out.answerMode = normalizeAnswerMode(src.answerMode === undefined ? base.answerMode : src.answerMode, "flip");
  out.revealAnimation = normalizeRevealAnimation(src.revealAnimation === undefined ? base.revealAnimation : src.revealAnimation);
  out.gradingStrictness = normalizeStrictness(src.gradingStrictness === undefined ? base.gradingStrictness : src.gradingStrictness, "standard");
  out.aiGrading = src.aiGrading === true;
  out.sameDayReviews = src.sameDayReviews === true;
  out.adaptiveFrequency = src.adaptiveFrequency === true;
  out.fileExplorerDue = src.fileExplorerDue === true;
  out.decks = normalizeDecks(src.decks === undefined ? base.decks : src.decks);
  out.csvMappings = src.csvMappings && typeof src.csvMappings === "object" && !Array.isArray(src.csvMappings) ? { ...src.csvMappings } : {};
  out.ankiConnect = normalizeAnkiConnect(src.ankiConnect === undefined ? base.ankiConnect : src.ankiConnect);
  out.couchdb = normalizeCouchDb(src.couchdb === undefined ? base.couchdb : src.couchdb);
  out.plainMarkdown = normalizePlainCards(src.plainMarkdown === undefined ? base.plainMarkdown : src.plainMarkdown);
  return out;
}

function isCardNote(fm) {
  if (!fm) return false;
  const type = lower(fm.item_type || fm.type || fm.note_type);
  if (CARD_ITEM_TYPES.includes(type)) return true;
  // A card_id is enough, unless the note is also a question.
  return !!(str(fm.card_id).trim() && !str(fm.question_id).trim());
}

function cardKind(fm) {
  const type = lower(fm && (fm.item_type || fm.type || fm.note_type));
  return type === "vocab" || type === "vocabulary" ? "vocab" : "card";
}

function deckConfig(settings, name) {
  const key = lower(name);
  return ((settings && settings.cards && settings.cards.decks) || []).find((d) => lower(d.name) === key) || null;
}

/** Effective deck: explicit property, then the deck whose folder contains the note, then the configured default. */
function deckOf(fm, settings, path) {
  const explicit = str(fm && fm.deck).trim();
  if (explicit) return explicit;
  const cards = (settings && settings.cards) || {};
  const p = normalizeFolder(path);
  let best = null;
  for (const deck of cards.decks || []) {
    const folder = normalizeFolder(deck.folder);
    if (!folder || (p !== folder && !p.startsWith(folder + "/"))) continue;
    if (!best || folder.length > best.folder.length) best = { name: deck.name, folder };
  }
  if (best) return best.name;
  const plain = cards.plainMarkdown;
  if (plain && plain.enabled === true) {
    const derived = plainDeckName(path, plain.folder, "");
    if (derived) return derived;
  }
  const root = normalizeFolder(cards.newCardFolder);
  if (root && p.startsWith(root + "/")) {
    const rest = p.slice(root.length + 1);
    const first = rest.includes("/") ? rest.slice(0, rest.indexOf("/")) : "";
    if (first) return first;
  }
  return str(cards.defaultDeck).trim() || "Unsorted";
}

/** Longest matching folder mapping wins, so a course subfolder can override its parent. */
function courseForFolder(settings, path) {
  const p = normalizeFolder(path);
  let best = null;
  const consider = (folder, course) => {
    const f = normalizeFolder(folder);
    const c = str(course).trim();
    if (!f || !c || (p !== f && !p.startsWith(f + "/"))) return;
    if (!best || f.length > best.folder.length) best = { folder: f, course: c };
  };
  for (const deck of ((settings && settings.cards && settings.cards.decks) || [])) consider(deck.folder, deck.course);
  const subjectFolders = (settings && settings.calendar && settings.calendar.subjectFolders) || {};
  for (const [course, folder] of Object.entries(subjectFolders)) consider(folder, course);
  return best ? best.course : "";
}

/** Effective course tag: the note's own value, then its deck, then the folder mapping. */
function courseOf(fm, settings, path, deckName) {
  const own = str(fm && fm.course).trim();
  if (own) return own;
  const deck = deckConfig(settings, deckName || deckOf(fm, settings, path));
  if (deck && deck.course) return deck.course;
  return courseForFolder(settings, path);
}

/** Card setting, then deck setting, then the global card default. */
function effectiveAnswerMode(fm, settings, deckName) {
  const own = normalizeAnswerMode(fm && (fm.answer_mode || fm.answerMode), "");
  if (own) return own;
  const deck = deckConfig(settings, deckName);
  if (deck && deck.answerMode) return deck.answerMode;
  return normalizeAnswerMode(settings && settings.cards && settings.cards.answerMode, "flip");
}

/** Card setting, then deck setting, then the global strictness. */
function effectiveGradingStrictness(fm, settings, deckName) {
  const own = normalizeStrictness(fm && (fm.grading_strictness || fm.gradingStrictness), "");
  if (own) return own;
  const deck = deckConfig(settings, deckName);
  if (deck && deck.gradingStrictness) return deck.gradingStrictness;
  return normalizeStrictness(settings && settings.cards && settings.cards.gradingStrictness, "standard");
}

/** Deck scheduler choice, then the global ladder/FSRS selection. */
function effectiveScheduler(settings, deckName, fm) {
  const own = normalizeSchedulerChoice(fm && (fm.scheduler || fm.card_scheduler));
  if (own) return own;
  const deck = deckConfig(settings, deckName);
  if (deck && deck.scheduler) return deck.scheduler;
  return lower(settings && settings.scheduler) === "fsrs" ? "fsrs" : "ladder";
}

/** Deck ladder timing, then the global interval list. */
function effectiveDeckIntervals(settings, deckName) {
  const deck = deckConfig(settings, deckName);
  if (deck && Array.isArray(deck.intervals) && deck.intervals.length) return deck.intervals;
  return Array.isArray(settings && settings.intervals) && settings.intervals.length ? settings.intervals : [1, 3, 7, 21, 60];
}

/** Deck FSRS retention, then the global retention. */
function effectiveFsrsRetention(settings, deckName) {
  const deck = deckConfig(settings, deckName);
  if (deck && Number(deck.fsrsRetention) > 0) return deck.fsrsRetention;
  return settings && settings.fsrsRetention;
}

/** Deck SM-2 timing with the built-in defaults filled in. */
function effectiveSm2(settings, deckName) {
  const deck = deckConfig(settings, deckName);
  return normalizeSm2(deck && deck.sm2);
}

/** Resolve every scheduler option for one deck in one place. */
function schedulerForDeck(settings, deckName, fm) {
  return {
    scheduler: effectiveScheduler(settings, deckName, fm),
    intervals: effectiveDeckIntervals(settings, deckName),
    fsrsRetention: effectiveFsrsRetention(settings, deckName),
    sm2: effectiveSm2(settings, deckName),
  };
}

/** Fill in the effective deck, course and answer settings so views and filters agree. */
function resolveCard(file, fm, settings) {
  const deck = deckOf(fm, settings, file.path);
  const occluded = lower(fm && fm.card_type) === "image-occlusion";
  return {
    file,
    fm,
    deck,
    course: courseOf(fm, settings, file.path, deck),
    kind: cardKind(fm),
    // A visual mask is a reveal card; typing a label would miss the point.
    answerMode: occluded ? "flip" : effectiveAnswerMode(fm, settings, deck),
    gradingStrictness: effectiveGradingStrictness(fm, settings, deck),
    scheduler: effectiveScheduler(settings, deck, fm),
  };
}

function headingsOf(text) {
  const out = {};
  let current = null;
  for (const line of str(text).replace(/\r\n/g, "\n").split("\n")) {
    const m = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
    if (m) {
      current = m[1].toLowerCase().replace(/[*_`]/g, "").trim();
      if (!out[current]) out[current] = [];
      continue;
    }
    if (current) out[current].push(line);
  }
  return out;
}

function firstSection(headings, names) {
  for (const name of names) {
    const body = (headings[name] || []).join("\n").trim();
    if (body) return body;
  }
  return "";
}

function cleanBody(text) {
  return str(text).replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
}

const CLOZE_RE = /==([^=\n]+)==|\{\{c?\d*::([\s\S]*?)\}\}/g;

/** A vault image path or Markdown embed both become the bare link target. */
function cleanImageLink(value) {
  let text = str(value).trim();
  const wiki = /^!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(text);
  if (wiki) text = wiki[1];
  else {
    const md = /^!\[[^\]]*\]\(([^)]+)\)$/.exec(text);
    if (md) text = md[1];
  }
  return text.trim().replace(/^<|>$/g, "");
}

function firstImage(text) {
  const wiki = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/.exec(str(text));
  if (wiki) return wiki[1].trim();
  const md = /!\[[^\]]*\]\(([^)]+)\)/.exec(str(text));
  return md ? md[1].trim() : "";
}

function percent(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}

/** Mask coordinates are percentages of the image, so they survive resizing. */
function normalizeMask(value) {
  const src = value && typeof value === "object" ? value : {};
  const x = Math.min(99, percent(src.x === undefined ? src.mask_x : src.x, 0));
  const y = Math.min(99, percent(src.y === undefined ? src.mask_y : src.y, 0));
  const w = Math.max(1, Math.min(percent(src.w === undefined ? src.mask_w : src.w, 100), 100 - x));
  const h = Math.max(1, Math.min(percent(src.h === undefined ? src.mask_h : src.h, 100), 100 - y));
  return { x, y, w, h, label: str(src.label === undefined ? src.mask_label : src.label).trim() };
}

/** One mask per line: x, y, width, height, label (all coordinates are percentages). */
function parseMaskRows(text) {
  const out = [];
  for (const line of str(text).replace(/\r\n/g, "\n").split("\n")) {
    const parts = line.split(",").map((part) => part.trim());
    if (parts.length < 5 || !parts.slice(0, 4).every((part) => part !== "" && Number.isFinite(Number(part)))) continue;
    const label = parts.slice(4).join(",").trim();
    if (!label) continue;
    out.push(normalizeMask({ x: Number(parts[0]), y: Number(parts[1]), w: Number(parts[2]), h: Number(parts[3]), label }));
  }
  return out;
}

/** The visible prompt and the hidden deletions of a cloze card. */
function parseCloze(text) {
  const answers = [];
  const prompt = str(text).replace(CLOZE_RE, (_m, a, b) => {
    answers.push(str(a || b).trim());
    return "[…]";
  });
  return { prompt: prompt.trim(), answers };
}

/**
 * Reads the note's Markdown. Basic cards use Front/Back, vocab uses
 * Term/Definition, and reversed cards swap the two at review time.
 */
function parseCardBody(text, fm) {
  const h = headingsOf(cleanBody(text));
  const kind = cardKind(fm);
  const plain = inferPlainCard(text);
  const firstValue = (keys) => {
    for (const key of keys) {
      const value = str(fm && fm[key]).trim();
      if (value) return value;
    }
    return "";
  };
  let frontExpectation =
    firstSection(h, ["front expectation", "front description", "expectation (front)", "term expectation"]) ||
    firstValue(["front_expectation", "front_description", "side1_desc", "side1Desc"]);
  let backExpectation =
    firstSection(h, ["back expectation", "back description", "expectation (back)", "definition expectation"]) ||
    firstValue(["back_expectation", "back_description", "side2_desc", "side2Desc"]);
  if (kind === "vocab") {
    const term = firstSection(h, ["term", "word", "front", "prompt"]) || str(fm.term || fm.word || fm.front).trim();
    const definition =
      firstSection(h, ["definition", "meaning", "back", "answer"]) || str(fm.definition || fm.meaning || fm.back).trim();
    return {
      kind,
      cardType: "basic",
      front: term,
      back: definition,
      prompt: term,
      answer: definition,
      example: firstSection(h, ["example", "example sentence", "usage"]) || str(fm.example).trim(),
      partOfSpeech: firstSection(h, ["part of speech", "pos"]) || str(fm.part_of_speech || fm.pos).trim(),
      language: str(fm.language || fm.lang).trim(),
      notes: firstSection(h, ["notes"]),
      frontExpectation,
      backExpectation,
      acceptedVariants: parseVariants(fm && (fm.accepted_variants || fm.answer_variants)),
    };
  }

  const declaredType = lower(fm && (fm.card_type || fm.card_type_name));
  let cardType = declaredType || "basic";
  if (!CARD_TYPES.includes(cardType)) cardType = "basic";
  let front = firstSection(h, ["front", "prompt", "question", "term"]) || str(fm.front || fm.prompt).trim();
  let back = firstSection(h, ["back", "answer", "definition", "explanation"]) || str(fm.back || fm.answer).trim();
  if (!front && !back && plain) {
    if (!declaredType) cardType = plain.cardType;
    front = plain.front;
    back = plain.back;
  }

  if (cardType === "image-occlusion") {
    const body = cleanBody(text);
    const image = cleanImageLink(fm.image || fm.image_path || fm.diagram || firstImage(body) || firstSection(h, ["image", "diagram"]));
    const label = str(fm.mask_label || fm.back || fm.answer).trim() || back || t("cards_0009");
    const prompt = front || str(fm.prompt || fm.occlusion_prompt).trim() || t("cards_0010");
    const mask = normalizeMask({
      x: fm.mask_x,
      y: fm.mask_y,
      w: fm.mask_w,
      h: fm.mask_h,
      label: fm.mask_label || label,
    });
    return {
      kind,
      cardType,
      front: prompt,
      back: label,
      prompt,
      answer: label,
      image,
      mask,
      occlusionLabel: label,
      example: "",
      partOfSpeech: "",
      language: "",
      notes: firstSection(h, ["notes"]),
      frontExpectation,
      backExpectation,
      acceptedVariants: [],
    };
  }

  let rawFront = front;
  let rawBack = back;
  if (cardType === "cloze") {
    const source = (front || back || firstSection(h, ["text"])).replace(/~~([^~\n]+)~~/g, "==$1==");
    const parsed = parseCloze(source);
    rawFront = source;
    front = parsed.prompt;
    back = parsed.answers.join(" · ");
    rawBack = back;
  } else if (cardType === "reversed") {
    const t = front;
    front = back;
    back = t;
    const expectation = frontExpectation;
    frontExpectation = backExpectation;
    backExpectation = expectation;
  }

  return {
    kind,
    cardType,
    front,
    back,
    rawFront,
    rawBack,
    prompt: front,
    answer: back,
    example: firstSection(h, ["example"]),
    partOfSpeech: "",
    language: "",
    notes: firstSection(h, ["notes"]),
    frontExpectation,
    backExpectation,
    acceptedVariants: parseVariants(fm && (fm.accepted_variants || fm.answer_variants)),
  };
}

function slugify(text, fallback) {
  const s = str(text)
    .replace(/[*_`#>[\]()]/g, "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/g, "");
  return s || fallback || t("cards_0012");
}

function newCardId(now) {
  const at = now instanceof Date && !isNaN(now.getTime()) ? now.getTime() : Date.now();
  return `c-${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const yamlString = (v) => JSON.stringify(str(v));

/** Builds a self-contained card note with tracking defaults and no hidden plugin state. */
function cardNote(input, now) {
  const data = input || {};
  const kind = data.kind === "vocab" ? "vocab" : "card";
  const deck = str(data.deck).trim() || "Unsorted";
  const course = str(data.course).trim();
  const cardType = kind === "vocab" ? "basic" : CARD_TYPES.includes(lower(data.cardType)) ? lower(data.cardType) : "basic";
  const occluded = kind !== "vocab" && cardType === "image-occlusion";
  const mask = occluded ? normalizeMask(data.mask || data) : null;
  const image = occluded ? cleanImageLink(data.image || data.image_path) : "";
  const front = str(occluded ? data.front || data.prompt || t("cards_0010") : data.front).trim();
  const back = str(occluded ? data.back || data.label || (mask && mask.label) : data.back).trim();
  const title = slugify(str(data.title).trim() || (occluded ? back : front), kind === "vocab" ? t("cards_0011") : t("cards_0012"));
  const lines = [
    "---",
    `card_id: ${yamlString(data.id || newCardId(now))}`,
    `item_type: ${kind === "vocab" ? "vocab" : "card"}`,
    `deck: ${yamlString(deck)}`,
  ];
  if (course) lines.push(`course: ${yamlString(course)}`);
  if (data.importSource) lines.push(`import_source: ${yamlString(data.importSource)}`);
  if (data.importFormat) lines.push(`import_format: ${yamlString(data.importFormat)}`);
  if (data.importedOn) lines.push(`imported_on: ${yamlString(data.importedOn)}`);
  if (data.importBatch) lines.push(`import_batch: ${yamlString(data.importBatch)}`);
  if (data.importSourceUrl) lines.push(`import_source_url: ${yamlString(data.importSourceUrl)}`);
  if (data.importKey) lines.push(`import_key: ${yamlString(data.importKey)}`);
  if (data.ankiNoteId) lines.push(`anki_note_id: ${yamlString(data.ankiNoteId)}`);
  if (data.ankiCardId) lines.push(`anki_card_id: ${yamlString(data.ankiCardId)}`);
  if (data.ankiGuid) lines.push(`anki_guid: ${yamlString(data.ankiGuid)}`);
  if (data.ankiDeck) lines.push(`anki_deck: ${yamlString(data.ankiDeck)}`);
  if (data.ankiModel) lines.push(`anki_model: ${yamlString(data.ankiModel)}`);
  if (data.ankiNoteId) {
    lines.push(
      `anki_due: ${Math.round(Number(data.ankiDue) || 0)}`,
      `anki_interval: ${Math.max(0, Math.round(Number(data.ankiInterval) || 0))}`,
      `anki_reps: ${Math.max(0, Math.round(Number(data.ankiReps) || 0))}`,
      `anki_lapses: ${Math.max(0, Math.round(Number(data.ankiLapses) || 0))}`,
      `anki_ord: ${Math.max(0, Math.round(Number(data.ankiOrd) || 0))}`
    );
  }
  if (data.sourcePdf) lines.push(`source_pdf: ${yamlString(data.sourcePdf)}`);
  if (data.sourceNote) lines.push(`source_note: ${yamlString(data.sourceNote)}`);
  if (data.lectureId) lines.push(`lecture_id: ${yamlString(data.lectureId)}`);
  if (data.lecturePath) lines.push(`lecture_path: ${yamlString(data.lecturePath)}`);
  if (data.sourcePage) lines.push(`source_page: ${yamlString(data.sourcePage)}`);
  if (data.sourceHeading) lines.push(`source_heading: ${yamlString(data.sourceHeading)}`);
  if (data.sourceQuote) lines.push(`source_quote: ${yamlString(data.sourceQuote)}`);
  if (data.sourceContext) lines.push(`source_context: ${yamlString(data.sourceContext)}`);
  if (data.sourceLink) lines.push(`source_link: ${yamlString(data.sourceLink)}`);
  if (data.aiGenerated) lines.push(`ai_generated: ${yamlString(data.aiGenerated)}`);
  if (data.aiModel) lines.push(`ai_model: ${yamlString(data.aiModel)}`);
  if (data.questionSet) lines.push(`question_set: ${yamlString(data.questionSet)}`);
  const choices = Array.isArray(data.choices) ? data.choices : [];
  for (let i = 0; i < choices.length; i++) {
    if (str(choices[i]).trim()) lines.push(`choice_${i + 1}: ${yamlString(str(choices[i]).trim())}`);
  }
  const correct = Array.isArray(data.correctChoices) ? data.correctChoices.join(",") : str(data.correctChoices).trim();
  if (correct) lines.push(`correct_choices: ${yamlString(correct)}`);
  if (Number(data.timeLimit) > 0) lines.push(`time_limit: ${Math.round(Number(data.timeLimit))}`);
  const answerMode = normalizeAnswerMode(data.answerMode, "");
  if (answerMode) lines.push(`answer_mode: ${yamlString(answerMode)}`);
  const gradingStrictness = normalizeStrictness(data.gradingStrictness, "");
  if (gradingStrictness) lines.push(`grading_strictness: ${yamlString(gradingStrictness)}`);
  const scheduler = normalizeSchedulerChoice(data.scheduler);
  if (scheduler) lines.push(`scheduler: ${yamlString(scheduler)}`);
  const variants = parseVariants(data.acceptedVariants);
  if (variants.length) {
    lines.push("accepted_variants:");
    for (const variant of variants) lines.push(`  - ${yamlString(variant)}`);
  }
  const frontExpectation = str(data.frontExpectation || data.front_expectation).trim();
  const backExpectation = str(data.backExpectation || data.back_expectation).trim();
  if (frontExpectation) lines.push(`front_expectation: ${yamlString(frontExpectation)}`);
  if (backExpectation) lines.push(`back_expectation: ${yamlString(backExpectation)}`);
  if (kind === "vocab") {
    if (data.partOfSpeech) lines.push(`part_of_speech: ${yamlString(data.partOfSpeech)}`);
    if (data.language) lines.push(`language: ${yamlString(data.language)}`);
  } else if (cardType !== "basic") {
    lines.push(`card_type: ${cardType}`);
  }
  if (occluded) {
    if (image) lines.push(`image: ${yamlString(image)}`);
    if (mask) {
      lines.push(`mask_x: ${mask.x}`, `mask_y: ${mask.y}`, `mask_w: ${mask.w}`, `mask_h: ${mask.h}`);
      if (mask.label) lines.push(`mask_label: ${yamlString(mask.label)}`);
    }
  }
  if (Array.isArray(data.tags) && data.tags.length) {
    lines.push("tags:");
    for (const tag of data.tags) if (str(tag).trim()) lines.push(`  - ${yamlString(String(tag).trim())}`);
  }
  const attempts = Math.max(0, Math.round(Number(data.attempts) || 0));
  const correctCount = Math.max(0, Math.round(Number(data.correctCount) || 0));
  const streak = Math.max(0, Math.round(Number(data.streak) || 0));
  const nextReview = str(data.nextReview || data.next_review).trim();
  lines.push(
    `attempts: ${attempts}`,
    `correct_count: ${correctCount}`,
    `streak: ${streak}`,
    `next_review: ${nextReview ? yamlString(nextReview) : '""'}`,
    'history: []',
    '---',
    '',
  );
  if (kind === "vocab") {
    lines.push("## Term", "", front, "", "## Definition", "", back);
    if (data.example) lines.push("", "## Example", "", str(data.example).trim());
    if (data.notes) lines.push("", "## Notes", "", str(data.notes).trim());
  } else {
    lines.push("## Front", "", front, "", "## Back", "", back);
    if (occluded && image) lines.push("", "## Image", "", `![[${image}]]`);
    if (data.example && !occluded) lines.push("", "## Example", "", str(data.example).trim());
    if (data.notes) lines.push("", "## Notes", "", str(data.notes).trim());
  }
  return { text: lines.join("\n") + "\n", title, deck, course, kind, cardType };
}

/** What a score button writes. The explicit rating lets FSRS use all four grades. */
function cardAttempt(grade, seconds) {
  const key = CARD_GRADES.includes(lower(grade)) ? lower(grade) : "good";
  const info = GRADE_INFO[key];
  return {
    correct: info.correct,
    conf: info.conf,
    rating: info.rating,
    grade: key,
    chosen: info.label,
    seconds: Math.max(0, Math.round(Number(seconds) || 0)),
  };
}

/** Due work first, then unseen cards. "all" keeps every card in the pool. */
function cardQueue(cards, options) {
  const opts = options || {};
  const today = opts.today || "";
  const now = opts.now instanceof Date && !isNaN(opts.now.getTime()) ? opts.now : undefined;
  const deck = lower(opts.deck);
  const course = lower(opts.course);
  let pool = (cards || []).filter((c) => {
    if (deck && deck !== "all" && lower(c.deck) !== deck) return false;
    if (course && course !== "all" && lower(c.course) !== course) return false;
    if (!isStudyable(c.fm, today)) return false;
    return opts.order === "all" || isDue(c.fm, today, now) || !Number(c.fm.attempts);
  });
  const rank = (c) => (isDue(c.fm, today, now) ? 0 : !Number(c.fm.attempts) ? 1 : 2);
  pool = pool.slice().sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    if (rank(a) === 0) {
      const at = nextReviewTime(a.fm);
      const bt = nextReviewTime(b.fm);
      if (at !== null && bt !== null && at !== bt) return at - bt;
      return str(a.fm.next_review).localeCompare(str(b.fm.next_review));
    }
    return str(a.fm.card_id).localeCompare(str(b.fm.card_id)) || a.file.path.localeCompare(b.file.path);
  });
  const limit = Math.max(1, Math.min(100, Math.round(Number(opts.limit) || 20)));
  return pool.slice(0, limit);
}

function cardStats(cards, today, now) {
  const list = Array.isArray(cards) ? cards : [];
  return {
    total: list.length,
    due: list.filter((c) => isStudyable(c.fm, today) && isDue(c.fm, today, now)).length,
    fresh: list.filter((c) => isStudyable(c.fm, today) && !Number(c.fm.attempts)).length,
  };
}

/** Configured decks plus decks discovered in notes, with per-deck counts. */
function deckSummary(cards, settings, today, now) {
  const map = new Map();
  const ensure = (name) => {
    const key = lower(name);
    if (!map.has(key)) {
      const cfg = deckConfig(settings, name);
      map.set(key, {
        name: cfg ? cfg.name : name,
        folder: cfg ? cfg.folder : "",
        course: cfg ? cfg.course : "",
        total: 0,
        due: 0,
        fresh: 0,
      });
    }
    return map.get(key);
  };
  for (const deck of ((settings && settings.cards && settings.cards.decks) || [])) ensure(deck.name);
  for (const card of Array.isArray(cards) ? cards : []) {
    const row = ensure(card.deck || "Unsorted");
    row.total++;
    if (!isStudyable(card.fm, today)) continue;
    if (isDue(card.fm, today, now)) row.due++;
    if (!Number(card.fm.attempts)) row.fresh++;
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

function courseOptions(cards) {
  const set = new Set();
  for (const card of Array.isArray(cards) ? cards : []) if (card.course) set.add(card.course);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

module.exports = {
  CARD_TYPES,
  CARD_TYPE_LABELS,
  CARD_GRADES,
  ANSWER_MODES,
  GRADING_STRICTNESS,
  GRADE_INFO,
  CARD_SCHEDULERS,
  REVEAL_ANIMATIONS,
  DEFAULT_SM2,
  normalizeFolder,
  normalizeRevealAnimation,
  revealAnimationClass,
  normalizeDeckIntervals,
  normalizeDeckRetention,
  normalizeDecks,
  effectiveScheduler,
  effectiveDeckIntervals,
  effectiveFsrsRetention,
  effectiveSm2,
  normalizeSchedulerChoice,
  schedulerForDeck,
  adaptiveIntervalDays,
  mergeCardSettings,
  isCardNote,
  cardKind,
  deckConfig,
  deckOf,
  courseForFolder,
  courseOf,
  effectiveAnswerMode,
  effectiveGradingStrictness,
  resolveCard,
  parseCloze,
  parseCardBody,
  parseMaskRows,
  cleanImageLink,
  firstImage,
  normalizeMask,
  slugify,
  newCardId,
  cardNote,
  cardAttempt,
  cardQueue,
  cardStats,
  deckSummary,
  courseOptions,
};
