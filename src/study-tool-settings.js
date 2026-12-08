"use strict";
/*
 * One settings module per study tool. Each distinct tool that came from the
 * MIT parity plan keeps its own page instead of sharing a single switch list,
 * so its options, data counts and entry points stay together.
 *
 * Every page controls settings the tool already reads; nothing here adds a new
 * store, provider or network request.
 */
const { Setting } = require("obsidian");
const studyTools = require("./study-tools");
const studyWorkspace = require("./study-workspace");
const readAloud = require("./read-aloud");
const lectureCompiler = require("./lecture-compiler");
const courseHealth = require("./course-health");
const feynmanAi = require("./feynman-ai");
const pdfAnnotationIndex = require("./pdf-annotation-index");
const schedulerFit = require("./scheduler-fit");
const studyMap = require("./study-map");
const vaultSearch = require("./vault-search");
const cardArchive = require("./card-archive");
const studyNudge = require("./study-nudge");
const courseTemplates = require("./course-templates");
const audioBookmarks = require("./audio-bookmarks");
const readingLibrary = require("./reading-library");
const timeBlocks = require("./time-blocks");
const citations = require("./citations");
const voiceMemo = require("./voice-memo");
const whisperRegistry = require("./whisper-registry");
const wordnet = require("./wordnet");
const tableEditor = require("./table-editor");
const { t, tp } = require("./strings");

/** Sidebar order follows the plan: local tools, then the workspace, then analysis. */
const STUDY_TOOL_SETTINGS_MODULES = [
  { id: "cornell", labelKey: "study-tool-settings_0004", get label() { return t("study-tool-settings_0004"); }, icon: "notebook-pen" },
  { id: "lecture-log", labelKey: "study-tool-settings_0005", get label() { return t("study-tool-settings_0005"); }, icon: "presentation" },
  { id: "study-goals", labelKey: "study-tool-settings_0006", get label() { return t("study-tool-settings_0006"); }, icon: "target" },
  { id: "feynman", labelKey: "study-tool-settings_0007", get label() { return t("study-tool-settings_0007"); }, icon: "brain" },
  { id: "recall-scheduler", labelKey: "study-tool-settings_0008", get label() { return t("study-tool-settings_0008"); }, icon: "rotate-ccw" },
  { id: "topic-planner", labelKey: "study-tool-settings_0009", get label() { return t("study-tool-settings_0009"); }, icon: "map" },
  { id: "study-flow", labelKey: "study-tool-settings_0010", get label() { return t("study-tool-settings_0010"); }, icon: "inbox" },
  { id: "subjects", labelKey: "study-tool-settings_0011", get label() { return t("study-tool-settings_0011"); }, icon: "folder-tree" },
  { id: "courses", labelKey: "study-tool-settings_0012", get label() { return t("study-tool-settings_0012"); }, icon: "graduation-cap" },
  { id: "study-tasks", labelKey: "study-tool-settings_0013", get label() { return t("study-tool-settings_0013"); }, icon: "check-square" },
  { id: "time-blocks", labelKey: "study-tool-settings_0014", get label() { return t("study-tool-settings_0014"); }, icon: "calendar-clock" },
  { id: "annotations", labelKey: "study-tool-settings_0015", get label() { return t("study-tool-settings_0015"); }, icon: "highlighter" },
  { id: "deep-notes", labelKey: "study-tool-settings_0016", get label() { return t("study-tool-settings_0016"); }, icon: "messages-square" },
  { id: "retention", labelKey: "study-tool-settings_0017", get label() { return t("study-tool-settings_0017"); }, icon: "line-chart" },
  { id: "vocabulary", labelKey: "study-tool-settings_0018", get label() { return t("study-tool-settings_0018"); }, icon: "book-a" },
  { id: "advanced-tables", labelKey: "study-tool-settings_0019", get label() { return t("study-tool-settings_0019"); }, icon: "table" },
  { id: "reading-library", labelKey: "study-tool-settings_0020", get label() { return t("study-tool-settings_0020"); }, icon: "library" },
  { id: "citations", labelKey: "study-tool-settings_0021", get label() { return t("study-tool-settings_0021"); }, icon: "book-marked" },
  { id: "quiz-index", labelKey: "study-tool-settings_0022", get label() { return t("study-tool-settings_0022"); }, icon: "list-checks" },
  { id: "quiz-maker", labelKey: "study-tool-settings_0023", get label() { return t("study-tool-settings_0023"); }, icon: "puzzle" },
  { id: "sat-math", labelKey: "study-tool-settings_0024", get label() { return t("study-tool-settings_0024"); }, icon: "calculator" },
  { id: "cbt-exam", labelKey: "study-tool-settings_0025", get label() { return t("study-tool-settings_0025"); }, icon: "monitor" },
  { id: "sfc-cards", labelKey: "study-tool-settings_0026", get label() { return t("study-tool-settings_0026"); }, icon: "gallery-horizontal" },
  { id: "course-health", labelKey: "study-tool-settings_0027", get label() { return t("study-tool-settings_0027"); }, icon: "stethoscope" },
  { id: "read-aloud", labelKey: "study-tool-settings_0028", get label() { return t("study-tool-settings_0028"); }, icon: "volume-2" },
  { id: "lecture-notes", labelKey: "study-tool-settings_0029", get label() { return t("study-tool-settings_0029"); }, icon: "file-text" },
  { id: "audio-bookmarks", labelKey: "study-tool-settings_0030", get label() { return t("study-tool-settings_0030"); }, icon: "bookmark" },
  { id: "feynman-ai", labelKey: "study-tool-settings_0031", get label() { return t("study-tool-settings_0031"); }, icon: "sparkles" },
  { id: "pdf-annotations", labelKey: "study-tool-settings_0032", get label() { return t("study-tool-settings_0032"); }, icon: "file-search" },
  { id: "scheduler-fit", labelKey: "study-tool-settings_0033", get label() { return t("study-tool-settings_0033"); }, icon: "gauge" },
  { id: "study-map", labelKey: "study-tool-settings_0034", get label() { return t("study-tool-settings_0034"); }, icon: "network" },
  { id: "vault-search", labelKey: "study-tool-settings_0035", get label() { return t("study-tool-settings_0035"); }, icon: "search" },
  { id: "card-archive", labelKey: "study-tool-settings_0036", get label() { return t("study-tool-settings_0036"); }, icon: "archive" },
  { id: "study-nudge", labelKey: "study-tool-settings_0037", get label() { return t("study-tool-settings_0037"); }, icon: "bell" },
  { id: "course-templates", labelKey: "study-tool-settings_0038", get label() { return t("study-tool-settings_0038"); }, icon: "file-plus" },
];

const DISABLED_HINT = "Off keeps its settings and your notes; it only hides the view, ribbon entry and command.";

/* ------------------------------------------------------------------ helpers */

function heading(containerEl, title, description) {
  containerEl.createEl("h2", { text: title });
  containerEl.createEl("p", { cls: "setting-item-description", text: description });
}

function numberField(containerEl, field, plugin) {
  new Setting(containerEl)
    .setName(field.name)
    .setDesc(field.desc || "")
    .addText((control) => {
      control.inputEl.type = "number";
      if (field.min !== undefined) control.inputEl.min = String(field.min);
      if (field.max !== undefined) control.inputEl.max = String(field.max);
      control.setValue(String(field.get(plugin)));
      control.onChange(async (v) => {
        await field.set(plugin, v);
        await plugin.save();
        if (typeof field.after === "function") field.after(plugin);
      });
    });
}

function textField(containerEl, field, plugin) {
  new Setting(containerEl)
    .setName(field.name)
    .setDesc(field.desc || "")
    .addText((control) => {
      if (field.placeholder) control.setPlaceholder(field.placeholder);
      control.setValue(String(field.get(plugin)));
      control.onChange(async (v) => {
        await field.set(plugin, v);
        await plugin.save();
        if (typeof field.after === "function") field.after(plugin);
      });
    });
}

function toggleField(containerEl, field, plugin) {
  new Setting(containerEl)
    .setName(field.name)
    .setDesc(field.desc || "")
    .addToggle((control) =>
      control.setValue(field.get(plugin) === true).onChange(async (v) => {
        await field.set(plugin, v);
        await plugin.save();
        if (typeof field.after === "function") field.after(plugin);
      })
    );
}

function selectField(containerEl, field, plugin) {
  new Setting(containerEl)
    .setName(field.name)
    .setDesc(field.desc || "")
    .addDropdown((d) => {
      for (const option of field.options) d.addOption(option.id, option.label);
      d.setValue(String(field.get(plugin))).onChange(async (v) => {
        await field.set(plugin, v);
        await plugin.save();
        if (typeof field.after === "function") field.after(plugin);
      });
    });
}

function renderField(containerEl, field, plugin) {
  if (field.type === "toggle") return toggleField(containerEl, field, plugin);
  if (field.type === "dropdown") return selectField(containerEl, field, plugin);
  if (field.type === "text") return textField(containerEl, field, plugin);
  return numberField(containerEl, field, plugin);
}

/** Writes one module object through its normalizer, so every page clamps the same way. */
function update(plugin, key, normalize, patch) {
  plugin.settings[key] = normalize({ ...plugin.settings[key], ...patch });
}

async function refreshModule(plugin, method) {
  const methods = Array.isArray(method) ? method : [method];
  for (const name of methods) {
    if (typeof name === "string" && typeof plugin[name] === "function") await plugin[name]();
  }
  if (typeof plugin.refreshViews === "function") plugin.refreshViews();
}

/* -------------------------------------------------------------------- pages */

const PAGES = {
  cornell: {
    title: t("study-tool-settings_0089"),
    description:
      t("study-tool-settings_0090"),
    enabledGetter: "cornellNotesEnabled",
    enable: (plugin, v) => update(plugin, "cornellNotes", studyTools.normalizeCornellSettings, { enabled: v }),
    afterToggle: "onStudyToolToggled",
    status: (plugin) => {
      const notes = plugin.app && plugin.app.vault ? plugin.app.vault.getMarkdownFiles().filter((f) => f.path) : [];
      return `Cornell blocks render in any Markdown note. ${notes.length} Markdown note${notes.length === 1 ? "" : "s"} can use a block.`;
    },
    open: { labelKey: "study-tool-settings_0039", get label() { return t("study-tool-settings_0039"); }, run: (plugin) => plugin.activateStudyTools("cornell") },
  },
  "lecture-log": {
    title: t("study-tool-settings_0091"),
    description:
      t("study-tool-settings_0092"),
    enabledGetter: "lectureLogEnabled",
    enable: (plugin, v) => update(plugin, "lectureLog", studyTools.normalizeLectureLog, { enabled: v }),
    afterToggle: "onStudyToolToggled",
    fields: [
      {
        type: "toggle",
        name: t("study-tool-settings_0093"),
        desc: t("study-tool-settings_0094"),
        get: (plugin) => studyTools.normalizeLectureLog(plugin.settings.lectureLog).afterClassPrompt,
        set: async (plugin, v) => update(plugin, "lectureLog", studyTools.normalizeLectureLog, { afterClassPrompt: v }),
      },
    ],
    status: (plugin) => {
      const data = studyTools.normalizeLectureLog(plugin.settings.lectureLog);
      const next = studyTools.nextLecture(data.lectures, new Date().toISOString().slice(0, 10));
      return `${data.lectures.length} lecture${data.lectures.length === 1 ? "" : "s"} logged${next ? `; next: ${next.title} on ${next.date}` : ""}.`;
    },
    open: { labelKey: "study-tool-settings_0040", get label() { return t("study-tool-settings_0040"); }, run: (plugin) => plugin.activateStudyTools("lectures") },
  },
  "study-goals": {
    title: t("study-tool-settings_0095"),
    description:
      t("study-tool-settings_0096"),
    enabledGetter: "studyGoalsEnabled",
    enable: (plugin, v) => update(plugin, "studyGoals", studyTools.normalizeStudyGoals, { enabled: v }),
    afterToggle: "onStudyToolToggled",
    status: (plugin) => {
      const data = studyTools.normalizeStudyGoals(plugin.settings.studyGoals);
      return `${studyTools.openGoals(data.goals).length} open goal${studyTools.openGoals(data.goals).length === 1 ? "" : "s"} of ${data.goals.length}.`;
    },
    open: { labelKey: "study-tool-settings_0041", get label() { return t("study-tool-settings_0041"); }, run: (plugin) => plugin.activateStudyTools("goals") },
  },
  feynman: {
    title: t("study-tool-settings_0097"),
    description:
      t("study-tool-settings_0098"),
    enabledGetter: "feynmanLearningEnabled",
    enable: (plugin, v) => update(plugin, "feynmanLearning", studyWorkspace.normalizeFeynmanSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizeFeynmanSettings(plugin.settings.feynmanLearning).sessions.length} saved cycle(s).`,
    open: { labelKey: "study-tool-settings_0042", get label() { return t("study-tool-settings_0042"); }, run: (plugin) => plugin.activateStudyWorkspace("feynman") },
  },
  "recall-scheduler": {
    title: t("study-tool-settings_0099"),
    description:
      t("study-tool-settings_0100"),
    enabledGetter: "recallSchedulerEnabled",
    enable: (plugin, v) => update(plugin, "recallScheduler", studyWorkspace.normalizeRecallScheduler, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "dropdown",
        name: t("study-tool-settings_0101"),
        desc: t("study-tool-settings_0102"),
        options: [
          { id: "headings", labelKey: "study-tool-settings_0043", get label() { return t("study-tool-settings_0043"); } },
          { id: "fragments", labelKey: "study-tool-settings_0044", get label() { return t("study-tool-settings_0044"); } },
        ],
        get: (plugin) => studyWorkspace.normalizeRecallScheduler(plugin.settings.recallScheduler).mode,
        set: async (plugin, v) => update(plugin, "recallScheduler", studyWorkspace.normalizeRecallScheduler, { mode: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0103"),
        desc: t("study-tool-settings_0104"),
        placeholder: t("study-tool-settings_0045"),
        get: (plugin) => studyWorkspace.normalizeRecallScheduler(plugin.settings.recallScheduler).folder,
        set: async (plugin, v) => update(plugin, "recallScheduler", studyWorkspace.normalizeRecallScheduler, { folder: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0105"),
        desc: t("study-tool-settings_0106"),
        min: 1,
        max: 100,
        get: (plugin) => studyWorkspace.normalizeRecallScheduler(plugin.settings.recallScheduler).limit,
        set: async (plugin, v) => update(plugin, "recallScheduler", studyWorkspace.normalizeRecallScheduler, { limit: v }),
      },
    ],
    open: { labelKey: "study-tool-settings_0046", get label() { return t("study-tool-settings_0046"); }, run: (plugin) => plugin.activateStudyWorkspace("recall") },
  },
  "topic-planner": {
    title: t("study-tool-settings_0107"),
    description:
      t("study-tool-settings_0108"),
    enabledGetter: "lerntrackerEnabled",
    enable: (plugin, v) => update(plugin, "lerntracker", studyWorkspace.normalizePlanner, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizePlanner(plugin.settings.lerntracker).plans.length} plan(s).`,
    open: { labelKey: "study-tool-settings_0047", get label() { return t("study-tool-settings_0047"); }, run: (plugin) => plugin.activateStudyWorkspace("planner") },
  },
  "study-flow": {
    title: t("study-tool-settings_0109"),
    description:
      t("study-tool-settings_0110"),
    enabledGetter: "studyFlowEnabled",
    enable: (plugin, v) => update(plugin, "studyFlow", studyWorkspace.normalizeStudyFlow, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => {
      const stats = studyWorkspace.flowStats(studyWorkspace.normalizeStudyFlow(plugin.settings.studyFlow).excerpts);
      return `${stats.inbox} in the inbox, ${stats.reviewed} reviewed, ${stats.understood} understood.`;
    },
    open: { labelKey: "study-tool-settings_0048", get label() { return t("study-tool-settings_0048"); }, run: (plugin) => plugin.activateStudyWorkspace("flow") },
  },
  subjects: {
    title: t("study-tool-settings_0111"),
    description:
      t("study-tool-settings_0112"),
    enabledGetter: "subjectManagerEnabled",
    enable: (plugin, v) => update(plugin, "subjectManager", studyWorkspace.normalizeSubjectManager, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => {
      const data = studyWorkspace.normalizeSubjectManager(plugin.settings.subjectManager);
      return `${data.subjects.length} subject(s), ${data.absences.length} absence(s).`;
    },
    open: { labelKey: "study-tool-settings_0049", get label() { return t("study-tool-settings_0049"); }, run: (plugin) => plugin.activateStudyWorkspace("subjects") },
  },
  courses: {
    title: "Courses",
    description:
      t("study-tool-settings_0113"),
    enabledGetter: "courseHubEnabled",
    enable: (plugin, v) => update(plugin, "courseHub", studyWorkspace.normalizeCourseHub, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizeCourseHub(plugin.settings.courseHub).grades.length} grade chip(s).`,
    open: { labelKey: "study-tool-settings_0050", get label() { return t("study-tool-settings_0050"); }, run: (plugin) => plugin.activateStudyWorkspace("courses") },
  },
  "study-tasks": {
    title: "Tasks",
    description:
      t("study-tool-settings_0114"),
    enabledGetter: "studyTasksEnabled",
    enable: (plugin, v) => update(plugin, "studyTasks", studyWorkspace.normalizeStudyTasks, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => {
      const tasks = studyWorkspace.normalizeStudyTasks(plugin.settings.studyTasks).tasks;
      return `${studyWorkspace.dueStudyTasks(tasks, new Date().toISOString().slice(0, 10)).length} due today of ${tasks.length}.`;
    },
    open: { labelKey: "study-tool-settings_0051", get label() { return t("study-tool-settings_0051"); }, run: (plugin) => plugin.activateStudyWorkspace("tasks") },
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0115"),
        desc: t("study-tool-settings_0116"),
        placeholder: t("study-tool-settings_0052"),
        get: (plugin) => studyWorkspace.normalizeStudyTasks(plugin.settings.studyTasks).mirrorNote,
        set: async (plugin, v) => update(plugin, "studyTasks", studyWorkspace.normalizeStudyTasks, { mirrorNote: v }),
      },
    ],
  },
  "time-blocks": {
    title: t("study-tool-settings_0117"),
    description:
      t("study-tool-settings_0118"),
    enabledGetter: "timeBlocksEnabled",
    enable: (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "dropdown",
        name: t("study-tool-settings_0119"),
        desc: t("study-tool-settings_0120"),
        options: [
          { id: "monday", labelKey: "study-tool-settings_0053", get label() { return t("study-tool-settings_0053"); } },
          { id: "sunday", labelKey: "study-tool-settings_0054", get label() { return t("study-tool-settings_0054"); } },
        ],
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).weekStartsOn,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { weekStartsOn: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0121"),
        desc: t("study-tool-settings_0122"),
        placeholder: "07:00",
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).dayStart,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { dayStart: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0123"),
        desc: t("study-tool-settings_0124"),
        placeholder: "22:00",
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).dayEnd,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { dayEnd: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0125"),
        desc: t("study-tool-settings_0126"),
        placeholder: t("study-tool-settings_0055"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).scheduleHeading,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { scheduleHeading: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0127"),
        desc: t("study-tool-settings_0128"),
        placeholder: t("study-tool-settings_0056"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).projectsFolder,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { projectsFolder: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0129"),
        desc: t("study-tool-settings_0130"),
        placeholder: t("study-tool-settings_0057"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).domainsFolder,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { domainsFolder: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0131"),
        desc: t("study-tool-settings_0132"),
        placeholder: t("study-tool-settings_0058"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).backlogPath,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { backlogPath: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0133"),
        desc: t("study-tool-settings_0134"),
        placeholder: t("study-tool-settings_0059"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).routinesPath,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { routinesPath: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0135"),
        desc: t("study-tool-settings_0136"),
        placeholder: t("study-tool-settings_0060"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).dropBlockTitle,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { dropBlockTitle: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0137"),
        desc: t("study-tool-settings_0138"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).askAssocOnBlockCreate,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { askAssocOnBlockCreate: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0139"),
        desc: t("study-tool-settings_0140"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).autoApplyRoutines,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { autoApplyRoutines: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0141"),
        desc: t("study-tool-settings_0142"),
        placeholder: t("study-tool-settings_0061"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).notesFolder,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { notesFolder: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0143"),
        desc: t("study-tool-settings_0144"),
        placeholder: t("study-tool-settings_0062"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).dailyNoteFolder,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { dailyNoteFolder: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0145"),
        desc: t("study-tool-settings_0146"),
        get: (plugin) => timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks).showCalendar,
        set: async (plugin, v) => update(plugin, "timeBlocks", timeBlocks.normalizeTimeBlocks, { showCalendar: v }),
      },
    ],
    status: (plugin) => {
      const data = timeBlocks.normalizeTimeBlocks(plugin.settings.timeBlocks);
      return data.blocks.length + " block(s), " + data.projects.length + " project(s) and " + data.backlog.length + " backlog item(s).";
    },
    open: { labelKey: "study-tool-settings_0063", get label() { return t("study-tool-settings_0063"); }, run: (plugin) => plugin.activateStudyWorkspace("timeBlocks") },
  },
  annotations: {
    title: "Annotations",
    description:
      t("study-tool-settings_0147"),
    enabledGetter: "annotationsEnabled",
    enable: (plugin, v) => update(plugin, "annotations", studyWorkspace.normalizeAnnotations, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizeAnnotations(plugin.settings.annotations).annotations.length} saved selection(s).`,
    open: { labelKey: "study-tool-settings_0064", get label() { return t("study-tool-settings_0064"); }, run: (plugin) => plugin.activateStudyWorkspace("annotations") },
  },
  "deep-notes": {
    title: t("study-tool-settings_0148"),
    description:
      t("study-tool-settings_0149"),
    enabledGetter: "deepNotesEnabled",
    enable: (plugin, v) => update(plugin, "deepNotes", studyWorkspace.normalizeDeepNotes, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizeDeepNotes(plugin.settings.deepNotes).sessions.length} session(s).`,
    open: { labelKey: "study-tool-settings_0065", get label() { return t("study-tool-settings_0065"); }, run: (plugin) => plugin.activateStudyWorkspace("deepNotes") },
  },
  retention: {
    title: "Retention",
    description:
      t("study-tool-settings_0150"),
    enabledGetter: "retentionEnabled",
    enable: (plugin, v) => update(plugin, "retention", studyWorkspace.normalizeRetention, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    open: { labelKey: "study-tool-settings_0066", get label() { return t("study-tool-settings_0066"); }, run: (plugin) => plugin.activateStudyWorkspace("retention") },
  },
  vocabulary: {
    title: "Vocabulary",
    description:
      t("study-tool-settings_0151"),
    enabledGetter: "vocabularyEnabled",
    enable: (plugin, v) => update(plugin, "vocabulary", studyWorkspace.normalizeVocabulary, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${studyWorkspace.normalizeVocabulary(plugin.settings.vocabulary).words.length} word(s).`,
    fields: [
      {
        type: "toggle",
        name: t("study-tool-settings_0152"),
        desc: t("study-tool-settings_0153"),
        get: (plugin) => wordnet.normalizeWordNetSettings(plugin.settings.wordNet).enabled,
        set: async (plugin, v) => update(plugin, "wordNet", wordnet.normalizeWordNetSettings, { enabled: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0154"),
        desc: t("study-tool-settings_0155"),
        placeholder: t("study-tool-settings_0067"),
        get: (plugin) => wordnet.normalizeWordNetSettings(plugin.settings.wordNet).folder,
        set: async (plugin, v) => {
          update(plugin, "wordNet", wordnet.normalizeWordNetSettings, { folder: v });
          plugin.wordNetIndex = null;
          plugin.wordNetLoadedAt = 0;
        },
      },
    ],
    open: { labelKey: "study-tool-settings_0068", get label() { return t("study-tool-settings_0068"); }, run: (plugin) => plugin.activateStudyWorkspace("vocabulary") },
  },
  "advanced-tables": {
    title: t("study-tool-settings_0156"),
    description:
      t("study-tool-settings_0157"),
    enabledGetter: "tableEditorEnabled",
    enable: (plugin, v) => update(plugin, "tableEditor", tableEditor.normalizeTableEditorSettings, { enabled: v }),
    afterToggle: "onTableEditorToggled",
    toggleDesc: "Adds in-place cell editing, keyboard navigation, formatting, column alignment, body-row sorting, local TBLFM formulas, CSV copy and row/column controls to rendered Markdown tables. Off by default; no note changes happen until you edit a cell or use the toolbar.",
    fields: [
      {
        type: "toggle",
        name: t("study-tool-settings_0158"),
        desc: t("study-tool-settings_0159"),
        get: (plugin) => tableEditor.normalizeTableEditorSettings(plugin.settings.tableEditor).bindTab,
        set: async (plugin, v) => update(plugin, "tableEditor", tableEditor.normalizeTableEditorSettings, { bindTab: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0160"),
        desc: t("study-tool-settings_0161"),
        get: (plugin) => tableEditor.normalizeTableEditorSettings(plugin.settings.tableEditor).bindEnter,
        set: async (plugin, v) => update(plugin, "tableEditor", tableEditor.normalizeTableEditorSettings, { bindEnter: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0162"),
        desc: t("study-tool-settings_0163"),
        get: (plugin) => tableEditor.normalizeTableEditorSettings(plugin.settings.tableEditor).padCells,
        set: async (plugin, v) => update(plugin, "tableEditor", tableEditor.normalizeTableEditorSettings, { padCells: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0164"),
        desc: t("study-tool-settings_0165"),
        get: (plugin) => tableEditor.normalizeTableEditorSettings(plugin.settings.tableEditor).showRibbon,
        set: async (plugin, v) => update(plugin, "tableEditor", tableEditor.normalizeTableEditorSettings, { showRibbon: v }),
        after: (plugin) => plugin.onTableEditorToggled(),
      },
    ],
    status: (plugin) => plugin.tableEditorEnabled()
      ? "Editable cells, formatting, alignment, body-row sorting, formula evaluation, CSV copy and row/column controls in reading view, plus the Tables: commands and the docked panel; the note keeps padded, valid Markdown table rows."
      : "Off: rendered tables keep Obsidian's normal read-only behaviour.",
  },
  citations: {
    title: "Citations",
    description:
      t("study-tool-settings_0166"),
    enabledGetter: "citationsEnabled",
    enable: (plugin, v) => update(plugin, "citations", citations.normalizeCitationSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0167"),
        desc: t("study-tool-settings_0168"),
        placeholder: t("study-tool-settings_0069"),
        get: (plugin) => citations.normalizeCitationSettings(plugin.settings.citations).folder,
        set: async (plugin, v) => update(plugin, "citations", citations.normalizeCitationSettings, { folder: v }),
      },
    ],
    status: (plugin) => {
      const data = citations.normalizeCitationSettings(plugin.settings.citations);
      return data.entries.length + " citation(s) in the local library.";
    },
    open: { labelKey: "study-tool-settings_0070", get label() { return t("study-tool-settings_0070"); }, run: (plugin) => plugin.activateStudyWorkspace("citations") },
  },
  "reading-library": {
    title: t("study-tool-settings_0169"),
    description:
      t("study-tool-settings_0170"),
    enabledGetter: "readingLibraryEnabled",
    enable: (plugin, v) => update(plugin, "readingLibrary", readingLibrary.normalizeLibrary, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "toggle",
        name: t("study-tool-settings_0171"),
        desc: t("study-tool-settings_0172"),
        get: (plugin) => readingLibrary.normalizeLibrary(plugin.settings.readingLibrary).hideFinished,
        set: async (plugin, v) => update(plugin, "readingLibrary", readingLibrary.normalizeLibrary, { hideFinished: v }),
      },
    ],
    status: (plugin) => {
      const summary = readingLibrary.librarySummary(readingLibrary.normalizeLibrary(plugin.settings.readingLibrary).books);
      return `${summary.total} book(s) · ${summary.reading} reading · ${summary.finished} finished · ${summary.quotes} quote(s).`;
    },
    open: { labelKey: "study-tool-settings_0071", get label() { return t("study-tool-settings_0071"); }, run: (plugin) => plugin.activateStudyWorkspace("readingLibrary") },
  },
  "quiz-index": {
    title: t("study-tool-settings_0173"),
    description:
      t("study-tool-settings_0174"),
    enabledGetter: "quizIndexEnabled",
    enable: (plugin, v) => update(plugin, "quizIndex", studyWorkspace.normalizeQuizIndex, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0175"),
        desc: t("study-tool-settings_0176"),
        placeholder: t("study-tool-settings_0072"),
        get: (plugin) => studyWorkspace.normalizeQuizIndex(plugin.settings.quizIndex).folder,
        set: async (plugin, v) => update(plugin, "quizIndex", studyWorkspace.normalizeQuizIndex, { folder: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0177"),
        desc: t("study-tool-settings_0178"),
        min: 1,
        max: 200,
        get: (plugin) => studyWorkspace.normalizeQuizIndex(plugin.settings.quizIndex).limit,
        set: async (plugin, v) => update(plugin, "quizIndex", studyWorkspace.normalizeQuizIndex, { limit: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0179"),
        desc: t("study-tool-settings_0180"),
        get: (plugin) => studyWorkspace.normalizeQuizIndex(plugin.settings.quizIndex).recordAttempts === true,
        set: async (plugin, v) => update(plugin, "quizIndex", studyWorkspace.normalizeQuizIndex, { recordAttempts: v }),
      },
    ],
    status: (plugin) => {
      const attempts = studyWorkspace.normalizeQuizIndex(plugin.settings.quizIndex).attempts.length;
      return `${attempts} recorded attempt note group(s).`;
    },
    open: { labelKey: "study-tool-settings_0073", get label() { return t("study-tool-settings_0073"); }, run: (plugin) => plugin.activateStudyWorkspace("quizIndex") },
  },
  "quiz-maker": {
    title: t("study-tool-settings_0181"),
    description:
      t("study-tool-settings_0182"),
    enabledGetter: "quizMakerEnabled",
    enable: (plugin, v) => {
      plugin.settings.quizMaker = { ...plugin.settings.quizMaker, enabled: v };
    },
    afterToggle: "refreshViews",
    note: "The block is read-only: it does not write attempts, history or a schedule.",
  },
  "sat-math": {
    title: t("study-tool-settings_0183"),
    description:
      t("study-tool-settings_0184"),
    enabledGetter: "satMathEnabled",
    enable: (plugin, v) => {
      plugin.settings.satMath = { ...plugin.settings.satMath, enabled: v };
    },
    afterToggle: "refreshViews",
  },
  "cbt-exam": {
    title: t("study-tool-settings_0185"),
    description:
      t("study-tool-settings_0186"),
    enabledGetter: "cbtExamEnabled",
    enable: (plugin, v) => {
      plugin.settings.cbtExam = { ...plugin.settings.cbtExam, enabled: v };
    },
    afterToggle: "refreshViews",
    note: "Attempt history stays in plugin data. The binary .vce converter is not included.",
  },
  "sfc-cards": {
    title: t("study-tool-settings_0187"),
    description:
      t("study-tool-settings_0188"),
    enabledGetter: "sfcCardsEnabled",
    enable: (plugin, v) => {
      plugin.settings.sfcCards = { ...plugin.settings.sfcCards, enabled: v };
    },
    afterToggle: "refreshViews",
  },
  "course-health": {
    title: t("study-tool-settings_0189"),
    description:
      t("study-tool-settings_0190"),
    enabledGetter: "courseHealthEnabled",
    enable: (plugin, v) => update(plugin, "courseHealth", courseHealth.normalizeCourseHealthSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "number",
        name: t("study-tool-settings_0191"),
        desc: t("study-tool-settings_0192"),
        min: 1,
        max: 100,
        get: (plugin) => courseHealth.normalizeCourseHealthSettings(plugin.settings.courseHealth).attendanceThreshold,
        set: async (plugin, v) => update(plugin, "courseHealth", courseHealth.normalizeCourseHealthSettings, { attendanceThreshold: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0193"),
        desc: t("study-tool-settings_0194"),
        min: 1,
        max: 120,
        get: (plugin) => courseHealth.normalizeCourseHealthSettings(plugin.settings.courseHealth).examWindowDays,
        set: async (plugin, v) => update(plugin, "courseHealth", courseHealth.normalizeCourseHealthSettings, { examWindowDays: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0195"),
        desc: t("study-tool-settings_0196"),
        min: 1,
        max: 50,
        get: (plugin) => courseHealth.normalizeCourseHealthSettings(plugin.settings.courseHealth).minSessions,
        set: async (plugin, v) => update(plugin, "courseHealth", courseHealth.normalizeCourseHealthSettings, { minSessions: v }),
      },
    ],
    open: { labelKey: "study-tool-settings_0074", get label() { return t("study-tool-settings_0074"); }, run: (plugin) => plugin.activateStudyWorkspace("health") },
  },
  "read-aloud": {
    title: t("study-tool-settings_0197"),
    description:
      t("study-tool-settings_0198"),
    enabledGetter: "readAloudEnabled",
    enable: (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "dropdown",
        name: t("study-tool-settings_0199"),
        desc: t("study-tool-settings_0200"),
        options: readAloud.READ_ALOUD_STYLES.map((style) => ({ id: style.id, label: style.label })),
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).style,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { style: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0201"),
        desc: t("study-tool-settings_0202"),
        min: 0.5,
        max: 2,
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).rate,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { rate: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0203"),
        desc: t("study-tool-settings_0204"),
        min: 0,
        max: 2,
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).pitch,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { pitch: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0205"),
        desc: t("study-tool-settings_0206"),
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).voice,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { voice: v }),
      },
      {
        type: "dropdown",
        name: t("study-tool-settings_0207"),
        desc: t("study-tool-settings_0208"),
        options: readAloud.CODE_BLOCK_MODES.map((mode) => ({ id: mode.id, label: mode.label })),
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).codeBlocks,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { codeBlocks: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0209"),
        desc: t("study-tool-settings_0210"),
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).skipUrls,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { skipUrls: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0211"),
        desc: t("study-tool-settings_0212"),
        get: (plugin) => readAloud.normalizeReadAloudSettings(plugin.settings.readAloud).spellAcronyms,
        set: async (plugin, v) => update(plugin, "readAloud", readAloud.normalizeReadAloudSettings, { spellAcronyms: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0213"),
        desc: t("study-tool-settings_0214"),
        get: (plugin) => voiceMemo.normalizeVoiceMemoSettings(plugin.settings.voiceMemo).folder,
        set: async (plugin, v) => update(plugin, "voiceMemo", voiceMemo.normalizeVoiceMemoSettings, { folder: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0215"),
        desc: t("study-tool-settings_0216"),
        get: (plugin) => voiceMemo.normalizeVoiceMemoSettings(plugin.settings.voiceMemo).dailyNoteFolder,
        set: async (plugin, v) => update(plugin, "voiceMemo", voiceMemo.normalizeVoiceMemoSettings, { dailyNoteFolder: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0217"),
        desc: t("study-tool-settings_0218"),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).enabled,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { enabled: v }),
      },
      {
        type: "dropdown",
        name: t("study-tool-settings_0219"),
        desc: t("study-tool-settings_0220"),
        options: whisperRegistry.modelOptions(),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).model,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { model: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0221"),
        desc: t("study-tool-settings_0222"),
        placeholder: t("study-tool-settings_0075"),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).language,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { language: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0223"),
        desc: t("study-tool-settings_0224"),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).timestamps,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { timestamps: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0225"),
        desc: t("study-tool-settings_0226"),
        placeholder: t("study-tool-settings_0076"),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).folder,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { folder: v }),
      },
      {
        type: "text",
        name: t("study-tool-settings_0227"),
        desc: t("study-tool-settings_0228"),
        get: (plugin) => whisperRegistry.normalizeAudioTranscriptionSettings(plugin.settings.audioTranscription).binaryPath,
        set: async (plugin, v) => update(plugin, "audioTranscription", whisperRegistry.normalizeAudioTranscriptionSettings, { binaryPath: v }),
      },
    ],
    note: "Setup downloads whisper.cpp and its model into this plugin's own data folder after a confirmation, verifies their SHA-256 and records what was installed. Nothing is uploaded and no transcript is graded.",
    open: { labelKey: "study-tool-settings_0077", get label() { return t("study-tool-settings_0077"); }, run: (plugin) => plugin.activateStudyWorkspace("readAloud") },
  },
  "lecture-notes": {
    title: t("study-tool-settings_0229"),
    description:
      t("study-tool-settings_0230"),
    enabledGetter: "lectureCompilerEnabled",
    enable: (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0231"),
        desc: t("study-tool-settings_0232"),
        placeholder: t("study-tool-settings_0078"),
        get: (plugin) => lectureCompiler.normalizeLectureCompilerSettings(plugin.settings.lectureCompiler).folder,
        set: async (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { folder: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0233"),
        desc: t("study-tool-settings_0234"),
        get: (plugin) => lectureCompiler.normalizeLectureCompilerSettings(plugin.settings.lectureCompiler).includeOverview,
        set: async (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { includeOverview: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0235"),
        desc: t("study-tool-settings_0236"),
        get: (plugin) => lectureCompiler.normalizeLectureCompilerSettings(plugin.settings.lectureCompiler).includeConcepts,
        set: async (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { includeConcepts: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0237"),
        desc: t("study-tool-settings_0238"),
        get: (plugin) => lectureCompiler.normalizeLectureCompilerSettings(plugin.settings.lectureCompiler).includeVocabulary,
        set: async (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { includeVocabulary: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0239"),
        desc: t("study-tool-settings_0240"),
        get: (plugin) => lectureCompiler.normalizeLectureCompilerSettings(plugin.settings.lectureCompiler).includeSections,
        set: async (plugin, v) => update(plugin, "lectureCompiler", lectureCompiler.normalizeLectureCompilerSettings, { includeSections: v }),
      },
    ],
    open: { labelKey: "study-tool-settings_0079", get label() { return t("study-tool-settings_0079"); }, run: (plugin) => plugin.activateStudyWorkspace("lectures") },
  },
  "audio-bookmarks": {
    title: t("study-tool-settings_0241"),
    description:
      t("study-tool-settings_0242"),
    enabledGetter: "audioBookmarksEnabled",
    enable: (plugin, v) => update(plugin, "audioBookmarks", audioBookmarks.normalizeAudioBookmarkSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    status: (plugin) => `${audioBookmarks.normalizeAudioBookmarkSettings(plugin.settings.audioBookmarks).entries.length} bookmark(s).`,
    open: { labelKey: "study-tool-settings_0080", get label() { return t("study-tool-settings_0080"); }, run: (plugin) => plugin.activateStudyWorkspace("bookmarks") },
  },
  "feynman-ai": {
    title: t("study-tool-settings_0243"),
    description:
      t("study-tool-settings_0244"),
    enabledGetter: "feynmanAiEnabled",
    enable: (plugin, v) => update(plugin, "feynmanAi", feynmanAi.normalizeFeynmanAiSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    note: "This module has no key of its own: it uses the existing AI settings and makes a request only on an explicit button press.",
    open: { labelKey: "study-tool-settings_0081", get label() { return t("study-tool-settings_0081"); }, run: (plugin) => plugin.activateStudyWorkspace("feynmanAi") },
  },
  "pdf-annotations": {
    title: t("study-tool-settings_0245"),
    description:
      t("study-tool-settings_0246"),
    enabledGetter: "pdfAnnotationIndexEnabled",
    enable: (plugin, v) => update(plugin, "pdfAnnotationIndex", pdfAnnotationIndex.normalizePdfAnnotationIndexSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0247"),
        desc: t("study-tool-settings_0248"),
        placeholder: t("study-tool-settings_0082"),
        get: (plugin) => pdfAnnotationIndex.normalizePdfAnnotationIndexSettings(plugin.settings.pdfAnnotationIndex).folder,
        set: async (plugin, v) => update(plugin, "pdfAnnotationIndex", pdfAnnotationIndex.normalizePdfAnnotationIndexSettings, { folder: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0249"),
        desc: t("study-tool-settings_0250"),
        min: 1,
        max: 500,
        get: (plugin) => pdfAnnotationIndex.normalizePdfAnnotationIndexSettings(plugin.settings.pdfAnnotationIndex).limit,
        set: async (plugin, v) => update(plugin, "pdfAnnotationIndex", pdfAnnotationIndex.normalizePdfAnnotationIndexSettings, { limit: v }),
      },
    ],
    open: { labelKey: "study-tool-settings_0083", get label() { return t("study-tool-settings_0083"); }, run: (plugin) => plugin.activateStudyWorkspace("pdfAnnotations") },
  },
  "scheduler-fit": {
    title: t("study-tool-settings_0251"),
    description:
      t("study-tool-settings_0252"),
    enabledGetter: "schedulerFitEnabled",
    enable: (plugin, v) => update(plugin, "schedulerFit", schedulerFit.normalizeSchedulerFitSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "number",
        name: t("study-tool-settings_0253"),
        desc: t("study-tool-settings_0254"),
        min: 10,
        max: 500,
        get: (plugin) => schedulerFit.normalizeSchedulerFitSettings(plugin.settings.schedulerFit).minSamples,
        set: async (plugin, v) => update(plugin, "schedulerFit", schedulerFit.normalizeSchedulerFitSettings, { minSamples: v }),
      },
    ],
    note: "Apply and Reset live in Settings -> MCQ Tracker -> Scheduler; the Retention tab links there. Weights are never trained.",
    open: { labelKey: "study-tool-settings_0084", get label() { return t("study-tool-settings_0084"); }, run: (plugin) => plugin.openSettings() },
  },
  "study-map": {
    title: t("study-tool-settings_0255"),
    description:
      t("study-tool-settings_0256"),
    enabledGetter: "studyMapEnabled",
    enable: (plugin, v) => update(plugin, "studyMap", studyMap.normalizeStudyMapSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "number",
        name: t("study-tool-settings_0257"),
        desc: t("study-tool-settings_0258"),
        min: 3,
        max: 20,
        get: (plugin) => studyMap.normalizeStudyMapSettings(plugin.settings.studyMap).terms,
        set: async (plugin, v) => update(plugin, "studyMap", studyMap.normalizeStudyMapSettings, { terms: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0259"),
        desc: t("study-tool-settings_0260"),
        min: 1,
        max: 6,
        get: (plugin) => studyMap.normalizeStudyMapSettings(plugin.settings.studyMap).depth,
        set: async (plugin, v) => update(plugin, "studyMap", studyMap.normalizeStudyMapSettings, { depth: v }),
      },
    ],
    note: "These options are the defaults for new study-map blocks; a block can override them with Terms: and Depth:.",
  },
  "vault-search": {
    title: t("study-tool-settings_0261"),
    description:
      t("study-tool-settings_0262"),
    enabledGetter: "vaultSearchEnabled",
    enable: (plugin, v) => update(plugin, "vaultSearch", vaultSearch.normalizeVaultSearchSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "number",
        name: t("study-tool-settings_0263"),
        desc: t("study-tool-settings_0264"),
        min: 1,
        max: 20,
        get: (plugin) => vaultSearch.normalizeVaultSearchSettings(plugin.settings.vaultSearch).limit,
        set: async (plugin, v) => update(plugin, "vaultSearch", vaultSearch.normalizeVaultSearchSettings, { limit: v }),
      },
    ],
    note: "A vault-search block can override the count with Limit:.",
  },
  "card-archive": {
    title: t("study-tool-settings_0265"),
    description:
      t("study-tool-settings_0266"),
    enabledGetter: "cardArchiveEnabled",
    enable: (plugin, v) => update(plugin, "cardArchive", cardArchive.normalizeCardArchiveSettings, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0267"),
        desc: t("study-tool-settings_0268"),
        placeholder: t("study-tool-settings_0085"),
        get: (plugin) => cardArchive.normalizeCardArchiveSettings(plugin.settings.cardArchive).folder,
        set: async (plugin, v) => update(plugin, "cardArchive", cardArchive.normalizeCardArchiveSettings, { folder: v }),
      },
    ],
    note: "Run Flashcards: export a portable archive and Flashcards: import a portable archive from the command palette.",
  },
  "study-nudge": {
    title: t("study-tool-settings_0269"),
    description:
      t("study-tool-settings_0270"),
    enabledGetter: "studyNudgeEnabled",
    enable: (plugin, v) => update(plugin, "studyNudge", studyNudge.normalizeStudyNudgeSettings, { enabled: v }),
    afterToggle: ["onStudyWorkspaceToggled", "refreshStudyNudgeLabel"],
    fields: [
      {
        type: "number",
        name: t("study-tool-settings_0271"),
        desc: t("study-tool-settings_0272"),
        min: 0,
        max: 23,
        get: (plugin) => studyNudge.normalizeStudyNudgeSettings(plugin.settings.studyNudge).hour,
        set: async (plugin, v) => update(plugin, "studyNudge", studyNudge.normalizeStudyNudgeSettings, { hour: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0273"),
        desc: t("study-tool-settings_0274"),
        min: 0,
        max: 23,
        get: (plugin) => studyNudge.normalizeStudyNudgeSettings(plugin.settings.studyNudge).quietFrom,
        set: async (plugin, v) => update(plugin, "studyNudge", studyNudge.normalizeStudyNudgeSettings, { quietFrom: v }),
      },
      {
        type: "number",
        name: t("study-tool-settings_0275"),
        desc: t("study-tool-settings_0276"),
        min: 0,
        max: 23,
        get: (plugin) => studyNudge.normalizeStudyNudgeSettings(plugin.settings.studyNudge).quietTo,
        set: async (plugin, v) => update(plugin, "studyNudge", studyNudge.normalizeStudyNudgeSettings, { quietTo: v }),
      },
      {
        type: "toggle",
        name: t("study-tool-settings_0277"),
        desc: t("study-tool-settings_0278"),
        get: (plugin) => studyNudge.normalizeStudyNudgeSettings(plugin.settings.studyNudge).ribbonLabel,
        set: async (plugin, v) => update(plugin, "studyNudge", studyNudge.normalizeStudyNudgeSettings, { ribbonLabel: v }),
      },
    ],
    note: "The reminder can also be delivered as a desktop notification under MCQ Tracker, Review.",
    open: { labelKey: "study-tool-settings_0086", get label() { return t("study-tool-settings_0086"); }, run: (plugin) => plugin.activateToday() },
  },
  "course-templates": {
    title: t("study-tool-settings_0279"),
    description:
      t("study-tool-settings_0280"),
    enabledGetter: "courseTemplatesEnabled",
    enable: (plugin, v) => update(plugin, "courseTemplates", courseTemplates.normalizeCourseTemplates, { enabled: v }),
    afterToggle: "onStudyWorkspaceToggled",
    fields: [
      {
        type: "text",
        name: t("study-tool-settings_0281"),
        desc: t("study-tool-settings_0282"),
        placeholder: t("study-tool-settings_0087"),
        get: (plugin) => courseTemplates.normalizeCourseTemplates(plugin.settings.courseTemplates).folder,
        set: async (plugin, v) => update(plugin, "courseTemplates", courseTemplates.normalizeCourseTemplates, { folder: v }),
      },
    ],
    status: (plugin) => `${courseTemplates.normalizeCourseTemplates(plugin.settings.courseTemplates).templates.length} template(s) available.`,
    open: { labelKey: "study-tool-settings_0088", get label() { return t("study-tool-settings_0088"); }, run: (plugin) => plugin.openCourseNoteBuilder() },
  },
};

const STUDY_TOOL_SETTINGS_BY_ID = Object.fromEntries(
  STUDY_TOOL_SETTINGS_MODULES.map((module) => [module.id, { ...module, page: PAGES[module.id] }])
);

/** Renders the page for one study tool. */
function renderStudyToolSettings(containerEl, plugin, redisplay, moduleId) {
  const entry = STUDY_TOOL_SETTINGS_BY_ID[moduleId];
  if (!entry || !entry.page) {
    heading(containerEl, "Study tool", "This study tool has no settings page.");
    return;
  }
  const page = entry.page;
  heading(containerEl, page.title, page.description);
  new Setting(containerEl)
    .setName(t("study-tool-settings_0283", { label: entry.label }))
    .setDesc(page.toggleDesc || DISABLED_HINT)
    .addToggle((field) =>
      field.setValue(plugin[page.enabledGetter]()).onChange(async (v) => {
        page.enable(plugin, v);
        await plugin.save();
        await refreshModule(plugin, page.afterToggle);
        redisplay();
      })
    );
  if (typeof page.status === "function") {
    let status = "";
    try {
      status = page.status(plugin) || "";
    } catch (e) {
      status = "The data for this tool could not be read right now.";
    }
    if (status) new Setting(containerEl).setName(t("study-tool-settings_0001")).setDesc(status);
  }
  for (const field of page.fields || []) renderField(containerEl, field, plugin);
  if (page.note) {
    containerEl.createEl("p", { cls: "setting-item-description", text: page.note });
  }
  if (page.open) {
    new Setting(containerEl)
      .setName(t("study-tool-settings_0002"))
      .setDesc(t("study-tool-settings_0003"))
      .addButton((b) => b.setButtonText(page.open.label).onClick(() => page.open.run(plugin)));
  }
}

module.exports = {
  STUDY_TOOL_SETTINGS_PAGE_IDS: Object.keys(PAGES),
  STUDY_TOOL_SETTINGS_BY_ID,
  STUDY_TOOL_SETTINGS_MODULES,
  renderStudyToolSettings,
};
