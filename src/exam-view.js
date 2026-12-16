"use strict";
const { ItemView, Notice, setIcon } = require("obsidian");
const { errorDetail, fmtClock, fmtDate, str } = require("./util");
const { fmtPct, packTestSession, sliceQuestionRange, unpackTestSession } = require("./stats");
const { MODES, errorTypesForQuestion } = require("./constants");
const { pickQuestion } = require("./filters");
const { examMatchesCourse } = require("./calendar-model");
const { loadQuestionData, renderMarkdownInto, renderMatchPicker, focusFingerprint, focusMatches } = require("./view-helpers");
const { extractRationale } = require("./notes");
const { gradeAnswerDetailed } = require("./numeric-grading");
const { formatChoiceSet, normalizeTrueFalse, parseChoiceSet, trueFalseLabels } = require("./answer-types");
const { gradeMatching, parsePicks, shuffleForSeed } = require("./matching");
const { variantSummary, variantValuesText } = require("./parameterized");
const { NameModal } = require("./modals");
const { buildSections, normalizePassScore, normalizeSections } = require("./exam-sections");
const { t, tp } = require("./strings");

/* ------------------------------------------------------- timed test */

const VIEW_TYPE_TEST = "question-tracker-test";

/* The two marks a timed test announces before it submits itself. */
const WARN_MARKS = [300, 60];

function timeWarningText(mark) {
  return mark > 60 ? t("exam-view_0102") : t("exam-view_0103");
}

/* Default English confidence labels stored in settings show their translated
   default; any custom label the learner typed stays as typed. */
const CONFIDENCE_DEFAULT_KEYS = {
  "Guessing": "analytics_conf_1",
  "Probably Right": "analytics_conf_2",
  "Confident": "analytics_conf_3",
};

function confidenceLabelText(label) {
  const key = CONFIDENCE_DEFAULT_KEYS[label];
  return key ? t(key) : label; // i18n-allow-dynamic: key comes from CONFIDENCE_DEFAULT_KEYS above
}

/** A matching item is answered only when every row has a pick. */
function itemAnswered(it) {
  if (!it) return false;
  if (it.mode === "match") {
    const picks = parsePicks(it.sel);
    return picks.length === (it.pairs || []).length && picks.every((pick) => Number.isInteger(pick) && pick >= 0);
  }
  return !!str(it.sel).trim();
}

/** The letters a multiple-choice item can show, capped at the plugin's A-H range. */
function choiceLetters(item) {
  const count = Math.max(0, Math.min(8, Number(item.fm && item.fm.choices) || (item.sections && item.sections.choices.length) || 4));
  return "ABCDEFGH".slice(0, count).split("");
}

/** A saved shuffled order is used only when it is a complete permutation of A-H. */
function choiceOrder(item) {
  const letters = choiceLetters(item);
  const raw = Array.isArray(item.optionOrder) ? item.optionOrder.map((letter) => str(letter).trim().toUpperCase()) : [];
  const clean = raw.filter((letter, index) => letters.includes(letter) && raw.indexOf(letter) === index);
  return clean.length === letters.length ? clean : letters;
}

/** Only the course filter applies to FRQ prompts; other question filters do not describe them. */
function frqMatchesCourse(note, filters) {
  const raw = filters && filters.course;
  const wanted = (Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw]).map(str).filter(Boolean);
  if (!wanted.length) return true;
  return wanted.some(
    (course) =>
      examMatchesCourse({ summary: note.course }, course) ||
      examMatchesCourse({ summary: note.courseId }, course),
  );
}

/** One FRQ prompt as a timed-test item. The response is graded after the test. */
function frqTestItem(app, note, saved) {
  const path = str(note.path);
  const basename = path.split("/").pop().replace(/\.md$/i, "");
  const file = (app.vault.getAbstractFileByPath && app.vault.getAbstractFileByPath(path)) || { path, basename };
  const s = saved || {};
  return {
    kind: "frq",
    file,
    fm: note.frontmatter && typeof note.frontmatter === "object" ? note.frontmatter : {},
    note,
    sections: { question: note.prompt, stimulus: note.stimulus, choices: [], answer: "" },
    key: "",
    mode: "frq",
    sel: str(s.sel),
    seconds: Number(s.seconds) || 0,
    flagged: !!s.flagged,
    conf: Math.max(0, Math.min(3, Number(s.conf) || 0)),
  };
}

class TestView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.phase = "setup"; // setup | loading | test | saving | review
    this.items = [];
    this.idx = 0;
    this.deadline = 0;
    this.shownAt = 0;
    this.timerEl = null;
    this.timerStatusEl = null; // the live region the time warnings are read from
    this.warnedMarks = new Set(); // marks already announced for this test
    this.paused = false; // a paused test holds its clock, warnings and auto-submit
    this.finishBtn = null;
    this.navBtns = [];
    this.result = null;
    this.filter = "all";
    // NOTE: never call this `open`. Obsidian's View class has its own open() that the workspace calls
    // to load the tab; shadowing it leaves the tab blank (onOpen never runs).
    this.expanded = new Set();
    this.minTouched = false;
    this.sections = [];
    this.sectionIdx = 0;
    this.sectionsDraft = null;
    this.frqDraft = null;
    this.shuffleDraft = null;
    this.passDraft = null;
    this.shuffleChoices = false;
    this.passScore = 0;
    this.optionSeed = "";
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  wireFocusTracking() {
    if (this.focusWired || !this.contentEl || typeof this.contentEl.addEventListener !== "function") return;
    this.focusWired = true;
    this.contentEl.addEventListener("focusin", (event) => {
      const print = focusFingerprint(event && event.target);
      if (print) this.focusPrint = print;
    });
  }

  restoreFocus(print) {
    if (!print) return;
    const hit = focusMatches(this.contentEl, print, [])[0];
    if (hit && typeof hit.focus === "function") hit.focus();
  }
  getViewType() {
    return VIEW_TYPE_TEST;
  }
  getDisplayText() {
    return t("exam-view_0008");
  }
  getIcon() {
    return "timer";
  }
  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.registerInterval(activeWindow.setInterval(() => this.tick(), 500));
    try {
      await this.restore();
    } catch (e) {
      console.error("MCQ Tracker: couldn't restore the saved timed test", e);
      // A silent reset looked like the saved test vanished on its own.
      new Notice(t("exam-view_0068", { detail: errorDetail(e) }), 12000);
      this.items = [];
      this.phase = "setup";
      this.plugin.settings.testSession = null; // a broken saved test must not block the view
      try {
        await this.plugin.save();
      } catch (e2) {
        /* ignore */
      }
    }
    this.render();
  }

  async onClose() {
    if (this.phase === "test") await this.persist();
  }

  /** Saves the test in progress (or clears it) so closing Obsidian doesn't lose it. */
  async persist() {
    const st = this.plugin.settings;
    if (this.phase === "test") {
      this.leave();
      st.testSession = packTestSession(this.items, {
        idx: this.idx,
        startedAt: this.startedAt,
        deadline: this.deadline,
        allowedSeconds: this.allowedSeconds,
        sections: this.sections,
        sectionIdx: this.sectionIdx,
        shuffleChoices: this.shuffleChoices,
        passScore: this.passScore,
      });
    } else st.testSession = null;
    await this.plugin.save();
  }

  /** Picks up a test that was in progress when Obsidian closed. If its time ran out meanwhile, it is marked now. */
  async restore() {
    const st = this.plugin.settings;
    if (!st.testSession || this.phase !== "setup") return;
    const plan = unpackTestSession(st.testSession, Date.now());
    if (!plan) {
      st.testSession = null;
      await this.plugin.save();
      return;
    }
    const byPath = new Map(this.plugin.getQuestions().map((q) => [q.file.path, q]));
    const frqByPath = new Map();
    if (plan.items.some((row) => row.frq) && this.plugin.getFrqNotes) {
      try {
        for (const note of await this.plugin.getFrqNotes()) frqByPath.set(note.path, note);
      } catch (e) {
        /* an unreadable FRQ note is skipped, not fatal */
      }
    }
    const items = [];
    for (const row of plan.items) {
      if (row.frq) {
        const note = frqByPath.get(row.path);
        if (note) items.push(frqTestItem(this.app, note, row));
        continue;
      }
      const q = byPath.get(row.path);
      if (!q) continue; // the note was deleted or moved
      const data = await loadQuestionData(this.plugin, q, { seed: row.seed });
      items.push({
        ...data,
        sel: row.sel,
        seconds: row.seconds,
        flagged: row.flagged,
        conf: row.conf || 0,
        matchOrder: data.mode === "match" ? shuffleForSeed(data.pairs.map((_pair, i) => i), data.file.path) : [],
        optionOrder: Array.isArray(row.order) ? row.order : [],
      });
    }
    if (!items.length) {
      st.testSession = null;
      await this.plugin.save();
      return;
    }
    this.items = items;
    const fallbackMinutes = Math.max(1, Math.round(plan.allowedSeconds / 60));
    const specs = plan.sections.length ? plan.sections : [{ name: t("exam-view_0126", { n: 1 }), count: items.length, minutes: fallbackMinutes }];
    this.sections = buildSections(items, specs, plan.startedAt);
    plan.sections.forEach((saved, i) => {
      if (this.sections[i] && saved.endAt > 0) this.sections[i].endAt = saved.endAt;
    });
    if (!plan.sections.length && this.sections.length) this.sections[this.sections.length - 1].endAt = plan.deadline;
    this.sectionIdx = Math.min(plan.sectionIdx || 0, Math.max(0, this.sections.length - 1));
    this.idx = Math.min(plan.idx, items.length - 1);
    const restoredSection = this.sections[this.sectionIdx];
    if (restoredSection && (this.idx < restoredSection.start || this.idx >= restoredSection.end)) this.idx = restoredSection.start;
    this.startedAt = plan.startedAt;
    this.deadline = plan.deadline;
    this.allowedSeconds = plan.allowedSeconds;
    this.shuffleChoices = !!plan.shuffleChoices;
    this.passScore = normalizePassScore(plan.passScore);
    this.shownAt = Date.now();
    this.expanded = new Set();
    this.filter = "all";
    this.phase = "test";
    this.paused = false;
    // Rejoining a test past a mark must not announce that mark late: only a
    // mark still ahead of the reader is announced, once, from tick().
    this.warnedMarks = new Set(WARN_MARKS.filter((mark) => this.deadline - Date.now() < mark * 1000));
    if (plan.expired) {
      new Notice(t("exam-view_0001"), 6000);
      await this.finish(true);
    } else new Notice(t("exam-view_0002"), 4000);
  }

  tick() {
    /* A paused test holds its clock, so no warning and no auto-submit can fire. */
    if (this.phase !== "test" || this.paused === true) return;
    if (Date.now() >= this.deadline) {
      this.finish(true);
      return;
    }
    const section = this.sections[this.sectionIdx];
    const endAt = section ? section.endAt : this.deadline;
    const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    if (this.timerEl) {
      const label = this.sections.length > 1 ? `${fmtClock(left)} · ${this.sectionIdx + 1}/${this.sections.length}` : fmtClock(left);
      this.timerEl.setText(label);
      this.timerEl.toggleClass("is-over", left <= 300);
    }
    this.announceTimeLeft();
    if (left <= 0) this.advanceSection(false);
  }

  /**
   * Announces the five-minute and one-minute marks once each, through the one
   * status node that survives a paint. They are measured against the whole
   * test's deadline, not the section clock, so starting the next section early
   * cannot repeat them, and a mark the reader rejoined past is never announced.
   */
  announceTimeLeft() {
    const secondsLeft = (this.deadline - Date.now()) / 1000;
    const due = WARN_MARKS.filter((mark) => secondsLeft <= mark && !this.warnedMarks.has(mark));
    if (!due.length) return;
    for (const mark of due) this.warnedMarks.add(mark);
    if (this.timerStatusEl && typeof this.timerStatusEl.setText === "function") {
      this.timerStatusEl.setText(timeWarningText(due[due.length - 1]));
    }
  }

  /** Move to the next module at its boundary, or start it early from the Next button. */
  advanceSection(manual) {
    if (this.phase !== "test" || !this.sections.length) return;
    const now = Date.now();
    const current = this.sections[this.sectionIdx];
    if (manual && current && now < current.endAt) {
      const remaining = current.endAt - now;
      for (let i = this.sectionIdx + 1; i < this.sections.length; i++) this.sections[i].endAt += remaining;
      this.deadline += remaining;
      this.allowedSeconds = Math.max(1, Math.round((this.deadline - this.startedAt) / 1000));
    }
    let next = manual ? this.sectionIdx + 1 : this.sectionIdx;
    while (next < this.sections.length && now >= this.sections[next].endAt) next++;
    if (next >= this.sections.length) {
      this.finish(true);
      return;
    }
    if (next === this.sectionIdx) return;
    this.sectionIdx = next;
    this.idx = this.sections[next].start;
    this.shownAt = now;
    this.deadline = this.sections[this.sections.length - 1].endAt;
    this.allowedSeconds = Math.max(1, Math.round((this.deadline - this.startedAt) / 1000));
    this.pendingSectionAnnounce = t("exam-view_0124", { n: next + 1, total: this.sections.length, name: this.sections[next].name });
    this.persist();
    this.render("advance");
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const scroll = el.children && el.children[0] ? Number(el.children[0].scrollTop) || 0 : 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.paint();
    const wrapEl = el.children && el.children[0];
    if (scroll && wrapEl) wrapEl.scrollTop = scroll;
    if (!this.focusKey) this.restoreFocus(print);
    this.focusKey = "";
  }

  paint() {
    const el = this.contentEl;
    el.empty();
    this.timerEl = null;
    const root = el.createDiv({ cls: "qt-wrap" });
    // One status node lives across paints (it is moved, not recreated), so a
    // section that starts on its own is announced instead of passing silently.
    if (!this.sectionStatusEl) {
      this.sectionStatusEl = root.createDiv({ cls: "qt-sr-only", attr: { role: "status", "aria-live": "polite" } });
    } else {
      root.appendChild(this.sectionStatusEl);
      if (this.pendingSectionAnnounce) {
        this.sectionStatusEl.setText(this.pendingSectionAnnounce);
        this.pendingSectionAnnounce = "";
      }
    }
    /* Time warnings get their own node, moved across paints for the same
       reason: a repaint must not swallow the announcement or repeat it. */
    if (!this.timerStatusEl) {
      this.timerStatusEl = root.createDiv({ cls: "qt-sr-only qt-timer-status", attr: { role: "status", "aria-live": "polite" } });
    } else {
      root.appendChild(this.timerStatusEl);
    }
    if (this.plugin.mcqEnabled && !this.plugin.mcqEnabled()) {
      root.createDiv({ cls: "qt-hint", text: t("exam-view_0007") });
      return;
    }
    try {
      if (this.phase === "test") this.renderTest(root);
      else if (this.phase === "review") this.renderReview(root);
      else if (this.phase === "setup") this.renderSetup(root);
      else root.createDiv({ cls: "qt-hint", text: this.phase === "saving" ? t("exam-view_0127") : t("exam-view_0128") });
    } catch (e) {
      // Never leave a blank tab: show what went wrong and a way back to the start screen.
      console.error("MCQ Tracker: the timed test view failed to draw", e);
      root.empty();
      root.removeClass("qt-wide");
      root.createEl("h2", { text: t("exam-view_0008") });
      root.createDiv({ cls: "qt-hint", text: t("exam-view_0069", { detail: e && e.message ? e.message : e }) });
      const reset = root.createEl("button", { text: t("exam-view_0009"), cls: "mod-cta qt-primary" });
      reset.addEventListener("click", async () => {
        this.items = [];
        this.phase = "setup";
        this.plugin.settings.testSession = null;
        await this.plugin.save();
        this.render();
      });
    }
    el.toggleClass("qt-no-scroll", root.hasClass("qt-wide"));
    this.tick();
  }

  /* ---- setup */

  renderSetup(root) {
    const p = this.plugin;
    const st = p.settings;
    const d = st.testDefaults;
    root.createEl("h2", { text: t("exam-view_0010") });
    const all = p.filtered(p.getQuestions());
    const pool = sliceQuestionRange(all, d.from, d.to);
    root.createDiv({
      cls: "qt-count",
      text: tp("exam-view_0070", pool.length, {
        range: pool.length !== all.length ? t("exam-view_0071", { total: all.length }) : "",
      }),
    });
    root.createDiv({
      cls: "qt-hint",
      text: t("exam-view_0011"),
    });

    if (!Array.isArray(this.sectionsDraft) || !this.sectionsDraft.length) {
      this.sectionsDraft = [{ name: t("exam-view_0075", { n: 1 }), count: d.count, minutes: d.minutes }];
    }
    const draft = this.sectionsDraft;
    root.createDiv({ cls: "qt-label", text: t("exam-view_0012") });
    root.createDiv({ cls: "qt-hint", text: t("exam-view_0013") });
    const sectionRows = root.createDiv({ cls: "qt-sections", attr: { role: "group", "aria-label": t("exam-view_0014") } });
    const totalLine = root.createDiv({ cls: "qt-hint" });
    const removeHint = root.createDiv({ cls: "qt-hint qt-section-remove-hint" });
    const refreshTotal = () => {
      const n = draft.reduce((sum, s) => sum + Math.max(1, parseInt(s.count, 10) || 1), 0);
      const mins = draft.reduce((sum, s) => sum + Math.max(1, parseInt(s.minutes, 10) || 1), 0);
      totalLine.setText(
        t("exam-view_0072", { questions: tp("exam-view_0073", n), minutes: tp("exam-view_0074", mins) })
      );
    };
    const paintSections = () => {
      sectionRows.empty();
      draft.forEach((section, i) => {
        const row = sectionRows.createDiv({ cls: "qt-row qt-section-row" });
        const name = row.createEl("input", { type: "text", cls: "qt-fsearch", attr: { placeholder: t("exam-view_0075", { n: i + 1 }), "aria-label": t("exam-view_0076", { n: i + 1 }) } });
        name.value = section.name || t("exam-view_0075", { n: i + 1 });
        name.addEventListener("input", () => (section.name = name.value));
        const count = row.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "1", max: "200", "aria-label": t("exam-view_0077", { n: i + 1 }) } });
        count.value = String(section.count || 1);
        count.addEventListener("input", () => {
          section.count = Math.max(1, parseInt(count.value, 10) || 1);
          refreshTotal();
        });
        const mins = row.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "1", max: "300", "aria-label": t("exam-view_0078", { n: i + 1 }) } });
        mins.value = String(section.minutes || 1);
        mins.addEventListener("input", () => {
          section.minutes = Math.max(1, parseInt(mins.value, 10) || 1);
          refreshTotal();
        });
        const del = row.createEl("button", { text: t("exam-view_0015") });
        del.disabled = draft.length === 1;
        if (del.disabled) del.setAttr("title", t("exam-view_0067"));
        del.addEventListener("click", () => {
          if (draft.length === 1) return;
          draft.splice(i, 1);
          this.render();
        });
      });
      refreshTotal();
      removeHint.setText(draft.length === 1 ? t("exam-view_0097") : "");
    };
    paintSections();
    const addSection = root.createEl("button", { text: t("exam-view_0016") });
    addSection.addEventListener("click", () => {
      draft.push({ name: t("exam-view_0075", { n: draft.length + 1 }), count: 10, minutes: 12 });
      this.render();
    });

    root.createDiv({ cls: "qt-label", text: t("exam-view_0017") });
    const rangeRow = root.createDiv({ cls: "qt-row qt-range", attr: { role: "group", "aria-label": t("exam-view_0018") } });
    const fromIn = rangeRow.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "1", placeholder: t("exam-view_0019"), "aria-label": t("exam-view_0020") } });
    fromIn.value = String(d.from || 1);
    const toIn = rangeRow.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "1", placeholder: t("exam-view_0021"), "aria-label": t("exam-view_0022") } });
    toIn.value = d.to ? String(d.to) : "";
    root.createDiv({ cls: "qt-hint", text: t("exam-view_0023") });

    root.createDiv({ cls: "qt-label", text: t("exam-view_0024") });
    const optionsRow = root.createDiv({ cls: "qt-row qt-test-options", attr: { role: "group", "aria-label": t("exam-view_0025") } });
    const shuffleWrap = optionsRow.createEl("label", { cls: "qt-test-option" });
    const shuffleIn = shuffleWrap.createEl("input", { type: "checkbox", attr: { "aria-label": t("exam-view_0026") } });
    shuffleIn.checked = this.shuffleDraft === null ? !!d.shuffleChoices : !!this.shuffleDraft;
    shuffleWrap.createSpan({ text: t("exam-view_0027") });
    shuffleIn.addEventListener("change", () => (this.shuffleDraft = !!shuffleIn.checked));
    const passWrap = optionsRow.createEl("label", { cls: "qt-test-option" });
    passWrap.createSpan({ text: t("exam-view_0028") });
    const passIn = passWrap.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "0", max: "100", placeholder: t("exam-view_0029"), "aria-label": t("exam-view_0030") } });
    const passDraft = this.passDraft === null ? normalizePassScore(d.passScore) : normalizePassScore(this.passDraft);
    passIn.value = passDraft ? String(passDraft) : "";
    passIn.addEventListener("input", () => (this.passDraft = normalizePassScore(passIn.value)));
    root.createDiv({ cls: "qt-hint", text: t("exam-view_0031") });
    root.createDiv({ cls: "qt-label", text: t("exam-view_0032") });
    const sel = root.createEl("select", { cls: "qt-select", attr: { "aria-label": t("exam-view_0033") } });
    for (const [v, key] of MODES) sel.createEl("option", { value: v, text: t(key) }); // i18n-allow-dynamic: key is one of the MODES literals in constants.js
    sel.value = st.mode;

    root.createDiv({ cls: "qt-label", text: t("exam-view_0034") });
    const frqRow = root.createDiv({ cls: "qt-row qt-range", attr: { role: "group", "aria-label": t("exam-view_0035") } });
    const frqIn = frqRow.createEl("input", { type: "number", cls: "qt-spr", attr: { min: "0", max: "20", placeholder: "0", "aria-label": t("exam-view_0036") } });
    frqIn.value = String(this.frqDraft === null ? Math.max(0, Number(d.frq) || 0) : this.frqDraft);
    frqIn.addEventListener("input", () => {
      this.frqDraft = Math.max(0, Math.min(20, parseInt(frqIn.value, 10) || 0));
    });
    root.createDiv({ cls: "qt-hint", text: t("exam-view_0037") });

    if (st.testBlueprints.length) {
      root.createDiv({ cls: "qt-label", text: t("exam-view_0038") });
      const bpSel = root.createEl("select", { cls: "qt-select", attr: { "aria-label": t("exam-view_0039") } });
      bpSel.createEl("option", { value: "", text: t("exam-view_0040") });
      st.testBlueprints.forEach((bp, i) =>
        bpSel.createEl("option", {
          value: String(i),
          text: t("exam-view_0079", { name: bp.name, count: bp.count, minutes: bp.minutes }),
        })
      );
      bpSel.addEventListener("change", () => {
        const bp = st.testBlueprints[Number(bpSel.value)];
        if (!bp) return;
        this.sectionsDraft = bp.sections.map((section) => ({ ...section }));
        fromIn.value = String(bp.from);
        toIn.value = bp.to ? String(bp.to) : "";
        sel.value = bp.mode;
        this.frqDraft = Math.max(0, Number(bp.frq) || 0);
        this.shuffleDraft = !!bp.shuffleChoices;
        this.passDraft = normalizePassScore(bp.passScore);
        this.render();
      });
    }
    const bpRow = root.createDiv({ cls: "qt-row" });
    const saveBp = bpRow.createEl("button", { text: t("exam-view_0041"), cls: "qt-grow" });
    saveBp.addEventListener("click", () => {
      new NameModal(this.app, t("exam-view_0129"), "", async (name) => {
        const sections = draft.map((section, i) => ({
          name: str(section.name).trim() || t("exam-view_0126", { n: i + 1 }),
          count: Math.max(1, parseInt(section.count, 10) || 1),
          minutes: Math.max(1, parseInt(section.minutes, 10) || 1),
        }));
        const from = Math.max(1, parseInt(fromIn.value, 10) || 1);
        const to = Math.max(0, parseInt(toIn.value, 10) || 0);
        const recipe = {
          name,
          count: sections.reduce((sum, section) => sum + section.count, 0),
          minutes: sections.reduce((sum, section) => sum + section.minutes, 0),
          from,
          to,
          mode: sel.value,
          frq: Math.max(0, Math.min(20, parseInt(frqIn.value, 10) || 0)),
          shuffleChoices: !!shuffleIn.checked,
          passScore: normalizePassScore(passIn.value),
          sections,
        };
        st.testBlueprints = st.testBlueprints.filter((bp) => bp.name.toLowerCase() !== name.toLowerCase());
        st.testBlueprints = [...st.testBlueprints, recipe].slice(-20);
        await p.save();
        this.render();
      }).open();
    });

    const go = root.createEl("button", { text: t("exam-view_0042"), cls: "mod-cta qt-primary" });
    go.disabled = !pool.length && !(Math.max(0, parseInt(frqIn.value, 10) || 0));
    go.addEventListener("click", () => {
      const sections = draft.map((section, i) => ({
        name: str(section.name).trim() || t("exam-view_0126", { n: i + 1 }),
        count: Math.max(1, parseInt(section.count, 10) || 1),
        minutes: Math.max(1, parseInt(section.minutes, 10) || 1),
      }));
      const n = Math.min(200, sections.reduce((sum, section) => sum + section.count, 0));
      const minutes = Math.min(300, sections.reduce((sum, section) => sum + section.minutes, 0));
      const from = Math.max(1, parseInt(fromIn.value, 10) || 1);
      const to = Math.max(0, parseInt(toIn.value, 10) || 0);
      const frq = Math.max(0, Math.min(20, parseInt(frqIn.value, 10) || 0));
      const shuffleChoices = !!shuffleIn.checked;
      const passScore = normalizePassScore(passIn.value);
      st.testDefaults = { count: n, minutes, from, to, frq, shuffleChoices, passScore };
      this.frqDraft = frq;
      this.shuffleDraft = shuffleChoices;
      this.passDraft = passScore;
      p.save();
      this.begin(n, minutes, sel.value, { from, to, frq, shuffleChoices, passScore }, sections);
    });
  }

  /** Due prompts first, capped to the number of written responses in this test. */
  async frqCandidates(limit) {
    if (this.plugin.moduleOff && this.plugin.moduleOff("reference")) return [];
    if (!this.plugin.getFrqNotes) return [];
    let notes = [];
    try {
      notes = await this.plugin.getFrqNotes();
    } catch (e) {
      return [];
    }
    const today = fmtDate(new Date());
    const rows = notes.filter((note) => frqMatchesCourse(note, this.plugin.settings.filters));
    const rank = (note) => {
      const fm = note.frontmatter || {};
      const next = str(fm.frq_next_review).slice(0, 10);
      if (next && next <= today) return 0;
      return Number(fm.frq_attempts) ? 2 : 1;
    };
    rows.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        str(a.course).localeCompare(str(b.course)) ||
        str(a.title).localeCompare(str(b.title)),
    );
    return rows.slice(0, Math.max(0, Math.min(20, Math.round(Number(limit) || 0))));
  }

  async begin(n, minutes, mode, range, sectionSpecs) {
    const p = this.plugin;
    this.phase = "loading";
    this.render();
    const all = p.filtered(p.getQuestions());
    const rest = sliceQuestionRange(all, range && range.from, range && range.to);
    const today = fmtDate(new Date());
    const frqCount = Math.max(0, Math.min(20, Math.round(Number(range && range.frq) || 0)));
    const shuffleChoices = !!(range && range.shuffleChoices);
    const passScore = normalizePassScore(range && range.passScore);
    this.shuffleChoices = shuffleChoices;
    this.passScore = passScore;
    this.optionSeed = `${Date.now()}|${Math.random()}`;
    const objectiveTarget = Math.max(0, n - frqCount);
    const specs = normalizeSections(sectionSpecs || (range && range.sections), n, minutes);
    const items = [];
    let noKey = 0;
    let variantErrors = 0;
    while (items.length < objectiveTarget && rest.length) {
      const pick = pickQuestion(rest, mode, today, []);
      if (!pick) break;
      rest.splice(rest.indexOf(pick), 1);
      const data = await loadQuestionData(p, pick);
      if (data.variant && data.variant.error) {
        variantErrors++;
        continue;
      }
      if (data.mode === "self") {
        noKey++; // no answer key: it can't be graded in a timed test
        continue;
      }
      items.push({
        ...data,
        sel: "",
        seconds: 0,
        flagged: false,
        conf: 0,
        matchOrder: data.mode === "match" ? shuffleForSeed(data.pairs.map((_pair, i) => i), data.file.path) : [],
        optionOrder:
          shuffleChoices && (data.mode === "mcq" || data.mode === "multi")
            ? shuffleForSeed(choiceLetters(data), `${data.file.path}|${this.optionSeed}|${items.length}`)
            : [],
      });
    }
    const frqNotes = frqCount ? await this.frqCandidates(frqCount) : [];
    for (const note of frqNotes) items.push(frqTestItem(this.app, note));
    if (!items.length) {
      new Notice(variantErrors ? tp("exam-view_0081", variantErrors) : t("exam-view_0082"));
      this.phase = "setup";
      this.sections = [];
      this.render();
      return;
    }
    if (noKey) new Notice(tp("exam-view_0080", noKey), 6000);
    if (variantErrors) new Notice(tp("exam-view_0081", variantErrors), 7000);
    if (frqCount && !frqNotes.length) new Notice(t("exam-view_0003"), 6000);
    this.items = items;
    this.startedAt = Date.now();
    this.sections = buildSections(items, specs, this.startedAt);
    this.sectionIdx = 0;
    this.idx = this.sections.length ? this.sections[0].start : 0;
    this.expanded = new Set();
    this.filter = "all";
    this.deadline = this.sections.length ? this.sections[this.sections.length - 1].endAt : this.startedAt + minutes * 60000;
    this.allowedSeconds = Math.max(1, Math.round((this.deadline - this.startedAt) / 1000));
    this.shownAt = Date.now();
    this.phase = "test";
    this.paused = false;
    this.warnedMarks = new Set();
    this.render();
    await this.persist();
  }

  /* ---- taking the test */

  leave() {
    const it = this.items[this.idx];
    if (it && this.shownAt) it.seconds += (Date.now() - this.shownAt) / 1000;
    this.shownAt = Date.now();
  }

  go(i) {
    const section = this.sections[this.sectionIdx];
    if (i < 0 || i >= this.items.length || i === this.idx) return;
    if (section && (i < section.start || i >= section.end)) return;
    this.leave();
    this.idx = i;
    this.persist();
    this.render();
  }

  paintNav() {
    this.navBtns.forEach(({ btn, i, desc }) => {
      const current = i === this.idx;
      const answered = itemAnswered(this.items[i]);
      const flagged = !!this.items[i].flagged;
      btn.toggleClass("is-current", current);
      btn.toggleClass("is-answered", answered);
      btn.toggleClass("is-flagged", flagged);
      /* The name stays "Question 3" so a repaint can hand focus back; the
         answered and flagged state travels beside it as the description and
         the current question is marked with aria-current. */
      btn.setAttr("aria-label", t("exam-view_0098", { n: i + 1 }));
      btn.setAttr("aria-current", current ? "true" : "false");
      if (desc) {
        const state = [answered ? t("exam-view_0099") : t("exam-view_0100"), flagged ? t("exam-view_0101") : ""]
          .filter(Boolean)
          .join(", ");
        desc.setText(state);
      }
    });
  }

  renderTest(root) {
    const p = this.plugin;
    const it = this.items[this.idx];
    const path = it.file.path;
    root.addClass("qt-exam");
    root.addClass("qt-wide");

    const section = this.sections[this.sectionIdx];
    const bar = root.createDiv({ cls: "qt-bar qt-exam-bar" });
    const kind = it.mode === "frq" ? " · FRQ" : "";
    const metaText = section && this.sections.length > 1
      ? `${t("exam-view_0130", { section: section.name, n: this.idx - section.start + 1, total: section.count })}${kind}`
      : `${t("exam-view_0131", { n: this.idx + 1, total: this.items.length })}${kind}`;
    bar.createDiv({ cls: "qt-meta", text: metaText });
    const timerWrap = bar.createDiv({ cls: "qt-timer-wrap" });
    this.timerEl = timerWrap.createSpan({ cls: "qt-timer" });
    /* The clock is rewritten every 500 ms; announcing it would flood a reader. */
    this.timerEl.setAttr("aria-live", "off");
    const fin = bar.createDiv({ cls: "qt-exam-tools" }).createEl("button", { text: t("exam-view_0043") });
    this.finishBtn = fin;
    fin.addEventListener("click", () => this.tryFinish());

    const hasStim = !!it.sections.stimulus;
    const split = root.createDiv({ cls: `qt-split${hasStim ? "" : " is-single"}` });
    const left = hasStim ? split.createDiv({ cls: "qt-pane qt-pane-left" }) : null;
    const right = split.createDiv({ cls: "qt-pane qt-pane-right" });
    if (left) renderMarkdownInto(this.app, it.sections.stimulus, left.createDiv({ cls: "qt-stimulus" }), path, this);

    const qh = right.createDiv({ cls: "qt-qhead" });
    qh.createSpan({ cls: "qt-qnum", text: String(this.idx + 1) });
    const fb = qh.createEl("button", { cls: "qt-flag" });
    const paintFlag = () => {
      fb.empty();
      setIcon(fb.createSpan({ cls: "qt-flag-ic" }), it.flagged ? "bookmark-check" : "bookmark");
      fb.createSpan({ text: it.flagged ? t("exam-view_0132") : t("practice-tools_0007") });
      fb.toggleClass("is-on", !!it.flagged);
    };
    paintFlag();
    fb.addEventListener("click", () => {
      it.flagged = !it.flagged;
      paintFlag();
      this.paintNav();
      this.persist();
    });

    renderMarkdownInto(this.app, it.sections.question || t("exam-view_0153"), right.createDiv({ cls: "qt-stem" }), path, this);

    const ans = right.createDiv({ cls: "qt-answers" });
    if (it.mode === "mcq" || it.mode === "multi") {
      const byLetter = Object.fromEntries(it.sections.choices.map((c) => [c.letter, c.text]));
      const multi = it.mode === "multi";
      const picked = new Set(parseChoiceSet(it.sel));
      const btns = [];
      const paintChoices = () => {
        for (const { btn, letter } of btns) {
          const on = multi ? picked.has(letter) : it.sel === letter;
          btn.toggleClass("is-selected", on);
          btn.setAttr("aria-pressed", String(on));
        }
      };
      for (const L of choiceOrder(it)) {
        const b = ans.createEl("button", { cls: "qt-choice" });
        b.createSpan({ cls: "qt-letter", text: L });
        if (byLetter[L]) renderMarkdownInto(this.app, byLetter[L], b.createDiv({ cls: "qt-choice-text" }), path, this);
        b.setAttr("aria-pressed", String(multi ? picked.has(L) : it.sel === L));
        if (multi ? picked.has(L) : it.sel === L) b.addClass("is-selected");
        b.addEventListener("click", () => {
          if (multi) {
            if (picked.has(L)) picked.delete(L);
            else picked.add(L);
            it.sel = formatChoiceSet([...picked]);
          } else {
            it.sel = it.sel === L ? "" : L; // tap again to clear
          }
          // The pressed state follows the paint. Setting it once at build time
          // left every later choice reporting the first one as pressed.
          paintChoices();
          this.paintNav();
          this.persist();
        });
        btns.push({ btn: b, letter: L });
      }
      if (multi) ans.createDiv({ cls: "qt-hint", text: t("exam-view_0044") });
    } else if (it.mode === "tf") {
      const btns = [];
      const paintTf = () => {
        for (const { btn, value } of btns) {
          const on = it.sel === value;
          btn.toggleClass("is-selected", on);
          btn.setAttr("aria-pressed", String(on));
        }
      };
      for (const option of trueFalseLabels(it.sections.choices)) {
        const b = ans.createEl("button", { cls: "qt-choice qt-choice-tf" });
        b.createSpan({ cls: "qt-choice-text", text: option.label });
        b.setAttr("aria-pressed", String(it.sel === option.value));
        if (it.sel === option.value) b.addClass("is-selected");
        b.addEventListener("click", () => {
          it.sel = option.value;
          paintTf();
          this.paintNav();
          this.persist();
        });
        btns.push({ btn: b, value: option.value });
      }
    } else if (it.mode === "match") {
      const pairs = it.pairs || [];
      renderMatchPicker({
        container: ans,
        pairs,
        order: it.matchOrder && it.matchOrder.length ? it.matchOrder : pairs.map((_pair, i) => i),
        picks: parsePicks(it.sel),
        renderLeft: (text, el) => renderMarkdownInto(this.app, text, el, path, this),
        hint: t("exam-view_0125"),
        onChange: (index, value) => {
          const width = pairs.length;
          const next = parsePicks(it.sel);
          for (let i = 0; i < width; i++) if (!Number.isInteger(next[i])) next[i] = -1;
          next[index] = value;
          it.sel = JSON.stringify(next.slice(0, width));
          this.paintNav();
          this.persist();
        },
      });
    } else if (it.mode === "frq") {
      const area = ans.createEl("textarea", {
        cls: "qt-frq-answer",
        attr: { placeholder: t("exam-view_0045"), rows: "10", "aria-label": t("exam-view_0046") },
      });
      area.value = it.sel;
      area.addEventListener("input", () => {
        it.sel = area.value;
        this.paintNav();
      });
      area.addEventListener("change", () => this.persist());
      ans.createDiv({ cls: "qt-hint", text: t("exam-view_0047") });
    } else {
      const input = ans.createEl("input", { type: "text", cls: "qt-spr", attr: { placeholder: t("exam-view_0048"), "aria-label": t("exam-view_0049") } });
      input.value = it.sel;
      input.addEventListener("input", () => {
        it.sel = input.value.trim();
        this.paintNav();
      });
      input.addEventListener("change", () => this.persist());
    }

    if (it.mode !== "frq") {
    const confRow = right.createDiv({ cls: "qt-conf" });
    confRow.createDiv({ cls: "qt-label", text: t("exam-view_0050") });
    const confChips = confRow.createDiv({ cls: "qt-chips" });
    const confBtns = [];
    const confLabels = (p.settings.confidenceLabels || [t("analytics_conf_1"), t("analytics_conf_2"), t("analytics_conf_3")]).slice(0, 3).map(confidenceLabelText);
    const paintConf = () => {
      for (const { btn, value } of confBtns) {
        const on = Number(it.conf) === value;
        btn.toggleClass("is-selected", on);
        btn.setAttr("aria-pressed", String(on));
      }
    };
    confLabels.forEach((label, index) => {
      const value = index + 1;
      const btn = confChips.createEl("button", { text: label, cls: "qt-chip" });
      btn.setAttr("aria-pressed", String(Number(it.conf) === value));
      if (Number(it.conf) === value) btn.addClass("is-selected");
      btn.addEventListener("click", () => {
        it.conf = Number(it.conf) === value ? 0 : value;
        paintConf();
        this.persist();
      });
      confBtns.push({ btn, value });
    });
    }

    const nav = right.createDiv({ cls: "qt-tnav" });
    const navStart = section ? section.start : 0;
    const navEnd = section ? section.end : this.items.length;
    this.navBtns = [];
    for (let i = navStart; i < navEnd; i++) {
      const descId = `qt-tnav-desc-${i}`;
      const desc = nav.createDiv({ cls: "qt-sr-only" });
      desc.setAttr("id", descId);
      const b = nav.createEl("button", { text: String(i + 1), cls: "qt-tnav-btn" });
      b.setAttr("aria-describedby", descId);
      b.addEventListener("click", () => this.go(i));
      this.navBtns.push({ btn: b, i, desc });
    }
    this.paintNav();
    const row = right.createDiv({ cls: "qt-row" });
    const prev = row.createEl("button", { text: t("exam-view_0051"), cls: "qt-grow" });
    prev.disabled = this.idx === navStart;
    prev.addEventListener("click", () => this.go(this.idx - 1));
    const last = this.idx === navEnd - 1;
    const moreSections = this.sectionIdx < this.sections.length - 1;
    const nextLabel = last ? (moreSections ? t("exam-view_0134") : t("exam-view_0043")) : t("exam-view_0133");
    const next = row.createEl("button", { text: nextLabel, cls: `qt-grow ${last && !moreSections ? "mod-cta" : ""}` });
    next.addEventListener("click", () => {
      if (!last) return this.go(this.idx + 1);
      if (moreSections) return this.advanceSection(true);
      this.tryFinish();
    });
    // Starting the next module redraws the whole test; put the keyboard on the
    // rebuilt question navigation instead of dropping it to the page body.
    this.claimFocus("advance", next);
  }

  async tryFinish() {
    const blank = this.items.filter((it) => !itemAnswered(it)).length;
    if (blank) {
      const ok = await this.plugin.askConfirm(
        t("exam-view_0135"),
        tp("exam-view_0136", blank),
        t("exam-view_0152")
      );
      if (!ok) return;
    } else {
      /* Nothing is blank, but a submit cannot be undone: ask once with the real
         count, and let Keep going put the reader back on the test untouched. */
      const ok = await this.plugin.askConfirm(t("exam-view_0137"), t("exam-view_0138", { count: this.items.length }), t("practice-view_0101"), t("exam-view_0139"));
      if (!ok) {
        if (this.finishBtn && typeof this.finishBtn.focus === "function") this.finishBtn.focus();
        return;
      }
    }
    await this.finish(false);
  }

  async finish(timeUp) {
    if (this.phase !== "test") return;
    const p = this.plugin;
    this.leave();
    this.phase = "saving";
    this.render();
    const now = new Date();
    const confLabels = (p.settings.confidenceLabels || [t("analytics_conf_1"), t("analytics_conf_2"), t("analytics_conf_3")]).slice(0, 3);
    const confidenceLevels = confLabels.map((label, index) => ({ value: index + 1, label, total: 0, correct: 0 }));
    let rated = 0;
    let correct = 0;
    let answered = 0;
    let frqAnswered = 0;
    for (const it of this.items) {
      it.answered = itemAnswered(it);
      it.conf = Math.max(0, Math.min(3, Number(it.conf) || 0));
      if (it.mode === "frq") {
        it.answerCheck = null;
        it.correct = null;
        if (it.answered) frqAnswered++;
        continue;
      }
      it.answerCheck = it.answered
        ? it.mode === "match"
          ? gradeMatching(it.pairs, it.sel)
          : gradeAnswerDetailed({ ...it.fm, answer: it.key, question_type: it.mode }, it.sel)
        : null;
      it.correct = it.answerCheck ? it.answerCheck.correct : null;
      if (!it.answered) continue;
      answered++;
      if (it.correct) correct++;
      const level = confidenceLevels[it.conf - 1];
      if (level) {
        level.total++;
        if (it.correct) level.correct++;
        rated++;
      }
      try {
        await this.plugin.recordAttempt(it.file, {
          correct: !!it.correct,
          chosen: it.sel,
          conf: it.conf,
          seconds: Math.round(it.seconds),
          now,
          variant: it.variant && it.variant.ok ? variantValuesText(it.variant.values) : "",
          variantSeed: it.variant && it.variant.ok ? it.variant.seed : undefined,
        });
      } catch (e) {
        new Notice(t("exam-view_0083", { name: it.file.basename }));
      }
    }
    const objective = this.items.filter((it) => it.mode !== "frq");
    const written = this.items.filter((it) => it.mode === "frq");
    const sections = this.sections.map((section) => {
      const slice = this.items.slice(section.start, section.end);
      const objectiveSlice = slice.filter((it) => it.mode !== "frq");
      return {
        name: section.name,
        total: objectiveSlice.length,
        answered: objectiveSlice.filter((it) => it.answered).length,
        correct: objectiveSlice.filter((it) => it.answered && it.correct).length,
        frq: slice.length - objectiveSlice.length,
        seconds: Math.round(slice.reduce((sum, it) => sum + (Number(it.seconds) || 0), 0)),
      };
    });
    const usedSeconds = Math.min(this.allowedSeconds, Math.round((Date.now() - this.startedAt) / 1000));
    const passScore = normalizePassScore(this.passScore);
    this.result = {
      correct,
      answered,
      total: objective.length,
      passScore,
      passed: passScore && objective.length ? correct / objective.length >= passScore / 100 : null,
      frqTotal: written.length,
      frqAnswered,
      usedSeconds,
      allowed: this.allowedSeconds,
      timeUp: !!timeUp,
      sections,
      avgSeconds: answered + frqAnswered ? Math.round(usedSeconds / (answered + frqAnswered)) : 0,
      confidence: { levels: confidenceLevels, rated, answered },
    };
    this.phase = "review";
    await this.persist(); // clears the saved test
    this.render();
  }

  /* ---- review */

  async makeFlashcards(button, missed) {
    if (this.busy) return;
    this.busy = true;
    if (button) {
      button.disabled = true;
      button.setText(t("exam-view_0004"));
    }
    try {
      const deck = str(this.result && this.result.course) || t("exam-view_0140");
      const made = await this.plugin.createCardsFromMissed(missed, { deck });
      new Notice(made ? tp("exam-view_0084", made, { deck }) : t("exam-view_0085"), 8000);
      if (button) {
        if (made) button.setText(tp("exam-view_0086", made));
        else {
          button.disabled = false;
          button.setText(t("exam-view_0005"));
        }
      }
    } catch (e) {
      if (button) {
        button.disabled = false;
        button.setText(t("exam-view_0006"));
      }
      new Notice(t("exam-view_0087", { detail: e && e.message ? e.message : e }), 8000);
    } finally {
      this.busy = false;
    }
  }

  renderReview(root) {
    const p = this.plugin;
    const r = this.result;
    root.createEl("h2", { text: r.timeUp ? t("exam-view_0141") : t("exam-view_0142") });
    const pct = r.total ? r.correct / r.total : 0;
    const passScore = normalizePassScore(r.passScore);
    const passed = passScore ? !r.total || !!r.passed : !r.total || pct >= 0.7;
    const card = root.createDiv({ cls: `qt-banner ${passed ? "is-correct" : "is-wrong"}` });
    const bannerBits = [
      r.total ? t("exam-view_0143", { correct: r.correct, total: r.total, pct: fmtPct(pct) }) : t("exam-view_0144"),
      r.frqTotal ? tp("exam-view_0145", r.frqTotal) : "",
    ].filter(Boolean);
    card.createDiv({ cls: "qt-banner-title", text: bannerBits.join(" · ") });
    const passText = passScore
      ? t("exam-view_0146", { score: passScore, result: r.total ? (r.passed ? t("exam-view_0147") : t("exam-view_0148")) : t("exam-view_0144") })
      : "";
    card.createDiv({
      cls: "qt-banner-sub",
      text: [`${t("exam-view_0149", { count: r.answered })}${r.frqTotal ? ` ${t("exam-view_0150", { count: r.frqAnswered })}` : ""}`, t("exam-view_0151", { used: fmtClock(r.usedSeconds), allowed: fmtClock(r.allowed) }), passText]
        .filter(Boolean)
        .join(" · "),
    });

    if (r.confidence && r.confidence.rated) {
      root.createDiv({ cls: "qt-label", text: t("exam-view_0052") });
      const confChips = root.createDiv({ cls: "qt-chips" });
      for (const level of r.confidence.levels) {
        if (!level.total) continue;
        confChips.createSpan({
          cls: "qt-chip",
          text: t("exam-view_0088", { label: confidenceLabelText(level.label), correct: level.correct, total: level.total }),
        });
      }
      root.createDiv({
        cls: "qt-hint",
        text: t("exam-view_0089", {
          rated: r.confidence.rated,
          answered: r.answered,
          avg: fmtClock(r.avgSeconds),
        }),
      });
    }

    if (r.sections && r.sections.length > 1) {
      root.createDiv({ cls: "qt-label", text: t("exam-view_0053") });
      const sectionChips = root.createDiv({ cls: "qt-chips" });
      for (const section of r.sections) {
        sectionChips.createSpan({
          cls: "qt-chip",
          text: t("exam-view_0090", {
            name: section.name,
            correct: section.correct,
            total: section.total,
            frq: section.frq ? t("exam-view_0091", { n: section.frq }) : "",
            time: fmtClock(section.seconds),
          }),
        });
      }
    }

    // by skill
    const bySkill = new Map();
    for (const it of this.items) {
      const k = str(it.fm.skill).trim();
      if (!k) continue;
      const e = bySkill.get(k) || { right: 0, n: 0 };
      e.n++;
      if (it.correct) e.right++;
      bySkill.set(k, e);
    }
    if (bySkill.size > 1) {
      root.createDiv({ cls: "qt-label", text: t("exam-view_0054") });
      const chips = root.createDiv({ cls: "qt-chips" });
      for (const [k, e] of [...bySkill.entries()].sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n)) {
        chips.createSpan({ cls: "qt-chip", text: t("exam-view_0092", { k, right: e.right, n: e.n }) });
      }
    }

    const acts = root.createDiv({ cls: "qt-row" });
    const again = acts.createEl("button", { text: t("exam-view_0055"), cls: "qt-grow" });
    again.addEventListener("click", () => {
      this.phase = "setup";
      this.render();
    });
    const back = acts.createEl("button", { text: t("exam-view_0056"), cls: "qt-grow" });
    back.addEventListener("click", () => p.activateView());
    // Close the loop: a miss becomes tomorrow's flashcard in one press.
    const missed = this.items.filter((it) => it.mode !== "frq" && it.answered && !it.correct);
    if (missed.length && typeof p.createCardsFromMissed === "function") {
      const cards = acts.createEl("button", {
        text: tp("exam-view_0093", missed.length),
        cls: "qt-grow",
      });
      cards.addEventListener("click", () => this.makeFlashcards(cards, missed));
    }

    const fl = root.createDiv({ cls: "qt-chips" });
    const filters = [
      ["all", t("exam-view_0120")],
      ["missed", t("exam-view_0121")],
      ["flagged", t("exam-view_0122")],
      ["blank", t("exam-view_0123")],
    ];
    for (const [id, label] of filters) {
      const c = fl.createEl("button", { text: label, cls: "qt-chip" });
      if (this.filter === id) c.addClass("is-selected");
      c.addEventListener("click", () => {
        this.filter = id;
        this.render();
      });
    }
    const keep = (it) =>
      this.filter === "all" ||
      (this.filter === "missed" && it.mode !== "frq" && it.answered && !it.correct) ||
      (this.filter === "flagged" && it.flagged) ||
      (this.filter === "blank" && !it.answered);
    this.items.forEach((it, i) => {
      if (!keep(it)) return;
      const box = root.createDiv({ cls: "qt-ins-group" });
      const head = box.createDiv({ cls: "qt-trow" });
      const isFrq = it.mode === "frq";
      const mark = isFrq ? "✎" : !it.answered ? "-" : it.correct ? "✓" : "✗";
      head.createSpan({ cls: `qt-tmark ${!it.answered ? "is-blank" : it.correct ? "is-right" : "is-wrong"}`, text: mark });
      const info = head.createDiv({ cls: "qt-ins-main" });
      info.createDiv({
        cls: "qt-ins-name",
        text: t("exam-view_0094", {
          n: i + 1,
          name: isFrq ? t("exam-view_0095", { title: it.note.title }) : it.fm.skill || it.file.basename,
        }),
      });
      const bits = isFrq
        ? [
            it.answered ? t("exam-view_0104") : t("exam-view_0105"),
            tp("exam-view_0106", it.note.maxPoints),
            fmtClock(Math.round(it.seconds)),
            it.flagged ? t("exam-view_0107") : "",
          ].filter(Boolean)
        : [
            it.answered
              ? it.mode === "match" && it.answerCheck
                ? t("exam-view_0108", { right: it.answerCheck.right, total: it.answerCheck.total })
                : t("exam-view_0109", { sel: it.sel })
              : t("exam-view_0110"),
            it.key ? t("exam-view_0111", { key: it.key }) : "",
            fmtClock(Math.round(it.seconds)),
            it.answered && it.conf
              ? t("exam-view_0112", { label: confidenceLabelText(p.settings.confidenceLabels[it.conf - 1]) || it.conf })
              : "",
            it.flagged ? t("exam-view_0107") : "",
          ].filter(Boolean);
      info.createDiv({ cls: "qt-hint", text: bits.join(" · ") });
      const tg = head.createEl("button", { text: this.expanded.has(i) ? t("exam-view_0113") : t("exam-view_0114") });
      tg.addEventListener("click", () => {
        if (this.expanded.has(i)) this.expanded.delete(i);
        else this.expanded.add(i);
        this.render(`detail:${i}`);
      });
      // The label flips between Review and Hide, so the focus fingerprint cannot
      // find this control again; the expanded row claims it by key.
      this.claimFocus(`detail:${i}`, tg);
      if (this.expanded.has(i)) this.renderDetail(box, it);
    });
  }

  renderDetail(box, it) {
    const p = this.plugin;
    const path = it.file.path;
    const d = box.createDiv({ cls: "qt-detail" });
    if (it.sections.stimulus) renderMarkdownInto(this.app, it.sections.stimulus, d.createDiv({ cls: "qt-stimulus" }), path, this);
    renderMarkdownInto(this.app, it.sections.question || "", d.createDiv({ cls: "qt-stem" }), path, this);
    if (it.mode === "frq") {
      d.createDiv({ cls: "qt-label", text: t("exam-view_0057") });
      if (it.sel) d.createDiv({ cls: "qt-frq-answer-static", text: it.sel });
      else d.createDiv({ cls: "qt-hint", text: t("exam-view_0058") });
      d.createDiv({ cls: "qt-label", text: t("exam-view_0059") });
      const rubric = d.createDiv({ cls: "qt-frq-rubric" });
      for (const criterion of it.note.rubric || []) {
        const row = rubric.createDiv({ cls: "qt-frq-criterion" });
        const text = row.createDiv({ cls: "qt-frq-criterion-text" });
        text.createEl("strong", { text: criterion.label });
        text.createDiv({ cls: "qt-hint", text: criterion.description || t("exam-view_0115") });
        row.createSpan({ cls: "qt-frq-max", text: `/ ${criterion.points}` });
      }
      const row = d.createDiv({ cls: "qt-row" });
      row.createEl("button", { text: t("exam-view_0060"), cls: "mod-cta qt-grow" }).addEventListener("click", () => {
        p.openFrqGrader({ path: it.note.path, answer: it.sel });
      });
      row.createEl("button", { text: t("exam-view_0061"), cls: "qt-grow" }).addEventListener("click", () => {
        const file = this.app.vault.getAbstractFileByPath(it.note.path);
        if (file) this.app.workspace.getLeaf("tab").openFile(file);
      });
      return;
    }
    const rc = d.createDiv({ cls: "qt-answers" });
    const keySet = new Set(parseChoiceSet(it.key));
    const mineSet = new Set(parseChoiceSet(it.sel));
    const tfKey = it.mode === "tf" ? normalizeTrueFalse(it.key, it.sections.choices) : "";
    const tfMine = it.mode === "tf" ? normalizeTrueFalse(it.sel, it.sections.choices) : "";
    const choicesByLetter = new Map(it.sections.choices.map((c) => [c.letter, c]));
    const shownChoices = choiceOrder(it).map((letter) => choicesByLetter.get(letter)).filter(Boolean);
    for (const c of shownChoices) {
      let isKey = false;
      let isMine = false;
      if (it.mode === "tf") {
        const word = normalizeTrueFalse(c.text, it.sections.choices);
        isKey = !!word && word === tfKey;
        isMine = !!word && word === tfMine;
      } else if (it.mode === "mcq" || it.mode === "multi") {
        isKey = keySet.has(c.letter);
        isMine = mineSet.has(c.letter);
      }
      const row = rc.createDiv({ cls: "qt-choice qt-choice-static" });
      if (isKey) row.addClass("is-key");
      if (isMine && !isKey) row.addClass("is-miss");
      if (isMine) row.addClass("is-mine");
      row.createSpan({ cls: "qt-letter", text: c.letter });
      renderMarkdownInto(this.app, c.text, row.createDiv({ cls: "qt-choice-text" }), path, this);
    }
    if (it.mode === "match" && it.answerCheck) {
      const list = d.createDiv({ cls: "qt-match-review" });
      for (const row of it.answerCheck.rows) {
        const line = list.createDiv({ cls: `qt-match-review-row ${row.correct ? "is-right" : "is-wrong"}` });
        renderMarkdownInto(this.app, row.left, line.createDiv({ cls: "qt-match-left" }), path, this);
        line.createDiv({ cls: "qt-match-review-answer", text: t("exam-view_0116", { right: row.right }) });
        if (!row.correct) {
          line.createDiv({
            cls: "qt-match-review-mine",
            text: t("exam-view_0117", { pick: row.picked || t("exam-view_0096") }),
          });
        }
      }
    }
    if (it.mode === "multi") {
      const keyText = formatChoiceSet(parseChoiceSet(it.key)) || it.key;
      const mineText = formatChoiceSet(parseChoiceSet(it.sel)) || it.sel || t("exam-view_0096");
      d.createDiv({ cls: "qt-hint", text: t("exam-view_0062", { keyText, mineText }) });
    }
    if (it.mode === "spr") {
      d.createDiv({
        cls: "qt-hint",
        text: t("exam-view_0118", { mine: it.sel || t("exam-view_0096"), right: it.key }),
      });
      if (it.variant && it.variant.ok && Object.keys(it.variant.values || {}).length) {
        d.createDiv({
          cls: "qt-hint qt-variant",
          text: t("exam-view_0119", { variant: variantSummary(it.variant.values) }),
        });
      }
      if (it.answerCheck && it.answerCheck.interpreted) {
        d.createDiv({ cls: "qt-hint qt-numeric-check", text: it.answerCheck.interpreted });
        if (it.answerCheck.reason) d.createDiv({ cls: "qt-hint qt-numeric-check", text: it.answerCheck.reason });
      }
    }
    const rat = extractRationale(it.sections.answer);
    d.createDiv({ cls: "qt-label", text: t("exam-view_0063") });
    if (rat) renderMarkdownInto(this.app, rat, d.createDiv({ cls: "qt-explanation is-open" }), path, this);
    else d.createDiv({ cls: "qt-hint", text: t("exam-view_0064") });

    if (it.answered && !it.correct) {
      d.createDiv({ cls: "qt-label", text: t("exam-view_0065") });
      const chips = d.createDiv({ cls: "qt-chips" });
      const cb = [];
      const missTypes = errorTypesForQuestion(it.fm, p.settings.errorTypes);
      if (it.errorType && !missTypes.includes(it.errorType)) missTypes.push(it.errorType);
      for (const t of missTypes) {
        const c = chips.createEl("button", { text: t, cls: "qt-chip" });
        if (it.errorType === t) c.addClass("is-selected");
        c.addEventListener("click", async () => {
          it.errorType = it.errorType === t ? "" : t;
          cb.forEach((x) => x.toggleClass("is-selected", x === c && !!it.errorType));
          await p.setErrorType(it.file, it.errorType);
        });
        cb.push(c);
      }
    }
    const row = d.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("exam-view_0066"), cls: "qt-grow" }).addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(it.file));
  }
}

module.exports = {
  VIEW_TYPE_TEST,
  TestView,
};
