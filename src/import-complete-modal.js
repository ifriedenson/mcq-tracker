"use strict";
const { QtModal } = require("./a11y");
const { Notice } = require("obsidian");
const { t, tp } = require("./strings");

/** The larger end-of-batch summary: every file, every skipped note, and one practice action. */
class ImportCompleteModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.opts = options || {};
    this.busy = false;
  }

  onOpen() {
    if (this.modalEl && typeof this.modalEl.addClass === "function") this.modalEl.addClass("qt-import-complete-modal");
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    const results = Array.isArray(this.opts.results) ? this.opts.results : [];
    const folder = String(this.opts.folder || "").trim();
    const made = results.reduce((sum, row) => sum + (Number(row.made) || 0), 0);
    const failed = results.filter((row) => row.error).length;
    const stopped = !!this.opts.cancelled;
    const undo = !!this.opts.undo;
    const removed = Number(this.opts.removed) || 0;
    const filesWithNotes = results.filter((row) => Number(row.made) > 0).length;

    const root = el.createDiv({ cls: "qt-import-complete" });
    root.createEl("h3", {
      text: undo ? "Import undone" : stopped ? "Import stopped" : failed ? "Import finished with problems" : "Import complete",
    });
    const failureText = failed ? ` ${failed} file${failed === 1 ? "" : "s"} failed.` : "";
    // A silent skip erodes trust: say how many files produced nothing and why.
    const skippedRows = results.filter((row) => !row.error && Number(row.made) > 0 ? false : !row.error && (Array.isArray(row.skipped) && row.skipped.length));
    const noQuestions = results.filter((row) => !row.error && !Number(row.made) && !(Array.isArray(row.skipped) && row.skipped.length)).length;
    const skipText = skippedRows.length || noQuestions
      ? ` ${skippedRows.length + noQuestions} file${skippedRows.length + noQuestions === 1 ? " produced" : "s produced"} no notes${failed ? "" : ""}.`
      : "";
    root.createEl("p", {
      cls: "qt-import-complete-summary",
      text: undo
        ? `Undo removed ${removed} file${removed === 1 ? "" : "s"} from this import. No imported notes were kept.`
        : (made > 0
          ? `${made} question note${made === 1 ? "" : "s"} imported from ${filesWithNotes} file${filesWithNotes === 1 ? "" : "s"}.`
          : "No question notes were imported.") + skipText + failureText,
    });
    if (skippedRows.length || noQuestions || failed) {
      root.createEl("p", {
        cls: "qt-hint",
        text: t("import-complete-modal_0013"),
      });
    }
    if (this.opts.stoppedAfterCurrent) {
      root.createEl("p", { cls: "qt-hint", text: t("import-complete-modal_0014") });
    }
    if (folder && !undo) root.createEl("p", { cls: "qt-hint", text: t("import-complete-modal_0015", { folder }) });

    if (results.length) {
      const list = root.createDiv({ cls: "qt-import-complete-list" });
      for (const row of results) {
        const item = list.createDiv({ cls: "qt-import-complete-row" });
        item.createSpan({ cls: "qt-import-complete-name", text: row.name || "File" });
        const state = row.error
          ? "Could not import"
          : undo && Number(row.made) > 0
            ? "Removed by Undo"
            : Number(row.made) > 0
              ? `${row.made} note${Number(row.made) === 1 ? "" : "s"}`
              : Array.isArray(row.skipped) && row.skipped.length
                ? "Stopped"
                : "No questions found";
        item.createSpan({ cls: row.error ? "qt-import-complete-state is-error" : "qt-import-complete-state", text: state });
        // The state label alone never explains why a file produced nothing;
        // keep the per-file reason in the summary so a batch failure is actionable.
        if (row.error) item.createDiv({ cls: "qt-import-complete-detail", text: String(row.error) });
        else if (Array.isArray(row.skipped) && row.skipped.length) {
          for (const reason of row.skipped.slice(0, 5)) {
            item.createDiv({ cls: "qt-import-complete-detail", text: String(reason) });
          }
        }
      }
    }

    // A lost-contact failure tells the user to press this, so it has to be
    // here: one press says whether OpenCode is running and restarts it.
    const openCodeTrouble = results.some((row) => /OpenCode/i.test(String(row.error || "")));
    this.checkEl = null;
    if (openCodeTrouble) {
      const check = root.createEl("button", { text: t("import-complete-modal_0016"), cls: "qt-grow" });
      check.addEventListener("click", () => this.checkOpenCode(check));
      this.checkEl = root.createDiv({ cls: "qt-hint" });
    }

    const row = root.createDiv({ cls: "qt-row qt-import-complete-actions" });
    if (made > 0 && folder && !undo) {
      const practice = row.createEl("button", { text: t("import-complete-modal_0017"), cls: "mod-cta qt-grow" });
      practice.addEventListener("click", () => this.practice(practice, folder, made));
    }
    if (folder && !undo && made > 0) {
      const del = row.createEl("button", { text: t("import-complete-modal_0018"), cls: "qt-grow", attr: { title: "Delete the source PDF copy, pictures and question notes saved under this import folder." } });
      del.addEventListener("click", () => this.deleteImport(del, folder));
    }
    const retryable = results.filter((row) => !row.error ? !Number(row.made) : true);
    if (retryable.length && !undo && typeof this.plugin.openPdfImport === "function") {
      const retry = row.createEl("button", { text: t("import-complete-modal_0021", { count: retryable.length }), cls: "qt-grow" });
      retry.addEventListener("click", () => this.retrySkipped(retry, retryable));
    }
    row.createEl("button", { text: t("import-complete-modal_0019"), cls: "qt-grow" }).addEventListener("click", () => this.close());
  }

  /** Re-open the importer with the files that produced nothing, when the window still holds them. */
  async retrySkipped(button, rows) {
    if (this.busy) return;
    const files = rows.map((row) => row.file).filter(Boolean);
    const vaultPaths = rows.map((row) => row.vaultPath).filter(Boolean);
    if (!files.length && !vaultPaths.length) {
      new Notice(t("import-complete-modal_0001"), 9000);
      this.plugin.openPdfImport();
      return;
    }
    this.busy = true;
    if (button) { button.disabled = true; button.setText(t("import-complete-modal_0002")); }
    this.close();
    this.plugin.openPdfImport({ files, vaultPaths });
  }

  async checkOpenCode(button) {
    if (this.busy) return;
    if (!this.plugin || typeof this.plugin.checkOpenCodeServer !== "function") {
      new Notice(t("import-complete-modal_0003"), 10000);
      return;
    }
    this.busy = true;
    if (button) {
      button.disabled = true;
      button.setText(t("import-complete-modal_0004"));
    }
    if (this.checkEl) this.checkEl.setText(t("import-complete-modal_0005"));
    try {
      const status = await this.plugin.checkOpenCodeServer();
      if (this.checkEl) this.checkEl.setText(String(status && status.text ? status.text : t("import-complete-modal_0020")));
      if (button) button.setText(status && status.running ? t("import-complete-modal_opencode_running") : t("import-complete-modal_opencode_retry"));
    } catch (e) {
      if (this.checkEl) this.checkEl.setText(t("import-complete-modal_opencode_failed", { detail: String(e && e.message ? e.message : e) }));
    } finally {
      this.busy = false;
      if (button) button.disabled = false;
    }
  }

  async deleteImport(button, folder) {
    if (this.busy) return;
    if (!this.plugin || typeof this.plugin.deleteImportFolder !== "function") {
      new Notice(t("import-complete-modal_0006"), 7000);
      return;
    }
    const ok = typeof confirm === "function" ? confirm(t("import-complete-modal_0007", { folder })) : true;
    if (!ok) return;
    this.busy = true;
    if (button) { button.disabled = true; button.setText(t("import-complete-modal_0008")); }
    try {
      const n = await this.plugin.deleteImportFolder(folder);
      new Notice(n ? `Deleted ${n} file${n === 1 ? "" : "s"} under ${folder}.` : `Deleted ${folder}.`, 8000);
      this.close();
    } catch (e) {
      this.busy = false;
      if (button) { button.disabled = false; button.setText(t("import-complete-modal_0009")); }
      new Notice(t("import-complete-modal_delete_failed", { detail: e && e.message ? e.message : e }), 8000);
    }
  }

  async practice(button, folder, made) {
    if (this.busy) return;
    if (!this.plugin || typeof this.plugin.practiceFolder !== "function") {
      new Notice(t("import-complete-modal_0010"), 7000);
      return;
    }
    this.busy = true;
    if (button) {
      button.disabled = true;
      button.setText(t("import-complete-modal_0011"));
    }
    try {
      await this.plugin.practiceFolder(folder, made);
      this.close();
    } catch (e) {
      this.busy = false;
      if (button) {
        button.disabled = false;
        button.setText(t("import-complete-modal_0012"));
      }
      new Notice(t("import-complete-modal_0022", { detail: e && e.message ? e.message : e }), 8000);
    }
  }
}

module.exports = { ImportCompleteModal };
