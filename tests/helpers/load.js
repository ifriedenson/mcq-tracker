"use strict";
/*
 * Loads the built plugin (../../main.js, or the file in $MCQ_MAIN) with a stand-in for the
 * `obsidian` module, so the plugin's logic can be tested with plain Node.
 */
const Module = require("module");
const path = require("path");

/* ---- a tiny YAML subset: enough for question-note properties */
function scalar(v) {
  v = v.trim();
  if (v === "") return "";
  if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean).map(scalar);
  if (/^"(.*)"$/.test(v)) return JSON.parse(v);
  if (/^'(.*)'$/.test(v)) return v.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}
function parseYaml(text) {
  const out = {};
  let key = null;
  for (const line of String(text).split("\n")) {
    const li = line.match(/^\s+-\s+(.*)$/);
    if (li && key) {
      if (!Array.isArray(out[key])) out[key] = [];
      out[key].push(scalar(li[1]));
      continue;
    }
    const m = line.match(/^([^:#\s][^:]*):\s*(.*)$/);
    if (!m) continue;
    key = m[1].trim();
    out[key] = scalar(m[2]);
  }
  return out;
}
function stringifyYaml(o) {
  const q = (v) => (typeof v === "string" && (v === "" || /[:#\[\]{}",]|^\s|\s$|^(true|false|-?\d+(\.\d+)?)$/.test(v)) ? JSON.stringify(v) : String(v));
  return (
    Object.entries(o)
      .map(([k, v]) => (Array.isArray(v) ? (v.length ? `${k}:\n${v.map((x) => `  - ${q(x)}`).join("\n")}` : `${k}: []`) : `${k}: ${q(v)}`))
      .join("\n") + "\n"
  );
}

class Base {
  constructor(...a) {
    this.args = a;
  }
}
class Component extends Base {
  constructor() {
    super();
    this.loaded = false;
    this.unloaded = false;
    this._children = [];
  }
  load() {
    this.loaded = true;
    if (this.onload) this.onload();
  }
  onload() {}
  unload() {
    this.unloaded = true;
    this.loaded = false;
    if (this.onunload) this.onunload();
  }
  onunload() {}
  addChild(c) {
    this._children.push(c);
    return c;
  }
  register() {}
  registerEvent() {}
}
class MarkdownRenderChild extends Base {
  constructor(containerEl) {
    super(containerEl);
    this.containerEl = containerEl;
  }
  load() {
    if (this.onload) this.onload();
  }
  unload() {
    if (this.onunload) this.onunload();
  }
}
class Plugin extends Base {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest;
    this.commands = [];
    this.events = [];
    this.views = {};
    this.saved = null;
  }
  addCommand(c) {
    this.commands.push(c);
  }
  removeCommand(id) {
    this.commands = this.commands.filter((c) => c && c.id !== id);
  }
  addRibbonIcon() {}
  addSettingTab() {}
  registerView(type, fn) {
    this.views[type] = fn;
  }
  registerMarkdownCodeBlockProcessor(name, fn) {
    this.codeBlocks = this.codeBlocks || {};
    this.codeBlocks[name] = fn;
  }
  registerEvent(e) {
    this.events.push(e);
  }
  registerDomEvent() {}
  registerInterval() {}
  async loadData() {
    return this.saved;
  }
  async saveData(d) {
    this.saved = JSON.parse(JSON.stringify(d));
  }
}
class TFile {}
class TFolder {}

const obsidian = {
  getLanguage() {
    return typeof globalThis.__mcqTestLanguage === "string" ? globalThis.__mcqTestLanguage : "en";
  },
  Plugin,
  MarkdownRenderChild,
  ItemView: class extends Base {
    constructor(leaf) {
      super();
      this.leaf = leaf;
      this.app = leaf && leaf.app;
    }
    registerEvent() {}
    registerInterval() {}
    // Like Obsidian's real View: the workspace calls open() to load a tab, and open() runs onOpen().
    // A view that shadows this (e.g. `this.open = ...`) never draws and the tab is blank.
    async open(_parent) {
      if (this.onOpen) await this.onOpen();
    }
    async close() {
      if (this.onClose) await this.onClose();
    }
  },
  PluginSettingTab: class extends Base {},
  Setting: class extends Base {
    constructor(containerEl) {
      super(containerEl);
      this.containerEl = containerEl;
      this.name = "";
      obsidian.settingNames.push("");
    }
    setName(name) {
      this.name = String(name);
      obsidian.settingNames.push(this.name);
      return this;
    }
    setDesc() {
      return this;
    }
    setHeading() {
      this.heading = true;
      return this;
    }
    setClass() {
      return this;
    }
    addToggle(cb) {
      cb({ setValue() { return this; }, setDisabled() { return this; }, onChange() { return this; } });
      return this;
    }
    addDropdown(cb) {
      cb({ addOption() { return this; }, addOptions() { return this; }, setValue() { return this; }, onChange() { return this; } });
      return this;
    }
    addSlider(cb) {
      cb({ setLimits() { return this; }, setValue() { return this; }, setDynamicTooltip() { return this; }, onChange() { return this; } });
      return this;
    }
    addText(cb) {
      cb({ inputEl: {}, setPlaceholder() { return this; }, setValue() { return this; }, setDisabled() { return this; }, onChange() { return this; } });
      return this;
    }
    addTextArea(cb) {
      cb({ inputEl: {}, setPlaceholder() { return this; }, setValue() { return this; }, setDisabled() { return this; }, onChange() { return this; } });
      return this;
    }
    addExtraButton(cb) {
      cb({ setIcon() { return this; }, setTooltip() { return this; }, onClick() { return this; } });
      return this;
    }
    addButton(cb) {
      cb({ setButtonText() { return this; }, setCta() { return this; }, setWarning() { return this; }, setIcon() { return this; }, setDisabled() { return this; }, addExtraButton(cb) { cb({ setIcon() { return this; }, onClick() { return this; } }); return this; }, onClick() { return this; } });
      return this;
    }
  },
  Modal: class extends Base {
    constructor(app) {
      super(app);
      this.app = app;
      this.closed = false;
      obsidian.modals.push(this);
    }
    // Obsidian builds the modal's elements before it calls onOpen. A test that
    // supplies its own elements calls onOpen itself; opening with none only
    // records the modal, so a stray open cannot crash a test.
    open() {
      if (this.contentEl && this.onOpen) this.onOpen();
      return this;
    }
    close() {
      this.closed = true;
      if (this.onClose) this.onClose();
      return this;
    }
  },
  FuzzySuggestModal: class extends Base {
    constructor(app) {
      super(app);
      this.app = app;
      obsidian.modals.push(this);
    }
    setPlaceholder() {}
    open() {
      return this;
    }
  },
  AbstractInputSuggest: class extends Base {},
  Menu: class Menu {
    constructor() {
      this.items = [];
      this.separators = 0;
      this.shown = false;
      obsidian.menus.push(this);
    }
    addItem(build) {
      const entry = {
        title: "",
        icon: "",
        click: null,
        setTitle(text) {
          this.title = String(text);
          return this;
        },
        setIcon(icon) {
          this.icon = icon;
          return this;
        },
        onClick(fn) {
          this.click = fn;
          return this;
        },
      };
      if (typeof build === "function") build(entry);
      this.items.push(entry);
      return this;
    }
    addSeparator() {
      this.separators += 1;
      return this;
    }
    showAtMouseEvent() {
      this.shown = true;
      return this;
    }
    showAtPosition() {
      this.shown = true;
      return this;
    }
  },
  Notice: class {
    constructor(msg, duration) {
      this.message = String(msg);
      this.duration = duration;
      this.hidden = false;
      this.noticeEl = {
        children: [],
        createEl(tag, opts) {
          const el = {
            tag,
            text: opts && opts.text,
            cls: opts && opts.cls,
            attrs: opts && opts.attr,
            handlers: [],
            disabled: false,
            addEventListener(ev, fn) {
              el.handlers.push({ ev, fn });
            },
            createEl: (childTag, childOpts) => this.createEl(childTag, childOpts),
            createDiv: (childOpts) => this.createEl("div", childOpts),
            setAttribute(name, value) {
              el.attrs = el.attrs || {};
              el.attrs[name] = String(value);
            },
          };
          this.children.push(el);
          return el;
        },
        createDiv(opts) {
          return this.createEl("div", opts);
        },
      };
      obsidian.notices.push(this.message);
      obsidian.noticeObjects.push(this);
    }
    setMessage(msg) {
      this.message = String(msg);
    }
    hide() {
      this.hidden = true;
    }
  },
  Component,
  MarkdownRenderer: {
    render: async (app, markdown, el, sourcePath, component) => {
      obsidian.lastMarkdownComponent = component;
    },
  },
  Platform: { isDesktopApp: true, isMobile: false },
  TFile,
  TFolder,
  setIcon(el, name) {
    const own = el && el.__own ? el.__own : null;
    if (own && own.meta) own.meta.icon = name;
  },
  requestUrl: (...a) => (obsidian.requestImpl ? obsidian.requestImpl(...a) : Promise.resolve({})), // tests can set obsidian.requestImpl
  loadPdfJs: async () => ({}),
  stringifyYaml,
  parseYaml,
  normalizePath: (p) => String(p).replace(/\/+/g, "/").replace(/^\/|\/$/g, ""),
  notices: [],
  noticeObjects: [],
  menus: [],
  modals: [],
  settingNames: [],
};

let cached = null;
/** Loads the plugin bundle (the default one is cached). Pass a file path to load a different bundle. */
function load(fileOverride) {
  if (!fileOverride && cached) return cached;
  const orig = Module._load;
  Module._load = function (request, ...rest) {
    if (request === "obsidian") return obsidian;
    return orig.call(this, request, ...rest);
  };
  // timers: repeating ones are not started (they would keep Node running); one-off ones are real but don't hold Node open
  global.window = global;
  global.activeWindow = {
    setInterval: () => 0,
    clearInterval() {},
    setTimeout: (fn, ms) => {
      const t = setTimeout(fn, ms);
      if (t && t.unref) t.unref();
      return t;
    },
    clearTimeout: (t) => clearTimeout(t),
  };
  global.activeDocument = {
    hidden: false,
    listeners: {},
    addEventListener(name, fn) {
      (this.listeners[name] = this.listeners[name] || []).push(fn);
    },
    removeEventListener(name, fn) {
      const list = this.listeners[name];
      if (list) this.listeners[name] = list.filter((item) => item !== fn);
    },
    dispatchEvent(event) {
      for (const fn of this.listeners[event && event.type] || []) fn(event);
    },
  };
  const file = fileOverride || (process.env.MCQ_MAIN ? path.resolve(process.env.MCQ_MAIN) : path.join(__dirname, "..", "..", "main.js"));
  delete require.cache[require.resolve(file)];
  const Plugin_ = require(file);
  const loaded = { T: Plugin_.__test, Plugin: Plugin_, obsidian };
  if (!fileOverride) cached = loaded;
  return loaded;
}

/** A question as the plugin sees it: { file: {path, basename}, fm } */
function q(filePath, fm) {
  return { file: { path: filePath, basename: filePath.replace(/^.*\//, "").replace(/\.md$/, "") }, fm: Object.assign({ question_id: "X" }, fm) };
}

module.exports = { load, q, obsidian, TFile, TFolder };
