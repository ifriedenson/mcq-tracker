#!/usr/bin/env node
"use strict";
/*
 * Mechanical i18n conversion for one src file.
 *
 * Rewrites plain string literals sitting directly in user-facing positions
 * into t("key") / tp("key", count, vars) calls with verbatim English values,
 * and records every new key in tools/i18n-frag/<basename>.json with its
 * English text, call-site context and line number for the translator.
 *
 * Only converts what is provably safe:
 *   - plain "..." / '...' literals (no ${}, no concatenation)
 *   - `...` templates whose interpolations are all bare identifiers
 * Anything else (complex templates, concatenation, ternaries, setValue,
 * title:, bare identifiers) is left alone and reported for the human pass.
 *
 * Usage: node tools/i18n-codemod.mjs src/<file>.js
 * Re-running on an already converted file converts only new literals.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fragDir = path.join(root, "tools", "i18n-frag");

const LIT = "(?:`(?:[^`\\\\]|\\\\.)*`|\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')";
const IDENT = "[A-Za-z_$][A-Za-z0-9_$]*";

function parseLiteral(raw) {
  const quote = raw[0];
  const body = raw.slice(1, -1);
  if (quote === "`") {
    const vars = [];
    for (const m of body.matchAll(/\$\{([^}]*)\}/g)) {
      const expr = m[1].trim();
      if (!new RegExp(`^${IDENT}$`).test(expr)) return null;
      if (!vars.includes(expr)) vars.push(expr);
    }
    let en = body;
    for (const v of vars) en = en.split(`\${${v}}`).join(`{${v}}`);
    // A leftover ${ means nested/computed interpolation: not convertible.
    if (en.includes("${")) return null;
    return { en, vars };
  }
  try {
    const en = JSON.parse(quote === "'" ? `"${body.replace(/"/g, '\\"')}"` : raw);
    return { en, vars: [] };
  } catch {
    return null;
  }
}

// Looks like user-facing prose rather than code/symbol?
function isProse(en) {
  return /[A-Za-z]{2,}/.test(en);
}

function convertFile(rel) {
  const file = path.join(root, rel);
  const base = path.basename(rel, ".js");
  let src = fs.readFileSync(file, "utf8");
  const lines = src.split("\n");
  const fragPath = path.join(fragDir, `${base}.json`);
  const frag = fs.existsSync(fragPath) ? JSON.parse(fs.readFileSync(fragPath, "utf8")) : {};
  let serial = Object.keys(frag).length + 1;
  const skipped = [];
  const lineOf = (idx) => {
    let n = 0;
    for (let i = 0; i < lines.length; i++) {
      n += lines[i].length + 1;
      if (n > idx) return i + 1;
    }
    return lines.length;
  };
  const takeKey = () => `${base}_${String(serial++).padStart(4, "0")}`;

  // A literal glued to string concatenation is a human job (word order and
  // plural logic rarely survive a 1:1 swap).
  const glued = (start, end) => {
    let i = start - 1;
    while (i >= 0 && /\s/.test(src[i])) i--;
    if (src[i] === "+") return true;
    let j = end;
    while (j < src.length && /\s/.test(src[j])) j++;
    return src[j] === "+";
  };

  const convert = (m, pre, lit, post, offset, ctx) => {
    if (lit.startsWith("t(") || lit.startsWith("tp(")) return m;
    if (glued(offset + pre.length, offset + pre.length + lit.length)) {
      skipped.push(`${ctx} @${lineOf(offset)}: concatenation left alone`);
      return m;
    }
    const parsed = parseLiteral(lit);
    if (!parsed) {
      skipped.push(`${ctx} @${lineOf(offset)}: complex literal left alone`);
      return m;
    }
    if (!isProse(parsed.en)) return m; // symbols/numbers stay as-is
    const key = takeKey();
    frag[key] = { en: parsed.en, ctx: `${ctx} @${lineOf(offset)}`, vars: parsed.vars };
    const varsArg = parsed.vars.length ? `, { ${parsed.vars.join(", ")} }` : "";
    return `${pre}t(${JSON.stringify(key)}${varsArg})${post}`;
  };

  // addCommand({ id: "x", name: "Y", ... }) -> add key + t() name
  src = src.replace(
    new RegExp(`(addCommand\\(\\{[^\\n\\}]*?id:\\s*"([^"]+)"[^\\n\\}]*?name:\\s*)(${LIT})`, "g"),
    function (m, pre, id, lit, offset) {
      if (lit.startsWith("t(")) return m;
      if (glued(offset + pre.length, offset + pre.length + lit.length)) {
        skipped.push(`command "${id}": concatenation left alone`);
        return m;
      }
      const parsed = parseLiteral(lit);
      if (!parsed || !isProse(parsed.en)) return m;
      const key = `cmd_${id.replace(/-/g, "_")}`;
      if (frag[key] && frag[key].en !== parsed.en) {
        skipped.push(`addCommand ${id}: key collision`);
        return m;
      }
      frag[key] = { en: parsed.en, ctx: `command "${id}"`, vars: parsed.vars };
      const varsArg = parsed.vars.length ? `, { ${parsed.vars.join(", ")} }` : "";
      return `${pre}key: ${JSON.stringify(key)}, name: t(${JSON.stringify(key)}${varsArg})`;
    }
  );

  // addOption("value", "Label") -> translate the label only
  src = src.replace(
    new RegExp(`(\\.addOption\\(\\s*${LIT}\\s*,\\s*)(${LIT})(\\s*\\))`, "g"),
    function (m, pre, lit, post, offset) {
      return convert(m, pre, lit, post, offset, "dropdown option");
    }
  );

  const uiCall = `(new Notice|\\.setText|\\.setName|\\.setDesc|\\.setPlaceholder|\\.setButtonText|\\.setHeading|\\.setTooltip|\\.setCta|confirm|prompt)\\(\\s*`;
  src = src.replace(new RegExp(`${uiCall}(${LIT})(\\s*[,)])`, "g"), function (m, fn, lit, post, offset) {
    return convert(`${fn}(${lit}${post}`, `${fn}(`, lit, post, offset, fn);
  });

  // text: LIT / placeholder: LIT / label: LIT / "aria-label": LIT
  src = src.replace(
    new RegExp(`((?:text|placeholder|label)\\s*:\\s*|"(?:aria-label|title)"\\s*:\\s*|aria-label\\s*:\\s*)(${LIT})`, "g"),
    function (m, pre, lit, offset) {
      return convert(m, pre, lit, "", offset, `prop ${pre.trim()}`);
    }
  );

  // setAttr("aria-label"|"title"|"placeholder", LIT)
  src = src.replace(
    new RegExp(`(\\.setAttr\\(\\s*"(?:aria-label|title|placeholder)"\\s*,\\s*)(${LIT})(\\s*\\))`, "g"),
    function (m, pre, lit, post, offset) {
      return convert(m, pre, lit, post, offset, "setAttr");
    }
  );

  // addRibbonIcon("icon", "Title", cb) / addModuleRibbon(id, "icon", "Title", cb)
  src = src.replace(
    /((?:addRibbonIcon|addModuleRibbon)\(\s*(?:"[^"]*"|'[^']*'|[A-Za-z_$][A-Za-z0-9_$.]*)\s*,\s*)((?:`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'))/g,
    function (m, pre, lit, offset) {
      return convert(m, pre, lit, "", offset, "ribbon");
    }
  );

  // Report (do not convert): setValue literals, textContent assignments, title: props
  for (const m of src.matchAll(/\.setValue\(\s*(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
    skipped.push(`setValue literal @${lineOf(m.index)}: human review (may be logic value)`);
  }
  for (const m of src.matchAll(/\.textContent\s*=\s*(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
    skipped.push(`textContent @${lineOf(m.index)}: human review`);
  }
  for (const m of src.matchAll(/\btitle\s*:\s*(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*")/g)) {
    skipped.push(`title prop @${lineOf(m.index)}: human review (tooltip vs data)`);
  }

  // Leftovers: remaining prose-looking double-quoted literals for the human pass
  const leftovers = [];
  for (const m of src.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    const raw = m[1];
    if (raw.length < 4 || !/[A-Za-z]{2,}.*\s/.test(raw)) continue;
    const start = m.index;
    const before = src.slice(Math.max(0, start - 60), start);
    if (/require\($/.test(before.trimEnd()) || /t\($/.test(before.trimEnd())) continue;
    if (/key:\s*$/.test(before.trimEnd())) continue;
    leftovers.push(`"${raw.slice(0, 70)}" @${lineOf(start)}`);
    if (leftovers.length >= 60) break;
  }

  // Ensure the file requires the dispatcher when t( was introduced by this run
  if (/[^A-Za-z_$]t\(/.test(src) && !/require\(["']\.\/strings["']\)/.test(src)) {
    const reqs = [...src.matchAll(/^const .* = require\(["'][^"']+["']\);$/gm)];
    if (reqs.length) {
      const last = reqs[reqs.length - 1];
      src = src.slice(0, last.index + last[0].length) + '\nconst { t, tp } = require("./strings");' + src.slice(last.index + last[0].length);
    } else {
      src = 'const { t, tp } = require("./strings");\n' + src;
    }
  }

  fs.mkdirSync(fragDir, { recursive: true });
  fs.writeFileSync(fragPath, JSON.stringify(frag, null, 2) + "\n");
  fs.writeFileSync(file, src);
  const untranslated = Object.entries(frag).filter(([, v]) => !v.es).length;
  console.log(`${rel}: ${Object.keys(frag).length} keys (${untranslated} need es), ${skipped.length} human-review sites`);
  for (const s of skipped.slice(0, 40)) console.log(`  - ${s}`);
  if (leftovers.length) {
    console.log(`  leftover prose literals (${leftovers.length} shown, human pass):`);
    for (const l of leftovers) console.log(`  ? ${l}`);
  }
}

const target = process.argv[2];
if (!target) {
  console.error("usage: node tools/i18n-codemod.mjs src/<file>.js");
  process.exit(1);
}
convertFile(target);
