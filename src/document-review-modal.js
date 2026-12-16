"use strict";
const { QtModal } = require("./a11y");
/*
 * Classify a text document locally, show the evidence, and route the same file
 * into the existing course-notes or question importer after the user confirms.
 * This modal never writes notes itself.
 */
const { Modal, Setting, TFile } = require("obsidian");
const { DOCUMENT_EXTENSIONS, documentBaseName, documentKind, documentLabel, extensionOf } = require("./documents");
const { readDocumentSource, readPagesForSource } = require("./document-source");
const { DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES, classifyDocument } = require("./document-classify");
const { str } = require("./util");
const { t, tp } = require("./strings");

class DocumentReviewModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.file = (options && options.file) || null;
    this.vaultDoc = (options && options.vaultDoc) || "";
    this.source = null;
    this.pages = [];
    this.result = null;
    this.choice = "auto";
  }

  onOpen() {
    this.modalEl.addClass("qt-import-modal");
    this.renderSetup();
  }

  renderSetup() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("document-review-modal_0007") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("document-review-modal_0008"),
    });
    const docs = this.app.vault.getFiles().filter((f) => documentKind(f.path || f.name));
    const picked = new Setting(el).setName(t("document-review-modal_0002")).setDesc(this.file ? this.file.name : this.vaultDoc || t("document-review-modal_0009"));
    const input = createEl("input", { type: "file", attr: { accept: DOCUMENT_EXTENSIONS.map((e) => `.${e}`).join(",") } });
    input.hidden = true;
    input.addEventListener("change", () => {
      this.file = input.files && input.files[0] ? input.files[0] : null;
      if (this.file) {
        this.vaultDoc = "";
        picked.setDesc(this.file.name);
      }
    });
    picked.addButton((b) => b.setButtonText(t("document-review-modal_0003")).onClick(() => input.click()));
    if (docs.length) {
      new Setting(el).setName(t("document-review-modal_0004")).addDropdown((d) => {
        d.addOption("", t("document-review-modal_0001"));
        for (const f of docs) d.addOption(f.path, f.path);
        d.setValue(this.vaultDoc).onChange((v) => {
          this.vaultDoc = v;
          if (v) {
            this.file = null;
            picked.setDesc(v);
          }
        });
      });
    }
    el.createEl("p", {
      cls: "qt-hint",
      text: t("document-review-modal_0009"),
    });
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("document-review-modal_0010"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    row.createEl("button", { text: t("document-review-modal_0011"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.analyze());
  }

  async readSource() {
    return readDocumentSource(this.app, { file: this.file, vaultDoc: this.vaultDoc });
  }

  async analyze() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("document-review-modal_0012") });
    const status = el.createDiv({ cls: "qt-hint", text: t("document-review-modal_0013") });
    try {
      const src = await this.readSource();
      if (!src.kind) {
        const extLabel = src.ext || t("document-review-modal_0028");
        throw new Error(t("document-review-modal_0027", { ext: extLabel }));
      }
      status.setText(t("document-review-modal_0029", { label: documentLabel(`${src.name}.${src.ext}`) }));
      const read = await readPagesForSource(src, "", (message) => status.setText(message));
      const pages = (read.pages || []).filter((page) => str(page.text).trim());
      if (!pages.length) throw new Error(t("document-review-modal_0030"));
      this.source = src;
      this.pages = pages;
      this.result = classifyDocument(pages);
      this.choice = "auto";
      this.renderResult();
    } catch (e) {
      el.empty();
      el.createEl("h3", { text: t("document-review-modal_0014") });
      el.createEl("p", { cls: "qt-error", text: str(e && e.message) || t("document-review-modal_0031") });
      const row = el.createDiv({ cls: "qt-row" });
      row.createEl("button", { text: t("document-review-modal_0015"), cls: "qt-grow" }).addEventListener("click", () => this.renderSetup());
      row.createEl("button", { text: t("document-review-modal_0016"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    }
  }

  renderResult() {
    const el = this.contentEl;
    const result = this.result;
    const source = this.source;
    const kind = this.choice === "auto" ? result.kind : this.choice;
    const label = DOCUMENT_TYPE_LABELS[kind] || result.label;
    el.empty();
    el.createEl("h3", { text: source.name });
    const badge = el.createDiv({ cls: "qt-doc-badge" });
    badge.createSpan({ cls: `qt-doc-kind qt-doc-kind-${kind}`, text: label });
    const howLabel = this.choice === "auto" ? t("document-review-modal_0033") : t("document-review-modal_0034");
    badge.createSpan({ cls: "qt-hint", text: t("document-review-modal_0032", { confidence: result.confidence, how: howLabel }) });
    el.createEl("p", {
      text: tp("document-review-modal_0035", result.counts.pages, {
        chars: result.counts.chars.toLocaleString(),
        choices: result.counts.choices,
        questions: result.counts.questions,
      }),
    });
    if (result.reasons.length) {
      el.createEl("p", { cls: "qt-hint", text: t("document-review-modal_0017") });
      const list = el.createEl("ul", { cls: "qt-doc-reasons" });
      for (const reason of result.reasons) list.createEl("li", { text: reason });
    }
    if (result.pageResults && result.pageResults.length > 1) {
      const table = el.createEl("table", { cls: "qt-doc-pages" });
      const head = table.createEl("tr");
      head.createEl("th", { text: t("document-review-modal_0018") });
      head.createEl("th", { text: t("document-review-modal_0019") });
      for (const page of result.pageResults) {
        const row = table.createEl("tr");
        row.createEl("td", { text: String(page.n) });
        row.createEl("td", { text: DOCUMENT_TYPE_LABELS[page.kind] || page.kind });
      }
    }

    new Setting(el)
      .setName(t("document-review-modal_0005"))
      .setDesc(t("document-review-modal_0006"))
      .addDropdown((d) => {
        d.addOption("auto", t("document-review-modal_0036", { label: result.label }));
        for (const type of DOCUMENT_TYPES) d.addOption(type, DOCUMENT_TYPE_LABELS[type]);
        d.setValue(this.choice).onChange((value) => {
          this.choice = value;
          this.renderResult();
        });
      });

    const aiReady = this.plugin.settings.ai.enabled;
    const canImportQuestions = !this.plugin.moduleOff("mcq");
    if (kind === "mcq" || kind === "mixed") {
      if (!aiReady) {
        el.createEl("p", {
          cls: "qt-hint",
          text: t("document-review-modal_0020"),
        });
      } else if (this.plugin.moduleOff("mcq")) {
        el.createEl("p", { cls: "qt-hint", text: t("document-review-modal_0021") });
      }
    }
    if (kind === "frq") {
      el.createEl("p", { cls: "qt-hint", text: t("document-review-modal_0022") });
    }
    if (kind === "cards") {
      el.createEl("p", { cls: "qt-hint", text: t("document-review-modal_0023") });
    }

    const actions = el.createDiv({ cls: "qt-row qt-doc-actions" });
    actions.createEl("button", { text: t("document-review-modal_0024"), cls: "qt-grow" }).addEventListener("click", () => this.renderSetup());
    if (kind === "mcq" || kind === "mixed") {
      const q = actions.createEl("button", { text: t("document-review-modal_0025"), cls: "qt-grow" });
      q.disabled = !canImportQuestions;
      q.addEventListener("click", () => this.route("questions"));
    }
    const notes = actions.createEl("button", { text: t("document-review-modal_0026"), cls: "mod-cta qt-grow" });
    notes.addEventListener("click", () => this.route("notes"));
  }

  route(kind) {
    const source = this.source;
    if (!source) return;
    const options = {
      file: source.device ? source.file : null,
      vaultDoc: source.device ? "" : source.path,
      title: source.name,
    };
    this.close();
    if (kind === "questions") this.plugin.openPdfImport(options);
    else this.plugin.openCourseNotesImport(null, options);
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { DocumentReviewModal };
