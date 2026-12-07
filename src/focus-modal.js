"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice, Setting } = require("obsidian");
const { localDate } = require("./util");
const { t, tp } = require("./strings");

class FocusLogModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.date = (options && options.date) || localDate();
    this.minutes = "30";
    this.course = (options && options.course) || plugin.settings.studyLog.lastCourse || "";
    this.note = "";
  }

  onOpen() {
    this.modalEl.addClass("qt-focus-modal");
    const el = this.contentEl;
    el.createEl("h3", { text: t("focus-modal_0008") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("focus-modal_0009"),
    });
    new Setting(el).setName(t("focus-modal_0001")).addText((t) => {
      t.inputEl.type = "date";
      t.setValue(this.date).onChange((v) => (this.date = v));
    });
    new Setting(el).setName(t("focus-modal_0002")).addText((t) => {
      t.inputEl.type = "number";
      t.setValue(this.minutes).onChange((v) => (this.minutes = v));
    });
    new Setting(el).setName(t("focus-modal_0003")).addText((text) =>
      text.setPlaceholder(t("focus-modal_0004")).setValue(this.course).onChange((v) => (this.course = v))
    );
    new Setting(el).setName(t("focus-modal_0005")).addText((text) =>
      text.setPlaceholder(t("focus-modal_0006")).setValue(this.note).onChange((v) => (this.note = v))
    );
    const row = el.createDiv({ cls: "qt-row qt-focus-actions" });
    row.createEl("button", { text: t("focus-modal_0010"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.save());
    row.createEl("button", { text: t("focus-modal_0011"), cls: "qt-grow" }).addEventListener("click", () => this.close());
  }

  async save() {
    const minutes = Number(this.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      new Notice(t("focus-modal_0007"));
      return;
    }
    await this.plugin.logStudySession({
      date: this.date,
      minutes,
      course: this.course,
      note: this.note,
    });
    this.close();
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = {
  FocusLogModal,
};
