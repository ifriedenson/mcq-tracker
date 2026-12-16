"use strict";
/*
 * The capability map as a view: what this add-on can do, in words that do not
 * assume Obsidian, with one button per row that starts the thing it names.
 * Follows the plugin's own view pattern: an ItemView painted once through
 * render(), text buttons as their own accessible names, and no icon-only
 * control without a label.
 */
const { ItemView } = require("obsidian");
const { VIEW_TYPE_CAPABILITY_MAP } = require("./constants");
const { CAPABILITY_GROUPS, capabilityAiItems } = require("./capability-map");
const { t, tp } = require("./strings");

class CapabilityMapView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() {
    return VIEW_TYPE_CAPABILITY_MAP;
  }

  getDisplayText() {
    return t("capability-map-view_0001");
  }

  getIcon() {
    return "map";
  }

  async onOpen() {
    this.render();
  }

  /** Run the command a row names; a row with no live command does nothing. */
  runItem(item) {
    const commands = (this.plugin && this.plugin.commands) || [];
    const command = commands.find((entry) => entry && entry.id === item.command);
    if (command && typeof command.callback === "function") return command.callback();
    return undefined;
  }

  render() {
    const el = this.contentEl || this.containerEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-capability-map" });

    const header = root.createDiv({ cls: "qt-capability-header" });
    header.createEl("h2", { text: t("capability-map-view_0001") });
    header.createDiv({
      cls: "qt-capability-lead",
      text: t("capability-map-view_0002"),
    });

    for (const group of CAPABILITY_GROUPS) {
      const section = root.createDiv({ cls: "qt-capability-group", attr: { role: "group", "aria-label": group.title } });
      section.createEl("h3", { text: group.title });
      section.createDiv({ cls: "qt-capability-plain", text: group.plain });
      const list = section.createEl("ul", { cls: "qt-capability-list" });
      for (const item of group.items) {
        const row = list.createEl("li", { cls: "qt-capability-row" });
        const label = item.needsAi ? t("capability-map-view_0005", { label: item.label }) : item.label;
        const button = row.createEl("button", { cls: "qt-capability-item", text: label, attr: { type: "button" } });
        button.addEventListener("click", () => this.runItem(item));
        row.createDiv({ cls: "qt-capability-plain", text: item.plain });
        if (item.needsAi) row.createSpan({ cls: "qt-capability-ai", text: t("capability-map-view_0003") });
      }
    }

    const ai = capabilityAiItems();
    if (ai.length) {
      root.createEl("p", {
        cls: "qt-capability-foot",
        text: t("capability-map-view_0004", { count: ai.length, names: ai.map((item) => item.label).join(", ") }),
      });
    }
  }
}

module.exports = { CapabilityMapView };
