"use strict";
const { QtModal, QtFuzzySuggestModal } = require("./a11y");
/*
 * The PDF editor modal: page operations, form filling and an edited copy.
 *
 * The original PDF is never written. Every save goes through
 * `plugin.savePdfCopy`, which picks a new name beside it, so the source and its
 * `.annotations.md` sidecar stay exactly as they were. All PDF work lives in
 * `src/pdf-editor.js`; this file only renders and dispatches.
 */
const { str } = require("./util");
const { FuzzySuggestModal, Modal, Notice, TFile } = require("obsidian");
const {
  addBlankPage,
  addFormField,
  addImage,
  addLink,
  addPageNumbers,
  addText,
  addWatermark,
  cropPages,
  deleteFormField,
  deletePage,
  duplicatePage,
  editedPathFor,
  extractPdfPages,
  flattenAnnotations,
  flattenForm,
  formFields,
  formatBookmarkText,
  insertPdfPages,
  loadEditorDocument,
  movePage,
  pageList,
  parseBookmarkText,
  readLinks,
  readOutline,
  removeLinks,
  renameFormField,
  updateLink,
  rotatePage,
  savePdf,
  setDocumentProperties,
  setFieldValue,
  setOutline,
  splitPdf,
  addShape,
  resizePages,
  PAGE_SIZES,
  SHAPE_FILLS,
  SHAPES,
  TEXT_POSITIONS,
} = require("./pdf-editor");
const {
  canRedo: historyCanRedo,
  canUndo: historyCanUndo,
  clearHistory,
  createHistory,
  historySummary,
  nextRedoLabel,
  nextUndoLabel,
  recordEdit,
  redoStep,
  undoStep,
  HISTORY_LIMIT,
} = require("./pdf-editor-history");
const { INK_COLORS } = require("./pdf-ink");
const { renderPdfPagesAsPng } = require("./pdf");
const { t, tp } = require("./strings");

const MAX_THUMBNAILS = 24;
const THUMBNAIL_SCALE = 0.45;
/* Crop-side words shown beside their inputs (the state key stays English). */
const SIDE_LABELS = { top: "pdf-editor-modal_0114", right: "pdf-editor-modal_0115", bottom: "pdf-editor-modal_0116", left: "pdf-editor-modal_0117" };
/* Dropdown ids with catalogue-backed display names; unknown ids show raw. */
const OPTION_LABELS = {
  yellow: "pdf-editor-modal_0227", green: "pdf-editor-modal_0228", blue: "pdf-editor-modal_0229", red: "pdf-editor-modal_0230", purple: "pdf-editor-modal_0231", gray: "pdf-editor-modal_0232",
  "top-left": "pdf-editor-modal_0233", "top-center": "pdf-editor-modal_0234", "top-right": "pdf-editor-modal_0235", "middle-left": "pdf-editor-modal_0236", "middle-center": "pdf-editor-modal_0237", "middle-right": "pdf-editor-modal_0238", "bottom-left": "pdf-editor-modal_0239", "bottom-center": "pdf-editor-modal_0240", "bottom-right": "pdf-editor-modal_0241",
  rectangle: "pdf-editor-modal_0242", ellipse: "pdf-editor-modal_0243", line: "pdf-editor-modal_0244", none: "pdf-editor-modal_0245",
  url: "pdf-editor-modal_0246", page: "pdf-editor-modal_0247", named: "pdf-editor-modal_opt_named", keep: "pdf-editor-modal_0248", solid: "pdf-editor-modal_0249", dashed: "pdf-editor-modal_0250", beveled: "pdf-editor-modal_0251", inset: "pdf-editor-modal_0252", underline: "pdf-editor-modal_0253", dotted: "pdf-editor-modal_0254", custom: "pdf-editor-modal_0255",
  invert: "pdf-editor-modal_0256", outline: "pdf-editor-modal_0257", push: "pdf-editor-modal_0258", text: "pdf-editor-modal_0259", checkbox: "pdf-editor-modal_0260", dropdown: "pdf-editor-modal_0261", radio: "pdf-editor-modal_0262", launch: "pdf-editor-modal_opt_launch", remote: "pdf-editor-modal_opt_remote",
};
/* One undo step per action; the opened file is always kept as state zero. */
const HISTORY_LIMIT_STEPS = HISTORY_LIMIT;

/* Picks another vault PDF to take pages from. */
class PdfSourcePickerModal extends QtFuzzySuggestModal {
  qtDialogLabel() {
    return t("pdf-editor-modal_0070");
  }

  constructor(app, options, onPick) {
    super(app);
    this.current = str(options && options.current);
    this.onPick = onPick || (() => {});
    this.setPlaceholder(t("pdf-editor-modal_0001"));
  }

  getItems() {
    return this.app.vault
      .getFiles()
      .filter((file) => /\.pdf$/i.test(file.path || file.name) && file.path !== this.current)
      .sort((a, b) => str(a.path).localeCompare(str(b.path)));
  }

  getItemText(file) {
    return str(file.path);
  }

  onChooseItem(file) {
    this.onPick(file);
  }
}

/* Picks a vault image to place on a page. */
class ImagePickerModal extends QtFuzzySuggestModal {
  qtDialogLabel() {
    return t("pdf-editor-modal_0071");
  }

  constructor(app, options, onPick) {
    super(app);
    this.onPick = onPick || (() => {});
    this.setPlaceholder(t("pdf-editor-modal_0002"));
  }

  getItems() {
    return this.app.vault
      .getFiles()
      .filter((file) => /\.(png|jpe?g)$/i.test(file.path || file.name))
      .sort((a, b) => str(a.path).localeCompare(str(b.path)));
  }

  getItemText(file) {
    return str(file.path);
  }

  onChooseItem(file) {
    this.onPick(file);
  }
}

class PdfEditorModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.pdfPath = str(options && options.pdfPath).trim();
    this.bytes = null;
    this.doc = null;
    this.pages = [];
    this.fields = [];
    this.annotations = [];
    this.originOrder = [];
    this.selection = new Set();
    this.thumbnails = new Map();
    this.thumbUrls = [];
    this.thumbToken = 0;
    this.flattenMarks = true;
    this.flattenFields = false;
    this.busy = false;
    this.loading = null;
    this.contentHost = null;
    this.content = {
      text: "",
      size: "12",
      color: "blue",
      font: "helvetica",
      position: "top-left",
      textPage: "all",
      image: null,
      imagePath: "",
      imageWidth: "40",
      imagePage: "all",
      cropTop: "0",
      cropRight: "0",
      cropBottom: "0",
      cropLeft: "0",
      numberFormat: "{n}",
      numberSize: "9",
      watermarkText: "",
      watermarkSize: "72",
      watermarkOpacity: "15",
      watermarkColor: "gray",
      watermarkAngle: "45",
      watermarkPage: "all",
      properties: null,
      splitEvery: "10",
      fieldLabel: "",
      fieldType: "text",
      fieldPage: "0",
      fieldX: "40",
      fieldY: "40",
      fieldWidth: "160",
      fieldHeight: "24",
      fieldValue: "",
      fieldSelect: "",
      fieldOptions: t("pdf-editor-modal_0425"),
      fieldChecked: false,
      fieldManage: "",
      fieldRename: "",
      shape: "rectangle",
      shapePosition: "middle-center",
      shapeWidth: "240",
      shapeHeight: "120",
      shapeColor: "red",
      shapeFill: "none",
      shapePage: "all",
      pageSize: "A4",
      resizePage: "all",
      insertAt: "1",
      linkTarget: "url",
      linkUrl: "https://",
      linkTo: "1",
      linkX: "10",
      linkY: "10",
      linkWidth: "30",
      linkHeight: "5",
      linkPage: "0",
      linkRemove: "1",
      linkEdit: "1",
      linkAreaLeft: "",
      linkAreaTop: "",
      linkAreaWidth: "",
      linkAreaHeight: "",
      linkPageTo: "",
      linkStyleWidth: "",
      linkStyleBorder: "keep",
      linkStyleDash: "keep",
      linkStylePattern: "",
      linkStylePhase: "",
      linkChangeKind: "url",
      linkLaunchFile: "",
      linkNamedDest: "",
      linkRemoteFile: "",
      linkRemoteDest: "",
      linkStyleHighlight: "keep",
      bookmarks: null,
      bookmarkZoom: "",
      bookmarkTop: "",
    };
    this.statusEl = null;
    this.listEl = null;
    this.fieldsEl = null;
    this.actionsEl = null;
    this.history = null;
    this.queue = Promise.resolve();
    this.pendingEdits = 0;
    this.saving = false;
    this.undoButton = null;
    this.redoButton = null;
    this.historyHint = null;
  }

  onOpen() {
    this.modalEl.addClass("qt-pdf-editor-modal");
    this.renderShell();
    if (this.modalEl && typeof this.modalEl.addEventListener === "function") {
      this.modalEl.addEventListener("keydown", (event) => this.handleKey(event));
    }
    this.loading = this.load().catch((error) => this.setStatus(str(error && error.message ? error.message : error)));
  }

  onClose() {
    this.thumbToken += 1;
    for (const url of this.thumbUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch (error) {
        /* ignore */
      }
    }
    this.thumbUrls = [];
    this.thumbnails.clear();
    this.contentEl.empty();
  }

  /* ------------------------------------------------------------ structure */

  renderShell() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("pdf-editor-modal_0004") });
    el.createEl("p", {
      cls: "setting-item-description",
      text: t("pdf-editor-modal_0005"),
    });
    el.createDiv({ cls: "qt-hint qt-pdf-editor-file", text: this.pdfPath || t("pdf-editor-modal_0379") });

    const bar = el.createDiv({ cls: "qt-row qt-pdf-editor-toolbar" });
    const addPages = bar.createEl("button", { text: t("pdf-editor-modal_0006"), cls: "qt-grow", attr: { "aria-label": t("pdf-editor-modal_0007") } });
    addPages.addEventListener("click", () => this.pickSource());
    const blank = bar.createEl("button", { text: t("pdf-editor-modal_0008"), cls: "qt-grow", attr: { "aria-label": t("pdf-editor-modal_0009") } });
    blank.addEventListener("click", () => this.appendBlank());
    const insertLabel = bar.createEl("label", { cls: "qt-pdf-editor-select" });
    insertLabel.createSpan({ text: t("pdf-editor-modal_0010") });
    const insertPosition = insertLabel.createEl("input", { cls: "qt-pdf-editor-input", type: "number" });
    insertPosition.setAttribute("aria-label", t("pdf-editor-modal_0090"));
    insertPosition.min = "1";
    insertPosition.value = str(this.content.insertAt);
    insertPosition.addEventListener("change", () => {
      this.content.insertAt = insertPosition.value;
    });
    const insertBlank = bar.createEl("button", { text: t("pdf-editor-modal_0011"), cls: "qt-grow", attr: { "aria-label": t("pdf-editor-modal_0012") } });
    insertBlank.addEventListener("click", () => this.insertBlank());
    const extract = bar.createEl("button", { text: t("pdf-editor-modal_0013"), cls: "qt-grow", attr: { "aria-label": t("pdf-editor-modal_0014") } });
    extract.addEventListener("click", () => this.extractSelected());
    const reset = bar.createEl("button", { text: t("pdf-editor-modal_0015"), cls: "qt-grow", attr: { "aria-label": t("pdf-editor-modal_0016") } });
    reset.addEventListener("click", () => this.load());

    const historyRow = el.createDiv({ cls: "qt-row qt-pdf-editor-history" });
    this.undoButton = historyRow.createEl("button", { cls: "qt-grow" });
    this.undoButton.addEventListener("click", () => this.undo());
    this.redoButton = historyRow.createEl("button", { cls: "qt-grow" });
    this.redoButton.addEventListener("click", () => this.redo());
    this.historyHint = historyRow.createDiv({ cls: "qt-hint qt-pdf-editor-history-hint" });

    this.statusEl = el.createDiv({ cls: "qt-hint qt-pdf-editor-status" });
    this.listEl = el.createDiv({ cls: "qt-pdf-editor-pages" });
    this.fieldsEl = el.createDiv({ cls: "qt-pdf-editor-fields" });
    this.contentHost = el.createDiv({ cls: "qt-pdf-editor-content" });
    this.actionsEl = el.createDiv({ cls: "qt-pdf-editor-footer" });
    this.renderHistory();
    this.setStatus(t("pdf-editor-modal_0309"));
  }

  setStatus(message) {
    if (this.statusEl) this.statusEl.setText(str(message));
  }

  setBusy(value) {
    this.busy = Boolean(value);
    if (this.modalEl) this.modalEl.toggleClass("is-busy", this.busy);
  }

  /* --------------------------------------------------------------- history */

  /** Everything that belongs to a document state beside its bytes. */
  captureState() {
    return {
      originOrder: this.originOrder.slice(),
      annotations: this.annotations.slice(),
      flattenMarks: this.flattenMarks,
      flattenFields: this.flattenFields,
    };
  }

  applyState(state) {
    const source = state && typeof state === "object" ? state : {};
    this.originOrder = Array.isArray(source.originOrder) && source.originOrder.length
      ? source.originOrder.slice()
      : this.doc
        ? pageList(this.doc).map((page) => page.number)
        : [];
    this.annotations = Array.isArray(source.annotations) ? source.annotations.slice() : [];
    if (source.flattenMarks !== undefined) this.flattenMarks = Boolean(source.flattenMarks);
    if (source.flattenFields !== undefined) this.flattenFields = Boolean(source.flattenFields);
    this.selection = new Set();
  }

  canUndo() {
    return Boolean(this.history) && historyCanUndo(this.history);
  }

  canRedo() {
    return Boolean(this.history) && historyCanRedo(this.history);
  }

  /** Availability and the action's own name, so the buttons never lie. */
  renderHistory() {
    const undoLabel = this.history ? nextUndoLabel(this.history) : "";
    const redoLabel = this.history ? nextRedoLabel(this.history) : "";
    if (this.undoButton) {
      this.undoButton.setText(undoLabel ? t("pdf-editor-modal_0272", { label: undoLabel }) : t("pdf-editor-modal_0273"));
      this.undoButton.disabled = !undoLabel;
      this.undoButton.setAttribute("aria-label", undoLabel ? t("pdf-editor-modal_0272", { label: undoLabel }) : t("pdf-editor-modal_0274"));
      this.undoButton.setAttribute("title", undoLabel ? t("pdf-editor-modal_0275", { label: undoLabel }) : t("pdf-editor-modal_0274"));
    }
    if (this.redoButton) {
      this.redoButton.setText(redoLabel ? t("pdf-editor-modal_0276", { label: redoLabel }) : t("pdf-editor-modal_0277"));
      this.redoButton.disabled = !redoLabel;
      this.redoButton.setAttribute("aria-label", redoLabel ? t("pdf-editor-modal_0276", { label: redoLabel }) : t("pdf-editor-modal_0278"));
      this.redoButton.setAttribute("title", redoLabel ? t("pdf-editor-modal_0279", { label: redoLabel }) : t("pdf-editor-modal_0278"));
    }
    if (this.historyHint) {
      this.historyHint.setText(this.history ? t("pdf-editor-modal_0280", { summary: historySummary(this.history) }) : "");
    }
  }

  /** Queues document work and counts it, so Save can wait for what it accepted. */
  enqueueTask(task) {
    this.pendingEdits += 1;
    const run = this.queue.then(async () => {
      try {
        return await task();
      } finally {
        this.pendingEdits = Math.max(0, this.pendingEdits - 1);
      }
    });
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  /**
   * Runs one document mutation and records the whole document as the next undo
   * step. Mutations are serialized because the bytes have to be captured after
   * an edit and before the next one starts.
   */
  runMutation(label, task, after) {
    return this.enqueueTask(async () => {
      if (this.saving) {
        this.setStatus(t("pdf-editor-modal_0310"));
        return { ok: false, reason: "saving", message: t("pdf-editor-modal_0310") };
      }
      let result;
      try {
        result = await task();
      } catch (error) {
        const message = str(error && error.message ? error.message : error);
        this.setStatus(message);
        return { ok: false, reason: "error", message };
      }
      if (!result || result.ok === false) {
        this.setStatus(result && result.message ? result.message : t("pdf-editor-modal_0311"));
        return result || { ok: false, reason: "refused", message: t("pdf-editor-modal_0311") };
      }
      const saved = await savePdf(this.doc);
      if (!saved.ok) {
        await this.restoreCurrentState();
        this.setStatus(saved.message);
        return saved;
      }
      this.bytes = saved.bytes;
      this.history = recordEdit(this.history, label, saved.bytes, this.captureState());
      if (after) await after(result);
      this.renderHistory();
      return result;
    });
  }

  /** Puts the live document back on the last recorded bytes after a failed save. */
  async restoreCurrentState() {
    if (!this.history || !this.history.states.length) return;
    const entry = this.history.states[this.history.cursor];
    const bytes = entry && entry.bytes ? entry.bytes : this.bytes;
    const loaded = await loadEditorDocument(bytes);
    if (!loaded.ok) return;
    this.bytes = bytes;
    this.doc = loaded.doc;
    this.pages = pageList(this.doc);
    this.fields = formFields(this.doc).fields;
    this.applyState(entry ? entry.state : null);
  }

  undo() {
    return this.enqueueHistory("undo");
  }

  redo() {
    return this.enqueueHistory("redo");
  }

  enqueueHistory(direction) {
    return this.enqueueTask(() => this.stepHistory(direction));
  }

  /** Restores a stored state's bytes; nothing is replayed from UI fields. */
  async stepHistory(direction) {
    if (this.saving) {
      this.setStatus(t("pdf-editor-modal_0310"));
      return { ok: false, reason: "saving" };
    }
    const step = direction === "redo" ? redoStep(this.history) : undoStep(this.history);
    if (!step.ok) {
      this.setStatus(step.message);
      return step;
    }
    const entry = step.entry;
    const loaded = entry.bytes ? await loadEditorDocument(entry.bytes) : { ok: false, message: t("pdf-editor-modal_0312") };
    if (!loaded.ok) {
      this.setStatus(loaded.message);
      return loaded;
    }
    this.history = step.history;
    this.bytes = entry.bytes;
    this.doc = loaded.doc;
    this.pages = pageList(this.doc);
    this.fields = formFields(this.doc).fields;
    this.applyState(entry.state);
    this.renderPages();
    this.renderFields();
    this.renderContent();
    this.renderFooter();
    this.renderHistory();
          this.setStatus(direction === "undo" ? t("pdf-editor-modal_0313", { label: step.label }) : t("pdf-editor-modal_0314", { label: step.label }));
    await this.refreshPreviews();
    return { ok: true, label: step.label };
  }

  /** Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl/Cmd+Y inside the window. */
  handleKey(event) {
    if (!event || !(event.metaKey || event.ctrlKey) || event.altKey) return undefined;
    const key = str(event.key).toLowerCase();
    if (key !== "z" && key !== "y") return undefined;
    if (typeof event.preventDefault === "function") event.preventDefault();
    return key === "y" || event.shiftKey ? this.redo() : this.undo();
  }

  /* --------------------------------------------------------------- loading */

  async load() {
    if (!this.pdfPath) {
      this.setStatus(t("pdf-editor-modal_0315"));
      return;
    }
    const token = ++this.thumbToken;
    this.setBusy(true);
    this.setStatus(t("pdf-editor-modal_0316"));
    try {
      const file = this.app.vault.getAbstractFileByPath(this.pdfPath);
      if (!file || !(file instanceof TFile)) throw new Error(t("pdf-editor-modal_0069"));
      const bytes = await this.app.vault.readBinary(file);
      const loaded = await loadEditorDocument(bytes);
      if (token !== this.thumbToken) return;
      if (!loaded.ok) {
        this.setStatus(loaded.message);
        this.setBusy(false);
        return;
      }
      this.bytes = bytes;
      this.doc = loaded.doc;
      this.pages = pageList(this.doc);
      this.originOrder = this.pages.map((page) => page.number);
      this.selection = new Set();
      this.fields = formFields(this.doc).fields;
      this.annotations = await this.readAnnotations();
      this.saving = false;
      this.history = createHistory(bytes, this.captureState(), { limit: HISTORY_LIMIT_STEPS });
      this.renderPages();
      this.renderFields();
      this.renderContent();
      this.renderFooter();
      this.renderHistory();
      const fieldsBit = this.fields.length ? tp("pdf-editor-modal_0317", this.fields.length) : "";
      this.setStatus(tp("pdf-editor-modal_0318", this.pages.length, { fields: fieldsBit }));
      this.loadThumbnails(token);
    } catch (error) {
      if (token === this.thumbToken) this.setStatus(str(error && error.message ? error.message : error));
    } finally {
      if (token === this.thumbToken) this.setBusy(false);
    }
  }

  /** Sidecar annotations for this PDF, so a copy can carry its mark-up. */
  async readAnnotations() {
    if (!this.plugin || typeof this.plugin.pdfAnnotationRows !== "function") return [];
    try {
      const data = await this.plugin.pdfAnnotationRows(this.pdfPath);
      return (data && Array.isArray(data.rows) ? data.rows : []).filter(Boolean);
    } catch (error) {
      return [];
    }
  }

  async loadThumbnails(token) {
    const limit = Math.min(this.pages.length, MAX_THUMBNAILS);
    if (!limit || !this.bytes) return;
    try {
      const rendered = await renderPdfPagesAsPng(this.bytes, `1-${limit}`, null, THUMBNAIL_SCALE);
      if (token !== this.thumbToken) return;
      for (const page of rendered.pages || []) {
        if (this.thumbnails.has(page.n)) continue;
        const url = URL.createObjectURL(new Blob([page.png], { type: "image/png" }));
        this.thumbnails.set(page.n, url);
        this.thumbUrls.push(url);
      }
      this.renderPages();
    } catch (error) {
      /* page previews are optional; the page cards work without them */
    }
  }

  /* ---------------------------------------------------------------- pages */

  renderPages() {
    const list = this.listEl;
    if (!list) return;
    list.empty();
    this.pages = pageList(this.doc);
    const total = this.pages.length;
    for (let index = 0; index < total; index++) {
      const page = this.pages[index];
      const card = list.createDiv({ cls: "qt-pdf-editor-page" });
      if (this.selection.has(index)) card.addClass("is-selected");

      const thumb = card.createDiv({ cls: "qt-pdf-editor-thumb" });
      const original = this.originOrder[index];
      const url = original ? this.thumbnails.get(original) : "";
      if (url) {
        const image = thumb.createEl("img", { cls: "qt-pdf-editor-image" });
        image.src = url;
        image.alt = t("pdf-editor-modal_0271", { number: page.number });
        if (page.rotation) image.style.transform = `rotate(${page.rotation}deg)`;
      } else {
        thumb.createDiv({ cls: "qt-pdf-editor-placeholder", text: String(page.number) });
      }

      const meta = card.createDiv({ cls: "qt-pdf-editor-meta" });
      meta.createDiv({ cls: "qt-pdf-editor-title", text: t("pdf-editor-modal_0087", { number: page.number }) });
      meta.createDiv({
        cls: "qt-hint",
        text: `${Math.round(page.width)} × ${Math.round(page.height)} pt${page.rotation ? ` · ${page.rotation}°` : ""}`, // i18n-allow-dynamic: data-only composition (dimensions)
      });

      const row = card.createDiv({ cls: "qt-row qt-pdf-editor-actions" });
      this.pageButton(row, "⟲", t("pdf-editor-modal_0263", { n: page.number }), () => this.rotate(index, -90));
      this.pageButton(row, "⟳", t("pdf-editor-modal_0264", { n: page.number }), () => this.rotate(index, 90));
      this.pageButton(row, "↑", t("pdf-editor-modal_0265", { n: page.number }), () => this.reorder(index, index - 1), index === 0);
      this.pageButton(row, "↓", t("pdf-editor-modal_0266", { n: page.number }), () => this.reorder(index, index + 1), index === total - 1);
      this.pageButton(row, t("pdf-editor-modal_0267"), t("pdf-editor-modal_0268", { n: page.number }), () => this.duplicate(index));
      this.pageButton(row, t("pdf-editor-modal_0269"), t("pdf-editor-modal_0270", { n: page.number }), () => this.remove(index), total === 1);

      const select = row.createEl("label", { cls: "qt-pdf-editor-select" });
      const box = select.createEl("input", { type: "checkbox" });
      box.checked = this.selection.has(index);
      box.setAttribute("aria-label", t("pdf-editor-modal_0091", { page: page.number }));
      box.addEventListener("change", () => {
        if (box.checked) this.selection.add(index);
        else this.selection.delete(index);
        card.toggleClass("is-selected", box.checked);
      });
      select.createSpan({ text: t("pdf-editor-modal_0017") });
    }
  }

  pageButton(row, text, label, onClick, disabled) {
    const button = row.createEl("button", { text, cls: "qt-pdf-editor-page-action", attr: { "aria-label": label } });
    button.disabled = Boolean(disabled || this.busy);
    button.addEventListener("click", () => onClick());
    return button;
  }

  rotate(index, by) {
    return this.runMutation(t("pdf-editor-modal_0299", { n: index + 1 }), () => rotatePage(this.doc, index, by), () => {
      this.renderPages();
      this.renderFooter();
      this.setStatus(t("pdf-editor-modal_0319", { n: index + 1 }));
    });
  }

  reorder(from, to) {
    if (!Number.isInteger(to) || to < 0 || to >= this.originOrder.length) {
      const message = `Position ${str(to) || "?"} is not in this PDF.`;
      this.setStatus(message);
      return Promise.resolve({ ok: false, reason: "index", message });
    }
    return this.runMutation(t("pdf-editor-modal_0290"), () => {
      const result = movePage(this.doc, from, to);
      if (result.ok) {
        const [moved] = this.originOrder.splice(from, 1);
        this.originOrder.splice(to, 0, moved);
        this.selection = new Set();
      }
      return result;
    }, (result) => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      const formNote = result.liveForm ? t("pdf-editor-modal_0320") : "";
      this.setStatus(t("pdf-editor-modal_0321", { from: from + 1, to: to + 1, note: formNote }));
    });
  }

  duplicate(index) {
    return this.runMutation(t("pdf-editor-modal_0298", { n: index + 1 }), async () => {
      const result = await duplicatePage(this.doc, index);
      if (result.ok) {
        this.originOrder.splice(index + 1, 0, 0);
        this.selection = new Set();
      }
      return result;
    }, (result) => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      const formNote = result.fields
        ? t("pdf-editor-modal_0322")
        : result.liveForm
          ? t("pdf-editor-modal_0323")
          : "";
      this.setStatus(t("pdf-editor-modal_0324", { n: index + 1, note: formNote }));
    });
  }

  remove(index) {
    return this.runMutation(t("pdf-editor-modal_0297", { n: index + 1 }), () => {
      const result = deletePage(this.doc, index);
      if (result.ok) {
        this.originOrder.splice(index, 1);
        this.selection = new Set();
      }
      return result;
    }, () => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      this.setStatus(t("pdf-editor-modal_0325", { n: index + 1 }));
    });
  }

  appendBlank() {
    return this.runMutation(t("pdf-editor-modal_0281"), () => {
      const result = addBlankPage(this.doc, this.originOrder.length);
      if (result.ok) this.originOrder.push(0);
      return result;
    }, () => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      this.setStatus(t("pdf-editor-modal_0326"));
    });
  }

  /** A blank page between two pages: the page map and the selection move with it. */
  insertBlank() {
    /* the field reads as a position (1 is before the first page) */
    const position = Math.round(Number(this.content.insertAt));
    return this.runMutation(t("pdf-editor-modal_0287"), () => {
      if (!Number.isInteger(position) || position < 1) {
        return { ok: false, reason: "index", message: "Type a position from 1 to one past the last page." };
      }
      const result = addBlankPage(this.doc, position - 1);
      if (result.ok) {
        this.originOrder.splice(result.index, 0, 0);
        this.selection = new Set();
      }
      return result;
    }, (result) => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      this.setStatus(t("pdf-editor-modal_0327", { n: result.index + 1 }));
    });
  }

  /** A reorder or delete changes which page each form field sits on. */
  syncFields() {
    try {
      this.fields = formFields(this.doc).fields;
    } catch (error) {
      /* a removed page can leave the form unreadable for a moment; keep the last read */
    }
    this.renderFields();
  }

  pickSource() {
    new PdfSourcePickerModal(this.app, { current: this.pdfPath }, (file) => this.appendFrom(file)).open();
  }

  async appendFrom(file) {
    if (!file) return { ok: false, reason: "file" };
    let bytes;
    try {
      bytes = await this.app.vault.readBinary(file);
    } catch (error) {
      this.setStatus(str(error && error.message ? error.message : error));
      return { ok: false, reason: "read" };
    }
    return this.runMutation(t("pdf-editor-modal_0296", { path: file.path }), async () => {
      const result = await insertPdfPages(this.doc, bytes, this.originOrder.length);
      if (result.ok) for (let i = 0; i < result.added; i++) this.originOrder.push(0);
      return result;
    }, (result) => {
      this.syncFields();
      this.renderPages();
      this.renderFooter();
      const formNote = result.fields ? tp("pdf-editor-modal_0328", result.fields) : "";
      this.setStatus(tp("pdf-editor-modal_0329", result.added, { note: formNote, path: file.path }));
    });
  }

  async extractSelected() {
    if (this.busy) return;
    const indexes = [...this.selection].sort((a, b) => a - b);
    const result = await extractPdfPages(this.doc, indexes);
    if (!result.ok) {
      this.setStatus(result.message);
      return;
    }
    const written = await this.writeCopy(result.bytes, "extract");
    if (written) {
      const formNote = result.flattened ? t("pdf-editor-modal_0331") : "";
      this.setStatus(tp("pdf-editor-modal_0330", result.pages, { note: formNote, path: written }));
    }
  }

  /* ---------------------------------------------------------------- forms */

  renderFields() {
    const host = this.fieldsEl;
    if (!host) return;
    host.empty();
    if (!this.fields.length) {
      host.createDiv({ cls: "qt-hint", text: t("pdf-editor-modal_0018") });
      return;
    }
    host.createEl("h4", { text: t("pdf-editor-modal_0019") });
    host.createEl("p", { cls: "qt-hint", text: t("pdf-editor-modal_0020") });
    for (const field of this.fields) {
      const row = host.createDiv({ cls: "qt-pdf-editor-field" });
      const label = row.createEl("label", { cls: "qt-pdf-editor-field-label" });
      label.createSpan({ cls: "qt-pdf-editor-field-name", text: field.name || t("pdf-editor-modal_0088") });
      if (field.page >= 0) label.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0089", { n: field.page + 1 }) });
      if (field.kind === "checkbox") {
        const box = row.createEl("input", { type: "checkbox" });
        box.checked = Boolean(field.value);
        box.disabled = field.readOnly;
        box.setAttribute("aria-label", field.name);
        box.addEventListener("change", () => this.applyField(field.name, box.checked));
        continue;
      }
      if (field.kind === "radio" || field.kind === "dropdown") {
        const select = row.createEl("select", { cls: "dropdown" });
        select.setAttribute("aria-label", field.name);
        select.disabled = field.readOnly;
        select.createEl("option", { text: t("pdf-editor-modal_0021"), attr: { value: "" } });
        for (const option of field.options) select.createEl("option", { text: option, attr: { value: option } });
        select.value = str(field.value);
        select.addEventListener("change", () => this.applyField(field.name, select.value));
        continue;
      }
      if (field.kind === "optionlist") {
        const select = row.createEl("select", { cls: "dropdown" });
        select.setAttribute("aria-label", field.name);
        select.multiple = true;
        select.disabled = field.readOnly;
        const chosen = str(field.value).split(",").map((item) => item.trim());
        for (const option of field.options) {
          const node = select.createEl("option", { text: option, attr: { value: option } });
          node.selected = chosen.includes(option);
        }
        select.addEventListener("change", () => {
          const values = [...(select.selectedOptions || [])].map((option) => option.value);
          this.applyField(field.name, values);
        });
        continue;
      }
      if (field.kind === "text") {
        const input = row.createEl("input", { cls: "qt-input", type: "text" });
        input.value = str(field.value);
        input.disabled = field.readOnly;
        input.setAttribute("aria-label", field.name);
        input.addEventListener("change", () => this.applyField(field.name, input.value));
        continue;
      }
      row.createDiv({ cls: "qt-hint", text: t("pdf-editor-modal_0022") });
    }
  }

  applyField(name, value) {
    const run = this.runMutation(t("pdf-editor-modal_0300", { name }), () => {
      const result = setFieldValue(this.doc, name, value);
      if (result.ok) {
        const field = this.fields.find((item) => item.name === name);
        if (field) field.value = result.value;
      }
      return result;
    }, () => {
      this.setStatus(t("pdf-editor-modal_0332", { name }));
    });
    return run.then((result) => {
      if (result && result.ok === false) this.renderFields();
      return result;
    });
  }

  /* -------------------------------------------------------------- content */

  renderContent() {
    const host = this.contentHost;
    if (!host) return;
    host.empty();
    host.createEl("h4", { text: t("pdf-editor-modal_0023") });
    host.createEl("p", {
      cls: "qt-hint",
      text: t("pdf-editor-modal_0024"),
    });

    const textRow = host.createDiv({ cls: "qt-pdf-editor-row" });
    const textArea = textRow.createEl("textarea", { cls: "qt-pdf-editor-input" });
    textArea.setAttribute("aria-label", t("pdf-editor-modal_0092"));
    textArea.rows = 2;
    textArea.value = this.content.text;
    textArea.addEventListener("change", () => {
      this.content.text = textArea.value;
    });
    this.contentInput(textRow, t("pdf-editor-modal_0101"), "number", t("pdf-editor-modal_0102"), this.content.size, (value) => {
      this.content.size = value;
    });
    this.contentSelect(textRow, t("pdf-editor-modal_0103"), t("pdf-editor-modal_0104"), INK_COLORS, this.content.color, (value) => {
      this.content.color = value;
    });
    this.contentSelect(textRow, t("pdf-editor-modal_0105"), t("pdf-editor-modal_0105"), ["helvetica", "times", "courier"], this.content.font, (value) => {
      this.content.font = value;
    });
    this.contentSelect(textRow, t("pdf-editor-modal_0106"), t("pdf-editor-modal_0107"), TEXT_POSITIONS, this.content.position, (value) => {
      this.content.position = value;
    });
    this.pageSelect(textRow, t("pdf-editor-modal_0108"), "textPage");
    const addTextButton = textRow.createEl("button", { text: t("pdf-editor-modal_0025"), cls: "qt-grow" });
    addTextButton.addEventListener("click", () => this.addTextContent());

    const imageRow = host.createDiv({ cls: "qt-pdf-editor-row" });
    const chooseImage = imageRow.createEl("button", { text: t("pdf-editor-modal_0026"), cls: "qt-grow" });
    chooseImage.addEventListener("click", () => this.pickImage());
    imageRow.createSpan({ cls: "qt-hint qt-pdf-editor-image-name", text: this.content.imagePath || t("pdf-editor-modal_0380") });
    this.contentInput(imageRow, t("pdf-editor-modal_0109"), "number", t("pdf-editor-modal_0110"), this.content.imageWidth, (value) => {
      this.content.imageWidth = value;
    });
    this.pageSelect(imageRow, t("pdf-editor-modal_0111"), "imagePage");
    const placeImage = imageRow.createEl("button", { text: t("pdf-editor-modal_0027"), cls: "qt-grow" });
    placeImage.addEventListener("click", () => this.placeImageContent());

    const cropRow = host.createDiv({ cls: "qt-pdf-editor-row" });
    for (const side of ["top", "right", "bottom", "left"]) {
      const key = `crop${side[0].toUpperCase()}${side.slice(1)}`;
      const sideLabel = t(SIDE_LABELS[side]); // i18n-allow-dynamic: SIDE_LABELS values are catalogue keys
      this.contentInput(cropRow, t("pdf-editor-modal_0112", { side: sideLabel }), "number", t("pdf-editor-modal_0113", { side: sideLabel }), this.content[key], (value) => {
        this.content[key] = value;
      });
    }
    const cropButton = cropRow.createEl("button", { text: t("pdf-editor-modal_0028"), cls: "qt-grow" });
    cropButton.addEventListener("click", () => this.cropContent());

    const numberRow = host.createDiv({ cls: "qt-pdf-editor-row" });
    this.contentInput(numberRow, t("pdf-editor-modal_0118"), "text", t("pdf-editor-modal_0119"), this.content.numberFormat, (value) => {
      this.content.numberFormat = value;
    });
    this.contentInput(numberRow, t("pdf-editor-modal_0101"), "number", t("pdf-editor-modal_0120"), this.content.numberSize, (value) => {
      this.content.numberSize = value;
    });
    const numberButton = numberRow.createEl("button", { text: t("pdf-editor-modal_0029"), cls: "qt-grow" });
    numberButton.addEventListener("click", () => this.numberContent());

    const shapeRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentSelect(shapeRow, t("pdf-editor-modal_0121"), t("pdf-editor-modal_0122"), SHAPES, this.content.shape, (value) => {
      this.content.shape = value;
    });
    this.contentSelect(shapeRow, t("pdf-editor-modal_0106"), t("pdf-editor-modal_0123"), TEXT_POSITIONS, this.content.shapePosition, (value) => {
      this.content.shapePosition = value;
    });
    this.contentInput(shapeRow, t("pdf-editor-modal_0124"), "number", t("pdf-editor-modal_0125"), this.content.shapeWidth, (value) => {
      this.content.shapeWidth = value;
    });
    this.contentInput(shapeRow, t("pdf-editor-modal_0126"), "number", t("pdf-editor-modal_0127"), this.content.shapeHeight, (value) => {
      this.content.shapeHeight = value;
    });
    this.contentSelect(shapeRow, t("pdf-editor-modal_0103"), t("pdf-editor-modal_0128"), INK_COLORS, this.content.shapeColor, (value) => {
      this.content.shapeColor = value;
    });
    this.contentSelect(shapeRow, t("pdf-editor-modal_0129"), t("pdf-editor-modal_0130"), SHAPE_FILLS, this.content.shapeFill, (value) => {
      this.content.shapeFill = value;
    });
    this.pageSelect(shapeRow, t("pdf-editor-modal_0131"), "shapePage");
    const shapeButton = shapeRow.createEl("button", { text: t("pdf-editor-modal_0030"), cls: "qt-grow" });
    shapeButton.addEventListener("click", () => this.shapeContent());

    const paperRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentSelect(paperRow, t("pdf-editor-modal_0132"), t("pdf-editor-modal_0133"), PAGE_SIZES.map((entry) => entry.label), this.content.pageSize, (value) => {
      this.content.pageSize = value;
    });
    this.pageSelect(paperRow, t("pdf-editor-modal_0134"), "resizePage");
    const paperButton = paperRow.createEl("button", { text: t("pdf-editor-modal_0031"), cls: "qt-grow" });
    paperButton.addEventListener("click", () => this.resizeContent());

    host.createEl("h4", { text: t("pdf-editor-modal_0032") });
    const linkRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    const linkUrl = linkRow.createEl("input", { cls: "qt-pdf-editor-input", type: "text" });
    linkUrl.setAttribute("aria-label", t("pdf-editor-modal_0093"));
    linkUrl.placeholder = t("pdf-editor-modal_0429");
    linkUrl.value = this.content.linkUrl;
    linkUrl.addEventListener("change", () => {
      this.content.linkUrl = linkUrl.value;
    });
    this.contentSelect(linkRow, t("pdf-editor-modal_0135"), t("pdf-editor-modal_0136"), ["url", "page"], this.content.linkTarget, (value) => {
      this.content.linkTarget = value;
    });
    this.contentInput(linkRow, t("pdf-editor-modal_0137"), "number", t("pdf-editor-modal_0138"), this.content.linkTo, (value) => {
      this.content.linkTo = value;
    });
    linkRow.createSpan({ cls: "qt-hint", text: this.linksSummary() });

    const linkBox = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    for (const [key, labelKey, ariaKey] of [["linkX", "pdf-editor-modal_0139", "pdf-editor-modal_0142"], ["linkY", "pdf-editor-modal_0140", "pdf-editor-modal_0143"], ["linkWidth", "pdf-editor-modal_0109", "pdf-editor-modal_0144"], ["linkHeight", "pdf-editor-modal_0141", "pdf-editor-modal_0145"]]) {
      this.contentInput(linkBox, t(labelKey), "number", t(ariaKey), this.content[key], (value) => { // i18n-allow-dynamic: labelKey/ariaKey are always catalogue keys from the row above
        this.content[key] = value;
      });
    }
    this.pageSelect(linkBox, t("pdf-editor-modal_0146"), "linkPage");
    const linkButton = linkBox.createEl("button", { text: t("pdf-editor-modal_0033"), cls: "qt-grow" });
    linkButton.addEventListener("click", () => this.linkContent());

    const removeRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(removeRow, t("pdf-editor-modal_0147"), "number", t("pdf-editor-modal_0148"), this.content.linkRemove, (value) => {
      this.content.linkRemove = value;
    });
    const removeButton = removeRow.createEl("button", { text: t("pdf-editor-modal_0034"), cls: "qt-grow" });
    removeButton.addEventListener("click", () => this.removeLinksContent(false));
    const removeAllButton = removeRow.createEl("button", { text: t("pdf-editor-modal_0035"), cls: "qt-grow" });
    removeAllButton.addEventListener("click", () => this.removeLinksContent(true));

    const changeRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(changeRow, t("pdf-editor-modal_0149"), "number", t("pdf-editor-modal_0150"), this.content.linkEdit, (value) => {
      this.content.linkEdit = value;
    });
    const changeButton = changeRow.createEl("button", { text: t("pdf-editor-modal_0036"), cls: "qt-grow" });
    changeButton.addEventListener("click", () => this.changeLinkContent());
    changeRow.createSpan({ cls: "qt-hint", text: this.linkKindHint() });
    changeRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0037") });

    const changeKindRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentSelect(changeKindRow, t("pdf-editor-modal_0151"), t("pdf-editor-modal_0152"), ["url", "page", "launch", "named", "remote"], this.content.linkChangeKind, (value) => {
      this.content.linkChangeKind = value;
    });
    this.contentInput(changeKindRow, t("pdf-editor-modal_0153"), "text", t("pdf-editor-modal_0154"), this.content.linkLaunchFile, (value) => {
      this.content.linkLaunchFile = value;
    });
    this.contentInput(changeKindRow, t("pdf-editor-modal_0155"), "text", t("pdf-editor-modal_0156"), this.content.linkNamedDest, (value) => {
      this.content.linkNamedDest = value;
    });
    this.contentInput(changeKindRow, t("pdf-editor-modal_0157"), "text", t("pdf-editor-modal_0158"), this.content.linkRemoteFile, (value) => {
      this.content.linkRemoteFile = value;
    });
    this.contentInput(changeKindRow, t("pdf-editor-modal_0159"), "text", t("pdf-editor-modal_0160"), this.content.linkRemoteDest, (value) => {
      this.content.linkRemoteDest = value;
    });
    changeKindRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0038") });

    const linkAreaRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    for (const [key, labelKey, ariaKey] of [["linkAreaLeft", "pdf-editor-modal_0161", "pdf-editor-modal_0165"], ["linkAreaTop", "pdf-editor-modal_0162", "pdf-editor-modal_0166"], ["linkAreaWidth", "pdf-editor-modal_0163", "pdf-editor-modal_0167"], ["linkAreaHeight", "pdf-editor-modal_0164", "pdf-editor-modal_0168"]]) {
      this.contentInput(linkAreaRow, t(labelKey), "number", t(ariaKey), this.content[key], (value) => { // i18n-allow-dynamic: labelKey/ariaKey are always catalogue keys from the row above
        this.content[key] = value;
      });
    }
    const moveButton = linkAreaRow.createEl("button", { text: t("pdf-editor-modal_0039"), cls: "qt-grow" });
    moveButton.addEventListener("click", () => this.moveLinkContent());
    linkAreaRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0040") });

    const linkPageRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(linkPageRow, t("pdf-editor-modal_0169"), "number", t("pdf-editor-modal_0170"), this.content.linkPageTo, (value) => {
      this.content.linkPageTo = value;
    });
    const pageMoveButton = linkPageRow.createEl("button", { text: t("pdf-editor-modal_0041"), cls: "qt-grow" });
    pageMoveButton.addEventListener("click", () => this.moveLinkToPageContent());
    linkPageRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0042") });

    const styleRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(styleRow, t("pdf-editor-modal_0124"), "number", t("pdf-editor-modal_0171"), this.content.linkStyleWidth, (value) => {
      this.content.linkStyleWidth = value;
    });
    this.contentSelect(styleRow, t("pdf-editor-modal_0172"), t("pdf-editor-modal_0173"), ["keep", "solid", "dashed", "beveled", "inset", "underline"], this.content.linkStyleBorder, (value) => {
      this.content.linkStyleBorder = value;
    });
    this.contentSelect(styleRow, t("pdf-editor-modal_0174"), t("pdf-editor-modal_0175"), ["keep", "solid", "dashed", "dotted", "custom"], this.content.linkStyleDash, (value) => {
      this.content.linkStyleDash = value;
    });
    this.contentInput(styleRow, t("pdf-editor-modal_0176"), "text", t("pdf-editor-modal_0177"), this.content.linkStylePattern, (value) => {
      this.content.linkStylePattern = value;
    });
    this.contentInput(styleRow, t("pdf-editor-modal_0178"), "text", t("pdf-editor-modal_0179"), this.content.linkStylePhase, (value) => {
      this.content.linkStylePhase = value;
    });
    this.contentSelect(styleRow, t("pdf-editor-modal_0180"), t("pdf-editor-modal_0181"), ["keep", "none", "invert", "outline", "push"], this.content.linkStyleHighlight, (value) => {
      this.content.linkStyleHighlight = value;
    });
    const styleButton = styleRow.createEl("button", { text: t("pdf-editor-modal_0043"), cls: "qt-grow" });
    styleButton.addEventListener("click", () => this.styleLinkContent());
    styleRow.createSpan({ cls: "qt-hint", text: this.linkStyleHint() });

    host.createEl("h4", { text: t("pdf-editor-modal_0044") });
    const bookmarkRow = host.createDiv({ cls: "qt-pdf-editor-row" });
    const bookmarkArea = bookmarkRow.createEl("textarea", { cls: "qt-pdf-editor-input" });
    bookmarkArea.setAttribute("aria-label", t("pdf-editor-modal_0094"));
    bookmarkArea.rows = 4;
    if (this.content.bookmarks === null) this.content.bookmarks = formatBookmarkText(readOutline(this.doc).entries);
    bookmarkArea.value = this.content.bookmarks;
    bookmarkArea.addEventListener("change", () => {
      this.content.bookmarks = bookmarkArea.value;
    });
    bookmarkRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0045") });
    const bookmarkViewRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(bookmarkViewRow, t("pdf-editor-modal_0182"), "number", t("pdf-editor-modal_0183"), this.content.bookmarkZoom, (value) => {
      this.content.bookmarkZoom = value;
    });
    this.contentInput(bookmarkViewRow, t("pdf-editor-modal_0184"), "number", t("pdf-editor-modal_0185"), this.content.bookmarkTop, (value) => {
      this.content.bookmarkTop = value;
    });
    bookmarkViewRow.createSpan({ cls: "qt-hint", text: t("pdf-editor-modal_0046") });
    const bookmarkButton = bookmarkViewRow.createEl("button", { text: t("pdf-editor-modal_0047"), cls: "qt-grow" });
    bookmarkButton.addEventListener("click", () => this.bookmarksContent());

    host.createEl("h4", { text: t("pdf-editor-modal_0048") });
    const watermarkRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    const watermarkText = watermarkRow.createEl("input", { cls: "qt-pdf-editor-input", type: "text" });
    watermarkText.setAttribute("aria-label", t("pdf-editor-modal_0095"));
    watermarkText.placeholder = t("pdf-editor-modal_0096");
    watermarkText.value = this.content.watermarkText;
    watermarkText.addEventListener("change", () => {
      this.content.watermarkText = watermarkText.value;
    });
    this.contentInput(watermarkRow, t("pdf-editor-modal_0101"), "number", t("pdf-editor-modal_0186"), this.content.watermarkSize, (value) => {
      this.content.watermarkSize = value;
    });
    this.contentInput(watermarkRow, t("pdf-editor-modal_0187"), "number", t("pdf-editor-modal_0188"), this.content.watermarkOpacity, (value) => {
      this.content.watermarkOpacity = value;
    });
    this.contentSelect(watermarkRow, t("pdf-editor-modal_0103"), t("pdf-editor-modal_0189"), INK_COLORS, this.content.watermarkColor, (value) => {
      this.content.watermarkColor = value;
    });
    this.contentSelect(watermarkRow, t("pdf-editor-modal_0190"), t("pdf-editor-modal_0191"), ["0", "30", "45", "60", "90"], this.content.watermarkAngle, (value) => {
      this.content.watermarkAngle = value;
    });
    this.pageSelect(watermarkRow, t("pdf-editor-modal_0192"), "watermarkPage");
    const watermarkButton = watermarkRow.createEl("button", { text: t("pdf-editor-modal_0049"), cls: "qt-grow" });
    watermarkButton.addEventListener("click", () => this.watermarkContent());

    this.content.properties = this.readProperties();
    const propertyRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    for (const [key, labelKey, ariaKey] of [["title", "pdf-editor-modal_0193", "pdf-editor-modal_0197"], ["author", "pdf-editor-modal_0194", "pdf-editor-modal_0198"], ["subject", "pdf-editor-modal_0195", "pdf-editor-modal_0199"], ["keywords", "pdf-editor-modal_0196", "pdf-editor-modal_0200"]]) {
      const field = this.contentInput(propertyRow, t(labelKey), "text", t(ariaKey), this.content.properties[key], (value) => { // i18n-allow-dynamic: labelKey/ariaKey are always catalogue keys from the row above
        this.content.properties[key] = value;
      });
      if (key === "keywords") field.placeholder = t("pdf-editor-modal_0097");
    }
    const propertyButton = propertyRow.createEl("button", { text: t("pdf-editor-modal_0050"), cls: "qt-grow" });
    propertyButton.addEventListener("click", () => this.propertiesContent());

    const splitRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(splitRow, t("pdf-editor-modal_0201"), "number", t("pdf-editor-modal_0202"), this.content.splitEvery, (value) => {
      this.content.splitEvery = value;
    });
    const splitButton = splitRow.createEl("button", { text: t("pdf-editor-modal_0051"), cls: "qt-grow" });
    splitButton.addEventListener("click", () => this.splitContent());

    this.fieldHost = host.createDiv({ cls: "qt-pdf-editor-newfield" });
    this.renderFieldForm();

    if (this.annotations.length) {
      const markRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
      const burn = markRow.createEl("button", { text: t("pdf-editor-modal_0052"), cls: "qt-grow" });
      burn.setAttribute("aria-label", t("pdf-editor-modal_0098"));
      burn.addEventListener("click", () => this.burnContent());
      markRow.createSpan({
        cls: "qt-hint",
        text: tp("pdf-editor-modal_0090", this.annotations.length),
      });
    }
  }

  /** The small form builder: one new fillable field, placed in PDF points. */
  renderFieldForm() {
    const host = this.fieldHost;
    if (!host) return;
    host.empty();
    host.createEl("h4", { text: t("pdf-editor-modal_0053") });
    host.createEl("p", {
      cls: "qt-hint",
      text: t("pdf-editor-modal_0054"),
    });
    const row = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(row, t("pdf-editor-modal_0203"), "text", t("pdf-editor-modal_0204"), this.content.fieldLabel, (value) => {
      this.content.fieldLabel = value;
    });
    this.contentSelect(row, t("pdf-editor-modal_0205"), t("pdf-editor-modal_0206"), ["text", "checkbox", "dropdown", "radio"], this.content.fieldType || "text", (value) => {
      this.content.fieldType = value;
      this.renderFieldForm();
    });
    const pages = this.doc ? this.doc.getPageCount() : 0;
    if (pages) {
      const names = [];
      for (let index = 1; index <= pages; index++) names.push(`Page ${index}`);
      const current = `Page ${Math.min(pages, Math.max(1, Number(this.content.fieldPage || 0) + 1))}`;
      this.contentSelect(row, t("pdf-editor-modal_0207"), t("pdf-editor-modal_0208"), names, current, (value) => {
        const match = /^Page (\d+)$/.exec(str(value));
        this.content.fieldPage = String(match ? Number(match[1]) - 1 : 0);
      });
    }
    this.contentInput(row, t("pdf-editor-modal_0209"), "number", t("pdf-editor-modal_0210"), this.content.fieldX, (value) => {
      this.content.fieldX = value;
    });
    this.contentInput(row, t("pdf-editor-modal_0211"), "number", t("pdf-editor-modal_0212"), this.content.fieldY, (value) => {
      this.content.fieldY = value;
    });
    this.contentInput(row, t("pdf-editor-modal_0213"), "number", t("pdf-editor-modal_0214"), this.content.fieldWidth, (value) => {
      this.content.fieldWidth = value;
    });
    this.contentInput(row, t("pdf-editor-modal_0215"), "number", t("pdf-editor-modal_0216"), this.content.fieldHeight, (value) => {
      this.content.fieldHeight = value;
    });

    const type = this.content.fieldType || "text";
    const detail = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    if (type === "text") {
      this.contentInput(detail, t("pdf-editor-modal_0217"), "text", t("pdf-editor-modal_0218"), this.content.fieldValue, (value) => {
        this.content.fieldValue = value;
      });
    } else if (type === "checkbox") {
      const wrap = detail.createEl("label", { cls: "qt-pdf-editor-field-group" });
      const box = wrap.createEl("input", { type: "checkbox" });
      box.checked = Boolean(this.content.fieldChecked);
      box.setAttribute("aria-label", t("pdf-editor-modal_0099"));
      box.addEventListener("change", () => {
        this.content.fieldChecked = Boolean(box.checked);
      });
      wrap.createSpan({ text: t("pdf-editor-modal_0055") });
    } else {
      const options = this.contentInput(detail, t("pdf-editor-modal_0219"), "text", t("pdf-editor-modal_0220"), this.content.fieldOptions, (value) => {
        this.content.fieldOptions = value;
      });
      options.placeholder = t("pdf-editor-modal_0097");
      this.contentInput(detail, t("pdf-editor-modal_0221"), "text", t("pdf-editor-modal_0222"), this.content.fieldSelect, (value) => {
        this.content.fieldSelect = value;
      });
    }
    const button = host.createEl("button", { text: t("pdf-editor-modal_0056"), cls: "qt-grow" });
    button.setAttribute("aria-label", t("pdf-editor-modal_0100"));
    button.addEventListener("click", () => this.addFieldContent());

    host.createEl("h4", { text: t("pdf-editor-modal_0057") });
    host.createEl("p", {
      cls: "qt-hint",
      text: t("pdf-editor-modal_0058"),
    });
    const manageRow = host.createDiv({ cls: "qt-row qt-pdf-editor-row" });
    this.contentInput(manageRow, t("pdf-editor-modal_0223"), "text", t("pdf-editor-modal_0224"), this.content.fieldManage, (value) => {
      this.content.fieldManage = value;
    });
    this.contentInput(manageRow, t("pdf-editor-modal_0225"), "text", t("pdf-editor-modal_0226"), this.content.fieldRename, (value) => {
      this.content.fieldRename = value;
    });
    const renameButton = manageRow.createEl("button", { text: t("pdf-editor-modal_0059"), cls: "qt-grow" });
    renameButton.addEventListener("click", () => this.renameField());
    const deleteButton = manageRow.createEl("button", { text: t("pdf-editor-modal_0060"), cls: "qt-grow" });
    deleteButton.addEventListener("click", () => this.deleteField());
  }

  renameField() {
    return this.runMutation(t("pdf-editor-modal_0292"), () => renameFormField(this.doc, this.content.fieldManage, this.content.fieldRename), (result) => {
      this.fields = formFields(this.doc).fields;
      this.content.fieldManage = result.to;
      this.content.fieldRename = "";
      this.renderFields();
      this.renderContent();
      this.renderFooter();
      this.setStatus(t("pdf-editor-modal_0333", { from: result.from, to: result.to }));
    });
  }

  deleteField() {
    return this.runMutation(t("pdf-editor-modal_0286"), () => deleteFormField(this.doc, this.content.fieldManage), (result) => {
      this.fields = formFields(this.doc).fields;
      this.content.fieldManage = "";
      this.renderFields();
      this.renderContent();
      this.renderFooter();
      this.setStatus(tp("pdf-editor-modal_0334", result.widgets, { name: result.name }));
    });
  }

  /** One undo step; nothing reaches the vault before Save. */
  addFieldContent() {
    const options = str(this.content.fieldOptions)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    return this.runMutation(t("pdf-editor-modal_0282"), async () => {
      const result = await addFormField(this.doc, {
        label: this.content.fieldLabel,
        type: this.content.fieldType || "text",
        page: Number(this.content.fieldPage || 0),
        x: Number(this.content.fieldX),
        y: Number(this.content.fieldY),
        width: Number(this.content.fieldWidth),
        height: Number(this.content.fieldHeight),
        value: str(this.content.fieldValue),
        select: str(this.content.fieldSelect),
        checked: this.content.fieldChecked === true,
        options,
      });
      if (result.ok) this.fields = formFields(this.doc).fields;
      return result;
    }, (result) => {
      this.renderFields();
      this.setStatus(t("pdf-editor-modal_0335", { name: result.name, page: result.page + 1 }));
    });
  }

  /** A labelled field in the content section; the label sits above its input. */
  contentInput(row, label, type, ariaLabel, value, onChange) {
    const wrap = row.createEl("label", { cls: "qt-pdf-editor-field-group" });
    wrap.createSpan({ text: label });
    const input = wrap.createEl("input", { cls: "qt-pdf-editor-input", type });
    input.setAttribute("aria-label", ariaLabel);
    input.value = str(value);
    input.addEventListener("change", () => onChange(input.value));
    return input;
  }

  contentSelect(row, label, ariaLabel, options, value, onChange) {
    const wrap = row.createEl("label", { cls: "qt-pdf-editor-field-group" });
    wrap.createSpan({ text: label });
    const select = wrap.createEl("select", { cls: "dropdown" });
    select.setAttribute("aria-label", ariaLabel);
    for (const option of options) {
      const optionKey = OPTION_LABELS[option];
      select.createEl("option", { text: optionKey ? t(optionKey) : option, attr: { value: option } }); // i18n-allow-dynamic: optionKey is always one of the OPTION_LABELS literals above
    }
    select.value = str(value);
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  /** "All pages" plus every page, so content can go on one page or all of them. */
  pageSelect(row, ariaLabel, key) {
    const wrap = row.createEl("label", { cls: "qt-pdf-editor-field-group" });
    wrap.createSpan({ text: t("pdf-editor-modal_0061") });
    const select = wrap.createEl("select", { cls: "dropdown" });
    select.setAttribute("aria-label", ariaLabel);
    select.createEl("option", { text: t("pdf-editor-modal_0062"), attr: { value: "all" } });
    this.pages.forEach((page) => select.createEl("option", { text: t("pdf-editor-modal_0087", { number: page.number }), attr: { value: String(page.index) } }));
    select.value = str(this.content[key]);
    select.addEventListener("change", () => {
      this.content[key] = select.value;
    });
    return select;
  }

  /** One content edit: the mutation, its history step, then the previews. */
  runContentEdit(label, task, message) {
    return this.runMutation(label, task, async (result) => {
      this.renderPages();
      this.setStatus(message(result));
      await this.refreshPreviews();
    });
  }

  /** Re-renders the page previews from the edited document, so crop and text show. */
  async refreshPreviews() {
    if (!this.doc || !this.pages.length || this.pages.length > MAX_THUMBNAILS) return;
    const token = ++this.thumbToken;
    try {
      const saved = await savePdf(this.doc);
      if (!saved.ok || token !== this.thumbToken) return;
      const rendered = await renderPdfPagesAsPng(saved.bytes, `1-${this.pages.length}`, null, THUMBNAIL_SCALE);
      if (token !== this.thumbToken) return;
      for (const page of rendered.pages || []) {
        const key = this.originOrder[page.n - 1];
        if (!key) continue;
        const previous = this.thumbnails.get(key);
        if (previous) {
          try {
            URL.revokeObjectURL(previous);
          } catch (error) {
            /* ignore */
          }
        }
        const url = URL.createObjectURL(new Blob([page.png], { type: "image/png" }));
        this.thumbnails.set(key, url);
        this.thumbUrls.push(url);
      }
      this.renderPages();
    } catch (error) {
      /* previews are optional; the edit itself already succeeded */
    }
  }

  addTextContent() {
    return this.runContentEdit(t("pdf-editor-modal_0301"), () => addText(this.doc, {
      text: this.content.text,
      size: Number(this.content.size) || 12,
      color: this.content.color,
      font: this.content.font,
      position: this.content.position,
      pages: this.content.textPage === "all" ? "all" : Number(this.content.textPage),
    }), (value) => {
      const pagesBit = value.pages === 1 ? t("pdf-editor-modal_0338", { pages: value.pages }) : t("pdf-editor-modal_0339", { pages: value.pages });
      return tp("pdf-editor-modal_0337", value.drawn, { pages: pagesBit });
    });
  }

  pickImage() {
    new ImagePickerModal(this.app, {}, (file) => {
      this.content.image = file;
      this.content.imagePath = file.path;
      this.renderContent();
    }).open();
  }

  placeImageContent() {
    const image = this.content.image;
    if (!image) {
      this.setStatus(t("pdf-editor-modal_0336"));
      return Promise.resolve({ ok: false, reason: "empty" });
    }
    return this.runContentEdit(t("pdf-editor-modal_0302"), async () => {
      const bytes = await this.app.vault.readBinary(image);
      return addImage(this.doc, {
        bytes,
        width: (Number(this.content.imageWidth) || 40) / 100,
        position: this.content.position,
        pages: this.content.imagePage === "all" ? "all" : Number(this.content.imagePage),
      });
    }, (value) => {
      const pagesBit = value.pages === 1 ? t("pdf-editor-modal_0338", { pages: value.pages }) : t("pdf-editor-modal_0339", { pages: value.pages });
      return tp("pdf-editor-modal_0340", value.pages, { pages: pagesBit });
    });
  }

  cropContent() {
    return this.runContentEdit(t("pdf-editor-modal_0303"), () => cropPages(
      this.doc,
      {
        top: Number(this.content.cropTop) || 0,
        right: Number(this.content.cropRight) || 0,
        bottom: Number(this.content.cropBottom) || 0,
        left: Number(this.content.cropLeft) || 0,
      },
      { pages: "all" },
    ), (value) => tp("pdf-editor-modal_0341", value.pages));
  }

  numberContent() {
    return this.runContentEdit(t("pdf-editor-modal_0304"), () => addPageNumbers(this.doc, {
      format: this.content.numberFormat,
      size: Number(this.content.numberSize) || 9,
      pages: "all",
    }), (value) => tp("pdf-editor-modal_0342", value.pages));
  }

  shapeContent() {
    return this.runContentEdit(t("pdf-editor-modal_0305"), () => addShape(this.doc, {
      shape: this.content.shape,
      position: this.content.shapePosition,
      width: Number(this.content.shapeWidth),
      height: Number(this.content.shapeHeight),
      color: this.content.shapeColor,
      fill: this.content.shapeFill,
      pages: this.content.shapePage === "all" ? "all" : Number(this.content.shapePage),
    }), (value) => {
      const pagesBit = value.pages === 1 ? t("pdf-editor-modal_0338", { pages: value.pages }) : t("pdf-editor-modal_0339", { pages: value.pages });
      return t("pdf-editor-modal_0343", { shape: value.shape, pages: pagesBit });
    });
  }

  resizeContent() {
    const preset = PAGE_SIZES.find((entry) => entry.label === this.content.pageSize) || PAGE_SIZES[0];
    return this.runContentEdit(t("pdf-editor-modal_0306"), () => resizePages(this.doc, {
      size: preset.id,
      pages: this.content.resizePage === "all" ? "all" : Number(this.content.resizePage),
    }), (value) => {
      const skippedBit = value.skipped ? t("pdf-editor-modal_0344", { n: value.skipped }) : "";
      return tp("pdf-editor-modal_0345", value.resized, { w: Math.round(value.width), h: Math.round(value.height), skipped: skippedBit });
    });
  }

  linkContent() {
    return this.runMutation(t("pdf-editor-modal_0283"), () => addLink(this.doc, {
      target: this.content.linkTarget,
      url: this.content.linkUrl,
      to: Number(this.content.linkTo),
      area: {
        x: (Number(this.content.linkX) || 0) / 100,
        y: (Number(this.content.linkY) || 0) / 100,
        width: (Number(this.content.linkWidth) || 0) / 100,
        height: (Number(this.content.linkHeight) || 0) / 100,
      },
      pages: this.content.linkPage === "all" ? "all" : Number(this.content.linkPage),
    }), (result) => {
      this.renderContent();
      const target = result.target === "url"
        ? t("pdf-editor-modal_0347", { url: result.url })
        : t("pdf-editor-modal_0348", { to: result.to });
      this.setStatus(tp("pdf-editor-modal_0346", result.pages, { target })); // 0346 is a .one/.other pair
    });
  }

  bookmarksContent() {
    const parsed = parseBookmarkText(this.content.bookmarks);
    if (!parsed.ok) {
      this.setStatus(parsed.message);
      return Promise.resolve(parsed);
    }
    const view = { zoom: this.content.bookmarkZoom, top: this.content.bookmarkTop };
    return this.runMutation(t("pdf-editor-modal_0293"), () => setOutline(this.doc, parsed.entries, view), (result) => {
      this.content.bookmarks = formatBookmarkText(parsed.entries);
      this.renderContent();
      const zoomBit = result.view && result.view.zoom ? t("pdf-editor-modal_0350", { zoom: result.view.zoom }) : t("pdf-editor-modal_0352");
      const topBit = result.view && result.view.top ? t("pdf-editor-modal_0351", { top: result.view.top }) : "";
      const at = result.view ? zoomBit + topBit : t("pdf-editor-modal_0353");
      const levelsBit = result.depth === 1 ? t("pdf-editor-modal_0355", { levels: result.depth }) : t("pdf-editor-modal_0356", { levels: result.depth });
      this.setStatus(result.written
        ? tp("pdf-editor-modal_0354", result.written, { levels: levelsBit, at })
        : t("pdf-editor-modal_0349"));
    });
  }

  /** Replaces one link's rectangle in place, keeping its address. */
  moveLinkContent() {
    const fields = [this.content.linkAreaLeft, this.content.linkAreaTop, this.content.linkAreaWidth, this.content.linkAreaHeight]
      .map((value) => String(value ?? "").trim());
    return this.runMutation(t("pdf-editor-modal_0289"), () => updateLink(this.doc, {
      index: Number(this.content.linkEdit),
      area: {
        x: fields[0] === "" ? NaN : Number(fields[0]) / 100,
        y: fields[1] === "" ? NaN : Number(fields[1]) / 100,
        width: fields[2] === "" ? NaN : Number(fields[2]) / 100,
        height: fields[3] === "" ? NaN : Number(fields[3]) / 100,
      },
    }), (result) => {
      this.renderContent();
      this.setStatus(t("pdf-editor-modal_0358", { index: result.index, page: result.page, w: fields[2], h: fields[3], x: fields[0], y: fields[1] }));
    });
  }

  /** Restyles one numbered link in place, as an ordinary undoable edit. */
  styleLinkContent() {
    const widthText = String(this.content.linkStyleWidth ?? "").trim();
    const style = {};
    if (widthText !== "") style.width = Number(widthText);
    if (this.content.linkStyleBorder !== "keep" && this.content.linkStyleBorder !== "") style.border = String(this.content.linkStyleBorder);
    if (this.content.linkStyleDash !== "keep" && this.content.linkStyleDash !== "") style.dash = String(this.content.linkStyleDash);
    const patternText = String(this.content.linkStylePattern ?? "").trim();
    if (patternText !== "") style.pattern = patternText;
    const phaseText = String(this.content.linkStylePhase ?? "").trim();
    if (phaseText !== "") style.phase = /^(none|clear|off)$/i.test(phaseText) ? null : Number(phaseText);
    if (this.content.linkStyleHighlight !== "keep" && this.content.linkStyleHighlight !== "") style.highlight = String(this.content.linkStyleHighlight);
    return this.runMutation(t("pdf-editor-modal_0295"), () => updateLink(this.doc, { index: Number(this.content.linkEdit), style }), (result) => {
      this.renderContent();
      const phase = result.style.phase !== undefined ? t("pdf-editor-modal_0409", { phase: result.style.phase }) : "";
      const dash = result.style.dash === "solid" || result.style.dash === result.style.border ? "" : result.style.dash === "custom" ? t("pdf-editor-modal_0428", { pattern: result.style.pattern.join(" "), phase }) : t("pdf-editor-modal_0411", { dash: result.style.dash });
      const border = result.style.width > 0 ? t("pdf-editor-modal_0416", { w: result.style.width, b: result.style.border, dash }) : t("pdf-editor-modal_0408");
      const highlight = result.style.highlight === "none" ? t("pdf-editor-modal_0412") : t("pdf-editor-modal_0417", { h: result.style.highlight });
      this.setStatus(t("pdf-editor-modal_0418", { index: result.index, page: result.page, border, highlight }));
    });
  }

  /** The current styling of the link at the Change number, read back from the file. */
  linkStyleHint() {
    if (!this.doc) return t("pdf-editor-modal_0072");
    const found = readLinks(this.doc);
    if (!found.ok || !found.total) return t("pdf-editor-modal_0073");
    const index = Math.round(Number(this.content.linkEdit));
    if (!Number.isFinite(index) || index < 1 || index > found.links.length) return tp("pdf-editor-modal_0381", found.total);
    const style = found.links[index - 1].style;
    const border = style.width > 0 ? t("pdf-editor-modal_0407", { w: style.width, b: style.border }) : t("pdf-editor-modal_0408");
    const phase = style.phase !== undefined ? t("pdf-editor-modal_0409", { phase: style.phase }) : "";
    const dash = style.dash === "solid" || style.dash === style.border ? "" : style.dash === "custom" ? t("pdf-editor-modal_0410", { pattern: style.pattern.join(" "), phase }) : t("pdf-editor-modal_0411", { dash: style.dash });
    const highlight = style.highlight === "none" ? t("pdf-editor-modal_0412") : t("pdf-editor-modal_0413", { style: style.highlight });
    return t("pdf-editor-modal_0074", { index, border, dash, highlight });
  }

  /** Moves the same annotation to another page, with an optional new box there. */
  moveLinkToPageContent() {
    const fields = [this.content.linkAreaLeft, this.content.linkAreaTop, this.content.linkAreaWidth, this.content.linkAreaHeight]
      .map((value) => String(value ?? "").trim());
    const filled = fields.filter((value) => value !== "").length;
    const area = filled === 0
      ? undefined
      : {
        x: fields[0] === "" ? NaN : Number(fields[0]) / 100,
        y: fields[1] === "" ? NaN : Number(fields[1]) / 100,
        width: fields[2] === "" ? NaN : Number(fields[2]) / 100,
        height: fields[3] === "" ? NaN : Number(fields[3]) / 100,
      };
    const pageField = String(this.content.linkPageTo ?? "").trim();
    return this.runMutation(t("pdf-editor-modal_0288"), () => updateLink(this.doc, {
      index: Number(this.content.linkEdit),
      page: pageField === "" ? NaN : Number(pageField),
      area,
    }), (result) => {
      this.renderContent();
      this.setStatus(t("pdf-editor-modal_0357", { index: result.index, page: result.page, fromPage: result.fromPage }));
    });
  }

  /** Retargets one numbered link in place, as an ordinary undoable edit. */
  changeLinkContent() {
    const kind = String(this.content.linkChangeKind || "url");
    const opts = { index: Number(this.content.linkEdit), target: kind };
    if (kind === "page") opts.to = Number(this.content.linkTo);
    else if (kind === "launch") opts.file = this.content.linkLaunchFile;
    else if (kind === "named") opts.name = this.content.linkNamedDest;
    else if (kind === "remote") {
      opts.file = this.content.linkRemoteFile;
      const destination = String(this.content.linkRemoteDest ?? "").trim();
      if (/^\d+$/.test(destination)) opts.to = Number(destination);
      else if (destination !== "") opts.name = destination;
    } else opts.url = this.content.linkUrl;
    return this.runMutation(t("pdf-editor-modal_0285"), () => updateLink(this.doc, opts), (result) => {
      this.renderContent();
      const instead = result.fromKind && result.fromKind !== result.target ? t("pdf-editor-modal_0365", { words: this.linkKindWords(result.fromKind) }) : "";
      const opened = result.target === "url" ? result.url
        : result.target === "page" ? t("pdf-editor-modal_0419", { to: result.to })
          : result.target === "launch" ? result.file
            : result.target === "remote" ? (result.to ? t("pdf-editor-modal_0362", { file: result.file, to: result.to }) : t("pdf-editor-modal_0363", { file: result.file, name: result.name }))
              : t("pdf-editor-modal_0364", { name: result.name });
      const verb = result.target === "page" ? t("pdf-editor-modal_0359") : t("pdf-editor-modal_0360");
      this.setStatus(t("pdf-editor-modal_0366", { index: result.index, page: result.page, verb, opened, instead }));
    });
  }

  /** Removes one numbered link, or all of them, as an ordinary undoable edit. */
  removeLinksContent(all) {
    return this.runMutation(t("pdf-editor-modal_0291"), () => removeLinks(this.doc, all ? { all: true } : { index: Number(this.content.linkRemove) }), (result) => {
      this.renderContent();
      const pagesBit = result.pages.length === 1 ? t("pdf-editor-modal_0368") : t("pdf-editor-modal_0369");
      this.setStatus(tp("pdf-editor-modal_0367", result.removed, { pages: pagesBit, list: result.pages.join(", "), left: result.left }));
    });
  }

  /** A short read-only line about the links the document already carries. */
  linksSummary() {
    if (!this.doc) return t("pdf-editor-modal_0075");
    const found = readLinks(this.doc);
    if (!found.ok || !found.total) return t("pdf-editor-modal_0076");
    const shown = found.links.slice(0, 3).map((row) => this.linkTargetLine(row));
    const more = found.total > 3 ? " …" : "";
    return tp("pdf-editor-modal_0406", found.total, { shown: shown.join(", "), more });
  }

  /** What one link opens, as a short line in the Links summary. */
  linkTargetLine(row) {
    if (row.target === "url") return t("pdf-editor-modal_0394", { page: row.page, url: row.url });
    if (row.target === "page") return t("pdf-editor-modal_0395", { page: row.page, to: row.to });
    if (row.target === "launch") return t("pdf-editor-modal_0396", { page: row.page, file: row.file || t("pdf-editor-modal_0393") });
    if (row.target === "remote") {
      const pageBit = row.to ? t("pdf-editor-modal_0398", { to: row.to }) : "";
      const nameBit = row.name ? t("pdf-editor-modal_0426", { name: row.name }) : "";
      return t("pdf-editor-modal_0397", { page: row.page, file: row.file || t("pdf-editor-modal_0393"), extra: pageBit + nameBit });
    }
    if (row.target === "named") return t("pdf-editor-modal_0400", { page: row.page, name: row.name || t("pdf-editor-modal_0401") });
    if (row.target === "other") {
      const action = row.name ? t("pdf-editor-modal_0403", { name: row.name }) : t("pdf-editor-modal_0404");
      return t("pdf-editor-modal_0402", { page: row.page, action });
    }
    return t("pdf-editor-modal_0405", { page: row.page });
  }

  /** How a link action reads in the middle of a sentence. */
  linkKindWords(kind) {
    if (kind === "url") return t("pdf-editor-modal_0077");
    if (kind === "page") return t("pdf-editor-modal_0078");
    if (kind === "launch") return t("pdf-editor-modal_0079");
    if (kind === "remote") return t("pdf-editor-modal_0080");
    if (kind === "named") return t("pdf-editor-modal_0081");
    if (kind === "other") return t("pdf-editor-modal_0082");
    return t("pdf-editor-modal_0083");
  }

  /** What the link at the Change number opens, read back from the file. */
  linkKindHint() {
    if (!this.doc) return t("pdf-editor-modal_0084");
    const found = readLinks(this.doc);
    if (!found.ok || !found.total) return t("pdf-editor-modal_0085");
    const index = Math.round(Number(this.content.linkEdit));
    if (!Number.isFinite(index) || index < 1 || index > found.links.length) return tp("pdf-editor-modal_0381", found.total);
    const row = found.links[index - 1];
    if (row.target === "url") return t("pdf-editor-modal_0382", { index, url: row.url });
    if (row.target === "page") return t("pdf-editor-modal_0383", { index, to: row.to });
    if (row.target === "launch") return t("pdf-editor-modal_0384", { index, file: row.file || t("pdf-editor-modal_0393") });
    if (row.target === "remote") {
      const extra = row.to ? t("pdf-editor-modal_0390", { to: row.to }) : row.name ? t("pdf-editor-modal_0391", { name: row.name }) : "";
      return t("pdf-editor-modal_0385", { index, file: row.file || t("pdf-editor-modal_0399"), extra });
    }
    if (row.target === "named") {
      const extra = row.name ? t("pdf-editor-modal_0392", { name: row.name }) : "";
      return t("pdf-editor-modal_0386", { index, extra });
    }
    if (row.target === "other") {
      const action = row.name ? t("pdf-editor-modal_0388", { name: row.name }) : t("pdf-editor-modal_0389");
      return t("pdf-editor-modal_0387", { index, action });
    }
    return t("pdf-editor-modal_0086", { index });
  }

  /** The annotation tool as an ordinary edit: draw the sidecar marks now, undoably. */
  burnContent() {
    if (!this.annotations.length) {
      this.setStatus(t("pdf-editor-modal_0374"));
      return Promise.resolve({ ok: false, reason: "empty" });
    }
    const annotations = this.annotations.slice();
    const pageMap = this.originOrder.slice();
    return this.runMutation(t("pdf-editor-modal_0284"), async () => {
      const burned = await flattenAnnotations(this.doc, annotations, { pageMap });
      if (burned.ok) {
        this.annotations = [];
        this.flattenMarks = false;
      }
      return burned;
    }, (burned) => {
      this.renderContent();
      this.renderFooter();
      const pagesBit = burned.pages === 1 ? t("pdf-editor-modal_0372", { pages: burned.pages }) : t("pdf-editor-modal_0373", { pages: burned.pages });
      this.setStatus(tp("pdf-editor-modal_0375", burned.drawn, { pages: pagesBit }));
    });
  }

  /** The document's current properties, for the form and the status line. */
  readProperties() {
    const doc = this.doc;
    const read = (fn) => {
      if (!doc || typeof fn !== "function") return "";
      try {
        return str(fn());
      } catch (error) {
        return "";
      }
    };
    return {
      title: read(() => doc.getTitle()),
      author: read(() => doc.getAuthor()),
      subject: read(() => doc.getSubject()),
      keywords: read(() => doc.getKeywords()),
    };
  }

  propertiesContent() {
    const properties = this.content.properties || {};
    return this.runMutation(t("pdf-editor-modal_0294"), () => setDocumentProperties(this.doc, {
      title: properties.title,
      author: properties.author,
      subject: properties.subject,
      keywords: properties.keywords,
    }), () => {
      this.setStatus(t("pdf-editor-modal_0376"));
    });
  }

  watermarkContent() {
    return this.runContentEdit(t("pdf-editor-modal_0307"), () => addWatermark(this.doc, {
      text: this.content.watermarkText,
      size: Number(this.content.watermarkSize) || 72,
      opacity: (Number(this.content.watermarkOpacity) || 15) / 100,
      color: this.content.watermarkColor,
      angle: Number(this.content.watermarkAngle) || 0,
      pages: this.content.watermarkPage === "all" ? "all" : Number(this.content.watermarkPage),
    }), (value) => tp("pdf-editor-modal_0377", value.pages));
  }

  /** Splits into separate files beside the original; the edited document is untouched. */
  async splitContent() {
    if (this.busy || this.saving) return;
    this.setBusy(true);
    try {
      while (this.pendingEdits > 0) await this.queue;
      const result = await splitPdf(this.doc, Number(this.content.splitEvery));
      if (!result.ok) {
        this.setStatus(result.message);
        return;
      }
      const paths = [];
      for (let index = 0; index < result.parts.length; index++) {
        const path = await this.writeCopy(result.parts[index].bytes, `split ${index + 1}`);
        if (path) paths.push(path);
      }
      this.setStatus(paths.length
        ? tp("pdf-editor-modal_0378", paths.length, { paths: paths.join(", ") })
        : "The split files could not be written.");
    } catch (error) {
      this.setStatus(str(error && error.message ? error.message : error));
    } finally {
      this.setBusy(false);
    }
  }

  /* ---------------------------------------------------------------- save */

  renderFooter() {
    const host = this.actionsEl;
    if (!host) return;
    host.empty();
    if (this.annotations.length) {
      const label = host.createEl("label", { cls: "qt-pdf-editor-option" });
      const box = label.createEl("input", { type: "checkbox", attr: { "aria-label": t("pdf-editor-modal_0063") } });
      box.checked = this.flattenMarks;
      box.addEventListener("change", () => {
        this.flattenMarks = box.checked;
      });
      label.createSpan({ text: tp("pdf-editor-modal_0091", this.annotations.length) });
    }
    if (this.fields.length) {
      const label = host.createEl("label", { cls: "qt-pdf-editor-option" });
      const box = label.createEl("input", { type: "checkbox", attr: { "aria-label": t("pdf-editor-modal_0064") } });
      box.checked = this.flattenFields;
      box.addEventListener("change", () => {
        this.flattenFields = box.checked;
      });
      label.createSpan({ text: t("pdf-editor-modal_0065") });
    }
    const row = host.createDiv({ cls: "qt-row qt-pdf-editor-actions" });
    const save = row.createEl("button", { text: t("pdf-editor-modal_0066"), cls: "mod-cta qt-grow" });
    save.addEventListener("click", () => this.saveCopy());
    const cancel = row.createEl("button", { text: t("pdf-editor-modal_0067"), cls: "qt-grow" });
    cancel.addEventListener("click", () => this.close());
    host.createDiv({ cls: "qt-hint", text: t("pdf-editor-modal_0068") });
  }

  /** Writes bytes to a new file, never over an existing one. */
  async writeCopy(bytes, label) {
    if (this.plugin && typeof this.plugin.savePdfCopy === "function") {
      const written = await this.plugin.savePdfCopy(this.pdfPath, bytes, label);
      return str(written && written.path ? written.path : written);
    }
    const path = editedPathFor(this.pdfPath, (candidate) => Boolean(this.app.vault.getAbstractFileByPath(candidate)), label);
    await this.app.vault.createBinary(path, bytes);
    return path;
  }

  async saveCopy() {
    if (this.saving) return;
    this.setBusy(true);
    this.setStatus(t("pdf-editor-modal_0423"));
    try {
      // finish and snapshot every edit that was accepted before this save began
      while (this.pendingEdits > 0) await this.queue;
      this.saving = true;
      if (this.flattenMarks && this.annotations.length) {
        const burned = await flattenAnnotations(this.doc, this.annotations, { pageMap: this.originOrder });
        if (!burned.ok) {
          this.setStatus(burned.message);
          return;
        }
        this.flattenMarks = false;
        this.annotations = [];
        const burnPages = burned.pages === 1 ? t("pdf-editor-modal_0372", { pages: burned.pages }) : t("pdf-editor-modal_0373", { pages: burned.pages });
      this.setStatus(tp("pdf-editor-modal_0371", burned.drawn, { pages: burnPages }));
      }
      if (this.flattenFields && this.fields.length) {
        const flattened = await flattenForm(this.doc);
        if (!flattened.ok) {
          this.setStatus(flattened.message);
          return;
        }
        this.flattenFields = false;
        this.fields = [];
      }
      const saved = await savePdf(this.doc);
      if (!saved.ok) {
        this.setStatus(saved.message);
        return;
      }
      const path = await this.writeCopy(saved.bytes, "edited");
      if (!path) {
        this.setStatus(t("pdf-editor-modal_0427"));
        return;
      }
      this.bytes = saved.bytes;
      this.history = clearHistory(this.history, saved.bytes, this.captureState(), t("pdf-editor-modal_0424"));
      this.renderHistory();
      new Notice(t("pdf-editor-modal_0003", { path }));
      this.close();
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file && this.app.workspace && this.app.workspace.getLeaf) {
        await this.app.workspace.getLeaf("tab").openFile(file);
      }
    } catch (error) {
      this.setStatus(str(error && error.message ? error.message : error));
    } finally {
      this.saving = false;
      this.setBusy(false);
    }
  }
}

module.exports = { ImagePickerModal, PdfEditorModal, PdfSourcePickerModal };
