"use strict";
const { QtModal } = require("./a11y");
const { Modal } = require("obsidian");
const chatMemory = require("./chat-memory");
const { t, tp } = require("./strings");

/** Add, edit and remove the short facts kept on this device. No network, no files. */
class ChatMemoryModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    this.render();
  }

  onClose() {
    if (this.contentEl) this.contentEl.empty();
  }

  render() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: t("chat-memory-modal_0001") });
    contentEl.createDiv({
      cls: "qt-hint",
      text: t("chat-memory-modal_0002"),
    });
    const facts = chatMemory.normalizeFacts(this.plugin.settings.ai.chatMemory);
    if (!facts.length) contentEl.createDiv({ cls: "qt-hint", text: t("chat-memory-modal_0003") });
    for (const fact of facts) {
      const row = contentEl.createDiv({ cls: "qt-row" });
      const input = row.createEl("input", { type: "text", attr: { "aria-label": t("chat-memory-modal_0004") } });
      input.value = fact.text;
      const save = row.createEl("button", { text: t("chat-memory-modal_0005") });
      save.addEventListener("click", () => {
        this.plugin.updateMemoryFact(fact.id, input.value);
        this.render();
      });
      const remove = row.createEl("button", { text: t("chat-memory-modal_0006"), attr: { "aria-label": `Remove saved fact ${fact.text}` } });
      remove.addEventListener("click", () => {
        this.plugin.deleteWithUndo({ label: fact.text, remove: () => this.plugin.removeMemoryFact(fact.id), onChange: () => this.render() });
      });
    }
    const addRow = contentEl.createDiv({ cls: "qt-row" });
    const addInput = addRow.createEl("input", {
      type: "text",
      attr: { placeholder: t("chat-memory-modal_0007"), "aria-label": t("chat-memory-modal_0008") },
    });
    const add = addRow.createEl("button", { text: t("chat-memory-modal_0009") });
    add.addEventListener("click", () => {
      const result = this.plugin.rememberFact(addInput.value);
      if (result && result.ok) addInput.value = "";
      this.render();
    });
    contentEl.createDiv({
      cls: "qt-hint",
      text: `At most ${chatMemory.MAX_FACTS} facts of ${chatMemory.MAX_FACT} characters each. Nothing leaves this device.`,
    });
  }
}

module.exports = { ChatMemoryModal };
