"use strict";
/*
 * The shipped bundle carries both language catalogues compressed, while
 * src/i18n-en.js and src/i18n-es.js stay the readable source of truth. These
 * cases prove the payload decodes to the same tables, that a known English and
 * a known Spanish key resolve after unpacking, and that a gap still fails the
 * build check and the runtime lookup instead of falling back to English.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const { load } = require("./helpers/load");

const root = path.join(__dirname, "..");
const en = require(path.join(root, "src", "i18n-en.js"));
const es = require(path.join(root, "src", "i18n-es.js"));
const { compareCatalogues } = require(path.join(root, "scripts", "check-i18n.js"));
const { unpack, inflateRaw, decodeBase64 } = require(path.join(root, "src", "i18n-pack.js"));

const EN_KEY = "agent-edit-history-modal_0001";
const ES_KEY = "settings-global_0040";

const pack = (table) => zlib.deflateRawSync(Buffer.from(JSON.stringify(table), "utf8"), { level: 9 }).toString("base64");

test("the bundle ships compressed catalogues and src/ keeps the readable tables", () => {
  const bundle = fs.readFileSync(path.join(root, "main.js"), "utf8");
  for (const id of ["i18n-en", "i18n-es"]) {
    assert.match(
      bundle,
      new RegExp(`__defs\\["${id}"\\] = function \\(module, exports, require\\) \\{\\s*module\\.exports = "`),
      `${id} ships as one payload string, not a table`
    );
  }
  assert.ok(bundle.includes('__defs["i18n-pack"]'), "the decoder travels with the bundle");
  assert.equal(bundle.includes(`"${EN_KEY}":"`), false, "the English table is not shipped as readable text");
  const readable = fs.readFileSync(path.join(root, "src", "i18n-en.js"), "utf8");
  assert.ok(readable.includes(`"${EN_KEY}": ${JSON.stringify(en[EN_KEY])}`), "the readable English table is still in src/");
});

test("a known English key and a known Spanish key resolve after unpacking", () => {
  const { T } = load();
  T.strings.setLanguage("en");
  assert.equal(T.strings.t(EN_KEY), en[EN_KEY]);
  assert.equal(T.strings.t(ES_KEY), en[ES_KEY]);
  assert.equal(Object.keys(T.strings.initStrings("en")).length, Object.keys(en).length, "every English key survives the payload");

  T.strings.setLanguage("es");
  assert.equal(T.strings.t(EN_KEY), es[EN_KEY]);
  assert.equal(T.strings.t(ES_KEY), es[ES_KEY]);
  assert.equal(Object.keys(T.strings.initStrings("es")).length, Object.keys(es).length, "every Spanish key survives the payload");

  T.strings.setLanguage("en");
  assert.equal(T.strings.currentLanguage(), "en", "switching back needs no reload");
});

test("the decoder reproduces both readable tables byte for byte", () => {
  assert.deepEqual(unpack(pack(en)), en);
  assert.deepEqual(unpack(pack(es)), es);
  // The three DEFLATE block shapes must all decode, not only the one zlib picks today.
  const stored = zlib.deflateRawSync(Buffer.from("stored block text ".repeat(60)), { level: 0 });
  assert.equal(Buffer.from(inflateRaw(decodeBase64(stored.toString("base64")))).toString("utf8"), "stored block text ".repeat(60));
  const short = zlib.deflateRawSync(Buffer.from("abc"), { level: 9 });
  assert.equal(Buffer.from(inflateRaw(decodeBase64(short.toString("base64")))).toString("utf8"), "abc");
});

test("a missing key still fails the check and the runtime lookup", () => {
  const broken = Object.assign({}, es);
  delete broken[ES_KEY];
  const problems = compareCatalogues(en, broken);
  assert.ok(
    problems.some((problem) => problem.includes(`missing Spanish value for key "${ES_KEY}"`)),
    `the check names the gap: ${problems.slice(0, 3).join(" | ")}`
  );
  assert.deepEqual(compareCatalogues(en, es), [], "the shipped catalogues agree, so the check is not vacuous");

  const { T } = load();
  T.strings.setLanguage("en");
  assert.throws(() => T.strings.t("definitely.not.a.key"), /missing en string/);
  T.strings.setLanguage("es");
  assert.throws(() => T.strings.t("definitely.not.a.key"), /missing es string/);
  T.strings.setLanguage("en");
});
