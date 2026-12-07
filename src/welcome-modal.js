"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice, Platform, Setting } = require("obsidian");
const { QUICK_START_URL } = require("./empty-state");
const { openExternal } = require("./settings-ui");
const { supportLinks } = require("./support");
const { t, tp } = require("./strings");
const {
  FIRST_RUN_COME_BACK,
  FIRST_RUN_TERMS,
  firstRunAnswered,
  markFirstRunAnswered,
  markFirstRunSeen,
} = require("./first-run");
const {
  WELCOME_EXAMPLE,
  WELCOME_MODULE_INFO,
  WELCOME_PRESETS,
  WELCOME_SETUP_STEPS,
  WELCOME_STEPS,
  loadWelcomeState,
  markWelcomeSeen,
  markWelcomeStep,
} = require("./welcome");

class WelcomeModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.step = 0;
    this.state = loadWelcomeState(app);
    this.firstRun = !!(options && options.firstRun === true);
  }

  onOpen() {
    this.modalEl.addClass("qt-welcome-modal");
    this.render();
  }

  onClose() {
    markWelcomeSeen(this.app, this.plugin.manifest && this.plugin.manifest.version);
    this.contentEl.empty();
  }

  finish() {
    markWelcomeSeen(this.app, this.plugin.manifest && this.plugin.manifest.version);
    this.close();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    const card = el.createDiv({ cls: "qt-welcome" });
    if (this.firstRun && this.step === 0 && !firstRunAnswered(this.app)) {
      this.renderFirstRun(card);
      return;
    }
    if (this.step === 0) {
      this.renderQuickStart(card);
      return;
    }
    card.createDiv({ cls: "qt-welcome-progress", text: this.step === 1 ? "Optional setup" : "More workflows" });
    if (this.step === 1) this.renderModules(card);
    else this.renderGuide(card);
  }

  /**
   * The first five minutes for someone who has never used Obsidian: four words
   * in plain sentences, exactly one real question, then stop for the day. The
   * rest of the guide (modules, workflows, the command surface) is not drawn
   * until that question has been answered, so nothing competes with it.
   */
  renderFirstRun(card) {
    card.createDiv({ cls: "qt-welcome-kicker", text: t("welcome-modal_0009") });
    card.createEl("h2", { text: t("welcome-modal_0010") });
    card.createEl("p", {
      cls: "qt-welcome-lead",
      text: t("welcome-modal_0011"),
    });

    const terms = card.createDiv({ cls: "qt-welcome-terms" });
    for (const entry of FIRST_RUN_TERMS) {
      const row = terms.createDiv({ cls: "qt-welcome-term" });
      row.createEl("strong", { text: entry.term });
      row.createDiv({ cls: "qt-welcome-term-plain", text: entry.plain });
    }

    const example = card.createDiv({ cls: "qt-welcome-example" });
    example.createEl("h3", { text: t("welcome-modal_0012") });
    example.createEl("p", { cls: "qt-welcome-example-question", text: WELCOME_EXAMPLE.question });
    const choices = example.createEl("ul", { cls: "qt-welcome-example-choices" });
    WELCOME_EXAMPLE.choices.forEach((choice, index) => choices.createEl("li", { text: `${"ABCD"[index]}. ${choice}` }));
    const actions = example.createDiv({ cls: "qt-welcome-actions" });
    const start = actions.createEl("button", { text: t("welcome-modal_0013"), cls: "mod-cta qt-primary qt-first-run-start" });
    start.addEventListener("click", async () => {
      start.disabled = true;
      start.setText(t("welcome-modal_0001"));
      markFirstRunAnswered(this.app);
      markFirstRunSeen(this.app);
      this.finish();
      try {
        await this.plugin.openWelcomeExample();
      } catch (e) {
        new Notice(String((e && e.message) || e) || "Could not create the example question.", 10000);
      }
    });
    example.createDiv({
      cls: "qt-welcome-hint",
      text: t("welcome-modal_0014"),
    });
    example.createEl("p", { cls: "qt-welcome-come-back", text: FIRST_RUN_COME_BACK });

    const skip = card.createDiv({ cls: "qt-welcome-links" });
    skip
      .createEl("button", { text: t("welcome-modal_0015"), cls: "qt-link" })
      .addEventListener("click", () => {
        markFirstRunSeen(this.app);
        this.finish();
      });
    skip
      .createEl("button", { text: t("welcome-modal_0016"), cls: "qt-link" })
      .addEventListener("click", () => {
        markFirstRunSeen(this.app);
        this.firstRun = false;
        this.render();
      });
  }

  renderQuickStart(card) {
    card.createDiv({ cls: "qt-welcome-kicker", text: t("welcome-modal_0017") });
    card.createEl("h2", { text: t("welcome-modal_0018") });
    card.createEl("p", {
      cls: "qt-welcome-lead",
      text: t("welcome-modal_0019"),
    });

    const setup = card.createDiv({ cls: "qt-welcome-setup" });
    WELCOME_SETUP_STEPS.forEach((step, index) => {
      const item = setup.createDiv({ cls: "qt-welcome-setup-step" });
      item.createSpan({ cls: "qt-welcome-number", text: String(index + 1) });
      const copy = item.createDiv({ cls: "qt-welcome-setup-copy" });
      copy.createEl("strong", { text: step.title });
      copy.createDiv({ cls: "qt-welcome-step-body", text: step.body });
    });

    const example = card.createDiv({ cls: "qt-welcome-example" });
    example.createEl("h3", { text: t("welcome-modal_0020") });
    example.createEl("p", { cls: "qt-welcome-example-question", text: WELCOME_EXAMPLE.question });
    const choices = example.createEl("ul", { cls: "qt-welcome-example-choices" });
    WELCOME_EXAMPLE.choices.forEach((choice, index) => choices.createEl("li", { text: `${"ABCD"[index]}. ${choice}` }));
    const exampleActions = example.createDiv({ cls: "qt-welcome-actions" });
    const exampleButton = exampleActions.createEl("button", {
      text: t("welcome-modal_0021"),
      cls: "mod-cta qt-primary",
    });
    exampleButton.addEventListener("click", async () => {
      exampleButton.disabled = true;
      exampleButton.setText(t("welcome-modal_0002"));
      this.finish();
      try {
        await this.plugin.openWelcomeExample();
      } catch (e) {
        new Notice(String((e && e.message) || e) || "Could not create the example question.", 10000);
      }
    });
    example.createDiv({
      cls: "qt-welcome-hint",
      text: t("welcome-modal_0022"),
    });

    this.renderAi(card);

    const actions = card.createDiv({ cls: "qt-welcome-actions" });
    actions.createEl("button", { text: t("welcome-modal_0023") }).addEventListener("click", () => {
      this.finish();
      this.plugin.activateView();
    });
    actions.createEl("button", { text: t("welcome-modal_0024") }).addEventListener("click", () => this.finish());
    const links = card.createDiv({ cls: "qt-welcome-links" });
    links
      .createEl("button", { text: t("welcome-modal_0025"), cls: "qt-link" })
      .addEventListener("click", () => {
        this.step = 1;
        this.render();
      });
    links
      .createEl("button", { text: t("welcome-modal_0026"), cls: "qt-link" })
      .addEventListener("click", () => {
        this.step = 2;
        this.render();
      });

    this.renderSupport(card);
  }

  renderAi(card) {
    const section = card.createDiv({ cls: "qt-welcome-ai" });
    section.createEl("h3", { text: t("welcome-modal_0027") });
    const status = section.createDiv({ cls: "qt-welcome-ai-status" });
    status.setAttr("aria-live", "polite");

    if (!Platform.isDesktopApp) {
      status.setText(t("welcome-modal_0003"));
      // A message that sends someone to Settings has to be able to open it.
      this.renderAiSettingsLink(section);
      return;
    }

    const ai = this.plugin.settings.ai || {};
    const installed = !!(ai.managedBinary || ai.binaryPath || (this.plugin.manager && this.plugin.manager.foundPath));
    if (installed) {
      status.setText(
        `OpenCode is installed${ai.installedVersion ? ` (v${ai.installedVersion})` : ""}. Add a provider key in Settings, MCQ Tracker, AI to chat.`
      );
      this.renderAiSettingsLink(section);
      return;
    }

    section.createEl("p", {
      cls: "qt-welcome-hint",
      text: t("welcome-modal_0028"),
    });
    const actions = section.createDiv({ cls: "qt-welcome-actions" });
    const install = actions.createEl("button", { text: t("welcome-modal_0029"), cls: "mod-cta qt-primary" });
    install.addEventListener("click", async () => {
      install.disabled = true;
      install.setText(t("welcome-modal_0004"));
      status.setText(t("welcome-modal_0005"));
      try {
        const result = await this.plugin.installOpenCodeFromWelcome((message) => status.setText(t("welcome-modal_0006", { message })));
        const version = result && result.version ? ` v${result.version}` : "";
        status.setText(
          result && result.already
            ? "Step 1 done: OpenCode is already installed. Step 2: open Import, then press Test OpenCode and Continue to import there (do not install again)."
            : `Step 1 done: OpenCode${version} installed. Step 2: open Import, then press Test OpenCode and Continue to import there (do not install again).`
        );
        install.setText(t("welcome-modal_0007"));
      } catch (e) {
        status.setText(`OpenCode install failed: ${String((e && e.message) || e)}`);
        install.disabled = false;
        install.setText(t("welcome-modal_0008"));
      }
    });
    actions
      .createEl("button", { text: t("welcome-modal_0030"), cls: "qt-link" })
      .addEventListener("click", () => this.plugin.openSettings());
  }

  renderAiSettingsLink(section) {
    const actions = section.createDiv({ cls: "qt-welcome-actions" });
    actions
      .createEl("button", { text: t("welcome-modal_0031") })
      .addEventListener("click", () => this.plugin.openSettings());
    actions
      .createEl("button", { text: t("welcome-modal_0032"), cls: "qt-link" })
      .addEventListener("click", () => this.plugin.openSettings());
  }

  renderSupport(card) {
    const links = supportLinks(this.plugin.settings.support);
    const support = card.createDiv({ cls: "qt-welcome-support" });
    support.createSpan({ cls: "qt-welcome-support-label", text: t("welcome-modal_0033") });
    if (links.donation) {
      support
        .createEl("button", { text: t("welcome-modal_0034"), cls: "qt-link" })
        .addEventListener("click", () => openExternal(links.donation));
    }
    support
      .createEl("button", { text: t("welcome-modal_0035"), cls: "qt-link" })
      .addEventListener("click", () => {
        this.finish();
        this.plugin.openWelcomeNote().catch(() => this.plugin.openWelcome());
      });
    support
      .createEl("button", { text: t("welcome-modal_0036"), cls: "qt-link" })
      .addEventListener("click", () => openExternal(QUICK_START_URL));
  }

  renderModules(card) {
    card.createEl("h2", { text: t("welcome-modal_0037") });
    card.createEl("p", {
      cls: "qt-welcome-lead",
      text: t("welcome-modal_0038"),
    });
    const presets = card.createDiv({ cls: "qt-welcome-presets" });
    for (const preset of WELCOME_PRESETS) {
      const button = presets.createEl("button", { cls: "qt-welcome-preset" });
      button.createEl("strong", { text: preset.label });
      button.createDiv({ cls: "qt-welcome-preset-desc", text: preset.description });
      button.addEventListener("click", async () => {
        await this.plugin.applyWelcomePreset(preset.id);
        this.render();
      });
    }

    card.createEl("h3", { text: t("welcome-modal_0039") });
    for (const info of WELCOME_MODULE_INFO) {
      new Setting(card)
        .setName(info.label)
        .setDesc(info.description)
        .addToggle((toggle) =>
          toggle.setValue(this.plugin.welcomeModuleOn(info.id)).onChange(async (value) => {
            await this.plugin.setWelcomeModule(info.id, value);
          })
        );
    }
    const row = card.createDiv({ cls: "qt-welcome-actions" });
    row.createEl("button", { text: t("welcome-modal_0040") }).addEventListener("click", () => {
      this.step = 0;
      this.render();
    });
    row.createEl("button", { text: t("welcome-modal_0041"), cls: "mod-cta qt-primary" }).addEventListener("click", () => {
      this.step = 2;
      this.render();
    });
    card
      .createEl("button", { text: t("welcome-modal_0042"), cls: "qt-link" })
      .addEventListener("click", () => this.plugin.openSettings());
  }

  renderGuide(card) {
    card.createEl("h2", { text: t("welcome-modal_0043") });
    card.createEl("p", { cls: "qt-welcome-lead", text: t("welcome-modal_0044") });
    const list = card.createDiv({ cls: "qt-welcome-steps" });
    for (const step of WELCOME_STEPS) {
      const item = list.createDiv({ cls: "qt-welcome-step" });
      const done = this.state.completed.includes(step.id);
      item.createSpan({ cls: `qt-welcome-check${done ? " is-done" : ""}`, text: done ? "Done" : "To do" });
      item.createEl("strong", { text: step.title });
      item.createDiv({ cls: "qt-welcome-step-body", text: step.body });
      item.createEl("button", { text: step.button, cls: "qt-welcome-step-button" }).addEventListener("click", () => {
        markWelcomeStep(this.app, step.id);
        this.state = loadWelcomeState(this.app);
        this.finish();
        this.runAction(step.action);
      });
    }
    const row = card.createDiv({ cls: "qt-welcome-actions" });
    row.createEl("button", { text: t("welcome-modal_0045") }).addEventListener("click", () => {
      this.step = 1;
      this.render();
    });
    row.createEl("button", { text: t("welcome-modal_0046"), cls: "mod-cta qt-primary" }).addEventListener("click", () => {
      this.finish();
      this.plugin.activateView();
    });
    row.createEl("button", { text: t("welcome-modal_0047"), cls: "qt-link" }).addEventListener("click", () => {
      this.step = 0;
      this.render();
    });
  }

  runAction(action) {
    if (action === "import") this.plugin.openPdfImport();
    else if (action === "practice") this.plugin.activateView();
    else if (action === "today") this.plugin.activateToday();
    else if (action === "card") this.plugin.openNewCard();
    else if (action === "calendar") this.plugin.activateCalendar();
    else if (action === "settings") this.plugin.openSettings();
  }
}

module.exports = {
  WelcomeModal,
};
