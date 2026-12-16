"use strict";
/*
 * Event and canvas methods for the Reference Geometry tab.
 *
 * These are attached to ReferenceView.prototype so the large view file only
 * carries the tab markup. All model work stays in the pure geometry module.
 */
const { Notice } = require("obsidian");
const geometry = require("./geometry");
const { exportScale } = require("./graph-export");
const { t, tp } = require("./strings");

function addGeometryPoint(x, y) {
  try {
    const point = geometry.addPoint(this.geometryModel, x, y, "");
    this.persistGeometryState();
    this.geometryA = this.geometryA || point.id;
    this.geometryB = this.geometryB || point.id;
    this.render();
    this.announceGeometry(t("geometry-panel_0022", { id: point.id }));
    return { ok: true, point };
  } catch (e) {
    return this.failGeometry(e);
  }
}

function addGeometryObject(type, first, second, polygonText, third, sourceA, sourceB) {
  try {
    let object;
    if (type === "polygon") object = geometry.addPolygon(this.geometryModel, String(polygonText || "").split(/[,\s]+/).filter(Boolean));
    else if (type === "midpoint") object = geometry.addMidpoint(this.geometryModel, first, second);
    else if (type === "intersection") object = geometry.addIntersection(this.geometryModel, sourceA, sourceB);
    else if (type === "parallel") object = geometry.addParallel(this.geometryModel, first, sourceA);
    else if (type === "perpendicular") object = geometry.addPerpendicular(this.geometryModel, first, sourceA);
    else if (type === "perpendicularBisector") object = geometry.addPerpendicularBisector(this.geometryModel, first, second);
    else if (type === "angleBisector") object = geometry.addAngleBisector(this.geometryModel, first, second, third);
    else if (type === "circumcircle") object = geometry.addCircumcircle(this.geometryModel, first, second, third);
    else if (type === "circle") object = geometry.addCircle(this.geometryModel, first, second);
    else if (type === "line") object = geometry.addLine(this.geometryModel, first, second);
    else if (type === "ray") object = geometry.addRay(this.geometryModel, first, second);
    else object = geometry.addSegment(this.geometryModel, first, second);
    this.persistGeometryState();
    this.render();
    this.announceGeometry(t("geometry-panel_0023", { type: geometry.typeLabel(object.type) }));
    return { ok: true, object };
  } catch (e) {
    return this.failGeometry(e);
  }
}

function renderTransformForm(view, root) {
  const form = root.createDiv({ cls: "qt-ref-geometry-form" });
  form.createDiv({ cls: "qt-ref-graph-data-head", text: t("geometry-panel_0001") });
  const sourceWrap = form.createEl("label", { cls: "qt-ref-graph-bound" });
  sourceWrap.createSpan({ text: t("geometry-panel_0002") });
  const source = sourceWrap.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": t("geometry-panel_0003") } });
  for (const object of view.geometryModel.objects) source.createEl("option", { text: t("geometry-panel_0008", { type: geometry.typeLabel(object.type), label: object.label || object.id }), value: object.id });
  const kindWrap = form.createEl("label", { cls: "qt-ref-graph-bound" });
  kindWrap.createSpan({ text: t("geometry-panel_0004") });
  const kind = kindWrap.createEl("select", { cls: "qt-ref-amount", attr: { "aria-label": t("geometry-panel_0005") } });
  for (const [value, label] of [["translate", t("geometry-panel_0009")], ["rotate", t("geometry-panel_0010")], ["reflectX", t("geometry-panel_0011")], ["reflectY", t("geometry-panel_0012")], ["dilate", t("geometry-panel_0013")]]) kind.createEl("option", { text: label, value });
  const fields = form.createDiv({ cls: "qt-row qt-ref-geometry-fields" });
  const field = (label, aria, defaultValue) => {
    const wrap = fields.createEl("label", { cls: "qt-ref-graph-bound" });
    wrap.createSpan({ text: label });
    const input = wrap.createEl("input", { cls: "qt-ref-amount", attr: { type: "number", step: "any", "aria-label": aria } });
    input.value = String(defaultValue);
    return input;
  };
  const dx = field("dx", t("geometry-panel_0014"), 0);
  const dy = field("dy", t("geometry-panel_0015"), 0);
  const degrees = field("degrees", t("geometry-panel_0016"), 0);
  const factor = field("factor", t("geometry-panel_0017"), 2);
  form.createEl("button", { text: t("geometry-panel_0006"), attr: { type: "button", "aria-label": t("geometry-panel_0007") } })
    .addEventListener("click", () => view.addGeometryTransform(source.value, kind.value, dx.value, dy.value, degrees.value, factor.value));
}

const TRANSFORM_KIND_KEYS = {
  translate: "geometry-panel_0024",
  rotate: "geometry-panel_0025",
  reflectX: "geometry-panel_0026",
  reflectY: "geometry-panel_0027",
  dilate: "geometry-panel_0028",
};

function transformKindLabel(kind) {
  const key = TRANSFORM_KIND_KEYS[kind];
  return key ? t(key) : String(kind); // i18n-allow-dynamic: kind selects its shipped label key
}

function addGeometryTransform(source, kind, dx, dy, degrees, factor) {
  try {
    const params = kind === "translate"
      ? { dx, dy }
      : kind === "rotate" ? { degrees } : kind === "dilate" ? { factor } : {};
    const object = geometry.addTransform(this.geometryModel, source, kind, params);
    this.persistGeometryState();
    this.render();
    this.announceGeometry(t("geometry-panel_0018", { kind: transformKindLabel(object.kind) }));
    return { ok: true, object };
  } catch (e) {
    return this.failGeometry(e);
  }
}

function removeGeometryObject(id) {
  const result = geometry.removeObject(this.geometryModel, id);
  this.persistGeometryState();
  this.render();
  this.announceGeometry(result.ok ? tp("geometry-panel_0019", result.removed) : t("geometry-panel_0020"));
  return result;
}

function failGeometry(error) {
  const message = error && error.message ? error.message : t("geometry-panel_0021");
  if (this.geometryStatusEl) this.geometryStatusEl.setText(message);
  new Notice(message);
  return { ok: false, message };
}

function announceGeometry(text) {
  if (this.geometryStatusEl) this.geometryStatusEl.setText(text);
  else new Notice(text);
}

function persistGeometryState() {
  const settings = this.plugin.settings;
  if (!settings) return;
  if (!settings.reference) settings.reference = {};
  settings.reference.geometry = {
    objects: JSON.parse(JSON.stringify(this.geometryModel.objects)),
    nextId: this.geometryModel.nextId,
    view: Object.assign({}, this.geometryViewport),
  };
  if (typeof this.plugin.save === "function") {
    try {
      this.plugin.save();
    } catch (e) {
      // The drawing stays in memory; Obsidian reports a failed settings write itself.
    }
  }
}

function drawGeometry() {
  const canvas = this.geometryCanvas;
  if (!canvas) return;
  const width = Number(canvas.clientWidth) > 0 ? Math.round(Number(canvas.clientWidth)) : 640;
  const height = 320;
  const ratio = exportScale(typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext ? canvas.getContext("2d") : null;
  if (!ctx) return;
  if (typeof ctx.setTransform === "function") ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  geometry.paintGeometry(ctx, this.geometryModel, this.geometryViewport, width, height);
}

module.exports = {
  addGeometryObject,
  addGeometryTransform,
  addGeometryPoint,
  announceGeometry,
  drawGeometry,
  failGeometry,
  persistGeometryState,
  removeGeometryObject,
  renderTransformForm,
};
