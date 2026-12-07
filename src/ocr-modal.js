"use strict";
const { QtModal } = require("./a11y");
/*
 * Optional vision OCR for a scanned PDF. Pages are rendered to PNG locally and
 * sent only after the user ticks the disclosure and presses the action. The
 * returned text is editable and saved as an ordinary Markdown note, never as a
 * hidden cache or a replacement for the original PDF.
 */
const { Modal, Setting, TFile, normalizePath } = require("obsidian");
const { FolderSuggest } = require("./modals");
const { ensureFolder, localDate, str, uniquePath } = require("./util");
const { renderPdfPagesAsPng } = require("./pdf");
const { OCR_SYSTEM, buildOcrNote, cleanOcrText, ocrPrompt } = require("./ocr");
const { readDocumentSource } = require("./document-source");
const { t, tp } = require("./strings");

function bytesToBase64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === "function") return btoa(binary);
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  throw new Error("This device cannot encode page images for the vision model.");
}

class OcrModal extends QtModal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone || (() => {});
    this.file = null;
    this.vaultDoc = "";
    this.pages = "";
    this.consent = false;
    this.folder = "OCR";
    this.title = `OCR ${localDate()}`;
    this.source = null;
    this.results = null;
    this.engineLabel = "";
  }

  onOpen() {
    this.modalEl.addClass("qt-import-modal");
    this.renderSetup();
  }

  canRun() {
    return !!this.plugin.settings.ai.enabled && this.plugin.backend() === "api";
  }

  renderSetup() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0013") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("ocr-modal_0014"),
    });
    el.createEl("p", {
      cls: "qt-hint",
      text: t("ocr-modal_0015"),
    });
    const docs = this.app.vault.getFiles().filter((f) => /\.pdf$/i.test(f.path || f.name));
    const picked = new Setting(el).setName(t("ocr-modal_0002")).setDesc(this.file ? this.file.name : this.vaultDoc || "No file chosen");
    const input = createEl("input", { type: "file", attr: { accept: ".pdf,application/pdf" } });
    input.hidden = true;
    input.addEventListener("change", () => {
      this.file = input.files && input.files[0] ? input.files[0] : null;
      if (this.file) {
        this.vaultDoc = "";
        picked.setDesc(this.file.name);
      }
    });
    picked.addButton((b) => b.setButtonText(t("ocr-modal_0003")).onClick(() => input.click()));
    if (docs.length) {
      new Setting(el).setName(t("ocr-modal_0004")).addDropdown((d) => {
        d.addOption("", t("ocr-modal_0001"));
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
    new Setting(el)
      .setName(t("ocr-modal_0005"))
      .setDesc(t("ocr-modal_0006"))
      .addText((text) => text.setPlaceholder(t("ocr-modal_0007")).setValue(this.pages).onChange((v) => (this.pages = v)));
    new Setting(el)
      .setName(t("ocr-modal_0008"))
      .setDesc(t("ocr-modal_0009"))
      .addText((t) => {
        new FolderSuggest(this.app, t.inputEl);
        t.setValue(this.folder).onChange((v) => (this.folder = v));
      });
    new Setting(el)
      .setName(t("ocr-modal_0010"))
      .setDesc(t("ocr-modal_0011"))
      .addText((t) => t.setValue(this.title).onChange((v) => (this.title = v)));
    new Setting(el)
      .setName(t("ocr-modal_0012"))
      .setDesc(this.canRun() ? `Provider: ${this.plugin.aiModelLabel("ocr")}.` : "Turn on AI features and use Direct AI to enable this.")
      .addToggle((t) =>
        t.setValue(this.consent).onChange((v) => {
          this.consent = v;
          this.renderSetup();
        })
      );
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("ocr-modal_0016"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const run = row.createEl("button", { text: t("ocr-modal_0017"), cls: "mod-cta qt-grow" });
    run.disabled = !this.consent || !this.canRun();
    run.addEventListener("click", () => this.start());
    if (!this.canRun()) {
      el.createEl("p", {
        cls: "qt-hint",
        text: t("ocr-modal_0018"),
      });
    }
  }

  async readSource() {
    return readDocumentSource(this.app, {
      file: this.file,
      vaultDoc: this.vaultDoc,
      pdfOnly: true,
      missingMessage: "I couldn't find that PDF in your vault.",
      emptyMessage: "Choose a PDF first.",
      notPdfMessage: "Choose a PDF first.",
    });
  }

  async start() {
    if (!this.consent) {
      this.renderError("Tick the disclosure first.");
      return;
    }
    if (!this.canRun()) {
      this.renderError("Turn on AI features and choose Direct AI before using vision OCR.");
      return;
    }
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0019") });
    const status = el.createDiv({ cls: "qt-hint", text: t("ocr-modal_0020") });
    try {
      const src = await this.readSource();
      const rendered = await renderPdfPagesAsPng(src.buf, this.pages, (message) => status.setText(message), 1.5);
      if (!rendered.pages.length) throw new Error("No pages were selected.");
      const results = [];
      this.engineLabel = this.plugin.aiModelLabel("ocr");
      for (let i = 0; i < rendered.pages.length; i++) {
        const page = rendered.pages[i];
        status.setText(t("ocr-modal_0034", { n: page.n, i: i + 1, total: rendered.pages.length, engine: this.engineLabel }));
        const reply = await this.plugin.aiVision(OCR_SYSTEM, ocrPrompt(page.n), [{ data: bytesToBase64(page.png), mime: "image/png" }], { maxTokens: 1800 });
        results.push({ n: page.n, text: cleanOcrText(reply) });
      }
      this.source = src;
      this.results = results;
      this.renderResults();
    } catch (e) {
      this.renderError(str(e && e.message) || "The pages could not be read.");
    }
  }

  renderResults() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0021") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("ocr-modal_0022"),
    });
    this.results.forEach((page, index) => {
      el.createEl("h4", { text: t("ocr-modal_0035", { n: page.n }) });
      const area = el.createEl("textarea", { cls: "qt-ocr-text", attr: { "aria-label": t("ocr-modal_0023") } });
      area.setAttribute("aria-label", t("ocr-modal_0036", { n: page.n }));
      area.value = page.text;
      area.rows = Math.max(6, Math.min(18, page.text.split("\n").length + 2));
      area.addEventListener("input", () => (this.results[index].text = area.value));
    });
    const row = el.createDiv({ cls: "qt-row qt-doc-actions" });
    row.createEl("button", { text: t("ocr-modal_0024"), cls: "qt-grow" }).addEventListener("click", () => this.renderSetup());
    row.createEl("button", { text: t("ocr-modal_0025"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.save());
  }

  async save() {
    const pages = (this.results || []).filter((page) => str(page.text).trim());
    if (!pages.length) {
      this.renderError("There is no OCR text to save.");
      return;
    }
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0026") });
    try {
      const folder = normalizePath(str(this.folder).trim() || "OCR");
      await ensureFolder(this.app, folder);
      const note = buildOcrNote(pages, {
        title: this.title,
        sourcePath: this.source && this.source.path,
        sourceName: this.source && this.source.name,
        model: this.engineLabel || (this.method === "local" ? "local OCR" : this.plugin.aiModelLabel("ocr")),
        sourceKind: this.method === "local" ? "local-command" : "ai-vision",
        date: localDate(),
      });
      const path = uniquePath(this.app.vault, folder, note.title, "md", "OCR");
      await this.app.vault.create(path, note.text);
      this.plugin.refreshViews();
      this.showDone(path, pages.length);
      if (this.onDone) this.onDone({ path, pages: pages.length });
    } catch (e) {
      this.renderError(str(e && e.message) || "The OCR note could not be saved.");
    }
  }

  renderError(message) {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0027") });
    el.createEl("p", { cls: "qt-error", text: message });
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("ocr-modal_0028"), cls: "qt-grow" }).addEventListener("click", () => this.renderSetup());
    row.createEl("button", { text: t("ocr-modal_0029"), cls: "qt-grow" }).addEventListener("click", () => this.close());
  }

  showDone(path, pages) {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("ocr-modal_0030") });
    el.createEl("p", { text: tp("ocr-modal_0037", pages, { path }) });
    el.createEl("p", { cls: "qt-hint", text: t("ocr-modal_0031") });
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("ocr-modal_0032"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    row.createEl("button", { text: t("ocr-modal_0033"), cls: "mod-cta qt-grow" }).addEventListener("click", () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) this.app.workspace.getLeaf("tab").openFile(file);
      this.close();
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { bytesToBase64, uniquePath, OcrModal };
