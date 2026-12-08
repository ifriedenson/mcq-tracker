"use strict";
/*
 * Global settings: the core module switches, a compact index of every study-tool
 * page, and the few options that apply to the whole plugin. Each study tool is
 * enabled and configured only on its own page.
 */
const { Setting } = require("obsidian");
const { openExternal, renderSettingsTabs } = require("./settings-ui");
const { normalizeSupport, supportLinks } = require("./support");
const { STUDY_TOOL_SETTINGS_BY_ID, STUDY_TOOL_SETTINGS_MODULES } = require("./study-tool-settings");
const { simpleSettingsEnabled } = require("./settings-categories");
const { t, tp } = require("./strings");

const GLOBAL_TABS = [
  { id: "modules", labelKey: "settings-global_0067", get label() { return t("settings-global_0067"); }, icon: "toggle-left" },
  { id: "general", labelKey: "settings-global_0068", get label() { return t("settings-global_0068"); }, icon: "sliders-horizontal" },
  { id: "about", labelKey: "settings-global_0069", get label() { return t("settings-global_0069"); }, icon: "info" },
];

function renderGlobalSettings(containerEl, plugin, redisplay, activeTab, setTab, openModule) {
  const current = GLOBAL_TABS.some((tab) => tab.id === activeTab) ? activeTab : "modules";
  renderSettingsTabs(
    containerEl,
    GLOBAL_TABS,
    current,
    (id) => (typeof setTab === "function" ? setTab(id) : redisplay()),
    { className: "qt-settings-tabs", tabClass: "qt-settings-tab" }
  );

  const section = containerEl.createDiv({ cls: "qt-settings-section" });
  if (current === "general") return renderGeneral(section, plugin, redisplay);
  if (current === "about") return renderGlobalAbout(section, plugin, redisplay);
  return renderModules(section, plugin, redisplay, openModule);
}

const CORE_MODULE_IDS = ["mcq", "cards", "calendar", "assignments"];

/** A native disclosure keeps advanced rows reachable without showing them all. */
function renderDisclosure(containerEl, options) {
  const details = containerEl.createEl("details", { cls: "qt-settings-disclosure" });
  const summary = details.createEl("summary", { cls: "qt-settings-disclosure-summary" });
  const copy = summary.createDiv({ cls: "qt-settings-disclosure-copy" });
  copy.createSpan({ cls: "qt-settings-disclosure-title", text: options.title });
  if (options.description) {
    copy.createSpan({ cls: "qt-settings-disclosure-description", text: options.description });
  }
  if (options.status) {
    summary.createSpan({ cls: "qt-settings-disclosure-status", text: options.status });
  }
  return details.createDiv({ cls: "qt-settings-disclosure-body" });
}

/** The Global page's compact index: one row per study tool and its saved state. */
function studyToolOverview(plugin) {
  return STUDY_TOOL_SETTINGS_MODULES.map((module) => {
    const page = STUDY_TOOL_SETTINGS_BY_ID[module.id].page;
    let enabled = false;
    try {
      enabled = typeof plugin[page.enabledGetter] === "function" ? !!plugin[page.enabledGetter]() : false;
    } catch (e) {
      enabled = false;
    }
    return { id: module.id, label: module.label, enabled };
  });
}

/** Renders the index as buttons that open each tool's own settings page. */
function renderStudyToolIndex(containerEl, plugin, openModule, rows) {
  const index = containerEl.createDiv({ cls: "qt-module-index" });
  for (const row of rows || studyToolOverview(plugin)) {
    const button = index.createEl("button", { cls: `qt-module-link${row.enabled ? "" : " is-off"}` });
    button.setAttr("type", "button");
    const stateWord = row.enabled ? t("settings-global_0082") : t("settings-global_0083");
    button.setAttr("aria-label", t("settings-global_0081", { label: row.label, state: stateWord }));
    button.createSpan({ cls: "qt-module-link-label", text: row.label });
    button.createSpan({ cls: "qt-module-link-state", text: row.enabled ? t("settings-global_0084") : t("settings-global_0085") });
    if (typeof openModule === "function") button.addEventListener("click", () => openModule(row.id));
  }
  return index;
}

function renderModules(containerEl, plugin, redisplay, openModule) {
  const simple = simpleSettingsEnabled(plugin);
  const mainModules = [
    { labelKey: "settings-global_0070", get label() { return t("settings-global_0070"); }, enabled: plugin.mcqEnabled() },
    { labelKey: "settings-global_0071", get label() { return t("settings-global_0071"); }, enabled: plugin.cardsEnabled() },
    { labelKey: "settings-global_0072", get label() { return t("settings-global_0072"); }, enabled: plugin.calendarEnabled() },
    { labelKey: "settings-global_0073", get label() { return t("settings-global_0073"); }, enabled: plugin.assignmentsEnabled() },
  ];
  if (!simple) mainModules.push({ labelKey: "settings-global_0074", get label() { return t("settings-global_0074"); }, enabled: plugin.referenceEnabled() });

  const overview = containerEl.createDiv({ cls: "qt-settings-overview" });
  const overviewCopy = overview.createDiv({ cls: "qt-settings-overview-copy" });
  overviewCopy.createEl("h3", { text: t("settings-global_0075") });
  overviewCopy.createEl("p", {
    cls: "setting-item-description",
    text: simple ? t("settings-global_0087") : t("settings-global_0088"),
  });
  const overviewStatus = overview.createDiv({ cls: "qt-settings-overview-status" });
  overviewStatus.createSpan({
    cls: "qt-settings-overview-count",
    text: t("settings-global_0086", {
      enabled: mainModules.filter((module) => module.enabled).length,
      total: mainModules.length,
    }),
  });
  overviewStatus.createSpan({ cls: "qt-settings-overview-caption", text: t("settings-global_0076") });

  new Setting(containerEl).setName(t("settings-global_0003")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("settings-global_0077"),
  });

  new Setting(containerEl)
    .setName(t("settings-global_0004"))
    .setDesc(t("settings-global_0005"))
    .addToggle((field) =>
      field.setValue(plugin.mcqEnabled()).onChange(async (v) => {
        plugin.settings.mcqEnabled = v;
        await plugin.save();
        await plugin.onMcqToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("settings-global_0006"))
    .setDesc(t("settings-global_0007"))
    .addToggle((field) =>
      field.setValue(plugin.cardsEnabled()).onChange(async (v) => {
        plugin.settings.cards.enabled = v;
        await plugin.save();
        await plugin.onCardsToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("settings-global_0008"))
    .setDesc(t("settings-global_0009"))
    .addToggle((field) =>
      field.setValue(plugin.calendarEnabled()).onChange(async (v) => {
        plugin.settings.calendar.enabled = v;
        await plugin.save();
        await plugin.onCalendarToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("settings-global_0010"))
    .setDesc(t("settings-global_0011"))
    .addToggle((field) =>
      field.setValue(plugin.assignmentsEnabled()).onChange(async (v) => {
        plugin.settings.assignments.enabled = v;
        await plugin.save();
        await plugin.onAssignmentsToggled();
        redisplay();
      })
    );

  if (!simple) {
    new Setting(containerEl)
      .setName(t("settings-global_0012"))
      .setDesc(t("settings-global_0013"))
      .addToggle((field) =>
        field.setValue(plugin.referenceEnabled()).onChange(async (v) => {
          plugin.settings.reference.enabled = v;
          await plugin.save();
          await plugin.onReferenceToggled();
          redisplay();
        })
      );

    const tools = studyToolOverview(plugin);
    const toolsBody = renderDisclosure(containerEl, {
      title: "Study tools",
      description: "Optional tools with their own settings. Open one to turn it on or configure it.",
      status: `${tools.filter((tool) => tool.enabled).length} of ${tools.length} on`,
    });
    renderStudyToolIndex(toolsBody, plugin, openModule, tools);
  } else {
    containerEl.createEl("p", {
      cls: "setting-item-description qt-settings-footnote",
      text: t("settings-global_0078"),
    });
  }
}

function renderGlobalAbout(containerEl, plugin, redisplay) {
  new Setting(containerEl).setName(t("settings-global_0014")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("settings-global_0079"),
  });
  new Setting(containerEl)
    .setName(t("settings-global_0015"))
    .setDesc(t("settings-global_0016"))
    .addButton((b) => b.setButtonText(t("settings-global_0017")).onClick(() => plugin.openWelcomeNote().catch(() => plugin.openWelcome())));
  new Setting(containerEl)
    .setName(t("settings-global_0018"))
    .setDesc(t("settings-global_0019"))
    .addButton((b) => b.setButtonText(t("settings-global_0020")).onClick(() => plugin.openWelcome()));
  new Setting(containerEl)
    .setName(t("settings-global_0021"))
    .setDesc(t("settings-global_0022"))
    .addButton((b) => b.setButtonText(t("settings-global_0023")).onClick(() => plugin.openWhatsNew()));
  new Setting(containerEl)
    .setName(t("settings-global_0024"))
    .setDesc(t("settings-global_0025"))
    .addButton((b) => b.setButtonText(t("settings-global_0026")).onClick(() => openExternal("https://github.com/ifriedenson/mcq-tracker#readme")));

  const feedback = renderDisclosure(containerEl, {
    title: "Feedback and support",
    description: "Optional links and one feedback button. Nothing opens or is submitted automatically.",
    status: "Optional",
  });
  const st = plugin.settings;
  const support = normalizeSupport(st.support);
  new Setting(feedback)
    .setName(t("settings-global_0027"))
    .setDesc(t("settings-global_0028"))
    .addToggle((field) =>
      field.setValue(support.showLinks).onChange(async (v) => {
        st.support = normalizeSupport({ ...normalizeSupport(st.support), showLinks: v });
        await plugin.save();
        if (redisplay) redisplay();
      })
    );
  new Setting(feedback)
    .setName(t("settings-global_0029"))
    .setDesc(t("settings-global_0030"))
    .addText((field) =>
      field
        .setPlaceholder(t("settings-global_0031"))
        .setValue(support.feedbackUrl)
        .onChange(async (v) => {
          st.support = normalizeSupport({ ...normalizeSupport(st.support), feedbackUrl: v });
          await plugin.save();
        })
    );
  new Setting(feedback)
    .setName(t("settings-global_0032"))
    .setDesc(t("settings-global_0033"))
    .addText((field) =>
      field
        .setPlaceholder(t("settings-global_0034"))
        .setValue(support.donationUrl)
        .onChange(async (v) => {
          st.support = normalizeSupport({ ...normalizeSupport(st.support), donationUrl: v });
          await plugin.save();
        })
    );
  const links = supportLinks(st.support);
  if (links.feedback || links.donation) {
    const row = new Setting(feedback).setName(t("settings-global_0035"));
    if (links.donation) row.addButton((b) => b.setButtonText(t("settings-global_0036")).onClick(() => openExternal(links.donation)));
  }
  new Setting(feedback).setName(t("settings-global_0037")).setHeading();
  feedback.createEl("p", {
    cls: "setting-item-description",
    text: t("settings-global_0080"),
  });
  new Setting(feedback)
    .setName(t("settings-global_0038"))
    .setDesc(t("settings-global_0039"))
    .addButton((b) => b.setButtonText(t("settings-global_0040")).onClick(() => openExternal(links.feedback)));

  const version = (plugin.manifest && plugin.manifest.version) || "";
  new Setting(containerEl).setName(t("settings-global_0041")).setDesc(version ? `MCQ Tracker ${version}` : "MCQ Tracker");
}

function renderGeneral(containerEl, plugin, redisplay) {
  const st = plugin.settings;

  new Setting(containerEl).setName(t("language_section")).setHeading();

  new Setting(containerEl)
    .setName(t("language_name"))
    .setDesc(t("language_desc"))
    .addDropdown((d) =>
      d
        .addOption("auto", t("language_auto", { lang: plugin.obsidianLanguageName() }))
        .addOption("en", t("language_english"))
        .addOption("es", t("language_spanish"))
        .setValue(st.language === "en" || st.language === "es" ? st.language : "auto")
        .onChange(async (v) => {
          st.language = v === "en" || v === "es" ? v : "auto";
          await plugin.save();
          plugin.applyLanguage(plugin.resolveLanguage());
          redisplay();
        })
    );

  new Setting(containerEl).setName(t("settings-global_0042")).setHeading();

  new Setting(containerEl)
    .setName(t("settings-global_0043"))
    .setDesc(t("settings-global_0044"))
    .addToggle((field) =>
      field.setValue(st.showRibbonIcons !== false).onChange(async (v) => {
        st.showRibbonIcons = v;
        await plugin.save();
        plugin.onGlobalSettingsChanged();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("settings-global_0045"))
    .setDesc(t("settings-global_0046"))
    .addDropdown((d) =>
      d
        .addOption("grouped", t("settings-global_0001"))
        .addOption("classic", t("settings-global_0002"))
        .setValue(st.ribbonLayout === "classic" ? "classic" : "grouped")
        .onChange(async (v) => {
          st.ribbonLayout = v === "classic" ? "classic" : "grouped";
          await plugin.save();
          plugin.onGlobalSettingsChanged();
          redisplay();
        })
    );

  new Setting(containerEl)
    .setName(t("settings-global_0047"))
    .setDesc(t("settings-global_0048"))
    .addToggle((field) =>
      field.setValue(st.openPracticeOnStartUp === true).onChange(async (v) => {
        st.openPracticeOnStartUp = v;
        await plugin.save();
      })
    );

  new Setting(containerEl).setName(t("settings-global_0049")).setHeading();

  new Setting(containerEl)
    .setName(t("settings-global_0050"))
    .setDesc(t("settings-global_0051"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.setValue(String(st.studyLog.dailyGoalMinutes));
      field.onChange(async (v) => {
        const n = Math.round(Number(v));
        st.studyLog.dailyGoalMinutes = Number.isFinite(n) ? Math.max(5, Math.min(480, n)) : 60;
        await plugin.save();
        plugin.refreshViews();
      });
    });

  new Setting(containerEl)
    .setName(t("settings-global_0052"))
    .setDesc(t("settings-global_0053"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "365";
      field.setValue(String(st.studyPlanDays));
      field.onChange(async (v) => {
        const n = Math.round(Number(v));
        st.studyPlanDays = Number.isFinite(n) ? Math.max(1, Math.min(365, n)) : 30;
        await plugin.save();
        plugin.refreshViews();
      });
    });

  new Setting(containerEl).setName(t("settings-global_0054")).setHeading();

  const reminder = st.reminder || { enabled: false, hour: 9 };
  new Setting(containerEl)
    .setName(t("settings-global_0055"))
    .setDesc(t("settings-global_0056"))
    .addToggle((field) =>
      field.setValue(reminder.enabled === true).onChange(async (v) => {
        st.reminder = { ...reminder, enabled: v };
        await plugin.save();
        plugin.refreshReminder();
        redisplay();
      })
    );

  const details = renderDisclosure(containerEl, {
    title: "Reminder details",
    description: "Time, desktop delivery and today's dismissal.",
    status: reminder.enabled === true ? "On" : "Off",
  });
  new Setting(details)
    .setName(t("settings-global_0057"))
    .setDesc(t("settings-global_0058"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0";
      field.inputEl.max = "23";
      field.setValue(String(reminder.hour === undefined ? 9 : reminder.hour));
      field.onChange(async (v) => {
        const hour = Math.round(Number(v));
        if (Number.isFinite(hour)) {
          st.reminder = { ...reminder, hour: Math.max(0, Math.min(23, hour)) };
          await plugin.save();
          plugin.refreshReminder();
        }
      });
    });

  new Setting(details)
    .setName(t("settings-global_0059"))
    .setDesc(t("settings-global_0060"))
    .addButton((b) => b.setButtonText(t("settings-global_0061")).onClick(() => plugin.dismissTodayReminder()));

  new Setting(details)
    .setName(t("settings-global_0062"))
    .setDesc(t("settings-global_0063"))
    .addToggle((field) =>
      field.setValue(reminder.osNotifications === true).onChange(async (v) => {
        st.reminder = { ...reminder, osNotifications: v };
        if (v && plugin.requestOsNotifications) await plugin.requestOsNotifications();
        await plugin.save();
        plugin.refreshReminder();
        redisplay();
      })
    )
    .addButton((b) => b.setButtonText(t("settings-global_0064")).onClick(() => plugin.requestOsNotifications()));

  const version = (plugin.manifest && plugin.manifest.version) || "";
  new Setting(containerEl)
    .setName(t("settings-global_0065"))
    .setDesc(version ? `MCQ Tracker ${version}` : "MCQ Tracker")
    .addButton((b) => b.setButtonText(t("settings-global_0066")).onClick(() => plugin.activateView()));
}

module.exports = {
  CORE_MODULE_IDS,
  GLOBAL_TABS,
  renderDisclosure,
  renderStudyToolIndex,
  studyToolOverview,
  renderGeneral,
  renderGlobalSettings,
  renderModules,
};
