"use strict";
/*
 * Text alternatives for the Reference graph.
 *
 * `rowSummary` describes one built row, `graphSummary` describes the whole window and
 * `graphTable` returns the rows a native table can render. Everything is plain data plus
 * strings, so the view only assigns text and builds elements; there is no DOM or Obsidian
 * dependency here and no third-party code.
 */

const { t, tp } = require("./strings");
const KIND_LABEL_KEYS = {
  explicit: "graph-access_kind_curve",
  regression: "graph-access_kind_fitted",
  implicit: "graph-access_kind_implicit",
  inequality: "graph-access_kind_inequality",
  polar: "graph-access_kind_polar",
  parametric: "graph-access_kind_parametric",
  point: "graph-access_kind_point",
  points: "graph-access_kind_points",
  definition: "graph-access_kind_definition",
  parameter: "graph-access_kind_slider",
  complex: "graph-access_kind_complex",
};
/** The row-kind name in the current language. */
function kindLabel(kind) {
  const key = KIND_LABEL_KEYS[kind] || "graph-access_kind_row";
  return t(key); // i18n-allow-dynamic: key recorded in KIND_LABEL_KEYS above
}

function formatValue(value) {
  if (value === null || value === undefined) return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return String(Number(number.toPrecision(6)));
}

function finitePointCount(row) {
  if (!row || !Array.isArray(row.points)) return 0;
  return row.points.filter((point) => point && point.y !== null && point.y !== undefined && Number.isFinite(Number(point.y))).length;
}

function markerCount(row) {
  return row && Array.isArray(row.markers) ? row.markers.length : 0;
}

function interestCount(row) {
  return row && Array.isArray(row.interest) ? row.interest.length : 0;
}

/** One row's drawn state, without the row number or trailing punctuation. */
function rowDetail(row) {
  if (!row) return t("graph-access_nothing");
  if (row.error) return String(row.error);
  if (row.kind === "complex") return row.detail || t("graph-access_complex_coloring");
  const kind = KIND_LABEL_KEYS[row.kind] ? kindLabel(row.kind) : t("graph-access_kind_row");
  const points = finitePointCount(row);
  const markers = markerCount(row);
  let detail;
  switch (row.kind) {
    case "definition":
      detail = t("graph-access_definition");
      break;
    case "parameter":
      detail = t("graph-access_slider", { value: formatValue(row.value) });
      break;
    case "point":
    case "points":
      detail = t("graph-access_markers", { kind, markers: tp("graph-access_marker", markers) });
      break;
    case "inequality":
      detail = row.region ? t("graph-access_shaded_inequality") : t("graph-access_unshaded_inequality");
      break;
    default:
      if (row.points && Array.isArray(row.points) && row.points.length) {
        detail = points
          ? t("graph-access_sampled", { kind, points: tp("graph-access_sample", points) })
          : t("graph-access_no_real", { kind });
      } else if (markers) {
        detail = t("graph-access_markers", { kind, markers: tp("graph-access_marker", markers) });
      } else if (row.region) {
        detail = t("graph-access_shaded_region");
      } else if (row.segments && Array.isArray(row.segments) && row.segments.length) {
        detail = t("graph-access_segments", { kind, segments: tp("graph-access_segment", row.segments.length) });
      } else {
        detail = t("graph-access_nothing_drawn", { kind });
      }
  }
  const interest = interestCount(row);
  if (interest) detail += t("graph-access_interest", { count: tp("graph-access_ipoi", interest) });
  return detail;
}

/** "Row 2, y = x^2: curve with 600 sampled points and 1 point of interest." */
function rowSummary(row, index) {
  const number = Number.isInteger(index) && index >= 0 ? index + 1 : 1;
  const text = row && typeof row.text === "string" ? row.text.trim() : "";
  const head = text ? t("graph-access_row_with", { number, text }) : t("graph-access_row_bare", { number });
  const detail = rowDetail(row);
  return `${head}: ${/[.!?]$/.test(detail) ? detail : `${detail}.`}`;
}

/** The whole graph: how many rows, the window, then each row. */
function graphSummary(graph) {
  const rows = graph && Array.isArray(graph.rows) ? graph.rows : [];
  if (!rows.length) return t("graph-access_empty");
  const windowText = t("graph-access_window", {
    xMin: formatValue(graph.xMin),
    xMax: formatValue(graph.xMax),
    yMin: formatValue(graph.yMin),
    yMax: formatValue(graph.yMax),
  });
  return [
    t("graph-access_graph_head", { rows: tp("graph-access_graph_row", rows.length), window: windowText }),
    ...rows.map((row, index) => rowSummary(row, index)),
  ].join(" ");
}

/** Table data for the rows in drawn order; an empty graph is an honest refusal. */
function graphTable(graph) {
  const rows = graph && Array.isArray(graph.rows) ? graph.rows : [];
  if (!rows.length) return { ok: false, reason: "empty", message: t("graph-access_table_empty") };
  return {
    ok: true,
    caption: t("graph-access_table_caption"),
    headers: [t("graph-access_head_row"), t("graph-access_head_expression"), t("graph-access_head_kind"), t("graph-access_head_drawn")],
    rows: rows.map((row, index) => ({
      number: String(index + 1),
      expression: row && typeof row.text === "string" && row.text.trim() ? row.text.trim() : "—",
      kind: (row && KIND_LABEL_KEYS[row.kind]) ? kindLabel(row.kind) : (row && row.kind) || t("graph-access_kind_row"),
      detail: rowDetail(row),
    })),
  };
}

module.exports = { KIND_LABEL_KEYS, kindLabel, rowDetail, rowSummary, graphSummary, graphTable };
