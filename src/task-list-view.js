"use strict";
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_TASK_LIST } = require("./constants");
const { localDate, str } = require("./util");
const { formatTaskTime, previewTaskEntry } = require("./task-dates");
const { agendaSections, compareStudyTasks, isHighPriority, normalizeStudyTasks, taskSummary } = require("./study-workspace");
const { taskIcon, paintStarButton, iconPill } = require("./view-helpers");
const { t, tp, currentLanguage } = require("./strings");
const { localeFor } = require("./date-format");

/*
 * The sidebar task list: the same local `studyTasks` rows the Study Workspace
 * Tasks tab owns, in a compact pane-sized board. Rows can be tagged, and a tag
 * doubles as a filter. It never writes to a note.
 */
class TaskListView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tagFilter = "";
    this.tagEditor = "";
  }

  getViewType() {
    return VIEW_TYPE_TASK_LIST;
  }

  getDisplayText() {
    return t("view-titles_0001");
  }

  getIcon() {
    return "list-checks";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  tasks() {
    const data = this.plugin.settings.studyTasks;
    return data && Array.isArray(data.tasks) ? data.tasks : [];
  }

  tagsOf(task) {
    return task && Array.isArray(task.tags) ? task.tags : [];
  }

  /** High priority first, then open work by due date, then completed work. */
  ordered(tasks) {
    return tasks
      .slice()
      .sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1) || compareStudyTasks(a, b));
  }

  /** A due date in the reader's language; the ISO key stays the fallback. */
  dueDateLabel(key) {
    const [year, month, day] = String(key || "").split("-").map(Number);
    if (!year || !month || !day) return String(key || "");
    try {
      return new Intl.DateTimeFormat(localeFor(currentLanguage()), { month: "short", day: "numeric" }).format(new Date(year, month - 1, day));
    } catch (error) {
      return String(key);
    }
  }

  dueLabel(due, today, time) {
    const clock = formatTaskTime(time);
    const clockSuffix = clock ? ` · ${clock}` : "";
    const label = this.dueDateLabel(due);
    if (due < today) return t("task-list-view_0054", { label, clockSuffix });
    if (due === today) return t("task-list-view_0055", { clockSuffix });
    return t("task-list-view_0056", { label, clockSuffix });
  }


  /**
   * A repaint keeps the reader's place: completing a task deep in a long list
   * used to jump back to the top, because the pane is emptied first.
   */
  render() {
    const el = this.contentEl;
    const scrolled = Number(el.scrollTop) || 0;
    this.paint(el);
    if (scrolled) el.scrollTop = scrolled;
  }

  paint(el) {
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-task-list" });

    if (!this.plugin.studyTasksEnabled()) {
      const card = root.createDiv({ cls: "qt-task-list-empty" });
      card.createEl("h3", { text: t("task-list-view_0003") });
      card.createDiv({ cls: "qt-task-list-meta", text: t("task-list-view_0004") });
      card.createEl("button", { text: t("task-list-view_0005"), cls: "mod-cta" }).addEventListener("click", () => this.plugin.openSettings());
      return;
    }

    const tasks = this.tasks();
    const today = localDate();
    const summary = taskSummary(tasks, today);

    const head = root.createDiv({ cls: "qt-task-list-head" });
    const titlebar = head.createDiv({ cls: "qt-task-list-titlebar" });
    titlebar.createEl("h2", { text: t("task-list-view_0006") });
    titlebar.createSpan({ cls: "qt-task-list-badge", text: `${summary.open}/${summary.total}`, attr: { "aria-hidden": "true" } });
    // The badge shows "3/7"; assistive technology gets the sentence instead.
    titlebar.createSpan({ cls: "qt-sr-only", text: tp("task-list-view_0032", summary.total, { open: summary.open }) });
    const agenda = this.plugin.settings.studyTasks.agenda === true;
    const layout = titlebar.createDiv({ cls: "qt-task-list-layout", attr: { role: "group", "aria-label": t("task-list-view_0007") } });
    for (const [id, key] of [["list", "task-list-view_0052"], ["agenda", "task-list-view_0053"]]) {
      const active = (id === "agenda") === agenda;
      const tab = layout.createEl("button", {
        cls: `qt-task-list-layout-tab${active ? " is-active" : ""}`,
        text: t(key), // i18n-allow-dynamic: key is always one of the two layout-tab literals above
        attr: { "aria-pressed": active ? "true" : "false" },
      });
      tab.addEventListener("click", async () => {
        this.plugin.settings.studyTasks = normalizeStudyTasks({ ...this.plugin.settings.studyTasks, agenda: id === "agenda" });
        await this.plugin.save();
        this.render();
      });
    }

    const sub = head.createDiv({ cls: "qt-task-list-sub" });
    sub.createDiv({
      cls: "qt-task-list-count",
      text: t("task-list-view_0033", { open: summary.open, overdue: summary.overdue, dueToday: summary.dueToday }),
    });
    sub
      .createEl("button", { text: t("task-list-view_0008"), cls: "qt-link qt-task-list-open" })
      .addEventListener("click", () => this.plugin.activateStudyWorkspace("tasks"));
    sub
      .createEl("button", { text: t("task-list-view_0009"), cls: "qt-link qt-task-list-open", attr: { title: t("task-list-view_0051") } })
      .addEventListener("click", async () => {
        try {
          const result = await this.plugin.syncStudyTasksToNote();
          new Notice(tp("task-list-view_0034", result.open, { path: result.path }));
        } catch (error) {
          new Notice(t("task-list-view_0001"));
        }
        this.render();
      });

    const form = root.createDiv({ cls: "qt-task-list-add" });
    const top = form.createDiv({ cls: "qt-task-list-top" });
    const title = top.createEl("input", {
      type: "text",
      cls: "qt-input qt-task-list-new",
      attr: { placeholder: t("task-list-view_0010"), "aria-label": t("task-list-view_0011"), name: "qt-task-title", autocomplete: "off" },
    });
    const addRow = form.createDiv({ cls: "qt-task-list-add-row" });
    const due = addRow.createEl("input", {
      type: "date",
      cls: "qt-input qt-task-list-date",
      attr: { "aria-label": t("task-list-view_0012"), title: t("task-list-view_0064"), name: "qt-task-due" },
    });
    const tags = addRow.createEl("input", {
      type: "text",
      cls: "qt-input qt-task-list-new-tags",
      attr: { placeholder: t("task-list-view_0013"), "aria-label": t("task-list-view_0014"), title: t("task-list-view_0065"), name: "qt-task-tags", autocomplete: "off" },
    });
    // The add row can make the next task high priority; normal stays the default.
    let addHigh = false;
    const priority = addRow.createEl("button", {
      cls: "qt-task-list-add-priority",
      attr: {
        "aria-label": t("task-list-view_0015"),
        "aria-pressed": "false",
        title: t("task-list-view_0066"),
      },
    });
    const paintAddPriority = (active) => {
      priority.empty();
      taskIcon(priority, "star", "qt-task-ic");
      priority.createSpan({ text: t("task-list-view_0016") });
      priority.toggleClass("is-active", active);
      priority.setAttribute("aria-pressed", active ? "true" : "false");
    };
    paintAddPriority(false);
    priority.addEventListener("click", () => {
      addHigh = !addHigh;
      paintAddPriority(addHigh);
      if (typeof updatePreview === "function") updatePreview();
    });
    const add = async () => {
      if (!String(title.value || "").trim()) {
        // Explain the no-op instead of returning silently.
        preview.setText(t("task-list-view_0002"));
        if (typeof title.focus === "function") title.focus();
        return;
      }
      const task = await this.plugin.addStudyTask({
        title: title.value,
        due: due.value,
        tags: tags.value,
        priority: addHigh ? "high" : "",
      });
      if (!task) return;
      // Keep the cursor in the box so the next task needs no mouse, like Deadline.
      this.focusNewAfterRender = true;
      this.render();
    };
    top.createEl("button", { text: t("task-list-view_0017"), cls: "mod-cta qt-task-list-add-button" }).addEventListener("click", add);
    for (const field of [title, tags]) {
      field.addEventListener("keydown", (event) => {
        if (!event || event.key !== "Enter") return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        add();
      });
    }
    const preview = form.createDiv({ cls: "qt-task-list-preview", attr: { "aria-live": "polite" } });
    let previewText = "";
    const updatePreview = () => {
      const draft = previewTaskEntry(title.value, new Date(), { due: due.value });
      const name = (draft.title || title.value).trim();
      if (!name) {
        if (previewText) preview.setText("");
        previewText = "";
        return;
      }
      const bits = [t("task-list-view_0058", { name })];
      if (draft.due) bits.push(t("task-list-view_0059", { date: this.dueDateLabel(draft.due) }));
      if (draft.time) bits.push(formatTaskTime(draft.time));
      if (draft.repeat) bits.push(t("task-list-view_0060", { repeat: repeatWord(draft.repeat === "weekday" ? "weekdays" : draft.repeat) }));
      if (tags.value.trim()) bits.push(t("task-list-view_0061", { tags: tags.value.trim() }));
      if (addHigh) bits.push(t("task-list-view_0062"));
      const next = bits.join(" · ");
      // The live region only rewrites when the sentence changed, not per key.
      if (next === previewText) return;
      previewText = next;
      preview.setText(next);
    };
    for (const field of [title, due, tags]) field.addEventListener("input", updatePreview);
    updatePreview();
    root.createDiv({ cls: "qt-task-list-hint", text: t("task-list-view_0018") });
    if (this.focusNewAfterRender) {
      this.focusNewAfterRender = false;
      if (typeof title.focus === "function") title.focus();
    }

    const tagNames = [];
    for (const task of tasks) {
      for (const tag of this.tagsOf(task)) {
        if (!tagNames.some((name) => name.toLowerCase() === tag.toLowerCase())) tagNames.push(tag);
      }
    }
    tagNames.sort((a, b) => a.localeCompare(b));
    if (this.tagFilter && !tagNames.includes(this.tagFilter)) this.tagFilter = "";

    let visible = tasks;
    if (this.tagFilter) visible = tasks.filter((task) => this.tagsOf(task).includes(this.tagFilter));

    if (tagNames.length) {
      const filters = root.createDiv({ cls: "qt-task-list-filters" });
      for (const tag of tagNames) {
        const chip = filters.createEl("button", {
        cls: "qt-task-chip qt-task-filter",
        text: t("task-list-view_0019", { tag }),
        attr: { "aria-label": tag === this.tagFilter ? t("task-list-view_0067") : t("task-list-view_0068", { tag }) },
      });
        if (tag === this.tagFilter) chip.addClass("is-active");
        chip.setAttr("aria-pressed", tag === this.tagFilter ? "true" : "false");
        chip.setAttr("title", tag === this.tagFilter ? t("task-list-view_0067") : t("task-list-view_0068", { tag }));
        chip.addEventListener("click", () => {
          this.tagFilter = this.tagFilter === tag ? "" : tag;
          this.render();
        });
      }
      if (this.tagFilter) {
        filters
          .createEl("button", { cls: "qt-link qt-task-list-filter-clear", text: t("task-list-view_0020") })
          .addEventListener("click", () => {
            this.tagFilter = "";
            this.render();
          });
      }
    }

    if (!tasks.length) {
      root.createDiv({ cls: "qt-task-list-empty", text: t("task-list-view_0021") });
      return;
    }
    if (!visible.length) {
      root.createDiv({ cls: "qt-task-list-empty qt-task-list-blank", text: t("task-list-view_0035", { tag: this.tagFilter }) });
      return;
    }

    if (agenda) {
      this.renderAgenda(root, visible, today);
      return;
    }
    const list = root.createDiv({ cls: "qt-task-list-rows" });
    for (const task of this.ordered(visible)) this.renderRow(list, task, today);
  }

  renderRow(list, task, today) {
    const row = list.createDiv({ cls: "qt-task-list-row" });
    const overdue = !task.done && task.due && task.due < today;
    const dueToday = !task.done && task.due && task.due === today;
    if (task.done) row.addClass("is-done");
    else if (overdue) row.addClass("is-overdue");
    else if (dueToday) row.addClass("is-today");

    const checkWrap = row.createEl("label", { cls: "qt-task-check-wrap" });
    const box = checkWrap.createEl("input", {
      type: "checkbox",
      cls: "qt-task-check",
      attr: { "aria-label": task.done ? t("task-list-view_0042", { title: task.title }) : t("task-list-view_0043", { title: task.title }) },
    });
    box.checked = !!task.done;
    box.addEventListener("change", () => this.toggle(task));

    const main = row.createDiv({ cls: "qt-task-list-main" });
    main.createDiv({ cls: "qt-task-list-title", text: task.title });

    const meta = main.createDiv({ cls: "qt-task-list-meta" });
    if (task.course) meta.createSpan({ cls: "qt-task-pill qt-task-course", text: task.course });
    const due = meta.createSpan({
      cls: "qt-task-pill qt-task-due",
      text: task.due ? this.dueLabel(task.due, today, task.time) : formatTaskTime(task.time) || t("task-list-view_0057"),
    });
    if (overdue) due.addClass("is-overdue");
    else if (dueToday) due.addClass("is-today");
    if (isHighPriority(task)) iconPill(meta, "qt-task-pill qt-task-high", "star", t("task-list-view_0063"));
    const repeatName = task.repeat === "weekday" ? "weekdays" : task.repeat;
    if (repeatName) iconPill(meta, "qt-task-pill qt-task-repeat", "repeat", repeatWord(repeatName));
    if (task.source === "exam") meta.createSpan({ cls: "qt-task-pill qt-task-source", text: t("task-list-view_0022") });

    const tags = this.tagsOf(task);
    for (const tag of tags) {
      const chip = meta.createEl("button", {
        cls: "qt-task-chip qt-task-row-chip",
        text: t("task-list-view_0023", { tag }),
        attr: { "aria-label": t("task-list-view_0024", { tag }), "aria-pressed": tag === this.tagFilter ? "true" : "false" },
      });
      if (tag === this.tagFilter) chip.addClass("is-active");
      chip.setAttr("title", t("task-list-view_0029", { tag }));
      chip.addEventListener("click", () => {
        this.tagFilter = this.tagFilter === tag ? "" : tag;
        this.render();
      });
    }
    const edit = meta.createEl("button", { cls: "qt-task-tag-edit", text: "" });
    taskIcon(edit, "plus", "qt-task-ic");
    if (!tags.length) edit.createSpan({ text: t("task-list-view_0025") });
    edit.setAttr("aria-label", t("task-list-view_0031", { title: task.title }));
    edit.setAttr("title", t("task-list-view_0030"));
    edit.addEventListener("click", () => {
      this.tagEditor = this.tagEditor === task.id ? "" : task.id;
      this.render();
    });

    if (this.tagEditor === task.id) {
      const input = meta.createEl("input", {
        type: "text",
        cls: "qt-input qt-task-tag-input",
        attr: { "aria-label": t("task-list-view_0036", { title: task.title }), placeholder: t("task-list-view_0026") },
      });
      input.value = tags.join(", ");
      const save = async () => {
        await this.plugin.updateStudyTask(task.id, { tags: input.value });
        if (this.tagEditor === task.id) this.tagEditor = "";
        this.render();
      };
      // Escape must not save through the blur it causes when the pane repaints.
      let cancelled = false;
      input.addEventListener("keydown", async (event) => {
        if (!event) return;
        if (event.key === "Enter") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          await save();
        } else if (event.key === "Escape") {
          cancelled = true;
          this.tagEditor = "";
          this.render();
        }
      });
      input.addEventListener("blur", () => {
        if (cancelled) return;
        save();
      });
    }

    const actions = row.createDiv({ cls: "qt-task-list-actions" });
    const star = actions.createEl("button", {
      cls: "qt-task-list-star",
      attr: {
        "aria-label": isHighPriority(task) ? t("task-list-view_0069", { title: task.title }) : t("task-list-view_0070", { title: task.title }),
        title: isHighPriority(task) ? t("task-list-view_0071") : t("task-list-view_0072"),
      },
    });
    paintStarButton(star, isHighPriority(task));
    star.addEventListener("click", async () => {
      const high = isHighPriority(task);
      await this.plugin.updateStudyTaskWithUndo(
        task.id,
        { priority: high ? "" : "high" },
        () => this.render(),
        high ? t("task-list-view_0073", { title: task.title }) : t("task-list-view_0074", { title: task.title })
      );
    });
    const repeatName2 = task.repeat === "daily" ? "daily" : task.repeat === "weekday" ? "weekdays" : task.repeat === "weekly" ? "weekly" : "off";
    const repeat = actions.createEl("button", {
      cls: "qt-task-list-repeat",
      attr: { "aria-label": t("task-list-view_0037", { title: task.title, repeat: repeatWord(task.repeat || "off") }), title: t("task-list-view_0038") },
    });
    taskIcon(repeat, "repeat", "qt-task-ic");
    repeat.createSpan({ text: t("task-list-view_0027", { repeatName2: repeatWord(repeatName2) }) });
    repeat.addEventListener("click", async () => {
      const next = !task.repeat ? "daily" : task.repeat === "daily" ? "weekday" : task.repeat === "weekday" ? "weekly" : "";
      const name = next === "weekday" ? "weekdays" : next || "off";
      await this.plugin.updateStudyTaskWithUndo(task.id, { repeat: next }, () => this.render(), t("task-list-view_0046", { title: task.title, name: repeatWord(name) }));
    });
    const remove = actions.createEl("button", {
      cls: "qt-task-list-remove",
      text: "",
      attr: { "aria-label": t("task-list-view_0039", { title: task.title }), title: t("task-list-view_0040") },
    });
    taskIcon(remove, "x", "qt-task-ic");
    remove.addEventListener("click", async () => {
      // One click and no dialog; the notice's Undo is the way back, and the
      // Study Workspace queue goes through the same helper.
      await this.plugin.deleteStudyTaskWithUndo(task.id, () => this.render());
    });
  }

  renderAgenda(root, tasks, today) {
    const sections = agendaSections(tasks, today);
    if (!sections.length) {
      root.createDiv({ cls: "qt-task-list-empty", text: t("task-list-view_0028") });
      return;
    }
    const host = root.createDiv({ cls: "qt-task-list-agenda" });
    for (const section of sections) {
      host.createEl("h3", { cls: "qt-task-list-agenda-title", text: section.titleKey ? t(section.titleKey) : section.title }); // i18n-allow-dynamic: titleKey is always one of the study-workspace_agenda_* literals
      if (section.capped) {
        host.createDiv({ cls: "qt-task-list-meta", text: t("task-list-view_0041", { shown: section.tasks.length, total: section.total }) });
      }
      for (const task of section.tasks) this.renderRow(host, task, today);
    }
  }

  async toggle(task) {
    // Completing or reopening is one click, so it leaves the same eight-second
    // Undo every other task action does; a repeat's successor goes back too.
    const text = task.done ? t("task-list-view_0044", { title: task.title }) : t("task-list-view_0045", { title: task.title });
    await this.plugin.updateStudyTaskWithUndo(task.id, { done: !task.done }, () => this.render(), text);
  }
}

const REPEAT_WORD_KEYS = {
  daily: "task-list-view_0047",
  weekdays: "task-list-view_0048",
  weekly: "task-list-view_0049",
  off: "task-list-view_0050",
};

/** The repeat word in the reader's language; unknown values pass through. */
function repeatWord(value) {
  const key = REPEAT_WORD_KEYS[value] || null;
  return key ? t(key) : str(value); // i18n-allow-dynamic: key is always one of the REPEAT_WORD_KEYS literals above
}

module.exports = { TaskListView };
