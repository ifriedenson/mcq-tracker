"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const chatBudget = require("./chat-budget");
const chatPricing = require("./chat-pricing");
const { t, tp } = require("./strings");
const {
  QUIZ_LANGUAGES,
  QUIZ_TYPES,
  MAX_BRIEF_CHARS,
  MAX_PASTE_CHARS,
  MAX_PDF_SOURCES,
  normalizeQuizGenerator,
  quizLanguageLabel,
} = require("./quiz-generator");

const SOURCE_OPTIONS = [
  {
    id: "notes",
    get label() { return t("quiz-generator-modal_0001"); },
    get hint() { return t("quiz-generator-modal_hint_notes"); },
  },
  {
    id: "prompt",
    get label() { return t("quiz-generator-modal_0002"); },
    get hint() { return t("quiz-generator-modal_hint_prompt"); },
  },
  {
    id: "pdfs",
    get label() { return t("quiz-generator-modal_0003"); },
    get hint() { return t("quiz-generator-modal_hint_pdfs"); },
  },
  {
    id: "paste",
    get label() { return t("quiz-generator-modal_0004"); },
    get hint() { return t("quiz-generator-modal_hint_paste"); },
  },
];

function sourceOption(mode) {
  return SOURCE_OPTIONS.find((option) => option.id === mode) || SOURCE_OPTIONS[0];
}

/** Drafts kept in "mark" mode whose blind check chose a different answer. */
function disputedDrafts(items) {
  return (Array.isArray(items) ? items : []).filter(
    (item) => item && item.verification && item.verification.status === "mismatch" && !item.verification.drop
  ).length;
}

/** A short, honest description of what a prepared draft will send. */
function sourceSummary(source) {
  const s = source || {};
  const retrieval = s.retrieval || {};
  if (retrieval.mode === "pdf-pages") {
    const pages = Number(retrieval.pages) || 0;
    const base = tp("quiz-generator-modal_src_pdfs", Number(s.count) || 0, { pages: tp("quiz-generator-modal_src_pages", pages, { n: pages }), chars: Number(s.chars || 0).toLocaleString() });
    const skipped = Array.isArray(s.skipped) ? s.skipped.length : 0;
    return skipped ? `${base}; ${tp("quiz-generator-modal_src_skipped", skipped, { n: skipped })}` : base;
  }
  if (retrieval.mode === "pasted-text") {
    return t("quiz-generator-modal_src_pasted", { chars: Number(s.chars || 0).toLocaleString() });
  }
  if (retrieval.mode === "model-knowledge") {
    return t("quiz-generator-modal_src_brief");
  }
  const passages = Number(retrieval.passages) || 0;
  return tp("quiz-generator-modal_src_notes", Number(s.count) || 0, { from: passages ? tp("quiz-generator-modal_src_from", passages, { n: passages }) : "" });
}

/** The exact PDFs that were left out, with the readable reason, for the preview. */
function skippedPdfDetail(source) {
  const skipped = Array.isArray(source && source.skipped) ? source.skipped : [];
  if (!skipped.length) return "";
  const details = skipped.map((item) => `${str(item.path) || t("quiz-generator-modal_pdf_fallback")}: ${str(item.reason) || t("quiz-generator-modal_noread")}`).join("; ");
  return tp("quiz-generator-modal_skipped", skipped.length, { details });
}

/** Choose a source, ask for a kind of question, preview, then write. */
class QuizGeneratorModal extends QtModal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone || (() => {});
    this.config = normalizeQuizGenerator(plugin.settings.quizGenerator);
    this.sourceMode = this.config.sourceMode;
    this.folderText = this.config.folders.join(", ");
    this.brief = this.config.brief || "";
    this.pdfPaths = this.config.pdfPaths.slice();
    this.pasteText = "";
    this.count = this.config.count;
    this.language = this.config.language;
    this.types = this.config.types.slice();
    this.prepared = null;
    this.generated = null;
    this.busy = false;
    this.busyLabel = "";
    this.error = "";
  }

  onOpen() {
    this.modalEl.addClass("qt-transcript-modal");
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("quiz-generator-modal_0005") });
    el.createEl("p", {
      cls: "qt-hint",
      text: t("quiz-generator-modal_0006"),
    });
    if (!this.plugin.settings.ai.enabled) {
      el.createEl("p", { cls: "qt-hint", text: t("quiz-generator-modal_0007") });
    }
    if (this.error) el.createEl("p", { cls: "qt-error", text: this.error });
    if (this.generated && this.generated.items.length) return this.renderPreview(el);
    if (this.busy) {
      el.createEl("p", { cls: "qt-hint", text: this.busyLabel || t("quiz-generator-modal_0050", { language: quizLanguageLabel(this.language) }) });
      return;
    }
    if (this.prepared) return this.renderEstimate(el);

    const sourceField = el.createDiv({ cls: "qt-field" });
    sourceField.createEl("label", { text: t("quiz-generator-modal_0008") });
    const source = sourceField.createEl("select", { cls: "qt-select", attr: { "aria-label": t("quiz-generator-modal_0009") } });
    for (const option of SOURCE_OPTIONS) source.createEl("option", { value: option.id, text: option.label });
    source.value = this.sourceMode;
    source.addEventListener("change", () => {
      this.sourceMode = source.value;
      this.error = "";
      this.render();
    });
    sourceField.createDiv({ cls: "qt-hint", text: sourceOption(this.sourceMode).hint });

    const briefField = el.createDiv({ cls: "qt-field" });
    briefField.createEl("label", { text: this.sourceMode === "prompt" ? t("quiz-generator-modal_0052") : t("quiz-generator-modal_0053") });
    const brief = briefField.createEl("textarea", {
      attr: {
        placeholder: t("quiz-generator-modal_0010"),
        "aria-label": t("quiz-generator-modal_0011"),
        rows: "2",
        maxlength: String(MAX_BRIEF_CHARS),
      },
    });
    brief.value = this.brief;
    brief.addEventListener("input", () => (this.brief = brief.value));
    briefField.createDiv({
      cls: "qt-hint",
      text: t("quiz-generator-modal_0012"),
    });

    if (this.sourceMode === "notes") {
      const folders = el.createDiv({ cls: "qt-field" });
      folders.createEl("label", { text: t("quiz-generator-modal_0013") });
      const folderInput = folders.createEl("input", { type: "text", attr: { placeholder: t("quiz-generator-modal_0014"), "aria-label": t("quiz-generator-modal_0015") } });
      folderInput.value = this.folderText;
      folderInput.addEventListener("input", () => (this.folderText = folderInput.value));
    }

    if (this.sourceMode === "pdfs") this.renderPdfPicker(el);
    if (this.sourceMode === "paste") this.renderPasteBox(el);

    const row = el.createDiv({ cls: "qt-row" });
    const countWrap = row.createDiv({ cls: "qt-field qt-grow" });
    countWrap.createEl("label", { text: t("quiz-generator-modal_0016") });
    const count = countWrap.createEl("select", { cls: "qt-select" });
    count.setAttribute("aria-label", t("quiz-generator-modal_0054"));
    for (const n of [5, 8, 10, 12, 15, 20]) count.createEl("option", { value: String(n), text: t("quiz-generator-modal_0017", { n }) });
    count.value = String(this.count);
    count.addEventListener("change", () => (this.count = Number(count.value)));

    const languageWrap = row.createDiv({ cls: "qt-field qt-grow" });
    languageWrap.createEl("label", { text: t("quiz-generator-modal_0018") });
    const language = languageWrap.createEl("select", { cls: "qt-select" });
    language.setAttribute("aria-label", t("quiz-generator-modal_0038"));
    for (const name of QUIZ_LANGUAGES) language.createEl("option", { value: name, text: quizLanguageLabel(name) });
    language.value = this.language;
    language.addEventListener("change", () => (this.language = language.value));

    const types = el.createDiv({ cls: "qt-field" });
    types.createEl("label", { text: t("quiz-generator-modal_0019") });
    for (const type of QUIZ_TYPES) {
      const label = types.createEl("label", { cls: "qt-check" });
      const box = label.createEl("input", { type: "checkbox", attr: { "aria-label": type.label } });
      box.checked = this.types.includes(type.id);
      box.addEventListener("change", () => {
        this.types = this.types.includes(type.id) ? this.types.filter((id) => id !== type.id) : [...this.types, type.id];
      });
      label.createSpan({ text: t("quiz-generator-modal_0051", { label: type.label }) });
    }

    el.createDiv({
      cls: "qt-hint",
      text: t("quiz-generator-modal_0020"),
    });
    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("quiz-generator-modal_0021"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const go = actions.createEl("button", { text: t("quiz-generator-modal_0022"), cls: "mod-cta qt-grow" });
    go.disabled = !this.plugin.settings.ai.enabled;
    go.addEventListener("click", () => this.prepare());
  }

  renderPdfPicker(el) {
    const pdfs = this.app.vault.getFiles().filter((file) => /\.pdf$/i.test(file.path || file.name || ""));
    const field = el.createDiv({ cls: "qt-field" });
    field.createEl("label", { text: t("quiz-generator-modal_0023", { MAX_PDF_SOURCES }) });
    const select = field.createEl("select", { cls: "qt-select", attr: { "aria-label": t("quiz-generator-modal_0024") } });
    select.createEl("option", { value: "", text: pdfs.length ? t("quiz-generator-modal_0055") : t("quiz-generator-modal_0056") });
    for (const file of pdfs.slice(0, 100)) select.createEl("option", { value: file.path, text: file.path });
    select.addEventListener("change", () => {
      const path = select.value;
      if (!path) return;
      if (this.pdfPaths.includes(path)) {
        this.error = t("quiz-generator-modal_0057");
      } else if (this.pdfPaths.length >= MAX_PDF_SOURCES) {
        this.error = t("quiz-generator-modal_0058", { max: MAX_PDF_SOURCES });
      } else {
        this.pdfPaths.push(path);
        this.error = "";
      }
      this.render();
    });
    if (this.pdfPaths.length) {
      const list = field.createDiv({ cls: "qt-imp-list" });
      for (const path of this.pdfPaths) {
        const row = list.createDiv({ cls: "qt-row" });
        row.createSpan({ cls: "qt-grow", text: path });
        const remove = row.createEl("button", { text: t("quiz-generator-modal_0025"), attr: { "aria-label": t("quiz-generator-modal_0026", { path }) } });
        remove.addEventListener("click", () => {
          this.pdfPaths = this.pdfPaths.filter((item) => item !== path);
          this.error = "";
          this.render();
        });
      }
    } else {
      field.createDiv({ cls: "qt-hint", text: t("quiz-generator-modal_0027") });
    }
    field.createDiv({ cls: "qt-hint", text: t("quiz-generator-modal_0028") });
  }

  renderPasteBox(el) {
    const field = el.createDiv({ cls: "qt-field" });
    field.createEl("label", { text: t("quiz-generator-modal_0029") });
    const box = field.createEl("textarea", {
      attr: {
        placeholder: t("quiz-generator-modal_0030"),
        "aria-label": t("quiz-generator-modal_0031"),
        rows: "7",
        maxlength: String(MAX_PASTE_CHARS),
      },
    });
    box.value = this.pasteText;
    box.addEventListener("input", () => (this.pasteText = box.value));
    field.createDiv({ cls: "qt-hint", text: t("quiz-generator-modal_0039", { max: MAX_PASTE_CHARS.toLocaleString() }) });
  }

  renderEstimate(el) {
    const p = this.prepared;
    const est = p.estimate || {};
    el.createEl("h4", { text: t("quiz-generator-modal_0032") });
    el.createDiv({
      cls: "qt-hint",
      text: t("quiz-generator-modal_0040", { model: p.model || t("quiz-generator-modal_0041"), source: sourceSummary(p.source) }),
    });
    const skipped = skippedPdfDetail(p.source);
    if (skipped) el.createDiv({ cls: "qt-hint", text: skipped });
    if (est.ok) {
      el.createDiv({
        cls: "qt-hint qt-chat-cost-line",
        text: t("quiz-generator-modal_0042", { total: chatPricing.formatUsd(est.total), input: chatPricing.formatUsd(est.inputCost), output: chatPricing.formatUsd(est.outputCost) }),
      });
      el.createDiv({
        cls: "qt-hint",
        text: t("quiz-generator-modal_0043", { input: chatBudget.formatTokenCount(est.inputTokens), output: chatBudget.formatTokenCount(est.outputTokens) }),
      });
    } else {
      el.createDiv({
        cls: "qt-hint",
        text: t("quiz-generator-modal_0044", { model: p.model || t("quiz-generator-modal_0045"), input: chatBudget.formatTokenCount(est.inputTokens || 0), output: chatBudget.formatTokenCount(est.outputTokens || 0) }),
      });
    }
    el.createDiv({
      cls: "qt-hint",
      text: t("quiz-generator-modal_0033"),
    });
    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("quiz-generator-modal_0034"), cls: "qt-grow" }).addEventListener("click", () => {
      this.prepared = null;
      this.render();
    });
    actions.createEl("button", { text: t("quiz-generator-modal_0035"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.send());
  }

  renderPreview(el) {
    const g = this.generated;
    el.createEl("h4", { text: tp("quiz-generator-modal_ready", g.items.length, { n: g.items.length }) });
    const list = el.createEl("ul", { cls: "qt-extract-preview" });
    for (const item of g.items.slice(0, 20)) {
      const type = item.questionType === "multi" ? t("quiz-generator-modal_type_multi") : item.questionType === "true_false" ? t("quiz-generator-modal_type_tf") : t("quiz-generator-modal_type_mcq");
      list.createEl("li", { text: t("quiz-generator-modal_draft_item", { question: item.question, type, answer: item.answer }) });
    }
    if (g.items.length > 20) el.createEl("p", { cls: "qt-hint", text: t("quiz-generator-modal_more", { rest: g.items.length - 20 }) });
    el.createDiv({ cls: "qt-hint", text: t("quiz-generator-modal_drafted", { source: sourceSummary(g.source), language: quizLanguageLabel(g.language) }) });
    const check = g.verification || {};
    if (Number(check.checked) > 0) {
      const parts = [tp("quiz-generator-modal_checks", Number(check.checked), { n: Number(check.checked) })];
      const review = disputedDrafts(g.items);
      if (review > 0) parts.push(tp("quiz-generator-modal_disputed", review, { n: review }));
      if (Number(check.dropped) > 0)
        parts.push(tp("quiz-generator-modal_dropped", Number(check.dropped), { n: Number(check.dropped) }));
      el.createDiv({ cls: "qt-hint", text: parts.join(" · ") + "." });
    }
    const skipped = skippedPdfDetail(g.source);
    if (skipped) el.createDiv({ cls: "qt-hint", text: skipped });
    const actions = el.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("quiz-generator-modal_0036"), cls: "qt-grow" }).addEventListener("click", () => {
      this.generated = null;
      this.prepared = null;
      this.render();
    });
    actions.createEl("button", { text: t("quiz-generator-modal_0037"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.write());
  }

  async prepare() {
    if (this.busy) return;
    this.error = "";
    if (this.sourceMode === "prompt" && !str(this.brief).trim()) {
      this.error = t("quiz-generator-modal_0046");
      this.render();
      return;
    }
    if (this.sourceMode === "pdfs" && !this.pdfPaths.length) {
      this.error = t("quiz-generator-modal_0047");
      this.render();
      return;
    }
    if (this.sourceMode === "paste" && !str(this.pasteText).trim()) {
      this.error = t("quiz-generator-modal_0048");
      this.render();
      return;
    }
    this.busy = true;
    this.busyLabel = t("quiz-generator-modal_0049");
    this.prepared = null;
    this.render();
    try {
      const config = normalizeQuizGenerator({
        sourceMode: this.sourceMode,
        folders: this.folderText.split(","),
        count: this.count,
        language: this.language,
        brief: this.brief,
        types: this.types,
        pdfPaths: this.pdfPaths,
      });
      this.plugin.settings.quizGenerator = config;
      await this.plugin.save();
      this.prepared = await this.plugin.prepareQuizGeneration({ ...config, paste: this.pasteText });
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("quiz-generator-modal_0061");
    }
    this.busy = false;
    this.busyLabel = "";
    this.render();
  }

  async send() {
    if (this.busy || !this.prepared) return;
    this.busy = true;
    this.busyLabel = t("quiz-generator-modal_0050", { language: quizLanguageLabel(this.language) });
    this.error = "";
    this.render();
    try {
      this.generated = await this.plugin.generateQuizFromNotes(this.prepared.config, this.prepared);
      if (!this.generated.items.length) this.error = t("quiz-generator-modal_0059");
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("quiz-generator-modal_0060");
    }
    this.busy = false;
    this.busyLabel = "";
    this.render();
  }

  async write() {
    if (this.busy || !this.generated) return;
    this.busy = true;
    this.render();
    try {
      const result = await this.plugin.createQuickAddQuestions(this.generated.items, {
        folder: this.plugin.settings.questionFolder,
        ai: true,
        model: this.generated.model,
        summary: t("quiz-generator-modal_0062"),
      });
      const made = result.created || 0;
      const review = disputedDrafts(this.generated.items);
      const flagged = made && review ? t("quiz-generator-modal_0065", { review }) : "";
      new Notice(made ? tp("quiz-generator-modal_0063", made, { flagged }) : t("quiz-generator-modal_0064"), 6000);
      this.close();
      this.onDone(result);
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("quiz-generator-modal_0066");
      this.busy = false;
      this.render();
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { QuizGeneratorModal, sourceSummary };
