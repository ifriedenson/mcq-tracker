"use strict";
/*
 * The local workflow modules introduced by the MIT-parity pass. They share the
 * Study Tools visual language and the same responsive breakpoint, but each tab
 * is gated by its own Global -> Modules switch and owns its own data.
 */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_STUDY_WORKSPACE } = require("./constants");
const { localDate, str } = require("./util");
const { makeKeyboardClickable, taskIcon, focusFingerprint, focusMatches } = require("./view-helpers");
const timeBlocks = require("./time-blocks");
const citations = require("./citations");
const pdfAnnotationIndex = require("./pdf-annotation-index");
const pdfAnnotations = require("./pdf-annotations");
const vaultTaskIndex = require("./vault-task-index");
const taskTags = require("./task-tags");
const glossary = require("./glossary");
const writingSessions = require("./writing-sessions");
const voiceMemo = require("./voice-memo");
const { CODE_BLOCK_MODES: READ_ALOUD_CODE, READ_ALOUD_STYLES, buildReadAloudPlan, durationLabel } = require("./read-aloud");
const { compileLectureNote } = require("./lecture-compiler");
const { courseHealthReport } = require("./course-health");
const { describeFsrsRetentionFit } = require("./fsrs-fit");
const courseIdentity = require("./course-identity");
const { bookmarkLink, bookmarkPaths, chaptersFor, formatTimestamp, parseTimestamp } = require("./audio-bookmarks");
const { STATUS_LABELS: READING_LABELS, bookProgress, librarySummary, shelfBooks } = require("./reading-library");
const { t, tp, currentLanguage } = require("./strings");
const { localeFor } = require("./date-format");

/*
 * Section labels resolve through their stored key: TABS is built once at
 * require time, so the baked label is always English until settings load and
 * across language switches.
 */
function tabLabel(tab) {
  if (tab && tab.labelKey) return t(tab.labelKey); // i18n-allow-dynamic: section keys study-workspace-view_0002.._0022 recorded above
  return tab ? tab.label : "";
}
const {
  FEYNMAN_STEPS,
  SOCRATIC_STEPS,
  allocatePlan,
  compareStudyTasks,
  courseDashboard,
  feynmanAverage,
  feynmanStepKey,
  feynmanWeakPoints,
  flowStats,
  isHighPriority,
  normalizeStudyWorkspaceSettings,
  planProgress,
  planSummary,
  recallStats,
  recallDueUnits,
  retentionForecast,
  subjectSummary,
  taskSummary,
  vocabSummary,
} = require("./study-workspace");

const TABS = [
  { id: "feynman", label: t("study-workspace-view_0002"), labelKey: "study-workspace-view_0002", module: "feynmanLearning" },
  { id: "recall", label: t("study-workspace-view_0003"), labelKey: "study-workspace-view_0003", module: "recallScheduler" },
  { id: "planner", label: t("study-workspace-view_0004"), labelKey: "study-workspace-view_0004", module: "lerntracker" },
  { id: "flow", label: t("study-workspace-view_0005"), labelKey: "study-workspace-view_0005", module: "studyFlow" },
  { id: "subjects", label: t("study-workspace-view_0006"), labelKey: "study-workspace-view_0006", module: "subjectManager" },
  { id: "courses", label: t("study-workspace-view_0007"), labelKey: "study-workspace-view_0007", module: "courseHub" },
  { id: "tasks", label: t("study-workspace-view_0008"), labelKey: "study-workspace-view_0008", module: "studyTasks" },
  { id: "timeBlocks", label: t("study-workspace-view_0009"), labelKey: "study-workspace-view_0009", module: "timeBlocks" },
  { id: "annotations", label: t("study-workspace-view_0010"), labelKey: "study-workspace-view_0010", module: "annotations" },
  { id: "deepNotes", label: t("study-workspace-view_0011"), labelKey: "study-workspace-view_0011", module: "deepNotes" },
  { id: "retention", label: t("study-workspace-view_0012"), labelKey: "study-workspace-view_0012", module: "retention" },
  { id: "vocabulary", label: t("study-workspace-view_0013"), labelKey: "study-workspace-view_0013", module: "vocabulary" },
  { id: "readingLibrary", label: t("study-workspace-view_0014"), labelKey: "study-workspace-view_0014", module: "readingLibrary" },
  { id: "citations", label: t("study-workspace-view_0015"), labelKey: "study-workspace-view_0015", module: "citations" },
  { id: "quizIndex", label: t("study-workspace-view_0016"), labelKey: "study-workspace-view_0016", module: "quizIndex" },
  { id: "health", label: t("study-workspace-view_0017"), labelKey: "study-workspace-view_0017", module: "courseHealth" },
  { id: "lectures", label: t("study-workspace-view_0018"), labelKey: "study-workspace-view_0018", module: "lectureCompiler" },
  { id: "readAloud", label: t("study-workspace-view_0019"), labelKey: "study-workspace-view_0019", module: "readAloud" },
  { id: "bookmarks", label: t("study-workspace-view_0020"), labelKey: "study-workspace-view_0020", module: "audioBookmarks" },
  { id: "feynmanAi", label: t("study-workspace-view_0021"), labelKey: "study-workspace-view_0021", module: "feynmanAi" },
  { id: "pdfAnnotations", label: t("study-workspace-view_0022"), labelKey: "study-workspace-view_0022", module: "pdfAnnotationIndex" },
];

const SCORE_LABELS = { clarity: "study-workspace-view_0425", accuracy: "study-workspace-view_0426", simplicity: "study-workspace-view_0427" };
const TIME_BLOCK_TYPE_LABELS = { study: "study-workspace-view_0697", class: "study-workspace-view_0698", personal: "study-workspace-view_0699", review: "study-workspace-view_0700", practice: "study-workspace-view_0701", other: "study-workspace-view_0702" };
const PROJECT_STATUS_LABELS = { active: "study-workspace-view_0735", inactive: "study-workspace-view_0736", archived: "study-workspace-view_0737" };
// Display names for timeBlocks.WEEKDAY_NAMES indexes (Sun=0). The array in
// time-blocks.js stays English because it also parses user input.
const WEEKDAY_KEYS = ["study-workspace-view_0940", "study-workspace-view_0941", "study-workspace-view_0942", "study-workspace-view_0943", "study-workspace-view_0944", "study-workspace-view_0945", "study-workspace-view_0946"]; // i18n-allow-dynamic: index is always 0-6
function weekdayName(index) {
  return t(WEEKDAY_KEYS[index] || WEEKDAY_KEYS[0]); // i18n-allow-dynamic: index is always 0-6
}

/* One composed first-run panel per section. The card above it owns the action;
   this panel explains what happens next instead of leaving a bare sentence at
   the bottom of a long form. */
const EMPTY_STATES = {
  feynman: {
    titleKey: "study-workspace-view_0329",
    stepKeys: ["study-workspace-view_0330", "study-workspace-view_0331", "study-workspace-view_0332"],
  },
  recall: {
    titleKey: "study-workspace-view_0333",
    stepKeys: ["study-workspace-view_0334", "study-workspace-view_0335", "study-workspace-view_0336"],
  },
  planner: {
    titleKey: "study-workspace-view_0337",
    stepKeys: ["study-workspace-view_0338", "study-workspace-view_0339", "study-workspace-view_0340"],
  },
  flow: {
    titleKey: "study-workspace-view_0341",
    stepKeys: ["study-workspace-view_0342", "study-workspace-view_0343", "study-workspace-view_0344"],
  },
  subjects: {
    titleKey: "study-workspace-view_0345",
    stepKeys: ["study-workspace-view_0346", "study-workspace-view_0347", "study-workspace-view_0348"],
  },
  courses: {
    titleKey: "study-workspace-view_0349",
    stepKeys: ["study-workspace-view_0350", "study-workspace-view_0351", "study-workspace-view_0352"],
  },
  timeBlocks: {
    titleKey: "study-workspace-view_0353",
    stepKeys: ["study-workspace-view_0354", "study-workspace-view_0355", "study-workspace-view_0356"],
  },
  tasks: {
    titleKey: "study-workspace-view_0357",
    stepKeys: ["study-workspace-view_0358", "study-workspace-view_0359", "study-workspace-view_0360"],
  },
  annotations: {
    titleKey: "study-workspace-view_0361",
    stepKeys: ["study-workspace-view_0362", "study-workspace-view_0363", "study-workspace-view_0364"],
  },
  deepNotes: {
    titleKey: "study-workspace-view_0365",
    stepKeys: ["study-workspace-view_0366", "study-workspace-view_0367", "study-workspace-view_0368"],
  },
  retention: {
    titleKey: "study-workspace-view_0369",
    stepKeys: ["study-workspace-view_0370", "study-workspace-view_0371", "study-workspace-view_0372"],
  },
  vocabulary: {
    titleKey: "study-workspace-view_0373",
    stepKeys: ["study-workspace-view_0374", "study-workspace-view_0375", "study-workspace-view_0376"],
  },
  citations: {
    titleKey: "study-workspace-view_0377",
    stepKeys: ["study-workspace-view_0378", "study-workspace-view_0379", "study-workspace-view_0380"],
  },
  readingLibrary: {
    titleKey: "study-workspace-view_0381",
    stepKeys: ["study-workspace-view_0382", "study-workspace-view_0383", "study-workspace-view_0384"],
  },
  quizIndex: {
    titleKey: "study-workspace-view_0385",
    stepKeys: ["study-workspace-view_0386", "study-workspace-view_0387", "study-workspace-view_0388"],
  },
  health: {
    titleKey: "study-workspace-view_0389",
    stepKeys: ["study-workspace-view_0390", "study-workspace-view_0391", "study-workspace-view_0392"],
  },
  lectures: {
    titleKey: "study-workspace-view_0393",
    stepKeys: ["study-workspace-view_0394", "study-workspace-view_0395", "study-workspace-view_0396"],
  },
  readAloud: {
    titleKey: "study-workspace-view_0397",
    stepKeys: ["study-workspace-view_0398", "study-workspace-view_0399", "study-workspace-view_0400"],
  },
  bookmarks: {
    titleKey: "study-workspace-view_0401",
    stepKeys: ["study-workspace-view_0402", "study-workspace-view_0403", "study-workspace-view_0404"],
  },
  feynmanAi: {
    titleKey: "study-workspace-view_0405",
    stepKeys: ["study-workspace-view_0406", "study-workspace-view_0407", "study-workspace-view_0408"],
  },
  pdfAnnotations: {
    titleKey: "study-workspace-view_0409",
    stepKeys: ["study-workspace-view_0410", "study-workspace-view_0411", "study-workspace-view_0412"],
  },
};

/** Gives each rendered field a unique id for its label. */
let studyFieldSeq = 0;

class StudyWorkspaceView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "feynman";
    this.message = "";
    /* The filter input a keystroke rebuilt gets focus back, so the next
       character lands in the same field (Focus day / Study tools pattern). */
    this.focusKey = "";
    /* Fingerprint of the control that last had focus, captured on focusin so
       any repaint can find its replacement. */
    this.focusPrint = "";
    this.focusWired = false;
    this.feynmanId = "";
    this.planId = "";
    this.feynmanScoreSelects = {};
    this.flowFilter = "all";
    this.recallMode = ""; // empty means: use the saved mode from the Recall Scheduler settings page
    this.recallQueue = [];
    this.recallIndex = 0;
    this.recallRevealed = false;
    this.recallBuilt = false;
    this.subjectFilter = "";
    this.quizIndexData = null;
    this.quizIndexFolder = "";
    this.quizIndexLimit = "50";
    this.annotationFilter = "";
    this.deepNotesId = "";
    this.retentionData = null;
    this.vocabFilter = "";
    this.readingFilter = "all";
    this.lecturePreview = null;
    this.readAloudText = "";
    this.readAloudPlan = null;
    this.readAloudIndex = -1;
    this.readAloudPlaying = false;
    this.bookmarkPath = "";
    this.bookmarkAt = "";
    this.bookmarkLabel = "";
    this.feynmanAiId = "";
    this.pdfAnnotationData = null;
    this.vaultTaskData = null;
    this.vaultTaskFilter = "";
    this.glossaryData = null;
    this.glossaryFilter = "";
    this.wordNetFilter = "";
    this.writingReport = null;
    this.timeBlockView = "day";
    this.timeBlockDate = localDate();
    this.timeBlockEditId = "";
    this.timeBlockTaskEditId = "";
    this.timeBlockDailyPreview = null;
    this.citationFilter = "";
    this.voiceMemoRecorder = null;
    this.voiceMemoChunks = [];
    this.voiceMemoStartedAt = 0;
    this.voiceMemoLabel = "";
    this.lastVoiceMemoSaved = "";
  }

  async onClose() {
    this.stopReadAloud(false);
    if (this.voiceMemoRecorder) {
      try {
        this.voiceMemoRecorder.stop();
      } catch (e) {
        /* the recorder already stopped */
      }
      this.voiceMemoRecorder = null;
    }
  }

  getViewType() {
    return VIEW_TYPE_STUDY_WORKSPACE;
  }

  getDisplayText() {
    return t("study-workspace-view_0023");
  }

  getIcon() {
    return "workflow";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.contentEl.removeClass("qt-study-tools");
    this.contentEl.addClass("qt-study-tools-view");
    this.contentEl.addClass("qt-study-workspace");
    this.render();
  }

  settings() {
    return normalizeStudyWorkspaceSettings(this.plugin.settings);
  }

  enabledTabs() {
    const data = this.settings();
    return TABS.filter((tab) => data[tab.module].enabled);
  }

  setTab(tab) {
    const requested = TABS.some((entry) => entry.id === tab) ? tab : "feynman";
    const next = this.enabledTabs().some((entry) => entry.id === requested) ? requested : "feynman";
    /* Action feedback belongs to the section that produced it. Carrying
       "Scanned 1 card" into Vocabulary or a saved preview into Bookmarks makes
       those sections look like they just ran someone else's action. */
    if (next !== this.tab) this.message = "";
    this.tab = next;
    this.render();
  }

  saveMessage(text) {
    this.message = str(text);
  }

  async refresh() {
    this.render();
  }

  /** The control a repaint should hand the keyboard back to (Focus day pattern). */
  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  wireFocusTracking() {
    if (this.focusWired || !this.contentEl || typeof this.contentEl.addEventListener !== "function") return;
    this.focusWired = true;
    this.contentEl.addEventListener("focusin", (event) => {
      const print = focusFingerprint(event && event.target);
      if (print) this.focusPrint = print;
    });
  }

  restoreFocus(print) {
    if (!print) return;
    const hit = focusMatches(this.contentEl, print, [])[0];
    if (hit && typeof hit.focus === "function") hit.focus();
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const root = this.contentEl;
    const scroll = root.children && root.children[0] ? Number(root.children[0].scrollTop) || 0 : 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.paint();
    if (scroll) {
      const wrapEl = root.children && root.children[0];
      if (wrapEl) wrapEl.scrollTop = scroll;
    }
    /* A handler that passed a key has already claimed its target; every other
       repaint hands focus back to the control with the same name/text, so a
       reveal, grade, add, delete or section select no longer drops the reader
       at the top of the pane. */
    if (!this.focusKey) this.restoreFocus(print);
  }

  paint() {
    const root = this.contentEl;
    root.empty();
    const wrap = root.createDiv({ cls: "qt-wrap qt-study-tools-wrap qt-study-workspace-wrap qt-screen" });
    if (!this.plugin.studyWorkspaceEnabled()) {
      this.renderOff(wrap);
      return;
    }
    const tabs = this.enabledTabs();
    if (!tabs.some((tab) => tab.id === this.tab)) this.tab = tabs[0] ? tabs[0].id : "feynman";
    const header = wrap.createDiv({ cls: "qt-study-header qt-screen-head" });
    const title = header.createDiv({ cls: "qt-study-heading" });
    title.createEl("h1", { cls: "qt-sr-only", text: t("study-workspace-view_0023") });
    title.createEl("h2", { text: t("study-workspace-view_0024") });
    title.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0025") });
    const picker = header.createDiv({ cls: "qt-workspace-picker" });
    picker.createEl("label", { cls: "qt-workspace-picker-label", text: t("study-workspace-view_0026"), attr: { for: "qt-study-section-picker", id: "qt-study-section-picker-label" } });
    const sectionPicker = picker.createEl("select", { cls: "dropdown", attr: { id: "qt-study-section-picker", "aria-labelledby": "qt-study-section-picker-label", "aria-controls": "qt-study-workspace-panel" } });
    for (const tab of tabs) sectionPicker.createEl("option", { value: tab.id, text: tabLabel(tab) });
    sectionPicker.value = this.tab;
    sectionPicker.addEventListener("change", () => this.setTab(sectionPicker.value));
    const nav = wrap.createDiv({ cls: "qt-study-tabs qt-workspace-tabs", attr: { role: "tablist", "aria-label": t("study-workspace-view_0027") } });
    for (const tab of tabs) {
      const active = tab.id === this.tab;
      const button = nav.createEl("button", {
        cls: "qt-study-tab",
        text: tabLabel(tab),
        attr: {
          role: "tab",
          id: `qt-sw-tab-${tab.id}`,
          "aria-controls": "qt-study-workspace-panel",
          "aria-selected": active ? "true" : "false",
          tabindex: active ? "0" : "-1",
        },
      });
      if (active) button.addClass("is-active");
      // Keep the current section visible when the strip is wider than the pane.
      if (active && typeof button.scrollIntoView === "function") button.scrollIntoView({ block: "nearest", inline: "nearest" });
      button.addEventListener("click", () => this.setTab(tab.id));
    }
    if (this.message) wrap.createDiv({ cls: "qt-study-message", attr: { role: "status" }, text: this.message });
    const body = wrap.createDiv({ cls: "qt-workspace-body", attr: { id: "qt-study-workspace-panel", role: "tabpanel", "aria-labelledby": `qt-sw-tab-${this.tab}` } });
    if (this.tab === "feynman") this.renderFeynman(body);
    else if (this.tab === "recall") this.renderRecall(body);
    else if (this.tab === "planner") this.renderPlanner(body);
    else if (this.tab === "flow") this.renderFlow(body);
    else if (this.tab === "subjects") this.renderSubjects(body);
    else if (this.tab === "courses") this.renderCourses(body);
    else if (this.tab === "tasks") this.renderTasks(body);
    else if (this.tab === "timeBlocks") this.renderTimeBlocks(body);
    else if (this.tab === "annotations") this.renderAnnotations(body);
    else if (this.tab === "deepNotes") this.renderDeepNotes(body);
    else if (this.tab === "retention") this.renderRetention(body);
    else if (this.tab === "vocabulary") this.renderVocabulary(body);
    else if (this.tab === "readingLibrary") this.renderReadingLibrary(body);
    else if (this.tab === "citations") this.renderCitations(body);
    else if (this.tab === "quizIndex") this.renderQuizIndex(body);
    else if (this.tab === "health") this.renderCourseHealth(body);
    else if (this.tab === "lectures") this.renderLectureCompiler(body);
    else if (this.tab === "readAloud") this.renderReadAloud(body);
    else if (this.tab === "bookmarks") this.renderAudioBookmarks(body);
    else if (this.tab === "feynmanAi") this.renderFeynmanAi(body);
    else if (this.tab === "pdfAnnotations") this.renderPdfAnnotations(body);
  }

  renderOff(root) {
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: t("study-workspace-view_0028") });
    card.createDiv({
      cls: "qt-onboard-text",
      text: t("study-workspace-view_0029"),
    });
    card.createEl("button", { text: t("study-workspace-view_0030"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  renderField(form, label, type, placeholder, value) {
    const field = form.createDiv({ cls: "qt-study-field" });
    const id = `qt-sw-field-${++studyFieldSeq}`;
    field.createEl("label", { text: label, attr: { for: id, id: `${id}-label` } });
    const input = field.createEl("input", { cls: "qt-input", attr: { id, "aria-label": label, name: "study-field" } });
    input.type = type || "text";
    if (placeholder) input.placeholder = placeholder;
    if (value) input.value = value;
    return input;
  }

  renderTextarea(form, label, placeholder, value, rows) {
    const field = form.createDiv({ cls: "qt-study-field qt-study-field-wide" });
    const id = `qt-sw-field-${++studyFieldSeq}`;
    field.createEl("label", { text: label, attr: { for: id, id: `${id}-label` } });
    const textarea = field.createEl("textarea", { cls: "qt-study-bulk", attr: { id, "aria-label": label, name: "study-field", autocomplete: "off" } });
    textarea.placeholder = placeholder || "";
    textarea.rows = rows || 4;
    if (value) textarea.value = value;
    return textarea;
  }

  renderSelect(form, label, options, value) {
    const field = form.createDiv({ cls: "qt-study-field" });
    const id = `qt-sw-field-${++studyFieldSeq}`;
    field.createEl("label", { text: label, attr: { for: id, id: `${id}-label` } });
    const select = field.createEl("select", { cls: "dropdown", attr: { id, "aria-label": label } });
    for (const option of options) {
      const el = select.createEl("option", { text: option.label, value: option.value });
      if (option.value === value) el.selected = true;
    }
    return select;
  }

  renderTabsEmpty(root, text) {
    const state = EMPTY_STATES[this.tab] || {};
    const panel = root.createDiv({ cls: "qt-workspace-empty-panel", attr: { "data-empty-state": this.tab } });
    panel.createDiv({ cls: "qt-workspace-empty-kicker", text: t("study-workspace-view_0031") });
    panel.createEl("h3", { text: t(state.titleKey || "study-workspace-view_0413") }); // i18n-allow-dynamic: titleKey is always one of the EMPTY_STATES title keys above
    panel.createDiv({ cls: "qt-workspace-empty-copy", text });
    const steps = Array.isArray(state.stepKeys) ? state.stepKeys : [];
    if (!steps.length) return;
    const list = panel.createEl("ol", { cls: "qt-workspace-empty-steps" });
    for (const stepKey of steps) list.createEl("li", { text: t(stepKey) }); // i18n-allow-dynamic: stepKey is always one of the EMPTY_STATES step keys above
  }

  /* ---- Feynman Learning ------------------------------------------------ */

  renderFeynman(root) {
    const data = this.settings().feynmanLearning;
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0032") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0033") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const topic = this.renderField(form, t("study-workspace-view_0414"), "text", t("study-workspace-view_0415"));
    const course = this.renderField(form, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0034"), cls: "mod-cta" }).addEventListener("click", async () => {
      const session = await this.plugin.addFeynmanSession({ topic: topic.value, course: course.value });
      if (!session) {
        this.saveMessage(t("study-workspace-view_0418"));
        this.render();
        return;
      }
      this.feynmanId = session.id;
      this.saveMessage(t("study-workspace-view_0419"));
      this.render();
    });

    const sessions = data.sessions.slice().sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
    if (!sessions.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0420"));
      return;
    }
    if (!this.feynmanId || !sessions.some((session) => session.id === this.feynmanId)) {
      this.feynmanId = (sessions.find((session) => !session.completed) || sessions[0]).id;
    }
    const active = sessions.find((session) => session.id === this.feynmanId);
    if (active) this.renderFeynmanActive(root, active);
    const list = root.createDiv({ cls: "qt-study-card" });
    list.createEl("h3", { text: t("study-workspace-view_0035") });
    const rows = list.createDiv({ cls: "qt-study-list" });
    for (const session of sessions) {
      const row = rows.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: session.topic });
      const average = feynmanAverage(session.scores);
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0036", {
          course: session.course ? t("study-workspace-view_0036-course", { course: session.course }) : "",
          state: session.completed
            ? t("study-workspace-view_0036-done")
            : t("study-workspace-view_0036-step", { step: session.step + 1, total: FEYNMAN_STEPS.length }),
          score: average ? t("study-workspace-view_0036-score", { average }) : "",
        }),
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: session.id === this.feynmanId ? t("study-workspace-view_0421") : t("study-workspace-view_0422") }).addEventListener("click", () => {
        this.feynmanId = session.id;
        this.render();
      });
      buttons
        .createEl("button", { text: t("study-workspace-view_0037"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0872", { topic: session.topic }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({
            label: session.topic,
            remove: () => this.plugin.removeFeynmanSession(session.id),
            onChange: () => {
              if (this.feynmanId === session.id) this.feynmanId = "";
              this.render();
            },
          });
        });
    }
  }

  renderFeynmanActive(root, session) {
    const card = root.createDiv({ cls: "qt-study-card qt-workspace-active" });
    const head = card.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: session.topic });
    head.createSpan({ cls: "qt-study-row-meta", text: session.completed ? t("study-workspace-view_0423") : t("study-workspace-view_0424", { step: Math.min(session.step + 1, FEYNMAN_STEPS.length), total: FEYNMAN_STEPS.length }) });
    if (session.completed) {
      card.createDiv({ cls: "qt-study-next-meta", text: t("study-workspace-view_0873", { score: feynmanAverage(session.scores) || 0 }) });
      const weak = feynmanWeakPoints(session.scores);
      card.createDiv({
        cls: "qt-study-row-meta",
        text: weak.length ? t("study-workspace-view_0428", { dims: weak.map((key) => t(SCORE_LABELS[key])).join(", ") }) : t("study-workspace-view_0429"), // i18n-allow-dynamic: SCORE_LABELS values are the score keys above
      });
      card.createEl("button", { text: t("study-workspace-view_0038") }).addEventListener("click", async () => {
        await this.plugin.updateFeynmanSession(session.id, { completed: false, step: FEYNMAN_STEPS.length - 1 });
        this.render();
      });
      return;
    }
    const step = Math.min(session.step, FEYNMAN_STEPS.length - 1);
    const key = feynmanStepKey(step);
    card.createDiv({ cls: "qt-workspace-step-label", text: t("study-workspace-view_0430", { step: step + 1, name: FEYNMAN_STEPS[step] }) });
    card.createDiv({ cls: "qt-hint", text: feynmanPrompt(step) });
    const textarea = card.createEl("textarea", { cls: "qt-study-bulk qt-workspace-answer", attr: { "aria-label": t("study-workspace-view_0039") } });
    textarea.rows = 7;
    textarea.value = session.answers[key] || "";
    textarea.placeholder = t("study-workspace-view_0435");
    const controls = card.createDiv({ cls: "qt-row qt-study-actions" });
    if (step > 0) {
      controls.createEl("button", { text: t("study-workspace-view_0040") }).addEventListener("click", async () => {
        await this.plugin.updateFeynmanSession(session.id, { step: step - 1, answers: { ...session.answers, [key]: textarea.value } });
        this.render();
      });
    }
    controls.createEl("button", { text: step === FEYNMAN_STEPS.length - 1 ? t("study-workspace-view_0436") : t("study-workspace-view_0437"), cls: "mod-cta" }).addEventListener("click", async () => {
      const answers = { ...session.answers, [key]: textarea.value };
      if (!str(textarea.value).trim()) {
        this.saveMessage(t("study-workspace-view_0438"));
        this.render();
        return;
      }
      if (step < FEYNMAN_STEPS.length - 1) {
        await this.plugin.updateFeynmanSession(session.id, { step: step + 1, answers });
        this.saveMessage(t("study-workspace-view_0439"));
        this.render();
        return;
      }
      await this.plugin.updateFeynmanSession(session.id, { step: FEYNMAN_STEPS.length, completed: true, answers, scores: this.readScores() });
      this.saveMessage(t("study-workspace-view_0440"));
      this.render();
    });
    if (step === FEYNMAN_STEPS.length - 1) {
      const scoreRow = card.createDiv({ cls: "qt-workspace-scores" });
      for (const dimension of ["clarity", "accuracy", "simplicity"]) {
        const label = scoreRow.createDiv({ cls: "qt-study-field" });
        label.createEl("label", { text: t(SCORE_LABELS[dimension]) }); // i18n-allow-dynamic: SCORE_LABELS values are the score keys above
        const select = label.createEl("select", { cls: "dropdown qt-feynman-score", attr: { "aria-label": t(SCORE_LABELS[dimension]) } }); // i18n-allow-dynamic: SCORE_LABELS values are the score keys above
        select.dataset.score = dimension;
        this.feynmanScoreSelects[dimension] = select;
        for (let value = 1; value <= 5; value++) {
          const option = select.createEl("option", { text: t("study-workspace-view_0041", { value }), value: String(value) });
          if ((session.scores[dimension] || 3) === value) option.selected = true;
        }
      }
    }
    const dates = card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0441", { date: new Intl.DateTimeFormat(localeFor(currentLanguage()), { dateStyle: "short" }).format(new Date(session.createdAt || Date.now())) }) });
  }

  readScores() {
    const scores = {};
    for (const [dimension, select] of Object.entries(this.feynmanScoreSelects)) {
      scores[dimension] = Number(select && select.value) || 0;
    }
    return scores;
  }

  /* ---- Recall Scheduler ------------------------------------------------ */

  renderRecall(root) {
    const data = this.settings().recallScheduler;
    const stats = recallStats(data.reviews, localDate());
    const controls = root.createDiv({ cls: "qt-study-card" });
    controls.createEl("h3", { text: t("study-workspace-view_0042") });
    controls.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0043") });
    const form = controls.createDiv({ cls: "qt-study-form" });
    const mode = this.renderSelect(form, t("study-workspace-view_0442"), [
      { value: "headings", label: t("study-workspace-view_0044") },
      { value: "fragments", label: t("study-workspace-view_0045") },
    ], this.recallMode || data.mode);
    const folder = this.renderField(form, t("study-workspace-view_0443"), "text", t("study-workspace-view_0417"), data.folder);
    const limit = this.renderField(form, t("study-workspace-view_0444"), "number", "20", String(data.limit));
    if (stats.tracked || stats.due || stats.learned) {
      controls.createDiv({ cls: "qt-study-next-meta", text: t("study-workspace-view_0445", { tracked: stats.tracked, due: stats.due, learned: stats.learned }) });
    }
    const actions = controls.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0046"), cls: "mod-cta" }).addEventListener("click", async () => {
      this.recallMode = mode.value;
      try {
        const result = await this.plugin.buildRecallQueue({ mode: mode.value, folder: folder.value, limit: limit.value });
        this.recallQueue = Array.isArray(result) ? result : [];
        this.recallIndex = 0;
        this.recallRevealed = false;
        this.recallBuilt = true;
        this.saveMessage(this.recallQueue.length ? tp("study-workspace-view_0446", this.recallQueue.length) : t("study-workspace-view_0447"));
        this.render();
      } catch (e) {
        new Notice(t("study-workspace-view_0448", { detail: str(e && e.message ? e.message : e) }));
      }
    });
    if (!this.recallBuilt) {
      this.renderTabsEmpty(root, t("study-workspace-view_0449"));
      return;
    }
    if (!this.recallQueue.length || this.recallIndex >= this.recallQueue.length) {
      const done = root.createDiv({ cls: "qt-study-card" });
      done.createEl("h3", { text: t("study-workspace-view_0047") });
      done.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0048") });
      return;
    }
    const unit = this.recallQueue[this.recallIndex];
    const card = root.createDiv({ cls: "qt-study-card qt-workspace-active" });
    card.createDiv({ cls: "qt-workspace-step-label", text: t("study-workspace-view_0452", { kind: unit.kind === "headings" ? t("study-workspace-view_0450") : t("study-workspace-view_0451"), index: this.recallIndex + 1, total: this.recallQueue.length }) });
    card.createEl("h3", { text: unit.title });
    card.createDiv({ cls: "qt-study-row-meta", text: unit.path });
    const body = card.createDiv({ cls: `qt-workspace-quote${this.recallRevealed ? "" : " is-hidden"}` });
    body.createDiv({ cls: "qt-workspace-quote-text", text: unit.body });
    const actionsRow = card.createDiv({ cls: "qt-row qt-study-actions" });
    if (!this.recallRevealed) {
      actionsRow.createEl("button", { text: t("study-workspace-view_0049"), cls: "mod-cta" }).addEventListener("click", () => {
        this.recallRevealed = true;
        this.render();
      });
      return;
    }
    for (const [grade, label] of [["again", t("study-workspace-view_0453")], ["hard", t("study-workspace-view_0454")], ["good", t("study-workspace-view_0455")], ["easy", t("study-workspace-view_0456")]]) {
      actionsRow.createEl("button", { text: label }).addEventListener("click", async () => {
        await this.plugin.reviewRecallUnit(unit, grade);
        this.recallIndex++;
        this.recallRevealed = false;
        this.saveMessage(t("study-workspace-view_0457", { grade: label.toLowerCase() }));
        this.render();
      });
    }
  }

  /* ---- Topic planner --------------------------------------------------- */

  renderPlanner(root) {
    const data = this.settings().lerntracker;
    const hasPlans = data.plans.length > 0;
    const add = hasPlans
      ? root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" })
      : root.createDiv({ cls: "qt-study-card" });
    if (hasPlans) add.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0050") });
    else add.createEl("h3", { text: t("study-workspace-view_0051") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0052") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const course = this.renderField(form, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const exam = this.renderField(form, t("study-workspace-view_0458"), "date", "", "");
    const buffer = this.renderField(form, t("study-workspace-view_0459"), "number", "2", "2");
    const target = this.renderField(form, t("study-workspace-view_0460"), "number", "3", "3");
    const topics = this.renderTextarea(form, t("study-workspace-view_0461"), t("study-workspace-view_0462"), "", 4);
    const seed = add.createDiv({ cls: "qt-row qt-study-actions" });
    seed.createEl("button", { text: t("study-workspace-view_0053") }).addEventListener("click", () => {
      const wantedCourse = str(course.value).trim();
      const found = this.plugin.getExams({ today: localDate(), horizonDays: 3650 }).find((entry) => {
        if (exam.value && entry.date !== exam.value) return false;
        if (!wantedCourse) return true;
        return courseIdentity.sameCourse(this.plugin.calendarSettings(), entry.course, wantedCourse);
      });
      if (!found || !Array.isArray(found.topics) || !found.topics.length) {
        this.saveMessage(t("study-workspace-view_0001"));
        new Notice(t("study-workspace-view_0001"));
        return;
      }
      topics.value = found.topics.join("\n");
      if (!course.value.trim() && found.course) course.value = found.course;
      if (!exam.value && found.date) exam.value = found.date;
      this.saveMessage(tp("study-workspace-view_0464", found.topics.length, { from: found.title || t("study-workspace-view_0465") }));
      new Notice(tp("study-workspace-view_0464", found.topics.length, { from: found.title || t("study-workspace-view_0465") }));
    });
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0054"), cls: "mod-cta" }).addEventListener("click", async () => {
      const names = topics.value.split("\n").map((line) => line.trim()).filter(Boolean);
      const plan = await this.plugin.addPlannerPlan({
        course: course.value,
        examDate: exam.value,
        bufferDays: buffer.value,
        targetPasses: target.value,
        topics: names.map((name) => ({ name })),
      });
      if (!plan) {
        this.saveMessage(t("study-workspace-view_0466"));
        this.render();
        return;
      }
      this.planId = plan.id;
      this.saveMessage(t("study-workspace-view_0467"));
      this.render();
    });

    const plans = data.plans.slice().sort((a, b) => (a.examDate || "9999").localeCompare(b.examDate || "9999"));
    if (!plans.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0468"));
      return;
    }
    if (!this.planId || !plans.some((plan) => plan.id === this.planId)) this.planId = plans[0].id;
    const plan = plans.find((entry) => entry.id === this.planId);
    if (!plan) return;
    const summary = planSummary(plan, localDate());
    const card = root.createDiv({ cls: "qt-study-card qt-workspace-active" });
    const head = card.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: plan.course });
    head.createSpan({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0469", summary.daysLeft, { exam: summary.examDate ? t("study-workspace-view_0470", { date: summary.examDate }) : "" }) });
    card.createDiv({ cls: "qt-study-next-meta", text: tp("study-workspace-view_0471", summary.bufferDays, { passes: summary.passes, target: summary.target }) });
    const bar = card.createDiv({ cls: "qt-study-bar" });
    bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${summary.percent}%`;
    if (summary.examDate && summary.percent < 100) {
      card.createDiv({
        cls: "qt-study-row-meta",
        text: summary.nextDay ? t("study-workspace-view_0472", { date: summary.nextDay.date, topics: summary.nextDay.topics.join(", ") }) : t("study-workspace-view_0473"),
      });
    }
    const topicTools = plan.topics.length
      ? card.createEl("details", { cls: "qt-workspace-disclosure qt-workspace-inline-disclosure" })
      : null;
    if (topicTools) topicTools.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0055") });
    const addTopic = (topicTools || card).createDiv({ cls: "qt-study-form qt-workspace-inline-form" });
    const topicName = this.renderField(addTopic, t("study-workspace-view_0474"), "text", t("study-workspace-view_0475"));
    const topicTarget = this.renderField(addTopic, t("study-workspace-view_0476"), "number", "3", String(plan.targetPasses));
    const topicActions = (topicTools || card).createDiv({ cls: "qt-row qt-study-actions" });
    topicActions.createEl("button", { text: t("study-workspace-view_0056") }).addEventListener("click", async () => {
      await this.plugin.addPlannerTopic(plan.id, { name: topicName.value, targetPasses: topicTarget.value });
      this.render();
    });
    const list = card.createDiv({ cls: "qt-study-list" });
    if (!plan.topics.length) list.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0057") });
    for (const topic of plan.topics) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: topic.name });
      main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0477", { passes: topic.passes, target: topic.targetPasses }) });
      const topicBar = main.createDiv({ cls: "qt-study-bar" });
      topicBar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${Math.round((topic.passes / topic.targetPasses) * 100)}%`;
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      if (topic.passes < topic.targetPasses) {
        buttons.createEl("button", { text: t("study-workspace-view_0058") }).addEventListener("click", async () => {
          await this.plugin.addPlannerPass(plan.id, topic.id);
          this.render();
        });
      }
      buttons
        .createEl("button", { text: t("study-workspace-view_0059"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0478", { topic: topic.name }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: topic.name, remove: () => this.plugin.removePlannerTopic(plan.id, topic.id), onChange: () => this.render() });
        });
    }
    const daysCard = root.createDiv({ cls: "qt-study-card" });
    daysCard.createEl("h3", { text: t("study-workspace-view_0060") });
    if (!summary.days.length) {
      daysCard.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0061") });
    } else {
      const days = daysCard.createDiv({ cls: "qt-workspace-days" });
      for (const day of summary.days.slice(0, 14)) {
        const row = days.createDiv({ cls: "qt-workspace-day" });
        row.createSpan({ cls: "qt-workspace-day-date", text: day.date });
        row.createSpan({ cls: "qt-workspace-day-topic", text: day.topics.length ? day.topics.join(", ") : t("study-workspace-view_0479") });
      }
      if (summary.days.length > 14) daysCard.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0480", { count: summary.days.length - 14 }) });
    }
    const planRow = root.createDiv({ cls: "qt-row qt-study-actions" });
    const planName = plan.course + (plan.examDate ? ` \u00b7 ${plan.examDate}` : "");
    planRow
      .createEl("button", { text: t("study-workspace-view_0062"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0063", { planName }) } })
      .addEventListener("click", async () => {
        await this.plugin.deleteWithUndo({
          label: planName,
          remove: () => this.plugin.removePlannerPlan(plan.id),
          onChange: () => {
            this.planId = "";
            this.render();
          },
        });
      });
    const switchRow = root.createDiv({ cls: "qt-row qt-study-actions" });
    for (const entry of plans) {
      switchRow.createEl("button", { text: entry === plan ? t("study-workspace-view_0481", { course: entry.course }) : entry.course }).addEventListener("click", () => {
        this.planId = entry.id;
        this.render();
      });
    }
  }

  /* ---- Study Flow ------------------------------------------------------ */

  renderFlow(root) {
    const data = this.settings().studyFlow;
    const stats = flowStats(data.excerpts);
    const hasExcerpts = data.excerpts.length > 0;
    const add = hasExcerpts
      ? root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" })
      : root.createDiv({ cls: "qt-study-card" });
    if (hasExcerpts) add.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0064") });
    else add.createEl("h3", { text: t("study-workspace-view_0065") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0066") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const source = this.renderField(form, t("study-workspace-view_0482"), "text", t("study-workspace-view_0973"));
    const quote = this.renderTextarea(form, t("study-workspace-view_0483"), t("study-workspace-view_0484"), "", 4);
    const understanding = this.renderTextarea(form, t("study-workspace-view_0485"), t("study-workspace-view_0486"), "", 3);
    const cardDraft = this.renderTextarea(form, t("study-workspace-view_0487"), t("study-workspace-view_0488"), "", 2);
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0067"), cls: "mod-cta" }).addEventListener("click", async () => {
      const excerpt = await this.plugin.addFlowExcerpt({
        sourcePath: source.value,
        quote: quote.value,
        understanding: understanding.value,
        card: cardDraft.value,
      });
      if (!excerpt) {
        this.saveMessage(t("study-workspace-view_0489"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0490"));
      this.render();
    });
    if (!data.excerpts.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0491"));
      this.renderWritingSession(root);
      return;
    }
    const filterRow = root.createDiv({ cls: "qt-row qt-study-actions qt-workspace-filters" });
    filterRow.createDiv({ cls: "qt-study-next-meta", text: t("study-workspace-view_0492", { inbox: stats.inbox, review: stats.review, understood: stats.understood, cards: stats.withCards }) });
    for (const [value, label] of [["all", t("study-workspace-view_0493")], ["inbox", t("study-workspace-view_0494")], ["review", t("study-workspace-view_0495")], ["understood", t("study-workspace-view_0496")]]) {
      const button = filterRow.createEl("button", { text: label, cls: "qt-workspace-filter" });
      if (value === this.flowFilter) button.addClass("is-active");
      button.setAttr("aria-pressed", value === this.flowFilter ? "true" : "false");
      button.addEventListener("click", () => {
        this.flowFilter = value;
        this.render();
      });
    }
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-workspace-view_0068") });
    const excerpts = data.excerpts
      .filter((entry) => this.flowFilter === "all" || entry.status === this.flowFilter)
      .sort((a, b) => b.createdAt - a.createdAt);
    if (!excerpts.length) {
      listCard.createDiv({ cls: "qt-study-empty qt-workspace-filter-empty", text: t("study-workspace-view_0069") });
      this.renderWritingSession(root);
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const excerpt of excerpts) {
      const row = list.createDiv({ cls: "qt-study-row qt-workspace-flow-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: excerpt.sourcePath || t("study-workspace-view_0497") });
      const quote = main.createDiv({ cls: "qt-workspace-flow-quote", text: excerpt.quote });
      if (excerpt.understanding) main.createDiv({ cls: "qt-study-row-meta", text: excerpt.understanding });
      if (excerpt.card) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0498", { card: excerpt.card }) });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      if (excerpt.status !== "understood") {
        buttons.createEl("button", { text: t("study-workspace-view_0070") }).addEventListener("click", async () => {
          await this.plugin.updateFlowExcerpt(excerpt.id, { status: "understood" });
          this.render();
        });
      }
      if (excerpt.sourcePath && this.plugin.openStudyFlowSource) {
        buttons.createEl("button", { text: t("study-workspace-view_0071") }).addEventListener("click", () => this.plugin.openStudyFlowSource(excerpt.sourcePath));
      }
      buttons
        .createEl("button", { text: t("study-workspace-view_0072"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0499", { source: excerpt.sourcePath || t("study-workspace-view_0500") }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: excerpt.quote, remove: () => this.plugin.removeFlowExcerpt(excerpt.id), onChange: () => this.render() });
        });
    }
    this.renderWritingSession(root);
  }

  /** Read-only word count for the active note and one local session log. */
  renderWritingSession(root) {
    const card = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure", attr: this.writingReport ? { open: "" } : {} });
    card.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0073") });
    card.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0074"),
    });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    const refresh = async () => {
      this.writingReport = await this.plugin.writingSessionReport();
      this.render();
    };
    actions.createEl("button", { text: t("study-workspace-view_0075") }).addEventListener("click", async () => {
      this.writingReport = await this.plugin.writingSessionReport();
      this.saveMessage(writingSessions.writingSummary(this.writingReport));
      this.render();
    });
    if (this.writingReport) {
      const report = this.writingReport;
      card.createDiv({
        cls: "qt-study-row-meta",
        text: report.running ? t("study-workspace-view_0501", { path: report.path || t("study-workspace-view_0497"), minutes: report.minutes }) : t("study-workspace-view_0502"),
      });
      card.createDiv({ cls: "qt-study-row-meta", text: writingSessions.writingSummary(report) });
      if (report.running) {
        actions.createEl("button", { text: t("study-workspace-view_0076"), cls: "mod-cta" }).addEventListener("click", async () => {
          const result = await this.plugin.finishWritingSession();
          await refresh();
          this.saveMessage(result.ok && result.session ? writingSessions.sessionLine(result.session) : str(result.message));
          this.render();
        });
        actions.createEl("button", { text: t("study-workspace-view_0077") }).addEventListener("click", async () => {
          await this.plugin.cancelWritingSession();
          await refresh();
          this.saveMessage(t("study-workspace-view_0503"));
          this.render();
        });
      } else {
        actions.createEl("button", { text: t("study-workspace-view_0078"), cls: "mod-cta" }).addEventListener("click", async () => {
          const result = await this.plugin.startWritingSession();
          if (!result.ok) {
            this.saveMessage(str(result.message));
            this.render();
            return;
          }
          await refresh();
          this.saveMessage(t("study-workspace-view_0504"));
          this.render();
        });
      }
      if (report.totals.count) {
        card.createDiv({
          cls: "qt-study-row-meta",
          text: tp("study-workspace-view_0874", report.totals.count, { minutes: report.totals.minutes, words: report.totals.words }),
        });
        const list = card.createDiv({ cls: "qt-study-list" });
        for (const session of report.sessions.slice(-5).reverse()) {
          list.createDiv({ cls: "qt-study-row-meta", text: writingSessions.sessionLine(session) });
        }
      }
    }
  }

  /* ---- Quiz index ------------------------------------------------------ */

  renderQuizIndex(root) {
    const data = this.settings().quizIndex;
    const controls = root.createDiv({ cls: "qt-study-card" });
    controls.createEl("h3", { text: t("study-workspace-view_0079") });
    controls.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0080"),
    });
    const form = controls.createDiv({ cls: "qt-study-form" });
    const folder = this.renderField(form, t("study-workspace-view_0443"), "text", t("study-workspace-view_0505"), this.quizIndexFolder || data.folder);
    const limit = this.renderField(form, t("study-workspace-view_0444"), "number", "50", this.quizIndexLimit || String(data.limit));
    const actions = controls.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0081"), cls: "mod-cta" }).addEventListener("click", async () => {
      this.quizIndexFolder = str(folder.value).trim();
      this.quizIndexLimit = str(limit.value).trim() || "50";
      try {
        this.quizIndexData = await this.plugin.buildQuizIndex({
          folder: this.quizIndexFolder,
          limit: this.quizIndexLimit,
        });
        const stats = this.quizIndexData.stats;
        this.saveMessage(t("study-workspace-view_0506", {
          quizzes: tp("study-workspace-view_0506-quizzes", stats.quizzes),
          questions: tp("study-workspace-view_0506-questions", stats.questions),
        }));
        this.render();
      } catch (e) {
        new Notice(t("study-workspace-view_0507", { detail: str(e && e.message ? e.message : e) }));
      }
    });
    if (!this.quizIndexData) {
      this.renderTabsEmpty(root, t("study-workspace-view_0508"));
      return;
    }
    const stats = this.quizIndexData.stats;
    const statGrid = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = statGrid.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(stats.quizzes, t("study-workspace-view_0509"));
    stat(stats.questions, t("study-workspace-view_0510"));
    stat(stats.withResults, t("study-workspace-view_0511"));
    stat(stats.average ? `${stats.average}%` : "—", stats.withResults ? t("study-workspace-view_0512") : t("study-workspace-view_0513"));
    stat(stats.attempts || 0, t("study-workspace-view_0514"));
    stat(stats.attempts ? `${stats.firstAttempt}%` : "—", t("study-workspace-view_0515"));
    const levels = Object.entries(stats.levels || {});
    const types = Object.entries(stats.types || {});
    const index = root.createDiv({ cls: "qt-study-card" });
    index.createEl("h3", { text: t("study-workspace-view_0082") });
    if (levels.length)
      index.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0083", {
          levels: levels.map(([key, count]) => `${key} ${count}`).join(" · "),
        }),
      });
    if (types.length)
      index.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0084", {
          types: types.map(([key, count]) => `${key} ${count}`).join(" · "),
        }),
      });
    const topics = stats.topics || [];
    if (topics.length) {
      const topicCard = root.createDiv({ cls: "qt-study-card" });
      topicCard.createEl("h3", { text: t("study-workspace-view_0085") });
      for (const topic of topics) {
        topicCard.createDiv({ cls: "qt-study-row-meta", text: `${topic.topic}: ${topic.correct}/${topic.total} · ${topic.percentage}%` });
      }
    }
    const wrongAnswers = stats.wrongAnswers || [];
    if (wrongAnswers.length) {
      const wrongCard = root.createDiv({ cls: "qt-study-card" });
      wrongCard.createEl("h3", { text: t("study-workspace-view_0086") });
      for (const item of wrongAnswers) {
        wrongCard.createDiv({ cls: "qt-study-row-meta", text: `${item.count}× ${item.question}` });
      }
    }
    if (!this.quizIndexData.rows.length) {
      index.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0087") });
      return;
    }
    const list = index.createDiv({ cls: "qt-study-list" });
    for (const row of this.quizIndexData.rows) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: tp("study-workspace-view_0516", row.count, { id: row.id }) });
      if (row.title) main.createDiv({ cls: "qt-study-row-meta", text: row.title });
      main.createDiv({ cls: "qt-study-row-meta", text: row.path });
      if (row.result) {
        main.createDiv({
          cls: "qt-study-row-meta",
          text: t("study-workspace-view_0517", { pct: row.result.percentage, score: row.result.score, total: row.result.totalPoints, passed: row.result.passed ? t("study-workspace-view_0518") : "" }),
        });
      }
      if (row.attempts) {
        main.createDiv({
          cls: "qt-study-row-meta",
          text: t("study-workspace-view_0519", { attempts: row.attempts, first: row.firstAttempt, last: row.lastAttempt }),
        });
      }
      const buttons = item.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-workspace-view_0088") }).addEventListener("click", () => this.plugin.openStudyFlowSource(row.path));
    }
  }

  /* ---- Course hub ------------------------------------------------------ */

  renderCourses(root) {
    const data = this.settings().courseHub;
    const subjects = this.settings().subjectManager.subjects;
    const absences = this.settings().subjectManager.absences;
    const lectures = this.plugin.studyToolsSettings ? this.plugin.studyToolsSettings().lectureLog.lectures : [];
    const dashboard = courseDashboard(subjects, lectures, absences, data.grades, { settings: this.plugin.calendarSettings() });
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0089") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0090") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const course = this.renderField(form, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const title = this.renderField(form, t("study-workspace-view_0520"), "text", t("study-workspace-view_0521"));
    const score = this.renderField(form, t("study-workspace-view_0522"), "number", "85");
    const weight = this.renderField(form, t("study-workspace-view_0523"), "number", "1");
    const date = this.renderField(form, t("study-workspace-view_0524"), "date", "", localDate());
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0091"), cls: "mod-cta" }).addEventListener("click", async () => {
      const grade = await this.plugin.addCourseGrade({ course: course.value, title: title.value, score: score.value, weight: weight.value, date: date.value });
      if (!grade) {
        this.saveMessage(t("study-workspace-view_0525"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0526"));
      this.render();
    });
    if (!dashboard.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0527"));
      return;
    }
    const graded = dashboard.filter((entry) => entry.graded);
    const totalWeight = data.grades.reduce((sum, grade) => sum + grade.weight, 0);
    const overall = totalWeight ? Math.round((data.grades.reduce((sum, grade) => sum + grade.score * grade.weight, 0) / totalWeight) * 10) / 10 : 0;
    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(dashboard.length, t("study-workspace-view_0528"));
    stat(data.grades.length, t("study-workspace-view_0529"));
    stat(totalWeight ? `${overall}%` : "—", t("study-workspace-view_0530"));
    stat(graded.length, t("study-workspace-view_0531"));
    let dotsByCourse = new Map();
    try {
      const dotsData = this.plugin.classDotsData ? this.plugin.classDotsData() : null;
      if (dotsData && Array.isArray(dotsData.courses)) {
        dotsByCourse = new Map(dotsData.courses.map((course) => [course.course, course]));
      }
    } catch (error) {
      dotsByCourse = new Map();
    }
    const cards = root.createDiv({ cls: "qt-study-grid" });
    for (const entry of dashboard) {
      const card = cards.createDiv({ cls: "qt-study-card qt-course-card" });
      const head = card.createDiv({ cls: "qt-workspace-head" });
      const heading = head.createEl("h3");
      const dot = heading.createSpan({ cls: "qt-workspace-subject-dot" });
      dot.style.background = entry.color;
      heading.createSpan({ text: entry.name });
      const chip = head.createSpan({ cls: "qt-workspace-grade", text: entry.graded ? `${entry.letter} · ${entry.weighted}%` : t("study-workspace-view_0532") });
      if (entry.graded) chip.addClass(`is-${entry.letter.toLowerCase()}`);
      head.createEl("button", { text: t("study-workspace-view_0092"), cls: "qt-link" }).addEventListener("click", () => this.plugin.openCourseOverview(entry.courseId || entry.name));
      card.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0533", {
          lectures: tp("study-workspace-view_0533-lectures", entry.lectures),
          absences: tp("study-workspace-view_0533-absences", entry.absences),
          folder: entry.folder ? t("study-workspace-view_0534", { folder: entry.folder }) : "",
        }),
      });
      const dots = dotsByCourse.get(str(entry.name).trim().toLowerCase().replace(/\s+/g, " "));
      if (dots && dots.dots.length) {
        const row = card.createDiv({ cls: "qt-course-dots" });
        row.setAttr("role", "group");
        row.setAttr("aria-label", t("study-workspace-view_0535", { name: entry.name }));
        for (const dot of dots.dots) {
          const held = dot.state === "held";
          const checked = dot.state === "checked";
          const dotNote = held ? t("study-workspace-view_0536") : checked ? t("study-workspace-view_0537") : t("study-workspace-view_0538");
          const dotOpen = held ? t("study-workspace-view_0540") : checked ? t("study-workspace-view_0541") : t("study-workspace-view_0542");
          const button = row.createEl("button", {
            cls: `qt-course-dot is-${dot.state}`,
            attr: {
              title: t("study-workspace-view_0539", { key: dot.key, status: dotNote }),
              "aria-label": t("study-workspace-view_0543", { name: entry.name, key: dot.key, status: dotOpen }),
            },
          });
          button.addEventListener("click", () => this.plugin.openClassNote(dot.event, dot.key));
        }
        if (dots.overflow) row.createSpan({ cls: "qt-course-dots-more", text: `+${dots.overflow}` });
      }
      if (entry.lastLecture) card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0544", { date: entry.lastLecture.date, title: entry.lastLecture.title }) });
      if (entry.grades.length) {
        const list = card.createDiv({ cls: "qt-study-list" });
        for (const grade of entry.grades.slice(0, 8)) {
          const row = list.createDiv({ cls: "qt-study-row" });
          const main = row.createDiv({ cls: "qt-study-row-main" });
          main.createDiv({ cls: "qt-study-row-title", text: `${grade.title} · ${grade.score}%` });
          main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0545", { date: grade.date || t("study-workspace-view_0546"), weight: grade.weight }) });
          row
            .createEl("button", { text: t("study-workspace-view_0093"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0875", { title: grade.title }) } })
            .addEventListener("click", async () => {
              await this.plugin.deleteWithUndo({ label: grade.title, remove: () => this.plugin.removeCourseGrade(grade.id), onChange: () => this.render() });
            });
        }
      }
    }
  }

  /* ---- Study tasks ----------------------------------------------------- */

  renderTasks(root) {
    const data = this.settings().studyTasks;
    const summary = taskSummary(data.tasks, localDate());
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0094") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0095") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-workspace-view_0547"), "text", t("study-workspace-view_0548"));
    const course = this.renderField(form, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const due = this.renderField(form, t("study-workspace-view_0549"), "date", "", localDate());
    const tagField = this.renderField(form, t("study-workspace-view_0550"), "text", t("study-workspace-view_0974"));
    const addActions = add.createDiv({ cls: "qt-row qt-study-actions" });
    addActions.createEl("button", { text: t("study-workspace-view_0096"), cls: "mod-cta" }).addEventListener("click", async () => {
      const task = await this.plugin.addStudyTask({ title: title.value, course: course.value, due: due.value, tags: tagField.value });
      if (!task) {
        this.saveMessage(t("study-workspace-view_0551"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0552"));
      this.render();
    });

    const tagCard = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" });
    tagCard.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0097") });
    tagCard.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0098") });
    const tagUsage = this.plugin.taskTagUsage();
    tagCard.createDiv({
      cls: "qt-study-row-meta",
      text: tagUsage.length
        ? t("study-workspace-view_0553", { tags: tagUsage.slice(0, 12).map((row) => `#${row.tag} (${row.count})`).join(" · ") })
        : t("study-workspace-view_0554"),
    });
    const tagForm = tagCard.createDiv({ cls: "qt-study-form" });
    const tagFrom = this.renderField(tagForm, t("study-workspace-view_0555"), "text", tagUsage.length ? `#${tagUsage[0].tag}` : t("study-workspace-view_0975"));
    const tagTo = this.renderField(tagForm, t("study-workspace-view_0556"), "text", t("study-workspace-view_0976"));
    const tagActions = tagCard.createDiv({ cls: "qt-row qt-study-actions" });
    tagActions.createEl("button", { text: t("study-workspace-view_0099") }).addEventListener("click", async () => {
      const result = await this.plugin.renameStudyTaskTag(tagFrom.value, tagTo.value);
      this.saveMessage(taskTags.renameSummary(result));
      this.render();
    });

    const generate = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" });
    generate.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0100") });
    generate.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0101") });
    const genForm = generate.createDiv({ cls: "qt-study-form" });
    const genCourse = this.renderField(genForm, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const exam = this.renderField(genForm, t("study-workspace-view_0458"), "date", "", "");
    const topics = this.renderTextarea(genForm, t("study-workspace-view_0461"), t("study-workspace-view_0602"), "", 4);
    const passes = this.renderField(genForm, t("study-workspace-view_0603"), "number", "2", "2");
    const genActions = generate.createDiv({ cls: "qt-row qt-study-actions" });
    genActions.createEl("button", { text: t("study-workspace-view_0102") }).addEventListener("click", async () => {
      const created = await this.plugin.generateStudyTasks({ course: genCourse.value, examDate: exam.value, topics: topics.value, passes: passes.value });
      this.saveMessage(created.length ? tp("study-workspace-view_0557", created.length) : t("study-workspace-view_0558"));
      this.render();
    });

    const vault = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure", attr: this.vaultTaskData ? { open: "" } : {} });
    vault.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0103") });
    vault.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0104") });
    const vaultActions = vault.createDiv({ cls: "qt-row qt-study-actions" });
    vaultActions.createEl("button", { text: t("study-workspace-view_0105") }).addEventListener("click", async () => {
      try {
        this.vaultTaskData = await this.plugin.scanVaultTasks();
        this.saveMessage(t("study-workspace-view_0559", { rows: this.vaultTaskData.stats.rows, files: this.vaultTaskData.stats.files }));
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0560")));
      }
      this.render();
    });
    const vaultData = this.vaultTaskData;
    if (vaultData) {
      vault.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0561", { rows: vaultData.stats.rows, open: vaultData.stats.open, done: vaultData.stats.done, files: vaultData.stats.files }) });
      if (vaultData.truncated) vault.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0106") });
      const vaultFilter = this.renderField(vault, t("study-workspace-view_0900"), "text", t("study-workspace-view_0901"), this.vaultTaskFilter);
      vaultFilter.addEventListener("input", () => {
        this.vaultTaskFilter = vaultFilter.value;
        this.render("focus:vault-filter");
      });
      this.claimFocus("focus:vault-filter", vaultFilter);
      const vaultTatch = vaultTaskIndex.filterVaultTasks(vaultData.rows, this.vaultTaskFilter);
      if (!vaultTatch.length) vault.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0107") });
      const vaultList = vault.createDiv({ cls: "qt-study-list" });
      for (const row of vaultTatch) {
        const item = vaultList.createDiv({ cls: "qt-study-row" });
        const main = item.createDiv({ cls: "qt-study-row-main" });
        main.createDiv({ cls: "qt-study-row-title", text: (row.done ? "☑ " : "☐ ") + row.text });
        main.createDiv({ cls: "qt-study-row-meta", text: `${row.path}:${row.line}${row.tags.length ? " · " + row.tags.map((tag) => "#" + tag).join(" ") : ""}` });
        const buttons = item.createDiv({ cls: "qt-row qt-study-row-actions" });
        buttons.createEl("button", { text: t("study-workspace-view_0108") }).addEventListener("click", () => this.app.workspace.openLinkText(row.path, "", false));
      }
    }

    if (!data.tasks.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0562"));
      return;
    }
    const summaryCard = root.createDiv({ cls: "qt-study-card" });
    const summaryHead = summaryCard.createDiv({ cls: "qt-workspace-head" });
    summaryHead.createEl("h3", { text: t("study-workspace-view_0109") });
    summaryHead.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0563", { open: summary.open, overdue: summary.overdue, dueToday: summary.dueToday, done: summary.done }) });
    const summaryActions = summaryCard.createDiv({ cls: "qt-row qt-study-actions" });
    summaryActions.createEl("button", { text: t("study-workspace-view_0110") }).addEventListener("click", async () => {
      await this.plugin.remindStudyTasks();
    });
    summaryActions.createEl("button", { text: t("study-workspace-view_0111"), attr: { title: t("study-workspace-view_0564") } }).addEventListener("click", async () => {
      try {
        const result = await this.plugin.syncStudyTasksToNote();
        this.saveMessage(tp("study-workspace-view_0565", result.open, { path: result.path }));
      } catch (error) {
        this.saveMessage(t("study-workspace-view_0566"));
      }
      this.render();
    });
    const list = summaryCard.createDiv({ cls: "qt-study-list" });
    const tasks = data.tasks
      .slice()
      .sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1) || compareStudyTasks(a, b));
    for (const task of tasks) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      const titleEl = main.createDiv({ cls: "qt-study-row-title" });
      if (isHighPriority(task)) taskIcon(titleEl, "star", "qt-task-ic is-active");
      titleEl.createSpan({ text: task.title });
      const metaEl = main.createDiv({ cls: "qt-study-row-meta" });
      metaEl.createSpan({
        text: t("study-workspace-view_0112", {
          course: task.course ? t("study-workspace-view_0112-course", { course: task.course }) : "",
          due: task.due || t("study-workspace-view_0112-nodate"),
          src:
            task.source === "exam"
              ? t("study-workspace-view_0112-exam")
              : task.source === "repeat"
                ? t("study-workspace-view_0112-repeat")
                : "",
          rep: task.repeat ? " · " : "",
        }),
      });
      if (task.repeat) {
        taskIcon(metaEl, "repeat", "qt-task-ic");
        metaEl.createSpan({
          text: t("study-workspace-view_0112-rep", {
            rep: task.repeat === "weekday" ? t("study-workspace-view_0112-weekdays") : task.repeat,
          }),
        });
      }
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: task.done ? t("study-workspace-view_0112-reopen") : t("study-workspace-view_0112-done") }).addEventListener("click", async () => {
        await this.plugin.updateStudyTask(task.id, { done: !task.done });
        this.render();
      });
      buttons
        .createEl("button", { text: t("study-workspace-view_0113"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0567", { title: task.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteStudyTaskWithUndo(task.id, () => this.render());
        });
    }
  }

  /* ---- Selection annotations ------------------------------------------ */

  renderAnnotations(root) {
    const data = this.settings().annotations;
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0114") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0115") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const sourcePath = this.renderField(form, t("study-workspace-view_0482"), "text", t("study-workspace-view_0977"));
    const quote = this.renderTextarea(form, t("study-workspace-view_0568"), t("study-workspace-view_0569"), "", 4);
    const question = this.renderTextarea(form, t("study-workspace-view_0570"), t("study-workspace-view_0571"), "", 2);
    const answer = this.renderTextarea(form, t("study-workspace-view_0572"), t("study-workspace-view_0573"), "", 3);
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0116") }).addEventListener("click", () => {
      const active = this.plugin.app.workspace.activeEditor;
      const editor = active && active.editor;
      if (!editor || typeof editor.getSelection !== "function") {
        this.saveMessage(t("study-workspace-view_0574"));
        this.render();
        return;
      }
      const picked = editor.getSelection();
      if (!picked.trim()) {
        this.saveMessage(t("study-workspace-view_0575"));
        this.render();
        return;
      }
      quote.value = picked;
      if (active.file && active.file.path) sourcePath.value = active.file.path;
    });
    actions.createEl("button", { text: t("study-workspace-view_0117"), cls: "mod-cta" }).addEventListener("click", async () => {
      const annotation = await this.plugin.addAnnotation({ sourcePath: sourcePath.value, quote: quote.value, question: question.value, answer: answer.value });
      if (!annotation) {
        this.saveMessage(t("study-workspace-view_0576"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0577"));
      this.render();
    });
    if (!data.annotations.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0578"));
      return;
    }
    const search = root.createDiv({ cls: "qt-study-card" });
    search.createEl("h3", { text: t("study-workspace-view_0118") });
    const filter = search.createEl("input", { cls: "qt-input", type: "search", attr: { "aria-label": t("study-workspace-view_0119") } });
    filter.placeholder = t("study-workspace-view_0896");
    filter.value = this.annotationFilter;
    filter.addEventListener("input", () => {
      this.annotationFilter = filter.value.toLowerCase();
      this.render("focus:annotation-filter");
    });
    this.claimFocus("focus:annotation-filter", filter);
    const entries = data.annotations
      .filter((entry) => !this.annotationFilter || `${entry.quote} ${entry.question} ${entry.answer} ${entry.sourcePath}`.toLowerCase().includes(this.annotationFilter))
      .sort((a, b) => b.createdAt - a.createdAt);
    if (!entries.length) {
      search.createDiv({ cls: "qt-study-empty qt-workspace-filter-empty", text: t("study-workspace-view_0120") });
      return;
    }
    const list = search.createDiv({ cls: "qt-study-list" });
    for (const entry of entries) {
      const row = list.createDiv({ cls: "qt-study-row qt-workspace-flow-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: entry.sourcePath || t("study-workspace-view_0497") });
      main.createDiv({ cls: "qt-workspace-flow-quote", text: entry.quote });
      if (entry.question) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0579", { question: entry.question }) });
      if (entry.answer) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0580", { answer: entry.answer }) });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      if (entry.sourcePath) buttons.createEl("button", { text: t("study-workspace-view_0121") }).addEventListener("click", () => this.plugin.openStudyFlowSource(entry.sourcePath));
      buttons
        .createEl("button", { text: t("study-workspace-view_0122"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0581", { source: entry.sourcePath || t("study-workspace-view_0500") }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: entry.quote, remove: () => this.plugin.removeAnnotation(entry.id), onChange: () => this.render() });
        });
    }
  }

  /* ---- Deep Notes ------------------------------------------------------ */

  renderDeepNotes(root) {
    const data = this.settings().deepNotes;
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0123") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0124") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const topic = this.renderField(form, t("study-workspace-view_0582"), "text", t("study-workspace-view_0583"));
    const course = this.renderField(form, t("study-workspace-view_0416"), "text", t("study-workspace-view_0417"));
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0125"), cls: "mod-cta" }).addEventListener("click", async () => {
      const session = await this.plugin.addDeepNotesSession({ topic: topic.value, course: course.value });
      if (!session) {
        this.saveMessage(t("study-workspace-view_0584"));
        this.render();
        return;
      }
      this.deepNotesId = session.id;
      this.saveMessage(t("study-workspace-view_0585"));
      this.render();
    });
    const sessions = data.sessions.slice().sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
    if (!sessions.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0586"));
      return;
    }
    if (!this.deepNotesId || !sessions.some((session) => session.id === this.deepNotesId)) {
      this.deepNotesId = (sessions.find((session) => !session.completed) || sessions[0]).id;
    }
    const active = sessions.find((session) => session.id === this.deepNotesId);
    if (active) this.renderDeepNotesActive(root, active);
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-workspace-view_0126") });
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const session of sessions) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: session.topic });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0127", {
          course: session.course ? t("study-workspace-view_0127-course", { course: session.course }) : "",
          state: session.completed
            ? t("study-workspace-view_0127-done")
            : t("study-workspace-view_0127-step", { step: session.step + 1, total: SOCRATIC_STEPS.length }),
        }),
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: session.id === this.deepNotesId ? t("study-workspace-view_0421") : t("study-workspace-view_0422") }).addEventListener("click", () => {
        this.deepNotesId = session.id;
        this.render();
      });
      buttons
        .createEl("button", { text: t("study-workspace-view_0128"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0587", { topic: session.topic }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({
            label: session.topic,
            remove: () => this.plugin.removeDeepNotesSession(session.id),
            onChange: () => {
              if (this.deepNotesId === session.id) this.deepNotesId = "";
              this.render();
            },
          });
        });
    }
  }

  renderDeepNotesActive(root, session) {
    const card = root.createDiv({ cls: "qt-study-card qt-workspace-active" });
    const head = card.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: session.topic });
    head.createSpan({ cls: "qt-study-row-meta", text: session.completed ? t("study-workspace-view_0423") : t("study-workspace-view_0424", { step: session.step + 1, total: SOCRATIC_STEPS.length }) });
    if (session.completed) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0129") });
      for (const step of SOCRATIC_STEPS) {
        if (!session.answers[step.key]) continue;
        card.createDiv({ cls: "qt-workspace-step-label", text: step.title });
        card.createDiv({ cls: "qt-study-row-meta", text: session.answers[step.key] });
      }
      return;
    }
    const step = Math.min(session.step, SOCRATIC_STEPS.length - 1);
    const current = SOCRATIC_STEPS[step];
    card.createDiv({ cls: "qt-workspace-step-label", text: t("study-workspace-view_0430", { step: step + 1, name: current.title }) });
    card.createDiv({ cls: "qt-hint", text: current.prompt });
    const textarea = card.createEl("textarea", { cls: "qt-study-bulk qt-workspace-answer", attr: { "aria-label": t("study-workspace-view_0130") } });
    textarea.rows = 7;
    textarea.value = session.answers[current.key] || "";
    textarea.placeholder = t("study-workspace-view_0897");
    const controls = card.createDiv({ cls: "qt-row qt-study-actions" });
    if (step > 0) {
      controls.createEl("button", { text: t("study-workspace-view_0131") }).addEventListener("click", async () => {
        await this.plugin.updateDeepNotesSession(session.id, { step: step - 1, answers: { ...session.answers, [current.key]: textarea.value } });
        this.render();
      });
    }
    controls.createEl("button", { text: step === SOCRATIC_STEPS.length - 1 ? t("study-workspace-view_0588") : t("study-workspace-view_0589"), cls: "mod-cta" }).addEventListener("click", async () => {
      if (!str(textarea.value).trim()) {
        this.saveMessage(t("study-workspace-view_0590"));
        this.render();
        return;
      }
      const answers = { ...session.answers, [current.key]: textarea.value };
      if (step < SOCRATIC_STEPS.length - 1) {
        await this.plugin.updateDeepNotesSession(session.id, { step: step + 1, answers });
        this.saveMessage(t("study-workspace-view_0591"));
      } else {
        await this.plugin.updateDeepNotesSession(session.id, { step: SOCRATIC_STEPS.length, completed: true, answers });
        this.saveMessage(t("study-workspace-view_0592"));
      }
      this.render();
    });
  }

  /* ---- Retention ------------------------------------------------------- */

  renderRetention(root) {
    const controls = root.createDiv({ cls: "qt-study-card" });
    controls.createEl("h3", { text: t("study-workspace-view_0132") });
    controls.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0133"),
    });
    const actions = controls.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0134"), cls: "mod-cta" }).addEventListener("click", () => {
      if (!this.plugin.cardsEnabled || !this.plugin.cardsEnabled()) {
                 this.saveMessage(t("study-workspace-view_0593"));
        this.render();
        return;
      }
      this.retentionData = retentionForecast(this.plugin.getCards ? this.plugin.getCards() : [], { today: localDate(), days: 30 });
      this.saveMessage(tp("study-workspace-view_0594", this.retentionData.total));
      this.render();
    });
    if (typeof this.plugin.schedulerFitEnabled === "function" && this.plugin.schedulerFitEnabled()) this.renderSchedulerFit(root);
    if (!this.retentionData) {
      this.renderTabsEmpty(root, t("study-workspace-view_0595"));
      return;
    }
    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(this.retentionData.total, t("study-workspace-view_0605"));
    stat(this.retentionData.due, t("study-workspace-view_0606"));
    stat(this.retentionData.fresh, t("study-workspace-view_0607"));
    stat(this.retentionData.overdue, t("study-workspace-view_0608"));
    const forecastCard = root.createDiv({ cls: "qt-study-card" });
    forecastCard.createEl("h3", { text: t("study-workspace-view_0135") });
    const max = Math.max(1, ...this.retentionData.forecast.slice(0, 14).map((day) => day.count));
    const forecast = forecastCard.createDiv({ cls: "qt-study-list" });
    for (const day of this.retentionData.forecast.slice(0, 14)) {
      const row = forecast.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: day.date });
      const bar = main.createDiv({ cls: "qt-study-bar" });
      bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${Math.round((day.count / max) * 100)}%`;
      row.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0596", { count: day.count }) });
    }
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-workspace-view_0136") });
    if (!this.retentionData.rows.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0137") });
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const card of this.retentionData.rows.slice(0, 20)) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: card.deck || t("study-workspace-view_0597") });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0138", {
          course: card.course ? t("study-workspace-view_0138-course", { course: card.course }) : "",
          state: card.fresh ? t("study-workspace-view_0138-new") : card.due || t("study-workspace-view_0138-scheduled"),
          reviews: card.attempts ? tp("study-workspace-view_0138-reviews", card.attempts, { n: card.attempts }) : "",
        }),
      });
      if (card.path) row.createEl("button", { text: t("study-workspace-view_0139") }).addEventListener("click", () => this.plugin.openStudyFlowSource(card.path));
    }
  }

  renderSchedulerFit(root) {
    const reports = typeof this.plugin.fsrsRetentionReports === "function" ? this.plugin.fsrsRetentionReports() : [];
    if (!reports.length) return;
    const card = root.createDiv({ cls: "qt-study-card qt-scheduler-fit" });
    card.createEl("h3", { text: t("study-workspace-view_0140") });
    card.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0141"),
    });
    const ready = reports.filter((row) => row.ready);
    const suggestions = reports.filter((row) => row.accepted);
    card.createDiv({
      cls: "qt-study-row-meta",
      text: t("study-workspace-view_0598", {
        reports: tp("study-workspace-view_0598-reports", reports.length),
        ready: ready.length,
        suggestions: tp("study-workspace-view_0598-suggestions", suggestions.length),
      }),
    });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const report of reports) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: report.deck });
      main.createDiv({ cls: "qt-study-row-meta", text: describeFsrsRetentionFit(report) });
      const current = Number(report.current) > 0 ? Number(report.current).toFixed(2) : "—";
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0604", {
          reviews: tp("study-workspace-view_0604-reviews", report.reviews),
          cards: tp("study-workspace-view_0604-cards", report.cards),
          current,
          custom: report.custom ? t("study-workspace-view_0601") : "",
        }),
      });
      const buttons = row.createDiv({ cls: "qt-row qt-study-row-actions" });
      if (report.accepted) {
        buttons.createEl("button", { text: t("study-workspace-view_0599", { value: Number(report.recommended).toFixed(2) }), cls: "mod-cta" }).addEventListener("click", async () => {
          await this.plugin.applyFsrsRetention(report.deck, report.recommended);
          this.saveMessage(t("study-workspace-view_0600", { value: Number(report.recommended).toFixed(2), deck: report.deck }));
          this.render();
        });
      }
      if (report.custom) {
        buttons.createEl("button", { text: t("study-workspace-view_0142") }).addEventListener("click", async () => {
          await this.plugin.resetFsrsRetention(report.deck);
          this.saveMessage(t("study-workspace-view_0948", { deck: report.deck }));
          this.render();
        });
      }
    }
    card.createEl("button", { text: t("study-workspace-view_0143") }).addEventListener("click", () => this.plugin.openSettings());
  }

  /* ---- Vocabulary ------------------------------------------------------ */

  renderVocabulary(root) {
    const data = this.settings().vocabulary;
    const summary = vocabSummary(data.words, localDate());
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0144") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0145") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const term = this.renderField(form, t("study-workspace-view_0609"), "text", t("study-workspace-view_0610"));
    const definition = this.renderTextarea(form, t("study-workspace-view_0611"), t("study-workspace-view_0612"), "", 2);
    const example = this.renderTextarea(form, t("study-workspace-view_0613"), t("study-workspace-view_0614"), "", 2);
    const language = this.renderField(form, t("study-workspace-view_0615"), "text", t("study-workspace-view_0417"));
    const media = this.renderField(form, t("study-workspace-view_0616"), "text", t("study-workspace-view_0978"));
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0146"), cls: "mod-cta" }).addEventListener("click", async () => {
      const word = await this.plugin.addVocabWord({ term: term.value, definition: definition.value, example: example.value, language: language.value, media: media.value });
      if (!word) {
        this.saveMessage(t("study-workspace-view_0617"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0618"));
      this.render();
    });
    const hasWords = data.words.length > 0;
    if (!hasWords) this.renderTabsEmpty(root, t("study-workspace-view_0619"));
    const bulk = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" });
    bulk.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0147") });
    bulk.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0148") });
    const bulkForm = bulk.createDiv({ cls: "qt-study-form" });
    const lines = this.renderTextarea(bulkForm, t("study-workspace-view_0902"), t("study-workspace-view_0903"), "", 5);
    const bulkActions = bulk.createDiv({ cls: "qt-row qt-study-actions" });
    bulkActions.createEl("button", { text: t("study-workspace-view_0149") }).addEventListener("click", async () => {
      const result = await this.plugin.importVocabWords(lines.value);
      this.saveMessage(result.count ? tp("study-workspace-view_0620", result.count, { issues: result.issues.length ? " " + result.issues[0] : "" }) : t("study-workspace-view_0621"));
      this.render();
    });
    if (!hasWords) {
      this.renderGlossary(root);
      this.renderWordNet(root);
      return;
    }
    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(summary.total, t("study-workspace-view_0622"));
    stat(summary.due, t("study-workspace-view_0623"));
    stat(summary.fresh, t("study-workspace-view_0624"));
    stat(summary.learned, t("study-workspace-view_0625"));
    stat(summary.accuracy ? `${summary.accuracy}%` : "—", t("study-workspace-view_0626"));
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-workspace-view_0150") });
    const filter = listCard.createEl("input", { cls: "qt-input", type: "search", attr: { "aria-label": t("study-workspace-view_0151") } });
    filter.placeholder = t("study-workspace-view_0898");
    filter.value = this.vocabFilter;
    filter.addEventListener("input", () => {
      this.vocabFilter = filter.value.toLowerCase();
      this.render("focus:vocab-filter");
    });
    this.claimFocus("focus:vocab-filter", filter);
    const words = data.words
      .filter((word) => !this.vocabFilter || `${word.term} ${word.definition} ${word.example} ${word.language} ${word.media}`.toLowerCase().includes(this.vocabFilter))
      .sort((a, b) => (!a.due ? "" : a.due).localeCompare(!b.due ? "" : b.due) || a.term.localeCompare(b.term));
    if (!words.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: data.words.length ? t("study-workspace-view_0627") : t("study-workspace-view_0628") });
      this.renderGlossary(root);
      this.renderWordNet(root);
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const word of words) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: word.term });
      if (word.definition) main.createDiv({ cls: "qt-study-row-meta", text: word.definition });
      if (word.example) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0629", { example: word.example }) });
      if (word.media) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0630", { media: word.media }) });
      const lapseBit = word.lapses ? tp("study-workspace-view_0933", word.lapses) : "";
      const statsText = word.reviews
        ? tp("study-workspace-view_0932", word.reviews, { correct: `${word.correct || 0}/${word.reviews}`, streak: word.streak || 0, lapse: lapseBit, due: word.due || t("study-workspace-view_0934") })
        : t("study-workspace-view_0935");
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0152", {
          lang: word.language ? t("study-workspace-view_0152-lang", { lang: word.language }) : "",
          stats: statsText,
        }),
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      for (const [grade, label] of [["again", t("study-workspace-view_0453")], ["good", t("study-workspace-view_0455")], ["easy", t("study-workspace-view_0456")]]) {
        buttons.createEl("button", { text: label }).addEventListener("click", async () => {
          await this.plugin.reviewVocabWord(word.id, grade);
          this.saveMessage(t("study-workspace-view_0631", { term: word.term, grade: label.toLowerCase() }));
          this.render();
        });
      }
      buttons
        .createEl("button", { text: t("study-workspace-view_0153"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0632", { term: word.term }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: word.term, remove: () => this.plugin.removeVocabWord(word.id), onChange: () => this.render() });
        });
    }
    this.renderGlossary(root);
  }

  /** Read-only glossary from the vault's own `Term: definition` lines. */
  renderGlossary(root) {
    const card = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure", attr: this.glossaryData ? { open: "" } : {} });
    card.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0154") });
    card.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0155"),
    });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0156") }).addEventListener("click", async () => {
      try {
        this.glossaryData = await this.plugin.scanGlossary();
        this.saveMessage(
          this.glossaryData.stats.terms
            ? t("study-workspace-view_0956", { terms: this.glossaryData.stats.terms, files: this.glossaryData.stats.files })
            : t("study-workspace-view_0957")
        );
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0949")));
      }
      this.render();
    });
    const data = this.glossaryData;
    if (!data) return;
    card.createDiv({
      cls: "qt-study-row-meta",
      text: t("study-workspace-view_0666", { terms: data.stats.terms, files: data.stats.files, vocab: data.stats.vocabulary ? t("study-workspace-view_0667", { vocabulary: data.stats.vocabulary }) : "", dups: data.stats.duplicates ? t("study-workspace-view_0668", { duplicates: data.stats.duplicates }) : "", trunc: data.truncated ? t("study-workspace-view_0669") : "" }),
    });
    const field = this.renderField(card, t("study-workspace-view_0904"), "text", t("study-workspace-view_0905"), this.glossaryFilter);
    field.addEventListener("input", () => {
      this.glossaryFilter = field.value;
      this.render("focus:glossary-filter");
    });
    this.claimFocus("focus:glossary-filter", field);
    const rows = glossary.lookupGlossary(data.entries, this.glossaryFilter).slice(0, 40);
    if (!rows.length) {
      card.createDiv({ cls: "qt-study-row-meta", text: data.entries.length ? t("study-workspace-view_0633") : t("study-workspace-view_0634") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of rows) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.term });
      main.createDiv({ cls: "qt-study-row-meta", text: row.definition });
      main.createDiv({ cls: "qt-study-row-meta", text: row.path ? `${row.path}:${row.line}` : t("study-workspace-view_0635") });
      const buttons = item.createDiv({ cls: "qt-row qt-study-row-actions" });
      if (row.path) buttons.createEl("button", { text: t("study-workspace-view_0157") }).addEventListener("click", () => this.app.workspace.openLinkText(row.path, "", false));
    }
    this.renderWordNet(root);
  }

  /** Full local WordNet lookup, imported from the user's own four data files. */
  renderWordNet(root) {
    const status = this.plugin.wordNetStatus();
    if (!status.enabled) return;
    const card = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure", attr: status.loaded ? { open: "" } : {} });
    card.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0158") });
    card.createDiv({
      cls: "qt-hint",
      text: t("study-workspace-view_0159"),
    });
    card.createDiv({
      cls: "qt-study-row-meta",
      text: status.loaded
        ? t("study-workspace-view_0636", { words: status.stats.words.toLocaleString(), synsets: status.stats.synsets.toLocaleString(), senses: status.stats.senses.toLocaleString(), folder: status.folder })
        : t("study-workspace-view_0637", { folder: status.folder }),
    });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    const importButton = actions.createEl("button", { text: t("study-workspace-view_0160"), cls: "mod-cta" });
    const input = card.createEl("input", { cls: "qt-hidden", attr: { type: "file", accept: ".noun,.verb,.adj,.adv", multiple: "", "aria-label": t("study-workspace-view_0161") } });
    input.style.display = "none";
    importButton.addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      const selected = input.files && input.files.length ? Array.from(input.files) : [];
      const files = [];
      for (const file of selected) {
        if (!/^data\.(noun|verb|adj|adv)$/i.test(file.name)) continue;
        try {
          files.push({ name: file.name, text: await file.text() });
        } catch (e) {
          this.saveMessage(t("study-workspace-view_0638", { name: file.name }));
          this.render();
          return;
        }
      }
      const result = await this.plugin.importWordNetFiles(files);
      this.saveMessage(result.ok ? t("study-workspace-view_0639", { synsets: result.stats.synsets, folder: result.folder }) : result.message || t("study-workspace-view_0640"));
      this.render();
    });
    actions.createEl("button", { text: t("study-workspace-view_0162") }).addEventListener("click", async () => {
      const result = await this.plugin.loadWordNet();
      this.saveMessage(result.ok ? t("study-workspace-view_0641", { words: result.stats.words.toLocaleString(), folder: result.folder }) : result.message || t("study-workspace-view_0642"));
      this.render();
    });
    if (!status.loaded) return;
    const field = this.renderField(card, t("study-workspace-view_0906"), "search", t("study-workspace-view_0907"), this.wordNetFilter);
    field.addEventListener("input", () => {
      this.wordNetFilter = field.value;
      this.render("focus:wordnet-filter");
    });
    this.claimFocus("focus:wordnet-filter", field);
    const query = str(this.wordNetFilter).trim();
    if (!query) {
      card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0163") });
      return;
    }
    const result = this.plugin.wordNetLookup(query);
    if (!result.ok) {
      card.createDiv({ cls: "qt-study-row-meta", text: result.message });
      if (result.suggestions && result.suggestions.length) {
        const suggestions = card.createDiv({ cls: "qt-row qt-study-actions" });
        for (const suggestion of result.suggestions) {
          suggestions.createEl("button", { text: suggestion }).addEventListener("click", () => {
            this.wordNetFilter = suggestion;
            this.render();
          });
        }
      }
      return;
    }
    card.createDiv({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0643", result.senses.length, { word: result.word }) });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const sense of result.senses) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: `${result.word} · ${sense.posLabel}` });
      if (sense.gloss) main.createDiv({ cls: "qt-study-row-meta", text: sense.gloss });
      if (sense.synonyms.length > 1) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0644", { list: sense.synonyms.join(", ") }) });
      if (sense.relations.length) {
        const shown = sense.relations.slice(0, 8).map((relation) => `${relation.label}: ${relation.words.slice(0, 6).join(", ")}`);
        main.createDiv({ cls: "qt-study-row-meta", text: shown.join(" · ") });
      }
    }
  }

  /* ---- Subject Manager ------------------------------------------------- */

  renderSubjects(root) {
    const data = this.settings().subjectManager;
    const lectures = this.plugin.studyToolsSettings ? this.plugin.studyToolsSettings().lectureLog.lectures : [];
    const summary = subjectSummary(data.subjects, data.absences, lectures, { settings: this.plugin.calendarSettings() });
    const filtered = summary.filter((subject) => !this.subjectFilter || `${subject.name} ${subject.folder} ${subject.notes} ${(subject.projects || []).map((project) => project.title).join(" ")}`.toLowerCase().includes(this.subjectFilter));
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0164") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const name = this.renderField(form, t("study-workspace-view_0645"), "text", t("study-workspace-view_0417"));
    const folder = this.renderField(form, t("study-workspace-view_0646"), "text", t("study-workspace-view_0979"));
    const color = this.renderField(form, t("study-workspace-view_0647"), "text", "#7c9cf5");
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0165"), cls: "mod-cta" }).addEventListener("click", async () => {
      const subject = await this.plugin.addStudySubject({ name: name.value, folder: folder.value, color: color.value });
      if (!subject) {
        this.saveMessage(t("study-workspace-view_0648"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0649"));
      this.render();
    });
    if (!data.subjects.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0650"));
      return;
    }
    const search = root.createDiv({ cls: "qt-study-card" });
    search.createEl("h3", { text: t("study-workspace-view_0166") });
    const filter = search.createEl("input", { cls: "qt-input", type: "search", attr: { "aria-label": t("study-workspace-view_0167") } });
    filter.placeholder = t("study-workspace-view_0899");
    filter.value = this.subjectFilter;
    filter.addEventListener("input", () => {
      this.subjectFilter = filter.value.toLowerCase();
      this.render("focus:subject-filter");
    });
    this.claimFocus("focus:subject-filter", filter);
    if (!filtered.length) {
      search.createDiv({ cls: "qt-study-empty qt-workspace-filter-empty", text: t("study-workspace-view_0168") });
    } else {
      const list = search.createDiv({ cls: "qt-study-list" });
      for (const subject of filtered) {
        const row = list.createDiv({ cls: "qt-study-row" });
        const main = row.createDiv({ cls: "qt-study-row-main" });
        const title = main.createDiv({ cls: "qt-study-row-title" });
        const dot = title.createSpan({ cls: "qt-workspace-subject-dot" });
        dot.style.background = subject.color;
        title.createSpan({ text: subject.name });
        main.createDiv({
          cls: "qt-study-row-meta",
          text: t("study-workspace-view_0876", {
            lectures: tp("study-workspace-view_0876-lectures", subject.lectures),
            absences: tp("study-workspace-view_0876-absences", subject.absences),
            projects: tp("study-workspace-view_0876-projects", subject.openProjects),
            attendance: subject.attendance !== null ? t("study-workspace-view_0877", { pct: subject.attendance }) : "",
            folder: subject.folder ? ` · ${subject.folder}` : "",
          }),
        });
        if (subject.nextProject) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0878", { title: subject.nextProject.title, due: subject.nextProject.due }) });
        for (const project of (subject.projects || []).slice(0, 8)) {
          const projectRow = main.createDiv({ cls: "qt-study-project-row qt-study-row-meta" });
          projectRow.createSpan({ text: t("study-workspace-view_0651", { mark: project.done ? "✓" : "○", title: project.title, due: project.due ? t("study-workspace-view_0652", { due: project.due }) : "" }) });
          projectRow.createEl("button", { text: project.done ? t("study-workspace-view_0653") : t("study-workspace-view_0654") }).addEventListener("click", async () => {
            await this.plugin.toggleStudyProject(subject.id, project.id);
            this.render();
          });
          projectRow
            .createEl("button", { text: t("study-workspace-view_0169"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0655", { title: project.title }) } })
            .addEventListener("click", async () => {
              await this.plugin.deleteWithUndo({ label: project.title, remove: () => this.plugin.removeStudyProject(subject.id, project.id), onChange: () => this.render() });
            });
        }
        const buttons = row.createDiv({ cls: "qt-study-row-actions" });
        buttons
          .createEl("button", { text: t("study-workspace-view_0170"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0656", { name: subject.name }) } })
          .addEventListener("click", async () => {
            await this.plugin.deleteWithUndo({ label: subject.name, remove: () => this.plugin.removeStudySubject(subject.id), onChange: () => this.render() });
          });
      }
    }
    const projectCard = root.createDiv({ cls: "qt-study-card" });
    projectCard.createEl("h3", { text: t("study-workspace-view_0171") });
    if (!data.subjects.length) {
      projectCard.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0172") });
    } else {
      projectCard.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0173") });
      const projectForm = projectCard.createDiv({ cls: "qt-study-form" });
      const projectSubject = this.renderSelect(
        projectForm,
        t("study-workspace-view_0908"),
        data.subjects.map((subject) => ({ value: subject.name, label: subject.name })),
        data.subjects[0].name
      );
      const projectTitle = this.renderField(projectForm, t("study-workspace-view_0909"), "text", t("study-workspace-view_0910"));
      const projectDue = this.renderField(projectForm, t("study-workspace-view_0911"), "date", "", "");
      const projectActions = projectCard.createDiv({ cls: "qt-row qt-study-actions" });
      projectActions.createEl("button", { text: t("study-workspace-view_0174"), cls: "mod-cta" }).addEventListener("click", async () => {
        const project = await this.plugin.addStudyProject({ subject: projectSubject.value, title: projectTitle.value, due: projectDue.value });
        if (!project) {
          this.saveMessage(t("study-workspace-view_0657"));
          this.render();
          return;
        }
        this.saveMessage(t("study-workspace-view_0658"));
        this.render();
      });
    }
    const absenceCard = root.createDiv({ cls: "qt-study-card" });
    absenceCard.createEl("h3", { text: t("study-workspace-view_0175") });
    if (!data.subjects.length) {
      absenceCard.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0176") });
      return;
    }
    const absenceForm = absenceCard.createDiv({ cls: "qt-study-form" });
    const subjectSelect = this.renderSelect(
      absenceForm,
      t("study-workspace-view_0908"),
      data.subjects.map((subject) => ({ value: subject.name, label: subject.name })),
      data.subjects[0].name
    );
    const date = this.renderField(absenceForm, t("study-workspace-view_0912"), "date", "", localDate());
    const reason = this.renderField(absenceForm, t("study-workspace-view_0913"), "text", t("study-workspace-view_0914"));
    const absenceActions = absenceCard.createDiv({ cls: "qt-row qt-study-actions" });
    absenceActions.createEl("button", { text: t("study-workspace-view_0177") }).addEventListener("click", async () => {
      const absence = await this.plugin.addStudyAbsence({ subject: subjectSelect.value, date: date.value, reason: reason.value });
      if (!absence) {
        this.saveMessage(t("study-workspace-view_0659"));
        this.render();
        return;
      }
      this.render();
    });
    const absences = data.absences.slice().sort((a, b) => b.date.localeCompare(a.date));
    if (!absences.length) return;
    const absenceList = absenceCard.createDiv({ cls: "qt-study-list" });
    for (const absence of absences.slice(0, 12)) {
      const row = absenceList.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: `${absence.subject} · ${absence.date}` });
      if (absence.reason) main.createDiv({ cls: "qt-study-row-meta", text: absence.reason });
      row
        .createEl("button", { text: t("study-workspace-view_0178"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0660", { subject: absence.subject, date: absence.date }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: t("study-workspace-view_0967", { subject: absence.subject, date: absence.date }), remove: () => this.plugin.removeStudyAbsence(absence.id), onChange: () => this.render() });
        });
    }
  }

  /* ---- Feynman AI feedback (optional second opinion) ------------------- */

  renderFeynmanAi(root) {
    const aiOn = !!(this.plugin.settings && this.plugin.settings.ai && this.plugin.settings.ai.enabled);
    const feynman = this.settings().feynmanLearning;
    const sessions = feynman.sessions.filter((session) => session.completed || ["explain", "gaps", "simplify", "teach"].some((key) => session.answers && session.answers[key]));
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0179") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0180") });
    if (!sessions.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0661"));
      return;
    }
    if (!this.feynmanAiId || !sessions.some((session) => session.id === this.feynmanAiId)) this.feynmanAiId = sessions[0].id;
    const form = card.createDiv({ cls: "qt-study-form" });
    const select = this.renderSelect(
      form,
      t("study-workspace-view_0915"),
      sessions.map((session) => ({
        value: session.id,
        label: session.course
          ? t("study-workspace-view_0196", { topic: session.topic, course: session.course })
          : session.topic,
      })),
      this.feynmanAiId
    );
    select.addEventListener("change", () => {
      this.feynmanAiId = select.value;
      this.render();
    });
    const active = sessions.find((session) => session.id === this.feynmanAiId) || sessions[0];
    if (!aiOn) card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0181") });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    const scoreButton = actions.createEl("button", { text: t("study-workspace-view_0182"), cls: "mod-cta" });
    if (!aiOn) scoreButton.disabled = true;
    scoreButton.addEventListener("click", async () => {
      try {
        const updated = await this.plugin.scoreFeynmanSessionAi(active.id);
        this.saveMessage(updated ? t("study-workspace-view_0662", { clarity: updated.aiScores.clarity, accuracy: updated.aiScores.accuracy, simplicity: updated.aiScores.simplicity }) : t("study-workspace-view_0670"));
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0950")));
      }
      this.render();
    });
    if (active.aiScores) {
      const scores = active.aiScores;
      card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0663", { avg: active.aiAverage || 0, clarity: scores.clarity, accuracy: scores.accuracy, simplicity: scores.simplicity }) });
      if (active.aiFeedback) card.createDiv({ cls: "qt-study-next-meta", text: active.aiFeedback });
      actions
        .createEl("button", { text: t("study-workspace-view_0183"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0664", { topic: active.topic }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({
            label: t("study-workspace-view_0968", { topic: active.topic }),
            remove: () => this.plugin.clearFeynmanAiFeedback(active.id),
            onChange: () => {
              this.saveMessage(t("study-workspace-view_0665"));
              this.render();
            },
          });
        });
    } else {
      card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0184") });
    }
  }

  /* ---- Time blocks ----------------------------------------------------- */

  timeBlockProjectOptions(data) {
    return [
      { value: "", label: t("study-workspace-view_0185") },
      ...data.projects.map((project) => ({ value: project.id, label: project.kind === "domain" ? t("study-workspace-view_0965", { name: project.name }) : project.name })),
    ];
  }

  timeBlockProjectName(data, id) {
    const project = data.projects.find((entry) => entry.id === id);
    if (!project) return "";
    return project.kind === "domain" ? t("study-workspace-view_0965", { name: project.name }) : project.name;
  }

  timeBlockCalendar() {
    if (typeof this.plugin.calendarSettings !== "function" || typeof this.plugin.calendarEvents !== "function") {
      return { enabled: false, events: [], settings: null };
    }
    let settings = null;
    try {
      settings = this.plugin.calendarSettings();
    } catch (e) {
      return { enabled: false, events: [], settings: null };
    }
    if (!settings || settings.enabled !== true) return { enabled: false, events: [], settings };
    try {
      return { enabled: true, events: this.plugin.calendarEvents() || [], settings };
    } catch (e) {
      return { enabled: true, events: [], settings };
    }
  }

  renderTimeBlockCalendar(root, data, date, calendar) {
    if (!calendar || !calendar.enabled || data.showCalendar === false) return;
    const summary = timeBlocks.calendarDaySummary(calendar.events, date, data.blocks);
    const card = root.createDiv({ cls: "qt-study-card qt-time-blocks-calendar" });
    card.createEl("h3", { text: t("study-workspace-view_0186") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0187") });
    card.createDiv({
      cls: "qt-study-row-meta",
      text: t("study-workspace-view_0671", {
        events: tp("study-workspace-view_0671-events", summary.events),
        busy: timeBlocks.durationLabel(summary.busyMinutes),
        conflicts: summary.conflicts ? tp("study-workspace-view_0672", summary.conflicts) : "",
      }),
    });
    if (!summary.rows.length) {
      card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0188") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const event of summary.rows) {
      const row = list.createDiv({ cls: "qt-study-row qt-time-block-calendar-event" + (event.overlaps.length ? " is-conflict" : "") });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      const title = main.createDiv({ cls: "qt-study-row-title", text: event.title });
      const meta = [event.allDay ? t("study-workspace-view_0674") : event.start + (event.end ? " – " + event.end : ""), event.location, event.course].filter(Boolean).join(" · ");
      if (meta) title.createSpan({ cls: "qt-study-row-meta", text: " " + meta });
      if (event.overlaps.length) {
        main.createDiv({ cls: "qt-time-block-calendar-conflict", text: t("study-workspace-view_0673", { list: event.overlaps.map((block) => block.start + " " + block.title).join(", ") }) });
      }
    }
  }

  timeBlockDateControls(root) {
    const controls = root.createDiv({ cls: "qt-row qt-time-blocks-date" });
    controls.createEl("button", { text: t("study-workspace-view_0189"), attr: { "aria-label": t("study-workspace-view_0190") } }).addEventListener("click", () => {
      this.timeBlockDate = timeBlocks.addDays(this.timeBlockDate, -1);
      this.render();
    });
    const date = controls.createEl("input", { cls: "qt-input", type: "date", attr: { "aria-label": t("study-workspace-view_0191") } });
    date.value = this.timeBlockDate;
    date.addEventListener("change", () => {
      this.timeBlockDate = timeBlocks.dayValue(date.value) || localDate();
      this.render();
    });
    controls.createEl("button", { text: t("study-workspace-view_0192") }).addEventListener("click", () => {
      this.timeBlockDate = localDate();
      this.render();
    });
    controls.createEl("button", { text: t("study-workspace-view_0193"), attr: { "aria-label": t("study-workspace-view_0194") } }).addEventListener("click", () => {
      this.timeBlockDate = timeBlocks.addDays(this.timeBlockDate, 1);
      this.render();
    });
    controls.createSpan({ cls: "qt-study-row-meta", text: this.timeBlockDate });
    return controls;
  }

  renderTimeBlocks(root) {
    const data = this.settings().timeBlocks;
    const labels = [
      ["day", t("study-workspace-view_0675")],
      ["week", t("study-workspace-view_0676")],
      ["grid", t("study-workspace-view_0677")],
      ["backlog", t("study-workspace-view_0678")],
      ["routines", t("study-workspace-view_0679")],
      ["projects", t("study-workspace-view_0680")],
      ["timeline", t("study-workspace-view_0681")],
    ];
    const nav = root.createDiv({ cls: "qt-time-blocks-nav", attr: { "aria-label": t("study-workspace-view_0195") } });
    for (const [id, label] of labels) {
      const button = nav.createEl("button", { text: label, cls: "qt-time-blocks-nav-button" });
      if (this.timeBlockView === id) button.addClass("is-active");
      button.setAttr("aria-pressed", this.timeBlockView === id ? "true" : "false");
      button.addEventListener("click", () => {
        this.timeBlockView = id;
        this.timeBlockEditId = "";
        this.render();
      });
    }
    if (!timeBlocks.TIME_BLOCK_VIEWS.includes(this.timeBlockView)) this.timeBlockView = "day";
    if (!timeBlocks.dayValue(this.timeBlockDate)) this.timeBlockDate = localDate();
    const summary = timeBlocks.blockSummary(data.blocks, this.timeBlockDate);
    root.createDiv({
      cls: "qt-study-row-meta",
      text: t("study-workspace-view_0682", {
        blocks: tp("study-workspace-view_0682-blocks", summary.blocks),
        busy: timeBlocks.durationLabel(summary.minutes),
        open: tp("study-workspace-view_0682-open", summary.open),
      }),
    });
    this.renderTimeBlockSubjectColors(root, data);
    if (this.timeBlockView === "day") this.renderTimeBlockDay(root, data);
    else if (this.timeBlockView === "week") this.renderTimeBlockWeek(root, data);
    else if (this.timeBlockView === "grid") this.renderTimeBlockGrid(root, data);
    else if (this.timeBlockView === "backlog") this.renderTimeBlockBacklog(root, data);
    else if (this.timeBlockView === "routines") this.renderTimeBlockRoutines(root, data);
    else if (this.timeBlockView === "projects") this.renderTimeBlockProjects(root, data);
    else if (this.timeBlockView === "timeline") this.renderTimeBlockTimeline(root, data);
  }

  renderTimeBlockSubjectColors(root, data) {
    const rows = timeBlocks.subjectColorRows(data.blocks, data.subjectColors, data.projects);
    if (!rows.length) return;
    const card = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" });
    card.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0895") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0197") });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of rows) {
      const item = list.createDiv({ cls: "qt-study-row qt-time-block-color-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.course });
      main.createDiv({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0683", row.blocks, { busy: timeBlocks.durationLabel(row.minutes) }) });
      const field = item.createDiv({ cls: "qt-row qt-time-block-color-input" });
      const input = field.createEl("input", { type: "color", attr: { "aria-label": t("study-workspace-view_0684", { course: row.course }) } });
      input.value = row.color || "#6f8ff5";
      input.addEventListener("change", async () => {
        await this.plugin.setTimeBlockSubjectColor(row.course, input.value);
        this.saveMessage(t("study-workspace-view_0685", { course: row.course }));
        this.render();
      });
      field.createEl("button", { text: t("study-workspace-view_0198") }).addEventListener("click", async () => {
        await this.plugin.setTimeBlockSubjectColor(row.course, "");
        this.saveMessage(t("study-workspace-view_0686", { course: row.course }));
        this.render();
      });
    }
  }

  /** A pointer-driven day rail: draw, move and resize blocks with mouse or touch. */
  renderTimeBlockCanvas(root, data) {
    const dayStart = timeBlocks.minutesOf(data.dayStart) >= 0 ? timeBlocks.minutesOf(data.dayStart) : 420;
    const dayEnd = timeBlocks.minutesOf(data.dayEnd) > dayStart + 60 ? timeBlocks.minutesOf(data.dayEnd) : 1320;
    const pxPerMinute = 1.1;
    const card = root.createDiv({ cls: "qt-study-card qt-time-blocks-canvas-card" });
    const head = card.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: t("study-workspace-view_0199") });
    head.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0200") });
    // The rail is pointer-first, but every action it offers is also on the
    // keyboard: Tab reaches the canvas, then each block; a block moves with the
    // arrow keys, resizes with Shift+arrows, and opens its editor with Enter.
    const canvas = card.createDiv({
      cls: "qt-time-blocks-canvas",
      attr: {
        "aria-label": t("study-workspace-view_0201"),
        role: "group",
        tabindex: "0",
      },
    });
    // One status node lives across paints (moved, not recreated) so every
    // keyboard move is announced instead of only changing the pixels.
    if (!this.timelineStatusEl) {
      this.timelineStatusEl = card.createDiv({ cls: "qt-sr-only", attr: { role: "status", "aria-live": "polite" } });
    } else if (typeof card.appendChild === "function") {
      card.appendChild(this.timelineStatusEl);
    }
    if (this.timelineMessage) {
      this.timelineStatusEl.setText(this.timelineMessage);
      this.timelineMessage = "";
    }
    canvas.style.height = Math.round((dayEnd - dayStart) * pxPerMinute) + "px";
    for (let minute = dayStart; minute <= dayEnd; minute += 60) {
      const line = canvas.createDiv({ cls: "qt-time-blocks-canvas-hour" });
      line.style.top = Math.round((minute - dayStart) * pxPerMinute) + "px";
      line.createSpan({ cls: "qt-time-blocks-canvas-hour-label", text: timeBlocks.timeFromMinutes(minute) });
    }
    const blocks = timeBlocks.blocksForDate(data.blocks, this.timeBlockDate).filter((block) => !block.untimed);
    const painted = [];
    for (const block of blocks) {
      const start = timeBlocks.minutesOf(block.start);
      const end = timeBlocks.minutesOf(block.end);
      if (start < dayStart - 60 || end > dayEnd + 60) continue;
      const bar = canvas.createDiv({ cls: "qt-time-block-bar qt-time-block-bar-" + block.type });
      const color = timeBlocks.subjectColorFor(block, data.subjectColors, data.projects);
      if (color) bar.style.borderLeftColor = color;
      bar.style.top = Math.round((start - dayStart) * pxPerMinute) + "px";
      bar.style.height = Math.max(18, Math.round((end - start) * pxPerMinute)) + "px";
      bar.setAttr("data-block-id", block.id);
      bar.setAttr("role", "button");
      bar.setAttr("tabindex", "0");
      bar.setAttr(
        "aria-label",
        t("study-workspace-view_0936", { title: block.title, start: block.start, end: block.end })
      );
      bar.createDiv({ cls: "qt-time-block-bar-time", text: block.start + "–" + block.end });
      bar.createDiv({ cls: "qt-time-block-bar-title", text: block.title });
      const resize = bar.createDiv({
        cls: "qt-time-block-bar-resize",
        attr: { role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": t("study-workspace-view_0687", { title: block.title }) },
      });
      painted.push({ id: block.id, bar });
      // The pointer gesture and the keyboard both end in updateTimeBlock, which
      // is the call a drag has always made, so a key move stores what a drag
      // stores and Undo behaves the same.
      const commitTimeline = async (range, message) => {
        if (!range) return;
        const updated = await this.plugin.updateTimeBlock(block.id, range);
        if (!updated) {
          this.timelineMessage = t("study-workspace-view_0958");
          this.focusTimelineBlock = block.id;
          this.render();
          return;
        }
        this.timelineMessage = message;
        this.focusTimelineBlock = block.id;
        this.render();
      };
      const openEditor = () => {
        this.timeBlockEditId = block.id;
        this.timelineMessage = t("study-workspace-view_0969", { title: block.title });
        this.focusTimelineBlock = block.id;
        this.render();
      };
      bar.addEventListener("keydown", async (event) => {
        if (!event || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = event.key;
        if (key === "Enter" || key === " ") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          openEditor();
          return;
        }
        if (key === "ContextMenu" || (key === "F10" && event.shiftKey)) {
          if (typeof event.preventDefault === "function") event.preventDefault();
          openEditor();
          return;
        }
        if (key !== "ArrowUp" && key !== "ArrowDown") return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        const delta = key === "ArrowUp" ? -15 : 15;
        const source = { start: block.start, end: block.end };
        const range = event.shiftKey ? timeBlocks.resizeBlockTimes(source, "end", delta) : timeBlocks.shiftBlockTimes(source, delta);
        if (!range) return;
        await commitTimeline(range, t("study-workspace-view_0970", { title: block.title, start: range.start, end: range.end }));
      });
      resize.addEventListener("keydown", async (event) => {
        if (!event || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = event.key;
        if (key !== "ArrowUp" && key !== "ArrowDown") return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        const range = timeBlocks.resizeBlockTimes({ start: block.start, end: block.end }, "end", key === "ArrowUp" ? -15 : 15);
        if (!range) return;
        await commitTimeline(range, t("study-workspace-view_0971", { title: block.title, end: range.end }));
      });
      bar.addEventListener("pointerdown", (event) => {
        if (event.target === resize) return;
        this.beginTimeBlockCanvasDrag(event, canvas, bar, block, "move", pxPerMinute, dayStart);
      });
      resize.addEventListener("pointerdown", (event) => {
        this.beginTimeBlockCanvasDrag(event, canvas, bar, block, "resize", pxPerMinute, dayStart);
      });
    }
    if (this.focusTimelineBlock) {
      const match = painted.find((entry) => entry.id === this.focusTimelineBlock);
      if (match && typeof match.bar.focus === "function") match.bar.focus();
      this.focusTimelineBlock = "";
    }
    canvas.addEventListener("pointerdown", (event) => {
      if (event.target !== canvas) return;
      this.beginTimeBlockCanvasDrag(event, canvas, null, null, "create", pxPerMinute, dayStart, data);
    });
  }

  /** Shared create/move/resize gesture, snapped to 15 minutes and safe on touch. */
  beginTimeBlockCanvasDrag(event, canvas, bar, block, mode, pxPerMinute, dayStart, data) {
    if (!event || (event.button !== undefined && event.button !== 0)) return;
    if (event.preventDefault) event.preventDefault();
    if (typeof window === "undefined" || typeof canvas.getBoundingClientRect !== "function") return;
    const rect = canvas.getBoundingClientRect();
    if (!rect) return;
    const originY = Number(event.clientY) || 0;
    const sourceStart = block ? timeBlocks.minutesOf(block.start) : dayStart + Math.max(0, Math.round((originY - Number(rect.top || 0)) / pxPerMinute));
    const sourceEnd = block ? timeBlocks.minutesOf(block.end) : sourceStart + 60;
    let ghost = bar;
    if (!ghost) {
      ghost = canvas.createDiv({ cls: "qt-time-block-bar is-draft" });
      ghost.style.top = Math.round((sourceStart - dayStart) * pxPerMinute) + "px";
      ghost.style.height = Math.round(60 * pxPerMinute) + "px";
      ghost.createDiv({ cls: "qt-time-block-bar-title", text: (data && data.dropBlockTitle) || t("study-workspace-view_0688") });
    }
    let range = { start: timeBlocks.timeFromMinutes(sourceStart), end: timeBlocks.timeFromMinutes(sourceEnd) };
    let moved = false;
    const paint = (next) => {
      const start = timeBlocks.minutesOf(next.start);
      const end = timeBlocks.minutesOf(next.end);
      ghost.style.top = Math.round((start - dayStart) * pxPerMinute) + "px";
      ghost.style.height = Math.max(18, Math.round((end - start) * pxPerMinute)) + "px";
    };
    const onMove = (moveEvent) => {
      const delta = timeBlocks.snapMinutes((Number(moveEvent.clientY) - originY) / pxPerMinute, 15);
      const source = { start: timeBlocks.timeFromMinutes(sourceStart), end: timeBlocks.timeFromMinutes(sourceEnd) };
      if (mode === "resize") range = timeBlocks.resizeBlockTimes(source, "end", delta);
      else if (mode === "move") range = timeBlocks.shiftBlockTimes(source, delta);
      else range = timeBlocks.timeRangeFromDrag(sourceStart, sourceStart + delta);
      moved = moved || Math.abs(delta) >= 15;
      if (range) paint(range);
    };
    const onUp = async () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (!range || !moved) {
        if (!block && ghost && typeof ghost.remove === "function") ghost.remove();
        return;
      }
      if (block) await this.plugin.updateTimeBlock(block.id, range);
      else await this.plugin.addTimeBlock({ date: this.timeBlockDate, start: range.start, end: range.end, title: (data && data.dropBlockTitle) || "New block" });
      this.render();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  renderTimeBlockDay(root, data) {
    const dayControls = root.createDiv({ cls: "qt-study-card" });
    const head = dayControls.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: t("study-workspace-view_0202") });
    this.timeBlockDateControls(head);
    dayControls.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0203") });
    this.renderTimeBlockCalendar(root, data, this.timeBlockDate, this.timeBlockCalendar());
    this.renderTimeBlockCanvas(root, data);
    const write = dayControls.createDiv({ cls: "qt-row qt-study-actions" });
    write.createEl("button", { text: t("study-workspace-view_0204") }).addEventListener("click", async () => {
      try {
        const path = await this.plugin.writeTimeBlockDay(this.timeBlockDate);
        this.saveMessage(t("study-workspace-view_0689", { path }));
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0951")));
      }
      this.render();
    });
    write.createEl("button", { text: t("study-workspace-view_0205") }).addEventListener("click", async () => {
      this.timeBlockDailyPreview = await this.plugin.previewTimeBlockDayNote(this.timeBlockDate);
      this.saveMessage(this.timeBlockDailyPreview.ok ? t("study-workspace-view_0690") : this.timeBlockDailyPreview.message);
      this.render();
    });
    if (this.timeBlockDailyPreview && this.timeBlockDailyPreview.date === this.timeBlockDate) this.renderTimeBlockDailyNote(root);
    write.createEl("button", { text: t("study-workspace-view_0206") }).addEventListener("click", () => {
      this.plugin.openTimeBlocksTour();
      this.saveMessage(t("study-workspace-view_0691"));
    });
    const projectOptions = this.timeBlockProjectOptions(data);
    const add = root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" });
    add.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0207") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-workspace-view_0692"), "text", t("study-workspace-view_0693"));
    const start = this.renderField(form, t("study-workspace-view_0694"), "time", "", data.dayStart);
    const end = this.renderField(form, t("study-workspace-view_0695"), "time", "", "10:30");
    const type = this.renderSelect(form, t("study-workspace-view_0696"), timeBlocks.TIME_BLOCK_TYPES.map((value) => ({ value, label: t(TIME_BLOCK_TYPE_LABELS[value]) })) /* i18n-allow-dynamic: value is always one of the TIME_BLOCK_TYPES ids above */,  "study");
    const project = this.renderSelect(form, t("study-workspace-view_0703"), projectOptions, "");
    const course = this.renderField(form, t("study-workspace-view_0704"), "text", t("study-workspace-view_0417"));
    const tags = this.renderField(form, t("study-workspace-view_0550"), "text", t("study-workspace-view_0705"));
    const notes = this.renderTextarea(form, t("study-workspace-view_0706"), t("study-workspace-view_0707"), "", 2);
    const actions = add.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0208"), cls: "mod-cta" }).addEventListener("click", async () => {
      const block = await this.plugin.addTimeBlock({
        date: this.timeBlockDate,
        start: start.value,
        end: end.value,
        title: title.value,
        type: type.value,
        projectId: project.value,
        course: course.value,
        tags: tags.value,
        notes: notes.value,
      });
      if (!block) {
        this.saveMessage(t("study-workspace-view_0708"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0709"));
      this.render();
    });
    let blocks = timeBlocks.blocksForDate(data.blocks, this.timeBlockDate);
    const filterRow = root.createDiv({ cls: "qt-row qt-time-block-tag-filter" });
    const filter = filterRow.createEl("input", { cls: "qt-input", type: "text", attr: { placeholder: t("study-workspace-view_0209"), "aria-label": t("study-workspace-view_0210") } });
    filter.value = this.timeBlockTagFilter || "";
    filter.addEventListener("change", () => {
      this.timeBlockTagFilter = str(filter.value).trim();
      this.render();
    });
    if (this.timeBlockTagFilter) blocks = timeBlocks.blocksForTag(blocks, this.timeBlockTagFilter);
    if (!blocks.length) {
      this.renderTabsEmpty(root, this.timeBlockTagFilter
        ? t("study-workspace-view_0959", { tag: timeBlocks.normalizeTag(this.timeBlockTagFilter) })
        : t("study-workspace-view_0960"));
      return;
    }
    const list = root.createDiv({ cls: "qt-study-list qt-time-blocks-day-list" });
    for (const block of blocks) this.renderTimeBlockCard(list, block, data);
  }

  renderTimeBlockDailyNote(root) {
    const preview = this.timeBlockDailyPreview;
    const card = root.createDiv({ cls: "qt-study-card qt-time-blocks-daily" });
    card.createEl("h3", { text: t("study-workspace-view_0211") });
    if (!preview.ok) {
      card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0710", { message: preview.message }) });
      return;
    }
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0711", { path: preview.path }) });
    card.createDiv({
      cls: "qt-study-row-meta",
      text: tp("study-workspace-view_0712", preview.rows.length, { new: preview.newRows.length, dups: preview.duplicates }),
    });
    if (!preview.rows.length) {
      card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0212") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of preview.rows) {
      const item = list.createDiv({ cls: "qt-study-row qt-time-block-daily-row" + (row.duplicate ? " is-duplicate" : "") });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.start + " – " + row.end + " · " + row.title });
      if (row.duplicate) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0213") });
    }
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: preview.newRows.length ? tp("study-workspace-view_0713", preview.newRows.length) : t("study-workspace-view_0714"), cls: "mod-cta" }).addEventListener("click", async () => {
      if (!preview.newRows.length) return;
      const result = await this.plugin.importTimeBlockDayNote(preview.date);
      this.timeBlockDailyPreview = null;
      this.saveMessage(result.added ? tp("study-workspace-view_0715", result.added, { path: result.path }) : t("study-workspace-view_0716"));
      this.render();
    });
    actions.createEl("button", { text: t("study-workspace-view_0214") }).addEventListener("click", () => {
      this.app.workspace.openLinkText(preview.path, "", false);
    });
  }

  renderTimeBlockCard(list, block, data) {
    const card = list.createDiv({ cls: "qt-time-block qt-study-card" });
    if (block.type) card.addClass("is-" + block.type);
    const color = timeBlocks.subjectColorFor(block, data.subjectColors, data.projects);
    if (color) {
      card.setAttr("data-block-color", color);
      if (card.style) card.style.borderLeftColor = color;
    }
    const head = card.createDiv({ cls: "qt-workspace-head" });
    const main = head.createDiv({ cls: "qt-time-block-main" });
    main.createDiv({ cls: "qt-time-block-time", text: block.untimed ? tp("study-workspace-view_0717", block.tasks.length) : block.start + " – " + block.end + " · " + timeBlocks.durationLabel(timeBlocks.durationMinutes(block)) });
    main.createDiv({ cls: "qt-time-block-title", text: block.title });
    const meta = [block.type, this.timeBlockProjectName(data, block.projectId), block.course].filter(Boolean).join(" · ");
    if (meta) main.createDiv({ cls: "qt-study-row-meta", text: meta });
    if (block.tags.length) {
      const tags = main.createDiv({ cls: "qt-time-block-tags" });
      for (const tag of block.tags) tags.createSpan({ cls: "qt-time-block-tag", text: "#" + tag });
    }
    const actions = head.createDiv({ cls: "qt-row qt-study-row-actions" });
    if (block.type === "review" || block.type === "practice") {
      actions.createEl("button", { text: block.type === "review" ? t("study-workspace-view_0718") : t("study-workspace-view_0719"), cls: "mod-cta" }).addEventListener("click", () => {
        if (block.type === "review" && typeof this.plugin.openStudySkin === "function") this.plugin.openStudySkin();
        else if (block.type === "practice" && typeof this.plugin.activateQuickPractice === "function") this.plugin.activateQuickPractice();
      });
    }
    const blockEditing = this.timeBlockEditId === block.id;
    actions
      .createEl("button", {
        text: blockEditing ? t("study-workspace-view_0720") : t("study-workspace-view_0721"),
        attr: { "aria-label": t("study-workspace-view_0722", { title: block.title }), "aria-expanded": String(blockEditing) },
      })
      .addEventListener("click", () => {
        this.timeBlockEditId = blockEditing ? "" : block.id;
        this.render();
      });
    actions
      .createEl("button", { text: t("study-workspace-view_0215"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0723", { title: block.title }) } })
      .addEventListener("click", async () => {
        await this.plugin.deleteWithUndo({
          label: block.title,
          remove: () => this.plugin.removeTimeBlock(block.id),
          onChange: () => {
            this.saveMessage(t("study-workspace-view_0724"));
            this.render();
          },
        });
      });

    if (this.timeBlockEditId === block.id) {
      const form = card.createDiv({ cls: "qt-study-form qt-time-block-edit" });
      const date = this.renderField(form, t("study-workspace-view_0524"), "date", "", block.date);
      const title = this.renderField(form, t("study-workspace-view_0692"), "text", "", block.title);
      const start = this.renderField(form, t("study-workspace-view_0694"), "time", "", block.start);
      const end = this.renderField(form, t("study-workspace-view_0695"), "time", "", block.end);
      const type = this.renderSelect(form, t("study-workspace-view_0696"), timeBlocks.TIME_BLOCK_TYPES.map((value) => ({ value, label: t(TIME_BLOCK_TYPE_LABELS[value]) })) /* i18n-allow-dynamic: value is always one of the TIME_BLOCK_TYPES ids above */,  block.type);
      const project = this.renderSelect(form, t("study-workspace-view_0703"), this.timeBlockProjectOptions(data), block.projectId);
      const course = this.renderField(form, t("study-workspace-view_0704"), "text", "", block.course);
      const tags = this.renderField(form, t("study-workspace-view_0550"), "text", "", block.tags.join(", "));
      const notes = this.renderTextarea(form, t("study-workspace-view_0706"), "", block.notes, 2);
      form.createEl("button", { text: t("study-workspace-view_0216"), cls: "mod-cta" }).addEventListener("click", async () => {
        const updated = await this.plugin.updateTimeBlock(block.id, {
          title: title.value,
          start: start.value,
          end: end.value,
          type: type.value,
          projectId: project.value,
          course: course.value,
          tags: tags.value,
          notes: notes.value,
        });
        if (!updated) {
          this.saveMessage(t("study-workspace-view_0725"));
          this.render();
          return;
        }
        // A typed day is the Week drop's own move, so it stores the same block
        // and offers the same Undo.
        const moved = date.value && date.value !== block.date ? await this.plugin.moveTimeBlockToDate(block.id, date.value) : null;
        this.timeBlockEditId = "";
        this.saveMessage(moved ? t("study-workspace-view_0726", { date: date.value }) : t("study-workspace-view_0727"));
        this.render();
      });
    } else if (block.notes) {
      card.createDiv({ cls: "qt-time-block-notes", text: block.notes });
    }

    const tasks = card.createDiv({ cls: "qt-time-block-tasks" });
    for (const task of block.tasks) {
      const row = tasks.createDiv({ cls: "qt-time-block-task" });
      row.setAttr("draggable", "true");
      row.addEventListener("dragstart", (event) => {
        if (event.dataTransfer) event.dataTransfer.setData("text/plain", JSON.stringify({ blockId: block.id, taskId: task.id }));
      });
      const check = row.createEl("button", {
        cls: "qt-time-block-status is-" + task.status,
        text: "[" + timeBlocks.statusChar(task.status) + "]",
        attr: { "aria-label": t("study-workspace-view_0728", { title: task.title, status: task.status }) },
      });
      let held = false;
      let holdTimer = null;
      check.addEventListener("pointerdown", () => {
        held = false;
        holdTimer = setTimeout(async () => {
          holdTimer = null;
          held = true;
          await this.plugin.cancelTimeBlockTask(block.id, task.id);
          this.render();
        }, 550);
      });
      const releaseHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };
      check.addEventListener("pointerup", releaseHold);
      check.addEventListener("pointerleave", releaseHold);
      check.addEventListener("click", async () => {
        if (held) {
          held = false;
          return;
        }
        await this.plugin.cycleTimeBlockTask(block.id, task.id);
        this.render();
      });
      check.addEventListener("contextmenu", async (event) => {
        if (event.preventDefault) event.preventDefault();
        await this.plugin.cancelTimeBlockTask(block.id, task.id);
        this.render();
      });
      // The 550 ms hold and the right-click both cancel the task; the context
      // menu key and Shift+F10 do the same from the keyboard.
      check.addEventListener("keydown", async (event) => {
        if (!event) return;
        const key = event.key;
        if (key !== "ContextMenu" && !(key === "F10" && event.shiftKey)) return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        await this.plugin.cancelTimeBlockTask(block.id, task.id);
        this.timelineMessage = t("study-workspace-view_0961", { title: task.title });
        this.render();
      });
      const label = row.createDiv({ cls: "qt-time-block-task-title" + (task.done ? " is-done" : ""), text: task.title });
      if (task.status === "half") label.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0217") });
      else if (task.status === "cancelled") label.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0218") });
      if (task.studyTaskId) label.createSpan({ cls: "qt-study-row-meta", text: t("study-workspace-view_0219") });
      const taskEditKey = block.id + ":" + task.id;
      const taskEditing = this.timeBlockTaskEditId === taskEditKey;
      row
        .createEl("button", {
          text: taskEditing ? t("study-workspace-view_0720") : t("study-workspace-view_0721"),
          cls: "qt-link",
          attr: { "aria-label": t("study-workspace-view_0790", { title: task.title }), "aria-expanded": String(taskEditing) },
        })
        .addEventListener("click", () => {
          this.timeBlockTaskEditId = taskEditing ? "" : taskEditKey;
          this.render();
        });
      row
        .createEl("button", { text: t("study-workspace-view_0220"), cls: "qt-link qt-danger", attr: { "aria-label": t("study-workspace-view_0791", { title: task.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: task.title, remove: () => this.plugin.removeTimeBlockTask(block.id, task.id), onChange: () => this.render() });
        });
      if (taskEditing) {
        // Typing the day must do exactly what dragging the row to a week column
        // does; the shared plugin move owns the state and the Undo.
        const form = tasks.createDiv({ cls: "qt-study-form qt-time-block-task-edit" });
        const taskTitle = this.renderField(form, t("study-workspace-view_0547"), "text", "", task.title);
        const taskDate = this.renderField(form, t("study-workspace-view_0789"), "date", "", block.date);
        form.createEl("button", { text: t("study-workspace-view_0221"), cls: "mod-cta" }).addEventListener("click", async () => {
          const nextTitle = str(taskTitle.value).trim();
          if (!nextTitle) {
            this.saveMessage(t("study-workspace-view_0729"));
            this.render();
            return;
          }
          if (nextTitle !== task.title) {
            await this.plugin.updateTimeBlock(block.id, { tasks: block.tasks.map((entry) => (entry.id === task.id ? { ...entry, title: nextTitle } : entry)) });
          }
          const moved = taskDate.value && taskDate.value !== block.date ? await this.plugin.moveTimeBlockTaskToDate(block.id, task.id, taskDate.value) : null;
          this.timeBlockTaskEditId = "";
          this.saveMessage(moved ? t("study-workspace-view_0730", { day: taskDate.value }) : t("study-workspace-view_0731"));
          this.render();
        });
      }
    }
    const addTask = card.createDiv({ cls: "qt-row qt-time-block-task-add" });
    const input = addTask.createEl("input", { cls: "qt-input", type: "text", attr: { placeholder: t("study-workspace-view_0222"), "aria-label": t("study-workspace-view_0223") } });
    const addBlockTask = async () => {
      if (!str(input.value).trim()) {
        this.saveMessage(t("study-workspace-view_0729"));
        this.render();
        return;
      }
      await this.plugin.addTimeBlockTask(block.id, { title: input.value });
      // Keep the cursor in the box so the next task needs no mouse, like Deadline.
      this.focusBlockTaskAfterRender = block.id;
      this.render();
    };
    addTask.createEl("button", { text: t("study-workspace-view_0224") }).addEventListener("click", addBlockTask);
    input.addEventListener("keydown", (event) => {
      if (!event || event.key !== "Enter") return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      addBlockTask();
    });
    if (this.focusBlockTaskAfterRender === block.id) {
      this.focusBlockTaskAfterRender = "";
      if (typeof input.focus === "function") input.focus();
    }
  }

  renderTimeBlockWeek(root, data) {
    const week = timeBlocks.weekSummary(data.blocks, this.timeBlockDate, data.weekStartsOn);
    const calendar = this.timeBlockCalendar();
    const calWeek = calendar.enabled && data.showCalendar !== false
      ? timeBlocks.calendarWeekSummary(calendar.events, this.timeBlockDate, data.weekStartsOn, data.blocks)
      : null;
    const card = root.createDiv({ cls: "qt-study-card" });
    const head = card.createDiv({ cls: "qt-workspace-head" });
    head.createEl("h3", { text: t("study-workspace-view_0225") });
    this.timeBlockDateControls(head);
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0892", { blocks: week.blocks, busy: timeBlocks.durationLabel(week.minutes), open: week.open }) });
    const grid = card.createDiv({ cls: "qt-time-blocks-week" });
    for (const day of week.days) {
      const calDay = calWeek ? calWeek.days.find((entry) => entry.date === day.date) : null;
      const conflictBlockIds = new Set(calDay ? calDay.rows.flatMap((event) => event.overlaps.map((block) => block.id)) : []);
      const column = grid.createDiv({ cls: "qt-time-blocks-week-day" + (day.date === this.timeBlockDate ? " is-selected" : "") });
      column.addEventListener("dragover", (event) => {
        if (event.preventDefault) event.preventDefault();
      });
      column.addEventListener("drop", async (event) => {
        if (event.preventDefault) event.preventDefault();
        if (!event.dataTransfer) return;
        let payload = null;
        try {
          payload = JSON.parse(event.dataTransfer.getData("text/plain") || "{}");
        } catch (e) {
          payload = null;
        }
        if (!payload) return;
        // The shared moves, so a dropped block or task and a typed date store
        // the same thing and both offer Undo.
        if (payload.taskId) await this.plugin.moveTimeBlockTaskToDate(payload.blockId, payload.taskId, day.date);
        else if (payload.blockId) await this.plugin.moveTimeBlockToDate(payload.blockId, day.date);
        this.render();
      });

      const title = column.createDiv({ cls: "qt-time-blocks-week-title" });
      title.createSpan({ text: t("study-workspace-view_0947", { day: weekdayName(timeBlocks.weekdayOf(day.date)), date: day.date.slice(5) }) });
      title.createSpan({ cls: "qt-study-row-meta", text: timeBlocks.durationLabel(day.minutes) });
      if (calDay && calDay.events) {
        column.createDiv({ cls: "qt-time-blocks-week-calendar", text: t("study-workspace-view_0740", { events: calDay.events, busy: timeBlocks.durationLabel(calDay.busyMinutes) }) });
        for (const event of calDay.rows) {
          column.createDiv({
            cls: "qt-time-blocks-week-event" + (event.overlaps.length ? " is-conflict" : ""),
            text: event.allDay ? t("study-workspace-view_0741", { title: event.title }) : t("study-workspace-view_0742", { start: event.start, title: event.title }),
          });
        }
      }
      const blocks = timeBlocks.blocksForDate(data.blocks, day.date);
      if (!blocks.length) column.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0226") });
      for (const block of blocks) {
        const row = column.createDiv({ cls: "qt-time-blocks-week-block" + (conflictBlockIds.has(block.id) ? " is-conflict" : "") });
        const color = timeBlocks.subjectColorFor(block, data.subjectColors, data.projects);
        if (color) {
          row.setAttr("data-block-color", color);
          if (row.style) row.style.borderLeftColor = color;
        }
        row.createDiv({ cls: "qt-time-blocks-week-block-time", text: block.untimed ? t("study-workspace-view_0893") : block.start + "–" + block.end });
        row.createDiv({ cls: "qt-time-blocks-week-block-title", text: block.title });
        if (block.projectId) row.createDiv({ cls: "qt-study-row-meta", text: this.timeBlockProjectName(data, block.projectId) });
        row.setAttr("draggable", "true");
        row.addEventListener("dragstart", (event) => {
          if (event.dataTransfer) event.dataTransfer.setData("text/plain", JSON.stringify({ blockId: block.id }));
        });
        makeKeyboardClickable(
          row,
          () => {
            this.timeBlockDate = day.date;
            this.timeBlockView = "day";
            this.render();
          },
          { label: t("study-workspace-view_0972", { title: block.title, date: day.date }) }
        );
      }
      column.createEl("button", { text: t("study-workspace-view_0227"), cls: "qt-link" }).addEventListener("click", () => {
        this.timeBlockDate = day.date;
        this.timeBlockView = "day";
        this.render();
      });
    }
  }

  renderTimeBlockGrid(root, data) {
    const week = timeBlocks.weekSummary(data.blocks, this.timeBlockDate, data.weekStartsOn);
    const dates = week.days.map((day) => day.date);
    const timeline = timeBlocks.projectTimeline(data.blocks, data.projects, 7, dates[6]);
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0228") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0229") });
    if (!timeline.rows.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0879"));
      return;
    }
    const table = card.createDiv({ cls: "qt-time-blocks-grid" });
    const header = table.createDiv({ cls: "qt-time-blocks-grid-row is-header" });
    header.createDiv({ cls: "qt-time-blocks-grid-label", text: t("study-workspace-view_0230") });
    for (const date of dates) header.createDiv({ cls: "qt-time-blocks-grid-cell", text: t("study-workspace-view_0947", { day: weekdayName(timeBlocks.weekdayOf(date)), date: date.slice(5) }) });
    for (const row of timeline.rows) {
      const line = table.createDiv({ cls: "qt-time-blocks-grid-row" });
      const label = line.createDiv({ cls: "qt-time-blocks-grid-label" });
      const dot = label.createSpan({ cls: "qt-workspace-subject-dot" });
      dot.style.background = row.color;
      label.createSpan({ text: row.name });
      for (const date of dates) {
        const minutes = row.byDay[date] || 0;
        const cell = line.createEl("button", { cls: "qt-time-blocks-grid-cell" + (minutes ? " has-work" : ""), text: minutes ? timeBlocks.durationLabel(minutes) : "—" });
        cell.setAttr("aria-label", minutes ? t("study-workspace-view_0937", { name: row.name, date, duration: timeBlocks.durationLabel(minutes) }) : t("study-workspace-view_0938", { name: row.name, date }));
        cell.addEventListener("click", () => {
          this.timeBlockDate = date;
          this.timeBlockView = "day";
          this.render();
        });
      }
    }
  }

  renderTimeBlockBacklog(root, data) {
    const studyTasks = this.settings().studyTasks.tasks;
    const tasks = timeBlocks.unscheduledStudyTasks(studyTasks, data.blocks, this.timeBlockDate);
    const add = root.createDiv({ cls: "qt-study-card" });
    add.createEl("h3", { text: t("study-workspace-view_0231") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0232") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const intention = this.renderField(form, t("study-workspace-view_0744"), "text", t("study-workspace-view_0745"));
    const project = this.renderSelect(form, t("study-workspace-view_0703"), this.timeBlockProjectOptions(data), "");
    const course = this.renderField(form, t("study-workspace-view_0704"), "text", "");
    const resurface = this.renderField(form, t("study-workspace-view_0746"), "date", "");
    const addActions = add.createDiv({ cls: "qt-row qt-study-actions" });
    addActions.createEl("button", { text: t("study-workspace-view_0233"), cls: "mod-cta" }).addEventListener("click", async () => {
      const item = await this.plugin.addTimeBlockBacklog({ title: intention.value, projectId: project.value, course: course.value, resurface: resurface.value });
      if (!item) {
        this.saveMessage(t("study-workspace-view_0747"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0748"));
      this.render();
    });
    addActions.createEl("button", { text: t("study-workspace-view_0234") }).addEventListener("click", async () => {
      const result = await this.plugin.writeTimeBlockBacklogFile();
      this.saveMessage(
        result.ok
          ? tp("study-workspace-view_0237", result.items, { n: result.items, path: result.path })
          : result.message
      );
      this.render();
    });
    const schedule = root.createDiv({ cls: "qt-study-card" });
    schedule.createEl("h3", { text: t("study-workspace-view_0235") });
    schedule.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0236") });
    const scheduleForm = schedule.createDiv({ cls: "qt-study-form" });
    const date = this.renderField(scheduleForm, t("study-workspace-view_0912"), "date", "", this.timeBlockDate);
    const start = this.renderField(scheduleForm, t("study-workspace-view_0916"), "time", "", data.dayStart);
    const end = this.renderField(scheduleForm, t("study-workspace-view_0917"), "time", "", "10:30");
    const scheduleProject = this.renderSelect(scheduleForm, t("study-workspace-view_0918"), this.timeBlockProjectOptions(data), "");
    const scheduleValues = () => ({ date: date.value, start: start.value, end: end.value, projectId: scheduleProject.value });
    if (!tasks.length && !data.backlog.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0749"));
      return;
    }
    const list = schedule.createDiv({ cls: "qt-study-list" });
    for (const task of tasks) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: task.title });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0236", {
          course: task.course ? t("study-workspace-view_0236-course", { course: task.course }) : "",
          due: task.due ? t("study-workspace-view_0236-due", { due: task.due }) : t("study-workspace-view_0236-nodate"),
          over: task.overdue ? t("study-workspace-view_0236-overdue") : "",
        }),
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-workspace-view_0237"), cls: "mod-cta" }).addEventListener("click", async () => {
        const block = await this.plugin.scheduleStudyTask(task.id, scheduleValues());
        this.saveMessage(block ? t("study-workspace-view_0750", { title: task.title }) : t("study-workspace-view_0751"));
        this.render();
      });
    }
    for (const item of data.backlog) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: item.title });
      main.createDiv({ cls: "qt-study-row-meta", text: (item.projectId ? this.timeBlockProjectName(data, item.projectId) + " · " : "") + (item.resurface ? t("study-workspace-view_0752", { date: item.resurface }) : t("study-workspace-view_0753")) });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-workspace-view_0238"), cls: "mod-cta" }).addEventListener("click", async () => {
        const block = await this.plugin.scheduleTimeBlockBacklog(item.id, scheduleValues());
        this.saveMessage(block ? t("study-workspace-view_0750", { title: item.title }) : t("study-workspace-view_0751"));
        this.render();
      });
      buttons
        .createEl("button", { text: t("study-workspace-view_0239"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0880", { title: item.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: item.title, remove: () => this.plugin.removeTimeBlockBacklog(item.id), onChange: () => this.render() });
        });
    }
  }

  renderTimeBlockRoutines(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0240") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0881", { date: this.timeBlockDate }) });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0241"), cls: "mod-cta" }).addEventListener("click", async () => {
      const created = await this.plugin.applyTimeBlockRoutines(this.timeBlockDate);
      this.saveMessage(created.length ? tp("study-workspace-view_0754", created.length) : t("study-workspace-view_0755"));
      this.render();
    });
    actions.createEl("button", { text: t("study-workspace-view_0242") }).addEventListener("click", async () => {
      const result = await this.plugin.writeTimeBlockRoutinesFile();
      this.saveMessage(
        result.ok
          ? tp("study-workspace-view_0238", result.routines, { n: result.routines, path: result.path })
          : result.message
      );
      this.render();
    });
    const form = card.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-workspace-view_0756"), "text", t("study-workspace-view_0757"));
    const start = this.renderField(form, t("study-workspace-view_0694"), "time", "", data.dayStart);
    const end = this.renderField(form, t("study-workspace-view_0695"), "time", "", "10:30");
    const type = this.renderSelect(form, t("study-workspace-view_0696"), timeBlocks.TIME_BLOCK_TYPES.map((value) => ({ value, label: t(TIME_BLOCK_TYPE_LABELS[value]) })) /* i18n-allow-dynamic: value is always one of the TIME_BLOCK_TYPES ids above */,  "study");
    const project = this.renderSelect(form, t("study-workspace-view_0703"), this.timeBlockProjectOptions(data), "");
    const daysWrap = form.createDiv({ cls: "qt-time-block-days" });
    const boxes = {};
    for (let index = 0; index < 7; index++) {
      const label = daysWrap.createEl("label", { cls: "qt-time-block-day" });
      const box = label.createEl("input", { type: "checkbox", attr: { "aria-label": t("study-workspace-view_0743", { day: weekdayName(index) }) } });
      box.checked = index === timeBlocks.weekdayOf(this.timeBlockDate);
      boxes[index] = box;
      label.createSpan({ text: weekdayName(index) });
    }
    const add = card.createDiv({ cls: "qt-row qt-study-actions" });
    add.createEl("button", { text: t("study-workspace-view_0243") }).addEventListener("click", async () => {
      const days = Object.entries(boxes).filter(([, box]) => box.checked).map(([index]) => Number(index));
      const routine = await this.plugin.addTimeBlockRoutine({ title: title.value, start: start.value, end: end.value, type: type.value, projectId: project.value, days });
      if (!routine) {
        this.saveMessage(t("study-workspace-view_0758"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0759"));
      this.render();
    });
    if (!data.routines.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0760"));
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const routine of data.routines) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: routine.title });
      main.createDiv({ cls: "qt-study-row-meta", text: routine.start + "–" + routine.end + " · " + routine.days.map((day) => weekdayName(day)).join(", ") });
      row.createEl("button", { text: t("study-workspace-view_0244"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0882", { title: routine.title }) } }).addEventListener("click", async () => {
        await this.plugin.deleteWithUndo({ label: routine.title, remove: () => this.plugin.removeTimeBlockRoutine(routine.id), onChange: () => this.render() });
      });
    }
  }

  renderTimeBlockProjects(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0245") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0246") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const name = this.renderField(form, t("study-workspace-view_0761"), "text", t("study-workspace-view_0417"));
    const kind = this.renderSelect(form, t("study-workspace-view_0762"), [{ value: "project", label: t("study-workspace-view_0247") }, { value: "domain", label: t("study-workspace-view_0248") }], "project");
    const color = this.renderField(form, t("study-workspace-view_0763"), "text", "#6f8ff5");
    const course = this.renderField(form, t("study-workspace-view_0704"), "text", t("study-workspace-view_0417"));
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0249"), cls: "mod-cta" }).addEventListener("click", async () => {
      const project = await this.plugin.addTimeBlockProject({ name: name.value, kind: kind.value, color: color.value, course: course.value });
      if (!project) {
        this.saveMessage(t("study-workspace-view_0764"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0765"));
      this.render();
    });
    if (!data.projects.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0766"));
      return;
    }
    const totals = {};
    for (const block of data.blocks) totals[block.projectId || ""] = (totals[block.projectId || ""] || 0) + timeBlocks.durationMinutes(block);
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const project of data.projects) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      const heading = main.createDiv({ cls: "qt-study-row-title" });
      const dot = heading.createSpan({ cls: "qt-workspace-subject-dot" });
      dot.style.background = project.color;
      heading.createSpan({ text: project.name });
      const record = timeBlocks.effectiveProjectRecord(project.statusHistory, this.timeBlockDate);
      main.createDiv({ cls: "qt-study-row-meta", text: [project.kind, project.course].filter(Boolean).join(" · ") + " · " + t("study-workspace-view_0732", { busy: timeBlocks.durationLabel(totals[project.id] || 0) }) + " · " + record.status + (record.intensity !== undefined && record.status === "active" ? t("study-workspace-view_0733", { intensity: record.intensity }) : "") });
      const history = row.createDiv({ cls: "qt-row qt-time-block-project-status" });
      const state = history.createEl("select", { cls: "dropdown", attr: { "aria-label": t("study-workspace-view_0734", { name: project.name }) } });
      for (const status of timeBlocks.PROJECT_STATUSES) {
        const option = state.createEl("option", { text: t(PROJECT_STATUS_LABELS[status]) }); // i18n-allow-dynamic: status is always one of the PROJECT_STATUSES ids above
        option.value = status;
        if (status === record.status) option.selected = true;
      }
      const intensity = history.createEl("input", { cls: "qt-input", type: "number", attr: { min: "0", max: "5", step: "1", placeholder: t("study-workspace-view_0250"), "aria-label": t("study-workspace-view_0894", { name: project.name }) } });
      if (record.intensity !== undefined) intensity.value = String(record.intensity);
      history.createEl("button", { text: t("study-workspace-view_0251") }).addEventListener("click", async () => {
        await this.plugin.setTimeBlockProjectStatus(project.id, state.value, intensity.value === "" ? undefined : intensity.value, "", this.timeBlockDate);
        this.saveMessage(t("study-workspace-view_0738", { state: state.value, project: project.name, date: this.timeBlockDate }));
        this.render();
      });
      row.createEl("button", { text: t("study-workspace-view_0252"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0883", { name: project.name }) } }).addEventListener("click", async () => {
        await this.plugin.deleteWithUndo({ label: project.name, remove: () => this.plugin.removeTimeBlockProject(project.id), onChange: () => this.render() });
      });
    }
  }

  renderTimeBlockTimeline(root, data) {
    const timeline = timeBlocks.projectTimeline(data.blocks, data.projects, 14, this.timeBlockDate);
    const totals = timeBlocks.normalizeTimeline(data.blocks);
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0253") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0254") });
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0739", { blocks: totals.blocks, busy: timeBlocks.durationLabel(totals.totalMinutes), tasks: totals.tasks }) });
    const intensity = timeBlocks.intensityByDay(data.blocks, timeline.dates);
    const strip = card.createDiv({ cls: "qt-time-blocks-intensity", attr: { "aria-label": t("study-workspace-view_0255") } });
    for (const entry of intensity) {
      const bar = strip.createDiv({ cls: "qt-time-blocks-intensity-bar level-" + entry.level });
      bar.style.height = Math.max(6, Math.round((entry.level / 5) * 100)) + "%";
      bar.setAttr("title", t("study-workspace-view_0939", { date: entry.date, duration: timeBlocks.durationLabel(entry.minutes) }));
    }
    if (!timeline.rows.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0767"));
      return;
    }
    const max = Math.max(1, ...timeline.rows.map((row) => row.minutes));
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of timeline.rows) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      const heading = main.createDiv({ cls: "qt-study-row-title" });
      const dot = heading.createSpan({ cls: "qt-workspace-subject-dot" });
      dot.style.background = row.color;
      heading.createSpan({ text: row.name });
      const bar = main.createDiv({ cls: "qt-study-bar" });
      bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = Math.round((row.minutes / max) * 100) + "%";
      main.createDiv({ cls: "qt-study-row-meta", text: row.kind + " · " + t("study-workspace-view_0732", { busy: timeBlocks.durationLabel(row.minutes) }) + (row.status ? " · " + row.status : "") + (row.intensity !== null && row.intensity !== undefined ? t("study-workspace-view_0733", { intensity: row.intensity }) : "") });
    }
  }

  /* ---- PDF annotation index (read-only) -------------------------------- */

  renderPdfAnnotations(root) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0256") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0257") });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0258"), cls: "mod-cta" }).addEventListener("click", async () => {
      try {
        this.pdfAnnotationData = await this.plugin.getPdfAnnotationIndex();
        this.pdfAnnotationRevision = this.plugin.pdfAnnotationRevision || 0;
        this.saveMessage(t("study-workspace-view_0768", { a: this.pdfAnnotationData.stats.annotations, f: this.pdfAnnotationData.stats.files }));
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0769")));
      }
      this.render();
    });
    actions.createEl("button", { text: t("study-workspace-view_0259") }).addEventListener("click", () => {
      const active = this.app.workspace.getActiveFile();
      const rows = this.pdfAnnotationData ? this.pdfAnnotationData.rows : [];
      const pdfPath = active && /\.pdf$/i.test(active.path) ? active.path : rows[0] ? rows[0].pdfPath : "";
      if (!pdfPath) {
        this.saveMessage(t("study-workspace-view_0770"));
        this.render();
        return;
      }
      this.plugin.openPdfInk(pdfPath);
    });
    actions.createEl("button", { text: t("study-workspace-view_0260") }).addEventListener("click", async () => {
      const rows = this.pdfAnnotationData ? this.pdfAnnotationData.rows : [];
      try {
        const path = await this.plugin.writePdfAnnotationDigest(rows, "PDF annotations");
        this.saveMessage(path ? t("study-workspace-view_0771", { path }) : t("study-workspace-view_0772"));
      } catch (e) {
        this.saveMessage(String((e && e.message) || t("study-workspace-view_0952")));
      }
      this.render();
    });
    if (this.pdfAnnotationData && this.pdfAnnotationRevision !== (this.plugin.pdfAnnotationRevision || 0)) {
      this.pdfAnnotationRevision = this.plugin.pdfAnnotationRevision || 0;
      this.plugin.getPdfAnnotationIndex().then((next) => {
        this.pdfAnnotationData = next;
        this.render();
      }).catch(() => {});
    }
    const data = this.pdfAnnotationData;
    if (!data) {
      this.renderTabsEmpty(root, t("study-workspace-view_0773"));
      return;
    }
    const stats = data.stats;
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0774", { a: stats.annotations, p: stats.pdfs, f: stats.files, pg: stats.pages }) });
    const typeText = Object.entries(stats.byType).map(([type, count]) => `${type} ${count}`).join(" · ");
    if (typeText) card.createDiv({ cls: "qt-study-row-meta", text: typeText });
    for (const issue of data.issues.slice(0, 5)) card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0261", { issue }) });
    if (!data.rows.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0775"));
      return;
    }
    const filters = card.createDiv({ cls: "qt-study-form" });
    const search = filters.createEl("input", { cls: "qt-input", type: "search", placeholder: t("study-workspace-view_0262"), attr: { "aria-label": t("study-workspace-view_0263") } });
    search.value = this.pdfAnnotationFilter || "";
    search.addEventListener("input", () => {
      this.pdfAnnotationFilter = search.value;
      this.render();
    });
    const typeOptions = [{ value: "", label: t("study-workspace-view_0264") }];
    for (const type of Object.keys(stats.byType).sort()) typeOptions.push({ value: type, label: type });
    const typeSelect = this.renderSelect(filters, t("study-workspace-view_0919"), typeOptions, this.pdfAnnotationType || "");
    typeSelect.addEventListener("change", () => {
      this.pdfAnnotationType = typeSelect.value;
      this.render();
    });
    const shown = pdfAnnotations.filterAnnotations(data.rows, { query: this.pdfAnnotationFilter, type: this.pdfAnnotationType });
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0776", { shown: shown.length, total: data.rows.length }) });
    if (!shown.length) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-workspace-view_0265") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of shown) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: t("study-workspace-view_0884", { path: row.pdfPath, page: row.page }) });
      main.createDiv({ cls: "qt-study-row-meta", text: `${row.type} · ${row.color}: ${row.summary}` });
      if (row.note) main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0778", { note: row.note.slice(0, 160) }) });
      if (Array.isArray(row.tags) && row.tags.length) {
        const tags = main.createDiv({ cls: "qt-row qt-pdf-tags" });
        for (const tag of row.tags) tags.createSpan({ cls: "qt-pdf-tag", text: t("study-workspace-view_0266", { tag }) });
      }
      const buttons = item.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-workspace-view_0267") }).addEventListener("click", () => this.app.workspace.openLinkText(row.pdfPath, "", false));
      buttons.createEl("button", { text: t("study-workspace-view_0268") }).addEventListener("click", () => this.app.workspace.openLinkText(row.sidecarPath, "", false));
      const annotationHref = pdfAnnotations.annotationLink(row.pdfPath, row.page, row.id);
      if (annotationHref) {
        buttons.createEl("button", { text: t("study-workspace-view_0269") }).addEventListener("click", async () => {
          try {
            if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("Clipboard unavailable");
            await navigator.clipboard.writeText(annotationHref);
            this.saveMessage(t("study-workspace-view_0779", { target: annotationHref }));
          } catch (e) {
            this.saveMessage(t("study-workspace-view_0780", { target: annotationHref }));
          }
          this.render();
        });
      }
      const pageLink = pdfAnnotationIndex.pdfPageLink(row.pdfPath, row.page);
      if (pageLink) {
        const subpath = pdfAnnotationIndex.pdfPageSubpath(row.pdfPath, row.page);
        buttons.createEl("button", { text: t("study-workspace-view_0777", { page: row.page }) }).addEventListener("click", () => this.app.workspace.openLinkText(subpath, "", false));
        buttons.createEl("button", { text: t("study-workspace-view_0270") }).addEventListener("click", async () => {
          try {
            if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("Clipboard unavailable");
            await navigator.clipboard.writeText(pageLink);
            this.saveMessage(t("study-workspace-view_0779", { target: pageLink }));
          } catch (e) {
            this.saveMessage(t("study-workspace-view_0780", { target: pageLink }));
          }
          this.render();
        });
      }
    }
  }

  /* ---- Citations (local BibTeX library) ------------------------------- */

  renderCitations(root) {
    const data = this.settings().citations;
    const stats = citations.citationStats(data.entries);
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0271") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0272") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const path = this.renderField(form, t("study-workspace-view_0781"), "text", t("study-workspace-view_0980"));
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0273"), cls: "mod-cta" }).addEventListener("click", async () => {
      const result = await this.plugin.importCitationFile(path.value);
      this.saveMessage(result.ok ? t("study-workspace-view_0782", { a: result.added, s: result.skipped }) : result.message);
      this.render();
    });
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0783", { total: stats.total, doi: stats.withDoi, folder: data.folder }) });
    if (!data.entries.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0784"));
      return;
    }
    const filter = this.renderField(card, t("study-workspace-view_0920"), "text", t("study-workspace-view_0921"), this.citationFilter);
    filter.addEventListener("input", () => {
      this.citationFilter = filter.value;
      this.render();
    });
    const needle = str(this.citationFilter).trim().toLowerCase();
    const rows = data.entries.filter((entry) => {
      if (!needle) return true;
      return [entry.key, entry.title, entry.authors.join(" "), entry.year, entry.journal, entry.doi].join(" ").toLowerCase().includes(needle);
    });
    if (!rows.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0785"));
      return;
    }
    const list = root.createDiv({ cls: "qt-study-list" });
    for (const entry of rows) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: entry.title });
      main.createDiv({ cls: "qt-study-row-meta", text: citations.citationLabel(entry) + (entry.journal ? " · " + entry.journal : "") + (entry.doi ? " · DOI " + entry.doi : "") });
      main.createDiv({ cls: "qt-study-row-meta", text: entry.key + " · " + entry.type + (entry.url ? " · " + entry.url : "") });
      const buttons = item.createDiv({ cls: "qt-row qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-workspace-view_0274") }).addEventListener("click", async () => {
        const text = citations.citationText(entry);
        try {
          if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("Clipboard unavailable");
          await navigator.clipboard.writeText(text);
          this.saveMessage(t("study-workspace-view_0786"));
        } catch (e) {
          this.saveMessage(t("study-workspace-view_0787"));
        }
        this.render();
      });
      buttons.createEl("button", { text: t("study-workspace-view_0275"), cls: "mod-cta" }).addEventListener("click", async () => {
        const result = await this.plugin.createCitationNote(entry.id);
        this.saveMessage(result.ok ? t("study-workspace-view_0788", { path: result.path }) : result.message);
        this.render();
      });
      const citationName = entry.title || entry.url || t("study-workspace-view_0954");
      buttons.createEl("button", { text: t("study-workspace-view_0276"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0277", { citationName }) } }).addEventListener("click", async () => {
        await this.plugin.deleteWithUndo({ label: citationName, remove: () => this.plugin.removeCitation(entry.id), onChange: () => this.render() });
      });
    }
  }

  /* ---- Reading library (Verso library, shelves and quotes) ------------ */

  renderReadingLibrary(root) {
    const data = this.settings().readingLibrary;
    const summary = librarySummary(data.books, localDate());
    const hasBooks = data.books.length > 0;
    if (hasBooks) {
      const stats = root.createDiv({ cls: "qt-study-stats" });
      const stat = (value, label) => {
        const card = stats.createDiv({ cls: "qt-study-stat" });
        card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
        card.createDiv({ cls: "qt-study-stat-label", text: label });
      };
      stat(summary.reading, t("study-workspace-view_0795"));
      stat(summary.finished, t("study-workspace-view_0796"));
      stat(summary.pagesRead, t("study-workspace-view_0797"));
      stat(summary.quotes, t("study-workspace-view_0798"));
      if (summary.finishedToday) {
        const done = root.createDiv({ cls: "qt-study-card qt-reading-celebration" });
        done.createEl("h3", { text: t("study-workspace-view_0278") });
        done.createDiv({ cls: "qt-hint", text: tp("study-workspace-view_0885", summary.finishedToday) });
      }
    }

    const add = hasBooks
      ? root.createEl("details", { cls: "qt-study-card qt-workspace-disclosure" })
      : root.createDiv({ cls: "qt-study-card" });
    if (hasBooks) add.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0279") });
    else add.createEl("h3", { text: t("study-workspace-view_0280") });
    add.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0281") });
    const form = add.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-workspace-view_0865"), "text", t("study-workspace-view_0981"));
    const author = this.renderField(form, t("study-workspace-view_0866"), "text", "Cal Newport");
    const bookCourse = this.renderField(form, t("study-workspace-view_0704"), "text", t("study-workspace-view_0982"));
    const bookDue = this.renderField(form, t("study-workspace-view_0867"), "date", "");
    const pages = this.renderField(form, t("study-workspace-view_0868"), "number", "300");
    const status = this.renderSelect(form, t("study-workspace-view_0886"), [
      { value: "want", label: t("study-workspace-view_0282") },
      { value: "reading", label: t("study-workspace-view_0283") },
      { value: "finished", label: t("study-workspace-view_0284") },
    ], "want");
    const addActions = add.createDiv({ cls: "qt-row qt-study-actions" });
    addActions.createEl("button", { text: t("study-workspace-view_0285"), cls: "mod-cta" }).addEventListener("click", async () => {
      const book = await this.plugin.addReadingBook({ title: title.value, author: author.value, course: bookCourse.value, due: bookDue.value, totalPages: pages.value, status: status.value });
      if (!book) {
        this.saveMessage(t("study-workspace-view_0792"));
        this.render();
        return;
      }
      this.saveMessage(t("study-workspace-view_0793", { title: book.title }));
      this.render();
    });

    if (!hasBooks) {
      this.renderTabsEmpty(root, t("study-workspace-view_0794"));
      return;
    }
    const controls = root.createDiv({ cls: "qt-study-card" });
    controls.createEl("h3", { text: t("study-workspace-view_0286") });
    controls.createDiv({ cls: "qt-hint", text: data.hideFinished ? t("study-workspace-view_0799") : t("study-workspace-view_0800") });
    const filter = this.renderSelect(controls, t("study-workspace-view_0922"), [
      { value: "all", label: t("study-workspace-view_0287") },
      { value: "reading", label: t("study-workspace-view_0288") },
      { value: "want", label: t("study-workspace-view_0289") },
      { value: "finished", label: t("study-workspace-view_0290") },
    ], this.readingFilter || "all");
    filter.addEventListener("change", () => {
      this.readingFilter = filter.value;
      this.render();
    });
    const books = shelfBooks(data.books, this.readingFilter || "all", data.hideFinished);
    if (!books.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0887"));
      return;
    }
    const list = root.createDiv({ cls: "qt-study-list" });
    for (const book of books) this.renderReadingBook(list, book);
  }

  renderReadingBook(list, book) {
    const item = list.createDiv({ cls: "qt-study-row qt-reading-book" });
    const main = item.createDiv({ cls: "qt-study-row-main" });
    main.createDiv({ cls: "qt-study-row-title", text: `${book.title}${book.author ? ` · ${book.author}` : ""}` }); // i18n-allow-dynamic: data-only composition (note titles, authors)
    const progress = bookProgress(book);
    const coursePart = book.course ? t("study-workspace-view_0804", { course: book.course }) : "";
    const duePart = book.due ? t("study-workspace-view_0805", { due: book.due }) : "";
    const links = [coursePart, duePart].filter(Boolean).join(" · ");
    main.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0806", { status: READING_LABELS[book.status], progress: (progress.known ? t("study-workspace-view_0801", { cur: book.currentPage, total: book.totalPages, pct: progress.percent }) : t("study-workspace-view_0802", { cur: book.currentPage })) + (book.rating ? t("study-workspace-view_0803", { rating: book.rating }) : "") + (links ? " · " + links : "") }) });
    if (progress.known) {
      const bar = main.createDiv({ cls: "qt-study-bar" });
      bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${progress.percent}%`;
    }
    const actions = item.createDiv({ cls: "qt-row qt-study-row-actions" });
    if (book.status !== "reading") {
      actions.createEl("button", { text: t("study-workspace-view_0291") }).addEventListener("click", async () => {
        await this.plugin.updateReadingBook(book.id, { status: "reading" });
        this.render();
      });
    }
    if (book.status !== "finished") {
      actions.createEl("button", { text: t("study-workspace-view_0292"), cls: "mod-cta" }).addEventListener("click", async () => {
        await this.plugin.updateReadingBook(book.id, { status: "finished" });
        this.render();
      });
    } else {
      actions.createEl("button", { text: t("study-workspace-view_0293") }).addEventListener("click", async () => {
        await this.plugin.updateReadingBook(book.id, { status: "reading" });
        this.render();
      });
    }
    if (book.status !== "want") {
      actions.createEl("button", { text: t("study-workspace-view_0294") }).addEventListener("click", async () => {
        await this.plugin.updateReadingBook(book.id, { status: "want" });
        this.render();
      });
    }
    actions.createEl("button", { text: t("study-workspace-view_0295"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0807", { title: book.title }) } }).addEventListener("click", async () => {
      await this.plugin.deleteWithUndo({ label: book.title, remove: () => this.plugin.removeReadingBook(book.id), onChange: () => this.render() });
    });

    const tools = item.createEl("details", { cls: "qt-reading-tools qt-workspace-disclosure" });
    tools.createEl("summary", { cls: "qt-workspace-disclosure-title", text: t("study-workspace-view_0296") });
    const progressForm = tools.createDiv({ cls: "qt-study-form" });
    const page = this.renderField(progressForm, t("study-workspace-view_0923"), "number", "0", String(book.currentPage));
    progressForm.createEl("button", { text: t("study-workspace-view_0297") }).addEventListener("click", async () => {
      const updated = await this.plugin.setReadingProgress(book.id, page.value);
      this.saveMessage(updated ? t("study-workspace-view_0869", { page: updated.currentPage }) : t("study-workspace-view_0870"));
      this.render();
    });
    const rating = this.renderSelect(progressForm, t("study-workspace-view_0924"), [
      { value: "0", label: t("study-workspace-view_0298") },
      { value: "1", label: "1 / 5" },
      { value: "2", label: "2 / 5" },
      { value: "3", label: "3 / 5" },
      { value: "4", label: "4 / 5" },
      { value: "5", label: "5 / 5" },
    ], String(book.rating));
    rating.addEventListener("change", async () => {
      await this.plugin.updateReadingBook(book.id, { rating: rating.value });
      this.render();
    });

    const quoteForm = tools.createDiv({ cls: "qt-study-form" });
    const quoteText = this.renderTextarea(quoteForm, t("study-workspace-view_0925"), t("study-workspace-view_0926"), "", 2);
    const quotePage = this.renderField(quoteForm, t("study-workspace-view_0927"), "number", "0", "");
    quoteForm.createEl("button", { text: t("study-workspace-view_0299") }).addEventListener("click", async () => {
      const quote = await this.plugin.addReadingQuote(book.id, { text: quoteText.value, page: quotePage.value });
      this.saveMessage(quote ? t("study-workspace-view_0808") : t("study-workspace-view_0809"));
      this.render();
    });
    if (book.quotes.length) {
      const quotes = item.createDiv({ cls: "qt-study-list" });
      for (const quote of book.quotes) {
        const row = quotes.createDiv({ cls: "qt-study-row" });
        const quoteMain = row.createDiv({ cls: "qt-study-row-main" });
        quoteMain.createDiv({ cls: "qt-study-row-title", text: `“${quote.text}”` });
        quoteMain.createDiv({
          cls: "qt-study-row-meta",
          text: t("study-workspace-view_0300", {
            page: quote.page ? t("study-workspace-view_0300-page", { page: quote.page }) : "",
            added: quote.addedOn || "",
          }),
        });
        row.createEl("button", { text: t("study-workspace-view_0301") }).addEventListener("click", async () => {
          await this.plugin.removeReadingQuote(book.id, quote.id);
          this.render();
        });
      }
    }
  }

  /* ---- Course health (Course Command Center-style local checks) -------- */

  renderCourseHealth(root) {
    const data = this.settings();
    const dashboard = courseDashboard(
      data.subjectManager.subjects,
      this.plugin.studyToolsSettings ? this.plugin.studyToolsSettings().lectureLog.lectures : [],
      data.subjectManager.absences,
      data.courseHub.grades,
      { settings: this.plugin.calendarSettings() }
    );
    const report = courseHealthReport({
      courses: dashboard,
      plans: data.lerntracker.plans,
      tasks: data.studyTasks.tasks,
      exams: this.plugin.getExams ? this.plugin.getExams({ includePast: true }) : [],
      settings: this.plugin.calendarSettings ? this.plugin.calendarSettings() : undefined,
      today: localDate(),
      ...data.courseHealth,
    });
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0302") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0303") });
    if (!report.rows.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0810"));
      return;
    }
    card.createDiv({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0811", report.warnings, { total: report.total, good: report.good, watch: report.watch, atRisk: report.atRisk }) });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of report.rows) {
      const item = list.createDiv({ cls: "qt-study-row" });
      const main = item.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: t("study-workspace-view_0815", { name: row.name, status: row.status === "at-risk" ? t("study-workspace-view_0812") : row.status === "watch" ? t("study-workspace-view_0813") : t("study-workspace-view_0814") }) });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-workspace-view_0816", {
          lectures: tp("study-workspace-view_0816-lectures", row.lectures),
          absences: tp("study-workspace-view_0816-absences", row.absences),
          attendance: row.attendance !== null ? t("study-workspace-view_0817", { pct: row.attendance }) : "",
        }),
      });
      for (const check of row.checks) {
        main.createDiv({ cls: "qt-study-row-meta", text: `${check.level === "warn" ? "⚠" : "·"} ${check.text}` });
      }
      const warnings = row.checks.filter((check) => check.level === "warn").length;
      if (warnings) main.createDiv({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0818", warnings) });
      if (typeof this.plugin.openCourseOverview === "function") {
        const buttons = item.createDiv({ cls: "qt-row qt-study-row-actions" });
        buttons.createEl("button", { text: t("study-workspace-view_0304") }).addEventListener("click", () => this.plugin.openCourseOverview(row.courseId || row.name));
      }
    }
  }

  /* ---- Lecture note compiler (Lecture Transcriber-style, no audio) ----- */

  renderLectureCompiler(root) {
    const data = this.settings().lectureCompiler;
    const lectures = this.plugin.studyToolsSettings ? this.plugin.studyToolsSettings().lectureLog.lectures : [];
    const transcripts = typeof this.plugin.transcriptionEnabled === "function" && this.plugin.transcriptionEnabled();
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0305") });
    card.createDiv({
      cls: "qt-hint",
      text: transcripts ? t("study-workspace-view_0820") : t("study-workspace-view_0821"),
    });
    if (!lectures.length && !transcripts) {
      this.renderTabsEmpty(root, t("study-workspace-view_0819"));
      return;
    }
    card.createDiv({
      cls: "qt-study-row-meta",
      text: tp("study-workspace-view_0888", lectures.length, { transcripts: transcripts ? t("study-workspace-view_0889") : "", folder: data.folder }),
    });
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0306"), cls: "mod-cta" }).addEventListener("click", async () => {
      const rows = typeof this.plugin.transcriptLectureRows === "function" ? await this.plugin.transcriptLectureRows() : [];
      const compiled = compileLectureNote([...lectures, ...rows], data);
      if (!compiled) {
        this.lecturePreview = null;
        this.saveMessage(t("study-workspace-view_0822"));
        this.render();
        return;
      }
      this.lecturePreview = compiled;
      this.saveMessage(
        rows.length
          ? tp("study-workspace-view_0963", lectures.length, { rows: tp("study-workspace-view_0966", rows.length) })
          : t("study-workspace-view_0962")
      );
      this.render();
    });
    if (this.lecturePreview) {
      actions.createEl("button", { text: t("study-workspace-view_0307") }).addEventListener("click", async () => {
        const path = await this.plugin.saveCompiledLectureNote(this.lecturePreview);
        this.saveMessage(path ? t("study-workspace-view_0823", { path }) : t("study-workspace-view_0824"));
        this.render();
      });
      const stats = this.lecturePreview.stats;
      card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0825", { lectures: stats.lectures, concepts: stats.concepts, vocab: stats.vocabulary, from: stats.from, to: stats.to }) });
      const preview = card.createEl("pre", { cls: "qt-lecture-preview" });
      preview.setText(this.lecturePreview.markdown);
    }
  }

  /* ---- Read aloud (device speech synthesis) ---------------------------- */

  speech() {
    try {
      return typeof window !== "undefined" && window.speechSynthesis ? window.speechSynthesis : null;
    } catch (e) {
      return null;
    }
  }

  stopReadAloud(redraw) {
    const synth = this.speech();
    if (synth) {
      try {
        synth.cancel();
      } catch (e) {
        /* the device can refuse to cancel after the view closes */
      }
    }
    this.readAloudPlaying = false;
    this.readAloudIndex = -1;
    if (redraw !== false) this.render();
  }

  highlightSentence(index) {
    const nodes = this.contentEl.querySelectorAll(".qt-read-aloud-sentence");
    nodes.forEach((node, position) => {
      if (position === index) node.addClass("is-speaking");
      else node.removeClass("is-speaking");
    });
  }

  speakSentence(index) {
    const plan = this.readAloudPlan;
    const synth = this.speech();
    if (!plan || !synth || !this.readAloudPlaying) return;
    if (index >= plan.sentences.length) {
      this.readAloudPlaying = false;
      this.readAloudIndex = -1;
      this.saveMessage(t("study-workspace-view_0826"));
      this.render();
      return;
    }
    const settings = this.settings().readAloud;
    const Utterance = typeof window !== "undefined" ? window.SpeechSynthesisUtterance : null;
    if (!Utterance) {
      this.saveMessage(t("study-workspace-view_0827"));
      this.readAloudPlaying = false;
      this.render();
      return;
    }
    const utterance = new Utterance(plan.sentences[index]);
    utterance.rate = plan.rate;
    utterance.pitch = settings.pitch;
    if (settings.voice && typeof synth.getVoices === "function") {
      const match = synth.getVoices().find((voice) => String(voice.name).toLowerCase() === settings.voice.toLowerCase());
      if (match) utterance.voice = match;
    }
    utterance.onstart = () => this.highlightSentence(index);
    utterance.onend = () => {
      if (!this.readAloudPlaying) return;
      this.readAloudIndex = index + 1;
      this.speakSentence(index + 1);
    };
    this.readAloudIndex = index;
    try {
      synth.speak(utterance);
    } catch (e) {
      this.saveMessage(t("study-workspace-view_0828"));
      this.readAloudPlaying = false;
      this.render();
    }
  }

  voiceMemoMedia() {
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
    if (!media || typeof media.getUserMedia !== "function") return null;
    if (typeof MediaRecorder !== "function") return null;
    return media;
  }

  async startVoiceMemo() {
    const media = this.voiceMemoMedia();
    if (!media) {
      this.saveMessage(t("study-workspace-view_0829"));
      this.render();
      return;
    }
    try {
      const stream = await media.getUserMedia({ audio: true });
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event && event.data && event.data.size) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        try {
          if (typeof stream.getTracks === "function") stream.getTracks().forEach((track) => track.stop());
        } catch (e) {
          /* the stream is already closed */
        }
        const seconds = Math.max(1, Math.round((Date.now() - this.voiceMemoStartedAt) / 1000));
        this.voiceMemoRecorder = null;
        this.voiceMemoChunks = [];
        this.voiceMemoStartedAt = 0;
        if (!chunks.length) {
          this.saveMessage(t("study-workspace-view_0830"));
          this.render();
          return;
        }
        let data = null;
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          data = typeof blob.arrayBuffer === "function" ? await blob.arrayBuffer() : null;
        } catch (e) {
          data = null;
        }
        if (!data) {
          this.saveMessage(t("study-workspace-view_0831"));
          this.render();
          return;
        }
        const result = await this.plugin.saveVoiceMemo({ data, mimeType: recorder.mimeType || "audio/webm", durationSeconds: seconds, label: this.voiceMemoLabel });
        if (result.ok) this.lastVoiceMemoSaved = result.path;
        this.saveMessage(result.ok ? t("study-workspace-view_0832", { path: result.path, note: result.notePath ? t("study-workspace-view_0833", { notePath: result.notePath }) : "" }) : result.message);
        this.render();
      };
      recorder.start();
      this.voiceMemoRecorder = recorder;
      this.voiceMemoChunks = chunks;
      this.voiceMemoStartedAt = Date.now();
      this.saveMessage(t("study-workspace-view_0834"));
    } catch (e) {
      this.saveMessage(String((e && e.message) || t("study-workspace-view_0953")));
    }
    this.render();
  }

  stopVoiceMemo() {
    const recorder = this.voiceMemoRecorder;
    if (!recorder) {
      this.saveMessage(t("study-workspace-view_0835"));
      this.render();
      return;
    }
    try {
      recorder.stop();
    } catch (e) {
      this.voiceMemoRecorder = null;
      this.saveMessage(t("study-workspace-view_0836"));
    }
    this.render();
  }

  renderReadAloud(root) {
    const data = this.settings().readAloud;
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0308") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0309") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const style = this.renderSelect(form, t("study-workspace-view_0863"), READ_ALOUD_STYLES.map((entry) => ({ value: entry.id, label: entry.label })), data.style);
    style.addEventListener("change", async () => {
      await this.plugin.updateReadAloud({ style: style.value });
      this.render();
    });
    const rate = this.renderField(form, t("study-workspace-view_0837"), "number", "1", String(data.rate));
    rate.min = "0.5";
    rate.max = "2";
    rate.step = "0.1";
    rate.addEventListener("change", async () => {
      await this.plugin.updateReadAloud({ rate: rate.value });
      this.render();
    });
    const code = this.renderSelect(form, t("study-workspace-view_0864"), READ_ALOUD_CODE.map((mode) => ({ value: mode.id, label: mode.label })), data.codeBlocks);
    code.addEventListener("change", async () => {
      await this.plugin.updateReadAloud({ codeBlocks: code.value });
      this.render();
    });
    const urls = this.renderSelect(form, t("study-workspace-view_0890"), [{ value: "keep", label: t("study-workspace-view_0310") }, { value: "skip", label: t("study-workspace-view_0311") }], data.skipUrls ? "skip" : "keep");
    urls.addEventListener("change", async () => {
      await this.plugin.updateReadAloud({ skipUrls: urls.value === "skip" });
      this.render();
    });
    const acronyms = this.renderSelect(form, t("study-workspace-view_0891"), [{ value: "natural", label: t("study-workspace-view_0312") }, { value: "spell", label: t("study-workspace-view_0313") }], data.spellAcronyms ? "spell" : "natural");
    acronyms.addEventListener("change", async () => {
      await this.plugin.updateReadAloud({ spellAcronyms: acronyms.value === "spell" });
      this.render();
    });
    const memoCard = root.createDiv({ cls: "qt-study-card" });
    memoCard.createEl("h3", { text: t("study-workspace-view_0314") });
    const memoFolder = this.plugin.voiceMemoSettings();
    memoCard.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0838", { folder: memoFolder.folder, daily: memoFolder.dailyNoteFolder ? t("study-workspace-view_0839", { dailyFolder: memoFolder.dailyNoteFolder }) : t("study-workspace-view_0840") }) });
    const memoLabel = this.renderField(memoCard, t("study-workspace-view_0928"), "text", t("study-workspace-view_0929"), this.voiceMemoLabel);
    memoLabel.addEventListener("input", () => {
      this.voiceMemoLabel = memoLabel.value;
    });
    const memoActions = memoCard.createDiv({ cls: "qt-row qt-study-actions" });
    if (this.voiceMemoRecorder) {
      memoActions.createEl("button", { text: t("study-workspace-view_0315"), cls: "mod-cta" }).addEventListener("click", () => this.stopVoiceMemo());
      memoCard.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0841", { since: voiceMemo.memoTime(this.voiceMemoStartedAt) }) });
    } else {
      memoActions.createEl("button", { text: t("study-workspace-view_0316"), cls: "mod-cta" }).addEventListener("click", () => this.startVoiceMemo());
      memoCard.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0842", { file: voiceMemo.memoPath(memoFolder.folder, new Date(), "audio/webm").replace(/^.*\//, "") }) });
      if (this.lastVoiceMemoSaved && this.plugin.transcriptionEnabled()) {
        memoActions.createEl("button", { text: t("study-workspace-view_0317") }).addEventListener("click", async () => {
          this.saveMessage(t("study-workspace-view_0843", { name: this.lastVoiceMemoSaved }));
          this.render();
          const result = await this.plugin.transcribeRecording(this.lastVoiceMemoSaved);
          this.saveMessage(result.message || (result.ok ? t("study-workspace-view_0844") : t("study-workspace-view_0845")));
          this.render();
        });
      }
    }

    const load = card.createDiv({ cls: "qt-row qt-study-actions" });
    load.createEl("button", { text: t("study-workspace-view_0318") }).addEventListener("click", async () => {
      const file = this.app.workspace.getActiveFile();
      if (!file) {
        this.saveMessage(t("study-workspace-view_0846"));
        this.render();
        return;
      }
      this.readAloudText = await this.app.vault.read(file);
      this.readAloudPlan = null;
      this.saveMessage(t("study-workspace-view_0847", { path: file.path }));
      this.render();
    });
    const textarea = this.renderTextarea(card, t("study-workspace-view_0930"), t("study-workspace-view_0931"), this.readAloudText, 6);
    textarea.addEventListener("input", () => {
      this.readAloudText = textarea.value;
      this.readAloudPlan = null;
    });
    const plan = this.readAloudPlan || buildReadAloudPlan(this.readAloudText, data);
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0319"), cls: "mod-cta" }).addEventListener("click", () => {
      const synth = this.speech();
      if (!synth) {
        this.saveMessage(t("study-workspace-view_0827"));
        this.render();
        return;
      }
      const current = buildReadAloudPlan(this.readAloudText, data);
      if (!current.sentences.length) {
        this.saveMessage(t("study-workspace-view_0848"));
        this.render();
        return;
      }
      try {
        synth.cancel();
      } catch (e) {
        /* nothing to cancel */
      }
      this.readAloudPlan = current;
      this.readAloudIndex = 0;
      this.readAloudPlaying = true;
        this.saveMessage(tp("study-workspace-view_0849", current.sentences.length, { duration: durationLabel(current.estimatedSeconds) }));
      this.render();
      this.speakSentence(0);
    });
    if (!plan.sentences.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0850"));
      return;
    }
    actions.createEl("button", { text: t("study-workspace-view_0320") }).addEventListener("click", () => {
      const synth = this.speech();
      if (synth && synth.pause) synth.pause();
    });
    actions.createEl("button", { text: t("study-workspace-view_0321") }).addEventListener("click", () => {
      const synth = this.speech();
      if (synth && synth.resume) synth.resume();
    });
    actions.createEl("button", { text: t("study-workspace-view_0322") }).addEventListener("click", () => this.stopReadAloud(true));
    card.createDiv({ cls: "qt-study-row-meta", text: t("study-workspace-view_0851", { count: plan.sentences.length, duration: durationLabel(plan.estimatedSeconds), truncated: plan.truncated ? t("study-workspace-view_0852", { total: plan.total }) : "" }) });
    const list = card.createDiv({ cls: "qt-study-list qt-read-aloud-list" });
    plan.sentences.forEach((sentence, index) => {
      const line = list.createDiv({ cls: "qt-read-aloud-sentence", text: sentence });
      if (index === this.readAloudIndex) line.addClass("is-speaking");
      makeKeyboardClickable(
        line,
        () => {
          if (!this.readAloudPlan) return;
          const synth = this.speech();
          if (synth) {
            try {
              synth.cancel();
            } catch (e) {
              /* nothing to cancel */
            }
          }
          this.readAloudPlaying = true;
          this.speakSentence(index);
        },
        { label: t("study-workspace-view_0964", { n: index + 1 }) }
      );
    });
  }

  /* ---- Audio bookmarks and chapters ------------------------------------ */

  renderAudioBookmarks(root) {
    const data = this.settings().audioBookmarks;
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-workspace-view_0323") });
    card.createDiv({ cls: "qt-hint", text: t("study-workspace-view_0324") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const path = this.renderField(form, t("study-workspace-view_0853"), "text", t("study-workspace-view_0983"), this.bookmarkPath);
    path.addEventListener("input", () => (this.bookmarkPath = path.value));
    const at = this.renderField(form, t("study-workspace-view_0854"), "text", "12:30", this.bookmarkAt);
    at.addEventListener("input", () => (this.bookmarkAt = at.value));
    const label = this.renderField(form, t("study-workspace-view_0855"), "text", t("study-workspace-view_0856"), this.bookmarkLabel);
    label.addEventListener("input", () => (this.bookmarkLabel = label.value));
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    actions.createEl("button", { text: t("study-workspace-view_0325"), cls: "mod-cta" }).addEventListener("click", async () => {
      const seconds = parseTimestamp(this.bookmarkAt || "0:00");
      if (seconds < 0) {
        this.saveMessage(t("study-workspace-view_0857"));
        this.render();
        return;
      }
      const entry = await this.plugin.addAudioBookmark({ path: this.bookmarkPath, at: seconds, label: this.bookmarkLabel });
      if (!entry) {
        this.saveMessage(t("study-workspace-view_0858"));
        this.render();
        return;
      }
      this.bookmarkPath = entry.path;
      this.bookmarkAt = "";
      this.bookmarkLabel = "";
      this.saveMessage(t("study-workspace-view_0859", { at: formatTimestamp(entry.at) }));
      this.render();
    });
    const paths = bookmarkPaths(data.entries);
    if (!paths.length) {
      this.renderTabsEmpty(root, t("study-workspace-view_0860"));
      return;
    }
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-workspace-view_0326") });
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const audioPath of paths) {
      const chapters = chaptersFor(data.entries, audioPath);
      const group = list.createDiv({ cls: "qt-study-row" });
      const main = group.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: audioPath });
      main.createDiv({ cls: "qt-study-row-meta", text: tp("study-workspace-view_0861", chapters.length) });
      for (const chapter of chapters) {
        const row = main.createDiv({ cls: "qt-study-row-meta qt-audio-chapter" });
        row.createSpan({ text: `${chapter.chapter}. ${chapter.atLabel} — ${chapter.label}` });
        row.createEl("button", { text: t("study-workspace-view_0327") }).addEventListener("click", async () => {
          const link = bookmarkLink(chapter);
          try {
            await navigator.clipboard.writeText(link);
            this.saveMessage(t("study-workspace-view_0779", { target: link }));
          } catch (e) {
            this.saveMessage(link);
          }
          this.render();
        });
        row.createEl("button", { text: t("study-workspace-view_0328"), cls: "qt-danger", attr: { "aria-label": t("study-workspace-view_0862", { title: chapter.title || chapter.label || t("study-workspace-view_0871") }) } }).addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: chapter.title || chapter.label || t("study-workspace-view_0955"), remove: () => this.plugin.removeAudioBookmark(chapter.id), onChange: () => this.render() });
        });
      }
    }
  }
}

const FEYNMAN_PROMPT_KEYS = [
  "study-workspace-view_0431",
  "study-workspace-view_0432",
  "study-workspace-view_0433",
  "study-workspace-view_0434",
];
function feynmanPrompt(step) {
  const promptKey = FEYNMAN_PROMPT_KEYS[step];
  return promptKey ? t(promptKey) : ""; // i18n-allow-dynamic: step always indexes the prompt keys above
}

module.exports = { StudyWorkspaceView };
