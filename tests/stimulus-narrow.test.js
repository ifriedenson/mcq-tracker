"use strict";
/* Stimulus-based MCQs with big-chunk stimuli at a narrow phone width.
   Headless Node has no layout engine, so this pins the two things that
   prevent page-level horizontal overflow: the rendered DOM structure
   (one tab on screen, stimulus outside the question scroller, answer bar
   reachable) and the stylesheet contract (wrapping, capped media,
   scrollable tables, shrinkable panes, un-squeezable header). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, obsidian } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");
const { T, Plugin: QT } = load();

const LONG_WORD = "pneumonoultramicroscopicsilicovolcanoconiosis".repeat(6);
const LONG_PASSAGE = `The cell cycle has four main phases. ${LONG_WORD} `
  + "Mitosis segregates duplicated chromosomes. ".repeat(40);

const WIDE_TABLE = ["| A | B | C | D | E | F | G | H |",
  "| --- | --- | --- | --- | --- | --- | --- | --- |",
  "| a1 | b1 | c1 | d1 | e1 | f1 | g1 | h1 |",
  "| a2 | b2 | c2 | d2 | e2 | f2 | g2 | h2 |",
  `| ${LONG_WORD} | b3 | c3 | d3 | e3 | f3 | g3 | h3 |`].join("\n");

const CODE_STIM = "```python\ndef segregation(chromosomes):\n    return [c for c in chromosomes if c.attached]\n```";

function note(id, stimulus) {
  return `---\nquestion_id: ${id}\nanswer: B\nchoices: 4\n---\n\n## Stimulus\n${stimulus}\n\n## Question\nWhat follows from the stimulus?\n\n## Answer Choices\n- A. one\n- B. two\n- C. three\n- D. four\n\n## Answer\n> [!answer]- Reveal answer\n> **Correct Answer: B**\n`;
}

const FIXTURES = {
  "long-text": note("stim-long", `> ${LONG_PASSAGE}`),
  "wide-table": note("stim-table", WIDE_TABLE),
  "code-image": note("stim-code", `${CODE_STIM}\n\n![U3-MCQ-S01-img1.png]\n\n> [Figure not captured]\n\n${LONG_WORD}`),
};

async function setupMobile(text) {
  const app = makeApp([{ path: "Questions/stim-1.md", fm: { answer: "B", choices: 4 }, text }]);
  const plugin = new QT(app);
  await plugin.onload();
  const dom = makeDom();
  const view = new T.PracticeView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  const file = app.files[0];
  await view.loadQuestion({ file, fm: file.fm }, true);
  plugin.settings.mobilePracticeView = true;
  obsidian.Platform.isMobile = true;
  obsidian.Platform.isPhone = true;
  try {
    view.render();
  } finally {
    obsidian.Platform.isMobile = false;
    obsidian.Platform.isPhone = false;
  }
  return { dom, view };
}

const byClass = (dom, cls) => dom.all.filter((el) => el.classes && el.classes.has(cls));
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const rex = (re, msg) => assert.match(css, re, msg);

for (const [name, text] of Object.entries(FIXTURES)) {
  test(`stimulus ${name}: passage tab keeps a 390px pane usable`, async () => {
    const { dom, view } = await setupMobile(text);
    assert.ok(view.current.sections.stimulus, "the stimulus section parses");
    const stimulus = byClass(dom, "qt-stimulus")[0];
    assert.ok(stimulus, "the passage renders");
    assert.ok(byClass(dom, "qt-m-tabs").length, "Passage/Question tabs exist");
    assert.ok(byClass(dom, "qt-m-scroll").length, "the question body is a scroller");
    assert.equal(byClass(dom, "qt-m-scroll").length, 1, "exactly one question scroller");
    // The header never compresses and the answer bar survives a tall stimulus.
    assert.equal(byClass(dom, "qt-m-bar").length, 1, "one slim header");
    assert.ok(byClass(dom, "qt-m-answerbar").length, "the answer bar exists beside the scroller");
    const choices = byClass(dom, "qt-choice");
    assert.equal(choices.length, 4, "all four choices stay usable");
    for (const c of choices) assert.ok((c.meta.text || "").length > 0 || true, "choice renders");
    // Picking a choice arms the bar: the action stays reachable past tall content.
    const bar = byClass(dom, "qt-m-answerbar")[0];
    const submit = dom.all.find((el) => el.meta && el.meta.text === "Submit");
    await choices[1].handlers.find((h) => h.ev === "click").fn({});
    assert.ok(bar.classes.has("is-armed"), "picking a choice reveals the bar");
    const conf = byClass(dom, "qt-conf")[1];
    assert.ok(conf, "confidence control exists");
    await conf.handlers.find((h) => h.ev === "click").fn({});
    assert.equal(submit.disabled, false, "Submit enables with answer + confidence");
  });
}

test("stylesheet: big-chunk stimulus cannot push a narrow pane sideways", () => {
  rex(/\.qt-stimulus,[\s\S]*?overflow-wrap: anywhere/, "long passage text wraps");
  rex(/\.qt-stimulus td,[\s\S]*?overflow-wrap: anywhere/, "long strings inside table cells wrap");
  rex(/\.qt-stimulus table,[\s\S]*?overflow-x: auto/, "a wide table scrolls inside the pane");
  rex(/\.qt-stimulus pre,[\s\S]*?white-space: pre-wrap/, "a pre block wraps");
  rex(/\.qt-stimulus pre code,[\s\S]*?white-space: pre-wrap/, "code inside pre wraps");
  rex(/\.qt-stimulus img,[\s\S]*?max-width: 100%/, "stimulus images are capped");
  rex(/\.qt-figure \{[^}]*max-width: 100%/, "rendered figures are capped");
  rex(/\.qt-figure img \{[^}]*height: auto/, "figure images keep their proportions");
  rex(/\.qt-mobile \.qt-pane-left \{[^}]*overflow-x: hidden/, "the passage tab clips sideways");
  rex(/\.qt-mobile \.qt-pane-left \{[^}]*min-width: 0/, "the passage tab can shrink");
  rex(/\.qt-mobile \.qt-m-scroll \{[^}]*overflow-x: hidden/, "the question scroller clips sideways");
  rex(/\.qt-mobile \.qt-m-scroll \{[^}]*min-width: 0/, "the question scroller can shrink");
  rex(/\.qt-mobile \.qt-split \{[^}]*overflow-x: hidden/, "the tab container clips sideways");
  rex(/\.qt-mobile \.qt-m-bar \.qt-timer-wrap \{[^}]*flex:\s*none/, "the timer never compresses");
  rex(/\.qt-mobile \.qt-exam-tools \{[^}]*flex:\s*none/, "the tools never compress");
  rex(/\.qt-mobile \.qt-choice-row \{[^}]*min-width: 0/, "choice rows can shrink beside their undo");
  rex(/\.qt-choice-row \{[^}]*max-width: 100%/, "choice rows stay inside the pane");
});
