#!/usr/bin/env node
"use strict";
/*
 * Catches exported names that nothing references any more.
 *
 * `iconButton` in src/view-helpers.js was a shared helper that quietly stopped
 * being called when the last caller was rewritten; nothing failed, and it was
 * only found by reading the file months later. A dead export is not a bug on
 * its own, so this check does not try to prove anything clever: it lists every
 * key in a `module.exports = { ... }` block and fails when that name appears
 * nowhere else in `src/` or `tests/`.
 *
 * `ALLOWED` is the escape hatch for a name that is genuinely reached without
 * being written down (a dynamic lookup, a host calling back by string). Each
 * entry carries its reason, and both directions are checked: an allowlisted
 * name that is no longer exported, or one that is now referenced, fails so the
 * list cannot outlive either condition.
 *
 * Without this check the same rot returns silently, because no test, lint or
 * bundle step reads an export for a name nobody calls.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const TESTS = path.join(ROOT, "tests");

// name -> why a plain reference is not enough
const ALLOWED = Object.freeze({
  // (none today: every export is referenced in src/ or tests/)
});

const EXPORT_HEADER = "module.exports = {";
const KEY = /^ {2}(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*(?::|,|\()/;

function sourceFiles(dir, out = [], root = ROOT) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      sourceFiles(full, out, root);
    } else if (entry.name.endsWith(".js") && !entry.name.endsWith(".min.js")) {
      out.push(full);
    }
  }
  return out;
}

/** Every exported key, with the file and the line it was declared on. */
function exportedNames(texts) {
  const found = new Map();
  for (const [file, text] of texts) {
    const lines = text.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      if (lines[index].trim() !== EXPORT_HEADER) continue;
      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const line = lines[cursor];
        if (line.startsWith("};")) break;
        const match = KEY.exec(line);
        if (!match) continue;
        const name = match[1];
        if (!found.has(name)) found.set(name, []);
        found.get(name).push({ file, line: cursor + 1 });
      }
    }
  }
  return found;
}

/** True when the name appears anywhere except the export declaration itself. */
function referencedElsewhere(name, texts, declarations) {
  const pattern = new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\b`, "g");
  const declaredLines = new Set(declarations.map((entry) => `${entry.file}:${entry.line}`));
  for (const [file, text] of texts) {
    const lines = text.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      if (!pattern.test(lines[index])) continue;
      pattern.lastIndex = 0;
      if (declaredLines.has(`${file}:${index + 1}`)) continue;
      return true;
    }
  }
  return false;
}

function main() {
  const files = [...sourceFiles(SRC), ...sourceFiles(TESTS)];
  const texts = files.map((file) => [path.relative(ROOT, file).split(path.sep).join("/"), fs.readFileSync(file, "utf8")]);
  const exported = exportedNames(texts);

  const failures = [];
  for (const [name, declarations] of exported) {
    if (ALLOWED[name]) continue;
    if (!referencedElsewhere(name, texts, declarations)) {
      failures.push(
        `${declarations[0].file}:${declarations[0].line} exports ${name}, and nothing in src/ or tests/ refers to it; ` +
          `delete the export or add it to ALLOWED with a reason`
      );
    }
  }
  for (const [name, reason] of Object.entries(ALLOWED)) {
    const declarations = exported.get(name);
    if (!declarations) {
      failures.push(`ALLOWED names ${name}, which is no longer exported; drop the entry`);
      continue;
    }
    if (!reason || reason.length < 10) failures.push(`ALLOWED entry ${name} needs a reason, not a note`);
    if (referencedElsewhere(name, texts, declarations)) {
      failures.push(`ALLOWED entry ${name} is referenced now; drop the exception`);
    }
  }

  if (failures.length) {
    for (const failure of failures) console.error(`unused exports: ${failure}`);
    process.exit(1);
  }
  console.log(`No unused exports across ${exported.size} names.`);
}

module.exports = { ALLOWED, exportedNames, referencedElsewhere };

if (require.main === module) main();
