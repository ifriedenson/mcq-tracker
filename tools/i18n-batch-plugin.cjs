#!/usr/bin/env node
"use strict";
/* One-shot batch conversion for src/plugin.js (i18n batch: commands).
 * Mechanical, exact-match conversions with assertions. Human specials are
 * left for str_replace. Deletes itself when the batch is done.
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const F = path.join(root, "src", "plugin.js");
const FRAG = path.join(root, "tools", "i18n-frag", "plugin.json");
let src = fs.readFileSync(F, "utf8");
const frag = JSON.parse(fs.readFileSync(FRAG, "utf8"));
let serial = 455;
const key = () => `plugin_${String(++serial).padStart(4, "0")}`;
function addKey(en, ctx, vars) {
  const k = key();
  frag[k] = { en, ctx, vars };
  return k;
}
let nRep = 0;
function rep(old, nw, expectCount = 1) {
  const count = src.split(old).length - 1;
  if (count !== expectCount) throw new Error(`expected ${expectCount}x, found ${count}x: ${old.slice(0, 90)}`);
  src = src.split(old).join(nw);
  nRep += count;
}

// 1. Fix codemod duplicate-name bug: name: key: "X", name: t("X") -> key: "X", name: t("X")
{
  const re = /name: key: ("cmd_[a-z0-9_]+"), name: t\("cmd_[a-z0-9_]+"\)/g;
  const found = [...src.matchAll(re)];
  src = src.replace(re, (m, k) => `key: ${k}, name: t(${k})`);
  console.log("dup-name fixed:", found.length);
  nRep += found.length;
}

// 2. Multiline/single-quote addCommand names
{
  const seen = new Set();
  src = src.replace(
    /addCommand\(\{([^}]*?)id:\s*("([^"]+)"|'([^']+)')([^}]*?)name:\s*("([^"]+)"|'([^']+)')/g,
    (m, a, idLit, id1, id2, b, nameLit, n1, n2) => {
      const id = id1 || id2;
      const name = n1 || n2;
      if (name.startsWith("t(")) return m;
      const k = `cmd_${id.replace(/-/g, "_")}`;
      if (!frag[k]) frag[k] = { en: name, ctx: `command "${id}"`, vars: [] };
      else if (frag[k].en !== name) throw new Error(`command key collision ${k}: ${frag[k].en} vs ${name}`);
      seen.add(id);
      return `addCommand({${a}id: ${idLit}${b}key: ${JSON.stringify(k)}, name: t(${JSON.stringify(k)})`;
    }
  );
  console.log("commands now carrying key+t():", (src.match(/key: "cmd_/g) || []).length, "| distinct converted this pass:", seen.size);
}

// 3. Notices: classify + convert standard shapes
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
let nT = 0, nTp = 0;
const skippedNotice = [];
// new Notice(`...`) — no nested backticks
src = src.replace(/new Notice\(\s*(`(?:[^`\\]|\\.)*?`)\s*([,)])/g, (m, lit, after, offset) => {
  const body = lit.slice(1, -1);
  const exprs = [...body.matchAll(/\$\{([^}]+)\}/g)].map((x) => x[1]);
  if (!exprs.length) return m; // plain literal — codemod should have got it; leave
  const kinds = exprs.map(classifyInterp);
  const at = src.slice(0, offset).split("\n").length;
  if (kinds.some((k) => k.kind === "complex")) {
    skippedNotice.push(`@${at}: ${body.slice(0, 80)}`);
    return m;
  }
  const plurals = kinds.filter((k) => k.kind === "plural");
  if (plurals.length > 1) {
    skippedNotice.push(`@${at}: multi-plural: ${body.slice(0, 80)}`);
    return m;
  }
  const used = new Set();
  const vars = [];
  const varExprs = {};
  let en = body;
  for (let i = 0; i < exprs.length; i++) {
    const k = kinds[i];
    const raw = exprs[i].trim();
    if (k.kind === "plural") {
      en = en.replace(`\${${exprs[i]}}`, "");
      continue;
    }
    const nm = k.kind === "detail" ? varName("detail", used) : varName(k.path, used);
    used.add(nm);
    vars.push(nm);
    varExprs[nm] = raw;
    en = en.replace(`\${${exprs[i]}}`, `{${nm}}`);
  }
  const varsArg = vars.length ? `, { ${vars.map((v) => `${v}: ${varExprs[v]}`).join(", ")} }` : "";
  if (plurals.length === 1) {
    const countExpr = plurals[0].count;
    const k = key();
    frag[`${k}.one`] = { en, ctx: `Notice plural @${at}`, vars };
    frag[`${k}.other`] = { en, ctx: `Notice plural @${at}`, vars };
    nTp++;
    return `new Notice(tp(${JSON.stringify(k)}, ${countExpr}${varsArg})${after}`;
  }
  const k = addKey(en, `Notice @${at}`, vars);
  nT++;
  return `new Notice(t(${JSON.stringify(k)}${varsArg})${after}`;
});
console.log("notices -> t():", nT, "-> tp():", nTp);
console.log("skipped notices:", skippedNotice.length);
for (const s of skippedNotice) console.log("  -", s);

// 4. new Notice('lit' + expr) single-quote concatenation
src = src.replace(/new Notice\('((?:[^'\\]|\\.)*)'\s*\+\s*(str\(e && e\.message \? e\.message : e\))(,|\))/g, (m, lit, expr, after, offset) => {
  const en = lit + "{detail}";
  const at = src.slice(0, offset).split("\n").length;
  const k = addKey(en, `Notice concat @${at}`, ["detail"]);
  nT++;
  return `new Notice(t(${JSON.stringify(k)}, { detail: ${expr} })${after}`;
});

// 5. new Notice(target + " already exists.")
rep(`new Notice(target + " already exists.")`, `new Notice(t(${JSON.stringify(addKey("{target} already exists.", "Notice concat", ["target"]))}, { target }))`);

fs.writeFileSync(F, src);
fs.writeFileSync(FRAG, JSON.stringify(frag, null, 2) + "\n");
console.log("total replacements:", nRep, "| fragment keys:", Object.keys(frag).length, "| next serial:", serial + 1);
