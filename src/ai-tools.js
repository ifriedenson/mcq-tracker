"use strict";
/*
 * Allow-listed tools for the Direct AI agent.
 *
 * The model never receives file access. It can only propose a small set of
 * actions in a fenced `mcqtool` block. The plugin validates each proposal,
 * shows it in a review window, and only then writes through the same guards as
 * the rest of AI generation.
 */
const { str } = require("./util");
const { t } = require("./strings");

const TOOL_NAMES = ["create_question", "create_card", "update_section"];
const SAFE_HEADINGS = ["stimulus", "question", "answer choices", "answer", "explanation", "my notes", "front", "back", "notes"];

function toolProtocol() {
  return [
    "Direct API agent mode uses an allow-listed tool protocol. You cannot read or write files directly.",
    "When the learner asks you to create or change study material, reply normally and include one fenced block per action:",
    "```mcqtool",
    '{"tool":"create_question","question":"...","choices":["...","..."],"answer":"B","explanation":"...","course":"...","skill":"...","difficulty":"medium"}',
    "```",
    'For a flashcard use {"tool":"create_card","front":"...","back":"...","deck":"...","course":"..."}.',
    'To replace one existing section use {"tool":"update_section","path":"Folder/Note.md","heading":"My Notes","content":"..."}.',
    "Allowed headings are Stimulus, Question, Answer Choices, Answer, Explanation, My Notes, Front, Back and Notes.",
    "Only propose an action the learner asked for. Never propose tracking properties, frontmatter, deletions or shell commands. The learner reviews every action before anything is written.",
  ].join("\n");
}

function fencedBlocks(text) {
  const out = [];
  const re = /```(?:mcqtool|json:mcqtool)[ \t]*\r?\n([\s\S]*?)```/gi;
  let match;
  while ((match = re.exec(String(text || ""))) !== null) out.push(match[1].trim());
  return out;
}

function asChoices(value) {
  if (Array.isArray(value)) return value.map((item) => str(item).trim()).filter(Boolean).slice(0, 8);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .map((key) => str(value[key]).trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  return [];
}

function normalizeAnswer(value, choices) {
  const answer = str(value).trim();
  if (!answer) return "";
  if (/^[A-H]$/i.test(answer)) return answer.toUpperCase();
  const index = choices.findIndex((choice) => choice.toLowerCase() === answer.toLowerCase());
  return index >= 0 ? "ABCDEFGH"[index] : answer;
}

function normalizeProposal(raw) {
  const item = raw && typeof raw === "object" ? raw : {};
  const tool = str(item.tool || item.action || item.type).trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!TOOL_NAMES.includes(tool)) return { ok: false, error: t("ai-tools_0008", { tool: tool || t("ai-tools_0009") }) };

  if (tool === "create_question") {
    const question = str(item.question || item.stem).trim();
    const choices = asChoices(item.choices);
    const answer = normalizeAnswer(item.answer, choices);
    if (question.length < 5) return { ok: false, error: t("ai-tools_0001") };
    if (choices.length < 2) return { ok: false, error: t("ai-tools_0002") };
    if (!answer) return { ok: false, error: t("ai-tools_0003") };
    return {
      ok: true,
      proposal: {
        tool,
        question,
        choices,
        answer,
        explanation: str(item.explanation).trim(),
        course: str(item.course).trim(),
        skill: str(item.skill).trim(),
        difficulty: ["easy", "medium", "hard"].includes(str(item.difficulty).trim().toLowerCase()) ? str(item.difficulty).trim().toLowerCase() : "",
      },
    };
  }

  if (tool === "create_card") {
    const front = str(item.front || item.prompt).trim();
    const back = str(item.back || item.answer).trim();
    if (!front || !back) return { ok: false, error: t("ai-tools_0004") };
    return {
      ok: true,
      proposal: {
        tool,
        front,
        back,
        deck: str(item.deck).trim(),
        course: str(item.course).trim(),
      },
    };
  }

  const path = str(item.path).trim().replace(/\\/g, "/").replace(/^\/+/, "");
  const heading = str(item.heading).trim();
  const content = str(item.content).trim();
  if (!path || !/\.md$/i.test(path)) return { ok: false, error: t("ai-tools_0005") };
  if (!SAFE_HEADINGS.includes(heading.toLowerCase())) return { ok: false, error: t("ai-tools_0010", { heading }) };
  if (!content) return { ok: false, error: t("ai-tools_0006") };
  return { ok: true, proposal: { tool, path, heading, content } };
}

function parseToolProposals(reply) {
  const proposals = [];
  const errors = [];
  for (const block of fencedBlocks(reply)) {
    let parsed;
    try {
      parsed = JSON.parse(block);
    } catch (e) {
      errors.push(t("ai-tools_0007"));
      continue;
    }
    const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.actions) ? parsed.actions : [parsed];
    for (const raw of list) {
      const result = normalizeProposal(raw);
      if (result.ok) proposals.push(result.proposal);
      else errors.push(result.error);
    }
  }
  return { proposals, errors };
}

function proposalPreview(proposal) {
  const p = proposal || {};
  if (p.tool === "create_question") {
    return [
      t("ai-tools_0013", { question: p.question }),
      ...p.choices.map((choice, index) => t("ai-tools_0014", { letter: "ABCDEFGH"[index], choice })),
      t("ai-tools_0015", { answer: p.answer }),
      p.explanation ? t("ai-tools_0016", { explanation: p.explanation }) : "",
      [p.course, p.skill, p.difficulty].filter(Boolean).join(" · "),
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (p.tool === "create_card") return [t("ai-tools_0017", { front: p.front }), t("ai-tools_0018", { back: p.back }), [p.deck, p.course].filter(Boolean).join(" · ")].filter(Boolean).join("\n").trim();
  return [t("ai-tools_0019", { path: p.path }), t("ai-tools_0020", { heading: p.heading }), "", p.content].join("\n");
}

/** Replace exactly one safe body section. Frontmatter and other sections are untouched. */
function replaceSection(text, heading, content) {
  const source = String(text || "");
  const name = str(heading).trim();
  if (!SAFE_HEADINGS.includes(name.toLowerCase())) throw new Error(t("ai-tools_0011", { name }));
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^##[ \\t]+${escaped}[ \\t]*\\r?\\n)([\\s\\S]*?)(?=^##[ \\t]+|(?![\\s\\S]))`, "mi");
  if (!re.test(source)) throw new Error(t("ai-tools_0012", { name }));
  return source.replace(re, (_match, head) => `${head}\n${str(content).trim()}\n\n`);
}

module.exports = {
  SAFE_HEADINGS,
  TOOL_NAMES,
  normalizeProposal,
  parseToolProposals,
  proposalPreview,
  replaceSection,
  toolProtocol,
};
