/*
 * A real timed test with genuinely huge stimuli, rendered through TestView and
 * measured in headless Chromium.
 *
 * Four questions: a 1,100-word passage, a ten-column table, a 1600x1200 image
 * and a plain question for contrast. The exam has all four as items, so the
 * timer, the question nav and Finish test are the ones a user sees.
 *
 * Point QT_MAIN/QT_CSS at a released main.js and styles.css to audit the bytes
 * users downloaded rather than the workspace build:
 *
 *   QT_MAIN=/tmp/rel43/main.js QT_CSS=/tmp/rel43/styles.css \
 *   QT_CHROME=/tmp/chromium QT_CHROME_LIBS=/tmp/lib QT_FONTS=/tmp/fonts/fonts.conf \
 *   node tools/stimulus-render/exam-audit.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { capturePage, withMeasurer } from "./browser.mjs";
import { T, QT, obsidian, makeApp, makeDom, serialize, VARIABLES, CSS, markdownToHtml } from "./fixtures.mjs";

/* ---- the stimuli ---- */

const SENTENCES = [
  "The cell cycle is the ordered series of events through which a cell duplicates its contents and divides into two daughters.",
  "Interphase occupies most of the cycle, and its three stages grow the cell, replicate every chromosome and proofread the copy.",
  "A checkpoint asks whether the previous step finished, whether the DNA is damaged and whether the cell has enough material to continue.",
  "Cyclin-dependent kinases drive each transition only while their cyclin partner is present, so destruction of the cyclin ends the step.",
  "The G1 checkpoint weighs cell size, nutrient supply and DNA damage before committing the cell to replication.",
  "The intra-S checkpoint watches replication forks, pauses them at lesions and recruits repair factors to restart them.",
  "The G2 checkpoint keeps the cell from entering mitosis while breaks or under-replicated regions remain.",
  "The spindle assembly checkpoint holds anaphase until every kinetochore is attached to microtubules from both poles.",
  "A single unattached kinetochore is enough to keep the anaphase-promoting complex inhibited and the cell waiting.",
  "Failure of the spindle checkpoint produces daughter cells with the wrong chromosome number, a condition called aneuploidy.",
  "Tumour suppressors such as p53 arrest the cycle or trigger apoptosis when damage cannot be repaired.",
  "Oncogenes shorten the cycle by keeping cyclins high or by removing the brakes that checkpoints apply.",
  "Chemotherapy often targets microtubules precisely because the spindle checkpoint is sensitive to their stability.",
  "Checkpoint inhibitors used in oncology release immune brakes rather than cell cycle brakes, an easy confusion to avoid.",
  "The length of each phase varies between tissues, but the order of the phases does not.",
  "Embryonic cells divide quickly because they skip growth and run a shortened G1 phase.",
  "Neurons that leave the cycle enter a resting state called G0 and rarely return.",
  "Liver cells can re-enter the cycle after injury, which is why the organ regenerates.",
  "Replication licensing ensures that each origin fires once and only once per cycle.",
  "Cohesin holds sister chromatids together until separase cleaves it at the metaphase-to-anaphase transition.",
];
const PASSAGE = Array.from({ length: 62 }, (_v, i) => SENTENCES[i % SENTENCES.length]).join(" ")
  + " The fictional protein pneumonoultramicroscopicsilicovolcanoconiosis appears here only to show how an unbroken token wraps in a narrow pane.";

const TABLE_HEAD = ["Phase", "Typical length", "Chromosome state", "Checkpoint", "Cyclin", "CDK partner", "What the checkpoint asks", "Readout", "Failure outcome", "Recovery route"];
const TABLE_ROWS = [
  ["G1", "variable, hours to days", "single chromatid", "G1/S", "cyclin D", "CDK4 and CDK6", "is the cell large enough and is the DNA undamaged", "Rb phosphorylation", "arrest or exit to G0", "repair then re-enter"],
  ["S", "about eight hours", "duplicating", "intra-S", "cyclin E", "CDK2", "did replication start correctly on every origin", "fork speed", "fork stalling and repair", "restart or collapse"],
  ["G2", "three to four hours", "two chromatids", "G2/M", "cyclin A", "CDK1", "are the chromosomes fully replicated and undamaged", "CDK1 activity", "mitotic catastrophe if forced", "arrest and repair"],
  ["M", "under an hour", "segregating", "spindle", "cyclin B", "CDK1", "is every kinetochore attached to both poles", "APC/C inhibition", "aneuploid daughter cells", "apoptosis or senescence"],
  ["G0", "indefinite", "single chromatid", "restriction point", "cyclin D low", "CDK4 and CDK6", "is there a growth signal to re-enter", "Rb state", "permanent exit", "re-entry after injury"],
  ["Early prophase", "minutes", "condensing", "G2/M already passed", "cyclin B", "CDK1", "is the nuclear envelope ready to break down", "condensin recruitment", "chromosome bridges", "none"],
  ["Metaphase", "minutes", "aligned at the plate", "spindle", "cyclin B", "CDK1", "is tension present at every kinetochore", "MAD2 at kinetochores", "premature anaphase", "checkpoint re-engagement"],
  ["Anaphase", "minutes", "separating", "spindle satisfied", "cyclin B degrading", "CDK1 falling", "has separation actually begun", "separase activity", "lagging chromosomes", "none"],
  ["Telophase", "minutes", "decondensing", "exit", "cyclin B gone", "CDK1 off", "are the two nuclei re-forming", "phosphatase activity", "binucleate cells", "none"],
  ["Cytokinesis", "minutes", "partitioned", "abscission", "none", "none", "is the midbody ready to cut", "ESCRT recruitment", "failed abscission", "none"],
  ["Quiescence", "days to years", "single chromatid", "restriction point", "cyclin D low", "CDK4 and CDK6", "is the cell needed again", "Rb hypophosphorylated", "lost regenerative capacity", "stimulus dependent"],
  ["Senescence", "permanent", "single chromatid", "SASP", "cyclin D low", "CDK4 and CDK6", "should this cell stop dividing for good", "p16 and p21", "tissue ageing", "none"],
];
const LONG_TOKEN = "pneumonoultramicroscopicsilicovolcanoconiosis";
const TABLE = ["| " + TABLE_HEAD.join(" | ") + " |", "| " + TABLE_HEAD.map(() => "---").join(" | ") + " |"]
  .concat(TABLE_ROWS.map((row) => "| " + row.map((c, i) => (i === 6 ? `${c} ${LONG_TOKEN}` : c)).join(" | ") + " |"))
  .join("\n");

const IMAGE_URI = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">'
  + '<rect width="1600" height="1200" fill="#e8eefc"/>'
  + '<circle cx="800" cy="600" r="420" fill="#c7d7fb"/>'
  + '<text x="120" y="200" font-size="120" fill="#1e3a8a">1600 x 1200 stimulus</text>'
  + "</svg>");

const CHOICE = "The checkpoint holds the cell until the duplicated chromosomes are fully attached to both spindle poles and every kinetochore reports tension, and only then does the anaphase-promoting complex release the brake on sister chromatid separation, which is why the timing of the transition matters.";

function note(id, stimulus) {
  return `---\nquestion_id: ${id}\nanswer: B\nchoices: 4\n---\n\n`
    + (stimulus ? `## Stimulus\n${stimulus}\n\n` : "")
    + "## Question\nWhich statement follows from the passage about checkpoint control?\n\n"
    + `## Answer Choices\n- A. ${CHOICE}\n- B. ${CHOICE}\n- C. ${CHOICE}\n- D. ${CHOICE}\n\n`
    + "## Answer\n> [!answer]- Reveal answer\n> **Correct Answer: B**\n";
}

export const QUESTIONS = [
  { key: "passage", title: `${PASSAGE.split(/\s+/).length}-word passage`, stimulus: PASSAGE, words: PASSAGE.split(/\s+/).length },
  { key: "table", title: "12-row, 10-column table", stimulus: TABLE, words: null },
  { key: "image", title: "1600x1200 image", stimulus: `![A large 1600 by 1200 diagram](${IMAGE_URI})`, words: null },
  { key: "plain", title: "no stimulus", stimulus: "", words: null },
];

/* ---- the exam page ---- */

async function buildExam({ index, remainingSeconds = 1800 }) {
  const original = obsidian.MarkdownRenderer.render;
  obsidian.MarkdownRenderer.render = async (_app, markdown, el) => {
    const own = el && el.__own;
    if (own) own.innerHTML = markdownToHtml(markdown);
  };
  const app = makeApp(QUESTIONS.map((q) => ({
    path: `Questions/${q.key}.md`,
    fm: { answer: "B", choices: 4 },
    text: note(q.key, q.stimulus),
  })));
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.TestView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  view.items = [];
  try {
    for (const file of app.files) {
      const data = await T.loadQuestionData(plugin, { file, fm: file.fm });
      view.items.push(Object.assign({}, data, { sel: "", seconds: 0, flagged: false, conf: 0, matchOrder: [], optionOrder: [] }));
    }
    view.sections = [];
    view.sectionIdx = 0;
    view.idx = index;
    view.phase = "test";
    view.deadline = Date.now() + remainingSeconds * 1000;
    view.startedAt = Date.now() - (30 * 60 - remainingSeconds) * 1000;
    view.shownAt = Date.now();
    view.render();
  } finally {
    obsidian.MarkdownRenderer.render = original;
  }
  const timerBefore = view.timerEl && view.timerEl.meta ? view.timerEl.meta.text : null;
  // Run the real 500 ms tick with the clock moved on 61 s: this is the code
  // that counts a live exam down, not a rewritten label.
  const realNow = Date.now;
  Date.now = () => realNow() + 61000;
  try {
    view.tick();
  } finally {
    Date.now = realNow;
  }
  const timerAfter = view.timerEl && view.timerEl.meta ? view.timerEl.meta.text : null;

  const html = `<!doctype html><html><head><meta charset="utf-8">
<style>${VARIABLES}</style>
<style>${CSS}</style>
</head>
<body class="">
<div class="workspace-leaf-content" data-type="question-tracker-view"><div class="view-content">
${serialize(dom.root)}
</div></div>
</body></html>`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qt-exam-audit-"));
  const page = path.join(dir, `exam-${index}.html`);
  fs.writeFileSync(page, html);
  return { page, view, timerBefore, timerAfter };
}

/* ---- measurement ---- */

export const EXAM_MEASURE = `(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom), right: Math.round(b.right) }; };
  const one = (sel) => document.querySelector(sel);
  const all = (sel) => [...document.querySelectorAll(sel)];
  const box = (el) => el ? Object.assign(r(el), {
    scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
    overflowX: getComputedStyle(el).overflowX, overflowY: getComputedStyle(el).overflowY }) : null;
  const cls = (el) => (el && el.getAttribute ? String(el.getAttribute("class") || "") : "");
  const onScreen = (b) => b.top >= -1 && b.left >= -1 && b.bottom <= window.innerHeight + 1 && b.right <= window.innerWidth + 1;
  // A control inside a scrolling pane is reachable: scroll the way a reader
  // would, then hit-test it. Only a control that stays out of sight or stays
  // covered after that scroll is a defect.
  const reach = (el) => {
    if (!el) return null;
    const first = r(el);
    const scrolled = !onScreen(el.getBoundingClientRect());
    if (scrolled) el.scrollIntoView({ block: "center", inline: "nearest" });
    const b = el.getBoundingClientRect();
    const cx = Math.round(b.x + b.width / 2), cy = Math.round(b.y + b.height / 2);
    const at = document.elementFromPoint(cx, cy);
    const cs = getComputedStyle(el);
    return {
      rect: r(el),
      firstRect: first,
      text: (el.textContent || "").trim().slice(0, 40),
      scrolledIntoView: scrolled,
      inViewport: onScreen(b),
      hitSelf: !!at && (at === el || el.contains(at)),
      at: at ? at.tagName.toLowerCase() + "." + cls(at).split(" ").join(".") : null,
      visible: cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05,
      disabled: !!el.disabled,
      size: { w: Math.round(b.width), h: Math.round(b.height) },
    };
  };
  const bar = one(".qt-exam-bar");
  const left = one(".qt-pane-left");
  const right = one(".qt-pane-right");
  const stim = one(".qt-stimulus");
  const img = one(".qt-stimulus img");
  const table = one(".qt-stimulus table");
  const wrap = one(".qt-table-wrap");
  const choices = all(".qt-choice").map((el) => {
    const letter = el.querySelector(".qt-letter");
    const text = el.querySelector(".qt-choice-text");
    const lr = letter ? letter.getBoundingClientRect() : null;
    const tr = text ? text.getBoundingClientRect() : null;
    return {
      letter: letter ? letter.textContent.trim() : null,
      overlap: !!(lr && tr && tr.left < lr.right - 1),
      width: Math.round(el.getBoundingClientRect().width),
      scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
    };
  });
  return JSON.stringify({
    viewport: { w: window.innerWidth, h: window.innerHeight },
    doc: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight, clientHeight: document.documentElement.clientHeight,
      bodyScrollWidth: document.body.scrollWidth, bodyClientWidth: document.body.clientWidth },
    bar: box(bar),
    timer: Object.assign(box(one(".qt-timer")), { text: (one(".qt-timer") || {}).textContent || "" }),
    finish: reach(one(".qt-exam-tools button")),
    next: reach([...all(".qt-row button")].pop()),
    prev: reach(one(".qt-row button")),
    navButtons: all(".qt-tnav-btn").map((el) => reach(el)),
    split: box(one(".qt-split")),
    leftPane: box(left),
    rightPane: box(right),
    stimulus: box(stim),
    stem: box(one(".qt-stem")),
    scrollContainer: box(one(".qt-exam")),
    table: table ? Object.assign(box(table), {
      wrap: wrap ? box(wrap) : null,
      minCellWidth: Math.min(...[...table.querySelectorAll("th, td")].map((c) => Math.round(c.getBoundingClientRect().width))),
    }) : null,
    image: img ? { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, rect: r(img),
      parent: img.parentElement ? r(img.parentElement) : null } : null,
    choiceCount: choices.length,
    choices,
    font: stim ? getComputedStyle(stim).fontSize : null,
  });
})()`;

export function examProblems(m, { width }) {
  const problems = [];
  if (m.doc.scrollWidth > m.doc.clientWidth + 1) problems.push(`page scrolls sideways: ${m.doc.scrollWidth} > ${m.doc.clientWidth}`);
  if (m.doc.scrollHeight > m.doc.clientHeight + 1) problems.push(`the whole page scrolls: ${m.doc.scrollHeight} > ${m.doc.clientHeight}`);
  if (!m.timer || !m.timer.text) problems.push("the timer is missing");
  else if (!m.finish || !m.finish.visible) problems.push("the finish button is missing or hidden");
  if (m.timer && m.bar && m.timer.bottom > m.viewport.h + 1) problems.push(`the timer is below the viewport: bottom ${m.timer.bottom} > ${m.viewport.h}`);
  if (m.finish) {
    if (!m.finish.inViewport) problems.push(`the finish button cannot be scrolled into view: ${JSON.stringify(m.finish.rect)}`);
    if (!m.finish.hitSelf) problems.push(`the finish button is covered by ${m.finish.at}`);
    if (!m.finish.visible) problems.push("the finish button is invisible");
    if (m.finish.size.h < 32) problems.push(`the finish button is ${m.finish.size.h}px tall`);
  }
  for (const nav of m.navButtons || []) {
    if (!nav.inViewport) problems.push(`question nav button "${nav.text}" cannot be scrolled into view`);
    if (!nav.hitSelf) problems.push(`question nav button "${nav.text}" is covered by ${nav.at}`);
    if (nav.size.w < 24 || nav.size.h < 24) problems.push(`question nav button "${nav.text}" is ${nav.size.w}x${nav.size.h}`);
  }
  for (const key of ["next", "prev"]) {
    const b = m[key];
    if (b && !b.inViewport) problems.push(`the ${key} button cannot be scrolled into view`);
    if (b && !b.hitSelf) problems.push(`the ${key} button is covered by ${b.at}`);
  }
  if (m.bar && m.leftPane && m.bar.bottom > m.leftPane.y + 1) problems.push(`the bar overlaps the passage pane: bar bottom ${m.bar.bottom} > pane top ${m.leftPane.y}`);
  if (m.stimulus && m.leftPane && m.stimulus.h > m.leftPane.clientHeight + 1
    && !["auto", "scroll"].includes(m.leftPane.overflowY)) {
    problems.push(`the passage pane cannot scroll a tall stimulus: overflow-y ${m.leftPane.overflowY}`);
  }
  // Obsidian's view-content clips sideways overflow, so a pane wider than its
  // column is silently cut at the edge instead of scrolling; compare edges.
  if (m.split && m.split.right > m.viewport.w + 1) {
    problems.push(`the question area is ${m.split.right - m.viewport.w}px wider than the view: ${m.split.right} > ${m.viewport.w}`);
  }
  if (m.rightPane && m.split && m.rightPane.right > m.split.right + 1) {
    problems.push(`the question pane is wider than its column: ${m.rightPane.right} > ${m.split.right}`);
  }
  for (const [name, b] of [["stimulus", m.stimulus], ["passage pane", m.leftPane], ["question pane", m.rightPane]]) {
    if (b && b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1) problems.push(`${name} overflows sideways: ${b.scrollWidth} > ${b.clientWidth}`);
  }
  if (m.table && m.table.wrap) {
    const wider = m.table.w > m.table.wrap.clientWidth + 1;
    const scrolls = ["auto", "scroll"].includes(m.table.wrap.overflowX);
    if (wider && !scrolls) problems.push(`the table is wider than its box (${m.table.w} > ${m.table.wrap.clientWidth}) and cannot scroll`);
    if (wider && m.table.scrollWidth <= m.table.wrap.clientWidth) problems.push("the wider table reports no hidden width");
  }
  if (m.image && m.image.rect.w > 0) {
    const limit = m.stimulus ? m.stimulus.w : width;
    if (m.image.rect.w > limit + 1) problems.push(`the image is wider than its pane: ${m.image.rect.w} > ${limit}`);
    const aspect = m.image.rect.w / Math.max(1, m.image.rect.h);
    const natural = m.image.naturalWidth / Math.max(1, m.image.naturalHeight);
    if (Math.abs(aspect - natural) / natural > 0.02) problems.push(`the image is squashed: ${aspect.toFixed(2)} vs ${natural.toFixed(2)}`);
  }
  for (const c of m.choices || []) {
    if (c.overlap) problems.push(`choice ${c.letter} text overlaps its letter label`);
    if (c.scrollWidth > c.clientWidth + 1) problems.push(`choice ${c.letter} overflows its row`);
  }
  return problems;
}

/* ---- the run ---- */

const WIDTHS = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "narrow-700", width: 700, height: 900 },
  { name: "phone-390", width: 390, height: 844 },
];

export async function audit({ shots = true, outDir = "artifacts/stimulus-render/exam-audit" } = {}) {
  const cases = [];
  for (const q of QUESTIONS) {
    const index = QUESTIONS.indexOf(q);
    for (const w of WIDTHS) {
      const built = await buildExam({ index });
      cases.push(Object.assign({ q: q.key, words: q.words, built }, w));
    }
  }
  const results = await withMeasurer(async (measure) => {
    const out = [];
    for (const item of cases) {
      const raw = await measure(item.built.page, { width: item.width, height: item.height, expression: EXAM_MEASURE });
      const metrics = JSON.parse(raw);
      out.push({
        question: item.q, words: item.words, width: item.width, height: item.height, surface: item.name,
        timerBefore: item.built.timerBefore, timerAfter: item.built.timerAfter,
        metrics, problems: examProblems(metrics, { width: item.width }),
      });
    }
    return out;
  });
  if (shots) {
    fs.mkdirSync(outDir, { recursive: true });
    for (const item of results) {
      const built = cases.find((c) => c.q === item.question && c.width === item.width).built;
      await capturePage(built.page, { width: item.width, height: item.height, out: path.join(outDir, `${item.surface}-${item.question}.png`) });
    }
  }
  return results;
}

export function printReport(results) {
  let problems = 0;
  for (const item of results) {
    problems += item.problems.length;
    const m = item.metrics;
    console.log(`\n== ${item.surface} ${item.width}px · ${item.question}`);
    console.log(`   timer ${item.timerBefore} -> ${item.timerAfter}; bar ${JSON.stringify(m.bar)}`);
    console.log(`   finish ${JSON.stringify(m.finish && m.finish.rect)} hit=${m.finish && m.finish.hitSelf} scroll=${m.finish && m.finish.scrolledIntoView}`);
    console.log(`   doc ${m.doc.scrollWidth}/${m.doc.clientWidth} scrollH ${m.doc.scrollHeight}/${m.doc.clientHeight}`);
    if (m.stimulus) console.log(`   stimulus ${m.stimulus.w}x${m.stimulus.h} scrollW ${m.stimulus.scrollWidth}/${m.stimulus.clientWidth} scrollH ${m.stimulus.scrollHeight}/${m.stimulus.clientHeight}`);
    if (m.leftPane) console.log(`   leftPane ${m.leftPane.h}px client, content ${m.leftPane.scrollHeight}, overflowY ${m.leftPane.overflowY}${m.leftPane.scrollHeight > m.leftPane.clientHeight + 1 ? " (scrolls)" : ""}`);
    if (m.rightPane) console.log(`   rightPane ${m.rightPane.h}px client, content ${m.rightPane.scrollHeight}, overflowY ${m.rightPane.overflowY}`);
    if (m.image) console.log(`   image ${m.image.rect.w}x${m.image.rect.h} natural ${m.image.naturalWidth}x${m.image.naturalHeight}`);
    if (m.table) console.log(`   table ${m.table.w}x${m.table.h} wrap ${JSON.stringify(m.table.wrap)} minCell ${m.table.minCellWidth}`);
    for (const p of item.problems) console.log(`   PROBLEM ${p}`);
  }
  return problems;
}

if (process.argv[1] && process.argv[1].endsWith("exam-audit.mjs")) {
  const mode = process.argv[2] || "report";
  audit({ shots: mode === "shots" }).then((results) => {
    const problems = printReport(results);
    const out = "artifacts/stimulus-render/exam-audit/metrics.json";
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ bundle: process.env.QT_MAIN || "workspace main.js", problems, results }, null, 1));
    console.log(`\n${results.length} cases, ${problems} problem(s); metrics in ${out}`);
    process.exitCode = problems ? 1 : 0;
  }).catch((e) => { console.error(e); process.exitCode = 2; });
}
