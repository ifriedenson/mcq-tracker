#!/usr/bin/env node
"use strict";
// TEMPORARY pass-2 converter for the movement batch. Handles fail(),
// throw new Error(), lines.push("## ...") note headings and explanatory
// `return "..."` text. Deleted after the batch lands.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LIT = "(?:`(?:[^`\\\\]|\\\\.)*`|\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')";
const IDENT = "[A-Za-z_$][A-Za-z0-9_$]*";
function parseLiteral(raw) {
  const quote = raw[0]; const body = raw.slice(1, -1);
  if (quote === "`") {
    const vars = [];
    for (const m of body.matchAll(/\$\{([^}]*)\}/g)) {
      const expr = m[1].trim();
      if (!new RegExp(`^${IDENT}$`).test(expr)) return null;
      if (!vars.includes(expr)) vars.push(expr);
    }
    let en = body;
    for (const v of vars) en = en.split(`\${${v}}`).join(`{${v}}`);
    return { en, vars };
  }
  try { return { en: JSON.parse(quote === "'" ? `"${body.replace(/"/g, '\\"')}"` : raw), vars: [] }; }
  catch { return null; }
}
const isProse = (en) => /[A-Za-z]{2,}/.test(en) && /[ .,:;!?]/.test(en);
function convertFile(rel) {
  const file = path.join(root, rel);
  const base = path.basename(rel, ".js");
  let src = fs.readFileSync(file, "utf8");
  const lines = src.split("\n");
  const fragPath = path.join(root, "tools", "i18n-frag", `${base}.json`);
  const frag = fs.existsSync(fragPath) ? JSON.parse(fs.readFileSync(fragPath, "utf8")) : {};
  let serial = Object.keys(frag).length + 1;
  const skipped = [];
  const lineOf = (idx) => { let n = 0; for (let i = 0; i < lines.length; i++) { n += lines[i].length + 1; if (n > idx) return i + 1; } return lines.length; };
  const takeKey = () => `${base}_${String(serial++).padStart(4, "0")}`;
  const glued = (start, end) => {
    let i = start - 1; while (i >= 0 && /\s/.test(src[i])) i--;
    if (src[i] === "+") return true;
    let j = end; while (j < src.length && /\s/.test(src[j])) j++;
    return src[j] === "+";
  };
  const convert = (m, pre, lit, post, offset, ctx) => {
    if (/^t\(|^tp\(/.test(lit)) return m;
    if (glued(offset + pre.length, offset + pre.length + lit.length)) { skipped.push(`${ctx} @${lineOf(offset)}: concatenation left alone`); return m; }
    const parsed = parseLiteral(lit);
    if (!parsed) { skipped.push(`${ctx} @${lineOf(offset)}: complex literal left alone`); return m; }
    if (!isProse(parsed.en)) return m;
    const key = takeKey();
    frag[key] = { en: parsed.en, ctx: `${ctx} @${lineOf(offset)}`, vars: parsed.vars };
    const varsArg = parsed.vars.length ? `, { ${parsed.vars.join(", ")} }` : "";
    return `${pre}t(${JSON.stringify(key)}${varsArg})${post}`;
  };
  src = src.replace(new RegExp(`((?:\\bfail|\\bthrow new Error)\\(\\s*)(${LIT})(\\s*[,)])`, "g"),
    function (m, pre, lit, post, offset) { return convert(m, pre, lit, post, offset, pre.includes("throw") ? "thrown error" : "fail()"); });
  const heading = (m, pre, text, post, offset) => {
    if (text.length < 2) return m; // note headings are always user-facing, even one word
    const key = takeKey();
    frag[key] = { en: text, ctx: `note heading @${lineOf(offset)}`, vars: [] };
    return `${pre}"+ t(${JSON.stringify(key)})${post}`;
  };
  src = src.replace(/(\blines\.push\(\s*"## )([^"]*)("\s*[,)])/g, heading);
  // Continuation headings in the same push: lines.push("## A", "", "## B", ...)
  src = src.replace(/(,\s*"## )([^"]*)("\s*[,)])/g, heading);
  src = src.replace(new RegExp(`(\\breturn\\s+)(${LIT})(\\s*;)`, "g"),
    function (m, pre, lit, post, offset) { return convert(m, pre, lit, post, offset, "returned text"); });
  if (/[^A-Za-z_$]t\(/.test(src) && !/require\(["']\.\/strings["']\)/.test(src)) {
    const reqs = [...src.matchAll(/^const .* = require\(["'][^"']+["']\);$/gm)];
    if (reqs.length) { const last = reqs[reqs.length - 1]; src = src.slice(0, last.index + last[0].length) + '\nconst { t, tp } = require("./strings");' + src.slice(last.index + last[0].length); }
    else src = 'const { t, tp } = require("./strings");\n' + src;
  }
  fs.writeFileSync(fragPath, JSON.stringify(frag, null, 2) + "\n");
  fs.writeFileSync(file, src);
  const untranslated = Object.entries(frag).filter(([, v]) => !v.es).length;
  console.log(`${rel}: ${Object.keys(frag).length} keys (${untranslated} need es), ${skipped.length} human sites`);
  for (const s of skipped.slice(0, 25)) console.log(`  - ${s}`);
}
for (const f of process.argv.slice(2)) convertFile(f);
