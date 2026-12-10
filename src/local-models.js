"use strict";
/*
 * Setup guidance for offline local model servers.
 *
 * The plugin does not bundle a model or a runtime. These are OpenAI-compatible
 * servers the user runs on the same computer; once the model is on disk the
 * chat works with the network off. Nothing here makes a request.
 */
const { str } = require("./util");
const { t } = require("./strings");

const LOCAL_GUIDES = {
  ollama: {
    title: "Ollama",
    baseUrl: "http://localhost:11434/v1",
    commands: ["ollama pull gemma4:12b", "ollama run gemma4:12b"],
    get steps() {
      return [t("local-models_0001"), t("local-models_0002"), t("local-models_0003")];
    },
    get notes() {
      return [t("local-models_0004"), t("local-models_0005")];
    },
  },
  lmstudio: {
    title: "LM Studio",
    baseUrl: "http://localhost:1234/v1",
    commands: ["lms server start"],
    get steps() {
      return [t("local-models_0006"), t("local-models_0007"), t("local-models_0008")];
    },
    get notes() {
      return [t("local-models_0009")];
    },
  },
  llamacpp: {
    title: "llama.cpp server",
    baseUrl: "http://localhost:9931/v1",
    commands: ["llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 --port 9931"],
    get steps() {
      return [t("local-models_0010"), t("local-models_0011"), t("local-models_0012")];
    },
    get notes() {
      return [t("local-models_0013")];
    },
  },
  jan: {
    title: "Jan",
    baseUrl: "http://127.0.0.1:1337/v1",
    commands: [],
    get steps() {
      return [t("local-models_0014"), t("local-models_0015"), t("local-models_0016")];
    },
    get notes() {
      return [t("local-models_0017")];
    },
  },
};

function isLocalProvider(id) {
  return !!LOCAL_GUIDES[str(id).trim()];
}

function localProviderIds() {
  return Object.keys(LOCAL_GUIDES);
}

/** Plain text for the settings hint, with no markup and no request. */
function localModelGuide(provider) {
  const key = str(provider).trim();
  const guide = LOCAL_GUIDES[key];
  if (!guide) {
    return {
      ok: false,
      provider: key,
      title: "",
      baseUrl: "",
      commands: [],
      steps: [],
      notes: [],
      description: t("local-models_0021"),
    };
  }
  const description = [
    t("local-models_0018", { title: guide.title, baseUrl: guide.baseUrl }),
    t("local-models_0019"),
    ...guide.steps,
    ...(guide.commands.length ? [t("local-models_0020", { commands: guide.commands.join("  ·  ") })] : []),
    ...guide.notes,
  ].join(" ");
  return {
    ok: true,
    provider: key,
    title: guide.title,
    baseUrl: guide.baseUrl,
    commands: guide.commands.slice(),
    steps: guide.steps.slice(),
    notes: guide.notes.slice(),
    description,
  };
}

module.exports = {
  LOCAL_GUIDES,
  get LOCAL_MODEL_NOTES() {
    return [t("local-models_0022"), t("local-models_0023"), t("local-models_0024")];
  },
  isLocalProvider,
  localModelGuide,
  localProviderIds,
};
