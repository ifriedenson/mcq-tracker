"use strict";

/**
 * One meter: a filled track that assistive tech reads as a progressbar with its
 * own values, instead of a colour-only bar with the number as loose text beside
 * it. The visible percentage stays as the bar's text; `valueText` carries the
 * human reading when the number is minutes or a "not tried yet" state.
 */
function paintMeter(host, { pct, band, label, text, valueText, cls }) {
  const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const meter = host.createDiv({ cls: cls || "qt-ins-meter" });
  meter.setAttr("role", "progressbar");
  meter.setAttr("aria-valuemin", "0");
  meter.setAttr("aria-valuemax", "100");
  meter.setAttr("aria-valuenow", String(value));
  meter.setAttr("aria-label", label);
  if (valueText) meter.setAttr("aria-valuetext", valueText);
  meter.createDiv({ cls: "qt-meter-track" }).createDiv({ cls: `qt-meter-fill ${band || ""}` }).setCssProps({ "--qt-pct": `${value}%` });
  if (text) meter.createSpan({ cls: "qt-ins-pct", text });
  return meter;
}

module.exports = { paintMeter };
