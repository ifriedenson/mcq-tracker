#!/usr/bin/env node
"use strict";
// Pair removed literals with added t()/tp() keys hunk by hunk.
const fs = require("fs");
const file = process.argv[2];
const only = new Set((process.argv[3] || "").split(",").filter(Boolean));
const diff = fs.readFileSync(file, "utf8").split("\n");
let hunk = null;
const pairs = [];
for (const line of diff) {
  if (line.startsWith("@@")) {
    hunk = { removed: [], added: [] };
    pairs.push(hunk);
    continue;
  }
  if (!hunk) continue;
  if (line.startsWith("-") && !line.startsWith("---")) hunk.removed.push(line.slice(1));
  else if (line.startsWith("+") && !line.startsWith("+++")) hunk.added.push(line.slice(1));
}
for (const h of pairs) {
  const keys = [];
  for (const a of h.added) {
    for (const m of a.matchAll(/\btp?\(\s*"([^"]+)"/g)) keys.push(m[1]);
  }
  const wanted = keys.filter((k) => !only.size || only.has(k));
  if (!wanted.length) continue;
  console.log("=== HUNK keys: " + wanted.join(", "));
  for (const r of h.removed) console.log("  - " + r.trim().slice(0, 220));
}
