"use strict";
const { QtModal } = require("./a11y");
const { Modal } = require("obsidian");
const { API_PRESETS } = require("./api-client");
const { resolveApiKey } = require("./secret-keys");
const { openCodeInstalled } = require("./ai-connection");
const { renderAiConnectionForm } = require("./ai-connection-form");
const { t, tp } = require("./strings");

/**
 * How ready the current settings are for the one AI-only import path.
 * "off": AI features are disabled. "no-key": Direct AI has no usable key.
 * "ready": the import can open (OpenCode supplies its own provider).
 */
function importAiState(plugin) {
  const ai = (plugin.settings && plugin.settings.ai) || {};
  if (ai.enabled !== true) return "off";
  if (typeof plugin.backend === "function" && plugin.backend() === "opencode") {
    return openCodeInstalled(plugin) ? "ready" : "opencode-missing";
  }
  const api = ai.api || {};
  const preset = API_PRESETS[api.provider] || API_PRESETS.custom;
  if (preset && preset.noKey) return "ready";
  let key = "";
  try {
    key = resolveApiKey(plugin.app, api);
  } catch (e) {
    key = "";
  }
  return key ? "ready" : "no-key";
}

/**
 * The document-to-question import is the one everyday workflow that needs AI.
 * This is where a first-time user connects it: the provider is recommended,
 * the key page opens from here, one model is chosen from the fetched list, and
 * the connection is tested before the importer opens. Paste questions stays
 * visible as the offline way forward.
 */
class AiImportHelpModal extends QtModal {
  constructor(app, plugin, state, options) {
    super(app);
    this.plugin = plugin;
    this.state = state || importAiState(plugin);
    this.options = options || {};
  }

  onOpen() {
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    if (typeof el.addClass === "function") el.addClass("qt-ai-import-help");

    el.createEl("h3", { text: t("ai-import-modal_0001") });
    el.createEl("p", {
      cls: "qt-hint",
      text:
        "Turning a PDF, PowerPoint or Word file into question notes is the one everyday step that needs AI. " +
        "Practice, timed tests, review and Today, flashcards, the calendar, assignments, and the reference and AP tools all work without it.",
    });
    if (this.options.preflight) {
      const checked = this.options.preflight;
      const pages = `${checked.pages} page${checked.pages === 1 ? "" : "s"}`;
      el.createEl("p", {
        cls: "qt-hint",
        text: `This file passed the text check (${pages}, ${checked.chars.toLocaleString()} characters). Nothing has been sent yet.`,
      });
    }
    el.createEl("p", {
      cls: "qt-hint",
      text:
        "Direct AI uses your own provider key. OpenCode is the recommended desktop setup and can be installed right here; " +
        "it keeps its own provider login and also works on phones through Direct AI. The file's text is sent to that provider, which may charge for long files.",
    });

    const form = el.createDiv({ cls: "qt-onboard-form" });
    renderAiConnectionForm(form, {
      plugin: this.plugin,
      onReady: () => {
        this.close();
        if (typeof this.options.onReady === "function") this.options.onReady();
        else this.plugin.openPdfImport();
      },
      onOffline: () => this.close(),
    });

    el.createEl("p", {
      cls: "qt-hint",
      text:
        "There is no offline PDF-to-question converter. Paste questions instead — Quick add works offline — " +
        "or import ready-made flashcards (Quizlet, Kahoot, Moodle, QTI, GIFT, CSV or Markdown). Both stay local.",
    });
    el.createEl("button", { text: t("ai-import-modal_0002") }).addEventListener("click", () => this.close());
  }
}

module.exports = {
  AiImportHelpModal,
  importAiState,
};
