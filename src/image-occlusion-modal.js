"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { errorDetail, str } = require("./util");
const { parseMaskRows } = require("./cards");
const { t, tp } = require("./strings");

/** Create one card per mask on an already-saved vault image. */
class ImageOcclusionModal extends QtModal {
  constructor(app, plugin, options, onDone) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.onDone = onDone || (() => {});
  }

  onOpen() {
    const { contentEl } = this;
    const p = this.plugin;
    contentEl.empty();
    contentEl.createEl("h3", { text: t("image-occlusion-modal_0003") });
    contentEl.createDiv({
      cls: "setting-item-description",
      text: t("image-occlusion-modal_0004"),
    });

    const deckWrap = contentEl.createDiv({ cls: "qt-field" });
    deckWrap.createEl("label", { text: t("image-occlusion-modal_0005") });
    const deck = deckWrap.createEl("input", { type: "text", attr: { placeholder: t("image-occlusion-modal_0006"), "aria-label": t("image-occlusion-modal_0007") } });
    deck.value = str(this.options.deck || p.settings.cards.defaultDeck || "General").trim();

    const courseWrap = contentEl.createDiv({ cls: "qt-field" });
    courseWrap.createEl("label", { text: t("image-occlusion-modal_0008") });
    const course = courseWrap.createEl("input", { type: "text", attr: { placeholder: t("image-occlusion-modal_0009"), "aria-label": t("image-occlusion-modal_0010") } });
    course.value = str(this.options.course).trim();

    const imageWrap = contentEl.createDiv({ cls: "qt-field" });
    imageWrap.createEl("label", { text: t("image-occlusion-modal_0011") });
    const image = imageWrap.createEl("input", {
      type: "text",
      attr: { placeholder: t("image-occlusion-modal_0012"), "aria-label": t("image-occlusion-modal_0013") },
    });

    const promptWrap = contentEl.createDiv({ cls: "qt-field" });
    promptWrap.createEl("label", { text: t("image-occlusion-modal_0014") });
    const prompt = promptWrap.createEl("input", {
      type: "text",
      attr: { placeholder: t("image-occlusion-modal_0015"), "aria-label": t("image-occlusion-modal_0016") },
    });
    prompt.value = "What is hidden in the highlighted area?";

    const masksWrap = contentEl.createDiv({ cls: "qt-field" });
    masksWrap.createEl("label", { text: t("image-occlusion-modal_0017") });
    const masks = masksWrap.createEl("textarea", {
      attr: {
        rows: "6",
        placeholder: t("image-occlusion-modal_0018"),
        "aria-label": t("image-occlusion-modal_0019"),
      },
    });
    masksWrap.createDiv({
      cls: "setting-item-description",
      text: t("image-occlusion-modal_0020"),
    });

    const row = contentEl.createDiv({ cls: "qt-row" });
    const cancel = row.createEl("button", { text: t("image-occlusion-modal_0021"), cls: "qt-grow" });
    const save = row.createEl("button", { text: t("image-occlusion-modal_0022"), cls: "mod-cta qt-grow" });
    cancel.addEventListener("click", () => this.close());
    save.addEventListener("click", async () => {
      const imagePath = str(image.value).trim();
      const maskList = parseMaskRows(masks.value);
      if (!imagePath) {
        new Notice(t("image-occlusion-modal_0001"));
        return;
      }
      if (!maskList.length) {
        new Notice(t("image-occlusion-modal_0002"));
        return;
      }
      save.disabled = true;
      try {
        const result = await p.createImageOcclusionCards({
          deck: deck.value,
          course: course.value,
          image: imagePath,
          prompt: prompt.value,
          masks: maskList,
        });
        this.close();
        this.onDone(result);
      } catch (e) {
        save.disabled = false;
        new Notice(`Could not create the image occlusion cards: ${errorDetail(e)}. The image and masks are unchanged; try again.`, 9000);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { ImageOcclusionModal };
