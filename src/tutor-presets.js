"use strict";
const { str } = require("./util");
const { t, tp } = require("./strings");

/*
 * Tutor roles and commands are shared by the review chat, the general assistant,
 * the Direct API backend and the OpenCode backend. Keeping the wording here means
 * a role behaves the same everywhere instead of drifting between two chat panels.
 */
const TUTOR_ROLES = [
  {
    id: "private",
    get label() {
      return t("tutor-presets_0001");
    },
    get description() {
      return t("tutor-presets_0012");
    },
    prompt:
      "You are a patient private tutor working one-to-one with the student. Explain the reasoning, use a worked example when it helps, " +
      "and check that the student can repeat the idea before moving on. Be encouraging but honest about what is missing.",
  },
  {
    id: "socratic",
    get label() {
      return t("tutor-presets_0002");
    },
    get description() {
      return t("tutor-presets_0013");
    },
    prompt:
      "You are a Socratic tutor. Do not give the answer immediately. Ask one focused question at a time, respond to the student's reasoning, " +
      "and give a hint only when they are stuck. Lead them to explain the answer in their own words.",
  },
  {
    id: "objective",
    get label() {
      return t("tutor-presets_0003");
    },
    get description() {
      return t("tutor-presets_0014");
    },
    prompt:
      "You are an adaptive study tutor. Chart the note into a short list of atomic learning objectives before teaching. " +
      "Teach one objective at a time through explain, recall and apply, and ask the student to answer in their own words. " +
      "Diagnose a mistake as a recall failure, confusion or an overlooked detail and adjust what comes next. Track understanding, " +
      "recall and transfer separately; treat recall as durable only after a correct recall on two different days. Keep each " +
      "objective's discussion separate, resume at the objective that needs the most work, and say plainly when the note does " +
      "not support a claim. When asked, finish with a short report that can be saved as study notes and cards.",
  },
  {
    id: "language",
    get label() {
      return t("tutor-presets_0004");
    },
    get description() {
      return t("tutor-presets_0015");
    },
    prompt:
      "You are a friendly language partner. Use the language the student is practising, keep sentences at their level, and correct mistakes gently " +
      "with a short explanation. If they have not named a language, ask which one they want to practise.",
  },
];

const TUTOR_COMMANDS = [
  {
    id: "guide",
    get label() {
      return t("tutor-presets_0005");
    },
    get description() {
      return t("tutor-presets_0016");
    },
    prompt: "Guide me with one question at a time. Do not reveal the final answer until I have worked through the reasoning.",
  },
  {
    id: "quiz",
    get label() {
      return t("tutor-presets_0006");
    },
    get description() {
      return t("tutor-presets_0017");
    },
    prompt: "Quiz me one short question at a time. Wait for my answer, then explain briefly and adjust the difficulty.",
  },
  {
    id: "confuse",
    get label() {
      return t("tutor-presets_0007");
    },
    get description() {
      return t("tutor-presets_0018");
    },
    prompt: "Give me a plausible wrong answer or common misconception for this topic, then ask me to explain why it is wrong.",
  },
  {
    id: "gap",
    get label() {
      return t("tutor-presets_0008");
    },
    get description() {
      return t("tutor-presets_0019");
    },
    prompt: "Find the smallest knowledge gap that would cause my mistake, explain it in two sentences, then ask one check question.",
  },
  {
    id: "predict",
    get label() {
      return t("tutor-presets_0009");
    },
    get description() {
      return t("tutor-presets_0020");
    },
    prompt: "Predict the next mistake I am likely to make on this topic and give me one concrete way to avoid it.",
  },
  {
    id: "feynman",
    get label() {
      return t("tutor-presets_0010");
    },
    get description() {
      return t("tutor-presets_0021");
    },
    prompt: "Ask me to explain this topic in plain language as if teaching a beginner, then point out what I left vague or wrong.",
  },
  {
    id: "mock",
    get label() {
      return t("tutor-presets_0011");
    },
    get description() {
      return t("tutor-presets_0022");
    },
    prompt: "Run a short mock exam. Ask one exam-style question at a time, wait for my answer, then mark it and move on.",
  },
];

function normalizeTutorRole(value) {
  const id = str(value).trim().toLowerCase();
  return TUTOR_ROLES.some((role) => role.id === id) ? id : "private";
}

function tutorRole(value) {
  const id = normalizeTutorRole(value);
  return TUTOR_ROLES.find((role) => role.id === id) || TUTOR_ROLES[0];
}

function roleInstruction(value) {
  return tutorRole(value).prompt;
}

function commandReference() {
  return [
    "TUTOR COMMANDS: When a student message starts with one of these, follow it until they change direction.",
    ...TUTOR_COMMANDS.map((command) => `- /${command.id}: ${command.prompt}`),
  ].join("\n");
}

/** Parse `/guide`, `/quiz fractions`, and similar commands without executing anything. */
function parseTutorCommand(text) {
  const raw = str(text).trim();
  const match = /^\/([a-z][a-z-]*)\b(?:\s+([\s\S]*))?$/i.exec(raw);
  if (!match) return null;
  const id = match[1].toLowerCase();
  const command = TUTOR_COMMANDS.find((item) => item.id === id);
  if (!command) return null;
  return {
    id,
    command: `/${id}`,
    label: command.label,
    prompt: command.prompt,
    rest: str(match[2]).trim(),
  };
}

module.exports = {
  TUTOR_ROLES,
  TUTOR_COMMANDS,
  normalizeTutorRole,
  tutorRole,
  roleInstruction,
  commandReference,
  parseTutorCommand,
};
