"use strict";
const { ItemView, Notice, setIcon } = require("obsidian");
const { VIEW_TYPE_REFERENCE } = require("./constants");
const {
  REFERENCE_SUBJECTS,
  UNIT_CATEGORIES,
  convertUnit,
  defaultUnits,
  formatReferenceNumber,
  searchConstants,
  searchFormulas,
  subjectLabel,
  unitCategory,
} = require("./reference-data");
const { ELEMENTS, categoryLabel, searchElements } = require("./reference-elements");
const {
  markerLayout, buildGraph, parseGraphRow, traceAt, compileExpression,
  clampView, zoomView, panView, fitView,
  axisTicks, formatAxisTick,
  STYLE_LIMITS, DASH_PATTERN, resolveRowStyle } = require("./reference-graph");
const { renderSmilesSvg } = require("./smiles");
const { safeSvg } = require("./svg-safety");
const { tableCsv, expressionsText, exportScale, exportFileName, canvasPngBytes, hasDrawableContent } = require("./graph-export");
const { EXAMPLES, exampleById } = require("./graph-examples");
const { statisticsReport } = require("./statistics");
const { parseScalar, numericDerivative, definiteIntegral, summation, productOver } = require("./calculus");
const { rowSummary, graphSummary, graphTable } = require("./graph-accessibility");
const { isFolderRow, normalizeFolderName, folderName, folderGroups, rowVisibility, folderSummary } = require("./graph-folders");
const {
  MAX_COLUMNS,
  normalizeColumns,
  normalizeTable,
  normalizeRegressionPair,
  resolveTable,
  regressionPair,
  tableSummary,
  tableExport,
} = require("./graph-table");
const { printDocument, printSummary } = require("./graph-print");
const { normalizeImageState, imagePlacement, imageRectPixels, imageSummary } = require("./graph-image");
const { createHistory, pushHistory, undoHistory, redoHistory, canUndo, canRedo, snapshotRows, sameRows, duplicateRows, historyMessage } = require("./graph-history");
const { normalizePaper, parseGridStep, paperTicks, paperSummary } = require("./graph-paper");
const { isNotationText } = require("./graph-summation");
const { renderDomain } = require("./graph-complex");
const { BASIC_KEYS, SCIENTIFIC_KEYS, appendCalculatorToken, evaluateCalculator, evaluateComplexCalculator, normalizeCalculatorMode } = require("./calculator");
const matrixMath = require("./matrix");
const geometry = require("./geometry");
const geometryPanel = require("./geometry-panel");
const graph3d = require("./graph-3d");
const graph3dPanel = require("./graph-3d-panel");
const vectorField = require("./vector-field");
const vectorPanel = require("./vector-panel");
const { openExternal } = require("./settings-ui");
const { focusFingerprint, focusMatches } = require("./view-helpers");
const { AP_PROFILES, DEFAULT_CUTOFFS, calculateApScore, profileById, requiredForTarget } = require("./ap-score");
const {
  AP_RESOURCE_COURSES,
  apResourcePolicy,
  resourceTypeLabel,
  resourcesForCourse,
} = require("./ap-resources");
const { apExamTrend } = require("./ap-exam-history");
const { PUNNETT_GENOTYPES, TRIG_IDENTITIES, UNIT_CIRCLE, normalizeGenotype, punnettSquare, searchCodons } = require("./reference-sheets");
const { t, tp } = require("./strings");

/* An AP section/part label in the current language (SAQ/DBQ/LEQ are proper nouns). */
function apText(label) {
  return label === undefined || label === null ? "" : String(label);
}

/* One colour per expression row, cycled when the list grows. */
const GRAPH_COLORS = ["#5b8def", "#e5534b", "#2ea043", "#d29922", "#a371f7", "#39c5cf", "#f778ba", "#db6d28"];

/* The graph keypad inserts these tokens at the caret of the focused expression row. */
const GRAPH_KEYPAD = [
  { token: "x", label: () => t("reference-view_0015") },
  { token: "y", label: () => t("reference-view_0016") },
  { token: "^", label: () => t("reference-view_0017") },
  { token: "sqrt(", label: () => t("reference-view_0018") },
  { token: "pi", label: () => t("reference-view_0019") },
  { token: "theta", label: () => t("reference-view_0020") },
  { token: "sin(", label: () => t("reference-view_0021") },
  { token: "cos(", label: () => t("reference-view_0022") },
  { token: "tan(", label: () => t("reference-view_0023") },
  { token: "ln(", label: () => t("reference-view_0024") },
  { token: "log(", label: () => t("reference-view_0025") },
  { token: "e", label: () => t("reference-view_0026") },
  { token: "(", label: () => t("reference-view_0027") },
  { token: ")", label: () => t("reference-view_0028") },
  { token: "abs(", label: () => t("reference-view_0029") },
  { token: "<=", label: () => t("reference-view_0030") },
  { token: ">=", label: () => t("reference-view_0031") },
];

/** Translated slider bound name (min/max/step are shown words, not ids). */
function boundKeyLabel(key) {
  if (key === "min") return t("reference-view_bound_min");
  if (key === "max") return t("reference-view_bound_max");
  if (key === "step") return t("reference-view_bound_step");
  return key;
}

/** Translated geometry object type for a stable type id (render-time). */
function geometryTypeName(type) {
  if (type === "point") return t("reference-view_geom_point");
  if (type === "segment") return t("reference-view_geom_segment");
  if (type === "line") return t("reference-view_geom_line");
  if (type === "ray") return t("reference-view_geom_ray");
  if (type === "circle") return t("reference-view_geom_circle");
  if (type === "polygon") return t("reference-view_geom_polygon");
  if (type === "midpoint") return t("reference-view_geom_midpoint");
  if (type === "intersection") return t("reference-view_geom_intersection");
  if (type === "parallel") return t("reference-view_geom_parallel");
  if (type === "perpendicular") return t("reference-view_geom_perpendicular");
  if (type === "perpendicularBisector") return t("reference-view_geom_perpbis");
  if (type === "angleBisector") return t("reference-view_geom_anglebis");
  if (type === "circumcircle") return t("reference-view_geom_circumcircle");
  return type;
}

/** Translated gallery example name for a stable example id (render-time). */
function exampleName(example) {
  const id = example && example.id;
  if (id === "parabola") return t("reference-view_example_parabola");
  if (id === "trig") return t("reference-view_example_trig");
  if (id === "polar") return t("reference-view_example_polar");
  if (id === "parametric") return t("reference-view_example_parametric");
  if (id === "inequality") return t("reference-view_example_inequality");
  if (id === "points") return t("reference-view_example_points");
  if (id === "piecewise") return t("reference-view_example_piecewise");
  return (example && example.name) || "";
}

/* A grid step near the requested division count: 1, 2, 5 times a power of ten. */
function niceStep(span, divisions) {
  const rough = Math.abs(span) / Math.max(1, divisions);
  if (!(rough > 0) || !Number.isFinite(rough)) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / power;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * power;
}

function formatGraphTick(value) {
  const rounded = Number(Number(value).toPrecision(6));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/* Fitted coefficients and R², short enough to sit under a row. */
function formatGraphFit(value) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 1e-4 || abs >= 1e6)) return Number(value.toExponential(3)).toString();
  const rounded = Number(Number(value).toPrecision(5));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/*
 * A local-only reference panel. It contains no network request or third-party
 * dataset: formulas and constants are static text, the converter is a pure
 * multiplication/offset table, and the calculator uses the restricted evaluator.
 */
class ReferenceView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "formulas"; // formulas | structures | units | calculator | graph | elements | constants | ap | resources
    this.tabScrollLeft = 0;
    this.subject = (plugin.settings.reference && plugin.settings.reference.defaultSubject) || "all";
    this.query = "";
    this.constantQuery = "";
    this.unitCategoryId = "length";
    const defaults = defaultUnits("length");
    this.fromUnit = defaults[0];
    this.toUnit = defaults[1];
    this.amount = "1";
    this.formulaListEl = null;
    this.smilesInput = "c1ccccc1";
    this.constantListEl = null;
    this.unitResultEl = null;
    const storedGraph = (plugin.settings && plugin.settings.reference && plugin.settings.reference.graph) || {};
    this.graphRows = [
      { text: t("reference-view_0032"), hidden: false },
      { text: "x^2 + y^2 = 9", hidden: false },
    ];
    if (Array.isArray(storedGraph.rows) && storedGraph.rows.length) {
      const restored = storedGraph.rows
        .filter((row) => row && typeof row === "object")
        .map((row) => (typeof row.folder === "string"
          ? { folder: normalizeFolderName(row.folder) || t("reference-view_0373"), collapsed: row.collapsed === true }
          : {
            text: String(row.text || ""),
            hidden: row.hidden === true,
            styling: resolveRowStyle(row.styling),
          }));
      if (restored.length) this.graphRows = restored;
    }
    this.graphHistory = createHistory();
    this.graphEditBaseline = null;
    this.graphUndoEl = null;
    this.graphRedoEl = null;
    const storedDisplay = storedGraph.display || {};
    this.graphViewport = clampView(storedGraph.view);
    this.graphLocked = storedGraph.locked === true;
    this.graphDisplay = {
      minorGrid: storedDisplay.minorGrid === true,
      axisLabels: storedDisplay.axisLabels === true,
      piTicks: storedDisplay.piTicks === true,
      angle: storedDisplay.angle === "degrees" ? "degrees" : "radians",
    };
    this.graphPaper = normalizePaper(storedGraph.paper);
    this.graphPaperStepEl = null;
    this.graphViewInputs = {};
    this.graphDrag = null;
    this.graphColumns = normalizeColumns([{ name: "x" }, { name: "y" }]);
    this.graphData = [];
    if (storedGraph.table && typeof storedGraph.table === "object") {
      const restoredTable = normalizeTable(storedGraph.table);
      this.graphColumns = restoredTable.columns;
      this.graphData = restoredTable.rows;
    } else if (Array.isArray(storedGraph.data)) {
      this.graphData = normalizeTable({ columns: this.graphColumns, rows: storedGraph.data }).rows;
    }
    this.graphRegression = normalizeRegressionPair(storedGraph.regression, this.graphColumns);
    this.graphImageState = normalizeImageState(storedGraph.image);
    this.graphImage = null;
    this.graphImagePath = "";
    this.graphImageLoading = false;
    this.graphPolarGrid = false;
    this.graphComplex = storedGraph.complex === true;
    this.graphComplexImage = null;
    this.graphInterest = true;
    this.graphTrace = null;
    this.graphTraceEl = null;
    this.graphBuilt = null;
    this.graphCanvas = null;
    this.graphErrorEl = null;
    this.graphRowErrorEls = [];
    this.graphFitEls = [];
    this.graphSliderEls = [];
    this.graphAnimationTimer = null;
    this.calculatorMode = "basic";
    this.calculatorExpression = "";
    this.calculatorResult = "";
    this.calculatorError = "";
    this.complexCalculator = !!(plugin.settings && plugin.settings.reference && plugin.settings.reference.complexCalculator);
    this.calculatorExpressionEl = null;
    this.calculatorResultEl = null;
    this.calculatorErrorEl = null;
    const storedMatrix = (plugin.settings && plugin.settings.reference && plugin.settings.reference.matrix) || {};
    this.matrixState = matrixMath.normalizeState(storedMatrix);
    if (!Array.isArray(storedMatrix.a)) this.matrixState.a = [["1", "2"], ["3", "4"]];
    if (!Array.isArray(storedMatrix.b)) this.matrixState.b = [["5", "6"], ["7", "8"]];
    this.matrixScalar = "2";
    this.matrixResult = "";
    this.matrixError = "";
    this.matrixResultEl = null;
    const storedGeometry = (plugin.settings && plugin.settings.reference && plugin.settings.reference.geometry) || {};
    this.geometryModel = geometry.normalizeModel(storedGeometry);
    this.geometryViewport = clampView(storedGeometry.view);
    this.geometryA = "";
    this.geometryB = "";
    this.geometryPolygonIds = "";
    this.geometryStatusEl = null;
    this.geometryCanvas = null;
    const storedThreeD = (plugin.settings && plugin.settings.reference && plugin.settings.reference.threeD) || {};
    this.threeDMode = storedThreeD.mode === "implicit" ? "implicit" : "explicit";
    this.threeDSurface = String(storedThreeD.surface || (this.threeDMode === "implicit" ? "x^2 + y^2 + z^2 = 9" : "z = x^2 + y^2"));
    this.threeDBounds = graph3d.normalizeBounds(storedThreeD.bounds);
    this.threeDCamera = graph3d.normalizeCamera(storedThreeD.camera);
    this.threeDPointsText = String(storedThreeD.points || "");
    this.threeDLod = graph3d.normalizeLod(storedThreeD.lod);
    this.threeDCurves = [];
    for (const entry of Array.isArray(storedThreeD.curves) ? storedThreeD.curves : []) {
      const start = Number(entry && entry.tMin);
      const end = Number(entry && entry.tMax);
      if (entry && typeof entry.text === "string" && entry.text.trim() && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        this.threeDCurves.push({ text: entry.text.trim(), tMin: start, tMax: end, color: graph3d.normalizeCurveColor(entry.color, "#ffd166") });
      }
      if (this.threeDCurves.length >= graph3d.MAX_CURVES) break;
    }
    this.threeDCurveText = String(storedThreeD.curveText || "(cos(t), sin(t), t / 3)");
    this.threeDCurveColor = graph3d.normalizeCurveColor(storedThreeD.curveColor, "#ffd166");
    this.threeDCurveTMin = String(storedThreeD.curveTMin || "0");
    this.threeDCurveTMax = String(storedThreeD.curveTMax || "6.283");
    this.threeDAudioStatusEl = null;
    this.threeDAudioHandle = null;
    this.threeDAudioContext = null;
    this.threeDStatusEl = null;
    this.threeDErrorEl = null;
    this.threeDCanvas = null;
    this.threeDBuilt = null;
    this.threeDRenderWidth = 320;
    this.threeDRenderHeight = 200;
    const storedField = (plugin.settings && plugin.settings.reference && plugin.settings.reference.vectorField) || {};
    this.vectorFieldP = String(storedField.p || "-y");
    this.vectorFieldQ = String(storedField.q || "x");
    this.vectorFieldSettings = vectorField.normalizeSettings(storedField);
    this.vectorFieldCanvas = null;
    this.vectorFieldStatusEl = null;
    this.vectorFieldErrorEl = null;
    this.vectorFieldBuilt = null;
    this.elementQuery = "";
    this.selectedElement = null;
    this.periodicGridEl = null;
    this.periodicDetailEl = null;
    this.apCourse = AP_PROFILES[0].id;
    this.apScores = {};
    this.apCutoffs = { ...DEFAULT_CUTOFFS };
    this.apTarget = "4";
    this.apResultEl = null;
    this.apResourceCourse = AP_RESOURCE_COURSES[0].id;
    this.apHistoryEl = null;
    this.apSaving = false;
    this.apResourceUnit = "";
    this.apResourceNotesEl = null;
    this.apResourceSaving = false;
    this.sheet = "unit-circle";
    this.codonQuery = "";
    this.punnettA = "Aa";
    this.punnettB = "Aa";
    this.codonListEl = null;
    /* The frame and tab strip survive a section switch; only the body redraws. */
    this.frameEl = null;
    this.frameFor = null;
    this.tabsEl = null;
    this.pickerEl = null;
    this.bodyEl = null;
    /* The control a repaint should hand the keyboard back to. */
    this.focusKey = "";
    this.focusPrint = "";
    this.focusWired = false;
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

  /** Whether the frame this view mounted is still the pane's only child. */
  frameIsMounted() {
    if (!this.frameEl || this.frameFor !== this.contentEl) return false;
    const kids = this.contentEl && this.contentEl.children;
    return !kids || kids[0] === this.frameEl;
  }

  getViewType() {
    return VIEW_TYPE_REFERENCE;
  }

  getDisplayText() {
    return t("reference-view_0036");
  }

  getIcon() {
    return "book-open";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.wireFocusTracking();
    const el = this.contentEl;
    const top = Number(el.scrollTop) || 0;
    const print = this.focusPrint;
    this.focusPrint = "";
    this.paint();
    if (top) el.scrollTop = top;
    if (!this.focusKey) this.restoreFocus(print);
    this.focusKey = "";
  }

  /**
   * Mounts the frame (header, section picker, tab strip, body) once, then
   * redraws only the tab strip and the body. Switching a section no longer
   * tears the pane down, so the pressed tab keeps the keyboard.
   */
  paint() {
    if (!this.frameIsMounted()) {
      this.mount();
      return;
    }
    this.paintTabs();
    this.paintBody();
  }

  mount() {
    const el = this.contentEl;
    el.empty();
    this.frameEl = null;
    this.tabsEl = null;
    this.pickerEl = null;
    this.bodyEl = null;
    this.frameFor = this.contentEl;
    const root = el.createDiv({ cls: "qt-wrap qt-ref qt-screen" });
    this.frameEl = root;
    if (!this.plugin.referenceEnabled()) {
      const card = root.createDiv({ cls: "qt-settings-card" });
      card.createEl("h3", { text: t("reference-view_0033") });
      card.createDiv({
        cls: "setting-item-description",
        text: t("reference-view_0034"),
      });
      card.createEl("button", { text: t("reference-view_0035"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
      // The off card has no frame to reuse: turning the module on must remount.
      this.frameEl = null;
      return;
    }

    const head = root.createDiv({ cls: "qt-screen-head" });
    head.createEl("h2", { text: t("reference-view_0036") });
    head.createDiv({
      cls: "qt-ref-intro",
      text: t("reference-view_0037"),
    });

    const sections = [
      ["formulas", "reference-view_0354"],
      ["structures", "reference-view_0355"],
      ["units", "reference-view_0356"],
      ["calculator", "reference-view_0357"],
      ["matrix", "reference-view_0358"],
      ["graph", "reference-view_0359"],
      ["geometry", "reference-view_0360"],
      ["threeD", "reference-view_0361"],
      ["fields", "reference-view_0362"],
      ["elements", "reference-view_0152"],
      ["constants", "reference-view_0363"],
      ["sheets", "reference-view_0364"],
      ["ap", "reference-view_0365"],
      ["resources", "reference-view_0366"],
    ]; // i18n-allow-dynamic: labels below always resolve through these literals
    const picker = root.createEl("select", {
      cls: "qt-ref-picker qt-select",
      attr: { "aria-label": t("reference-view_0038") },
    });
    this.pickerEl = picker;
    this.tabSections = sections;
    for (const [id, key] of sections) picker.createEl("option", { value: id, text: t(key) }); // i18n-allow-dynamic: key is always one of the section literals above
    picker.value = this.tab;
    picker.addEventListener("change", () => {
      this.tab = picker.value;
      this.render();
    });
    this.tabsEl = root.createDiv({ cls: "qt-row qt-small-row qt-ref-tabs" });
    this.bodyEl = root.createDiv({ cls: "qt-ref-body" });
    this.paintTabs();
    this.paintBody();
  }

  /** Redraws only the tab strip and its selection. */
  paintTabs() {
    if (!this.tabsEl) return;
    if (this.pickerEl) this.pickerEl.value = this.tab;
    this.tabsEl.empty();
    for (const [id, key] of this.tabSections || []) {
      const button = this.tabsEl.createEl("button", { text: t(key), cls: "qt-ref-tab" }); // i18n-allow-dynamic: key is always one of the section literals in render
      if (this.tab === id) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        this.tabScrollLeft = this.tabsEl.scrollLeft;
        this.tab = id;
        this.render();
      });
    }
    this.tabsEl.scrollLeft = this.tabScrollLeft;
  }

  /** Redraws the selected section into the persistent body. */
  paintBody() {
    const root = this.bodyEl;
    if (!root) return;
    root.empty();
    if (this.tab === "structures") this.renderStructures(root);
    else if (this.tab === "units") this.renderUnits(root);
    else if (this.tab === "calculator") this.renderCalculator(root);
    else if (this.tab === "matrix") this.renderMatrix(root);
    else if (this.tab === "graph") this.renderGraph(root);
    else if (this.tab === "geometry") this.renderGeometry(root);
    else if (this.tab === "threeD") this.renderThreeD(root);
    else if (this.tab === "fields") this.renderVectorField(root);
    else if (this.tab === "elements") this.renderPeriodic(root);
    else if (this.tab === "constants") this.renderConstants(root);
    else if (this.tab === "sheets") this.renderSheets(root);
    else if (this.tab === "ap") this.renderApScore(root);
    else if (this.tab === "resources") this.renderApResources(root);
    else this.renderFormulas(root);
  }

  renderCalculator(root) {
    const settings = this.plugin.settings.reference || {};
    if (settings.calculator === false) {
      root.createDiv({ cls: "qt-ref-note", text: t("reference-view_0039") });
      return;
    }
    if (this.plugin.timedTestRunning() && settings.hideCalculatorDuringTests !== false) {
      root.createDiv({
        cls: "qt-ref-note",
        text: t("reference-view_0040"),
      });
      return;
    }

    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0041"),
    });

    const modes = root.createDiv({ cls: "qt-row qt-ref-calculator-modes" });
    for (const mode of ["basic", "scientific"]) {
      const button = modes.createEl("button", { text: mode === "basic" ? t("reference-view_calc_basic") : t("reference-view_calc_scientific"), cls: "qt-ref-tab" });
      if (this.calculatorMode === mode) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        this.calculatorMode = mode;
        this.render();
      });
    }

    const complexField = root.createEl("label", { cls: "qt-ref-graph-polar" });
    const complexBox = complexField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0042") } });
    complexBox.checked = this.complexCalculator;
    complexBox.addEventListener("change", () => {
      this.complexCalculator = complexBox.checked === true;
      this.calculatorResult = "";
      this.calculatorError = "";
      this.persistCalculatorMode();
      this.paintCalculator();
    });
    complexField.createSpan({ text: t("reference-view_0043") });

    const display = root.createDiv({ cls: "qt-calc-display" });
    const input = display.createEl("input", {
      cls: "qt-calc-input",
      attr: { type: "text", inputmode: "decimal", placeholder: "0", "aria-label": t("reference-view_0044"), name: "calculator-expression", autocomplete: "off", spellcheck: "false" },
    });
    input.value = this.calculatorExpression;
    this.calculatorExpressionEl = input;
    this.calculatorResultEl = display.createDiv({ cls: "qt-calc-result", attr: { "aria-live": "polite" } });
    this.calculatorErrorEl = display.createDiv({ cls: "qt-calc-error", attr: { "aria-live": "polite" } });
    input.addEventListener("input", () => {
      this.calculatorExpression = input.value;
      this.calculatorResult = "";
      this.calculatorError = "";
      this.paintCalculator();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.calculatorEquals();
      } else if (event.key === "Escape") {
        this.calculatorExpression = "";
        this.calculatorResult = "";
        this.calculatorError = "";
        this.paintCalculator();
      }
    });

    const pad = root.createDiv({ cls: "qt-calc-pad" });
    const rows = [...BASIC_KEYS, ...(this.calculatorMode === "scientific" ? SCIENTIFIC_KEYS : [])];
    for (const row of rows) {
      const rowEl = pad.createDiv({ cls: "qt-calc-row" });
      for (const token of row) {
        const button = rowEl.createEl("button", { text: token, cls: "qt-calc-key" });
        if (token === "=") button.addClass("mod-cta");
        button.addEventListener("click", () => this.pressCalculator(token));
      }
    }
    this.paintCalculator();
  }

  paintCalculator() {
    if (this.calculatorExpressionEl && this.calculatorExpressionEl.value !== this.calculatorExpression) {
      this.calculatorExpressionEl.value = this.calculatorExpression;
    }
    if (this.calculatorResultEl) this.calculatorResultEl.setText(this.calculatorResult ? `= ${this.calculatorResult}` : "");
    if (this.calculatorErrorEl) this.calculatorErrorEl.setText(this.calculatorError);
  }

  pressCalculator(token) {
    if (token === "=") {
      this.calculatorEquals();
      return;
    }
    this.calculatorExpression = appendCalculatorToken(this.calculatorExpression, token);
    this.calculatorResult = "";
    this.calculatorError = "";
    this.paintCalculator();
  }

  calculatorEquals() {
    const result = this.complexCalculator
      ? evaluateComplexCalculator(this.calculatorExpression)
      : evaluateCalculator(this.calculatorExpression);
    this.calculatorResult = result.text;
    this.calculatorError = result.ok ? "" : result.error;
    this.paintCalculator();
  }

  persistCalculatorMode() {
    const settings = this.plugin.settings;
    if (!settings) return;
    if (!settings.reference) settings.reference = {};
    settings.reference.complexCalculator = this.complexCalculator;
    if (typeof this.plugin.save === "function") {
      try {
        this.plugin.save();
      } catch (e) {
        // The mode stays in memory; Obsidian reports a failed settings write itself.
      }
    }
  }

  renderMatrix(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0045"),
    });

    const gridSection = (key, label) => {
      const section = root.createDiv({ cls: "qt-ref-matrix-section" });
      section.createEl("h4", { text: label });
      const rows = this.matrixState[key];
      const columns = rows[0] ? rows[0].length : 1;
      const grid = section.createDiv({ cls: "qt-ref-matrix-grid", attr: { role: "group", "aria-label": label } });
      rows.forEach((row, r) => {
        const rowEl = grid.createDiv({ cls: "qt-ref-matrix-row" });
        row.forEach((cell, c) => {
          const input = rowEl.createEl("input", {
            cls: "qt-ref-matrix-cell",
            attr: { type: "number", step: "any", "aria-label": t("reference-view_matrix_cell", { label, row: r + 1, col: c + 1 }), name: "matrix-cell", autocomplete: "off" },
          });
          input.value = cell;
          input.addEventListener("input", () => {
            this.matrixState[key][r][c] = input.value;
            this.persistMatrixState();
          });
        });
      });
      const size = section.createDiv({ cls: "qt-row qt-ref-matrix-size" });
      size.createEl("button", { text: t("reference-view_0046"), attr: { type: "button", "aria-label": t("reference-view_0047", { label }) } })
        .addEventListener("click", () => this.changeMatrixSize(key, "row", 1));
      size.createEl("button", { text: t("reference-view_0048"), attr: { type: "button", "aria-label": t("reference-view_0049", { label }) } })
        .addEventListener("click", () => this.changeMatrixSize(key, "row", -1));
      size.createEl("button", { text: t("reference-view_0050"), attr: { type: "button", "aria-label": t("reference-view_0051", { label }) } })
        .addEventListener("click", () => this.changeMatrixSize(key, "column", 1));
      size.createEl("button", { text: t("reference-view_0052"), attr: { type: "button", "aria-label": t("reference-view_0053", { label }) } })
        .addEventListener("click", () => this.changeMatrixSize(key, "column", -1));
      // Symbolic dimensions (no words): concatenation keeps it out of the catalogue.
      section.createDiv({ cls: "qt-ref-matrix-dimensions", text: rows.length + " × " + columns });
    };

    gridSection("a", t("reference-view_0374"));
    gridSection("b", t("reference-view_0375"));

    const scalarRow = root.createDiv({ cls: "qt-row qt-ref-matrix-scalar" });
    const scalarLabel = scalarRow.createEl("label", { cls: "qt-ref-graph-bound" });
    scalarLabel.createSpan({ text: t("reference-view_0054") });
    const scalarInput = scalarLabel.createEl("input", {
      cls: "qt-ref-amount",
      attr: { type: "number", step: "any", "aria-label": t("reference-view_0055"), name: "matrix-scalar", autocomplete: "off" },
    });
    scalarInput.value = this.matrixScalar;
    scalarInput.addEventListener("input", () => {
      this.matrixScalar = scalarInput.value;
    });

    const operations = root.createDiv({ cls: "qt-row qt-ref-matrix-operations" });
    const operation = (label, aria, run) => {
      operations.createEl("button", { text: label, attr: { type: "button", "aria-label": aria } })
        .addEventListener("click", run);
    };
    operation("A + B", t("reference-view_0376"), () => this.runMatrix("add"));
    operation("A − B", t("reference-view_0377"), () => this.runMatrix("subtract"));
    operation("A × B", t("reference-view_0378"), () => this.runMatrix("multiply"));
    operation(t("reference-view_0470"), t("reference-view_0379"), () => this.runMatrix("scaleA"));
    operation(t("reference-view_0471"), t("reference-view_0380"), () => this.runMatrix("scaleB"));
    operation(t("reference-view_0472"), t("reference-view_0381"), () => this.runMatrix("transposeA"));
    operation(t("reference-view_0473"), t("reference-view_0382"), () => this.runMatrix("transposeB"));
    operation(t("reference-view_0474"), t("reference-view_0383"), () => this.runMatrix("detA"));
    operation(t("reference-view_0475"), t("reference-view_0384"), () => this.runMatrix("detB"));
    operation(t("reference-view_0476"), t("reference-view_0385"), () => this.runMatrix("inverseA"));
    operation(t("reference-view_0477"), t("reference-view_0386"), () => this.runMatrix("inverseB"));
    operation(t("reference-view_0478"), t("reference-view_0387"), () => this.runMatrix("rrefA"));
    operation(t("reference-view_0479"), t("reference-view_0388"), () => this.runMatrix("rrefB"));
    operation(t("reference-view_0480"), t("reference-view_0389"), () => this.runMatrix("solve"));

    const resultSection = root.createDiv({ cls: "qt-ref-matrix-result" });
    resultSection.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0056") });
    this.matrixResultEl = resultSection.createEl("pre", {
      cls: "qt-ref-matrix-output",
      attr: { "aria-live": "polite", "aria-label": t("reference-view_0057") },
    });
    this.matrixResultEl.setText(this.matrixError || this.matrixResult || t("reference-view_0390"));
    root.createDiv({ cls: "qt-ref-matrix-hint", text: t("reference-view_0058") });
  }

  changeMatrixSize(key, dimension, delta) {
    const rows = this.matrixState[key];
    if (dimension === "row") {
      if (delta > 0) {
        if (rows.length >= matrixMath.UI_MAX_SIZE) return;
        rows.push(Array.from({ length: rows[0].length }, () => ""));
      } else {
        if (rows.length <= 1) return;
        rows.pop();
      }
    } else {
      const width = rows[0].length + delta;
      if (width < 1 || width > matrixMath.UI_MAX_SIZE) return;
      for (const row of rows) {
        if (delta > 0) row.push("");
        else row.pop();
      }
    }
    this.matrixResult = "";
    this.matrixError = "";
    this.persistMatrixState();
    this.render();
  }

  runMatrix(operation) {
    const fail = (message) => {
      this.persistMatrixState();
      this.matrixError = message;
      this.matrixResult = "";
      if (this.matrixResultEl) this.matrixResultEl.setText(message);
      new Notice(message);
      return { ok: false, message };
    };
    try {
      const a = matrixMath.grid(this.matrixState.a, t("reference-view_0374"));
      const b = matrixMath.grid(this.matrixState.b, t("reference-view_0375"));
      let value;
      if (operation === "add") value = matrixMath.add(a, b);
      else if (operation === "subtract") value = matrixMath.subtract(a, b);
      else if (operation === "multiply") value = matrixMath.multiply(a, b);
      else if (operation === "scaleA") value = matrixMath.scalarMultiply(a, this.matrixScalar);
      else if (operation === "scaleB") value = matrixMath.scalarMultiply(b, this.matrixScalar);
      else if (operation === "transposeA") value = matrixMath.transpose(a);
      else if (operation === "transposeB") value = matrixMath.transpose(b);
      else if (operation === "detA") value = matrixMath.determinant(a);
      else if (operation === "detB") value = matrixMath.determinant(b);
      else if (operation === "inverseA") value = matrixMath.inverse(a);
      else if (operation === "inverseB") value = matrixMath.inverse(b);
      else if (operation === "rrefA") value = matrixMath.rref(a);
      else if (operation === "rrefB") value = matrixMath.rref(b);
      else if (operation === "solve") value = matrixMath.solve(a, b.map((row) => [row[0]]));
      else return fail(t("reference-view_0391"));
      this.persistMatrixState();
      this.matrixError = "";
      if (typeof value === "number") this.matrixResult = matrixMath.formatNumber(value);
      else if (Array.isArray(value)) this.matrixResult = matrixMath.formatMatrix(value);
      else this.matrixResult = t("reference-view_0463", { matrix: matrixMath.formatMatrix(value.matrix), rank: value.rank });
      if (this.matrixResultEl) this.matrixResultEl.setText(this.matrixResult);
      return { ok: true, value: this.matrixResult };
    } catch (e) {
      return fail(e && e.message ? e.message : t("reference-view_0392"));
    }
  }

  persistMatrixState() {
    const settings = this.plugin.settings;
    if (!settings) return;
    if (!settings.reference) settings.reference = {};
    settings.reference.matrix = {
      a: this.matrixState.a.map((row) => row.slice()),
      b: this.matrixState.b.map((row) => row.slice()),
      scalar: this.matrixScalar,
    };
    if (typeof this.plugin.save === "function") {
      try {
        this.plugin.save();
      } catch (e) {
        // The matrices stay in memory; Obsidian reports a failed settings write itself.
      }
    }
  }

  renderGeometry(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0059"),
    });
    const pointForm = root.createDiv({ cls: "qt-ref-geometry-form" });
    pointForm.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0060") });
    const pointFields = pointForm.createDiv({ cls: "qt-row qt-ref-geometry-fields" });
    const field = (label, aria) => {
      const wrap = pointFields.createEl("label", { cls: "qt-ref-graph-bound" });
      wrap.createSpan({ text: label });
      const input = wrap.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", step: "any", "aria-label": aria } });
      input.value = "0";
      return input;
    };
    const xInput = field("x", t("reference-view_0393"));
    const yInput = field("y", t("reference-view_0394"));
    pointForm.createEl("button", { text: t("reference-view_0061"), attr: { type: "button", "aria-label": t("reference-view_0062") } })
      .addEventListener("click", () => this.addGeometryPoint(xInput.value, yInput.value));

    const points = this.geometryModel.objects.filter((object) => object.type === "point");
    const objectForm = root.createDiv({ cls: "qt-ref-geometry-form" });
    objectForm.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0063") });
    const selectPoint = (label, aria) => {
      const wrap = objectForm.createEl("label", { cls: "qt-ref-graph-bound" });
      wrap.createSpan({ text: label });
      const select = wrap.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": aria } });
      for (const point of points) select.createEl("option", { text: point.label || point.id, value: point.id });
      return select;
    };
    this.geometryA = this.geometryA || (points[0] && points[0].id) || "";
    this.geometryB = this.geometryB || (points[1] && points[1].id) || "";
    const first = selectPoint(t("reference-view_geom_first"), t("reference-view_geom_first_aria"));
    const second = selectPoint(t("reference-view_geom_second"), t("reference-view_geom_second_aria"));
    const third = selectPoint(t("reference-view_geom_third"), t("reference-view_geom_third_aria"));
    first.value = this.geometryA;
    second.value = this.geometryB;
    third.value = this.geometryB;
    first.addEventListener("change", () => { this.geometryA = first.value; });
    second.addEventListener("change", () => { this.geometryB = second.value; });
    const selectSource = (label, aria) => {
      const wrap = objectForm.createEl("label", { cls: "qt-ref-graph-bound" });
      wrap.createSpan({ text: label });
      const select = wrap.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": aria } });
      for (const object of this.geometryModel.objects.filter((entry) => entry.type !== "point")) {
        select.createEl("option", { text: t("reference-view_geom_option", { type: geometryTypeName(object.type), name: object.label || object.id }), value: object.id });
      }
      return select;
    };
    const sourceA = selectSource(t("reference-view_geom_source_a"), t("reference-view_geom_source_a_aria"));
    const sourceB = selectSource(t("reference-view_geom_source_b"), t("reference-view_geom_source_b_aria"));
    const typeWrap = objectForm.createEl("label", { cls: "qt-ref-graph-bound" });
    typeWrap.createSpan({ text: t("reference-view_0064") });
    const typeSelect = typeWrap.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": t("reference-view_0065") } });
    for (const type of ["segment", "line", "ray", "circle", "midpoint", "intersection", "parallel", "perpendicular", "perpendicularBisector", "angleBisector", "circumcircle"]) typeSelect.createEl("option", { text: geometryTypeName(type), value: type });
    typeSelect.value = "segment";
    const polygonWrap = objectForm.createEl("label", { cls: "qt-ref-graph-bound" });
    polygonWrap.createSpan({ text: t("reference-view_0066") });
    const polygonInput = polygonWrap.createEl("input", { cls: "qt-ref-amount", attr: { type: "text", "aria-label": t("reference-view_0067"), placeholder: "p1, p2, p3" } });
    polygonInput.value = this.geometryPolygonIds;
    polygonInput.addEventListener("input", () => { this.geometryPolygonIds = polygonInput.value; });
    objectForm.createEl("button", { text: t("reference-view_0068"), attr: { type: "button", "aria-label": t("reference-view_0069") } })
      .addEventListener("click", () => this.addGeometryObject(typeSelect.value, first.value, second.value, polygonInput.value, third.value, sourceA.value, sourceB.value));

    geometryPanel.renderTransformForm(this, root);
    const list = root.createDiv({ cls: "qt-ref-geometry-list" });
    list.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0070") });
    if (!this.geometryModel.objects.length) list.createDiv({ cls: "qt-ref-matrix-hint", text: t("reference-view_0071") });
    for (const object of this.geometryModel.objects) {
      const row = list.createDiv({ cls: "qt-ref-geometry-object" });
      row.createSpan({ cls: "qt-ref-geometry-object-text", text: geometry.describe(this.geometryModel, object) });
      const removeObject = row.createEl("button", { text: "", cls: "qt-ref-graph-remove", attr: { type: "button", "aria-label": t("reference-view_geom_remove", { type: geometryTypeName(object.type), name: object.label || object.id }) } });
      setIcon(removeObject.createSpan({ cls: "qt-ic" }), "x");
      removeObject.addEventListener("click", () => this.removeGeometryObject(object.id));
    }
    this.geometryStatusEl = root.createDiv({ cls: "qt-ref-geometry-status", attr: { "aria-live": "polite", "aria-label": t("reference-view_0072") } });
    this.geometryStatusEl.setText(geometry.summary(this.geometryModel));
    this.geometryCanvas = root.createEl("canvas", {
      cls: "qt-ref-canvas qt-ref-geometry-canvas",
      attr: { tabindex: "0", role: "application", "aria-label": t("reference-view_0073") },
    });
    this.drawGeometry();
  }

  renderGraph(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0074"),
    });
    const controls = root.createDiv({ cls: "qt-ref-graph-controls" });
    for (const [key, label] of [["xMin", t("reference-view_0481")], ["xMax", t("reference-view_0482")], ["yMin", t("reference-view_0483")], ["yMax", t("reference-view_0484")]]) {
      const field = controls.createDiv({ cls: "qt-ref-graph-bound" });
      field.createEl("span", { text: label });
      const input = field.createEl("input", {
        cls: "qt-ref-amount",
        attr: { type: "number", step: "any", "aria-label": t("reference-view_0075", { label }), name: "graph-bound", autocomplete: "off" },
      });
      input.value = formatGraphTick(this.graphViewport[key]);
      this.graphViewInputs[key] = input;
      input.addEventListener("change", () => {
        if (this.graphLocked) {
          input.value = formatGraphTick(this.graphViewport[key]);
          if (this.graphTraceEl) this.graphTraceEl.setText(t("reference-view_0001"));
          return;
        }
        const next = Object.assign({}, this.graphViewport, { [key]: Number(input.value) });
        if (!(next.xMax > next.xMin) || !(next.yMax > next.yMin)) {
          input.value = formatGraphTick(this.graphViewport[key]);
          return;
        }
        this.graphViewport = clampView(next);
        this.syncGraphViewInputs();
        this.persistGraphView();
        this.drawGraph();
      });
    }

    const polarField = controls.createEl("label", { cls: "qt-ref-graph-polar" });
    const polarToggle = polarField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0076") } });
    polarToggle.checked = this.graphPolarGrid;
    polarToggle.addEventListener("change", () => {
      this.graphPolarGrid = polarToggle.checked === true;
      this.drawGraph();
    });
    polarField.createSpan({ text: t("reference-view_0077") });

    const complexField = controls.createEl("label", { cls: "qt-ref-graph-polar" });
    const complexToggle = complexField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0078") } });
    complexToggle.checked = this.graphComplex;
    complexToggle.addEventListener("change", () => {
      this.graphComplex = complexToggle.checked === true;
      this.persistGraphState();
      this.drawGraph();
    });
    complexField.createSpan({ text: t("reference-view_0079") });

    const interestField = controls.createEl("label", { cls: "qt-ref-graph-polar" });
    const interestToggle = interestField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0080") } });
    interestToggle.checked = this.graphInterest;
    interestToggle.addEventListener("change", () => {
      this.graphInterest = interestToggle.checked === true;
      this.drawGraph();
    });
    interestField.createSpan({ text: t("reference-view_0081") });

    const viewActions = controls.createDiv({ cls: "qt-row qt-ref-graph-view" });
    const graphOut = viewActions.createEl("button", { text: "", attr: { type: "button", "aria-label": t("reference-view_0082") } });
    setIcon(graphOut.createSpan({ cls: "qt-ic" }), "minus");
    graphOut.addEventListener("click", () => this.zoomGraph(1.25));
    const graphIn = viewActions.createEl("button", { text: "", attr: { type: "button", "aria-label": t("reference-view_0083") } });
    setIcon(graphIn.createSpan({ cls: "qt-ic" }), "plus");
    graphIn.addEventListener("click", () => this.zoomGraph(0.8));
    viewActions.createEl("button", { text: t("reference-view_0084"), attr: { type: "button", "aria-label": t("reference-view_0085") } })
      .addEventListener("click", () => this.resetGraphView());
    viewActions.createEl("button", {
      text: this.graphLocked ? t("reference-view_0395") : t("reference-view_0396"),
      attr: {
        type: "button",
        "aria-label": this.graphLocked ? t("reference-view_0397") : t("reference-view_0398"),
        "aria-pressed": String(this.graphLocked),
      },
    }).addEventListener("click", () => {
      this.graphLocked = !this.graphLocked;
      this.persistGraphView();
      this.render();
    });

    const displayActions = controls.createDiv({ cls: "qt-row qt-ref-graph-display" });
    const displayBox = (key, label) => {
      const field = displayActions.createEl("label", { cls: "qt-ref-graph-polar" });
      const box = field.createEl("input", { attr: { type: "checkbox", "aria-label": label } });
      box.checked = this.graphDisplay[key] === true;
      box.addEventListener("change", () => {
        this.graphDisplay = Object.assign({}, this.graphDisplay, { [key]: box.checked === true });
        this.persistGraphDisplay();
        this.drawGraph();
      });
      field.createSpan({ text: label.toLowerCase() });
    };
    displayBox("minorGrid", t("reference-view_0399"));
    displayBox("axisLabels", t("reference-view_0400"));
    displayBox("piTicks", t("reference-view_0401"));
    const angleField = displayActions.createEl("label", { cls: "qt-ref-graph-polar" });
    angleField.createSpan({ text: t("reference-view_0086") });
    const angleSelect = angleField.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": t("reference-view_0087") } });
    for (const [value, label] of [["radians", t("reference-view_0402")], ["degrees", t("reference-view_0403")]]) {
      const option = angleSelect.createEl("option", { text: label });
      option.value = value;
      option.selected = this.graphDisplay.angle === value;
    }
    angleSelect.value = this.graphDisplay.angle;
    angleSelect.addEventListener("change", () => {
      this.graphDisplay = Object.assign({}, this.graphDisplay, {
        angle: angleSelect.value === "degrees" ? "degrees" : "radians",
      });
      this.persistGraphDisplay();
      this.drawGraph();
    });

    const paperGridField = displayActions.createEl("label", { cls: "qt-ref-graph-polar" });
    const paperGrid = paperGridField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0088") } });
    paperGrid.checked = this.graphPaper.grid;
    paperGrid.addEventListener("change", () => this.setGraphPaper("grid", paperGrid.checked === true));
    paperGridField.createSpan({ text: t("reference-view_0089") });
    const paperAxesField = displayActions.createEl("label", { cls: "qt-ref-graph-polar" });
    const paperAxes = paperAxesField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0090") } });
    paperAxes.checked = this.graphPaper.axes;
    paperAxes.addEventListener("change", () => this.setGraphPaper("axes", paperAxes.checked === true));
    paperAxesField.createSpan({ text: t("reference-view_0091") });
    const paperStepField = displayActions.createEl("label", { cls: "qt-ref-graph-bound qt-ref-graph-paper-step" });
    paperStepField.createSpan({ text: t("reference-view_0092") });
    this.graphPaperStepEl = paperStepField.createEl("input", {
      cls: "qt-ref-amount",
      attr: { type: "number", step: "any", min: "0.001", max: "1000", "aria-label": t("reference-view_0093"), placeholder: t("reference-view_0094"), name: "graph-grid-step", autocomplete: "off" },
    });
    this.graphPaperStepEl.value = this.graphPaper.step === null ? "" : String(this.graphPaper.step);
    this.graphPaperStepEl.addEventListener("change", () => this.setGraphPaperStep(this.graphPaperStepEl.value));

    const keypad = root.createDiv({ cls: "qt-row qt-ref-graph-keypad" });
    keypad.createSpan({ cls: "qt-ref-graph-keypad-label", text: t("reference-view_0095") });
    for (const key of GRAPH_KEYPAD) {
      keypad.createEl("button", {
        cls: "qt-ref-graph-key",
        text: key.token,
        attr: { type: "button", "aria-label": key.label() },
      }).addEventListener("click", () => this.insertGraphToken(key.token));
    }

    const gallery = root.createDiv({ cls: "qt-row qt-ref-graph-examples" });
    gallery.createSpan({ cls: "qt-ref-graph-examples-label", text: t("reference-view_0096") });
          for (const example of EXAMPLES) {
        gallery.createEl("button", {
          cls: "qt-ref-graph-example",
          text: exampleName(example),
          attr: { type: "button", "aria-label": t("reference-view_gallery_example", { name: exampleName(example) }) },
        }).addEventListener("click", () => this.loadGraphExample(example.id));
      }

    const list = root.createDiv({ cls: "qt-ref-graph-rows" });
    this.graphRowErrorEls = [];
    this.graphRowInputs = [];
    this.graphFitEls = [];
    this.graphSliderEls = [];
    const visibility = rowVisibility(this.graphRows);
    this.graphRows.forEach((row, index) => {
      if (isFolderRow(row)) {
        this.renderGraphFolder(list, row, index);
        return;
      }
      if (!visibility[index]) return;
      const color = GRAPH_COLORS[index % GRAPH_COLORS.length];
      const rowEl = list.createDiv({ cls: "qt-ref-graph-row" });
      const swatch = rowEl.createEl("button", {
        cls: "qt-ref-graph-swatch",
        text: row.hidden ? "○" : "●",
        attr: { "aria-label": row.hidden ? t("reference-view_0489", { index: index + 1 }) : t("reference-view_0490", { index: index + 1 }) },
      });
      swatch.style.color = color;
      if (row.hidden) swatch.addClass("is-hidden");
      swatch.addEventListener("click", () => {
        row.hidden = !row.hidden;
        this.render();
      });
      const input = rowEl.createEl("input", {
        cls: "qt-ref-graph-input",
                  attr: { type: "text", placeholder: index === 0 ? "y = sin(x)" : index === 1 ? "y^2 = 2x + 1" : "y ~ m x + b", "aria-label": t("reference-view_graph_expression", { n: index + 1 }), name: "graph-expression", autocomplete: "off", spellcheck: "false" },
      });
      input.value = row.text;
      input.style.borderLeft = `3px solid ${color}`;
      this.graphRowInputs[index] = input;
      input.addEventListener("focus", () => {
        this.graphKeypadIndex = index;
        this.graphKeypadTarget = input;
        this.beginGraphEdit();
      });
      input.addEventListener("input", () => this.setGraphRowText(index, input.value));
      input.addEventListener("change", () => this.commitGraphEdit());
      input.addEventListener("blur", () => this.commitGraphEdit());
      input.addEventListener("keydown", (event) => {
        const mod = event.ctrlKey || event.metaKey;
        const key = String(event.key || "").toLowerCase();
        if (mod && key === "z") {
          event.preventDefault();
          if (event.shiftKey) this.redoGraphChange();
          else this.undoGraphChange();
          return;
        }
        if (mod && key === "y") {
          event.preventDefault();
          this.redoGraphChange();
          return;
        }
        if (event.key === "Backspace" && !row.text && this.graphRows.length > 1) {
          event.preventDefault();
          this.removeGraphRow(index);
        }
      });
      const removeRow = rowEl.createEl("button", {
        cls: "qt-ref-graph-remove",
        text: "",
        attr: { "aria-label": t("reference-view_graph_remove_expr", { n: index + 1 }) },
      });
      setIcon(removeRow.createSpan({ cls: "qt-ic" }), "x");
      removeRow.addEventListener("click", () => this.removeGraphRow(index));
      const copyRow = rowEl.createEl("button", {
        cls: "qt-ref-graph-remove",
        text: "",
        attr: { type: "button", "aria-label": t("reference-view_graph_copy_expr", { n: index + 1 }) },
      });
      setIcon(copyRow.createSpan({ cls: "qt-ic" }), "copy");
      copyRow.addEventListener("click", () => this.copyGraphExpression(index));
      const duplicateRow = rowEl.createEl("button", {
        cls: "qt-ref-graph-remove qt-ref-graph-duplicate",
        text: "",
        attr: { type: "button", "aria-label": t("reference-view_graph_dup_expr", { n: index + 1 }) },
      });
      setIcon(duplicateRow.createSpan({ cls: "qt-ic" }), "copy-plus");
      duplicateRow.addEventListener("click", () => this.duplicateGraphRow(index));
      this.graphRowErrorEls[index] = rowEl.createDiv({ cls: "qt-ref-graph-row-error", attr: { "aria-live": "polite" } });
      this.graphFitEls[index] = rowEl.createDiv({ cls: "qt-ref-graph-fit", attr: { "aria-live": "polite" } });
      let parsed = null;
      try {
        parsed = parseGraphRow(row.text);
      } catch (e) {
        parsed = null;
      }
      if (parsed && parsed.kind === "parameter") {
        if (row.name !== parsed.name) {
          row.name = parsed.name;
          row.value = parsed.value;
        }
        if (row.min === undefined) row.min = "-10";
        if (row.max === undefined) row.max = "10";
        if (row.step === undefined) row.step = "0.1";
        this.renderGraphSlider(rowEl, row, index);
      } else {
        row.name = undefined;
      }
      this.renderGraphStyleControls(rowEl, row, index, parsed);
    });

    const actions = root.createDiv({ cls: "qt-row qt-ref-graph-actions" });
    this.graphUndoEl = actions.createEl("button", { text: t("reference-view_0097"), cls: "qt-ref-graph-add qt-ref-graph-undo", attr: { type: "button", "aria-label": t("reference-view_0098") } });
    this.graphUndoEl.addEventListener("click", () => this.undoGraphChange());
    this.graphRedoEl = actions.createEl("button", { text: t("reference-view_0099"), cls: "qt-ref-graph-add qt-ref-graph-redo", attr: { type: "button", "aria-label": t("reference-view_0100") } });
    this.graphRedoEl.addEventListener("click", () => this.redoGraphChange());
    this.syncGraphHistoryControls();
    actions.createEl("button", { text: t("reference-view_0101"), cls: "qt-ref-graph-add" }).addEventListener("click", () => this.addGraphRow());
    actions.createEl("button", { text: t("reference-view_0102"), cls: "qt-ref-graph-add", attr: { type: "button", "aria-label": t("reference-view_0103") } })
      .addEventListener("click", () => this.addGraphFolder());

    const exportActions = root.createDiv({ cls: "qt-row qt-ref-graph-export" });
    exportActions.createEl("button", { text: t("reference-view_0104"), attr: { type: "button", "aria-label": t("reference-view_0105") } })
      .addEventListener("click", () => this.exportGraphImage());
    exportActions.createEl("button", { text: t("reference-view_0106"), attr: { type: "button", "aria-label": t("reference-view_0107") } })
      .addEventListener("click", () => this.exportGraphCsv());
    exportActions.createEl("button", { text: t("reference-view_0108"), attr: { type: "button", "aria-label": t("reference-view_0109") } })
      .addEventListener("click", () => this.copyGraphExpressions());
    exportActions.createEl("button", { text: t("reference-view_0110"), attr: { type: "button", "aria-label": t("reference-view_0111") } })
      .addEventListener("click", () => this.printGraph());
    exportActions.createEl("button", { text: t("reference-view_0112"), attr: { type: "button", "aria-label": t("reference-view_0113") } })
      .addEventListener("click", () => this.saveGraphPrint());
    this.graphPrintStatusEl = root.createDiv({
      cls: "qt-ref-graph-print-status",
      attr: { "aria-live": "polite", "aria-label": t("reference-view_0114") },
    });
    this.renderGraphImageControls(root);

    const dataSection = root.createDiv({ cls: "qt-ref-graph-data" });
    dataSection.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0115") });
    const tableState = resolveTable(this.graphColumns, this.graphData);
    const columnFields = dataSection.createDiv({ cls: "qt-ref-graph-columns" });
    this.graphColumns.forEach((column, index) => {
      const field = columnFields.createDiv({ cls: "qt-ref-graph-column" });
      const nameInput = field.createEl("input", {
        cls: "qt-ref-graph-column-name",
        attr: { type: "text", "aria-label": t("reference-view_0211", { index: index + 1 }), placeholder: t("reference-view_0116"), name: "graph-column-name", autocomplete: "off" },
      });
      nameInput.value = column.name;
      nameInput.addEventListener("change", () => this.renameGraphColumn(index, nameInput.value));
      const expressionInput = field.createEl("input", {
        cls: "qt-ref-graph-column-expression",
        attr: { type: "text", "aria-label": t("reference-view_0212", { index: index + 1 }), placeholder: t("reference-view_0117") },
      });
      expressionInput.value = column.expression;
      expressionInput.addEventListener("input", () => {
        column.expression = expressionInput.value;
        this.persistGraphState();
        this.drawGraph();
      });
      if (column.expression) field.createSpan({ cls: "qt-ref-graph-column-computed", text: t("reference-view_0118") });
      const removeColumn = field.createEl("button", {
        cls: "qt-ref-graph-remove",
        text: "",
        attr: { type: "button", "aria-label": t("reference-view_table_remove_col", { name: column.name }) },
      });
      setIcon(removeColumn.createSpan({ cls: "qt-ic" }), "x");
      removeColumn.addEventListener("click", () => this.removeGraphColumn(index));
    });
    const columnActions = dataSection.createDiv({ cls: "qt-row qt-ref-graph-column-actions" });
    columnActions.createEl("button", { text: t("reference-view_0119"), cls: "qt-ref-graph-add", attr: { type: "button", "aria-label": t("reference-view_0120") } })
      .addEventListener("click", () => this.addGraphColumn());
    const pairRow = dataSection.createDiv({ cls: "qt-row qt-ref-graph-pair" });
    const pairField = (axis, label) => {
      const field = pairRow.createEl("label", { cls: "qt-ref-graph-bound" });
      field.createSpan({ text: label });
      const select = field.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": t("reference-view_0121", { axis }) } });
      for (const column of this.graphColumns) select.createEl("option", { text: column.name, value: column.name });
      select.value = this.graphRegression[axis];
      select.addEventListener("change", () => {
        this.graphRegression = Object.assign({}, this.graphRegression, { [axis]: select.value });
        this.persistGraphState();
        this.drawGraph();
      });
    };
    pairField("x", t("reference-view_0485"));
    pairField("y", t("reference-view_0486"));
    dataSection.createDiv({ cls: "qt-ref-graph-table-note", text: t("reference-view_0122") });
    const dataRows = dataSection.createDiv({ cls: "qt-ref-graph-data-rows" });
    this.graphData.forEach((point, index) => {
      const dataRow = dataRows.createDiv({ cls: "qt-ref-graph-data-row" });
      for (const column of this.graphColumns) {
        if (column.expression) {
          const value = tableState.byName[column.name].values[index];
          dataRow.createSpan({
            cls: "qt-ref-graph-data-computed",
            text: Number.isFinite(value) ? String(Number(value.toPrecision(8))) : "—",
          });
          continue;
        }
        const input = dataRow.createEl("input", {
          cls: "qt-ref-graph-data-input",
          attr: { type: "number", step: "any", placeholder: column.name, "aria-label": t("reference-view_table_data_cell", { name: column.name, row: index + 1 }) },
        });
        input.value = point[column.name] === undefined ? "" : point[column.name];
        input.addEventListener("input", () => {
          point[column.name] = input.value;
          this.persistGraphState();
          this.drawGraph();
        });
      }
      const removePoint = dataRow.createEl("button", {
        cls: "qt-ref-graph-remove",
        text: "",
        attr: { "aria-label": t("reference-view_table_remove_point", { n: index + 1 }) },
      });
      setIcon(removePoint.createSpan({ cls: "qt-ic" }), "x");
      removePoint.addEventListener("click", () => this.removeGraphData(index));
    });
    if (tableState.errors.length) {
      dataSection.createDiv({
        cls: "qt-ref-graph-table-error",
        attr: { "aria-live": "polite" },
        text: tableState.errors.map((error) => error.message).join(" "),
      });
    }
    const dataActions = dataSection.createDiv({ cls: "qt-row qt-ref-graph-data-actions" });
    dataActions.createEl("button", { text: t("reference-view_0123"), cls: "qt-ref-graph-add" }).addEventListener("click", () => {
      const row = {};
      for (const column of this.graphColumns) row[column.name] = "";
      this.graphData.push(row);
      this.persistGraphState();
      this.render();
    });

    this.graphStats = this.graphStats || { values: "", x: "", y: "", result: "" };
    const statsSection = root.createDiv({ cls: "qt-ref-graph-statistics" });
    statsSection.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0124") });
    const statsFields = statsSection.createDiv({ cls: "qt-row qt-ref-graph-stats-fields" });
    const statsField = (key, label, placeholder) => {
      const field = statsFields.createEl("label", { cls: "qt-ref-graph-bound" });
      field.createSpan({ text: label });
      const input = field.createEl("input", {
        cls: "qt-ref-amount",
        attr: { type: "text", "aria-label": t("reference-view_stats_aria", { stat: label.toLowerCase() }), placeholder },
      });
      input.value = this.graphStats[key];
      input.addEventListener("input", () => {
        this.graphStats[key] = input.value;
      });
      return input;
    };
    statsField("values", t("reference-view_stats_values"), "1, 2, 3, 4");
    statsField("x", t("reference-view_stats_xvalues"), "1, 2, 3");
    statsField("y", t("reference-view_stats_yvalues"), "2, 4, 6");
    statsSection.createEl("button", { text: t("reference-view_0125"), attr: { type: "button", "aria-label": t("reference-view_0126") } })
      .addEventListener("click", () => this.calculateGraphStatistics());
    this.graphStatsEl = statsSection.createDiv({ cls: "qt-ref-graph-stats-result", attr: { "aria-live": "polite" } });
    this.graphStatsEl.setText(this.graphStats.result || "");

    this.graphCalculus = this.graphCalculus || { expression: "", a: "", b: "", result: "" };
    const calculusSection = root.createDiv({ cls: "qt-ref-graph-calculus" });
    calculusSection.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0127") });
    const calculusFields = calculusSection.createDiv({ cls: "qt-row qt-ref-graph-calculus-fields" });
    const calculusField = (key, label, aria, placeholder) => {
      const field = calculusFields.createEl("label", { cls: "qt-ref-graph-bound" });
      field.createSpan({ text: label });
      const input = field.createEl("input", { cls: "qt-ref-amount", attr: { type: "text", "aria-label": aria, placeholder } });
      input.value = this.graphCalculus[key];
      input.addEventListener("input", () => {
        this.graphCalculus[key] = input.value;
      });
      return input;
    };
    calculusField("expression", "f(x)", t("reference-view_0404"), "x^2");
    calculusField("a", t("reference-view_0487"), t("reference-view_0405"), "0");
    calculusField("b", t("reference-view_0488"), t("reference-view_0406"), "1");
    const calculusActions = calculusSection.createDiv({ cls: "qt-row qt-ref-graph-calculus-actions" });
    for (const [operation, label, aria] of [
      ["derivative", t("reference-view_0407"), t("reference-view_0411")],
      ["integral", t("reference-view_0408"), t("reference-view_0412")],
      ["sum", t("reference-view_0409"), t("reference-view_0413")],
      ["product", t("reference-view_0410"), t("reference-view_0414")],
    ]) {
      calculusActions.createEl("button", { text: label, attr: { type: "button", "aria-label": aria } })
        .addEventListener("click", () => this.calculateGraphCalculus(operation));
    }
    this.graphCalculusEl = calculusSection.createDiv({ cls: "qt-ref-graph-calculus-result", attr: { "aria-live": "polite" } });
    this.graphCalculusEl.setText(this.graphCalculus.result || "");

    this.graphCanvas = root.createEl("canvas", {
      cls: "qt-ref-canvas qt-ref-graph-canvas",
      attr: {
        tabindex: "0",
        role: "application",
        "aria-label": t("reference-view_0128"),
      },
    });
    this.graphTraceEl = root.createDiv({ cls: "qt-ref-graph-trace", attr: { "aria-live": "polite" } });
    const accessibility = root.createDiv({ cls: "qt-ref-graph-accessibility" });
    accessibility.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0129") });
    this.graphSummaryEl = accessibility.createDiv({
      cls: "qt-ref-graph-summary qt-sr-only",
      attr: { "aria-live": "polite", "aria-label": t("reference-view_0130") },
    });
    const tableField = accessibility.createEl("label", { cls: "qt-ref-graph-polar" });
    const tableToggle = tableField.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_0131") } });
    tableToggle.checked = this.graphTableView === true;
    tableToggle.addEventListener("change", () => this.toggleGraphTable(tableToggle.checked === true));
    tableField.createSpan({ text: t("reference-view_0132") });
    this.graphTableEl = accessibility.createDiv({ cls: "qt-ref-graph-table" });
    const pointAt = (event) => {
      const graph = this.graphBuilt;
      if (!graph) return null;
      const rect = this.graphCanvas.getBoundingClientRect ? this.graphCanvas.getBoundingClientRect() : null;
      const width = rect && Number(rect.width) > 0 ? Number(rect.width) : Number(this.graphCanvas.clientWidth) || 640;
      const height = rect && Number(rect.height) > 0 ? Number(rect.height) : 320;
      const left = rect ? Number(rect.left) || 0 : 0;
      const top = rect ? Number(rect.top) || 0 : 0;
      const across = Math.min(1, Math.max(0, (event.clientX - left) / width));
      const down = Math.min(1, Math.max(0, (event.clientY - top) / height));
      return {
        width,
        height,
        x: graph.xMin + across * (graph.xMax - graph.xMin),
        y: graph.yMin + (1 - down) * (graph.yMax - graph.yMin),
      };
    };
    const paintTrace = (at) => {
      const graph = this.graphBuilt;
      if (!graph || !this.graphTraceEl) return;
      const traces = traceAt(graph, at.x);
      if (!traces.length) {
        this.graphTraceEl.setText(t("reference-view_0002"));
        return;
      }
      let best = traces[0];
      for (const trace of traces) if (Math.abs(trace.y - at.y) < Math.abs(best.y - at.y)) best = trace;
      this.graphTraceEl.setText(t("reference-view_0213", { x: formatGraphTick(best.x), y: formatGraphTick(best.y), row: best.rowIndex + 1 }));
    };
    this.graphCanvas.addEventListener("pointerdown", (event) => {
      if (!this.graphBuilt) return;
      this.graphDrag = {
        x: Number(event.clientX) || 0,
        y: Number(event.clientY) || 0,
        view: Object.assign({}, this.graphViewport),
        moved: false,
        id: event.pointerId,
      };
      if (this.graphCanvas.setPointerCapture && event.pointerId !== undefined) {
        try {
          this.graphCanvas.setPointerCapture(event.pointerId);
        } catch (e) {
          // pointer capture is an enhancement, not required for dragging
        }
      }
    });
    this.graphCanvas.addEventListener("pointermove", (event) => {
      const at = pointAt(event);
      if (!at) return;
      if (this.graphDrag) {
        const dx = (Number(event.clientX) || 0) - this.graphDrag.x;
        const dy = (Number(event.clientY) || 0) - this.graphDrag.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.graphDrag.moved = true;
        if (this.graphDrag.moved && !this.graphLocked) {
          this.graphViewport = panView(this.graphDrag.view, -dx / at.width, dy / at.height);
          this.syncGraphViewInputs();
          this.drawGraph();
          return;
        }
        if (this.graphDrag.moved) return;
      }
      this.graphTrace = { x: at.x, y: at.y };
      paintTrace(at);
      this.drawGraph();
    });
    const endGraphDrag = () => {
      if (!this.graphDrag) return;
      const moved = this.graphDrag.moved;
      this.graphDrag = null;
      if (moved) {
        this.persistGraphView();
        this.graphTrace = null;
        if (this.graphTraceEl) this.graphTraceEl.setText("");
        this.drawGraph();
      }
    };
    this.graphCanvas.addEventListener("pointerup", endGraphDrag);
    this.graphCanvas.addEventListener("pointercancel", endGraphDrag);
    this.graphCanvas.addEventListener("pointerleave", () => {
      if (this.graphDrag) return;
      if (!this.graphTrace) return;
      this.graphTrace = null;
      if (this.graphTraceEl) this.graphTraceEl.setText("");
      this.drawGraph();
    });
    this.graphCanvas.addEventListener("wheel", (event) => {
      const at = pointAt(event);
      if (!at) return;
      if (event.preventDefault) event.preventDefault();
      if (this.graphLocked) {
        if (this.graphTraceEl) this.graphTraceEl.setText(t("reference-view_0003"));
        return;
      }
      const factor = Math.min(2, Math.max(0.5, Math.exp((Number(event.deltaY) || 0) * 0.0015)));
      this.graphViewport = zoomView(this.graphViewport, factor, { x: at.x, y: at.y });
      this.syncGraphViewInputs();
      this.persistGraphView();
      this.graphTrace = { x: at.x, y: at.y };
      paintTrace(at);
      this.drawGraph();
    }, { passive: false });
    this.graphCanvas.addEventListener("keydown", (event) => this.onGraphKeydown(event));
    this.graphErrorEl = root.createDiv({ cls: "qt-ref-note" });
    if (this.graphImageState.path && !this.graphImageLoading && (!this.graphImage || this.graphImagePath !== this.graphImageState.path)) {
      this.loadGraphImage();
    }
    this.drawGraph();
  }

  renderGraphSlider(rowEl, row, index) {
    const wrap = rowEl.createDiv({ cls: "qt-ref-graph-slider" });
    const range = wrap.createEl("input", {
      cls: "qt-ref-graph-range",
      attr: { type: "range", min: row.min, max: row.max, step: row.step, "aria-label": t("reference-view_0214", { name: row.name }) },
    });
    range.value = String(row.value);
    // Symbolic readout (no words): concatenation keeps it out of the catalogue.
    const readout = wrap.createDiv({ cls: "qt-ref-graph-slider-readout", text: row.name + " = " + formatGraphFit(row.value) });
    range.addEventListener("input", () => {
      row.value = Number(range.value);
      readout.setText(row.name + " = " + formatGraphFit(row.value));
      this.drawGraph();
    });
    wrap.createEl("button", {
      cls: "qt-ref-graph-play",
      text: row.playing ? t("reference-view_graph_pause") : t("reference-view_graph_play"),
      attr: { "aria-label": row.playing ? t("reference-view_graph_pause_aria", { name: row.name }) : t("reference-view_graph_animate_aria", { name: row.name }) },
    }).addEventListener("click", () => this.toggleGraphAnimation(index));
    const bounds = rowEl.createDiv({ cls: "qt-ref-graph-slider-bounds" });
    for (const key of ["min", "max", "step"]) {
      const field = bounds.createDiv({ cls: "qt-ref-graph-bound" });
      field.createEl("span", { text: boundKeyLabel(key) });
      const input = field.createEl("input", {
        cls: "qt-ref-amount",
        attr: { type: "number", step: "any", "aria-label": t("reference-view_slider_bound", { name: row.name, bound: boundKeyLabel(key) }) },
      });
      input.value = row[key];
      input.addEventListener("change", () => {
        row[key] = input.value;
        this.render();
      });
    }
    this.graphSliderEls[index] = { range, readout };
  }

  toggleGraphAnimation(index) {
    if (this.graphAnimationTimer) {
      this.stopGraphAnimation();
      return;
    }
    const row = this.graphRows[index];
    if (!row) return;
    row.playing = true;
    this.startGraphAnimation(index);
    this.render();
  }

  startGraphAnimation(index) {
    const step = Math.abs(Number(this.graphRows[index] && this.graphRows[index].step)) || 0.1;
    this.graphAnimationTimer = setInterval(() => {
      const row = this.graphRows[index];
      if (!row) {
        this.stopGraphAnimation();
        return;
      }
      let min = Number(row.min);
      let max = Number(row.max);
      if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
        min = -10;
        max = 10;
      }
      let next = Number(row.value) + step;
      if (!Number.isFinite(next) || next > max + 1e-9) next = min;
      row.value = Number(next.toFixed(6));
      this.drawGraph();
    }, 60);
  }

  stopGraphAnimation(redraw) {
    if (this.graphAnimationTimer) {
      clearInterval(this.graphAnimationTimer);
      this.graphAnimationTimer = null;
    }
    for (const row of this.graphRows) row.playing = false;
    if (redraw !== false) this.render();
  }

  onClose() {
    this.stopGraphAnimation(false);
  }

  renderGraphStyleControls(rowEl, row, index, parsed) {
    const kind = parsed ? parsed.kind : "";
    const strokes = ["explicit", "regression", "implicit", "inequality", "polar", "parametric"].indexOf(kind) >= 0;
    const filled = kind === "parametric" && parsed && parsed.fill === true;
    const points = kind === "point" || kind === "points";
    if (!strokes && !filled && !points) return;
    const style = resolveRowStyle(row.styling);
    row.styling = style;
    const wrap = rowEl.createDiv({ cls: "qt-ref-graph-style" });
    const numberField = (key, name, min, max, step) => {
      const field = wrap.createEl("label", { cls: "qt-ref-graph-bound" });
      field.createSpan({ text: name });
      const input = field.createEl("input", {
        cls: "qt-ref-amount",
        attr: { type: "number", min, max, step, "aria-label": t("reference-view_slider_for", { name, n: index + 1 }) },
      });
      input.value = String(style[key]);
      input.addEventListener("change", () => {
        row.styling = resolveRowStyle(Object.assign({}, row.styling, { [key]: Number(input.value) }));
        input.value = String(row.styling[key]);
        this.persistGraphState();
        this.drawGraph();
      });
    };
    if (strokes) numberField("width", t("reference-view_0415"), STYLE_LIMITS.minWidth, STYLE_LIMITS.maxWidth, 0.5);
    if (strokes) {
      const field = wrap.createEl("label", { cls: "qt-ref-graph-polar" });
      const box = field.createEl("input", { attr: { type: "checkbox", "aria-label": t("reference-view_slider_dashed", { n: index + 1 }) } });
      box.checked = style.dashed;
      box.addEventListener("change", () => {
        row.styling = resolveRowStyle(Object.assign({}, row.styling, { dashed: box.checked === true }));
        this.persistGraphState();
        this.drawGraph();
      });
      field.createSpan({ text: t("reference-view_0133") });
    }
    if (filled) numberField("fillOpacity", t("reference-view_0416"), 0, 1, 0.05);
    if (points) numberField("pointSize", t("reference-view_0417"), STYLE_LIMITS.minPoint, STYLE_LIMITS.maxPoint, 0.5);
  }

  renderGraphFolder(list, row, index) {
    const wrap = list.createDiv({ cls: "qt-ref-graph-folder" });
    const name = folderName(row);
    const toggle = wrap.createEl("button", {
      cls: "qt-ref-graph-folder-toggle",
      text: row.collapsed ? "\u25b8" : "\u25be",
      attr: {
        type: "button",
        "aria-label": t("reference-view_folder_toggle", { action: row.collapsed ? t("reference-view_folder_expand") : t("reference-view_folder_collapse"), name }),
        "aria-expanded": String(!row.collapsed),
      },
    });
    toggle.addEventListener("click", () => this.toggleGraphFolder(index));
    const input = wrap.createEl("input", {
      cls: "qt-ref-graph-folder-name",
      attr: { type: "text", placeholder: t("reference-view_0134"), "aria-label": t("reference-view_0215", { index: index + 1 }) },
    });
    input.value = row.folder;
    input.addEventListener("input", () => {
      row.folder = input.value;
      this.persistGraphState();
    });
    const group = folderGroups(this.graphRows).find((entry) => entry.index === index);
    const count = group ? group.count : 0;
    wrap.createSpan({ cls: "qt-ref-graph-folder-count", text: tp("reference-view_folder_count", count) });
    wrap.createEl("button", {
      cls: "qt-ref-graph-remove",
      text: "\u00d7",
      attr: { type: "button", "aria-label": t("reference-view_0135", { name }) },
    }).addEventListener("click", () => this.removeGraphFolder(index));
  }

  addGraphFolder() {
    this.recordGraphChange();
    this.graphRows.push({ folder: t("reference-view_0418"), collapsed: false });
    this.graphRows.push({ text: "", hidden: false, styling: resolveRowStyle(null) });
    this.persistGraphState();
    this.render();
    return this.graphRows.length;
  }

  toggleGraphFolder(index) {
    const row = this.graphRows[index];
    if (!isFolderRow(row)) return false;
    row.collapsed = row.collapsed !== true;
    this.persistGraphState();
    this.render();
    return row.collapsed;
  }

  removeGraphFolder(index) {
    if (!isFolderRow(this.graphRows[index])) return false;
    this.recordGraphChange();
    this.graphRows.splice(index, 1);
    if (!this.graphRows.length) this.graphRows.push({ text: "", hidden: false, styling: resolveRowStyle(null) });
    this.persistGraphState();
    this.render();
    return true;
  }

  renderGraphAccessible(graph) {
    const folders = folderSummary(this.graphRows);
    const tableText = tableSummary(this.graphColumns, this.graphData, this.graphRegression);
    const printText = printSummary(this.graphRows.map((row) => row.text), tableExport(this.graphColumns, this.graphData));
    const imageText = imageSummary(this.graphImageState);
    if (this.graphSummaryEl) this.graphSummaryEl.setText([graphSummary(graph), folders, tableText, printText, imageText].filter(Boolean).join(" "));
    const report = graphTable(graph);
    this.graphTableReport = report;
    if (!this.graphTableEl) return report;
    if (typeof this.graphTableEl.empty === "function") this.graphTableEl.empty();
    else this.graphTableEl.setText("");
    if (!this.graphTableView) return report;
    if (!report.ok) {
      this.graphTableEl.setText(report.message);
      return report;
    }
    const table = this.graphTableEl.createEl("table", { attr: { "aria-label": report.caption } });
    table.createEl("caption", { text: report.caption });
    const head = table.createEl("thead");
    const headRow = head.createEl("tr");
    for (const header of report.headers) headRow.createEl("th", { text: header, attr: { scope: "col" } });
    const body = table.createEl("tbody");
    for (const row of report.rows) {
      const tableRow = body.createEl("tr");
      tableRow.createEl("th", { text: row.number, attr: { scope: "row" } });
      tableRow.createEl("td", { text: row.expression });
      tableRow.createEl("td", { text: row.kind });
      tableRow.createEl("td", { text: row.detail });
    }
    return report;
  }

  toggleGraphTable(checked) {
    this.graphTableView = checked === true;
    const report = this.renderGraphAccessible(this.graphBuilt);
    if (this.graphTableView && !report.ok) new Notice(report.message);
    return report;
  }

  calculateGraphCalculus(operation) {
    this.graphCalculus = this.graphCalculus || { expression: "", a: "", b: "", result: "" };
    const state = this.graphCalculus;
    const fail = (report) => {
      state.result = report.message;
      if (this.graphCalculusEl) this.graphCalculusEl.setText(report.message);
      new Notice(report.message);
      return report;
    };
    const text = String(state.expression || "").trim();
    if (!text) return fail({ ok: false, reason: "function", message: t("reference-view_0419") });
    let fn;
    try {
      const bindings = Object.fromEntries(
        this.graphRows.filter((row) => row.name && row.value !== undefined).map((row) => [row.name, Number(row.value)])
      );
      fn = compileExpression(text, bindings);
    } catch (e) {
      return fail({ ok: false, reason: "expression", message: e && e.message ? e.message : t("reference-view_0420") });
    }
    const first = parseScalar(state.a);
    if (!first.ok) return fail(first);
    let report;
    if (operation === "derivative") {
      report = numericDerivative(fn, first.value);
    } else {
      const second = parseScalar(state.b);
      if (!second.ok) return fail(second);
      if (operation === "integral") report = definiteIntegral(fn, first.value, second.value);
      else if (operation === "sum") report = summation(fn, first.value, second.value);
      else if (operation === "product") report = productOver(fn, first.value, second.value);
      else report = { ok: false, reason: "operation", message: t("reference-view_0421") };
    }
    if (!report.ok) return fail(report);
    const shown = formatReferenceNumber(report.value);
    const low = formatReferenceNumber(first.value);
    const high = formatReferenceNumber(Number(state.b));
    const labels = {
      derivative: t("reference-view_0464", { x: low, value: shown }),
      integral: t("reference-view_0465", { a: low, b: high, value: shown }),
      sum: t("reference-view_0466", { a: low, b: high, value: shown }),
      product: t("reference-view_0467", { a: low, b: high, value: shown }),
    };
    state.result = labels[operation] || shown;
    if (this.graphCalculusEl) this.graphCalculusEl.setText(state.result);
    return report;
  }

  calculateGraphStatistics() {
    this.graphStats = this.graphStats || { values: "", x: "", y: "", result: "" };
    const report = statisticsReport(this.graphStats.values, this.graphStats.x, this.graphStats.y);
    const show = (message) => {
      this.graphStats.result = message;
      if (this.graphStatsEl) this.graphStatsEl.setText(message);
    };
    if (!report.ok) {
      show(report.message);
      return report;
    }
    const format = (value) => (value === null || value === undefined || !Number.isFinite(value) ? "—" : formatReferenceNumber(value));
    const stats = report.stats;
    const parts = [
      t("reference-view_0499", { value: stats.count }),
      t("reference-view_0500", { value: format(stats.mean) }),
      t("reference-view_0501", { value: format(stats.median) }),
      t("reference-view_0502", { value: format(stats.stdev) }),
      t("reference-view_0503", { value: format(stats.q1) }),
      t("reference-view_0504", { value: format(stats.q3) }),
      t("reference-view_0505", { value: format(stats.min) }),
      t("reference-view_0506", { value: format(stats.max) }),
      t("reference-view_0507", { value: format(report.correlation) }),
    ];
    show(parts.join(" · ") + (report.correlationError ? ` (${report.correlationError})` : ""));
    return report;
  }

  insertGraphToken(token) {
    const index = Number.isInteger(this.graphKeypadIndex) && this.graphRowInputs[this.graphKeypadIndex] ? this.graphKeypadIndex : 0;
    const source = this.graphRowInputs[index] || (this.graphRowInputs || [])[0];
    const row = this.graphRows[index];
    if (!source || !row) {
      this.graphExportStatus(t("reference-view_0334"));
      return { ok: false, reason: "empty" };
    }
    const value = typeof source.value === "string" ? source.value : String(row.text || "");
    const rawStart = Number(source.selectionStart);
    const rawEnd = Number(source.selectionEnd);
    const start = Number.isFinite(rawStart) && rawStart >= 0 && rawStart <= value.length ? rawStart : value.length;
    const end = Number.isFinite(rawEnd) && rawEnd >= start && rawEnd <= value.length ? rawEnd : start;
    this.recordGraphChange();
    row.text = value.slice(0, start) + String(token) + value.slice(end);
    source.value = row.text;
    const caret = start + String(token).length;
    if (typeof source.setSelectionRange === "function") {
      try {
        source.setSelectionRange(caret, caret);
      } catch (e) {
        // a read-only selection is harmless; the text still updates
      }
    }
    try {
      const parsed = parseGraphRow(row.text);
      if (parsed.kind === "parameter") {
        row.name = parsed.name;
        row.value = parsed.value;
        if (row.min === undefined) row.min = "-10";
        if (row.max === undefined) row.max = "10";
        if (row.step === undefined) row.step = "0.1";
      }
    } catch (e) {
      // the row reports its own parse error when the graph is drawn
    }
    this.persistGraphState();
    this.drawGraph();
    if (typeof source.focus === "function") source.focus();
    return { ok: true, text: row.text, caret };
  }

  loadGraphExample(id) {
    const example = exampleById(id);
    if (!example) return { ok: false, reason: "unknown" };
    this.recordGraphChange();
    const kept = this.graphRows.filter((row) => isFolderRow(row) || String(row.text || "").trim());
    const added = example.rows.map((text) => ({ text, hidden: false, styling: resolveRowStyle(null) }));
    const replaced = kept.length === 0;
    this.graphRows = (replaced ? [] : kept).concat(added);
    this.persistGraphState();
    this.render();
    this.drawGraph();
    return { ok: true, replaced, rows: added.length, total: this.graphRows.length };
  }

  removeGraphRow(index) {
    if (this.graphAnimationTimer) this.stopGraphAnimation(false);
    this.recordGraphChange();
    this.graphRows.splice(index, 1);
    if (!this.graphRows.length) this.graphRows.push({ text: "", hidden: false });
    this.persistGraphState();
    this.render();
  }

  removeGraphData(index) {
    this.graphData.splice(index, 1);
    this.persistGraphState();
    this.render();
  }

  renameGraphColumn(index, value) {
    const column = this.graphColumns[index];
    if (!column) return { ok: false, reason: "column" };
    const oldName = column.name;
    const next = normalizeColumns(this.graphColumns.map((entry, i) => (i === index ? { name: value, expression: entry.expression } : entry)));
    const newName = next[index].name;
    if (newName === oldName) {
      this.render();
      return { ok: true, name: oldName };
    }
    this.graphColumns = next;
    for (const row of this.graphData) {
      if (Object.prototype.hasOwnProperty.call(row, oldName)) row[newName] = row[oldName];
      delete row[oldName];
    }
    if (this.graphRegression.x === oldName) this.graphRegression.x = newName;
    if (this.graphRegression.y === oldName) this.graphRegression.y = newName;
    this.graphRegression = normalizeRegressionPair(this.graphRegression, this.graphColumns);
    this.persistGraphState();
    this.render();
    return { ok: true, name: newName };
  }

  addGraphColumn() {
    if (this.graphColumns.length >= MAX_COLUMNS) {
      new Notice(t("reference-view_0004", { MAX_COLUMNS }));
      return { ok: false, reason: "maximum" };
    }
    const next = normalizeColumns(this.graphColumns.concat([{ name: `column${this.graphColumns.length + 1}` }]));
    const added = next[this.graphColumns.length];
    this.graphColumns = next;
    for (const row of this.graphData) row[added.name] = "";
    this.persistGraphState();
    this.render();
    return { ok: true, name: added.name };
  }

  removeGraphColumn(index) {
    if (this.graphColumns.length <= 2) {
      new Notice(t("reference-view_0005"));
      return { ok: false, reason: "minimum" };
    }
    const column = this.graphColumns[index];
    if (!column) return { ok: false, reason: "column" };
    this.graphColumns.splice(index, 1);
    for (const row of this.graphData) delete row[column.name];
    this.graphRegression = normalizeRegressionPair(this.graphRegression, this.graphColumns);
    this.persistGraphState();
    this.render();
    return { ok: true, name: column.name };
  }

  beginGraphEdit() {
    if (!this.graphEditBaseline) this.graphEditBaseline = snapshotRows(this.graphRows);
  }

  commitGraphEdit() {
    const baseline = this.graphEditBaseline;
    this.graphEditBaseline = null;
    if (!baseline || sameRows(baseline, this.graphRows)) return { ok: false, reason: "unchanged" };
    const pushed = pushHistory(this.graphHistory, baseline);
    if (pushed.ok) this.graphHistory = pushed.history;
    this.syncGraphHistoryControls();
    return { ok: true };
  }

  recordGraphChange() {
    const pushed = pushHistory(this.graphHistory, snapshotRows(this.graphRows));
    if (pushed.ok) this.graphHistory = pushed.history;
    this.syncGraphHistoryControls();
    return pushed;
  }

  syncGraphHistoryControls() {
    if (this.graphUndoEl) this.graphUndoEl.disabled = !canUndo(this.graphHistory);
    if (this.graphRedoEl) this.graphRedoEl.disabled = !canRedo(this.graphHistory);
  }

  announceGraphHistory(text) {
    if (this.graphTraceEl && typeof this.graphTraceEl.setText === "function") this.graphTraceEl.setText(text);
    else new Notice(text);
  }

  addGraphRow() {
    this.recordGraphChange();
    this.graphRows.push({ text: "", hidden: false, styling: resolveRowStyle(null) });
    this.persistGraphState();
    this.render();
    return this.graphRows.length;
  }

  duplicateGraphRow(index) {
    const result = duplicateRows(this.graphRows, index);
    if (!result.ok) {
      this.announceGraphHistory(result.message);
      new Notice(result.message);
      return result;
    }
    this.recordGraphChange();
    this.graphRows = result.rows;
    this.persistGraphState();
    this.render();
    this.announceGraphHistory(historyMessage("duplicate", this.graphRows, index));
    return { ok: true, index: result.index, total: this.graphRows.length };
  }

  undoGraphChange() {
    this.commitGraphEdit();
    const result = undoHistory(this.graphHistory, snapshotRows(this.graphRows));
    this.graphHistory = result.history;
    if (!result.ok) {
      this.syncGraphHistoryControls();
      this.announceGraphHistory(result.message);
      return result;
    }
    this.graphRows = snapshotRows(result.snapshot);
    this.persistGraphState();
    this.render();
    this.syncGraphHistoryControls();
    this.announceGraphHistory(historyMessage("undo", this.graphRows));
    return { ok: true, rows: this.graphRows.length };
  }

  redoGraphChange() {
    const result = redoHistory(this.graphHistory, snapshotRows(this.graphRows));
    this.graphHistory = result.history;
    if (!result.ok) {
      this.syncGraphHistoryControls();
      this.announceGraphHistory(result.message);
      return result;
    }
    this.graphRows = snapshotRows(result.snapshot);
    this.persistGraphState();
    this.render();
    this.syncGraphHistoryControls();
    this.announceGraphHistory(historyMessage("redo", this.graphRows));
    return { ok: true, rows: this.graphRows.length };
  }

  setGraphPaper(key, value) {
    if (key !== "grid" && key !== "axes") return { ok: false, reason: "key" };
    this.graphPaper = normalizePaper(Object.assign({}, this.graphPaper, { [key]: value === true }));
    this.persistGraphState();
    this.drawGraph();
    this.announceGraphPaper(paperSummary(this.graphPaper));
    return { ok: true, paper: Object.assign({}, this.graphPaper) };
  }

  setGraphPaperStep(value) {
    const parsed = parseGridStep(value);
    if (!parsed.ok) return this.rejectGraphPaperStep(parsed);
    if (parsed.step !== null) {
      const ticks = paperTicks(Object.assign({}, this.graphPaper, { step: parsed.step }), this.graphViewport);
      if (!ticks.ok) return this.rejectGraphPaperStep(ticks);
    }
    this.graphPaper = normalizePaper(Object.assign({}, this.graphPaper, { step: parsed.step }));
    this.persistGraphState();
    this.drawGraph();
    this.announceGraphPaper(paperSummary(this.graphPaper));
    return { ok: true, step: this.graphPaper.step };
  }

  rejectGraphPaperStep(result) {
    this.announceGraphPaper(result.message);
    new Notice(result.message);
    this.resetGraphPaperStepInput();
    return result;
  }

  resetGraphPaperStepInput() {
    if (this.graphPaperStepEl) this.graphPaperStepEl.value = this.graphPaper.step === null ? "" : String(this.graphPaper.step);
  }

  announceGraphPaper(text) {
    if (this.graphTraceEl && typeof this.graphTraceEl.setText === "function") this.graphTraceEl.setText(text);
  }

  setGraphRowText(index, text) {
    const row = this.graphRows[index];
    if (!row) return { ok: false, reason: "row" };
    row.text = String(text === null || text === undefined ? "" : text);
    try {
      const parsed = parseGraphRow(row.text);
      if (parsed.kind === "parameter") {
        row.name = parsed.name;
        row.value = parsed.value;
        if (row.min === undefined) row.min = "-10";
        if (row.max === undefined) row.max = "10";
        if (row.step === undefined) row.step = "0.1";
      } else {
        row.name = undefined;
      }
    } catch (e) {
      // the row shows its own error when the graph is drawn
    }
    this.drawGraph();
    const built = this.graphBuilt && this.graphBuilt.rows[index];
    const notationFailure = built && built.error && isNotationText(row.text) && !/no real values|no region/i.test(built.error);
    if (notationFailure) {
      this.announceGraphRowError(t("reference-view_0491", { index: index + 1, error: built.error }));
      return { ok: false, reason: "notation", message: built.error, persisted: false };
    }
    this.persistGraphState();
    return { ok: true, text: row.text };
  }

  announceGraphRowError(text) {
    if (this.graphTraceEl && typeof this.graphTraceEl.setText === "function") this.graphTraceEl.setText(text);
  }

  renderGraphImageControls(root) {
    const state = this.graphImageState;
    const section = root.createDiv({ cls: "qt-ref-graph-image" });
    section.createDiv({ cls: "qt-ref-graph-data-head", text: t("reference-view_0136") });
    section.createDiv({
      cls: "qt-ref-graph-table-note",
      text: t("reference-view_0137"),
    });
    const pathRow = section.createDiv({ cls: "qt-row qt-ref-graph-image-path" });
    const pathField = pathRow.createEl("label", { cls: "qt-ref-graph-bound" });
    pathField.createSpan({ text: t("reference-view_0138") });
    const pathInput = pathField.createEl("input", {
      cls: "qt-ref-amount",
      attr: { type: "text", "aria-label": t("reference-view_0139"), placeholder: t("reference-view_0140") },
    });
    pathInput.value = state.path;
    pathInput.addEventListener("change", () => this.insertGraphImage(pathInput.value));
    pathRow.createEl("button", { text: t("reference-view_0141"), attr: { type: "button", "aria-label": t("reference-view_0142") } })
      .addEventListener("click", () => this.insertGraphImage(pathInput.value));
    pathRow.createEl("button", { text: t("reference-view_0143"), attr: { type: "button", "aria-label": t("reference-view_0144") } })
      .addEventListener("click", () => this.removeGraphImage());
    const points = section.createDiv({ cls: "qt-ref-graph-image-points" });
    for (const [key, label] of [["pointA", t("reference-view_0422")], ["pointB", t("reference-view_0423")]]) {
      const row = points.createDiv({ cls: "qt-ref-graph-image-point" });
      row.createSpan({ cls: "qt-ref-graph-image-point-name", text: label });
      for (const [field, suffix] of [["imageX", t("reference-view_0424")], ["imageY", t("reference-view_0425")], ["graphX", t("reference-view_0426")], ["graphY", t("reference-view_0427")]]) {
        const fieldWrap = row.createEl("label", { cls: "qt-ref-graph-bound" });
        fieldWrap.createSpan({ text: suffix });
        const input = fieldWrap.createEl("input", {
          cls: "qt-ref-amount",
          attr: { type: "number", step: "any", "aria-label": t("reference-view_0145", { label, suffix }) },
        });
        input.value = String(state[key][field]);
        input.addEventListener("change", () => this.setGraphImagePoint(key, field, input.value));
      }
    }
    const opacityRow = section.createDiv({ cls: "qt-row qt-ref-graph-image-opacity" });
    const opacityField = opacityRow.createEl("label", { cls: "qt-ref-graph-bound" });
    opacityField.createSpan({ text: t("reference-view_0146") });
    const opacity = opacityField.createEl("input", {
      cls: "qt-ref-graph-image-opacity-input",
      attr: { type: "range", min: "0", max: "1", step: "0.05", "aria-label": t("reference-view_0147") },
    });
    opacity.value = String(state.opacity);
    opacity.addEventListener("input", () => this.setGraphImageOpacity(opacity.value));
  }

  announceGraphImage(text) {
    if (this.graphTraceEl && typeof this.graphTraceEl.setText === "function") this.graphTraceEl.setText(text);
    else new Notice(text);
  }

  graphImageSource(path) {
    const adapter = this.app && this.app.vault && this.app.vault.adapter;
    if (adapter && typeof adapter.getResourcePath === "function") {
      try { return adapter.getResourcePath(path); } catch (error) { return path; }
    }
    return path;
  }

  loadGraphImage() {
    const state = this.graphImageState;
    if (!state || !state.path) {
      this.graphImage = null;
      this.graphImagePath = "";
      return { ok: false, reason: "empty" };
    }
    if (this.graphImageLoading) return { ok: true, path: state.path };
    if (this.graphImage && this.graphImagePath === state.path) return { ok: true, path: state.path };
    const ImageCtor = typeof Image !== "undefined" ? Image : null;
    if (!ImageCtor) {
      this.announceGraphImage(t("reference-view_0428"));
      return { ok: false, reason: "image" };
    }
    const image = new ImageCtor();
    this.graphImageLoading = true;
    image.onload = () => {
      this.graphImage = image;
      this.graphImagePath = state.path;
      this.graphImageLoading = false;
      this.announceGraphImage(t("reference-view_0429", { path: state.path }));
      this.drawGraph();
    };
    image.onerror = () => {
      this.graphImage = null;
      this.graphImagePath = "";
      this.graphImageLoading = false;
      this.announceGraphImage(t("reference-view_0430", { path: state.path }));
    };
    try {
      image.src = this.graphImageSource(state.path);
    } catch (error) {
      this.graphImageLoading = false;
      this.announceGraphImage(t("reference-view_0430", { path: state.path }));
      return { ok: false, reason: "image" };
    }
    return { ok: true, path: state.path };
  }

  insertGraphImage(path) {
    const next = normalizeImageState(Object.assign({}, this.graphImageState, { path: String(path === null || path === undefined ? "" : path).trim() }));
    if (!next.path) {
      this.announceGraphImage(t("reference-view_0431"));
      new Notice(t("reference-view_0006"));
      return { ok: false, reason: "path" };
    }
    this.graphImageState = next;
    this.graphImage = null;
    this.graphImagePath = "";
    this.persistGraphState();
    this.render();
    this.loadGraphImage();
    this.announceGraphImage(t("reference-view_0433", { path: next.path }));
    return { ok: true, path: next.path };
  }

  removeGraphImage() {
    this.graphImageState = normalizeImageState(null);
    this.graphImage = null;
    this.graphImagePath = "";
    this.persistGraphState();
    this.render();
    this.announceGraphImage(t("reference-view_0432"));
    return { ok: true };
  }

  setGraphImagePoint(key, field, value) {
    const current = this.graphImageState[key];
    const next = normalizeImageState(Object.assign({}, this.graphImageState, {
      [key]: Object.assign({}, current, { [field]: value }),
    }));
    this.graphImageState = next;
    this.persistGraphState();
    const placement = imagePlacement(next);
    if (!placement.ok) {
      this.announceGraphImage(placement.message);
      return { ok: false, reason: "calibration", message: placement.message };
    }
    this.drawGraph();
    this.announceGraphImage(imageSummary(next));
    return { ok: true, placement };
  }

  setGraphImageOpacity(value) {
    this.graphImageState = normalizeImageState(Object.assign({}, this.graphImageState, { opacity: value }));
    this.persistGraphState();
    this.drawGraph();
    this.announceGraphImage(t("reference-view_0492", { opacity: this.graphImageState.opacity }));
    return { ok: true, opacity: this.graphImageState.opacity };
  }

  paintGraphImage(ctx, graph, width, height) {
    if (!this.graphImage) return;
    const rect = imageRectPixels(this.graphImageState, graph, width, height);
    if (!rect.ok) return;
    if (typeof ctx.save === "function") ctx.save();
    ctx.globalAlpha = this.graphImageState.opacity;
    if (typeof ctx.drawImage === "function") ctx.drawImage(this.graphImage, rect.left, rect.top, rect.width, rect.height);
    ctx.globalAlpha = 1;
    if (typeof ctx.restore === "function") ctx.restore();
  }

  drawGraph() {
    const canvas = this.graphCanvas;
    if (!canvas) return;
    const rawWidth = Number(canvas.clientWidth);
    const width = Number.isFinite(rawWidth) && rawWidth > 0 ? Math.round(rawWidth) : 640;
    const height = 320;
    this.graphWidth = width;
    this.graphHeight = height;
    const ratio = exportScale(typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext ? canvas.getContext("2d") : null;
    if (!ctx) return;
    if (typeof ctx.setTransform === "function") ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (this.graphComplex) {
      this.drawComplexGraph(ctx, width, height, ratio);
      return;
    }
    let graph;
    try {
      const visibility = rowVisibility(this.graphRows);
      const pair = regressionPair(this.graphColumns, this.graphData, this.graphRegression.x, this.graphRegression.y);
      graph = buildGraph({
        rows: this.graphRows.map((row, index) => (row.hidden || !visibility[index] ? "" : { text: row.text, guess: row.guess, styling: row.styling })),
        data: pair.ok ? pair.points : [],
        parameters: Object.fromEntries(
          this.graphRows.filter((row) => row.name && row.value !== undefined).map((row) => [row.name, row.value])
        ),
        xMin: this.graphViewport.xMin,
        xMax: this.graphViewport.xMax,
        yMin: this.graphViewport.yMin,
        yMax: this.graphViewport.yMax,
        samples: Math.max(3, Math.round(width * 1.5)),
        resolution: { x: Math.round(width / 3), y: Math.round(height / 3) },
        regionResolution: { x: Math.round(width / 7), y: Math.round(height / 10) },
      });
    } catch (e) {
      if (this.graphErrorEl) this.graphErrorEl.setText(e.message);
      return;
    }
    if (this.graphErrorEl) this.graphErrorEl.setText(graph.dataError || "");
    this.graphBuilt = graph;
    for (const row of graph.rows) {
      const statusEl = this.graphRowErrorEls[row.index];
      if (statusEl) statusEl.setText(row.error || (row.kind === "definition" ? t("reference-view_0434") : ""));
      const fitEl = this.graphFitEls[row.index];
      if (fitEl) {
        if (row.parameters && row.parameters.length) {
          const parts = row.parameters.map((param) => `${param.name} = ${formatGraphFit(param.value)}`);
          parts.push(row.r2 === null ? "R² —" : `R² = ${formatGraphFit(row.r2)}`);
          fitEl.setText(parts.join(" · "));
          const source = this.graphRows[row.index];
          if (source) source.guess = Object.fromEntries(row.parameters.map((param) => [param.name, param.value]));
        } else {
          fitEl.setText("");
        }
      }
      const slider = this.graphSliderEls[row.index];
      if (slider && row.kind === "parameter") {
        slider.range.value = String(row.value);
        slider.readout.setText(`${row.name} = ${formatGraphFit(row.value)}`);
        const parameterRow = this.graphRows[row.index];
        if (parameterRow) parameterRow.value = row.value;
      }
    }
    this.paintGraphScene(ctx, graph, width, height);
    this.renderGraphAccessible(graph);
  }

  /** Complex mode paints the first visible expression as a domain-coloring raster. */
  drawComplexGraph(ctx, width, height, ratio) {
    const activeIndex = this.graphRows.findIndex((row) => !isFolderRow(row) && !row.hidden && String(row.text || "").trim());
    const active = activeIndex >= 0 ? this.graphRows[activeIndex] : null;
    const graph = {
      xMin: this.graphViewport.xMin,
      xMax: this.graphViewport.xMax,
      yMin: this.graphViewport.yMin,
      yMax: this.graphViewport.yMax,
      data: [],
      complex: true,
      complexImage: null,
      rows: [],
    };
    if (!active) {
      graph.rows.push({ index: 0, text: "", kind: "complex", error: t("reference-view_0468"), detail: t("reference-view_0469") });
    } else {
      try {
        const image = renderDomain(active.text, {
          xMin: graph.xMin,
          xMax: graph.xMax,
          yMin: graph.yMin,
          yMax: graph.yMax,
          width: Math.round(width * ratio),
          height: Math.round(height * ratio),
        });
        graph.complexImage = image;
        graph.rows.push({ index: activeIndex, text: active.text, kind: "complex", error: "", detail: image.summary });
        if (this.graphRowErrorEls[activeIndex]) this.graphRowErrorEls[activeIndex].setText(t("reference-view_0007"));
      } catch (e) {
        const message = e && e.message ? e.message : t("reference-view_0435");
        graph.rows.push({ index: activeIndex, text: active.text, kind: "complex", error: message, detail: message });
        if (this.graphRowErrorEls[activeIndex]) this.graphRowErrorEls[activeIndex].setText(message);
      }
    }
    this.graphComplexImage = graph.complexImage;
    this.graphBuilt = graph;
    if (this.graphErrorEl) this.graphErrorEl.setText("");
    this.paintGraphScene(ctx, graph, width, height);
    this.renderGraphAccessible(graph);
  }

  paintGraphComplex(ctx, graph) {
    const image = graph && graph.complexImage;
    if (!image) return;
    let data = null;
    if (typeof ctx.createImageData === "function") {
      data = ctx.createImageData(image.width, image.height);
      if (data && data.data && typeof data.data.set === "function") data.data.set(image.pixels);
    } else if (typeof ImageData !== "undefined") {
      try { data = new ImageData(image.pixels, image.width, image.height); } catch (e) { data = null; }
    }
    if (data && typeof ctx.putImageData === "function") ctx.putImageData(data, 0, 0);
  }

  /** Paints one built graph into any 2D context; the screen canvas and PNG export share it. */
  paintGraphScene(ctx, graph, width, height) {
    const px = (x) => ((x - graph.xMin) / (graph.xMax - graph.xMin)) * width;
    const py = (y) => height - ((y - graph.yMin) / (graph.yMax - graph.yMin)) * height;
    this.paintGraphImage(ctx, graph, width, height);
    if (graph.complexImage) this.paintGraphComplex(ctx, graph);
    this.paintGraphGrid(ctx, graph, width, height, px, py);
    if (this.graphPolarGrid) this.paintPolarGrid(ctx, graph, width, height);
    for (const row of graph.rows) {
      if (row.region) this.paintGraphRegion(ctx, row.region, GRAPH_COLORS[row.index % GRAPH_COLORS.length], px, py);
    }
    for (const row of graph.rows) {
      const color = GRAPH_COLORS[row.index % GRAPH_COLORS.length];
      if (row.markers && row.markers.length) this.paintGraphMarkers(ctx, row, graph, width, height, color);
      if (row.polygon && row.polygon.length) this.paintGraphPolygon(ctx, row, color, px, py);
      if (row.points && row.points.length) this.paintGraphPoints(ctx, row, width, height, px, py, color);
      if (row.segments && row.segments.length) this.paintGraphSegments(ctx, row, px, py, color);
    }
    if (graph.data.length && graph.rows.some((row) => row.kind === "regression")) {
      this.paintGraphData(ctx, graph.data, px, py);
    }
    if (this.graphInterest) this.paintGraphInterest(ctx, graph, width, height, px, py);
    this.paintGraphTrace(ctx, graph, width, height, px, py);
  }

  graphExportStatus(text) {
    if (this.graphTraceEl && typeof this.graphTraceEl.setText === "function") this.graphTraceEl.setText(text);
    else new Notice(text);
  }

  async saveGraphFile(name, data, binary) {
    const vault = this.app && this.app.vault;
    if (!vault) return { ok: false, reason: "vault" };
    const folder = "Exports";
    try {
      if (typeof vault.createFolder === "function" && typeof vault.getAbstractFileByPath === "function") {
        const existing = await vault.getAbstractFileByPath(folder);
        if (!existing) await vault.createFolder(folder);
      }
      const path = `${folder}/${name}`;
      const write = binary && typeof vault.createBinary === "function"
        ? (payload) => vault.createBinary(path, payload)
        : typeof vault.create === "function" ? (payload) => vault.create(path, payload) : null;
      if (!write) {
        this.graphExportStatus(t("reference-view_0335"));
        return { ok: false, reason: "vault" };
      }
      await write(data);
      this.graphExportStatus(t("reference-view_0336", { path }));
      return { ok: true, path };
    } catch (e) {
      this.graphExportStatus(t("reference-view_0337", { name, detail: (e && e.message) || t("plugin_0543") }));
      return { ok: false, reason: "save" };
    }
  }

  async exportGraphCsv() {
    const table = tableExport(this.graphColumns, this.graphData);
    const csv = tableCsv(table.rows, table.headers);
    if (!csv) {
      this.graphExportStatus(t("reference-view_0338"));
      return { ok: false, reason: "empty" };
    }
    return this.saveGraphFile(exportFileName("graph-data", new Date(), "csv"), `${csv}\n`, false);
  }

  graphPrintStatus(text) {
    if (this.graphPrintStatusEl && typeof this.graphPrintStatusEl.setText === "function") this.graphPrintStatusEl.setText(text);
    else this.graphExportStatus(text);
  }

  async buildGraphPrintDocument() {
    if (!this.graphBuilt) this.drawGraph();
    const graph = this.graphBuilt;
    if (!graph || !hasDrawableContent(graph)) {
      this.graphPrintStatus(t("reference-view_0344"));
      return { ok: false, reason: "empty", message: t("reference-view_0436") };
    }
    const doc = this.graphExportDocument();
    if (!doc || typeof doc.createElement !== "function") {
      this.graphPrintStatus(t("reference-view_0345"));
      return { ok: false, reason: "canvas", message: t("reference-view_0437") };
    }
    const ratio = exportScale(typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1);
    const width = this.graphWidth || 640;
    const height = this.graphHeight || 320;
    let canvas = null;
    let ctx = null;
    try {
      canvas = doc.createElement("canvas");
      if (canvas) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx = canvas.getContext ? canvas.getContext("2d") : null;
      }
    } catch (e) {
      canvas = null;
    }
    if (!canvas || !ctx) {
      this.graphPrintStatus(t("reference-view_0345"));
      return { ok: false, reason: "canvas", message: t("reference-view_0437") };
    }
    if (typeof ctx.scale === "function") ctx.scale(ratio, ratio);
    this.paintGraphScene(ctx, graph, width, height);
    let imageDataUrl = "";
    try {
      imageDataUrl = typeof canvas.toDataURL === "function" ? canvas.toDataURL("image/png") : "";
    } catch (e) {
      imageDataUrl = "";
    }
    if (!imageDataUrl) {
      this.graphPrintStatus(t("reference-view_0346"));
      return { ok: false, reason: "canvas", message: t("reference-view_0438") };
    }
    const table = tableExport(this.graphColumns, this.graphData);
    const built = printDocument({
      title: t("reference-view_0439"),
      imageDataUrl,
      expressions: this.graphRows.map((row) => (isFolderRow(row) ? "" : row.text)),
      window: this.graphViewport,
      table,
      regression: this.graphRegression,
    });
    if (!built.ok) {
      this.graphPrintStatus(built.message);
      return built;
    }
    this.graphPrintStatus(printSummary(this.graphRows.map((row) => row.text), table));
    return built;
  }

  async saveGraphPrintSheet(built) {
    const saved = await this.saveGraphFile(exportFileName("graph-print", new Date(), "html"), built.html, false);
    if (saved.ok) this.graphPrintStatus(t("reference-view_0347", { path: saved.path }));
    return saved;
  }

  async saveGraphPrint() {
    const built = await this.buildGraphPrintDocument();
    if (!built.ok) {
      new Notice(built.message);
      return built;
    }
    return this.saveGraphPrintSheet(built);
  }

  async printGraph() {
    const built = await this.buildGraphPrintDocument();
    if (!built.ok) {
      new Notice(built.message);
      return built;
    }
    const targetWindow = typeof window !== "undefined" ? window : null;
    if (targetWindow && typeof targetWindow.open === "function") {
      try {
        const opened = targetWindow.open("", "_blank");
        if (opened && opened.document && typeof opened.document.write === "function") {
          opened.document.write(built.html);
          opened.document.close();
          if (typeof opened.focus === "function") opened.focus();
          if (typeof opened.print === "function") opened.print();
          this.graphPrintStatus(t("reference-view_0348"));
          return { ok: true, method: "print" };
        }
      } catch (e) {
        // A blocked popup falls through to the saved sheet below.
      }
    }
    const saved = await this.saveGraphPrintSheet(built);
    if (!saved.ok) return saved;
    return { ok: true, method: "file", path: saved.path };
  }

  graphExportDocument() {
    if (typeof document !== "undefined" && document && typeof document.createElement === "function") return document;
    if (typeof activeDocument !== "undefined" && activeDocument && typeof activeDocument.createElement === "function") return activeDocument;
    return null;
  }

  async exportGraphImage() {
    const graph = this.graphBuilt;
    if (!graph || !hasDrawableContent(graph)) {
      this.graphExportStatus(t("reference-view_0339"));
      return { ok: false, reason: "empty" };
    }
    const doc = this.graphExportDocument();
    if (!doc) {
      this.graphExportStatus(t("reference-view_0340"));
      return { ok: false, reason: "canvas" };
    }
    const ratio = exportScale(typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1);
    const width = this.graphWidth || 640;
    const height = this.graphHeight || 320;
    let canvas = null;
    let ctx = null;
    try {
      canvas = doc.createElement("canvas");
      if (canvas) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx = canvas.getContext ? canvas.getContext("2d") : null;
      }
    } catch (e) {
      canvas = null;
    }
    if (!canvas || !ctx) {
      this.graphExportStatus(t("reference-view_0340"));
      return { ok: false, reason: "canvas" };
    }
    if (typeof ctx.scale === "function") ctx.scale(ratio, ratio);
    this.paintGraphScene(ctx, graph, width, height);
    let bytes;
    try {
      bytes = await canvasPngBytes(canvas);
    } catch (e) {
      this.graphExportStatus((e && e.message) || t("reference-view_0341"));
      return { ok: false, reason: "encode" };
    }
    return this.saveGraphFile(exportFileName("graph", new Date(), "png"), bytes, true);
  }

  copyTextToClipboard(text, success) {
    const nav = typeof navigator !== "undefined" ? navigator : null;
    if (!nav || !nav.clipboard || typeof nav.clipboard.writeText !== "function") {
      this.graphExportStatus(t("reference-view_0342"));
      return Promise.resolve({ ok: false, reason: "clipboard" });
    }
    try {
      return Promise.resolve(nav.clipboard.writeText(text)).then(
        () => {
          this.graphExportStatus(success);
          return { ok: true };
        },
        () => {
          this.graphExportStatus(t("reference-view_0343"));
          return { ok: false, reason: "clipboard" };
        }
      );
    } catch (e) {
      this.graphExportStatus(t("reference-view_0343"));
      return Promise.resolve({ ok: false, reason: "clipboard" });
    }
  }

  copyGraphExpression(index) {
    const row = this.graphRows[index];
    const text = row && typeof row.text === "string" ? row.text : "";
    if (!text.trim()) {
      this.graphExportStatus(t("reference-view_0352"));
      return Promise.resolve({ ok: false, reason: "empty" });
    }
    return this.copyTextToClipboard(text, t("reference-view_0349", { index: index + 1 }));
  }

  copyGraphExpressions() {
    const text = expressionsText(this.graphRows);
    if (!text) {
      this.graphExportStatus(t("reference-view_0353"));
      return Promise.resolve({ ok: false, reason: "empty" });
    }
    return this.copyTextToClipboard(text, tp("reference-view_0350", text.split("\n").length));
  }

  syncGraphViewInputs() {
    for (const key of ["xMin", "xMax", "yMin", "yMax"]) {
      const input = this.graphViewInputs[key];
      if (input) input.value = formatGraphTick(this.graphViewport[key]);
    }
  }

  zoomGraph(factor, focus) {
    if (this.graphLocked) {
      if (this.graphTraceEl) this.graphTraceEl.setText(t("reference-view_0008"));
      return;
    }
    this.graphViewport = zoomView(this.graphViewport, factor, focus);
    this.syncGraphViewInputs();
    this.persistGraphView();
    this.drawGraph();
  }

  resetGraphView() {
    if (this.graphLocked) {
      if (this.graphTraceEl) this.graphTraceEl.setText(t("reference-view_0009"));
      return;
    }
    this.graphViewport = fitView(this.graphBuilt);
    this.syncGraphViewInputs();
    this.persistGraphView();
    this.drawGraph();
  }

  graphRowState() {
    return this.graphRows.map((row) => (isFolderRow(row)
      ? { folder: normalizeFolderName(row.folder) || t("reference-view_0373"), collapsed: row.collapsed === true }
      : {
        text: String(row.text || ""),
        hidden: row.hidden === true,
        styling: resolveRowStyle(row.styling),
      }));
  }

  persistGraphState() {
    const settings = this.plugin.settings;
    if (!settings) return;
    if (!settings.reference) settings.reference = {};
    settings.reference.graph = {
      view: Object.assign({}, this.graphViewport),
      locked: this.graphLocked,
      display: Object.assign({}, this.graphDisplay),
      complex: this.graphComplex,
      paper: Object.assign({}, this.graphPaper),
      rows: this.graphRowState(),
      image: this.graphImageState,
      table: {
        columns: this.graphColumns.map((column) => ({ name: column.name, expression: column.expression })),
        rows: this.graphData.map((row) => {
          const cells = {};
          for (const column of this.graphColumns) cells[column.name] = String(row[column.name] === undefined ? "" : row[column.name]);
          return cells;
        }),
      },
      regression: Object.assign({}, this.graphRegression),
    };
    if (typeof this.plugin.save === "function") {
      try {
        this.plugin.save();
      } catch (e) {
        // The graph stays in memory; Obsidian reports a failed settings write itself.
      }
    }
  }

  persistGraphView() {
    this.persistGraphState();
  }

  persistGraphDisplay() {
    this.persistGraphState();
  }

  onGraphKeydown(event) {
    const key = event && event.key;
    if (!key) return;
    const zoomKeys = { "+": 0.8, "=": 0.8, "-": 1.25, "_": 1.25 };
    if (Object.prototype.hasOwnProperty.call(zoomKeys, key)) {
      if (event.preventDefault) event.preventDefault();
      this.zoomGraph(zoomKeys[key]);
      return;
    }
    const steps = {
      ArrowLeft: [-0.1, 0],
      ArrowRight: [0.1, 0],
      ArrowUp: [0, 0.1],
      ArrowDown: [0, -0.1],
    };
    const step = steps[key];
    if (!step) return;
    if (event.preventDefault) event.preventDefault();
    if (this.graphLocked) return;
    this.graphViewport = panView(this.graphViewport, step[0], step[1]);
    this.syncGraphViewInputs();
    this.persistGraphView();
    this.drawGraph();
  }

  paintGraphData(ctx, points, px, py) {
    ctx.fillStyle = "#8b8b8b";
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(px(point.x), py(point.y), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  paintGraphGrid(ctx, graph, width, height, px, py) {
    const display = this.graphDisplay;
    const paper = this.graphPaper || normalizePaper(null);
    const top = display.axisLabels ? 16 : 0;
    const bottom = display.axisLabels ? height - 16 : height;
    const custom = paperTicks(paper, graph);
    const customStep = custom.ok && custom.step !== null ? custom.step : null;
    const xAxis = customStep === null
      ? axisTicks(graph.xMin, graph.xMax, Math.max(4, Math.round(width / 90)), {
        axis: "x",
        piTicks: display.piTicks === true,
        angleMode: display.angle,
      })
      : { step: customStep, ticks: custom.vertical, minors: custom.minorVertical };
    const yAxis = customStep === null
      ? axisTicks(graph.yMin, graph.yMax, Math.max(3, Math.round(height / 70)), { axis: "y" })
      : { step: customStep, ticks: custom.horizontal, minors: custom.minorHorizontal };
    const axisY = Math.min(Math.max(px(0), 0), width);
    const axisX = Math.min(Math.max(py(0), top), bottom - 14);
    if (paper.grid) {
      if (display.minorGrid) {
        ctx.strokeStyle = "rgba(127, 127, 127, 0.09)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const x of xAxis.minors) {
          ctx.moveTo(px(x), top);
          ctx.lineTo(px(x), bottom);
        }
        for (const y of yAxis.minors) {
          ctx.moveTo(0, py(y));
          ctx.lineTo(width, py(y));
        }
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(127, 127, 127, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const x of xAxis.ticks) {
        ctx.moveTo(px(x), top);
        ctx.lineTo(px(x), bottom);
      }
      for (const y of yAxis.ticks) {
        ctx.moveTo(0, py(y));
        ctx.lineTo(width, py(y));
      }
      ctx.stroke();
    }
    if (paper.axes) {
      ctx.strokeStyle = "rgba(127, 127, 127, 0.55)";
      ctx.beginPath();
      if (graph.yMin <= 0 && graph.yMax >= 0) {
        ctx.moveTo(0, py(0));
        ctx.lineTo(width, py(0));
      }
      if (graph.xMin <= 0 && graph.xMax >= 0) {
        ctx.moveTo(px(0), top);
        ctx.lineTo(px(0), bottom);
      }
      ctx.stroke();
      ctx.fillStyle = "rgba(127, 127, 127, 0.85)";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const x of xAxis.ticks) {
        if (Math.abs(x) < xAxis.step / 1000) continue;
        ctx.fillText(formatAxisTick(x, { axis: "x", piTicks: display.piTicks, angleMode: display.angle }), px(x), axisX + 3);
      }
      ctx.textAlign = "right";
      for (const y of yAxis.ticks) {
        if (Math.abs(y) < yAxis.step / 1000) continue;
        ctx.fillText(formatAxisTick(y, { axis: "y" }), Math.max(axisY - 4, 16), Math.max(py(y) - 7, top));
      }
      if (display.axisLabels) {
        ctx.fillStyle = "rgba(127, 127, 127, 0.85)";
        ctx.font = "11px sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText("x", width - 4, height - 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText("y", 4, 2);
      }
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  paintGraphMarkers(ctx, row, graph, width, height, color) {
    const style = resolveRowStyle(row.styling);
    const layout = markerLayout(row.markers, graph, width, height);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1, style.width);
    for (const marker of layout) {
      ctx.beginPath();
      ctx.arc(marker.x, marker.y, style.pointSize, 0, Math.PI * 2);
      if (row.style === "open") ctx.stroke();
      else ctx.fill();
      if (!marker.label) continue;
      ctx.font = "12px sans-serif";
      ctx.textAlign = marker.align;
      ctx.textBaseline = "bottom";
      ctx.fillText(marker.label, marker.labelX, marker.labelY);
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  paintGraphInterest(ctx, graph, width, height, px, py) {
    const entries = Array.isArray(graph.interest) ? graph.interest : [];
    if (!entries.length) return;
    ctx.font = "10px sans-serif";
    ctx.textBaseline = "bottom";
    for (const point of entries) {
      const x = px(point.x);
      const y = py(point.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const color = GRAPH_COLORS[(point.rowIndex || 0) % GRAPH_COLORS.length];
      ctx.strokeStyle = color;
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!point.label) continue;
      ctx.fillStyle = color;
      ctx.textAlign = x > width - 74 ? "right" : "left";
      ctx.fillText(point.label, x + (x > width - 74 ? -7 : 7), Math.max(y - 6, 11));
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  paintGraphTrace(ctx, graph, width, height, px, py) {
    const pointer = this.graphTrace;
    if (!pointer) return;
    const traces = traceAt(graph, pointer.x);
    if (!traces.length) return;
    let best = traces[0];
    for (const trace of traces) if (Math.abs(trace.y - pointer.y) < Math.abs(best.y - pointer.y)) best = trace;
    const x = px(best.x);
    const y = py(best.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    ctx.strokeStyle = "rgba(127, 127, 127, 0.55)";
    ctx.lineWidth = 1;
    if (ctx.setLineDash) ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.fillStyle = GRAPH_COLORS[(best.rowIndex || 0) % GRAPH_COLORS.length];
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  paintGraphPolygon(ctx, row, color, px, py) {
    const polygon = row.polygon;
    if (!polygon || polygon.length < 3) return;
    const style = resolveRowStyle(row.styling);
    ctx.fillStyle = color;
    ctx.globalAlpha = style.fillOpacity;
    ctx.beginPath();
    ctx.moveTo(px(polygon[0].x), py(polygon[0].y));
    for (let i = 1; i < polygon.length; i++) ctx.lineTo(px(polygon[i].x), py(polygon[i].y));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  paintGraphPoints(ctx, row, width, height, px, py, color) {
    const style = resolveRowStyle(row.styling);
    const points = row.points;
    ctx.strokeStyle = color;
    ctx.lineWidth = style.width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (style.dashed && ctx.setLineDash) ctx.setLineDash(DASH_PATTERN);
    ctx.beginPath();
    let drawing = false;
    let lastX = null;
    let lastY = null;
    for (const point of points) {
      if (point.y === null) {
        drawing = false;
        lastX = null;
        lastY = null;
        continue;
      }
      const x = px(point.x);
      const y = py(point.y);
      if (!drawing || (lastX !== null && Math.abs(x - lastX) > width * 0.8) || (lastY !== null && Math.abs(y - lastY) > height * 0.8)) {
        ctx.moveTo(x, y);
        drawing = true;
      } else {
        ctx.lineTo(x, y);
      }
      lastX = x;
      lastY = y;
    }
    ctx.stroke();
    if (style.dashed && ctx.setLineDash) ctx.setLineDash([]);
  }

  paintPolarGrid(ctx, graph, width, height) {
    const unitX = width / (graph.xMax - graph.xMin);
    const unitY = height / (graph.yMax - graph.yMin);
    const cx = ((0 - graph.xMin) / (graph.xMax - graph.xMin)) * width;
    const cy = height - ((0 - graph.yMin) / (graph.yMax - graph.yMin)) * height;
    const maxRadius = Math.max(Math.abs(graph.xMin), Math.abs(graph.xMax), Math.abs(graph.yMin), Math.abs(graph.yMax));
    if (!(maxRadius > 0)) return;
    const step = niceStep(maxRadius, 5);
    ctx.strokeStyle = "rgba(127, 127, 127, 0.22)";
    ctx.lineWidth = 1;
    for (let radius = step; radius <= maxRadius + step * 1e-6; radius += step) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * unitX, radius * unitY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    for (let degrees = 0; degrees < 180; degrees += 30) {
      const angle = (degrees * Math.PI) / 180;
      const dx = maxRadius * unitX * Math.cos(angle);
      const dy = maxRadius * unitY * Math.sin(angle);
      ctx.moveTo(cx - dx, cy + dy);
      ctx.lineTo(cx + dx, cy - dy);
    }
    ctx.stroke();
  }

  paintGraphRegion(ctx, region, color, px, py) {
    const cellWidth = Math.abs(px(region.x0 + region.dx) - px(region.x0)) + 0.5;
    const cellHeight = Math.abs(py(region.y0 + region.dy) - py(region.y0)) + 0.5;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.16;
    for (let j = 0; j < region.rows; j++) {
      for (let i = 0; i < region.cols; i++) {
        if (!region.cells[j * region.cols + i]) continue;
        ctx.fillRect(px(region.x0 + region.dx * i), py(region.y0 + region.dy * (j + 1)), cellWidth, cellHeight);
      }
    }
    ctx.globalAlpha = 1;
  }

  paintGraphSegments(ctx, row, px, py, color) {
    const style = resolveRowStyle(row.styling);
    const dashed = style.dashed || row.strict === true;
    ctx.strokeStyle = color;
    ctx.lineWidth = style.width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (dashed && ctx.setLineDash) ctx.setLineDash(DASH_PATTERN);
    ctx.beginPath();
    for (const segment of row.segments) {
      ctx.moveTo(px(segment.x1), py(segment.y1));
      ctx.lineTo(px(segment.x2), py(segment.y2));
    }
    ctx.stroke();
    if (dashed && ctx.setLineDash) ctx.setLineDash([]);
  }

  renderPeriodic(root) {
    const search = root.createEl("input", {
      cls: "qt-ref-search",
      attr: { type: "search", placeholder: t("reference-view_0148"), "aria-label": t("reference-view_0149") },
    });
    search.value = this.elementQuery;
    this.elementStatusEl = root.createDiv({ cls: "qt-hint", attr: { role: "status", "aria-live": "polite" } });
    search.addEventListener("input", () => {
      this.elementQuery = search.value;
      this.renderElementGrid();
    });
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0150"),
    });
    const periodicWrap = root.createDiv({
      cls: "qt-ref-periodic-wrap",
      attr: { role: "region", "aria-label": t("reference-view_0151") },
    });
    this.periodicGridEl = periodicWrap.createDiv({ cls: "qt-ref-periodic", attr: { role: "grid", "aria-label": t("reference-view_0152") } });
    this.periodicDetailEl = root.createDiv({ cls: "qt-ref-element-detail" });
    this.renderElementGrid();
    this.renderElementDetail();
  }

  renderElementGrid() {
    const grid = this.periodicGridEl;
    if (!grid) return;
    grid.empty();
    const matches = searchElements(this.elementQuery);
    if (this.elementStatusEl) {
      this.elementStatusEl.setText(
        matches.length ? tp("reference-view_element_match", matches.length) : t("reference-view_element_nomatch")
      );
    }
    for (const element of matches) {
      const cell = grid.createEl("button", {
        cls: `qt-ref-element is-${element.category}${this.selectedElement && this.selectedElement.z === element.z ? " is-selected" : ""}`,
        attr: { "aria-label": t("reference-view_element_cell", { name: element.label(), z: String(element.z) }), role: "gridcell" },
      });
      if (element.block === "f") {
        const index = element.z <= 71 ? element.z - 57 : element.z - 89;
        cell.style.gridColumn = String(3 + index);
        cell.style.gridRow = element.z <= 71 ? "9" : "10";
      } else {
        cell.style.gridColumn = String(element.group);
        cell.style.gridRow = String(element.period);
      }
      cell.createSpan({ cls: "qt-ref-element-number", text: String(element.z) });
      cell.createSpan({ cls: "qt-ref-element-symbol", text: element.symbol });
      cell.addEventListener("click", () => {
        this.selectedElement = element;
        this.render();
      });
    }
    if (!matches.length) grid.createDiv({ cls: "qt-hint", text: t("reference-view_0153") });
  }

  renderElementDetail() {
    const detail = this.periodicDetailEl;
    if (!detail) return;
    detail.empty();
    const element = this.selectedElement;
    if (!element) {
      detail.createDiv({ cls: "qt-ref-note", text: t("reference-view_0154") });
      return;
    }
    detail.createEl("h3", { text: t("reference-view_element_title", { symbol: element.symbol, name: element.label() }) });
    const mass = element.mass ? t("reference-view_element_mass", { mass: element.mass }) : t("reference-view_element_nomass");
    detail.createDiv({ cls: "qt-ref-note", text: t("reference-view_element_detail", { z: String(element.z), mass, category: categoryLabel(element.category) }) });
    const placement =
      element.block === "f"
        ? t("reference-view_element_fblock", { period: String(element.period), category: categoryLabel(element.category) })
        : t("reference-view_element_placement", { period: String(element.period), group: String(element.group), block: element.block });
    detail.createDiv({ cls: "qt-ref-note", text: placement });
  }

  renderStructures(root) {
    root.createEl("h3", { text: t("reference-view_0155") });
    root.createDiv({
      cls: "qt-hint",
      text: t("reference-view_0156"),
    });
    const input = root.createEl("input", {
      cls: "qt-ref-search",
      attr: { type: "text", placeholder: t("reference-view_0157"), "aria-label": t("reference-view_0158") },
    });
    input.value = this.smilesInput;
    const preview = root.createDiv({ cls: "qt-ref-smiles", attr: { role: "img", "aria-label": t("reference-view_0159") } });
    const error = root.createDiv({ cls: "qt-smiles-error", attr: { role: "alert" } });
    const draw = () => {
      this.smilesInput = input.value.trim();
      preview.empty();
      error.setText("");
      if (!this.smilesInput) return;
      const result = renderSmilesSvg(this.smilesInput);
      if (!result.ok) {
        error.setText(result.error);
        preview.setAttr("aria-label", t("reference-view_0210"));
        return;
      }
      preview.setAttr("aria-label", t("reference-view_0333", { input: this.smilesInput }));
      preview.innerHTML = safeSvg(result.svg);
    };
    input.addEventListener("input", draw);
    const examples = root.createDiv({ cls: "qt-row qt-small-row qt-ref-subjects" });
    for (const example of ["c1ccccc1", "CCO", "CC(=O)O", "C1CCCCC1", "[NH4+].[Cl-]"]) {
      examples.createEl("button", { text: example, cls: "qt-ref-subject" }).addEventListener("click", () => {
        input.value = example;
        draw();
      });
    }
    draw();
    root.createEl("p", {
      cls: "qt-ref-note",
      text: t("reference-view_0160"),
    });
  }

  renderFormulas(root) {
    const search = root.createEl("input", {
      cls: "qt-ref-search",
      attr: { type: "search", placeholder: t("reference-view_0161"), "aria-label": t("reference-view_0162") },
    });
    search.value = this.query;
    this.formulaCountEl = root.createDiv({ cls: "qt-hint", attr: { role: "status", "aria-live": "polite" } });
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderFormulaList();
    });

    const subjects = root.createDiv({ cls: "qt-row qt-small-row qt-ref-subjects" });
    for (const subject of REFERENCE_SUBJECTS) {
      const button = subjects.createEl("button", { text: subject.label(), cls: "qt-ref-subject", attr: { "aria-pressed": this.subject === subject.id ? "true" : "false" } });
      if (this.subject === subject.id) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        this.subject = subject.id;
        this.render();
      });
    }

    if (this.subject === "chemistry") {
      root.createDiv({
        cls: "qt-ref-note",
        text: t("reference-view_0163"),
      });
    }

    this.formulaListEl = root.createDiv({ cls: "qt-ref-formula-list" });
    this.renderFormulaList();
  }

  renderFormulaList() {
    const list = this.formulaListEl;
    if (!list) return;
    list.empty();
    const formulas = searchFormulas(this.query, this.subject);
    if (this.formulaCountEl) {
      this.formulaCountEl.setText(
        formulas.length ? tp("reference-view_formula_match", formulas.length) : t("reference-view_formula_nomatch")
      );
    }
    if (!formulas.length) return;
    for (const formula of formulas) {
      const card = list.createDiv({ cls: "qt-ref-formula" });
      const head = card.createDiv({ cls: "qt-ref-formula-head" });
      head.createEl("strong", { text: formula.label() });
      head.createSpan({ cls: "qt-ref-badge", text: subjectLabel(formula.subject) });
      card.createEl("code", { cls: "qt-ref-equation", text: typeof formula.formulaLabel === "function" ? formula.formulaLabel() : formula.formula });
      if (formula.note) card.createDiv({ cls: "qt-ref-note", text: formula.noteLabel() });
    }
  }

  renderUnits(root) {
    const categories = root.createDiv({ cls: "qt-row qt-small-row qt-ref-subjects" });
    for (const category of UNIT_CATEGORIES) {
      const button = categories.createEl("button", { text: category.label(), cls: "qt-ref-subject", attr: { "aria-pressed": this.unitCategoryId === category.id ? "true" : "false" } });
      if (this.unitCategoryId === category.id) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        this.unitCategoryId = category.id;
        const defaults = defaultUnits(category.id);
        this.fromUnit = defaults[0];
        this.toUnit = defaults[1];
        this.render();
      });
    }

    const category = unitCategory(this.unitCategoryId);
    if (!category) return;
    const card = root.createDiv({ cls: "qt-ref-converter" });
    card.createEl("label", { text: t("reference-view_0164"), attr: { for: "qt-ref-convert-amount", id: "qt-ref-convert-amount-label" } });
    const amount = card.createEl("input", {
      cls: "qt-ref-amount",
      attr: { id: "qt-ref-convert-amount", type: "number", step: "any", inputmode: "decimal", name: "convert-amount", autocomplete: "off", "aria-labelledby": "qt-ref-convert-amount-label" },
    });
    amount.value = this.amount;
    amount.addEventListener("input", () => {
      this.amount = amount.value;
      this.updateUnitResult();
    });

    const from = this.makeUnitSelect(card, category, this.fromUnit, t("reference-view_unit_from"));
    const arrow = card.createSpan({ cls: "qt-ref-arrow", text: t("reference-view_0165") });
    arrow.setAttr("aria-hidden", "true");
    const to = this.makeUnitSelect(card, category, this.toUnit, t("reference-view_unit_to"));
    from.addEventListener("change", () => {
      this.fromUnit = from.value;
      this.updateUnitResult();
    });
    to.addEventListener("change", () => {
      this.toUnit = to.value;
      this.updateUnitResult();
    });

    this.unitResultEl = card.createDiv({ cls: "qt-ref-result", attr: { "aria-live": "polite" } });
    this.updateUnitResult();
    card.createDiv({ cls: "qt-ref-note", text: t("reference-view_0166") });
  }

  makeUnitSelect(parent, category, selected, label) {
    const select = parent.createEl("select", {
      cls: "qt-ref-unit",
      attr: { "aria-label": label },
    });
          for (const unit of category.units) {
        select.createEl("option", { text: unit.label(), value: unit.id });
      }
    select.value = selected;
    return select;
  }

  updateUnitResult() {
    if (!this.unitResultEl) return;
    const out = convertUnit(this.amount, this.unitCategoryId, this.fromUnit, this.toUnit);
    if (out === null) {
      this.unitResultEl.setText(t("reference-view_0010"));
      return;
    }
    const category = unitCategory(this.unitCategoryId);
    const toUnit = category ? category.units.find((u) => u.id === this.toUnit) : null;
          const suffix = toUnit ? toUnit.label().replace(/^.*\(([^)]+)\)$/, "$1") : this.toUnit;
    this.unitResultEl.setText(`${formatReferenceNumber(this.amount)} → ${formatReferenceNumber(out)} ${suffix}`);
  }

  renderConstants(root) {
    const search = root.createEl("input", {
      cls: "qt-ref-search",
      attr: { type: "search", placeholder: t("reference-view_0167"), "aria-label": t("reference-view_0168") },
    });
    search.value = this.constantQuery;
    this.constantCountEl = root.createDiv({ cls: "qt-hint", attr: { role: "status", "aria-live": "polite" } });
    search.addEventListener("input", () => {
      this.constantQuery = search.value;
      this.renderConstantList();
    });
    this.constantListEl = root.createDiv({ cls: "qt-ref-constant-list" });
    this.renderConstantList();
  }

  renderConstantList() {
    const list = this.constantListEl;
    if (!list) return;
    list.empty();
    const constants = searchConstants(this.constantQuery);
    if (this.constantCountEl) {
      this.constantCountEl.setText(
        constants.length ? tp("reference-view_constant_match", constants.length) : t("reference-view_constant_nomatch")
      );
    }
    if (!constants.length) return;
    for (const constant of constants) {
      const row = list.createDiv({ cls: "qt-ref-constant" });
      row.createEl("strong", { cls: "qt-ref-symbol", text: constant.symbol });
      const body = row.createDiv({ cls: "qt-ref-constant-body" });
      body.createDiv({ cls: "qt-ref-constant-name", text: constant.label() });
      body.createEl("code", { cls: "qt-ref-constant-value", text: constant.value + " " + (typeof constant.unitLabel === "function" ? constant.unitLabel() : constant.unit) });
    }
  }

  async saveApExam(profile, result, button) {
    if (this.apSaving) return;
    if (!this.plugin.saveApExamResult) {
      new Notice(t("reference-view_0011"));
      return;
    }
    this.apSaving = true;
    if (button) button.disabled = true;
    try {
      const saved = await this.plugin.saveApExamResult(profile, result, this.apCutoffs);
      new Notice(t("reference-view_ap_saved_notice", { path: saved.path }));
      await this.loadApHistory(saved.entry);
    } catch (err) {
      new Notice(err && err.message ? err.message : t("reference-view_0440"));
    } finally {
      this.apSaving = false;
      if (button) button.disabled = false;
    }
  }

  async loadApHistory(extra) {
    if (!this.apHistoryEl) return;
    let entries = [];
    try {
      entries = (this.plugin.getApExamHistory && this.plugin.getApExamHistory()) || [];
    } catch (e) {
      entries = [];
    }
    if (extra) {
      const index = entries.findIndex((entry) => entry.path === extra.path);
      if (index >= 0) entries[index] = extra;
      else entries = [extra, ...entries];
    }
    this.renderApHistory(entries);
  }

  renderApHistory(entries) {
    const el = this.apHistoryEl;
    if (!el) return;
    el.empty();
    const trend = apExamTrend(entries);
    if (!trend.count) {
      el.createDiv({ cls: "qt-hint", text: t("reference-view_0169") });
      return;
    }
    const summary = el.createDiv({ cls: "qt-ap-history-summary" });
    summary.createSpan({ text: t("reference-view_ap_trend", { count: trend.count, avg: trend.average }) });
    const writtenLabel = trend.writtenLabel || "FRQ";
    if (trend.frqAverage !== null) {
      const frqSign = trend.frqDelta > 0 ? "+" : "";
      const frqChange = trend.frqDelta === null ? "" : t("reference-view_ap_frq_change", { sign: frqSign, delta: trend.frqDelta, w: writtenLabel.toLowerCase() });
      summary.createSpan({ cls: "qt-ap-history-frq", text: t("reference-view_ap_frq_avg", { label: writtenLabel, avg: trend.frqAverage, change: frqChange }) });
    }
    if (trend.count > 1) {
      const sign = trend.delta > 0 ? "+" : "";
      summary.createSpan({ cls: `qt-ap-trend qt-ap-trend-${trend.direction}`, text: t("reference-view_ap_points_vs", { sign, delta: trend.delta }) });
    }
    if (trend.written.length > 1) {
      const details = trend.written.map((section) => {
        const sign = section.delta > 0 ? "+" : "";
        const change = section.delta === null ? "" : t("reference-view_ap_section_delta", { sign, delta: section.delta });
        return t("reference-view_ap_section_avg", { label: apText(section.label), avg: section.average, change });
      }).join(" · ");
      el.createDiv({ cls: "qt-ap-written-sections", text: details });
    }
    for (const entry of entries.slice(0, 8)) {
      const row = el.createDiv({ cls: "qt-ap-history-row" });
      const text = row.createDiv({ cls: "qt-ap-history-text" });
      text.createEl("strong", { text: t("reference-view_ap_taken", { date: entry.takenOn || t("reference-view_ap_undated"), course: entry.course }) });
      const frq = entry.frqPercent === null || entry.frqPercent === undefined ? "" : t("reference-view_ap_entry_frq", { label: trend.writtenLabel || "FRQ", earned: entry.frqEarned, max: entry.frqMax, percent: entry.frqPercent });
      const sections = entry.writtenSections && entry.writtenSections.length > 1
        ? t("reference-view_ap_entry_sections", { list: entry.writtenSections.map((section) => t("reference-view_ap_entry_section", { label: apText(section.label), earned: section.earned, max: section.max })).join(" · ") })
        : "";
      text.createDiv({ cls: "qt-hint", text: t("reference-view_ap_composite", { composite: entry.composite, estimated: entry.estimated, range: entry.low !== entry.high ? t("reference-view_ap_range", { low: entry.low, high: entry.high }) : "", frq, sections }) });
      row.createEl("button", { text: t("reference-view_0170"), cls: "qt-link" }).addEventListener("click", () => {
        if (this.app && this.app.workspace && this.app.workspace.openLinkText) this.app.workspace.openLinkText(entry.path, "", false);
      });
    }
  }

  async saveApResource(course, resource, button) {
    if (this.apResourceSaving) return;
    if (!this.plugin.saveApResourceNote) {
      new Notice(t("reference-view_0012"));
      return;
    }
    this.apResourceSaving = true;
    if (button) button.disabled = true;
    try {
      const saved = await this.plugin.saveApResourceNote(course, resource, this.apResourceUnit);
      new Notice(saved.created ? t("reference-view_0442", { path: saved.path }) : t("reference-view_0443", { path: saved.path }));
      await this.loadApResourceNotes(saved.entry);
    } catch (err) {
      new Notice(err && err.message ? err.message : t("reference-view_0441"));
    } finally {
      this.apResourceSaving = false;
      if (button) button.disabled = false;
    }
  }

  async loadApResourceNotes(extra) {
    if (!this.apResourceNotesEl) return;
    let entries = [];
    try {
      entries = (this.plugin.getApResourceNotes && this.plugin.getApResourceNotes()) || [];
    } catch (e) {
      entries = [];
    }
    if (extra) {
      const index = entries.findIndex((entry) => entry.path === extra.path);
      if (index >= 0) entries[index] = extra;
      else entries = [extra, ...entries];
    }
    this.renderApResourceNotes(entries);
  }

  renderApResourceNotes(entries) {
    const el = this.apResourceNotesEl;
    if (!el) return;
    el.empty();
    if (!entries.length) {
      el.createDiv({ cls: "qt-hint", text: t("reference-view_0171") });
      return;
    }
    const stale = entries.filter((entry) => entry.stale).length;
    const summary = el.createDiv({ cls: "qt-ap-saved-summary" });
    summary.createSpan({ text: t("reference-view_ap_saved", { count: entries.length, extra: stale ? t("reference-view_ap_saved_stale", { stale }) : "" }) });
    for (const entry of entries.slice(0, 12)) {
      const row = el.createDiv({ cls: "qt-ap-saved-row" });
      const text = row.createDiv({ cls: "qt-ap-saved-text" });
      const title = entry.path.split("/").pop().replace(/\.md$/i, "");
      text.createEl("strong", { text: title });
      text.createDiv({ cls: "qt-hint", text: t("reference-view_ap_checked", { course: entry.course, unit: entry.unit ? t("reference-view_ap_unit", { unit: entry.unit }) : "", checked: entry.checkedOn ? entry.checkedOn : t("reference-view_ap_unknown") }) });
      if (entry.stale) text.createSpan({ cls: "qt-ap-stale", text: t("reference-view_ap_stale", { extra: entry.ageDays === null ? "" : ` · ${tp("reference-view_ap_age", entry.ageDays)}` }) });
      if (entry.examUid) text.createDiv({ cls: "qt-hint", text: t("reference-view_ap_attached", { exam: entry.examTitle || entry.examDate || t("reference-view_ap_an_exam") }) });
      if (entry.studySlotDate) {
        text.createDiv({ cls: "qt-hint", text: t("reference-view_ap_studyblock", { date: entry.studySlotDate, start: entry.studySlotStart ? ` ${entry.studySlotStart}` : "", subject: entry.studySlotSubject ? t("reference-view_ap_subject", { subject: entry.studySlotSubject }) : "" }) });
      }
      const actions = row.createDiv({ cls: "qt-row qt-ap-saved-actions" });
      actions.createEl("button", { text: t("reference-view_0173"), cls: "qt-link" }).addEventListener("click", () => this.markApResourceChecked(entry));
      if (entry.examUid) {
        actions.createEl("button", { text: t("reference-view_0174"), cls: "qt-link" }).addEventListener("click", () => this.detachApResource(entry, "exam"));
      }
      if (entry.studySlotDate) {
        actions.createEl("button", { text: t("reference-view_0175"), cls: "qt-link" }).addEventListener("click", () => this.detachApResource(entry, "study"));
      }
      actions.createEl("button", { text: t("reference-view_0176"), cls: "qt-link" }).addEventListener("click", () => {
        if (this.app && this.app.workspace && this.app.workspace.openLinkText) this.app.workspace.openLinkText(entry.path, "", false);
      });
    }
  }

  async detachApResource(entry, kind) {
    const detach = kind === "exam" ? this.plugin.detachApResourceFromExam : this.plugin.detachApResourceFromStudySlot;
    if (!detach) return;
    try {
      const updated = await detach.call(this.plugin, entry.path);
      if (!updated) {
        new Notice(t("reference-view_0013"));
        return;
      }
      new Notice(kind === "exam" ? t("reference-view_ap_detached_exam", { path: updated.path }) : t("reference-view_ap_detached_block", { path: updated.path }));
      await this.loadApResourceNotes(updated);
    } catch (err) {
      new Notice(err && err.message ? err.message : t("reference-view_0444"));
    }
  }

  async markApResourceChecked(entry) {
    if (!this.plugin.markApResourceChecked) return;
    try {
      const updated = await this.plugin.markApResourceChecked(entry.path);
      if (!updated) {
        new Notice(t("reference-view_0014"));
        return;
      }
      new Notice(t("reference-view_ap_checked_notice", { path: updated.path }));
      await this.loadApResourceNotes(updated);
    } catch (err) {
      new Notice(err && err.message ? err.message : t("reference-view_0445"));
    }
  }

  /* ---- one-screen reference sheets */

  renderSheets(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0177"),
    });
    const sub = root.createDiv({ cls: "qt-row qt-small-row qt-ref-subjects" });
    for (const [id, label] of [
      ["unit-circle", t("reference-view_0446")],
      ["identities", t("reference-view_0447")],
      ["codons", t("reference-view_0448")],
      ["punnett", t("reference-view_0449")],
    ]) {
      const button = sub.createEl("button", { text: label, cls: "qt-ref-subject" });
      if (this.sheet === id) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        this.sheet = id;
        this.render();
      });
    }
    if (this.sheet === "identities") this.renderTrigIdentities(root);
    else if (this.sheet === "codons") this.renderCodonTable(root);
    else if (this.sheet === "punnett") this.renderPunnett(root);
    else this.renderUnitCircle(root);
  }

  renderUnitCircle(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0178"),
    });
    const wrap = root.createDiv({ cls: "qt-ref-table-wrap" });
    const table = wrap.createEl("table", { cls: "qt-ref-table" });
    const head = table.createEl("thead").createEl("tr");
    for (const label of [t("reference-view_0450"), t("reference-view_0451"), "sin θ", "cos θ", "tan θ"]) head.createEl("th", { text: label });
    const body = table.createEl("tbody");
    for (const row of UNIT_CIRCLE) {
      const tr = body.createEl("tr");
      for (const value of [String(row.degrees), row.radians, row.sin, row.cos, row.tan]) tr.createEl("td", { text: value });
    }
  }

  renderTrigIdentities(root) {
    for (const group of TRIG_IDENTITIES) {
      root.createEl("h4", { text: group.group });
      const list = root.createDiv({ cls: "qt-ref-identity-list" });
      for (const item of group.items) {
        const row = list.createDiv({ cls: "qt-ref-identity" });
        row.createEl("strong", { text: item.name });
        row.createEl("code", { cls: "qt-ref-equation", text: typeof item.formulaLabel === "function" ? item.formulaLabel() : item.formula });
      }
    }
  }

  renderCodonTable(root) {
    const search = root.createEl("input", {
      cls: "qt-ref-search",
      attr: { type: "search", placeholder: t("reference-view_0179"), "aria-label": t("reference-view_0180") },
    });
    search.value = this.codonQuery;
    search.addEventListener("input", () => {
      this.codonQuery = search.value;
      this.renderCodonList();
    });
    root.createDiv({ cls: "qt-ref-note", text: t("reference-view_0181") });
    this.codonListEl = root.createDiv({ cls: "qt-ref-table-wrap" });
    this.renderCodonList();
  }

  renderCodonList() {
    const wrap = this.codonListEl;
    if (!wrap) return;
    wrap.empty();
    const rows = searchCodons(this.codonQuery);
    if (!rows.length) {
      wrap.createDiv({ cls: "qt-hint", text: t("reference-view_0182") });
      return;
    }
    const table = wrap.createEl("table", { cls: "qt-ref-table" });
    const head = table.createEl("thead").createEl("tr");
    for (const label of [t("reference-view_0452"), t("reference-view_0453"), t("reference-view_0454")]) head.createEl("th", { text: label });
    const body = table.createEl("tbody");
    for (const row of rows) {
      const tr = body.createEl("tr");
      tr.createEl("td", { text: row.codon });
      tr.createEl("td", { text: row.code === "*" ? t("reference-view_0455") : row.code });
      tr.createEl("td", { text: row.aminoAcid });
    }
  }

  renderPunnett(root) {
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0183"),
    });
    const controls = root.createDiv({ cls: "qt-row qt-ref-punnett-controls" });
    const makeSelect = (label, value, onChange) => {
      const field = controls.createEl("label", { cls: "qt-ref-punnett-field" });
      field.createSpan({ text: label });
      const select = field.createEl("select", { cls: "qt-ref-unit", attr: { "aria-label": label } });
      for (const genotype of PUNNETT_GENOTYPES) select.createEl("option", { text: genotype, value: genotype });
      select.value = value;
      select.addEventListener("change", () => onChange(select.value));
    };
    makeSelect(t("reference-view_0493"), this.punnettA, (value) => {
      this.punnettA = normalizeGenotype(value);
      this.render();
    });
    makeSelect(t("reference-view_0494"), this.punnettB, (value) => {
      this.punnettB = normalizeGenotype(value);
      this.render();
    });

    const result = punnettSquare(this.punnettA, this.punnettB);
    const wrap = root.createDiv({ cls: "qt-ref-table-wrap" });
    const table = wrap.createEl("table", { cls: "qt-ref-table qt-ref-punnett" });
    const head = table.createEl("thead").createEl("tr");
          // Symbolic cross (no words): concatenation keeps it out of the catalogue.
      head.createEl("th", { text: result.parentA + " x " + result.parentB });
    for (const allele of [result.parentB[0], result.parentB[1]]) head.createEl("th", { text: allele });
    const body = table.createEl("tbody");
    for (let i = 0; i < 2; i++) {
      const tr = body.createEl("tr");
      tr.createEl("th", { text: result.parentA[i] });
      for (let j = 0; j < 2; j++) tr.createEl("td", { text: result.cells[i * 2 + j] });
    }
    root.createDiv({
      cls: "qt-ref-result",
      text: t("reference-view_punnett_genotypes", { aa: result.counts.AA, ab: result.counts.Aa, bb: result.counts.aa, ratio: result.ratio }),
    });
    root.createDiv({
      cls: "qt-hint",
      text: t("reference-view_punnett_summary", { dominant: result.dominant, total: result.total, recessive: result.recessive }),
    });
  }

  renderApResources(root) {
    const pack = resourcesForCourse(this.apResourceCourse);
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0184"),
    });

    const controls = root.createDiv({ cls: "qt-row qt-ap-controls" });
    controls.createEl("label", { cls: "qt-ap-label", text: t("reference-view_0185") });
    const select = controls.createEl("select", { cls: "dropdown", attr: { "aria-label": t("reference-view_0186") } });
    for (const course of AP_RESOURCE_COURSES) select.createEl("option", { text: course.name, value: course.id });
    select.value = pack.course.id;
    select.addEventListener("change", () => {
      this.apResourceCourse = select.value;
      this.render();
    });
    const source = controls.createEl("button", { text: t("reference-view_0187"), cls: "qt-link" });
    source.addEventListener("click", () => openExternal(pack.resources[0].url));
    const unitWrap = controls.createDiv({ cls: "qt-ap-unit" });
    unitWrap.createEl("label", { cls: "qt-ap-label", text: t("reference-view_0188") });
    const unit = unitWrap.createEl("input", { type: "text", attr: { placeholder: t("reference-view_0189"), "aria-label": t("reference-view_0190") } });
    unit.value = this.apResourceUnit;
    unit.addEventListener("input", () => (this.apResourceUnit = unit.value));

    const list = root.createDiv({ cls: "qt-ap-resource-list" });
    const actionLabels = {
      course: t("reference-view_0456"),
      exam: t("reference-view_0457"),
      practice: t("reference-view_0458"),
      students: t("reference-view_0459"),
      account: t("reference-view_0460"),
      calendar: t("reference-view_0461"),
    };
    for (const resource of pack.resources) {
      const card = list.createDiv({ cls: "qt-ap-resource" });
      const head = card.createDiv({ cls: "qt-ap-resource-head" });
      head.createEl("strong", { text: resource.title });
      head.createSpan({ cls: "qt-ap-resource-type", text: resourceTypeLabel(resource.type) });
      card.createDiv({ cls: "qt-ap-resource-desc", text: resource.description });
      const actions = card.createDiv({ cls: "qt-row qt-ap-resource-actions" });
      const save = actions.createEl("button", { text: t("reference-view_0191"), cls: "qt-link" });
      save.addEventListener("click", () => this.saveApResource(pack.course, resource, save));
      actions.createEl("button", { text: actionLabels[resource.type] || t("reference-view_0462"), cls: "qt-link" }).addEventListener("click", () =>
        openExternal(resource.url),
      );
    }

    const policy = root.createDiv({ cls: "qt-ap-policy" });
    for (const line of apResourcePolicy()) policy.createDiv({ cls: "qt-hint", text: line });
    policy.createDiv({ cls: "qt-hint", text: t("reference-view_policy_checked", { date: pack.checkedOn }) });

    const saved = root.createDiv({ cls: "qt-ap-saved" });
    saved.createEl("h4", { text: t("reference-view_0192") });
    saved.createDiv({ cls: "qt-hint", text: t("reference-view_0193") });
    this.apResourceNotesEl = saved.createDiv({ cls: "qt-ap-saved-list" });
    this.loadApResourceNotes();
  }

  renderApScore(root) {
    const profile = profileById(this.apCourse);
    root.createDiv({
      cls: "qt-ref-note",
      text: t("reference-view_0194"),
    });

    const controls = root.createDiv({ cls: "qt-row qt-ap-controls" });
    controls.createEl("label", { cls: "qt-ap-label", text: t("reference-view_0195") });
    const select = controls.createEl("select", { cls: "dropdown", attr: { "aria-label": t("reference-view_0196") } });
    for (const item of AP_PROFILES) select.createEl("option", { text: item.name, value: item.id });
    select.value = profile.id;
    select.addEventListener("change", () => {
      this.apCourse = select.value;
      this.apScores = {};
      this.render();
    });
    const source = controls.createEl("button", { text: t("reference-view_0197"), cls: "qt-link" });
    source.addEventListener("click", () => openExternal(profile.source));

    const sections = root.createDiv({ cls: "qt-ap-sections" });
    for (const section of profile.sections) {
      const card = sections.createDiv({ cls: "qt-ap-section" });
      const head = card.createDiv({ cls: "qt-ap-section-head" });
      head.createEl("strong", { text: section.label });
      head.createSpan({ cls: "qt-ap-weight", text: t("reference-view_ap_weight", { pct: Math.round(Number(section.weight) * 100) }) });
      const parts = section.parts && section.parts.length ? section.parts : [{ id: "score", label: t("reference-view_ap_correct", { max: section.max }), max: section.max }];
      for (const part of parts) {
        const row = card.createDiv({ cls: "qt-ap-input-row" });
        row.createEl("label", { text: apText(part.label) });
        const input = row.createEl("input", { type: "number", attr: { min: "0", max: String(part.max), step: "0.5", "aria-label": t("reference-view_ap_input", { section: apText(section.label), part: apText(part.label) }) } });
        const saved = this.apScores[section.id] && this.apScores[section.id][part.id];
        input.value = saved === undefined ? "" : String(saved);
        input.addEventListener("input", () => {
          if (!this.apScores[section.id]) this.apScores[section.id] = {};
          this.apScores[section.id][part.id] = input.value;
          this.renderApResult();
        });
        // Symbolic maximum (no words): concatenation keeps it out of the catalogue.
        row.createSpan({ cls: "qt-ap-max", text: "/ " + part.max });
      }
    }

    const cutCard = root.createDiv({ cls: "qt-ap-section qt-ap-cutoffs" });
    cutCard.createEl("strong", { text: t("reference-view_0198") });
    cutCard.createDiv({ cls: "qt-hint", text: t("reference-view_0199") });
    const cutRow = cutCard.createDiv({ cls: "qt-ap-cutoff-row" });
    for (const score of [5, 4, 3, 2]) {
      const wrap = cutRow.createDiv({ cls: "qt-ap-cutoff" });
      wrap.createSpan({ text: String(score) });
      const input = wrap.createEl("input", { type: "number", attr: { min: "0", max: "100", step: "1", "aria-label": t("reference-view_0200", { score }) } });
      input.value = String(this.apCutoffs[score]);
      input.addEventListener("input", () => {
        this.apCutoffs[score] = input.value;
        this.renderApResult();
      });
    }

    const reverse = root.createDiv({ cls: "qt-row qt-ap-controls" });
    reverse.createEl("label", { cls: "qt-ap-label", text: t("reference-view_0201") });
    const target = reverse.createEl("select", { cls: "dropdown", attr: { "aria-label": t("reference-view_0202") } });
    for (const score of [5, 4, 3, 2]) target.createEl("option", { text: String(score), value: String(score) });
    target.value = this.apTarget;
    target.addEventListener("change", () => {
      this.apTarget = target.value;
      this.renderApResult();
    });
    reverse.createEl("button", { text: t("reference-view_0203"), cls: "qt-link" }).addEventListener("click", () => {
      this.apCutoffs = { ...DEFAULT_CUTOFFS };
      this.render();
    });

    this.apResultEl = root.createDiv({ cls: "qt-ap-result" });
    this.renderApResult();

    const history = root.createDiv({ cls: "qt-ap-history" });
    history.createEl("h4", { text: t("reference-view_0204") });
    history.createDiv({ cls: "qt-hint", text: t("reference-view_0205") });
    this.apHistoryEl = history.createDiv({ cls: "qt-ap-history-list" });
    this.loadApHistory();
  }

  renderApResult() {
    const el = this.apResultEl;
    if (!el) return;
    el.empty();
    const profile = profileById(this.apCourse);
    const result = calculateApScore(profile, this.apScores, this.apCutoffs);
    const card = el.createDiv({ cls: "qt-ap-result-card" });
    if (!result || !result.complete) {
      card.createEl("h3", { text: t("reference-view_0206") });
      card.createDiv({ cls: "qt-hint", text: t("reference-view_0207") });
    } else {
      card.createEl("h3", { text: t("reference-view_ap_estimated", { score: result.estimated }) });
      card.createDiv({ cls: "qt-ap-big", text: t("reference-view_ap_weighted", { composite: result.composite }) });
      const range = result.range && result.range[0] !== result.range[1] ? `${result.range[0]}–${result.range[1]}` : String(result.estimated);
      card.createDiv({ cls: "qt-hint", text: t("reference-view_0208", { range }) });
      const save = card.createEl("button", { text: t("reference-view_0209"), cls: "mod-cta qt-ap-save" });
      save.disabled = this.apSaving;
      save.addEventListener("click", () => this.saveApExam(profile, result, save));
    }

    const breakdown = el.createDiv({ cls: "qt-ap-breakdown" });
    for (const section of result.sections) {
      const row = breakdown.createDiv({ cls: "qt-ap-breakdown-row" });
      row.createSpan({ text: section.label });
      row.createSpan({
        cls: "qt-ap-breakdown-value",
        text: section.complete ? `${formatReferenceNumber(section.earned)} / ${section.max} · ${Math.round(section.percent)}%` : t("reference-view_0495", { max: section.max }),
      });
    }

    const reverse = requiredForTarget(profile, this.apScores, this.apTarget, this.apCutoffs);
    if (!reverse) return;
    const plan = el.createDiv({ cls: "qt-ap-section qt-ap-reverse" });
          plan.createEl("strong", { text: t("reference-view_ap_target", { target: reverse.target, cutoff: reverse.cutoff }) });
    for (const item of reverse.requirements) {
      let text;
      if (item.possible === null) text = `${item.label}: ${item.reason}`;
      else if (item.alreadyEnough) text = t("reference-view_0496", { label: item.label });
      else if (!item.possible) text = t("reference-view_0497", { label: item.label });
      else text = t("reference-view_0498", { label: item.label, percent: item.neededPercent, points: item.neededPoints, max: item.max });
      plan.createDiv({ cls: "qt-ap-requirement", text });
    }
  }
}

Object.assign(ReferenceView.prototype, geometryPanel, graph3dPanel, vectorPanel);

module.exports = {
  ReferenceView,
};
