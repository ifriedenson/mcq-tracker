"use strict";
const { QtModal } = require("./a11y");
/*
 * The read-only auto-link report window. Matching and writing stay in
 * canvas-auto-link.js; this only draws the report it is given.
 */
const { Modal } = require("obsidian");
const { t, tp } = require("./strings");

class LinkReportModal extends QtModal {
  constructor(app, report) {
    super(app);
    this.report = report || { proposals: [], skipped: { existing: [], self: [], ambiguous: [], unresolved: [] }, summary: "" };
  }

  section(parent, title, rows, render) {
    const wrap = parent.createDiv({ cls: "qt-link-section" });
    wrap.createEl("h4", { text: title + " (" + rows.length + ")" });
    if (!rows.length) {
      wrap.createDiv({ cls: "qt-hint", text: t("canvas-auto-link-view_0001") });
      return;
    }
    const list = wrap.createEl("ul", { cls: "qt-link-rows" });
    for (const row of rows) list.createEl("li", { text: render(row) });
  }

  onOpen() {
    const { contentEl } = this;
    const skipped = this.report.skipped || { existing: [], self: [], ambiguous: [], unresolved: [] };
    contentEl.empty();
    contentEl.addClass("qt-link-modal");
    contentEl.createEl("h3", { text: t("canvas-auto-link-view_0002") });
    contentEl.createEl("p", { cls: "setting-item-description", text: this.report.summary });

    this.section(contentEl, t("canvas-auto-link-view_0005"), this.report.proposals, (row) => row.fromLabel + " → " + row.toLabel + " (" + row.reason + ")");
    this.section(contentEl, t("canvas-auto-link-view_0006"), skipped.ambiguous, (row) =>
      t("canvas-auto-link-view_0007", { from: row.fromLabel, title: row.title, candidates: row.candidates.join(t("canvas-auto-link-view_0008")) })
    );
    this.section(contentEl, t("canvas-auto-link-view_0009"), skipped.unresolved, (row) => t("canvas-auto-link-view_0010", { from: row.fromLabel, title: row.title }));
    this.section(contentEl, t("canvas-auto-link-view_0011"), skipped.existing, (row) => row.fromLabel + " → " + row.toLabel);
    this.section(contentEl, t("canvas-auto-link-view_0012"), skipped.self, (row) => t("canvas-auto-link-view_0013", { from: row.fromLabel, title: row.title }));

    if (!this.report.proposals.length) {
      contentEl.createDiv({ cls: "qt-hint", text: t("canvas-auto-link-view_0003") });
    }
    const done = contentEl.createEl("button", { text: t("canvas-auto-link-view_0004"), cls: "qt-done" });
    done.addEventListener("click", () => this.close());
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { LinkReportModal };
