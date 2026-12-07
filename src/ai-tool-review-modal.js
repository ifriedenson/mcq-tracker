"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { proposalPreview } = require("./ai-tools");
const { t, tp } = require("./strings");

const TOOL_LABELS = {
  create_question: "ai-tool-review-modal_0008",
  create_card: "ai-tool-review-modal_0009",
  update_section: "ai-tool-review-modal_0010",
};

class AiToolReviewModal extends QtModal {
  constructor(app, plugin, proposals, options) {
    super(app);
    this.plugin = plugin;
    this.proposals = Array.isArray(proposals) ? proposals : [];
    this.boxes = [];
    this.applying = false;
    this.onDone = options && typeof options.onDone === "function" ? options.onDone : null;
    this.finished = false;
  }

  /** Report the review result once, whether it was applied, discarded or closed. */
  finish(outcome) {
    if (this.finished) return;
    this.finished = true;
    if (this.onDone) this.onDone(outcome);
  }

  onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass("qt-agent-review");
    el.createEl("h3", { text: t("ai-tool-review-modal_0003") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("ai-tool-review-modal_0004"),
    });
    for (const proposal of this.proposals) {
      const box = el.createDiv({ cls: "qt-agent-file" });
      const head = box.createDiv({ cls: "qt-agent-file-head" });
      const toolKey = TOOL_LABELS[proposal.tool];
      const toolLabel = toolKey ? t(toolKey) : proposal.tool; // i18n-allow-dynamic: toolKey is always one of the TOOL_LABELS literals above
      const check = head.createEl("input", { type: "checkbox", attr: { "aria-label": t("ai-tool-review-modal_0011", { tool: toolLabel }) } });
      check.checked = true;
      this.boxes.push({ check, proposal });
      head.createSpan({ cls: "qt-agent-file-name", text: toolLabel });
      if (proposal.tool === "update_section") head.createSpan({ cls: "qt-hint", text: proposal.path });
      const details = box.createEl("details", { cls: "qt-agent-details", open: "" });
      details.createEl("summary", { text: t("ai-tool-review-modal_0005") });
      details.createEl("pre", { cls: "qt-agent-diff", text: proposalPreview(proposal) });
    }
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("ai-tool-review-modal_0006"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    this.applyButton = row.createEl("button", { text: t("ai-tool-review-modal_0007"), cls: "mod-cta qt-grow" });
    this.applyButton.addEventListener("click", () => this.apply());
    this.statusEl = el.createDiv({ cls: "qt-hint" });
  }

  async apply() {
    if (this.applying || !this.plugin || typeof this.plugin.applyByokToolProposals !== "function") return;
    const selected = this.boxes.filter((item) => item.check && item.check.checked).map((item) => item.proposal);
    if (!selected.length) {
      this.finish({ applied: 0, declined: this.proposals.length, errors: [], cancelled: true });
      this.close();
      return;
    }
    this.applying = true;
    this.applyButton.disabled = true;
    this.applyButton.setText(t("ai-tool-review-modal_0001"));
    try {
      const result = await this.plugin.applyByokToolProposals(selected);
      if (result.created || result.updated) {
        new Notice(tp("ai-tool-review-modal_0012", result.created + result.updated), 7000);
      }
      if (result.errors && result.errors.length) {
        new Notice(tp("ai-tool-review-modal_0014", result.errors.length, { error: result.errors[0] }), 10000);
      }
      const applied = Math.max(0, Number(result.created) || 0) + Math.max(0, Number(result.updated) || 0);
      this.finish({
        applied,
        declined: Math.max(0, this.proposals.length - selected.length),
        errors: result.errors || [],
        cancelled: false,
      });
      this.close();
    } catch (e) {
      this.applyButton.disabled = false;
      this.applyButton.setText(t("ai-tool-review-modal_0002"));
      if (this.statusEl) this.statusEl.setText(e && e.message ? e.message : String(e));
    } finally {
      this.applying = false;
    }
  }

  onClose() {
    this.contentEl.empty();
    this.finish({ applied: 0, declined: this.proposals.length, errors: [], cancelled: true });
  }
}

module.exports = {
  AiToolReviewModal,
};
