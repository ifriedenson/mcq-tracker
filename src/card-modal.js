"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { errorDetail, str } = require("./util");
const { CARD_TYPES, CARD_TYPE_LABELS } = require("./cards");
const { t, tp } = require("./strings");

/** Create a basic, reversed, cloze, or vocabulary note in a chosen deck. */
class CardModal extends QtModal {
  constructor(app, plugin, options, onDone) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.onDone = onDone || (() => {});
    this.kind = this.options.kind === "vocab" ? "vocab" : "card";
    this.deck = str(this.options.deck || plugin.settings.cards.defaultDeck).trim();
    this.course = str(this.options.course).trim();
    this.sourceNote = str(this.options.sourceNote).trim();
    this.sourceHeading = str(this.options.sourceHeading).trim();
    this.sourceQuote = str(this.options.sourceQuote).trim();
    this.sourceContext = str(this.options.sourceContext).trim();
    this.initialFront = str(this.options.front);
    this.initialBack = str(this.options.back);
    this.deckFolder = "";
    this.deckCourse = "";
  }

  onOpen() {
    const { contentEl } = this;
    const p = this.plugin;
    contentEl.empty();
    contentEl.createEl("h3", { text: this.sourceQuote ? t("card-modal_0059") : t("card-modal_0060") });

    const kindWrap = contentEl.createDiv({ cls: "qt-field" });
    kindWrap.createEl("label", { text: t("card-modal_0002") });
    const kind = kindWrap.createEl("select", { cls: "dropdown" });
    kind.setAttribute("aria-label", t("card-modal_0049"));
    kind.createEl("option", { text: t("card-modal_0003"), value: "card" });
    kind.createEl("option", { text: t("card-modal_0004"), value: "vocab" });
    kind.value = this.kind;

    const typeWrap = contentEl.createDiv({ cls: "qt-field" });
    typeWrap.createEl("label", { text: t("card-modal_0005") });
    const typeSel = typeWrap.createEl("select", { cls: "dropdown" });
    typeSel.setAttribute("aria-label", t("card-modal_0050"));
    cardTypeOptions(typeSel);
    typeSel.value = "basic";
    this.cardType = "basic";
    typeSel.addEventListener("change", () => {
      this.cardType = typeSel.value;
      if (typeof updatePreview === "function") updatePreview();
    });

    const deckWrap = contentEl.createDiv({ cls: "qt-field" });
    deckWrap.createEl("label", { text: t("card-modal_0006") });
    const deck = deckWrap.createEl("select", { cls: "dropdown" });
    deck.setAttribute("aria-label", t("card-modal_0051"));
    const decks = p.cardDecks().map((d) => d.name);
    // Keep the preferred/default deck selectable even before it has a note or
    // a saved deck entry.
    if (this.deck && !decks.includes(this.deck)) decks.unshift(this.deck);
    for (const name of decks) deck.createEl("option", { text: name, value: name });
    deck.createEl("option", { text: t("card-modal_0007"), value: "__new" });
    if (decks.includes(this.deck)) deck.value = this.deck;

    const newDeckWrap = contentEl.createDiv({ cls: "qt-field qt-hidden" });
    newDeckWrap.createEl("label", { text: t("card-modal_0008") });
    const newDeck = newDeckWrap.createEl("input", { type: "text", attr: { placeholder: t("card-modal_0009"), "aria-label": t("card-modal_0010") } });
    newDeckWrap.createEl("label", { text: t("card-modal_0011") });
    const newDeckFolder = newDeckWrap.createEl("input", {
      type: "text",
      attr: { placeholder: t("card-modal_0012"), "aria-label": t("card-modal_0013") },
    });
    newDeckWrap.createEl("label", { text: t("card-modal_0014") });
    const newDeckCourse = newDeckWrap.createEl("input", {
      type: "text",
      attr: { placeholder: t("card-modal_0015"), "aria-label": t("card-modal_0016") },
    });
    newDeckWrap.createDiv({
      cls: "qt-hint",
      text: t("card-modal_0017"),
    });

    const courseWrap = contentEl.createDiv({ cls: "qt-field" });
    courseWrap.createEl("label", { text: t("card-modal_0018") });
    const course = courseWrap.createEl("input", { type: "text", attr: { placeholder: t("card-modal_0019"), "aria-label": t("card-modal_0020") } });
    course.value = this.course;

    const schedulerWrap = contentEl.createDiv({ cls: "qt-field" });
    schedulerWrap.createEl("label", { text: t("card-modal_0021") });
    const scheduler = schedulerWrap.createEl("select", { cls: "dropdown" });
    scheduler.setAttribute("aria-label", t("card-modal_0052"));
    scheduler.createEl("option", { text: t("card-modal_0022"), value: "" });
    scheduler.createEl("option", { text: t("card-modal_0023"), value: "ladder" });
    scheduler.createEl("option", { text: t("card-modal_0024"), value: "sm2" });
    scheduler.createEl("option", { text: t("card-modal_0025"), value: "fsrs" });

    if (this.sourceQuote) {
      const anchor = contentEl.createDiv({ cls: "qt-source-anchor" });
      anchor.createDiv({ cls: "qt-source-anchor-label", text: t("card-modal_0026") });
      anchor.createEl("blockquote", { cls: "qt-source-anchor-quote", text: this.sourceQuote });
      const where = [this.sourceNote, this.sourceHeading].filter(Boolean).join(" · ");
      if (where) anchor.createDiv({ cls: "qt-hint", text: where });
      anchor.createDiv({
        cls: "qt-hint",
        text: t("card-modal_0027"),
      });
    }

    const frontWrap = contentEl.createDiv({ cls: "qt-field" });
    const frontLabel = frontWrap.createEl("label", { text: t("card-modal_0028") });
    const front = frontWrap.createEl("textarea", { attr: { rows: "3", placeholder: t("card-modal_0029"), "aria-label": t("card-modal_0030") } });
    front.value = this.initialFront;

    const backWrap = contentEl.createDiv({ cls: "qt-field" });
    const backLabel = backWrap.createEl("label", { text: t("card-modal_0031") });
    const back = backWrap.createEl("textarea", { attr: { rows: "3", placeholder: t("card-modal_0032"), "aria-label": t("card-modal_0033") } });
    back.value = this.initialBack;

    const expectationWrap = contentEl.createDiv({ cls: "qt-field" });
    expectationWrap.createEl("label", { text: t("card-modal_0034") });
    const expectations = expectationWrap.createDiv({ cls: "qt-row" });
    const frontExpectation = expectations.createEl("input", {
      type: "text",
      attr: { placeholder: t("card-modal_0035"), "aria-label": t("card-modal_0036") },
    });
    const backExpectation = expectations.createEl("input", {
      type: "text",
      attr: { placeholder: t("card-modal_0037"), "aria-label": t("card-modal_0038") },
    });

    const previewWrap = contentEl.createDiv({ cls: "qt-field" });
    previewWrap.createEl("label", { text: t("card-modal_0039") });
    const preview = previewWrap.createEl("pre", { cls: "qt-card-preview" });
    const updatePreview = () => {
      preview.setText(cardPreview({ front: front.value, back: back.value, cardType: this.cardType, kind: this.kind }));
    };

    const exampleWrap = contentEl.createDiv({ cls: "qt-field qt-hidden" });
    exampleWrap.createEl("label", { text: t("card-modal_0040") });
    const example = exampleWrap.createEl("textarea", { attr: { rows: "2" } });
    example.setAttribute("aria-label", t("card-modal_0053"));

    const metaWrap = contentDiv(contentEl, "qt-field qt-hidden");
    metaWrap.createEl("label", { text: t("card-modal_0041") });
    const meta = metaWrap.createDiv({ cls: "qt-row" });
    const pos = meta.createEl("input", { type: "text", attr: { placeholder: t("card-modal_0042"), "aria-label": t("card-modal_0043") } });
    const language = meta.createEl("input", { type: "text", attr: { placeholder: t("card-modal_0044"), "aria-label": t("card-modal_0045") } });

    const applyKind = () => {
      const vocab = this.kind === "vocab";
      frontLabel.setText(vocab ? t("card-modal_0057") : t("card-modal_0028"));
      backLabel.setText(vocab ? t("card-modal_0058") : t("card-modal_0031"));
      exampleWrap.toggleClass("qt-hidden", !vocab);
      metaWrap.toggleClass("qt-hidden", !vocab);
      typeWrap.toggleClass("qt-hidden", vocab);
      front.placeholder = vocab ? t("card-modal_0054") : this.cardType === "cloze" ? t("card-modal_0055") : t("card-modal_0056");
    };
    kind.addEventListener("change", () => {
      this.kind = kind.value;
      applyKind();
      updatePreview();
    });
    const applyDeck = () => {
      const isNew = deck.value === "__new";
      newDeckWrap.toggleClass("qt-hidden", !isNew);
      const cfg = p.cardDecks().find((d) => d.name === deck.value);
      if (cfg && cfg.course) course.value = cfg.course;
    };
    deck.addEventListener("change", applyDeck);
    front.addEventListener("input", updatePreview);
    back.addEventListener("input", updatePreview);
    applyKind();
    applyDeck();
    updatePreview();

    const row = contentEl.createDiv({ cls: "qt-row" });
    const cancel = row.createEl("button", { text: t("card-modal_0046"), cls: "qt-grow" });
    const save = row.createEl("button", { text: t("card-modal_0047"), cls: "mod-cta qt-grow" });
    cancel.addEventListener("click", () => this.close());
    save.addEventListener("click", async () => {
      if (!str(front.value).trim() || !str(back.value).trim()) {
        new Notice(t("card-modal_0001"));
        return;
      }
      let deckName = deck.value;
      if (deckName === "__new") deckName = str(newDeck.value).trim();
      if (!deckName) deckName = str(p.settings.cards.defaultDeck).trim() || "General";
      save.disabled = true;
      try {
        const result = await p.createCard({
          kind: this.kind,
          cardType: this.cardType,
          deck: deckName,
          deckFolder: newDeckFolder.value,
          deckCourse: newDeckCourse.value,
          course: course.value || newDeckCourse.value,
          scheduler: scheduler.value,
          front: front.value,
          back: back.value,
          example: example.value,
          frontExpectation: frontExpectation.value,
          backExpectation: backExpectation.value,
          partOfSpeech: pos.value,
          language: language.value,
          sourceNote: this.sourceNote,
          sourceHeading: this.sourceHeading,
          sourceQuote: this.sourceQuote,
          sourceContext: this.sourceContext,
        });
        this.close();
        this.onDone(result);
      } catch (e) {
        save.disabled = false;
        new Notice(t("card-modal_0048", { detail: errorDetail(e) }), 9000);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

/** A small, dependency-free preview of the note the dialog will create. */
function cardPreview(input) {
  const data = input || {};
  const front = str(data.front).trim() || t("card-modal_0061");
  const back = str(data.back).trim() || t("card-modal_0062");
  if (data.kind === "vocab") return `${t("card-modal_0065")}\n\n${front}\n\n${t("card-modal_0066")}\n\n${back}`;
  if (data.cardType === "cloze") return `${t("card-modal_0067")}\n\n${front}\n\n> ${t("card-modal_0068")}`;
  const reverse = data.cardType === "reversed" ? `\n\n${t("card-modal_0069")}` : "";
  return `${t("card-modal_0063")}\n\n${front}\n\n---\n\n${t("card-modal_0064")}\n\n${back}${reverse}`;
}

function contentDiv(parent, cls) {
  return parent.createDiv({ cls });
}

/** A basic/reversed/cloze picker shown after the kind is chosen. */
function cardTypeOptions(select) {
  for (const type of CARD_TYPES) {
    // Image occlusion needs an image and mask fields, so it has its own dialog.
    if (type === "image-occlusion") continue;
    select.createEl("option", { text: CARD_TYPE_LABELS[type], value: type });
  }
}

module.exports = { CardModal, cardPreview, cardTypeOptions };
