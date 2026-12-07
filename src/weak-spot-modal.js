"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { str } = require("./util");
const { t, tp } = require("./strings");

/** Preview-then-write generation for the learner's weakest practised skill. */
class WeakSpotModal extends QtModal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone || (() => {});
    this.rows = [];
    this.skill = "";
    this.kind = "questions";
    this.count = 5;
    this.deck = "";
    this.folder = "";
    this.generated = null;
    this.busy = false;
    this.error = "";
  }

  onOpen() {
    this.modalEl.addClass("qt-transcript-modal");
    this.rows = this.plugin.weakSpotChoices();
    this.skill = this.rows[0] ? this.rows[0].value : "";
    this.folder = str(this.plugin.settings.questionFolder).trim() || "Questions";
    this.deck = this.plugin.settings.cards.defaultDeck || "General";
    this.render();
  }

  render() {
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: t("weak-spot-modal_0001") });
    if (this.error) el.createEl("p", { cls: "qt-error", text: this.error });
    if (!this.rows.length) {
      el.createEl("p", { cls: "qt-hint", text: t("weak-spot-modal_0002") });
      el.createEl("button", { text: t("weak-spot-modal_0003") }).addEventListener("click", () => this.close());
      return;
    }
    if (this.generated && this.generated.items.length) return this.renderPreview(el);
    if (this.busy) {
      el.createEl("p", { cls: "qt-hint", text: t("weak-spot-modal_0004") });
      return;
    }

    const skillWrap = el.createDiv({ cls: "qt-field" });
    skillWrap.createEl("label", { text: t("weak-spot-modal_0005") });
    const skill = skillWrap.createEl("select", { cls: "qt-select" });
    skill.setAttribute("aria-label", t("weak-spot-modal_0005"));
    for (const row of this.rows) {
      const pct = Math.round((row.accuracy || 0) * 100);
      skill.createEl("option", {
        value: row.value,
        text: tp("weak-spot-modal_0018", row.attempts, { value: row.value, pct }),
      });
    }
    skill.value = this.skill;
    skill.addEventListener("change", () => (this.skill = skill.value));

    const kindWrap = el.createDiv({ cls: "qt-field" });
    kindWrap.createEl("label", { text: t("weak-spot-modal_0006") });
    const kind = kindWrap.createEl("select", { cls: "qt-select" });
    kind.setAttribute("aria-label", t("weak-spot-modal_0006"));
    kind.createEl("option", { value: "questions", text: t("weak-spot-modal_0007") });
    kind.createEl("option", { value: "cards", text: t("weak-spot-modal_0008") });
    kind.value = this.kind;
    kind.addEventListener("change", () => {
      this.kind = kind.value;
      this.count = this.kind === "cards" ? 8 : 5;
      this.render();
    });

    const countWrap = el.createDiv({ cls: "qt-field" });
    countWrap.createEl("label", { text: t("weak-spot-modal_0009") });
    const count = countWrap.createEl("select", { cls: "qt-select" });
    count.setAttribute("aria-label", t("weak-spot-modal_0017"));
    for (const n of [5, 8, 10, 12, 15, 20]) count.createEl("option", { value: String(n), text: t("weak-spot-modal_0010", { n }) });
    count.value = String(this.count);
    count.addEventListener("change", () => (this.count = Number(count.value)));

    el.createDiv({
      cls: "qt-hint",
      text: t("weak-spot-modal_0011"),
    });

    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("weak-spot-modal_0012"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const go = row.createEl("button", { text: t("weak-spot-modal_0013"), cls: "mod-cta qt-grow" });
    go.addEventListener("click", () => this.generate());
  }

  renderPreview(el) {
    const g = this.generated;
    const readyHeadline =
      g.kind === "questions" ? tp("weak-spot-modal_0019", g.items.length) : tp("weak-spot-modal_0020", g.items.length);
    el.createEl("h4", { text: readyHeadline });
    const list = el.createEl("ul", { cls: "qt-extract-preview" });
    for (const item of g.items.slice(0, 20)) {
      list.createEl("li", {
        text:
          g.kind === "questions"
            ? t("weak-spot-modal_0021", { question: item.question, answer: item.answer })
            : `${item.front} → ${item.back}`,
      });
    }
    if (g.items.length > 20)
      el.createEl("p", { cls: "qt-hint", text: t("weak-spot-modal_0022", { count: g.items.length - 20 }) });
    if (g.verification) {
      const v = g.verification;
      const bits = [tp("weak-spot-modal_0023", v.checked)];
      if (v.dropped) bits.push(tp("weak-spot-modal_0024", v.dropped));
      if (v.failed) bits.push(tp("weak-spot-modal_0025", v.failed));
      el.createDiv({ cls: "qt-hint", text: bits.join(" ") });
    }
    el.createDiv({ cls: "qt-hint", text: t("weak-spot-modal_0014") });
    const row = el.createDiv({ cls: "qt-row" });
    row.createEl("button", { text: t("weak-spot-modal_0015"), cls: "qt-grow" }).addEventListener("click", () => {
      this.generated = null;
      this.render();
    });
    row.createEl("button", { text: t("weak-spot-modal_0016"), cls: "mod-cta qt-grow" }).addEventListener("click", () => this.write());
  }

  async generate() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      this.generated = await this.plugin.generateWeakSpotPractice({
        skill: this.skill,
        kind: this.kind,
        count: this.count,
        course: (this.rows.find((row) => row.value === this.skill) || {}).course || "",
      });
      if (!this.generated.items.length) this.error = t("weak-spot-modal_0026");
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("weak-spot-modal_0027");
    }
    this.busy = false;
    this.render();
  }

  async write() {
    if (this.busy || !this.generated) return;
    this.busy = true;
    this.render();
    try {
      const result = await this.plugin.writeTranscriptPractice(this.generated, { deck: this.deck, folder: this.folder });
      const made = result.created || 0;
      const madeKind = this.generated.kind === "questions" ? tp("weak-spot-modal_0028", made) : tp("weak-spot-modal_0029", made);
      new Notice(made ? madeKind : t("weak-spot-modal_0030"), 6000);
      this.close();
      this.onDone(result);
    } catch (e) {
      this.error = str(e && e.message ? e.message : e) || t("weak-spot-modal_0031");
      this.busy = false;
      this.render();
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { WeakSpotModal };
