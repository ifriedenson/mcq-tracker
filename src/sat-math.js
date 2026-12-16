"use strict";
/*
 * SAT Math-style fenced blocks. A block contains one or more Solve, Inequality,
 * Line, System, Quadratic, Percent or Ratio commands. Everything is local and read-only.
 * Score prediction is deliberately not estimated: a scaled SAT score needs an
 * official curve, so this module only shows the mathematics.
 *
 *   ```sat-math
 *   Solve: 2x + 3 = 11
 *   Quadratic: x^2 - 5x + 6 = 0
 *   System: 2x + y = 7; x - y = 2
 *   Percent: 15% of 80
 *   Ratio: 3:4 = 9:x
 *   ```
 */
const { str } = require("./util");
const { t, tp } = require("./strings");

const COMMAND = /^(Solve|Equation|Inequality|System|Quadratic|Percent|Ratio|Line)\s*:\s*(.*)$/i;
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function clean(value) {
  return str(value).replace(/\s+/g, " ").trim();
}

function normalizeExpr(value) {
  return clean(value).replace(/[−–]/g, "-").replace(/[×·]/g, "*").replace(/²/g, "^2");
}

function isNumber(text) {
  return NUMBER.test(text);
}

function numberValue(text) {
  return isNumber(text) ? Number(text) : NaN;
}

function fmt(value) {
  if (!Number.isFinite(value)) return "undefined";
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

const KIND_KEY = {
  "Linear equation": "sat-math_0004",
  "Quadratic equation": "sat-math_0005",
  "System of equations": "sat-math_0006",
  Inequality: "sat-math_0007",
  Line: "sat-math_0008",
  Percent: "sat-math_0009",
  Ratio: "sat-math_0010",
};

function kindLabel(kind) {
  const key = KIND_KEY[kind];
  return key ? t(key) : String(kind); // i18n-allow-dynamic: kind selects its shipped label key
}

/** Parse `ax + by + c` into coefficients; reject powers, division and unknown letters. */
function parseSide(side, vars) {
  const text = normalizeExpr(side).replace(/\s+/g, "");
  if (!text || text.includes("/")) return null;
  const tokens = text.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;
  const out = { coef: {}, constant: 0 };
  for (const variable of vars) out.coef[variable] = 0;
  for (const token of tokens) {
    if (!token || token === "+" || token === "-" || token.includes("^")) return null;
    const variable = vars.find((name) => token.endsWith(name));
    if (variable) {
      const raw = token.slice(0, -variable.length).replace(/\*+$/, "");
      if (raw.includes("*") || raw.endsWith(".")) return null;
      const coef = raw === "" || raw === "+" ? 1 : raw === "-" ? -1 : numberValue(raw);
      if (!Number.isFinite(coef)) return null;
      out.coef[variable] += coef;
    } else {
      if (!isNumber(token)) return null;
      out.constant += Number(token);
    }
  }
  return out;
}

function splitEquation(equation) {
  const text = normalizeExpr(equation);
  const parts = text.split("=");
  return parts.length === 2 ? parts.map((part) => part.trim()) : null;
}

function invalid(kind, prompt, error) {
  return { valid: false, kind: kindLabel(kind), prompt, answer: "", steps: [], error };
}

function linearFromCoefficients(a, b, equation) {
  const prompt = clean(equation);
  if (a === 0) {
    if (b === 0) {
      return {
        valid: true,
        kind: t("sat-math_0004"),
        prompt,
        answer: t("sat-math_0011"),
        steps: [t("sat-math_0013", { prompt }), t("sat-math_0014")],
      };
    }
    return {
      valid: true,
      kind: t("sat-math_0004"),
      prompt,
      answer: t("sat-math_0012"),
      steps: [t("sat-math_0013", { prompt }), t("sat-math_0015")],
    };
  }
  const x = b / a;
  const steps = [t("sat-math_0013", { prompt }), t("sat-math_0016", { a: fmt(a), b: fmt(b) })];
  if (a !== 1) steps.push(t("sat-math_0017", { a: fmt(a), x: fmt(x) }));
  else steps.push(t("sat-math_0018", { x: fmt(x) }));
  return { valid: true, kind: t("sat-math_0004"), prompt, answer: `x = ${fmt(x)}`, steps };
}

function solveLinear(equation) {
  const parts = splitEquation(equation);
  if (!parts) return invalid("Linear equation", clean(equation), t("sat-math_0019"));
  const left = parseSide(parts[0], ["x"]);
  const right = parseSide(parts[1], ["x"]);
  if (!left || !right) return invalid("Linear equation", clean(equation), t("sat-math_0020"));
  return linearFromCoefficients(left.coef.x - right.coef.x, right.constant - left.constant, equation);
}

function solveInequality(input) {
  const prompt = clean(input).replace(/≤/g, "<=").replace(/≥/g, ">=");
  const match = prompt.match(/(<=|>=|<|>)/);
  if (!match) return invalid("Inequality", prompt, t("sat-math_0021"));
  const at = prompt.indexOf(match[1]);
  const left = parseSide(prompt.slice(0, at), ["x"]);
  const right = parseSide(prompt.slice(at + match[1].length), ["x"]);
  if (!left || !right) return invalid("Inequality", prompt, t("sat-math_0020"));
  const a = left.coef.x - right.coef.x;
  const b = right.constant - left.constant;
  let op = match[1];
  const steps = [t("sat-math_0013", { prompt }), t("sat-math_0022", { a: fmt(a), op, b: fmt(b) })];
  if (a === 0) {
    const holds = op === "<" ? 0 < b : op === "<=" ? 0 <= b : op === ">" ? 0 > b : 0 >= b;
    steps.push(t("sat-math_0023", { op, b: fmt(b), holds: holds ? t("sat-math_0065") : t("sat-math_0066") }));
    return { valid: true, kind: t("sat-math_0007"), prompt, answer: holds ? t("sat-math_0024") : t("sat-math_0012"), steps };
  }
  if (a < 0) {
    op = op === "<" ? ">" : op === "<=" ? ">=" : op === ">" ? "<" : "<=";
    steps.push(t("sat-math_0025"));
  }
  const x = b / a;
  steps.push(t("sat-math_0026", { a: fmt(a), op, x: fmt(x) }));
  return { valid: true, kind: t("sat-math_0007"), prompt, answer: `x ${op} ${fmt(x)}`, steps };
}

function solveLine(input) {
  const prompt = clean(input).replace(/^line\s*:\s*/i, "");
  const points = [...prompt.matchAll(/\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*\)/g)].map((match) => ({ x: Number(match[1]), y: Number(match[2]) }));
  if (points.length !== 2) return invalid("Line", prompt, t("sat-math_0027"));
  const [first, second] = points;
  if (first.x === second.x && first.y === second.y) return invalid("Line", prompt, t("sat-math_0028"));
  const steps = [t("sat-math_0013", { prompt })];
  if (first.x === second.x) {
    steps.push(t("sat-math_0029", { x: fmt(first.x) }));
    return { valid: true, kind: t("sat-math_0008"), prompt, answer: `x = ${fmt(first.x)}`, steps };
  }
  const slope = (second.y - first.y) / (second.x - first.x);
  const intercept = first.y - slope * first.x;
  steps.push(t("sat-math_0030", { y2: fmt(second.y), y1: fmt(first.y), x2: fmt(second.x), x1: fmt(first.x), slope: fmt(slope) }));
  steps.push(t("sat-math_0031", { x: fmt(first.x), y: fmt(first.y), slope: fmt(slope), intercept: fmt(intercept) }));
  let equation;
  if (slope === 0) equation = `y = ${fmt(intercept)}`;
  else {
    const m = slope === 1 ? "x" : slope === -1 ? "-x" : `${fmt(slope)}x`;
    equation = intercept === 0 ? `y = ${m}` : `y = ${m} ${intercept > 0 ? "+" : "-"} ${fmt(Math.abs(intercept))}`;
  }
  steps.push(t("sat-math_0032", { equation }));
  return { valid: true, kind: t("sat-math_0008"), prompt, answer: equation, steps };
}

/** Parse a quadratic side into ax² + bx + c. */
function parseQuadraticSide(side) {
  const text = normalizeExpr(side).replace(/\s+/g, "");
  if (!text || text.includes("/")) return null;
  const tokens = text.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;
  const out = { a: 0, b: 0, c: 0 };
  for (const token of tokens) {
    if (!token || token === "+" || token === "-") return null;
    if (token.includes("^")) {
      if (!/x\^2$/.test(token)) return null;
      const raw = token.slice(0, -3).replace(/\*+$/, "");
      const coef = raw === "" || raw === "+" ? 1 : raw === "-" ? -1 : numberValue(raw);
      if (!Number.isFinite(coef)) return null;
      out.a += coef;
    } else if (token.endsWith("x")) {
      const raw = token.slice(0, -1).replace(/\*+$/, "");
      const coef = raw === "" || raw === "+" ? 1 : raw === "-" ? -1 : numberValue(raw);
      if (!Number.isFinite(coef)) return null;
      out.b += coef;
    } else if (isNumber(token)) {
      out.c += Number(token);
    } else {
      return null;
    }
  }
  return out;
}

function solveQuadratic(equation) {
  const parts = splitEquation(equation);
  if (!parts) return invalid("Quadratic equation", clean(equation), t("sat-math_0033"));
  const left = parseQuadraticSide(parts[0]);
  const right = parseQuadraticSide(parts[1]);
  if (!left || !right) return invalid("Quadratic equation", clean(equation), t("sat-math_0034"));
  const a = left.a - right.a;
  const b = left.b - right.b;
  const c = left.c - right.c;
  const prompt = clean(equation);
  if (a === 0) return linearFromCoefficients(b, -c, equation);
  const d = b * b - 4 * a * c;
  const steps = [
    t("sat-math_0013", { prompt }),
    t("sat-math_0035", { a: fmt(a), b: fmt(b), c: fmt(c) }),
    t("sat-math_0036", { b: fmt(b), a: fmt(a), c: fmt(c), d: fmt(d) }),
  ];
  if (d < 0) {
    steps.push(t("sat-math_0037"));
    return { valid: true, kind: t("sat-math_0005"), prompt, answer: t("sat-math_0038"), steps };
  }
  if (d === 0) {
    const root = -b / (2 * a);
    steps.push(t("sat-math_0039", { root: fmt(root) }));
    return { valid: true, kind: t("sat-math_0005"), prompt, answer: `x = ${fmt(root)}`, steps };
  }
  const root1 = (-b - Math.sqrt(d)) / (2 * a);
  const root2 = (-b + Math.sqrt(d)) / (2 * a);
  steps.push(t("sat-math_0040", { negB: fmt(-b), d: fmt(d), twoA: fmt(2 * a) }));
  steps.push(t("sat-math_0041", { root1: fmt(root1), root2: fmt(root2) }));
  return { valid: true, kind: t("sat-math_0005"), prompt, answer: t("sat-math_0042", { root1: fmt(root1), root2: fmt(root2) }), steps };
}

function solveSystem(input) {
  const prompt = clean(input);
  const equations = prompt.split(";").map((part) => part.trim()).filter(Boolean);
  if (equations.length !== 2) return invalid("System of equations", prompt, t("sat-math_0043"));
  const parsed = [];
  for (const equation of equations) {
    const parts = splitEquation(equation);
    if (!parts) return invalid("System of equations", prompt, t("sat-math_0044", { equation }));
    const left = parseSide(parts[0], ["x", "y"]);
    const right = parseSide(parts[1], ["x", "y"]);
    if (!left || !right) return invalid("System of equations", prompt, t("sat-math_0045", { equation }));
    parsed.push({
      a: left.coef.x - right.coef.x,
      b: left.coef.y - right.coef.y,
      c: right.constant - left.constant,
      equation,
    });
  }
  const [first, second] = parsed;
  const det = first.a * second.b - second.a * first.b;
  const steps = [t("sat-math_0046", { equation: first.equation }), t("sat-math_0047", { equation: second.equation }), t("sat-math_0048", { a1: fmt(first.a), b2: fmt(second.b), a2: fmt(second.a), b1: fmt(first.b), det: fmt(det) })];
  if (det === 0) {
    steps.push(t("sat-math_0049"));
    return { valid: true, kind: t("sat-math_0006"), prompt, answer: t("sat-math_0050"), steps };
  }
  const x = (first.c * second.b - second.c * first.b) / det;
  const y = (first.a * second.c - second.a * first.c) / det;
  steps.push(t("sat-math_0051", { x: fmt(x) }));
  steps.push(t("sat-math_0052", { y: fmt(y) }));
  return { valid: true, kind: t("sat-math_0006"), prompt, answer: `x = ${fmt(x)}, y = ${fmt(y)}`, steps };
}

function solvePercent(input) {
  const prompt = clean(input);
  const match = prompt.match(/([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*%\s*(?:of)\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/i);
  if (!match) return invalid("Percent", prompt, t("sat-math_0053"));
  const rate = Number(match[1]);
  const base = Number(match[2]);
  const answer = (rate / 100) * base;
  return {
    valid: true,
    kind: t("sat-math_0009"),
    prompt,
    answer: fmt(answer),
    steps: [t("sat-math_0013", { prompt }), `${fmt(rate)}% = ${fmt(rate / 100)}.`, `${fmt(rate / 100)} × ${fmt(base)} = ${fmt(answer)}.`],
  };
}

function solveRatio(input) {
  const prompt = clean(input);
  const match = prompt.match(/^([^:]+):([^:]+)=([^:]+):([^:]+)$/);
  if (!match) return invalid("Ratio", prompt, t("sat-math_0054"));
  const parts = match.slice(1).map((part) => part.trim());
  const variableAt = parts.findIndex((part) => /^x$/i.test(part));
  if (variableAt < 0) return invalid("Ratio", prompt, t("sat-math_0055"));
  if (parts.filter((part) => /^x$/i.test(part)).length > 1) return invalid("Ratio", prompt, t("sat-math_0056"));
  const values = parts.map((part, index) => (index === variableAt ? NaN : numberValue(part)));
  if (values.some((value, index) => index !== variableAt && !Number.isFinite(value))) {
    return invalid("Ratio", prompt, t("sat-math_0057"));
  }
  const [a, b, c, d] = values;
  const coefficients = [d, c, b, a];
  const constants = [b * c, a * d, a * d, b * c];
  const coefficient = coefficients[variableAt];
  const constant = constants[variableAt];
  if (coefficient === 0) return invalid("Ratio", prompt, t("sat-math_0058"));
  const x = constant / coefficient;
  return {
    valid: true,
    kind: t("sat-math_0010"),
    prompt,
    answer: `x = ${fmt(x)}`,
    steps: [t("sat-math_0013", { prompt }), t("sat-math_0059", { a: fmt(a), d: fmt(d), b: fmt(b), c: fmt(c) }), t("sat-math_0060", { coefficient: fmt(coefficient), constant: fmt(constant), x: fmt(x) })],
  };
}

function detectKind(text) {
  if (/(<=|>=|<|>|≤|≥)/.test(text)) return "inequality";
  if (/;/.test(text)) return "system";
  if (/\^2/.test(text)) return "quadratic";
  if (/%/.test(text)) return "percent";
  if (/:/.test(text) && /=/.test(text)) return "ratio";
  return "linear";
}

function solveCommand(kind, input) {
  const text = clean(input);
  if (!text) return invalid("SAT Math", "", t("sat-math_0061"));
  const resolved = kind === "solve" || kind === "equation" ? detectKind(text) : kind;
  if (resolved === "inequality") return solveInequality(text);
  if (resolved === "line") return solveLine(text);
  if (resolved === "system") return solveSystem(text);
  if (resolved === "quadratic") return solveQuadratic(text);
  if (resolved === "percent") return solvePercent(text);
  if (resolved === "ratio") return solveRatio(text);
  return solveLinear(text);
}

function parseSatMath(source) {
  const lines = str(source).replace(/\r\n?/g, "\n").split("\n");
  const problems = [];
  const issues = [];
  let pending = null;
  const push = () => {
    if (!pending) return;
    const solved = solveCommand(pending.kind, pending.input);
    problems.push(solved);
    if (!solved.valid && solved.error) issues.push(solved.error);
    pending = null;
  };
  for (const line of lines) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    const match = text.match(COMMAND);
    if (match) {
      push();
      pending = { kind: match[1].toLowerCase(), input: match[2].trim() };
      continue;
    }
    if (!pending) {
      issues.push(t("sat-math_0062", { text: text.slice(0, 60) }));
      continue;
    }
    pending.input = pending.input ? `${pending.input}${pending.kind === "system" ? "; " : " "}${text}` : text;
  }
  push();
  if (!problems.length && !issues.length) issues.push(t("sat-math_0063"));
  return { problems, issues };
}

function normalizeSatMathSettings(value) {
  return { enabled: !value || value.enabled !== false };
}

function renderSatMathBlock(plugin, source, el) {
  if (plugin && typeof plugin.satMathEnabled === "function" && !plugin.satMathEnabled()) {
    el.createDiv({ cls: "qt-sat-math-issue", text: t("sat-math_0001") });
    return null;
  }
  const parsed = parseSatMath(source);
  const box = el.createDiv({ cls: "qt-sat-math" });
  box.createDiv({ cls: "qt-sat-math-title", text: t("sat-math_0002") });
  box.createDiv({
    cls: "qt-sat-math-meta",
    text: tp("sat-math_0003", parsed.problems.length),
  });
  for (const issue of parsed.issues.slice(0, 8)) box.createDiv({ cls: "qt-sat-math-issue", text: issue });
  for (const problem of parsed.problems) {
    const card = box.createDiv({ cls: "qt-sat-math-problem" });
    card.createDiv({ cls: "qt-sat-math-kind", text: problem.kind });
    card.createDiv({ cls: "qt-sat-math-prompt", text: problem.prompt });
    if (!problem.valid) {
      card.createDiv({ cls: "qt-sat-math-error", text: problem.error });
      continue;
    }
    card.createDiv({ cls: "qt-sat-math-answer", text: problem.answer });
    const steps = card.createDiv({ cls: "qt-sat-math-steps" });
    for (const step of problem.steps) steps.createDiv({ cls: "qt-sat-math-step", text: step });
  }
  return parsed;
}

module.exports = {
  normalizeSatMathSettings,
  parseSatMath,
  renderSatMathBlock,
  solveCommand,
  solveInequality,
  solveLine,
  solveLinear,
  solvePercent,
  solveQuadratic,
  solveRatio,
  solveSystem,
};
