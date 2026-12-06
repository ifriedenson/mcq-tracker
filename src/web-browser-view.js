"use strict";
const { ItemView, Notice, setIcon } = require("obsidian");
const { VIEW_TYPE_WEB_BROWSER } = require("./constants");
const webBrowser = require("./web-browser");
const { focusFingerprint, focusMatches } = require("./view-helpers");

/*
 * The Web browser view. It embeds each tab in a sandboxed frame inside
 * Obsidian, with tabs, an address/search bar, per-tab back and forward,
 * bookmarks, history and zoom. It never proxies, injects or reads a page;
 * sites that refuse to be embedded fall back to Open in browser.
 */
class WebBrowserView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.state = null;
    this.query = "";
    this.showHistory = false;
    /* The chrome painted once and then patched in place. */
    this.chrome = null;
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
  }

  getViewType() {
    return VIEW_TYPE_WEB_BROWSER;
  }

  getDisplayText() {
    return "Web browser";
  }

  getIcon() {
    return "globe";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.state = webBrowser.createBrowserState(this.plugin.webBrowserSettings());
    this.render();
  }

  activeTab() {
    return webBrowser.browserLayout(this.state);
  }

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

  persist() {
    if (!this.state) return;
    void this.plugin.updateWebBrowser({
      bookmarks: this.state.bookmarks,
      history: this.state.history,
    });
  }

  apply(result, options) {
    const opts = options || {};
    if (!result || result.ok === false) {
      if (result && result.message) new Notice(result.message);
      if (result && result.state) this.state = result.state;
      this.render();
      return false;
    }
    this.state = result.state;
    if (opts.persist !== false) this.persist();
    this.render();
    return true;
  }

  /** Rebuilds the whole pane (a page change, a bookmark change, history). */
  render(focusKey) {
    this.repaint(focusKey, false);
  }

  /**
   * Patches the existing chrome after a tab action. Selecting, closing or
   * opening a tab used to empty the pane and redraw it, which destroyed the
   * toolbar and the frame; the pressed control now keeps the keyboard and the
   * shell survives.
   */
  sync(focusKey) {
    this.repaint(focusKey, true);
  }

  repaint(focusKey, inPlace) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const scroll = Number(el.scrollTop) || 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    if (inPlace && this.chrome && this.chrome.root) this.paintChrome();
    else this.paint();
    if (scroll) el.scrollTop = scroll;
    if (!this.focusKey) this.restoreFocus(print);
    this.focusKey = "";
  }

  go(address) {
    const layout = webBrowser.browserLayout(this.state);
    const tab = this.state.tabs.find((item) => item.id === this.state.activeId);
    if (!tab) return;
    this.apply(webBrowser.navigate(this.state, tab.id, address));
  }

  async openAddress(address) {
    if (address) {
      this.go(address);
      return;
    }
    this.render();
  }

  newTab(address, isPrivate) {
    const result = webBrowser.openTab(this.state, address, { private: isPrivate === true });
    if (result.ok === false && result.message) new Notice(result.message);
    if (result.state) this.state = result.state;
    this.persist();
    const active = this.state && this.state.activeId;
    this.sync(active ? `tab:${active}` : "");
  }

  closeTab(id) {
    const result = webBrowser.closeTab(this.state, id);
    if (result.ok === false) {
      this.apply(result, { persist: false });
      return;
    }
    this.state = result.state;
    const active = this.state && this.state.activeId;
    this.sync(active ? `tab:${active}` : "");
  }

  activate(id) {
    const result = webBrowser.activateTab(this.state, id);
    if (result.ok === false) {
      this.apply(result, { persist: false });
      return;
    }
    this.state = result.state;
    this.sync(`tab:${id}`);
  }

  back() {
    const tab = this.state && this.state.tabs.find((item) => item.id === this.state.activeId);
    if (tab) this.apply(webBrowser.goBack(this.state, tab.id), { persist: false });
  }

  forward() {
    const tab = this.state && this.state.tabs.find((item) => item.id === this.state.activeId);
    if (tab) this.apply(webBrowser.goForward(this.state, tab.id), { persist: false });
  }

  home() {
    if (this.state) this.go(this.state.home);
  }

  zoom(delta) {
    const tab = this.state && this.state.tabs.find((item) => item.id === this.state.activeId);
    if (!tab) return;
    this.apply(webBrowser.setZoom(this.state, tab.id, delta), { persist: false });
  }

  bookmark() {
    const tab = this.state && this.state.tabs.find((item) => item.id === this.state.activeId);
    if (!tab || !tab.url) return;
    this.apply(webBrowser.toggleBookmark(this.state, tab.url, tab.title), { persist: true });
  }

  openExternal() {
    const tab = this.state && this.state.tabs.find((item) => item.id === this.state.activeId);
    if (!tab || !tab.url) return;
    if (typeof window !== "undefined" && typeof window.open === "function") {
      window.open(tab.url, "_blank", "noopener");
    } else {
      new Notice("Open the address in your normal browser.");
    }
  }

  clearHistory() {
    this.apply(webBrowser.clearHistory(this.state), { persist: true });
  }

  /** Builds the pane once: toolbar, tab strip, bookmark bar, stage and notes. */
  paint() {
    const el = this.contentEl;
    el.empty();
    this.chrome = null;
    const root = el.createDiv({ cls: "qt-wrap qt-web-browser" });

    if (!this.plugin.webBrowserEnabled()) {
      const card = root.createDiv({ cls: "qt-web-browser-empty" });
      card.createEl("h3", { text: "Web browser is off" });
      card.createDiv({
        cls: "qt-web-browser-meta",
        text: "Turn on Web browser in Settings, Global, Modules to open pages inside Obsidian.",
      });
      card.createEl("button", { text: "Open settings", cls: "mod-cta" }).addEventListener("click", () => this.plugin.openSettings());
      return;
    }

    const layout = webBrowser.browserLayout(this.state);

    const toolbar = root.createDiv({ cls: "qt-web-browser-toolbar" });
    const nav = toolbar.createDiv({ cls: "qt-web-browser-nav" });
    const button = (parent, label, text, handler) => {
      const el = parent.createEl("button", { cls: "qt-web-browser-button", text, attr: { "aria-label": label, title: label } });
      el.addEventListener("click", handler);
      return el;
    };
    // Glyph-only chrome reads as a vibe-coded tell; Lucide icons instead.
    const iconButton = (parent, label, icon, handler) => {
      const el = parent.createEl("button", { cls: "qt-web-browser-button is-icon", text: "", attr: { "aria-label": label, title: label } });
      setIcon(el.createSpan({ cls: "qt-web-browser-ic" }), icon);
      el.addEventListener("click", handler);
      return el;
    };
    const back = iconButton(nav, "Back", "arrow-left", () => this.back());
    const forward = iconButton(nav, "Forward", "arrow-right", () => this.forward());
    iconButton(nav, "Reload this page", "rotate-cw", () => this.render());
    iconButton(nav, "Home", "home", () => this.home());

    const form = toolbar.createDiv({ cls: "qt-web-browser-address-row" });
    const address = form.createEl("input", {
      type: "text",
      cls: "qt-input qt-web-browser-address",
      attr: {
        "aria-label": "Address or search",
        placeholder: "Search or type a web address",
        value: layout.address,
        inputmode: "url",
        autocomplete: "off",
        spellcheck: "false",
      },
    });
    address.value = layout.address;
    const submit = () => this.go(address.value);
    address.addEventListener("keydown", (event) => {
      if (!event || event.key !== "Enter") return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      submit();
    });
    button(form, "Go", "Go", submit);
    const star = button(form, "Bookmark this page", "", () => this.bookmark());
    setIcon(star.createSpan({ cls: "qt-web-browser-ic" }), "star");
    iconButton(form, "New tab", "plus", () => this.newTab(""));
    iconButton(form, "Private tab", "eye-off", () => this.newTab("", true));

    const tools = toolbar.createDiv({ cls: "qt-web-browser-tools" });
    const zoomLabel = tools.createSpan({ cls: "qt-web-browser-zoom" });
    zoomLabel.setAttr("aria-live", "polite");
    iconButton(tools, "Zoom out", "minus", () => this.zoom(-webBrowser.ZOOM_STEP));
    iconButton(tools, "Zoom in", "plus", () => this.zoom(webBrowser.ZOOM_STEP));
    iconButton(tools, "Open in browser", "external-link", () => this.openExternal());
    button(tools, "History", "History", () => {
      this.showHistory = !this.showHistory;
      this.render();
    });

    const strip = root.createDiv({ cls: "qt-web-browser-tabs", attr: { role: "tablist", "aria-label": "Browser tabs" } });
    const bookmarks = root.createDiv({ cls: "qt-web-browser-bookmarks", attr: { "aria-label": "Bookmarks" } });
    const stage = root.createDiv({ cls: "qt-web-browser-stage" });
    const privateEl = root.createDiv({ cls: "qt-web-browser-private-note", attr: { role: "note" } });
    const hintEl = root.createDiv({ cls: "qt-web-browser-hint" });
    hintEl.setAttr("role", "note");

    this.chrome = { root, address, back, forward, star, zoomLabel, strip, bookmarks, stage, privateEl, hintEl, frame: null, blank: null };
    this.paintChrome();
    if (this.showHistory) this.paintHistory(root, webBrowser.browserLayout(this.state));
  }

  /** Patches every part of the chrome from the current state. */
  paintChrome() {
    const chrome = this.chrome;
    if (!chrome) return;
    const layout = webBrowser.browserLayout(this.state);
    chrome.back.disabled = !layout.canBack;
    chrome.forward.disabled = !layout.canForward;
    chrome.address.value = layout.address;
    chrome.star.toggleClass("is-active", !!layout.bookmarked);
    chrome.star.setAttr("aria-pressed", layout.bookmarked ? "true" : "false");
    chrome.star.setAttr("aria-label", layout.bookmarked ? "Remove this bookmark" : "Bookmark this page");
    chrome.star.disabled = !layout.canBookmark;
    chrome.zoomLabel.setText(`${layout.zoom}%`);
    this.paintTabs(layout);
    this.paintBookmarks(layout);
    this.paintStage(layout);
    chrome.privateEl.setText(layout.private ? "Private tab: this tab's visits are not added to your history." : "");
    chrome.privateEl.toggleClass("qt-hidden", !layout.private);
    chrome.hintEl.setText(layout.frame ? layout.hint : "");
    chrome.hintEl.toggleClass("qt-hidden", !layout.frame);
  }

  paintTabs(layout) {
    const strip = this.chrome && this.chrome.strip;
    if (!strip) return;
    strip.empty();
    for (const tab of layout.tabs) {
      const item = strip.createDiv({ cls: "qt-web-browser-tab" + (tab.active ? " is-active" : "") });
      const select = item.createEl("button", {
        cls: "qt-web-browser-tab-label",
        text: tab.label,
        attr: { role: "tab", "aria-selected": tab.active ? "true" : "false" },
      });
      select.addEventListener("click", () => this.activate(tab.id));
      this.claimFocus(`tab:${tab.id}`, select);
      const close = item.createEl("button", {
        cls: "qt-web-browser-tab-close",
        text: "",
        attr: { "aria-label": `Close ${tab.label}`, title: "Close tab" },
      });
      setIcon(close.createSpan({ cls: "qt-web-browser-ic" }), "x");
      close.addEventListener("click", () => this.closeTab(tab.id));
    }
  }

  paintBookmarks(layout) {
    const bar = this.chrome && this.chrome.bookmarks;
    if (!bar) return;
    bar.empty();
    for (const mark of layout.bookmarks) {
      const chip = bar.createEl("button", { cls: "qt-web-browser-bookmark", text: mark.label, title: mark.url });
      chip.addEventListener("click", () => this.go(mark.url));
    }
    bar.toggleClass("qt-hidden", !layout.bookmarks.length);
  }

  paintStage(layout) {
    const chrome = this.chrome;
    if (!chrome) return;
    const wanted = layout.frame;
    if (!wanted) {
      if (chrome.frame) {
        chrome.stage.empty();
        chrome.frame = null;
      }
      if (!chrome.blank) {
        chrome.stage.empty();
        chrome.blank = chrome.stage.createDiv({ cls: "qt-web-browser-blank" });
        chrome.blank.createEl("h3", { text: "New tab" });
        chrome.blank.createDiv({
          cls: "qt-web-browser-meta",
          text: `Search with ${webBrowser.searchEngineLabel(this.state.search)}, or type an address above.`,
        });
        const hint = chrome.blank.createDiv({ cls: "qt-web-browser-hint", text: layout.hint });
        hint.setAttr("role", "note");
      }
      return;
    }
    if (chrome.blank) {
      chrome.stage.empty();
      chrome.blank = null;
    }
    const title = (layout.tabs.find((tab) => tab.active) || {}).label || "Web page";
    if (!chrome.frame) {
      chrome.frame = chrome.stage.createEl("iframe", {
        cls: "qt-web-browser-frame",
        attr: { src: wanted.url, sandbox: wanted.sandbox, referrerpolicy: "no-referrer", title },
      });
    } else {
      if (chrome.frame.getAttribute("src") !== wanted.url) chrome.frame.setAttribute("src", wanted.url);
      chrome.frame.setAttribute("title", title);
    }
    const frame = chrome.frame;
    if (wanted.zoom !== 100) {
      frame.style.transform = `scale(${wanted.zoom / 100})`;
      frame.style.transformOrigin = "top left";
      frame.style.width = `${10000 / wanted.zoom}%`;
      frame.style.height = `${10000 / wanted.zoom}%`;
    } else {
      frame.style.transform = "";
      frame.style.transformOrigin = "";
      frame.style.width = "";
      frame.style.height = "";
    }
  }

  paintHistory(root, layout) {
    const panel = root.createDiv({ cls: "qt-web-browser-history" });
    const head = panel.createDiv({ cls: "qt-web-browser-history-head" });
    head.createEl("h3", { text: "History" });
    if (layout.history.length) {
      head.createEl("button", { cls: "qt-link", text: "Clear history" }).addEventListener("click", () => this.clearHistory());
    }
    if (!layout.history.length) {
      panel.createDiv({ cls: "qt-web-browser-meta", text: "No pages yet." });
    }
    for (const row of layout.history) {
      const item = panel.createDiv({ cls: "qt-web-browser-history-row" });
      item.createEl("button", { cls: "qt-link", text: row.label, title: row.url }).addEventListener("click", () => this.go(row.url));
      item.createSpan({ cls: "qt-web-browser-history-host", text: row.host });
    }
  }
}

module.exports = { WebBrowserView };
