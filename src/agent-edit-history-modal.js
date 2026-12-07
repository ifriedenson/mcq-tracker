"use strict";
const { QtModal } = require("./a11y");
const { Notice } = require("obsidian");
const { str } = require("./util");
const { t, tp } = require("./strings");

/*
 * Review and undo agent edits: every applied OpenCode review is journalled
 * with its before text, so any message's edits can be rolled back on their own
 * instead of only the latest one (which also survives a reload this way).
 */
class AgentEditHistoryModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  records() {
    if (!this.plugin || typeof this.plugin.agentEditHistory !== "function") return [];
    try {
      return this.plugin.agentEditHistory() || [];
    } catch (error) {
      return [];
    }
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("qt-agent-review");
    contentEl.createEl("h3", { text: t("agent-edit-history-modal_0002") });
    contentEl.createDiv({
      cls: "setting-item-description",
      text: t("agent-edit-history-modal_0003"),
    });
    this.list(contentEl);
  }

  list(contentEl) {
    const host = contentEl.createDiv({ cls: "qt-agent-history" });
    const records = this.records();
    if (!records.length) {
      host.createDiv({ cls: "qt-hint", text: t("agent-edit-history-modal_0004") });
      return;
    }
    for (const record of records) {
      const row = host.createDiv({ cls: "qt-agent-file" });
      const head = row.createDiv({ cls: "qt-agent-file-head" });
      head.createSpan({ cls: "qt-agent-file-name", text: tp("agent-edit-history-modal_0006", record.changes.length, { date: record.date }) });
      if (str(record.label).trim()) head.createSpan({ cls: "qt-agent-count", text: str(record.label).trim() });
      const undo = head.createEl("button", { text: t("agent-edit-history-modal_0005"), cls: "qt-link" });
      undo.setAttribute("aria-label", t("agent-edit-history-modal_0007", { date: record.date }));
      undo.addEventListener("click", async () => {
        undo.disabled = true;
        undo.setText(t("agent-edit-history-modal_0001"));
        try {
          const result = await this.plugin.undoAgentEdit(record.id);
          const skippedSuffix = result.skipped
            ? t("agent-edit-history-modal_0009", { skipped: result.skipped })
            : t("agent-edit-history-modal_0010");
          new Notice(
            result.restored
              ? tp("agent-edit-history-modal_0008", result.restored, { date: record.date }) + skippedSuffix
              : t("agent-edit-history-modal_0011"),
            9000
          );
        } catch (error) {
          new Notice(t("agent-edit-history-modal_0012", { detail: error && error.message ? error.message : error }), 10000);
        }
        this.onOpen();
      });
      const paths = row.createDiv({ cls: "qt-agent-proposal-note" });
      paths.setText(record.changes.map((change) => change.path).join(", "));
    }
  }
}

module.exports = { AgentEditHistoryModal };
