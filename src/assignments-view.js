"use strict";
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_ASSIGNMENTS } = require("./constants");
const { localDate } = require("./util");
const { AssignmentModal } = require("./assignments-modal");
const { assignmentTasks, dueState, formatEstimate } = require("./assignments");
const { t, tp } = require("./strings");

const numberText = (value) => (value === null || value === undefined ? "—" : `${Math.round(Number(value) * 10) / 10}%`);

/** A compact gradebook and task list built from assignment notes. */
class AssignmentsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.filter = "open"; // open | all | graded
    this.announceText = "";
  }

  getViewType() {
    return VIEW_TYPE_ASSIGNMENTS;
  }

  getDisplayText() {
    return t("assignments-settings_0006");
  }

  getIcon() {
    return "clipboard-list";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  render() {
    const p = this.plugin;
    const el = this.contentEl;
    const top = el.scrollTop;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-assignments qt-screen" });
    // One status node lives across paints (it is moved, not recreated), so a
    // filter change is announced instead of a fresh node saying nothing.
    if (!this.announceEl) {
      this.announceEl = root.createDiv({ cls: "qt-sr-only", attr: { role: "status", "aria-live": "polite" } });
    } else {
      root.appendChild(this.announceEl);
    }

    if (!p.assignmentsEnabled()) {
      const card = root.createDiv({ cls: "qt-assignment-empty" });
      card.createEl("h3", { text: t("assignments-view_0001") });
      card.createDiv({ cls: "qt-today-meta", text: t("assignments-view_0002") });
      card.createEl("button", { text: t("assignments-view_0003"), cls: "mod-cta qt-primary" }).addEventListener("click", () => p.openSettings());
      return;
    }

    const today = localDate();
    const stats = p.assignmentStats({ today });
    const summary = stats.summary;
    const empty = !summary.total && !stats.courses.length;
    const head = root.createDiv({ cls: "qt-screen-head" });
    head.createDiv({ cls: "qt-today-kicker", text: t("assignments-view_0004") });
    head.createEl("h2", { text: t("assignments-view_0005") });
    if (empty) {
      head.createDiv({ cls: "qt-screen-subtitle", text: t("assignments-view_0006") });
    } else {
      const line = head.createDiv({ cls: "qt-assignment-summary qt-screen-subtitle" });
      const counts = [];
      for (const [value, label, mod] of [
        [summary.open, "open", ""],
        [summary.overdue, "overdue", summary.overdue ? " is-alert" : ""],
        [summary.graded, "graded", ""],
        [stats.courses.length, `course${stats.courses.length === 1 ? "" : "s"}`, ""],
      ]) {
        counts.push(`${value} ${label}`);
        const item = line.createSpan({ cls: `qt-assignment-summary-item${mod}` });
        /* The four counts are one sentence to a reader, not four runs of digits. */
        item.setAttr("aria-hidden", "true");
        item.createSpan({ cls: "qt-assignment-summary-value", text: String(value) });
        item.createSpan({ cls: "qt-assignment-summary-label", text: label });
      }
      line.setAttr("role", "group");
      line.setAttr("aria-label", t("assignments-view_0024", { counts: counts.join(", ") }));
    }
    const actions = root.createDiv({ cls: "qt-row qt-assignment-actions" });
    actions.createEl("button", { text: t("assignments-view_0007"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.openNew());
    actions.createEl("button", { text: t("assignments-view_0008") }).addEventListener("click", () => p.openSettings());

    if (empty) {
      this.renderOnboarding(root);
      el.scrollTop = top;
      return;
    }

    const work = stats.workload;
    const showWorkload = !!(work && work.total);
    const showGpa = stats.gpa !== null || stats.courses.length > 0;
    if (showWorkload || showGpa) {
      const overview = root.createDiv({ cls: "qt-assignment-overview" });
      let cards = 0;
      if (showWorkload) {
        const card = overview.createDiv({ cls: "qt-assignment-workload" });
        card.createDiv({ cls: "qt-today-kicker", text: t("assignments-view_0009") });
        const row = card.createDiv({ cls: "qt-assignment-workload-stats" });
        const stat = (label, value, alert) => {
          const box = row.createDiv({ cls: `qt-assignment-workload-stat${alert ? " is-alert" : ""}` });
          box.createDiv({ cls: "qt-assignment-workload-value", text: value });
          box.createDiv({ cls: "qt-assignment-workload-label", text: label });
        };
        stat("Today", formatEstimate(work.todayMinutes) || "0m", false);
        stat("Next 7 days", formatEstimate(work.weekMinutes) || "0m", false);
        stat("Overdue", work.overdueMinutes ? formatEstimate(work.overdueMinutes) : "None", work.overdueMinutes > 0);
        cards++;
      }
      if (showGpa) {
        const card = overview.createDiv({ cls: "qt-assignment-gpa" });
        card.createDiv({ cls: "qt-today-kicker", text: t("assignments-view_0010") });
        card.createDiv({ cls: "qt-assignment-gpa-value", text: stats.gpa === null ? "—" : String(stats.gpa.toFixed(2)) });
        const copy = card.createDiv({ cls: "qt-assignment-gpa-copy" });
        copy.createDiv({
          cls: "qt-today-meta",
          text:
            stats.gpa === null
              ? "No graded work yet. Add a score to an assignment to calculate GPA."
              : `${stats.gradedCourses} graded course${stats.gradedCourses === 1 ? "" : "s"} · ${stats.credits} credits · unweighted ${stats.unweightedGpa.toFixed(2)}`,
        });
        cards++;
      }
      if (cards === 1) overview.addClass("is-single");
    }

    root.createEl("h3", { cls: "qt-today-section", text: t("assignments-view_0011") });
    if (!stats.courses.length) {
      const card = root.createDiv({ cls: "qt-assignment-empty qt-assignment-courses-empty" });
      card.createDiv({ cls: "qt-today-title", text: t("assignments-view_0012") });
      card.createDiv({ cls: "qt-today-meta", text: t("assignments-view_0013") });
    } else {
      const grid = root.createDiv({ cls: "qt-assignment-courses" });
      for (const course of stats.courses) this.renderCourse(grid, course);
    }

    root.createEl("h3", { cls: "qt-today-section", text: t("assignments-view_0014") });
    this.renderFilters(root);
    this.renderTasks(root, today, (count) => this.announceFilter(count));
    el.scrollTop = top;
  }

  renderOnboarding(root) {
    const card = root.createDiv({ cls: "qt-assignment-empty qt-assignment-courses-empty qt-assignment-onboarding" });
    card.createDiv({ cls: "qt-today-kicker", text: t("assignments-view_0015") });
    card.createEl("h3", { text: t("assignments-view_0016") });
    card.createDiv({
      cls: "qt-today-meta",
      text: t("assignments-view_0017"),
    });
    const steps = card.createDiv({ cls: "qt-assignment-onboarding-steps" });
    for (const [number, title, copy] of [
      ["01", "Capture the work", "Add a course, due date and estimate for each assignment."],
      ["02", "Record the score", "A scored assignment feeds the course grade and GPA immediately."],
      ["03", "Set the target", "Add credits and a final weight under Assignment settings to plan the final."],
    ]) {
      const step = steps.createDiv({ cls: "qt-assignment-onboarding-step" });
      step.createSpan({ cls: "qt-assignment-onboarding-step-number", text: number });
      step.createDiv({ cls: "qt-assignment-onboarding-step-title", text: title });
      step.createDiv({ cls: "qt-assignment-onboarding-step-copy", text: copy });
    }
  }

  renderFilters(root) {
    const row = root.createDiv({
      cls: "qt-row qt-small-row qt-assignment-filters qt-segmented",
      attr: { role: "group", "aria-label": t("assignments-view_0018") },
    });
    for (const [id, label] of [["open", "Open"], ["all", "All"], ["graded", "Graded"]]) {
      const button = row.createEl("button", { text: label, cls: this.filter === id ? "is-active" : "" });
      button.setAttr("aria-pressed", this.filter === id ? "true" : "false");
      button.addEventListener("click", () => {
        this.filter = id;
        this.render();
      });
    }
  }

  renderCourse(parent, course) {
    const p = this.plugin;
    const card = parent.createDiv({ cls: "qt-assignment-course" });
    const head = card.createDiv({ cls: "qt-assignment-course-head" });
    const name = head.createDiv({ cls: "qt-assignment-course-name" });
    name.createDiv({ cls: "qt-today-title", text: course.course });
    name.createDiv({ cls: "qt-today-meta", text: t("assignments-view_0025", { credits: tp("assignments-view_0026", course.credits), graded: course.graded, total: course.total }) });
    const grade = head.createDiv({ cls: "qt-assignment-course-grade" });
    grade.createDiv({ cls: "qt-assignment-letter", text: course.letter });
    grade.createDiv({ cls: "qt-today-meta", text: numberText(course.current) });

    const bars = card.createDiv({ cls: "qt-assignment-categories" });
    for (const cat of course.categories.filter((c) => c.assignments || c.weight > 0)) {
      const line = bars.createDiv({ cls: "qt-assignment-category" });
      line.createSpan({ cls: "qt-assignment-category-name", text: `${cat.label} ${cat.weight}%` });
      line.createSpan({ cls: "qt-assignment-category-score", text: cat.percent === null ? "—" : numberText(cat.percent) });
      if (cat.graded < cat.assignments) line.createSpan({ cls: "qt-toggle-hint", text: t("assignments-view_0027", { count: cat.assignments - cat.graded }) });
    }

    let targetText = t("assignments-view_0034", { target: course.target, finalWeight: course.finalWeight });
    let targetClass = "qt-assignment-target";
    if (course.current !== null && course.neededFinal === null) {
      targetText = `Target ${course.target}% · set a final weight below 100% to calculate the final score.`;
    } else if (course.neededFinal !== null && course.neededFinal <= 0) {
      targetText = `Target ${course.target}% already secured. Current ${numberText(course.current)} with a final worth ${course.finalWeight}%.`;
      targetClass += " is-secured";
    } else if (course.neededFinal !== null) {
      targetText = `Target ${course.target}% · final worth ${course.finalWeight}% · you need ${numberText(course.neededFinal)} on the final.`;
      if (course.neededFinal > 100) targetClass += " is-hard";
    }
    card.createDiv({ cls: targetClass, text: targetText });

    const actions = card.createDiv({ cls: "qt-row qt-small-row qt-assignment-course-actions" });
    if (p.mcqEnabled()) {
      actions.createEl("button", { text: t("assignments-view_0019") }).addEventListener("click", () => p.practiceWith({ course: [course.course] }, "smart"));
    }
    actions.createEl("button", { text: t("assignments-view_0020"), cls: "qt-link" }).addEventListener("click", () => this.openNew({ course: course.course }));
  }

  announceFilter(count) {
    const noun = this.filter === "all" ? "assignment" : `${this.filter} assignment`;
    const text = count
      ? `Showing ${count} ${noun}${count === 1 ? "" : "s"}.`
      : `No ${this.filter} assignments.`;
    if (text === this.announceText) return;
    this.announceText = text;
    if (this.announceEl) this.announceEl.setText(text);
  }

  renderTasks(root, today, announce) {
    const p = this.plugin;
    const all = p.getAssignments();
    const rows = all
      .filter((a) => this.filter === "all" || (this.filter === "graded" ? a.percent !== null : a.open))
      .sort((a, b) => {
        if (a.open !== b.open) return a.open ? -1 : 1;
        return (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99") || a.title.localeCompare(b.title);
      });
    if (typeof announce === "function") announce(rows.length);
    if (!rows.length) {
      const card = root.createDiv({ cls: "qt-assignment-empty" });
      card.createDiv({ cls: "qt-today-meta", text: this.filter === "graded" ? "No graded assignments yet." : "No open tasks. Add an assignment or switch to All." });
      return;
    }
    const list = root.createDiv({ cls: "qt-assignment-tasks" });
    for (const a of rows) {
      const state = dueState(a, today);
      const row = list.createDiv({ cls: `qt-assignment-task is-${state.id}` });
      const main = row.createDiv({ cls: "qt-assignment-task-main" });
      main.createDiv({ cls: "qt-assignment-task-title", text: a.title });
      main.createDiv({
        cls: "qt-assignment-task-meta",
        text: [a.course, a.typeLabel, a.due ? state.label : t("assignments-view_0021"), a.estimate ? `~${formatEstimate(a.estimate)}` : "", a.percent === null ? "" : numberText(a.percent)].filter(Boolean).join(" · "),
      });
      row.createSpan({ cls: `qt-assignment-status is-${a.status}`, text: a.statusLabel });
      const buttons = row.createDiv({ cls: "qt-assignment-task-actions" });
      const openButton = buttons.createEl("button", { text: t("assignments-view_0022"), cls: "qt-link" });
      openButton.setAttr("aria-label", t("assignments-view_0028", { title: a.title }));
      openButton.addEventListener("click", () => p.openAssignmentNote(a));
      if (a.open) {
        const doneButton = buttons.createEl("button", { text: t("assignments-view_0023") });
        doneButton.setAttr("aria-label", t("assignments-view_0029", { title: a.title }));
        doneButton.addEventListener("click", async () => {
          try {
            await p.setAssignmentStatus(a, "submitted");
            this.render();
          } catch (e) {
            new Notice((e && e.message) || t("assignments-view_0035"));
          }
        });
      }
      const gradeButton = buttons.createEl("button", { text: a.percent === null ? t("assignments-view_0030") : t("assignments-view_0031") });
      gradeButton.setAttr("aria-label", a.percent === null ? t("assignments-view_0032", { title: a.title }) : t("assignments-view_0033", { title: a.title }));
      gradeButton.addEventListener("click", () => this.edit(a));
    }
  }

  openNew(options) {
    new AssignmentModal(this.app, this.plugin, options || {}, () => this.render()).open();
  }

  edit(assignment) {
    new AssignmentModal(this.app, this.plugin, { assignment }, () => this.render()).open();
  }
}

module.exports = { VIEW_TYPE_ASSIGNMENTS, AssignmentsView };
