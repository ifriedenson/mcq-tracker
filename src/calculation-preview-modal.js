"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { t, tp } = require("./strings");

const STATUS_LABELS = {
  match: "calculation-preview-modal_0007",
  mismatch: "calculation-preview-modal_0008",
  error: "calculation-preview-modal_0009",
  review: "calculation-preview-modal_0010",
};

function displayValue(value) {
  if (value === undefined || value === null || value === "") return t("calculation-preview-modal_0017");
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

class CalculationPreviewModal extends QtModal {
  constructor(app, plugin, preview) {
    super(app);
    this.plugin = plugin;
    this.preview = preview || { items: [] };
    this.applying = false;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("qt-agent-review");
    contentEl.createEl("h3", { text: t("calculation-preview-modal_0003") });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("calculation-preview-modal_0011"),
    });
    const p = this.preview;
    contentEl.createEl("p", {
      cls: "qt-hint",
      text:
        `${p.checked || 0} checked · ${p.items.length} to update · ${p.unchanged || 0} already up to date` +
        `${p.mismatched ? ` · ${p.mismatched} disagree` : ""}${p.errors ? ` · ${p.errors} could not be checked` : ""}`,
    });

    this.boxes = new Map();
    for (const item of p.items || []) {
      const wrap = contentEl.createDiv({ cls: "qt-agent-file" });
      const head = wrap.createDiv({ cls: "qt-agent-file-head" });
      const box = head.createEl("input", { type: "checkbox", attr: { "aria-label": t("calculation-preview-modal_0006", { path: item.path }) } });
      box.checked = true;
      this.boxes.set(item.path, box);
      const name = head.createSpan({ cls: "qt-agent-file-name", text: item.path });
      name.title = item.path;
      const statusKey = STATUS_LABELS[item.status];
      head.createSpan({ cls: `qt-agent-status is-${item.status}`, text: statusKey ? t(statusKey) : item.status }); // i18n-allow-dynamic: statusKey is always one of the STATUS_LABELS literals above
      if (item.result && item.result.reason) {
        wrap.createDiv({ cls: "qt-hint", text: item.result.reason });
      }
      const list = wrap.createDiv({ cls: "qt-calc-changes" });
      for (const change of item.changes || []) {
        const beforeText = displayValue(change.before);
        const afterText = displayValue(change.after);
        list.createDiv({
          cls: "qt-calc-change",
          text: t("calculation-preview-modal_0012", { key: change.key, before: beforeText, after: afterText }),
        });
      }
    }

    const row = contentEl.createDiv({ cls: "qt-row" });
    const cancel = row.createEl("button", { text: t("calculation-preview-modal_0004"), cls: "qt-grow" });
    cancel.addEventListener("click", () => this.close());
    const apply = row.createEl("button", { text: t("calculation-preview-modal_0005"), cls: "mod-cta qt-grow" });
    apply.addEventListener("click", () => this.apply());
    this.applyButton = apply;
  }

  selectedPaths() {
    const out = [];
    for (const [path, box] of this.boxes || []) if (box && box.checked) out.push(path);
    return out;
  }

  async apply() {
    if (this.applying || !this.plugin || typeof this.plugin.applyCalculationPreview !== "function") return;
    const paths = this.selectedPaths();
    if (!paths.length) {
      this.close();
      return;
    }
    this.applying = true;
    if (this.applyButton) {
      this.applyButton.disabled = true;
      this.applyButton.setText(t("calculation-preview-modal_0001"));
    }
    try {
      const result = await this.plugin.applyCalculationPreview(this.preview.items, paths);
      const applied = (result && result.applied) || [];
      const conflicts = (result && result.conflicts) || [];
      const failed = (result && result.failed) || [];
      if (applied.length) {
        new Notice(tp("calculation-preview-modal_0013", applied.length), 7000);
      }
      if (conflicts.length) {
        new Notice(tp("calculation-preview-modal_0014", conflicts.length), 9000);
      }
      if (failed.length) {
        new Notice(tp("calculation-preview-modal_0015", failed.length), 9000);
      }
      this.close();
    } catch (e) {
      if (this.applyButton) {
        this.applyButton.disabled = false;
        this.applyButton.setText(t("calculation-preview-modal_0002"));
      }
      const detail = e && e.message ? e.message : e;
      new Notice(t("calculation-preview-modal_0016", { error: detail }), 10000);
    } finally {
      this.applying = false;
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = {
  CalculationPreviewModal,
};
