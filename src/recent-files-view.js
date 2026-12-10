"use strict";
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_RECENT_FILES } = require("./constants");
const recentFiles = require("./recent-files");
const { t, tp } = require("./strings");

/*
 * Recent Files view. Obsidian already knows the last opened files, so this
 * view reuses `workspace.getLastOpenFiles()` and adds local pinning, search
 * and a folder path. It does not maintain a second history.
 */
class RecentFilesView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.query = "";
    this.pinnedOnly = false;
  }

  getViewType() {
    return VIEW_TYPE_RECENT_FILES;
  }

  getDisplayText() {
    return t("recent-files-view_0003");
  }

  getIcon() {
    return "history";
  }

  /**
   * This view keeps no per-leaf state. ItemView's default state names a `file`
   * the view never sets, so an empty state is the honest answer.
   */
  getState() {
    return {};
  }

  setState() {}

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  settings() {
    return recentFiles.normalizeRecentFiles(this.plugin && this.plugin.settings ? this.plugin.settings.recentFiles : null);
  }

  /** Obsidian's own recents first; a vault mtime sort is the fallback. */
  paths() {
    const app = this.app || {};
    const workspace = app.workspace || {};
    if (typeof workspace.getLastOpenFiles === "function") {
      const list = workspace.getLastOpenFiles();
      if (Array.isArray(list) && list.length) return list.slice();
    }
    const files = app.vault && typeof app.vault.getMarkdownFiles === "function" ? app.vault.getMarkdownFiles() : [];
    return files
      .slice()
      .sort((a, b) => {
        const am = Number(a && a.stat && a.stat.mtime) || 0;
        const bm = Number(b && b.stat && b.stat.mtime) || 0;
        return bm - am || String(a.path).localeCompare(String(b.path));
      })
      .map((file) => file.path);
  }

  info() {
    const app = this.app || {};
    const files = app.vault && typeof app.vault.getMarkdownFiles === "function" ? app.vault.getMarkdownFiles() : [];
    const map = {};
    for (const file of files) {
      const stat = file && file.stat ? file.stat : {};
      map[file.path] = { mtime: Number(stat.mtime) || 0, size: Number(stat.size) || 0 };
    }
    return map;
  }

  /** Give focus to the rebuilt control whose key the click asked for. */
  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  render(focusKey) {
    if (!this.contentEl) return;
    this.focusKey = focusKey || "";
    this.contentEl.empty();
    this.contentEl.addClass("qt-recent");
    const head = this.contentEl.createDiv({ cls: "qt-recent-head" });
    head.createEl("h3", { text: t("recent-files-view_0003") });
    head.createEl("button", { text: t("recent-files-view_0004"), cls: "qt-recent-refresh" }).addEventListener("click", () => this.render());

    const controls = this.contentEl.createDiv({ cls: "qt-recent-controls" });
    const search = controls.createEl("input", {
      cls: "qt-recent-search",
      attr: {
        type: "search",
        placeholder: t("recent-files-view_0005"),
        "aria-label": t("recent-files-view_0006"),
        name: "qt-recent-filter",
        autocomplete: "off",
      },
    });
    search.value = this.query;
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderRows(list, rows);
    });
    const pinFilter = controls.createEl("button", {
      cls: `qt-recent-filter${this.pinnedOnly ? " mod-cta" : ""}`,
      text: this.pinnedOnly ? t("recent-files-view_0014") : t("recent-files-view_0015"),
      attr: { "aria-pressed": this.pinnedOnly ? "true" : "false", title: t("recent-files-view_0016") },
    });
    pinFilter.addEventListener("click", () => {
      this.pinnedOnly = !this.pinnedOnly;
      this.render("focus:pin-filter");
    });
    this.claimFocus("focus:pin-filter", pinFilter);

    const rows = recentFiles.recentRows(this.paths(), this.info(), {
      pinned: this.settings().pinned,
      limit: this.settings().limit,
      now: Date.now(),
    });
    const list = this.contentEl.createDiv({ cls: "qt-recent-list" });
    this.renderRows(list, rows);
    this.contentEl.createDiv({
      cls: "qt-recent-note",
      text: t("recent-files-view_0007"),
    });
  }

  renderRows(list, rows) {
    if (!list) return;
    list.empty();
    const visible = recentFiles.filterRecentRows(rows, this.query, this.pinnedOnly);
    if (!visible.length) {
      list.createDiv({
        cls: "qt-recent-empty",
        text: this.pinnedOnly ? t("recent-files-view_0017") : this.query ? t("recent-files-view_0018") : t("recent-files-view_0019"),
      });
      return;
    }
    for (const row of visible) {
      const item = list.createDiv({ cls: `qt-recent-row${row.pinned ? " is-pinned" : ""}` });
      const where = row.folder ? t("recent-files-view_0008", { folder: row.folder }) : "";
      const open = item.createEl("button", { cls: "qt-recent-open", attr: { "aria-label": t("recent-files-view_0009", { name: row.name, where }) } });
      open.createSpan({ cls: "qt-recent-name", text: row.name });
      open.createSpan({ cls: "qt-recent-sep", text: "·", attr: { "aria-hidden": "true" } });
      open.createSpan({ cls: "qt-recent-path", text: row.folder || t("recent-files-view_0010") });
      const meta = item.createDiv({ cls: "qt-recent-meta" });
      if (row.relative) meta.createSpan({ cls: "qt-recent-age", text: row.relative });
      const pinWord = row.pinned ? t("recent-files-view_0012") : t("recent-files-view_0013");
      const pin = item.createEl("button", {
        cls: "qt-recent-pin",
        text: pinWord,
        attr: { "aria-label": t("recent-files-view_0011", { action: pinWord, name: row.name }) },
      });
      open.addEventListener("click", () => this.openRow(row.path));
      pin.addEventListener("click", () => this.togglePin(row.path));
    }
  }

  /** Named openRow, not open: View.open() is Obsidian's own lifecycle method. */
  openRow(path) {
    const app = this.app || {};
    const file = app.vault && typeof app.vault.getAbstractFileByPath === "function" ? app.vault.getAbstractFileByPath(path) : null;
    if (!file) {
      new Notice(t("recent-files-view_0001", { path }));
      return;
    }
    const leaf = app.workspace && typeof app.workspace.getLeaf === "function" ? app.workspace.getLeaf("tab") : null;
    if (!leaf || typeof leaf.openFile !== "function") {
      new Notice(t("recent-files-view_0002"));
      return;
    }
    leaf.openFile(file);
  }

  togglePin(path) {
    const settings = this.settings();
    const pinned = recentFiles.togglePinned(settings.pinned, path, settings.limit);
    if (this.plugin && typeof this.plugin.updateRecentFiles === "function") {
      this.plugin.updateRecentFiles({ pinned });
    } else if (this.plugin && this.plugin.settings) {
      this.plugin.settings.recentFiles = { ...settings, pinned };
    }
    this.render();
  }
}

module.exports = { RecentFilesView };
