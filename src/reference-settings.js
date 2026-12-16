"use strict";
const { Setting } = require("obsidian");
const { renderSettingsTabs, openExternal } = require("./settings-ui");
const {
  CONSTANTS,
  FORMULAS,
  REFERENCE_SUBJECTS,
  UNIT_CATEGORIES,
  mergeReferenceSettings,
} = require("./reference-data");
const { ELEMENTS } = require("./reference-elements");
const { t, tp } = require("./strings");

const REFERENCE_TABS = [
  { id: "tools", labelKey: "reference-settings_0025", get label() { return t("reference-settings_0025"); }, icon: "book-open" },
  { id: "about", labelKey: "reference-settings_0026", get label() { return t("reference-settings_0026"); }, icon: "info" },
];

function renderReferenceSettings(containerEl, plugin, redisplay, activeTab, setTab) {
  const current = REFERENCE_TABS.some((tab) => tab.id === activeTab) ? activeTab : "tools";
  renderSettingsTabs(
    containerEl,
    REFERENCE_TABS,
    current,
    (id) => (typeof setTab === "function" ? setTab(id) : redisplay()),
    { className: "qt-settings-tabs", tabClass: "qt-settings-tab" }
  );

  if (current === "about") return renderAbout(containerEl, plugin);
  return renderTools(containerEl, plugin, redisplay);
}

function renderTools(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  if (!st.reference) st.reference = mergeReferenceSettings(null);

  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("reference-settings_0027"),
  });

  new Setting(containerEl)
    .setName(t("reference-settings_0001"))
    .setDesc(t("reference-settings_0002"))
    .addToggle((field) =>
      field.setValue(plugin.referenceEnabled()).onChange(async (v) => {
        st.reference.enabled = v;
        await plugin.save();
        await plugin.onReferenceToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("reference-settings_0003"))
    .setDesc(t("reference-settings_0004"))
    .addToggle((field) =>
      field.setValue(st.reference.hideDuringTests !== false).onChange(async (v) => {
        st.reference.hideDuringTests = v;
        await plugin.save();
      })
    );

  new Setting(containerEl)
    .setName(t("reference-settings_0005"))
    .setDesc(t("reference-settings_0006"))
    .addToggle((field) =>
      field.setValue(st.reference.calculator !== false).onChange(async (v) => {
        st.reference.calculator = v;
        await plugin.save();
      })
    );

  new Setting(containerEl)
    .setName(t("reference-settings_0007"))
    .setDesc(t("reference-settings_0008"))
    .addToggle((field) =>
      field.setValue(st.reference.hideCalculatorDuringTests !== false).onChange(async (v) => {
        st.reference.hideCalculatorDuringTests = v;
        await plugin.save();
      })
    );

  new Setting(containerEl)
    .setName(t("reference-settings_0009"))
    .setDesc(t("reference-settings_0010"))
    .addDropdown((d) => {
      for (const subject of REFERENCE_SUBJECTS) d.addOption(subject.id, subject.label());
      d.setValue(st.reference.defaultSubject || "all").onChange(async (v) => {
        st.reference.defaultSubject = REFERENCE_SUBJECTS.some((s) => s.id === v) ? v : "all";
        await plugin.save();
      });
    });

  new Setting(containerEl)
    .setName(t("reference-settings_0011"))
    .setDesc(t("reference-settings_0012"))
    .addButton((b) => b.setButtonText(t("reference-settings_0013")).onClick(() => plugin.activateReference()));

  new Setting(containerEl)
    .setName(t("reference-settings_0014"))
    .setDesc(t("reference-settings_0015"))
    .addButton((b) => b.setButtonText(t("reference-settings_0016")).onClick(() => plugin.openApScore()));

  new Setting(containerEl)
    .setName(t("reference-settings_0017"))
    .setDesc(t("reference-settings_0018"))
    .addButton((b) => b.setButtonText(t("reference-settings_0019")).onClick(() => plugin.openApResources()));

  const card = containerEl.createDiv({ cls: "qt-settings-card" });
  card.createEl("h3", { text: t("reference-settings_0028") });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("reference-settings_0033", { formulas: FORMULAS.length, subjects: REFERENCE_SUBJECTS.length - 1, constants: CONSTANTS.length, categories: UNIT_CATEGORIES.length, elements: ELEMENTS.length }),
  });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("reference-settings_0029"),
  });
}

function renderAbout(containerEl, plugin) {
  const version = (plugin.manifest && plugin.manifest.version) || "";
  const card = containerEl.createDiv({ cls: "qt-settings-card" });
  card.createEl("h3", { text: t("reference-settings_0030") });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("reference-settings_0031"),
  });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("reference-settings_0032"),
  });
  new Setting(containerEl)
    .setName(t("reference-settings_0020"))
    .setDesc(t("reference-settings_0021"))
    .addButton((b) => b.setButtonText(t("reference-settings_0022")).onClick(() => openExternal("https://github.com/ifriedenson/mcq-tracker/blob/main/NOTICES.md")));
  if (version) new Setting(containerEl).setName(t("reference-settings_0023")).setDesc(t("reference-settings_0024", { version }));
}

module.exports = {
  REFERENCE_TABS,
  renderReferenceSettings,
};
