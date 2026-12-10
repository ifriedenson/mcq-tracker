"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const { t, tp } = require("./strings");

/** Capture a thought into a new note that is already onboarded to Spaced Everything. */
class SpacedEverythingCaptureModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.app = app;
    this.plugin = plugin;
    this.busy = false;
    this.error = "";
    this.text = "";
  }

  onOpen() {
    if (this.modalEl && typeof this.modalEl.addClass === "function") this.modalEl.addClass("qt-spaced-capture-modal");
    this.draw();
  }

  draw() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("spaced-everything-modal_0001") });
    el.createDiv({
      cls: "qt-hint",
      text: t("spaced-everything-modal_0002"),
    });
    this.box = el.createEl("textarea", {
      cls: "qt-spaced-capture-text",
      attr: { rows: "9", placeholder: t("spaced-everything-modal_0003"), "aria-label": t("spaced-everything-modal_0004") },
    });
    this.box.value = this.text;
    this.box.addEventListener("input", () => (this.text = this.box.value));
    if (this.error) el.createDiv({ cls: "qt-error", text: this.error });
    const row = el.createDiv({ cls: "qt-row" });
    const create = row.createEl("button", { text: this.busy ? t("spaced-everything-modal_0008") : t("spaced-everything-modal_0009"), cls: "mod-cta" });
    create.disabled = this.busy;
    create.addEventListener("click", () => this.create());
    row.createEl("button", { text: t("spaced-everything-modal_0005") }).addEventListener("click", () => this.close());
  }

  async create() {
    if (this.busy) return;
    const thought = str(this.text).trim();
    if (!thought) {
      this.error = t("spaced-everything-modal_0010");
      this.draw();
      return;
    }
    this.busy = true;
    this.error = "";
    this.draw();
    try {
      const result = await this.plugin.captureSpacedThought(thought);
      new Notice(t("spaced-everything-modal_0006", { path: result.path }), 5000);
      this.close();
    } catch (e) {
      this.busy = false;
      this.error = str(e && e.message ? e.message : e) || t("spaced-everything-modal_0007");
      this.draw();
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = {
  SpacedEverythingCaptureModal,
};
