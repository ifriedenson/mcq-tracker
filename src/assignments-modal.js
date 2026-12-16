"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { errorDetail, localDate, str } = require("./util");
const { ASSIGNMENT_STATUSES, ASSIGNMENT_TYPES, normalizeDate } = require("./assignments");
const { t, tp } = require("./strings");

/** Create or edit one assignment note. */
class AssignmentModal extends QtModal {
  constructor(app, plugin, options, onDone) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.assignment = this.options.assignment || null;
    this.onDone = onDone || (() => {});
  }

  onOpen() {
    const { contentEl } = this;
    const p = this.plugin;
    const a = this.assignment;
    contentEl.empty();
    contentEl.createEl("h3", { text: a ? t("assignments-modal_0012") : t("assignments-modal_0013") });

    const field = (label, placeholder) => {
      const wrap = contentEl.createDiv({ cls: "qt-field" });
      wrap.createEl("label", { text: label });
      const input = wrap.createEl("input", { type: "text", attr: { placeholder: placeholder || "" } });
      input.setAttribute("aria-label", label);
      return input;
    };

    const title = field(t("assignments-modal_0014"), t("assignments-modal_0015"));
    title.value = a ? a.title : "";

    const course = field(t("assignments-modal_0016"), t("assignments-modal_0017"));
    course.value = a ? a.course : str(this.options.course || "");

    const typeWrap = contentEl.createDiv({ cls: "qt-field" });
    typeWrap.createEl("label", { text: t("assignments-modal_0004") });
    const type = typeWrap.createEl("select", { cls: "dropdown" });
    type.setAttribute("aria-label", t("assignments-modal_0009"));
    for (const t of ASSIGNMENT_TYPES) type.createEl("option", { text: t.label, value: t.id });
    type.value = a ? a.type : "homework";

    const dueWrap = contentEl.createDiv({ cls: "qt-field" });
    dueWrap.createEl("label", { text: t("assignments-modal_0005") });
    const due = dueWrap.createEl("input", { type: "date" });
    due.setAttribute("aria-label", t("assignments-modal_0010"));
    due.value = a ? normalizeDate(a.due) : normalizeDate(this.options.due) || localDate();

    const statusWrap = contentEl.createDiv({ cls: "qt-field" });
    statusWrap.createEl("label", { text: t("assignments-modal_0006") });
    const status = statusWrap.createEl("select", { cls: "dropdown" });
    status.setAttribute("aria-label", t("assignments-modal_0011"));
    for (const s of ASSIGNMENT_STATUSES) status.createEl("option", { text: s.label, value: s.id });
    status.value = a ? a.status : "todo";

    const points = field(t("assignments-modal_0018"), "100");
    points.type = "number";
    points.value = a && a.points !== null && a.points !== undefined ? String(a.points) : "100";

    const score = field(t("assignments-modal_0019"), t("assignments-modal_0020"));
    score.type = "number";
    score.value = a && a.earned !== null && a.earned !== undefined ? String(a.earned) : "";

    const weight = field(t("assignments-modal_0021"), "1");
    weight.type = "number";
    weight.value = a ? String(a.weight) : "1";

    const estimate = field(t("assignments-modal_0022"), t("assignments-modal_0023"));
    estimate.type = "number";
    estimate.value = a && a.estimate ? String(a.estimate) : "";
    const hint = contentEl.createDiv({ cls: "qt-hint" });
    hint.setText(t("assignments-modal_0001"));

    const row = contentEl.createDiv({ cls: "qt-row" });
    const cancel = row.createEl("button", { text: t("assignments-modal_0007"), cls: "qt-grow" });
    const save = row.createEl("button", { text: a ? t("assignments-modal_0024") : t("assignments-modal_0025"), cls: "mod-cta qt-grow" });
    cancel.addEventListener("click", () => this.close());
    save.addEventListener("click", async () => {
      const data = {
        title: str(title.value).trim(),
        course: str(course.value).trim(),
        type: type.value,
        due: due.value,
        status: status.value,
        points: str(points.value).trim(),
        score: str(score.value).trim(),
        weight: str(weight.value).trim(),
        estimate: str(estimate.value).trim(),
      };
      if (!data.title) {
        new Notice(t("assignments-modal_0002"));
        return;
      }
      if (!data.course) {
        new Notice(t("assignments-modal_0003"));
        return;
      }
      save.disabled = true;
      try {
        const result = a ? await p.updateAssignment(a, data) : await p.createAssignment(data);
        this.close();
        this.onDone(result);
      } catch (e) {
        save.disabled = false;
        new Notice(t("assignments-modal_0008", { detail: errorDetail(e) }), 9000);
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { AssignmentModal };
