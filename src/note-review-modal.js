"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { renderMarkdownInto } = require("./view-helpers");
const { str } = require("./util");
const { t, tp } = require("./strings");

/** Review one whole note at a time, with the same four ratings as cards. */
class NoteReviewModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.app = app;
    this.plugin = plugin;
    this.options = options || {};
    this.mode = this.options.mode === "spaced" ? "spaced" : "standard";
    this.queue = [];
    this.index = 0;
    this.started = Date.now();
  }

  async onOpen() {
    await this.load();
  }

  async load() {
    if (this.mode === "spaced") {
      const queue = this.plugin.getSpacedQueue({
        limit: this.plugin.settings.noteReview.limit,
        files: this.options.files,
        includeUnonboarded: this.options.includeUnonboarded === true,
      });
      this.queue = queue.items;
      this.counts = queue.counts;
    } else {
      const queue = this.plugin.getNoteQueue({ limit: this.plugin.settings.noteReview.limit });
      this.queue = queue.items;
      this.counts = queue.counts;
    }
    if (this.options.file) {
      this.queue = this.queue.filter((item) => item.path === this.options.file.path);
      if (!this.queue.length) new Notice(t("note-review-modal_0001"));
    }
    this.index = 0;
    await this.render();
  }

  async render() {
    const el = this.contentEl;
    el.empty();
    const isSpaced = this.mode === "spaced";
    el.createEl("h3", { text: isSpaced ? "Spaced Everything" : "Whole-note review" });
    if (isSpaced) {
      el.createDiv({
        cls: "qt-hint",
        text: `${this.counts && this.counts.due ? this.counts.due : this.queue.length} note${(this.counts && this.counts.due ? this.counts.due : this.queue.length) === 1 ? "" : "s"} due · rate how the review went.`,
      });
    } else {
      el.createDiv({
        cls: "qt-hint",
        text: `${this.counts.due} note${this.counts.due === 1 ? "" : "s"} due or new · ${this.counts.new} new`,
      });
    }
    if (this.index >= this.queue.length) {
      el.createDiv({ cls: "qt-hint", text: this.queue.length ? "Review complete." : (isSpaced ? "No notes are due in the Spaced Everything queue." : "No notes are due in the configured sets.") });
      return;
    }

    const item = this.queue[this.index];
    this.started = Date.now();
    const head = el.createDiv({ cls: "qt-note-review-head" });
    head.createEl("h4", { text: item.title });
    if (isSpaced) {
      head.createDiv({
        cls: "qt-hint",
        text: item.onboarded
          ? t("note-review-modal_0002", { due: item.dueDate, interval: item.interval, ease: Number(item.easeFactor).toFixed(2), pos: this.index + 1, total: this.queue.length })
          : t("note-review-modal_0002_new", { interval: item.interval, ease: Number(item.easeFactor).toFixed(2), pos: this.index + 1, total: this.queue.length }),
      });
    } else {
      const priorityLabel = {
        high: t("note-review-modal_priority_high"),
        normal: t("note-review-modal_priority_normal"),
        low: t("note-review-modal_priority_low"),
      };
      const stateLabel = (it) => (it.isNew ? t("note-review-modal_state_new") : t("note-review-modal_state_due", { due: it.dueDate }));
      const priorityDisplay = (value) =>
        t("note-review-modal_priority_option", { priority: priorityLabel[value] || value });
      head.createDiv({
        cls: "qt-hint",
        text: t("note-review-modal_0007", {
          set: item.set,
          priority: priorityDisplay(item.priority),
          state: stateLabel(item),
          pos: this.index + 1,
          total: this.queue.length,
        }),
      });
      const grow = head.createEl("select", { cls: "qt-select" });
      grow.setAttribute("aria-label", t("note-review-modal_0008"));
      for (const value of ["high", "normal", "low"]) grow.createEl("option", { value, text: priorityDisplay(value) });
      grow.value = item.priority;
      grow.addEventListener("change", async () => {
        await this.plugin.setNotePriority(item.file, grow.value);
        new Notice(t("note-review-modal_0009", { priority: priorityLabel[grow.value] || grow.value }));
      });
    }

    const body = el.createDiv({ cls: "qt-note-review-body" });
    try {
      const text = await this.app.vault.cachedRead(item.file);
      renderMarkdownInto(this.app, text, body, item.path, this);
    } catch (e) {
      body.createDiv({ cls: "qt-error", text: t("note-review-modal_0004") });
    }

    const actions = el.createDiv({ cls: "qt-row qt-note-review-actions" });
    const ratings = isSpaced
      ? [["fruitful", "Fruitful"], ["unfruitful", "Unfruitful"], ["ignore", "Ignore"]]
      : [["again", "Again"], ["hard", "Hard"], ["good", "Good"], ["easy", "Easy"]];
    for (const [grade, label] of ratings) {
      actions.createEl("button", { text: label }).addEventListener("click", () => this.rate(grade));
    }
    el.createEl("button", { text: t("note-review-modal_0005"), cls: "qt-link" }).addEventListener("click", () => {
      this.app.workspace.getLeaf("tab").openFile(item.file);
    });
  }

  async rate(grade) {
    const item = this.queue[this.index];
    if (!item) return;
    const seconds = Math.max(1, Math.round((Date.now() - this.started) / 1000));
    try {
      if (this.mode === "spaced") await this.plugin.recordSpacedReview(item.file, grade, seconds);
      else await this.plugin.recordNoteReview(item.file, grade, seconds);
      this.index++;
      await this.render();
    } catch (e) {
      new Notice(`Could not record this note review: ${str(e && e.message ? e.message : e)}`);
    }
  }

  onClose() {
    if (this.contentEl) this.contentEl.empty();
  }
}

module.exports = { NoteReviewModal };
