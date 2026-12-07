"use strict";
const { Setting } = require("obsidian");
const { renderSettingsTabs, openExternal } = require("./settings-ui");
const { str } = require("./util");
const { ASSIGNMENT_CATEGORIES, courseConfig } = require("./assignments");
const { t, tp } = require("./strings");

const ASSIGNMENTS_TABS = [
  { id: "grading", label: t("assignments-settings_0029"), icon: "percent" },
  { id: "courses", label: t("assignments-settings_0030"), icon: "school" },
  { id: "about", label: t("assignments-settings_0031"), icon: "info" },
];

function renderAssignmentsSettings(containerEl, plugin, redisplay, activeTab, setTab) {
  const current = ASSIGNMENTS_TABS.some((field) => field.id === activeTab) ? activeTab : "grading";
  renderSettingsTabs(
    containerEl,
    ASSIGNMENTS_TABS,
    current,
    (id) => (typeof setTab === "function" ? setTab(id) : redisplay()),
    { className: "qt-settings-tabs", tabClass: "qt-settings-tab" }
  );
  const section = containerEl.createDiv({ cls: "qt-settings-section" });
  if (!plugin.assignmentsEnabled()) {
    section.createEl("p", {
      cls: "setting-item-description",
      text: t("assignments-settings_0032"),
    });
  }
  if (current === "courses") return renderCourses(section, plugin, redisplay);
  if (current === "about") return renderAssignmentsAbout(section, plugin);
  renderGrading(section, plugin, redisplay);
}

function numberSetting(containerEl, name, desc, value, opts, onSave) {
  new Setting(containerEl)
    .setName(name)
    .setDesc(desc)
    .addText((field) => {
      field.inputEl.type = "number";
      if (opts && opts.min !== undefined) field.inputEl.min = String(opts.min);
      if (opts && opts.max !== undefined) field.inputEl.max = String(opts.max);
      field.setValue(String(value)).onChange((raw) => {
        const n = Number(raw);
        if (!Number.isFinite(n)) return;
        onSave(Math.max(opts && opts.min !== undefined ? opts.min : -Infinity, Math.min(opts && opts.max !== undefined ? opts.max : Infinity, n)));
      });
    });
}

function renderGrading(containerEl, plugin, redisplay) {
  const st = plugin.settings.assignments;

  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("assignments-settings_0033"),
  });

  new Setting(containerEl).setName(t("assignments-settings_0001")).setHeading();

  new Setting(containerEl)
    .setName(t("assignments-settings_0002"))
    .setDesc(t("assignments-settings_0003"))
    .addToggle((field) =>
      field.setValue(plugin.assignmentsEnabled()).onChange(async (v) => {
        st.enabled = v;
        await plugin.save();
        await plugin.onAssignmentsToggled();
        redisplay();
      })
    );

  new Setting(containerEl)
    .setName(t("assignments-settings_0004"))
    .setDesc(t("assignments-settings_0005"))
    .addText((field) =>
      field.setPlaceholder(t("assignments-settings_0006")).setValue(st.folder).onChange(async (v) => {
        st.folder = str(v).trim().replace(/^\/+|\/+$/g, "") || "Assignments";
        await plugin.save();
      })
    );

  numberSetting(
    containerEl,
    "Default target grade",
    "The course grade you are aiming for. A course can override it on the Courses tab.",
    st.targetGrade,
    { min: 0, max: 100 },
    async (n) => {
      st.targetGrade = n;
      await plugin.save();
      plugin.refreshViews();
    }
  );

  numberSetting(
    containerEl,
    "Default final weight",
    "How much the final is worth, as a percentage of the course. Used for the “what do I need on the final” calculation.",
    st.finalWeight,
    { min: 0, max: 100 },
    async (n) => {
      st.finalWeight = n;
      await plugin.save();
      plugin.refreshViews();
    }
  );

  new Setting(containerEl).setName(t("assignments-settings_0007")).setHeading();
  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("assignments-settings_0034"),
  });
  for (const category of st.categories) {
    numberSetting(
      containerEl,
      category.label,
      `Percentage of the course grade. The ${ASSIGNMENT_CATEGORIES.find((c) => c.id === category.id)?.label || category.label} category is currently set by this value.`,
      category.weight,
      { min: 0, max: 100 },
      async (n) => {
        category.weight = n;
        await plugin.save();
        plugin.refreshViews();
      }
    );
  }

  new Setting(containerEl)
    .setName(t("assignments-settings_0008"))
    .setDesc(t("assignments-settings_0009"))
    .addButton((b) => b.setButtonText(t("assignments-settings_0010")).onClick(() => plugin.openNewAssignment()));
  new Setting(containerEl)
    .setName(t("assignments-settings_0011"))
    .setDesc(t("assignments-settings_0012"))
    .addButton((b) => b.setButtonText(t("assignments-settings_0013")).onClick(() => plugin.activateAssignments()));
}

function ensureCourse(plugin, name) {
  const st = plugin.settings.assignments;
  let cfg = courseConfig(st, name);
  if (!cfg) {
    cfg = { name, credits: 3, target: null, finalWeight: null };
    st.courses.push(cfg);
  }
  return cfg;
}

function renderCourses(containerEl, plugin, redisplay) {
  const st = plugin.settings.assignments;
  const names = [];
  const seen = new Set();
  const add = (name) => {
    const clean = str(name).trim();
    if (!clean || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    names.push(clean);
  };
  for (const cfg of st.courses) add(cfg.name);
  for (const a of plugin.getAssignments()) add(a.course);

  containerEl.createEl("p", {
    cls: "setting-item-description",
    text: t("assignments-settings_0035"),
  });

  if (!names.length) {
    containerEl.createEl("p", { cls: "setting-item-description", text: t("assignments-settings_0036") });
  }

  for (const name of names) {
    const cfg = courseConfig(st, name);
    const row = cfg || { name, credits: 3, target: null, finalWeight: null };
    new Setting(containerEl)
      .setName(name)
      .setDesc(t("assignments-settings_0014"))
      .addText((field) => {
        field.inputEl.type = "number";
        field.inputEl.min = "0";
        field.inputEl.max = "30";
        field.setPlaceholder(t("assignments-settings_0015"));
        field.setValue(String(row.credits)).onChange(async (v) => {
          const c = ensureCourse(plugin, name);
          c.credits = Math.max(0, Math.min(30, Number(v) || 0));
          await plugin.save();
          plugin.refreshViews();
        });
      })
      .addText((field) => {
        field.inputEl.type = "number";
        field.inputEl.min = "0";
        field.inputEl.max = "100";
        field.setPlaceholder(t("assignments-settings_0016"));
        field.setValue(row.target === null ? "" : String(row.target)).onChange(async (v) => {
          const c = ensureCourse(plugin, name);
          c.target = str(v).trim() === "" ? null : Math.max(0, Math.min(100, Number(v) || 0));
          await plugin.save();
          plugin.refreshViews();
        });
      })
      .addText((field) => {
        field.inputEl.type = "number";
        field.inputEl.min = "0";
        field.inputEl.max = "100";
        field.setPlaceholder(t("assignments-settings_0017"));
        field.setValue(row.finalWeight === null ? "" : String(row.finalWeight)).onChange(async (v) => {
          const c = ensureCourse(plugin, name);
          c.finalWeight = str(v).trim() === "" ? null : Math.max(0, Math.min(100, Number(v) || 0));
          await plugin.save();
          plugin.refreshViews();
        });
      });
  }

  new Setting(containerEl)
    .setName(t("assignments-settings_0018"))
    .setDesc(t("assignments-settings_0019"))
    .addText((field) => field.setPlaceholder(t("assignments-settings_0020")).setValue(plugin.settings.assignments._newCourse || "").onChange((v) => (plugin.settings.assignments._newCourse = v)))
    .addButton((b) =>
      b.setButtonText(t("assignments-settings_0021")).onClick(async () => {
        const name = str(plugin.settings.assignments._newCourse).trim();
        if (!name) return;
        ensureCourse(plugin, name);
        plugin.settings.assignments._newCourse = "";
        await plugin.save();
        redisplay();
        plugin.refreshViews();
      })
    );
}

function renderAssignmentsAbout(containerEl, plugin) {
  new Setting(containerEl).setName(t("assignments-settings_0022")).setHeading();
  const card = containerEl.createDiv({ cls: "qt-settings-card" });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("assignments-settings_0037"),
  });
  card.createEl("p", {
    cls: "setting-item-description",
    text: t("assignments-settings_0038"),
  });
  new Setting(containerEl)
    .setName(t("assignments-settings_0023"))
    .setDesc(t("assignments-settings_0024"))
    .addButton((b) => b.setButtonText(t("assignments-settings_0025")).onClick(() => openExternal("https://github.com/ifriedenson/mcq-tracker#assignments-tasks-and-grades")));
  new Setting(containerEl)
    .setName(t("assignments-settings_0026"))
    .setDesc(t("assignments-settings_0027"))
    .addButton((b) => b.setButtonText(t("assignments-settings_0028")).onClick(() => plugin.activateAssignments()));
}

module.exports = {
  ASSIGNMENTS_TABS,
  renderAssignmentsSettings,
};
