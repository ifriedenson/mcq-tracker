"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { renderMarkdownInto } = require("./view-helpers");
const {
  clearSimpleNoteQuizMarks,
  selectSimpleNoteQuizQuestions,
  simpleNoteQuizCounts,
} = require("./simple-note-quiz");
const { str } = require("./util");
const { t, tp } = require("./strings");

const MODE_LABELS = { all: "simple-note-quiz-modal_0021", unmarked: "simple-note-quiz-modal_0022", unknown: "simple-note-quiz-modal_0023" };

/** A small, note-local quiz. Marks are saved only when the answer summary is accepted. */
class SimpleNoteQuizModal extends QtModal {
  constructor(app, plugin, file, parsed, options) {
    super(app);
    this.app = app;
    this.plugin = plugin;
    this.file = file;
    this.parsed = parsed;
    this.options = options || parsed.options || {};
    this.phase = "setup";
    this.mode = "all";
    this.queue = [];
    this.index = 0;
    this.results = [];
    this.busy = false;
    this.error = "";
    this.startedAt = 0;
  }

  onOpen() {
    if (this.modalEl && typeof this.modalEl.addClass === "function") this.modalEl.addClass("qt-simple-note-quiz-modal");
    this.draw();
  }

  draw() {
    if (!this.contentEl) return;
    const el = this.contentEl;
    el.empty();
    if (this.phase === "question" || this.phase === "answer") this.drawCard(el);
    else if (this.phase === "summary") this.drawSummary(el);
    else this.drawSetup(el);
  }

  drawSetup(el) {
    const counts = simpleNoteQuizCounts(this.parsed.questions);
    el.createEl("h3", { text: t("simple-note-quiz-modal_0001") });
    el.createDiv({
      cls: "qt-hint",
      text: t("simple-note-quiz-modal_0002"),
    });
    el.createDiv({
      cls: "qt-simple-note-quiz-count",
      text: tp("simple-note-quiz-modal_0016", counts.total, { known: counts.known, unknown: counts.unknown, unmarked: counts.unmarked }),
    });
    if (this.error) el.createDiv({ cls: "qt-error", text: this.error });

    if (!counts.total) {
      el.createDiv({ cls: "qt-hint", text: t("simple-note-quiz-modal_0003") });
      this.addCloseButton(el);
    } else {
      const row = el.createDiv({ cls: "qt-row qt-simple-note-quiz-actions" });
      this.addStartButton(row, "all", t("simple-note-quiz-modal_0017", { count: counts.total }), counts.total);
      this.addStartButton(row, "unmarked", t("simple-note-quiz-modal_0018", { count: counts.unmarked }), counts.unmarked);
      this.addStartButton(row, "unknown", t("simple-note-quiz-modal_0019", { count: counts.unknown }), counts.unknown);
      if (counts.known || counts.unknown) {
        row.createEl("button", { text: t("simple-note-quiz-modal_0004"), cls: "qt-link" }).addEventListener("click", () => this.clearMarks());
      }
      this.addCloseButton(el);
    }

    if (this.parsed.issues && this.parsed.issues.length) {
      const issues = el.createDiv({ cls: "qt-simple-note-quiz-issues" });
      for (const issue of this.parsed.issues.slice(0, 6)) issues.createDiv({ cls: "qt-hint", text: issue });
      if (this.parsed.issues.length > 6) {
        const more = this.parsed.issues.length - 6;
        issues.createDiv({ cls: "qt-hint", text: t("simple-note-quiz-modal_0020", { count: more }) });
      }
    }
  }

  addStartButton(el, mode, label, count) {
    const button = el.createEl("button", { text: label, cls: "qt-simple-note-quiz-start" });
    button.disabled = !count;
    button.addEventListener("click", () => this.start(mode));
  }

  addCloseButton(el) {
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("simple-note-quiz-modal_0005") }).addEventListener("click", () => this.close());
  }

  start(mode) {
    this.error = "";
    this.mode = mode;
    this.queue = selectSimpleNoteQuizQuestions(this.parsed.questions, mode, {
      shuffle: this.options.shuffle,
      random: this.options.random,
    });
    this.index = 0;
    this.results = [];
    this.startedAt = Date.now();
    this.phase = this.queue.length ? "question" : "setup";
    this.draw();
  }

  drawCard(el) {
    const item = this.queue[this.index];
    if (!item) {
      this.phase = "setup";
      this.draw();
      return;
    }
    const answer = this.phase === "answer";
    el.createEl("h3", { text: t("simple-note-quiz-modal_0006") });
    el.createDiv({
      cls: "qt-hint",
      text: t("simple-note-quiz-modal_0024", { mode: t(MODE_LABELS[this.mode] || MODE_LABELS.all), pos: this.index + 1, total: this.queue.length }), // i18n-allow-dynamic: key is always one of the MODE_LABELS literals above
    });
    el.createDiv({ cls: "qt-simple-note-quiz-progress", text: item.mark ? t("simple-note-quiz-modal_0025", { mark: item.mark }) : t("simple-note-quiz-modal_0026") });

    const question = el.createDiv({ cls: "qt-simple-note-quiz-question" });
    renderMarkdownInto(this.app, item.question, question, this.file.path, this);

    if (!answer) {
      const row = el.createDiv({ cls: "qt-row" });
      row.createEl("button", { text: t("simple-note-quiz-modal_0007"), cls: "mod-cta" }).addEventListener("click", () => {
        this.phase = "answer";
        this.draw();
      });
      row.createEl("button", { text: t("simple-note-quiz-modal_0008") }).addEventListener("click", () => {
        this.phase = "setup";
        this.draw();
      });
      return;
    }

    const answerEl = el.createDiv({ cls: "qt-simple-note-quiz-answer" });
    renderMarkdownInto(this.app, item.answer, answerEl, this.file.path, this);
    const row = el.createDiv({ cls: "qt-row qt-simple-note-quiz-actions" });
    row.createEl("button", { text: t("simple-note-quiz-modal_0009"), cls: "mod-cta" }).addEventListener("click", () => this.record("known"));
    row.createEl("button", { text: t("simple-note-quiz-modal_0010") }).addEventListener("click", () => this.record("unknown"));
    row.createEl("button", { text: t("simple-note-quiz-modal_0011"), cls: "qt-link" }).addEventListener("click", () => {
      this.phase = "setup";
      this.draw();
    });
  }

  record(status) {
    const item = this.queue[this.index];
    if (!item) return;
    this.results.push({ lineIndex: item.lineIndex, status });
    this.index++;
    this.phase = this.index >= this.queue.length ? "summary" : "question";
    this.draw();
  }

  drawSummary(el) {
    const known = this.results.filter((result) => result.status === "known").length;
    const unknown = this.results.length - known;
    el.createEl("h3", { text: t("simple-note-quiz-modal_0012") });
    el.createDiv({
      cls: "qt-simple-note-quiz-score",
      text: t("simple-note-quiz-modal_0027", { known, total: this.results.length, suffix: unknown ? t("simple-note-quiz-modal_0028", { unknown }) : "" }),
    });
    el.createDiv({
      cls: "qt-hint",
      text: t("simple-note-quiz-modal_0013"),
    });
    if (this.error) el.createDiv({ cls: "qt-error", text: this.error });
    const row = el.createDiv({ cls: "qt-row qt-simple-note-quiz-actions" });
    const save = row.createEl("button", { text: this.busy ? t("simple-note-quiz-modal_0031") : t("simple-note-quiz-modal_0032"), cls: "mod-cta" });
    save.disabled = this.busy;
    save.addEventListener("click", () => this.saveMarks());
    row.createEl("button", { text: t("simple-note-quiz-modal_0014") }).addEventListener("click", () => {
      this.phase = "setup";
      this.results = [];
      this.draw();
    });
    row.createEl("button", { text: t("simple-note-quiz-modal_0015"), cls: "qt-link" }).addEventListener("click", () => this.close());
  }

  async saveMarks() {
    if (this.busy || !this.results.length) return;
    this.busy = true;
    this.error = "";
    this.draw();
    try {
      const result = await this.plugin.saveSimpleNoteQuizMarks(this.file, this.results);
      const savedChanged = result.changed || 0;
      new Notice(tp("simple-note-quiz-modal_0029", savedChanged), 5000);
      this.close();
    } catch (e) {
      this.busy = false;
      this.error = str(e && e.message ? e.message : e) || t("simple-note-quiz-modal_0033");
      this.draw();
    }
  }

  async clearMarks() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    try {
      const result = await this.plugin.clearSimpleNoteQuizMarks(this.file);
      this.parsed = await this.plugin.loadSimpleNoteQuiz(this.file);
      this.busy = false;
      this.draw();
      const clearedChanged = result.changed || 0;
      new Notice(tp("simple-note-quiz-modal_0030", clearedChanged), 5000);
    } catch (e) {
      this.busy = false;
      this.error = str(e && e.message ? e.message : e) || t("simple-note-quiz-modal_0034");
      this.draw();
    }
  }

  onClose() {
    if (this.contentEl) this.contentEl.empty();
  }
}

module.exports = {
  MODE_LABELS,
  SimpleNoteQuizModal,
};
