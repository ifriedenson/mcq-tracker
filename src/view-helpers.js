"use strict";
const { Component, MarkdownRenderer, setIcon } = require("obsidian");
const { findAnswerKey, inferMode, parseSections } = require("./notes");
const { normalizeAnswerKey } = require("./answer-types");
const { str } = require("./util");
const { prepareMathMarkdown } = require("./math-rendering");
const { normalizeFigureMarkers } = require("./figures");
const parameterized = require("./parameterized");
const { t, tp } = require("./strings");

/* ----------------------------------------------------------------- plugin */

/* ------------------------------------------------- shared view helpers */

const DEFAULT_EXAM_READY_PASSES = 2;

/** Consecutive correct answers needed for the exam-ready badge, clamped to Omniscient's 1–10 range. */
function normalizeExamReadyPasses(value) {
  const passes = Math.round(Number(value));
  return Number.isFinite(passes) ? Math.min(10, Math.max(1, passes)) : DEFAULT_EXAM_READY_PASSES;
}

/** Whether the current consecutive-correct streak has reached the configured pass count. */
function isExamReady(streak, passes) {
  const needed = normalizeExamReadyPasses(passes);
  return Number(streak) >= needed;
}

/**
 * The Component that should own a rendered markdown block. Views are
 * Components already; dialogs are not, so they hand over their own markdown
 * Component. A caller with neither falls back to the active view so Obsidian
 * never gets an ownerless render (which warns and leaks handlers).
 */
function markdownOwner(app, component) {
  if (component instanceof Component) return component;
  const own = component && component.mdComponent;
  if (own instanceof Component) return own;
  if (component && typeof component.markdownComponent === "function") {
    const made = component.markdownComponent();
    if (made instanceof Component) return made;
  }
  const view = app && app.workspace && app.workspace.activeLeaf && app.workspace.activeLeaf.view;
  return view instanceof Component ? view : null;
}

/**
 * Puts each rendered table in its own scroll container. A table cannot scroll
 * itself without losing its table layout, so a wide stimulus table used to
 * squeeze its cells to a few letters per line; the wrapper scrolls instead.
 * Fake page elements have no querySelectorAll, so headless tests skip this and
 * the browser harness serializes the same wrapper.
 */
function wrapRenderedTables(el) {
  if (!el || typeof el.querySelectorAll !== "function") return;
  const tables = Array.from(el.querySelectorAll("table"));
  for (const table of tables) {
    const parent = table.parentElement;
    if (!parent || (parent.classList && parent.classList.contains("qt-table-wrap"))) continue;
    const wrap = el.ownerDocument.createElement("div");
    wrap.className = "qt-table-wrap";
    parent.insertBefore(wrap, table);
    wrap.appendChild(table);
  }
}

function renderMarkdownInto(app, markdown, el, sourcePath, component) {
  const source = prepareMathMarkdown(normalizeFigureMarkers(markdown));
  const owner = markdownOwner(app, component);
  try {
    const p = MarkdownRenderer.render
      ? MarkdownRenderer.render(app, source, el, sourcePath, owner)
      : MarkdownRenderer.renderMarkdown(source, el, sourcePath, owner);
    Promise.resolve(p)
      .then(() => {
        try {
          wrapRenderedTables(el);
        } catch (e) {
          /* a table that cannot be wrapped still renders in place */
        }
      })
      .catch(() => el.setText(markdown));
  } catch (e) {
    el.setText(markdown);
  }
}

/** Reads a question note and works out how to present and grade it. */
async function loadQuestionData(plugin, q, options) {
  const app = plugin.app;
  const text = await app.vault.cachedRead(q.file);
  let sections = parseSections(text);
  if (!sections.hint) {
    const declaredHint = str(q.fm.hint || q.fm.clue).trim();
    if (declaredHint) sections.hint = declaredHint;
  }
  // Shared passage: if this note has none but names a stimulus_id, borrow it from a sibling note.
  if (!sections.stimulus && str(q.fm.stimulus_id).trim()) {
    const id = str(q.fm.stimulus_id).trim();
    for (const o of plugin.getQuestions()) {
      if (o.file.path === q.file.path || str(o.fm.stimulus_id).trim() !== id) continue;
      try {
        const st = parseSections(await app.vault.cachedRead(o.file)).stimulus;
        if (st) {
          sections.stimulus = st;
          break;
        }
      } catch (e) {
        /* ignore */
      }
    }
  }
  let key = findAnswerKey(q.fm, sections);
  const pairs = sections.pairs || [];
  let mode = inferMode(q.fm.question_type, key, sections.choices, pairs);
  // True/false and select-all keys are stored in one canonical form so the
  // practice view, timed tests and history all compare the same values.
  key = normalizeAnswerKey(mode, key, sections.choices);
  const variant = parameterized.buildVariant(q.fm, options && options.seed, q.file.path);
  if (variant.active) {
    if (variant.ok) {
      sections = parameterized.applyVariantToSections(sections, variant.values);
      key = variant.answerText;
      mode = "spr";
    } else {
      // Never grade a broken variant against a stale static answer.
      key = "";
      mode = "self";
    }
  }
  return { file: q.file, fm: { ...q.fm }, sections, key, mode, variant, pairs };
}

/**
 * Makes a non-button element operable like a button: focusable, announced as a
 * control, and activated by Enter or Space as well as a pointer click.
 */
function makeKeyboardClickable(el, handler, options) {
  const opts = options || {};
  if (el.setAttr) {
    el.setAttr("role", opts.role || "button");
    el.setAttr("tabindex", "0");
    if (opts.label) el.setAttr("aria-label", opts.label);
  }
  if (el.addEventListener) {
    el.addEventListener("click", handler);
    el.addEventListener("keydown", (event) => {
      const key = event && (event.key || event.code);
      if (key !== "Enter" && key !== " " && key !== "Spacebar" && key !== "Space") return;
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      handler(event);
    });
  }
  return el;
}

/** One matching row per pair, with the right column in `order`. */
function renderMatchPicker(options) {
  const opts = options || {};
  const pairs = Array.isArray(opts.pairs) ? opts.pairs : [];
  const order = Array.isArray(opts.order) ? opts.order : pairs.map((_pair, i) => i);
  const picks = Array.isArray(opts.picks) ? opts.picks : [];
  const list = opts.container.createDiv({ cls: "qt-match" });
  const selects = [];
  pairs.forEach((pair, i) => {
    const row = list.createDiv({ cls: "qt-match-row" });
    opts.renderLeft(pair.left, row.createDiv({ cls: "qt-match-left" }));
    const sel = row.createEl("select", { cls: "qt-select qt-match-select", attr: { "aria-label": t("view-helpers_0002", { index: i + 1 }) } });
    sel.createEl("option", { value: "", text: t("view-helpers_0001") });
    for (const idx of order) if (pairs[idx]) sel.createEl("option", { value: String(idx), text: str(pairs[idx].right) });
    sel.value = Number.isInteger(picks[i]) && picks[i] >= 0 ? String(picks[i]) : "";
    sel.addEventListener("change", () => opts.onChange(i, sel.value === "" ? -1 : Number(sel.value)));
    selects.push(sel);
  });
  if (opts.hint) opts.container.createDiv({ cls: "qt-hint", text: opts.hint });
  return { list, selects };
}

/* ------------------------------------------------ task chrome icons */

/*
 * Lucide icons for task chrome instead of ★/☆/🔁 text glyphs (Kole Jain:
 * swap glyph icons for a real icon set). The mirror-note Tasks syntax
 * (📅 ⏰ 🔁 ⏫) is file content for Tasks compatibility and stays untouched.
 */
function taskIcon(parent, name, cls) {
  const span = parent.createSpan({ cls: cls || "qt-task-ic" });
  setIcon(span, name);
  return span;
}

/* Star toggle button: outline star at rest, filled star when active. */
function paintStarButton(button, active) {
  button.empty();
  taskIcon(button, "star", "qt-task-ic");
  button.toggleClass("is-active", !!active);
}

/* Pill with a leading icon and a text label. */
function iconPill(parent, cls, icon, label) {
  const pill = parent.createSpan({ cls });
  taskIcon(pill, icon, "qt-task-ic");
  pill.createSpan({ text: label });
  return pill;
}

/* Repaint a shared icon span (toggles, collapsible rows). */
function paintIcon(span, name) {
  span.empty();
  setIcon(span, name);
  return span;
}

/**
 * A stable description of the control that had focus: its tag plus the name a
 * reader would hear (aria-label, name, or its visible text). A repaint uses it
 * to hand the keyboard back to the same control.
 */
function focusFingerprint(el) {
  if (!el || typeof el.getAttribute !== "function") return "";
  const tag = String(el.tagName || "").toLowerCase();
  if (!tag || tag === "body" || tag === "html") return "";
  const name = el.getAttribute("aria-label") || el.getAttribute("name") || "";
  const text = String(el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
  const label = name || text;
  return label ? `${tag}|${label}` : "";
}

/** Every element in `node` whose fingerprint matches, in document order. */
function focusMatches(node, print, out) {
  const kids = (node && node.children) || [];
  for (let i = 0; i < kids.length; i += 1) {
    const child = kids[i];
    if (focusFingerprint(child) === print) out.push(child);
    focusMatches(child, print, out);
  }
  return out;
}

module.exports = {
  DEFAULT_EXAM_READY_PASSES,
  isExamReady,
  normalizeExamReadyPasses,
  renderMarkdownInto,
  loadQuestionData,
  makeKeyboardClickable,
  renderMatchPicker,
  taskIcon,
  paintStarButton,
  iconPill,
  paintIcon,
  focusFingerprint,
  focusMatches,
};
