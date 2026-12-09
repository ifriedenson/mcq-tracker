"use strict";
const { QtModal } = require("./a11y");
const { Modal } = require("obsidian");
const { localizedRelease, markWhatsNewSeen } = require("./whats-new");
const { DEFAULT_FEEDBACK_URL } = require("./support");
const { openExternal } = require("./settings-ui");
const { t, tp } = require("./strings");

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
    const release = localizedRelease(this.release);
    const card = el.createDiv({ cls: "qt-whats-new" });
    card.createDiv({
      cls: "qt-whats-new-kicker",
      text: this.automatic ? t("whats-new-modal_0008", { version: release.version }) : t("whats-new-modal_0009"),
    });
    card.createEl("h2", { text: release.title });
    card.createDiv({
      cls: "qt-whats-new-meta",
      text: t("whats-new-modal_0007", { version: release.version, date: release.date }),
    });

    const list = card.createEl("ul", { cls: "qt-whats-new-bullets" });
    for (const line of release.bullets) {
      list.createEl("li", { text: line });
    }

    const actions = card.createDiv({ cls: "qt-whats-new-actions" });
    const done = actions.createEl("button", { text: t("whats-new-modal_0001"), cls: "mod-cta" });
    done.addEventListener("click", () => this.close());
    if (!this.plugin.mcqEnabled || this.plugin.mcqEnabled()) {
      const practice = actions.createEl("button", { text: t("whats-new-modal_0002") });
      practice.addEventListener("click", () => {
        this.close();
        Promise.resolve(this.plugin.activateView()).catch(() => {});
      });
    }
    const feedback = card.createDiv({ cls: "qt-whats-new-feedback" });
    const link = feedback.createEl("a", {
      text: t("whats-new-modal_0003"),
      cls: "qt-whats-new-feedback-link",
      href: DEFAULT_FEEDBACK_URL,
      title: DEFAULT_FEEDBACK_URL,
      attr: {
        href: DEFAULT_FEEDBACK_URL,
        title: DEFAULT_FEEDBACK_URL,
        "aria-label": t("whats-new-modal_0004"),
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
      text: t("whats-new-modal_0005"),
    });
    card.createDiv({
      cls: "qt-whats-new-foot",
      text: t("whats-new-modal_0006"),
    });
  }
}

module.exports = { WhatsNewModal };
