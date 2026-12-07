import fs from "node:fs";
const srcFile = "src/study-tool-settings.js";
const fragFile = "tools/i18n-frag/study-tool-settings.json";
let src = fs.readFileSync(srcFile, "utf8");
const frag = JSON.parse(fs.readFileSync(fragFile, "utf8"));
let serial = 0;
for (const k of Object.keys(frag)) {
  const m = /^study-tool-settings_(\d+)$/.exec(k);
  if (m) serial = Math.max(serial, parseInt(m[1], 10));
}
const skipped = [];
const re = /((?:title|description|name|desc)\s*:\s*)("(?:[^"\\]|\\.)*")/g;
src = src.replace(re, (m, pre, lit, offset) => {
  if (/t\(["']$/.test(pre)) return m;
  const line = src.slice(0, offset).split("\n").length;
  // skip if inside PAGES open/label already converted or part of t() call
  const before = src.slice(Math.max(0, offset - 40), offset);
  if (/t\(\s*["']$/.test(before)) return m;
  let en;
  try { en = JSON.parse(lit); } catch { skipped.push(`line ${line}: unparseable`); return m; }
  if (!/[A-Za-z]{2,}/.test(en)) return m;
  // never translate identifiers/paths/code
  if (/^[a-z0-9_.-]+$/i.test(en) && !en.includes(" ")) return m;
  serial++;
  const key = `study-tool-settings_${String(serial).padStart(4, "0")}`;
  frag[key] = { en, es: "", ctx: `prop ${pre.trim().replace(/\s+/g, " ")} @${line}`, vars: [] };
  return `${pre}t(${JSON.stringify(key)})`;
});
fs.writeFileSync(srcFile, src);
fs.writeFileSync(fragFile, JSON.stringify(frag, null, 2) + "\n");
console.log("serial now:", serial, "skipped:", skipped.length);
for (const s of skipped) console.log(" -", s);
