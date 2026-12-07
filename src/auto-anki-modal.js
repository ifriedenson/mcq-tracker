"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const { readActiveNoteContext } = require("./note-context");
const { normalizeAutoAnki } = require("./auto-anki");
const { t, tp } = require("./strings");

/** Confirm the source and deck, then draft and send the cards in one action. */
class AutoAnkiModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.app = app;
    this.plugin = plugin;
    this.config = normalizeAutoAnki(plugin.settings.autoAnki, plugin.settings.cards.defaultDeck);
    this.context = null;
    this.source = "note";
    this.deck = this.config.deck || plugin.settings.cards.defaultDeck || "General";
    this.busy = false;
    this.error = "";
    this.result = null;
  }

  async onOpen() {
    if (this.modalEl && typeof this.modalEl.addClass === "function") this.modalEl.addClass("qt-auto-anki-modal");
    this.context = await readActiveNoteContext(this.app);
    this.source = this.context && this.context.selection ? "selection" : "note";
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("auto-anki-modal_0001") });
    el.createDiv({
      cls: "qt-hint",
      text: t("auto-anki-modal_0002"),
    });
    if (!this.context) {
      el.createEl("p", { cls: "qt-hint", text: t("auto-anki-modal_0003") });
      el.createEl("button", { text: t("auto-anki-modal_0004") }).addEventListener("click", () => this.close());
      return;
    }
    if (this.result) return this.renderResult(el);
    if (!this.plugin.settings.ai.enabled) {
      el.createEl("p", { cls: "qt-hint", text: t("auto-anki-modal_0005") });
    }
    if (!this.plugin.settings.cards.ankiConnect.enabled) {
      el.createEl("p", { cls: "qt-hint", text: t("auto-anki-modal_0006") });
    }
    if (this.error) el.createEl("p", { cls: "qt-error", text: this.error });
    if (this.busy) {
      el.createEl("p", { cls: "qt-hint", text: t("auto-anki-modal_0007") });
      return;
    }

    const source = el.createDiv({ cls: "qt-field" });
    source.createEl("label", { text: t("auto-anki-modal_0008") });
    const select = source.createEl("select", { cls: "qt-select" });
    select.setAttribute("aria-label", t("auto-anki-modal_0023"));
    if (this.context.selection) select.createEl("option", { value: "selection", text: t("auto-anki-modal_0009") });
    select.createEl("option", { value: "note", text: t("auto-anki-modal_0010") });
    select.value = this.source;
    select.addEventListener("change", () => {
      this.source = select.value === "selection" ? "selection" : "note";
      this.render();
    });
    const text = this.source === "selection" ? this.context.selection : this.context.text;
    const excerpt = str(text).trim().slice(0, 400);
    el.createEl("p", { cls: "qt-auto-anki-excerpt", text: excerpt || "This source is empty." });

    const row = el.createDiv({ cls: "qt-row" });
    const countWrap = row.createDiv({ cls: "qt-field qt-grow" });
    countWrap.createEl("label", { text: t("auto-anki-modal_0011") });
    const count = countWrap.createEl("select", { cls: "qt-select" });
    count.setAttribute("aria-label", t("auto-anki-modal_0024"));
    for (const n of [3, 5, 8, 10, 12, 15, 20]) count.createEl("option", { value: String(n), text: t("auto-anki-modal_0012", { n }) });
    count.value = String(this.config.count);
    count.addEventListener("change", () => (this.config.count = Number(count.value)));

    const deckWrap = el.createDiv({ cls: "qt-field" });
    deckWrap.createEl("label", { text: t("auto-anki-modal_0013") });
    const deck = deckWrap.createEl("input", { type: "text", attr: { placeholder: this.plugin.settings.cards.defaultDeck || "General", "aria-label": t("auto-anki-modal_0014") } });
    deck.value = this.deck;
    deck.addEventListener("input", () => (this.deck = deck.value));

    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("auto-anki-modal_0015"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const go = actions.createEl("button", { text: t("auto-anki-modal_0016"), cls: "mod-cta qt-grow" });
    go.disabled = !this.plugin.settings.ai.enabled || !this.plugin.settings.cards.ankiConnect.enabled || !str(text).trim();
    go.addEventListener("click", () => this.run());
  }

  renderResult(el) {
    const r = this.result;
    const added = r.pushed && Number.isFinite(Number(r.pushed.added)) ? Number(r.pushed.added) : 0;
    const updated = r.pushed && Number.isFinite(Number(r.pushed.updated)) ? Number(r.pushed.updated) : 0;
    const sourceWord = r.sourceKind === "selection" ? t("auto-anki-modal_0020") : t("auto-anki-modal_0021");
    const updatedBits = updated ? t("auto-anki-modal_0022", { updated }) : "";
    el.createEl("h4", { text: r.reused ? t("auto-anki-modal_0018") : tp("auto-anki-modal_0019", r.created) });
    el.createEl("p", {
      cls: "qt-hint",
      text: tp("auto-anki-modal_0023", r.cards, { source: sourceWord, added, updatedBits }),
    });
    if (r.pushed && Array.isArray(r.pushed.warnings) && r.pushed.warnings.length) {
      el.createEl("p", { cls: "qt-hint", text: r.pushed.warnings.slice(0, 3).join(" ") });
    }
    el.createEl("button", { text: t("auto-anki-modal_0017"), cls: "mod-cta" }).addEventListener("click", () => this.close());
  }

  async run() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      this.config = normalizeAutoAnki({ ...this.config, deck: this.deck }, this.plugin.settings.cards.defaultDeck);
      this.plugin.settings.autoAnki = this.config;
      await this.plugin.save();
      this.result = await this.plugin.runAutoAnki({
        source: this.source,
        count: this.config.count,
        deck: this.config.deck,
      });
      new Notice(
        this.result.reused
          ? `Reused ${this.result.cards} existing card${this.result.cards === 1 ? "" : "s"} and sent them to Anki.`
          : `Created ${this.result.created} card${this.result.created === 1 ? "" : "s"} and sent them to Anki.`,
        6000
      );
      this.busy = false;
      this.plugin.refreshViews();
      this.render();
    } catch (e) {
      this.busy = false;
      this.error = str(e && e.message ? e.message : e) || "Could not send the cards to Anki.";
      this.render();
    }
  }

  onClose() {
    if (this.contentEl) this.contentEl.empty();
  }
}

module.exports = { AutoAnkiModal };
