"use strict";
const { ItemView, Notice, Platform, setIcon } = require("obsidian");
const { VIEW_TYPE_CARDS } = require("./constants");
const { localDate, str } = require("./util");
const { CARD_TYPE_LABELS, cardQueue, cardStats, courseOptions, deckSummary, parseCardBody, revealAnimationClass } = require("./cards");
const { isDue, nextReviewTime } = require("./filters");
const { CardModal } = require("./card-modal");
const { renderMarkdownInto } = require("./view-helpers");
const { gradeTypedAnswer, resolveAnswerMode } = require("./card-grading");
const { needsAi } = require("./card-grading-ai");
const { API_PRESETS } = require("./api-client");
const { resolveApiKey } = require("./secret-keys");
const { newGradeId, pendingGradeCounts } = require("./card-grade-queue");
const { buildGraderAccuracy } = require("./card-grader-accuracy");
const { splitSourceContext } = require("./source-recall");
const { formatInterval, intervalPreviews } = require("./interval-preview");
const { cramIntervalLabel, cramPreviews, motherCramStart, motherCramTurn } = require("./cram");
const { buildRetention } = require("./analytics");
const { triageCounts, triageIssues } = require("./card-triage");

const REVIEW_KEYS = { "1": "again", "2": "hard", "3": "good", "4": "easy" };
const GRADE_LABELS = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };

/** Read the OS preference and CSS support once per reveal, with safe fallbacks. */
function revealEnvironment() {
  const win = typeof activeWindow !== "undefined" && activeWindow ? activeWindow : typeof window !== "undefined" ? window : null;
  if (!win) return { reducedMotion: false, supportsTransition: true };
  let reducedMotion = false;
  try {
    reducedMotion = typeof win.matchMedia === "function" && !!win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    reducedMotion = false;
  }
  let supportsTransition = true;
  try {
    if (win.CSS && typeof win.CSS.supports === "function") supportsTransition = win.CSS.supports("transition", "opacity 1s");
  } catch (e) {
    supportsTransition = true;
  }
  return { reducedMotion, supportsTransition };
}

/** A visible, actionable message for the browser's speech-recognition errors. */
/** Names a queued grade by the card it belongs to, so a notice never says only "the pending grade". */
function pendingGradeName(entry) {
  if (!entry) return "";
  const front = String(entry.front || entry.title || "").trim();
  if (front) return front.length > 60 ? `${front.slice(0, 57)}…` : front;
  const path = String(entry.path || "");
  return path ? path.split("/").pop().replace(/\.md$/i, "") : "";
}

function speechErrorMessage(code) {
  const reason = String(code || "").trim().toLowerCase();
  if (reason === "not-allowed" || reason === "service-not-allowed") {
    return "Microphone access was denied. Allow microphone access for Obsidian, or type the answer instead.";
  }
  if (reason === "audio-capture") return "No microphone was found. Type the answer instead.";
  if (reason === "network") return "Speech recognition could not reach its speech service. Check your connection, or type the answer instead.";
  if (reason === "no-speech") return "No speech was heard. Try the microphone again, or type the answer instead.";
  if (reason === "language-not-supported") return "This device does not support speech recognition for its current language. Type the answer instead.";
  return "The microphone could not transcribe that. Try again, or type the answer instead.";
}

class CardView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.state = "browse"; // browse | review | summary
    this.deck = "";
    this.course = "";
    this.triageOnly = false; // the "Needs review" filter
    this._triageRows = null; // filled asynchronously, because a card's text is read on demand
    this._triageKey = "";
    this.selected = new Set(); // card paths ticked for a bulk action
    this.windowSize = 40; // how many rows of the library are drawn at once
    this.queue = [];
    this.index = 0;
    this.current = null;
    this.revealed = false;
    this.busy = false;
    this.typedAnswer = "";
    this.verdict = null;
    this.suggestedGrade = "";
    this.override = false;
    this.aiChecking = false;
    this.aiError = "";
    this.pendingGrade = false;
    this.pendingGradeId = "";
    this.gradeAttemptId = "";
    this.revealEffect = "";
    this.previewSource = null;
    this.previewValues = null;
    this.previewBuilds = 0;
    this.previewCram = false;
    /* The control a repaint should hand the keyboard back to, and whether the
       view has been closed while an async read was still running. */
    this.focusKey = "";
    this.closed = false;
    this.speechFactory = null; // tests and hosts can inject a recognition boundary
    this.speechRecognition = null;
    this.speechListening = false;
    this.speechError = "";
    this.cram = false;
    this.mother = false;
    this.motherTotal = 0;
    this.session = { reviewed: 0, correct: 0, grades: { again: 0, hard: 0, good: 0, easy: 0 }, motherUnknown: 0 };
  }

  getViewType() {
    return VIEW_TYPE_CARDS;
  }

  getDisplayText() {
    return "Flashcards";
  }

  getIcon() {
    return "layers";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.closed = false;
    this.render();
    // Keyboard review: space flips, 1-4 rate. Typing in a field is left alone.
    if (typeof activeDocument.addEventListener === "function") {
      this.registerDomEvent(activeDocument, "keydown", (ev) => this.onKey(ev));
    }
  }

  md(markdown, el, path) {
    renderMarkdownInto(this.app, markdown, el, path, this);
  }

  /** Resolve a vault image to a URL the img element can display. */
  imageResourcePath(image, sourcePath) {
    const link = str(image).trim().replace(/^!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/, "$1").replace(/^!\[[^\]]*\]\(([^)]+)\)$/, "$1").trim();
    if (!link) return "";
    if (/^https?:\/\//i.test(link)) return link;
    const file = this.app.metadataCache.getFirstLinkpathDest?.(link, sourcePath) || this.app.vault.getAbstractFileByPath(link);
    if (!file || !file.path) return "";
    const adapter = this.app.vault.adapter;
    return adapter && typeof adapter.getResourcePath === "function" ? adapter.getResourcePath(file.path) : "";
  }

  /** A diagram with a percentage-positioned mask; the mask lifts on reveal. */
  renderOcclusion(front, card) {
    const body = card.body || {};
    const wrap = front.createDiv({ cls: "qt-cards-occlusion" });
    const src = this.imageResourcePath(body.image, card.file.path);
    if (!src) {
      if (body.image) this.md(`![[${body.image}]]`, wrap.createDiv({ cls: "qt-cards-occlusion-fallback" }), card.file.path);
      wrap.createDiv({
        cls: "qt-hint",
        text: body.image ? `Diagram: ${body.image}` : "This image occlusion card has no image path.",
      });
      return;
    }
    wrap.createEl("img", { cls: "qt-cards-occlusion-image", attr: { src, alt: "Occlusion diagram" } });
    const mask = body.mask || { x: 0, y: 0, w: 100, h: 100 };
    const box = wrap.createDiv({ cls: "qt-cards-occlusion-mask" });
    box.style.left = `${mask.x}%`;
    box.style.top = `${mask.y}%`;
    box.style.width = `${mask.w}%`;
    box.style.height = `${mask.h}%`;
    if (this.revealed) {
      box.addClass("is-revealed");
      box.createSpan({ cls: "qt-cards-occlusion-label", text: body.back || body.mask.label || "" });
    }
  }

  onKey(ev) {
    if (this.state !== "review" || this.busy || !this.current) return;
    const t = ev && ev.target;
    // A focused control keeps its own keys: Space on a button is a press, not a flip.
    if (t && (/^(input|textarea|select|button|a|summary|details)$/i.test(t.tagName || "") || t.isContentEditable === true)) return;
    if (ev.key === " " || ev.key === "Enter") {
      if (!this.mother && this.answerModeFor(this.current) !== "flip") return;
      ev.preventDefault();
      if (!this.revealed) this.reveal();
      return;
    }
    if (this.mother && this.revealed && (ev.key === "1" || ev.key === "2")) {
      ev.preventDefault();
      this.rateMother(ev.key === "2");
      return;
    }
    const grade = REVIEW_KEYS[ev.key];
    if (grade && this.revealed) {
      ev.preventDefault();
      this.rate(grade);
    }
  }

  /** The browser's recognition constructor, or null when this runtime has none. */
  speechSupport() {
    if (typeof this.speechFactory === "function") {
      return { available: true, create: () => this.speechFactory(), reason: "" };
    }
    const windows = [];
    try {
      if (typeof activeWindow !== "undefined" && activeWindow) windows.push(activeWindow);
    } catch (e) {
      /* no active window in this host */
    }
    try {
      if (typeof window !== "undefined" && window && !windows.includes(window)) windows.push(window);
    } catch (e) {
      /* no global window in this host */
    }
    for (const win of windows) {
      const Constructor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (typeof Constructor === "function") return { available: true, create: () => new Constructor(), reason: "" };
    }
    return {
      available: false,
      create: null,
      reason: "Speech recognition is not available in this Obsidian environment. Type the answer instead; the local check still works.",
    };
  }

  speechLanguage() {
    try {
      if (typeof navigator !== "undefined" && navigator && navigator.language) return String(navigator.language);
    } catch (e) {
      /* no navigator */
    }
    try {
      const doc = typeof activeDocument !== "undefined" ? activeDocument : null;
      const lang = doc && doc.documentElement && doc.documentElement.lang;
      if (lang) return String(lang);
    } catch (e) {
      /* no document */
    }
    return "";
  }

  stopDictation() {
    const recognition = this.speechRecognition;
    this.speechRecognition = null;
    this.speechListening = false;
    if (!recognition) return;
    recognition.onstart = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch (e) {
      /* already stopped */
    }
  }

  /** Dictate into the same editable box the typed path uses. Never grades on its own. */
  startDictation(textarea, button, hint) {
    if (!textarea || !button || !hint) return;
    if (this.speechListening) {
      this.stopDictation();
      button.setText("Dictate again");
      hint.setText("Dictation stopped. Edit the transcript, then check your answer.");
      return;
    }
    const support = this.speechSupport();
    if (!support.available) {
      button.disabled = true;
      hint.setText(support.reason);
      return;
    }
    this.stopDictation();
    let recognition;
    try {
      recognition = support.create();
    } catch (e) {
      button.disabled = true;
      hint.setText("The microphone could not start. Type the answer instead.");
      return;
    }
    if (!recognition) {
      button.disabled = true;
      hint.setText("The microphone could not start. Type the answer instead.");
      return;
    }

    const base = str(textarea.value).trim();
    let finalText = "";
    let interimText = "";
    let failed = false;
    const updateTranscript = () => {
      const spoken = [finalText, interimText].filter(Boolean).join(" ").trim();
      const combined = base && spoken ? `${base} ${spoken}` : base || spoken;
      textarea.value = combined;
      this.typedAnswer = combined;
    };

    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    const language = this.speechLanguage();
    if (language) recognition.lang = language;
    recognition.onstart = () => {
      this.speechListening = true;
      button.setText("Stop dictation");
      hint.setText("Listening… Speak your answer, then edit the transcript before checking.");
    };
    recognition.onresult = (event) => {
      const results = event && event.results ? event.results : [];
      const start = event && Number.isFinite(Number(event.resultIndex)) ? Number(event.resultIndex) : 0;
      let nextInterim = "";
      for (let i = start; i < results.length; i++) {
        const result = results[i];
        const alternative = result && result[0] ? result[0] : result;
        const text = str(alternative && alternative.transcript).trim();
        if (!text) continue;
        if (result && result.isFinal) finalText = `${finalText} ${text}`.trim();
        else nextInterim = `${nextInterim} ${text}`.trim();
      }
      interimText = nextInterim;
      updateTranscript();
    };
    recognition.onerror = (event) => {
      failed = true;
      this.speechError = speechErrorMessage(event && event.error);
      this.speechListening = false;
      button.disabled = false;
      button.setText("Try dictation again");
      hint.setText(this.speechError);
    };
    recognition.onend = () => {
      this.speechListening = false;
      if (this.speechRecognition === recognition) this.speechRecognition = null;
      button.disabled = false;
      const heard = !!(finalText || interimText);
      button.setText(failed ? "Try dictation again" : heard ? "Dictate again" : "Dictate");
      if (!failed) {
        hint.setText(
          heard
            ? "Transcript ready. Edit it if needed, then check your answer. Audio is not recorded or uploaded by this plugin."
            : "No speech was heard. Try the microphone again, or type the answer."
        );
      }
    };

    this.speechError = "";
    this.speechRecognition = recognition;
    this.speechListening = true;
    button.setText("Stop dictation");
    hint.setText("Listening… Speak your answer, then edit the transcript before checking.");
    try {
      recognition.start();
    } catch (e) {
      this.stopDictation();
      button.disabled = false;
      button.setText("Dictate");
      hint.setText("The microphone could not start. Type the answer instead.");
    }
  }

  /** True only when the selected AI backend has enough configuration to try a grade. */
  aiCredentialsConfigured() {
    const ai = (this.plugin.settings && this.plugin.settings.ai) || {};
    if (ai.enabled !== true) return false;
    if (this.plugin.backend && this.plugin.backend() === "opencode") return !!(this.plugin.conn && this.plugin.conn().url);
    const api = ai.api || {};
    const preset = API_PRESETS[api.provider] || API_PRESETS.custom;
    if (preset && preset.noKey) return true;
    try {
      return !!resolveApiKey(this.plugin.app, api);
    } catch (e) {
      return false;
    }
  }

  /** One visible explanation for the local-only and AI-fallback paths. */
  aiGradingHint() {
    const st = (this.plugin && this.plugin.settings) || {};
    const cards = st.cards || {};
    if (cards.aiGrading !== true) {
      return "AI grading is off. This answer is checked locally on this device; the stored answer appears after you check so you can self-check.";
    }
    if (!st.ai || st.ai.enabled !== true) {
      return "No AI provider is configured, so this answer is checked locally on this device. Check it, then compare with the stored answer and rate yourself.";
    }
    if (!this.aiCredentialsConfigured()) {
      return "AI features are on, but no provider credentials are configured. This answer is checked locally; compare it with the stored answer and rate yourself.";
    }
    return "If the local check is unsure, the AI grader compares only the card front, stored answer, your answer and the strictness.";
  }

  /** Resolve Auto to type on desktop and flip on mobile. */
  answerModeFor(card) {
    if (!card) return "flip";
    if (card.body && card.body.cardType === "image-occlusion") return "flip";
    return resolveAnswerMode(card.answerMode, !!(Platform && Platform.isMobile));
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.paint();
    this.focusKey = "";
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  paint() {
    const p = this.plugin;
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-cards qt-screen" });
    if (!p.cardsEnabled || !p.cardsEnabled()) return this.renderModuleOff(root);
    if (this.state === "review") return this.renderReview(root);
    if (this.state === "summary") return this.renderSummary(root);
    this.renderBrowse(root);
  }

  renderModuleOff(root) {
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: "Flashcards are off" });
    card.createDiv({
      cls: "qt-onboard-text",
      text: "Flashcards and vocabulary are a separate module. Your notes are untouched; turn it on under Settings, Global, Modules.",
    });
    card.createEl("button", { text: "Open settings", cls: "mod-cta qt-primary" }).addEventListener("click", () =>
      this.plugin.openSettings()
    );
  }

  renderBrowse(root) {
    const p = this.plugin;
    const today = localDate();
    const now = new Date();
    const all = p.getCards();
    const stats = this.statsFor(all, today, now);
    const shown = p.filteredCards({ deck: this.deck, course: this.course });
    const pending = p.pendingCardGrades ? p.pendingCardGrades() : [];
    const pendingByPath = pendingGradeCounts(pending);

    const head = root.createDiv({ cls: "qt-screen-head" });
    head.createEl("h2", { text: "Flashcards" });
    head.createDiv({ cls: "qt-screen-subtitle", text: "Build decks, clear what is due, and keep every flashcard tied to its source note." });

    if (!all.length) {
      const empty = root.createDiv({ cls: "qt-onboard-card" });
      empty.createEl("h3", { text: "No flashcards yet" });
      empty.createDiv({
        cls: "qt-onboard-text",
        text: "Create a flashcard or a vocabulary note, or import a deck you already have. Each flashcard is a Markdown note with its own deck, course tag and review history.",
      });
      const emptyActions = empty.createDiv({ cls: "qt-row" });
      emptyActions.createEl("button", { text: "Create the first flashcard", cls: "mod-cta qt-primary" }).addEventListener("click", () =>
        this.openCardModal()
      );
      emptyActions.createEl("button", { text: "Import flashcards instead" }).addEventListener("click", () =>
        p.openCardImport({ deck: this.deck, course: this.course }, () => this.render())
      );
      return;
    }

    const dueHere = shown.filter((c) => !Number(c.fm.attempts) || isDue(c.fm, today, now)).length;
    const hero = root.createDiv({ cls: "qt-cards-hero" });
    const heroCopy = hero.createDiv({ cls: "qt-cards-hero-copy" });
    heroCopy.createDiv({ cls: "qt-cards-hero-kicker", text: dueHere ? "Review queue" : shown.length ? "Flashcard library" : "Filtered view" });
    heroCopy.createDiv({
      cls: "qt-cards-hero-title",
      text: dueHere
                  ? `${dueHere} flashcard${dueHere === 1 ? "" : "s"} ready to review`
        : shown.length
          ? `${shown.length} flashcard${shown.length === 1 ? "" : "s"} in this view`
          : "No flashcards match this view",
    });
    heroCopy.createDiv({
      cls: "qt-cards-hero-meta",
      text: dueHere
        ? "Clear the due queue first, then work through any new flashcards."
        : shown.length
          ? "Everything in this view is scheduled ahead. Start a review to browse the deck."
          : "Clear a deck or course filter, or add a flashcard to this deck.",
    });
    const start = hero.createEl("button", {
      text: dueHere ? `Start review (${dueHere})` : "Review all flashcards",
      cls: "mod-cta qt-primary qt-cards-start",
    });
    start.disabled = !shown.length;
    start.addEventListener("click", () => this.startReview(dueHere ? "due" : "all"));
    const cramStart = hero.createEl("button", { text: "Cram session", cls: "qt-cards-cram-start" });
    cramStart.disabled = !shown.length;
    cramStart.addEventListener("click", () => this.startReview("all", undefined, true));
    const motherStart = hero.createEl("button", { text: "Cram", cls: "qt-cards-mother-start" });
    motherStart.disabled = !shown.length;
    motherStart.addEventListener("click", () => this.startReview("all", undefined, false, true));
    const cramHint = root.createDiv({
      cls: "qt-hint qt-cards-cram-hint",
      attr: { id: "qt-cards-cram-hint" },
      text: "Cram session ratings: Again 3m · Hard 5m · Good 10m · Easy 1d.",
    });
    const motherHint = root.createDiv({
      cls: "qt-hint qt-cards-mother-hint",
      attr: { id: "qt-cards-mother-hint" },
      text: "Cram loops every flashcard until you know it, with only Know and Do not know. It never changes due dates.",
    });
    cramStart.setAttr("aria-describedby", "qt-cards-cram-hint");
    motherStart.setAttr("aria-describedby", "qt-cards-mother-hint");

    const tools = root.createDiv({ cls: "qt-row qt-cards-tools qt-toolbar" });
    const add = tools.createEl("button", { text: "New flashcard", cls: "mod-cta" });
    add.addEventListener("click", () => this.openCardModal());
    const occlusion = tools.createEl("button", { text: "Image occlusion" });
    occlusion.addEventListener("click", () =>
      p.openImageOcclusion({ deck: this.deck, course: this.course }, () => this.render())
    );
    const imp = tools.createEl("button", { text: "Import" });
    imp.addEventListener("click", () =>
      p.openCardImport({ deck: this.deck, course: this.course }, () => this.render())
    );
    const exp = tools.createEl("button", { text: "Export" });
    exp.addEventListener("click", () =>
      p.openCardExport({ deck: this.deck, course: this.course })
    );
    const sync = tools.createEl("button", { text: "Tag courses from folders" });
    sync.addEventListener("click", async () => {
      const n = await p.tagCardsByCourse();
      new Notice(n ? `Tagged ${n} flashcard${n === 1 ? "" : "s"} with a course.` : "Every flashcard already has a course tag.");
      this.render();
    });

    const summary = root.createDiv({ cls: "qt-cards-stats qt-summary-strip" });
    summary.createSpan({ text: `${stats.total} flashcard${stats.total === 1 ? "" : "s"}` });
    summary.createSpan({ text: `${stats.due} due` });
    summary.createSpan({ text: `${stats.fresh} new` });
    if (pending.length) {
      summary.addClass("has-pending");
      summary.createSpan({ cls: "qt-cards-pending-count", text: `${pending.length} pending` });
    }

    this.renderPendingGrades(root, pending);

    const filters = root.createDiv({ cls: "qt-cards-filters" });
    this.renderDeckPicker(filters, all, today);
    this.renderCoursePicker(filters, all);

    // Quality triage: the same deck, filtered to cards that are hard to trust.
    // Cards arrive without their parsed body, so the rows are built from the text once.
    const triage = Array.isArray(this._triageRows) ? this._triageRows : [];
    this.ensureTriage(shown);
    const triageCount = triage.length;
    const triageBar = root.createDiv({ cls: "qt-cards-filter" });
    triageBar.createSpan({ cls: "qt-cards-filter-label", text: "Quality" });
    const triageChips = triageBar.createDiv({ cls: "qt-chips" });
    const triageChip = triageChips.createEl("button", {
      text: triageCount ? `Needs review ${triageCount}` : "Needs review 0",
      cls: "qt-chip",
    });
    if (this.triageOnly) triageChip.addClass("is-selected");
    triageChip.setAttr("aria-pressed", this.triageOnly ? "true" : "false");
    triageChip.addEventListener("click", () => {
      this.triageOnly = !this.triageOnly;
      this.selected.clear();
      this.render();
    });
    if (!triageCount) triageChips.createSpan({ cls: "qt-hint", text: "No duplicates, long fronts, echoed answers or single-cloze cards." });

    root.createEl("h3", { cls: "qt-cards-heading", text: this.triageOnly ? "Needs review" : "In this view" });
    if (this.triageOnly) {
      this.renderTriageList(root, triage, shown);
      this.renderCardRetention(root, shown, today);
      this.renderGraderAccuracy(root, shown, today);
      return;
    }
    if (!shown.length) {
      root.createDiv({ cls: "qt-hint", text: "No flashcards match this deck and course. Pick another deck or clear the course filter." });
      this.renderCardRetention(root, shown, today);
      this.renderGraderAccuracy(root, shown, today);
      return;
    }
    this.renderBulkBar(root, shown);
    const list = root.createDiv({ cls: "qt-cards-list" });
    const preview = shown
      .slice()
      .sort((a, b) => {
        const at = nextReviewTime(a.fm);
        const bt = nextReviewTime(b.fm);
        if (at !== null && bt !== null && at !== bt) return at - bt;
        return str(a.fm.next_review).localeCompare(str(b.fm.next_review)) || a.file.path.localeCompare(b.file.path);
      })
      .slice(0, this.windowSize);
    for (const card of preview) {
      const row = list.createDiv({ cls: "qt-cards-row" });
      const tickWrap = row.createEl("label", { cls: "qt-cards-select-wrap" });
      const tick = tickWrap.createEl("input", {
        type: "checkbox",
        cls: "qt-cards-select",
        attr: { "aria-label": `Select ${str(card.fm.card_title || card.file.basename)}`, title: "Select for a bulk action" },
      });
      tick.checked = this.selected.has(card.file.path);
      tick.addEventListener("change", () => {
        if (tick.checked) this.selected.add(card.file.path);
        else this.selected.delete(card.file.path);
        this.render();
      });
      const main = row.createDiv({ cls: "qt-cards-row-main" });
      const rowTitle = str(card.fm.card_title || card.file.basename);
      main.createDiv({ cls: "qt-cards-row-title", text: rowTitle, attr: { title: rowTitle } });
      const kindLabel = String(card.fm && card.fm.card_type).toLowerCase() === "image-occlusion" ? CARD_TYPE_LABELS["image-occlusion"] : card.kind === "vocab" ? "Vocabulary" : "Flashcard";
      const bits = [card.deck, card.course, kindLabel].filter(Boolean);
      main.createDiv({ cls: "qt-cards-row-meta", text: bits.join(" · ") });
      const queued = pendingByPath.get(card.file.path) || 0;
      if (queued) row.createSpan({ cls: "qt-cards-pending-badge", text: queued > 1 ? `Pending ${queued}` : "Pending grade" });
      const due = !Number(card.fm.attempts) ? "New" : isDue(card.fm, today, now) ? "Due" : `Due ${str(card.fm.next_review).slice(0, 10)}`;
      row.createSpan({ cls: `qt-cards-due${due === "Due" ? " is-due" : ""}`, text: due });
      const action = row.createEl("button", { text: queued ? "Review" : "Open", cls: "qt-link" });
      action.addEventListener("click", () =>
        queued ? this.reviewCard(card) : this.app.workspace.getLeaf("tab").openFile(card.file)
      );
      const del = row.createEl("button", { text: "Delete", cls: "qt-link", attr: { title: `Delete ${card.file.path} and move it to trash. You can restore it from Obsidian's trash or sync history.`, "aria-label": `Delete flashcard ${str(card.fm.card_title || card.file.basename)}` } });
      del.addEventListener("click", async () => {
        const ok = typeof confirm === "function" ? confirm(`Delete this flashcard?\n\n${card.file.path}\n\nThe note is moved to trash. Review history on other flashcards is kept.`) : true;
        if (!ok) return;
        try {
          await this.plugin.deleteCardNote(card.file);
        } catch (e) { new Notice("Could not delete that flashcard.", 6000); return; }
        this.render();
      });
    }
    if (shown.length > preview.length) {
      const more = root.createEl("button", { text: `Show ${Math.min(this.windowSize, shown.length - preview.length)} more (${preview.length} of ${shown.length})`, cls: "qt-cards-more" });
      more.addEventListener("click", () => {
        this.windowSize += 40;
        this.render();
      });
    }

    this.renderCardRetention(root, shown, today);
    this.renderGraderAccuracy(root, shown, today);
  }

  /** Read each card's text once, parse it, and flag the ones worth fixing. */
  async ensureTriage(shown) {
    const cards = Array.isArray(shown) ? shown : [];
    const key = `${cards.length}|${cards.map((card) => card.file.path).join("|")}`;
    if (key === this._triageKey) return;
    this._triageKey = key;
    const decorated = [];
    for (const card of cards.slice(0, 800)) {
      let text = "";
      const read = this.app.vault.cachedRead || this.app.vault.read;
      try { text = read ? await read.call(this.app.vault, card.file) : ""; } catch (e) { text = ""; }
      if (!text) continue;
      decorated.push({ ...card, body: parseCardBody(text, card.fm) });
    }
    const next = triageIssues(decorated);
    const same = JSON.stringify(next) === JSON.stringify(this._triageRows || []);
    this._triageRows = next;
    if (!same && !this.closed) this.render();
  }

  /** One cardStats replay per index/today, so a re-render on every tick does not re-scan the deck. */
  statsFor(all, today, now) {
    const key = { index: this.plugin._cardIndex || null, length: all.length, today };
    const cached = this._statsCache;
    if (cached && cached.index === key.index && cached.length === key.length && cached.today === key.today) return cached.value;
    const value = cardStats(all, today, now);
    this._statsCache = { ...key, value };
    return value;
  }

  /** Bulk actions on ticked rows: tag a course, or delete with a real Undo. */
  renderBulkBar(root, shown) {
    const bar = root.createDiv({ cls: "qt-row qt-small-row qt-cards-bulk" });
    const count = this.selected.size;
    bar.createSpan({ cls: "qt-hint", text: count ? `${count} selected` : "Tick flashcards for a bulk action." });
    const all = bar.createEl("button", { text: "Select all in view", cls: "qt-link" });
    all.addEventListener("click", () => {
      this.selected = new Set(shown.map((card) => card.file.path));
      this.render();
    });
    if (!count) return;
    const clear = bar.createEl("button", { text: "Clear", cls: "qt-link" });
    clear.addEventListener("click", () => {
      this.selected.clear();
      this.render();
    });
    const tag = bar.createEl("button", { text: "Set course..." });
    tag.addEventListener("click", async () => {
      const course = typeof prompt === "function" ? prompt("Course for the selected flashcards (leave blank to clear):", this.course || "") : null;
      if (course === null) return;
      const cards = shown.filter((card) => this.selected.has(card.file.path));
      const n = await this.plugin.setCardsCourse(cards, course);
      new Notice(n ? `Tagged ${n} flashcard${n === 1 ? "" : "s"}.` : "No flashcard needed a course change.", 7000);
      this.selected.clear();
      this.render();
    });
    const del = bar.createEl("button", { text: `Delete ${count} selected`, cls: "mod-warning" });
    del.addEventListener("click", async () => {
      const cards = shown.filter((card) => this.selected.has(card.file.path));
      if (!cards.length) return;
      const ok = typeof confirm === "function" ? confirm(`Delete ${cards.length} flashcard${cards.length === 1 ? "" : "s"}?\n\nThey are moved to trash and you can Undo right away.`) : true;
      if (!ok) return;
      del.disabled = true;
      const n = await this.plugin.deleteCardsWithUndo(cards, () => this.render());
      this.selected.clear();
      new Notice(`Deleted ${n} flashcard${n === 1 ? "" : "s"}. Undo is in the notice.`, 6000);
      this.render();
    });
  }

  /** The "Needs review" list: what is wrong with each flagged card, and one-tap fix. */
  renderTriageList(root, triage, shown) {
    if (!triage.length) {
      root.createDiv({ cls: "qt-hint", text: "Nothing to fix in this view. Clear the filter to browse every flashcard." });
      return;
    }
    const counts = triageCounts(triage);
    const bits = [];
    if (counts.duplicate) bits.push(`${counts.duplicate} duplicate`);
    if (counts["too-long"]) bits.push(`${counts["too-long"]} too long`);
    if (counts["answer-in-question"]) bits.push(`${counts["answer-in-question"]} answer in front`);
    if (counts["single-cloze"]) bits.push(`${counts["single-cloze"]} single cloze`);
    root.createDiv({ cls: "qt-hint", text: `${triage.length} flashcard${triage.length === 1 ? "" : "s"} to review: ${bits.join(" · ")}.` });
    const list = root.createDiv({ cls: "qt-cards-list qt-cards-triage" });
    for (const row of triage) {
      const card = shown.find((entry) => entry.file.path === row.path);
      const item = list.createDiv({ cls: "qt-cards-row qt-cards-triage-row" });
      const main = item.createDiv({ cls: "qt-cards-row-main" });
      main.createDiv({ cls: "qt-cards-row-title", text: row.title, attr: { title: row.title } });
      main.createDiv({ cls: "qt-cards-row-meta", text: row.reasons.map((reason) => reason.label).join(" · ") });
      if (!card) continue;
      const fix = item.createEl("button", { text: "Fix", cls: "qt-link", attr: { "aria-label": `Fix ${row.title}` } });
      fix.addEventListener("click", () => {
        if (typeof this.openCardModal === "function") this.openCardModal(card);
        else this.app.workspace.getLeaf("tab").openFile(card.file);
      });
      const del = item.createEl("button", { text: "Delete", cls: "qt-link", attr: { "aria-label": `Delete ${row.title}` } });
      del.addEventListener("click", async () => {
        const ok = typeof confirm === "function" ? confirm(`Delete this flashcard?\n\n${card.file.path}`) : true;
        if (!ok) return;
        try {
          await this.plugin.deleteCardNote(card.file);
        } catch (e) {
          new Notice("Could not delete that flashcard.", 6000);
          return;
        }
        this.render();
      });
    }
  }

  /** Repeat-review accuracy for the cards in the current deck/course filter. */
  renderCardRetention(root, cards, today) {
    const retention = buildRetention(cards, today, 8);
    const box = root.createDiv({ cls: "qt-card-retention" });
    box.createEl("h3", { cls: "qt-cards-heading", text: "Flashcard retention" });
    if (!retention.attempts) {
      box.createDiv({
        cls: "qt-hint",
        text: "Flashcard retention appears after a flashcard's second review. The first review of each flashcard is excluded.",
      });
      return;
    }
    const chart = box.createDiv({ cls: "qt-trend" });
    for (const week of retention.weeks) {
      const column = chart.createDiv({ cls: "qt-trend-col" });
      column.setAttr(
        "title",
        week.attempts ? `${week.start}: ${Math.round((week.accuracy || 0) * 100)}% of ${week.attempts} repeat reviews` : `${week.start}: no repeat reviews`
      );
      const bar = column.createDiv({ cls: "qt-trend-bar" });
      const band = week.accuracy === null ? "" : week.accuracy < 0.6 ? "is-low" : week.accuracy < 0.8 ? "is-mid" : "is-high";
      bar.createDiv({ cls: `qt-meter-fill ${band}` }).setCssProps({ "--qt-pct": `${Math.round((week.accuracy || 0) * 100)}%` });
      column.createDiv({ cls: "qt-hint qt-trend-lab", text: week.accuracy === null ? "" : `${Math.round(week.accuracy * 100)}%` });
    }
    box.createDiv({
      cls: "qt-hint",
      text: `${Math.round((retention.accuracy || 0) * 100)}% over ${retention.attempts} repeat review${retention.attempts === 1 ? "" : "s"} in the last ${retention.weeks.length} weeks.`,
    });
  }

  /** Latest AI/local agreement, self-grades and overrides in this view. */
  renderGraderAccuracy(root, cards, today) {
    const data = buildGraderAccuracy(cards, { weeks: 8, today });
    const box = root.createDiv({ cls: "qt-card-grader" });
    box.createEl("h3", { cls: "qt-cards-heading", text: "Grader accuracy" });
    if (!data.totals.events) {
      box.createDiv({
        cls: "qt-hint",
        text: "Appears after a typed or dictated answer is graded. Flip-only ratings carry no grader suggestion.",
      });
      return;
    }
    box.createDiv({
      cls: "qt-hint",
      text: "Latest grade per card. Agreement means the rating you kept matched the AI or local grader; self-grades are counted separately.",
    });
    const stats = box.createDiv({ cls: "qt-dash-stats qt-grader-stats" });
    const stat = (value, label, hint) => {
      const card = stats.createDiv({ cls: "qt-dash-stat" });
      card.createDiv({ cls: "qt-dash-value", text: String(value) });
      card.createDiv({ cls: "qt-dash-label", text: label });
      card.createDiv({ cls: "qt-hint", text: hint });
    };
    stat(data.totals.ai, "AI graded", data.totals.ai ? `${this.percent(data.totals.aiAgreement)} agreement` : "No AI grades yet");
    stat(data.totals.local, "Local graded", data.totals.local ? `${this.percent(data.totals.localAgreement)} agreement` : "No local grades yet");
    stat(data.totals.self, "Self-graded", "Rated without a suggestion");
    stat(data.totals.overrides, "Overrides", data.totals.graded ? `${this.percent(data.totals.agreement)} overall agreement` : "No grader suggestions");

    if (data.weeks.some((week) => week.graded)) {
      box.createDiv({ cls: "qt-card-grader-trend-title", text: "Agreement over 8 weeks" });
      const chart = box.createDiv({ cls: "qt-trend qt-grader-trend" });
      for (const week of data.weeks) {
        const column = chart.createDiv({ cls: "qt-trend-col" });
        column.setAttr(
          "title",
          week.graded
            ? `${week.start}: ${this.percent(week.agreement)} agreement on ${week.graded} graded card${week.graded === 1 ? "" : "s"} (${week.ai} AI, ${week.local} local, ${week.self} self)`
            : `${week.start}: no graded cards`
        );
        const bar = column.createDiv({ cls: "qt-trend-bar" });
        const band = week.agreement === null ? "" : week.agreement < 0.6 ? "is-low" : week.agreement < 0.8 ? "is-mid" : "is-high";
        bar.createDiv({ cls: `qt-meter-fill ${band}`.trim() }).setCssProps({ "--qt-pct": `${Math.round((week.agreement || 0) * 100)}%` });
        column.createDiv({ cls: "qt-hint qt-trend-lab", text: week.agreement === null ? "" : this.percent(week.agreement) });
      }
    }

    const notes = [];
    if (data.totals.undated) notes.push(`${data.totals.undated} latest grade${data.totals.undated === 1 ? " has" : "s have"} no date and are outside the trend.`);
    if (data.totals.outside) notes.push(`${data.totals.outside} dated ${data.totals.outside === 1 ? "entry falls" : "entries fall"} outside the 8-week trend.`);
    if (notes.length) box.createDiv({ cls: "qt-hint", text: notes.join(" ") });
  }

  percent(value) {
    return value === null || value === undefined ? "—" : `${Math.round(Number(value) * 100)}%`;
  }

  renderDeckPicker(root, cards, today) {
    const decks = deckSummary(cards, this.plugin.settings, today, new Date());
    const wrap = root.createDiv({ cls: "qt-cards-filter" });
    wrap.createSpan({ cls: "qt-cards-filter-label", text: "Deck" });
    const chips = wrap.createDiv({ cls: "qt-chips" });
    const addChip = (label, value, count) => {
      const b = chips.createEl("button", { text: count === undefined ? label : `${label} ${count}`, cls: "qt-chip" });
      const on = (this.deck || "") === value;
      if (on) b.addClass("is-selected");
      b.setAttr("aria-pressed", on ? "true" : "false");
      b.addEventListener("click", () => {
        this.deck = this.deck === value ? "" : value;
        this.render();
      });
    };
    addChip("All decks", "", undefined);
    for (const deck of decks) addChip(deck.name, deck.name, deck.total);
    if (!decks.length) chips.createSpan({ cls: "qt-hint", text: "No decks yet" });
  }

  renderCoursePicker(root, cards) {
    const courses = courseOptions(cards);
    if (!courses.length) return;
    const wrap = root.createDiv({ cls: "qt-cards-filter" });
    wrap.createSpan({ cls: "qt-cards-filter-label", text: "Course" });
    const chips = wrap.createDiv({ cls: "qt-chips" });
    const add = (label, value) => {
      const b = chips.createEl("button", { text: label, cls: "qt-chip" });
      const on = (this.course || "") === value;
      if (on) b.addClass("is-selected");
      b.setAttr("aria-pressed", on ? "true" : "false");
      b.addEventListener("click", () => {
        this.course = this.course === value ? "" : value;
        this.render();
      });
    };
    add("All courses", "");
    for (const course of courses) add(course, course);
  }

  /** Queued typed answers are visible on the card list, not only inside a review. */
  renderPendingGrades(root, pending) {
    if (!pending.length) return;
    const panel = root.createDiv({ cls: "qt-cards-pending-panel" });
    panel.createDiv({ cls: "qt-cards-pending-title", text: pending.length === 1 ? "1 pending AI grade" : `${pending.length} pending AI grades` });
    panel.createDiv({
      cls: "qt-cards-pending-text",
      text: "Typed answers waiting for the AI grader. They stay out of your review history and are not counted as incorrect.",
    });
    const list = panel.createDiv({ cls: "qt-pending-list" });
    const cards = this.plugin.getCards ? this.plugin.getCards() : [];
    const seen = new Set();
    const pendingCards = [];
    for (const entry of pending) {
      if (seen.has(entry.path)) continue;
      seen.add(entry.path);
      pendingCards.push(entry);
    }
    for (const entry of pendingCards.slice(0, 5)) {
      const row = list.createDiv({ cls: "qt-pending-row" });
      row.createSpan({ cls: "qt-pending-name", text: entry.front || entry.path.split("/").pop().replace(/\.md$/, "") });
      const card = cards.find((c) => c.file.path === entry.path);
      if (card) {
        const review = row.createEl("button", { text: "Review", cls: "qt-link" });
        review.addEventListener("click", () => this.reviewCard(card));
      } else {
        const open = row.createEl("button", { text: "Open note", cls: "qt-link" });
        open.addEventListener("click", () => {
          const file = this.app.vault.getAbstractFileByPath(entry.path);
          if (file) this.app.workspace.getLeaf("tab").openFile(file);
        });
      }
      const pendingName = pendingGradeName(entry);
      const discard = row.createEl("button", { text: "Discard", cls: "qt-link qt-pending-discard", attr: { "aria-label": `Discard the pending grade for ${pendingName}` } });
      discard.addEventListener("click", () => {
        this.plugin.deleteWithUndo({
          label: `the pending grade for ${pendingName}`,
          capture: () => this.plugin.readPendingCardGrades(),
          restore: (snapshot) => this.plugin.writePendingCardGrades(snapshot),
          remove: () => this.plugin.discardPendingCardGrade(entry.id),
          onChange: () => this.render(),
        });
      });
    }
    if (pendingCards.length > 5) list.createDiv({ cls: "qt-pending-more", text: `+${pendingCards.length - 5} more` });
    const actions = panel.createDiv({ cls: "qt-row" });
    const grade = actions.createEl("button", { text: "Grade now", cls: "mod-cta" });
    grade.addEventListener("click", () => this.gradePending(grade));
  }

  async gradePending(button) {
    const p = this.plugin;
    if (!p || typeof p.flushPendingCardGrades !== "function") return;
    if (button) button.disabled = true;
    try {
      const r = await p.flushPendingCardGrades();
      const flagged = r.stale ? `; ${r.stale} flagged because the card changed` : "";
      if (r.disabled) new Notice("Turn on AI features and the Cards AI fallback first.", 6000);
      else if (r.remaining) new Notice(`Graded ${r.graded}${flagged}; ${r.remaining} answer${r.remaining === 1 ? "" : "s"} still waiting.`, 6000);
      else if (r.graded) new Notice(`Graded ${r.graded} pending answer${r.graded === 1 ? "" : "s"}${flagged}.`, 5000);
      else new Notice("No typed answers are waiting for an AI grade.");
    } catch (e) {
      new Notice((e && e.message) || "Could not grade pending answers.");
    } finally {
      this.render();
    }
  }

  /** A queued answer is a visible state, not a verdict and not a failure. */
  renderPendingReview(root) {
    if (!this.pendingGrade) return;
    const panel = root.createDiv({ cls: "qt-cards-pending-panel qt-cards-pending-review" });
    panel.createDiv({ cls: "qt-cards-pending-title", text: "Pending AI grade" });
    panel.createDiv({ cls: "qt-cards-pending-text", text: this.aiError || "An earlier answer on this card is waiting for the AI grader." });
    panel.createDiv({ cls: "qt-hint", text: "It is not counted as incorrect. Grade it now, rate the card yourself, or discard it." });
    if (this.verdict) {
      const local = this.verdict.verdict === "correct" ? "Correct" : this.verdict.verdict === "partial" ? "Partly correct" : "Not yet";
      panel.createDiv({ cls: "qt-hint", text: `Local check: ${local}. ${this.verdict.reason}` });
    }
    if (this.typedAnswer) panel.createDiv({ cls: "qt-cards-verdict-typed", text: `You wrote: ${this.typedAnswer}` });
    const actions = panel.createDiv({ cls: "qt-row" });
    const grade = actions.createEl("button", { text: "Grade now", cls: "mod-cta" });
    grade.addEventListener("click", () => this.gradePendingFromReview(grade));
    const discard = actions.createEl("button", { text: "Discard pending", attr: { "aria-label": "Discard the pending grade for this card" } });
    discard.addEventListener("click", () => {
      const id = this.pendingGradeId;
      if (!id || !this.plugin || typeof this.plugin.deleteWithUndo !== "function") return this.discardPendingFromReview();
      const reviewEntry = (this.plugin.readPendingCardGrades ? this.plugin.readPendingCardGrades() : []).find((e) => e && e.id === id);
      const reviewName = pendingGradeName(reviewEntry) || (this.current && pendingGradeName({ path: this.current.file && this.current.file.path })) || "this card";
      this.plugin.deleteWithUndo({
        label: `the pending grade for ${reviewName}`,
        capture: () => this.plugin.readPendingCardGrades(),
        restore: (snapshot) => this.plugin.writePendingCardGrades(snapshot),
        remove: () => this.plugin.discardPendingCardGrade(id),
        onChange: () => this.render(),
      });
      this.pendingGrade = false;
      this.pendingGradeId = "";
    });
  }

  async gradePendingFromReview(button) {
    const id = this.pendingGradeId;
    if (!this.plugin || typeof this.plugin.flushPendingCardGrades !== "function") return;
    if (button) button.disabled = true;
    try {
      const r = await this.plugin.flushPendingCardGrades(id ? { id } : undefined);
      if (r.disabled) {
        new Notice("Turn on AI features and the Cards AI fallback first.", 6000);
        return;
      }
      const result = (r.results || []).find((item) => item.id === id) || (r.results || [])[0];
      if (result) {
        this.session.reviewed++;
        this.session.grades[result.grade] = (this.session.grades[result.grade] || 0) + 1;
        if (result.grade !== "again") this.session.correct++;
        if (result.stale) new Notice("Graded the stored answer. The card changed after it was queued, so the grade is flagged.", 7000);
        this.index++;
        if (this.index >= this.queue.length) return this.finish();
        await this.showCard();
        return;
      }
      new Notice(r.remaining ? `Still pending; ${r.remaining} answer${r.remaining === 1 ? "" : "s"} waiting.` : "That pending answer is no longer in the queue.", 6000);
      await this.showCard();
    } catch (e) {
      new Notice((e && e.message) || "Could not grade the pending answer.");
      this.render();
    } finally {
      if (button) button.disabled = false;
    }
  }

  discardPendingFromReview() {
    if (this.pendingGradeId && this.plugin.discardPendingCardGrade) this.plugin.discardPendingCardGrade(this.pendingGradeId);
    this.pendingGrade = false;
    this.pendingGradeId = "";
    this.aiError = "";
    this.render();
  }

  openCardModal() {
    new CardModal(
      this.app,
      this.plugin,
      { deck: this.deck, course: this.course },
      (result) => {
        if (result && result.path) new Notice(`Created ${result.path}.`);
        this.render();
      }
    ).open();
  }

  startReview(order, only, cram, mother) {
    const p = this.plugin;
    this.mother = mother === true;
    this.cram = cram === true && !this.mother;
    this.previewSource = null;
    const pool = Array.isArray(only) ? only : p.filteredCards({ deck: this.deck, course: this.course });
    const queue = cardQueue(pool, {
      today: localDate(),
      now: new Date(),
      order: order || p.settings.cards.order,
      limit: Array.isArray(only) ? Math.max(1, only.length) : this.mother || this.cram ? pool.length : p.settings.cards.reviewLimit,
    });
    if (!queue.length) {
      new Notice("Nothing to review in this deck. Try another deck or review all cards.");
      return;
    }
    this.queue = this.mother ? motherCramStart(queue) : queue;
    this.index = 0;
    this.state = "review";
    this.motherTotal = this.mother ? this.queue.length : 0;
    this.session = { reviewed: 0, correct: 0, grades: { again: 0, hard: 0, good: 0, easy: 0 }, motherUnknown: 0 };
    this.showCard();
  }

  /** Start a one-card review from the unified due queue. */
  async reviewCard(card) {
    if (!card) return;
    this.cram = false;
    this.mother = false;
    this.motherTotal = 0;
    this.previewSource = null;
    this.queue = [card];
    this.index = 0;
    this.state = "review";
    this.session = { reviewed: 0, correct: 0, grades: { again: 0, hard: 0, good: 0, easy: 0 }, motherUnknown: 0 };
    await this.showCard();
  }

  async showCard() {
    this.stopDictation();
    const card = this.queue[this.index];
    if (!card) return this.finish();
    this.current = null;
    this.revealed = false;
    this.typedAnswer = "";
    this.verdict = null;
    this.suggestedGrade = "";
    this.override = false;
    this.aiChecking = false;
    this.aiError = "";
    this.pendingGrade = false;
    this.pendingGradeId = "";
    this.gradeAttemptId = "";
    this.revealEffect = "";
    try {
      const text = await this.app.vault.cachedRead(card.file);
      this.current = { ...card, body: parseCardBody(text, card.fm) };
      const queued = !this.mother && this.plugin.pendingCardGrades ? this.plugin.pendingCardGrades().find((entry) => entry.path === card.file.path) : null;
      this.pendingGrade = !!queued;
      this.pendingGradeId = queued ? queued.id : "";
      this.gradeAttemptId = queued ? queued.id : "";
    } catch (e) {
      new Notice(`Could not read ${card.file.path}. It was skipped for this session; check the note still exists, then reopen Cards.`, 8000);
      this.queue.splice(this.index, 1);
      return this.showCard();
    }
    this.render();
  }

  /** Reuse one scheduler replay for every re-render of the same card. */
  previewsForCurrent() {
    if (!this.current || this.mother) return null;
    if (this.previewSource === this.current && this.previewCram === this.cram && this.previewValues) return this.previewValues;
    this.previewSource = this.current;
    this.previewCram = this.cram;
    this.previewBuilds += 1;
    this.previewValues = this.cram
      ? cramPreviews()
      : intervalPreviews(this.current.fm, this.current.deck, this.plugin.settings, new Date());
    return this.previewValues;
  }

  /** The class for this reveal only; empty when the effect is off or unavailable. */
  nextRevealEffect() {
    const cards = (this.plugin.settings && this.plugin.settings.cards) || {};
    return revealAnimationClass(cards.revealAnimation, revealEnvironment());
  }

  reveal() {
    if (!this.current) return;
    this.revealed = true;
    this.revealEffect = this.nextRevealEffect();
    this.render("focus:answer");
  }

  /** Grade a typed or dictated answer locally, then ask AI only when the local result is unsure. */
  async checkTyped(value) {
    if (!this.current || this.aiChecking) return;
    this.stopDictation();
    const card = this.current;
    const typed = str(value).trim();
    if (this.pendingGradeId && this.plugin.discardPendingCardGrade) this.plugin.discardPendingCardGrade(this.pendingGradeId);
    this.gradeAttemptId = newGradeId();
    const graded = gradeTypedAnswer(card.body.back, typed, {
      strictness: card.gradingStrictness,
      variants: card.body.acceptedVariants,
    });
    this.typedAnswer = typed;
    this.verdict = graded;
    this.suggestedGrade = graded.suggestedGrade;
    this.override = false;
    this.revealed = true;
    this.revealEffect = this.nextRevealEffect();
    this.aiError = "";
    this.pendingGrade = false;
    this.pendingGradeId = "";
    this.render();

    if (!needsAi(graded)) return;
    const st = this.plugin.settings;
    if (!st.cards.aiGrading) return;
    if (!st.ai.enabled) {
      this.aiError = "AI fallback is on for cards, but AI features are off. The local check above is still usable; turn on AI features under Settings, Global, Modules if you want a second opinion.";
      this.render();
      return;
    }
    if (!this.aiCredentialsConfigured()) {
      this.aiError = "No AI provider credentials are configured. The local check above is still usable; compare it with the stored answer and rate the card yourself.";
      this.render();
      return;
    }
    this.aiChecking = true;
    this.render();
    try {
      const ai = await this.plugin.gradeCardWithAi(card, typed, card.gradingStrictness);
      if (this.current !== card) return;
      this.verdict = ai;
      this.suggestedGrade = ai.suggestedGrade;
      this.override = false;
    } catch (e) {
      if (this.current !== card) return;
      this.aiError = str(e && e.message ? e.message : e) || "The AI grader is unavailable.";
      this.pendingGrade = false;
      try {
        this.pendingGradeId = this.plugin.queueCardGrade(card, typed, card.gradingStrictness, {
          id: this.gradeAttemptId,
          locale: this.speechLanguage(),
        });
        this.pendingGrade = !!this.pendingGradeId;
      } catch (err) {
        this.pendingGradeId = "";
        this.aiError = `${this.aiError} This answer could not be queued, so it was not saved as pending.`;
      }
    } finally {
      this.aiChecking = false;
      this.render();
    }
  }

  async rate(grade) {
    if (this.mother || this.busy || this.aiChecking || !this.current) return;
    this.busy = true;
    const card = this.current;
    const override = !!(this.verdict && this.suggestedGrade && grade !== this.suggestedGrade);
    const pendingEntry = this.pendingGrade && this.plugin.pendingCardGrades
      ? this.plugin.pendingCardGrades().find((entry) => entry.id === this.pendingGradeId)
      : null;
    const selfTyped = this.typedAnswer || (pendingEntry && pendingEntry.typed) || "";
    try {
      const extra = {
        ...(this.verdict
          ? {
              typedAnswer: this.typedAnswer,
              verdict: this.verdict.verdict,
              matchedBy: this.verdict.matchedBy,
              verdictOverride: override,
              gradedBy: this.pendingGrade ? "self" : this.verdict.gradedBy || "deterministic",
              gradeStatus: this.pendingGrade ? "self" : "graded",
              gradeConfidence: this.verdict.confidence,
              gradeFeedback: this.verdict.reason,
              gradeModel: this.pendingGrade ? "" : this.verdict.gradedBy === "ai" && this.plugin.cardGradeModel ? this.plugin.cardGradeModel() : "",
              gradeAttemptId: this.gradeAttemptId,
              gradeStale: false,
            }
          : {}),
        ...(this.pendingGrade
          ? {
              ...(selfTyped ? { typedAnswer: selfTyped } : {}),
              gradedBy: "self",
              gradeStatus: "self",
              gradeAttemptId: this.gradeAttemptId || this.pendingGradeId,
              gradeStale: false,
            }
          : {}),
        cram: this.cram,
      };
      const summary = await this.plugin.recordCardReview(card, grade, 0, extra);
      if (this.pendingGrade && this.pendingGradeId) this.plugin.discardPendingCardGrade(this.pendingGradeId);
      if (summary && summary.queued) {
        new Notice("Saved offline. This card review will be written when the vault is available.", 6000);
      }
      this.session.reviewed++;
      this.session.grades[grade] = (this.session.grades[grade] || 0) + 1;
      if (grade !== "again") this.session.correct++;
      this.index++;
      this.busy = false;
      if (this.index >= this.queue.length) return this.finish();
      await this.showCard();
    } catch (e) {
      this.busy = false;
      new Notice(`Could not save this review: ${errorDetail(e)}. The review was not recorded; press the grade again.`, 7000);
    }
  }

  /** One mother-cram turn. Practice only: no attempt, grade or due date is written. */
  async rateMother(known) {
    if (this.busy || !this.current) return;
    this.busy = true;
    const turn = motherCramTurn(this.queue, known === true);
    if (!turn.card) {
      this.busy = false;
      return this.finish();
    }
    this.queue = turn.queue;
    this.index = 0;
    this.session.reviewed += 1;
    if (turn.known) this.session.correct += 1;
    else this.session.motherUnknown += 1;
    this.busy = false;
    if (!this.queue.length) return this.finish();
    await this.showCard();
  }

  async setCurrentStudyStatus(status) {
    const p = this.plugin;
    const card = this.current;
    if (!card || this.busy) return;
    if (status === "excluded") {
      const ok = await p.askConfirm(
        "Exclude this card?",
        "It will be skipped by card reviews and the due queue. The note stays in your vault, and you can restore it from Settings, MCQ Tracker, Review, Manage known and excluded items.",
        "Exclude"
      );
      if (!ok) return;
    }
    try {
      const summary = await p.setStudyStatus(card.file, status);
      p.notifyStudyStatusChange(summary, card.file, summary && summary.previous);
      if (this.pendingGradeId) p.discardPendingCardGrade(this.pendingGradeId);
      this.queue.splice(this.index, 1);
      if (!this.queue.length) {
        this.state = "browse";
        this.current = null;
        this.render();
        return;
      }
      this.index = Math.min(this.index, this.queue.length - 1);
      await this.showCard();
    } catch (e) {
      new Notice(`Could not update this card: ${errorDetail(e)}. Nothing was changed; try again.`, 7000);
    }
  }

  finish() {
    this.stopDictation();
    this.state = "summary";
    this.current = null;
    this.render();
  }

  renderReview(root) {
    root.addClass("qt-cards-review");
    const top = root.createDiv({ cls: "qt-row qt-cards-top" });
    const back = top.createEl("button", { text: "Decks" });
    back.addEventListener("click", () => {
      this.stopDictation();
      this.state = "browse";
      this.current = null;
      this.render();
    });
    top.createDiv({
      cls: "qt-cards-progress",
      text: this.mother ? `Known ${this.motherTotal - this.queue.length} / ${this.motherTotal}` : `${this.index + 1} / ${this.queue.length}`,
    });
    if (this.mother) top.createDiv({ cls: "qt-cards-mother-mode", text: "Cram · Know / Do not know" });
    else if (this.cram) top.createDiv({ cls: "qt-cards-cram-mode", text: "Cram · 3m / 5m / 10m / 1d" });
    if (!this.current) {
      root.createDiv({ cls: "qt-hint", text: "Loading card…" });
      return;
    }
    const card = this.current;
    const box = root.createDiv({ cls: "qt-cards-box" });
    const head = box.createDiv({ cls: "qt-cards-cardhead" });
    const chips = head.createDiv({ cls: "qt-chips" });
    chips.createSpan({ cls: "qt-cards-deck", text: card.deck });
    if (card.course) chips.createSpan({ cls: "qt-cards-course", text: card.course });
    if (card.body.kind === "vocab") chips.createSpan({ cls: "qt-cards-kind", text: "Vocabulary" });
    else if (card.body.cardType !== "basic") chips.createSpan({ cls: "qt-cards-kind", text: CARD_TYPE_LABELS[card.body.cardType] || card.body.cardType });
    const open = head.createEl("button", { cls: "qt-icon-btn", attr: { "aria-label": "Open note", title: "Open note" } });
    setIcon(open, "file-text");
    open.addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(card.file));

    const front = box.createDiv({ cls: "qt-cards-front" });
    if (card.body.language || card.body.partOfSpeech) {
      front.createDiv({ cls: "qt-cards-lang", text: [card.body.language, card.body.partOfSpeech].filter(Boolean).join(" · ") });
    }
    if (card.body.cardType === "image-occlusion") this.renderOcclusion(front, card);
    if (card.body.frontExpectation) {
      front.createDiv({ cls: "qt-cards-expectation", text: `Expected: ${card.body.frontExpectation}` });
    }
    this.md(card.body.front || "*This card has no front.*", front.createDiv({ cls: "qt-cards-term" }), card.file.path);
    this.renderPendingReview(root);

    const mode = this.mother ? "flip" : this.answerModeFor(card);
    if (!this.revealed && mode !== "flip") {
      const typedWrap = root.createDiv({ cls: "qt-cards-typed-wrap" });
      typedWrap.createEl("label", { text: "Your answer (type or dictate)", attr: { for: "qt-cards-typed" } });
      const typed = typedWrap.createEl("textarea", {
        cls: "qt-cards-typed",
        attr: { id: "qt-cards-typed", name: "card-answer", autocomplete: "off", rows: "3", placeholder: "Type your answer, or use the microphone to dictate it…" },
      });
      typed.value = this.typedAnswer || "";
      typed.addEventListener("input", () => (this.typedAnswer = typed.value));
      typed.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.shiftKey) {
          ev.preventDefault();
          this.checkTyped(typed.value);
        }
      });
      const speech = this.speechSupport();
      const speechRow = typedWrap.createDiv({ cls: "qt-cards-typed-actions" });
      const dictate = speechRow.createEl("button", { text: "Dictate", cls: "qt-cards-dictate" });
      dictate.disabled = !speech.available;
      if (!speech.available) {
        dictate.setAttr("aria-label", "Dictation unavailable");
        dictate.setAttr("title", speech.reason);
      }
      const dictateHint = typedWrap.createDiv({ cls: "qt-hint qt-cards-dictate-hint" });
      dictateHint.setText(
        speech.available
          ? "Dictate, then edit the transcript before checking. Audio is not recorded or uploaded by this plugin."
          : speech.reason
      );
      dictate.addEventListener("click", () => this.startDictation(typed, dictate, dictateHint));
      const check = root.createEl("button", { text: "Check answer", cls: "mod-cta qt-primary qt-cards-show" });
      check.addEventListener("click", () => this.checkTyped(typed.value));
      if (this.pendingGrade) {
        const selfGrade = root.createEl("button", { text: "Show answer and self-grade", cls: "qt-link qt-cards-show" });
        selfGrade.addEventListener("click", () => this.reveal());
      }
      root.createDiv({ cls: "qt-hint", text: this.aiGradingHint() });
      root.createDiv({
        cls: "qt-hint",
        text: "Exact wording is not required at standard strictness; small typos and accepted variants count.",
      });
      return;
    }

    if (!this.revealed) {
      const show = root.createEl("button", { text: "Show answer", cls: "mod-cta qt-primary qt-cards-show" });
      show.addEventListener("click", () => this.reveal());
      root.createDiv({
        cls: "qt-hint",
        text: this.mother ? "Cram: flip the card, then choose Know or Do not know. Space or Enter flips." : "Space or Enter also flips the card.",
      });
      return;
    }

    if (this.verdict && !this.pendingGrade) {
      const kind = this.aiChecking ? "checking" : this.verdict.verdict;
      const verdict = root.createDiv({ cls: `qt-cards-verdict qt-cards-verdict-${kind}` });
      verdict.createDiv({
        cls: "qt-cards-verdict-title",
        text: this.aiChecking ? "Checking with AI…" : this.verdict.verdict === "correct" ? "Correct" : this.verdict.verdict === "partial" ? "Partly correct" : "Not yet",
      });
      verdict.createDiv({
        cls: "qt-cards-verdict-reason",
        text: this.aiChecking ? "The local check was unsure, so the AI is taking a second look." : this.verdict.reason,
      });
      if (this.typedAnswer) verdict.createDiv({ cls: "qt-cards-verdict-typed", text: `You wrote: ${this.typedAnswer}` });
      if (!this.aiChecking && this.verdict.gradedBy === "ai") {
        if (Array.isArray(this.verdict.present) && this.verdict.present.length) {
          verdict.createDiv({ cls: "qt-hint qt-cards-verdict-ideas", text: `Key ideas present: ${this.verdict.present.join(", ")}.` });
        }
        if (Array.isArray(this.verdict.missing) && this.verdict.missing.length) {
          verdict.createDiv({ cls: "qt-hint qt-cards-verdict-ideas", text: `Missing: ${this.verdict.missing.join(", ")}.` });
        }
        const confidence = Number(this.verdict.confidence);
        verdict.createDiv({
          cls: "qt-hint",
          text: `Graded by AI${Number.isFinite(confidence) ? ` · ${Math.round(confidence * 100)}% confidence` : ""}.`,
        });
      }
    }
    if (this.aiError && !this.pendingGrade) root.createDiv({ cls: "qt-error", text: this.aiError });

    const effect = this.revealEffect;
    this.revealEffect = "";
    const answer = root.createDiv({
      cls: `qt-cards-box qt-cards-answer${effect ? ` ${effect}` : ""}`,
      attr: { role: "status", "aria-live": "polite", "aria-label": "The card answer", tabindex: "-1" },
    });
    this.claimFocus("focus:answer", answer);
    answer.createDiv({ cls: "qt-cards-answer-label", text: card.body.kind === "vocab" ? "Definition" : "Answer" });
    if (card.body.backExpectation) {
      answer.createDiv({ cls: "qt-cards-expectation", text: `Expected: ${card.body.backExpectation}` });
    }
    this.md(card.body.back || "*This card has no answer.*", answer.createDiv({ cls: "qt-cards-back" }), card.file.path);
    if (card.body.example) {
      answer.createDiv({ cls: "qt-cards-answer-label", text: "Example" });
      this.md(card.body.example, answer.createDiv({ cls: "qt-cards-example" }), card.file.path);
    }

    const source = this.plugin.sourceInfo ? this.plugin.sourceInfo(card.fm, card.file.path) : null;
    if (source && source.has) {
      const sourceRow = root.createDiv({ cls: "qt-source" });
      sourceRow.createSpan({ cls: "qt-source-label", text: "Source" });
      sourceRow.createSpan({ cls: "qt-source-name", text: source.detail });
      const openSource = sourceRow.createEl("button", { text: source.quote ? "Review in context" : "Reread source", cls: "qt-link" });
      openSource.addEventListener("click", () => this.plugin.openSource(card.fm, card.file.path, source.quote));
    }
    if (source && source.quote) {
      const passage = root.createDiv({ cls: "qt-cards-source-context" });
      passage.createDiv({ cls: "qt-cards-source-context-label", text: "Source passage" });
      const parts = splitSourceContext(source.context || source.quote, source.quote);
      const text = passage.createDiv({ cls: "qt-cards-source-context-text" });
      if (parts.match) {
        if (parts.before) text.createSpan({ text: parts.before });
        text.createEl("mark", { cls: "qt-cards-source-mark", text: parts.match });
        if (parts.after) text.createSpan({ text: parts.after });
      } else {
        text.setText(source.context || source.quote);
      }
    }

    if (this.mother) {
      const ratings = root.createDiv({ cls: "qt-cards-ratings qt-cards-mother-ratings" });
      const unknown = ratings.createEl("button", { text: "Do not know", cls: "qt-cards-rate qt-cards-rate-unknown" });
      unknown.createSpan({ cls: "qt-cards-rate-key", text: "1" });
      unknown.addEventListener("click", () => this.rateMother(false));
      const know = ratings.createEl("button", { text: "Know", cls: "qt-cards-rate qt-cards-rate-know" });
      know.createSpan({ cls: "qt-cards-rate-key", text: "2" });
      know.addEventListener("click", () => this.rateMother(true));
      root.createDiv({
        cls: "qt-hint qt-cards-mother-hint",
        text: "Do not know sends the card to the back of the loop. Practice only: this does not change due dates or review history.",
      });
      return;
    }

    const ratings = root.createDiv({ cls: "qt-cards-ratings" });
    const previews = this.previewsForCurrent();
    const buttons = [
      ["again", "Again", "1"],
      ["hard", "Hard", "2"],
      ["good", "Good", "3"],
      ["easy", "Easy", "4"],
    ];
    for (const [grade, label, key] of buttons) {
      const b = ratings.createEl("button", { text: label, cls: `qt-cards-rate qt-cards-rate-${grade}` });
      if (grade === this.suggestedGrade) b.addClass("is-suggested");
      if (this.aiChecking) b.disabled = true;
      b.createSpan({ cls: "qt-cards-rate-key", text: key });
      if (previews && previews[grade] !== null && previews[grade] !== undefined) {
        b.createSpan({ cls: "qt-cards-rate-interval", text: this.cram ? cramIntervalLabel(grade) : formatInterval(previews[grade]) });
      }
      b.addEventListener("click", () => this.rate(grade));
    }
    const manage = root.createDiv({ cls: "qt-row qt-cards-manage" });
    const known = manage.createEl("button", { text: `Known ${this.plugin.knownDaysForFile(this.current.file)}d`, cls: "qt-link" });
    known.addEventListener("click", () => this.setCurrentStudyStatus("known"));
    const bury = manage.createEl("button", { text: "Bury", cls: "qt-link" });
    bury.addEventListener("click", () => this.setCurrentStudyStatus("buried"));
    const suspend = manage.createEl("button", { text: "Suspend", cls: "qt-link" });
    suspend.addEventListener("click", () => this.setCurrentStudyStatus("suspended"));
    const exclude = manage.createEl("button", { text: "Exclude", cls: "qt-link qt-status-exclude" });
    exclude.addEventListener("click", () => this.setCurrentStudyStatus("excluded"));
    root.createDiv({
      cls: "qt-hint",
      text: this.aiChecking
        ? "Waiting for the AI check. You can rate the card after it finishes."
        : this.pendingGrade
          ? "The AI grade is pending and is not counted as incorrect. Grade it now, rate the card yourself, or discard it."
          : this.verdict
            ? `Suggested rating: ${GRADE_LABELS[this.suggestedGrade] || "Good"}. Choose another rating to record an override.`
            : this.cram
              ? "Cram timing: Again 3m · Hard 5m · Good 10m · Easy 1d."
              : "Rate how well you recalled it. 1 = again, 4 = easy.",
    });
  }

  onClose() {
    this.closed = true;
    this.stopDictation();
    this.contentEl.empty();
  }

  renderSummary(root) {
    const s = this.session;
    const box = root.createDiv({ cls: "qt-onboard-card" });
    box.createEl("h3", { text: this.mother ? "Cram complete" : this.cram ? "Cram session complete" : "Review complete" });
    box.createDiv({
      cls: "qt-onboard-text",
      text: this.mother
        ? `${this.motherTotal} card${this.motherTotal === 1 ? "" : "s"} cleared in ${s.reviewed} answer${s.reviewed === 1 ? "" : "s"}${s.motherUnknown ? ` · ${s.motherUnknown} marked Do not know along the way` : ""}.`
        : `${s.reviewed} card${s.reviewed === 1 ? "" : "s"} reviewed · ${s.correct} recalled.`,
    });
    const row = box.createDiv({ cls: "qt-row" });
    row.createEl("span", {
      cls: "qt-cards-summary",
      text: this.mother
        ? `Known ${s.correct} · Do not know ${s.motherUnknown}`
        : `Again ${s.grades.again} · Hard ${s.grades.hard} · Good ${s.grades.good} · Easy ${s.grades.easy}`,
    });
    const again = box.createEl("button", { text: this.mother ? "Cram again" : this.cram ? "Cram again" : "Review again", cls: "mod-cta qt-primary" });
    again.addEventListener("click", () => this.startReview("all", undefined, this.cram, this.mother));
    const back = box.createEl("button", { text: "Back to decks" });
    back.addEventListener("click", () => {
      this.state = "browse";
      this.render();
    });
  }
}

module.exports = {
  VIEW_TYPE_CARDS,
  CardView,
};
