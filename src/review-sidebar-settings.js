"use strict";
const { Setting } = require("obsidian");
const { normalizeReviewSidebarSettings } = require("./review-sidebar-model");
const { workloadLabel } = require("./review-calendar");
const { t, tp } = require("./strings");

function renderReviewSidebarSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  st.reviewSidebar = normalizeReviewSidebarSettings(st.reviewSidebar);
  containerEl.createEl("h2", { text: t("review-sidebar-settings_0024") });
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("review-sidebar-settings_0025"),
  });
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0007"))
    .setDesc(t("review-sidebar-settings_0008"))
    .addToggle((toggle) =>
      toggle.setValue(plugin.reviewSidebarEnabled()).onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, enabled: value });
        await plugin.save();
        plugin.refreshRibbon();
        if (!value) plugin.detachModuleLeaves([require("./constants").VIEW_TYPE_REVIEW_SIDEBAR]);
        plugin.refreshViews();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0009"))
    .setDesc(t("review-sidebar-settings_0010"))
    .addDropdown((dropdown) => {
      dropdown.addOption("due", t("review-sidebar-settings_0001"));
      dropdown.addOption("title", t("review-sidebar-settings_0002"));
      dropdown.addOption("time", t("review-sidebar-settings_0003"));
      dropdown.addOption("priority", t("review-sidebar-settings_0004"));
      dropdown.setValue(st.reviewSidebar.sort).onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, sort: value });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0011"))
    .setDesc(t("review-sidebar-settings_0012"))
    .addText((text) => {
      text.inputEl.type = "number";
      text.inputEl.min = "1";
      text.inputEl.max = "90";
      text.setValue(String(st.reviewSidebar.upcomingDays));
      text.onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, upcomingDays: value });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0013"))
    .setDesc(t("review-sidebar-settings_0014"))
    .addToggle((toggle) =>
      toggle.setValue(st.reviewSidebar.showEstimates).onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, showEstimates: value });
        await plugin.save();
        plugin.refreshViews();
      })
    );
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0015"))
    .setDesc(t("review-sidebar-settings_0016"))
    .addText((hours) => {
      hours.inputEl.type = "number";
      hours.inputEl.min = "0";
      hours.inputEl.max = "24";
      hours.setPlaceholder(t("review-sidebar-settings_0017"));
      hours.setValue(String(st.reviewSidebar.overrideHours));
      hours.onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, overrideHours: value });
        await plugin.save();
        plugin.refreshViews();
      });
    })
    .addText((minutes) => {
      minutes.inputEl.type = "number";
      minutes.inputEl.min = "0";
      minutes.inputEl.max = "59";
      minutes.setPlaceholder(t("review-sidebar-settings_0018"));
      minutes.setValue(String(st.reviewSidebar.overrideMinutes));
      minutes.onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, overrideMinutes: value });
        await plugin.save();
        plugin.refreshViews();
      });
    })
    .addDropdown((dropdown) => {
      dropdown.addOption("add", t("review-sidebar-settings_0005"));
      dropdown.addOption("replace", t("review-sidebar-settings_0006"));
      dropdown.setValue(st.reviewSidebar.overrideMode).onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, overrideMode: value });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0019"))
    .setDesc(t("review-sidebar-settings_0020"))
    .addToggle((toggle) =>
      toggle.setValue(st.reviewSidebar.showPomodoro).onChange(async (value) => {
        st.reviewSidebar = normalizeReviewSidebarSettings({ ...st.reviewSidebar, showPomodoro: value });
        await plugin.save();
        plugin.refreshViews();
      })
    );
  const queue = plugin.getNoteQueue({ limit: 0 });
  new Setting(containerEl)
    .setName(t("review-sidebar-settings_0021"))
    .setDesc(`${queue.counts.due} note${queue.counts.due === 1 ? "" : "s"} · ${workloadLabel(plugin.reviewCalendarSnapshot({ days: 7 }).next7.minutes)} in the next 7 days.`)
    .addButton((button) => button.setButtonText(t("review-sidebar-settings_0022")).onClick(() => plugin.activateReviewSidebar()))
    .addButton((button) => button.setButtonText(t("review-sidebar-settings_0023")).onClick(() => plugin.activateReviewCalendar()));
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("review-sidebar-settings_0026"),
  });
}

module.exports = { renderReviewSidebarSettings };
