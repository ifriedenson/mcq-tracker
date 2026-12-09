"use strict";
const { ItemView, Notice, Platform, TFile, setIcon } = require("obsidian");
const { FILTER_FIELDS, MODES, VIEW_TYPE, errorTypesForQuestion } = require("./constants");
const { loadQuestionData, makeKeyboardClickable, renderMarkdownInto, renderMatchPicker } = require("./view-helpers");
const { errorDetail, fmtClock, fmtDate, str } = require("./util");
const { MODE_PRED, filterOptionCounts, folderLabel, fvals, hasFilters, isDue, pickQuestion } = require("./filters");
const { extractRationale } = require("./notes");
const { gradeAnswerDetailed } = require("./numeric-grading");
const { isExamReady } = require("./view-helpers");
const { formatChoiceSet, normalizeTrueFalse, parseChoiceSet, trueFalseLabels } = require("./answer-types");
const { gradeMatching, parsePicks, shuffleForSeed } = require("./matching");
const { variantSummary, variantValuesText } = require("./parameterized");
const { FolderFilterSuggest, NameModal } = require("./modals");
const { ChatPanel } = require("./chat-panel");
const { QUICK_START_URL, emptyState } = require("./empty-state");
const { groupIssues } = require("./importer");
const { buildGeneralContext, buildTutorContext } = require("./opencode-client");
const { anyContext, buildStudyContext } = require("./ai-context");
const { readActiveNoteContext } = require("./note-context");
const { QUICK_TIME_OPTIONS, QUICK_COUNT_OPTIONS, buildQuickQueue, createQuickSession, packQuickSession, pauseQuickSession, quickRemainingSeconds, resumeQuickSession, unpackQuickSession } = require("./quick-practice");
const { adaptiveSessionValue, normalizeQuickAdaptive } = require("./adaptive-session");
const { STUDY_SKIN_LABELS, buildMatchPairs, normalizeStudyMode, normalizeStudySkin, resolveStudySkin, shouldRepeatStudyCard, studyAttemptForChoice, studyAttemptForFlip, studyModeLabel, studyProgress, studySeconds, studySkinEnabled } = require("./study-skin");
const { StudyMatchModal } = require("./study-match-modal");
const { practiceKeyboardAction } = require("./practice-keys");
const practiceFullscreen = require("./practice-fullscreen");
const practiceTools = require("./practice-tools");
const calculator = require("./calculator");
const { t, tp } = require("./strings");

/* Filter-field headers resolve through keys: FILTER_FIELDS in constants.js is
 * shared data, so the Spanish header is looked up here at render time. */
const FILTER_FIELD_KEYS = { folder: "practice-view_0387", course: "practice-view_0388", test: "practice-view_0389", section: "practice-view_0390", domain: "practice-view_0391", skill: "practice-view_0392", unit: "practice-view_0393", difficulty: "practice-view_0394", last_error_type: "practice-view_0395" }; // i18n-allow-dynamic: keys are always the literals above

class PracticeView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.state = "idle"; // idle | question | result
    this.current = null; // { file, fm, sections }
    this.result = null;
    this.sel = "";
    this.conf = 0;
    this.tally = { n: 0, correct: 0 };
    this.recent = [];
    this.notesText = "";
    this.notesDirty = false;
    this.filtersOpen = !plugin.settings.activePreset;
    this.generalHistory = [];
    this.timerEl = null;
    this.quickSession = null;
    // A planned session holds every matched question once; when the last one is
    // answered the view shows a completion summary instead of picking forever.
    this.plan = null;
    this.study = null;
    this.matchOrder = [];
    this.hintShown = false;
    this.mobileTab = "question";
    this.mobileResultTab = "review";
    this.keyboardSubmit = null;
    this.keyboardHandler = (event) => this.handlePracticeKey(event);
    this.selectionHandler = () => this.rememberSelection();
    // Bluebook-style testing tools. Eliminations and highlights are kept per
    // question for as long as this view is open, like the official app keeps
    // them for the length of a module.
    this.toolsOpen = false;
    this.moreOpen = false;
    this.activeTool = "";
    this.eliminatorMode = false;
    this.eliminatedByPath = new Map();
    this.highlightsByPath = new Map();
    this.answeredPaths = new Set();
    this.navOpen = false;
    this.splitRatio = 0.5;
    this.breakStartedAt = 0;
    this.visited = [];
    this.zoom = 100;
    this.lineReader = false;
    this.timerHidden = false;
    this.contrast = false;
    /* The control a click rebuilt gets the keyboard back (Focus day pattern). */
    this.focusKey = "";
    this.expandPassage = false;
    this.timerWarned = false;
    this.toolSelection = null;
    this.highlightColor = "yellow";
    this.highlightStyle = "highlight";
    this.highlightTarget = null;
    this.highlightNoteOpen = false;
    this.calc = { expression: "", result: "", error: "", mode: "basic" };
  }

  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return t("practice-view_0261");
  }
  getIcon() {
    return "graduation-cap";
  }

  async onOpen() {
    this._practiceFullscreenClosed = false;
    this.contentEl.addClass("qt-root");
    if (activeDocument && typeof activeDocument.addEventListener === "function") {
      activeDocument.addEventListener("keydown", this.keyboardHandler);
      // A drag can finish outside the pane that owns the text, and clicking a
      // tool collapses the live selection, so capture every selection change.
      activeDocument.addEventListener("selectionchange", this.selectionHandler);
    }
    this.registerInterval(activeWindow.setInterval(() => this.tick(), 500));
    await this.restoreSession();
    // While the first-run screen is up, follow the vault: an import, a fixed note or a deleted one changes what it says.
    // Obsidian indexes new notes a moment after they're written, so wait for the changes to settle.
    let timer = null;
    const refresh = () => {
      if (!this.emptyShown) return;
      activeWindow.clearTimeout(timer);
      timer = activeWindow.setTimeout(() => this.emptyShown && this.render(), 400);
    };
    this.registerEvent(this.app.metadataCache.on("changed", refresh));
    this.registerEvent(this.app.metadataCache.on("deleted", refresh));
    this.render();
  }

  async onClose() {
    this._practiceFullscreenClosed = true;
    this.plugin.syncPracticeFullscreen(this);
    if (activeDocument && typeof activeDocument.removeEventListener === "function") {
      activeDocument.removeEventListener("keydown", this.keyboardHandler);
      activeDocument.removeEventListener("selectionchange", this.selectionHandler);
    }
    await this.flushNotes();
    if (this.quickSession) {
      pauseQuickSession(this.quickSession);
      this.plugin.pauseSession();
      this.plugin.settings.quickSession = packQuickSession(this.quickSession);
      await this.plugin.save();
    }
  }

  /* ---- helpers */

  md(markdown, el, sourcePath) {
    renderMarkdownInto(this.app, markdown, el, sourcePath, this);
  }

  tick() {
    if (!this.timerEl || this.state !== "question") return;
    const countdown = this.quickSession && this.quickSession.kind === "time" ? quickRemainingSeconds(this.quickSession) : null;
    const s = countdown === null ? Math.floor(this.plugin.elapsedMs() / 1000) : this.quickSession.value * 60 - countdown;
    const sessionSeconds = this.quickSession && this.quickSession.kind === "time" ? this.quickSession.value * 60 : 0;
    if (countdown !== null && practiceTools.shouldWarnFive(countdown, this.timerWarned, sessionSeconds)) {
      this.timerWarned = true;
      this.timerHidden = false;
      new Notice(t("practice-view_0001"), 6000);
      // The warning arrives from the interval, not from a click, so redraw next tick.
      if (typeof activeWindow !== "undefined" && activeWindow && typeof activeWindow.setTimeout === "function") {
        activeWindow.setTimeout(() => this.state === "question" && this.render(), 0);
      }
    }
    this.timerEl.setText(fmtClock(s));
    const target = Number(this.current && this.current.fm.target_seconds) || 0;
    this.timerEl.toggleClass("is-over", !!target && s > target);
    if (this.quickSession && this.quickSession.kind === "time" && quickRemainingSeconds(this.quickSession) <= 0) {
      this.finishQuick(t("practice-view_0194"));
    }
  }

  async restoreSession() {
    const savedQuick = unpackQuickSession(this.plugin.settings.quickSession, Date.now());
    if (savedQuick) {
      if (savedQuick.expired) {
        this.plugin.settings.quickSession = null;
        await this.plugin.save();
        new Notice(t("practice-view_0002"), 5000);
      } else {
        const q = this.plugin.getQuestions().find((x) => x.file.path === savedQuick.paths[savedQuick.index]);
        if (q) {
          this.quickSession = savedQuick;
          resumeQuickSession(this.quickSession);
          await this.loadQuestion(q, false);
          this.plugin.startSession(q.file.path);
          new Notice(t("practice-view_0003"), 4000);
          return;
        }
        this.plugin.settings.quickSession = null;
        await this.plugin.save();
      }
    }    const s = this.plugin.session;
    if (!s) return;
    const file = this.app.vault.getAbstractFileByPath(s.path);
    const fm = file instanceof TFile ? this.app.metadataCache.getFileCache(file)?.frontmatter : null;
    if (!fm || !fm.question_id) {
      this.plugin.clearSession();
      return;
    }
    await this.loadQuestion({ file, fm }, false, s.variantSeed);
  }

  async loadQuestion(q, fresh, seed) {
    this.current = await loadQuestionData(this.plugin, q, { seed });
    this.sel = "";
    this.conf = 0;
    this.hintShown = false;
    this.toolSelection = null;
    this.highlightTarget = null;
    this.highlightNoteOpen = false;
    this.timerWarned = false;
    if (!this.visited.some((item) => item.path === q.file.path)) this.visited.push({ path: q.file.path });
    this.matchOrder =
      this.current.mode === "match"
        ? shuffleForSeed(this.current.pairs.map((_pair, i) => i), q.file.path)
        : [];
    this.state = "question";
    if (fresh) {
      this.plugin.startSession(q.file.path, this.current.variant && this.current.variant.ok ? this.current.variant.seed : undefined);
      this.recent.push(q.file.path);
      if (this.recent.length > 5) this.recent.shift();
    }
  }

  async flushNotes() {
    if (this.notesDirty && this.result) {
      this.notesDirty = false;
      await this.plugin.saveMyNotes(this.result.file, this.notesText);
    }
  }

  /** Start the current filters as a finite session: each matched question once. */
  async startPlannedSession() {
    const p = this.plugin;
    const pool = p.filtered(p.getQuestions());
    if (!pool.length) {
      new Notice(t("practice-view_0004"));
      return;
    }
    const queue = buildQuickQueue(pool, p.settings.mode, fmtDate(new Date()), pool.length);
    await this.startPlannedPaths((queue.length ? queue : pool).map((q) => q.file.path));
  }

  async startPlannedPaths(paths) {
    const questions = this.plugin.getQuestions();
    const ordered = paths.map((path) => questions.find((q) => q.file.path === path)).filter(Boolean);
    if (!ordered.length) {
      new Notice(t("practice-view_0005"));
      return;
    }
    this.quickSession = null;
    this.plan = { paths: ordered.map((q) => q.file.path), index: 0, results: [] };
    this.visited = [];
    this.tally = { n: 0, correct: 0 };
    await this.loadQuestion(ordered[0], true);
    this.render();
  }

  async next() {
    if (this.quickSession) return this.nextQuick();
    await this.flushNotes();
    if (this.plan) {
      const at = this.plan.index;
      if (at + 1 >= this.plan.paths.length) {
        this.state = "summary";
        this.render();
        return;
      }
      this.plan.index = at + 1;
      const q = this.plugin.getQuestions().find((x) => x.file.path === this.plan.paths[this.plan.index]);
      if (!q) {
        // The note was deleted or stopped being a question while practising.
        this.plan.paths.splice(this.plan.index, 1);
        this.plan.index = at;
        return this.next();
      }
      await this.loadQuestion(q, true);
      this.render();
      return;
    }
    const st = this.plugin.settings;
    const pool = this.plugin.filtered(this.plugin.getQuestions());
    const pick = pickQuestion(pool, st.mode, fmtDate(new Date()), this.recent, undefined, this.plugin.getQuestions());
    if (!pick) {
      new Notice(t("practice-view_0006"));
      this.plugin.clearSession();
      this.state = "idle";
      this.render();
      return;
    }
    await this.loadQuestion(pick, true);
    this.render();
  }

  startQuickSetup() {
    this.state = "quick-setup";
    this.render();
  }

  /** The optional Quizlet-style skin: same filtered MCQ notes, same scheduler. */
  async startStudySkin(skinOverride, modeOverride) {
    const p = this.plugin;
    const skin = normalizeStudySkin(skinOverride || p.settings.studySkin);
    if (skin === "off") {
      new Notice(t("practice-view_0007"));
      return;
    }
    const mode = normalizeStudyMode(modeOverride || p.settings.studyMode);
    if (mode === "match") {
      await this.startStudyMatch();
      return;
    }
    const pool = p.filtered(p.getQuestions());
    const queue = buildQuickQueue(pool, p.settings.mode, fmtDate(new Date()), 20);
    if (!queue.length) {
      new Notice(t("practice-view_0008"));
      return;
    }
    if (this.quickSession) {
      this.quickSession = null;
      p.settings.quickSession = null;
      await p.save();
    }
    p.clearSession();
    this.study = {
      skin,
      mode,
      paths: queue.map((q) => q.file.path),
      queue: queue.map((q) => q.file.path),
      results: [],
      repeats: [],
      index: -1,
      card: null,
      currentSkin: skin,
      revealed: false,
      sel: "",
      recorded: false,
      summary: null,
      startedAt: 0,
      recalled: 0,
      reviewed: 0,
    };
    this.state = "study";
    await this.nextStudyCard();
  }

  async nextStudyCard() {
    const st = this.study;
    if (!st) {
      this.state = "idle";
      this.render();
      return;
    }
    const p = this.plugin;
    const queue = Array.isArray(st.queue) ? st.queue : st.paths;
    for (let i = st.index + 1; i < queue.length; i++) {
      const q = p.getQuestions().find((x) => x.file.path === queue[i]);
      if (!q) continue;
      try {
        st.card = await loadQuestionData(p, q);
        st.index = i;
        st.currentSkin = resolveStudySkin(st.skin, st.card);
        st.revealed = false;
        st.sel = "";
        st.recorded = false;
        st.summary = null;
        st.startedAt = Date.now();
        this.render();
        return;
      } catch (e) {
        // The note vanished between building the queue and opening it.
      }
    }
    st.index = queue.length;
    this.state = "study-summary";
    this.render();
  }

  async revealStudyAnswer() {
    const st = this.study;
    if (!st || !st.card || st.revealed) return;
    if (st.currentSkin === "choice" && !st.sel) {
      new Notice(t("practice-view_0009"));
      return;
    }
    if (st.currentSkin === "choice") await this.recordStudy("choice");
    else {
      st.revealed = true;
      this.render();
    }
  }

  async recordStudy(rating) {
    const st = this.study;
    if (!st || !st.card || st.recorded) return;
    const seconds = studySeconds(st.startedAt, Date.now());
    const attempt =
      rating === "choice"
        ? studyAttemptForChoice(st.sel, st.card.key, seconds, st.card.mode === "self")
        : studyAttemptForFlip(rating === "known", seconds);
    if (st.card.variant && st.card.variant.ok) {
      attempt.variant = variantValuesText(st.card.variant.values);
      attempt.variantSeed = st.card.variant.seed;
    }
    try {
      const summary = await this.plugin.recordAttempt(st.card.file, attempt);
      st.summary = summary;
      st.recorded = true;
      st.revealed = true;
      st.reviewed++;
      if (attempt.correct) st.recalled++;
      if (st.mode === "learn" || st.mode === "test") {
        st.results.push({
          path: st.card.file.path,
          question: str(st.card.sections && st.card.sections.question).replace(/\s+/g, " ").trim(),
          picked: attempt.chosen,
          key: str(st.card.key),
          correct: attempt.correct === true,
        });
      }
      if (shouldRepeatStudyCard(st.mode, attempt.correct, st.repeats.includes(st.card.file.path))) {
        st.repeats.push(st.card.file.path);
        st.queue.push(st.card.file.path);
      }
      if (st.mode === "test") {
        await this.nextStudyCard();
        return;
      }
      this.render();
    } catch (e) {
      new Notice(t("practice-view_0190", { detail: errorDetail(e) }), 7000);
    }
  }

  endStudy() {
    this.study = null;
    this.state = "idle";
    this.render();
  }

  /** Match mode: pair six prompts with their answers in a small modal. */
  async startStudyMatch() {
    const p = this.plugin;
    const pool = p.filtered(p.getQuestions());
    const queue = buildQuickQueue(pool, p.settings.mode, fmtDate(new Date()), 6, p.getQuestions());
    const cards = [];
    for (const q of queue) {
      try {
        cards.push(await loadQuestionData(p, q));
      } catch (e) {
        // The note vanished while the board was built.
      }
    }
    const pairs = buildMatchPairs(cards, 6);
    if (pairs.length < 2) {
      new Notice(t("practice-view_0010"));
      return;
    }
    new StudyMatchModal(this.app, p, pairs, { onDone: () => this.render() }).open();
  }

  async startQuick(kind, value, options) {
    const p = this.plugin;
    const opts = options || {};
    const pool = Array.isArray(opts.pool) ? opts.pool : p.filtered(p.getQuestions());
    const mode = opts.mode || p.settings.mode;
    const queue = buildQuickQueue(pool, mode, fmtDate(new Date()), kind === "time" ? Math.max(1, pool.length) : value, p.getQuestions());
    if (!queue.length) {
      new Notice(opts.label ? t("practice-view_0191", { label: opts.label }) : t("practice-view_0192"));
      return;
    }
    if (kind === "count" && queue.length < value) {
      new Notice(tp("practice-view_0193", queue.length), 5000);
    }
    const session = createQuickSession(queue, { kind, value, mode: { due: "due" }[mode] || mode, label: opts.label });
    this.quickSession = session;
    p.settings.quickSession = packQuickSession(session);
    await p.save();
    await this.loadQuestion(queue[0], true);
    this.render();
  }

  /** Start an exact set of paths, used by the daily quiz instead of a weighted queue. */
  async startDailySession(paths, date) {
    const p = this.plugin;
    const list = Array.isArray(paths) ? paths : [];
    const byPath = new Map(p.getQuestions().map((q) => [q.file.path, q]));
    const queue = list.map((path) => byPath.get(path)).filter(Boolean);
    if (!queue.length) {
      new Notice(t("practice-view_0011"), 8000);
      return;
    }
    this.quickSession = null;
    const session = createQuickSession(queue, {
      kind: "count",
      value: queue.length,
      mode: "smart",
      daily: true,
      date,
    });
    this.quickSession = session;
    p.settings.quickSession = packQuickSession(session);
    await p.save();
    await this.loadQuestion(queue[0], true);
    this.render();
  }

  async nextQuick() {
    await this.flushNotes();
    const session = this.quickSession;
    if (!session) return this.next();
    if (session.kind === "time" && quickRemainingSeconds(session) <= 0) return this.finishQuick(t("practice-view_0194"));
    const nextIndex = session.index + 1;
    if (nextIndex >= session.paths.length) {
      return this.finishQuick(session.daily ? t("practice-view_0195") : t("practice-view_0196"), true);
    }
    session.index = nextIndex;
    this.plugin.settings.quickSession = packQuickSession(session);
    await this.plugin.save();
    const q = this.plugin.getQuestions().find((x) => x.file.path === session.paths[nextIndex]);
    if (!q) return this.finishQuick(t("practice-view_0197"));
    await this.loadQuestion(q, true);
    this.render();
  }

  async setCurrentStudyStatus(status) {
    const p = this.plugin;
    const file = this.current ? this.current.file : this.result && this.result.file;
    if (!file) return;
    if (status === "excluded") {
      const ok = await p.askConfirm(
        t("practice-view_0205"),
        t("practice-view_0206"),
        t("practice-view_0207")
      );
      if (!ok) return;
    }
    try {
      const summary = await p.setStudyStatus(file, status);
      p.notifyStudyStatusChange(summary, file, summary && summary.previous);
      await this.next();
    } catch (e) {
      new Notice(t("practice-view_0198", { detail: errorDetail(e) }), 7000);
    }
  }

  async finishQuick(message, completed) {
    const finished = this.quickSession;
    this.plugin.clearSession();
    this.plugin.settings.quickSession = null;
    await this.plugin.save();
    this.quickSession = null;
    this.state = "idle";
    if (finished && finished.daily && completed && this.plugin.completeDailyQuiz) {
      const state = await this.plugin.completeDailyQuiz(finished.date || fmtDate(new Date()));
      new Notice(t("practice-view_0200", { message, streak: tp("practice-view_0199", state.streak) }), 6000);
    } else {
      new Notice(message, 5000);
    }
    this.render();
  }

  pauseQuick() {
    if (!this.quickSession) return;
    pauseQuickSession(this.quickSession);
    this.plugin.pauseSession();
    this.plugin.settings.quickSession = packQuickSession(this.quickSession);
    this.plugin.save();
  }

  /** True only while a question or result is on screen. */
  isPracticeSessionActive() {
    return !this._practiceFullscreenClosed && practiceFullscreen.practiceSessionActive(this.state);
  }

  /** True while this Practice leaf is the active workspace leaf. */
  isPracticeKeyboardActive() {
    const ws = this.app && this.app.workspace;
    const active = ws && ws.activeLeaf;
    return !active || active === this.leaf;
  }

  /** Minimal D2 keyboard path: Space/Enter does the primary action, Esc ends. */
  handlePracticeKey(event) {
    if (!this.isPracticeKeyboardActive()) return "";
    const target = event && event.target;
    const tag = String((target && target.tagName) || "").toLowerCase();
    const editable = tag === "input" || tag === "textarea" || !!(target && target.isContentEditable === true);
    const tool = editable ? "" : practiceTools.practiceToolShortcut(event);
    if (tool) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      this.runTool(tool);
      return tool;
    }
    if (target && activeDocument && activeDocument.body && target !== activeDocument.body) {
      const contains = this.contentEl && this.contentEl.contains;
      if (typeof contains === "function" && !contains.call(this.contentEl, target)) return "";
    }
    const study = this.study || {};
    const action = practiceKeyboardAction(event, {
      active: true,
      state: this.state,
      submitReady: !!(this.keyboardSubmit && this.keyboardSubmit.ready && this.keyboardSubmit.ready()),
      revealed: study.revealed === true,
      recorded: study.recorded === true,
    });
    if (!action) return "";
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    if (action === "submit" && this.keyboardSubmit) this.keyboardSubmit();
    else if (action === "reveal") this.revealStudyAnswer();
    else if (action === "next-study") this.nextStudyCard();
    else if (action === "next") this.next();
    else if (action === "end") this.endKeyboardSession();
    return action;
  }

  async endKeyboardSession() {
    if (this.state === "study" || this.state === "study-summary") {
      this.endStudy();
      return;
    }
    await this.flushNotes();
    if (this.state === "result") {
      this.state = "idle";
      this.render();
      return;
    }
    if (this.state !== "question") return;
    if (this.quickSession) {
      await this.finishQuick(t("practice-view_0204"));
      return;
    }
    this.plugin.clearSession();
    this.plan = null;
    this.state = "idle";
    this.render();
  }

  async submit() {
    const q = this.current;
    const fm = q.fm;
    let correct;
    let chosen = this.sel;
    let answerCheck = null;
    if (q.mode === "match") {
      answerCheck = gradeMatching(q.pairs, this.sel);
      correct = answerCheck.correct;
    } else if (q.mode === "self") {
      correct = this.sel === "correct";
      chosen = "";
    } else {
      answerCheck = gradeAnswerDetailed({ ...fm, answer: q.key, question_type: q.mode }, this.sel);
      correct = answerCheck ? answerCheck.correct : null;
    }
    const seconds = Math.round(this.plugin.elapsedMs() / 1000);
    const summary = await this.plugin.recordAttempt(q.file, {
      correct,
      chosen,
      conf: this.conf,
      seconds,
      now: new Date(),
      variant: q.variant && q.variant.ok ? variantValuesText(q.variant.values) : "",
      variantSeed: q.variant && q.variant.ok ? q.variant.seed : undefined,
    });
    if (summary && summary.queued) {
      new Notice(t("practice-view_0012"), 7000);
    }
    this.plugin.clearSession();
    this.answeredPaths.add(q.file.path);
    this.tally.n++;
    if (correct) this.tally.correct++;
    if (this.plan) {
      const path = q.file.path;
      const seen = this.plan.results.find((item) => item.path === path);
      if (seen) Object.assign(seen, { correct, chosen, key: q.key });
      else this.plan.results.push({ path, correct, chosen, key: q.key });
    }
    this.notesText = q.sections.notes;
    this.notesDirty = false;
    this.mobileResultTab = "review";
    this.result = {
      file: q.file,
      correct,
      chosen,
      key: q.key,
      mode: q.mode,
      seconds,
      variant: q.variant,
      answerCheck,
      summary,
      errorType: "",
      flagged: fm.flagged === true,
      sections: q.sections,
      fm: q.fm,
      conf: this.conf,
      aiSession: "",
      aiHistory: [],
    };
    this.state = "result";
    this.verdictFocus = true;
    this.render();
  }

  /* ---- rendering */

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    const el = this.contentEl;
    // Keep the body class aligned with the state machine even when a render is
    // triggered by a refresh, a filter change or an error path.
    this.plugin.syncPracticeFullscreen(this);
    el.empty();
    this.timerEl = null;
    this.keyboardSubmit = null;
    const root = el.createDiv({ cls: "qt-wrap" });
    this.emptyShown = false;
    if (this.plugin.mcqEnabled && !this.plugin.mcqEnabled()) return this.renderModuleOff(root);
    if (this.state === "question") this.renderQuestion(root);
    else if (this.state === "result") this.renderResult(root);
    else if (this.state === "review") this.renderReviewPage(root);
    else if (this.state === "moduleOver") this.renderModuleOver(root);
    else if (this.state === "chat") this.renderChat(root);
    else if (this.state === "study") this.renderStudy(root);
    else if (this.state === "study-summary") this.renderStudySummary(root);
    else if (this.state === "quick-setup") this.renderQuickSetup(root);
    else if (this.state === "summary") this.renderSessionSummary(root);
    else this.renderIdle(root);
    // two-pane screens scroll inside their panes, not the whole view
    el.toggleClass("qt-no-scroll", root.hasClass("qt-wide"));
    this.focusKey = "";
    this.tick();
  }

  renderIdle(root) {
    const p = this.plugin;
    const st = p.settings;
    const questions = p.getQuestions();

    const empty = emptyState(this.app, st.questionFolder);
    if (empty) {
      this.renderEmpty(root, empty);
      return;
    }

    const only = str(st.practicePath).trim();
    if (only) {
      const bar = root.createDiv({ cls: "qt-only-note" });
      bar.createSpan({ text: t("practice-view_0208", { name: only.split("/").pop().replace(/\.md$/i, "") }) });
      const open = bar.createEl("button", { text: t("practice-view_0020"), cls: "qt-link" });
      open.addEventListener("click", () => {
        const file = p.app.vault.getAbstractFileByPath(only);
        if (file) p.app.workspace.getLeaf("tab").openFile(file);
      });
      bar.createEl("button", { text: t("practice-view_0021"), cls: "qt-link" }).addEventListener("click", async () => {
        st.practicePath = "";
        await p.save();
        this.render();
      });
    }

    // The two shortcuts people reach for before choosing a preset or filter.
    const shortcuts = root.createDiv({ cls: "qt-row qt-small-row qt-home-actions" });
    shortcuts.createEl("button", { text: t("practice-view_0022") }).addEventListener("click", () => this.startImport());
    shortcuts.createEl("button", { text: t("practice-view_0023") }).addEventListener("click", () => p.openQuickAdd());
    shortcuts.createEl("button", { text: t("practice-view_0024") }).addEventListener("click", () => p.exportQuestionFolderCommand());
    if (st.ai.enabled) {
      shortcuts.createEl("button", { text: t("practice-view_0025") }).addEventListener("click", () => {
        this.state = "chat";
        this.render();
      });
    }

    // presets
    const prow = root.createDiv({ cls: "qt-row" });
    const psel = prow.createEl("select", { cls: "qt-select qt-grow", attr: { "aria-label": t("practice-view_0026") } });
    psel.createEl("option", { value: "", text: t("practice-view_0027") });
    for (const pr of st.presets) psel.createEl("option", { value: pr.id, text: pr.name });
    psel.value = st.activePreset || "";
    psel.addEventListener("change", () => {
      p.applyPreset(psel.value);
      this.render();
    });

    const brow = root.createDiv({ cls: "qt-row qt-small-row qt-preset-actions" });
    const saveAs = brow.createEl("button", { text: t("practice-view_0028") });
    saveAs.addEventListener("click", () =>
      new NameModal(this.app, "Preset name", "", (name) => {
        p.savePreset(name);
        this.render();
      }).open()
    );
    const upd = brow.createEl("button", { text: t("practice-view_0029") });
    upd.disabled = !st.activePreset;
    upd.addEventListener("click", () => {
      p.updatePreset();
      this.render();
    });
    const del = brow.createEl("button", { text: t("practice-view_0030"), attr: { "aria-label": t("practice-view_0031") } });
    del.disabled = !st.activePreset;
    del.addEventListener("click", () => {
      const preset = (st.presets || []).find((entry) => entry.id === st.activePreset);
      p.deleteWithUndo({ label: preset ? preset.name : t("practice-view_0224"), remove: () => p.deletePreset(), onChange: () => this.render() });
    });
    if (st.activePreset && p.isModified()) root.createDiv({ cls: "qt-hint", text: t("practice-view_0032") });

    // filters: tap several values in a field (OR); add another set to OR whole sets together
    st.moreSets = st.moreSets || [];
    const sets = [st.filters, ...st.moreSets];
    const nActive = sets.filter(hasFilters).length;
    const det = root.createEl("details", { cls: "qt-filters" });
    det.open = this.filtersOpen;
    det.addEventListener("toggle", () => (this.filtersOpen = det.open));
    det.createEl("summary", {
      text: nActive
        ? t("practice-view_0033", { sel: tp("practice-view_0033-sel", nActive, { n: nActive }) })
        : t("practice-view_0033-none"),
    });
    det.createDiv({
      cls: "qt-hint",
      text: t("practice-view_0034"),
    });
    sets.forEach((set, idx) => {
      if (idx > 0) det.createDiv({ cls: "qt-or", text: t("practice-view_0035") });
      const box = det.createDiv({ cls: "qt-fset" });
      if (sets.length > 1) {
        const head = box.createDiv({ cls: "qt-fset-head" });
        head.createSpan({ text: t("practice-view_0209", { n: idx + 1 }) });
        const rm = head.createEl("button", { text: t("practice-view_0036"), cls: "qt-link" });
        rm.addEventListener("click", () => {
          if (idx === 0) {
            st.filters = st.moreSets.length ? st.moreSets.shift() : {};
          } else {
            st.moreSets.splice(idx - 1, 1);
          }
          p.save();
          this.render();
        });
      }
      for (const [key] of FILTER_FIELDS) {
        const label = t(FILTER_FIELD_KEYS[key] || key); // i18n-allow-dynamic: key is always one of the FILTER_FIELDS ids above
        const chosen = fvals(set, key);
        const counts = filterOptionCounts(questions, set, key);
        const countOf = new Map(counts.map((c) => [c.value, c.count]));
        const opts = counts.map((c) => c.value);
        for (const c of chosen) if (!opts.includes(c)) opts.push(c);
        if (!opts.length) continue;
        const asSearch = key === "folder" && p.folderSearchOn(opts.length);
        const shown = (o) => (key === "folder" ? folderLabel(o, st.questionFolder) : o);
        const toggle = (o) => {
          const cur = fvals(set, key);
          const i = cur.indexOf(o);
          if (i >= 0) cur.splice(i, 1);
          else cur.push(o);
          if (cur.length) set[key] = cur;
          else delete set[key];
          p.save();
          this.render();
        };
        const row = box.createDiv({ cls: "qt-field" });
        const lh = row.createDiv({ cls: "qt-field-head" });
        const labelId = `qt-practice-filter-${idx}-${key}`;
        // The folder filter has a text field only in search mode; the chips need no label.
        lh.createEl("label", { text: chosen.length ? `${label} (${chosen.length})` : label, attr: key === "folder" && asSearch ? { for: `${labelId}-field` } : {} });
        if (key === "folder") {
          const sw = lh.createEl("button", { text: asSearch ? t("practice-view_0222") : t("practice-view_0223"), cls: "qt-link" });
          sw.addEventListener("click", () => {
            st.folderFilterStyle = asSearch ? "buttons" : "search";
            p.save();
            this.render();
          });
        }
        if (chosen.length) {
          const clr = lh.createEl("button", { text: t("practice-view_0037"), cls: "qt-link" });
          clr.addEventListener("click", () => {
            delete set[key];
            p.save();
            this.render();
          });
        }
        if (asSearch) {
          const box2 = row.createEl("input", {
            type: "text",
            cls: "qt-fsearch",
            attr: { id: `${labelId}-field`, placeholder: t("practice-view_0038"), "aria-label": t("practice-view_0039"), name: "question-folder-filter", autocomplete: "off" },
          });
          new FolderFilterSuggest(this.app, box2, () => counts.filter((c) => !chosen.includes(c.value)), (v) => toggle(v), st.questionFolder);
        }
        const chips = row.createDiv({ cls: "qt-fchips" });
        for (const o of asSearch ? chosen : opts) {
          const n = countOf.get(o) || 0;
          const c = chips.createEl("button", { cls: "qt-fchip" });
          c.createSpan({ text: shown(o) });
          c.createSpan({ cls: "qt-fcount", text: String(n) });
          if (asSearch) setIcon(c.createSpan({ cls: "qt-fx qt-ic" }), "x");
          if (key === "folder") c.setAttr("title", o);
          c.setAttr("aria-pressed", chosen.includes(o) ? "true" : "false");
          if (chosen.includes(o)) c.addClass("is-selected");
          if (!n && chosen.includes(o)) {
            c.addClass("is-empty");
            c.setAttr("title", t("practice-view_0187"));
          }
          c.addEventListener("click", () => toggle(o));
        }
      }
    });
    const addSet = det.createEl("button", { text: t("practice-view_0040"), cls: "qt-add-set" });
    addSet.addEventListener("click", () => {
      st.moreSets.push({});
      p.save();
      this.render();
    });

    // mode
    const mrow = root.createDiv({ cls: "qt-field" });
    mrow.createEl("label", { text: t("practice-view_0041"), attr: { for: "qt-practice-mode", id: "qt-practice-mode-label" } });
    const msel = mrow.createEl("select", { cls: "qt-select", attr: { id: "qt-practice-mode", "aria-labelledby": "qt-practice-mode-label" } });
    for (const [v, key] of MODES) msel.createEl("option", { value: v, text: t(key) }); // i18n-allow-dynamic: key is one of the MODES literals in constants.js
    msel.value = st.mode;
    msel.addEventListener("change", () => {
      st.mode = msel.value;
      p.save();
      this.render();
    });

    // counts
    const pool = p.filtered(questions);
    const today = fmtDate(new Date());
    const inMode = pool.filter((q) => (MODE_PRED[st.mode] || MODE_PRED.smart)(q.fm, today)).length;
    const dueN = pool.filter((q) => isDue(q.fm, today)).length;
    const newN = pool.filter((q) => !Number(q.fm.attempts)).length;
    root.createDiv({
      cls: "qt-count",
      text: t("practice-view_0210", { match: pool.length, due: dueN, fresh: newN, mode: inMode }),
    });
    if (st.mode === "adaptive") {
      root.createDiv({
        cls: "qt-hint",
        text: t("practice-view_0042"),
      });
    }

    const start = root.createEl("button", { text: t("practice-view_0043"), cls: "mod-cta qt-primary" });
    start.disabled = inMode === 0;
    start.addEventListener("click", () => this.startPlannedSession());

    const tools = root.createDiv({ cls: "qt-row qt-small-row qt-home-actions" });
    tools.createEl("button", { text: t("practice-view_0044") }).addEventListener("click", () => p.activateToday());
    tools.createEl("button", { text: t("practice-view_0045") }).addEventListener("click", () => this.startQuickSetup());
    if (studySkinEnabled(st)) tools.createEl("button", { text: t("practice-view_0046") }).addEventListener("click", () => this.startStudySkin());
    tools.createEl("button", { text: t("practice-view_0047") }).addEventListener("click", () => p.activateTest());
    tools.createEl("button", { text: t("practice-view_0048") }).addEventListener("click", () => p.activateInsights("weak"));

    if (this.tally.n) {
      root.createDiv({ cls: "qt-hint", text: t("practice-view_0211", { correct: this.tally.correct, total: this.tally.n }) });
    }
  }

  /* ---- the module was turned off in settings */

  renderModuleOff(root) {
    root.addClass("qt-onboard");
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: t("practice-view_0049") });
    card.createDiv({
      cls: "qt-onboard-text",
      text: t("practice-view_0050"),
    });
    card.createEl("button", { text: t("practice-view_0051"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  /* ---- first run: no usable questions yet */

  renderEmpty(root, empty) {
    this.emptyShown = true;
    root.addClass("qt-onboard");
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: t("practice-view_0052") });
    card.createDiv({
      cls: "qt-onboard-text",
      text: t("practice-view_0053"),
    });
    card.createEl("button", { text: t("practice-view_0054"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.startImport());
    card.createEl("button", { text: t("practice-view_0055") }).addEventListener("click", () => this.plugin.openQuickAdd());
    card.createEl("button", { text: t("practice-view_0056") }).addEventListener("click", () => this.plugin.openWelcomeNote().catch(() => this.plugin.openWelcome()));
    card.createEl("a", { text: t("practice-view_0057"), cls: "qt-onboard-link external-link", href: QUICK_START_URL, attr: { target: "_blank", rel: "noopener" } });
    card.createDiv({ cls: "qt-onboard-text", text: t("practice-view_0058") });
    if (empty.broken.length) this.renderBroken(card, empty.broken);
  }

  renderBroken(card, broken) {
    const n = broken.length;
    const box = card.createDiv({ cls: "qt-onboard-warn" });
    box.createDiv({ text: tp("practice-view_0212", n) });
    const det = box.createEl("details", { cls: "qt-onboard-details" });
    det.createEl("summary", { text: t("practice-view_0059") });
    const SHOW = 5;
    for (const [problem, paths] of Object.entries(groupIssues(broken))) {
      det.createDiv({ cls: "qt-onboard-problem", text: t("practice-view_0213", { problem, count: paths.length }) });
      for (const path of paths.slice(0, SHOW)) {
        const a = det.createEl("a", { text: path.replace(/^.*\//, "").replace(/\.md$/i, ""), cls: "qt-onboard-note", attr: { title: path } });
        makeKeyboardClickable(
          a,
          () => {
            const f = this.app.vault.getAbstractFileByPath(path);
            if (f instanceof TFile) this.app.workspace.getLeaf("tab").openFile(f);
          },
          { role: "link" }
        );
      }
      if (paths.length > SHOW) det.createDiv({ cls: "qt-hint", text: t("practice-view_0214", { rest: paths.length - SHOW }) });
    }
  }

  /** The Import files button: choose and check a file first, then connect AI if it is readable. */
  startImport() {
    this.plugin.openPdfImport();
  }

  renderStudy(root) {
    const st = this.study;
    const card = st && st.card;
    root.addClass("qt-study");
    const bar = root.createDiv({ cls: "qt-study-bar" });
    const meta = bar.createDiv({ cls: "qt-study-meta" });
    meta.createSpan({ cls: "qt-study-mode", text: (st && STUDY_SKIN_LABELS[st.currentSkin]) || t("practice-view_0225") });
    if (st && st.mode && st.mode !== "cards") meta.createSpan({ cls: "qt-study-mode", text: studyModeLabel(st.mode) });
    if (st) meta.createSpan({ cls: "qt-study-progress", text: studyProgress(st.index, (st.queue || st.paths).length) });
    const tools = bar.createDiv({ cls: "qt-study-tools" });
    if (card) {
      const open = tools.createEl("button", { text: t("practice-view_0060"), cls: "qt-link" });
      open.addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(card.file));
    }
    const end = tools.createEl("button", { text: t("practice-view_0061"), cls: "qt-link" });
    end.addEventListener("click", () => this.endStudy());

    if (!card) {
      root.createDiv({ cls: "qt-hint", text: t("practice-view_0062") });
      return;
    }

    const path = card.file.path;
    const box = root.createDiv({ cls: "qt-study-card" });
    if (card.sections.stimulus) this.md(card.sections.stimulus, box.createDiv({ cls: "qt-study-stimulus" }), path);
    this.md(
      card.sections.question || "*No `## Question` section found in this note.*",
      box.createDiv({ cls: "qt-stem qt-study-question" }),
      path
    );

    if (st.currentSkin === "choice") {
      const choices = card.sections.choices || [];
      const key = str(card.key).toUpperCase();
      const picked = str(st.sel).toUpperCase();
      const list = box.createDiv({ cls: "qt-answers qt-study-choices" });
      for (const c of choices) {
        const isKey = st.revealed && c.letter === key;
        const isMine = st.revealed && c.letter === picked;
        const row = list.createEl("button", { text: c.letter, cls: "qt-choice qt-study-choice" });
        if (isKey) row.addClass("is-key");
        if (isMine && !isKey) row.addClass("is-miss");
        if (isMine) row.addClass("is-mine");
        if (!st.revealed && picked === c.letter) row.addClass("is-selected");
        if (st.revealed) row.disabled = true;
        this.md(c.text, row.createDiv({ cls: "qt-choice-text" }), path);
        if (isKey || isMine) {
          const tag = isKey && isMine ? t("practice-view_0226") : isKey ? t("practice-view_0227") : t("practice-view_0228");
          row.createSpan({ cls: "qt-tag", text: tag });
        }
        if (!st.revealed) {
          row.addEventListener("click", () => {
            st.sel = c.letter;
            this.render();
          });
        }
      }
      if (!st.revealed) {
        box.createDiv({
          cls: "qt-hint",
          text: st.mode === "test" ? "Choose one, then submit. Answers and scores appear at the end." : "Choose one, then reveal the answer.",
        });
      }
    }

    if (!st.revealed) {
      const actions = box.createDiv({ cls: "qt-row qt-study-actions" });
      const show = actions.createEl("button", {
        text: st.mode === "test" && st.currentSkin === "choice" ? "Submit answer" : "Show answer",
        cls: "mod-cta qt-grow",
      });
      show.addEventListener("click", () => this.revealStudyAnswer());
      const skip = actions.createEl("button", { text: t("practice-view_0063"), cls: "qt-grow" });
      skip.addEventListener("click", () => this.nextStudyCard());
      return;
    }

    const answer = card.sections.answer || (card.key ? `**Correct answer: ${card.key}**` : "");
    const answerBox = box.createDiv({ cls: "qt-study-answer" });
    if (answer) this.md(answer, answerBox.createDiv({ cls: "qt-stem" }), path);
    else answerBox.createDiv({ cls: "qt-hint", text: t("practice-view_0064") });

    if (st.recorded) {
      const summary = st.summary || {};
      const next = summary.nextReview ? t("practice-view_0217", { next: summary.nextReview }) : "";
      const recordedWord = summary.queued ? t("practice-view_0215") : t("practice-view_0216");
      box.createDiv({
        cls: "qt-study-recorded",
        text: t("practice-view_0218", { status: recordedWord, next }),
      });
      const actions = box.createDiv({ cls: "qt-row qt-study-actions" });
      actions.createEl("button", { text: t("practice-view_0065"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.nextStudyCard());
      return;
    }

    const actions = box.createDiv({ cls: "qt-row qt-study-actions" });
    const again = actions.createEl("button", { text: t("practice-view_0066"), cls: "qt-grow qt-study-again" });
    again.addEventListener("click", () => this.recordStudy("still"));
    const known = actions.createEl("button", { text: t("practice-view_0067"), cls: "mod-cta qt-grow qt-study-known" });
    known.addEventListener("click", () => this.recordStudy("known"));
  }

  renderStudySummary(root) {
    const st = this.study;
    const reviewed = st ? st.reviewed : 0;
    const recalled = st ? st.recalled : 0;
    root.addClass("qt-study");
    const mode = normalizeStudyMode(st && st.mode);
    root.createEl("h3", { text: mode === "test" ? t("practice-view_0067-test") : t("practice-view_0067-cards") });
    root.createDiv({
      cls: "qt-count",
      text: t("practice-view_0068", {
        recalled,
        reviewed,
        pct:
          mode === "test" && reviewed
            ? t("practice-view_0068-pct", { pct: Math.round((recalled / reviewed) * 100) })
            : "",
      }),
    });
    root.createDiv({ cls: "qt-hint", text: t("practice-view_0069") });
    if (mode === "test" && st && st.results.length) {
      const list = root.createDiv({ cls: "qt-study-results" });
      for (const item of st.results) {
        const row = list.createDiv({ cls: "qt-study-result" });
        row.createSpan({ cls: "qt-study-result-mark", text: item.correct ? "Correct" : "Missed" });
        row.createSpan({ cls: "qt-hint", text: item.question });
        row.createDiv({ cls: "qt-hint", text: t("practice-view_0219", { picked: item.picked || "—", key: item.key || "—" }) });
      }
    }
    const actions = root.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("practice-view_0070"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.endStudy());
    actions.createEl("button", { text: t("practice-view_0071"), cls: "qt-grow" }).addEventListener("click", () => this.startStudySkin(st && st.skin, st && st.mode));
  }

  renderQuickSetup(root) {
    const p = this.plugin;
    const pool = p.filtered(p.getQuestions());
    const today = fmtDate(new Date());
    const mode = p.settings.mode;
    const adaptive = normalizeQuickAdaptive(p.settings.quickAdaptive);
    let useRecommended = adaptive.enabled && adaptive.useRecommended !== false;
    const inMode = pool.filter((q) => (MODE_PRED[mode] || MODE_PRED.smart)(q.fm, today)).length;
    const preferredFor = (kind) => (kind === "time" ? p.settings.quickDefaults.minutes : p.settings.quickDefaults.count);
    const recommendFor = (kind) => adaptiveSessionValue(pool, { kind, base: preferredFor(kind), today, settings: adaptive });
    root.createEl("h3", { text: t("practice-view_0072") });
    root.createDiv({ cls: "qt-hint", text: t("practice-view_0073") });
    root.createDiv({ cls: "qt-count", text: tp("practice-view_0220", inMode, { mode: mode === "smart" ? t("practice-view_0221") : mode }) });
    root.createDiv({ cls: "qt-label", text: t("practice-view_0074") });
    const kind = root.createEl("select", { cls: "qt-select", attr: { "aria-label": t("practice-view_0075") } });
    kind.createEl("option", { value: "time", text: t("practice-view_0076") });
    kind.createEl("option", { value: "count", text: t("practice-view_0077") });
    kind.value = "time";
    const value = root.createEl("select", { cls: "qt-select", attr: { "aria-label": t("practice-view_0078") } });
    const recEl = root.createDiv({ cls: "qt-hint" });
    let rec = recommendFor("time");
    const fill = () => {
      rec = recommendFor(kind.value);
      value.empty();
      const baseOptions = kind.value === "time" ? QUICK_TIME_OPTIONS.slice() : QUICK_COUNT_OPTIONS.slice();
      const options = baseOptions.slice();
      if (adaptive.enabled && useRecommended && !options.includes(rec.value)) options.push(rec.value);
      options.sort((a, b) => a - b);
      options.forEach((n) => value.createEl("option", { value: String(n), text: kind.value === "time" ? `${n} minutes` : `${n} questions` }));
      const preferred = preferredFor(kind.value);
      value.value = String(adaptive.enabled && useRecommended ? rec.value : options.includes(preferred) ? preferred : options[0]);
      value.disabled = adaptive.enabled && useRecommended;
      recEl.setText(
        adaptive.enabled && useRecommended
          ? `Recommended: ${rec.value} ${kind.value === "time" ? "minutes" : "questions"} (${rec.band === "stretch" ? "stretch" : rec.band === "warmup" ? "warm-up" : "steady"}). ${rec.reason || "Using your chosen length."}`
          : adaptive.enabled
            ? "Adaptive length is on, but you chose your own length for this session."
            : "Adaptive length is off. Turn it on under Settings, MCQ Tracker, Practice to size sessions from recent recall."
      );
    };
    fill();
    kind.addEventListener("change", fill);
    if (adaptive.enabled) {
      const adaptiveRow = root.createDiv({ cls: "qt-row qt-small-row" });
      const label = adaptiveRow.createEl("label", { cls: "qt-hint" });
      const check = label.createEl("input", { type: "checkbox", attr: { "aria-label": t("practice-view_0079") } });
      check.checked = useRecommended;
      label.createSpan({ text: t("practice-view_0080") });
      check.addEventListener("change", async () => {
        useRecommended = check.checked;
        p.settings.quickAdaptive = { ...adaptive, useRecommended };
        await p.save();
        fill();
      });
    }
    const start = root.createEl("button", { text: t("practice-view_0081"), cls: "mod-cta qt-primary" });
    start.disabled = !inMode;
    start.addEventListener("click", async () => {
      const recommendation = recommendFor(kind.value);
      const selected = adaptive.enabled && useRecommended ? recommendation.value : Number(value.value);
      if (!(adaptive.enabled && useRecommended)) {
        if (kind.value === "time") p.settings.quickDefaults.minutes = selected;
        else p.settings.quickDefaults.count = selected;
        await p.save();
      }
      await this.startQuick(kind.value, selected);
    });
    const back = root.createEl("button", { text: t("practice-view_0082") });
    back.addEventListener("click", () => {
      this.state = "idle";
      this.render();
    });
  }

  renderQuestion(root) {
    const p = this.plugin;
    const q = this.current;
    const fm = q.fm;
    const closedBook = p.settings.closedBook === true;
    const paused = !p.isRunning();
    const path = q.file.path;
    const verification = str(fm.verification).toLowerCase();
    const computedCheck = str(fm.verification_method).toLowerCase() === "computed" || str(fm.verified_by).toLowerCase() === "calculation";
    if (q.variant && q.variant.error) {
      const variantBox = root.createDiv({ cls: "qt-verify-banner" });
      variantBox.createSpan({ text: t("practice-view_0083") });
      variantBox.createSpan({ text: t("practice-view_0229", { error: q.variant.error }) });
    }
    if (verification === "mismatch" || verification === "error" || verification === "review") {
      const check = root.createDiv({ cls: "qt-verify-banner" });
      const verifiedValue = str(fm.verified_answer).trim();
      const noteAnswer = str(fm.answer).trim();
      let checkPrefix = computedCheck ? t("practice-view_0233") : t("practice-view_0234");
      let checkBody = computedCheck ? t("practice-view_0241") : t("practice-view_0242");
      if (verification === "review") {
        checkPrefix = t("practice-view_0230");
        checkBody = t("practice-view_0235");
      } else if (verification === "mismatch") {
        const diffValue = verifiedValue || (computedCheck ? t("practice-view_0238") : t("practice-view_0240"));
        const saidNote = noteAnswer || t("practice-view_0239");
        checkPrefix = computedCheck ? t("practice-view_0231") : t("practice-view_0232");
        checkBody = computedCheck
          ? t("practice-view_0236", { value: diffValue, note: saidNote })
          : t("practice-view_0237", { value: diffValue, note: saidNote });
      }
      check.createSpan({ text: checkPrefix });
      check.createSpan({ text: checkBody });
    }
    root.addClass("qt-exam");
    root.addClass("qt-wide");
    // Phones get their own question screen: one slim bar, Passage/Question tabs,
    // an answer bar that only appears once a choice is picked, and a More sheet.
    const mobile = Platform.isMobile === true && p.settings.mobilePracticeView !== false;
    if (mobile) root.addClass("qt-mobile");

    // ---- header: where you are, timer, pause, flag, more
    const bar = root.createDiv({ cls: "qt-bar qt-exam-bar" + (mobile ? " qt-m-bar" : "") });
    const quickLabel = this.quickSession ? str(this.quickSession.label).trim() : "";
    const labelHasCourse = quickLabel && fm.course && quickLabel.toLowerCase().includes(str(fm.course).toLowerCase());
    const meta = [quickLabel, labelHasCourse ? "" : fm.course, fm.unit ? t("practice-view_0243", { unit: fm.unit }) : "", fm.skill || fm.section, fm.difficulty]
      .filter(Boolean)
      .join(" · ");
    if (mobile) bar.createDiv({ cls: "qt-qnum qt-m-qnum", text: String(this.questionNumber()) });
    if (mobile) bar.createDiv({ cls: "qt-meta", text: meta });
    if (!mobile) {
      const id = bar.createDiv({ cls: "qt-exam-id" });
      id.createDiv({ cls: "qt-exam-title", text: this.sectionTitle(), attr: { title: meta || this.sectionTitle() } });
      if (quickLabel) id.createDiv({ cls: "qt-exam-band", text: quickLabel });
      const dir = id.createEl("button", {
        cls: "qt-exam-directions",
        attr: { "aria-label": t("practice-view_0084"), "aria-expanded": String(this.activeTool === "help"), title: t("practice-view_0244") },
      });
      dir.createSpan({ text: t("practice-view_0085") });
      const chev = dir.createSpan({ cls: "qt-exam-chevron" });
      setIcon(chev, "chevron-down");
      dir.addEventListener("click", () => this.runTool("help"));
    }
    const clock = bar.createDiv({ cls: "qt-exam-clock" });
    const tw = clock.createDiv({ cls: "qt-timer-wrap" });
    this.timerEl = tw.createSpan({ cls: "qt-timer", attr: { role: "timer", "aria-label": t("practice-view_0086") } });
    const timerCountdown = this.quickSession && this.quickSession.kind === "time" ? quickRemainingSeconds(this.quickSession) : null;
    if (!practiceTools.timerVisible(this.timerHidden, timerCountdown === null ? Number.POSITIVE_INFINITY : timerCountdown)) {
      this.timerEl.addClass("is-hidden");
    }
    const pb = tw.createEl("button", { cls: "qt-icon-btn", attr: { "aria-label": paused ? t("practice-view_0245") : t("practice-view_0246") } });
    setIcon(pb, paused ? "play" : "pause");
    pb.addEventListener("click", () => {
      if (paused) {
        p.resumeSession();
        if (this.quickSession) resumeQuickSession(this.quickSession);
      } else {
        p.pauseSession();
        if (this.quickSession) pauseQuickSession(this.quickSession);
      }
      if (this.quickSession) {
        p.settings.quickSession = packQuickSession(this.quickSession);
        p.save();
      }
      this.render();
    });
    if (!mobile) {
      const hide = clock.createEl("button", {
        cls: "qt-timer-hide",
        text: this.timerHidden ? t("practice-view_0247") : t("practice-view_0248"),
        attr: { "aria-pressed": String(this.timerHidden), title: this.timerHidden ? t("practice-view_0249") : t("practice-view_0250") },
      });
      hide.addEventListener("click", () => {
        this.timerHidden = !this.timerHidden;
        this.render();
      });
    }
    const tools = bar.createDiv({ cls: "qt-exam-tools" });
    if (!mobile) {
      const toolButton = (icon, label, on, active) => {
        const b = tools.createEl("button", {
          cls: `qt-exam-tool${active ? " is-on" : ""}`,
          attr: { "aria-label": label, "aria-pressed": String(!!active), title: label },
        });
        const ic = b.createSpan({ cls: "qt-exam-tool-ic" });
        setIcon(ic, icon);
        b.createSpan({ cls: "qt-exam-tool-label", text: label });
        b.addEventListener("click", on);
        return b;
      };
      toolButton("highlighter", t("practice-view_0251"), () => this.runTool("highlights"), this.activeTool === "highlights");
      toolButton("calculator", t("practice-view_0252"), () => this.runTool("calculator"), this.activeTool === "calculator");
      toolButton("book-open", t("practice-view_0253"), () => this.runTool("reference"), this.activeTool === "reference");
      if (!closedBook) {
        const open = tools.createEl("button", { cls: "qt-exam-note", attr: { "aria-label": t("practice-view_0087"), title: t("practice-view_0087") } });
        setIcon(open, "file-text");
        open.addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(q.file));
      }
      const more = toolButton(
          "more-vertical",
          t("practice-view_0254"),
        () => {
          this.moreOpen = !this.moreOpen;
          this.render();
        },
        this.moreOpen
      );
      more.setAttr("aria-haspopup", "menu");
      more.setAttr("aria-expanded", String(this.moreOpen));
    }
    const flagged0 = fm.flagged === true;
    const makeFlagButton = (host, compact) => {
      const fb = host.createEl("button", { cls: compact ? "qt-icon-btn qt-m-flag" : "qt-flag" });
      const paintFlag = (on) => {
        fb.empty();
        const ic = fb.createSpan({ cls: "qt-flag-ic" });
        setIcon(ic, on ? "bookmark-check" : "bookmark");
        if (!compact) fb.createSpan({ text: on ? t("practice-view_0255") : t("practice-view_0256") });
        fb.toggleClass("is-on", !!on);
        if (!compact) host.toggleClass("is-flagged", !!on);
        if (compact) fb.setAttr("aria-label", on ? t("practice-view_0257") : t("practice-view_0258"));
      };
      if (compact) fb.setAttr("aria-label", flagged0 ? t("practice-view_0257") : t("practice-view_0258"));
      paintFlag(flagged0);
      fb.addEventListener("click", async () => {
        const now = await this.plugin.toggleFlag(q.file);
        q.fm.flagged = now;
        paintFlag(now);
      });
      return fb;
    };
    let moreBtn = null;
    if (mobile) {
      makeFlagButton(tools, true);
      moreBtn = tools.createEl("button", { cls: "qt-icon-btn qt-m-more", attr: { "aria-label": t("practice-view_0088"), "aria-haspopup": "dialog" } });
      setIcon(moreBtn, "more-horizontal");
    }

    this.renderToolsDrawer(root, q);
    if (!mobile) this.renderHighlightBar(root);
    if (!mobile) this.renderMoreMenu(root, q);

    // ---- two panes: passage on the left, question + choices on the right
    const hasStim = !!q.sections.stimulus;
    // On a phone the passage becomes a tab so the question gets the whole screen.
    const tabs = mobile && hasStim ? root.createDiv({ cls: "qt-m-tabs", attr: { role: "tablist" } }) : null;
    const split = root.createDiv({ cls: `qt-split${hasStim && !mobile ? "" : " is-single"}${mobile ? " qt-m-split" : ""}` });
    const left = hasStim ? split.createDiv({ cls: `qt-pane qt-pane-left${mobile ? " qt-m-passage" : ""}` }) : null;
    const right = split.createDiv({ cls: `qt-pane qt-pane-right${mobile ? " qt-m-question" : ""}` });
    // The seam between the passage and the question drags, the way the app lets
    // a reader give the passage more room; the same ratio survives a re-render.
    if (hasStim && !mobile) this.mountSplitHandle(split);
    // The phone question body scrolls on its own so the answer bar can stay put.
    const body = mobile ? right.createDiv({ cls: "qt-m-scroll" }) : right;
    if (this.contrast) split.addClass("qt-tools-contrast");
    if (this.expandPassage && hasStim) split.addClass("qt-passage-expanded");
    if (this.zoom !== 100) split.style.zoom = `${this.zoom}%`;
    if (this.lineReader) this.mountLineReader(split);
    if (left) {
      left.addEventListener("mouseup", () => this.rememberSelection("stimulus"));
      left.addEventListener("keyup", () => this.rememberSelection("stimulus"));
    }
    body.addEventListener("mouseup", () => this.rememberSelection("question"));
    body.addEventListener("keyup", () => this.rememberSelection("question"));
    if (tabs && left) {
      tabs.setAttr("aria-label", t("practice-view_0188"));
      const bindPanel = (panel, which) => {
        panel.setAttr("role", "tabpanel");
        panel.setAttr("id", `qt-m-panel-${which}`);
        panel.setAttr("aria-labelledby", `qt-m-tab-${which}`);
      };
      bindPanel(left, "passage");
      bindPanel(right, "question");
      const tabButtons = [];
      const show = (which) => {
        this.mobileTab = which;
        left.toggleClass("is-hidden", which !== "passage");
        right.toggleClass("is-hidden", which !== "question");
        for (const [btn, id] of tabButtons) {
          const on = id === which;
          btn.toggleClass("is-active", on);
          btn.setAttr("aria-selected", String(on));
          btn.setAttr("tabindex", on ? "0" : "-1");
        }
      };
      for (const [id, label] of [["passage", "Passage"], ["question", "Question"]]) {
        const btn = tabs.createEl("button", {
          cls: "qt-m-tab",
          text: label,
          attr: { role: "tab", id: `qt-m-tab-${id}`, "aria-controls": `qt-m-panel-${id}` },
        });
        btn.addEventListener("click", () => show(id));
        tabButtons.push([btn, id]);
      }
      tabs.addEventListener("keydown", (event) => {
        const ids = tabButtons.map(([, id]) => id);
        const at = ids.indexOf(this.mobileTab === "passage" ? "passage" : "question");
        let next = -1;
        if (event.key === "ArrowRight") next = (at + 1) % ids.length;
        else if (event.key === "ArrowLeft") next = (at - 1 + ids.length) % ids.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = ids.length - 1;
        if (next < 0) return;
        if (event.preventDefault) event.preventDefault();
        const [btn, id] = tabButtons[next];
        show(id);
        if (typeof btn.focus === "function") btn.focus();
      });
      show(this.mobileTab === "passage" ? "passage" : "question");
    }
    // The slim bar stays put: a tall stimulus must not scroll the timer and tools away.

    // ---- secondary actions: desktop keeps its footer row, phones put them behind the More sheet
    const doSkip = () => this.next();
    const doDontKnow = async () => {
      if (this.busy) return;
      this.busy = true;
      try {
        const summary = await p.recordSkip(q.file);
        new Notice(summary.nextReview ? t("practice-view_0201", { next: summary.nextReview }) : t("practice-view_0202"), 5000);
        await this.next();
      } catch (e) {
        new Notice(t("practice-view_0203", { detail: errorDetail(e) }), 7000);
      } finally {
        this.busy = false;
      }
    };
    const doKnown = () => this.setCurrentStudyStatus("known");
    const doBury = () => this.setCurrentStudyStatus("buried");
    const doSuspend = () => this.setCurrentStudyStatus("suspended");
    const doExclude = () => this.setCurrentStudyStatus("excluded");
    const doEnd = () => {
      if (this.quickSession) this.finishQuick(t("practice-view_0204"));
      else {
        this.plugin.clearSession();
        this.state = "idle";
        this.render();
      }
    };
    let ctl = null;
    let fc = null;
    let fr = null;
    if (!mobile) {
      ctl = root.createDiv({ cls: "qt-ctl" });
      const foot = ctl.createDiv({ cls: "qt-exam-foot" });
      const fl = foot.createDiv({ cls: "qt-foot-left" });
      const moreActions = fl.createEl("button", {
        cls: "qt-foot-more",
        text: t("practice-view_0089"),
        attr: { "aria-haspopup": "menu", "aria-expanded": "false" },
      });
      const footMenu = ctl.createDiv({ cls: "qt-foot-menu", attr: { role: "menu", "aria-label": t("practice-view_0090") } });
      const closeFootMenu = () => {
        footMenu.removeClass("is-open");
        moreActions.setAttr("aria-expanded", "false");
      };
      moreActions.addEventListener("click", () => {
        const open = !footMenu.hasClass("is-open");
        footMenu.toggleClass("is-open", open);
        moreActions.setAttr("aria-expanded", String(open));
      });
      footMenu.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        closeFootMenu();
        moreActions.focus();
      });
      const menuSection = (label) => footMenu.createDiv({ cls: "qt-foot-menu-heading", text: label });
      const menuItem = (label, hint, fn, cls) => {
        const item = footMenu.createEl("button", {
          cls: `qt-foot-menu-item${cls ? ` ${cls}` : ""}`,
          attr: { role: "menuitem", "aria-label": label },
        });
        item.createSpan({ cls: "qt-foot-menu-label", text: label });
        item.createSpan({ cls: "qt-foot-menu-hint", text: hint });
        item.addEventListener("click", async () => {
          closeFootMenu();
          await fn();
        });
      };
      menuSection(t("practice-view_0274"));
      menuItem(t("practice-view_0277"), t("practice-view_0278"), doSkip);
      menuItem(t("practice-view_0279"), t("practice-view_0280"), doDontKnow);
      menuSection(t("practice-view_0275"));
      menuItem(t("practice-view_0281", { days: p.knownDaysForFile(q.file) }), t("practice-view_0282"), doKnown);
      menuItem(t("practice-view_0283"), t("practice-view_0284"), doBury);
      menuItem(t("practice-view_0285"), t("practice-view_0286"), doSuspend);
      menuItem(t("practice-view_0287"), t("practice-view_0288"), doExclude, "qt-status-exclude");
      menuSection(t("practice-view_0276"));
      menuItem(t("practice-view_0289"), t("practice-view_0290"), doEnd);
      fc = foot.createDiv({ cls: "qt-foot-center" });
      fr = foot.createDiv({ cls: "qt-foot-right" });
      const pill = fc.createEl("button", {
        cls: "qt-question-pill",
        attr: {
          "aria-label": t("practice-view_0091"),
          "aria-expanded": String(this.navOpen === true),
          "aria-haspopup": "dialog",
        },
      });
      this.claimFocus("focus:nav-pill", pill);
      // A practice session has no fixed length ("Next question" keeps adding
      // one), so "1 of 1" read as a finished session. Name the position, and
      // only give a total when the session really has one.
      pill.createSpan({ text: this.plan || this.quickSession ? t("practice-view_0272", { number: this.questionNumber(), total: this.questionTotal() }) : t("practice-view_0273", { number: this.questionNumber() }) });
      const up = pill.createSpan({ cls: "qt-question-pill-ic" });
      setIcon(up, "chevron-up");
      pill.addEventListener("click", () => {
        this.navOpen = !this.navOpen;
        this.render();
      });
      const back = fr.createEl("button", { cls: "qt-foot-back", text: t("practice-view_0092") });
      back.disabled = !this.backPath();
      back.addEventListener("click", () => this.back());
    } else {
      const backdrop = root.createDiv({ cls: "qt-m-sheet-backdrop" });
      const sheet = root.createDiv({ cls: "qt-m-sheet", attr: { role: "dialog", "aria-label": t("practice-view_0093"), "aria-modal": "true" } });
      const closeSheet = () => {
        sheet.removeClass("is-open");
        backdrop.removeClass("is-open");
      };
      const add = (label, fn, cls) => {
        const b = sheet.createEl("button", { text: label, cls: cls || "" });
        b.addEventListener("click", async () => {
          closeSheet();
          await fn();
        });
      };
      sheet.createDiv({ cls: "qt-m-sheet-title", text: t("practice-view_0094") });
      const sheetSection = (label) => sheet.createDiv({ cls: "qt-m-sheet-section", text: label });
      sheetSection(t("practice-view_0274"));
      add(t("practice-view_0291"), doSkip);
      add(t("practice-view_0279"), doDontKnow);
      sheetSection(t("practice-view_0275"));
      add(t("practice-view_0292", { days: p.knownDaysForFile(q.file) }), doKnown);
      add(t("practice-view_0283"), doBury);
      add(t("practice-view_0285"), doSuspend);
      add(t("practice-view_0287"), doExclude, "qt-status-exclude");
      sheetSection(t("practice-view_0276"));
      add(t("practice-view_0294"), () => this.runTool("navigator"));
      add(t("practice-view_0295"), () => this.toggleToolsOpen());
      if (!closedBook) add(t("practice-view_0293"), () => this.app.workspace.getLeaf("tab").openFile(q.file));
      add(t("practice-view_0289"), doEnd);
      const close = sheet.createEl("button", { text: t("practice-view_0095"), cls: "qt-m-sheet-close" });
      close.addEventListener("click", closeSheet);
      backdrop.addEventListener("click", closeSheet);
      moreBtn.addEventListener("click", () => {
        const open = sheet.hasClass("is-open");
        sheet.toggleClass("is-open", !open);
        backdrop.toggleClass("is-open", !open);
      });
    }

    if (!mobile) this.renderQuestionNav(root);

    if (paused) {
      body.createDiv({ cls: "qt-paused", text: t("practice-view_0096") });
      if (!mobile) {
        root.appendChild(ctl);
        fc.remove();
        fr.remove();
      }
      return;
    }

    if (left) {
      const stimulusEl = left.createDiv({ cls: "qt-stimulus" });
      this.md(q.sections.stimulus, stimulusEl, path);
      this.decorateFigures(stimulusEl);
      this.paintHighlights(stimulusEl, path, "stimulus");
    }

    // question header: number badge + flag (like "Mark for Review"); the phone bar already carries both
    if (!mobile) {
      const qh = body.createDiv({ cls: "qt-qhead" });
      qh.createSpan({ cls: "qt-qnum", text: String(this.questionNumber()) });
      makeFlagButton(qh, false);
      qh.createDiv({ cls: "qt-qhead-rule" });
      const hl = qh.createEl("button", {
        cls: `qt-qhead-hl${this.activeTool === "highlights" ? " is-on" : ""}`,
        attr: { "aria-label": t("practice-view_0097"), "aria-pressed": String(this.activeTool === "highlights"), title: "Highlights and notes" },
      });
      setIcon(hl, "highlighter");
      hl.addEventListener("click", () => this.runTool("highlights"));
    }

    if (closedBook) {
      body.createDiv({
        cls: "qt-hint qt-closed-book",
        text: t("practice-view_0098"),
      });
    }

    const stemEl = body.createDiv({ cls: "qt-stem" });
    this.md(q.sections.question || "*No `## Question` section found in this note.*", stemEl, path);
    this.decorateFigures(stemEl);
    this.paintHighlights(stemEl, path, "question");

    const hintText = str(q.sections.hint).trim();
    if (hintText && p.settings.hints === true && !closedBook) {
      const hintRow = body.createDiv({ cls: "qt-hint qt-question-hint" });
      const hintBtn = hintRow.createEl("button", {
        text: this.hintShown ? "Hide hint" : "Show hint",
        cls: "qt-link",
        attr: { "aria-expanded": String(this.hintShown) },
      });
      if (this.hintShown) this.md(hintText, hintRow.createDiv({ cls: "qt-hint-text" }), path);
      hintBtn.addEventListener("click", () => {
        this.hintShown = !this.hintShown;
        this.render();
      });
    }

    const mode = q.mode;
    const answerBar = mobile ? right.createDiv({ cls: "qt-m-answerbar" }) : null;
    const submitHost = mobile ? answerBar : fr;
    let submit = null;
    const ready = () => {
      if (!this.sel) return false;
      if (mode !== "match") return !practiceTools.isEliminated(this.toolLetters(path), this.sel);
      if (parseChoiceSet(this.sel).some((letter) => practiceTools.isEliminated(this.toolLetters(path), letter))) return false;
      const picks = parsePicks(this.sel);
      return picks.length === q.pairs.length && picks.every((pick) => pick >= 0);
    };
    let gate = null;
    const refresh = () => {
      const armed = ready();
      if (submit) submit.disabled = !(armed && this.conf);
      if (answerBar) answerBar.toggleClass("is-armed", armed);
      // A disabled Submit used to give no reason. Name the gate while it is
      // the only thing standing between the answer and Submit.
      if (gate) gate.setText(armed && !this.conf ? "Choose how sure you are to enable Submit." : "");
    };

    // answer input
    const ans = body.createDiv({ cls: "qt-answers" });
    if (mode === "mcq" || mode === "multi") {
      const n = Number(fm.choices) || q.sections.choices.length || 4;
      const letters = "ABCDEFGH".slice(0, n).split("");
      const byLetter = Object.fromEntries(q.sections.choices.map((c) => [c.letter, c.text]));
      const multi = mode === "multi";
      const picked = new Set(parseChoiceSet(this.sel));
      const btns = [];
      const eliminated = this.toolLetters(path);
      for (const L of letters) {
        const row = ans.createDiv({ cls: "qt-choice-row" });
        const b = row.createEl("button", { cls: "qt-choice" });
        b.createSpan({ cls: "qt-letter", text: L });
        if (byLetter[L]) {
          const choiceText = b.createDiv({ cls: "qt-choice-text" });
          this.md(byLetter[L], choiceText, path);
          this.paintHighlights(choiceText, path, "question");
        }
        const crossed = practiceTools.isEliminated(eliminated, L);
        if (crossed) {
          b.addClass("is-eliminated");
          row.addClass("is-eliminated");
        }
        b.addEventListener("click", () => {
          // A drag that selects the option's text must not also choose it.
          if (this.selectionInside(b)) return;
          // With the cross-out tool switched on, tapping a choice crosses it out
          // on any screen. The outside control does the same without the mode.
          if (this.eliminatorMode) {
            practiceTools.toggleEliminated(eliminated, L);
            const off = practiceTools.isEliminated(eliminated, L);
            if (off && (picked.has(L) || this.sel === L)) {
              picked.delete(L);
              this.sel = multi ? formatChoiceSet([...picked]) : "";
            }
            row.toggleClass("is-eliminated", off);
            b.toggleClass("is-eliminated", off);
            b.setAttr("aria-pressed", String(multi ? picked.has(L) : this.sel === L));
            refresh();
            return;
          }
          if (practiceTools.isEliminated(eliminated, L)) {
            new Notice(t("practice-view_0013"));
            return;
          }
          if (multi) {
            if (picked.has(L)) picked.delete(L);
            else picked.add(L);
            this.sel = formatChoiceSet([...picked]);
          } else {
            this.sel = L;
          }
          // The pressed state is painted with the class every time, not set
          // once at build time: a second choice has to release the first.
          btns.forEach((x, i) => {
            const on = multi ? picked.has("ABCDEFGH"[i]) : x === b;
            x.toggleClass("is-selected", on);
            x.setAttr("aria-pressed", String(on));
          });
          refresh();
        });
        if ((multi ? picked.has(L) : this.sel === L) && !practiceTools.isEliminated(eliminated, L)) b.addClass("is-selected");
        b.setAttr("aria-pressed", String(multi ? picked.has(L) : this.sel === L));
        btns.push(b);
        if (mobile) continue;
        // One control that stays put: pressed means crossed out, and pressing
        // it again brings the choice back. Replacing it with an Undo pill
        // rebuilt the question and lost the reader's place.
        const mark = row.createEl("button", {
          cls: `qt-choice-mark${crossed ? " is-on" : ""}`,
          attr: {
            "aria-label": crossed ? t("practice-view_0296", { letter: L }) : t("practice-view_0297", { letter: L }),
            title: crossed ? t("practice-view_0298") : t("practice-view_0299"),
            "aria-pressed": String(crossed),
          },
        });
        mark.createSpan({ cls: "qt-choice-mark-letter", text: L });
        const arrow = mark.createSpan({ cls: "qt-choice-mark-arrow" });
        setIcon(arrow, "arrow-right");
        mark.addEventListener("click", () => {
          practiceTools.toggleEliminated(eliminated, L);
          const off = practiceTools.isEliminated(eliminated, L);
          if (off && (this.sel === L || picked.has(L))) {
            picked.delete(L);
            this.sel = multi ? formatChoiceSet([...picked]) : "";
          }
          row.toggleClass("is-eliminated", off);
          b.toggleClass("is-eliminated", off);
          b.setAttr("aria-pressed", String(multi ? picked.has(L) : this.sel === L));
          mark.toggleClass("is-on", off);
          mark.setAttr("aria-pressed", String(off));
          mark.setAttr("aria-label", off ? t("practice-view_0296", { letter: L }) : t("practice-view_0297", { letter: L }));
          mark.setAttr("title", off ? t("practice-view_0298") : t("practice-view_0299"));
          refresh();
        });
      }
      if (multi) ans.createDiv({ cls: "qt-hint", text: t("practice-view_0099") });
    } else if (mode === "tf") {
      const btns = [];
      for (const option of trueFalseLabels(q.sections.choices)) {
        const b = ans.createEl("button", { cls: "qt-choice qt-choice-tf" });
        const tfText = b.createSpan({ cls: "qt-choice-text", text: option.label });
        this.paintHighlights(tfText, path, "question");
        b.addEventListener("click", () => {
          if (this.selectionInside(b)) return;
          this.sel = option.value;
          btns.forEach((x) => x.toggleClass("is-selected", x === b));
          refresh();
        });
        if (this.sel === option.value) b.addClass("is-selected");
        btns.push(b);
      }
    } else if (mode === "spr") {
      const fill = /fill|cloze|blank/i.test(str(fm.question_type));
      const input = ans.createEl("input", {
        type: "text",
        cls: "qt-spr",
        attr: { placeholder: fill ? t("practice-view_0300") : t("practice-view_0228"), "aria-label": fill ? t("practice-view_0302") : t("practice-view_0228"), name: "practice-answer", autocomplete: "off" },
      });
      input.value = this.sel;
      input.addEventListener("input", () => {
        this.sel = input.value.trim();
        refresh();
      });
    } else if (mode === "match") {
      renderMatchPicker({
        container: ans,
        pairs: q.pairs,
        order: this.matchOrder,
        picks: parsePicks(this.sel),
        renderLeft: (text, el) => this.md(text, el, path),
        hint: t("practice-view_0303"),
        onChange: (index, value) => {
          const width = q.pairs.length;
          const next = parsePicks(this.sel);
          for (let i = 0; i < width; i++) if (!Number.isInteger(next[i])) next[i] = -1;
          next[index] = value;
          this.sel = JSON.stringify(next.slice(0, width));
          refresh();
        },
      });
    } else {
      // No usable key: still show the choices (read-only) and let you self-grade.
      if (q.sections.choices.length) {
        const list = ans.createDiv({ cls: "qt-readonly-choices" });
        for (const c of q.sections.choices) {
          const line = list.createDiv({ cls: "qt-choice qt-choice-static" });
          line.createSpan({ cls: "qt-letter", text: c.letter });
          this.md(c.text, line.createDiv({ cls: "qt-choice-text" }), path);
        }
      }
      ans.createDiv({ cls: "qt-hint", text: t("practice-view_0100") });
      const row = ans.createDiv({ cls: "qt-row" });
      const btns = [];
      for (const [v, label] of [["correct", t("practice-view_0304")], ["incorrect", t("practice-view_0305")]]) {
        const b = row.createEl("button", { text: label, cls: "qt-choice qt-grow" });
        b.addEventListener("click", () => {
          this.sel = v;
          btns.forEach((x) => x.toggleClass("is-selected", x === b));
          refresh();
        });
        btns.push(b);
      }
    }

    if (!mobile) root.appendChild(ctl); // the exam footer spans both panes
    // confidence: desktop keeps it under the choices; the phone bar reveals it with an answer
    const confHost = mobile ? answerBar : fr.createDiv({ cls: "qt-foot-conf" });
    confHost.setAttr("role", "group");
    confHost.setAttr("aria-label", mobile ? t("practice-view_0306") : t("practice-view_0307"));
    confHost.createSpan({ cls: "qt-foot-label", text: mobile ? t("practice-view_0306") : t("practice-view_0307") });
    const crow = confHost.createDiv({ cls: "qt-conf-row" });
    const cbtns = [];
    p.settings.confidenceLabels.slice(0, 3).forEach((label, i) => {
      const b = crow.createEl("button", { text: label, cls: "qt-conf", attr: { "aria-pressed": String(this.conf === i + 1) } });
      if (this.conf === i + 1) b.addClass("is-selected");
      b.addEventListener("click", () => {
        this.conf = i + 1;
        cbtns.forEach((x, index) => {
          const on = this.conf === index + 1;
          x.toggleClass("is-selected", on);
          x.setAttr("aria-pressed", String(on));
        });
        refresh();
      });
      cbtns.push(b);
    });

    gate = submitHost.createSpan({ cls: "qt-hint qt-submit-gate", attr: { id: "qt-submit-gate" } });
    submit = submitHost.createEl("button", {
      text: t("practice-view_0101"),
      cls: "mod-cta qt-submit",
      attr: { "aria-describedby": "qt-submit-gate" },
    });
    refresh();
    const submitFromKeyboard = () => {
      if (!submit || submit.disabled) return false;
      submit.disabled = true;
      this.submit();
      return true;
    };
    submitFromKeyboard.ready = () => !!submit && !submit.disabled;
    this.keyboardSubmit = submitFromKeyboard;
    submit.addEventListener("click", () => {
      submit.disabled = true;
      this.submit();
    });
  }

  /* ---- Bluebook-style exam chrome */

  /** The question's position in this session, as the number badge shows it. */
  questionNumber() {
    if (this.quickSession) return this.quickSession.index + 1;
    if (this.plan) return Math.min(this.plan.paths.length, this.plan.index + 1);
    return Math.max(1, this.visited.length || this.tally.n + 1);
  }

  /** How many questions this session holds so far, as the footer pill reads it. */
  questionTotal() {
    if (this.quickSession) return this.quickSession.paths.length;
    if (this.plan) return this.plan.paths.length;
    return Math.max(this.visited.length, this.questionNumber());
  }

  /** The question one step back in this session, or "" at the first one. */
  backPath() {
    const current = this.current ? this.current.file.path : "";
    const at = this.visited.findIndex((item) => item.path === current);
    return at > 0 ? this.visited[at - 1].path : "";
  }

  async back() {
    const path = this.backPath();
    if (!path) return;
    if (this.quickSession) {
      const at = this.quickSession.paths.indexOf(path);
      if (at >= 0) {
        this.quickSession.index = at;
        this.plugin.settings.quickSession = packQuickSession(this.quickSession);
        await this.plugin.save();
      }
    }
    const question = this.plugin.getQuestions().find((item) => item.file.path === path);
    if (!question) return;
    await this.loadQuestion(question, false);
    this.render();
  }

  /** The header's More menu: the tools and session actions that do not fit the bar. */
  renderMoreMenu(root, q) {
    if (!this.moreOpen) return;
    const menu = root.createDiv({ cls: "qt-more-menu", attr: { role: "menu" } });
    const item = (icon, label, on) => {
      const b = menu.createEl("button", { cls: "qt-more-item", attr: { role: "menuitem" } });
      const ic = b.createSpan({ cls: "qt-more-ic" });
      setIcon(ic, icon);
      b.createSpan({ text: label });
      b.addEventListener("click", () => {
        this.moreOpen = false;
        on();
      });
    };
    item("list", t("practice-view_0294"), () => this.runTool("navigator"));
    item("help-circle", t("practice-view_0308"), () => this.runTool("help"));
    item("keyboard", t("practice-view_0309"), () => this.runTool("shortcuts"));
    item("accessibility", t("practice-view_0310"), () => this.runTool("assistive"));
    item("scan-line", this.lineReader ? t("practice-view_0311") : t("practice-view_0312"), () => this.runTool("line-reader"));
    item("contrast", this.contrast ? t("practice-view_0313") : t("practice-view_0314"), () => this.runTool("contrast"));
    item("zoom-in", t("practice-view_0315", { label: practiceTools.zoomLabel(this.zoom) }), () => this.runTool("zoom"));
    if (q && q.sections && q.sections.stimulus) {
      item("maximize-2", this.expandPassage ? t("practice-view_0316") : t("practice-view_0317"), () => this.runTool("expand"));
    }
    if (this.plugin.settings.closedBook !== true) {
      item("file-text", t("practice-view_0087"), () => this.app.workspace.getLeaf("tab").openFile(q.file));
    }
    item("person-standing", t("practice-view_0318"), () => this.runTool("break"));
    item("x", this.quickSession ? t("practice-view_0319") : t("practice-view_0289"), () => this.endPracticeSession());
  }

  endPracticeSession() {
    if (this.quickSession) {
      this.finishQuick(t("practice-view_0204"));
      return;
    }
    this.plugin.clearSession();
    this.plan = null;
    this.state = "idle";
    this.render();
  }

  /* ---- section header, question menu, review page, module hand-off */

  /** The section name the header shows: "Reading and Writing" or "Math". */
  sectionName() {
    const fm = (this.current && this.current.fm) || {};
    const section = str(fm.section).trim();
    const words = `${section} ${str(fm.course).trim()}`.trim();
    if (/math|algebra|geometry|trig|calculus|statistic/i.test(words)) return t("practice-view_0259");
    if (/read|writ|verbal|english|language/i.test(words)) return t("practice-view_0260");
    return section || str(fm.course).trim() || t("practice-view_0261");
  }

  /** Practice runs as one section; a quick session is still that section. */
  sectionNumber() {
    return 1;
  }

  sectionTitle() {
    return t("practice-view_0262", { num: this.sectionNumber(), name: this.sectionName() });
  }

  /** What a question-menu number means to a screen reader. */
  navLabel(item) {
    const navState = item.answered ? t("practice-view_0263") : t("practice-view_0264");
    const navFlagged = item.flagged ? t("practice-view_0265") : "";
    const navCurrent = item.current ? t("practice-view_0266") : "";
    return t("practice-view_0267", { number: item.number, state: navState, flagged: navFlagged, current: navCurrent });
  }

  /** The question menu that drops out of the footer pill. */
  renderQuestionNav(root) {
    if (!this.navOpen) return;
    const box = root.createDiv({
      cls: "qt-question-nav",
      attr: { role: "dialog", "aria-modal": "true", "aria-labelledby": "qt-question-nav-title" },
    });
    box.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      this.navOpen = false;
      this.render("focus:nav-pill");
    });
    const head = box.createDiv({ cls: "qt-question-nav-head" });
    head.createSpan({ cls: "qt-question-nav-title", text: t("practice-view_0271", { name: this.sectionName() }), attr: { id: "qt-question-nav-title" } });
    const close = head.createEl("button", { cls: "qt-question-nav-close", attr: { "aria-label": t("practice-view_0102") } });
    setIcon(close, "x");
    close.addEventListener("click", () => {
      this.navOpen = false;
      this.render("focus:nav-pill");
    });
    const legend = box.createDiv({ cls: "qt-question-nav-legend" });
    const key = (kind, label) => {
      const item = legend.createSpan({ cls: `qt-question-nav-key qt-question-nav-key-${kind}` });
      item.createSpan({ cls: "qt-question-nav-swatch" });
      item.createSpan({ text: label });
    };
    key("current", t("practice-view_0268"));
    key("unanswered", t("practice-view_0269"));
    key("flagged", t("practice-view_0270"));
    const grid = box.createDiv({ cls: "qt-question-nav-grid" });
    // The panel behaves as a dialog: it takes focus onto the question the
    // reader is on, not the top of the pane behind it.
    let focusedCurrent = false;
    for (const item of this.navigatorItems()) {
      const cell = grid.createEl("button", {
        cls: `qt-question-nav-num${item.answered ? " is-answered" : ""}${item.current ? " is-current" : ""}`,
        text: String(item.number),
        attr: { "aria-label": this.navLabel(item) },
      });
      if (item.current) {
        const pin = cell.createSpan({ cls: "qt-question-nav-pin" });
        setIcon(pin, "map-pin");
      }
      if (item.flagged) {
        const flag = cell.createSpan({ cls: "qt-question-nav-flag" });
        setIcon(flag, "flag");
      }
      cell.addEventListener("click", () => this.goToQuestion(item.path));
      if (item.current && !focusedCurrent) {
        focusedCurrent = true;
        if (typeof cell.focus === "function") cell.focus();
      }
    }
    const go = box.createEl("button", { cls: "qt-question-nav-go", text: t("practice-view_0103") });
    go.addEventListener("click", () => this.goToReview());
    // Tab stays inside the open panel: everything behind it is inert.
    const focusables = [close].concat(grid.children.slice(), [go]);
    let at = 0;
    focusables.forEach((el, i) => {
      if (el && typeof el.addEventListener === "function") el.addEventListener("focus", () => { at = i; });
    });
    box.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || !focusables.length) return;
      event.preventDefault();
      at = (at + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length;
      const target = focusables[at];
      if (target && typeof target.focus === "function") target.focus();
    });
  }

  goToReview() {
    this.navOpen = false;
    this.state = "review";
    this.render();
  }

  /** Check Your Work: every question in the session, then the module hand-off. */
  renderReviewPage(root) {
    root.addClass("qt-exam");
    root.addClass("qt-wide");
    const bar = root.createDiv({ cls: "qt-bar qt-exam-bar" });
    const id = bar.createDiv({ cls: "qt-exam-id" });
    id.createDiv({ cls: "qt-exam-title", text: this.sectionTitle() });
    const dir = id.createEl("button", { cls: "qt-exam-directions", attr: { "aria-label": t("practice-view_0104") } });
    dir.createSpan({ text: t("practice-view_0105") });
    const chev = dir.createSpan({ cls: "qt-exam-chevron" });
    setIcon(chev, "chevron-down");
    dir.addEventListener("click", () => this.runTool("help"));
    const clock = bar.createDiv({ cls: "qt-exam-clock" });
    const tw = clock.createDiv({ cls: "qt-timer-wrap" });
    this.timerEl = tw.createSpan({ cls: "qt-timer", attr: { role: "timer", "aria-label": t("practice-view_0106") } });

    const body = root.createDiv({ cls: "qt-review" });
    body.createDiv({ cls: "qt-review-title", text: t("practice-view_0107") });
    body.createDiv({ cls: "qt-review-hint", text: t("practice-view_0108") });
    body.createDiv({ cls: "qt-review-hint", text: t("practice-view_0109") });
    const card = body.createDiv({ cls: "qt-review-card" });
    const head = card.createDiv({ cls: "qt-review-head" });
    head.createSpan({ cls: "qt-review-head-title", text: t("practice-view_0271", { name: this.sectionName() }) });
    const legend = head.createDiv({ cls: "qt-review-legend" });
    const key = (kind, label) => {
      const item = legend.createSpan({ cls: `qt-review-key qt-review-key-${kind}` });
      item.createSpan({ cls: "qt-review-swatch" });
      item.createSpan({ text: label });
    };
    key("unanswered", t("practice-view_0269"));
    key("flagged", t("practice-view_0270"));
    const grid = card.createDiv({ cls: "qt-review-grid" });
    for (const item of this.navigatorItems()) {
      const cell = grid.createEl("button", {
        cls: `qt-review-num${item.answered ? " is-answered" : ""}${item.current ? " is-current" : ""}`,
        text: String(item.number),
        attr: { "aria-label": this.navLabel(item) },
      });
      if (item.flagged) {
        const flag = cell.createSpan({ cls: "qt-review-flag" });
        setIcon(flag, "flag");
      }
      cell.addEventListener("click", () => {
        this.state = "question";
        this.goToQuestion(item.path);
      });
    }

    const ctl = root.createDiv({ cls: "qt-ctl" });
    const foot = ctl.createDiv({ cls: "qt-exam-foot" });
    foot.createDiv({ cls: "qt-foot-center" });
    const right = foot.createDiv({ cls: "qt-foot-right" });
    const back = right.createEl("button", { cls: "qt-foot-back", text: t("practice-view_0110") });
    back.addEventListener("click", () => {
      this.state = "question";
      this.render();
    });
    const done = right.createEl("button", { cls: "qt-submit", text: t("practice-view_0111") });
    done.addEventListener("click", () => this.finishReview());
  }

  finishReview() {
    this.state = "moduleOver";
    this.render("moduleOver");
  }

  renderModuleOver(root) {
    root.addClass("qt-module-over");
    const body = root.createDiv({ cls: "qt-module-over-body" });
    body.setAttr("role", "status");
    body.setAttr("aria-live", "polite");
    body.createDiv({ cls: "qt-module-over-title", text: t("practice-view_0112") });
    body.createDiv({ cls: "qt-module-over-line", text: t("practice-view_0113") });
    body.createDiv({ cls: "qt-module-over-line", text: t("practice-view_0114") });
    body.createDiv({ cls: "qt-module-over-warn", text: t("practice-view_0115") });
    const go = body.createEl("button", { cls: "qt-module-over-go", text: t("practice-view_0116") });
    go.addEventListener("click", () => this.leaveModuleOver());
    // The screen never moves on by itself: it waits for this press, and the
    // keyboard starts on the button so a screen reader hears what to do next.
    this.claimFocus("moduleOver", go);
  }

  leaveModuleOver() {
    // One press, one advance: a second press (or a stale button) is ignored.
    if (this.state !== "moduleOver") return;
    this.endPracticeSession();
  }

  /** The draggable seam between the passage and the question. */
  mountSplitHandle(split) {
    if (!split || typeof split.createDiv !== "function") return null;
    const handle = split.createDiv({
      cls: "qt-split-handle",
      attr: { role: "separator", "aria-orientation": "vertical", "aria-label": t("practice-view_0117"), tabindex: "0" },
    });
    // The ratio is one custom property: the stylesheet turns it into the grid
    // columns, so a narrow pane's stacked rules can drop it. Writing an inline
    // grid-template-columns instead left a dragged seam two columns wide inside
    // the stacked 38% row, with the panes squeezed into the top of the pane.
    const apply = (ratio) => {
      this.splitRatio = Math.min(0.8, Math.max(0.2, ratio));
      if (split.style && typeof split.style.setProperty === "function") {
        split.style.setProperty("--qt-split", `${(this.splitRatio * 100).toFixed(2)}%`);
      }
      handle.setAttr("aria-valuenow", String(Math.round(this.splitRatio * 100)));
    };
    if (this.splitRatio !== 0.5) apply(this.splitRatio);
    handle.addEventListener("dblclick", () => apply(0.5));
    handle.addEventListener("keydown", (event) => {
      const step = event && event.shiftKey ? 0.08 : 0.02;
      if (event && event.key === "ArrowLeft") {
        apply(this.splitRatio - step);
        event.preventDefault();
      } else if (event && event.key === "ArrowRight") {
        apply(this.splitRatio + step);
        event.preventDefault();
      }
    });
    let drag = null;
    const track = (event) => {
      if (!drag) return;
      const rect = typeof split.getBoundingClientRect === "function" ? split.getBoundingClientRect() : null;
      if (!rect || !rect.width) return;
      apply(drag.ratio + (event.clientX - drag.x) / rect.width);
    };
    const stop = () => {
      drag = null;
      if (typeof activeDocument !== "undefined" && activeDocument && typeof activeDocument.removeEventListener === "function") {
        activeDocument.removeEventListener("pointermove", track, true);
        activeDocument.removeEventListener("pointerup", stop, true);
      }
    };
    handle.addEventListener("pointerdown", (event) => {
      drag = { x: event.clientX, ratio: this.splitRatio };
      if (typeof activeDocument !== "undefined" && activeDocument && typeof activeDocument.addEventListener === "function") {
        activeDocument.addEventListener("pointermove", track, true);
        activeDocument.addEventListener("pointerup", stop, true);
      }
    });
    return handle;
  }

  /** The shortcuts table, reachable from the header's More menu. */
  renderShortcutsPanel(panel) {
    panel.createDiv({ cls: "qt-hint", text: t("practice-view_0118") });
    const table = panel.createDiv({ cls: "qt-shortcuts" });
    for (const row of practiceTools.TOOL_SHORTCUTS) {
      const line = table.createDiv({ cls: "qt-shortcut-row" });
      line.createSpan({ cls: "qt-shortcut-keys", text: row.keys });
      line.createSpan({ text: row.label });
    }
  }

  /** Assistive technology: the display switches this plugin actually owns. */
  renderAssistivePanel(panel) {
    panel.createDiv({ cls: "qt-hint", text: t("practice-view_0119") });
    const row = (label, on, toggle) => {
      const line = panel.createDiv({ cls: "qt-assist-row" });
        const toggleState = on ? t("practice-view_0324") : t("practice-view_0325");
        const button = line.createEl("button", {
        cls: `qt-assist-toggle${on ? " is-on" : ""}`,
        text: on ? t("practice-view_0321") : t("practice-view_0322"),
          attr: { "aria-pressed": String(on), "aria-label": t("practice-view_0323", { label, state: toggleState }) },
      });
      line.createSpan({ cls: "qt-assist-label", text: label });
      button.addEventListener("click", toggle);
    };
    row(t("practice-view_0312"), !!this.lineReader, () => this.runTool("line-reader"));
    row(t("practice-view_0314"), !!this.contrast, () => this.runTool("contrast"));
    row(t("practice-view_0320"), !!this.expandPassage, () => this.runTool("expand"));
    panel.createDiv({ cls: "qt-hint", text: t("practice-view_0326", { label: practiceTools.zoomLabel(this.zoom) }) });
  }

  /** An unscheduled break pauses this practice timer. */
  renderBreakPanel(panel) {
    panel.createDiv({
      cls: "qt-hint",
      text: t("practice-view_0120"),
    });
    if (!this.breakStartedAt) {
      const start = panel.createEl("button", { cls: "mod-cta", text: t("practice-view_0121") });
      start.addEventListener("click", () => {
        this.breakStartedAt = Date.now();
        this.plugin.pauseSession();
        this.render();
      });
      return;
    }
    const seconds = Math.max(0, Math.round((Date.now() - this.breakStartedAt) / 1000));
    panel.createDiv({ cls: "qt-break-clock", text: t("practice-view_0327", { time: fmtClock(seconds) }) });
    const resume = panel.createEl("button", { cls: "mod-cta", text: t("practice-view_0122") });
    resume.addEventListener("click", () => {
      this.breakStartedAt = 0;
      this.plugin.resumeSession();
      this.render();
    });
  }

  /** The graphing tab's plot, drawn from the same restricted evaluator. */
  renderCalcGraph(panel, calc) {
    const box = panel.createDiv({ cls: "qt-calc-graph" });
    const plot = calculator.plotPath(calc.expression);
    if (plot.error) {
      box.createDiv({ cls: "qt-calc-error", text: plot.error });
      return;
    }
    if (typeof box.createSvg === "function") {
      const svg = box.createSvg("svg", { attr: { viewBox: "0 0 320 240", role: "img", "aria-label": t("practice-view_0123") } });
      for (let i = 1; i < 4; i++) {
        svg.createSvg("line", { cls: "qt-calc-grid", attr: { x1: String((320 / 4) * i), y1: "0", x2: String((320 / 4) * i), y2: "240" } });
        svg.createSvg("line", { cls: "qt-calc-grid", attr: { x1: "0", y1: String((240 / 4) * i), x2: "320", y2: String((240 / 4) * i) } });
      }
      svg.createSvg("line", { cls: "qt-calc-axis", attr: { x1: "160", y1: "0", x2: "160", y2: "240" } });
      svg.createSvg("line", { cls: "qt-calc-axis", attr: { x1: "0", y1: "120", x2: "320", y2: "120" } });
      if (plot.path) {
        svg.createSvg("path", { cls: "qt-calc-curve", attr: { d: plot.path } });
      } else {
        svg.createSvg("text", { cls: "qt-calc-hint", attr: { x: "160", y: "128", "text-anchor": "middle" } }).textContent = t("practice-view_0328");
      }
    }
    box.createDiv({ cls: "qt-calc-range", text: t("practice-view_0329", { min: plot.xMin, max: plot.xMax }) });
  }

  /**
   * Wraps each rendered image in a figure with its own zoom toolbar, the way the
   * official app frames a graph. Nothing is fetched and the image itself is
   * untouched: the toolbar only changes the element's width and expansion.
   */
  decorateFigures(container) {
    if (!container || typeof container.querySelectorAll !== "function") return 0;
    let images = null;
    try {
      images = container.querySelectorAll("img");
    } catch (e) {
      return 0;
    }
    if (!images || !images.length) return 0;
    let wrapped = 0;
    for (const img of Array.prototype.slice.call(images, 0, 6)) {
      if (!img || !img.ownerDocument || typeof img.ownerDocument.createElement !== "function") continue;
      if (typeof img.closest === "function" && img.closest(".qt-figure")) continue;
      if (!img.parentNode || typeof img.parentNode.insertBefore !== "function") continue;
      const doc = img.ownerDocument;
      const figure = doc.createElement("div");
      figure.className = "qt-figure";
      const bar = doc.createElement("div");
      bar.className = "qt-figure-bar";
      const pct = doc.createElement("span");
      pct.className = "qt-figure-zoom";
      pct.textContent = "100%";
      let zoom = 100;
      const apply = (value) => {
        zoom = Math.min(200, Math.max(50, value));
        if (img.style) {
          img.style.width = zoom === 100 ? "" : `${zoom}%`;
          img.style.maxWidth = zoom === 100 ? "" : `${zoom}%`;
        }
        pct.textContent = `${zoom}%`;
        return zoom;
      };
      const addButton = (icon, label, on) => {
        const b = doc.createElement("button");
        b.className = "qt-figure-btn";
        b.setAttribute("aria-label", label);
        b.setAttribute("title", label);
        const ic = doc.createElement("span");
        ic.className = "qt-figure-btn-ic";
        setIcon(ic, icon);
        b.appendChild(ic);
        b.addEventListener("click", on);
        bar.appendChild(b);
        return b;
      };
      addButton("zoom-out", t("practice-view_0330"), () => apply(zoom - 25));
      addButton("zoom-in", t("practice-view_0331"), () => apply(zoom + 25));
      bar.appendChild(pct);
      addButton("rotate-ccw", t("practice-view_0332"), () => apply(100));
      addButton("maximize-2", t("practice-view_0333"), () => figure.classList.toggle("is-expanded"));
      img.parentNode.insertBefore(figure, img);
      figure.appendChild(bar);
      figure.appendChild(img);
      wrapped++;
    }
    return wrapped;
  }

  /* ---- Bluebook-style testing tools */

  toggleToolsOpen() {
    this.toolsOpen = !this.toolsOpen;
    this.moreOpen = false;
    if (!this.toolsOpen) this.activeTool = "";
    this.render();
  }

  /** Runs one tool from a button or a keyboard shortcut. */
  runTool(id) {
    if (this.state !== "question") return;
    const action = String(id || "");
    if (!action) return;
    this.moreOpen = false;
    if (action === "zoom-in") {
      this.zoom = practiceTools.zoomIn(this.zoom);
      this.render();
      return;
    }
    if (action === "zoom-out") {
      this.zoom = practiceTools.zoomOut(this.zoom);
      this.render();
      return;
    }
    if (action === "zoom-reset") {
      this.zoom = 100;
      this.render();
      return;
    }
    if (action === "review") {
      const file = this.current ? this.current.file : null;
      if (!file) return;
      this.plugin.toggleFlag(file).then((now) => {
        if (this.current) this.current.fm.flagged = now;
        this.render();
      });
      return;
    }
    if (action === "timer") this.timerHidden = !this.timerHidden;
    else if (action === "line-reader" || action === "lineReader") this.lineReader = !this.lineReader;
    else if (action === "contrast") this.contrast = !this.contrast;
    else if (action === "expand") {
      this.expandPassage = !this.expandPassage;
      if (this.expandPassage && Platform.isMobile === true) this.mobileTab = "passage";
    } else if (action === "eliminator") {
      this.eliminatorMode = !this.eliminatorMode;
      this.activeTool = this.eliminatorMode ? "eliminator" : "";
    } else if (practiceTools.TOOL_IDS.includes(action)) {
      this.toolsOpen = true;
      this.activeTool = this.activeTool === action ? "" : action;
      if (this.activeTool === "highlights" && !this.highlightTarget && !(this.toolSelection && this.toolSelection.quote)) {
        new Notice(t("practice-view_0014"));
      }
    } else {
      return;
    }
    this.render();
  }

  toolActive(id, q) {
    if (id === "timer") return this.timerHidden;
    if (id === "eliminator") return this.eliminatorMode;
    if (id === "lineReader") return this.lineReader;
    if (id === "contrast") return this.contrast;
    if (id === "expand") return this.expandPassage;
    if (id === "review") return !!(q && q.fm && q.fm.flagged === true);
    if (id === "zoom") return this.zoom !== 100;
    return this.activeTool === id;
  }

  toolLetters(path) {
    if (!this.eliminatedByPath.has(path)) this.eliminatedByPath.set(path, new Set());
    return this.eliminatedByPath.get(path);
  }

  toolHighlights(path) {
    if (!this.highlightsByPath.has(path)) this.highlightsByPath.set(path, []);
    return this.highlightsByPath.get(path);
  }

  renderToolsDrawer(root, q) {
    if (!this.toolsOpen) return;
    if (this.activeTool === "highlights") return;
    const drawer = root.createDiv({ cls: "qt-tools-drawer" });
    if (this.activeTool) drawer.addClass("is-focused");
    const head = drawer.createDiv({ cls: "qt-tools-head" });
    head.createEl("h4", { text: t("practice-view_0124") });
    const close = head.createEl("button", { text: t("practice-view_0125"), cls: "qt-link" });
    close.addEventListener("click", () => {
      this.toolsOpen = false;
      this.activeTool = "";
      this.render();
    });
    const grid = drawer.createDiv({ cls: "qt-tools-grid" });
    for (const tool of practiceTools.BLUEBOOK_TOOLS) {
      const active = this.toolActive(tool.id, q);
      const button = grid.createEl("button", {
        cls: `qt-tool-btn${active ? " is-on" : ""}`,
        attr: { "aria-pressed": String(!!active), title: tool.description },
      });
      const icon = button.createSpan({ cls: "qt-tool-ic" });
      setIcon(icon, tool.icon);
      const label = tool.id === "timer" && this.timerHidden ? t("practice-view_0334") : tool.label;
      button.createSpan({ cls: "qt-tool-label", text: label });
      if (tool.id === "expand" && !(q && q.sections.stimulus)) button.disabled = true;
      button.addEventListener("click", () => this.runTool(tool.id));
    }
    if (this.activeTool) this.renderToolPanel(drawer.createDiv({ cls: "qt-tools-panel" }), q);
  }

  renderToolPanel(panel, q) {
    const path = q.file.path;
    if (this.activeTool === "eliminator") return this.renderEliminatorPanel(panel, path);
    if (this.activeTool === "highlights") return this.renderHighlightsPanel(panel, path);
    if (this.activeTool === "calculator") return this.renderCalculatorPanel(panel);
    if (this.activeTool === "reference") return this.renderReferencePanel(panel);
    if (this.activeTool === "navigator") return this.renderNavigatorPanel(panel);
    if (this.activeTool === "zoom") return this.renderZoomPanel(panel);
    if (this.activeTool === "help") return this.renderHelpPanel(panel);
    if (this.activeTool === "shortcuts") return this.renderShortcutsPanel(panel);
    if (this.activeTool === "assistive") return this.renderAssistivePanel(panel);
    if (this.activeTool === "break") return this.renderBreakPanel(panel);
    panel.createDiv({ cls: "qt-tool-hint", text: t("practice-view_0126") });
  }

  renderEliminatorPanel(panel, path) {
    const eliminated = practiceTools.eliminatedLetters(this.toolLetters(path));
    panel.createDiv({
      cls: "qt-tool-hint",
      text: eliminated.length
        ? t("practice-view_0335", { letters: eliminated.join(", ") })
        : t("practice-view_0336"),
    });
    if (!eliminated.length) return;
    const row = panel.createDiv({ cls: "qt-row qt-small-row" });
    const clear = row.createEl("button", { text: tp("practice-view_0337", eliminated.length) });
    clear.addEventListener("click", () => {
      practiceTools.clearEliminated(this.toolLetters(path));
      this.render();
    });
  }

  renderCalculatorPanel(panel) {
    const calc = this.calc;
    const modeRow = panel.createDiv({ cls: "qt-row qt-small-row" });
    for (const mode of calculator.CALCULATOR_MODES) {
      const button = modeRow.createEl("button", {
        text: mode === "basic" ? "Basic" : mode === "scientific" ? "Scientific" : "Graphing",
        cls: `qt-calc-mode${calc.mode === mode ? " is-selected" : ""}`,
      });
      button.setAttr("aria-pressed", String(calc.mode === mode));
      button.addEventListener("click", () => {
        calc.mode = mode;
        this.render();
      });
    }
    const input = panel.createEl("input", {
      type: "text",
      cls: "qt-calc-input",
      attr: { placeholder: "2 + 2", "aria-label": t("practice-view_0127"), name: "calculator-expression", autocomplete: "off", spellcheck: "false" },
    });
    input.value = calc.expression;
    input.addEventListener("input", () => {
      calc.expression = input.value;
    });
    const evaluate = () => {
      const result = calculator.evaluateCalculator(calc.expression);
      calc.result = result.ok ? result.text : "";
      calc.error = result.ok ? "" : result.error;
      this.render();
    };
    input.addEventListener("keydown", (event) => {
      if (event && event.key === "Enter") evaluate();
    });
    panel.createDiv({ cls: calc.error ? "qt-calc-error" : "qt-calc-result", text: calc.error || calc.result || "0" });
    if (calc.mode === "graphing") this.renderCalcGraph(panel, calc);
    const keys =
      calc.mode === "scientific" ? calculator.SCIENTIFIC_KEYS.concat(calculator.BASIC_KEYS) : calculator.BASIC_KEYS;
    const pad = panel.createDiv({ cls: "qt-calc-keys" });
    for (const row of keys) {
      for (const token of row) {
        const key = pad.createEl("button", {
          text: token,
          cls: `qt-calc-key${token === "=" ? " mod-cta" : ""}`,
          attr: { "aria-label": token === "=" ? "Evaluate" : token },
        });
        key.addEventListener("click", () => {
          if (token === "=") {
            evaluate();
            return;
          }
          calc.expression = calculator.appendCalculatorToken(calc.expression, token);
          if (token === "C" || token === "⌫") {
            calc.result = "";
            calc.error = "";
          }
          input.value = calc.expression;
        });
      }
    }
  }

  renderZoomPanel(panel) {
    const row = panel.createDiv({ cls: "qt-row qt-small-row" });
    const out = row.createEl("button", { text: "", attr: { "aria-label": t("practice-view_0128") } });
    setIcon(out.createSpan({ cls: "qt-ic" }), "minus");
    out.disabled = this.zoom <= practiceTools.ZOOM_MIN;
    out.addEventListener("click", () => this.runTool("zoom-out"));
    row.createSpan({ cls: "qt-zoom-label", text: practiceTools.zoomLabel(this.zoom) });
    const inn = row.createEl("button", { text: "", attr: { "aria-label": t("practice-view_0129") } });
    setIcon(inn.createSpan({ cls: "qt-ic" }), "plus");
    inn.disabled = this.zoom >= practiceTools.ZOOM_MAX;
    inn.addEventListener("click", () => this.runTool("zoom-in"));
    const reset = panel.createEl("button", { text: t("practice-view_0130") });
    reset.disabled = this.zoom === 100;
    reset.addEventListener("click", () => this.runTool("zoom-reset"));
    panel.createDiv({
      cls: "qt-tool-hint",
      text: t("practice-view_0131"),
    });
  }

  renderReferencePanel(panel) {
    panel.createDiv({
      cls: "qt-tool-hint",
      text: t("practice-view_0132"),
    });
    for (const group of practiceTools.SAT_REFERENCE_SHEET) {
      const box = panel.createDiv({ cls: "qt-ref-group" });
      box.createEl("h5", { text: group.group });
      for (const item of group.items) {
        const row = box.createDiv({ cls: "qt-ref-row" });
        row.createSpan({ cls: "qt-ref-name", text: item.name });
        row.createSpan({ cls: "qt-ref-formula", text: item.formula });
      }
    }
  }

  applyHighlight(patch) {
    const path = this.current ? this.current.file.path : "";
    if (!path) return;
    const list = this.toolHighlights(path);
    if (this.highlightTarget && this.highlightTarget.id) {
      practiceTools.updateHighlight(list, this.highlightTarget.id, patch);
      const entry = list.find((item) => item.id === this.highlightTarget.id);
      if (entry) {
        this.highlightTarget = Object.assign({}, this.highlightTarget, {
          color: entry.color,
          style: entry.style,
          note: entry.note || "",
        });
        this.highlightColor = entry.color;
        this.highlightStyle = entry.style;
      }
      this.render();
      return;
    }
    const selection = this.toolSelection;
    if (!selection || !selection.quote) {
      new Notice(t("practice-view_0015"));
      return;
    }
    const entry = practiceTools.addHighlight(list, {
      quote: selection.quote,
      color: patch.color || this.highlightColor,
      style: patch.style || this.highlightStyle,
      section: selection.section,
    });
    if (!entry) return;
    this.highlightTarget = {
      id: entry.id,
      quote: entry.quote,
      color: entry.color,
      style: entry.style,
      note: entry.note || "",
      section: entry.section,
      rect: selection.rect || null,
    };
    this.highlightColor = entry.color;
    this.highlightStyle = entry.style;
    this.render();
  }

  removeHighlightTarget() {
    if (!this.highlightTarget || !this.highlightTarget.id) return;
    const path = this.current ? this.current.file.path : "";
    if (!path) return;
    practiceTools.removeHighlight(this.toolHighlights(path), this.highlightTarget.id);
    this.highlightTarget = null;
    this.highlightNoteOpen = false;
    this.render();
  }

  renderHighlightBar(root) {
    if (this.activeTool !== "highlights") return;
    const path = this.current ? this.current.file.path : "";
    if (!path) return;
    const target = this.highlightTarget && this.highlightTarget.id
      ? this.toolHighlights(path).find((item) => item.id === this.highlightTarget.id) || null
      : null;
    const selection = this.toolSelection;
    if (!target && !(selection && selection.quote)) return;
    const color = target ? target.color : this.highlightColor;
    const style = target ? target.style : this.highlightStyle;
    if (typeof activeDocument !== "undefined" && activeDocument && typeof activeDocument.querySelectorAll === "function") {
      activeDocument.querySelectorAll(".qt-hl-bar").forEach((el) => el.remove());
    }
    const bar = root.createDiv({ cls: "qt-hl-bar", attr: { role: "toolbar", "aria-label": t("practice-view_0133") } });
    const rect = (target && target.rect) || (selection && selection.rect);
    if (rect && typeof window !== "undefined" && Number.isFinite(rect.top) && Number.isFinite(rect.left)) {
      const width = window.innerWidth || 0;
      bar.style.top = `${Math.max(8, Math.round(rect.top - 110))}px`;
      bar.style.left = `${Math.max(8, Math.round(width ? Math.min(rect.left, width - 300) : rect.left))}px`;
    } else {
      bar.style.top = "10px";
      bar.style.right = "16px";
    }
    for (const option of practiceTools.HIGHLIGHT_COLORS) {
      const swatch = bar.createEl("button", {
        cls: `qt-hl-bar-swatch${color === option.id ? " is-selected" : ""}`,
        attr: { "aria-label": t("practice-view_0341", { label: option.label }), "aria-pressed": String(color === option.id), title: option.label },
      });
      swatch.style.background = option.value;
      swatch.addEventListener("click", () => this.applyHighlight({ color: option.id }));
    }
    const styleBtn = bar.createEl("button", {
      cls: `qt-hl-bar-btn qt-hl-bar-style${style === "underline" ? " is-active" : ""}`,
      attr: { "aria-label": style === "underline" ? t("practice-view_0338") : t("practice-view_0339"), title: style === "underline" ? t("practice-view_0338") : t("practice-view_0339") },
    });
    setIcon(styleBtn, "underline");
    const caret = styleBtn.createSpan({ cls: "qt-hl-bar-caret" });
    setIcon(caret, "chevron-down");
    styleBtn.addEventListener("click", () => this.applyHighlight({ style: style === "underline" ? "highlight" : "underline" }));
    bar.createSpan({ cls: "qt-hl-bar-sep" });
    const trash = bar.createEl("button", {
      cls: "qt-hl-bar-btn qt-hl-bar-trash",
      attr: { "aria-label": t("practice-view_0134"), title: t("practice-view_0134") },
    });
    setIcon(trash, "trash-2");
    trash.disabled = !target;
    trash.addEventListener("click", () => this.removeHighlightTarget());
    bar.createSpan({ cls: "qt-hl-bar-sep" });
    const noteBtn = bar.createEl("button", {
      cls: `qt-hl-bar-btn qt-hl-bar-note${this.highlightNoteOpen ? " is-active" : ""}`,
      attr: { "aria-label": t("practice-view_0135"), title: "Note", "aria-pressed": String(this.highlightNoteOpen) },
    });
    setIcon(noteBtn, "sticky-note");
    noteBtn.disabled = !target;
    noteBtn.addEventListener("click", () => {
      this.highlightNoteOpen = !this.highlightNoteOpen;
      this.render();
    });
    if (this.highlightNoteOpen && target) {
      const input = bar.createEl("input", {
        type: "text",
        cls: "qt-hl-note",
        attr: { placeholder: t("practice-view_0136"), "aria-label": t("practice-view_0137"), name: "highlight-note", autocomplete: "off" },
      });
      input.value = target.note || "";
      input.addEventListener("input", () => {
        practiceTools.updateHighlight(this.toolHighlights(path), target.id, { note: input.value });
        this.highlightTarget = Object.assign({}, target, { note: input.value });
      });
    }
    bar.style.visibility = "hidden";
    const place = () => {
      const marker = target && typeof activeDocument !== "undefined" && activeDocument && typeof activeDocument.querySelector === "function"
        ? activeDocument.querySelector(`mark.qt-hl[data-highlight="${target.id}"]`)
        : null;
      const box = marker && typeof marker.getBoundingClientRect === "function" ? marker.getBoundingClientRect() : rect;
      if (!box) return;
      const height = typeof bar.getBoundingClientRect === "function" ? bar.getBoundingClientRect().height || 0 : 0;
      // A selection box sits ~40 px below its painted mark; leave the extra
      // clearance only when the mark could not be measured.
      bar.style.top = `${Math.max(8, Math.round(box.top - height - (marker ? 10 : 50)))}px`;
      bar.style.left = `${Math.max(8, Math.round(box.left))}px`;
      bar.style.visibility = "visible";
    };
    // The bar is built before the question paints, so place it on the next
    // task, when the mark exists and can report its own box.
    if (typeof activeWindow !== "undefined" && typeof activeWindow.setTimeout === "function") {
      activeWindow.setTimeout(place, 0);
      activeWindow.setTimeout(place, 120);
    } else place();
  }

  renderHighlightsPanel(panel, path) {
    panel.createDiv({
      cls: "qt-tool-hint",
      text:
        this.toolSelection && this.toolSelection.quote
          ? `Selected: “${this.toolSelection.quote.slice(0, 80)}${this.toolSelection.quote.length > 80 ? "…" : ""}”`
          : "Select text in the passage or question, then highlight it here.",
    });
    const colors = panel.createDiv({ cls: "qt-hl-colors" });
    for (const color of practiceTools.HIGHLIGHT_COLORS) {
      const swatch = colors.createEl("button", {
        cls: `qt-hl-swatch${this.highlightColor === color.id ? " is-selected" : ""}`,
        attr: { "aria-label": t("practice-view_0341", { label: color.label }), title: color.label },
      });
      swatch.style.background = color.value;
      swatch.addEventListener("click", () => {
        this.highlightColor = color.id;
        this.render();
      });
    }
    const styles = panel.createDiv({ cls: "qt-row qt-small-row" });
    for (const style of practiceTools.HIGHLIGHT_STYLES) {
      const button = styles.createEl("button", {
        text: style === "underline" ? "Underline" : "Highlight",
        cls: this.highlightStyle === style ? "is-selected" : "",
      });
      button.setAttr("aria-pressed", String(this.highlightStyle === style));
      button.addEventListener("click", () => {
        this.highlightStyle = style;
        this.render();
      });
    }
    const add = panel.createEl("button", { text: t("practice-view_0138"), cls: "mod-cta" });
    add.disabled = !(this.toolSelection && this.toolSelection.quote);
    add.addEventListener("click", () => this.addHighlightFromSelection());
    const list = this.toolHighlights(path);
    if (!list.length) {
      panel.createDiv({ cls: "qt-tool-hint", text: t("practice-view_0139") });
      return;
    }
    const rows = panel.createDiv({ cls: "qt-hl-list" });
    for (const highlight of list) {
      const row = rows.createDiv({ cls: "qt-hl-row" });
      const quote = row.createDiv({
        cls: `qt-hl-quote qt-hl-${highlight.color}${highlight.style === "underline" ? " is-underline" : ""}`,
      });
      quote.createSpan({ text: highlight.quote });
      const note = row.createEl("input", { type: "text", cls: "qt-hl-note", attr: { placeholder: t("practice-view_0140"), "aria-label": t("practice-view_0141"), name: "highlight-note", autocomplete: "off" } });
      note.value = highlight.note || "";
      note.addEventListener("input", () => practiceTools.updateHighlight(list, highlight.id, { note: note.value }));
      const actions = row.createDiv({ cls: "qt-hl-actions" });
      const rowColors = actions.createDiv({ cls: "qt-hl-colors" });
      for (const color of practiceTools.HIGHLIGHT_COLORS) {
        const dot = rowColors.createEl("button", {
          cls: `qt-hl-swatch is-small${highlight.color === color.id ? " is-selected" : ""}`,
          attr: { "aria-label": t("practice-view_0340", { label: color.label }), "aria-pressed": String(highlight.color === color.id) },
        });
        dot.style.background = color.value;
        dot.addEventListener("click", () => {
          practiceTools.updateHighlight(list, highlight.id, { color: color.id });
          this.render();
        });
      }
      const underline = highlight.style === "underline";
      const style = actions.createEl("button", {
        text: underline ? "Highlight" : "Underline",
        cls: "qt-hl-style",
        attr: { "aria-label": underline ? t("practice-view_0342") : t("practice-view_0343") },
      });
      style.addEventListener("click", () => {
        practiceTools.updateHighlight(list, highlight.id, { style: underline ? "highlight" : "underline" });
        this.render();
      });
      const remove = row.createEl("button", { text: t("practice-view_0142"), cls: "qt-link" });
      remove.addEventListener("click", () => {
        practiceTools.removeHighlight(list, highlight.id);
        this.render();
      });
    }
  }

  renderNavigatorPanel(panel) {
    const items = this.navigatorItems();
    const summary = practiceTools.navigatorSummary(items);
    panel.createDiv({
      cls: "qt-nav-summary",
      text: t("practice-view_0344", { answered: summary.answered, flagged: summary.flagged, skipped: summary.skipped, total: summary.total }),
    });
    const list = panel.createDiv({ cls: "qt-nav-rows" });
    for (const row of practiceTools.navigatorRows(items)) {
      const flaggedSuffix = row.flagged ? t("practice-view_0346") : "";
      const button = list.createEl("button", {
        cls: `qt-nav-btn is-${row.status}${row.flagged ? " is-flagged" : ""}`,
        text: String(row.number),
        attr: { "aria-label": t("practice-view_0345", { label: row.label, status: row.status, flagged: flaggedSuffix }) },
      });
      button.addEventListener("click", () => this.goToQuestion(row.path));
    }
    panel.createDiv({
      cls: "qt-tool-hint",
      text: this.quickSession ? t("practice-view_0347") : t("practice-view_0348"),
    });
  }

  renderHelpPanel(panel) {
    panel.createDiv({
      cls: "qt-tool-hint",
      text: t("practice-view_0143"),
    });
    for (const line of practiceTools.PRACTICE_TOOL_DIRECTIONS) panel.createDiv({ cls: "qt-tool-row", text: line });
    panel.createEl("h5", { text: t("practice-view_0144") });
    const table = panel.createDiv({ cls: "qt-shortcuts" });
    for (const row of practiceTools.TOOL_SHORTCUTS) {
      const line = table.createDiv({ cls: "qt-shortcut-row" });
      line.createSpan({ cls: "qt-shortcut-keys", text: row.keys });
      line.createSpan({ text: row.label });
    }
  }

  navigatorItems() {
    const p = this.plugin;
    const currentPath = this.current ? this.current.file.path : "";
    const flaggedOf = (path) => {
      const question = p.getQuestions().find((item) => item.file.path === path);
      return !!(question && question.fm && question.fm.flagged === true);
    };
    const paths = this.quickSession ? this.quickSession.paths.slice() : this.visited.map((item) => item.path);
    return paths.map((path, index) => ({
      path,
      number: index + 1,
      answered: this.answeredPaths.has(path),
      flagged: flaggedOf(path),
      current: path === currentPath,
    }));
  }

  async goToQuestion(path) {
    if (!path) return;
    const question = this.plugin.getQuestions().find((item) => item.file.path === path);
    if (!question) {
      new Notice(t("practice-view_0016"));
      return;
    }
    if (this.quickSession) {
      const at = this.quickSession.paths.indexOf(path);
      if (at >= 0) {
        this.quickSession.index = at;
        this.plugin.settings.quickSession = packQuickSession(this.quickSession);
        await this.plugin.save();
      }
    }
    await this.loadQuestion(question, false);
    this.toolsOpen = false;
    this.navOpen = false;
    this.render();
  }

  rememberSelection(section) {
    const selection = this.readSelection();
    if (selection && selection.quote) {
      // A range can start in the passage and end in the question; the start
      // decides which section the highlight belongs to.
      if (!selection.section) selection.section = section === "stimulus" ? "stimulus" : "question";
      this.toolSelection = selection;
      this.highlightTarget = null;
    }
  }

  selectionInside(el) {
    if (typeof activeDocument === "undefined" || !activeDocument || typeof activeDocument.getSelection !== "function") return false;
    const selection = activeDocument.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return false;
    const node = selection.anchorNode;
    return !!(node && el && typeof el.contains === "function" && el.contains(node));
  }

  readSelection() {
    if (typeof activeDocument === "undefined" || !activeDocument || typeof activeDocument.getSelection !== "function") return null;
    const selection = activeDocument.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    const start = range && range.startContainer;
    const root = this.contentEl && typeof this.contentEl.querySelector === "function" ? this.contentEl.querySelector(".qt-exam") : null;
    if (root && start && typeof root.contains === "function" && !root.contains(start)) return null;
    // Some selections expose their text only through the range.
    const quote = str((range && range.toString()) || selection.toString()).replace(/\s+/g, " ").trim();
    if (quote.length < 2) return null;
    const element = start && start.nodeType === 1 ? start : start && start.parentElement;
    const section = element && typeof element.closest === "function" && element.closest(".qt-stimulus") ? "stimulus" : "question";
    const box = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
    return { quote, section, rect: box ? { top: box.top, left: box.left, width: box.width } : null };
  }

  addHighlightFromSelection() {
    // Prefer what is selected right now; the stored copy covers a selection
    // that the tool button's click collapsed before this handler ran.
    const live = this.readSelection();
    const selection = live && live.quote ? live : this.toolSelection;
    if (!selection || !selection.quote) {
      new Notice(t("practice-view_0017"));
      return;
    }
    const path = this.current ? this.current.file.path : "";
    if (!path) return;
    practiceTools.addHighlight(this.toolHighlights(path), {
      quote: selection.quote,
      color: this.highlightColor,
      style: this.highlightStyle,
      section: selection.section,
    });
    this.render();
  }

  /** Wraps the stored quotes in <mark> inside one rendered section. */
  paintHighlights(container, path, section) {
    const list = practiceTools.highlightsForSection(this.toolHighlights(path), section);
    if (!list.length || !container) return 0;
    if (typeof container.childNodes !== "object" || container.childNodes === null) return 0;
    const doc = container.ownerDocument;
    if (!doc || typeof doc.createTreeWalker !== "function" || typeof doc.createTextNode !== "function" || typeof doc.createElement !== "function") {
      return 0;
    }
    const walker = doc.createTreeWalker(container, 4);
    const nodes = [];
    let node = walker.nextNode();
    while (node) {
      nodes.push(node);
      node = walker.nextNode();
    }
    let painted = 0;
    for (const textNode of nodes) {
      const text = String(textNode.nodeValue || "");
      if (!text) continue;
      const ranges = practiceTools.findQuoteRanges(text, list.map((item) => item.quote));
      if (!ranges.length) continue;
      const fragment = doc.createDocumentFragment();
      let at = 0;
      for (const range of ranges) {
        if (range.index > at) fragment.appendChild(doc.createTextNode(text.slice(at, range.index)));
        const entry = list.find((item) => item.quote === range.quote) || list[0];
        const mark = doc.createElement("mark");
        mark.className = `qt-hl qt-hl-${entry.color}${entry.style === "underline" ? " is-underline" : ""}`;
        mark.setAttribute("data-highlight", entry.id);
        mark.textContent = text.slice(range.index, range.index + range.length);
        mark.addEventListener("click", (event) => {
          if (event && typeof event.stopPropagation === "function") event.stopPropagation();
          const box = typeof mark.getBoundingClientRect === "function" ? mark.getBoundingClientRect() : null;
          this.highlightTarget = {
            id: entry.id,
            quote: entry.quote,
            color: entry.color,
            style: entry.style,
            note: entry.note || "",
            section: entry.section,
            rect: box ? { top: box.top, left: box.left, width: box.width } : null,
          };
          this.highlightNoteOpen = false;
          this.activeTool = "highlights";
          this.toolsOpen = true;
          this.render();
        });
        fragment.appendChild(mark);
        at = range.index + range.length;
        painted++;
      }
      if (at < text.length) fragment.appendChild(doc.createTextNode(text.slice(at)));
      if (textNode.parentNode) textNode.parentNode.replaceChild(fragment, textNode);
    }
    return painted;
  }

  mountLineReader(split) {
    const band = split.createDiv({ cls: "qt-line-reader", attr: { "aria-hidden": "true" } });
    const place = (event) => {
      const y = Number(event && event.clientY);
      if (!Number.isFinite(y)) return;
      band.style.top = `${Math.max(0, y - 32)}px`;
    };
    split.addEventListener("pointermove", place);
    split.addEventListener("mousemove", place);
  }

  renderChat(root) {
    const p = this.plugin;
    const top = root.createDiv({ cls: "qt-row qt-small-row" });
    const back = top.createEl("button", { text: t("practice-view_0145") });
    back.addEventListener("click", () => {
      this.state = "idle";
      this.render();
    });
    root.createEl("h4", { text: t("practice-view_0146") });
    if (p.backend() === "api") {
      root.createDiv({
        cls: "qt-hint",
        text: t("practice-view_0147"),
      });
    }
    new ChatPanel(this, root.createDiv(), {
      title: "MCQ Tracker assistant",
      sourcePath: "",
      getSessionId: () => p.settings.ai.sessionId,
      setSessionId: (id) => {
        p.settings.ai.sessionId = id;
        p.save();
      },
      getApiHistory: () => this.generalHistory,
      getRole: () => p.settings.ai.tutorRole,
      setRole: (id) => {
        p.settings.ai.tutorRole = id;
        p.save();
      },
      buildContext: (mode, currentNote) =>
        [buildGeneralContext(this.app, mode, p.settings.ai.tutorRole, buildStudyContext(p, p.settings.ai.context)), currentNote]
          .filter(Boolean)
          .join("\n\n"),
      readNoteContext: () => readActiveNoteContext(this.app),
      quick: [
        ...(anyContext(p.settings.ai.context)
          ? [
              {
                label: t("practice-view_0148"),
                detail: "A short, specific plan built from what is due and what you want to finish.",
                prompt: "Using the study context, tell me what to study next and why. Be specific and brief.",
              },
              {
                label: t("practice-view_0149"),
                detail: "A practical week of study around due work and your next exam.",
                prompt: "Using the study context, plan my next week of study around my due work and next exam. Keep it practical and short.",
              },
              {
                label: t("practice-view_0150"),
                detail: "Your weakest skills and mistake patterns, turned into concrete next steps.",
                prompt: "Using the study context, turn my weakest skills and mistake patterns into a short study guide with concrete next steps.",
              },
            ]
          : []),
        ...(p.backend() === "api"
          ? []
          : [
              { label: t("practice-view_0151"), prompt: "List the question notes whose answer property is empty or missing." },
              { label: t("practice-view_0152"), prompt: "Look at my question notes' attempts and correct_count and tell me which skills I am weakest at." },
              { label: t("practice-view_0153"), prompt: "I will paste a question with its choices, answer and rationale. Create a correctly formatted question note for it in the vault." },
            ]),
      ],
    });
  }

  /** The end of a planned session: what was attempted, what was missed. */
  renderSessionSummary(root) {
    const p = this.plugin;
    const results = (this.plan && this.plan.results) || [];
    const attempted = results.length;
    const correct = results.filter((item) => item.correct).length;
    const missed = results.filter((item) => !item.correct);
    const pct = attempted ? Math.round((correct / attempted) * 100) : 0;

    const card = root.createDiv({ cls: "qt-summary" });
    card.createEl("h2", { cls: "qt-summary-title", text: t("practice-view_0154") });
    card.createDiv({
      cls: "qt-summary-line",
      text: t("practice-view_0349", { attempted, correct, wrong: attempted - correct, pct }),
    });
    const stats = card.createDiv({ cls: "qt-summary-stats" });
    const stat = (label, value) => {
      const box = stats.createDiv({ cls: "qt-summary-stat" });
      box.createDiv({ cls: "qt-summary-value", text: String(value) });
      box.createDiv({ cls: "qt-summary-label", text: label });
    };
    stat(t("practice-view_0350"), attempted);
    stat(t("practice-view_0351"), correct);
    stat(t("practice-view_0352"), `${pct}%`);

    if (missed.length) {
      card.createEl("h3", { cls: "qt-summary-sub", text: t("practice-view_0155") });
      const list = card.createDiv({ cls: "qt-summary-missed" });
      for (const item of missed) {
        const row = list.createDiv({ cls: "qt-summary-missed-row" });
        row.createSpan({ cls: "qt-summary-missed-name", text: item.path.split("/").pop().replace(/\.md$/i, "") });
        row.createSpan({
          cls: "qt-summary-missed-ans",
          text: item.chosen ? t("practice-view_0353", { chosen: item.chosen, key: item.key }) : t("practice-view_0354", { key: item.key }),
        });
        const open = row.createEl("button", { text: t("practice-view_0156"), cls: "qt-link" });
        open.addEventListener("click", () => {
          const file = p.app.vault.getAbstractFileByPath(item.path);
          if (file) p.app.workspace.getLeaf("tab").openFile(file);
        });
      }
    } else if (attempted) {
      card.createDiv({ cls: "qt-summary-line", text: t("practice-view_0157") });
    }

    const actions = card.createDiv({ cls: "qt-row qt-small-row qt-summary-actions" });
    if (missed.length) {
      const again = actions.createEl("button", { text: t("practice-view_0158"), cls: "mod-cta" });
      again.addEventListener("click", () => this.startPlannedPaths(missed.map((item) => item.path)));
    }
    const done = actions.createEl("button", { text: t("practice-view_0159") });
    done.addEventListener("click", () => {
      this.plan = null;
      this.visited = [];
      this.tally = { n: 0, correct: 0 };
      this.state = "idle";
      this.render();
    });
  }

  renderResult(root) {
    const p = this.plugin;
    const r = this.result;
    const s = r.summary;
    const path = r.file.path;

    // A phone gets its own review screen. Tablets keep the shared split they
    // already used; Platform.isPhone is false there, and older API builds that
    // do not expose it fall back to the phone branch.
    if (Platform.isMobile === true && Platform.isPhone !== false && p.settings.mobilePracticeView !== false) {
      this.renderMobileResult(root);
      return;
    }

    if (r.sections.stimulus) {
      root.addClass("qt-wide");
      root.addClass("qt-exam");
      const split = root.createDiv({ cls: "qt-split" });
      const lp = split.createDiv({ cls: "qt-pane qt-pane-left" });
      const stimEl = lp.createDiv({ cls: "qt-stimulus" });
      this.md(r.sections.stimulus, stimEl, path);
      // An image source is reviewed as closely as it was answered; without this
      // the result page showed the scan at pane width with no zoom or expand.
      this.decorateFigures(stimEl);
      root = split.createDiv({ cls: "qt-pane qt-pane-right" });
    }

    const banner = root.createDiv({ cls: `qt-banner qt-resbar ${r.correct ? "is-correct" : "is-wrong"}` });
    banner.setAttr("role", "status");
    banner.setAttr("aria-live", "polite");
    const bl = banner.createDiv({ cls: "qt-res-left" });
    const verdict = bl.createDiv({ cls: "qt-banner-title", text: r.correct ? t("practice-view_0355") : t("practice-view_0356") });
    verdict.setAttr("tabindex", "-1");
    // Submit replaces the whole screen. Moving focus to the verdict both says
    // where the reader now is and announces the result, instead of leaving
    // focus on a button that no longer exists.
    if (this.verdictFocus) {
      this.verdictFocus = false;
      if (typeof verdict.focus === "function") verdict.focus();
    }
    const bits = [];
    if (r.mode === "match" && r.answerCheck) bits.push(t("practice-view_0357", { right: r.answerCheck.right, total: r.answerCheck.total }));
    else if (!r.correct && r.chosen) {
      const answerBit = r.key ? t("practice-view_0359", { key: r.key }) : "";
      bits.push(t("practice-view_0358", { chosen: r.chosen, answer: answerBit }));
    }
    const targetBit = s.target ? t("practice-view_0360", { target: fmtClock(s.target) }) : "";
    bits.push(fmtClock(r.seconds) + targetBit);
    bl.createDiv({ cls: "qt-banner-sub", text: bits.join(" · ") });

    const acts = banner.createDiv({ cls: "qt-res-actions" });
    const openBtn = acts.createEl("button", { text: t("practice-view_0160") });
    openBtn.addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(r.file));
    const flagBtn = acts.createEl("button", { cls: "qt-icon-btn qt-res-flag" });
    const paintFlag = () => {
      flagBtn.empty();
      setIcon(flagBtn, r.flagged ? "bookmark-check" : "bookmark");
      flagBtn.setAttr("aria-label", r.flagged ? t("practice-view_0361") : t("practice-view_0362"));
      flagBtn.setAttr("title", r.flagged ? t("practice-view_0361") : t("practice-view_0362"));
      flagBtn.toggleClass("is-on", !!r.flagged);
    };
    paintFlag();
    flagBtn.addEventListener("click", async () => {
      r.flagged = await p.toggleFlag(r.file);
      paintFlag();
    });
    const known = acts.createEl("button", { text: t("practice-view_0292", { days: p.knownDaysForFile(r.file) }) });
    known.addEventListener("click", () => this.setCurrentStudyStatus("known"));
    const exclude = acts.createEl("button", { text: t("practice-view_0161") });
    exclude.addEventListener("click", () => this.setCurrentStudyStatus("excluded"));
    const topNext = acts.createEl("button", { text: t("practice-view_0162"), cls: "mod-cta" });
    if (this.quickSession) topNext.setText(t("practice-view_0018"));
    topNext.addEventListener("click", () => this.next());

    this.renderResultBody(root, { done: true });
  }

  renderResultBody(root, options) {
    const p = this.plugin;
    const r = this.result;
    const s = r.summary;
    const path = r.file.path;
    const opts = options || {};

    if (p.settings.examReady === true && isExamReady(s.streak, p.settings.examReadyPasses)) {
      const ready = root.createDiv({
        cls: "qt-exam-ready",
        text: t("practice-view_0363", { streak: s.streak }),
      });
      ready.setAttr("role", "status");
    }
    root.createDiv({
      cls: "qt-count",
      text: t("practice-view_0364", { streak: s.streak, correct: s.correctCount, attempts: s.attempts, next: s.nextReview }),
    });
    if (r.summary && r.summary.queued) {
      root.createDiv({ cls: "qt-hint", text: t("practice-view_0163") });
    }
    if (r.summary && r.summary.examCap) {
      const cap = r.summary.examCap;
      root.createDiv({
        cls: "qt-hint",
        text: t("practice-view_0365", { date: cap.date, name: cap.name, examDate: cap.examDate }),
      });
    }
    if (r.summary && r.summary.leech) {
      const leech = r.summary.leech;
      root.createDiv({
        cls: "qt-hint qt-leech",
        text: leech.suspended
          ? t("practice-view_0366", { lapses: leech.lapses })
          : t("practice-view_0367", { lapses: leech.lapses }),
      });
    }
    if (r.summary && (r.summary.needsFixing || r.summary.needsFixingFlagged)) {
      const days = (r.summary.needsFixing && r.summary.needsFixing.missDays) || r.summary.needsFixingMissDays || Number(r.fm.needs_fixing_miss_days) || 0;
      const box = root.createDiv({ cls: "qt-hint qt-needs-fixing" });
      box.createSpan({
        text: days ? tp("practice-view_0368", days, { days }) : t("practice-view_0371"),
      });
      const fix = box.createEl("button", { text: t("practice-view_0164"), cls: "qt-link" });
      fix.addEventListener("click", async () => {
        const cleared = await p.markQuestionFixed(r.file);
        if (!cleared) return;
        delete r.fm.needs_fixing;
        delete r.fm.needs_fixing_since;
        delete r.fm.needs_fixing_miss_days;
        r.summary.needsFixing = null;
        r.summary.needsFixingFlagged = false;
        this.render();
      });
    }

    // ---- where this question came from (and a quick way back on a miss)
    const source = p.sourceInfo ? p.sourceInfo(r.fm, path) : null;
    if (source && source.has) {
      const sourceRow = root.createDiv({ cls: "qt-source" });
      sourceRow.createSpan({ cls: "qt-source-label", text: t("practice-view_0165") });
      sourceRow.createSpan({ cls: "qt-source-name", text: source.detail });
      if (!r.correct) {
        const reread = sourceRow.createEl("button", { text: t("practice-view_0166"), cls: "qt-link" });
        const rereadPage = source.page ? t("practice-view_0372", { page: source.page }) : "";
        reread.setAttr("aria-label", t("practice-view_0373", { page: rereadPage }));
        reread.addEventListener("click", () => p.openSource(r.fm, path));
      }
    }

    // ---- review: the question and choices again, with your pick and the key marked
    const rv = root.createDiv({ cls: "qt-review" });
    if (r.variant && r.variant.ok && Object.keys(r.variant.values || {}).length) {
      rv.createDiv({ cls: "qt-hint qt-variant", text: t("practice-view_0374", { summary: variantSummary(r.variant.values) }) });
    }
    this.md(r.sections.question || "", rv.createDiv({ cls: "qt-stem" }), path);
    const rc = rv.createDiv({ cls: "qt-answers" });
    const blankWord = t("practice-view_0377");
    const notStoredWord = t("practice-view_0379");
    if (r.mode === "match" && r.answerCheck) {
      const list = rv.createDiv({ cls: "qt-match-review" });
      for (const row of r.answerCheck.rows) {
        const line = list.createDiv({ cls: `qt-match-review-row ${row.correct ? "is-right" : "is-wrong"}` });
        this.md(row.left, line.createDiv({ cls: "qt-match-left" }), path);
        line.createDiv({ cls: "qt-match-review-answer", text: t("practice-view_0375", { right: row.right }) });
        if (!row.correct) line.createDiv({ cls: "qt-match-review-mine", text: t("practice-view_0376", { picked: row.picked || blankWord }) });
      }
    }
    const keySet = new Set(parseChoiceSet(r.key));
    const mineSet = new Set(parseChoiceSet(r.chosen));
    const tfKey = r.mode === "tf" ? normalizeTrueFalse(r.key, r.sections.choices) : "";
    const tfMine = r.mode === "tf" ? normalizeTrueFalse(r.chosen, r.sections.choices) : "";
    if (r.sections.choices.length) {
      for (const c of r.sections.choices) {
        let isKey = false;
        let isMine = false;
        if (r.mode === "tf") {
          const word = normalizeTrueFalse(c.text, r.sections.choices);
          isKey = !!word && word === tfKey;
          isMine = !!word && word === tfMine;
        } else if (r.mode === "mcq" || r.mode === "multi") {
          isKey = keySet.has(c.letter);
          isMine = mineSet.has(c.letter);
        }
        const row = rc.createDiv({ cls: "qt-choice qt-choice-static" });
        if (isKey) row.addClass("is-key");
        if (isMine && !isKey) row.addClass("is-miss");
        if (isMine) row.addClass("is-mine");
        row.createSpan({ cls: "qt-letter", text: c.letter });
        const reviewedText = row.createDiv({ cls: "qt-choice-text" });
        this.md(c.text, reviewedText, path);
        this.paintHighlights(reviewedText, path, "question");
        const tag = isKey && isMine ? "Your answer · correct" : isKey ? "Correct answer" : isMine ? "Your answer" : "";
        if (tag) row.createSpan({ cls: "qt-tag", text: tag });
      }
    }
    if (r.mode === "multi") {
      const keyText = formatChoiceSet(parseChoiceSet(r.key)) || r.key;
      const mineText = formatChoiceSet(parseChoiceSet(r.chosen)) || r.chosen || "(blank)";
      rv.createDiv({ cls: "qt-hint", text: t("practice-view_0167", { keyText, mineText }) });
    }
    if (r.mode === "tf" && !r.sections.choices.length) {
      rv.createDiv({ cls: "qt-hint", text: t("practice-view_0378", { mine: r.chosen || blankWord, key: tfKey || r.key }) });
    }
    if (r.mode === "spr") {
      rv.createDiv({ cls: "qt-hint", text: t("practice-view_0380", { mine: r.chosen || blankWord, key: r.key || notStoredWord }) });
      if (r.answerCheck && r.answerCheck.interpreted) {
        rv.createDiv({ cls: "qt-hint qt-numeric-check", text: r.answerCheck.interpreted });
        if (r.answerCheck.reason) rv.createDiv({ cls: "qt-hint qt-numeric-check", text: r.answerCheck.reason });
      }
    } else if (r.mode === "self" && r.key) {
      rv.createDiv({ cls: "qt-hint", text: t("practice-view_0381", { key: r.key }) });
    }

    // ---- why did you miss it (misses only)
    if (!r.correct) {
      root.createDiv({ cls: "qt-label", text: t("practice-view_0168") });
      const chips = root.createDiv({ cls: "qt-chips" });
      const cb = [];
      const missTypes = errorTypesForQuestion(r.fm, p.settings.errorTypes);
      // A note tagged before the list narrowed keeps its tag so it can be
      // seen and cleared, instead of vanishing from the row.
      if (r.errorType && !missTypes.includes(r.errorType)) missTypes.push(r.errorType);
      for (const t of missTypes) {
        const c = chips.createEl("button", { text: t, cls: "qt-chip" });
        if (r.errorType === t) c.addClass("is-selected");
        c.addEventListener("click", async () => {
          const next = r.errorType === t ? "" : t;
          r.errorType = next;
          cb.forEach((x) => x.toggleClass("is-selected", x === c && !!next));
          const queued = r.summary && r.summary.queued;
          const saved = queued ? await p.setPendingAttemptError(r.file.path, r.summary.attemptId, next) : false;
          if (!saved) await p.setErrorType(r.file, next);
        });
        cb.push(c);
      }
    }

    // ---- notes: a big box right under the choices
    root.createDiv({ cls: "qt-label", text: t("practice-view_0169") });
    const ta = root.createEl("textarea", {
      cls: "qt-notes qt-notes-big",
      attr: { rows: "9", placeholder: t("practice-view_0170"), "aria-label": t("practice-view_0171"), name: "question-notes", autocomplete: "off" },
    });
    ta.value = this.notesText;
    ta.addEventListener("input", () => {
      this.notesText = ta.value;
      this.notesDirty = true;
    });
    ta.addEventListener("blur", () => this.flushNotes());

    // ---- two buttons on one line: explanation / ask AI
    const pair = root.createDiv({ cls: "qt-row qt-pair" });
    const rat = extractRationale(r.sections.answer);
    const dflt = p.settings.explanationDefault;
    let expOpen = !!rat && (dflt === "show" || (dflt === "wrong" && !r.correct));
    let aiOpen = false;
    const eb = pair.createEl("button", { cls: "qt-grow qt-exp-btn", attr: { "aria-label": t("practice-view_0172") } });
    const ab = pair.createEl("button", { cls: "qt-grow qt-exp-btn", attr: { "aria-label": t("practice-view_0173") } });

    const ex = root.createDiv({ cls: "qt-explanation" });
    if (rat) this.md(rat, ex.createDiv({ cls: "qt-stem" }), path);
    else ex.createDiv({ cls: "qt-hint", text: t("practice-view_0174") });

    const aiWrap = root.createDiv({ cls: "qt-ai" });
    new ChatPanel(this, aiWrap.createDiv(), {
      title: `Review: ${r.file.basename}`,
      sourcePath: path,
      getSessionId: () => r.aiSession,
      setSessionId: (id) => (r.aiSession = id),
      getApiHistory: () => r.aiHistory,
      getRole: () => p.settings.ai.tutorRole,
      setRole: (id) => {
        p.settings.ai.tutorRole = id;
        p.save();
      },
      buildContext: (mode) => buildTutorContext(r, this.notesText, p.settings.confidenceLabels, mode, p.settings.ai.tutorRole),
      quick: [
        r.correct
          ? {
              label: t("practice-view_0175"),
              detail: "A walkthrough of the correct answer and why each other choice is wrong.",
              prompt: "Explain why the correct answer is right and why the other choices are wrong.",
            }
          : {
              label: t("practice-view_0176"),
              detail: "What likely went wrong, and how to get it right next time.",
              prompt: "I got this wrong. Explain what I likely misunderstood and how to get it right next time.",
            },
        {
          label: t("practice-view_0177"),
          detail: "The question and its solution in plain language.",
          prompt: "Explain this question and its solution in simple terms.",
        },
        { label: t("practice-view_0178"), prompt: "Write one new, original practice question testing the same skill, with four choices. Do not give the answer yet." },
        { label: t("practice-view_0179"), prompt: "Ask me one short question to check I understand the concept behind this question." },
        { label: t("practice-view_0180"), prompt: "Give me a single sentence rule of thumb I can remember for this kind of question." },
      ],
      onSaveNote: (text) => {
        this.notesText = (this.notesText ? this.notesText + "\n\n" : "") + text;
        ta.value = this.notesText;
        this.notesDirty = true;
        this.flushNotes();
        new Notice(t("practice-view_0019"));
      },
    });

    const paint = () => {
      ex.toggleClass("qt-hidden", !expOpen);
      aiWrap.toggleClass("qt-hidden", !aiOpen);
      eb.setText(expOpen ? "Hide explanation" : "Show explanation");
      ab.setText(aiOpen ? t("practice-view_0385") : t("practice-view_0386"));
      eb.toggleClass("is-selected", expOpen);
      ab.toggleClass("is-selected", aiOpen);
    };
    eb.addEventListener("click", () => {
      expOpen = !expOpen;
      paint();
    });
    ab.addEventListener("click", () => {
      aiOpen = !aiOpen;
      paint();
    });
    paint();

    // ---- done (desktop; phones put it in the review action bar)
    if (opts.done !== false) {
      const done = root.createEl("button", { text: t("practice-view_0181"), cls: "qt-done" });
      done.addEventListener("click", async () => {
        await this.flushNotes();
        // Inside a planned session, leaving early still reports what was done.
        this.state = this.plan ? "summary" : "idle";
        this.render();
      });
    }
  }

  /** The post-answer review on a phone: its own bar, Review | Passage tabs,
   * one scroller and a safe-area action bar instead of the desktop split. */
  renderMobileResult(root) {
    const p = this.plugin;
    const r = this.result;
    const path = r.file.path;
    const hasStim = !!r.sections.stimulus;
    const status = r.correct === true ? t("practice-view_0355") : r.correct === false ? t("practice-view_0356") : t("practice-view_0384");
    const statusClass = r.correct === true ? "is-correct" : r.correct === false ? "is-wrong" : "is-review";

    root.addClass("qt-wide");
    root.addClass("qt-exam");
    root.addClass("qt-mobile");

    // ---- review header: result, context, flag and More
    const bar = root.createDiv({ cls: "qt-bar qt-exam-bar qt-m-bar qt-m-review-bar" });
    const verdict = bar.createDiv({ cls: `qt-m-review-status ${statusClass}`, text: status });
    verdict.setAttr("role", "status");
    verdict.setAttr("aria-live", "polite");
    verdict.setAttr("tabindex", "-1");
    if (this.verdictFocus) {
      this.verdictFocus = false;
      if (typeof verdict.focus === "function") verdict.focus();
    }
    const meta = [r.fm.course, r.fm.unit ? t("practice-view_0243", { unit: r.fm.unit }) : "", r.fm.skill || r.fm.section, r.fm.difficulty, fmtClock(r.seconds)]
      .filter(Boolean)
      .join(" · ");
    bar.createDiv({ cls: "qt-meta", text: meta || r.file.basename });
    const tools = bar.createDiv({ cls: "qt-exam-tools" });
    const flagBtn = tools.createEl("button", { cls: "qt-icon-btn qt-m-flag", attr: { "aria-label": r.flagged ? t("practice-view_0361") : t("practice-view_0362") } });
    const paintFlag = () => {
      flagBtn.empty();
      setIcon(flagBtn, r.flagged ? "bookmark-check" : "bookmark");
      flagBtn.toggleClass("is-on", !!r.flagged);
      flagBtn.setAttr("aria-label", r.flagged ? "Unflag this question" : "Flag this question");
    };
    paintFlag();
    flagBtn.addEventListener("click", async () => {
      r.flagged = await p.toggleFlag(r.file);
      paintFlag();
    });
    const moreBtn = tools.createEl("button", {
      cls: "qt-icon-btn qt-m-more",
      attr: { "aria-label": t("practice-view_0182"), "aria-haspopup": "dialog" },
    });
    setIcon(moreBtn, "more-horizontal");

    // ---- Review | Passage tabs, with the review as the only scroller
    const tabs = hasStim ? root.createDiv({ cls: "qt-m-tabs", attr: { role: "tablist" } }) : null;
    const split = root.createDiv({ cls: `qt-split${hasStim ? "" : " is-single"} qt-m-split` });
    const left = hasStim ? split.createDiv({ cls: "qt-pane qt-pane-left qt-m-passage" }) : null;
    const right = split.createDiv({ cls: "qt-pane qt-pane-right qt-m-question" });
    const body = right.createDiv({ cls: "qt-m-scroll qt-m-review-scroll" });
    if (tabs && left) {
      tabs.setAttr("aria-label", t("practice-view_0189"));
      const bindPanel = (panel, which) => {
        panel.setAttr("role", "tabpanel");
        panel.setAttr("id", `qt-m-result-panel-${which}`);
        panel.setAttr("aria-labelledby", `qt-m-result-tab-${which}`);
      };
      bindPanel(left, "passage");
      bindPanel(right, "review");
      const tabButtons = [];
      const show = (which) => {
        this.mobileResultTab = which;
        left.toggleClass("is-hidden", which !== "passage");
        right.toggleClass("is-hidden", which !== "review");
        for (const [btn, id] of tabButtons) {
          const on = id === which;
          btn.toggleClass("is-active", on);
          btn.setAttr("aria-selected", String(on));
          btn.setAttr("tabindex", on ? "0" : "-1");
        }
      };
      for (const [id, label] of [["review", "Review"], ["passage", "Passage"]]) {
        const btn = tabs.createEl("button", {
          cls: "qt-m-tab",
          text: label,
          attr: { role: "tab", id: `qt-m-result-tab-${id}`, "aria-controls": `qt-m-result-panel-${id}` },
        });
        btn.addEventListener("click", () => show(id));
        tabButtons.push([btn, id]);
      }
      tabs.addEventListener("keydown", (event) => {
        const ids = tabButtons.map(([, id]) => id);
        const at = ids.indexOf(this.mobileResultTab === "passage" ? "passage" : "review");
        let next = -1;
        if (event.key === "ArrowRight") next = (at + 1) % ids.length;
        else if (event.key === "ArrowLeft") next = (at - 1 + ids.length) % ids.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = ids.length - 1;
        if (next < 0) return;
        if (event.preventDefault) event.preventDefault();
        const [btn, id] = tabButtons[next];
        show(id);
        if (typeof btn.focus === "function") btn.focus();
      });
      show(this.mobileResultTab === "passage" ? "passage" : "review");
    }
    if (left) {
      const stimEl = left.createDiv({ cls: "qt-stimulus" });
      this.md(r.sections.stimulus, stimEl, path);
      this.decorateFigures(stimEl);
    }

    // The review bar stays put while a tall passage scrolls.

    // ---- review actions live in the bottom bar and the More sheet
    const doDone = async () => {
      await this.flushNotes();
      this.state = "idle";
      this.render();
    };
    const backdrop = root.createDiv({ cls: "qt-m-sheet-backdrop" });
    const sheet = root.createDiv({ cls: "qt-m-sheet", attr: { role: "dialog", "aria-label": t("practice-view_0183"), "aria-modal": "true" } });
    const closeSheet = () => {
      sheet.removeClass("is-open");
      backdrop.removeClass("is-open");
    };
    const add = (label, fn, cls) => {
      const b = sheet.createEl("button", { text: label, cls: cls || "" });
      b.addEventListener("click", async () => {
        closeSheet();
        await fn();
      });
    };
    sheet.createDiv({ cls: "qt-m-sheet-title", text: t("practice-view_0184") });
    add(t("practice-view_0293"), () => this.app.workspace.getLeaf("tab").openFile(r.file));
    add(t("practice-view_0292", { days: p.knownDaysForFile(r.file) }), () => this.setCurrentStudyStatus("known"));
    add(t("practice-view_0287"), () => this.setCurrentStudyStatus("excluded"), "qt-status-exclude");
    const close = sheet.createEl("button", { text: t("practice-view_0185"), cls: "qt-m-sheet-close" });
    close.addEventListener("click", closeSheet);
    backdrop.addEventListener("click", closeSheet);
    moreBtn.addEventListener("click", () => {
      const open = sheet.hasClass("is-open");
      sheet.toggleClass("is-open", !open);
      backdrop.toggleClass("is-open", !open);
    });

    const actionBar = right.createDiv({ cls: "qt-m-reviewbar" });
    const doneBtn = actionBar.createEl("button", { text: t("practice-view_0186"), cls: "qt-m-review-done" });
    doneBtn.addEventListener("click", doDone);
    const nextBtn = actionBar.createEl("button", {
      text: this.quickSession ? t("practice-view_0382") : t("practice-view_0383"),
      cls: "mod-cta qt-m-review-next",
    });
    nextBtn.addEventListener("click", () => this.next());

    this.renderResultBody(body, { done: false });
  }
}

module.exports = {
  PracticeView,
};
