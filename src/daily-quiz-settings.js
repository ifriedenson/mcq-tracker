"use strict";
const { Setting } = require("obsidian");
const { localDate } = require("./util");
const { dailyDone, dailyStreak, foldersText, normalizeDailyQuiz } = require("./daily-quiz");
const { adaptiveDailyCount, normalizeQuickAdaptive } = require("./adaptive-session");
const { normalizeSimpleQuiz, simpleQuizDaySummary } = require("./simple-quiz");
const { normalizeSimpleNoteQuiz } = require("./simple-note-quiz");
const { t, tp } = require("./strings");

function renderDailySettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  const daily = normalizeDailyQuiz(st.dailyQuiz);
  const today = localDate();
  const streak = dailyStreak(daily, today);
  const done = dailyDone(daily, today);

  new Setting(containerEl).setName(t("daily-quiz-settings_0003")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("daily-quiz-settings_0029"),
  });

  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0004"))
    .setDesc(t("daily-quiz-settings_0005"))
    .addToggle((toggle) =>
      toggle.setValue(daily.enabled).onChange(async (value) => {
        st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), enabled: value };
        await plugin.save();
        plugin.refreshViews();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0006"))
    .setDesc(t("daily-quiz-settings_0007"))
    .addText((text) =>
      text
        .setValue(String(daily.count))
        .setPlaceholder("5")
        .onChange(async (value) => {
          const count = parseInt(value, 10);
          if (!Number.isFinite(count) || count < 1) return;
          st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), count: Math.min(50, count) };
          await plugin.save();
          plugin.refreshViews();
        })
    );

  const adaptive = normalizeQuickAdaptive(st.quickAdaptive);
  const plan = adaptiveDailyCount(plugin.getQuestions ? plugin.getQuestions() : [], daily, { today, settings: adaptive });
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0008"))
    .setDesc(
      adaptive.enabled
        ? `Today's set would use ${plan.value} question${plan.value === 1 ? "" : "s"} (${plan.band}). ${plan.reason || "The configured maximum still applies."}`
        : "Use the same recent-recall signal as Quick Practice to warm up or stretch the daily set. Off by default."
    )
    .addToggle((toggle) =>
      toggle.setValue(adaptive.enabled).onChange(async (value) => {
        st.quickAdaptive = { ...adaptive, enabled: value };
        await plugin.save();
        plugin.refreshViews();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0009"))
    .setDesc(t("daily-quiz-settings_0010"))
    .addToggle((toggle) =>
      toggle.setValue(daily.freezeEnabled).onChange(async (value) => {
        st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), freezeEnabled: value };
        await plugin.save();
        plugin.refreshViews();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0011"))
    .setDesc(t("daily-quiz-settings_0012"))
    .addText((text) =>
      text
        .setValue(String(daily.freezeEvery))
        .setPlaceholder("5")
        .onChange(async (value) => {
          const every = Math.round(Number(value));
          if (!Number.isFinite(every) || every < 2) return;
          st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), freezeEvery: Math.min(50, every) };
          await plugin.save();
          redisplay();
        })
    );

  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0013"))
    .setDesc(t("daily-quiz-settings_0014"))
    .addTextArea((area) =>
      area
        .setValue(foldersText(daily.folders))
        .setPlaceholder(t("daily-quiz-settings_0015"))
        .onChange(async (value) => {
          st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), folders: value };
          await plugin.save();
          plugin.refreshViews();
        })
    );

  const freezeText = daily.freezeEnabled ? tp("daily-quiz-settings_0033", daily.freezes) : "";
  const doneWord = done ? t("daily-quiz-settings_0035") : t("daily-quiz-settings_0036");
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0016"))
    .setDesc(tp("daily-quiz-settings_0034", streak, { best: daily.best, freeze: freezeText, done: doneWord }))
    .addButton((button) => button.setButtonText(t("daily-quiz-settings_0017")).setCta().onClick(() => plugin.startDailyQuiz()))
    .addExtraButton((button) =>
      button
        .setIcon("reset")
        .setTooltip(t("daily-quiz-settings_0018"))
        .onClick(async () => {
          st.dailyQuiz = { ...normalizeDailyQuiz(st.dailyQuiz), streak: 0, best: 0, freezes: 0, completions: 0, lastCompleted: "" };
          await plugin.save();
          plugin.refreshViews();
          redisplay();
        })
    );

  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("daily-quiz-settings_0030"),
  });

  new Setting(containerEl).setName(t("daily-quiz-settings_0019")).setHeading();
  const simple = normalizeSimpleQuiz(st.simpleQuiz);
  const simpleToday = simpleQuizDaySummary(simple, today);
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("daily-quiz-settings_0031"),
  });
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0020"))
    .setDesc(t("daily-quiz-settings_0037", { streak: simpleToday.streak, best: simple.best, cards: simpleToday.cards, quizzes: simpleToday.quizzes }))
    .addButton((button) =>
      button.setButtonText(t("daily-quiz-settings_0021")).onClick(async () => {
        const next = normalizeSimpleQuiz(st.simpleQuiz);
        st.simpleQuiz = { ...next, stats: { days: {}, streak: 0, best: 0, lastCompleted: "" } };
        await plugin.save();
        redisplay();
      })
    );

  new Setting(containerEl).setName(t("daily-quiz-settings_0022")).setHeading();
  const noteQuiz = normalizeSimpleNoteQuiz(st.simpleNoteQuiz);
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("daily-quiz-settings_0032"),
  });
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0023"))
    .setDesc(t("daily-quiz-settings_0024"))
    .addText((text) =>
      text.setValue(noteQuiz.questionMark).onChange(async (value) => {
        const requested = String(value || "").trim();
        if (!requested) return;
        st.simpleNoteQuiz = { ...normalizeSimpleNoteQuiz(st.simpleNoteQuiz), questionMark: requested.slice(0, 16) };
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0025"))
    .setDesc(t("daily-quiz-settings_0026"))
    .addDropdown((dropdown) =>
      dropdown
        .addOption("blank", t("daily-quiz-settings_0001"))
        .addOption("bullet", t("daily-quiz-settings_0002"))
        .setValue(noteQuiz.separator)
        .onChange(async (value) => {
          st.simpleNoteQuiz = { ...normalizeSimpleNoteQuiz(st.simpleNoteQuiz), separator: value };
          await plugin.save();
        })
    );
  new Setting(containerEl)
    .setName(t("daily-quiz-settings_0027"))
    .setDesc(t("daily-quiz-settings_0028"))
    .addToggle((toggle) =>
      toggle.setValue(noteQuiz.shuffle).onChange(async (value) => {
        st.simpleNoteQuiz = { ...normalizeSimpleNoteQuiz(st.simpleNoteQuiz), shuffle: value };
        await plugin.save();
      })
    );
}

module.exports = {
  renderDailySettings,
};
