"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const en = require("../src/i18n-en");

const CARD = (name, front, back, extra) => ({
  path: `Cards/${name}.md`,
  noFm: true,
  fm: { card_id: name, item_type: "card", deck: "Bio", answer_mode: "type", ...(extra || {}) },
  text: `---\ncard_id: ${name}\nitem_type: card\ndeck: Bio\nanswer_mode: type\n---\n\n## Front\n${front}\n\n## Back\n${back}\n`,
});

async function setup(notes) {
  const app = makeApp(notes);
  notes.forEach((n, i) => {
    if (n.noFm && n.fm && app.files[i]) app.files[i].fm = { ...n.fm };
  });
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.cards.enabled = true;
  plugin.settings.cards.answerMode = "type";
  const dom = makeDom();
  const view = new T.CardView({ app }, plugin);
  view.app = app;
  view.contentEl = dom.root;
  return { app, plugin, dom, view };
}

const byClass = (dom, cls) =>
  dom.all.filter((el) => el.meta && typeof el.meta.cls === "string" && el.meta.cls.split(/\s+/).includes(cls));
const byText = (dom, text) =>
  dom.all.filter((el) => el.meta && el.meta.text === text);

test("flashcards: the deck, course and quality chips report their press", async () => {
  const { dom, view } = await setup([CARD("a", "one", "1"), CARD("b", "two", "2")]);
  view.render();
  await new Promise((r) => setTimeout(r, 5));

  const chips = byClass(dom, "qt-chip");
  const allDecks = chips.find((el) => /^All decks/.test(el.meta.text || ""));
  assert.ok(allDecks, "the all-decks chip is drawn");
  assert.equal(allDecks.meta.attrs["aria-pressed"], "true", "the active deck filter is announced");

  const deck = chips.find((el) => /^Bio\b/.test(el.meta.text || ""));
  assert.ok(deck, "the deck chip is drawn");
  assert.equal(deck.meta.attrs["aria-pressed"], "false");

  const quality = chips.find((el) => /^Needs review/.test(el.meta.text || ""));
  assert.ok(quality, "the quality chip is drawn");
  assert.equal(quality.meta.attrs["aria-pressed"], "false");

  await dom.click(/^Bio\b/);
  const after = byClass(dom, "qt-chip");
  const lastBio = after.filter((el) => /^Bio\b/.test(el.meta.text || "")).at(-1);
  const lastAll = after.filter((el) => /^All decks/.test(el.meta.text || "")).at(-1);
  assert.equal(lastBio.meta.attrs["aria-pressed"], "true", "the chosen deck is announced as pressed");
  assert.equal(lastAll.meta.attrs["aria-pressed"], "false");
});

test("flashcards: the triage Fix button leads with the word it shows", async () => {
  const { dom, view } = await setup([
    CARD("a", "Powerhouse of the cell", "mitochondria"),
    CARD("b", "powerhouse of the cell", "mitochondria"),
  ]);
  view.render();
  await new Promise((r) => setTimeout(r, 5));
  view.triageOnly = true;
  view.render();
  const fix = byClass(dom, "qt-link").find((el) => el.meta.text === "Fix");
  assert.ok(fix, "the triage rows offer Fix");
  assert.match(fix.meta.attrs["aria-label"], /^Fix /, "the name starts with the visible word");
});

test("flashcards: the typed answer's label is tied to its box", async () => {
  const { dom, view } = await setup([CARD("a", "What is a cell?", "The basic unit of life.")]);
  view.render();
  await dom.click(/Start review/);
  await new Promise((r) => setTimeout(r, 5));
  const box = dom.all.find((el) => el.meta && el.meta.tag === "textarea" && el.meta.attrs && el.meta.attrs.id === "qt-cards-typed");
  assert.ok(box, "the typed answer box is drawn");
  const labels = dom.all.filter((el) => el.meta && el.meta.tag === "label" && el.meta.attrs && el.meta.attrs.for === "qt-cards-typed");
  assert.equal(labels.length, 1, "exactly one label points at the box");
  assert.match(labels[0].meta.text, /Your answer/);
  assert.ok(!box.meta.attrs["aria-label"], "the box has one name, not two");
});

test("flashcards: the dictate button is named by its current text", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "cards-view.js"), "utf8");
  assert.ok(!source.includes("Dictate your answer with the microphone"), "no stale name override survives on the button");
  assert.ok(/button\.setText\(t\("cards-view_0005"\)\)/.test(source) || /button\.setText\(t\("cards-view_0008"\)\)/.test(source), "the button still relabels itself while listening");
  assert.equal(en["cards-view_0005"], "Stop dictation");
  assert.equal(en["cards-view_0008"], "Stop dictation");
});

test("flashcards: the Cram buttons describe themselves and every row title carries its text", async () => {
  const { dom, view } = await setup([CARD("a", "one", "1"), CARD("b", "two", "2")]);
  view.render();
  await new Promise((r) => setTimeout(r, 5));

  for (const [label, id] of [
    ["Cram session", "qt-cards-cram-hint"],
    ["Cram", "qt-cards-mother-hint"],
  ]) {
    const button = byText(dom, label).find((el) => el.meta.tag === "button");
    assert.ok(button, `${label} is drawn`);
    assert.equal(button.meta.attrs["aria-describedby"], id, `${label} points at its hint`);
    const hint = dom.all.find((el) => el.meta && el.meta.attrs && el.meta.attrs.id === id);
    assert.ok(hint, `the hint ${id} exists`);
  }

  const titles = byClass(dom, "qt-cards-row-title");
  assert.ok(titles.length, "the rows are drawn");
  for (const title of titles) {
    assert.equal(title.meta.attrs.title, title.meta.text, "a truncated title still reads in full");
  }
});
