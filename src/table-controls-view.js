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

/** Spoken names for the labels that carry an arrow or a symbol. */
const SPOKEN_LABELS = {
  "Row ↓": "Move row down",
  "Row ↑": "Move row up",
  "Column →": "Move column right",
  "Column ←": "Move column left",
  "Sort ↑": "Sort ascending",
  "Sort ↓": "Sort descending",
  "Σ formulas": "Sum formulas",
};

/** Button groups, in the upstream order (Align, Move, Edit, Sort, More). */
const TABLE_CONTROL_GROUPS = [
  {
    label: t("table-controls-view_0001"),
    actions: [
      ["tables-align-left", "Left"],
      ["tables-align-center", "Center"],
      ["tables-align-right", "Right"],
    ],
  },
  {
    label: t("table-controls-view_0002"),
    actions: [
      ["tables-move-row-down", "Row ↓"],
      ["tables-move-row-up", "Row ↑"],
      ["tables-move-column-right", "Column →"],
      ["tables-move-column-left", "Column ←"],
      ["tables-transpose", "Transpose"],
    ],
  },
  {
    label: t("table-controls-view_0003"),
    actions: [
      ["tables-insert-row-above", "Row above"],
      ["tables-insert-row-below", "Row below"],
      ["tables-insert-column-left", "Column left"],
      ["tables-insert-column-right", "Column right"],
      ["tables-delete-row", "Delete row"],
      ["tables-delete-column", "Delete column"],
    ],
  },
  {
    label: t("table-controls-view_0004"),
    actions: [
      ["tables-sort-asc", "Sort ↑"],
      ["tables-sort-desc", "Sort ↓"],
      ["tables-formulas", "Σ formulas"],
    ],
  },
  {
    label: t("table-controls-view_0005"),
    actions: [
      ["tables-format", "Format table"],
      ["tables-export-csv", "CSV"],
      ["tables-escape", "Leave table"],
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
        ? `In a table: ${context.table.rows.length} rows × ${context.table.columns} columns.`
        : "Put the cursor in a table, then use these buttons."
    );
    for (const group of TABLE_CONTROL_GROUPS) {
      const row = root.createDiv({ cls: "qt-table-controls-row", attr: { role: "group", "aria-label": group.label } });
      const label = row.createSpan({ cls: "qt-table-controls-label", text: group.label });
      // The group already carries the name, so the visible caption is not read twice.
      label.setAttr("aria-hidden", "true");
      const buttons = row.createDiv({ cls: "qt-table-controls-buttons" });
      for (const entry of group.actions) {
        const id = entry[0];
        const label = entry[1];
        const button = buttons.createEl("button", { cls: "qt-table-controls-button", text: label });
        button.setAttribute("type", "button");
        // Plain labels are their own name; the glyph buttons spell the arrow out.
        if (SPOKEN_LABELS[label]) button.setAttribute("aria-label", SPOKEN_LABELS[label]);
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
