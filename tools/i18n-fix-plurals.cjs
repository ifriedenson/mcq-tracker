#!/usr/bin/env node
"use strict";
/* Fixes script-converted tp() pairs whose .other lost the plural "s".
 * Re-derives one/other from the ORIGINAL templates in git HEAD and asserts
 * the stored .one matches before overwriting .other. Deletes itself after.
 */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const root = path.join(__dirname, "..");
const orig = execSync("git show HEAD:src/plugin.js", { cwd: root, maxBuffer: 64 * 1024 * 1024 }).toString();
const FRAG = path.join(root, "tools", "i18n-frag", "plugin.json");
const frag = JSON.parse(fs.readFileSync(FRAG, "utf8"));

function classifyInterp(expr) {
  const e = expr.trim();
  if (/^(str|String|errorDetail)\s*\(/.test(e)) return { kind: "detail" };
  const pm = e.match(/^(.+?)\s*===\s*1\s*\?\s*""\s*:\s*"s"\s*$/);
  if (pm) return { kind: "plural", count: pm[1].trim() };
  if (/^[A-Za-z_$][\w$]*(?:\.[\w$]+)*$/.test(e)) return { kind: "var", path: e };
  return { kind: "complex" };
}
function varName(p, used) {
  let base = p.split(".").pop();
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(base + i)) i++;
  return base + i;
}
// original Notice templates (no nested backticks), keyed by their plural ternary
const templates = [];
for (const m of orig.matchAll(/new Notice\(\s*(`(?:[^`\\]|\\.)*?`)\s*([,)])/g)) {
  const body = m[1].slice(1, -1);
  if (!/\$\{[^}]*===\s*1\s*\?\s*""\s*:\s*"s"\s*\}/.test(body)) continue;
  templates.push(body);
}
console.log("orig plural templates:", templates.length);

function derive(body, wantOther) {
  const exprs = [...body.matchAll(/\$\{([^}]+)\}/g)].map((x) => x[1]);
  const kinds = exprs.map(classifyInterp);
  if (kinds.some((k) => k.kind === "complex")) return null;
  if (kinds.filter((k) => k.kind === "plural").length !== 1) return null;
  const used = new Set();
  const vars = [];
  let en = body;
  for (let i = 0; i < exprs.length; i++) {
    const k = kinds[i];
    if (k.kind === "plural") {
      en = en.replace(`\${${exprs[i]}}`, wantOther ? "s" : "");
      continue;
    }
    const nm = k.kind === "detail" ? varName("detail", used) : varName(k.path, used);
    used.add(nm);
    vars.push(nm);
    en = en.replace(`\${${exprs[i]}}`, `{${nm}}`);
  }
  return { en, vars };
}

let fixed = 0;
const problems = [];
for (const k of Object.keys(frag)) {
  if (!k.endsWith(".one")) continue;
  const stem = k.slice(0, -4);
  const one = frag[k], other = frag[`${stem}.other`];
  if (!other) continue;
  if (one.en !== other.en) continue; // already distinct (manual tp)
  // find the orig template whose derived .one matches
  let matched = null;
  for (const body of templates) {
    const d = derive(body, false);
    if (d && d.en === one.en && JSON.stringify(d.vars) === JSON.stringify(one.vars)) {
      matched = body;
      break;
    }
  }
  if (!matched) {
    problems.push(`${stem}: no orig template reproduces .one`);
    continue;
  }
  const dOther = derive(matched, true);
  other.en = dOther.en;
  fixed++;
}
fs.writeFileSync(FRAG, JSON.stringify(frag, null, 2) + "\n");
console.log("fixed pairs:", fixed);
for (const p of problems) console.log("MANUAL:", p);
