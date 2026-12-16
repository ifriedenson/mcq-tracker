"use strict";
const { QtModal } = require("./a11y");
/*
 * The EPUB reader window.
 *
 * It shows one chapter at a time, marks the paragraphs that already carry an
 * annotation, and lets the reader highlight or annotate a paragraph. Every change
 * goes through the plugin's sidecar methods, so reopening the book re-reads the
 * same annotations from the vault; the book itself is never written.
 */
const { Modal, Notice, Setting } = require("obsidian");
const epub = require("./epub");
const epubAnnotations = require("./epub-annotations");
const { errorDetail, str } = require("./util");
const { t, tp } = require("./strings");

const COLOR_LABEL_KEYS = {
  yellow: "epub-reader-modal_0012",
  green: "epub-reader-modal_0013",
  blue: "epub-reader-modal_0014",
  red: "epub-reader-modal_0015",
  purple: "epub-reader-modal_0016",
};

/** Display name of a highlight colour; stored colour ids stay English. */
function colourLabel(color) {
  const key = COLOR_LABEL_KEYS[color];
  return key ? t(key) : String(color); // i18n-allow-dynamic: key comes from the fixed COLOR_LABEL_KEYS table
}

class EpubReaderModal extends QtModal {
  qtDialogLabel() {
    return t("epub-reader-modal_0007");
  }

  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.options = options && typeof options === "object" ? options : {};
    this.path = str(this.options.path);
    this.book = null;
    this.annotations = [];
    this.damaged = [];
    this.chapter = Math.max(1, Math.round(Number(this.options.chapter) || 1));
    this.color = "yellow";
  }

  async onOpen() {
    this.contentEl.addClass("qt-epub-reader");
    await this.load();
  }

  /** Reads the book and its sidecar again, then redraws. */
  async load() {
    this.book = await this.plugin.epubBook(this.path);
    const parsed = await this.plugin.epubAnnotations(this.path);
    this.annotations = parsed.annotations || [];
    this.damaged = parsed.damaged || [];
    if (this.chapter > this.book.total) this.chapter = this.book.total;
    this.render();
    return this.book;
  }

  chapterEntry() {
    if (!this.book) return null;
    return this.book.chapters.find((entry) => entry.n === this.chapter) || this.book.chapters[0] || null;
  }

  annotationsFor(n) {
    return epubAnnotations.annotationsForChapter(this.annotations, n || this.chapter);
  }

  /** The chapter's paragraphs with the annotations that land on each one. */
  rows() {
    const chapter = this.chapterEntry();
    if (!chapter) return [];
    return epub.annotateParagraphs(chapter.text, this.annotationsFor(chapter.n));
  }

  render() {
    const el = this.contentEl;
    if (!el || typeof el.empty !== "function") return;
    el.empty();
    el.createDiv({ cls: "qt-epub-title", text: this.book ? `${this.book.title} — ${this.path}` : this.path });
    if (!this.book) return;
    const nav = el.createDiv({ cls: "qt-epub-nav" });
    nav.createDiv({ cls: "qt-epub-count", text: t("epub-reader-modal_0008", { chapter: this.chapter, total: this.book.total }) });
    const previous = nav.createEl("button", { text: t("epub-reader-modal_0003") });
    previous.disabled = this.chapter <= 1;
    previous.onclick = () => this.goTo(this.chapter - 1);
    const next = nav.createEl("button", { text: t("epub-reader-modal_0004") });
    next.disabled = this.chapter >= this.book.total;
    next.onclick = () => this.goTo(this.chapter + 1);
    if (this.damaged.length) {
      el.createDiv({ cls: "qt-epub-damaged", text: tp("epub-reader-modal_0009", this.damaged.length, { first: this.damaged[0] }) });
    }
    const chapter = this.chapterEntry();
    el.createDiv({ cls: "qt-epub-chapter-title", text: chapter ? chapter.title : "" });
    const body = el.createDiv({ cls: "qt-epub-body" });
    for (const row of this.rows()) {
      const paragraph = body.createDiv({ cls: row.ids.length ? "qt-epub-paragraph is-marked" : "qt-epub-paragraph" });
      paragraph.createDiv({ cls: "qt-epub-text", text: row.text });
      for (const note of row.notes) paragraph.createDiv({ cls: "qt-epub-note", text: note });
      const actions = paragraph.createDiv({ cls: "qt-epub-actions" });
      const mark = actions.createEl("button", { text: row.ids.length ? t("epub-reader-modal_0010") : t("epub-reader-modal_0011") });
      mark.onclick = () => this.mark(row);
      for (const annotation of row.annotations) {
        const remove = actions.createEl("button", { text: t("epub-reader-modal_0005") });
        remove.onclick = () => this.remove(annotation.id);
      }
    }
    new Setting(el)
      .setName(t("epub-reader-modal_0001"))
      .addDropdown((dropdown) => {
        for (const color of epubAnnotations.COLORS) dropdown.addOption(color, colourLabel(color));
        dropdown.setValue(this.color);
        dropdown.onChange((value) => {
          this.color = value;
        });
      });
  }

  goTo(n) {
    const target = Math.round(Number(n));
    if (!this.book || target < 1 || target > this.book.total) return false;
    this.chapter = target;
    this.render();
    return true;
  }

  /** Highlights one paragraph; a second click on the same range updates its note. */
  async mark(row) {
    const paragraph = row && typeof row === "object" ? row : { text: str(row) };
    try {
      await this.plugin.addEpubHighlight(this.path, {
        chapter: this.chapter,
        quote: paragraph.text,
        start: paragraph.start,
        end: paragraph.end,
        color: this.color,
      });
      await this.load();
      new Notice(t("epub-reader-modal_0002"));
      return true;
    } catch (e) {
      new Notice(t("epub-reader-modal_no_save_highlight", { detail: errorDetail(e) }), 9000);
      return false;
    }
  }

  async annotate(row, note) {
    const paragraph = row && typeof row === "object" ? row : { text: str(row) };
    try {
      await this.plugin.addEpubHighlight(this.path, {
        chapter: this.chapter,
        quote: paragraph.text,
        start: paragraph.start,
        end: paragraph.end,
        note: str(note),
        color: this.color,
      });
      await this.load();
      return true;
    } catch (e) {
      new Notice(t("epub-reader-modal_no_save_note", { detail: errorDetail(e) }), 9000);
      return false;
    }
  }

  async remove(id) {
    try {
      if (typeof this.plugin.deleteWithUndo !== "function") {
        const removedDirectly = await this.plugin.deleteEpubAnnotation(this.path, id);
        await this.load();
        if (!removedDirectly) new Notice(t("epub-reader-modal_no_annotation", { id: str(id) }));
        return removedDirectly;
      }
      const sidecar = epubAnnotations.sidecarPathFor(this.path);
      const file = this.plugin.app.vault.getAbstractFileByPath(sidecar);
      const removed = await this.plugin.deleteWithUndo({
        label: t("epub-reader-modal_0006"),
        capture: () => (file ? this.plugin.app.vault.cachedRead(file) : ""),
        restore: (text) => (file ? this.plugin.app.vault.modify(file, text) : Promise.resolve()),
        remove: () => this.plugin.deleteEpubAnnotation(this.path, id),
        onChange: () => this.load(),
      });
      if (!removed) new Notice(t("epub-reader-modal_no_annotation", { id: str(id) }));
      return removed;
    } catch (e) {
      new Notice(t("epub-reader-modal_no_remove", { detail: errorDetail(e) }), 9000);
      return false;
    }
  }
}

module.exports = { EpubReaderModal };
