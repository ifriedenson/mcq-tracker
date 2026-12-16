"use strict";
/*
 * Calendar settings live in their own module so the main settings page stays small
 * as the calendar grows. Everything here mutates the plugin's calendar settings and
 * saves immediately, like the rest of the settings page.
 */
const { Notice, Setting } = require("obsidian");
const { errorDetail, str } = require("./util");
const {
  BREAK_ICON_OPTIONS,
  CLASS_CATEGORIES,
  normalizeCourseRegistry,
  normalizeFolder,
  normalizeReadingWeeks,
  normalizeTermDate,
} = require("./calendar-model");
const { openExternal, renderSettingsTabs } = require("./settings-ui");
const { t, tp, currentLanguage } = require("./strings");
const { localeFor } = require("./date-format");

const CALENDAR_TABS = [
  { id: "about", get label() { return t("calendar-settings_0100"); }, icon: "sparkles" },
  { id: "schedules", get label() { return t("calendar-settings_0101"); }, icon: "calendar-days" },
  { id: "notes", get label() { return t("calendar-settings_0102"); }, icon: "file-text" },
  { id: "courses", get label() { return t("calendar-settings_0103"); }, icon: "book-marked" },
  { id: "exclusions", get label() { return t("calendar-settings_0104"); }, icon: "eye-off" },
  { id: "appearance", get label() { return t("calendar-settings_0105"); }, icon: "palette" },
  { id: "language", get label() { return t("calendar-settings_0106"); }, icon: "globe" },
];

// Break icon names come from calendar-model as English labels; the settings
// dropdown shows the translated name for each shipped icon id.
const BREAK_ICON_LABEL_KEYS = {
  coffee: "calendar-settings_0141",
  food: "calendar-settings_0142",
  pause: "calendar-settings_0143",
  hourglass: "calendar-settings_0144",
  walk: "calendar-settings_0145",
  book: "calendar-settings_0146",
  music: "calendar-settings_0147",
  sun: "calendar-settings_0148",
  moon: "calendar-settings_0149",
  spark: "calendar-settings_0150",
  battery: "calendar-settings_0151",
  clock: "calendar-settings_0152",
  leaf: "calendar-settings_0153",
  smile: "calendar-settings_0154",
};

function breakIconLabel(id, fallback) {
  const key = BREAK_ICON_LABEL_KEYS[id];
  if (!key) return fallback;
  return t(key); // i18n-allow-dynamic: id selects a shipped break-icon label key
}

const REPO_URL = "https://github.com/ifriedenson/mcq-tracker";
const ISSUES_URL = `${REPO_URL}/issues`;

function renderCalendarSettings(containerEl, plugin, redisplay, activeTab, setTab) {
  const cal = plugin.settings.calendar;
  const current = CALENDAR_TABS.some((tab) => tab.id === activeTab) ? activeTab : "about";
  renderSettingsTabs(
    containerEl,
    CALENDAR_TABS,
    current,
    (id) => (typeof setTab === "function" ? setTab(id) : redisplay()),
    { className: "qt-settings-tabs", tabClass: "qt-settings-tab" }
  );

  const section = containerEl.createDiv({ cls: "qt-settings-section" });
  if (current === "about") return renderAbout(section, plugin);
  if (!cal.enabled && current !== "schedules") {
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("calendar-settings_0107"),
    });
  }
  if (current === "schedules") return renderSchedules(section, plugin, redisplay);
  if (current === "notes") return renderNotes(section, plugin, redisplay);
  if (current === "courses") return renderCourses(section, plugin, redisplay);
  if (current === "exclusions") return renderExclusions(section, plugin);
  if (current === "appearance") return renderAppearance(section, plugin);
  return renderLanguage(section, plugin);
}

function renderAbout(containerEl, plugin) {
  const quick = containerEl.createDiv({ cls: "qt-settings-card" });
  quick.createEl("h3", { text: t("calendar-settings_0108") });
  const steps = quick.createEl("ol");
  const step1 = steps.createEl("li");
  step1.createEl("strong", { text: t("calendar-settings_0109") });
  step1.createEl("span", { text: t("calendar-settings_0110") });
  const step2 = steps.createEl("li");
  step2.createEl("strong", { text: t("calendar-settings_0111") });
  step2.createEl("span", { text: t("calendar-settings_0112") });
  const step3 = steps.createEl("li");
  step3.createEl("strong", { text: t("calendar-settings_0113") });
  step3.createEl("span", { text: t("calendar-settings_0114") });

  const practice = containerEl.createDiv({ cls: "qt-settings-card" });
  practice.createEl("h3", { text: t("calendar-settings_0115") });
  const tips = practice.createEl("ul");
  const tip1 = tips.createEl("li");
  tip1.createEl("strong", { text: t("calendar-settings_0116") });
  tip1.createEl("span", { text: t("calendar-settings_0117") });
  const tip2 = tips.createEl("li");
  tip2.createEl("strong", { text: t("calendar-settings_0118") });
  tip2.createEl("span", { text: t("calendar-settings_0119") });
  const tip3 = tips.createEl("li");
  tip3.createEl("strong", { text: t("calendar-settings_0120") });
  tip3.createEl("span", { text: t("calendar-settings_0121") });

  const version = (plugin.manifest && plugin.manifest.version) || "";
  new Setting(containerEl)
    .setName(t("calendar-settings_0001"))
    .setDesc(t("calendar-settings_0128", { versionBit: version ? t("calendar-settings_0133", { version }) : "" }))
    .addButton((b) =>
      b.setButtonText(t("calendar-settings_0002")).onClick(() => openExternal(REPO_URL))
    )
    .addButton((b) =>
      b.setButtonText(t("calendar-settings_0003")).onClick(() => openExternal(ISSUES_URL))
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0004"))
    .setDesc(t("calendar-settings_0005"))
    .addButton((b) => b.setButtonText(t("calendar-settings_0006")).onClick(() => plugin.activateCalendar()));
}

function renderSchedules(containerEl, plugin, redisplay) {
  const cal = plugin.settings.calendar;
  new Setting(containerEl).setName(t("calendar-settings_0007")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0008"))
    .setDesc(t("calendar-settings_0009"))
    .addToggle((field) =>
      field.setValue(!!cal.enabled).onChange(async (v) => {
        cal.enabled = v;
        await plugin.save();
        await plugin.onCalendarToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("calendar-settings_0010"))
    .setDesc(t("calendar-settings_0011"))
    .addToggle((field) =>
      field.setValue(!!cal.autoSync).onChange(async (v) => {
        cal.autoSync = v;
        await plugin.save();
      })
    );

  new Setting(containerEl).setName(t("calendar-settings_0012")).setHeading();
  if (!cal.sources.length) {
    containerEl.createEl("p", { cls: "setting-item-description", text: t("calendar-settings_0122") });
  }
  for (const src of cal.sources) {
    new Setting(containerEl)
      .setName(src.name)
      .setDesc(t("calendar-settings_0129", { where: src.type === "url" ? src.url : src.path, synced: src.lastSync ? t("calendar-settings_0130", { date: new Intl.DateTimeFormat(localeFor(currentLanguage()), { dateStyle: "short" }).format(new Date(src.lastSync)) }) : "" }))
      .addToggle((field) =>
        field.setValue(!src.hidden).onChange(async (v) => {
          src.hidden = !v;
          plugin.invalidateCalendar();
          await plugin.save();
          plugin.refreshCalendarViews();
        })
      )
      .addButton((b) =>
        b.setButtonText(t("calendar-settings_0013")).onClick(async () => {
          try {
            await plugin.syncCalendarSource(src.id);
            new Notice(t("calendar-settings_0014"));
          } catch (e) {
            new Notice(t("calendar-settings_0131", { detail: errorDetail(e) }), 9000);
          }
          redisplay();
        })
      )
      .addButton((b) =>
        b.setButtonText(t("calendar-settings_0015")).setWarning().onClick(async () => {
          await plugin.removeCalendarSource(src.id);
          redisplay();
        })
      );
  }
  new Setting(containerEl)
    .setName(t("calendar-settings_0016"))
    .setDesc(t("calendar-settings_0017"))
    .addButton((b) => b.setButtonText(t("calendar-settings_0018")).onClick(() => plugin.openCalendarImport()));

  new Setting(containerEl).setName(t("calendar-settings_0019")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("calendar-settings_0123"),
  });
  const saveTerm = async () => {
    plugin.invalidateCalendar();
    await plugin.save();
    plugin.refreshCalendarViews();
  };
  new Setting(containerEl)
    .setName(t("calendar-settings_0020"))
    .setDesc(t("calendar-settings_0021"))
    .addText((field) => {
      field.inputEl.type = "date";
      field.setValue(cal.semesterStart || "").onChange(async (v) => {
        const start = normalizeTermDate(v);
        if (start && cal.semesterEnd && cal.semesterEnd < start) {
          cal.semesterStart = "";
          cal.semesterEnd = "";
          new Notice(t("calendar-settings_0022"));
          await saveTerm();
          redisplay();
          return;
        }
        cal.semesterStart = start;
        await saveTerm();
      });
    });
  new Setting(containerEl)
    .setName(t("calendar-settings_0023"))
    .setDesc(t("calendar-settings_0024"))
    .addText((field) => {
      field.inputEl.type = "date";
      field.setValue(cal.semesterEnd || "").onChange(async (v) => {
        const end = normalizeTermDate(v);
        if (end && cal.semesterStart && end < cal.semesterStart) {
          cal.semesterEnd = "";
          new Notice(t("calendar-settings_0025"));
          await saveTerm();
          redisplay();
          return;
        }
        cal.semesterEnd = end;
        await saveTerm();
      });
    });
  new Setting(containerEl)
    .setName(t("calendar-settings_0026"))
    .setDesc(t("calendar-settings_0027"))
    .addTextArea((field) => {
      field.inputEl.rows = 4;
      field.setPlaceholder(t("calendar-settings_0028"));
      field.setValue(cal.readingWeeks.map((r) => `${r.start}${r.end !== r.start ? ` ~ ${r.end}` : ""}${r.label ? ` ${r.label}` : ""}`).join("\n"));
      field.onChange(async (v) => {
        cal.readingWeeks = normalizeReadingWeeks(v);
        await saveTerm();
      });
    });

  new Setting(containerEl).setName(t("calendar-settings_0029")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0030"))
    .setDesc(t("calendar-settings_0031"))
    .addButton((b) => b.setButtonText(t("calendar-settings_0032")).onClick(() => plugin.exportCalendarIcs()));
}

function renderNotes(containerEl, plugin, redisplay) {
  const cal = plugin.settings.calendar;
  new Setting(containerEl).setName(t("calendar-settings_0033")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0034"))
    .setDesc(t("calendar-settings_0035"))
    .addText((field) =>
      field.setPlaceholder(t("calendar-settings_0036")).setValue(cal.noteFolder).onChange(async (v) => {
        cal.noteFolder = v.trim();
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0037"))
    .setDesc(t("calendar-settings_0038"))
    .addText((field) =>
      field.setPlaceholder(t("calendar-settings_0039")).setValue(cal.eventNoteFolder || "").onChange(async (v) => {
        cal.eventNoteFolder = normalizeFolder(v);
        await plugin.save();
        plugin.invalidateCalendar();
        plugin.refreshCalendarViews();
      })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0040"))
    .setDesc(t("calendar-settings_0041"))
    .addText((field) =>
      field.setValue(cal.noteNameFormat).onChange(async (v) => {
        cal.noteNameFormat = v;
        await plugin.save();
      })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0042"))
    .setDesc(t("calendar-settings_0043"))
    .addTextArea((field) => {
      field.inputEl.rows = 10;
      field.setValue(cal.noteTemplate).onChange(async (v) => {
        cal.noteTemplate = v;
        await plugin.save();
      });
    });

  new Setting(containerEl)
    .setName(t("calendar-settings_0044"))
    .setDesc(t("calendar-settings_0045"))
    .setHeading();
  const mappings = Object.entries(cal.subjectFolders);
  if (!mappings.length) {
    containerEl.createEl("p", { cls: "setting-item-description", text: t("calendar-settings_0124") });
  }
  for (const [subject, folder] of mappings) {
    new Setting(containerEl)
      .setName(subject)
      .addText((field) =>
        field.setValue(folder).onChange(async (v) => {
          cal.subjectFolders[subject] = v.trim();
          await plugin.save();
        })
      )
      .addButton((b) =>
        b.setButtonText(t("calendar-settings_0046")).onClick(async () => {
          delete cal.subjectFolders[subject];
          await plugin.save();
          redisplay();
        })
      );
  }

  new Setting(containerEl).setName(t("calendar-settings_0047")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0048"))
    .setDesc(t("calendar-settings_0049"))
    .addButton((b) => b.setButtonText(t("calendar-settings_0050")).onClick(() => plugin.openNextClassNote()));
}

function renderCourses(containerEl, plugin, redisplay) {
  const cal = plugin.settings.calendar;
  new Setting(containerEl).setName(t("calendar-settings_0051")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("calendar-settings_0125"),
  });

  if (!cal.courses.length) {
    containerEl.createEl("p", { cls: "setting-item-description", text: t("calendar-settings_0126") });
  }

  for (const course of cal.courses) {
    const card = containerEl.createDiv({ cls: "qt-settings-card qt-course-row" });
    const heading = new Setting(card)
      .setName(course.name || course.code)
      .setDesc([course.code, course.semester, course.instructor].filter(Boolean).join(" · ") || t("calendar-settings_0132"));
    heading.addButton((b) =>
      b.setButtonText(t("calendar-settings_0052")).setWarning().onClick(async () => {
        cal.courses = cal.courses.filter((row) => row.id !== course.id);
        await plugin.save();
        plugin.invalidateCalendar();
        plugin.refreshCalendarViews();
        redisplay();
      })
    );

    new Setting(card)
      .setName(t("calendar-settings_0053"))
      .setDesc(t("calendar-settings_0054"))
      .addText((field) => {
        const nameInput = field.setPlaceholder(t("calendar-settings_0055")).setValue(course.name);
        nameInput.inputEl.addEventListener("blur", async () => {
          if (await plugin.renameCalendarCourse(course.id, nameInput.inputEl.value)) redisplay();
        });
      })
      .addText((field) =>
        field.setPlaceholder(t("calendar-settings_0056")).setValue(course.code).onChange(async (v) => {
          course.code = v.trim();
          await plugin.save();
        })
      );

    new Setting(card)
      .setName(t("calendar-settings_0057"))
      .setDesc(t("calendar-settings_0058"))
      .addText((field) =>
        field.setPlaceholder(t("calendar-settings_0059")).setValue(course.folder).onChange(async (v) => {
          course.folder = v.trim().replace(/^\/+|\/+$/g, "");
          await plugin.save();
        })
      );

    new Setting(card)
      .setName(t("calendar-settings_0060"))
      .setDesc(t("calendar-settings_0061"))
      .addText((field) => {
        field.inputEl.type = "number";
        field.inputEl.min = "0";
        field.inputEl.max = "500";
        field.setPlaceholder("0");
        field.setValue(String(course.totalTopics || 0)).onChange(async (v) => {
          const n = Math.round(Number(v));
          course.totalTopics = Number.isFinite(n) ? Math.max(0, Math.min(500, n)) : 0;
          await plugin.save();
          plugin.refreshViews();
        });
      });

    new Setting(card)
      .setName(t("calendar-settings_0062"))
      .setDesc(t("calendar-settings_0063"))
      .addText((field) =>
        field.setPlaceholder(t("calendar-settings_0064")).setValue(course.semester).onChange(async (v) => {
          course.semester = v.trim();
          await plugin.save();
        })
      )
      .addText((field) =>
        field.setPlaceholder(t("calendar-settings_0065")).setValue(course.instructor).onChange(async (v) => {
          course.instructor = v.trim();
          await plugin.save();
        })
      );

    new Setting(card)
      .setName(t("calendar-settings_0066"))
      .setDesc(t("calendar-settings_0067"))
      .addText((field) => {
        field.inputEl.type = "number";
        field.inputEl.min = "0";
        field.inputEl.max = "30";
        field.setPlaceholder(t("calendar-settings_0068"));
        field.setValue(String(course.credits)).onChange(async (v) => {
          const n = Math.round(Number(v));
          course.credits = Number.isFinite(n) ? Math.max(0, Math.min(30, n)) : 3;
          await plugin.save();
          plugin.refreshViews();
        });
      })
      .addColorPicker((c) =>
        c.setValue(course.color || "#3b82f6").onChange(async (v) => {
          course.color = v;
          await plugin.save();
          plugin.invalidateCalendar();
          plugin.refreshCalendarViews();
        })
      )
      .addButton((b) =>
        b.setButtonText(t("calendar-settings_0069")).onClick(async () => {
          course.color = "";
          await plugin.save();
          plugin.invalidateCalendar();
          plugin.refreshCalendarViews();
          redisplay();
        })
      );
  }

  new Setting(containerEl)
    .setName(t("calendar-settings_0070"))
    .setDesc(t("calendar-settings_0071"))
    .addText((field) => field.setPlaceholder(t("calendar-settings_0072")).setValue(cal._newCourseName || "").onChange((v) => (cal._newCourseName = v)))
    .addText((field) => field.setPlaceholder(t("calendar-settings_0073")).setValue(cal._newCourseCode || "").onChange((v) => (cal._newCourseCode = v)))
    .addButton((b) =>
      b.setButtonText(t("calendar-settings_0074")).onClick(async () => {
        const name = str(cal._newCourseName).trim();
        const code = str(cal._newCourseCode).trim();
        if (!name && !code) return;
        const folder = cal.subjectFolders[name] || cal.subjectFolders[code] || "";
        cal.courses = normalizeCourseRegistry([...cal.courses, { name, code, folder, credits: 3 }]);
        cal._newCourseName = "";
        cal._newCourseCode = "";
        await plugin.save();
        plugin.invalidateCalendar();
        plugin.refreshCalendarViews();
        redisplay();
      })
    );
}

function renderExclusions(containerEl, plugin) {
  const cal = plugin.settings.calendar;
  new Setting(containerEl).setName(t("calendar-settings_0075")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0076"))
    .setDesc(t("calendar-settings_0077"))
    .addText((field) =>
      field.setValue(cal.excludedSubjects.join(", ")).onChange(async (v) => {
        cal.excludedSubjects = v.split(",").map((x) => x.trim()).filter(Boolean);
        plugin.invalidateCalendar();
        await plugin.save();
        plugin.refreshCalendarViews();
      })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0078"))
    .setDesc(t("calendar-settings_0079"))
    .addText((field) =>
      field.setValue(cal.excludedKeywords.join(", ")).onChange(async (v) => {
        cal.excludedKeywords = v.split(",").map((x) => x.trim()).filter(Boolean);
        plugin.invalidateCalendar();
        await plugin.save();
        plugin.refreshCalendarViews();
      })
    );
}

function renderAppearance(containerEl, plugin) {
  const cal = plugin.settings.calendar;

  new Setting(containerEl).setName(t("calendar-settings_0080")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0081"))
    .setDesc(t("calendar-settings_0082"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0";
      field.inputEl.max = "1600";
      field.inputEl.step = "10";
      field.setValue(String(cal.calendarMaxWidth || 0)).onChange(async (v) => {
        const n = Math.round(Number(v));
        cal.calendarMaxWidth = Number.isFinite(n) ? Math.max(0, Math.min(1600, n)) : 0;
        await plugin.save();
        plugin.refreshCalendarViews();
      });
    });

  new Setting(containerEl).setName(t("calendar-settings_0083")).setHeading();
  if (!cal.timelineGaps) cal.timelineGaps = {};
  const gaps = cal.timelineGaps;
  let gapDetails = null;
  new Setting(containerEl)
    .setName(t("calendar-settings_0084"))
    .setDesc(t("calendar-settings_0085"))
    .addToggle((field) =>
      field.setValue(!!gaps.enabled).onChange(async (v) => {
        gaps.enabled = v;
        if (gapDetails) gapDetails.style.display = v ? "" : "none";
        await plugin.save();
        plugin.refreshCalendarViews();
      })
    );
  gapDetails = containerEl.createDiv();
  gapDetails.style.display = gaps.enabled ? "" : "none";
  new Setting(gapDetails)
    .setName(t("calendar-settings_0086"))
    .addDropdown((d) =>
      d
        .addOptions({
          pill: t("calendar-settings_0134"),
          line: t("calendar-settings_0135"),
          card: t("calendar-settings_0136"),
          text: t("calendar-settings_0127"),
        })
        .setValue(gaps.style || "pill")
        .onChange(async (v) => {
          gaps.style = v;
          await plugin.save();
          plugin.refreshCalendarViews();
        })
    );
  new Setting(gapDetails)
    .setName(t("calendar-settings_0087"))
    .addDropdown((d) =>
      d
        .addOptions(Object.fromEntries(BREAK_ICON_OPTIONS.map(([id, label]) => [id, breakIconLabel(id, label)])))
        .setValue(gaps.icon || "coffee")
        .onChange(async (v) => {
          gaps.icon = v;
          await plugin.save();
          plugin.refreshCalendarViews();
        })
    );
  new Setting(gapDetails)
    .setName(t("calendar-settings_0088"))
    .setDesc(t("calendar-settings_0089"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "1";
      field.inputEl.step = "5";
      field.setValue(String(gaps.minMinutes || 15)).onChange(async (v) => {
        const n = parseInt(v, 10);
        gaps.minMinutes = Number.isFinite(n) && n >= 1 ? n : 15;
        await plugin.save();
        plugin.refreshCalendarViews();
      });
    });
  new Setting(gapDetails)
    .setName(t("calendar-settings_0090"))
    .setDesc(t("calendar-settings_0091"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0";
      field.inputEl.step = "5";
      field.setValue(gaps.maxMinutes ? String(gaps.maxMinutes) : "").onChange(async (v) => {
        const n = parseInt(v, 10);
        gaps.maxMinutes = Number.isFinite(n) && n >= 0 ? n : 0;
        await plugin.save();
        plugin.refreshCalendarViews();
      });
    });

  new Setting(containerEl).setName(t("calendar-settings_0092")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0093"))
    .setDesc(t("calendar-settings_0094"))
    .addText((field) => {
      field.inputEl.type = "number";
      field.inputEl.min = "0";
      field.inputEl.max = "60";
      field.inputEl.step = "5";
      field.setValue(String(cal.studySlotBufferMinutes)).onChange(async (v) => {
        const n = parseInt(v, 10);
        cal.studySlotBufferMinutes = Number.isFinite(n) && n >= 0 && n <= 60 ? n : 5;
        await plugin.save();
      });
    });

  new Setting(containerEl).setName(t("calendar-settings_0095")).setHeading();
  for (const category of CLASS_CATEGORIES) {
    new Setting(containerEl).setName(category.label).addColorPicker((c) =>
      c.setValue(cal.classColors[category.id] || category.color).onChange(async (v) => {
        cal.classColors[category.id] = v;
        await plugin.save();
        plugin.refreshCalendarViews();
      })
    );
  }
}

function renderLanguage(containerEl, plugin) {
  const cal = plugin.settings.calendar;
  new Setting(containerEl).setName(t("calendar-settings_0096")).setHeading();
  new Setting(containerEl)
    .setName(t("calendar-settings_0097"))
    .addDropdown((d) =>
      d
        .addOptions({ monday: t("calendar-settings_0137"), sunday: t("calendar-settings_0138") })
        .setValue(cal.firstDayOfWeek)
        .onChange(async (v) => {
          cal.firstDayOfWeek = v;
          await plugin.save();
          plugin.refreshCalendarViews();
        })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0098"))
    .addDropdown((d) =>
      d
        .addOptions({ "24h": t("calendar-settings_0139"), "12h": t("calendar-settings_0140") })
        .setValue(cal.timeFormat)
        .onChange(async (v) => {
          cal.timeFormat = v;
          await plugin.save();
          plugin.refreshCalendarViews();
        })
    );
  new Setting(containerEl)
    .setName(t("calendar-settings_0099"))
    .addDropdown((d) =>
      d
        .addOptions({ "YYYY-MM-DD": "2026-10-05", "DD.MM.YYYY": "05.10.2026", "DD/MM/YYYY": "05/10/2026", "MM/DD/YYYY": "10/05/2026" })
        .setValue(cal.dateFormat)
        .onChange(async (v) => {
          cal.dateFormat = v;
          await plugin.save();
          plugin.refreshCalendarViews();
        })
    );
}

module.exports = { CALENDAR_TABS, renderCalendarSettings };
