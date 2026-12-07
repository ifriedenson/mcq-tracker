"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { errorDetail, str } = require("./util");
const { t, tp } = require("./strings");

class StudyStatusModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.items = [];
    this.query = "";
    this.course = "all";
    this.listEl = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("qt-status-modal");
    contentEl.createEl("h3", { text: t("study-status-modal_0001") });
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("study-status-modal_0002"),
    });

    this.items = this.plugin.studyStatusItems();
    if (!this.items.length) {
      contentEl.createDiv({
        cls: "qt-hint",
        text: t("study-status-modal_0003"),
      });
      this.addDone(contentEl);
      return;
    }

    const controls = contentEl.createDiv({ cls: "qt-status-controls" });
    const search = controls.createEl("input", {
      type: "search",
      cls: "qt-status-search",
      placeholder: t("study-status-modal_0004"),
      "aria-label": t("study-status-modal_0005"),
    });
    search.value = this.query;
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderRows();
    });

    const courses = [...new Set(this.items.map((item) => str(item.course).trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
    if (courses.length > 1) {
      const select = controls.createEl("select", { cls: "dropdown qt-status-course" });
      select.setAttribute("aria-label", t("study-status-modal_0018"));
      const all = select.createEl("option", { text: t("study-status-modal_0006") });
      all.value = "all";
      for (const course of courses) {
        const option = select.createEl("option", { text: course });
        option.value = course;
      }
      select.value = this.course;
      select.addEventListener("change", () => {
        this.course = select.value;
        this.renderRows();
      });
    }

    this.listEl = contentEl.createDiv({ cls: "qt-status-groups" });
    this.renderRows();
    this.addDone(contentEl);
  }

  addDone(container) {
    const done = container.createEl("button", { text: t("study-status-modal_0007"), cls: "qt-done" });
    done.addEventListener("click", () => this.close());
  }

  renderRows() {
    if (!this.listEl) return;
    this.listEl.empty();
    const query = this.query.trim().toLowerCase();
    const course = this.course;
    const visible = this.items.filter((item) => {
      if (course !== "all" && str(item.course) !== course) return false;
      if (!query) return true;
      return [item.title, item.type, item.course, item.deck, item.meta, item.summary]
        .map((value) => str(value).toLowerCase())
        .some((value) => value.includes(query));
    });

    if (!visible.length) {
      this.listEl.createDiv({ cls: "qt-hint", text: t("study-status-modal_0008") });
      return;
    }

    for (const [status, key] of [
      ["excluded", "study-status-modal_0011"],
      ["suspended", "study-status-modal_0012"],
      ["buried", "study-status-modal_0013"],
      ["known", "study-status-modal_0014"],
    ]) {
      const rows = visible.filter((item) => item.status === status);
      if (!rows.length) continue;
      this.listEl.createEl("h4", { text: `${t(key)} (${rows.length})` }); // i18n-allow-dynamic: key is always one of the status key literals above
      const list = this.listEl.createDiv({ cls: "qt-status-list" });
      for (const item of rows) {
        const row = list.createDiv({ cls: `qt-status-row qt-status-${status}` });
        const main = row.createDiv({ cls: "qt-status-main" });
        main.createDiv({ cls: "qt-status-title", text: str(item.title) });
        const bits = [item.type, item.meta, item.summary].filter(Boolean);
        main.createDiv({ cls: "qt-status-meta", text: bits.join(" · ") });

        const open = row.createEl("button", { text: t("study-status-modal_0009"), cls: "qt-link" });
        open.addEventListener("click", () => this.app.workspace.getLeaf("tab").openFile(item.file));

        const restore = row.createEl("button", { text: t("study-status-modal_0010"), cls: "mod-cta" });
        restore.addEventListener("click", () => this.restore(item, restore));
      }
    }
  }

  async restore(item, button) {
    if (!item || !item.file) return;
    if (button) button.disabled = true;
    try {
      await this.plugin.setStudyStatus(item.file, "active");
      const restoredTitle = str(item.title) || t("study-status-modal_0016");
      new Notice(t("study-status-modal_0015", { title: restoredTitle }));
      this.items = this.plugin.studyStatusItems();
      if (!this.items.length) {
        this.onOpen();
        return;
      }
      this.course = "all";
      this.renderRows();
    } catch (e) {
      if (button) button.disabled = false;
      new Notice(t("study-status-modal_0017", { detail: errorDetail(e) }), 9000);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { StudyStatusModal };
