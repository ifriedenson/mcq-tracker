"use strict";
const { Setting } = require("obsidian");
const { normalizePomodoroSettings } = require("./pomodoro");
const { t, tp } = require("./strings");

function numberSetting(container, name, description, value, min, max, onChange) {
  new Setting(container)
    .setName(name)
    .setDesc(description)
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = String(min);
      field.inputEl.max = String(max);
      field.setValue(String(value));
      field.onChange(onChange);
    });
}

function renderPomodoroSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  st.pomodoro = normalizePomodoroSettings(st.pomodoro);
  containerEl.createEl("h2", { text: t("pomodoro-settings_0012") });
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("pomodoro-settings_0013"),
  });
  new Setting(containerEl)
    .setName(t("pomodoro-settings_0001"))
    .setDesc(t("pomodoro-settings_0002"))
    .addToggle((field) =>
      field.setValue(plugin.pomodoroEnabled()).onChange(async (v) => {
        st.pomodoro.enabled = v;
        await plugin.save();
        plugin.onPomodoroToggled();
        redisplay();
      })
    );
  numberSetting(containerEl, "Focus minutes", "Length of one work phase.", st.pomodoro.workMinutes, 1, 180, async (v) => {
    st.pomodoro.workMinutes = v;
    st.pomodoro = normalizePomodoroSettings(st.pomodoro);
    plugin.resetPomodoro(false);
    await plugin.save();
    plugin.refreshPomodoro();
  });
  numberSetting(containerEl, "Short break minutes", "Break after a normal focus session.", st.pomodoro.shortBreakMinutes, 1, 60, async (v) => {
    st.pomodoro.shortBreakMinutes = v;
    st.pomodoro = normalizePomodoroSettings(st.pomodoro);
    await plugin.save();
    plugin.refreshPomodoro();
  });
  numberSetting(containerEl, "Long break minutes", "Break after the configured number of focus sessions.", st.pomodoro.longBreakMinutes, 1, 120, async (v) => {
    st.pomodoro.longBreakMinutes = v;
    st.pomodoro = normalizePomodoroSettings(st.pomodoro);
    await plugin.save();
    plugin.refreshPomodoro();
  });
  numberSetting(containerEl, "Long break every", "Focus sessions before a long break.", st.pomodoro.longBreakEvery, 2, 12, async (v) => {
    st.pomodoro.longBreakEvery = v;
    st.pomodoro = normalizePomodoroSettings(st.pomodoro);
    await plugin.save();
    plugin.refreshPomodoro();
  });
  new Setting(containerEl)
    .setName(t("pomodoro-settings_0003"))
    .setDesc(t("pomodoro-settings_0004"))
    .addToggle((field) =>
      field.setValue(st.pomodoro.autoStartBreaks).onChange(async (v) => {
        st.pomodoro.autoStartBreaks = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("pomodoro-settings_0005"))
    .setDesc(t("pomodoro-settings_0006"))
    .addToggle((field) =>
      field.setValue(st.pomodoro.autoStartWork).onChange(async (v) => {
        st.pomodoro.autoStartWork = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("pomodoro-settings_0007"))
    .setDesc(t("pomodoro-settings_0008"))
    .addToggle((field) =>
      field.setValue(st.pomodoro.soundEnabled !== false).onChange(async (v) => {
        st.pomodoro.soundEnabled = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("pomodoro-settings_0009"))
    .setDesc(t("pomodoro-settings_0010"))
    .addButton((b) => b.setButtonText(t("pomodoro-settings_0011")).onClick(() => plugin.activatePomodoro()));
}

module.exports = { renderPomodoroSettings };
