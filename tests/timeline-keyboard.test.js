"use strict";
/*
 * The Day timeline was pointer-only: a canvas the keyboard could not enter,
 * blocks that could not take focus, a drag grip with no role, and a 550 ms
 * hold/right-click cancel with no keyboard route. Every one of those now has a
 * keyboard path that ends in the same update call a drag makes.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const B = T.timeBlocks;

const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function mount() {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  const date = today();
  plugin.settings.timeBlocks = B.normalizeTimeBlocks({
    enabled: true,
    blocks: [
      {
        id: "tb-key-1",
        date,
        start: "09:00",
        end: "10:30",
        title: "Cell biology",
        type: "study",
        tasks: [{ id: "task-key-1", title: "Read the notes", status: "open" }],
      },
    ],
  });
  const dom = makeDom();
  const view = new T.StudyWorkspaceView({ app }, plugin);
  view.contentEl = dom.root;
  view.tab = "timeBlocks";
  view.timeBlockView = "day";
  view.timeBlockDate = date;
  view.render();
  return { app, plugin, view, dom, date };
}

const attrs = (node) => (node && node.meta && node.meta.attrs) || {};
const handlers = (node, ev) => (node && node.handlers ? node.handlers.filter((h) => h.ev === ev) : []);

async function press(node, event) {
  const ev = Object.assign({ preventDefault() {} }, event);
  for (const handler of handlers(node, "keydown")) await handler.fn(ev);
}

const canvasOf = (dom) => dom.all.filter((o) => o.classes && o.classes.has("qt-time-blocks-canvas")).at(-1);
const barsOf = (dom) =>
  dom.all.filter(
    (o) => o.classes && o.classes.has("qt-time-block-bar") && !o.classes.has("is-draft") && attrs(o).role === "button"
  );
const statusOf = (dom) => dom.all.filter((o) => attrs(o).role === "status").at(-1);

test("timeline: the canvas takes focus and names its keyboard model", async () => {
  const { dom } = await mount();
  const canvas = canvasOf(dom);
  assert.ok(canvas, "the day timeline is rendered");
  assert.equal(attrs(canvas).tabindex, "0", "the canvas is reachable by Tab");
  assert.equal(attrs(canvas).role, "group");
  assert.match(attrs(canvas)["aria-label"], /arrow keys/i);
  assert.match(attrs(canvas)["aria-label"], /Shift/i);
});

test("timeline: each block is a focusable control named with its time", async () => {
  const { dom } = await mount();
  const bars = barsOf(dom);
  assert.equal(bars.length, 1);
  assert.equal(attrs(bars[0]).tabindex, "0");
  assert.match(attrs(bars[0])["aria-label"], /Cell biology, 09:00 to 10:30/);
});

test("timeline: arrow keys move a block by 15 minutes through the drag's update path", async () => {
  const { dom, plugin, date } = await mount();
  await press(barsOf(dom)[0], { key: "ArrowDown" });
  const stored = plugin.settings.timeBlocks.blocks[0];
  assert.equal(stored.start, "09:15");
  assert.equal(stored.end, "10:45");
  assert.equal(stored.title, "Cell biology");
  assert.equal(plugin.settings.timeBlocks.blocks.length, 1, "no second block is written");
  // The same call a drag makes, so the stored shape cannot drift from it.
  const viaDrag = B.createTimeBlock({ id: stored.id, date, start: "09:15", end: "10:45", title: "Cell biology", type: "study", tasks: stored.tasks });
  const strip = (block) => ({ ...block, createdAt: 0, updatedAt: 0 });
  assert.deepEqual(strip(stored), strip(B.normalizeTimeBlock(viaDrag)), "the key move stores what the drag update stores");
  assert.match(String(statusOf(dom).meta.text), /Cell biology now 09:15 to 10:45\./);
});

test("timeline: Shift with an arrow resizes the end and announces it", async () => {
  const { dom, plugin } = await mount();
  await press(barsOf(dom)[0], { key: "ArrowUp", shiftKey: true });
  assert.equal(plugin.settings.timeBlocks.blocks[0].end, "10:15");
  assert.match(String(statusOf(dom).meta.text), /Cell biology now 09:00 to 10:15\./);
});

test("timeline: Enter opens the block editor and the keyboard comes back to the block", async () => {
  const { dom, view } = await mount();
  await press(barsOf(dom)[0], { key: "Enter" });
  assert.equal(view.timeBlockEditId, "tb-key-1");
  assert.ok(dom.texts().includes("Save block"), "the edit form is open");
  const redrawn = barsOf(dom).at(-1);
  assert.equal(redrawn.focused, true, "focus returns to the block it came from");
});

test("timeline: the resize grip is a labelled, focusable separator that resizes", async () => {
  const { dom, plugin } = await mount();
  const grip = dom.all.filter((o) => o.classes && o.classes.has("qt-time-block-bar-resize")).at(-1);
  assert.equal(attrs(grip).role, "separator");
  assert.equal(attrs(grip).tabindex, "0");
  assert.equal(attrs(grip)["aria-label"], "Resize Cell biology");
  await press(grip, { key: "ArrowDown" });
  assert.equal(plugin.settings.timeBlocks.blocks[0].end, "10:45");
});

test("timeline: the 550 ms cancel has a keyboard route on the task status control", async () => {
  const { dom, plugin } = await mount();
  const status = dom.all
    .filter((o) => attrs(o)["aria-label"] && String(attrs(o)["aria-label"]).startsWith("Status of"))
    .at(-1);
  assert.match(attrs(status)["aria-label"], /Shift\+F10/);
  await press(status, { key: "F10", shiftKey: true });
  assert.equal(plugin.settings.timeBlocks.blocks[0].tasks[0].status, "cancelled");
});
