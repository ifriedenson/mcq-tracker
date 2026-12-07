#!/usr/bin/env node
"use strict";
/* One-shot: baked-at-require display labels -> render-time thunks + fragments. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const base = (f) => (f.endsWith(".json") ? f.slice(0, -5) : f);
const frag = (f) => JSON.parse(fs.readFileSync(`${root}/tools/i18n-frag/${base(f)}.json`, "utf8"));
const saveFrag = (f, o) => fs.writeFileSync(`${root}/tools/i18n-frag/${base(f)}.json`, JSON.stringify(o, null, 2) + "\n");
const addRequire = (src) => {
  const req = 'const { t, tp } = require("./strings");';
  if (src.includes(req)) return src;
  const reqs = [...src.matchAll(/^const .* = require\(["'][^"']+["']\);$/gm)];
  const last = reqs[reqs.length - 1];
  return src.slice(0, last.index + last[0].length) + "\n" + req + src.slice(last.index + last[0].length);
};

// ---------- reference-data.js ----------
{
  let src = fs.readFileSync(`${root}/src/reference-data.js`, "utf8");
  const fr = frag("reference-data.json");

  // Display labels baked at require time become thunks evaluated at render.
  src = src.replace(/label: t\("reference-data_(\d+)"\)/g, (_, n) => `label: () => t("reference-data_${n}")`);

  // FORMULAS (lines 30-628): keep English name/note for search, add display thunks.
  let fi = 0;
  let ni = 0;
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    if (lineNo < 30 || lineNo > 628) continue;
    let m = /^(\s*)name: "((?:[^"\\]|\\.)*)",?$/.exec(lines[i]);
    if (m) {
      const parsed = JSON.parse(`"${m[2]}"`);
      const key = `reference-data_formula_${String(++fi).padStart(3, "0")}`;
      fr[key] = { en: parsed, ctx: "formula name", vars: [] };
      lines[i] = `${m[1]}name: ${JSON.stringify(parsed)}, label: () => t("${key}"),`;
      continue;
    }
    m = /^(\s*)note: "((?:[^"\\]|\\.)*)",?$/.exec(lines[i]);
    if (m) {
      const parsed = JSON.parse(`"${m[2]}"`);
      const key = `reference-data_fnote_${String(++ni).padStart(3, "0")}`;
      fr[key] = { en: parsed, ctx: "formula note", vars: [] };
      lines[i] = `${m[1]}note: ${JSON.stringify(parsed)}, noteLabel: () => t("${key}"),`;
    }
  }
  src = lines.join("\n");

  // CONSTANTS names -> thunks (the English stays for search).
  let ci = 0;
  src = src.replace(/^(\s*\{ id: "[a-z0-9-]+", symbol: "[^"]*", )name: "((?:[^"\\]|\\.)*)"/gm, (m, pre, en) => {
    const parsed = JSON.parse(`"${en}"`);
    const key = `reference-data_constant_${String(++ci).padStart(2, "0")}`;
    fr[key] = { en: parsed, ctx: "constant name", vars: [] };
    return `${pre}name: ${JSON.stringify(parsed)}, label: () => t("${key}")`;
  });
  src = src.replace(/unit: "at 25 °C"/g, () => {
    fr["reference-data_constant_unit_temp"] = { en: "at 25 °C", ctx: "constant unit", vars: [] };
    return `unit: "at 25 °C", unitLabel: () => t("reference-data_constant_unit_temp")`;
  });

  src = src.replace("function searchFormulas(query, subject) {", `/** Translated subject name for a subject id (render-time, so it follows the language). */
function subjectLabel(id) {
  if (id === "math") return t("reference-data_0002");
  if (id === "physics") return t("reference-data_0003");
  if (id === "chemistry") return t("reference-data_0004");
  if (id === "biology") return t("reference-data_0005");
  if (id === "all") return t("reference-data_0001");
  return id;
}

function searchFormulas(query, subject) {`);
  src = src.replace(
    "return [item.name, item.formula, item.note, item.subject, item.id].some((part) => normalizeText(part).includes(q));",
    "return [item.name, item.label(), item.formula, item.note, typeof item.noteLabel === \"function\" ? item.noteLabel() : \"\", item.subject, subjectLabel(item.subject), item.id].some((part) => normalizeText(part).includes(q));"
  );
  src = src.replace(
    "[item.symbol, item.name, item.value, item.unit].some((part) => normalizeText(part).includes(q))",
    "[item.symbol, item.name, item.label(), item.value, item.unit, typeof item.unitLabel === \"function\" ? item.unitLabel() : \"\"].some((part) => normalizeText(part).includes(q))"
  );
  src = src.replace("  searchConstants,\n  searchFormulas,", "  searchConstants,\n  searchFormulas,\n  subjectLabel,");
  src = addRequire(src);
  fs.writeFileSync(`${root}/src/reference-data.js`, src);
  saveFrag("reference-data.json", fr);
  console.log(`reference-data: formulas=${fi} notes=${ni} constants=${ci}`);
}

// ---------- reference-elements.js ----------
{
  let src = fs.readFileSync(`${root}/src/reference-elements.js`, "utf8");
  const fr = frag("reference-elements.json");
  src = src.replace(/label: t\("reference-elements_(\d+)"\)/g, (_, n) => `label: () => t("reference-elements_${n}")`);
  src = src.replace(
    "return found ? found.label : id;",
    "return found && typeof found.label === \"function\" ? found.label() : id;"
  );
  src = addRequire(src);
  fs.writeFileSync(`${root}/src/reference-elements.js`, src);
  saveFrag("reference-elements.json", fr);
  console.log("reference-elements: categories thunked");
}
