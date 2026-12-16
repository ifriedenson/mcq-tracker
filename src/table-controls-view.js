"use strict";
/*
 * The docked table controls panel, mirroring the upstream plugin's sidebar.
 * Every button calls the plugin's own action runner, so the panel writes
 * through exactly the same path as the command palette and the table toolbar.
 */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_TABLE_CONTROLS } = require("./constants");
const { errorDetail, str } = require("./util");
const { focusFingerprint, focusMatches } = require("./view-helpers");
const { t, tp } = require("./strings");

/** Spoken names for the controls that carry an arrow or a symbol. */
const SPOKEN_KEY = {
  "tables-move-row-down": "table-controls-view_0028",
  "tables-move-row-up": "table-controls-view_0029",
  "tables-move-column-right": "table-controls-view_0030",
  "tables-move-column-left": "table-controls-view_0031",
  "tables-sort-asc": "table-controls-view_0032",
  "tables-sort-desc": "table-controls-view_0033",
  "tables-formulas": "table-controls-view_0034",
};

/** Button groups, in the upstream order (Align, Move, Edit, Sort, More). */
const TABLE_CONTROL_GROUPS = [
  {
    labelKey: "table-controls-view_0001",
    get label() { return t("table-controls-view_0001"); },
    actions: [
      ["tables-align-left", "table-controls-view_0008"],
      ["tables-align-center", "table-controls-view_0009"],
      ["tables-align-right", "table-controls-view_0010"],
    ],
  },
  {
    labelKey: "table-controls-view_0002",
    get label() { return t("table-controls-view_0002"); },
    actions: [
      ["tables-move-row-down", "table-controls-view_0011"],
      ["tables-move-row-up", "table-controls-view_0012"],
      ["tables-move-column-right", "table-controls-view_0013"],
      ["tables-move-column-left", "table-controls-view_0014"],
      ["tables-transpose", "table-controls-view_0015"],
    ],
  },
  {
    labelKey: "table-controls-view_0003",
    get label() { return t("table-controls-view_0003"); },
    actions: [
      ["tables-insert-row-above", "table-controls-view_0016"],
      ["tables-insert-row-below", "table-controls-view_0017"],
      ["tables-insert-column-left", "table-controls-view_0018"],
      ["tables-insert-column-right", "table-controls-view_0019"],
      ["tables-delete-row", "table-controls-view_0020"],
      ["tables-delete-column", "table-controls-view_0021"],
    ],
  },
  {
    labelKey: "table-controls-view_0004",
    get label() { return t("table-controls-view_0004"); },
    actions: [
      ["tables-sort-asc", "table-controls-view_0022"],
      ["tables-sort-desc", "table-controls-view_0023"],
      ["tables-formulas", "table-controls-view_0024"],
    ],
  },
  {
    labelKey: "table-controls-view_0005",
    get label() { return t("table-controls-view_0005"); },
    actions: [
      ["tables-format", "table-controls-view_0025"],
      ["tables-export-csv", "table-controls-view_0026"],
      ["tables-escape", "table-controls-view_0027"],
    ],
  },
];

class TableControlsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
  }

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  /** The panel's own content element, not the leaf's tab header. */
  host() {
    return this.containerEl && this.containerEl.children ? this.containerEl.children[1] || this.containerEl : this.containerEl;
  }

  wireFocusTracking(container) {
    if (this.focusWired || !container || typeof container.addEventListener !== "function") return;
    this.focusWired = true;
    container.addEventListener("focusin", (event) => {
      const print = focusFingerprint(event && event.target);
      if (print) this.focusPrint = print;
    });
  }

  restoreFocus(container, print) {
    if (!print) return;
    const hit = focusMatches(container, print, [])[0];
    if (hit && typeof hit.focus === "function") hit.focus();
  }

  getViewType() {
    return VIEW_TYPE_TABLE_CONTROLS;
  }

  getDisplayText() {
    return t("table-controls-view_0006");
  }

  getIcon() {
    return "table";
  }

  async onOpen() {
    this.draw();
  }

  /** Repaints the panel so a language switch re-renders it like any view. */
  render(focusKey) {
    return this.draw(focusKey);
  }

  /**
   * Rebuilds the panel and its status line from the cursor's table. The action
   * buttons run against the editor selection, so the panel is redrawn after
   * each press; the control that was pressed keeps the keyboard.
   */
  draw(focusKey) {
    const container = this.host();
    if (!container || typeof container.empty !== "function") return null;
    this.focusKey = focusKey || "";
    this.wireFocusTracking(container);
    const scroll = Number(container.scrollTop) || 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    const root = this.paint(container);
    if (scroll) container.scrollTop = scroll;
    if (!this.focusKey) this.restoreFocus(container, print);
    this.focusKey = "";
    return root;
  }

  paint(container) {
    container.empty();
    const root = container.createDiv({ cls: "qt-table-controls" });
    root.createEl("h3", { cls: "qt-table-controls-title", text: t("table-controls-view_0006") });
    const context = this.plugin && typeof this.plugin.activeTableContext === "function" ? this.plugin.activeTableContext() : null;
    const status = root.createEl("p", { cls: "qt-table-controls-status", attr: { role: "status", "aria-live": "polite" } });
    status.setText(
      context
        ? t("table-controls-view_0035", { rows: context.table.rows.length, columns: context.table.columns })
        : t("table-controls-view_0036")
    );
    for (const group of TABLE_CONTROL_GROUPS) {
      const row = root.createDiv({ cls: "qt-table-controls-row", attr: { role: "group", "aria-label": group.label } });
      const label = row.createSpan({ cls: "qt-table-controls-label", text: group.label });
      // The group already carries the name, so the visible caption is not read twice.
      label.setAttr("aria-hidden", "true");
      const buttons = row.createDiv({ cls: "qt-table-controls-buttons" });
      for (const entry of group.actions) {
        const id = entry[0];
        const label = t(entry[1]); // i18n-allow-dynamic: label key comes from the table above
        const button = buttons.createEl("button", { cls: "qt-table-controls-button", text: label });
        button.setAttribute("type", "button");
        // Plain labels are their own name; the glyph buttons spell the arrow out.
        if (SPOKEN_KEY[id]) button.setAttribute("aria-label", t(SPOKEN_KEY[id])); // i18n-allow-dynamic: spoken key comes from SPOKEN_KEY above
        button.setAttribute("data-qt-table-command", id);
        if (typeof button.addEventListener === "function") {
          button.addEventListener("click", () => {
            let pending = null;
            try {
              pending = this.plugin.runTableAction(id);
            } catch (error) {
              new Notice(t("table-controls-view_0007", { detail: errorDetail(error) }), 9000);
              return;
            }
            Promise.resolve(pending)
              .then((value) => {
                if (value && value.ok === false && value.message) new Notice(value.message);
                this.draw();
              })
              .catch((error) => new Notice(t("table-controls-view_0007", { detail: errorDetail(error) }), 9000));
          });
        }
      }
    }
    return root;
  }
}

module.exports = { TABLE_CONTROL_GROUPS, TableControlsView };
