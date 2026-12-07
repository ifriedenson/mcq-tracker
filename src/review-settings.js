"use strict";
/* Settings pages for the four Spaceforge-derived study tools. */
const { Setting } = require("obsidian");
const { LOCAL_EVENT_CATEGORIES } = require("./local-events");
const { normalizeNoteReviewDockSettings } = require("./note-review-dock");
const { normalizeReviewCalendarSettings, workloadLabel } = require("./review-calendar");
const { normalizeStudyStatsSettings } = require("./study-stats");
const { t, tp } = require("./strings");

function heading(containerEl, title, description) {
  containerEl.createEl("h2", { text: title });
  containerEl.createEl("p", { cls: "setting-item-description", text: description });
}

function renderNoteReviewSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  st.noteReviewDock = normalizeNoteReviewDockSettings(st.noteReviewDock);
  heading(
    containerEl,
    "Note review",
    "A grading bar docked under the open note. It reuses the whole-note queue and the same ladder, FSRS or SM-2 scheduler as the review modal; no second schedule is kept."
  );
  new Setting(containerEl)
    .setName(t("review-settings_0006"))
    .setDesc(t("review-settings_0007"))
    .addToggle((field) =>
      field.setValue(plugin.noteReviewDockEnabled()).onChange(async (v) => {
        st.noteReviewDock.enabled = v;
        await plugin.save();
        plugin.refreshNoteReviewDock();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0008"))
    .setDesc(t("review-settings_0009"))
    .addToggle((field) =>
      field.setValue(st.noteReviewDock.keyboard).onChange(async (v) => {
        st.noteReviewDock.keyboard = v;
        await plugin.save();
        plugin.refreshNoteReviewDock();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0010"))
    .setDesc(t("review-settings_0011"))
    .addToggle((field) =>
      field.setValue(st.noteReviewDock.requeueEnabled !== false).onChange(async (v) => {
        st.noteReviewDock.requeueEnabled = v;
        await plugin.save();
        plugin.refreshNoteReviewDock();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0012"))
    .setDesc(t("review-settings_0013"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "25";
      field.setValue(String(st.noteReviewDock.requeueLimit));
      field.onChange(async (v) => {
        st.noteReviewDock = normalizeNoteReviewDockSettings({ ...st.noteReviewDock, requeueLimit: v });
        await plugin.save();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0014"))
    .setDesc(t("review-settings_0015"))
    .addDropdown((d) => {
      d.addOption("auto", t("review-settings_0001"));
      d.addOption("row", t("review-settings_0002"));
      d.addOption("stacked", t("review-settings_0003"));
      d.setValue(st.noteReviewDock.gradeLayout).onChange(async (v) => {
        st.noteReviewDock = normalizeNoteReviewDockSettings({ ...st.noteReviewDock, gradeLayout: v });
        await plugin.save();
        plugin.refreshNoteReviewDock();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0016"))
    .setDesc(t("review-settings_0017"))
    .addToggle((field) =>
      field.setValue(st.noteReviewDock.reportEnabled === true).onChange(async (v) => {
        st.noteReviewDock = normalizeNoteReviewDockSettings({ ...st.noteReviewDock, reportEnabled: v });
        await plugin.save();
        plugin.refreshNoteReviewDock();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0018"))
    .setDesc(t("review-settings_0019"))
    .addText((field) => {
      field.setPlaceholder(t("review-settings_0020"));
      field.setValue(st.noteReviewDock.reportFolder || "");
      field.onChange(async (v) => {
        st.noteReviewDock = normalizeNoteReviewDockSettings({ ...st.noteReviewDock, reportFolder: v });
        await plugin.save();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0021"))
    .setDesc(t("review-settings_0022"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "50";
      field.setValue(String(st.noteReviewDock.lapseThreshold));
      field.onChange(async (v) => {
        st.noteReviewDock = normalizeNoteReviewDockSettings({ ...st.noteReviewDock, lapseThreshold: v });
        await plugin.save();
      });
    });
  const queue = plugin.getNoteQueue({ limit: 0 });
  new Setting(containerEl)
    .setName(t("review-settings_0023"))
    .setDesc(tp("review-settings_0064", queue.counts.due, { due: queue.counts.due, fresh: queue.counts.new }))
    .addButton((b) => b.setButtonText(t("review-settings_0024")).onClick(() => plugin.openNextDueNote()));
  new Setting(containerEl)
    .setName(t("review-settings_0025"))
    .setDesc(t("review-settings_0026"))
    .addButton((b) => b.setButtonText(t("review-settings_0027")).onClick(() => plugin.openSettings()));
}

function renderReviewCalendarSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  st.reviewCalendar = normalizeReviewCalendarSettings(st.reviewCalendar);
  heading(
    containerEl,
    "Review calendar",
    "A due-date calendar and next-7-day workload estimate for whole notes and cards. It reads next_review; imported .ics classes and exam-aware question scheduling are not involved."
  );
  new Setting(containerEl)
    .setName(t("review-settings_0028"))
    .setDesc(t("review-settings_0029"))
    .addToggle((field) =>
      field.setValue(plugin.reviewCalendarEnabled()).onChange(async (v) => {
        st.reviewCalendar.enabled = v;
        await plugin.save();
        await plugin.onReviewCalendarToggled();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0030"))
    .setDesc(t("review-settings_0031"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0.25";
      field.inputEl.max = "60";
      field.inputEl.step = "0.25";
      field.setValue(String(st.reviewCalendar.noteMinutes));
      field.onChange(async (v) => {
        st.reviewCalendar = normalizeReviewCalendarSettings({ ...st.reviewCalendar, noteMinutes: v });
        await plugin.save();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0032"))
    .setDesc(t("review-settings_0033"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0.25";
      field.inputEl.max = "60";
      field.inputEl.step = "0.25";
      field.setValue(String(st.reviewCalendar.cardMinutes));
      field.onChange(async (v) => {
        st.reviewCalendar = normalizeReviewCalendarSettings({ ...st.reviewCalendar, cardMinutes: v });
        await plugin.save();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0034"))
    .setDesc(t("review-settings_0035"))
    .addToggle((field) =>
      field.setValue(st.reviewCalendar.showCards !== false).onChange(async (v) => {
        st.reviewCalendar.showCards = v;
        await plugin.save();
        plugin.refreshViews();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0036"))
    .setDesc(t("review-settings_0037"))
    .addToggle((field) =>
      field.setValue(st.reviewCalendar.detectMainNote !== false).onChange(async (v) => {
        st.reviewCalendar.detectMainNote = v;
        await plugin.save();
      })
    );
  const forecast = plugin.reviewCalendarSnapshot({ days: 7 });
  new Setting(containerEl)
    .setName(t("review-settings_0038"))
    .setDesc(tp("review-settings_0065", forecast.next7.total, { total: forecast.next7.total, workload: workloadLabel(forecast.next7.minutes) }))
    .addButton((b) => b.setButtonText(t("review-settings_0039")).onClick(() => plugin.activateReviewCalendar()))
    .addButton((b) => b.setButtonText(t("review-settings_0040")).onClick(() => plugin.addActiveNoteToReview()))
    .addButton((b) => b.setButtonText(t("review-settings_0041")).onClick(() => plugin.addActiveFolderToReview()));
}

function renderStudyStatsSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  st.studyStats = normalizeStudyStatsSettings(st.studyStats);
  heading(
    containerEl,
    "Study statistics",
    "An Anki-style, read-only dashboard: true retention by card maturity, memory-now, interval/ease/stability/difficulty distributions, weekday rhythm, day detail and leeches."
  );
  new Setting(containerEl)
    .setName(t("review-settings_0042"))
    .setDesc(t("review-settings_0043"))
    .addToggle((field) =>
      field.setValue(plugin.studyStatsEnabled()).onChange(async (v) => {
        st.studyStats.enabled = v;
        await plugin.save();
        await plugin.onStudyStatsToggled();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0044"))
    .setDesc(t("review-settings_0045"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.max = "50";
      field.setValue(String(st.studyStats.leechThreshold));
      field.onChange(async (v) => {
        st.studyStats = normalizeStudyStatsSettings({ ...st.studyStats, leechThreshold: v });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0046"))
    .setDesc(t("review-settings_0047"))
    .addToggle((field) =>
      field.setValue(st.studyStats.durableRecall !== false).onChange(async (v) => {
        st.studyStats.durableRecall = v;
        await plugin.save();
        plugin.refreshViews();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0048"))
    .setDesc(t("review-settings_0049"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "2";
      field.inputEl.max = "10";
      field.setValue(String(st.studyStats.durableDays || 2));
      field.onChange(async (v) => {
        st.studyStats = normalizeStudyStatsSettings({ ...st.studyStats, durableDays: v });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0050"))
    .setDesc(t("review-settings_0051"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "4";
      field.inputEl.max = "52";
      field.setValue(String(st.studyStats.heatmapWeeks || 12));
      field.onChange(async (v) => {
        st.studyStats = normalizeStudyStatsSettings({ ...st.studyStats, heatmapWeeks: v });
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0052"))
    .setDesc(t("review-settings_0053"))
    .addButton((b) => b.setButtonText(t("review-settings_0054")).onClick(() => plugin.activateStudyStats()));
}

function renderLocalEventsSettings(containerEl, plugin, redisplay) {
  const st = plugin.settings;
  heading(
    containerEl,
    "Local events",
    "Your own calendar events, stored in plugin data. They are separate from imported .ics feeds and read-only Full Calendar notes; recurrence is expanded locally and no network request is made."
  );
  new Setting(containerEl)
    .setName(t("review-settings_0055"))
    .setDesc(t("review-settings_0056"))
    .addToggle((field) =>
      field.setValue(plugin.localEventsEnabled()).onChange(async (v) => {
        st.localEvents.enabled = v;
        await plugin.save();
        await plugin.onLocalEventsToggled();
        redisplay();
      })
    );
  new Setting(containerEl)
    .setName(t("review-settings_0057"))
    .setDesc(t("review-settings_0058"))
    .addDropdown((d) => {
      for (const category of LOCAL_EVENT_CATEGORIES) d.addOption(category.id, category.label);
      d.setValue(st.localEvents.defaultCategory || "study").onChange(async (v) => {
        st.localEvents.defaultCategory = v;
        await plugin.save();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0059"))
    .setDesc(t("review-settings_0060"))
    .addDropdown((d) => {
      d.addOption("monday", t("review-settings_0004"));
      d.addOption("sunday", t("review-settings_0005"));
      d.setValue(st.localEvents.weekStartsOn || "monday").onChange(async (v) => {
        st.localEvents.weekStartsOn = v;
        await plugin.save();
        plugin.refreshViews();
      });
    });
  new Setting(containerEl)
    .setName(t("review-settings_0061"))
    .setDesc(tp("review-settings_0066", (st.localEvents.events || []).length))
    .addButton((b) => b.setButtonText(t("review-settings_0062")).onClick(() => plugin.activateLocalEvents()))
    .addButton((b) => b.setButtonText(t("review-settings_0063")).onClick(() => plugin.openNewLocalEvent()));
}

module.exports = {
  renderLocalEventsSettings,
  renderNoteReviewSettings,
  renderReviewCalendarSettings,
  renderStudyStatsSettings,
};
