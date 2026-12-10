"use strict";
/*
 * One consistent view for the independent local study modules. Each tab is
 * shown only when its own Global → Modules switch is on; the modules share
 * visual language, not a single data model.
 */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_STUDY_TOOLS } = require("./constants");
const { localDate, str } = require("./util");
const { cornellTemplate } = require("./cornell");
const { t, tp, currentLanguage } = require("./strings");
const { localeFor } = require("./date-format");

/*
 * Section labels resolve through their stored key: TABS is built once at
 * require time, so the baked label is always English until settings load and
 * across language switches. render() rebuilds the frame, so resolving here
 * covers both cold start and live switching.
 */
function tabLabel(tab) {
  if (tab && tab.labelKey) return t(tab.labelKey); // i18n-allow-dynamic: section keys study-tools-view_0001.._0004 recorded above
  return tab ? tab.label : "";
}
const {
  examGoalFromPlan,
  formatStudyMinutes,
  goalPercent,
  goalSummary,
  nextLecture,
  normalizeStudyToolsSettings,
  openGoals,
  parseLectureLines,
} = require("./study-tools");

const TABS = [
  { id: "overview", label: t("study-tools-view_0001"), labelKey: "study-tools-view_0001" },
  { id: "goals", label: t("study-tools-view_0002"), labelKey: "study-tools-view_0002", module: "studyGoals" },
  { id: "lectures", label: t("study-tools-view_0003"), labelKey: "study-tools-view_0003", module: "lectureLog" },
  { id: "cornell", label: t("study-tools-view_0004"), labelKey: "study-tools-view_0004", module: "cornellNotes" },
];

class StudyToolsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "overview";
    this.message = "";
    this.issues = [];
    this.focusKey = "";
    this.fieldSeq = 0;
  }

  getViewType() {
    return VIEW_TYPE_STUDY_TOOLS;
  }

  getDisplayText() {
    return t("hubs_0006");
  }

  getIcon() {
    return "notebook-pen";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.contentEl.removeClass("qt-study-tools");
    this.contentEl.addClass("qt-study-tools-view");
    this.render();
  }

  settings() {
    return normalizeStudyToolsSettings(this.plugin.settings);
  }

  enabledTabs() {
    const data = this.settings();
    return TABS.filter((tab) => !tab.module || data[tab.module].enabled);
  }

  setTab(tab) {
    this.tab = TABS.some((entry) => entry.id === tab) ? tab : "overview";
    if (!this.enabledTabs().some((entry) => entry.id === this.tab)) this.tab = "overview";
    this.render(`tab:${this.tab}`);
  }

  /** Arrow keys, Home and End move between the tabs, like any tablist. */
  tabKey(event, tabs, current) {
    if (!event || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === current);
    let next = 0;
    if (event.key === "End") next = tabs.length - 1;
    else if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (tabs[next]) this.setTab(tabs[next].id);
  }

  /** Give focus to the rebuilt control whose key the click asked for. */
  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  /** A YYYY-MM-DD date in the reader's language; the key stays the fallback. */
  dateLabel(key) {
    const [year, month, day] = String(key || "").split("-").map(Number);
    if (!year || !month || !day) return String(key || "");
    try {
      return new Intl.DateTimeFormat(localeFor(currentLanguage()), { month: "short", day: "numeric", year: "numeric" }).format(new Date(year, month - 1, day));
    } catch (error) {
      return String(key);
    }
  }

  saveMessage(text) {
    this.message = str(text);
  }

  async refresh() {
    this.render();
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    const root = this.contentEl;
    root.empty();
    const wrap = root.createDiv({ cls: "qt-wrap qt-study-tools-wrap qt-study-tools-view-wrap qt-screen" });
    // One pane heading for assistive technology; the visible title is the h2.
    wrap.createEl("h1", { cls: "qt-sr-only", text: t("study-tools-view_0005") });
    if (!this.plugin.studyToolsEnabled()) {
      this.renderOff(wrap);
      return;
    }
    const tabs = this.enabledTabs();
    if (!tabs.some((tab) => tab.id === this.tab)) this.tab = tabs[0] ? tabs[0].id : "overview";
    const header = wrap.createDiv({ cls: "qt-study-header qt-screen-head" });
    const title = header.createDiv({ cls: "qt-study-heading" });
    title.createEl("h2", { text: t("study-tools-view_0006") });
    title.createDiv({ cls: "qt-hint", text: t("study-tools-view_0007") });
    const nav = wrap.createDiv({ cls: "qt-study-tabs", attr: { role: "tablist", "aria-label": t("study-tools-view_0008") } });
    for (const tab of tabs) {
      const active = tab.id === this.tab;
      const button = nav.createEl("button", {
        cls: `qt-study-tab${active ? " is-active" : ""}`,
        text: tabLabel(tab),
        attr: {
          role: "tab",
          id: `qt-study-tab-${tab.id}`,
          "aria-selected": active ? "true" : "false",
          "aria-controls": "qt-study-panel",
          tabindex: active ? "0" : "-1",
        },
      });
      button.addEventListener("click", () => this.setTab(tab.id));
      button.addEventListener("keydown", (event) => this.tabKey(event, tabs, tab.id));
      this.claimFocus(`tab:${tab.id}`, button);
    }
    if (this.message) wrap.createDiv({ cls: "qt-study-message", text: this.message, attr: { role: "status", "aria-live": "polite" } });
    const panel = wrap.createDiv({
      cls: "qt-study-panel",
      attr: { role: "tabpanel", id: "qt-study-panel", "aria-labelledby": `qt-study-tab-${this.tab}` },
    });
    if (this.tab === "overview") this.renderOverview(panel);
    else if (this.tab === "goals") this.renderGoals(panel);
    else if (this.tab === "lectures") this.renderLectures(panel);
    else if (this.tab === "cornell") this.renderCornell(panel);
  }

  renderOff(root) {
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h2", { text: t("study-tools-view_0009") });
    card.createDiv({
      cls: "qt-onboard-text",
      text: t("study-tools-view_0010"),
    });
    card.createEl("button", { text: t("study-tools-view_0011"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  renderOverview(root) {
    const data = this.settings();
    const goals = data.studyGoals.goals;
    const lectures = data.lectureLog.lectures;
    const summary = goalSummary(goals);
    const next = nextLecture(lectures, localDate());
    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    if (data.studyGoals.enabled) stat(summary.open, t("study-tools-view_0066"));
    if (data.lectureLog.enabled) stat(lectures.length, t("study-tools-view_0067"));
    if (data.cornellNotes.enabled) stat(t("study-tools-view_0068"), t("study-tools-view_0069"));
    if (!data.studyGoals.enabled && !data.lectureLog.enabled && !data.cornellNotes.enabled) {
      root.createDiv({ cls: "qt-study-empty", text: t("study-tools-view_0012") });
      return;
    }

    const grid = root.createDiv({ cls: "qt-study-grid" });
    if (data.studyGoals.enabled) {
      const card = grid.createDiv({ cls: "qt-study-card" });
      card.createEl("h3", { text: t("study-tools-view_0013") });
      if (summary.next) {
        const row = card.createDiv({ cls: "qt-study-next" });
        row.createDiv({ cls: "qt-study-next-title", text: summary.next.title });
        row.createDiv({
          cls: "qt-study-next-meta",
          text: t("study-tools-view_0014", {
            course: summary.next.course ? t("study-tools-view_0014-course", { course: summary.next.course }) : "",
            spent: formatStudyMinutes(summary.next.minutes),
            target: formatStudyMinutes(summary.next.targetMinutes),
            due: summary.next.due
              ? t("study-tools-view_0014-due", { when: this.dateLabel(summary.next.due) })
              : "",
          }),
        });
        const bar = card.createDiv({ cls: "qt-study-bar" });
        bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${goalPercent(summary.next)}%`;
      } else {
        card.createDiv({ cls: "qt-study-empty", text: t("study-tools-view_0015") });
      }
      card.createEl("button", { text: summary.next ? t("study-tools-view_0061") : t("study-tools-view_0062"), cls: "qt-link qt-study-card-action" }).addEventListener("click", () => this.setTab("goals"));
    }
    if (data.lectureLog.enabled) {
      const card = grid.createDiv({ cls: "qt-study-card" });
      card.createEl("h3", { text: t("study-tools-view_0016") });
      if (next) {
        card.createDiv({ cls: "qt-study-next-title", text: next.title });
        card.createDiv({ cls: "qt-study-next-meta", text: t("study-tools-view_0046", { course: next.course, date: this.dateLabel(next.date), topics: next.topics ? ` · ${next.topics}` : "" }) });
      } else {
        card.createDiv({ cls: "qt-study-empty", text: t("study-tools-view_0017") });
      }
      card.createEl("button", { text: t("study-tools-view_0018"), cls: "qt-link qt-study-card-action" }).addEventListener("click", () => this.setTab("lectures"));
    }
    if (data.cornellNotes.enabled) {
      const card = grid.createDiv({ cls: "qt-study-card" });
      card.createEl("h3", { text: t("study-tools-view_0019") });
      card.createDiv({ cls: "qt-study-next-meta", text: t("study-tools-view_0020") });
      card.createEl("button", { text: t("study-tools-view_0021"), cls: "qt-link qt-study-card-action" }).addEventListener("click", () => this.setTab("cornell"));
    }

    const guide = root.createDiv({ cls: "qt-study-guide" });
    guide.createEl("h3", { text: t("study-tools-view_0022") });
    const steps = guide.createDiv({ cls: "qt-study-guide-steps" });
    for (const [number, title, copy] of [
      ["1", t("study-tools-view_0070"), t("study-tools-view_0071")],
      ["2", t("study-tools-view_0072"), t("study-tools-view_0073")],
      ["3", t("study-tools-view_0074"), t("study-tools-view_0075")],
    ]) {
      const step = steps.createDiv({ cls: "qt-study-step" });
      step.createDiv({ cls: "qt-study-step-number", text: number });
      step.createDiv({ cls: "qt-study-step-title", text: title });
      step.createDiv({ cls: "qt-study-step-copy", text: copy });
    }
  }

  renderField(form, label, type, placeholder, value) {
    this.fieldSeq += 1;
    const id = `qt-study-field-${this.fieldSeq}`;
    const field = form.createDiv({ cls: "qt-study-field" });
    field.createEl("label", { text: label, attr: { for: id } });
    const input = field.createEl("input", { cls: "qt-input", attr: { "aria-label": label } });
    input.type = type || "text";
    input.setAttr("id", id);
    input.setAttr("name", `qt-study-${label.toLowerCase().replace(/\s+/g, "-")}`);
    input.setAttr("autocomplete", "off");
    if (type === "number") {
      input.setAttr("inputmode", "numeric");
      input.setAttr("min", "1");
      input.setAttr("max", "600");
      input.setAttr("step", "1");
    }
    if (placeholder) input.placeholder = placeholder;
    if (value) input.value = value;
    return input;
  }

  renderGoals(root) {
    const data = this.settings();
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-tools-view_0023") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-tools-view_0076"), "text", t("study-tools-view_0084"));
    const course = this.renderField(form, t("study-tools-view_0077"), "text", t("study-tools-view_0085"));
    const target = this.renderField(form, t("study-tools-view_0078"), "number", "60", "60");
    const due = this.renderField(form, t("study-tools-view_0079"), "date", "", "");
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    const addGoal = actions.createEl("button", { text: t("study-tools-view_0024"), cls: "mod-cta" });
    addGoal.addEventListener("click", async () => {
      const goal = await this.plugin.addStudyGoal({
        title: title.value,
        course: course.value,
        targetMinutes: target.value,
        due: due.value,
      });
      if (!goal) {
        this.saveMessage(t("study-tools-view_0088"));
        this.render("focus:goal-add");
        return;
      }
      this.saveMessage(t("study-tools-view_0089"));
      this.render("focus:goal-add");
    });
    this.claimFocus("focus:goal-add", addGoal);
    if (typeof this.plugin.studyPlan === "function" && this.plugin.studyPlan()) {
      const exam = actions.createEl("button", { text: t("study-tools-view_0025") });
      exam.addEventListener("click", async () => {
        const goal = examGoalFromPlan(this.plugin.studyPlan(), localDate());
        if (!goal) return;
        await this.plugin.addStudyGoal(goal);
        this.saveMessage(t("study-tools-view_0090"));
        this.render("focus:goal-exam");
      });
      this.claimFocus("focus:goal-exam", exam);
    }

    const goals = data.studyGoals.goals;
    const summary = goalSummary(goals);
    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-tools-view_0026") });
    if (!goals.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: t("study-tools-view_0027") });
      return;
    }
    listCard.createDiv({
      cls: "qt-study-next-meta",
      text: t("study-tools-view_0047", { open: summary.open, done: summary.done, minutes: formatStudyMinutes(summary.minutes), target: formatStudyMinutes(summary.target) }),
    });
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const goal of goals.slice().sort((a, b) => Number(a.done) - Number(b.done) || (a.due || "9999").localeCompare(b.due || "9999"))) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: goal.title });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-tools-view_0028", {
          course: goal.course ? t("study-tools-view_0028-course", { course: goal.course }) : "",
          spent: formatStudyMinutes(goal.minutes),
          target: formatStudyMinutes(goal.targetMinutes),
          due: goal.due ? t("study-tools-view_0028-due", { when: this.dateLabel(goal.due) }) : "",
        }),
      });
      const bar = main.createDiv({ cls: "qt-study-bar" });
      bar.createDiv({ cls: "qt-study-bar-fill" }).style.width = `${goalPercent(goal)}%`;
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      if (!goal.done) {
        const quarter = buttons.createEl("button", { text: t("study-tools-view_0063"), attr: { "aria-label": t("study-tools-view_0048", { title: goal.title }) } });
        quarter.addEventListener("click", async () => {
          await this.plugin.addStudyGoalProgress(goal.id, 15);
          this.render(`focus:goal:${goal.id}:15`);
        });
        this.claimFocus(`focus:goal:${goal.id}:15`, quarter);
        const half = buttons.createEl("button", { text: t("study-tools-view_0064"), attr: { "aria-label": t("study-tools-view_0049", { title: goal.title }) } });
        half.addEventListener("click", async () => {
          await this.plugin.addStudyGoalProgress(goal.id, 30);
          this.render(`focus:goal:${goal.id}:30`);
        });
        this.claimFocus(`focus:goal:${goal.id}:30`, half);
        const done = buttons.createEl("button", { text: t("study-tools-view_0029"), attr: { "aria-label": t("study-tools-view_0050", { title: goal.title }) } });
        done.addEventListener("click", async () => {
          await this.plugin.updateStudyGoal(goal.id, { done: true });
          this.render(`focus:goal:${goal.id}:done`);
        });
        this.claimFocus(`focus:goal:${goal.id}:done`, done);
      } else {
        const reopen = buttons.createEl("button", { text: t("study-tools-view_0030"), attr: { "aria-label": t("study-tools-view_0051", { title: goal.title }) } });
        reopen.addEventListener("click", async () => {
          await this.plugin.updateStudyGoal(goal.id, { done: false, minutes: Math.min(goal.minutes, goal.targetMinutes - 1) });
          this.render(`focus:goal:${goal.id}:reopen`);
        });
        this.claimFocus(`focus:goal:${goal.id}:reopen`, reopen);
      }
      buttons
        .createEl("button", { text: t("study-tools-view_0031"), cls: "qt-danger", attr: { "aria-label": t("study-tools-view_0052", { title: goal.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: goal.title, remove: () => this.plugin.removeStudyGoal(goal.id), onChange: () => this.render("focus:goal-add") });
        });
    }
  }

  renderLectures(root) {
    const data = this.settings();
    const addCard = root.createDiv({ cls: "qt-study-card" });
    addCard.createEl("h3", { text: t("study-tools-view_0032") });
    const form = addCard.createDiv({ cls: "qt-study-form" });
    const course = this.renderField(form, t("study-tools-view_0077"), "text", t("study-tools-view_0085"));
    const date = this.renderField(form, t("study-tools-view_0080"), "date", "", localDate());
    const title = this.renderField(form, t("study-tools-view_0081"), "text", t("study-tools-view_0086"));
    const topics = this.renderField(form, t("study-tools-view_0082"), "text", t("study-tools-view_0087"));
    const actions = addCard.createDiv({ cls: "qt-row qt-study-actions" });
    const addLecture = actions.createEl("button", { text: t("study-tools-view_0033"), cls: "mod-cta" });
    addLecture.addEventListener("click", async () => {
      const lecture = await this.plugin.addStudyLecture({
        course: course.value,
        date: date.value,
        title: title.value,
        topics: topics.value,
      });
      if (!lecture) {
        this.saveMessage(t("study-tools-view_0091"));
        this.render("focus:lecture-add");
        return;
      }
      this.saveMessage(t("study-tools-view_0092"));
      this.render("focus:lecture-add");
    });
    this.claimFocus("focus:lecture-add", addLecture);

    const bulkCard = root.createDiv({ cls: "qt-study-card" });
    bulkCard.createEl("h3", { text: t("study-tools-view_0034") });
    bulkCard.createDiv({ cls: "qt-hint", text: t("study-tools-view_0035") });
    const textarea = bulkCard.createEl("textarea", { cls: "qt-study-bulk", attr: { "aria-label": t("study-tools-view_0036") } });
    textarea.placeholder = t("study-tools-view_0065");
    textarea.rows = 4;
    const bulkActions = bulkCard.createDiv({ cls: "qt-row qt-study-actions" });
    const addBulk = bulkActions.createEl("button", { text: t("study-tools-view_0037") });
    addBulk.addEventListener("click", async () => {
      const parsed = parseLectureLines(textarea.value);
      if (!parsed.lectures.length) {
        this.issues = parsed.issues;
        this.saveMessage(t("study-tools-view_0093"));
        this.render("focus:lecture-bulk");
        return;
      }
      const added = await this.plugin.addStudyLectures(parsed.lectures);
      this.issues = parsed.issues;
      this.saveMessage(tp("study-tools-view_0094", added));
      this.render("focus:lecture-bulk");
    });
    this.claimFocus("focus:lecture-bulk", addBulk);
    if (this.issues.length) {
      const issues = bulkCard.createDiv({ cls: "qt-study-issues", attr: { role: "status", "aria-live": "polite" } });
      for (const issue of this.issues.slice(0, 8)) issues.createDiv({ cls: "qt-study-issue", text: issue });
      const hidden = this.issues.length - 8;
      if (hidden > 0) issues.createDiv({ cls: "qt-study-issue", text: tp("study-tools-view_0053", hidden) });
    }

    const listCard = root.createDiv({ cls: "qt-study-card" });
    listCard.createEl("h3", { text: t("study-tools-view_0038") });
    const lectures = data.lectureLog.lectures.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    if (!lectures.length) {
      listCard.createDiv({ cls: "qt-study-empty", text: t("study-tools-view_0039") });
      return;
    }
    const list = listCard.createDiv({ cls: "qt-study-list" });
    for (const lecture of lectures) {
      const row = list.createDiv({ cls: "qt-study-row" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: lecture.title });
      const generated = typeof this.plugin.lecturePracticeSummary === "function"
        ? this.plugin.lecturePracticeSummary(lecture.id)
        : { cards: 0, questions: 0 };
      const linked = [];
      if (generated.cards) linked.push(tp("study-tools-view_0097", generated.cards));
      if (generated.questions) linked.push(tp("study-tools-view_0098", generated.questions));
      main.createDiv({
        cls: "qt-study-row-meta",
        text: t("study-tools-view_0058", { course: lecture.course, date: this.dateLabel(lecture.date), topics: lecture.topics ? ` · ${lecture.topics}` : "", compiled: lecture.processed ? (lecture.processedOn ? t("study-tools-view_0055", { date: this.dateLabel(lecture.processedOn) }) : t("study-tools-view_0054")) : t("study-tools-view_0056"), linked: linked.length ? t("study-tools-view_0057", { items: linked.join(", ") }) : "" }),
      });
      const actions = row.createDiv({ cls: "qt-study-row-actions" });
      const sourcePath = str(lecture.processedPath || lecture.notePath).trim();
      if (sourcePath) {
        actions.createEl("button", { text: t("study-tools-view_0040") }).addEventListener("click", () => this.plugin.openLecturePractice(lecture));
      }
      actions
        .createEl("button", { text: t("study-tools-view_0041"), cls: "qt-danger", attr: { "aria-label": t("study-tools-view_0059", { title: lecture.title }) } })
        .addEventListener("click", async () => {
          await this.plugin.deleteWithUndo({ label: lecture.title, remove: () => this.plugin.removeStudyLecture(lecture.id), onChange: () => this.render() });
        });
    }
  }

  renderCornell(root) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-tools-view_0042") });
    const form = card.createDiv({ cls: "qt-study-form" });
    const title = this.renderField(form, t("study-tools-view_0083"), "text", t("study-tools-view_0086"));
    const course = this.renderField(form, t("study-tools-view_0077"), "text", t("study-tools-view_0085"));
    const actions = card.createDiv({ cls: "qt-row qt-study-actions" });
    const create = actions.createEl("button", { text: t("study-tools-view_0043"), cls: "mod-cta" });
    create.addEventListener("click", async () => {
      if (!str(title.value).trim()) {
        this.saveMessage(t("study-tools-view_0095"));
        this.render("focus:cornell-create");
        return;
      }
      try {
        const file = await this.plugin.createCornellNote({ title: title.value, course: course.value });
        this.saveMessage(t("study-tools-view_0096", { path: file.path }));
        this.render("focus:cornell-create");
      } catch (e) {
        new Notice(t("study-tools-view_0060", { detail: str(e && e.message ? e.message : e) }));
      }
    });
    this.claimFocus("focus:cornell-create", create);

    const guide = root.createDiv({ cls: "qt-study-card" });
    guide.createEl("h3", { text: t("study-tools-view_0044") });
    guide.createDiv({ cls: "qt-hint", text: t("study-tools-view_0045") });
    const pre = guide.createEl("pre", { cls: "qt-study-template" });
    pre.setText(cornellTemplate(t("study-tools-view_0086"), t("study-tools-view_0085")));
  }
}

module.exports = { StudyToolsView };
