"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const { readActiveNoteContext } = require("./note-context");
const { CARD_GENERATOR_OUTPUTS, CARD_GENERATOR_SOURCES, CARD_GENERATOR_STYLES, normalizeCardGenerator } = require("./card-generator");
const { spacedQuizNotice } = require("./spaced-quiz");
const { t, tp } = require("./strings");

/** Per-command settings and preview for custom-prompt flashcard generation. */
class CardGeneratorModal extends QtModal {
  constructor(app, plugin, onDone, options) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone || (() => {});
    const saved = normalizeCardGenerator(plugin.settings.cardGenerator);
    this.options = options || {};
    this.lockedOutput = this.options.output || "";
    this.savedOutput = saved.output;
    this.savedSource = saved.source;
    this.config = normalizeCardGenerator({ ...saved, ...this.options });
    this.context = null;
    this.useSelection = false;
    this.deck = this.config.deck || plugin.settings.cards.defaultDeck || "General";
    this.generated = null;
    this.reveal = false;
    this.busy = false;
    this.error = "";
  }

  async onOpen() {
    this.modalEl.addClass("qt-transcript-modal");
    this.context = await readActiveNoteContext(this.app);
    const selection = !!(this.context && this.context.selection);
    this.useSelection = this.config.source === "selection" ? selection : this.config.source === "auto" && selection;
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("card-generator-modal_0001") });
    if (!this.context) {
      el.createEl("p", { cls: "qt-hint", text: t("card-generator-modal_0002") });
      el.createEl("button", { text: t("card-generator-modal_0003") }).addEventListener("click", () => this.close());
      return;
    }
    if (!this.plugin.settings.ai.enabled) {
      el.createEl("p", { cls: "qt-hint", text: t("card-generator-modal_0004") });
    }
    if (this.error) el.createEl("p", { cls: "qt-error", text: this.error });
    if (this.generated && this.generated.items.length) return this.renderPreview(el);
    if (this.busy) {
      el.createEl("p", { cls: "qt-hint", text: t("card-generator-modal_0005") });
      return;
    }

    const source = el.createDiv({ cls: "qt-field" });
    source.createEl("label", { text: t("card-generator-modal_0006") });
    const sourceSelect = source.createEl("select", { cls: "qt-select" });
    sourceSelect.setAttribute("aria-label", t("card-generator-modal_0006"));
    for (const item of CARD_GENERATOR_SOURCES) {
      if (item.id === "selection" && !this.context.selection) continue;
      sourceSelect.createEl("option", { value: item.id, text: item.label });
    }
    sourceSelect.value = this.useSelection ? "selection" : this.config.source === "auto" && this.context.selection ? "auto" : "note";
    sourceSelect.addEventListener("change", () => {
      this.useSelection = sourceSelect.value === "selection";
      this.config.source = sourceSelect.value;
    });

    const row = el.createDiv({ cls: "qt-row" });
    const countWrap = row.createDiv({ cls: "qt-field qt-grow" });
    countWrap.createEl("label", { text: t("card-generator-modal_0007") });
    const count = countWrap.createEl("select", { cls: "qt-select" });
    count.setAttribute("aria-label", t("card-generator-modal_0007"));
    for (const n of [3, 5, 8, 10, 12, 15, 20]) count.createEl("option", { value: String(n), text: t("card-generator-modal_0008", { n }) });
    count.value = String(this.config.count);
    count.addEventListener("change", () => (this.config.count = Number(count.value)));

    const outputWrap = row.createDiv({ cls: "qt-field qt-grow" });
    outputWrap.createEl("label", { text: t("card-generator-modal_0009") });
    const output = outputWrap.createEl("select", { cls: "qt-select" });
    output.setAttribute("aria-label", t("card-generator-modal_0009"));
    for (const item of CARD_GENERATOR_OUTPUTS) output.createEl("option", { value: item.id, text: item.label });
    output.value = this.config.output;
    output.disabled = !!this.lockedOutput;
    output.addEventListener("change", () => {
      if (this.lockedOutput) return;
      this.config.output = output.value;
      this.render();
    });

    const promptWrap = el.createDiv({ cls: "qt-field" });
    promptWrap.createEl("label", { text: t("card-generator-modal_0010") });
    const prompt = promptWrap.createEl("textarea", { cls: "qt-prompt", attr: { placeholder: t("card-generator-modal_0011"), "aria-label": t("card-generator-modal_0012") } });
    prompt.value = this.config.customPrompt;
    prompt.addEventListener("input", () => (this.config.customPrompt = prompt.value));

    if (this.config.output !== "spaced") {
      const styleWrap = el.createDiv({ cls: "qt-field" });
      styleWrap.createEl("label", { text: t("card-generator-modal_0013") });
      const style = styleWrap.createEl("select", { cls: "qt-select" });
      style.setAttribute("aria-label", t("card-generator-modal_0013"));
      for (const item of CARD_GENERATOR_STYLES) style.createEl("option", { value: item.id, text: item.label });
      style.value = this.config.style;
      style.addEventListener("change", () => {
        this.config.style = style.value;
        this.config.separator = CARD_GENERATOR_STYLES.find((item) => item.id === style.value).separator;
        this.render();
      });

      const sepWrap = el.createDiv({ cls: "qt-field" });
      sepWrap.createEl("label", { text: t("card-generator-modal_0014") });
      const separator = sepWrap.createEl("input", { type: "text", attr: { placeholder: "::", "aria-label": t("card-generator-modal_0015") } });
      separator.value = this.config.separator;
      separator.addEventListener("input", () => (this.config.separator = separator.value));

      const hideWrap = el.createDiv({ cls: "qt-check" });
      const hide = hideWrap.createEl("input", { type: "checkbox" });
      hide.setAttribute("aria-label", t("card-generator-modal_0030"));
      hide.checked = this.config.hideInPreview;
      hide.addEventListener("change", () => (this.config.hideInPreview = hide.checked));
      hideWrap.createSpan({ text: t("card-generator-modal_0016") });
    }

    if (this.config.output === "notes" || this.config.output === "spaced") {
      const deckWrap = el.createDiv({ cls: "qt-field" });
      deckWrap.createEl("label", { text: t("card-generator-modal_0017") });
      const deck = deckWrap.createEl("input", { type: "text", attr: { placeholder: t("card-generator-modal_0018"), "aria-label": t("card-generator-modal_0019") } });
      deck.value = this.deck;
      deck.addEventListener("input", () => (this.deck = deck.value));
    }

    el.createDiv({
      cls: "qt-hint",
      text: this.config.output === "insert"
        ? t("card-generator-modal_0031")
        : this.config.output === "spaced"
          ? t("card-generator-modal_0032")
          : t("card-generator-modal_0033"),
    });
    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("card-generator-modal_0020"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const go = actions.createEl("button", { text: t("card-generator-modal_0021"), cls: "mod-cta qt-grow" });
    go.disabled = !this.plugin.settings.ai.enabled;
    go.addEventListener("click", () => this.generate());
  }

  renderPreview(el) {
    const g = this.generated;
    const verbKey = this.config.output === "insert" ? "card-generator-modal_0024" : this.config.output === "spaced" ? "card-generator-modal_0025" : "card-generator-modal_0026"; // i18n-allow-dynamic: key comes from the verb map above
    el.createEl("h4", { text: tp("card-generator-modal_0027", g.items.length, { verb: t(verbKey) }) }); // i18n-allow-dynamic: verbKey is one of the 0024/0025/0026 literals above
    const list = el.createEl("ul", { cls: "qt-extract-preview" });
    for (const card of g.items.slice(0, 20)) {
      list.createEl("li", { text: `${card.front} → ${this.config.hideInPreview && !this.reveal ? "•••" : card.back}` });
    }
    if (g.items.length > 20) el.createEl("p", { cls: "qt-hint", text: t("card-generator-modal_0028", { count: g.items.length - 20 }) });
    if (this.config.hideInPreview && !this.reveal) {
      el.createEl("button", { text: t("card-generator-modal_0022") }).addEventListener("click", () => {
        this.reveal = true;
        this.render();
      });
    }
    const sourceWord = g.sourceKind === "selection" ? t("card-generator-modal_0034") : t("card-generator-modal_0035");
    // The style id (inline/multiline) is a technical value the English has
    // always shown verbatim; translating it would fork the saved config.
    const styleLabel = this.config.style;
    const visibilityWord = this.config.hideInPreview ? t("card-generator-modal_0036") : t("card-generator-modal_0037");
    const deckName = this.deck || t("card-generator-modal_0018");
    el.createDiv({
      cls: "qt-hint",
      text: this.config.output === "insert"
        ? t("card-generator-modal_0038", { source: sourceWord, path: g.sourcePath, style: styleLabel, visibility: visibilityWord })
        : this.config.output === "spaced"
          ? t("card-generator-modal_0039", { source: sourceWord, path: g.sourcePath, deck: deckName })
          : t("card-generator-modal_0040", { source: sourceWord, path: g.sourcePath, deck: deckName }),
    });
    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("card-generator-modal_0023"), cls: "qt-grow" }).addEventListener("click", () => {
      this.generated = null;
      this.render();
    });
    const saveLabel = this.config.output === "insert" ? t("card-generator-modal_0041") : this.config.output === "spaced" ? t("card-generator-modal_0042") : t("card-generator-modal_0043");
    actions.createEl("button", { text: saveLabel, cls: "mod-cta qt-grow" }).addEventListener("click", () => this.write());
  }

  async generate() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      const saved = normalizeCardGenerator({ ...this.config, deck: this.deck });
      if (this.lockedOutput) {
        saved.output = this.savedOutput;
        saved.source = this.savedSource;
      }
      this.plugin.settings.cardGenerator = saved;
      await this.plugin.save();
      this.generated = await this.plugin.generateCardsFromNote({
        ...this.plugin.settings.cardGenerator,
        source: this.useSelection ? "selection" : this.config.source === "note" ? "note" : "auto",
      });
      if (!this.generated.items.length) this.error = t("card-generator-modal_0044");
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("card-generator-modal_0045");
    }
    this.busy = false;
    this.render();
  }

  async write() {
    if (this.busy || !this.generated) return;
    this.busy = true;
    this.render();
    try {
      if (this.config.output === "insert") {
        const result = await this.plugin.insertGeneratedCards(this.generated, this.config);
        new Notice(tp("card-generator-modal_0029", result.inserted), 6000);
        this.close();
        this.onDone(result);
        return;
      }
      if (this.config.output === "spaced") {
        const result = await this.plugin.writeSpacedQuiz(this.generated, { deck: this.deck });
        new Notice(spacedQuizNotice(result), 6000);
        this.close();
        this.onDone(result);
        return;
      }
      const result = await this.plugin.writeTranscriptPractice(this.generated, { deck: this.deck });
      const made = result.created || 0;
      new Notice(made ? tp("card-generator-modal_0046", made) : t("card-generator-modal_0047"), 6000);
      this.close();
      this.onDone(result);
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("card-generator-modal_0048");
      this.busy = false;
      this.render();
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { CardGeneratorModal };
