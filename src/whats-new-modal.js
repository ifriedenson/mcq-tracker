"use strict";
const { QtModal } = require("./a11y");
const { Modal } = require("obsidian");
const { markWhatsNewSeen } = require("./whats-new");
const { DEFAULT_FEEDBACK_URL } = require("./support");
const { openExternal } = require("./settings-ui");

class WhatsNewModal extends QtModal {
  constructor(app, plugin, release, options) {
    super(app);
    this.plugin = plugin;
    this.release = release;
    this.automatic = !!(options && options.automatic);
  }

  onOpen() {
    this.modalEl.addClass("qt-whats-new-modal");
    this.render();
  }

  onClose() {
    markWhatsNewSeen(this.app, this.release && this.release.version);
    this.contentEl.empty();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    const release = this.release;
    const card = el.createDiv({ cls: "qt-whats-new" });
    card.createDiv({
      cls: "qt-whats-new-kicker",
      text: this.automatic ? `Updated to ${release.version}` : "What's new",
    });
    card.createEl("h2", { text: release.title });
    card.createDiv({ cls: "qt-whats-new-meta", text: `Version ${release.version} · ${release.date}` });

    const list = card.createEl("ul", { cls: "qt-whats-new-bullets" });
    for (const line of release.bullets) {
      list.createEl("li", { text: line });
    }

    const actions = card.createDiv({ cls: "qt-whats-new-actions" });
    const done = actions.createEl("button", { text: "Got it", cls: "mod-cta" });
    done.addEventListener("click", () => this.close());
    if (!this.plugin.mcqEnabled || this.plugin.mcqEnabled()) {
      const practice = actions.createEl("button", { text: "Open practice" });
      practice.addEventListener("click", () => {
        this.close();
        Promise.resolve(this.plugin.activateView()).catch(() => {});
      });
    }
    const feedback = card.createDiv({ cls: "qt-whats-new-feedback" });
    const link = feedback.createEl("a", {
      text: "Leave feedback",
      cls: "qt-whats-new-feedback-link",
      href: DEFAULT_FEEDBACK_URL,
      title: DEFAULT_FEEDBACK_URL,
      attr: {
        href: DEFAULT_FEEDBACK_URL,
        title: DEFAULT_FEEDBACK_URL,
        "aria-label": "Leave feedback (opens the feedback form in your browser)",
        target: "_blank",
        rel: "noopener noreferrer",
      },
    });
    link.addEventListener("click", (ev) => {
      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
      openExternal(DEFAULT_FEEDBACK_URL);
    });
    feedback.createSpan({
      cls: "qt-whats-new-feedback-note",
      text: "Opens the feedback form in your browser; nothing is sent unless you submit it.",
    });
    card.createDiv({
      cls: "qt-whats-new-foot",
      text: "Reopen this from the command palette with Show what's new.",
    });
  }
}

module.exports = { WhatsNewModal };
