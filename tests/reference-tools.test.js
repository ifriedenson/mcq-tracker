"use strict";
// Reference graph parser and periodic table: pure checks plus the two new tabs.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load");
const { makeApp, makeDom } = require("./helpers/fake");

const { T, Plugin: QT } = load();
const graph = T.referenceGraph;
const elements = T.referenceElements;

test("graph: arithmetic, precedence, powers and functions evaluate correctly", () => {
  assert.equal(graph.compileExpression("2 + 3 * 4")(0), 14);
  assert.equal(graph.compileExpression("(2 + 3) * 4")(0), 20);
  assert.equal(graph.compileExpression("x^2")(3), 9);
  assert.equal(graph.compileExpression("-x^2")(3), -9);
  assert.equal(graph.compileExpression("2x + 1")(4), 9, "implicit multiplication");
  assert.ok(Math.abs(graph.compileExpression("sin(pi / 2)")(0) - 1) < 1e-12);
  assert.equal(graph.compileExpression("sqrt(16)")(0), 4);
});

test("graph: unsupported names and injection attempts are rejected", () => {
  assert.throws(() => graph.compileExpression("process.exit()"), /Unknown name|Unsupported|Bad number/);
  assert.throws(() => graph.compileExpression("x; alert(1)"), /Unsupported character/);
  assert.throws(() => graph.compileExpression("x +"), /incomplete/);
  assert.throws(() => graph.compileExpression("(x"), /closing parenthesis/);
  assert.throws(() => graph.compileExpression("y"), /Unknown name/);
});

test("graph: a plot samples the visible range and handles gaps", () => {
  const plot = graph.buildPlot("x^2", { xMin: -2, xMax: 2, samples: 5 });
  assert.equal(plot.points.length, 5);
  assert.equal(plot.points[0].x, -2);
  assert.equal(plot.points[0].y, 4);
  assert.ok(plot.yMin < 0 && plot.yMax > 4);
  const reciprocal = graph.buildPlot("1 / x", { xMin: -1, xMax: 1, samples: 3 });
  assert.equal(reciprocal.points[1].y, null, "the undefined point is preserved as a gap");
  assert.throws(() => graph.buildPlot("sqrt(-1 - x^2)", { xMin: -1, xMax: 1 }), /no real values/);
  assert.throws(() => graph.buildPlot("x", { xMin: 2, xMax: 2 }), /larger/);
});

test("periodic table: all 118 elements, lookup and search", () => {
  assert.equal(elements.ELEMENTS.length, 118);
  assert.equal(elements.ELEMENTS[0].symbol, "H");
  assert.equal(elements.ELEMENTS[117].symbol, "Og");
  assert.equal(elements.elementBySymbol("fe").name, "Iron");
  assert.equal(elements.elementBySymbol("FE").z, 26);
  assert.equal(elements.searchElements("gold")[0].symbol, "Au");
  assert.equal(elements.searchElements("26")[0].symbol, "Fe");
  assert.equal(elements.searchElements("").length, 118);
  assert.equal(elements.categoryLabel("noble"), "Noble gas");
});

test("reference view: graph and periodic-table tabs render and select an element", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.contentEl = makeDom().root;
  view.tab = "graph";
  view.render();
  assert.ok(view.contentEl && true);
  view.tab = "elements";
  const dom = makeDom();
  view.contentEl = dom.root;
  view.selectedElement = elements.elementBySymbol("Fe");
  view.render();
  assert.ok(dom.texts().includes("Periodic table"));
  assert.ok(dom.texts().includes("Fe - Iron"));
  assert.ok(dom.texts().includes("H"));
  assert.ok(dom.texts().includes("Og"));

  const blank = makeDom();
  view.contentEl = blank.root;
  view.selectedElement = elements.elementBySymbol("Tc");
  view.render();
  assert.ok(blank.texts().some((text) => text.includes("mass not listed on the AP table")));
  assert.ok(blank.texts().some((text) => text.includes("AP Chemistry Periodic Table")));
});


// AP Chemistry 2020 table. "-" marks a cell where the table prints no mass.
const AP_MASSES = `1.008 4.00 6.94 9.01 10.81 12.01 14.01 16.00 19.00 20.18 22.99 24.30 26.98 28.09 30.97 32.06 35.45 39.95 39.10 40.08 44.96 47.87 50.94 52.00 54.94 55.85 58.93 58.69 63.55 65.38 69.72 72.63 74.92 78.97 79.90 83.80 85.47 87.62 88.91 91.22 92.91 95.95 - 101.07 102.91 106.42 107.87 112.41 114.82 118.71 121.76 127.60 126.90 131.29 132.91 137.33 138.91 140.12 140.91 144.24 - 150.36 151.97 157.25 158.93 162.50 164.93 167.26 168.93 173.05 174.97 178.49 180.95 183.84 186.21 190.23 192.22 195.08 196.97 200.59 204.38 207.2 208.98 - - - - - - 232.04 231.04 238.03 - - - - - - - - - - - - - - - - - - - - - - - - - -`.trim().split(/\s+/).map((value) => (value === "-" ? "" : value));

test("periodic table: every mass and blank matches the AP Chemistry 2020 table", () => {
  assert.equal(AP_MASSES.length, 118);
  assert.deepEqual(elements.ELEMENTS.map((el) => el.mass), AP_MASSES);
  assert.equal(elements.elementBySymbol("Eu").mass, "151.97");
  assert.equal(elements.elementBySymbol("Tc").mass, "");
  assert.equal(elements.elementBySymbol("Og").mass, "");
});

test("graph: each row parses as an expression, equation, definition or implicit relation", () => {
  assert.equal(graph.parseGraphRow("sin(x)").kind, "explicit");
  assert.equal(graph.parseGraphRow("y = 2x + 1").kind, "explicit");
  assert.equal(graph.parseGraphRow("f(x) = x^2").kind, "definition");
  assert.equal(graph.parseGraphRow("g(t) = f(t) + 1").params.length, 1);
  assert.equal(graph.parseGraphRow("x = y^2").kind, "implicit");
  assert.equal(graph.parseGraphRow("y^2 = 2x + 1").kind, "implicit");
  assert.equal(graph.parseGraphRow("y = x + y").kind, "implicit");
  assert.equal(graph.parseGraphRow("   ").kind, "empty");
  assert.equal(graph.parseGraphRow("y < x").kind, "inequality");
  assert.throws(() => graph.parseGraphRow("sin(x) = 1"), /built-in/);
  assert.throws(() => graph.parseGraphRow("y = y = y"), /single "="/);
});

test("graph: multiple rows share f/g definitions and implicit curves are traced", () => {
  const built = graph.buildGraph({
    rows: ["f(x) = x^2", "g(x) = f(x) + 1", "y = g(x)", "y^2 = 2x + 1", "x^2 + y^2 = 9"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 201,
    resolution: { x: 120, y: 120 },
  });
  assert.equal(built.rows.length, 5);
  assert.equal(built.rows[0].kind, "definition");
  assert.equal(built.rows[1].kind, "definition");
  assert.deepEqual(built.definitions, ["f", "g"]);
  const explicit = built.rows[2];
  assert.equal(explicit.error, "");
  const nearest = explicit.points.reduce((best, point) => (Math.abs(point.x - 2) < Math.abs(best.x - 2) ? point : best));
  assert.ok(Math.abs(nearest.y - 5) < 0.2, "g(x) = x^2 + 1 comes from the earlier rows");
  const parabola = built.rows[3];
  assert.equal(parabola.kind, "implicit");
  assert.ok(parabola.segments.length > 20);
  assert.ok(parabola.segments.some((s) => s.x1 > 1 && s.y1 > 1), "upper branch");
  assert.ok(parabola.segments.some((s) => s.x1 > 1 && s.y1 < -1), "lower branch");
  const residuals = parabola.segments.map((s) => Math.abs(((s.y1 + s.y2) / 2) ** 2 - (2 * ((s.x1 + s.x2) / 2) + 1)));
  assert.ok(residuals.every((value) => value < 0.25));
  assert.ok(residuals.reduce((a, b) => a + b, 0) / residuals.length < 0.05);
  const circle = built.rows[4];
  assert.ok(circle.segments.length > 20);
  for (const segment of circle.segments.slice(0, 40)) {
    const mx = (segment.x1 + segment.x2) / 2;
    const my = (segment.y1 + segment.y2) / 2;
    assert.ok(Math.abs(mx * mx + my * my - 9) < 0.25);
  }
});

test("graph: one bad row reports its own error and the other rows still plot", () => {
  const built = graph.buildGraph({
    rows: ["y = x", "y = nope(x)", "y^2 = 2x + 1", ""],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 41,
    resolution: { x: 60, y: 60 },
  });
  assert.equal(built.rows[0].error, "");
  assert.equal(built.rows[0].points.length, 41);
  assert.match(built.rows[1].error, /Unknown name/);
  assert.ok(built.rows[2].segments.length > 0);
  assert.equal(built.rows[3].kind, "empty");
  assert.equal(built.rows[3].error, "");
  assert.throws(() => graph.buildGraph({ rows: ["y = x"], xMin: 2, xMax: 2 }), /larger/);
  assert.throws(() => graph.buildGraph({ rows: ["y = x"], yMin: 2, yMax: 2 }), /larger/);
});

test("reference view: graph rows can be added, hidden, edited and removed", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  assert.equal(view.graphRows.length, 2);
  assert.equal(view.graphRows[0].text, "sin(x)");
  assert.equal(view.graphRows[1].text, "x^2 + y^2 = 9", "implicit rows are offered out of the box");
  assert.ok(view.graphCanvas);

  await dom.click("Add expression");
  assert.equal(view.graphRows.length, 3);

  view.graphRows[0].hidden = true;
  view.render();
  assert.ok(dom.texts().includes("○"), "the hidden row shows a hollow swatch");

  view.removeGraphRow(0);
  assert.equal(view.graphRows.length, 2);

  const badDom = makeDom();
  view.contentEl = badDom.root;
  view.graphRows = [{ text: "y = nope(x)", hidden: false }, { text: "y^2 = 2x + 1", hidden: false }];
  view.render();
  assert.ok(badDom.texts().some((text) => /Unknown name/.test(text)), "a bad row shows its error inline");
});

test("graph: a regression row parses like Desmos", () => {
  const parsed = graph.parseGraphRow("y ~ m x + b");
  assert.equal(parsed.kind, "regression");
  assert.equal(parsed.rhs, "m x + b");
  assert.equal(graph.parseGraphRow("y_1 ~ a x_1 + b").rhs, "a x + b");
  assert.throws(() => graph.parseGraphRow("x ~ a y + b"), /starts with y/);
  assert.throws(() => graph.parseGraphRow("y ~ a x + b = 2"), /either/);
  assert.throws(() => graph.parseGraphRow("y ~ m x ~ b"), /single "~"/);
  assert.throws(() => graph.parseGraphRow("y ~"), /Both sides/);
});

test("graph: a regression row fits its parameters to the data table", () => {
  const built = graph.buildGraph({
    rows: [{ text: "y ~ m x + b" }],
    data: [{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }, { x: 4, y: 9 }],
    xMin: -1,
    xMax: 5,
    yMin: -1,
    yMax: 11,
    samples: 51,
    resolution: { x: 40, y: 40 },
  });
  const row = built.rows[0];
  assert.equal(row.kind, "regression");
  assert.equal(row.error, "");
  assert.deepEqual(row.parameters.map((param) => param.name), ["m", "b"]);
  assert.ok(Math.abs(row.parameters[0].value - 2) < 1e-6, "fitted slope is 2");
  assert.ok(Math.abs(row.parameters[1].value - 1) < 1e-6, "fitted intercept is 1");
  assert.ok(Math.abs(row.r2 - 1) < 1e-9);
  assert.equal(built.data.length, 4);
  const near = row.points.reduce((best, point) => (Math.abs(point.x - 2) < Math.abs(best.x - 2) ? point : best));
  assert.ok(Math.abs(near.y - 5) < 0.05, "the fitted line is sampled in the window");
});

test("graph: regression handles curved models and reports unusable data", () => {
  const points = [0, 1, 2, 3].map((x) => ({ x, y: 2 * Math.exp(0.5 * x) }));
  const built = graph.buildGraph({ rows: [{ text: "y ~ a e^(b x)" }], data: points, samples: 21, resolution: { x: 20, y: 20 } });
  const [a, b] = built.rows[0].parameters.map((param) => param.value);
  assert.ok(Math.abs(a - 2) < 0.01);
  assert.ok(Math.abs(b - 0.5) < 0.01);
  assert.ok(built.rows[0].r2 > 0.999);

  assert.match(graph.buildGraph({ rows: ["y ~ m x + b"], data: [{ x: 1, y: 2 }] }).rows[0].error, /at least 2 data points/);
  assert.match(graph.buildGraph({ rows: ["y ~ m x"] }).rows[0].error, /data points/);
  assert.match(graph.buildGraph({ rows: ["y ~ y x"], data: [{ x: 1, y: 2 }] }).rows[0].error, /Use x on the right/);
  assert.match(graph.buildGraph({ rows: ["y ~ q(x)"], data: [{ x: 1, y: 2 }] }).rows[0].error, /Unknown function "q"/);
  const bad = graph.buildGraph({ rows: ["y = x"], data: [{ x: "abc", y: 2 }] });
  assert.match(bad.dataError, /two numbers/);
  assert.equal(bad.rows[0].error, "", "a bad data cell does not break the other rows");
});

test("reference view: the data table feeds a regression row", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y ~ m x + b", hidden: false }];
  view.graphData = [{ x: "1", y: "3" }, { x: "2", y: "5" }, { x: "3", y: "7" }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const text = dom.texts().join(" | ");
  assert.ok(text.includes("Data table for regression rows"), "the table is rendered");
  assert.ok(/m = 2/.test(text), "the fitted slope is shown under the row");
  assert.ok(text.includes("R² = 1"));
  await dom.click("Add data point");
  assert.equal(view.graphData.length, 4);
});

test("graph: parameter rows feed later rows and accept overrides", () => {
  const parsed = graph.parseGraphRow("a = 2");
  assert.equal(parsed.kind, "parameter");
  assert.equal(parsed.name, "a");
  assert.equal(parsed.value, 2);
  assert.equal(graph.parseGraphRow("k = -1.5").value, -1.5);
  assert.throws(() => graph.parseGraphRow("sin = 2"), /built-in/);
  assert.throws(() => graph.parseGraphRow("a = x + 1"), /must be a number/);
  assert.equal(graph.parseGraphRow("x = y^2").kind, "implicit");

  const built = graph.buildGraph({ rows: ["a = 2", "y = a x"], xMin: -1, xMax: 1, yMin: -2, yMax: 2, samples: 5 });
  assert.equal(built.rows[0].kind, "parameter");
  assert.equal(built.rows[0].value, 2);
  const mid = built.rows[1].points.find((point) => Math.abs(point.x - 0.5) < 1e-9);
  assert.ok(Math.abs(mid.y - 1) < 1e-9, "a = 2 doubles x");

  const moved = graph.buildGraph({
    rows: ["a = 2", "y = a x"],
    parameters: { a: 4 },
    xMin: 1,
    xMax: 1.5,
    yMin: 0,
    yMax: 8,
    samples: 3,
  });
  assert.ok(Math.abs(moved.rows[1].points[0].y - 4) < 1e-9, "the slider value overrides the typed value");
});

test("reference view: a parameter row renders a slider and repaints", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "a = 2", hidden: false }, { text: "y = a x", hidden: false }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  assert.ok(view.graphSliderEls[0], "the slider controls are rendered");
  assert.ok(dom.texts().includes("Play"));
  assert.ok(dom.texts().includes("a = 2"));
  assert.equal(view.graphRows[0].min, "-10");
  assert.equal(view.graphRows[0].max, "10");
  assert.equal(view.graphRows[0].step, "0.1");

  view.graphRows[0].value = 3;
  view.drawGraph();
  assert.ok(dom.texts().includes("a = 3"), "the readout follows the slider value");
  view.onClose();
  assert.equal(view.graphAnimationTimer, null);
});

test("graph: inequality rows shade the correct region and draw the boundary", () => {
  const strict = graph.parseGraphRow("y < 2x + 1");
  assert.equal(strict.kind, "inequality");
  assert.equal(strict.strict, true);
  assert.equal(graph.parseGraphRow("y <= 2x + 1").strict, false);
  assert.equal(graph.parseGraphRow("x^2 + y^2 ≥ 9").op, "≥");
  assert.equal(graph.parseGraphRow("x^2 + y^2 ≤ 9").strict, false);
  assert.throws(() => graph.parseGraphRow("y <"), /Both sides/);

  const built = graph.buildGraph({
    rows: ["y < 2x + 1"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 41,
    resolution: { x: 80, y: 80 },
    regionResolution: { x: 40, y: 40 },
  });
  const row = built.rows[0];
  assert.equal(row.kind, "inequality");
  assert.equal(row.error, "");
  assert.ok(row.segments.length > 5, "the boundary is traced");
  const cellAt = (source, x, y) => {
    const region = source.rows[0].region;
    const i = Math.floor((x - region.x0) / region.dx);
    const j = Math.floor((y - region.y0) / region.dy);
    return region.cells[j * region.cols + i];
  };
  assert.equal(cellAt(built, 0, -4), 1, "below the line is shaded");
  assert.equal(cellAt(built, 0, 4), 0, "above the line is clear");

  const disk = graph.buildGraph({
    rows: ["x^2 + y^2 <= 9"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 21,
    resolution: { x: 60, y: 60 },
    regionResolution: { x: 60, y: 60 },
  });
  assert.equal(cellAt(disk, 0, 0), 1, "the centre is inside the disk");
  assert.equal(cellAt(disk, 4, 4), 0, "a corner is outside the disk");
  assert.equal(disk.rows[0].strict, false);
});

test("graph: restrictions parse and limit the plotted domain", () => {
  const parsed = graph.parseGraphRow("y = x^2 {0 < x < 3}");
  assert.equal(parsed.kind, "explicit");
  assert.equal(parsed.body, "x^2");
  assert.equal(parsed.condition, "0 < x < 3");
  assert.equal(graph.parseGraphRow("x^2 {x > 0}").condition, "x > 0");
  assert.equal(graph.parseGraphRow("y = x {x > 0} {x < 1}").condition, "x < 1 and x > 0");
  assert.equal(graph.parseGraphRow("y = {x<0: -x, x>=0: x}").condition, "", "a piecewise brace is not a restriction");

  const built = graph.buildGraph({
    rows: ["y = x^2 {0 < x < 3}"],
    xMin: -1,
    xMax: 4,
    yMin: -1,
    yMax: 10,
    samples: 51,
  });
  const row = built.rows[0];
  assert.equal(row.error, "");
  const inside = row.points.filter((point) => point.y !== null);
  assert.ok(inside.length > 0);
  assert.ok(inside.every((point) => point.x > 0 && point.x < 3), "only the restricted domain is drawn");
  const at = (x) => inside.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best));
  assert.ok(Math.abs(at(1.5).y - 2.25) < 0.05);
  assert.equal(row.points.filter((point) => point.x < 0 && point.y !== null).length, 0);
  assert.equal(row.points.filter((point) => point.x > 3 && point.y !== null).length, 0);
});

test("graph: piecewise rows switch branches and meet at the boundary", () => {
  const built = graph.buildGraph({
    rows: ["y = {x < 0: -x, x >= 0: x}"],
    xMin: -2,
    xMax: 2,
    yMin: -1,
    yMax: 3,
    samples: 41,
  });
  const row = built.rows[0];
  assert.equal(row.error, "");
  const at = (x) => row.points.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best));
  assert.ok(Math.abs(at(-1.5).y - 1.5) < 1e-9);
  assert.ok(Math.abs(at(1.5).y - 1.5) < 1e-9);
  assert.ok(Math.abs(at(0).y) < 1e-9, "the branches meet at the boundary");

  const stepped = graph.buildGraph({
    rows: ["y = {x < 0: x^2, x < 1: x, 2}"],
    xMin: -2,
    xMax: 3,
    yMin: -1,
    yMax: 3,
    samples: 51,
  });
  const steppedAt = (x) => stepped.rows[0].points.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best));
  assert.ok(Math.abs(steppedAt(-1).y - 1) < 0.05);
  assert.ok(Math.abs(steppedAt(0.5).y - 0.5) < 0.05);
  assert.ok(Math.abs(steppedAt(2.5).y - 2) < 1e-9, "the final value is the default branch");
});

test("graph: restrictions compose with sliders, y-ranges and inequalities", () => {
  const slider = graph.buildGraph({
    rows: ["a = 2", "y = x^2 {x > a}"],
    xMin: -1,
    xMax: 4,
    yMin: -1,
    yMax: 16,
    samples: 51,
  });
  assert.equal(slider.rows[0].kind, "parameter");
  const live = slider.rows[1].points.filter((point) => point.y !== null);
  assert.ok(live.length > 0);
  assert.ok(live.every((point) => point.x > 2), "the slider value is the restriction boundary");
  const moved = graph.buildGraph({
    rows: ["a = 2", "y = x^2 {x > a}"],
    parameters: { a: 3 },
    xMin: -1,
    xMax: 4,
    yMin: -1,
    yMax: 16,
    samples: 51,
  });
  assert.ok(moved.rows[1].points.filter((point) => point.y !== null).every((point) => point.x > 3));

  const band = graph.buildGraph({ rows: ["y = x {0 < y < 1}"], xMin: -2, xMax: 2, yMin: -2, yMax: 2, samples: 81 });
  const banded = band.rows[0].points.filter((point) => point.y !== null);
  assert.ok(banded.length > 0);
  assert.ok(banded.every((point) => point.y > 0 && point.y < 1), "the y-range restriction is applied");

  const circle = graph.buildGraph({
    rows: ["x^2 + y^2 = 9 {x > 0}"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 21,
    resolution: { x: 80, y: 80 },
  });
  assert.ok(circle.rows[0].segments.length > 5);
  assert.ok(circle.rows[0].segments.every((segment) => segment.x1 >= -0.2 && segment.x2 >= -0.2), "only the right half is drawn");

  const shaded = graph.buildGraph({
    rows: ["x^2 + y^2 < 9 {y > 0}"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 21,
    resolution: { x: 60, y: 60 },
    regionResolution: { x: 60, y: 60 },
  });
  const region = shaded.rows[0].region;
  const cellAt = (x, y) => region.cells[Math.floor((y - region.y0) / region.dy) * region.cols + Math.floor((x - region.x0) / region.dx)];
  assert.equal(cellAt(0, 2), 1, "the upper half is shaded");
  assert.equal(cellAt(0, -2), 0, "the lower half is not");
  assert.equal(cellAt(4, 0), 0, "outside the disk is not shaded");
});

test("reference view: restriction and piecewise rows render without an error", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [
    { text: "y = x^2 {0 < x < 3}", hidden: false },
    { text: "y = {x < 0: -x, x >= 0: x}", hidden: false },
  ];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const text = dom.texts().join(" | ");
  assert.ok(!/not valid|Unknown name|Expected|incomplete/i.test(text), "neither row reports an error");
});

test("graph: polar rows parse with theta and the theta symbol", () => {
  const parsed = graph.parseGraphRow("r = 1 + cos(theta)");
  assert.equal(parsed.kind, "polar");
  assert.equal(parsed.body, "1 + cos(theta)");
  assert.equal(graph.parseGraphRow("r = 2 sin(3 theta)").kind, "polar");
  assert.equal(graph.parseGraphRow("r = 3").kind, "polar");
  assert.equal(graph.parseGraphRow("r = 1 + cos(θ)").body, "1 + cos(theta)", "θ is accepted as theta");
  assert.equal(graph.parseGraphRow("a = 2").kind, "parameter");
  assert.equal(graph.parseGraphRow("y = cos(theta)").kind, "explicit");
});

test("graph: polar curves sweep the full turn without gaps or chords", () => {
  const circle = graph.buildGraph({ rows: ["r = 3"], xMin: -5, xMax: 5, yMin: -5, yMax: 5, samples: 400 });
  const row = circle.rows[0];
  assert.equal(row.error, "");
  assert.ok(row.points.length >= 700, "the sweep is densely sampled");
  for (const point of row.points) {
    assert.ok(point.y !== null, "every sample is finite");
    assert.ok(Math.abs(Math.hypot(point.x, point.y) - 3) < 1e-9);
  }
  const first = row.points[0];
  const last = row.points[row.points.length - 1];
  assert.ok(Math.abs(first.x - last.x) < 1e-9 && Math.abs(first.y - last.y) < 1e-9, "the sweep closes exactly at 2π");

  const cardioid = graph.buildGraph({ rows: ["r = 1 + cos(theta)"], xMin: -3, xMax: 3, yMin: -3, yMax: 3, samples: 200 });
  const points = cardioid.rows[0].points;
  assert.ok(Math.abs(points[0].x - 2) < 1e-9 && Math.abs(points[0].y) < 1e-9, "theta = 0 sits at r = 2");
  const nearest = points.reduce((best, point) => (Math.abs(point.theta - Math.PI) < Math.abs(best.theta - Math.PI) ? point : best), points[0]);
  assert.ok(Math.hypot(nearest.x, nearest.y) < 0.01, "the cusp closes at the origin");
  assert.ok(points.every((point) => point.y !== null), "a cardioid has no gaps");

  const negative = graph.buildGraph({ rows: ["r = 1 + 2 cos(theta)"], xMin: -4, xMax: 4, yMin: -4, yMax: 4, samples: 120 });
  assert.ok(negative.rows[0].points.every((point) => point.y !== null), "negative radii still plot");
});

test("graph: polar rows read sliders and restrictions", () => {
  const built = graph.buildGraph({
    rows: ["a = 2", "r = a + cos(theta) {theta < pi}"],
    xMin: -4,
    xMax: 4,
    yMin: -4,
    yMax: 4,
    samples: 120,
  });
  const polar = built.rows[1];
  assert.equal(polar.error, "");
  const drawn = polar.points.filter((point) => point.y !== null);
  assert.ok(drawn.length > 0);
  assert.ok(drawn.every((point) => point.theta < Math.PI + 1e-9), "the theta restriction limits the sweep");
  assert.ok(Math.abs(polar.points[0].x - 3) < 1e-9, "a = 2 puts the theta = 0 point at r = 3");

  const rRestriction = graph.buildGraph({ rows: ["r = 3 {r > 0}"], xMin: -5, xMax: 5, yMin: -5, yMax: 5, samples: 120 });
  assert.equal(rRestriction.rows[0].error, "");
  assert.ok(rRestriction.rows[0].points.every((point) => point.y !== null), "an r restriction keeps the curve");

  const moved = graph.buildGraph({
    rows: ["a = 2", "r = a + cos(theta)"],
    parameters: { a: 4 },
    xMin: -6,
    xMax: 6,
    yMin: -6,
    yMax: 6,
    samples: 120,
  });
  assert.ok(Math.abs(moved.rows[1].points[0].x - 5) < 1e-9, "the slider value moves the radius");
});

test("graph: unsupported polar input reports a clear error", () => {
  assert.match(graph.buildGraph({ rows: ["r = 1 + cos(x)"] }).rows[0].error, /Unknown name "x"/);
  assert.match(graph.buildGraph({ rows: ["r ="] }).rows[0].error, /Both sides/);
  assert.match(graph.buildGraph({ rows: ["r = 1 + cos(theta) {x > 0}"] }).rows[0].error, /Unknown name "x"/);
  assert.match(graph.buildGraph({ rows: ["f(x) = x {x > 0}"] }).rows[0].error, /restriction goes on an expression/);
});

test("reference view: polar rows and the polar grid render", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "r = 1 + cos(theta)", hidden: false }];
  view.graphPolarGrid = true;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const text = dom.texts().join(" | ");
  assert.ok(!/Unknown name|not valid|Expected|incomplete/i.test(text), "the polar row renders without an error");
  assert.ok(text.includes("polar grid"), "the polar grid control is present");
});

test("graph: parametric rows parse the pair, the parameter and fill", () => {
  const parsed = graph.parseGraphRow("(cos(t), sin(t))");
  assert.equal(parsed.kind, "parametric");
  assert.equal(parsed.xBody, "cos(t)");
  assert.equal(parsed.yBody, "sin(t)");
  assert.equal(parsed.fill, false);
  assert.equal(parsed.condition, "");
  const bounded = graph.parseGraphRow("(cos(t), sin(t)) {0 < t < 2pi}");
  assert.equal(bounded.kind, "parametric");
  assert.equal(bounded.condition, "0 < t < 2pi");
  const filled = graph.parseGraphRow("(cos(t), sin(t)) fill {0 < t < 2pi}");
  assert.equal(filled.kind, "parametric");
  assert.equal(filled.fill, true);
  assert.equal(filled.condition, "0 < t < 2pi");
  const theta = graph.parseGraphRow("(cos(θ), sin(θ))");
  assert.equal(theta.xBody, "cos(theta)", "θ is accepted as theta");
  assert.equal(graph.parseGraphRow("(sin(t))").kind, "explicit", "a single parenthesised expression stays explicit");
  assert.throws(() => graph.parseGraphRow("(cos(t), sin(t), 1)"), /exactly two/);
  assert.throws(() => graph.parseGraphRow("(cos(t),)"), /Both x and y/);
});

test("graph: parametric curves sweep smoothly over bounds and defaults", () => {
  const circle = graph.buildGraph({ rows: ["(cos(t), sin(t))"], xMin: -2, xMax: 2, yMin: -2, yMax: 2, samples: 200 });
  const row = circle.rows[0];
  assert.equal(row.error, "");
  assert.deepEqual(row.bounds, [0, Math.PI * 2]);
  assert.ok(row.points.length >= 380, "the sweep is densely sampled");
  for (const point of row.points) {
    assert.ok(point.y !== null, "a circle has no gaps");
    assert.ok(Math.abs(Math.hypot(point.x, point.y) - 1) < 1e-9);
  }
  assert.ok(Math.abs(row.points[0].x - 1) < 1e-9 && Math.abs(row.points[0].y) < 1e-9);
  const last = row.points[row.points.length - 1];
  assert.ok(Math.abs(last.x - 1) < 1e-9 && Math.abs(last.y) < 1e-9, "the sweep closes at 2π");
  let maxStep = 0;
  for (let i = 1; i < row.points.length; i++) {
    maxStep = Math.max(maxStep, Math.hypot(row.points[i].x - row.points[i - 1].x, row.points[i].y - row.points[i - 1].y));
  }
  assert.ok(maxStep < (Math.PI * 2) / 400 * 1.5, "consecutive samples stay adjacent");

  const bounded = graph.buildGraph({ rows: ["(t, t^2) {0 < t < 2}"], xMin: -1, xMax: 3, yMin: -1, yMax: 5, samples: 100 });
  const curve = bounded.rows[0];
  assert.equal(curve.error, "");
  assert.deepEqual(curve.bounds, [0, 2]);
  assert.ok(Math.abs(curve.points[0].x) < 1e-9 && Math.abs(curve.points[0].y) < 1e-9);
  const end = curve.points[curve.points.length - 1];
  assert.ok(Math.abs(end.x - 2) < 1e-9 && Math.abs(end.y - 4) < 1e-9, "the upper bound is reached exactly");
});

test("graph: parametric rows read sliders, definitions and restrictions", () => {
  const withSlider = graph.buildGraph({ rows: ["a = 2", "(a cos(t), a sin(t))"], xMin: -3, xMax: 3, yMin: -3, yMax: 3, samples: 100 });
  assert.ok(Math.abs(Math.hypot(withSlider.rows[1].points[0].x, withSlider.rows[1].points[0].y) - 2) < 1e-9, "the slider scales the curve");
  const moved = graph.buildGraph({ rows: ["a = 2", "(a cos(t), a sin(t))"], parameters: { a: 0.5 }, samples: 100 });
  assert.ok(Math.abs(Math.hypot(moved.rows[1].points[0].x, moved.rows[1].points[0].y) - 0.5) < 1e-9);

  const definition = graph.buildGraph({ rows: ["f(x) = x^2", "(t, f(t)) {0 < t < 2}"], samples: 100 });
  assert.equal(definition.rows[1].error, "");
  const end = definition.rows[1].points[definition.rows[1].points.length - 1];
  assert.ok(Math.abs(end.y - 4) < 1e-9, "a definition is callable in both coordinates");

  const filtered = graph.buildGraph({ rows: ["(cos(t), sin(t)) {t < pi}"], samples: 100 });
  const drawn = filtered.rows[0].points.filter((point) => point.y !== null);
  assert.ok(drawn.length > 0 && drawn.every((point) => point.t < Math.PI + 1e-9), "a one-sided condition filters the default sweep");

  const gap = graph.buildGraph({ rows: ["(sqrt(t - 3), t)"], xMin: -1, xMax: 3, yMin: 0, yMax: 7, samples: 100 });
  assert.equal(gap.rows[0].error, "");
  assert.ok(gap.rows[0].points.some((point) => point.y === null), "a non-real coordinate leaves a gap");
});

test("graph: parametric fill shades a closed curve and rejects the rest", () => {
  const filled = graph.buildGraph({ rows: ["(cos(t), sin(t)) fill"], samples: 100 });
  assert.equal(filled.rows[0].error, "");
  assert.ok(filled.rows[0].polygon.length >= 200, "the polygon follows the curve");
  assert.ok(filled.rows[0].polygon.every((point) => Math.abs(Math.hypot(point.x, point.y) - 1) < 1e-9));

  const open = graph.buildGraph({ rows: ["(t, t^2) fill {0 < t < 2}"], samples: 100 });
  assert.match(open.rows[0].error, /closed curve/);

  const gaps = graph.buildGraph({ rows: ["(sqrt(t - 3), t) fill"], xMin: -1, xMax: 3, yMin: 0, yMax: 7, samples: 100 });
  assert.match(gaps.rows[0].error, /continuous/);
});

test("graph: unsupported parametric input reports a clear error", () => {
  assert.match(graph.buildGraph({ rows: ["(cos(x), sin(x))"] }).rows[0].error, /Unknown name "x"/);
  assert.match(graph.buildGraph({ rows: ["(t, )"] }).rows[0].error, /Both x and y/);
  assert.match(graph.buildGraph({ rows: ["(t, t) {0 < t < q}"] }).rows[0].error, /parametric bound must be a number/i);
  assert.match(graph.buildGraph({ rows: ["(t, t) {2 < t < 1}"] }).rows[0].error, /larger than its start/);
  assert.match(graph.buildGraph({ rows: ["(sqrt(-1 - t), t)"] }).rows[0].error, /no values in this window/);
});

test("reference view: parametric and filled rows render", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [
    { text: "(cos(t), sin(t)) fill", hidden: false },
    { text: "(t, t^2) {0 < t < 2}", hidden: false },
  ];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const text = dom.texts().join(" | ");
  assert.ok(!/Unknown name|not valid|Expected|incomplete/i.test(text), "parametric rows render without an error");
  assert.ok(text.toLowerCase().includes("parametric"), "the note explains parametric rows");
});

test("graph: pairs are points unless they use the parameter", () => {
  const point = graph.parseGraphRow("(1, 2)");
  assert.equal(point.kind, "point");
  assert.equal(point.xBody, "1");
  assert.equal(point.yBody, "2");
  assert.equal(point.style, "closed");
  assert.equal(point.label, "");
  const sliderPoint = graph.parseGraphRow("(a, b)");
  assert.equal(sliderPoint.kind, "point", "a slider pair is a point");
  assert.equal(graph.parseGraphRow("(-3, 0.5)").kind, "point");
  assert.equal(graph.parseGraphRow("(cos(t), sin(t))").kind, "parametric", "t keeps a pair parametric");
  assert.equal(graph.parseGraphRow("(theta, 2)").kind, "parametric", "theta keeps a pair parametric");
  assert.equal(graph.parseGraphRow("(sin(t))").kind, "explicit");
  const list = graph.parseGraphRow("[(1, 2), (3, 4)]");
  assert.equal(list.kind, "points");
  assert.equal(list.pairs.length, 2);
  const open = graph.parseGraphRow("(1, 2) open");
  assert.equal(open.kind, "point");
  assert.equal(open.style, "open");
  const labelled = graph.parseGraphRow('(1, 2) "A" open');
  assert.equal(labelled.label, "A");
  assert.equal(labelled.style, "open");
  const filtered = graph.parseGraphRow("(1, 2) {x > 0}");
  assert.equal(filtered.kind, "point");
  assert.equal(filtered.condition, "x > 0");
});

test("graph: points build markers, not a polyline", () => {
  const built = graph.buildGraph({ rows: ["(1, 2)", '(0, 0) "origin" open', "[(1, 2), (3, 4)]"], samples: 100 });
  const single = built.rows[0];
  assert.equal(single.error, "");
  assert.equal(single.kind, "point");
  assert.equal(single.points, undefined, "a point is never sampled as a line");
  assert.deepEqual(single.markers, [{ x: 1, y: 2, label: "(1, 2)" }]);
  assert.equal(single.style, "closed");

  const labelled = built.rows[1];
  assert.equal(labelled.style, "open");
  assert.equal(labelled.markers[0].label, "origin");

  const list = built.rows[2];
  assert.equal(list.error, "");
  assert.equal(list.markers.length, 2);
  assert.deepEqual(list.markers.map((marker) => marker.label), ["(1, 2)", "(3, 4)"]);
  assert.equal(list.points, undefined);
});

test("graph: point markers follow the view transform and clamp labels on-canvas", () => {
  const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
  const middle = graph.markerLayout([{ x: 0, y: 0, label: "(0, 0)" }], view, 400, 320);
  assert.deepEqual(middle[0], { x: 200, y: 160, label: "(0, 0)", labelX: 208, labelY: 152, align: "left" });

  const corner = graph.markerLayout([{ x: 10, y: 10, label: "(10, 10)" }], view, 400, 320);
  assert.equal(corner[0].x, 400);
  assert.equal(corner[0].y, 0);
  assert.equal(corner[0].align, "right", "a label at the right edge flips inward");
  assert.ok(corner[0].labelX <= 400);
  assert.equal(corner[0].labelY, 16, "a label at the top edge drops below the marker");
  for (const marker of middle.concat(corner)) {
    assert.ok(marker.labelX >= 0 && marker.labelX <= 400);
    assert.ok(marker.labelY >= 0 && marker.labelY <= 320);
  }

  const scaled = graph.markerLayout([{ x: 1, y: 2, label: "(1, 2)" }], { xMin: 0, xMax: 2, yMin: 0, yMax: 4 }, 200, 200);
  assert.equal(scaled[0].x, 100);
  assert.equal(scaled[0].y, 100);
});

test("graph: point rows read sliders, definitions and restrictions", () => {
  const withSliders = graph.buildGraph({ rows: ["a = 2", "b = 3", "(a, b)"], samples: 100 });
  assert.deepEqual(withSliders.rows[2].markers, [{ x: 2, y: 3, label: "(2, 3)" }]);
  const moved = graph.buildGraph({ rows: ["a = 2", "b = 3", "(a, b)"], parameters: { a: 5, b: 1 }, samples: 100 });
  assert.deepEqual(moved.rows[2].markers, [{ x: 5, y: 1, label: "(5, 1)" }], "a slider update moves the marker and its label");

  const definition = graph.buildGraph({ rows: ["f(x) = x + 1", "(2, f(2))"], samples: 100 });
  assert.equal(definition.rows[1].error, "");
  assert.equal(definition.rows[1].markers[0].y, 3);

  const kept = graph.buildGraph({ rows: ["[(1, 2), (-1, 2)] {x > 0}"], samples: 100 });
  assert.equal(kept.rows[0].markers.length, 1);
  assert.equal(kept.rows[0].error, "");

  const removed = graph.buildGraph({ rows: ["(-1, 2) {x > 0}"] });
  assert.equal(removed.rows[0].markers.length, 0);
  assert.match(removed.rows[0].error, /No point matches/);
});

test("graph: unsupported point input reports a clear error", () => {
  assert.match(graph.buildGraph({ rows: ["(x, 2)"] }).rows[0].error, /Unknown name "x"/);
  assert.match(graph.buildGraph({ rows: ["[]"] }).rows[0].error, /at least one point/);
  assert.match(graph.buildGraph({ rows: ["[(1, 2), 3]"] }).rows[0].error, /needs a pair/);
  assert.match(graph.buildGraph({ rows: ["(1, 2) fill"] }).rows[0].error, /Fill needs a curve/);
  assert.match(graph.buildGraph({ rows: ["[(1, 2)] fill"] }).rows[0].error, /not a point list/);
});

test("reference view: points, lists and open markers render", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [
    { text: "(1, 2)", hidden: false },
    { text: "[(0, 0), (2, 2)] open", hidden: false },
  ];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const text = dom.texts().join(" | ");
  assert.ok(!/Unknown name|not valid|Expected|incomplete/i.test(text), "point rows render without an error");
  assert.ok(/point marker/i.test(text), "the note explains point markers");
});

test("graph: the reciprocal and hyperbolic families evaluate", () => {
  const val = (text) => graph.compileExpression(text)(0);
  assert.equal(val("sec(0)"), 1);
  assert.ok(Math.abs(val("csc(pi / 2)") - 1) < 1e-12);
  assert.ok(Math.abs(val("cot(pi / 4)") - 1) < 1e-12);
  assert.ok(Number.isNaN(val("sec(pi / 2)")), "sec has a gap at its pole");
  assert.ok(Number.isNaN(val("csc(0)")));
  assert.ok(Number.isNaN(val("cot(0)")));
  assert.equal(val("sinh(0)"), 0);
  assert.equal(val("cosh(0)"), 1);
  assert.equal(val("tanh(0)"), 0);
  assert.ok(Math.abs(val("csch(1)") - 1 / Math.sinh(1)) < 1e-12);
  assert.equal(val("sech(0)"), 1);
  assert.ok(Math.abs(val("coth(2)") - 1 / Math.tanh(2)) < 1e-12);
  assert.ok(Math.abs(val("asinh(sinh(1))") - 1) < 1e-12);
  assert.ok(Math.abs(val("acosh(cosh(2))") - 2) < 1e-12);
  assert.ok(Math.abs(val("atanh(tanh(0.5))") - 0.5) < 1e-12);
  assert.ok(Math.abs(val("acsch(csch(1))") - 1) < 1e-12);
  assert.ok(Math.abs(val("asech(sech(0.5))") - 0.5) < 1e-12);
  assert.ok(Math.abs(val("acoth(coth(2))") - 2) < 1e-12);
  assert.ok(Number.isNaN(val("acosh(0.5)")), "acosh keeps its domain");
  assert.ok(Number.isNaN(val("atanh(1)")), "atanh keeps its domain");
});

test("graph: sign, round and tau evaluate", () => {
  const val = (text) => graph.compileExpression(text)(0);
  assert.equal(val("sign(-3)"), -1);
  assert.equal(val("sign(0)"), 0);
  assert.equal(val("sign(2.5)"), 1);
  assert.equal(val("round(2.5)"), 3, "halves round away from zero");
  assert.equal(val("round(-2.5)"), -3);
  assert.equal(val("round(2.4)"), 2);
  assert.ok(Math.abs(val("tau") - Math.PI * 2) < 1e-12);
  assert.ok(Math.abs(val("sin(tau)") - 0) < 1e-12);
});

test("graph: two-value functions evaluate and reject bad arguments", () => {
  const val = (text) => graph.compileExpression(text)(0);
  assert.equal(val("mod(7, 3)"), 1);
  assert.equal(val("mod(-1, 3)"), 2, "mod follows the divisor sign");
  assert.equal(val("mod(1.5, 1)"), 0.5);
  assert.ok(Number.isNaN(val("mod(1, 0)")));
  assert.ok(Math.abs(val("nthroot(8, 3)") - 2) < 1e-12);
  assert.ok(Math.abs(val("nthroot(-8, 3)") + 2) < 1e-12, "an odd root accepts a negative radicand");
  assert.ok(Number.isNaN(val("nthroot(-4, 2)")), "an even root of a negative is not real");
  assert.ok(Math.abs(val("nthroot(16, 4)") - 2) < 1e-12);
  assert.equal(val("gcd(12, 18)"), 6);
  assert.equal(val("gcd(-12, 18)"), 6);
  assert.equal(val("gcd(0, 0)"), 0);
  assert.equal(val("lcm(4, 6)"), 12);
  assert.equal(val("lcm(0, 5)"), 0);
  assert.equal(val("nCr(5, 2)"), 10);
  assert.equal(val("nPr(5, 2)"), 20);
  assert.equal(val("nCr(6, 0)"), 1);
  assert.ok(Number.isNaN(graph.compileExpression("gcd(x, 2)")(1.5)), "a non-whole argument yields no value");
  assert.ok(Number.isNaN(graph.compileExpression("nCr(x, 2)")(5.5)));
  assert.ok(Number.isNaN(graph.compileExpression("nPr(x, 2)")(-1)));
  assert.ok(Number.isNaN(graph.compileExpression("nthroot(x, 2)")(-4)));
});

test("graph: malformed function calls report inline instead of drawing", () => {
  assert.match(graph.buildGraph({ rows: ["y = gcd(1.5, 2)"] }).rows[0].error, /gcd needs whole numbers/);
  assert.match(graph.buildGraph({ rows: ["y = lcm(2, 3.5)"] }).rows[0].error, /lcm needs whole numbers/);
  assert.match(graph.buildGraph({ rows: ["y = nCr(5, 6)"] }).rows[0].error, /0 ≤ r ≤ n/);
  assert.match(graph.buildGraph({ rows: ["y = nPr(4, 5)"] }).rows[0].error, /0 ≤ r ≤ n/);
  assert.match(graph.buildGraph({ rows: ["y = nthroot(8, 2.5)"] }).rows[0].error, /whole root/);
  assert.match(graph.buildGraph({ rows: ["y = mod(1, 2, 3)"] }).rows[0].error, /mod takes 2 values/);
  assert.match(graph.buildGraph({ rows: ["y = sinh(1, 2)"] }).rows[0].error, /sinh takes one value/);
  assert.match(graph.buildGraph({ rows: ["tau = 2"] }).rows[0].error, /built-in name/);
  assert.match(graph.buildGraph({ rows: ["y = arcsinh(x)"] }).rows[0].error, /Unknown name "arcsinh"/);
});

test("graph: new functions compose with sliders, definitions, polar, parametric and points", () => {
  const built = graph.buildGraph({
    rows: ["a = 2", "g(x) = nthroot(x, 3)", "y = a sinh(x)", "y = g(x)", "r = sec(theta)", "(pi, tau)"],
    xMin: -2,
    xMax: 2,
    yMin: -10,
    yMax: 10,
    samples: 200,
  });
  const curve = built.rows[2];
  assert.equal(curve.error, "");
  const drawn = curve.points.filter((point) => point.y !== null);
  assert.ok(drawn.length > 100);
  const middle = drawn.find((point) => Math.abs(point.x) < 0.02);
  assert.ok(Math.abs(middle.y - 2 * Math.sinh(middle.x)) < 1e-9, "the slider drives the new function");

  const definition = built.rows[3];
  assert.equal(definition.error, "");
  const cube = definition.points.find((point) => Math.abs(point.x + 1.5) < 0.02);
  assert.ok(cube.y < 0 && Math.abs(cube.y - Math.cbrt(cube.x)) < 1e-6, "a nthroot definition draws across negative x");

  assert.equal(built.rows[4].error, "");
  assert.ok(built.rows[4].points.some((point) => point.y !== null), "sec draws in polar form");

  assert.equal(built.rows[5].kind, "point");
  assert.ok(Math.abs(built.rows[5].markers[0].x - Math.PI) < 1e-12);
  assert.ok(Math.abs(built.rows[5].markers[0].y - Math.PI * 2) < 1e-12, "tau is a point coordinate");
});

test("graph: a new function samples through the view transform without Infinity", () => {
  const built = graph.buildGraph({
    rows: ["y = 2 sinh(x)", "y = sec(x)"],
    xMin: -2,
    xMax: 2,
    yMin: -12,
    yMax: 12,
    samples: 400,
  });
  const curve = built.rows[0];
  assert.equal(curve.error, "");
  const first = curve.points[0];
  assert.ok(Math.abs(first.x + 2) < 1e-9);
  assert.ok(Math.abs(first.y - 2 * Math.sinh(-2)) < 1e-9);
  const px = (x) => ((x - built.xMin) / (built.xMax - built.xMin)) * 400;
  const py = (y) => 320 - ((y - built.yMin) / (built.yMax - built.yMin)) * 320;
  assert.ok(Math.abs(px(first.x) - 0) < 1e-9, "the first sample sits on the left edge");
  assert.ok(Math.abs(py(first.y) - (320 - ((2 * Math.sinh(-2) + 12) / 24) * 320)) < 1e-9);

  const sec = built.rows[1];
  assert.equal(sec.error, "");
  assert.ok(sec.points.every((point) => point.y === null || Number.isFinite(point.y)), "sec never yields Infinity");
  assert.ok(sec.points.filter((point) => point.y !== null).length > 300);
  assert.ok(Number.isNaN(graph.compileExpression("sec(pi / 2)")(0)), "the pole is a gap");
});


test("graph: roots, intercepts and extrema are refined, and restrictions hide excluded roots", () => {
  const built = graph.buildGraph({ rows: ["y = x^2 - 4"], xMin: -5, xMax: 5, yMin: -6, yMax: 22, samples: 41 });
  const row = built.rows[0];
  assert.equal(row.error, "");
  const roots = row.interest.filter((point) => point.kinds.includes("root"));
  assert.equal(roots.length, 2);
  assert.ok(Math.abs(roots[0].x + 2) < 1e-6, "the left root is refined by bisection");
  assert.ok(Math.abs(roots[1].x - 2) < 1e-6);
  assert.ok(roots.every((point) => Math.abs(point.y) < 1e-9));
  const intercept = row.interest.find((point) => point.kinds.includes("intercept"));
  assert.ok(intercept && Math.abs(intercept.y + 4) < 1e-9);
  assert.ok(intercept.kinds.includes("minimum"), "the vertex is both the intercept and the minimum");

  const positive = graph.buildGraph({ rows: ["y = x^2 + 1"], xMin: -2, xMax: 2, yMin: 0, yMax: 6, samples: 21 }).rows[0];
  const low = positive.interest.find((point) => point.kinds.includes("minimum"));
  assert.ok(low && Math.abs(low.x) < 1e-9 && Math.abs(low.y - 1) < 1e-9);

  const restricted = graph.buildGraph({ rows: ["y = x^2 - 4 {x > 0}"], xMin: -5, xMax: 5, yMin: -6, yMax: 22, samples: 41 }).rows[0];
  const live = restricted.interest.filter((point) => point.kinds.includes("root"));
  assert.equal(live.length, 1, "a restriction hides the root it excludes");
  assert.ok(Math.abs(live[0].x - 2) < 1e-6);
  assert.ok(built.interest.length >= row.interest.length, "the graph collects every row's points");
});

test("graph: crossings between two rows are found, and a tangency is not", () => {
  const built = graph.buildGraph({ rows: ["y = x^2", "y = 2x + 3"], xMin: -5, xMax: 5, yMin: -5, yMax: 25, samples: 81 });
  const crossings = built.interest.filter((point) => point.kinds.includes("intersection"));
  assert.equal(crossings.length, 2);
  assert.ok(Math.abs(crossings[0].x + 1) < 1e-6);
  assert.ok(Math.abs(crossings[1].x - 3) < 1e-6);
  assert.deepEqual(crossings[0].rows, [0, 1]);
  assert.ok(crossings.every((point) => Math.abs(point.x * point.x - (2 * point.x + 3)) < 1e-6));
  assert.equal(built.rows[1].interest.filter((point) => point.kinds.includes("intersection")).length, 2, "the later row carries the crossings");

  const apart = graph.buildGraph({ rows: ["y = x^2", "y = -1"], xMin: -2, xMax: 2, yMin: -3, yMax: 5, samples: 21 });
  assert.equal(apart.interest.filter((point) => point.kinds.includes("intersection")).length, 0, "a tangency with no sign change is not a crossing");
  const single = graph.buildGraph({ rows: ["y = x"], xMin: -2, xMax: 2, yMin: -2, yMax: 2, samples: 21 });
  assert.equal(single.interest.filter((point) => point.kinds.includes("intersection")).length, 0);
});

test("graph: the cursor trace interpolates a curve and reports a gap as nothing", () => {
  const built = graph.buildGraph({ rows: ["y = x^2", "y = 1 / x"], xMin: -2, xMax: 2, yMin: -5, yMax: 5, samples: 41 });
  const onSample = graph.traceAt(built, 1.5).find((trace) => trace.rowIndex === 0);
  assert.ok(onSample && Math.abs(onSample.y - 2.25) < 1e-9);
  const between = graph.traceAt(built, 1.55).find((trace) => trace.rowIndex === 0);
  assert.ok(between && Math.abs(between.y - 1.55 * 1.55) < 0.02, "between samples it interpolates");
  assert.equal(graph.traceAt(built, 0).some((trace) => trace.rowIndex === 1), false, "the pole is a gap");
  assert.deepEqual(graph.traceAt(built, 42), [], "an x outside the window reports nothing");
  const polar = graph.buildGraph({ rows: ["r = 3"], xMin: -5, xMax: 5, yMin: -5, yMax: 5, samples: 60 });
  assert.deepEqual(graph.traceAt(polar, 2), [], "only explicit and fitted rows trace by x");
});

test("reference view: points of interest and the cursor trace paint without errors", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "y = x^2 - 4", hidden: false }, { text: "y = 2x", hidden: false }];
  view.render();
  assert.equal(view.graphInterest, true, "points of interest are on by default");
  assert.ok(view.graphTraceEl);
  view.drawGraph();
  assert.ok(view.graphBuilt.interest.length >= 3);
  assert.ok(view.graphBuilt.interest.some((point) => point.kinds.includes("intersection")));
  view.graphTrace = { x: 1, y: -3 };
  view.drawGraph();
  view.graphInterest = false;
  view.drawGraph();
  assert.equal(view.graphInterest, false);
});


test("graph: the viewport pans and zooms about the focus with bounded spans", () => {
  const start = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
  const zoomed = graph.zoomView(start, 0.5, { x: 5, y: 5 });
  assert.equal(zoomed.xMax - zoomed.xMin, 10);
  assert.equal(zoomed.yMax - zoomed.yMin, 10);
  assert.ok(Math.abs(zoomed.xMin + 2.5) < 1e-9, "the focus keeps its place");
  assert.ok(Math.abs(zoomed.xMax - 7.5) < 1e-9);
  assert.ok(Math.abs((5 - zoomed.xMin) / 10 - 0.75) < 1e-9, "the focus is at the same fraction as before");
  const panned = graph.panView(start, 0.25, -0.25);
  assert.equal(panned.xMin, -5);
  assert.equal(panned.yMin, -15);
  const tiny = graph.zoomView(start, 1e-9, { x: 0, y: 0 });
  assert.ok(Math.abs(tiny.xMax - tiny.xMin - graph.VIEW_LIMITS.minSpan) < 1e-9, "zoom in is bounded");
  const huge = graph.zoomView(start, 1e9);
  assert.ok(Math.abs(huge.xMax - huge.xMin - graph.VIEW_LIMITS.maxSpan) < 1e-6, "zoom out is bounded");
  assert.equal(graph.clampView({ xMin: 2, xMax: 2 }).xMin, -10, "an unusable window falls back to the default");
  assert.equal(graph.clampView({ xMin: -1, xMax: 1, yMin: -4, yMax: 4 }).yMax, 4);
});

test("graph: points of interest, intersections and the trace stay correct in a panned and zoomed window", () => {
  const panned = graph.buildGraph({ rows: ["y = x^2 - 4", "y = 2x"], xMin: 1, xMax: 5, yMin: -2, yMax: 10, samples: 81 });
  const roots = panned.interest.filter((point) => point.kinds.includes("root"));
  assert.equal(roots.length, 1, "the root at -2 is outside the window");
  assert.ok(Math.abs(roots[0].x - 2) < 1e-6);
  const crossings = panned.interest.filter((point) => point.kinds.includes("intersection"));
  assert.equal(crossings.length, 1, "x = 1 - sqrt(5) is outside the window");
  assert.ok(Math.abs(crossings[0].x - (1 + Math.sqrt(5))) < 1e-6);
  const trace = graph.traceAt(panned, 3);
  assert.ok(Math.abs(trace.find((row) => row.rowIndex === 0).y - 5) < 1e-9);
  assert.ok(Math.abs(trace.find((row) => row.rowIndex === 1).y - 6) < 1e-9);

  const zoomed = graph.buildGraph({ rows: ["y = x^2 - 4"], xMin: 1.9, xMax: 2.1, yMin: -0.2, yMax: 0.2, samples: 61 });
  const tight = zoomed.interest.filter((point) => point.kinds.includes("root"));
  assert.equal(tight.length, 1);
  assert.ok(Math.abs(tight[0].x - 2) < 1e-9, "a zoomed window refines the same root");
  assert.ok(Math.abs(graph.traceAt(zoomed, 2)[0].y) < 1e-9);

  const fitted = graph.fitView(panned);
  assert.ok(fitted.xMin < 1 && fitted.xMax > 5, "auto-fit covers the drawn data");
  assert.ok(fitted.yMin < -1 && fitted.yMax > 9);
  assert.deepEqual(graph.fitView({ rows: [] }), { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
});

test("reference view: pan, zoom, lock and reset control one persisted viewport", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "y = x^2 - 4", hidden: false }];
  view.render();
  const start = Object.assign({}, view.graphViewport);
  view.zoomGraph(0.5);
  assert.ok(view.graphViewport.xMax - view.graphViewport.xMin < start.xMax - start.xMin, "zoom in narrows the window");
  const beforePan = Object.assign({}, view.graphViewport);
  view.onGraphKeydown({ key: "ArrowRight", preventDefault() {} });
  assert.ok(view.graphViewport.xMin > beforePan.xMin, "the arrow key pans");
  assert.ok(Math.abs(view.graphViewport.xMax - view.graphViewport.xMin - (beforePan.xMax - beforePan.xMin)) < 1e-9, "panning keeps the span");
  view.graphLocked = true;
  view.persistGraphView();
  const lockedSpan = view.graphViewport.xMax - view.graphViewport.xMin;
  view.zoomGraph(0.5);
  view.onGraphKeydown({ key: "ArrowLeft", preventDefault() {} });
  view.resetGraphView();
  assert.equal(view.graphViewport.xMax - view.graphViewport.xMin, lockedSpan, "a locked viewport ignores zoom, pan and reset");
  assert.equal(plugin.settings.reference.graph.locked, true);

  const restored = new T.ReferenceView({ app }, plugin);
  assert.equal(restored.graphLocked, true, "the lock survives a reload");
  assert.equal(restored.graphViewport.xMin, view.graphViewport.xMin);
  assert.equal(restored.graphViewport.xMax, view.graphViewport.xMax);

  view.graphLocked = false;
  view.resetGraphView();
  assert.ok(view.graphViewport.xMin <= -2 && view.graphViewport.xMax >= 2, "reset fits the expression");
  assert.equal(plugin.settings.reference.graph.locked, false);
});

test("reference view: the viewport controls are focusable labelled buttons on a keyboard canvas", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labelled = (name) => dom.all.find((element) => element.meta && element.meta.tag === "button" && (element.meta.attr || element.meta.attrs || {})["aria-label"] === name);
  for (const name of ["Zoom in", "Zoom out", "Reset view to fit the expressions", "Lock the viewport"]) {
    assert.ok(labelled(name), `a labelled button exists for ${name}`);
  }
  const canvas = dom.all.find((element) => element.meta && element.meta.tag === "canvas");
  assert.equal((canvas.meta.attr || canvas.meta.attrs || {}).tabindex, "0");
  assert.match((canvas.meta.attr || canvas.meta.attrs || {})["aria-label"], /arrow keys pan/i);
  await dom.click("Reset view");
  for (const name of ["Zoom in", "Zoom out"]) {
    const control = labelled(name);
    assert.equal(control.meta.text, "", `${name} carries no glyph text`);
    assert.ok(control.children.some((kid) => kid.meta.icon === (name === "Zoom in" ? "plus" : "minus")), `${name} draws its icon`);
    for (const handler of control.handlers.filter((h) => h.ev === "click")) await handler.fn({});
  }
  for (const name of ["Remove expression 1", "Copy expression 1", "Duplicate expression 1"]) {
    const control = labelled(name);
    assert.ok(control, `a labelled button exists for ${name}`);
    assert.equal(control.meta.text, "", `${name} carries no glyph text`);
  }
  assert.ok(labelled("Remove expression 1").children.some((kid) => kid.meta.icon === "x"));
  assert.ok(labelled("Copy expression 1").children.some((kid) => kid.meta.icon === "copy"));
  assert.ok(labelled("Duplicate expression 1").children.some((kid) => kid.meta.icon === "copy-plus"));
});


test("graph: tick steps stay readable and pi/degree labels cover zero, negatives and multiples past 2pi", () => {
  assert.equal(graph.formatAxisTick(0, { axis: "x", piTicks: true }), "0");
  assert.equal(graph.formatAxisTick(Math.PI / 2, { axis: "x", piTicks: true }), "\u03c0/2");
  assert.equal(graph.formatAxisTick(-Math.PI / 2, { axis: "x", piTicks: true }), "-\u03c0/2");
  assert.equal(graph.formatAxisTick(Math.PI, { axis: "x", piTicks: true }), "\u03c0");
  assert.equal(graph.formatAxisTick(-Math.PI, { axis: "x", piTicks: true }), "-\u03c0");
  assert.equal(graph.formatAxisTick(3 * Math.PI / 2, { axis: "x", piTicks: true }), "3\u03c0/2");
  assert.equal(graph.formatAxisTick(2 * Math.PI, { axis: "x", piTicks: true }), "2\u03c0");
  assert.equal(graph.formatAxisTick(3 * Math.PI, { axis: "x", piTicks: true }), "3\u03c0");
  assert.equal(graph.formatAxisTick(4 * Math.PI, { axis: "x", piTicks: true }), "4\u03c0");
  assert.equal(graph.formatAxisTick(0, { axis: "x", angleMode: "degrees" }), "0\u00b0");
  assert.equal(graph.formatAxisTick(Math.PI / 2, { axis: "x", angleMode: "degrees" }), "90\u00b0");
  assert.equal(graph.formatAxisTick(-Math.PI, { axis: "x", angleMode: "degrees" }), "-180\u00b0");
  assert.equal(graph.formatAxisTick(2 * Math.PI, { axis: "x", angleMode: "degrees" }), "360\u00b0");
  assert.equal(graph.formatAxisTick(Math.PI / 2, { axis: "y", piTicks: true }), "1.5708", "the y axis stays decimal");

  const pi = graph.axisTicks(-10, 10, 7, { axis: "x", piTicks: true });
  assert.ok(pi.ticks.length >= 5 && pi.ticks.length <= 15);
  assert.ok(pi.ticks.every((value) => Math.abs(value / (Math.PI / 2) - Math.round(value / (Math.PI / 2))) < 1e-6));
  assert.ok(Math.abs(pi.minorStep * 5 - pi.step) < 1e-12, "minor lines share the major scale");
  const narrow = graph.axisTicks(-0.01, 0.01, 7, { axis: "x", piTicks: true });
  assert.ok(narrow.ticks.length >= 2, "a narrow window falls back to decimal ticks");
  assert.ok(narrow.minors.length < 60, "a narrow window does not draw thousands of minor lines");
  for (const span of [graph.VIEW_LIMITS.minSpan, graph.VIEW_LIMITS.maxSpan]) {
    const plain = graph.axisTicks(-span / 2, span / 2, 7);
    assert.ok(plain.ticks.length >= 2 && plain.ticks.length <= 30);
    assert.ok(plain.minors.length < 200);
    const angled = graph.axisTicks(-span / 2, span / 2, 7, { axis: "x", piTicks: true });
    assert.ok(angled.minors.length < 200);
  }
  const degrees = graph.axisTicks(-10, 10, 7, { axis: "x", angleMode: "degrees" });
  assert.ok(degrees.ticks.length >= 3);
  assert.ok(degrees.ticks.every((value) => Math.abs((value * 180) / Math.PI - Math.round((value * 180) / Math.PI / 90) * 90) < 1e-6));
  assert.equal(graph.formatTickValue(2.5), "2.5");
});

test("reference view: display settings render labels without changing samples, points of interest or the trace", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "y = x^2 - 4", hidden: false }, { text: "y = 2x", hidden: false }];
  view.render();
  const signature = (built) => JSON.stringify({
    rows: built.rows.map((row) => ({ kind: row.kind, points: row.points || null, interest: row.interest || null })),
    interest: built.interest,
    trace: graph.traceAt(built, 1.5),
  });
  view.graphDisplay = { minorGrid: false, axisLabels: false, piTicks: false, angle: "radians" };
  view.drawGraph();
  const plain = signature(view.graphBuilt);
  assert.ok(view.graphBuilt.interest.some((point) => point.kinds.includes("intersection")));
  for (const display of [
    { minorGrid: true, axisLabels: true, piTicks: true, angle: "radians" },
    { minorGrid: true, axisLabels: true, piTicks: true, angle: "degrees" },
    { minorGrid: true, axisLabels: false, piTicks: false, angle: "degrees" },
  ]) {
    view.graphDisplay = display;
    view.drawGraph();
    assert.equal(signature(view.graphBuilt), plain, "display options must not change geometry, points of interest or the trace");
  }
});

test("reference view: display controls are labelled, default off, and persist with the graph settings", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  assert.deepEqual(view.graphDisplay, { minorGrid: false, axisLabels: false, piTicks: false, angle: "radians" }, "existing blocks keep the old rendering");
  const labelled = (name) => dom.all.find((element) => element.meta && (element.meta.attr || {})["aria-label"] === name);
  for (const name of ["Minor gridlines", "Axis labels", "Pi ticks"]) {
    const box = labelled(name);
    assert.ok(box, `a labelled checkbox exists for ${name}`);
    assert.equal(box.meta.attr.type, "checkbox");
  }
  const angle = labelled("Angle mode");
  assert.ok(angle);
  assert.equal(angle.meta.tag, "select");
  view.graphDisplay = { minorGrid: true, axisLabels: true, piTicks: true, angle: "degrees" };
  view.persistGraphDisplay();
  assert.deepEqual(plugin.settings.reference.graph.display, view.graphDisplay, "the display options persist beside the viewport");
  assert.ok(plugin.settings.reference.graph.view, "persisting display keeps the stored window");
  const restored = new T.ReferenceView({ app }, plugin);
  assert.deepEqual(restored.graphDisplay, { minorGrid: true, axisLabels: true, piTicks: true, angle: "degrees" }, "the options restore on reload");
});


test("graph: row styles default to the pre-1.185 values and clamp to on-screen bounds", () => {
  assert.deepEqual(graph.resolveRowStyle(null), { width: 2, dashed: false, fillOpacity: 0.16, pointSize: 4.5 });
  assert.equal(graph.resolveRowStyle({ width: 0 }).width, 1);
  assert.equal(graph.resolveRowStyle({ width: 99 }).width, 8);
  assert.equal(graph.resolveRowStyle({ fillOpacity: -1 }).fillOpacity, 0);
  assert.equal(graph.resolveRowStyle({ fillOpacity: 2 }).fillOpacity, 1);
  assert.equal(graph.resolveRowStyle({ pointSize: 0 }).pointSize, 2);
  assert.equal(graph.resolveRowStyle({ pointSize: 99 }).pointSize, 12);
  assert.equal(graph.resolveRowStyle({ dashed: true }).dashed, true);
  assert.deepEqual(graph.DASH_PATTERN, [6, 4]);
  const unstyled = graph.buildGraph({ rows: ["y = x^2 - 4"], xMin: -5, xMax: 5, yMin: -6, yMax: 22, samples: 41 });
  assert.deepEqual(unstyled.rows[0].styling, { width: 2, dashed: false, fillOpacity: 0.16, pointSize: 4.5 });
  const explicit = graph.buildGraph({ rows: [{ text: "y = x^2 - 4", styling: {} }], xMin: -5, xMax: 5, yMin: -6, yMax: 22, samples: 41 });
  const strip = (built) => JSON.stringify({ rows: built.rows.map((row) => ({ points: row.points, interest: row.interest })), interest: built.interest });
  assert.equal(strip(explicit), strip(unstyled), "an unstyled block renders exactly as before");
});

test("reference view: style controls appear only where they apply and are labelled", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [
    { text: "y = x^2 - 4", hidden: false },
    { text: "(1, 2)", hidden: false },
    { text: "(cos(t), sin(t)) fill", hidden: false },
    { text: "f(x) = x^2", hidden: false },
  ];
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  const has = (text) => labels().some((label) => label === text);
  assert.ok(has("Line width for expression 1"));
  assert.ok(has("Dashed line for expression 1"));
  assert.equal(has("Point size for expression 1"), false, "a curve has no point size control");
  assert.ok(has("Point size for expression 2"), "a point row gets a point size");
  assert.equal(has("Line width for expression 2"), false, "a point row has no width control");
  assert.ok(has("Fill opacity for expression 3"), "only a filled row gets fill opacity");
  assert.equal(has("Line width for expression 4"), false, "a definition has nothing to stroke");
  const width = dom.all.find((element) => element.meta && (element.meta.attr || {})["aria-label"] === "Line width for expression 1");
  assert.equal(width.meta.attr.type, "number");
  assert.equal(String(width.meta.attr.min), "1");
  assert.equal(String(width.meta.attr.max), "8");
});

test("reference view: styles persist per row, restore on reload, and never change the geometry", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [
    { text: "y = x^2 - 4", hidden: false },
    { text: "y = 2x", hidden: false },
    { text: "(1, 2)", hidden: false },
    { text: "(cos(t), sin(t)) fill", hidden: false },
  ];
  view.render();
  const signature = (built) => JSON.stringify({
    rows: built.rows.map((row) => ({ points: row.points || null, markers: row.markers || null, polygon: row.polygon || null, interest: row.interest || null })),
    interest: built.interest,
    trace: graph.traceAt(built, 1.5),
  });
  view.drawGraph();
  const plain = signature(view.graphBuilt);
  view.graphRows[0].styling = { width: 8, dashed: true, fillOpacity: 1, pointSize: 12 };
  view.graphRows[1].styling = { width: 1, dashed: true, fillOpacity: 0, pointSize: 2 };
  view.graphRows[2].styling = { width: 8, dashed: false, fillOpacity: 0, pointSize: 12 };
  view.graphRows[3].styling = { width: 1, dashed: true, fillOpacity: 0, pointSize: 2 };
  view.persistGraphState();
  view.drawGraph();
  assert.equal(signature(view.graphBuilt), plain, "styles are rendering only");
  assert.ok(view.graphBuilt.interest.some((point) => point.kinds.includes("intersection")));
  view.graphViewport = { xMin: -10000, xMax: 10000, yMin: -10000, yMax: 10000 };
  view.drawGraph();
  view.graphViewport = { xMin: -0.01, xMax: 0.01, yMin: -0.01, yMax: 0.01 };
  view.drawGraph();
  assert.equal(view.graphBuilt.rows[0].styling.width, 8, "styles survive both zoom extremes");

  const stored = plugin.settings.reference.graph.rows;
  assert.equal(stored.length, 4);
  assert.deepEqual(stored[0].styling, { width: 8, dashed: true, fillOpacity: 1, pointSize: 12 });
  const restored = new T.ReferenceView({ app }, plugin);
  assert.equal(restored.graphRows.length, 4);
  assert.equal(restored.graphRows[0].text, "y = x^2 - 4");
  assert.deepEqual(restored.graphRows[0].styling, { width: 8, dashed: true, fillOpacity: 1, pointSize: 12 });
  assert.deepEqual(restored.graphRows[2].styling, { width: 8, dashed: false, fillOpacity: 0, pointSize: 12 });
  assert.deepEqual(restored.graphRows[3].styling, { width: 1, dashed: true, fillOpacity: 0, pointSize: 2 });
});


test("graph export: CSV fields, expression text, scale and names are exact", () => {
  const ex = T.graphExport;
  assert.equal(ex.csvCell("a,b"), '"a,b"');
  assert.equal(ex.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(ex.csvCell("two\nlines"), '"two\nlines"');
  assert.equal(ex.csvCell("plain"), "plain");
  const rows = [{ x: "1", y: "2" }, { x: "3,5", y: 'a"b' }, { x: "", y: "" }, { x: "4", y: "line\nbreak" }];
  assert.equal(ex.tableCsv(rows), 'x,y\n1,2\n"3,5","a""b"\n4,"line\nbreak"');
  assert.equal(ex.tableCsv([]), "");
  assert.equal(ex.tableCsv([{ x: "", y: "  " }]), "");
  assert.equal(ex.expressionsText([{ text: "y = x^2 - 4" }, { text: "  " }, { text: "(cos(t), sin(t)) fill" }]), "y = x^2 - 4\n(cos(t), sin(t)) fill");
  assert.equal(ex.expressionsText([]), "");
  assert.equal(ex.exportScale(undefined), 1);
  assert.equal(ex.exportScale(2), 2);
  assert.equal(ex.exportScale(9), 3);
  assert.equal(ex.exportScale(0.5), 1);
  const when = new Date(2026, 10, 2, 22, 5, 9);
  assert.equal(ex.exportFileName("graph", when, "png"), "graph-20261102-220509.png");
  assert.equal(ex.exportFileName("graph-data", when, "csv"), "graph-data-20261102-220509.csv");
  assert.equal(ex.exportFileName("graph", new Date(NaN), "png").startsWith("graph-"), true);
});

test("graph export: PNG bytes come from a blob or a data URL and failures are honest", async () => {
  const ex = T.graphExport;
  const bytes = new Uint8Array([137, 80, 78, 71]);
  const fromBlob = { toBlob(callback) { callback({ arrayBuffer: async () => bytes.buffer }); } };
  assert.deepEqual(Array.from(await ex.canvasPngBytes(fromBlob)), [137, 80, 78, 71]);
  const fromUrl = { toDataURL: () => "data:image/png;base64," + Buffer.from(bytes).toString("base64") };
  assert.deepEqual(Array.from(await ex.canvasPngBytes(fromUrl)), [137, 80, 78, 71]);
  let message = "";
  try {
    await ex.canvasPngBytes({ toBlob(callback) { callback(null); } });
  } catch (e) {
    message = e.message;
  }
  assert.match(message, /could not be encoded/);
  message = "";
  try {
    await ex.canvasPngBytes(null);
  } catch (e) {
    message = e.message;
  }
  assert.match(message, /No canvas/);
  message = "";
  try {
    await ex.canvasPngBytes({});
  } catch (e) {
    message = e.message;
  }
  assert.match(message, /cannot encode a PNG/);
});

test("reference view: PNG, CSV and copy controls are labelled, save the drawn state and change nothing", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [
    { text: "y = x^2 - 4", hidden: false, styling: { width: 5, dashed: true } },
    { text: "(1, 2)", hidden: false },
  ];
  view.graphData = [{ x: "1", y: "2" }, { x: "3,5", y: 'a"b' }, { x: "", y: "" }];
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Export graph as PNG", "Export data table as CSV", "Copy all expressions", "Copy expression 1", "Copy expression 2"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing button: ${label}`);
  }
  global.devicePixelRatio = 2;
  view.drawGraph();
  const signature = (built) => JSON.stringify({
    rows: built.rows.map((row) => ({ points: row.points || null, markers: row.markers || null, polygon: row.polygon || null, interest: row.interest || null, styling: row.styling })),
    interest: built.interest,
    trace: graph.traceAt(built, 1.5),
  });
  const before = signature(view.graphBuilt);
  const calls = [];
  const ctx = new Proxy({}, {
    get: (_target, property) => {
      if (property === "measureText") return () => ({ width: 10 });
      return (...args) => { calls.push(String(property)); return undefined; };
    },
    set: () => true,
  });
  const exportCanvas = { width: 0, height: 0, getContext: () => ctx, toBlob(callback) { callback({ arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer }); } };
  global.document = { createElement: (tag) => (tag === "canvas" ? exportCanvas : {}) };
  const image = await view.exportGraphImage();
  const csv = await view.exportGraphCsv();
  delete global.document;
  delete global.devicePixelRatio;

  assert.equal(image.ok, true, JSON.stringify(image));
  assert.match(image.path, /^Exports\/graph-\d{8}-\d{6}\.png$/);
  assert.equal(exportCanvas.width, 1280, "PNG uses the device pixel ratio");
  assert.equal(exportCanvas.height, 640);
  assert.ok(calls.indexOf("lineTo") >= 0 && calls.indexOf("fillText") >= 0, "the exported scene is painted, not blank");
  const saved = app.createdBinary[0];
  assert.equal(saved.path, image.path);
  assert.deepEqual(Array.from(saved.buffer), [137, 80, 78, 71]);

  assert.equal(csv.ok, true, JSON.stringify(csv));
  const csvFile = app.created.find((file) => file.path === csv.path);
  assert.match(csv.path, /^Exports\/graph-data-\d{8}-\d{6}\.csv$/);
  assert.equal(csvFile.text, 'x,y\n1,2\n"3,5","a""b"\n');

  const all = await view.copyGraphExpressions();
  assert.equal(all.ok, false);
  assert.equal(all.reason, "clipboard");
  const one = await view.copyGraphExpression(0);
  assert.equal(one.reason, "clipboard");
  const blank = await view.copyGraphExpression(5);
  assert.equal(blank.reason, "empty");
  assert.equal(signature(view.graphBuilt), before, "export paths never touch the graph");
});

test("reference view: empty exports are refused without throwing", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "", hidden: false }];
  view.graphData = [];
  view.render();
  view.drawGraph();
  assert.equal((await view.exportGraphCsv()).reason, "empty");
  assert.equal((await view.exportGraphImage()).reason, "empty");
  assert.equal((await view.copyGraphExpressions()).reason, "empty");
  assert.equal(app.created, undefined, "nothing is written when there is nothing to export");
});


test("graph examples: every catalogue entry parses and draws", () => {
  const ex = T.graphExamples;
  assert.equal(ex.EXAMPLES.length, 7);
  const ids = ex.EXAMPLES.map((example) => example.id);
  assert.equal(new Set(ids).size, ids.length, "example ids are unique");
  for (const example of ex.EXAMPLES) {
    assert.ok(example.name.length > 0 && example.rows.length > 0);
    const built = graph.buildGraph({
      rows: example.rows,
      xMin: -10,
      xMax: 10,
      yMin: -10,
      yMax: 10,
      samples: 200,
      resolution: { x: 200, y: 100 },
      regionResolution: { x: 80, y: 40 },
    });
    assert.equal(built.rows.length, example.rows.length);
    for (const row of built.rows) {
      assert.equal(row.error || "", "", `${example.id} reports no error`);
      const drawn = (row.points || []).filter((point) => point.y !== null).length + (row.markers || []).length + (row.region ? 1 : 0);
      assert.ok(drawn > 0, `${example.id} draws something`);
    }
  }
  assert.equal(ex.exampleById("parabola").name, "Parabola");
  assert.equal(ex.exampleById("nope"), null);
  const copy = ex.exampleTexts("trig");
  copy.push("mutated");
  assert.equal(ex.exampleTexts("trig").length, 2, "the catalogue is not mutated");
});

test("reference view: the keypad inserts at the caret and the gallery loads examples", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "", hidden: false }];
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Insert x", "Insert power", "Insert sine", "Insert theta", "Insert less than or equal"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing keypad button: ${label}`);
  }
  for (const label of ["Load example: Parabola", "Load example: Polar rose", "Load example: Piecewise"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing example button: ${label}`);
  }

  const input = view.graphRowInputs[0];
  input.value = "y = ";
  input.selectionStart = 4;
  input.selectionEnd = 4;
  input.setSelectionRange = (start, end) => {
    input.selectionStart = start;
    input.selectionEnd = end;
  };
  view.graphKeypadIndex = 0;
  const inserted = view.insertGraphToken("sin(");
  assert.equal(inserted.ok, true);
  assert.equal(view.graphRows[0].text, "y = sin(");
  assert.equal(input.value, "y = sin(");
  assert.equal(inserted.caret, 8);
  assert.equal(plugin.settings.reference.graph.rows[0].text, "y = sin(", "the keypad edit is persisted");
  const replacedToken = view.insertGraphToken("2)");
  assert.equal(view.graphRows[0].text, "y = sin(2)");
  assert.equal(replacedToken.caret, 10);

  view.graphRows = [{ text: "y = x", hidden: false }];
  view.render();
  const appended = view.loadGraphExample("parabola");
  assert.equal(appended.ok, true);
  assert.equal(appended.replaced, false, "typed rows are kept");
  assert.equal(view.graphRows.length, 2);
  assert.deepEqual(view.graphRows.map((row) => row.text), ["y = x", "y = x^2 - 4"]);
  assert.equal(plugin.settings.reference.graph.rows.length, 2);

  view.graphRows = [{ text: "   ", hidden: false }];
  view.render();
  const replaced = view.loadGraphExample("trig");
  assert.equal(replaced.replaced, true, "an empty list is replaced");
  assert.deepEqual(view.graphRows.map((row) => row.text), ["y = sin(x)", "y = cos(x)"]);
  assert.equal(view.loadGraphExample("missing").reason, "unknown");
});

test("reference view: the keypad refuses an empty row list without throwing", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [];
  view.render();
  const result = view.insertGraphToken("x");
  assert.equal(result.ok, false);
  assert.equal(result.reason, "empty");
});


test("statistics: list parsing, summary values and correlation", () => {
  const s = T.statistics;
  assert.deepEqual(s.parseNumberList("1, 2; 3\n4").values, [1, 2, 3, 4]);
  assert.equal(s.parseNumberList("  ").reason, "empty");
  assert.equal(s.parseNumberList("").message, "Enter at least one number.");
  const invalid = s.parseNumberList("1, x, 3");
  assert.equal(invalid.reason, "invalid");
  assert.match(invalid.message, /“x”/);
  assert.equal(s.parseNumberList("1 Infinity").reason, "invalid");
  assert.equal(s.parseNumberList("1 NaN").reason, "invalid");
  assert.deepEqual(s.parseNumberList("-2.5, +3").values, [-2.5, 3]);

  const d = s.describe([1, 2, 3, 4]);
  assert.equal(d.count, 4);
  assert.equal(d.sum, 10);
  assert.equal(d.mean, 2.5);
  assert.equal(d.median, 2.5);
  assert.equal(d.q1, 1.75);
  assert.equal(d.q3, 3.25);
  assert.equal(d.min, 1);
  assert.equal(d.max, 4);
  assert.ok(Math.abs(d.stdev - Math.sqrt(5 / 3)) < 1e-12, "sample standard deviation uses n - 1");

  const single = s.describe([5]);
  assert.equal(single.median, 5);
  assert.equal(single.stdev, null, "one value has no sample deviation");
  assert.equal(single.q1, 5);
  assert.equal(single.q3, 5);
  const repeated = s.describe([2, 2, 2]);
  assert.equal(repeated.mean, 2);
  assert.equal(repeated.stdev, 0);
  assert.equal(repeated.q1, 2);
  assert.equal(repeated.q3, 2);

  assert.equal(s.correlation([1, 2, 3], [2, 4, 6]), 1);
  assert.equal(s.correlation([1, 2, 3], [6, 4, 2]), -1);
  assert.equal(s.correlation([2, 2, 2], [1, 2, 3]), null, "no variation gives no correlation");
  assert.equal(s.correlation([1, 2], [1, 2, 3]), null, "mismatched lengths give no correlation");
  assert.equal(s.quantile([4, 1, 3, 2], 0.5), 2.5);
  assert.equal(s.quantile([1, 2, 3, 4], 0), 1);
  assert.equal(s.quantile([1, 2, 3, 4], 1), 4);
});

test("statistics: the report refuses empty, invalid and mismatched input", () => {
  const s = T.statistics;
  const empty = s.statisticsReport("", "", "");
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, "empty");
  const invalid = s.statisticsReport("1, two");
  assert.equal(invalid.reason, "invalid");
  assert.match(invalid.message, /“two”/);

  const ok = s.statisticsReport("1, 2, 3, 4", "1, 2, 3, 4", "2, 4, 6, 8");
  assert.equal(ok.ok, true);
  assert.equal(ok.stats.mean, 2.5);
  assert.equal(ok.correlation, 1);
  assert.equal(ok.correlationError, "");

  const mismatch = s.statisticsReport("1, 2", "1, 2, 3", "1, 2");
  assert.match(mismatch.correlationError, /same number of values/);
  const flat = s.statisticsReport("1, 2, 3", "2, 2, 2", "1, 2, 3");
  assert.match(flat.correlationError, /variation/);
  const half = s.statisticsReport("1, 2", "1, 2", "");
  assert.equal(half.ok, true);
  assert.equal(half.correlation, null);
  assert.match(half.correlationError, /Enter at least one number/);
  const none = s.statisticsReport("1, 2");
  assert.equal(none.correlation, null);
  assert.equal(none.correlationError, "");
});

test("reference view: the statistics panel computes values and reports bad input", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Statistics values", "Statistics x values", "Statistics y values", "Calculate statistics"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing statistics control: ${label}`);
  }

  const empty = view.calculateGraphStatistics();
  assert.equal(empty.reason, "empty");
  assert.match(view.graphStats.result, /Enter at least one number/);

  view.graphStats = { values: "1, 2, 3, 4", x: "1, 2, 3, 4", y: "2, 4, 6, 8", result: "" };
  view.render();
  const report = view.calculateGraphStatistics();
  assert.equal(report.ok, true);
  assert.equal(report.correlation, 1);
  for (const part of ["n 4", "mean 2.5", "median 2.5", "stdev 1.29099", "Q1 1.75", "Q3 3.25", "min 1", "max 4", "r 1"]) {
    assert.ok(view.graphStats.result.indexOf(part) >= 0, `result is missing ${part}: ${view.graphStats.result}`);
  }

  view.graphStats.values = "1, x";
  const bad = view.calculateGraphStatistics();
  assert.equal(bad.reason, "invalid");
  assert.match(view.graphStats.result, /not a finite number/);
  view.graphStats.values = "5";
  const single = view.calculateGraphStatistics();
  assert.equal(single.ok, true);
  assert.match(view.graphStats.result, /stdev —/);
});


test("calculus: derivative and integral values, edges and reversed bounds", () => {
  const c = T.calculus;
  const square = T.referenceGraph.compileExpression("x^2", {});
  const slope = c.numericDerivative(square, 3);
  assert.equal(slope.ok, true);
  assert.ok(Math.abs(slope.value - 6) < 1e-6, `slope was ${slope.value}`);
  assert.equal(c.numericDerivative(() => 5, 2).value, 0, "a flat function has slope 0");
  assert.equal(c.numericDerivative((x) => Math.sqrt(x), 0).reason, "undefined");
  assert.equal(c.numericDerivative(null, 1).reason, "function");
  assert.equal(c.numericDerivative(square, 1, { step: 0 }).reason, "step");
  assert.equal(c.numericDerivative(square, 1, { step: NaN }).reason, "step");
  assert.equal(c.numericDerivative(square, Infinity).reason, "point");

  const area = c.definiteIntegral(square, 0, 1);
  assert.equal(area.ok, true);
  assert.ok(Math.abs(area.value - 1 / 3) < 1e-9, `area was ${area.value}`);
  const backwards = c.definiteIntegral(square, 1, 0);
  assert.ok(Math.abs(backwards.value + 1 / 3) < 1e-9, "reversed bounds negate the integral");
  assert.equal(c.definiteIntegral(square, 2, 2).value, 0);
  assert.equal(c.definiteIntegral((x) => 1 / (x - 0.5), 0, 1).reason, "undefined", "a pole stops the integral");
  assert.equal(c.definiteIntegral(square, 0, 1, { tolerance: 0 }).reason, "tolerance");
  assert.equal(c.definiteIntegral(square, 0, 1, { tolerance: NaN }).reason, "tolerance");
  assert.equal(c.definiteIntegral(square, 0, Infinity).reason, "bounds");
  assert.equal(c.definiteIntegral(undefined, 0, 1).reason, "function");
});

test("calculus: sums and products handle empty, single and non-evaluable ranges", () => {
  const c = T.calculus;
  assert.equal(c.summation((x) => x, 1, 4).value, 10);
  assert.deepEqual(c.summation((x) => x, 4, 1), { ok: true, value: 0, terms: 0 });
  assert.equal(c.summation((x) => x, 5, 5).value, 5);
  assert.equal(c.productOver((x) => x, 1, 4).value, 24);
  assert.deepEqual(c.productOver((x) => x, 4, 1), { ok: true, value: 1, terms: 0 });
  assert.equal(c.productOver((x) => x, 5, 5).value, 5);
  assert.equal(c.productOver(() => 0, 1, 3).value, 0);
  assert.equal(c.summation((x) => x, 1.5, 3).reason, "range");
  assert.equal(c.productOver((x) => x, 1, Infinity).reason, "range");
  assert.equal(c.summation((x) => x, 1, 3, { limit: 2 }).reason, "range");
  assert.equal(c.summation(() => NaN, 1, 3).reason, "undefined");
  assert.equal(c.productOver(() => Infinity, 1, 2).reason, "undefined");
  assert.equal(c.summation(null, 1, 2).reason, "function");
  assert.equal(c.parseScalar("NaN").reason, "invalid");
  assert.equal(c.parseScalar("").reason, "empty");
  assert.equal(c.parseScalar("-2.5").value, -2.5);
});

test("reference view: the calculus panel computes and reports failures with a Notice", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Calculus expression", "Calculus lower bound", "Calculus upper bound", "Calculate derivative", "Calculate integral", "Calculate sum", "Calculate product"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing calculus control: ${label}`);
  }
  const { obsidian } = require("./helpers/load");

  view.graphCalculus = { expression: "x^2", a: "3", b: "1", result: "" };
  view.render();
  const derivative = view.calculateGraphCalculus("derivative");
  assert.equal(derivative.ok, true);
  assert.ok(Math.abs(derivative.value - 6) < 1e-6);
  assert.match(view.graphCalculus.result, /^Derivative at 3 = 6/);
  const integral = view.calculateGraphCalculus("integral");
  assert.equal(integral.ok, true);
  assert.ok(Math.abs(integral.value + 26 / 3) < 1e-6);
  assert.match(view.graphCalculus.result, /^Integral from 3 to 1 = -8\.6666/);

  view.graphCalculus = { expression: "x", a: "1", b: "4", result: "" };
  view.render();
  assert.equal(view.calculateGraphCalculus("sum").value, 10);
  assert.match(view.graphCalculus.result, /^Sum from 1 to 4 = 10/);
  assert.equal(view.calculateGraphCalculus("product").value, 24);
  assert.match(view.graphCalculus.result, /^Product from 1 to 4 = 24/);

  view.graphCalculus = { expression: "", a: "0", b: "1", result: "" };
  view.render();
  const noticesBefore = obsidian.notices.length;
  const missing = view.calculateGraphCalculus("derivative");
  assert.equal(missing.reason, "function");
  assert.equal(obsidian.notices.length, noticesBefore + 1, "the failure raises one Notice");
  assert.match(obsidian.notices[obsidian.notices.length - 1], /Enter an expression in x/);

  view.graphCalculus = { expression: "x^2", a: "NaN", b: "1", result: "" };
  view.render();
  const badBound = view.calculateGraphCalculus("integral");
  assert.equal(badBound.reason, "invalid");
  assert.match(view.graphCalculus.result, /not a finite number/);

  view.graphCalculus = { expression: "x +", a: "0", b: "1", result: "" };
  view.render();
  assert.equal(view.calculateGraphCalculus("integral").ok, false, "a bad expression is refused");
  assert.ok(view.graphCalculus.result.length > 0);
});


test("graph accessibility: every row kind has a text summary", () => {
  const a = T.graphAccessibility;
  const built = graph.buildGraph({
    rows: ["y = x^2", "r = 2 cos(3 theta)", "(cos(t), sin(t)) fill", "x^2 + y^2 = 9", "y < 2x + 1", "(1, 2)", "[(1, 2), (3, 4)]", "f(x) = x^2", "a = 2"],
    xMin: -10,
    xMax: 10,
    yMin: -10,
    yMax: 10,
    samples: 200,
    resolution: { x: 200, y: 100 },
    regionResolution: { x: 80, y: 40 },
  });
  const summaries = built.rows.map((row, index) => a.rowSummary(row, index));
  assert.equal(summaries.length, 9);
  for (const [index, summary] of summaries.entries()) {
    assert.match(summary, new RegExp(`^Row ${index + 1},`));
  }
  assert.match(summaries[0], /curve with \d+ sampled points/);
  assert.match(summaries[0], /point of interest/);
  assert.match(summaries[1], /^Row 2, r = 2 cos\(3 theta\): polar curve with \d+ sampled points/);
  assert.match(summaries[2], /parametric curve with \d+ sampled points/);
  assert.match(summaries[3], /implicit curve with \d+ segments/);
  assert.match(summaries[4], /shaded inequality region/);
  assert.match(summaries[5], /point with 1 marker/);
  assert.match(summaries[6], /point list with 2 markers/);
  assert.match(summaries[7], /a definition, not drawn/);
  assert.match(summaries[8], /a slider with value 2/);
  const whole = a.graphSummary(built);
  assert.match(whole, /^Graph with 9 rows\./);
  assert.match(whole, /x from -10 to 10, y from -10 to 10/);
  assert.ok(whole.indexOf(summaries[0]) > 0);
});

test("graph accessibility: missing and non-finite values are described honestly", () => {
  const a = T.graphAccessibility;
  assert.match(a.rowSummary({ text: "sqrt(x)", kind: "explicit", points: [{ x: -1, y: null }] }, 0), /no real values in this window/);
  assert.match(a.rowSummary({ text: "sqrt(x)", kind: "explicit", points: [{ x: -1, y: NaN }] }, 0), /no real values in this window/);
  const error = a.rowSummary({ text: "y =", kind: "explicit", error: "Expected an expression." }, 1);
  assert.match(error, /Expected an expression\.$/);
  assert.equal(error.endsWith(".."), false, "the error keeps one full stop");
  const longText = "y = " + "x + ".repeat(60) + "1";
  const long = a.rowSummary({ text: longText, kind: "explicit", points: [{ x: 0, y: 1 }] }, 2);
  assert.ok(long.indexOf(longText) > 0, "a long expression is kept in full");
  assert.match(long, /curve with 1 sampled point/);
  assert.equal(a.graphSummary({ rows: [] }), "The graph is empty. Add an expression to draw a graph.");
  assert.equal(a.rowSummary(null, 0), "Row 1: nothing to draw.");
  assert.match(a.rowSummary({ text: "a =", kind: "parameter", value: NaN }, 0), /slider with value —/);
  assert.match(a.rowSummary({ text: "y < x", kind: "inequality", region: null }, 0), /no shaded region/);
});

test("graph accessibility: the data table follows drawn order and formatting", () => {
  const a = T.graphAccessibility;
  const built = graph.buildGraph({
    rows: ["y = x^2", "(1, 2)", "f(x) = x^2"],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    samples: 100,
    resolution: { x: 100, y: 50 },
  });
  const table = a.graphTable(built);
  assert.equal(table.ok, true);
  assert.equal(table.caption, "Graph data table");
  assert.deepEqual(table.headers, ["Row", "Expression", "Kind", "What is drawn"]);
  assert.equal(table.rows.length, 3);
  assert.deepEqual(table.rows.map((row) => row.number), ["1", "2", "3"]);
  assert.deepEqual(table.rows.map((row) => row.expression), ["y = x^2", "(1, 2)", "f(x) = x^2"]);
  assert.deepEqual(table.rows.map((row) => row.kind), ["curve", "point", "definition"]);
  assert.match(table.rows[0].detail, /sampled points/);
  assert.match(table.rows[2].detail, /not drawn/);
  const empty = a.graphTable({ rows: [] });
  assert.deepEqual(empty, { ok: false, reason: "empty", message: "Draw a graph before opening the data table." });
  assert.equal(a.graphTable(null).reason, "empty");
});

test("reference view: the summary is exposed and the table degrades with a Notice", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [{ text: "y = x^2", hidden: false }, { text: "(1, 2)", hidden: false }];
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  assert.ok(labels().indexOf("Show graph data table") >= 0);
  assert.ok(labels().indexOf("Graph row summaries") >= 0);
  const summaryEl = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Graph row summaries");
  assert.ok(summaryEl.classes.has("qt-sr-only"), "the summary is screen-reader only");
  assert.match(summaryEl.meta.text || "", /^Graph with 2 rows\./);
  assert.match(summaryEl.meta.text || "", /Row 1, y = x\^2/);

  const report = view.toggleGraphTable(true);
  assert.equal(report.ok, true);
  const tables = dom.all.filter((element) => element.meta && element.meta.tag === "table");
  assert.equal(tables.length, 1);
  assert.equal(tables[0].meta.attr["aria-label"], "Graph data table");
  const captions = dom.all.filter((element) => element.meta && element.meta.tag === "caption");
  assert.equal(captions.length, 1);
  assert.equal(captions[0].meta.text, "Graph data table");
  const columnHeaders = dom.all.filter((element) => element.meta && element.meta.tag === "th" && (element.meta.attr || {}).scope === "col");
  assert.deepEqual(columnHeaders.map((element) => element.meta.text), ["Row", "Expression", "Kind", "What is drawn"]);
  const rowHeaders = dom.all.filter((element) => element.meta && element.meta.tag === "th" && (element.meta.attr || {}).scope === "row");
  assert.deepEqual(rowHeaders.map((element) => element.meta.text), ["1", "2"]);

  const { obsidian } = require("./helpers/load");
  view.graphRows = [];
  view.render();
  view.drawGraph();
  const noticesBefore = obsidian.notices.length;
  const empty = view.toggleGraphTable(true);
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, "empty");
  assert.equal(obsidian.notices.length, noticesBefore + 1, "an empty graph raises a Notice");
  assert.match(obsidian.notices[obsidian.notices.length - 1], /Draw a graph before opening the data table/);
});

test("graph folders: grouping, visibility and summaries are pure", () => {
  const folders = T.graphFolders;
  const rows = [
    { folder: "Basics", collapsed: false },
    { text: "y = x" },
    { text: "y = x^2" },
    { folder: "  Hard  ", collapsed: true },
    { text: "y = sin(x)" },
    { text: "y = cos(x)" },
  ];
  assert.equal(folders.isFolderRow(rows[0]), true);
  assert.equal(folders.isFolderRow(rows[1]), false);
  assert.equal(folders.isFolderRow(null), false);
  const groups = folders.folderGroups(rows);
  assert.equal(groups.length, 2);
  assert.deepEqual(
    groups.map((group) => ({ index: group.index, end: group.end, name: group.name, count: group.count, collapsed: group.collapsed })),
    [
      { index: 0, end: 3, name: "Basics", count: 2, collapsed: false },
      { index: 3, end: 6, name: "Hard", count: 2, collapsed: true },
    ]
  );
  assert.deepEqual(folders.rowVisibility(rows), [false, true, true, false, false, false]);
  assert.equal(
    folders.folderSummary(rows),
    "Folders: Basics (2 expressions, expanded), Hard (2 expressions, collapsed). Collapsed folders are not drawn."
  );
  assert.equal(folders.folderSummary([{ text: "y = x" }]), "");
  assert.equal(folders.folderSummary([{ folder: "", collapsed: false }]), "Folders: Untitled folder (0 expressions, expanded).");
  assert.equal(folders.folderName({ folder: "   " }), "Untitled folder");
  assert.equal(folders.normalizeFolderName("  a   b  "), "a b");
  assert.equal(folders.normalizeFolderName("x".repeat(90)).length, folders.MAX_FOLDER_NAME);
  const expanded = rows.map((row) => Object.assign({}, row));
  expanded[3].collapsed = false;
  assert.deepEqual(folders.rowVisibility(expanded), [false, true, true, false, true, true]);
});

test("reference view: folders collapse, hide their rows, persist and reach the screen-reader summary", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.graphRows = [
    { folder: "Basics", collapsed: false },
    { text: "y = x^2", hidden: false },
    { folder: "Hidden", collapsed: true },
    { text: "y = sin(x)", hidden: false },
  ];
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  assert.ok(labels().includes("Collapse folder Basics"));
  assert.ok(labels().includes("Expand folder Hidden"));
  assert.ok(labels().includes("Folder name 3"));
  assert.equal(view.graphRowInputs.filter(Boolean).length, 1, "a collapsed folder's rows are not rendered");
  assert.deepEqual(view.graphRowInputs.filter(Boolean).map((input) => input.value), ["y = x^2"], "only the expanded folder's row is editable");
  const toggle = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Expand folder Hidden");
  assert.equal(toggle.meta.attr["aria-expanded"], "false");

  view.drawGraph();
  assert.equal(view.graphBuilt.rows[0].kind, "empty");
  assert.equal(view.graphBuilt.rows[1].kind, "explicit");
  assert.equal(view.graphBuilt.rows[2].kind, "empty");
  assert.equal(view.graphBuilt.rows[3].kind, "empty", "a row inside the collapsed folder is not drawn");
  const summaryEl = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Graph row summaries");
  assert.match(summaryEl.meta.text, /Folders: Basics \(1 expression, expanded\), Hidden \(1 expression, collapsed\)\./);
  assert.match(summaryEl.meta.text, /Collapsed folders are not drawn/);

  assert.equal(view.toggleGraphFolder(2), false);
  assert.equal(view.graphRows[2].collapsed, false);
  view.render();
  assert.equal(view.graphRowInputs.filter(Boolean).length, 2, "expanding shows the folder's rows again");

  view.persistGraphState();
  const stored = plugin.settings.reference.graph.rows;
  assert.deepEqual(stored[0], { folder: "Basics", collapsed: false });
  assert.equal(stored[1].text, "y = x^2");
  assert.deepEqual(stored[2], { folder: "Hidden", collapsed: false });
  const restored = new T.ReferenceView({ app }, plugin);
  assert.equal(restored.graphRows.length, 4);
  assert.equal(restored.graphRows[0].folder, "Basics");
  assert.equal(restored.graphRows[2].folder, "Hidden");
  assert.equal(restored.graphRows[3].text, "y = sin(x)");

  assert.equal(view.removeGraphFolder(0), true, "removing a folder header keeps its rows");
  assert.equal(view.graphRows.length, 3);
  assert.equal(view.graphRows.filter((row) => T.graphFolders.isFolderRow(row)).length, 1);

  const addDom = makeDom();
  view.contentEl = addDom.root;
  view.render();
  await addDom.click("Add folder");
  assert.equal(view.graphRows[view.graphRows.length - 2].folder, "Folder");
  assert.equal(view.graphRows[view.graphRows.length - 1].text, "");
  assert.equal(view.removeGraphFolder(0), false, "an expression is not a folder");
});

test("graph table: columns, computed expressions, named pairs and summaries are pure", () => {
  const t = T.graphTable;
  const columns = t.normalizeColumns([
    { name: "time" },
    { name: "x" },
    { name: "x" },
    { name: "total", expression: "2 * time" },
  ]);
  assert.deepEqual(columns.map((column) => column.name), ["time", "x", "x_2", "total"]);
  assert.equal(columns[3].expression, "2 * time");
  assert.equal(t.normalizeColumns([{ name: "bad name!" }]).length, 2, "at least two columns are kept");
  assert.equal(t.normalizeColumns([{ name: "1st" }])[0].name, "c_1st");
  assert.equal(t.normalizeColumns([]).length, 2);
  assert.equal(t.normalizeColumns(new Array(20).fill({})).length, t.MAX_COLUMNS);

  const resolved = t.resolveTable(columns, [{ time: "2", x: "3" }, { time: "4", x: "" }]);
  assert.deepEqual(resolved.byName.time.values, [2, 4]);
  assert.deepEqual(resolved.byName.total.values, [4, 8]);
  assert.deepEqual(resolved.byName.x_2.values, [null, null], "a renamed duplicate column starts blank");
  assert.equal(resolved.errors.length, 0, "blank cells are skipped, not reported");

  const computed = t.resolveTable(
    [{ name: "a" }, { name: "b" }, { name: "sum", expression: "a + b * 2" }],
    [{ a: "1", b: "2" }, { a: "", b: "3" }]
  );
  assert.deepEqual(computed.byName.sum.values, [5, null]);
  assert.equal(computed.errors.length, 0);

  const unknown = t.resolveTable([{ name: "x" }, { name: "y" }, { name: "z", expression: "nope + 1" }], []);
  assert.match(unknown.errors[0].message, /Unknown column "nope"/);
  const cycle = t.resolveTable(
    [{ name: "x" }, { name: "y" }, { name: "a", expression: "b + 1" }, { name: "b", expression: "a + 1" }],
    [{ x: "1", y: "2" }]
  );
  assert.ok(cycle.errors.some((error) => /depends on itself/.test(error.message)));

  const pair = t.regressionPair(
    [{ name: "time" }, { name: "height" }, { name: "double", expression: "2 * height" }],
    [{ time: "1", height: "3" }, { time: "2", height: "5" }, { time: "", height: "9" }],
    "time",
    "height"
  );
  assert.equal(pair.ok, true);
  assert.deepEqual(pair.points, [{ x: 1, y: 3 }, { x: 2, y: 5 }]);
  assert.equal(pair.skipped, 1);
  assert.equal(pair.xName, "time");
  const computedPair = t.regressionPair(
    [{ name: "time" }, { name: "height" }, { name: "double", expression: "2 * height" }],
    [{ time: "1", height: "3" }],
    "time",
    "double"
  );
  assert.deepEqual(computedPair.points, [{ x: 1, y: 6 }]);
  assert.equal(t.regressionPair([{ name: "a" }, { name: "b" }], [], "nope", "b").reason, "column");

  assert.equal(
    t.tableSummary(columns, [{ time: "1", x: "2" }], { x: "time", y: "x" }),
    "Data table with 4 columns: time, x, x_2, total (computed) and 1 row. Regression uses time and x."
  );
  const exported = t.tableExport(
    [{ name: "x" }, { name: "y" }, { name: "sum", expression: "x + y" }],
    [{ x: "1", y: "2" }, { x: "", y: "" }]
  );
  assert.deepEqual(exported.headers, ["x", "y", "sum"]);
  assert.deepEqual(exported.rows, [{ x: "1", y: "2", sum: "3" }]);
  assert.equal(T.graphExport.tableCsv(exported.rows, exported.headers), "x,y,sum\n1,2,3");
  assert.equal(T.graphExport.tableCsv([], exported.headers), "");
});

test("reference view: named columns, computed cells and a named regression pair", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y ~ m x + b", hidden: false }];
  view.graphColumns = [
    { name: "time", expression: "" },
    { name: "height", expression: "" },
    { name: "double", expression: "2 * height" },
  ];
  view.graphData = [
    { time: "1", height: "3", double: "" },
    { time: "2", height: "5", double: "" },
    { time: "3", height: "7", double: "" },
  ];
  view.graphRegression = { x: "time", y: "height" };
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  view.drawGraph();

  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Table column 3 name", "Table column 3 expression", "Add table column", "Remove table column double", "Regression x column", "Regression y column", "Data time row 1"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing control: ${label}`);
  }
  assert.ok(dom.texts().includes("Data table for regression rows"));
  const built = view.graphBuilt.rows[0];
  assert.equal(built.error, "");
  assert.ok(Math.abs(built.parameters[0].value - 2) < 1e-6, "the named pair fits the slope");
  assert.ok(Math.abs(built.parameters[1].value - 1) < 1e-6);
  const summaryEl = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Graph row summaries");
  assert.match(summaryEl.meta.text, /Data table with 3 columns: time, height, double \(computed\) and 3 rows\./);
  assert.match(summaryEl.meta.text, /Regression uses time and height\./);

  assert.deepEqual(view.addGraphColumn(), { ok: true, name: "column4" });
  assert.equal(view.graphColumns.length, 4);
  assert.equal(view.graphData[0].column4, "");
  assert.deepEqual(view.removeGraphColumn(3), { ok: true, name: "column4" });
  assert.equal(view.graphColumns.length, 3);

  assert.deepEqual(view.renameGraphColumn(0, "minutes"), { ok: true, name: "minutes" });
  assert.equal(view.graphData[0].minutes, "1");
  assert.equal(view.graphData[0].time, undefined);
  assert.equal(view.graphRegression.x, "minutes");

  view.graphColumns[2].expression = "nope + 1";
  const errorDom = makeDom();
  view.contentEl = errorDom.root;
  view.render();
  assert.ok(errorDom.texts().some((text) => /Unknown column "nope"/.test(text)), "a bad column expression is reported");
  view.graphColumns[2].expression = "2 * height";

  view.persistGraphState();
  const stored = plugin.settings.reference.graph;
  assert.deepEqual(stored.table.columns.map((column) => column.name), ["minutes", "height", "double"]);
  assert.equal(stored.table.columns[2].expression, "2 * height");
  assert.deepEqual(stored.regression, { x: "minutes", y: "height" });
  const restored = new T.ReferenceView({ app }, plugin);
  assert.deepEqual(restored.graphColumns.map((column) => column.name), ["minutes", "height", "double"]);
  assert.equal(restored.graphData[1].height, "5");
  assert.deepEqual(restored.graphRegression, { x: "minutes", y: "height" });

  view.graphColumns = [{ name: "a" }, { name: "b" }];
  view.graphData = [{ a: "1", b: "2" }];
  view.graphRegression = { x: "a", y: "b" };
  assert.equal(view.removeGraphColumn(0).reason, "minimum", "two columns are kept for a regression");

  const csvDom = makeDom();
  view.contentEl = csvDom.root;
  view.graphColumns = [
    { name: "time", expression: "" },
    { name: "height", expression: "" },
    { name: "double", expression: "2 * height" },
  ];
  view.graphData = [{ time: "1", height: "3", double: "" }, { time: "", height: "", double: "" }];
  view.graphRegression = { x: "time", y: "height" };
  view.render();
  const csv = await view.exportGraphCsv();
  assert.equal(csv.ok, true, JSON.stringify(csv));
  const file = app.created.find((entry) => entry.path === csv.path);
  assert.equal(file.text, "time,height,double\n1,3,6\n");

  const legacy = new QT(app);
  await legacy.onload();
  legacy.settings.reference = { graph: { data: [{ x: "1", y: "2" }] } };
  const legacyView = new T.ReferenceView({ app }, legacy);
  assert.deepEqual(legacyView.graphColumns.map((column) => column.name), ["x", "y"]);
  assert.deepEqual(legacyView.graphData, [{ x: "1", y: "2" }]);
});

test("graph print: the paper document, escaping, refusals and summary are pure", () => {
  const p = T.graphPrint;
  const doc = p.printDocument({
    title: "My <graph>",
    imageDataUrl: "data:image/png;base64,AAAA",
    expressions: ["y = x^2", "y < 2x & 1", "   "],
    window: { xMin: -2, xMax: 2, yMin: -1, yMax: 3 },
    table: { headers: ["time", "height"], rows: [{ time: "1", height: "<3>" }] },
    regression: { x: "time", y: "height" },
  });
  assert.equal(doc.ok, true, JSON.stringify(doc));
  assert.match(doc.html, /^<!doctype html>/i);
  assert.match(doc.html, /@media print/);
  assert.match(doc.html, /y = x\^2/);
  assert.match(doc.html, /y &lt; 2x &amp; 1/);
  assert.match(doc.html, /My &lt;graph&gt;/);
  assert.match(doc.html, /<th>time<\/th>/);
  assert.match(doc.html, /<td>&lt;3&gt;<\/td>/);
  assert.match(doc.html, /data:image\/png;base64,AAAA/);
  assert.match(doc.html, /Regression uses time and height/);
  assert.equal(doc.expressions, 2);
  assert.equal(doc.columns, 2);
  assert.equal(doc.rows, 1);
  assert.equal(p.escapeHtml("<a href=\"x\">&'"), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
  assert.equal(p.printDocument({ imageDataUrl: "", expressions: ["y = x"] }).reason, "canvas");
  assert.equal(p.printDocument({ imageDataUrl: "data:image/png;base64,AA", expressions: [] }).reason, "empty");
  assert.equal(p.printDocument({ imageDataUrl: "not-a-url", expressions: ["y = x"] }).reason, "canvas");
  assert.equal(
    p.printSummary(["y = x"], { headers: ["x", "y"], rows: [{}] }),
    "Print sheet with the graph image, 1 expression and a 2-column table with 1 row."
  );
  assert.equal(p.printSummary([], null), "Print sheet with the graph image, no expressions.");
  assert.equal(p.printDocument({ imageDataUrl: "data:image/png;base64,AA", expressions: ["y = x"] }).columns, 0);
});

test("reference view: the print sheet reuses the scene, saves HTML and is announced", async () => {
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y = x^2", hidden: false }, { text: "y < 2x & 1", hidden: false }];
  view.graphData = [{ x: "1", y: "<2" }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Print graph", "Save print sheet", "Print status"]) assert.ok(labels().indexOf(label) >= 0, `missing control: ${label}`);
  const summaryEl = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Graph row summaries");
  assert.match(summaryEl.meta.text, /Print sheet with the graph image, 2 expressions and a 2-column table with 1 row\./);

  const { obsidian } = require("./helpers/load");
  const noticesBefore = obsidian.notices.length;
  global.devicePixelRatio = 2;
  const calls = [];
  const ctx = new Proxy({}, {
    get: (_target, property) => {
      if (property === "measureText") return () => ({ width: 10 });
      return (...args) => {
        calls.push(String(property));
        return undefined;
      };
    },
    set: () => true,
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toDataURL: (type) => (type === "image/png" ? "data:image/png;base64,AAAA" : ""),
  };
  global.document = { createElement: (tag) => (tag === "canvas" ? canvas : {}) };
  const saved = await view.saveGraphPrint();
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.match(saved.path, /^Exports\/graph-print-\d{8}-\d{6}\.html$/);
  assert.equal(canvas.width, 1280, "the print image uses the device pixel ratio");
  assert.equal(canvas.height, 640);
  assert.ok(calls.indexOf("lineTo") >= 0 && calls.indexOf("fillText") >= 0, "the print image is painted, not blank");
  const file = app.created.find((entry) => entry.path === saved.path);
  assert.match(file.text, /^<!doctype html>/i);
  assert.match(file.text, /y &lt; 2x &amp; 1/);
  assert.match(file.text, /<th>x<\/th>/);
  assert.match(file.text, /<td>&lt;2<\/td>/);
  assert.equal(obsidian.notices.length, noticesBefore, "a successful save needs no Notice");
  const statusEl = dom.all.find((element) => (element.meta && (element.meta.attr || {})["aria-label"]) === "Print status");
  assert.match(statusEl.meta.text, /Saved Exports\/graph-print-/);

  const printed = await view.printGraph();
  assert.equal(printed.ok, true, JSON.stringify(printed));
  assert.equal(printed.method, "file", "without a printable window the sheet is saved");
  assert.match(printed.path, /^Exports\/graph-print-\d{8}-\d{6}\.html$/);

  view.graphRows = [{ text: "", hidden: false }];
  view.render();
  view.drawGraph();
  const empty = await view.saveGraphPrint();
  assert.equal(empty.reason, "empty");
  assert.equal(obsidian.notices.length, noticesBefore + 1, "an empty graph raises a Notice instead of printing");
  delete global.document;
  delete global.devicePixelRatio;
});

test("graph image: two-point placement, pixel rect, refusals and summary are pure", () => {
  const gi = T.graphImage;
  const state = gi.normalizeImageState({ path: " img.png ", opacity: 2 });
  assert.equal(state.path, "img.png");
  assert.equal(state.opacity, 1);
  assert.deepEqual(state.pointA, { imageX: 0, imageY: 0, graphX: -10, graphY: 10 });
  assert.deepEqual(state.pointB, { imageX: 1, imageY: 1, graphX: 10, graphY: -10 });
  const placement = gi.imagePlacement(state);
  assert.equal(placement.ok, true, JSON.stringify(placement));
  assert.deepEqual([placement.x0, placement.x1, placement.y0, placement.y1], [-10, 10, 10, -10]);
  assert.deepEqual([placement.scaleX, placement.scaleY], [20, -20]);
  const rect = gi.imageRectPixels(state, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, 640, 320);
  assert.deepEqual(rect, { ok: true, left: 0, top: 0, width: 640, height: 320 });

  const custom = gi.imagePlacement({
    path: "x",
    pointA: { imageX: 0, imageY: 0, graphX: -2, graphY: 3 },
    pointB: { imageX: 0.5, imageY: 0.25, graphX: 2, graphY: -1 },
  });
  assert.equal(custom.ok, true);
  assert.deepEqual([custom.scaleX, custom.scaleY], [8, -16]);
  assert.deepEqual([custom.x0, custom.y0], [-2, 3]);
  const flipped = gi.imagePlacement({
    path: "x",
    pointA: { imageX: 0, imageY: 0, graphX: 2, graphY: -1 },
    pointB: { imageX: 1, imageY: 1, graphX: -2, graphY: 3 },
  });
  assert.equal(flipped.ok, true);
  assert.deepEqual([flipped.scaleX, flipped.scaleY], [-4, 4]);

  const across = gi.imagePlacement({
    path: "x",
    pointA: { imageX: 0.5, imageY: 0, graphX: 0, graphY: 0 },
    pointB: { imageX: 0.5, imageY: 1, graphX: 1, graphY: 1 },
  });
  assert.equal(across.reason, "calibration");
  assert.match(across.message, /differ in their image across/);
  const down = gi.imagePlacement({
    path: "x",
    pointA: { imageX: 0, imageY: 0.5, graphX: 0, graphY: 0 },
    pointB: { imageX: 1, imageY: 0.5, graphX: 1, graphY: 1 },
  });
  assert.match(down.message, /differ in their image down/);
  const nonFinite = gi.imagePlacement({
    path: "x",
    pointA: { imageX: 0, imageY: 0, graphX: 0, graphY: 0 },
    pointB: { imageX: "a", imageY: 1, graphX: 1, graphY: 1 },
  });
  assert.equal(nonFinite.ok, false);
  assert.match(nonFinite.message, /four numbers/);
  const outside = gi.imagePlacement({
    path: "x",
    pointA: { imageX: -0.1, imageY: 0, graphX: 0, graphY: 0 },
    pointB: { imageX: 1, imageY: 1, graphX: 1, graphY: 1 },
  });
  assert.match(outside.message, /between 0 and 1/);

  assert.equal(gi.normalizeImageState(null).path, "");
  assert.equal(gi.normalizeImageState(null).opacity, 0.45);
  assert.equal(gi.normalizeOpacity("0.3"), 0.3);
  assert.equal(gi.normalizeOpacity(9), 1);
  assert.equal(gi.normalizeOpacity(-1), 0);
  assert.equal(gi.normalizeOpacity("nope"), 0.45);
  assert.match(gi.imageSummary(state), /^Background image img\.png calibrated with image point 1 at graph \(-10, 10\)/);
  assert.equal(gi.imageSummary({ path: "" }), "");
  assert.match(gi.imageSummary({ path: "x", pointA: { imageX: 0.5, imageY: 0, graphX: 0, graphY: 0 }, pointB: { imageX: 0.5, imageY: 1, graphX: 1, graphY: 1 } }), /needs calibration/);
});

test("reference view: background image insertion, calibration, scene, print, PNG and persistence", async () => {
  const { obsidian } = require("./helpers/load");
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y = x^2", hidden: false }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of [
    "Background image path",
    "Insert background image",
    "Remove background image",
    "Image point 1 across",
    "Image point 1 down",
    "Image point 1 graph x",
    "Image point 1 graph y",
    "Image point 2 across",
    "Image point 2 down",
    "Image point 2 graph x",
    "Image point 2 graph y",
    "Background image opacity",
  ]) assert.ok(labels().indexOf(label) >= 0, `missing control: ${label}`);

  const made = [];
  global.Image = class {
    constructor() {
      this.width = 300;
      this.height = 150;
      made.push(this);
    }
    set src(value) {
      this._src = value;
      if (typeof this.onload === "function") this.onload();
    }
    get src() { return this._src; }
  };

  const inserted = view.insertGraphImage("Attachments/diagram.png");
  assert.equal(inserted.ok, true, JSON.stringify(inserted));
  assert.equal(view.graphImageState.path, "Attachments/diagram.png");
  assert.equal(made.length, 1);
  assert.equal(view.graphImage.width, 300);
  assert.equal(view.graphImageState.opacity, 0.45);
  const traceText = () => dom.all.filter((element) => element.meta && element.meta.cls === "qt-ref-graph-trace").pop().meta.text;
  assert.match(traceText(), /Inserted background image Attachments\/diagram\.png|loaded/);

  const calibrated = view.setGraphImagePoint("pointB", "graphX", "4");
  assert.equal(calibrated.ok, true, JSON.stringify(calibrated));
  assert.equal(view.graphImageState.pointB.graphX, 4);
  assert.match(traceText(), /calibrated with image point 1/);
  const invalid = view.setGraphImagePoint("pointB", "imageX", "0");
  assert.equal(invalid.reason, "calibration");
  assert.match(traceText(), /must differ in their image across positions/);
  assert.equal(view.setGraphImagePoint("pointB", "imageX", "1").ok, true);

  const noticesBefore = obsidian.notices.length;
  assert.equal(view.insertGraphImage("   ").reason, "path");
  assert.equal(obsidian.notices.length, noticesBefore + 1);
  assert.equal(view.setGraphImageOpacity("0.8").opacity, 0.8);

  const order = [];
  const ctx = new Proxy({}, {
    get: (_target, property) => {
      if (property === "measureText") return () => ({ width: 10 });
      return (...args) => {
        order.push(String(property));
        if (property === "drawImage") order.push(`ARGS:${args.slice(1).join(",")}`);
      };
    },
    set: () => true,
  });
  view.paintGraphScene(ctx, view.graphBuilt, 640, 320);
  assert.ok(order.includes("drawImage"), "the image is painted into the shared scene");
  assert.ok(order.indexOf("drawImage") < order.indexOf("lineTo"), "the image sits behind the grid and axes");
  const imageRect = T.graphImage.imageRectPixels(view.graphImageState, view.graphBuilt, 640, 320);
  assert.ok(order.includes(`ARGS:${imageRect.left},${imageRect.top},${imageRect.width},${imageRect.height}`), "the image is placed from the two-point calibration");

  view.persistGraphState();
  assert.equal(plugin.settings.reference.graph.image.path, "Attachments/diagram.png");
  assert.equal(plugin.settings.reference.graph.image.pointB.graphX, 4);
  assert.equal(plugin.settings.reference.graph.image.opacity, 0.8);
  const restored = new T.ReferenceView({ app }, plugin);
  assert.equal(restored.graphImageState.path, "Attachments/diagram.png");
  assert.equal(restored.graphImageState.pointB.graphX, 4);
  assert.equal(restored.graphImageState.opacity, 0.8);

  const calls = [];
  const printCtx = new Proxy({}, {
    get: (_target, property) => {
      if (property === "measureText") return () => ({ width: 10 });
      return (...args) => { calls.push(String(property)); };
    },
    set: () => true,
  });
  const canvas = { width: 0, height: 0, getContext: () => printCtx, toDataURL: () => "data:image/png;base64,AAAA" };
  global.document = { createElement: (tag) => (tag === "canvas" ? canvas : {}) };
  const saved = await view.saveGraphPrint();
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.match(app.created.find((entry) => entry.path === saved.path).text, /data:image\/png;base64,AAAA/);
  assert.ok(calls.includes("drawImage"), "the print sheet paints the background image");

  const png = await view.exportGraphImage();
  assert.equal(png.ok, true, JSON.stringify(png));
  assert.ok(calls.includes("drawImage"), "the PNG export paints the background image");

  const legacyPlugin = new QT(app);
  await legacyPlugin.onload();
  legacyPlugin.settings.reference = { graph: {} };
  const legacyView = new T.ReferenceView({ app }, legacyPlugin);
  assert.equal(legacyView.graphImageState.path, "");
  assert.equal(legacyView.graphImageState.opacity, 0.45);

  const removed = view.removeGraphImage();
  assert.equal(removed.ok, true);
  assert.equal(view.graphImageState.path, "");
  assert.equal(view.graphImage, null);
  assert.match(traceText(), /Background image removed/);
  assert.equal(plugin.settings.reference.graph.image.path, "");

  delete global.Image;
  delete global.document;
});

test("graph history: bounded snapshots, undo/redo and duplicate are pure", () => {
  const h = T.graphHistory;
  const rows = [{ text: "x", hidden: false, styling: { width: 2, dashed: false } }];
  let history = h.createHistory(3);
  assert.equal(h.canUndo(history), false);
  assert.equal(h.canRedo(history), false);
  assert.equal(h.undoHistory(history, rows).reason, "empty");
  assert.equal(h.redoHistory(history, rows).reason, "empty");
  const pushed = h.pushHistory(history, rows);
  assert.equal(pushed.ok, true);
  assert.equal(h.canUndo(pushed.history), true);
  const next = rows.concat([{ text: "x^2" }]);
  const undone = h.undoHistory(pushed.history, next);
  assert.equal(undone.ok, true);
  assert.deepEqual(undone.snapshot, [{ text: "x", hidden: false, styling: { width: 2, dashed: false } }]);
  assert.equal(h.canRedo(undone.history), true);
  const redone = h.redoHistory(undone.history, undone.snapshot);
  assert.equal(redone.ok, true);
  assert.deepEqual(redone.snapshot, next);
  const invalidated = h.pushHistory(redone.history, [{ text: "z" }]);
  assert.equal(h.canRedo(invalidated.history), false, "a new edit drops the redo stack");

  let bounded = h.createHistory(2);
  for (let i = 0; i < 5; i++) bounded = h.pushHistory(bounded, [{ text: String(i) }]).history;
  assert.equal(bounded.past.length, 2);
  assert.deepEqual(bounded.past[1], [{ text: "4" }], "the oldest snapshots are dropped");

  const duplicated = h.duplicateRows([{ text: "a" }, { text: "b" }], 0);
  assert.equal(duplicated.ok, true);
  assert.deepEqual(duplicated.rows.map((row) => row.text), ["a", "a", "b"]);
  assert.equal(duplicated.index, 1);
  assert.equal(h.duplicateRows([{ text: "a" }], -1).reason, "index");
  assert.equal(h.duplicateRows([{ text: "a" }], 2).reason, "index");
  assert.equal(h.duplicateRows(null, 0).reason, "rows");
  assert.equal(h.duplicateRows([{ folder: "F", collapsed: false }], 0).reason, "folder");

  const original = [{ text: "a", styling: { width: 2 } }];
  const snapshot = h.snapshotRows(original);
  original[0].text = "changed";
  original[0].styling.width = 8;
  assert.equal(snapshot[0].text, "a");
  assert.equal(snapshot[0].styling.width, 2);
  assert.equal(h.sameRows(original, snapshot), false);
  assert.equal(h.pushHistory(h.createHistory(), "nope").reason, "snapshot");
  assert.equal(h.createHistory(0).limit, 1);
  assert.equal(h.createHistory(9999).limit, h.MAX_LIMIT);
  assert.equal(h.createHistory("x").limit, h.HISTORY_LIMIT);
  assert.equal(h.historyMessage("undo", [{ text: "a" }]), "Undid the last expression change. The list has 1 expression.");
  assert.match(h.historyMessage("redo", [{ text: "a" }, { text: "b" }]), /^Redid the expression change\. The list has 2 expressions\.$/);
  assert.match(h.historyMessage("duplicate", [{ text: "a" }, { text: "b" }], 1), /^Duplicated expression 2\./);
});

test("reference view: undo, redo and duplicate follow the rendered rows and canvas", async () => {
  const { obsidian } = require("./helpers/load");
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y = x", hidden: false }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Undo expression change", "Redo expression change", "Duplicate expression 1"]) {
    assert.ok(labels().indexOf(label) >= 0, `missing control: ${label}`);
  }
  assert.equal(view.graphUndoEl.disabled, true);
  assert.equal(view.graphRedoEl.disabled, true);
  const traceText = () => dom.all.filter((element) => element.meta && element.meta.cls === "qt-ref-graph-trace").pop().meta.text;
  const texts = () => view.graphRows.map((row) => row.text);
  const paints = [];
  const originalPaint = view.paintGraphScene.bind(view);
  view.paintGraphScene = (ctx, graph, width, height) => {
    paints.push(graph.rows.map((row) => row.text));
    return originalPaint(ctx, graph, width, height);
  };
  const fire = (input, event, payload) => {
    for (const handler of input.__own.handlers.filter((entry) => entry.ev === event)) handler.fn(payload || {});
  };
  const type = (index, text) => {
    const input = view.graphRowInputs[index];
    fire(input, "focus");
    input.value = text;
    fire(input, "input");
    fire(input, "change");
  };

  assert.equal(view.addGraphRow(), 2);
  type(0, "y = x^2");
  assert.equal(view.addGraphRow(), 3);
  const duplicated = view.duplicateGraphRow(0);
  assert.equal(duplicated.ok, true, JSON.stringify(duplicated));
  assert.deepEqual(texts(), ["y = x^2", "y = x^2", "", ""]);
  assert.equal(view.graphUndoEl.disabled, false);
  assert.equal(view.graphRedoEl.disabled, true);
  assert.match(traceText(), /Duplicated expression 1\. The list has 4 expressions\./);
  assert.deepEqual(paints.at(-1), ["y = x^2", "y = x^2", "", ""], "the canvas paints the duplicated list");

  let result = view.undoGraphChange();
  assert.equal(result.ok, true);
  assert.deepEqual(texts(), ["y = x^2", "", ""]);
  assert.equal(view.graphRedoEl.disabled, false);
  assert.match(traceText(), /Undid the last expression change\. The list has 3 expressions\./);
  assert.deepEqual(paints.at(-1), ["y = x^2", "", ""]);
  assert.equal(view.undoGraphChange().ok, true);
  assert.deepEqual(texts(), ["y = x^2", ""]);
  assert.equal(view.undoGraphChange().ok, true);
  assert.deepEqual(texts(), ["y = x", ""]);
  assert.equal(view.undoGraphChange().ok, true);
  assert.deepEqual(texts(), ["y = x"]);
  assert.equal(view.graphUndoEl.disabled, true);
  const pastBeginning = view.undoGraphChange();
  assert.equal(pastBeginning.reason, "empty");
  assert.match(traceText(), /Nothing to undo\./);
  assert.deepEqual(texts(), ["y = x"]);

  for (let i = 0; i < 4; i++) assert.equal(view.redoGraphChange().ok, true, `redo ${i}`);
  assert.deepEqual(texts(), ["y = x^2", "y = x^2", "", ""]);
  assert.equal(view.graphRedoEl.disabled, true);
  const pastEnd = view.redoGraphChange();
  assert.equal(pastEnd.reason, "empty");
  assert.match(traceText(), /Nothing to redo\./);

  assert.equal(view.undoGraphChange().ok, true);
  assert.deepEqual(texts(), ["y = x^2", "", ""]);
  assert.equal(view.graphRedoEl.disabled, false);
  type(2, "y = 1");
  assert.deepEqual(texts(), ["y = x^2", "", "y = 1"]);
  assert.equal(view.graphRedoEl.disabled, true, "a new edit invalidates redo");
  assert.equal(view.redoGraphChange().reason, "empty");

  view.removeGraphRow(0);
  assert.deepEqual(texts(), ["", "y = 1"]);
  assert.equal(view.undoGraphChange().ok, true);
  assert.deepEqual(texts(), ["y = x^2", "", "y = 1"], "undo restores a deleted row");

  view.persistGraphState();
  const restored = new T.ReferenceView({ app }, plugin);
  assert.equal(restored.graphHistory.past.length, 0, "history is session-only");
  assert.deepEqual(restored.graphRows.map((row) => row.text), ["y = x^2", "", "y = 1"]);
  const legacyPlugin = new QT(app);
  await legacyPlugin.onload();
  legacyPlugin.settings.reference = { graph: {} };
  const legacyView = new T.ReferenceView({ app }, legacyPlugin);
  assert.equal(legacyView.graphHistory.past.length, 0);
  assert.equal(legacyView.graphRows.length, 2);
  assert.equal(legacyView.graphUndoEl, null);

  const noticesBefore = obsidian.notices.length;
  const bad = view.duplicateGraphRow(99);
  assert.equal(bad.reason, "index");
  assert.equal(obsidian.notices.length, noticesBefore + 1);
  assert.match(traceText(), /There is no expression at that position\./);
});

test("graph paper: steps, ticks and summaries are pure", () => {
  const gp = T.graphPaper;
  assert.deepEqual(gp.normalizePaper(null), { grid: true, axes: true, step: null });
  assert.deepEqual(gp.normalizePaper({ grid: false, axes: false, step: "0.5" }), { grid: false, axes: false, step: 0.5 });
  assert.deepEqual(gp.normalizePaper({ step: "bad" }), { grid: true, axes: true, step: null });
  assert.deepEqual(gp.parseGridStep(""), { ok: true, step: null });
  assert.deepEqual(gp.parseGridStep("  "), { ok: true, step: null });
  assert.deepEqual(gp.parseGridStep("0.5"), { ok: true, step: 0.5 });
  assert.equal(gp.parseGridStep("abc").reason, "step");
  assert.match(gp.parseGridStep("abc").message, /Enter a grid step number/);
  assert.equal(gp.parseGridStep("0").reason, "step");
  assert.match(gp.parseGridStep("-1").message, /greater than 0/);
  assert.equal(gp.parseGridStep("0.0001").reason, "step");
  assert.match(gp.parseGridStep("0.0001").message, /at least 0.001/);
  assert.equal(gp.parseGridStep("5000").reason, "step");
  assert.match(gp.parseGridStep("5000").message, /at most 1000/);

  const auto = gp.paperTicks({ step: null }, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
  assert.deepEqual(auto, { ok: true, step: null, vertical: [], horizontal: [], minorVertical: [], minorHorizontal: [] });
  const fixed = gp.paperTicks({ step: 2 }, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.vertical.length, 11);
  assert.deepEqual(fixed.vertical.slice(0, 3), [-10, -8, -6]);
  assert.equal(fixed.horizontal.length, 11);
  assert.equal(fixed.minorVertical.length, 51);
  const dense = gp.paperTicks({ step: 0.001 }, { xMin: -1000, xMax: 1000, yMin: -1000, yMax: 1000 });
  assert.equal(dense.reason, "step");
  assert.match(dense.message, /too many lines/);
  assert.equal(gp.paperTicks({ step: 1 }, { xMin: 1, xMax: 1, yMin: 0, yMax: 1 }).reason, "view");
  assert.match(gp.paperSummary({ grid: false, axes: true, step: null }), /grid hidden, axes shown and an automatic grid step/);
  assert.match(gp.paperSummary({ grid: true, axes: false, step: 0.5 }), /grid shown, axes hidden and a grid step of 0\.5/);
});

test("reference view: graph paper controls validate, announce, paint and persist", async () => {
  const { obsidian } = require("./helpers/load");
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "", hidden: false }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const labels = () => dom.all.map((element) => (element.meta && (element.meta.attr || {})["aria-label"]) || "").filter(Boolean);
  for (const label of ["Show graph grid", "Show graph axes", "Grid step"]) assert.ok(labels().indexOf(label) >= 0, `missing control: ${label}`);
  const traceText = () => dom.all.filter((element) => element.meta && element.meta.cls === "qt-ref-graph-trace").pop().meta.text;
  const control = (label) => dom.all.find((element) => element.meta && (element.meta.attr || {})["aria-label"] === label);
  const gridBox = control("Show graph grid");
  const axesBox = control("Show graph axes");
  const stepField = control("Grid step");
  assert.equal(gridBox.meta.attr.type, "checkbox");
  assert.equal(axesBox.meta.attr.type, "checkbox");
  assert.equal(stepField.meta.attr.type, "number");
  assert.equal(gridBox.checked, true);
  assert.equal(axesBox.checked, true);
  assert.equal(stepField.disabled === true, false);
  assert.equal(dom.all.filter((element) => element.meta && element.meta.attr && element.meta.attr.type === "checkbox" && (element.meta.attr["aria-label"] || "").startsWith("Show graph")).every((element) => element.disabled !== true), true);

  const painted = () => {
    const calls = [];
    const ctx = new Proxy({}, {
      get: (_target, property) => {
        if (property === "measureText") return () => ({ width: 10 });
        return (...args) => { calls.push(String(property)); };
      },
      set: () => true,
    });
    view.paintGraphScene(ctx, view.graphBuilt, 640, 320);
    return calls;
  };
  const count = (calls, name) => calls.filter((call) => call === name).length;

  const both = painted();
  assert.ok(count(both, "moveTo") > 4 && count(both, "fillText") > 0, "default paper draws a grid and axis labels");
  assert.equal(view.setGraphPaper("grid", false).ok, true);
  assert.match(traceText(), /grid hidden, axes shown/);
  const noGrid = painted();
  assert.ok(count(noGrid, "moveTo") < count(both, "moveTo"), "hiding the grid changes the canvas output");
  assert.ok(count(noGrid, "fillText") > 0, "the axes and labels remain");
  assert.equal(view.setGraphPaper("axes", false).ok, true);
  assert.match(traceText(), /grid hidden, axes hidden/);
  const noAxes = painted();
  assert.equal(count(noAxes, "fillText"), 0, "hiding the axes removes the tick labels");
  assert.ok(count(noAxes, "moveTo") === 0, "both grid and axes are hidden");
  assert.equal(plugin.settings.reference.graph.paper.grid, false);
  assert.equal(plugin.settings.reference.graph.paper.axes, false);

  assert.equal(view.setGraphPaper("grid", true).ok, true);
  assert.equal(view.setGraphPaper("axes", true).ok, true);
  assert.equal(view.setGraphPaperStep("2").ok, true);
  assert.match(traceText(), /grid step of 2/);
  assert.equal(plugin.settings.reference.graph.paper.step, 2);
  const stepTwo = painted();
  assert.equal(view.setGraphPaperStep("5").ok, true);
  const stepFive = painted();
  assert.ok(count(stepTwo, "moveTo") > count(stepFive, "moveTo"), "a smaller step draws more lines");

  const noticesBefore = obsidian.notices.length;
  for (const [value, pattern] of [["abc", /Enter a grid step number/], ["0", /greater than 0/], ["-2", /greater than 0/], ["0.0001", /at least 0.001/], ["5000", /at most 1000/], ["0.001", /too many lines/]]) {
    const result = view.setGraphPaperStep(value);
    assert.equal(result.reason, "step", value);
    assert.match(result.message, pattern);
    assert.match(traceText(), pattern);
    assert.equal(plugin.settings.reference.graph.paper.step, 5, "an invalid step is not saved");
    assert.equal(view.graphPaperStepEl.value, "5", "the field returns to the saved step");
  }
  assert.equal(obsidian.notices.length, noticesBefore + 6);

  assert.equal(view.setGraphPaperStep("").ok, true);
  assert.match(traceText(), /automatic grid step/);
  assert.equal(plugin.settings.reference.graph.paper.step, null);
  assert.equal(view.setGraphPaperStep("0.5").ok, true);
  view.persistGraphState();
  const stored = plugin.settings.reference.graph.paper;
  assert.deepEqual(stored, { grid: true, axes: true, step: 0.5 });
  const restored = new T.ReferenceView({ app }, plugin);
  assert.deepEqual(restored.graphPaper, { grid: true, axes: true, step: 0.5 });

  const legacyPlugin = new QT(app);
  await legacyPlugin.onload();
  legacyPlugin.settings.reference = { graph: {} };
  const legacyView = new T.ReferenceView({ app }, legacyPlugin);
  assert.deepEqual(legacyView.graphPaper, { grid: true, axes: true, step: null }, "old settings get the default paper");
  const gridCalls = (target) => {
    const calls = [];
    const ctx = new Proxy({}, {
      get: (_target, property) => {
        if (property === "measureText") return () => ({ width: 10 });
        return (...args) => { calls.push(String(property)); };
      },
      set: () => true,
    });
    target.paintGraphGrid(ctx, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, 640, 320, (x) => (x + 10) * 32, (y) => 160 - y * 16);
    return calls;
  };
  const legacyDefault = new T.ReferenceView({ app }, legacyPlugin);
  assert.deepEqual(gridCalls(legacyView), gridCalls(legacyDefault), "legacy settings paint exactly the default paper");
});

test("graph summation: parsing, evaluation, limits and refusals are pure", () => {
  const s = T.graphSummation;
  assert.equal(s.applyNotation("sum", 1, 10, (i) => i * i).value, 385);
  assert.equal(s.applyNotation("prod", 1, 5, (i) => i).value, 120);
  assert.equal(s.applyNotation("sum", 4, 4, () => 7).value, 7);
  assert.equal(s.iterationRange(1.5, 3).reason, "bounds");
  assert.match(s.iterationRange(1.5, 3).message, /whole number/);
  assert.equal(s.iterationRange(5, 1).reason, "bounds");
  assert.match(s.iterationRange(5, 1).message, /at most/);
  assert.equal(s.iterationRange(1, 100000).reason, "limit");
  assert.match(s.iterationRange(1, 100000).message, /limit is 10000/);
  assert.equal(s.applyNotation("sum", 1, 3, () => Infinity).reason, "term");

  const good = s.notationAt("sum(n^2, n, 1, 10)", 0);
  assert.equal(good.ok, true);
  assert.deepEqual([good.kind, good.expression, good.variable, good.start, good.end], ["sum", "n^2", "n", "1", "10"]);
  assert.equal(s.notationAt("prod(k, k, 1, 5) + 2", 0).kind, "prod");
  assert.equal(s.notationAt("sum(n^2, n, 1)", 0).reason, "arguments");
  assert.equal(s.notationAt("sum(n^2, n, 1, 10", 0).reason, "syntax");

  assert.equal(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "1", end: "10" }).ok, true);
  assert.equal(s.validateParts({ kind: "sum", expression: "m^2", variable: "n", start: "1", end: "10" }).reason, "variable");
  assert.match(s.validateParts({ kind: "sum", expression: "m^2", variable: "n", start: "1", end: "10" }).message, /does not use the loop variable n/);
  assert.equal(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "1", end: "n" }).reason, "bounds");
  assert.match(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "1", end: "n" }).message, /bounds cannot use/);
  assert.equal(s.validateParts({ kind: "sum", expression: "x^2", variable: "x", start: "1", end: "3" }).reason, "variable");
  assert.equal(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "1.5", end: "3" }).reason, "bounds");
  assert.equal(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "5", end: "1" }).reason, "bounds");
  assert.equal(s.validateParts({ kind: "sum", expression: "n^2", variable: "n", start: "1", end: "100000" }).reason, "limit");

  const seen = [];
  const rewritten = s.rewriteNotations("2 * sum(n^2, n, 1, 3) + prod(k, k, 1, 2)", (parts) => {
    seen.push(parts.kind);
    return parts.kind === "sum" ? "A0" : "B0";
  });
  assert.equal(rewritten, "2 * A0 + B0");
  assert.deepEqual(seen, ["sum", "prod"]);
  assert.equal(s.isNotationText("sum(n^2, n, 1, 10)"), true);
  assert.equal(s.isNotationText("summary(x)"), false);
});

test("graph summation: expressions evaluate, reject, announce and paint through the view", async () => {
  const { obsidian } = require("./helpers/load");
  const app = makeApp([]);
  const plugin = new QT(app);
  await plugin.onload();
  plugin.settings.reference.enabled = true;
  const view = new T.ReferenceView({ app }, plugin);
  view.app = app;
  view.graphRows = [{ text: "y = x", hidden: false }];
  const dom = makeDom();
  view.contentEl = dom.root;
  view.tab = "graph";
  view.render();
  const traceText = () => dom.all.filter((element) => element.meta && element.meta.cls === "qt-ref-graph-trace").pop().meta.text;
  const signature = () => {
    const calls = [];
    const ctx = new Proxy({}, {
      get: (_target, property) => {
        if (property === "measureText") return () => ({ width: 10 });
        return (...args) => { if (property === "lineTo") calls.push(args.join(",")); };
      },
      set: () => true,
    });
    view.paintGraphScene(ctx, view.graphBuilt, 640, 320);
    return calls.join(";");
  };

  assert.equal(graph.compileExpression("sum(n^2, n, 1, 10)")(0), 385);
  assert.equal(graph.compileExpression("prod(k, k, 1, 5)")(0), 120);
  assert.equal(graph.compileExpression("sum(x^k, k, 1, 3)")(2), 14);
  assert.throws(() => graph.compileExpression("sum(n^2, n, 1.5, 3)"), /whole number/);
  assert.throws(() => graph.compileExpression("sum(n^2, n, 5, 1)"), /at most/);
  assert.throws(() => graph.compileExpression("sum(n^2, n, 1, 100000)"), /limit is 10000/);
  assert.throws(() => graph.compileExpression("sum(m^2, n, 1, 3)"), /does not use the loop variable n/);
  assert.throws(() => graph.compileExpression("sum(n^2, n, 1, n)"), /bounds cannot use/);
  assert.throws(() => graph.compileExpression("sum(x^2, x, 1, 3)"), /not x/);
  assert.throws(() => graph.compileExpression("sum(n^2, n, 1)"), /four arguments/);

  const before = signature();
  const summed = view.setGraphRowText(0, "sum(x^k, k, 1, 3)");
  assert.equal(summed.ok, true, JSON.stringify(summed));
  assert.equal(view.graphBuilt.rows[0].error, "");
  const nearest = (target) => view.graphBuilt.rows[0].points.reduce((best, point) => (Math.abs(point.x - target) < Math.abs(best.x - target) ? point : best));
  assert.ok(Math.abs(nearest(0).y) < 0.05);
  assert.ok(Math.abs(nearest(2).y - 14) < 0.5);
  assert.notEqual(signature(), before, "a sum expression changes the painted canvas");
  assert.equal(plugin.settings.reference.graph.rows[0].text, "sum(x^k, k, 1, 3)");

  assert.equal(view.setGraphRowText(0, "prod(k, k, 1, 5)").ok, true);
  assert.equal(view.graphBuilt.rows[0].points[0].y, 120);
  assert.equal(view.setGraphRowText(0, "sum(n^2, n, 1, 10)").ok, true);
  assert.equal(view.graphBuilt.rows[0].points[0].y, 385);
  const persisted = plugin.settings.reference.graph.rows[0].text;

  const noticesBefore = obsidian.notices.length;
  const failures = [
    ["sum(n^2, n, 1.5, 3)", /whole number/],
    ["sum(n^2, n, 1, 3.5)", /whole number/],
    ["sum(n^2, n, 5, 1)", /at most/],
    ["sum(n^2, n, 1, 100000)", /limit is 10000/],
    ["sum(n^2, n, 1)", /four arguments/],
    ["sum(n^2, n, 1, 10", /closing parenthesis/],
    ["sum(m^2, n, 1, 3)", /does not use the loop variable n/],
    ["sum(n^2, n, 1, n)", /bounds cannot use/],
    ["sum(x^2, x, 1, 3)", /not x/],
  ];
  for (const [text, pattern] of failures) {
    const result = view.setGraphRowText(0, text);
    assert.equal(result.ok, false, text);
    assert.equal(result.reason, "notation", text);
    assert.equal(result.persisted, false, text);
    assert.match(result.message, pattern);
    assert.match(traceText(), pattern);
    assert.equal(plugin.settings.reference.graph.rows[0].text, persisted, `a broken expression is not persisted: ${text}`);
  }
  assert.equal(obsidian.notices.length, noticesBefore, "rejections use the polite live region, not a Notice storm");
});
