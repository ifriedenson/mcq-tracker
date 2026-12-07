"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice, Setting, TFile, normalizePath } = require("obsidian");
const { t, tp } = require("./strings");
const {
  ANNOTATION_COLORS,
  ANNOTATION_TYPES,
  hashBytes,
  parseAnnotationFile,
  sidecarPathFor,
  upsertAnnotation,
} = require("./pdf-annotations");

/* A first-slice annotator: it records annotations and notes beside a PDF, not a canvas overlay. */
class PdfAnnotationModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.pdfPath = (options && options.pdfPath) || "";
    this.page = "1";
    this.type = "highlight";
    this.color = "yellow";
    this.quote = "";
    this.note = "";
    this.text = "";
    this.busy = false;
  }

  onOpen() {
    this.modalEl.addClass("qt-pdf-annotation-modal");
    this.render();
  }

  onClose() {
    this.contentEl.empty();
  }

  pdfFiles() {
    return this.app.vault
      .getFiles()
      .filter((f) => f instanceof TFile && /\.pdf$/i.test(f.path))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("pdf-annotation-modal_0017") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("pdf-annotation-modal_0018"),
    });

    const files = this.pdfFiles();
    if (!files.length) {
      el.createEl("p", { cls: "qt-hint", text: t("pdf-annotation-modal_0019") });
      return;
    }
    if (!this.pdfPath || !files.some((f) => f.path === this.pdfPath)) {
      const active = this.app.workspace.getActiveFile();
      this.pdfPath = active && /\.pdf$/i.test(active.path) ? active.path : files[0].path;
    }

    new Setting(el).setName(t("pdf-annotation-modal_0001")).addDropdown((d) => {
      for (const file of files) d.addOption(file.path, file.path);
      d.setValue(this.pdfPath).onChange((v) => {
        this.pdfPath = v;
      });
    });

    new Setting(el).setName(t("pdf-annotation-modal_0002")).addText((t) => {
      t.inputEl.type = "number";
      t.setValue(this.page).onChange((v) => {
        this.page = v;
      });
    });

    new Setting(el).setName(t("pdf-annotation-modal_0003")).addDropdown((d) => {
      for (const type of ANNOTATION_TYPES) d.addOption(type, type[0].toUpperCase() + type.slice(1));
      d.setValue(this.type).onChange((v) => {
        this.type = v;
      });
    });

    new Setting(el).setName(t("pdf-annotation-modal_0004")).addDropdown((d) => {
      for (const color of ANNOTATION_COLORS) d.addOption(color, color[0].toUpperCase() + color.slice(1));
      d.setValue(this.color).onChange((v) => {
        this.color = v;
      });
    });

    new Setting(el)
      .setName(t("pdf-annotation-modal_0005"))
      .setDesc(t("pdf-annotation-modal_0006"))
      .addTextArea((text) => {
        text.setPlaceholder(t("pdf-annotation-modal_0007")).setValue(this.quote).onChange((v) => {
          this.quote = v;
        });
      });

    new Setting(el)
      .setName(t("pdf-annotation-modal_0008"))
      .setDesc(t("pdf-annotation-modal_0009"))
      .addTextArea((text) => {
        text.setPlaceholder(t("pdf-annotation-modal_0010")).setValue(this.text).onChange((v) => {
          this.text = v;
        });
      });

    new Setting(el)
      .setName(t("pdf-annotation-modal_0011"))
      .setDesc(t("pdf-annotation-modal_0012"))
      .addTextArea((text) => {
        text.setPlaceholder(t("pdf-annotation-modal_0013")).setValue(this.note).onChange((v) => {
          this.note = v;
        });
      });

    const row = el.createDiv({ cls: "qt-row qt-pdf-annotation-actions" });
    const save = row.createEl("button", { text: t("pdf-annotation-modal_0020"), cls: "mod-cta qt-grow" });
    save.addEventListener("click", () => this.save());
    const open = row.createEl("button", { text: t("pdf-annotation-modal_0021"), cls: "qt-grow" });
    open.addEventListener("click", () => this.openAnnotations());
    const draw = row.createEl("button", { text: t("pdf-annotation-modal_0022"), cls: "qt-grow" });
    draw.addEventListener("click", () => {
      this.plugin.openPdfInk(this.pdfPath);
      this.close();
    });
    const cancel = row.createEl("button", { text: t("pdf-annotation-modal_0023"), cls: "qt-grow" });
    cancel.addEventListener("click", () => this.close());
    this.statusEl = el.createDiv({ cls: "qt-hint" });
  }

  async save() {
    if (this.busy) return;
    this.busy = true;
    try {
      const file = this.app.vault.getAbstractFileByPath(this.pdfPath);
      if (!file || !(file instanceof TFile)) throw new Error(t("pdf-annotation-modal_0024"));
      const bytes = await this.app.vault.readBinary(file);
      const hash = hashBytes(bytes);
      const path = normalizePath(sidecarPathFor(this.pdfPath));
      const existing = this.app.vault.getAbstractFileByPath(path);
      const oldText = existing ? await this.app.vault.cachedRead(existing) : "";
      if (oldText) {
        const parsed = parseAnnotationFile(oldText);
        if (parsed.pdfHash && parsed.pdfHash !== hash) {
          new Notice(t("pdf-annotation-modal_0014"), 8000);
        }
      }
      const result = upsertAnnotation(
        oldText,
        {
          page: this.page,
          type: this.type,
          color: this.color,
          quote: this.quote,
          text: this.text,
          note: this.note,
        },
        { pdfPath: this.pdfPath, pdfHash: hash }
      );
      if (existing) await this.app.vault.modify(existing, result.text);
      else await this.app.vault.create(path, result.text);
      new Notice(t("pdf-annotation-modal_0015", { path }));
      if (this.statusEl) this.statusEl.setText(t("pdf-annotation-modal_0025", { n: result.annotations[result.annotations.length - 1].page }));
      this.close();
    } catch (e) {
      if (this.statusEl) this.statusEl.setText(e && e.message ? e.message : String(e));
    } finally {
      this.busy = false;
    }
  }

  async openAnnotations() {
    const path = normalizePath(sidecarPathFor(this.pdfPath));
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file) {
      await this.app.workspace.getLeaf("tab").openFile(file);
      this.close();
      return;
    }
    if (this.statusEl) this.statusEl.setText(t("pdf-annotation-modal_0016"));
  }
}

module.exports = {
  PdfAnnotationModal,
};
