"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { errorDetail, localDate, str } = require("./util");
const { t, tp } = require("./strings");

/* Manual exams are ordinary assignment notes with type: exam. */
class ExamModal extends QtModal {
  constructor(app, plugin, options, onDone) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.onDone = onDone || (() => {});
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: t("exam-modal_0004") });
    contentEl.createDiv({
      cls: "qt-hint",
      text: t("exam-modal_0005"),
    });
    const field = (label, placeholder, type) => {
      const wrap = contentEl.createDiv({ cls: "qt-field" });
      wrap.createEl("label", { text: label });
      return wrap.createEl("input", { type: type || "text", attr: { placeholder: placeholder || "", "aria-label": label } });
    };
    const title = field(t("exam-modal_0011"), t("exam-modal_0012"), "text");
    title.value = str(this.options.title || "");
    const course = field(t("exam-modal_0013"), t("exam-modal_0014"), "text");
    course.value = str(this.options.course || "");
    const date = field(t("exam-modal_0015"), "", "date");
    date.value = str(this.options.date || localDate());
    const time = field(t("exam-modal_0016"), "", "time");
    const weight = field(t("exam-modal_0017"), t("exam-modal_0018"), "number");
    const topicsWrap = contentEl.createDiv({ cls: "qt-field" });
    topicsWrap.createEl("label", { text: t("exam-modal_0006") });
    const topics = topicsWrap.createEl("textarea", { attr: { rows: "3", placeholder: t("exam-modal_0007"), "aria-label": t("exam-modal_0008") } });

    const row = contentEl.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("exam-modal_0009"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const save = row.createEl("button", { text: t("exam-modal_0010"), cls: "mod-cta qt-grow" });
    save.addEventListener("click", async () => {
      if (!str(title.value).trim()) {
        new Notice(t("exam-modal_0001"));
        return;
      }
      if (!str(course.value).trim()) {
        new Notice(t("exam-modal_0002"));
        return;
      }
      if (!str(date.value).trim()) {
        new Notice(t("exam-modal_0003"));
        return;
      }
      save.disabled = true;
      try {
        const result = await this.plugin.createAssignment({
          title: str(title.value).trim(),
          course: str(course.value).trim(),
          type: "exam",
          category: "exam",
          due: str(date.value).trim(),
          examTime: str(time.value).trim(),
          weight: str(weight.value).trim() || "1",
          topics: str(topics.value).split(/[,;\n]/).map((part) => part.trim()).filter(Boolean),
          status: "todo",
        });
        this.close();
        this.onDone(result);
      } catch (e) {
        save.disabled = false;
        new Notice(t("exam-modal_0019", { error: errorDetail(e) }), 9000);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { ExamModal };
