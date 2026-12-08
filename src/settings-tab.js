"use strict";
const { Notice, Platform, PluginSettingTab, SecretComponent, Setting, setIcon } = require("obsidian");
const { FILTER_FIELDS, FOLDER_AUTO_MAX } = require("./constants");
const { API_PRESETS, ApiClient, friendlyApiError } = require("./api-client");
const { localModelGuide } = require("./local-models");
const { errorDetail, str } = require("./util");
const { OPENCODE_REPO, PROVIDERS } = require("./opencode-manager");
const { normalizeConcurrency } = require("./overnight-checks");
const { HEALTH_TIMEOUT_MS } = require("./opencode-client");
const { fvals, hasFilters } = require("./filters");
const { NameModal } = require("./modals");
const { renderCalendarSettings } = require("./calendar-settings");
const { renderLocalEventsSettings, renderNoteReviewSettings, renderReviewCalendarSettings, renderStudyStatsSettings } = require("./review-settings");
const { renderReviewSidebarSettings } = require("./review-sidebar-settings");
const { renderPomodoroSettings } = require("./pomodoro-settings");
const { CARDS_TABS, renderCardsSettings } = require("./cards-settings");
const { renderDailySettings } = require("./daily-quiz-settings");
const { normalizeQuickAdaptive } = require("./adaptive-session");
const { formatNoteSets, normalizeNoteReview, parseNoteSets } = require("./note-review");
const { normalizeExamReadyPasses } = require("./view-helpers");
const { normalizeSpacedEverything } = require("./spaced-everything");
const { formatCourseDays, parseCourseDays } = require("./study-status");
const { GLOBAL_TABS, renderGlobalSettings } = require("./settings-global");
const { SETTINGS_PAGE_BY_ID, pageForModule, settingsCategoriesFor, settingsPageVisible } = require("./settings-categories");
const { REFERENCE_TABS, renderReferenceSettings } = require("./reference-settings");
const { ASSIGNMENTS_TABS, renderAssignmentsSettings } = require("./assignments-settings");
const { openExternal, renderSettingsTabs } = require("./settings-ui");
const { connectionProblem, ensureOpenCodeClient, openCodeProblem } = require("./ai-connection");
const { STUDY_TOOL_SETTINGS_BY_ID, STUDY_TOOL_SETTINGS_MODULES, renderStudyToolSettings } = require("./study-tool-settings");
const { STUDY_MODE_LABELS, STUDY_SKIN_LABELS, normalizeStudyMode, normalizeStudySkin } = require("./study-skin");
const { TUTOR_COMMANDS, TUTOR_ROLES, normalizeTutorRole } = require("./tutor-presets");
const { STARTER_STUDY_COMMANDS, parseStudyCommandsText, studyCommandsText } = require("./study-commands");
const { commandModelsText, parseCommandModelsText } = require("./chat-models");
const chatSkills = require("./chat-skills");
const chatPricing = require("./chat-pricing");
const { DEFAULT_THINK_FIRST_SECONDS, MAX_THINK_FIRST_SECONDS, MIN_THINK_FIRST_SECONDS, normalizeThinkFirstSeconds } = require("./think-first");
const { normalizeAiContext } = require("./ai-context");
const { AI_FEATURES, CAPABILITY_LABELS } = require("./ai-service");
const { normalizePanelModels, normalizeVerificationMode, panelModelChoices } = require("./answer-verification");

/** The saved panel size as 2 or 3; an install from 1.301.12 defaults to three. */
function savedPanelSize(ai) {
  const size = Number(ai && ai.verifyPanelSize);
  return size === 2 ? 2 : 3;
}
const { SAME_DAY_NOTE } = require("./fsrs");
const { hasSecretStorage, readSecretValue, selectApiSecret, selectPasswordSecret, storeSecretValue, OPENCODE_PASSWORD_SECRET } = require("./secret-keys");
const { t, tp } = require("./strings");

const SETTINGS_MODULES = [
  { id: "global", labelKey: "settings-tab_0221", get label() { return t("settings-tab_0221"); }, icon: "settings" },
  { id: "mcq", labelKey: "settings-tab_0222", get label() { return t("settings-tab_0222"); }, icon: "list-checks" },
  { id: "cards", labelKey: "settings-tab_0223", get label() { return t("settings-tab_0223"); }, icon: "layers" },
  { id: "calendar", labelKey: "settings-tab_0224", get label() { return t("settings-tab_0224"); }, icon: "graduation-cap" },
  ...STUDY_TOOL_SETTINGS_MODULES,
  { id: "note-review", labelKey: "settings-tab_0225", get label() { return t("settings-tab_0225"); }, icon: "repeat" },
  { id: "review-sidebar", labelKey: "settings-tab_0226", get label() { return t("settings-tab_0226"); }, icon: "calendar-check" },
  { id: "review-calendar", labelKey: "settings-tab_0227", get label() { return t("settings-tab_0227"); }, icon: "calendar-clock" },
  { id: "study-stats", labelKey: "settings-tab_0228", get label() { return t("settings-tab_0228"); }, icon: "bar-chart-3" },
  { id: "local-events", labelKey: "settings-tab_0229", get label() { return t("settings-tab_0229"); }, icon: "calendar-plus" },
  { id: "pomodoro", labelKey: "settings-tab_0230", get label() { return t("settings-tab_0230"); }, icon: "timer" },
  { id: "assignments", labelKey: "settings-tab_0231", get label() { return t("settings-tab_0231"); }, icon: "clipboard-list" },
  { id: "reference", labelKey: "settings-tab_0232", get label() { return t("settings-tab_0232"); }, icon: "book-open" },
];

const MCQ_TABS = [
  { id: "practice", labelKey: "settings-tab_0233", get label() { return t("settings-tab_0233"); }, icon: "play" },
  { id: "review", labelKey: "settings-tab_0234", get label() { return t("settings-tab_0234"); }, icon: "repeat" },
  { id: "daily", labelKey: "settings-tab_0235", get label() { return t("settings-tab_0235"); }, icon: "sun" },
  { id: "ai", labelKey: "settings-tab_0236", get label() { return t("settings-tab_0236"); }, icon: "sparkles" },
  { id: "about", labelKey: "settings-tab_0237", get label() { return t("settings-tab_0237"); }, icon: "info" },
];

/* --------------------------------------------------------------- settings */

/**
 * The compact settings navigation is a phone layout. Tablets keep the desktop
 * page list and content column: Platform.isPhone is false on an iPad. Older
 * API builds without isPhone fall back to the phone layout unless they expose
 * isTablet, so a tablet is never mistaken for a phone there.
 */
function usesPhoneSettingsLayout() {
  if (Platform.isMobile !== true) return false;
  if (typeof Platform.isPhone === "boolean") return Platform.isPhone;
  return Platform.isTablet !== true;
}

class QuestionTrackerSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.activeModule = "global";
    this.activePage = "global";
    this.activeGlobalTab = "modules";
    this.activeMcqTab = "practice";
    this.activeCardsTab = "decks";
    this.activeCalendarTab = "about";
    this.activeAssignmentsTab = "grading";
    this.activeReferenceTab = "tools";
  }

  display() {
    const rootEl = this.containerEl;
    const st = this.plugin.settings;
    if (typeof rootEl.addClass === "function") rootEl.addClass("qt-ui");
    rootEl.empty();

    const visibleCategories = settingsCategoriesFor(this.plugin);
    let page = this.currentPage();
    if (!visibleCategories.some((category) => category.pages.some((entry) => entry.id === page.id))) {
      this.activePage = visibleCategories.some((category) => category.pages.some((entry) => entry.id === "global"))
        ? "global"
        : visibleCategories[0].pages[0].id;
      page = this.currentPage();
    }
    this.activeModule = page.module;
    if (page.tab) this.activeMcqTab = page.tab;

    const containerEl = this.renderModuleNav(rootEl, visibleCategories).body;

    if (this.activeModule === "global") {
      renderGlobalSettings(
        containerEl,
        this.plugin,
        () => this.display(),
        this.activeGlobalTab,
        (id) => {
          this.activeGlobalTab = id;
          this.display();
        },
        (moduleId) => this.openPage(pageForModule(moduleId))
      );
      return;
    }

    if (this.activeModule === "cards") {
      renderCardsSettings(
        containerEl,
        this.plugin,
        () => this.display(),
        this.activeCardsTab,
        (id) => {
          this.activeCardsTab = id;
          this.display();
        }
      );
      return;
    }

    if (this.activeModule === "calendar") {
      renderCalendarSettings(
        containerEl,
        this.plugin,
        () => this.display(),
        this.activeCalendarTab,
        (id) => {
          this.activeCalendarTab = id;
          this.display();
        }
      );
      return;
    }

    if (STUDY_TOOL_SETTINGS_BY_ID[this.activeModule]) {
      renderStudyToolSettings(containerEl, this.plugin, () => this.display(), this.activeModule);
      return;
    }

    if (this.activeModule === "note-review") {
      renderNoteReviewSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "review-sidebar") {
      renderReviewSidebarSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "review-calendar") {
      renderReviewCalendarSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "study-stats") {
      renderStudyStatsSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "local-events") {
      renderLocalEventsSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "pomodoro") {
      renderPomodoroSettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeModule === "assignments") {
      renderAssignmentsSettings(
        containerEl,
        this.plugin,
        () => this.display(),
        this.activeAssignmentsTab,
        (id) => {
          this.activeAssignmentsTab = id;
          this.display();
        }
      );
      return;
    }

    if (this.activeModule === "reference") {
      renderReferenceSettings(
        containerEl,
        this.plugin,
        () => this.display(),
        this.activeReferenceTab,
        (id) => {
          this.activeReferenceTab = id;
          this.display();
        }
      );
      return;
    }

    if (!this.plugin.mcqEnabled()) {
      containerEl.createEl("p", {
        cls: "setting-item-description",
        text: t("settings-tab_0238"),
      });
    }
    if (this.activeMcqTab === "about") {
      this.renderAbout(containerEl);
      return;
    }

    if (this.activeMcqTab === "daily") {
      renderDailySettings(containerEl, this.plugin, () => this.display());
      return;
    }

    if (this.activeMcqTab === "practice") {

    new Setting(containerEl)
      .setName(t("settings-tab_0014"))
      .setDesc(t("settings-tab_0015"))
      .addText((field) =>
        field.setPlaceholder(t("settings-tab_0016")).setValue(st.questionFolder).onChange(async (v) => {
          st.questionFolder = v;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0017"))
      .setDesc(t("settings-tab_0018"))
      .addButton((b) => b.setButtonText(t("settings-tab_0019")).onClick(() => this.plugin.exportQuestionFolderCommand()))
      .addButton((b) =>
        b.setButtonText(t("settings-tab_0020")).onClick(async () => {
          try {
            await this.plugin.importStudyBundleCommand();
          } catch (e) {
            new Notice(t("settings-tab_0261", { error: str(e && e.message ? e.message : e) }), 10000);
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0021"))
      .setDesc(t("settings-tab_0022", { FOLDER_AUTO_MAX }))
      .addDropdown((d) =>
        d
          .addOptions({ auto: "Auto", buttons: "Buttons", search: "Search box" })
          .setValue(st.folderFilterStyle)
          .onChange(async (v) => {
            st.folderFilterStyle = v;
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    }

    if (this.activeMcqTab === "review") {
    new Setting(containerEl)
      .setName(t("settings-tab_0023"))
      .setDesc(t("settings-tab_0024"))
      .addText((field) =>
        field.setValue(st.intervals.join(", ")).onChange(async (v) => {
          const nums = v.split(",").map((x) => parseInt(x.trim(), 10)).filter((n) => n > 0);
          if (nums.length) {
            st.intervals = nums;
            await this.plugin.save();
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0025"))
      .setDesc(t("settings-tab_0026"))
      .addText((field) =>
        field.setValue(String(st.historyLimit || 500)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (Number.isFinite(n)) {
            st.historyLimit = Math.max(100, Math.min(5000, n));
            await this.plugin.save();
            this.plugin.refreshViews();
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0027"))
      .setDesc(t("settings-tab_0028"))
      .addText((field) =>
        field.setValue(String(st.knownDays || 14)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (n > 0) {
            st.knownDays = n;
            await this.plugin.save();
            this.plugin.refreshViews();
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0029"))
      .setDesc(t("settings-tab_0030"))
      .addText((field) =>
        field.setValue(String((st.dueQueue && st.dueQueue.dailyCap) || 0)).onChange(async (v) => {
          const n = Math.max(0, Math.min(500, parseInt(v, 10) || 0));
          st.dueQueue = { ...(st.dueQueue || {}), dailyCap: n };
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0031"))
      .setDesc(t("settings-tab_0032"))
      .addText((field) =>
        field
          .setPlaceholder(t("settings-tab_0033"))
          .setValue(formatCourseDays(st.knownDaysByCourse))
          .onChange(async (v) => {
            st.knownDaysByCourse = parseCourseDays(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0034"))
      .setDesc(t("settings-tab_0035"))
      .addText((field) =>
        field.setValue(String(st.leechThreshold || 0)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (Number.isFinite(n) && n >= 0) {
            st.leechThreshold = Math.min(50, n);
            await this.plugin.save();
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0036"))
      .setDesc(t("settings-tab_0037"))
      .addDropdown((d) =>
        d
          .addOptions({ flag: "Flag only", suspend: "Flag and suspend" })
          .setValue(st.leechAction === "suspend" ? "suspend" : "flag")
          .onChange(async (v) => {
            st.leechAction = v === "suspend" ? "suspend" : "flag";
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0038"))
      .setDesc(t("settings-tab_0039")
      )
      .addToggle((field) =>
        field.setValue(st.needsFixing === true).onChange(async (v) => {
          st.needsFixing = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0040"))
      .setDesc(t("settings-tab_0041"))
      .addButton((b) => b.setButtonText(t("settings-tab_0042")).onClick(() => this.plugin.openStudyStatusManager()));

    new Setting(containerEl)
      .setName(t("settings-tab_0043"))
      .setDesc(
        "Simple ladder uses fixed intervals. FSRS schedules each question from an estimated memory state and your target recall. " +
          "FSRS is optional and off by default; switching it on never rewrites an existing next review date until that question is next reviewed. " + SAME_DAY_NOTE
      )
      .addDropdown((d) =>
        d
          .addOptions({ ladder: "Simple ladder (default)", fsrs: "FSRS (memory model)" })
          .setValue(st.scheduler)
          .onChange(async (v) => {
            if (v === "fsrs" && st.scheduler !== "fsrs") {
              const ok = await this.plugin.askConfirm(
                "Use FSRS scheduling?",
                "FSRS is an optional memory-model scheduler. The first time a question is reviewed, its saved history is replayed to build an FSRS state. Existing next review dates are not changed until that review.\n\nSwitching back to the simple ladder is lossless: FSRS state is kept in the note and the ladder resumes from your streak.",
                "Use FSRS"
              );
              if (!ok) {
                this.display();
                return;
              }
            }
            st.scheduler = v;
            await this.plugin.save();
            this.display();
            this.plugin.refreshViews();
          })
      );

    if (st.scheduler === "fsrs") {
      new Setting(containerEl)
        .setName(t("settings-tab_0044"))
        .setDesc(t("settings-tab_0045"))
        .addDropdown((d) =>
          d
            .addOptions({ "0.85": "85%", "0.9": "90%", "0.95": "95%" })
            .setValue(String(st.fsrsRetention))
            .onChange(async (v) => {
              st.fsrsRetention = Number(v) || 0.9;
              await this.plugin.save();
              this.plugin.refreshViews();
            })
        );
      const fitPanel = containerEl.createDiv({ cls: "qt-settings-card" });
      const plugin = this.plugin;
      const drawRetentionFit = (reports) => {
        fitPanel.empty();
        fitPanel.createEl("h3", { text: t("settings-tab_0239") });
        fitPanel.createEl("p", {
          cls: "setting-item-description",
          text: t("settings-tab_0240"),
        });
        const rows = (Array.isArray(reports) ? reports : []).filter((row) => row && (row.reviews > 0 || row.custom));
        if (!rows.length) {
          fitPanel.createEl("p", { cls: "setting-item-description", text: t("settings-tab_0241") });
          return;
        }
        for (const report of rows) {
          const label = t("settings-tab_0287", { reviews: report.reviews, cards: report.cards, current: Number(report.current).toFixed(2) });
          const setting = new Setting(fitPanel)
            .setName(report.deck)
            .setDesc(report.accepted ? t("settings-tab_0288", { label, suggested: Number(report.recommended).toFixed(2) }) : report.reason ? t("settings-tab_0289", { label, reason: report.reason }) : label);
          if (report.accepted) {
            setting.addButton((b) =>
              b.setButtonText(t("settings-tab_0262", { value: Number(report.recommended).toFixed(2) })).setCta().onClick(async () => {
                await plugin.applyFsrsRetention(report.deck, report.recommended);
                drawRetentionFit(plugin.fsrsRetentionReports());
              })
            );
          }
          if (report.custom) {
            setting.addButton((b) =>
              b.setButtonText(t("settings-tab_0046")).setWarning().onClick(async () => {
                await plugin.resetFsrsRetention(report.deck);
                drawRetentionFit(plugin.fsrsRetentionReports());
              })
            );
          }
        }
      };
      new Setting(containerEl)
        .setName(t("settings-tab_0047"))
        .setDesc(t("settings-tab_0048"))
        .addButton((b) => b.setButtonText(t("settings-tab_0049")).onClick(() => drawRetentionFit(plugin.fsrsRetentionReports())));
      fitPanel.createEl("p", { cls: "setting-item-description", text: t("settings-tab_0242") });
      containerEl.createEl("p", {
        cls: "setting-item-description",
        text: t("settings-tab_0243"),
      });
    }

    new Setting(containerEl)
      .setName(t("settings-tab_0050"))
      .setDesc(t("settings-tab_0051"))
      .addText((field) =>
        field.setValue(st.errorTypes.join(", ")).onChange(async (v) => {
          const list = v.split(",").map((x) => x.trim()).filter(Boolean);
          if (list.length) {
            st.errorTypes = list;
            await this.plugin.save();
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0052"))
      .setDesc(t("settings-tab_0053"))
      .addText((field) =>
        field.setValue(st.confidenceLabels.join(", ")).onChange(async (v) => {
          const list = v.split(",").map((x) => x.trim()).filter(Boolean);
          if (list.length === 3) {
            st.confidenceLabels = list;
            await this.plugin.save();
          }
        })
      );
    }

    if (this.activeMcqTab === "practice") {
    const adaptive = normalizeQuickAdaptive(st.quickAdaptive);
    new Setting(containerEl)
      .setName(t("settings-tab_0054"))
      .setDesc(t("settings-tab_0055"))
      .addToggle((field) =>
        field.setValue(adaptive.enabled).onChange(async (v) => {
          st.quickAdaptive = { ...adaptive, enabled: v };
          await this.plugin.save();
          this.plugin.refreshViews();
          this.display();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0056"))
      .setDesc(t("settings-tab_0057"))
      .addText((field) => {
        field.inputEl.type = "number";
        field.setValue(String(adaptive.minMinutes)).onChange(async (v) => {
          st.quickAdaptive = normalizeQuickAdaptive({ ...adaptive, minMinutes: v });
          await this.plugin.save();
        });
      })
      .addText((field) => {
        field.inputEl.type = "number";
        field.setValue(String(adaptive.maxMinutes)).onChange(async (v) => {
          st.quickAdaptive = normalizeQuickAdaptive({ ...adaptive, maxMinutes: v });
          await this.plugin.save();
        });
      })
      .addText((field) => {
        field.inputEl.type = "number";
        field.setValue(String(adaptive.minCount)).onChange(async (v) => {
          st.quickAdaptive = normalizeQuickAdaptive({ ...adaptive, minCount: v });
          await this.plugin.save();
        });
      })
      .addText((field) => {
        field.inputEl.type = "number";
        field.setValue(String(adaptive.maxCount)).onChange(async (v) => {
          st.quickAdaptive = normalizeQuickAdaptive({ ...adaptive, maxCount: v });
          await this.plugin.save();
        });
      });

    new Setting(containerEl)
      .setName(t("settings-tab_0058"))
      .setDesc(t("settings-tab_0059"))
      .addDropdown((d) => {
        for (const [id, label] of Object.entries(STUDY_SKIN_LABELS)) d.addOption(id, label);
        d.setValue(normalizeStudySkin(st.studySkin))
          .onChange(async (v) => {
            st.studySkin = normalizeStudySkin(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          });
      });

    new Setting(containerEl)
      .setName(t("settings-tab_0060"))
      .setDesc(t("settings-tab_0061"))
      .addDropdown((d) => {
        for (const [id, label] of Object.entries(STUDY_MODE_LABELS)) d.addOption(id, label);
        d.setValue(normalizeStudyMode(st.studyMode))
          .onChange(async (v) => {
            st.studyMode = normalizeStudyMode(v);
            await this.plugin.save();
          });
      });

    new Setting(containerEl).setName(t("settings-tab_0062")).setHeading();
    const noteReview = normalizeNoteReview(st.noteReview);
    new Setting(containerEl)
      .setName(t("settings-tab_0063"))
      .setDesc(t("settings-tab_0064"))
      .addToggle((field) =>
        field.setValue(noteReview.enabled).onChange(async (v) => {
          st.noteReview = normalizeNoteReview({ ...noteReview, enabled: v });
          await this.plugin.save();
          this.plugin.refreshNoteReviewStatus();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0065"))
      .setDesc(t("settings-tab_0066"))
      .addTextArea((field) => {
        field.setValue(formatNoteSets(noteReview.sets)).setPlaceholder(t("settings-tab_0067"));
        field.inputEl.rows = 4;
        field.onChange(async (v) => {
          st.noteReview = normalizeNoteReview({ ...noteReview, sets: parseNoteSets(v) });
          await this.plugin.save();
          this.plugin.refreshNoteReviewStatus();
        });
      });

    new Setting(containerEl).setName(t("settings-tab_0068")).setHeading();
    const spaced = normalizeSpacedEverything(st.spacedEverything);
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0244"),
    });
    new Setting(containerEl)
      .setName(t("settings-tab_0069"))
      .setDesc(t("settings-tab_0070"))
      .addToggle((field) =>
        field.setValue(spaced.enabled).onChange(async (v) => {
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, enabled: v });
          await this.plugin.save();
          this.plugin.refreshNoteReviewStatus();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0071"))
      .setDesc(t("settings-tab_0072"))
      .addText((field) =>
        field.setValue(String(spaced.defaultInterval)).onChange(async (v) => {
          const n = Number(v);
          if (!Number.isFinite(n)) return;
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, defaultInterval: n });
          await this.plugin.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0073"))
      .setDesc(t("settings-tab_0074"))
      .addText((field) =>
        field.setValue(String(spaced.defaultEase)).onChange(async (v) => {
          const n = Number(v);
          if (!Number.isFinite(n)) return;
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, defaultEase: n });
          await this.plugin.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0075"))
      .setDesc(t("settings-tab_0076"))
      .addText((field) =>
        field.setValue(spaced.captureFolder).setPlaceholder(t("settings-tab_0077")).onChange(async (v) => {
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, captureFolder: v });
          await this.plugin.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0078"))
      .setDesc(t("settings-tab_0079"))
      .addText((field) =>
        field.setValue(spaced.titleTemplate).onChange(async (v) => {
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, titleTemplate: v });
          await this.plugin.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings-tab_0080"))
      .setDesc(t("settings-tab_0081"))
      .addTextArea((field) => {
        field.setValue(spaced.noteTemplate).setPlaceholder(t("settings-tab_0082"));
        field.inputEl.rows = 4;
        field.onChange(async (v) => {
          st.spacedEverything = normalizeSpacedEverything({ ...spaced, noteTemplate: v });
          await this.plugin.save();
        });
      });

    new Setting(containerEl)
      .setName(t("settings-tab_0083"))
      .setDesc(t("settings-tab_0084"))
      .addDropdown((d) =>
        d
          .addOption("wrong", t("settings-tab_0001"))
          .addOption("show", t("settings-tab_0002"))
          .addOption("hide", t("settings-tab_0003"))
          .setValue(st.explanationDefault)
          .onChange(async (v) => {
            st.explanationDefault = v;
            await this.plugin.save();
          })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0085"))
      .setDesc(t("settings-tab_0086")
      )
      .addToggle((field) =>
        field.setValue(st.closedBook === true).onChange(async (v) => {
          st.closedBook = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0087"))
      .setDesc(t("settings-tab_0088")
      )
      .addToggle((field) =>
        field.setValue(st.distractionFreePractice !== false).onChange(async (v) => {
          st.distractionFreePractice = v === true;
          await this.plugin.save();
          this.plugin.syncPracticeFullscreen();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0089"))
      .setDesc(t("settings-tab_0090")
      )
      .addToggle((field) =>
        field.setValue(st.mobilePracticeView !== false).onChange(async (v) => {
          st.mobilePracticeView = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0091"))
      .setDesc(t("settings-tab_0092")
      )
      .addToggle((field) =>
        field.setValue(st.examReady === true).onChange(async (v) => {
          st.examReady = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0093"))
      .setDesc(t("settings-tab_0094"))
      .addText((field) => {
        field.inputEl.type = "number";
        field.setValue(String(st.examReadyPasses)).onChange(async (v) => {
          if (String(v).trim() === "") return;
          st.examReadyPasses = normalizeExamReadyPasses(v);
          await this.plugin.save();
          this.plugin.refreshViews();
        });
      });

    new Setting(containerEl)
      .setName(t("settings-tab_0095"))
      .setDesc(t("settings-tab_0096")
      )
      .addToggle((field) =>
        field.setValue(st.hints === true).onChange(async (v) => {
          st.hints = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0097"))
      .setDesc(t("settings-tab_0098")
      )
      .addToggle((field) =>
        field.setValue(st.inlineQuizResults === true).onChange(async (v) => {
          st.inlineQuizResults = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0099"))
      .setDesc(t("settings-tab_0100")
      )
      .addToggle((field) =>
        field.setValue(st.inlineQuizReorder === true).onChange(async (v) => {
          st.inlineQuizReorder = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0101"))
      .setDesc(t("settings-tab_0102")
      )
      .addToggle((field) =>
        field.setValue(st.inlineQuizNumeric === true).onChange(async (v) => {
          st.inlineQuizNumeric = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0103"))
      .setDesc(t("settings-tab_0104")
      )
      .addToggle((field) =>
        field.setValue(st.inlineQuizSharedChoice === true).onChange(async (v) => {
          st.inlineQuizSharedChoice = v === true;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0105"))
      .setDesc(t("settings-tab_0106"))
      .addDropdown((d) =>
        d
          .addOptions({ study: "Study (show answers)", answer: "Answer (grade clicks)" })
          .setValue(st.examBlockMode === "answer" ? "answer" : "study")
          .onChange(async (v) => {
            st.examBlockMode = v === "answer" ? "answer" : "study";
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );

    new Setting(containerEl)
      .setName(t("settings-tab_0107"))
      .setDesc(t("settings-tab_0108"))
      .addToggle((field) =>
        field.setValue(st.autoPauseOnMobile).onChange(async (v) => {
          st.autoPauseOnMobile = v;
          await this.plugin.save();
        })
      );
    }

    if (this.activeMcqTab === "ai") {
    const ai = st.ai;
    containerEl.addClass("qt-agent-settings");
    const card = (title, desc) => {
      const el = containerEl.createDiv({ cls: "qt-settings-card qt-agent-settings-card" });
      el.createEl("h3", { text: title });
      if (desc) el.createEl("p", { cls: "setting-item-description qt-agent-settings-desc", text: desc });
      return el;
    };
    let section = card("Study agent", "Turn the assistant on, choose its default voice, and set the pace of a session.");
    new Setting(section)
      .setName(t("settings-tab_0109"))
      .setDesc(t("settings-tab_0110"))
      .addToggle((field) =>
        field.setValue(ai.enabled).onChange(async (v) => {
          ai.enabled = v;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0111"))
      .setDesc(t("settings-tab_0112"))
      .addDropdown((d) => {
        for (const role of TUTOR_ROLES) d.addOption(role.id, role.label);
        d.setValue(normalizeTutorRole(ai.tutorRole)).onChange(async (v) => {
          ai.tutorRole = normalizeTutorRole(v);
          await this.plugin.save();
        });
      });
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0245", { commands: TUTOR_COMMANDS.map((c) => `/${c.id}`).join(", ") }),
    });
    section = card("Commands and skills", "Reusable prompts and optional instructions the Study agent can load. All of these stay off until you use them.");
    new Setting(section)
      .setName(t("settings-tab_0113"))
      .setDesc(t("settings-tab_0114"))
      .addTextArea((field) =>
        field
          .setPlaceholder(t("settings-tab_0115"))
          .setValue(studyCommandsText(ai.studyCommands))
          .onChange(async (v) => {
            ai.studyCommands = parseStudyCommandsText(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    new Setting(section)
      .setName(t("settings-tab_0116"))
      .setDesc(t("settings-tab_0117"))
      .addText((field) =>
        field
          .setPlaceholder(chatSkills.DEFAULT_SKILLS_FOLDER)
          .setValue(ai.skillsFolder || chatSkills.DEFAULT_SKILLS_FOLDER)
          .onChange(async (v) => {
            ai.skillsFolder = chatSkills.normalizeSkillsFolder(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    new Setting(section)
      .setName(t("settings-tab_0118"))
      .setDesc(t("settings-tab_0119"))
      .addButton((b) =>
        b.setButtonText(t("settings-tab_0120")).onClick(async () => {
          ai.studyCommands = STARTER_STUDY_COMMANDS.map((command) => ({ ...command }));
          await this.plugin.save();
          this.display();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0121"))
      .setDesc(t("settings-tab_0122"))
      .addTextArea((field) =>
        field
          .setPlaceholder(t("settings-tab_0123"))
          .setValue(commandModelsText(ai.commandModels))
          .onChange(async (v) => {
            ai.commandModels = parseCommandModelsText(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    section = card("Session pacing and checks", "Optional guardrails for how quickly a chat can send and how AI-written answers are checked.");
    new Setting(section)
      .setName(t("settings-tab_0124"))
      .setDesc(t("settings-tab_0125", { DEFAULT_THINK_FIRST_SECONDS }))
      .addToggle((field) =>
        field.setValue(ai.thinkFirst === true).onChange(async (v) => {
          ai.thinkFirst = v;
          await this.plugin.save();
          this.plugin.refreshViews();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0126"))
      .setDesc(t("settings-tab_0127", { MIN_THINK_FIRST_SECONDS, MAX_THINK_FIRST_SECONDS }))
      .addSlider((s) =>
        s
          .setLimits(MIN_THINK_FIRST_SECONDS, MAX_THINK_FIRST_SECONDS, 1)
          .setValue(normalizeThinkFirstSeconds(ai.thinkFirstSeconds))
          .setDynamicTooltip()
          .onChange(async (v) => {
            ai.thinkFirstSeconds = normalizeThinkFirstSeconds(v);
            await this.plugin.save();
          })
      );
    new Setting(section)
      .setName(t("settings-tab_0128"))
      .setDesc(t("settings-tab_0129"))
      .addSlider((s) =>
        s
          .setLimits(1, 4, 1)
          .setValue(normalizeConcurrency(ai.checkConcurrency))
          .setDynamicTooltip()
          .onChange(async (v) => {
            ai.checkConcurrency = normalizeConcurrency(v);
            await this.plugin.save();
          })
      );
    new Setting(section)
      .setName(t("settings-tab_0130"))
      .setDesc(t("settings-tab_0131"))
      .addDropdown((d) =>
        d
          .addOption("mark", t("settings-tab_0004"))
          .addOption("drop", t("settings-tab_0005"))
          .setValue(normalizeVerificationMode(ai.verification))
          .onChange(async (v) => {
            ai.verification = normalizeVerificationMode(v);
            await this.plugin.save();
          })
      );
    new Setting(section)
      .setName(t("settings-tab_0132"))
      .setDesc(t("settings-tab_0133")
      )
      .addDropdown((d) =>
        d
          .addOption("off", t("settings-tab_0006"))
          .addOption("2", t("settings-tab_0007"))
          .addOption("3", t("settings-tab_0008"))
          .setValue(ai.verifyPanel === false ? "off" : String(savedPanelSize(ai)))
          .onChange(async (v) => {
            if (v === "off") {
              ai.verifyPanel = false;
            } else {
              ai.verifyPanel = true;
              ai.verifyPanelSize = Number(v) === 2 ? 2 : 3;
            }
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    const panelSaved = normalizePanelModels(ai.verifyPanelModels);
    const panelChoices = panelModelChoices({
      fetched: ai.api && Array.isArray(ai.api.models) ? ai.api.models : [],
      features: Object.values(ai.features || {}).map((entry) => entry && entry.model),
      saved: panelSaved,
    });
    const setPanelModel = async (index, model) => {
      const slots = panelSaved.slice();
      while (slots.length <= index) slots.push("");
      slots[index] = str(model).trim().slice(0, 200);
      ai.verifyPanelModels = normalizePanelModels(slots);
      await this.plugin.save();
      this.plugin.refreshViews();
    };
    for (let index = 0; index < 3; index++) {
      const saved = panelSaved[index] || "";
      const typed = this.panelOtherModel === index || (!!saved && !panelChoices.includes(saved));
      const row = new Setting(section)
        .setName(t("settings-tab_0263", { n: index + 1 }))
        .setDesc(
          index === 0
            ? "Optional. Pick from the models this device already knows so a name cannot be mistyped. The extra checks use these in order and repeat the list when there are more checks than models, so a disagreement is not settled by copies of one AI. Same as the first check keeps the model chosen for Check AI-written answers, which the first check always uses."
            : ""
        );
      if (typed) {
        row.addText((field) =>
          field
            .setPlaceholder(t("settings-tab_0134"))
            .setValue(saved)
            .onChange(async (v) => {
              await setPanelModel(index, v);
            })
        );
        row.addButton((b) =>
          b.setButtonText(t("settings-tab_0135")).onClick(() => {
            this.panelOtherModel = -1;
            this.display();
          })
        );
      } else {
        row.addDropdown((d) => {
          d.addOption("", t("settings-tab_0009"));
          for (const id of panelChoices) d.addOption(id, id);
          d.addOption("__other__", t("settings-tab_0010"));
          d.setValue(saved);
          d.onChange(async (v) => {
            if (v === "__other__") {
              this.panelOtherModel = index;
              this.display();
              return;
            }
            this.panelOtherModel = -1;
            await setPanelModel(index, v);
          });
        });
      }
    }
    section = card("Context and privacy", "Choose which aggregate study signals the assistant may see. Nothing here includes note text, question text or answers.");
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0246"),
    });
    const aiContext = normalizeAiContext(ai.context);
    const contextOptions = [
      { key: "stats", name: "Practice statistics", desc: "Question and attempt counts, accuracy and the weakest skill with at least three attempts." },
      { key: "due", name: "Due work", desc: "Due and unseen question counts, plus due and new card counts." },
      { key: "exams", name: "Next exam", desc: "The next upcoming calendar exam, its date and countdown." },
      { key: "record", name: "Knowledge record", desc: "Concept labels, coverage and error tags from the local knowledge record. This includes short concept names and last-miss notes, so it stays off until you build and enable the record." },
    ];
    for (const item of contextOptions) {
      new Setting(section)
        .setName(item.name)
        .setDesc(item.desc)
        .addToggle((field) =>
          field.setValue(aiContext[item.key] === true).onChange(async (v) => {
            ai.context = normalizeAiContext(ai.context);
            ai.context[item.key] = v;
            await this.plugin.save();
            this.plugin.refreshViews();
          })
        );
    }
    section = card("Knowledge record", "Build the local concept index that connects your notes to the questions you practise.");
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0247"),
    });
    const recordCfg = this.plugin.knowledgeRecordSettings();
    new Setting(section)
      .setName(t("settings-tab_0136"))
      .setDesc(t("settings-tab_0137"))
      .addToggle((field) =>
        field.setValue(recordCfg.enabled).onChange(async (v) => {
          if (v) {
            await this.plugin.enableKnowledgeRecord();
          } else {
            this.plugin.settings.knowledgeRecord = Object.assign({}, this.plugin.knowledgeRecordSettings(), { enabled: false });
            await this.plugin.save();
          }
          this.plugin.refreshViews();
          this.display();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0138"))
      .setDesc(t("settings-tab_0139"))
      .addButton((b) =>
        b.setButtonText(t("settings-tab_0140")).onClick(async () => {
          if (!this.plugin.knowledgeRecordSettings().enabled) {
            new Notice(t("settings-tab_0141"));
            return;
          }
          b.setButtonText(t("settings-tab_0142"));
          b.setDisabled(true);
          try {
            await this.plugin.rebuildKnowledgeRecord();
          } finally {
            b.setButtonText(t("settings-tab_0143"));
            b.setDisabled(false);
            this.display();
          }
        })
      );
    section = card("AI backend", "OpenCode is the default on desktop: it can edit notes and runs on this computer. Direct API is a plain chat that also works on phones.");
    if (Platform.isDesktopApp) {
      new Setting(section)
        .setName(t("settings-tab_0144"))
        .setDesc(t("settings-tab_0145"))
        .addDropdown((d) =>
          d
            .addOption("opencode", t("settings-tab_0011"))
            .addOption("api", t("settings-tab_0012"))
            .setValue(ai.backend)
            .onChange(async (v) => {
              ai.backend = v;
              await this.plugin.save();
              this.plugin.refreshViews();
              this.display();
            })
        );
    }

    const renderApi = () => {
      const api = ai.api;
      new Setting(section)
        .setName(t("settings-tab_0146"))
        .addDropdown((d) => {
          for (const [id, pr] of Object.entries(API_PRESETS)) d.addOption(id, pr.label);
          d.setValue(api.provider).onChange(async (v) => {
            api.provider = v;
            api.baseUrl = "";
            api.model = API_PRESETS[v].defaultModel;
            api.models = [];
            await this.plugin.save();
            this.display();
          });
        });
      const preset = API_PRESETS[api.provider] || API_PRESETS.custom;
      if (preset.local) {
        new Setting(section).setName(t("settings-tab_0147")).setDesc(localModelGuide(api.provider).description);
      }
      if (preset.kind === "openai") {
        new Setting(section)
          .setName(t("settings-tab_0148"))
          .setDesc(t("settings-tab_0149"))
          .addText((field) =>
            field.setPlaceholder(preset.base || "https://.../v1").setValue(api.baseUrl).onChange(async (v) => {
              if (api.baseUrl !== v.trim()) api.models = [];
              api.baseUrl = v.trim();
              await this.plugin.save();
            })
          );
      }
      if (!preset.noKey) {
        const keySetting = new Setting(section).setName(t("settings-tab_0150"));
        if (hasSecretStorage(this.app) && typeof SecretComponent === "function") {
          const current = (api.secrets || {})[api.provider] || "";
          keySetting
            .setDesc(t("settings-tab_0151")
            )
            .addComponent((el) => {
              const comp = new SecretComponent(this.app, el);
              comp.setValue(current).onChange(async (value) => {
                selectApiSecret(api, api.provider, value);
                await this.plugin.save();
              });
            });
        } else {
          keySetting
            .setDesc(t("settings-tab_0152")
            )
            .addText((field) => {
              field.inputEl.type = "password";
              field.setValue((api.keys || {})[api.provider] || "").onChange(async (v) => {
                api.keys = api.keys || {};
                api.keys[api.provider] = v.trim();
                await this.plugin.save();
              });
            });
        }
      }
      const discovered = Array.isArray(api.models) ? api.models : [];
      if (discovered.length) {
        new Setting(section)
          .setName(t("settings-tab_0153"))
          .setDesc(t("settings-tab_0154"))
          .addDropdown((d) => {
            d.addOption("", t("settings-tab_0013"));
            for (const id of discovered) d.addOption(id, id);
            d.setValue(discovered.includes(api.model) ? api.model : "").onChange(async (v) => {
              if (!v) return;
              await this.plugin.selectAiModel(v);
              this.display();
            });
          });
      }
      new Setting(section)
        .setName(t("settings-tab_0155"))
        .setDesc(t("settings-tab_0156"))
        .addText((field) =>
          field.setPlaceholder(t("settings-tab_0157")).setValue(api.model).onChange(async (v) => {
            api.model = v.trim();
            await this.plugin.save();
          })
        );
      new Setting(section)
        .setName(t("settings-tab_0158"))
        .setDesc(t("settings-tab_0159"))
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0160")).onClick(async () => {
            b.setDisabled(true);
            b.setButtonText(t("settings-tab_0161"));
            try {
              const found = await this.plugin.refreshAiModels();
              const skipped = found.skipped ? tp("settings-tab_0264", found.skipped) : "";
              new Notice(tp("settings-tab_0265", found.models.length, { skipped }), 8000);
              this.display();
            } catch (e) {
              b.setDisabled(false);
              b.setButtonText(t("settings-tab_0162"));
              new Notice(friendlyApiError(e), 10000);
            }
          })
        );
      new Setting(section)
        .setName(t("settings-tab_0163"))
        .setDesc(t("settings-tab_0164"))
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0165")).onClick(async () => {
            b.setDisabled(true);
            b.setButtonText(t("settings-tab_0166"));
            try {
              const reply = await this.plugin.testAiConnection();
              new Notice(t("settings-tab_0266", { reply: reply.slice(0, 60) }), 6000);
            } catch (e) {
              new Notice(connectionProblem(e, ai.api.provider), 10000);
            } finally {
              b.setDisabled(false);
              b.setButtonText(t("settings-tab_0167"));
            }
          })
        );
    };

    const renderOpenCode = () => {
    new Setting(section)
      .setName(t("settings-tab_0168"))
      .setDesc(
        "Desktop only. The plugin runs OpenCode in the background (reachable only from this computer) when you use the AI chat, and stops it when Obsidian closes. " +
          "The first time you use it, the plugin sets OpenCode up for you (you'll be asked to confirm the download). Turn off to connect to a server you run yourself."
      )
      .addToggle((field) =>
        field.setValue(ai.managed).onChange(async (v) => {
          ai.managed = v;
          await this.plugin.save();
          this.display();
        })
      );

    if (ai.managed) {
      new Setting(section)
        .setName(t("settings-tab_0169"))
        .setDesc(t("settings-tab_0170"))
        .addToggle((field) =>
          field.setValue(!!ai.preStart).onChange(async (v) => {
            ai.preStart = v;
            await this.plugin.save();
          })
        );
      const mgr = this.plugin.manager;
      const status = new Setting(section).setName(t("settings-tab_0171")).setDesc("");
      // Built only from saved settings, so drawing this page never touches the disk or starts a program.
      const statusText = () => {
        if (mgr.isRunning()) return `Running on ${mgr.conn.url}${ai.installedVersion ? ` (v${ai.installedVersion})` : ""}.`;
        if (mgr.setupBusy) return mgr.setupMsg || "Setting up OpenCode...";
        if (mgr.setupError) return `Setup didn't finish: ${mgr.setupError} Press Download and install to try again.`;
        if (ai.autoDeclined && !ai.managedBinary && !ai.binaryPath && !mgr.foundPath) {
          return "Not set up. You said no to the automatic download, so it won't ask again. Press Download and install whenever you want it.";
        }
        if (ai.managedBinary || ai.binaryPath || mgr.foundPath) {
          return `Ready${ai.installedVersion ? ` (v${ai.installedVersion})` : ""}. It starts when you use the AI chat.`;
        }
        return "Not set up yet.";
      };
      const showStatus = () => status.setDesc(statusText());
      showStatus();
      status.addButton((b) =>
        b.setButtonText(t("settings-tab_0172")).onClick(() => {
          status.setDesc(t("settings-tab_0173"));
          mgr
            .describe()
            .then((d) => status.setDesc(d))
            .catch((e) => status.setDesc(t("settings-tab_0267", { error: errorDetail(e) })));
        })
      );
      const guarded = (fn) => async () => {
        if (mgr.setupBusy) return new Notice(t("settings-tab_0174"));
        if (ai.autoDeclined) {
          ai.autoDeclined = false;
          await this.plugin.save();
        }
        const note = new Notice(t("settings-tab_0175"), 0);
        try {
          await fn((m) => note.setMessage(m));
        } catch (e) {
                      new Notice(t("settings-tab_0268", { error: errorDetail(e) }), 10000);
        } finally {
          note.hide();
          this.display();
        }
      };
      // First time OpenCode is turned on: set it up automatically, after the page has drawn.
      if (!mgr.setupRun && !ai.managedBinary && !ai.binaryPath && !ai.autoDeclined && Platform.isDesktopApp) {
        activeWindow.setTimeout(() => {
          if (!section.isConnected || mgr.setupRun) return;
          mgr.setupMsg = "";
          const run = mgr.autoSetup((m) => {
            mgr.setupMsg = m;
            if (section.isConnected) showStatus();
          });
          showStatus();
          run.then(() => {
            if (section.isConnected) this.display();
          });
        }, 300);
      }
      status
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0176")).onClick(
            guarded(async (say) => {
              mgr.stop();
              const r = await mgr.install(say);
              new Notice(t("settings-tab_0269", { version: r.version }), 8000);
            })
          )
        )
        .addButton((b) =>
          b.setButtonText(mgr.isRunning() ? "Stop" : "Start").onClick(
            guarded(async (say) => {
              if (mgr.isRunning()) mgr.stop();
              else await this.plugin.manager.ensure(say);
            })
          )
        );
      section.createEl("p", {
        cls: "setting-item-description",
        text: t("settings-tab_0248", { OPENCODE_REPO }),
      });

      let providerId = PROVIDERS[0][0];
      let apiKey = "";
      new Setting(section)
        .setName(t("settings-tab_0177"))
        .setDesc(
          "Paste an API key and it is saved into OpenCode's own auth.json (merged with anything already there), not into your vault. " +
            "Already connected through OpenCode itself? You can skip this."
        )
        .addDropdown((d) => {
          for (const [id, label] of PROVIDERS) d.addOption(id, label);
          d.setValue(providerId).onChange((v) => (providerId = v));
        })
        .addText((field) => {
          field.inputEl.type = "password";
          field.setPlaceholder(t("settings-tab_0178")).onChange((v) => (apiKey = v));
        })
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0179")).onClick(() => {
            if (!apiKey.trim()) return new Notice(t("settings-tab_0180"));
            try {
              const file = mgr.saveProviderKey(providerId, apiKey);
              new Notice(t("settings-tab_0181", { file }), 8000);
              apiKey = "";
              this.display();
            } catch (e) {
              new Notice(t("settings-tab_0270", { error: errorDetail(e) }), 10000);
            }
          })
        );

      new Setting(section)
        .setName(t("settings-tab_0182"))
        .setDesc(t("settings-tab_0183"))
        .addText((field) =>
          field.setValue(ai.binaryPath).onChange(async (v) => {
            ai.binaryPath = v.trim();
            await this.plugin.save();
          })
        );
    } else {
      new Setting(section)
        .setName(t("settings-tab_0184"))
        .setDesc(t("settings-tab_0185"))
        .addText((field) =>
          field.setValue(ai.url).onChange(async (v) => {
            ai.url = v.trim();
            await this.plugin.save();
          })
        );
      new Setting(section)
        .setName(t("settings-tab_0186"))
        .setDesc(t("settings-tab_0187"))
        .addText((field) =>
          field.setValue(ai.username).onChange(async (v) => {
            ai.username = v.trim() || "opencode";
            await this.plugin.save();
          })
        );
      const secretStorage = hasSecretStorage(this.app);
      const secretPicker = secretStorage && typeof SecretComponent === "function";
      if (secretPicker) {
        new Setting(section)
          .setName(t("settings-tab_0188"))
          .setDesc(t("settings-tab_0189")
          )
          .setClass("qt-settings-secret-row")
          .addComponent((el) => {
            const comp = new SecretComponent(this.app, el);
            comp.setValue(ai.passwordSecret || "").onChange(async (value) => {
              selectPasswordSecret(ai, value);
              ai.rememberPassword = false;
              this.plugin.sessionOpenCodePassword = "";
              await this.plugin.save();
            });
          });
      } else {
        const savedPassword = secretStorage && ai.passwordSecret ? readSecretValue(this.app, ai.passwordSecret) : str(ai.password);
        new Setting(section)
          .setName(t("settings-tab_0190"))
          .setDesc(
            secretStorage
              ? "Stored in Obsidian's Secret Storage, outside data.json. Secret Storage may be per device."
              : "Secret Storage is not available in this Obsidian version. The password stays in memory for this session unless you explicitly allow saving it below."
          )
          .setClass("qt-settings-secret-row")
          .addText((field) => {
            field.inputEl.type = "password";
            field.setValue(savedPassword || this.plugin.sessionOpenCodePassword || "").onChange(async (v) => {
              this.plugin.sessionOpenCodePassword = v;
              if (secretStorage) {
                if (v) {
                  if (storeSecretValue(this.app, OPENCODE_PASSWORD_SECRET, v)) {
                    ai.passwordSecret = OPENCODE_PASSWORD_SECRET;
                    ai.password = "";
                  } else {
                    ai.password = v;
                  }
                } else {
                  ai.passwordSecret = "";
                  ai.password = "";
                }
              } else {
                ai.password = ai.rememberPassword === true ? v : "";
              }
              await this.plugin.save();
            });
          });
        if (!secretStorage) {
          new Setting(section)
            .setName(t("settings-tab_0191"))
            .setDesc(t("settings-tab_0192"))
            .addToggle((field) =>
              field.setValue(ai.rememberPassword === true).onChange(async (v) => {
                ai.rememberPassword = v;
                ai.password = v ? this.plugin.sessionOpenCodePassword || "" : "";
                await this.plugin.save();
              })
            );
        }
      }
    }

    new Setting(section)
      .setName(t("settings-tab_0193"))
      .setDesc(t("settings-tab_0194"))
      .addText((field) =>
        field.setValue(ai.model).onChange(async (v) => {
          ai.model = v.trim();
          await this.plugin.save();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0195"))
      .setDesc(t("settings-tab_0196"))
      .addText((field) =>
        field.setValue(ai.agent).onChange(async (v) => {
          ai.agent = v.trim();
          await this.plugin.save();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0197"))
      .setDesc(t("settings-tab_0198")
      )
      .addToggle((field) =>
        field.setValue(ai.reviewAgentEdits !== false).onChange(async (v) => {
          ai.reviewAgentEdits = v;
          await this.plugin.save();
        })
      );
    new Setting(section)
      .setName(t("settings-tab_0199"))
      .setDesc(t("settings-tab_0200"))
      .addToggle((field) =>
        field.setValue(ai.agentShell === true).onChange(async (v) => {
          ai.agentShell = v;
          await this.plugin.save();
        })
      );
    new Setting(section).setName(t("settings-tab_0201")).addButton((b) =>
      b.setButtonText(t("settings-tab_0202")).onClick(async () => {
        b.setDisabled(true);
        b.setButtonText(t("settings-tab_0203"));
        let oc = null;
        try {
          // Start the managed server before opening the client. openCode()
          // otherwise uses the manual/default URL while no managed connection exists.
          oc = await ensureOpenCodeClient(this.plugin);
          // /global/health stalls through Obsidian's request layer on OpenCode 1.19.5;
          // use the same bounded readiness route as the first-run connection test.
          await oc.providers(HEALTH_TIMEOUT_MS);
          let names = "";
          try {
            const agents = await oc.agents();
            names = Array.isArray(agents) ? agents.map((a) => a.name || a.id).filter(Boolean).join(", ") : "";
          } catch (e) {
            /* agents list is optional */
          }
          const version = str(ai.installedVersion).trim();
          new Notice(t("settings-tab_0271", { version: version ? ` ${version}` : "", agents: names ? `, ${t("settings-tab_0272", { names })}` : "" }), 8000);
        } catch (e) {
          new Notice(oc ? openCodeProblem(e, this.plugin, oc.base()) : openCodeProblem(e, this.plugin), 10000);
        } finally {
          b.setDisabled(false);
          b.setButtonText(t("settings-tab_0204"));
        }
      })
    );

    };

    if (this.plugin.backend() === "api") renderApi();
    else renderOpenCode();

    section = card("Models and request limits", "Per-feature models, local price estimates and the spending caps that apply to this device.");
    const backend = this.plugin.backend();
    const caps = this.plugin.aiCapabilities();
    const capText = Object.entries(CAPABILITY_LABELS)
      .map(([key, label]) => `${label}: ${caps[key] ? t("settings-tab_0273") : t("settings-tab_0274")}`)
      .join(" · ");
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0275", { backend: backend === "opencode" ? "OpenCode" : t("settings-tab_0276"), capabilities: capText }),
    });
    const budget = this.plugin.aiBudget();
    const countText = tp("settings-tab_0277", budget.used, { tokens: budget.tokens.toLocaleString() });
    section.createEl("p", {
      cls: "setting-item-description",
      text: budget.cap
        ? t("settings-tab_0249", { countText, remaining: Math.max(0, budget.cap - budget.used) })
        : t("settings-tab_0278", { countText }),
    });
    ai.features = ai.features && typeof ai.features === "object" ? ai.features : {};
    ai.pricing = ai.pricing && typeof ai.pricing === "object" ? ai.pricing : {};
    new Setting(section)
      .setName(t("settings-tab_0205"))
      .setDesc(t("settings-tab_0206"))
      .addTextArea((field) =>
        field
          .setPlaceholder(t("settings-tab_0207"))
          .setValue(chatPricing.pricingText(ai.pricing))
          .onChange(async (v) => {
            ai.pricing = chatPricing.parsePricingText(v);
            await this.plugin.save();
            this.plugin.refreshViews();
          })
      );
    for (const feature of AI_FEATURES) {
      const saved = ai.features[feature.id] && typeof ai.features[feature.id] === "object" ? ai.features[feature.id] : (ai.features[feature.id] = { model: "" });
      const support = this.plugin.aiCapabilities();
      const unsupported = !!(feature.requires && !support[feature.requires]);
      new Setting(section)
        .setName(t("settings-tab_0279", { feature: feature.label }))
        .setDesc(
          unsupported
            ? t("settings-tab_0284", { feature: feature.label, capability: CAPABILITY_LABELS[feature.requires] || feature.requires, backend: t("settings-tab_0276") })
            : t("settings-tab_0285", { model: this.plugin.aiModelFor(feature.id) || t("settings-tab_0286"), sends: feature.sends })
        )
        .addText((field) => {
          field.setPlaceholder(this.plugin.aiModelFor(feature.id) || "provider default")
            .setValue(saved.model || "")
            .setDisabled(unsupported)
            .onChange(async (v) => {
              saved.model = str(v).trim().slice(0, 200);
              await this.plugin.save();
            });
        });
    }
    const limitRow = (name, desc, key, min, max, fallback) => {
      new Setting(section)
        .setName(name)
        .setDesc(desc)
        .addText((field) => {
          field.inputEl.type = "number";
          field.setValue(String(ai.limits[key]))
            .onChange(async (v) => {
              const n = Math.round(Number(v));
              ai.limits[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
              await this.plugin.save();
            });
        });
    };
    limitRow(
      "Reply token cap",
      "The most one reply may use. Features that ask for more are capped here. Default 4000.",
      "maxTokens",
      256,
      32000,
      4000
    );
    limitRow(
      "Daily request cap",
      "Stop AI requests after this many in one local day. The conservative fresh-install default is 100; set 0 for no daily cap. Counts are per device and reset at local midnight.",
      "dailyRequests",
      0,
      10000,
      100
    );
    limitRow(
      "Per-run request cap",
      "Stop one burst of work after this many requests. The conservative fresh-install default is 20; set 0 for no cap. A run resets after 10 idle minutes, so the next import, chat or grading batch starts fresh.",
      "runRequests",
      0,
      1000,
      20
    );
    section.createEl("p", { cls: "setting-item-description", text: t("settings-tab_0250") });
    for (const feature of AI_FEATURES) {
      section.createEl("p", { cls: "setting-item-description", text: t("settings-tab_0280", { feature: feature.label, sends: feature.sends }) });
    }
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0251"),
    });
    }

    if (this.activeMcqTab === "practice") {
    new Setting(containerEl).setName(t("settings-tab_0208")).setHeading();
    if (!st.presets.length) {
      containerEl.createEl("p", {
        text: t("settings-tab_0252"),
        cls: "setting-item-description",
      });
    }
    for (const pr of st.presets) {
      const desc =
        [pr.filters, ...(pr.moreSets || [])]
          .filter(hasFilters)
          .map((f) =>
            FILTER_FIELDS.map(([k]) => (fvals(f, k).length ? `${k}: ${fvals(f, k).join(" or ")}` : ""))
              .filter(Boolean)
              .join(", ")
          )
          .join("  |OR|  ") || "no filters";
      new Setting(containerEl)
        .setName(pr.name)
        .setDesc(t("settings-tab_0281", { desc, mode: pr.mode }))
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0209")).onClick(() =>
            new NameModal(this.app, "Rename preset", pr.name, async (name) => {
              pr.name = name;
              await this.plugin.save();
              this.display();
              this.plugin.refreshViews();
            }).open()
          )
        )
        .addButton((b) =>
          b.setButtonText(t("settings-tab_0210")).setWarning().onClick(async () => {
            st.presets = st.presets.filter((x) => x.id !== pr.id);
            if (st.activePreset === pr.id) st.activePreset = "";
            await this.plugin.save();
            this.display();
            this.plugin.refreshViews();
          })
        );
    }
    }
  }

  currentPage() {
    return SETTINGS_PAGE_BY_ID[this.activePage] || SETTINGS_PAGE_BY_ID.global;
  }

  openPage(id, options) {
    if (!SETTINGS_PAGE_BY_ID[id]) return;
    if (!settingsPageVisible(this.plugin, id)) {
      if (!options || options.reveal !== true) return;
      // A deep link to a hidden advanced page must still land on its page.
      // Reveal the full tree rather than dropping the link.
      this.plugin.settings.simpleSettings = false;
      const saving = this.plugin.save();
      if (saving && typeof saving.catch === "function") saving.catch(() => {});
    }
    this.activePage = id;
    this.display();
  }

  async setSimpleSettings(value) {
    this.plugin.settings.simpleSettings = value === true;
    await this.plugin.save();
    this.display();
  }

  /** The one switch between the beginner path and every specialist page. */
  renderSettingsMode(layout) {
    const simple = this.plugin.settings.simpleSettings === true;
    const bar = layout.createDiv({ cls: "qt-settings-mode" });
    const copy = bar.createDiv({ cls: "qt-settings-mode-copy" });
    copy.createSpan({ cls: "qt-settings-mode-title", text: simple ? t("settings-tab_0290") : t("settings-tab_0291") });
    copy.createSpan({
      cls: "qt-settings-mode-description",
      text: simple ? t("settings-tab_0292") : t("settings-tab_0293"),
    });
    const toggle = bar.createEl("button", { cls: "qt-settings-mode-toggle" });
    toggle.setAttr("type", "button");
    toggle.setAttr("role", "switch");
    toggle.setAttr("aria-checked", simple ? "false" : "true");
    toggle.setAttr("aria-label", simple ? t("settings-tab_0294") : t("settings-tab_0295"));
    toggle.createSpan({ cls: "qt-settings-mode-label", text: simple ? t("settings-tab_0294") : t("settings-tab_0295") });
    toggle.createSpan({ cls: "qt-settings-mode-state", text: simple ? t("settings-global_0085") : t("settings-global_0084") });
    toggle.addEventListener("click", () => this.setSimpleSettings(!simple));
  }

  /**
   * Settings navigation has two levels: a category row, then the pages in that
   * category beside the active page. A grouped picker replaces the page list
   * when the pane is too narrow for two columns, so every page stays reachable.
   */
  renderModuleNav(rootEl, settingsCategories) {
    const page = this.currentPage();
    const category = settingsCategories.find((entry) => entry.pages.some((item) => item.id === page.id)) || settingsCategories[0];
    const layout = rootEl.createDiv({ cls: "qt-settings-layout" });
    if (usesPhoneSettingsLayout()) layout.addClass("is-phone");
    if (this.plugin.settings.simpleSettings === true) layout.addClass("is-simple");

    this.renderSettingsMode(layout);

    const categories = layout.createDiv({ cls: "qt-settings-categories" });
    categories.setAttr("role", "tablist");
    categories.setAttr("aria-label", t("settings-tab_0259"));
    for (const entry of settingsCategories) {
      const active = entry.id === category.id;
      const button = categories.createEl("button", { cls: `qt-settings-category${active ? " is-active" : ""}` });
      button.setAttr("type", "button");
      button.setAttr("role", "tab");
      button.setAttr("aria-selected", active ? "true" : "false");
      button.createSpan({ cls: "qt-settings-category-label", text: entry.label });
      button.addEventListener("click", () => this.openPage(entry.pages[0].id));
    }

    const picker = layout.createEl("select", {
      cls: "qt-settings-module-picker qt-select",
      attr: { "aria-label": t("settings-tab_0253") },
    });
    for (const entry of settingsCategories) {
      const group = picker.createEl("optgroup", { attr: { label: entry.label } });
      for (const entryPage of entry.pages) group.createEl("option", { value: entryPage.id, text: entryPage.label });
    }
    picker.value = page.id;
    picker.addEventListener("change", () => this.openPage(picker.value));

    // Search filters the rendered page in place; no setting is re-rendered or reset.
    const searchRow = layout.createDiv({ cls: "qt-settings-search-row" });
    const search = searchRow.createEl("input", {
      type: "text",
      cls: "qt-settings-search",
      attr: { placeholder: t("settings-tab_0254"), "aria-label": t("settings-tab_0255") },
    });
    const reset = searchRow.createEl("button", { text: t("settings-tab_0256"), cls: "qt-settings-reset" });
    const empty = layout.createDiv({ cls: "qt-settings-search-empty qt-hint" });
    const filterItems = () => {
      const query = search.value.trim().toLowerCase();
      let shown = 0;
      for (const item of layout.querySelectorAll(".setting-item")) {
        const hit = !query || (item.textContent || "").toLowerCase().includes(query);
        if (typeof item.toggleClass === "function") item.toggleClass("is-search-hidden", !hit);
        else item.style.display = hit ? "" : "none";
        if (hit) shown += 1;
      }
      empty.setText(query && !shown ? t("settings-tab_0296") : "");
    };
    search.addEventListener("input", filterItems);
    reset.addEventListener("click", async () => {
      const ok = typeof confirm === "function" ? confirm(t("settings-tab_0211")) : true;
      if (!ok) return;
      await this.plugin.resetRecommendedSettings();
      this.display();
    });

    const grid = layout.createDiv({ cls: `qt-settings-grid${category.pages.length === 1 ? " is-single-page" : ""}` });
    const list = grid.createDiv({ cls: "qt-settings-pages" });
    list.setAttr("role", "tablist");
    list.setAttr("aria-label", t("settings-tab_0282", { category: category.label }));
    for (const entryPage of category.pages) {
      const active = entryPage.id === page.id;
      const button = list.createEl("button", { cls: `qt-settings-page${active ? " is-active" : ""}` });
      button.setAttr("type", "button");
      button.setAttr("role", "tab");
      button.setAttr("aria-selected", active ? "true" : "false");
      button.setAttr("aria-current", active ? "page" : "false");
      if (entryPage.icon) {
        const icon = button.createSpan({ cls: "qt-settings-page-icon" });
        setIcon(icon, entryPage.icon);
      }
      button.createSpan({ cls: "qt-settings-page-label", text: entryPage.label });
      button.addEventListener("click", () => this.openPage(entryPage.id));
    }

    const section = grid.createDiv({ cls: "qt-settings-section" });
    section.createEl("p", { cls: "qt-settings-breadcrumb", text: t("settings-tab_0283", { category: category.label, page: page.label }) });
    const body = section.createDiv({ cls: "qt-settings-body" });
    return { body };
  }

  renderAbout(containerEl) {
    const version = (this.plugin.manifest && this.plugin.manifest.version) || "";
    const card = containerEl.createDiv({ cls: "qt-settings-card" });
    card.createEl("h3", { text: t("settings-tab_0257") });
    card.createEl("p", {
      cls: "setting-item-description",
      text: t("settings-tab_0258"),
    });
    new Setting(containerEl)
      .setName(t("settings-tab_0212"))
      .setDesc(t("settings-tab_0213"))
      .addButton((b) => b.setButtonText(t("settings-tab_0214")).onClick(() => this.plugin.activateView()));
    new Setting(containerEl)
      .setName(t("settings-tab_0215"))
      .setDesc(t("settings-tab_0216"))
      .addButton((b) => b.setButtonText(t("settings-tab_0217")).onClick(() => this.plugin.exportResultsCsv()));
    new Setting(containerEl)
      .setName(t("settings-tab_0218"))
      .setDesc(version ? `Version ${version}.` : "Source code and issue tracker.")
      .addButton((b) => b.setButtonText(t("settings-tab_0219")).onClick(() => openExternal("https://github.com/ifriedenson/mcq-tracker")))
      .addButton((b) => b.setButtonText(t("settings-tab_0220")).onClick(() => openExternal("https://github.com/ifriedenson/mcq-tracker/issues")));
  }
}

module.exports = {
  ASSIGNMENTS_TABS,
  CARDS_TABS,
  REFERENCE_TABS,
  GLOBAL_TABS,
  MCQ_TABS,
  QuestionTrackerSettingTab,
  SETTINGS_MODULES,
};
