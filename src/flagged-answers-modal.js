"use strict";
/*
 * Flagged answers: every note whose blind check disagreed with the stored
 * answer, with the question, both answers, who voted, and when. Open the
 * note, ask the checker again, accept the stored answer, or drop the note —
 * and re-check everything at once. Frontmatter vocabulary never changes.
 */
const { Notice } = require("obsidian");
const { QtModal } = require("./a11y");
const { str } = require("./util");
const { checkEta, findUncheckedNotes, storedCheckMedianMs } = require("./answer-check-queue");
const { t, tp } = require("./strings");

function shortQuestion(text) {
  const clean = str(text).replace(/\s+/g, " ").trim();
  return clean.length > 140 ? clean.slice(0, 140) + "…" : clean;
}

class FlaggedAnswersModal extends QtModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.ready = Promise.resolve();
    this.busy = false;
  }

  onOpen() {
    if (this.modalEl && typeof this.modalEl.addClass === "function") this.modalEl.addClass("qt-flagged-modal");
    this.ready = this.refresh();
  }

  refreshLanguage() {
    this.ready = this.refresh();
  }
  async refresh() {
    const plugin = this.plugin;
    const flagged = await plugin.flaggedAnswers();
    let unchecked = 0;
    try {
      unchecked = (await findUncheckedNotes(plugin)).length;
    } catch (e) {
      unchecked = 0;
    }
    const median = storedCheckMedianMs(this.app);
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("flagged-answers-modal_0010", { count: flagged.length }) });
    const pace = unchecked
      ? median > 0
        ? tp("flagged-answers-modal_pace", unchecked, { eta: checkEta(unchecked, median) ? t("flagged-answers-modal_pace_eta", { eta: checkEta(unchecked, median) }) : "" })
        : tp("flagged-answers-modal_noeta", unchecked)
      : t("flagged-answers-modal_0012");
    el.createDiv({ cls: "qt-hint", text: pace });
    this.statusEl = el.createDiv({ cls: "qt-hint", text: "" });
    const list = el.createDiv({ cls: "qt-flagged-list" });
    for (const entry of flagged) {
      const row = list.createDiv({ cls: "qt-flagged-row" });
      row.createDiv({ cls: "qt-flagged-q", text: shortQuestion(entry.question) || entry.path });
      row.createDiv({
        cls: "qt-flagged-vs",
        text: t("flagged-answers-modal_0013", { stored: entry.stored || "?", answer: entry.answer || "?", extra: (entry.voters ? ` · ${entry.voters}` : "") + (entry.date ? ` · ${entry.date}` : "") }),
      });
      const actions = row.createDiv({ cls: "qt-row qt-small-row" });
      const open = actions.createEl("button", { text: t("flagged-answers-modal_0003"), cls: "qt-modal-btn" });
      open.addEventListener("click", () => this.openRow(entry.path));
      const recheck = actions.createEl("button", { text: t("flagged-answers-modal_0004"), cls: "qt-modal-btn" });
      recheck.addEventListener("click", () => {
        this.ready = this.recheckRow(entry.path);
      });
      const accept = actions.createEl("button", { text: t("flagged-answers-modal_0005"), cls: "qt-modal-btn" });
      accept.addEventListener("click", () => {
        this.ready = this.acceptRow(entry.path);
      });
      const drop = actions.createEl("button", { text: t("flagged-answers-modal_0006"), cls: "qt-modal-btn" });
      drop.addEventListener("click", () => {
        this.ready = this.dropRow(entry.path);
      });
    }
    if (!flagged.length) el.createDiv({ cls: "qt-hint", text: t("flagged-answers-modal_0007") });
    const footer = el.createDiv({ cls: "qt-row" });
    const all = footer.createEl("button", { text: t("flagged-answers-modal_0008"), cls: "mod-cta qt-grow" });
    all.disabled = !flagged.length || this.busy;
    all.addEventListener("click", () => {
      this.ready = this.recheckAllRows();
    });
    const close = footer.createEl("button", { text: t("flagged-answers-modal_0009"), cls: "qt-grow" });
    close.addEventListener("click", () => this.close());
  }

  status(message) {
    if (this.statusEl) this.statusEl.setText(message);
  }

  /**
   * The vault index re-reads a rewritten note asynchronously, so a refresh
   * straight after a row action can list the old verdict. Wait until the
   * index reports the verdict this action just wrote (or a short bound).
   */
  async settleVerdict(path, want) {
    const target = str(want).trim().toLowerCase();
    if (!target) return;
    const end = Date.now() + 6000;
    for (;;) {
      let seen = "";
      try {
        const file = this.app.vault.getAbstractFileByPath(str(path));
        const cache =
          file && this.app.metadataCache && typeof this.app.metadataCache.getFileCache === "function"
            ? this.app.metadataCache.getFileCache(file)
            : null;
        seen = str(cache && cache.frontmatter && cache.frontmatter.verification).trim().toLowerCase();
      } catch (e) {
        /* the index is still catching up */
      }
      if (seen === target || Date.now() > end) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  /** Same wait for a dropped note: refresh only once the path is gone. */
  async settleGone(path) {
    const end = Date.now() + 6000;
    for (;;) {
      let gone = false;
      try {
        gone = !this.app.vault.getAbstractFileByPath(str(path));
      } catch (e) {
        gone = false;
      }
      if (gone || Date.now() > end) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  openRow(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file && this.app.workspace && typeof this.app.workspace.getLeaf === "function") {
      this.app.workspace.getLeaf("tab").openFile(file);
    }
  }

  async acceptRow(path) {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.plugin.acceptFlaggedAnswer(path);
      await this.settleVerdict(path, "match");
      new Notice(t("flagged-answers-modal_0001"));
    } catch (e) {
      new Notice(t("flagged-answers-modal_0014", { error: (e && e.message) || String(e) }), 8000);
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }

  async dropRow(path) {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.plugin.dropFlaggedAnswer(path);
      await this.settleGone(path);
      new Notice(t("flagged-answers-modal_0002"));
    } catch (e) {
      new Notice(t("flagged-answers-modal_0015", { error: (e && e.message) || String(e) }), 8000);
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }

  async recheckRow(path) {
    if (this.busy) return;
    this.busy = true;
    try {
      this.status(t("flagged-answers-modal_0020"));
      const result = await this.plugin.recheckFlaggedAnswer(path);
      await this.settleVerdict(path, result && result.status);
      new Notice(result && result.match ? t("flagged-answers-modal_0018") : t("flagged-answers-modal_0019"));
    } catch (e) {
      new Notice(t("flagged-answers-modal_0016", { error: (e && e.message) || String(e) }), 8000);
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }

  async recheckAllRows() {
    if (this.busy) return { checked: 0, matched: 0, mismatched: 0 };
    this.busy = true;
    let outcome = { checked: 0, matched: 0, mismatched: 0 };
    try {
      this.status(t("flagged-answers-modal_0021"));
      outcome = await this.plugin.recheckAllFlagged((n, total) => this.status(t("flagged-answers-modal_0022", { done: n, total })));
      for (const item of (outcome && outcome.results) || []) {
        if (item && item.status && item.status !== "error") await this.settleVerdict(item.path, item.status);
      }
      const left = await this.plugin.flaggedAnswers();
      new Notice(
        left.length ? t("flagged-answers-modal_0023", { matched: outcome.matched, left: left.length }) : t("flagged-answers-modal_0024"),
        8000
      );
    } catch (e) {
      new Notice(t("flagged-answers-modal_0017", { error: (e && e.message) || String(e) }), 8000);
    } finally {
      this.busy = false;
      await this.refresh();
    }
    return outcome;
  }
}

module.exports = { FlaggedAnswersModal };
