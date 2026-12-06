"use strict";
/* Stand-ins for Obsidian's app, vault and page elements, enough to run the plugin code without Obsidian. */
const NOTE_TEXT = (id, answer) => `---
question_id: ${id}
---

## Question
What is ${id}?

## Answer Choices
- A. one
- B. two
- C. three
- D. four

## Answer
> [!answer]- Reveal answer
> **Correct Answer: ${answer}**
>
> Because.

## My Notes
`;

function makeApp(notes) {
  const { obsidian } = require("./load").load();
  const files = notes.map((n) => {
    const f = new obsidian.TFile();
    f.path = n.path;
    f.name = n.path.replace(/^.*\//, "");
    f.basename = n.path.replace(/^.*\//, "").replace(/\.md$/, "");
    f.extension = "md";
    f.parent = { path: n.path.includes("/") ? n.path.replace(/\/[^/]*$/, "") : "/" };
    f.fm = n.noFm ? {} : Object.assign({ question_id: f.basename }, n.fm);
    f.text = n.text || NOTE_TEXT(f.basename, (n.fm && n.fm.answer) || "B");
    // like Obsidian's cache: headings come from the note's text unless a test says otherwise
    f.headings = n.headings || [...f.text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)].map((m) => ({ heading: m[1] }));
    return f;
  });
  const handlers = {};
  const storage = {};
  const app = {
    files,
    handlers,
    opened: [],
    trashed: [],
    vault: {
      getMarkdownFiles: () => files,
      getFiles: () => files,
      getAllLoadedFiles: () => files,
      cachedRead: async (f) => f.text,
      read: async (f) => f.text,
      readBinary: async (f) => f.buffer || new Uint8Array([37, 80, 68, 70]),
      getAbstractFileByPath: (p) => files.find((f) => f.path === p) || null,
      create: async (p, text) => {
        const f = new obsidian.TFile();
        f.path = p;
        f.name = p.replace(/^.*\//, "");
        f.basename = p.replace(/^.*\//, "").replace(/\.md$/, "");
        f.extension = p.replace(/^.*\./, "");
        f.parent = { path: p.includes("/") ? p.replace(/\/[^/]*$/, "") : "/" };
        f.text = text;
        f.fm = {};
        f.headings = [];
        files.push(f);
        app.created = app.created || [];
        app.created.push({ path: p, text });
        return f;
      },
      createBinary: async (p, data) => {
        const f = await app.vault.create(p, "");
        f.buffer = data instanceof Uint8Array ? data : new Uint8Array(data || []);
        app.createdBinary = app.createdBinary || [];
        app.createdBinary.push({ path: p, buffer: f.buffer });
        return f;
      },
      modify: async (f, text) => {
        f.text = text;
        app.modified = app.modified || [];
        app.modified.push({ path: f.path, text });
      },
      createFolder: async (p) => {
        app.folders = app.folders || [];
        app.folders.push(p);
      },
      on: (name, cb) => ((handlers["vault:" + name] = cb), name),
      // The vault's own trash: what Obsidian falls back to when the desktop has
      // no system trash. The note leaves the vault either way.
      trash: async (f, system) => {
        app.trashed.push(f.path);
        app.trashCalls = app.trashCalls || [];
        app.trashCalls.push({ path: f.path, system: !!system });
        const at = files.findIndex((entry) => entry === f || (entry && entry.path === f.path));
        if (at >= 0) files.splice(at, 1);
      },
      adapter: { exists: async () => false, list: async () => ({ files: [], folders: [] }) },
    },
    metadataCache: {
      getFileCache: (f) => ({ frontmatter: f.fm, headings: f.headings }),
      getFirstLinkpathDest: () => null,
      on: (name, cb) => ((handlers["cache:" + name] = cb), name),
    },
    fileManager: {
      processFrontMatter: async (f, fn) => fn(f.fm),
      trashFile: async (f) => {
        app.trashed.push(f.path);
        // Like Obsidian, a trashed note leaves the vault: later listings skip it.
        const at = files.findIndex((entry) => entry === f || (entry && entry.path === f.path));
        if (at >= 0) files.splice(at, 1);
      },
    },
    workspace: {
      on: (name, cb) => ((handlers["ws:" + name] = cb), name),
      onLayoutReady: () => {},
      getLeavesOfType: () => [],
      getLeaf: () => ({ openFile: async (f) => app.opened.push(f.path) }),
      openLinkText: async (linktext) => {
        app.opened.push(linktext);
      },
      getActiveFile: () => null,
    },
    loadLocalStorage: (key) => (key in storage ? storage[key] : null),
    saveLocalStorage: (key, value) => {
      storage[key] = value === null ? null : JSON.parse(JSON.stringify(value));
    },
  };
  return app;
}

/** A page element that accepts any call, records classes and parentage, and lets tests click it. */
function makeDom() {
  const all = [];
  const make = (meta, parent) => {
    const own = {
      meta,
      handlers: [],
      classes: new Set(String(meta.cls || "").split(/\s+/).filter(Boolean)),
      parent: parent || null,
      children: [],
    };
    all.push(own);
    const setClass = (name, on) => {
      if (on) own.classes.add(name);
      else own.classes.delete(name);
    };
    const child = (tag, opts) => {
      // Like the DOM, creation attributes stay visible to getAttribute-style
      // reads after later setAttribute calls add their own entries.
      const meta = Object.assign({ tag }, opts || {});
      if (meta.attr && typeof meta.attr === "object") meta.attrs = Object.assign({}, meta.attr, meta.attrs);
      const element = make(meta, own);
      own.children.push(element);
      return element;
    };
    return new Proxy(function () {}, {
      get(_t, k) {
        if (k === "__own") return own;
        if (k === Symbol.toPrimitive) return () => "";
        if (k === "then") return undefined;
        if (k === "style") {
          if (!own.style) own.style = { setProperty(name, value) { this[name] = value; } };
          return own.style;
        }
        if (k === "value") return own.value === undefined ? "" : own.value;
        if (k === "checked") return own.checked === true;
        if (k === "disabled") return own.disabled === true;
        if (k === "classList") {
          return {
            add: (...names) => names.forEach((name) => setClass(name, true)),
            remove: (...names) => names.forEach((name) => setClass(name, false)),
            contains: (name) => own.classes.has(name),
            toggle: (name, force) => {
              const on = force === undefined ? !own.classes.has(name) : !!force;
              setClass(name, on);
              return on;
            },
          };
        }
        if (k === "hasClass") return (name) => own.classes.has(name);
        if (k === "addClass") return (...names) => names.forEach((name) => setClass(name, true));
        if (k === "removeClass") return (...names) => names.forEach((name) => setClass(name, false));
        if (k === "toggleClass") {
          return (name, force) => {
            const on = force === undefined ? !own.classes.has(name) : !!force;
            setClass(name, on);
            return on;
          };
        }
        if (k === "tagName") return String(own.meta.tag || "").toUpperCase();
        if (k === "textContent") return String(own.meta.text === undefined ? "" : own.meta.text);
        if (k === "isConnected") return true;
        if (k === "scrollTop") return Number(own.scrollTop) || 0;
        if (k === "scrollHeight") return Number(own.scrollHeight) || 0;
        if (k === "clientHeight") return Number(own.clientHeight) || 0;
        if (k === "offsetTop") return Number(own.offsetTop) || 0;
        if (k === "offsetHeight") return Number(own.offsetHeight) || 0;
        if (k === "scrollTo") return (opts) => {
          own.scrollTop = Number(opts && opts.top) || 0;
          own.scrollCalls = (own.scrollCalls || []).concat(opts || {});
        };
        if (k === "scrollIntoView") return () => { own.scrolledIntoView = true; };
        if (k === "getBoundingClientRect") return () => ({ left: 0, top: 0, width: Number(own.width) || 200, height: Number(own.height) || 300 });
        if (k === "getContext") return () => {
          if (!own.ctx) {
            const target = {
              ops: [],
              fillStyle: "",
              strokeStyle: "",
              globalAlpha: 1,
              lineWidth: 1,
              lineCap: "round",
              lineJoin: "round",
              measureText: () => ({ width: 10 }),
              fillRect: () => target.ops.push("fillRect"),
            };
            // Unknown 2D calls keep the old callable fallback, so a canvas user
            // never has to know which method the fake happens to list.
            own.ctx = new Proxy(target, {
              get(object, name) {
                if (name in object) return object[name];
                const fallback = () => make({});
                object[name] = fallback;
                return fallback;
              },
            });
          }
          return own.ctx;
        };
        // `empty()` removes the children from the tree, so their parent chain no
        // longer reaches a live root (the real DOM detaches them the same way).
        if (k === "empty") return () => {
          for (const child of own.children) {
            const record = child && child.__own ? child.__own : child;
            if (record) record.parent = null;
          }
          own.children.length = 0;
        };
        if (k === "addEventListener") return (ev, fn) => own.handlers.push({ ev, fn });
        if (Object.prototype.hasOwnProperty.call(own, k)) return own[k];
        if (k === "setText") return (text) => { own.meta.text = String(text); };
        if (k === "setAttr") {
          return (name, value) => {
            own.meta.attrs = own.meta.attrs || {};
            own.meta.attrs[name] = value;
          };
        }
        if (k === "getAttr") return (name) => (own.meta.attrs || {})[name];
        if (k === "setAttribute") {
          return (name, value) => {
            own.meta.attrs = own.meta.attrs || {};
            own.meta.attrs[name] = String(value);
          };
        }
        if (k === "getAttribute") return (name) => (own.meta.attrs || {})[name];
        if (k === "removeAttribute") {
          return (name) => {
            if (own.meta.attrs) delete own.meta.attrs[name];
          };
        }
        if (k === "appendChild") return (element) => {
          if (element && element.__own) {
            own.children.push(element);
            element.__own.parent = own;
          }
          return element;
        };
        if (k === "focus") return () => {
          own.focused = true;
        };
        if (k === "createEl") return (tag, opts) => child(tag, opts);
        if (k === "createDiv") return (opts) => child("div", opts);
        if (k === "createSpan") return (opts) => child("span", opts);
        return () => make({});
      },
      set(_t, k, v) {
        if (k === "value") own.value = v;
        if (k === "checked") own.checked = v === true;
        if (k === "disabled") own.disabled = v === true;
        if (k === "scrollTop") own.scrollTop = Number(v) || 0;
        if (k === "clientHeight" || k === "scrollHeight" || k === "offsetTop" || k === "offsetHeight") own[k] = Number(v) || 0;
        if (!["value", "checked", "disabled", "scrollTop", "clientHeight", "scrollHeight", "offsetTop", "offsetHeight"].includes(k)) own[k] = v;
        return true;
      },
    });
  };
  const root = make({ tag: "root" });
  return {
    root,
    all,
    /** find recorded elements whose text matches */
    find: (text) => all.filter((o) => o.meta && typeof o.meta.text === "string" && (text instanceof RegExp ? text.test(o.meta.text) : o.meta.text === text)),
    click: async (text) => {
      const hit = all.find((o) => o.meta && (text instanceof RegExp ? text.test(o.meta.text || "") : o.meta.text === text) && o.handlers.some((h) => h.ev === "click"));
      if (!hit) throw new Error(`no clickable element with text ${text}`);
      for (const h of hit.handlers.filter((x) => x.ev === "click")) await h.fn({});
    },
    texts: () => all.map((o) => o.meta && o.meta.text).filter((t) => typeof t === "string"),
    /** the newest recorded element matching a predicate (a redrawn form leaves older copies behind) */
    last: (predicate) => all.filter(predicate).at(-1),
    /** the newest control with this accessible name */
    field: (label) => {
      const named = (o) =>
        o.meta && ((o.meta.attrs && o.meta.attrs["aria-label"]) || (o.meta.attr && o.meta.attr["aria-label"]));
      const matches = all.filter((o) => named(o) === label);
      return matches[matches.length - 1];
    },
    /** type into a field and fire its input handlers */
    type: (element, value) => {
      element.value = value;
      const own = element.__own || element;
      for (const handler of (own.handlers || []).filter((entry) => entry.ev === "input")) handler.fn({});
    },
    /** click the newest element with this text, after any redraw */
    clickLast: async (text) => {
      const hit = all
        .filter((o) => o.meta && (text instanceof RegExp ? text.test(o.meta.text || "") : o.meta.text === text) && o.handlers.some((h) => h.ev === "click"))
        .at(-1);
      if (!hit) throw new Error(`no clickable element with text ${text}`);
      for (const handler of hit.handlers.filter((entry) => entry.ev === "click")) await handler.fn({});
    },
  };
}

module.exports = { makeApp, makeDom, NOTE_TEXT };
