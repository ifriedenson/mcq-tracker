"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { summarize } = require("./agent-edit-review");
const { t, tp } = require("./strings");

/** The change status in the reader's language; unknown values pass through. */
function statusLabel(status) {
  const key = STATUS_LABELS[status] || null;
  return key ? t(key) : status; // i18n-allow-dynamic: key is always one of the STATUS_LABELS literals above
}

const STATUS_LABELS = {
  added: "agent-edit-review-modal_0007",
  modified: "agent-edit-review-modal_0008",
  deleted: "agent-edit-review-modal_0009",
};

class AgentEditReviewModal extends QtModal {
  constructor(app, plugin, changes, onDone) {
    super(app);
    this.plugin = plugin;
    this.changes = Array.isArray(changes) ? changes : [];
    this.onDone = onDone;
    this.applying = false;
    this.finished = false;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("qt-agent-review");
    contentEl.createEl("h3", { text: t("agent-edit-review-modal_0003") });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("agent-edit-review-modal_0010"),
    });
    const summary = summarize(this.changes);
    contentEl.createEl("p", {
      cls: "qt-hint",
      text: tp("agent-edit-review-modal_0011", summary.total, {
        added: summary.added,
        modified: summary.modified,
        deleted: summary.deleted,
      }),
    });

    this.boxes = new Map();
    for (const change of this.changes) {
      const wrap = contentEl.createDiv({ cls: "qt-agent-file" });
      const head = wrap.createDiv({ cls: "qt-agent-file-head" });
      const check = head.createEl("input", { type: "checkbox", attr: { "aria-label": t("agent-edit-review-modal_0012", { path: change.path }) } });
      check.checked = true;
      this.boxes.set(change.path, check);
      const label = head.createSpan({ cls: "qt-agent-file-name", text: change.path });
      label.title = change.path;
      head.createSpan({ cls: `qt-agent-status is-${change.status}`, text: statusLabel(change.status) });
      const counts = change.diff.added || change.diff.removed ? ` +${change.diff.added} -${change.diff.removed}` : "";
      if (counts) head.createSpan({ cls: "qt-agent-count", text: counts.trim() });
      const show = head.createEl("button", {
        text: t("agent-edit-review-modal_0004"),
        cls: "qt-link",
        attr: { "aria-label": t("agent-edit-review-modal_0013", { path: change.path }) },
      });
      show.addEventListener("click", () => {
        if (this.plugin && typeof this.plugin.revealChangeInNote === "function") this.plugin.revealChangeInNote(change, 0);
      });

      const details = wrap.createEl("details", { cls: "qt-agent-details" });
      details.createEl("summary", { text: change.diff.lines.length ? t("agent-edit-review-modal_0014") : t("agent-edit-review-modal_0015") });
      if (change.diff.lines.length) {
        const pre = details.createEl("pre", { cls: "qt-agent-diff" });
        for (const line of change.diff.lines) {
          const row = pre.createDiv({ cls: `qt-diff-${line.kind}` });
          const marker = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
          row.setText(`${marker}${line.text === "" ? " " : line.text}`);
        }
      }
    }

    const row = contentEl.createDiv({ cls: "qt-row" });
    const discard = row.createEl("button", { text: t("agent-edit-review-modal_0005"), cls: "qt-grow" });
    discard.addEventListener("click", () => this.close());
    const apply = row.createEl("button", { text: t("agent-edit-review-modal_0006"), cls: "mod-cta qt-grow" });
    apply.addEventListener("click", () => this.apply());
    this.applyButton = apply;
  }

  selectedPaths() {
    const out = [];
    for (const [path, box] of this.boxes || []) if (box && box.checked) out.push(path);
    return out;
  }

  async apply() {
    if (this.applying || !this.plugin || typeof this.plugin.applyAgentEdits !== "function") return;
    const paths = this.selectedPaths();
    if (!paths.length) {
      this.close();
      return;
    }
    this.applying = true;
    if (this.applyButton) {
      this.applyButton.disabled = true;
      this.applyButton.setText(t("agent-edit-review-modal_0001"));
    }
    try {
      const result = await this.plugin.applyAgentEdits(this.changes, paths);
      const applied = (result && result.applied) || [];
      const conflicts = (result && result.conflicts) || [];
      if (applied.length) {
        new Notice(tp("agent-edit-review-modal_0016", applied.length, { undo: t("cmd_ai_undo_agent_edits") }), 8000);
      }
      if (conflicts.length) {
        new Notice(tp("agent-edit-review-modal_0017", conflicts.length), 10000);
      }
      this.finished = true;
      if (this.onDone) this.onDone(result);
      this.close();
    } catch (e) {
      if (this.applyButton) {
        this.applyButton.disabled = false;
        this.applyButton.setText(t("agent-edit-review-modal_0002"));
      }
      new Notice(t("agent-edit-review-modal_0018", { detail: e && e.message ? e.message : e }), 10000);
    } finally {
      this.applying = false;
    }
  }

  onClose() {
    this.contentEl.empty();
    if (!this.finished) {
      this.finished = true;
      if (this.onDone) this.onDone({ applied: [], conflicts: [], cancelled: true });
    }
  }
}

module.exports = {
  AgentEditReviewModal,
};
