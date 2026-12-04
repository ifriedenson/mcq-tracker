/*
 * Builds stimulus-MCQ fixtures through the real PracticeView render path and
 * measures the result in headless Chromium at a phone and a desktop width.
 *
 * The fake page elements the test suite uses are serialized to HTML here,
 * MarkdownRenderer is replaced with a small converter so the stimulus really
 * becomes a table / image / code block, and the page loads the plugin's own
 * styles.css inside an Obsidian-shaped leaf. Every number this prints is
 * measured by the browser (getBoundingClientRect, scrollWidth, clientWidth),
 * not inferred from the stylesheet.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { measurePage, withMeasurer } from "./browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const require = createRequire(import.meta.url);
const { load, obsidian } = require(path.join(root, "tests", "helpers", "load.js"));
const { makeApp, makeDom } = require(path.join(root, "tests", "helpers", "fake.js"));
// Point QT_MAIN at a released main.js (and QT_CSS at its styles.css) to drive the
// exact bytes users downloaded instead of the workspace build.
const BUNDLE = process.env.QT_MAIN ? path.resolve(process.env.QT_MAIN) : null;
const { T, Plugin: QT } = load(BUNDLE || undefined);

/* ---- a small Markdown subset: paragraphs, headings, quotes, lists, tables, code, images ---- */

const escapeHtml = (text) => String(text)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2">');
}

export function markdownToHtml(markdown) {
  const lines = String(markdown || "").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (/^```/.test(line)) {
      const body = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i += 1;
      out.push(`<pre class="language-code"><code>${escapeHtml(body.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length;
      out.push(`<h${level}>${inline(line.replace(/^#+\s*/, ""))}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\|/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1])) {
      const cells = (row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<div class="qt-table-wrap"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join("") + "</tr></thead><tbody>"
        + rows.map((r) => "<tr>" + r.map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>").join("")
        + "</tbody></table></div>");
      continue;
    }
    if (/^>/.test(line)) {
      const body = [];
      while (i < lines.length && /^>/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${body.map((b) => `<p>${inline(b)}</p>`).join("")}</blockquote>`);
      continue;
    }
    if (/^[-*]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(/^[-*]\s/, ""))}</li>`);
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,6}\s|>|\||[-*]\s)/.test(lines[i])) para.push(lines[i++]);
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
  }
  return out.join("\n");
}

/* ---- fixtures ---- */

const LONG_WORD = "pneumonoultramicroscopicsilicovolcanoconiosis";
const PARAGRAPH = "The cell cycle is the ordered series of events through which a cell duplicates its contents and divides. "
  + "Interphase occupies most of the cycle: G1 grows the cell, S replicates every chromosome, and G2 checks the copied DNA "
  + "before mitosis begins. Checkpoints at each boundary ask whether the previous step finished, whether the DNA is damaged, "
  + `and whether the cell has enough material to continue. A failure at the G2 checkpoint can send a cell back to repair, hold it in place, or trigger apoptosis. `;
const LONG_PASSAGE = Array.from({ length: 4 }, () => PARAGRAPH).join("\n\n")
  + `\n\nThe protein ${LONG_WORD} is fictitious but its length shows how an unbroken token behaves inside a narrow pane.`;

const WIDE_TABLE = [
  "| Phase | Length | Chromosome state | Checkpoint | Cyclin | CDK partner | What the checkpoint asks | Failure outcome |",
  "| --- | --- | --- | --- | --- | --- | --- | --- |",
  "| G1 | variable | single chromatid | G1/S | cyclin D | CDK4 and CDK6 | is the cell large enough and is the DNA undamaged | arrest or exit to G0 |",
  `| S | about eight hours | duplicating | intra-S | cyclin E | CDK2 | did replication start correctly on every origin | fork stalling and repair |`,
  `| G2 | three to four hours | two chromatids | G2/M | cyclin A | CDK1 | ${LONG_WORD}${LONG_WORD} | mitotic catastrophe if forced |`,
  "| M | under an hour | segregating | spindle | cyclin B | CDK1 | is every kinetochore attached to both poles | aneuploid daughter cells |",
].join("\n");

const IMAGE_URI = "data:image/svg+xml;utf8,"
  + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320">'
    + '<rect width="1200" height="320" fill="#dbeafe"/><text x="24" y="170" font-size="96">1200 x 320 diagram</text></svg>');
const IMAGE_STIM = `![Mitosis diagram](${IMAGE_URI})`;

const LONG_CHOICE = "The checkpoint holds the cell until the duplicated chromosomes are fully attached to both spindle poles and "
  + `every kinetochore reports tension, and only then does the anaphase promoting complex release the brake on sister chromatid separation, which is why ${LONG_WORD} matters here.`;

const note = (id, stimulus) => `---
question_id: ${id}
answer: B
choices: 4
---

## Stimulus
${stimulus}

## Question
Which statement follows from the passage about checkpoint control?

## Answer Choices
- A. ${LONG_CHOICE}
- B. ${LONG_CHOICE}
- C. ${LONG_CHOICE}
- D. ${LONG_CHOICE}

## Answer
> [!answer]- Reveal answer
> **Correct Answer: B**
`;

export const FIXTURES = {
  "long-passage": note("stim-long", LONG_PASSAGE),
  "wide-table": note("stim-table", WIDE_TABLE),
  "wide-image": note("stim-image", IMAGE_STIM),
  "long-choices": note("stim-choices", `${LONG_PASSAGE}\n\n${IMAGE_STIM}`),
};

/* ---- serialize the fake element tree ---- */

const STYLE_KEYS = ["width", "height", "minWidth", "maxWidth", "display", "flex", "transform", "padding", "margin"];

export function serialize(node) {
  const tag = node.meta && node.meta.tag && node.meta.tag !== "root" ? node.meta.tag : null;
  const attrs = Object.assign({}, (node.meta && node.meta.attrs) || {});
  const classes = [...(node.classes || [])].join(" ");
  if (classes) attrs.class = classes;
  if (node.style) {
    const rules = Object.entries(node.style)
      .filter(([key, value]) => STYLE_KEYS.includes(key) && (typeof value === "string" || typeof value === "number"))
      .map(([key, value]) => `${key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}:${value}`);
    if (rules.length) attrs.style = rules.join(";");
  }
  const attrText = Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== null && typeof value !== "object")
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
    .join("");
  const raw = typeof node.innerHTML === "string" ? node.innerHTML : "";
  const inner = raw + serializeChildren(node);
  const text = node.meta && typeof node.meta.text === "string" ? escapeHtml(node.meta.text) : "";
  if (!tag) return inner + text;
  return `<${tag}${attrText}>${text}${inner}</${tag}>`;
}

function serializeChildren(node) {
  return (node.children || []).map(serialize).join("");
}

/* ---- render a fixture through PracticeView ---- */

const CSS = fs.readFileSync(process.env.QT_CSS ? path.resolve(process.env.QT_CSS) : path.join(root, "styles.css"), "utf8");

export const VARIABLES = `
:root {
  --font-text: -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-interface: -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-monospace: ui-monospace, "SFMono-Regular", Menlo, monospace;
  --font-semibold: 600;
  --font-bold: 700;
  --background-primary: #ffffff;
  --background-primary-alt: #f7f7f8;
  --background-secondary: #f2f3f5;
  --background-secondary-alt: #ebedf0;
  --background-modifier-border: #d7dae0;
  --background-modifier-border-hover: #c2c7cf;
  --background-modifier-border-focus: #9aa2ad;
  --background-modifier-hover: rgba(0, 0, 0, 0.06);
  --background-modifier-active: rgba(0, 0, 0, 0.1);
  --text-accent: #4f46e5;
  --text-selection: rgba(79, 70, 229, 0.18);
  --background-modifier-error: #fbe9e9;
  --text-normal: #1f2328;
  --text-muted: #5b6470;
  --text-faint: #8a929e;
  --text-on-accent: #ffffff;
  --text-error: #b42318;
  --text-success: #067647;
  --interactive-accent: #4f46e5;
  --interactive-accent-hover: #4338ca;
  --color-red: #d92d20;
  --color-green: #067647;
  --radius-s: 4px;
  --radius-m: 6px;
  --radius-l: 10px;
  --line-height-normal: 1.5;
  --font-ui-small: 13px;
  --font-ui-medium: 15px;
}
html, body { margin: 0; padding: 0; height: 100%; background: var(--background-primary); color: var(--text-normal);
  font-family: var(--font-text); font-size: 16px; }
body { overflow: hidden; }
/* Obsidian's own layout: the leaf content and the view content are full height.
   The exam wrap asks for height: 100%, so without this a page taller than the
   screen says "the page scrolls" when the app would scroll a pane instead. */
.workspace-leaf-content,
.view-content { height: 100%; min-height: 0; }
.view-content { width: 100%; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; }
`;

export { T, QT, obsidian, makeApp, makeDom };
export { BUNDLE, CSS };

export async function buildPage(kind, { mobile = true, state = "question", surface = "practice" } = {}) {
  const text = FIXTURES[kind];
  if (!text) throw new Error(`unknown fixture ${kind}`);
  const original = obsidian.MarkdownRenderer.render;
  obsidian.MarkdownRenderer.render = async (app, markdown, el) => {
    const own = el && el.__own;
    if (own) own.innerHTML = markdownToHtml(markdown);
  };
  if (surface === "exam") return examPage(kind, { mobile, state, original });
  const app = makeApp([{ path: `Questions/${kind}.md`, fm: { answer: "B", choices: 4 }, text }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.PracticeView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  await view.loadQuestion({ file, fm: file.fm }, true);
  plugin.settings.mobilePracticeView = mobile;
  obsidian.Platform.isMobile = mobile;
  obsidian.Platform.isPhone = mobile;
  const click = (predicate) => {
    const element = dom.all.find((own) => predicate(own) && own.handlers.some((h) => h.ev === "click"));
    if (!element) throw new Error(`no clickable element for state ${state}`);
    const out = element.handlers.find((h) => h.ev === "click").fn({});
    return out && typeof out.then === "function" ? out.catch(() => {}) : out;
  };
  try {
    if (state === "review" || state === "review-passage") {
      view.sel = "A";
      view.conf = 3;
      await view.submit();
      if (state === "review-passage" && mobile) {
        await click((own) => own.meta && own.meta.text === "Passage");
      }
    } else {
      view.render();
      if (state === "passage" && mobile) {
        await click((own) => own.meta && own.meta.text === "Passage");
      }
      if (state === "armed") {
        await click((own) => own.classes && own.classes.has("qt-choice") && own.meta && own.meta.text === undefined
          && own.children.some((child) => child.meta && child.meta.text === "B"));
      }
    }
  } finally {
    obsidian.Platform.isMobile = false;
    obsidian.Platform.isPhone = false;
    obsidian.MarkdownRenderer.render = original;
  }
  const bodyClass = mobile ? "is-mobile mcq-practice-mode" : "mcq-practice-mode";
  const html = `<!doctype html><html><head><meta charset="utf-8">
<style>${VARIABLES}</style>
<style>${CSS}</style>
</head>
<body class="${bodyClass}">
<div class="workspace-leaf-content" data-type="question-tracker-view">
<div class="view-content">
${serialize(dom.root)}
</div>
</div>
</body></html>`;
  const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qt-stimulus-page-")), `${kind}-${mobile ? "phone" : "desktop"}.html`);
  fs.writeFileSync(filePath, html);
  return { page: filePath, view, dom };
}

async function examPage(kind, { mobile, state, original }) {
  const app = makeApp([{ path: `Questions/${kind}.md`, fm: { answer: "B", choices: 4 }, text: FIXTURES[kind] }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.TestView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  const data = await T.loadQuestionData(plugin, { file, fm: file.fm });
  view.items = [Object.assign({}, data, { sel: "", seconds: 0, flagged: false, conf: 0, matchOrder: [], optionOrder: [] })];
  view.sections = [];
  view.sectionIdx = 0;
  view.idx = 0;
  view.phase = "test";
  view.deadline = Date.now() + 30 * 60 * 1000;
  view.startedAt = Date.now();
  view.shownAt = Date.now();
  try {
    view.render();
  } finally {
    obsidian.MarkdownRenderer.render = original;
  }
  const bodyClass = mobile ? "is-mobile" : "";
  const html = `<!doctype html><html><head><meta charset="utf-8">
<style>${VARIABLES}</style>
<style>${CSS}</style>
</head>
<body class="${bodyClass}">
<div class="workspace-leaf-content" data-type="question-tracker-view"><div class="view-content">
${serialize(dom.root)}
</div></div>
</body></html>`;
  const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qt-stimulus-page-")), `exam-${kind}-${state}.html`);
  fs.writeFileSync(filePath, html);
  return { page: filePath, view, dom };
}

/* ---- measurement ---- */

export const MEASURE_EXPRESSION = `(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) }; };
  const one = (sel) => document.querySelector(sel);
  const all = (sel) => [...document.querySelectorAll(sel)];
  const overflowOf = (el) => el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
  const pane = one(".qt-mobile .qt-pane-left") || one(".qt-pane-left");
  const stim = one(".qt-stimulus");
  const img = one(".qt-stimulus img");
  const table = one(".qt-stimulus table");
  const choices = all(".qt-choice").map((choice) => {
    const letter = choice.querySelector(".qt-letter");
    const textEl = choice.querySelector(".qt-choice-text");
    const lr = letter ? letter.getBoundingClientRect() : null;
    const tr = textEl ? textEl.getBoundingClientRect() : null;
    return {
      letter: letter ? letter.textContent.trim() : null,
      letterRight: lr ? Math.round(lr.right) : null,
      textLeft: tr ? Math.round(tr.left) : null,
      textRight: tr ? Math.round(tr.right) : null,
      overlap: !!(lr && tr && tr.left < lr.right - 1),
      width: Math.round(choice.getBoundingClientRect().width),
      scrollWidth: choice.scrollWidth,
      clientWidth: choice.clientWidth,
    };
  });
  return JSON.stringify({
    viewport: { w: window.innerWidth, h: window.innerHeight },
    doc: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight, clientHeight: document.documentElement.clientHeight },
    body: overflowOf(document.body),
    bar: (() => { const el = one(".qt-m-bar") || one(".qt-bar"); return el ? rect(el) : null; })(),
    tabs: one(".qt-m-tabs") ? rect(one(".qt-m-tabs")) : null,
    answerBar: one(".qt-m-answerbar") ? rect(one(".qt-m-answerbar")) : null,
    scroller: one(".qt-m-scroll") ? Object.assign(rect(one(".qt-m-scroll")), overflowOf(one(".qt-m-scroll")),
      { scrollHeight: one(".qt-m-scroll").scrollHeight, clientHeight: one(".qt-m-scroll").clientHeight,
        overflowY: getComputedStyle(one(".qt-m-scroll")).overflowY }) : null,
    pane: pane ? Object.assign(rect(pane), overflowOf(pane), {
      scrollHeight: pane.scrollHeight, clientHeight: pane.clientHeight,
      overflowY: getComputedStyle(pane).overflowY }) : null,
    stimulus: stim ? Object.assign(rect(stim), overflowOf(stim)) : null,
    table: table ? Object.assign(rect(table), overflowOf(table), {
      wrap: (() => {
        const holder = table.closest(".qt-table-wrap") || table.parentElement;
        return holder ? { scrollWidth: holder.scrollWidth, clientWidth: holder.clientWidth,
          overflowX: getComputedStyle(holder).overflowX } : null;
      })(),
      minCellWidth: Math.min(...[...table.querySelectorAll("th, td")].map((cell) => Math.round(cell.getBoundingClientRect().width))),
    }) : null,
    image: img ? { naturalWidth: img.naturalWidth, rect: rect(img),
      parent: img.parentElement ? rect(img.parentElement) : null } : null,
    firstChoice: choices[0] || null,
    choiceCount: choices.length,
    choices,
  });
})()`;

export async function measureFixture(kind, { mobile = true, width, height = 844, state = "question", surface = "practice" } = {}) {
  const { page } = await buildPage(kind, { mobile, state, surface });
  const raw = await measurePage(page, { width, height, expression: MEASURE_EXPRESSION });
  return JSON.parse(raw);
}

/** Builds every case first, then measures them all in one browser. */
export async function measureBatch(cases) {
  const built = [];
  for (const item of cases) {
    const { page } = await buildPage(item.kind, { mobile: item.mobile, state: item.state, surface: item.surface || "practice" });
    built.push(Object.assign({ page }, item));
  }
  return withMeasurer(async (measure) => {
    const out = [];
    for (const item of built) {
      const raw = await measure(item.page, { width: item.width, height: item.height || 844, expression: MEASURE_EXPRESSION });
      out.push(Object.assign({ metrics: JSON.parse(raw) }, item));
    }
    return out;
  });
}

/** Problems a phone-sized stimulus screen must not have. */
export function stimulusProblems(metrics, { width }) {
  const problems = [];
  if (metrics.doc.scrollWidth > metrics.doc.clientWidth + 1) {
    problems.push(`page scrolls sideways: ${metrics.doc.scrollWidth} > ${metrics.doc.clientWidth}`);
  }
  if (width <= 480 && metrics.doc.scrollHeight > metrics.doc.clientHeight + 1) {
    problems.push(`the page scrolls the bar off screen: ${metrics.doc.scrollHeight} > ${metrics.doc.clientHeight}`);
  }
  if (metrics.bar && metrics.bar.bottom > metrics.viewport.h + 1) {
    problems.push(`the practice bar is below the viewport: bottom ${metrics.bar.bottom} > ${metrics.viewport.h}`);
  }
  if (metrics.bar && metrics.bar.h < 36) problems.push(`the practice bar collapsed to ${metrics.bar.h}px`);
  if (metrics.answerBar && metrics.answerBar.bottom > metrics.viewport.h + 1) {
    problems.push(`the answer bar is below the viewport: bottom ${metrics.answerBar.bottom} > ${metrics.viewport.h}`);
  }
  if (metrics.scroller && metrics.scroller.overflowY !== "auto" && metrics.scroller.overflowY !== "scroll") {
    problems.push(`the question body does not scroll: overflow-y ${metrics.scroller.overflowY}`);
  }
  if (metrics.scroller && metrics.scroller.w > width) {
    problems.push(`the question body is wider than the viewport: ${metrics.scroller.w} > ${width}`);
  }
  for (const region of ["stimulus", "pane", "scroller"]) {
    const box = metrics[region];
    if (box && box.clientWidth > 0 && box.scrollWidth > box.clientWidth + 1) {
      problems.push(`${region} overflows sideways: scrollWidth ${box.scrollWidth} > clientWidth ${box.clientWidth}`);
    }
  }
  if (metrics.table && metrics.table.wrap && metrics.table.w > 0) {
    const wider = metrics.table.w > metrics.table.wrap.clientWidth + 1;
    const scrollable = ["auto", "scroll"].includes(metrics.table.wrap.overflowX);
    if (wider && !scrollable) {
      problems.push(`the table is wider than its box (${metrics.table.w} > ${metrics.table.wrap.clientWidth}) and cannot scroll`);
    }
  }
  if (metrics.image && metrics.image.rect.w > 0) {
    const paneWidth = metrics.stimulus ? metrics.stimulus.w : width;
    if (metrics.image.rect.w > paneWidth + 1) {
      problems.push(`the image is wider than the stimulus pane: ${metrics.image.rect.w} > ${paneWidth}`);
    }
    if (metrics.image.naturalWidth && metrics.image.rect.w > 0) {
      const ratio = metrics.image.rect.w / metrics.image.naturalWidth;
      const paneRatio = paneWidth / metrics.image.naturalWidth;
      const shown = metrics.image.rect.h / Math.max(1, Math.round(320 * ratio));
      if (ratio > paneRatio + 0.01) problems.push(`the image is scaled past the pane (${Math.round(ratio * 100)}% of natural width)`);
      if (Number.isFinite(shown) && Math.abs(shown - 1) > 0.1) problems.push("the image aspect ratio changed");
    }
  }
  for (const choice of metrics.choices || []) {
    if (choice.overlap) problems.push(`choice ${choice.letter} text overlaps its letter label`);
    if (choice.scrollWidth > choice.clientWidth + 1) problems.push(`choice ${choice.letter} overflows its row`);
  }
  return problems;
}
