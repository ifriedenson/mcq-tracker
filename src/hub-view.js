"use strict";
/*
 * A hub is one Obsidian leaf that hosts several existing views as tabs. It
 * does not reimplement any of them: each tab is the real view class, mounted
 * into a pane element with its own `contentEl`, so state, events, timers and
 * rendering stay exactly as they were. Hiding a tab only toggles a class; the
 * child is never destroyed, so switching back is instant.
 */
const { ItemView } = require("obsidian");
const { t, tp } = require("./strings");

/*
 * Hub tab labels resolve through their stored key, not through the label the
 * spec object baked at require time: the catalogue is English until the
 * plugin settings load, and a language switch must repaint open tabs.
 */
function tabLabel(tab) {
  if (tab && tab.labelKey) return t(tab.labelKey); // i18n-allow-dynamic: hub tab keys hubs_0001..hubs_0006 recorded in src/hubs.js
  return tab ? tab.label : "";
}

class QtHubView extends ItemView {
  constructor(leaf, plugin, spec) {
    super(leaf);
    this.plugin = plugin;
    this.spec = spec;
    this.tabs = [];
    this.panes = {};
    this.tabButtons = {};
    this.activeTab = "";
  }

  /*
   * Obsidian's View constructor calls getViewType() before this constructor
   * body runs, so the base class must never reach for `this.spec` there: a
   * hub is registered through hubViewClass(), which answers from its closure.
   */
  getViewType() {
    return this.spec && this.spec.type ? this.spec.type : "";
  }

  getDisplayText() {
    return this.spec && this.spec.title ? this.spec.title : t("view-titles_0002");
  }

  getIcon() {
    return this.spec && this.spec.icon ? this.spec.icon : "layout-grid";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.contentEl.addClass("qt-hub-root");
    this.renderHub();
  }

  async onClose() {
    for (const pane of Object.values(this.panes)) {
      try {
        if (pane.view && typeof pane.view.onClose === "function") await pane.view.onClose();
      } catch (error) {
        // A child that cannot close must not stop the hub from closing.
      }
    }
    this.panes = {};
    this.tabButtons = {};
  }

  /** Which tabs this hub would show right now. */
  enabledTabs() {
    return (this.spec.tabs || []).filter((tab) => {
      try {
        return typeof tab.enabled === "function" ? !!tab.enabled(this.plugin) : true;
      } catch (error) {
        return false;
      }
    });
  }

  /** The whole frame: the tab bar plus one pane per enabled tab. */
  renderHub() {
    const el = this.contentEl;
    el.empty();
    const tabs = this.enabledTabs();
    this.tabs = tabs;
    if (!this.activeTab || !tabs.some((tab) => tab.id === this.activeTab)) this.activeTab = tabs.length ? tabs[0].id : "";
    const root = el.createDiv({ cls: "qt-wrap qt-hub" });
    if (!tabs.length) {
      root.createDiv({ cls: "qt-hub-empty", text: t("hub-view_0001", { title: this.spec.title }) });
      return;
    }
    const bar = root.createDiv({ cls: "qt-hub-tabs", attr: { role: "tablist", "aria-label": t("hub-view_0002", { title: this.spec.title }) } });
    this.tabButtons = {};
    for (const tab of tabs) {
      const active = tab.id === this.activeTab;
      const name = tabLabel(tab);
      const button = bar.createEl("button", {
        cls: "qt-hub-tab" + (active ? " is-active" : ""),
        text: name,
        attr: {
          role: "tab",
          id: this.tabElementId(tab.id),
          "aria-controls": this.paneElementId(tab.id),
          "aria-selected": active ? "true" : "false",
          tabindex: active ? "0" : "-1",
          title: t("hub-view_0004", { label: name, title: this.spec.title }),
        },
      });
      button.setAttr("type", "button");
      button.addEventListener("click", () => this.showHubTab(tab.id));
      button.addEventListener("keydown", (event) => {
        if (!event || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        const ids = tabs.map((entry) => entry.id);
        const at = ids.indexOf(tab.id);
        const next =
          event.key === "Home"
            ? ids[0]
            : event.key === "End"
              ? ids[ids.length - 1]
              : event.key === "ArrowRight"
                ? ids[(at + 1) % ids.length]
                : ids[(at - 1 + ids.length) % ids.length];
        this.showHubTab(next);
        const target = this.tabButtons[next];
        if (target && typeof target.focus === "function") target.focus();
      });
      this.tabButtons[tab.id] = button;
    }
    const body = root.createDiv({ cls: "qt-hub-body" });
    this.panes = {};
    for (const tab of tabs) {
      const pane = body.createDiv({ cls: "qt-hub-pane" + (tab.id === this.activeTab ? " is-active" : "") });
      pane.setAttr("role", "tabpanel");
      pane.setAttr("id", this.paneElementId(tab.id));
      pane.setAttr("aria-labelledby", this.tabElementId(tab.id));
      const entry = { tab, el: pane, view: null, error: null };
      this.panes[tab.id] = entry;
      this.mountPane(entry);
    }
  }

  tabElementId(id) {
    return `qt-hub-tab-${this.spec.type}-${id}`;
  }

  paneElementId(id) {
    return `qt-hub-pane-${this.spec.type}-${id}`;
  }

  /** Only the selected tab is in the tab order, the rest are one arrow away. */
  paintTabStops() {
    for (const [id, button] of Object.entries(this.tabButtons || {})) {
      if (button && typeof button.setAttr === "function") button.setAttr("tabindex", id === this.activeTab ? "0" : "-1");
    }
  }

  /** Creates the real view the first time its pane is needed. */
  mountPane(entry) {
    if (!entry || entry.view) return entry ? entry.view : null;
    /*
     * Obsidian's View constructor gives a new view its own
     * .workspace-leaf-content wrapper inside the leaf it was handed. Handing
     * it the hub's leaf therefore draws one full-width section per tab under
     * the hub (four 149px rows for Plan) and squeezes the hub into what is
     * left. Remember what the leaf already held and drop only the wrappers
     * this mount added; the real view renders into our own pane.
     */
    const host = this.leaf && this.leaf.containerEl;
    const before = host && host.children ? new Set(Array.from(host.children)) : null;
    let view = null;
    try {
      view = entry.tab.create(this.leaf, this.plugin);
    } catch (error) {
      entry.error = error;
    }
    if (before && host) {
      for (const child of Array.from(host.children)) {
        if (before.has(child) || child === this.contentEl) continue;
        if (child.classList && child.classList.contains("workspace-leaf-content")) child.remove();
      }
    }
    if (!view) {
      entry.el.createDiv({ cls: "qt-hub-error", text: t("hub-view_0003", { label: tabLabel(entry.tab) }) });
      return null;
    }
    entry.view = view;
    if (!view.app) view.app = this.app || (this.leaf && this.leaf.app) || this.plugin.app;
    view.contentEl = entry.el;
    if (typeof view.onOpen === "function") {
      try {
        view.onOpen();
      } catch (error) {
        entry.error = error;
      }
    }
    return view;
  }

  /** Show one tab; mounting and refreshing it if this is the first visit. */
  showHubTab(id) {
    if (id && !this.tabs.some((tab) => tab.id === id)) return null;
    const wanted = id || this.activeTab;
    this.activeTab = wanted;
    for (const tab of this.tabs) {
      const entry = this.panes[tab.id];
      const on = tab.id === wanted;
      if (entry && entry.el) {
        if (on) entry.el.addClass("is-active");
        else entry.el.removeClass("is-active");
      }
      const button = this.tabButtons[tab.id];
      if (button) {
        if (on) button.addClass("is-active");
        else button.removeClass("is-active");
        if (typeof button.setAttr === "function") button.setAttr("aria-selected", on ? "true" : "false");
      }
    }
    const entry = this.panes[wanted];
    if (!entry) return null;
    const firstMount = !entry.view;
    const view = this.mountPane(entry);
    // A mounted child keeps its own state, including anything typed into it;
    // only the first mount is painted here.
    if (firstMount && view && typeof view.render === "function") view.render();
    this.paintTabStops();
    return view;
  }

  /** The mounted child for a tab, for callers that need its own API. */
  childView(id) {
    const entry = this.panes[id];
    return entry ? entry.view : null;
  }

  /**
   * Refresh every mounted pane. A hub has no content of its own, so its own
   * `render()` must never rebuild the frame: that would throw away child state.
   */
  render() {
    if (!this.tabs.length) return this.renderHub();
    for (const tab of this.tabs) {
      const button = this.tabButtons[tab.id];
      if (!button) continue;
      const name = tabLabel(tab);
      if (typeof button.setText === "function") button.setText(name);
      if (typeof button.setAttr === "function") button.setAttr("title", t("hub-view_0004", { label: name, title: this.spec.title }));
    }
    for (const entry of Object.values(this.panes)) {
      const view = entry.view;
      if (!view || typeof view.render !== "function") continue;
      try {
        view.render();
      } catch (error) {
        entry.error = error;
      }
    }
    return null;
  }
}

/**
 * The class Obsidian registers for one hub. The view type, title and icon come
 * from the spec this closure holds, so they answer correctly even while
 * Obsidian's View constructor is still running (before our constructor body).
 */
function hubViewClass(spec) {
  return class HubView extends QtHubView {
    getViewType() {
      return spec.type;
    }

    getDisplayText() {
      return spec.title;
    }

    getIcon() {
      return spec.icon;
    }
  };
}

module.exports = { QtHubView, hubViewClass };
