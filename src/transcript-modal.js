"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const { t, tp } = require("./strings");

/**
 * Preview before writing: detects a transcript note, generates cards or
 * questions with the configured AI (or extracts cards from headings locally),
 * then writes only what the learner confirms.
 */
class TranscriptPracticeModal extends QtModal {
  constructor(app, plugin, options, onDone) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.onDone = onDone || (() => {});
    this.path = str(this.options.path).trim();
    this.force = this.options.force === true;
    this.lectureId = str(this.options.lectureId).trim();
    this.lecturePath = str(this.options.lecturePath).trim();
    this.difficulty = "mixed";
    this.info = null;
    this.error = "";
    this.generated = null;
    this.busy = false;
    this.mode = "cards";
    this.count = 8;
    this.deck = "";
    this.folder = "";
  }

  async onOpen() {
    this.modalEl.addClass("qt-transcript-modal");
    await this.load();
  }

  async load() {
    try {
      this.info = await this.plugin.inspectTranscript(this.path);
      this.deck = str(this.info.course).trim() || str(this.info.title).trim() || this.plugin.settings.cards.defaultDeck || "Lecture";
      this.folder = str(this.plugin.settings.questionFolder).trim() || "Questions";
      this.mode = this.plugin.settings.ai.enabled ? "cards" : "local";
      this.count = this.mode === "questions" ? 5 : 8;
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("transcript-modal_0036");
    }
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: this.force ? t("transcript-modal_0037") : t("transcript-modal_0038") });
    if (this.error) {
      el.createEl("p", { cls: "qt-error", text: this.error });
      if (!this.info) {
        el.createEl("button", { text: t("transcript-modal_0001") }).addEventListener("click", () => this.close());
        return;
      }
    }
    if (!this.info) {
      el.createEl("p", { cls: "qt-hint", text: t("transcript-modal_0002") });
      return;
    }
    if (!this.info.isTranscript && !this.force) {
      el.createEl("p", {
        cls: "qt-hint",
        text: t("transcript-modal_0003"),
      });
    }
    const meta = el.createDiv({ cls: "qt-transcript-meta" });
    meta.createDiv({ cls: "qt-transcript-title", text: this.info.title });
    meta.createDiv({
      cls: "qt-hint",
      text: [this.info.course, t("transcript-modal_0052", { chars: this.info.chars.toLocaleString() })].filter(Boolean).join(" · "),
    });

    if (this.generated && this.generated.items.length) return this.renderPreview(el);
    if (this.busy) {
      el.createEl("p", { cls: "qt-hint", text: t("transcript-modal_0004") });
      return;
    }

    const ai = !!this.plugin.settings.ai.enabled;
    const canQuestions = ai && !this.plugin.moduleOff("mcq");
    const canCards = !this.plugin.moduleOff("cards");
    const modeWrap = el.createDiv({ cls: "qt-field" });
    modeWrap.createEl("label", { text: t("transcript-modal_0005") });
    const mode = modeWrap.createEl("select", { cls: "qt-select" });
    mode.setAttribute("aria-label", t("transcript-modal_0033"));
    mode.createEl("option", { value: "cards", text: ai ? t("transcript-modal_0039") : t("transcript-modal_0006") });
    mode.createEl("option", {
      value: "questions",
      text: canQuestions ? t("transcript-modal_0040") : t("transcript-modal_0041"),
    });
    mode.createEl("option", { value: "local", text: t("transcript-modal_0006") });
    mode.value = this.mode;
    mode.addEventListener("change", () => {
      this.mode = mode.value;
      if (this.mode === "questions") this.count = 5;
      this.render();
    });

    const countWrap = el.createDiv({ cls: "qt-field" });
    countWrap.createEl("label", { text: t("transcript-modal_0007") });
    const count = countWrap.createEl("select", { cls: "qt-select" });
    count.setAttribute("aria-label", t("transcript-modal_0034"));
    for (const n of [5, 8, 10, 12, 15, 20]) count.createEl("option", { value: String(n), text: t("transcript-modal_0008", { n }) });
    count.value = String(this.count);
    count.addEventListener("change", () => (this.count = Number(count.value)));

    if (this.mode === "questions") {
      const diffWrap = el.createDiv({ cls: "qt-field" });
      diffWrap.createEl("label", { text: t("transcript-modal_0009") });
      const diff = diffWrap.createEl("select", { cls: "qt-select" });
      diff.setAttribute("aria-label", t("transcript-modal_0035"));
      for (const [value, key] of [["mixed", "transcript-modal_0042"], ["easy", "transcript-modal_0043"], ["medium", "transcript-modal_0044"], ["hard", "transcript-modal_0045"]]) {
        diff.createEl("option", { value, text: t(key) /* i18n-allow-dynamic */ });
      }
      diff.value = this.difficulty;
      diff.addEventListener("change", () => (this.difficulty = diff.value));
    }

    if (this.mode === "cards" || this.mode === "local") {
      const deckWrap = el.createDiv({ cls: "qt-field" });
      deckWrap.createEl("label", { text: t("transcript-modal_0010") });
      const deck = deckWrap.createEl("input", { type: "text", attr: { placeholder: t("transcript-modal_0011"), "aria-label": t("transcript-modal_0012") } });
      deck.value = this.deck;
      deck.addEventListener("input", () => (this.deck = deck.value));
    } else {
      const folderWrap = el.createDiv({ cls: "qt-field" });
      folderWrap.createEl("label", { text: t("transcript-modal_0013") });
      const folder = folderWrap.createEl("input", { type: "text", attr: { placeholder: t("transcript-modal_0014"), "aria-label": t("transcript-modal_0015") } });
      folder.value = this.folder;
      folder.addEventListener("input", () => (this.folder = folder.value));
    }

    el.createDiv({
      cls: "qt-hint",
      text:
        this.mode === "local"
          ? t("transcript-modal_0046")
          : t("transcript-modal_0047"),
    });
    el.createDiv({
      cls: "qt-hint",
      text: t("transcript-modal_0020", { path: this.info.path, dest: this.mode === "questions" ? t("transcript-modal_0021", { folder: this.folder }) : t("transcript-modal_0022", { deck: this.deck }) }),
    });
    el.createDiv({
      cls: "qt-hint",
      text: t("transcript-modal_0016"),
    });

    const row = el.createDiv({ cls: "qt-row" });
    const cancel = row.createEl("button", { text: t("transcript-modal_0017"), cls: "qt-grow" });
    cancel.addEventListener("click", () => this.close());
    const go = row.createEl("button", {
      text: this.mode === "questions" ? t("transcript-modal_0023") : t("transcript-modal_0024"),
      cls: "mod-cta qt-grow",
    });
    go.disabled = (this.mode === "questions" && !canQuestions) || (this.mode !== "questions" && !canCards);
    go.addEventListener("click", () => this.generate());
  }

  renderPreview(el) {
    const g = this.generated;
    const kindSingle = g.kind === "questions" ? t("transcript-modal_0025") : t("transcript-modal_0026");
    const kindPlural = g.kind === "questions" ? t("transcript-modal_0031") : t("transcript-modal_0032");
    el.createEl("h4", { text: tp("transcript-modal_0027", g.items.length, { kind: g.items.length === 1 ? kindSingle : kindPlural }) });
    el.createDiv({
      cls: "qt-hint",
      text: t("transcript-modal_0028", { source: g.title || g.sourcePath, dest: g.kind === "questions" ? g.folder || this.folder : t("transcript-modal_0022", { deck: this.deck }), extra: g.kind === "questions" ? t("transcript-modal_0029", { difficulty: g.difficulty || "mixed" }) : "" }),
    });
    if (g.errors && g.errors.length) el.createEl("p", { cls: "qt-error", text: g.errors[0] });
    const list = el.createEl("ul", { cls: "qt-extract-preview" });
    for (const item of g.items.slice(0, 20)) {
      list.createEl("li", {
        text: g.kind === "questions" ? `${item.question} (answer ${item.answer})` : `${item.front} → ${item.back}`,
      });
    }
    if (g.items.length > 20) el.createEl("p", { cls: "qt-hint", text: t("transcript-modal_0030", { count: g.items.length - 20 }) });
    const row = el.createDiv({ cls: "qt-row" });
    const back = row.createEl("button", { text: t("transcript-modal_0018"), cls: "qt-grow" });
    back.addEventListener("click", () => {
      this.generated = null;
      this.render();
    });
    const write = row.createEl("button", { text: t("transcript-modal_0019"), cls: "mod-cta qt-grow" });
    write.addEventListener("click", () => this.write());
  }

  async generate() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      const kind = this.mode === "questions" ? "questions" : "cards";
      const result = await this.plugin.generateTranscriptPractice(this.path, {
        kind,
        count: this.count,
        local: this.mode === "local",
        force: this.force || !this.info.isTranscript,
        difficulty: this.difficulty,
        folder: this.folder,
        deck: this.deck,
        lectureId: this.lectureId,
        lecturePath: this.lecturePath,
      });
      this.generated = result;
      if (!result.items.length) {
        this.error = result.errors && result.errors.length ? result.errors[0] : t("transcript-modal_0048");
      }
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("transcript-modal_0049");
    }
    this.busy = false;
    this.render();
  }

  async write() {
    if (this.busy || !this.generated) return;
    this.busy = true;
    this.render();
    try {
      const result = await this.plugin.writeTranscriptPractice(this.generated, {
        deck: this.deck,
        folder: this.folder,
      });
      const made = result.created || 0;
      const kind = made === 1
        ? (this.generated.kind === "questions" ? t("transcript-modal_0025") : t("transcript-modal_0026"))
        : (this.generated.kind === "questions" ? t("transcript-modal_0031") : t("transcript-modal_0032"));
      new Notice(made ? tp("transcript-modal_created", made, { count: made, kind }) : t("transcript-modal_0051"), 6000);
      this.close();
      this.onDone(result);
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("transcript-modal_0050");
      this.busy = false;
      this.render();
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { TranscriptPracticeModal };
