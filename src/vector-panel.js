"use strict";
/*
 * Markup, events and canvas adapter for the Reference Vector field tab.
 * The field math, arrows and streamlines stay in vector-field.js.
 */
const { Notice } = require("obsidian");
const vectorField = require("./vector-field");
const { t, tp } = require("./strings");

function formatFieldNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  const rounded = Number(number.toPrecision(6));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function persistVectorFieldState() {
  const settings = this.plugin.settings;
  if (!settings) return;
  if (!settings.reference) settings.reference = {};
  settings.reference.vectorField = Object.assign({
    p: this.vectorFieldP,
    q: this.vectorFieldQ,
  }, this.vectorFieldSettings);
  if (typeof this.plugin.save === "function") {
    try { this.plugin.save(); } catch (e) { /* Obsidian reports a failed settings write itself. */ }
  }
}

function failVectorField(error) {
  const message = error && error.message ? error.message : t("vector-panel_0017");
  if (this.vectorFieldErrorEl) this.vectorFieldErrorEl.setText(message);
  if (this.vectorFieldStatusEl) this.vectorFieldStatusEl.setText(message);
  new Notice(message);
  return { ok: false, message };
}

function announceVectorField(text) {
  if (this.vectorFieldStatusEl) this.vectorFieldStatusEl.setText(text);
  else new Notice(text);
}

function applyVectorField(pText, qText, settings) {
  const p = String(pText === undefined || pText === null ? "" : pText).trim();
  const q = String(qText === undefined || qText === null ? "" : qText).trim();
  const next = vectorField.normalizeSettings(Object.assign({}, this.vectorFieldSettings, settings || {}));
  try {
    const field = vectorField.compileField(p, q);
    vectorField.sampleField(field, next);
  } catch (e) {
    return failVectorField.call(this, e);
  }
  this.vectorFieldP = p;
  this.vectorFieldQ = q;
  this.vectorFieldSettings = next;
  persistVectorFieldState.call(this);
  this.render();
  return { ok: true, p, q, settings: Object.assign({}, next) };
}

function setVectorFieldOption(key, value) {
  const allowed = new Set(["xMin", "xMax", "yMin", "yMax", "density", "scale", "normalize", "streamlines", "streamlineLength", "color"]);
  if (!allowed.has(key)) return { ok: false, message: t("vector-panel_0018", { key }) };
  const candidate = Object.assign({}, this.vectorFieldSettings, { [key]: value });
  const next = vectorField.normalizeSettings(candidate);
  if (["xMin", "xMax", "yMin", "yMax"].includes(key) && !(next.xMax > next.xMin && next.yMax > next.yMin)) {
    this.render();
    return failVectorField.call(this, new Error(t("vector-panel_0019")));
  }
  this.vectorFieldSettings = next;
  persistVectorFieldState.call(this);
  this.drawVectorField();
  return { ok: true, settings: Object.assign({}, next) };
}

function drawVectorField() {
  const canvas = this.vectorFieldCanvas;
  if (!canvas) return null;
  const width = Math.max(320, Math.min(720, Math.round(Number(canvas.clientWidth) || 640)));
  const height = 320;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext ? canvas.getContext("2d") : null;
  if (!ctx) return failVectorField.call(this, new Error(t("vector-panel_0020")));
  let field;
  try {
    field = vectorField.compileField(this.vectorFieldP, this.vectorFieldQ);
  } catch (e) {
    this.vectorFieldBuilt = null;
    return failVectorField.call(this, e);
  }
  const built = vectorField.paintVectorField(ctx, field, this.vectorFieldSettings, width, height);
  this.vectorFieldBuilt = Object.assign({ field, width, height }, built || {});
  if (this.vectorFieldErrorEl) this.vectorFieldErrorEl.setText("");
  announceVectorField.call(this, (built && built.summary) || t("vector-panel_0021"));
  return this.vectorFieldBuilt;
}

function renderVectorField(root) {
  root.createDiv({
    cls: "qt-ref-note",
    text: t("vector-panel_0001"),
  });
  const form = root.createDiv({ cls: "qt-ref-geometry-form" });
  form.createDiv({ cls: "qt-ref-graph-data-head", text: t("vector-panel_0002") });
  const fields = form.createDiv({ cls: "qt-row qt-ref-geometry-fields" });
  const textField = (label, aria, value) => {
    const wrap = fields.createEl("label", { cls: "qt-ref-graph-bound" });
    wrap.createSpan({ text: label });
    const input = wrap.createEl("input", { cls: "qt-ref-amount", attr: { type: "text", "aria-label": aria } });
    input.value = value;
    return input;
  };
  const pInput = textField("P(x, y)", t("vector-panel_0022"), this.vectorFieldP);
  const qInput = textField("Q(x, y)", t("vector-panel_0023"), this.vectorFieldQ);
  const color = fields.createEl("label", { cls: "qt-ref-graph-bound" });
  color.createSpan({ text: t("vector-panel_0003") });
  const colorInput = color.createEl("input", { cls: "qt-ref-amount", attr: { type: "color", "aria-label": t("vector-panel_0004") } });
  colorInput.value = this.vectorFieldSettings.color;
  const bounds = form.createDiv({ cls: "qt-row qt-ref-geometry-fields qt-ref-3d-fields" });
  const numberField = (label, aria, value, key) => {
    const wrap = bounds.createEl("label", { cls: "qt-ref-graph-bound" });
    wrap.createSpan({ text: label });
    const input = wrap.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", step: "any", "aria-label": aria } });
    input.value = formatFieldNumber(value);
    input.addEventListener("change", () => this.setVectorFieldOption(key, input.value));
    return input;
  };
  numberField(t("vector-panel_0024"), t("vector-panel_0028"), this.vectorFieldSettings.xMin, "xMin");
  numberField(t("vector-panel_0025"), t("vector-panel_0029"), this.vectorFieldSettings.xMax, "xMax");
  numberField(t("vector-panel_0026"), t("vector-panel_0030"), this.vectorFieldSettings.yMin, "yMin");
  numberField(t("vector-panel_0027"), t("vector-panel_0031"), this.vectorFieldSettings.yMax, "yMax");
  const controls = form.createDiv({ cls: "qt-row qt-ref-geometry-fields" });
  const density = controls.createEl("label", { cls: "qt-ref-graph-bound" });
  density.createSpan({ text: t("vector-panel_0005") });
  const densityInput = density.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", min: "3", max: "25", step: "1", "aria-label": t("vector-panel_0006") } });
  densityInput.value = String(this.vectorFieldSettings.density);
  densityInput.addEventListener("change", () => this.setVectorFieldOption("density", densityInput.value));
  const scale = controls.createEl("label", { cls: "qt-ref-graph-bound" });
  scale.createSpan({ text: t("vector-panel_0007") });
  const scaleInput = scale.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", min: "0.1", max: "3", step: "0.1", "aria-label": t("vector-panel_0008") } });
  scaleInput.value = formatFieldNumber(this.vectorFieldSettings.scale);
  scaleInput.addEventListener("change", () => this.setVectorFieldOption("scale", scaleInput.value));
  const length = controls.createEl("label", { cls: "qt-ref-graph-bound" });
  length.createSpan({ text: t("vector-panel_0009") });
  const lengthInput = length.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", min: "12", max: "160", step: "1", "aria-label": t("vector-panel_0010") } });
  lengthInput.value = String(this.vectorFieldSettings.streamlineLength);
  lengthInput.addEventListener("change", () => this.setVectorFieldOption("streamlineLength", lengthInput.value));
  const checks = form.createDiv({ cls: "qt-row qt-ref-graph-view" });
  const check = (label, aria, key) => {
    const wrap = checks.createEl("label", { cls: "qt-ref-graph-check" });
    const input = wrap.createEl("input", { attr: { type: "checkbox", "aria-label": aria } });
    input.checked = this.vectorFieldSettings[key] === true;
    input.addEventListener("change", () => this.setVectorFieldOption(key, input.checked));
    wrap.createSpan({ text: label });
  };
  check(t("vector-panel_0032"), t("vector-panel_0033"), "normalize");
  check(t("vector-panel_0034"), t("vector-panel_0035"), "streamlines");
  form.createEl("button", { text: t("vector-panel_0011"), attr: { type: "button", "aria-label": t("vector-panel_0012") } })
    .addEventListener("click", () => this.applyVectorField(pInput.value, qInput.value, { color: colorInput.value }));
  form.createDiv({ cls: "qt-ref-matrix-hint", text: t("vector-panel_0013") });

  this.vectorFieldStatusEl = root.createDiv({ cls: "qt-ref-geometry-status", attr: { "aria-live": "polite", "aria-label": t("vector-panel_0014") } });
  this.vectorFieldErrorEl = root.createDiv({ cls: "qt-calc-error", attr: { "aria-live": "polite", "aria-label": t("vector-panel_0015") } });
  this.vectorFieldCanvas = root.createEl("canvas", { cls: "qt-ref-canvas qt-ref-vector-canvas", attr: { role: "img", "aria-label": t("vector-panel_0016") } });
  this.drawVectorField();
}

module.exports = {
  announceVectorField,
  applyVectorField,
  drawVectorField,
  failVectorField,
  persistVectorFieldState,
  renderVectorField,
  setVectorFieldOption,
};
