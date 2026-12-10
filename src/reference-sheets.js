"use strict";
/*
 * One-screen reference sheets for the Reference module: the unit circle, trig
 * identities, the standard RNA codon table and a small Punnett square. The
 * data is written for this plugin from standard mathematics and biology; no
 * third-party dataset is bundled. Everything is local and works offline.
 */
const { str } = require("./util");
const { t } = require("./strings");

/* --------------------------------------------------------------- unit circle */

const UNIT_CIRCLE = [
  { degrees: 0, radians: "0", sin: "0", cos: "1", tan: "0" },
  { degrees: 30, radians: "π/6", sin: "1/2", cos: "√3/2", tan: "√3/3" },
  { degrees: 45, radians: "π/4", sin: "√2/2", cos: "√2/2", tan: "1" },
  { degrees: 60, radians: "π/3", sin: "√3/2", cos: "1/2", tan: "√3" },
  {
    degrees: 90,
    radians: "π/2",
    sin: "1",
    cos: "0",
    get tan() {
      return t("reference-sheets_0044");
    },
  },
  { degrees: 120, radians: "2π/3", sin: "√3/2", cos: "−1/2", tan: "−√3" },
  { degrees: 135, radians: "3π/4", sin: "√2/2", cos: "−√2/2", tan: "−1" },
  { degrees: 150, radians: "5π/6", sin: "1/2", cos: "−√3/2", tan: "−√3/3" },
  { degrees: 180, radians: "π", sin: "0", cos: "−1", tan: "0" },
  { degrees: 210, radians: "7π/6", sin: "−1/2", cos: "−√3/2", tan: "√3/3" },
  { degrees: 225, radians: "5π/4", sin: "−√2/2", cos: "−√2/2", tan: "1" },
  { degrees: 240, radians: "4π/3", sin: "−√3/2", cos: "−1/2", tan: "√3" },
  {
    degrees: 270,
    radians: "3π/2",
    sin: "−1",
    cos: "0",
    get tan() {
      return t("reference-sheets_0044");
    },
  },
  { degrees: 300, radians: "5π/3", sin: "−√3/2", cos: "1/2", tan: "−√3" },
  { degrees: 315, radians: "7π/4", sin: "−√2/2", cos: "√2/2", tan: "−1" },
  { degrees: 330, radians: "11π/6", sin: "−1/2", cos: "√3/2", tan: "−√3/3" },
];

/* ----------------------------------------------------------- trig identities */

/* Labels are getters, so a language switch applies without a reload. */
const identity = (key, formula) => ({
  get name() {
    return t(key); // i18n-allow-dynamic
  },
  formula,
});
const group = (key, items) => ({
  get group() {
    return t(key); // i18n-allow-dynamic
  },
  items,
});

const TRIG_IDENTITIES = [
  group("reference-sheets_0001", [
    identity("reference-sheets_0006", "sin²θ + cos²θ = 1"),
    identity("reference-sheets_0007", "1 + tan²θ = sec²θ"),
    identity("reference-sheets_0008", "1 + cot²θ = csc²θ"),
  ]),
  group("reference-sheets_0002", [
    identity("reference-sheets_0009", "sec θ = 1 / cos θ"),
    identity("reference-sheets_0010", "csc θ = 1 / sin θ"),
    identity("reference-sheets_0011", "cot θ = 1 / tan θ = cos θ / sin θ"),
    identity("reference-sheets_0012", "tan θ = sin θ / cos θ"),
  ]),
  group("reference-sheets_0003", [
    identity("reference-sheets_0013", "sin(α + β) = sin α cos β + cos α sin β"),
    identity("reference-sheets_0014", "sin(α − β) = sin α cos β − cos α sin β"),
    identity("reference-sheets_0015", "cos(α + β) = cos α cos β − sin α sin β"),
    identity("reference-sheets_0016", "cos(α − β) = cos α cos β + sin α sin β"),
    identity("reference-sheets_0017", "tan(α + β) = (tan α + tan β) / (1 − tan α tan β)"),
  ]),
  group("reference-sheets_0004", [
    identity("reference-sheets_0018", "sin 2θ = 2 sin θ cos θ"),
    identity("reference-sheets_0019", "cos 2θ = cos²θ − sin²θ = 1 − 2 sin²θ = 2 cos²θ − 1"),
    identity("reference-sheets_0012", "tan 2θ = 2 tan θ / (1 − tan²θ)"),
  ]),
  group("reference-sheets_0005", [
    identity("reference-sheets_0020", "a / sin A = b / sin B = c / sin C"),
    identity("reference-sheets_0021", "c² = a² + b² − 2ab cos C"),
    identity("reference-sheets_0022", "Area = ½ ab sin C"),
  ]),
];

/* ------------------------------------------------------------ codon table */

const AMINO_ACID_KEYS = {
  A: "reference-sheets_0023",
  R: "reference-sheets_0024",
  N: "reference-sheets_0025",
  D: "reference-sheets_0026",
  C: "reference-sheets_0027",
  Q: "reference-sheets_0028",
  E: "reference-sheets_0029",
  G: "reference-sheets_0030",
  H: "reference-sheets_0031",
  I: "reference-sheets_0032",
  L: "reference-sheets_0033",
  K: "reference-sheets_0034",
  M: "reference-sheets_0035",
  F: "reference-sheets_0036",
  P: "reference-sheets_0037",
  S: "reference-sheets_0038",
  T: "reference-sheets_0039",
  W: "reference-sheets_0040",
  Y: "reference-sheets_0041",
  V: "reference-sheets_0042",
  "*": "reference-sheets_0043",
};

const CODON_CODES = {
  UUU: "F", UUC: "F", UUA: "L", UUG: "L",
  UCU: "S", UCC: "S", UCA: "S", UCG: "S",
  UAU: "Y", UAC: "Y", UAA: "*", UAG: "*",
  UGU: "C", UGC: "C", UGA: "*", UGG: "W",
  CUU: "L", CUC: "L", CUA: "L", CUG: "L",
  CCU: "P", CCC: "P", CCA: "P", CCG: "P",
  CAU: "H", CAC: "H", CAA: "Q", CAG: "Q",
  CGU: "R", CGC: "R", CGA: "R", CGG: "R",
  AUU: "I", AUC: "I", AUA: "I", AUG: "M",
  ACU: "T", ACC: "T", ACA: "T", ACG: "T",
  AAU: "N", AAC: "N", AAA: "K", AAG: "K",
  AGU: "S", AGC: "S", AGA: "R", AGG: "R",
  GUU: "V", GUC: "V", GUA: "V", GUG: "V",
  GCU: "A", GCC: "A", GCA: "A", GCG: "A",
  GAU: "D", GAC: "D", GAA: "E", GAG: "E",
  GGU: "G", GGC: "G", GGA: "G", GGG: "G",
};

const CODON_BASES = ["U", "C", "A", "G"];

const CODON_TABLE = CODON_BASES.flatMap((first) =>
  CODON_BASES.flatMap((second) =>
    CODON_BASES.map((third) => {
      const codon = `${first}${second}${third}`;
      const code = CODON_CODES[codon];
      return {
        codon,
        code,
        get aminoAcid() {
          return t(AMINO_ACID_KEYS[code]); // i18n-allow-dynamic
        },
        stop: code === "*",
      };
    })
  )
);

/** Accepts RNA or DNA spelling, any case. */
function codonEntry(codon) {
  const text = str(codon).trim().toUpperCase().replace(/T/g, "U");
  return CODON_TABLE.find((row) => row.codon === text) || null;
}

function searchCodons(query) {
  const q = str(query).trim().toLowerCase();
  if (!q) return CODON_TABLE.slice();
  return CODON_TABLE.filter(
    (row) =>
      row.codon.toLowerCase().includes(q) ||
      row.aminoAcid.toLowerCase().includes(q) ||
      row.code.toLowerCase() === q
  );
}

function aminoAcidNames() {
  const names = [];
  for (const row of CODON_TABLE) if (!names.includes(row.aminoAcid)) names.push(row.aminoAcid);
  return names;
}

/* ------------------------------------------------------------ Punnett square */

const PUNNETT_GENOTYPES = ["AA", "Aa", "aa"];

function normalizeGenotype(value) {
  const text = str(value).trim();
  if (PUNNETT_GENOTYPES.includes(text)) return text;
  // AA, Aa and aa differ only by case, so count the dominant alleles instead
  // of comparing lowercased strings.
  const letters = text.replace(/[^Aa]/g, "");
  if (letters.length !== 2) return "Aa";
  const dominant = (letters.match(/A/g) || []).length;
  return dominant === 2 ? "AA" : dominant === 1 ? "Aa" : "aa";
}

/**
 * A two-parent, one-gene cross. Cells are ordered by the first parent's
 * alleles, so Aa × Aa reads AA, Aa, Aa, aa.
 */
function punnettSquare(parentA, parentB) {
  const a = normalizeGenotype(parentA);
  const b = normalizeGenotype(parentB);
  const cells = [];
  for (const left of [a[0], a[1]]) {
    for (const right of [b[0], b[1]]) {
      cells.push([left, right].sort().join(""));
    }
  }
  const counts = { AA: 0, Aa: 0, aa: 0 };
  for (const cell of cells) counts[cell] = (counts[cell] || 0) + 1;
  const total = cells.length;
  return {
    parentA: a,
    parentB: b,
    cells,
    counts,
    total,
    ratio: `${counts.AA}:${counts.Aa}:${counts.aa}`,
    dominant: counts.AA + counts.Aa,
    recessive: counts.aa,
  };
}

module.exports = {
  UNIT_CIRCLE,
  TRIG_IDENTITIES,
  CODON_TABLE,
  PUNNETT_GENOTYPES,
  aminoAcidNames,
  codonEntry,
  searchCodons,
  normalizeGenotype,
  punnettSquare,
};
