"use strict";
const { QtModal } = require("./a11y");
const { Modal, Notice } = require("obsidian");
const { renderMarkdownInto } = require("./view-helpers");
const { FRQ_COURSES, courseById, compareFrqPasses, parseRubric, presetFor, presetsForCourse, rubricCategoryLabel, scoreAttempt } = require("./frq");
const { readImageFile } = require("./handwriting");
const { str } = require("./util");
const { t, tp } = require("./strings");

const MAX_PHOTOS = 8;

function presetText(courseId, kind) {
  const preset = presetFor(courseId, kind);
  return preset.criteria.map((criterion) => `- [${criterion.points}] ${criterion.label}: ${criterion.description}`).join("\n");
}

function noteLabel(note) {
  return `${note.course} — ${note.title}`;
}

/*
 * One FRQ at a time. The modal only ever grades the note the learner picked,
 * and the AI button sends the answer only when it is pressed. Self-grading is
 * always available and needs no provider.
 */
class FrqGraderModal extends QtModal {
  constructor(app, plugin, options) {
    super(app);
    this.plugin = plugin;
    this.options = options || {};
    this.notes = [];
    this.note = null;
    this.initialAnswer = str(this.options.answer);
    this.answer = this.initialAnswer;
    this.answerLoaded = false;
    this.scores = {};
    this.answerSource = "typed";
    this.photoName = "";
    this.photoModel = "";
    this.aiResult = null;
    this.aiScores = {};
    this.secondResult = null;
    this.comparison = null;
    this.result = null;
    this.attempts = [];
    this.message = "";
    this.loading = true;
    this.grading = false;
    this.secondGrading = false;
    this.saving = false;
    this.resultEl = null;
    this.transcribing = false;
    this.photoNames = [];
    this.photoPages = 0;
    this.photoProgress = "";
  }

  onOpen() {
    this.contentEl.empty();
    this.draw();
    this.load().catch((error) => {
      this.loading = false;
      this.message = str(error && error.message ? error.message : error);
      this.draw();
    });
  }

  async load() {
    this.loading = true;
    this.notes = await this.plugin.getFrqNotes();
    const wanted = this.options.path || (this.note && this.note.path);
    this.note = this.notes.find((note) => note.path === wanted) || this.notes[0] || null;
    this.loading = false;
    this.answer = this.answerLoaded ? "" : this.initialAnswer;
    this.answerLoaded = true;
    this.scores = {};
    this.answerSource = "typed";
    this.photoName = "";
    this.photoModel = "";
    this.aiResult = null;
    this.aiScores = {};
    this.secondResult = null;
    this.comparison = null;
    this.result = this.note ? this.computeResult() : null;
    this.draw();
    if (this.note) await this.loadAttempts();
  }

  async loadAttempts() {
    if (!this.note) return;
    try {
      this.attempts = await this.plugin.getFrqAttempts(this.note.path);
      this.draw();
    } catch (e) {
      /* history is a convenience, not a requirement */
    }
  }

  selectNote(path) {
    const next = this.notes.find((note) => note.path === path);
    if (!next) return;
    this.note = next;
    this.answer = "";
    this.scores = {};
    this.answerSource = "typed";
    this.photoName = "";
    this.photoModel = "";
    this.aiResult = null;
    this.aiScores = {};
    this.secondResult = null;
    this.comparison = null;
    this.attempts = [];
    this.message = "";
    this.result = this.computeResult();
    this.draw();
    this.loadAttempts();
  }

  computeResult() {
    if (!this.note) return null;
    const ai = this.aiResult;
    let gradedBy = ai ? "ai" : "self";
    if (ai && Object.keys(this.scores).some((id) => Number(this.scores[id]) !== Number(ai.scores[id]))) gradedBy = "ai-edited";
    const result = scoreAttempt({
      rubric: this.note.rubric,
      scores: this.scores,
      evidence: ai ? ai.evidence : {},
      comments: ai ? ai.comments : {},
      criterionConfidence: ai ? ai.confidence : null,
      confidence: ai ? ai.lowestConfidence : null,
      overall: ai ? ai.overall : "",
      gradedBy,
    });
    if (this.comparison) {
      result.comparison = this.comparison;
      result.needsReview = result.needsReview || !this.comparison.agrees;
    }
    result.secondPass = !!this.secondResult;
    return result;
  }

  updateResult() {
    this.result = this.computeResult();
    if (this.resultEl) this.renderResult(this.resultEl, this.result);
  }

  draw() {
    const root = this.contentEl;
    root.empty();
    root.createEl("h2", { text: t("frq-modal_0003") });
    root.createDiv({
      cls: "qt-hint",
      text: t("frq-modal_0004"),
    });

    if (this.loading) {
      root.createDiv({ cls: "qt-hint", text: t("frq-modal_0005") });
      return;
    }

    const top = root.createDiv({ cls: "qt-row qt-frq-toolbar" });
    const select = top.createEl("select", { cls: "dropdown", attr: { "aria-label": t("frq-modal_0006") } });
    for (const note of this.notes) select.createEl("option", { text: noteLabel(note), value: note.path });
    if (this.note) select.value = this.note.path;
    select.addEventListener("change", () => this.selectNote(select.value));
    top.createEl("button", { text: t("frq-modal_0007"), cls: "qt-link" }).addEventListener("click", () => this.plugin.openNewFrqNote(() => this.load()));

    if (!this.notes.length) {
      const empty = root.createDiv({ cls: "qt-settings-card" });
      empty.createEl("h3", { text: t("frq-modal_0008") });
      empty.createDiv({
        cls: "qt-hint",
        text: t("frq-modal_0009"),
      });
      empty.createEl("button", { text: t("frq-modal_0010"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openNewFrqNote(() => this.load()));
      return;
    }

    const note = this.note;
    if (!note) return;
    root.createEl("h3", { text: note.title });
          root.createDiv({
        cls: "qt-hint",
        text: tp("frq-modal_0052", note.maxPoints, { course: note.course }),
      });
    for (const warning of note.warnings || []) root.createDiv({ cls: "qt-hint qt-frq-warning", text: warning });

    const promptEl = root.createDiv({ cls: "qt-frq-prompt" });
          renderMarkdownInto(this.app, note.prompt || t("frq-modal_0065"), promptEl, note.path, this);
    if (note.stimulus) {
      root.createEl("h4", { text: t("frq-modal_0011") });
      const stimulusEl = root.createDiv({ cls: "qt-frq-stimulus" });
      renderMarkdownInto(this.app, note.stimulus, stimulusEl, note.path, this);
    }

    root.createEl("h4", { text: t("frq-modal_0012") });
    const area = root.createEl("textarea", {
      cls: "qt-frq-answer",
      attr: { placeholder: t("frq-modal_0013"), rows: "10", "aria-label": t("frq-modal_0014") },
    });
    area.value = this.answer;
    area.addEventListener("input", () => {
      this.answer = area.value;
      this.paintMathPreview();
    });
    const preview = root.createEl("details", { cls: "qt-frq-math-preview" });
    preview.open = /\$|\\ce\{/.test(this.answer);
    preview.createEl("summary", { text: t("frq-modal_0015") });
    this.previewEl = preview.createDiv({ cls: "qt-frq-math-preview-body" });
    this.paintMathPreview();
    root.createDiv({
      cls: "qt-hint",
      text: t("frq-modal_0016"),
    });

    const photoRow = root.createDiv({ cls: "qt-row qt-frq-photo" });
    const photoInput = photoRow.createEl("input", { type: "file", attr: { multiple: "true", accept: "image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif", "aria-label": t("frq-modal_0017") } });
    photoInput.hidden = true;
    const support = this.plugin.handwritingPhotoSupport ? this.plugin.handwritingPhotoSupport() : { ok: false, reason: "" };
    const readPhoto = photoRow.createEl("button", {
      text: this.transcribing ? this.photoProgress || "Reading photos..." : "Read photos of handwritten work...",
      cls: "qt-grow",
      attr: { title: `Sends each chosen photo to your configured vision model, one at a time, and appends its transcript to the answer box. Up to ${MAX_PHOTOS} pages.` },
    });
    readPhoto.disabled = this.transcribing || !support.ok;
    readPhoto.addEventListener("click", () => photoInput.click());
    photoInput.addEventListener("change", () => {
      const files = photoInput.files ? Array.from(photoInput.files) : [];
      if (files.length) this.readPhotos(files);
    });
    root.createDiv({
      cls: "qt-hint",
      text: t("frq-modal_0018", { MAX_PHOTOS }),
    });
    if (!support.ok && support.reason) root.createDiv({ cls: "qt-hint", text: support.reason });
    if (this.photoName) {
      root.createDiv({
        cls: "qt-hint",
        text: t("frq-modal_0019", {
          what:
            this.photoNames.length > 1 ? t("frq-modal_0019-plural", { n: this.photoNames.length }) : this.photoName,
        }),
      });
    }

    root.createEl("h4", { text: t("frq-modal_0020") });
    root.createDiv({
      cls: "qt-hint",
      text: t("frq-modal_0021"),
    });
    const table = root.createDiv({ cls: "qt-frq-rubric" });
    for (const criterion of note.rubric) {
      const row = table.createDiv({ cls: "qt-frq-criterion" });
      const text = row.createDiv({ cls: "qt-frq-criterion-text" });
      text.createEl("strong", { text: criterion.label });
      if (criterion.category && criterion.category !== "other") {
        text.createSpan({ cls: "qt-frq-category", text: rubricCategoryLabel(criterion.category) });
      }
              text.createDiv({ cls: "qt-hint", text: criterion.description || t("frq-modal_0066") });
      const score = row.createEl("input", {
        type: "number",
        cls: "qt-frq-score",
        attr: { min: "0", max: String(criterion.points), step: "0.5", "aria-label": t("frq-modal_0053", { label: criterion.label }) },
      });
      const saved = this.scores[criterion.id];
      score.value = saved === undefined || saved === "" ? "0" : String(saved);
      score.addEventListener("input", () => {
        this.scores[criterion.id] = score.value;
        this.updateResult();
      });
      row.createSpan({ cls: "qt-frq-max", text: `/ ${criterion.points}` });
    }

    const actions = root.createDiv({ cls: "qt-row qt-frq-actions" });
    actions.createEl("button", { text: t("frq-modal_0022"), cls: "qt-grow" }).addEventListener("click", () => {
      this.aiResult = null;
      this.aiScores = {};
      this.secondResult = null;
      this.comparison = null;
      this.message = "Self-grading. Change any score, then save the attempt.";
      this.result = this.computeResult();
      this.draw();
    });
    const ai = actions.createEl("button", {
      text: this.grading ? "Grading…" : "AI grade",
      cls: "qt-grow",
      attr: { title: "Sends this prompt, rubric and answer to your configured AI provider." },
    });
    ai.disabled = this.grading;
    ai.addEventListener("click", () => this.runAi());
    if (this.aiResult) {
      const second = actions.createEl("button", {
        text: this.secondGrading ? "Second pass…" : "Second pass",
        cls: "qt-grow",
        attr: { title: "Run an independent grading pass and flag every criterion the two passes score differently." },
      });
      second.disabled = this.secondGrading || this.grading;
      second.addEventListener("click", () => this.runSecondPass());
    }
    const save = actions.createEl("button", { text: this.saving ? "Saving…" : "Save attempt", cls: "mod-cta qt-grow" });
    save.disabled = this.saving || this.grading;
    save.addEventListener("click", () => this.save());

    const noteActions = root.createDiv({ cls: "qt-row qt-frq-note-actions" });
    noteActions.createEl("button", { text: t("frq-modal_0023"), cls: "qt-link" }).addEventListener("click", () => {
      const file = this.app.vault.getAbstractFileByPath(note.path);
      if (file) this.app.workspace.getLeaf("tab").openFile(file);
      else new Notice(t("frq-modal_0001"));
    });
    noteActions.createEl("button", { text: t("frq-modal_0024"), cls: "qt-link" }).addEventListener("click", () => {
      this.answer = "";
      this.scores = {};
      this.answerSource = "typed";
      this.photoName = "";
      this.photoModel = "";
      this.aiResult = null;
      this.aiScores = {};
      this.secondResult = null;
      this.comparison = null;
      this.message = "";
      this.result = this.computeResult();
      this.draw();
    });

    if (this.message) root.createDiv({ cls: "qt-hint qt-frq-message", text: this.message });

    this.resultEl = root.createDiv({ cls: "qt-frq-result" });
    this.renderResult(this.resultEl, this.result);

    const history = root.createDiv({ cls: "qt-frq-history" });
    history.createEl("h4", { text: t("frq-modal_0025") });
    history.createDiv({ cls: "qt-hint", text: t("frq-modal_0026") });
    if (!this.attempts.length) history.createDiv({ cls: "qt-hint", text: t("frq-modal_0027") });
    for (const entry of this.attempts.slice(0, 5)) {
      const row = history.createDiv({ cls: "qt-frq-attempt" });
      row.createSpan({ cls: "qt-frq-attempt-score", text: `${entry.earned}/${entry.max} (${entry.percent}%)` });
      row.createSpan({
        cls: "qt-hint",
        text: t("frq-modal_0054", {
          taken: entry.takenOn || t("frq-modal_0055"),
          grader: entry.gradedBy || t("frq-modal_0056"),
        }),
      });
      if (entry.missed && entry.missed.length) {
        row.createSpan({
          cls: "qt-hint",
          text: t("frq-modal_0057", { items: entry.missed.join(", ") }),
        });
      }
    }
  }

  /**
   * Reads the chosen photos in the order given and appends each transcript to
   * the answer box, so a multi-page worked solution stays in order. Pages that
   * were already read stay put if a later one fails. Nothing is graded or
   * written here, and no image is stored.
   */
  async readPhotos(files) {
    if (this.transcribing || !this.note) return;
    const all = Array.from(files || []);
    const chosen = all.slice(0, MAX_PHOTOS);
    if (!chosen.length) return;
    this.transcribing = true;
    this.message = "";
    this.photoPages = 0;
    this.photoNames = [];
    const models = [];
    let failure = "";
    this.draw();
    for (let i = 0; i < chosen.length; i++) {
      this.photoProgress = `Reading photo ${i + 1} of ${chosen.length}...`;
      this.draw();
      try {
        const image = await readImageFile(chosen[i]);
        const out = await this.plugin.transcribeHandwritingPhoto(image, { course: this.note.course, title: this.note.title });
        const text = str(out.text).trim();
        if (!text) throw new Error(`${image.name} produced no text.`);
        this.answer = str(this.answer).trim() ? `${str(this.answer).trim()}\n\n${text}` : text;
        this.answerSource = "photo";
        this.photoPages++;
        this.photoNames.push(image.name);
        if (out.model) models.push(str(out.model));
      } catch (error) {
        failure = `Photo ${i + 1} of ${chosen.length} failed: ${str(error && error.message ? error.message : error)}`;
        break;
      }
    }
    this.transcribing = false;
    this.photoProgress = "";
    this.photoName = this.photoNames.join(", ");
    this.photoModel = [...new Set(models)].join(", ");
    if (failure) {
      this.message = this.photoPages
        ? `${failure} The ${this.photoPages} page${this.photoPages === 1 ? "" : "s"} already read stay in the answer box, in order.`
        : failure;
    } else if (this.photoPages) {
      this.message = this.photoPages === 1
        ? "Photo read. The transcript is your answer now: correct it, then self-grade or AI grade as usual."
        : `${this.photoPages} photos read in order and appended to the answer box. Correct anything the model misread, then grade.`;
    }
    if (!failure && all.length > MAX_PHOTOS) {
      this.message += ` Only the first ${MAX_PHOTOS} photos were read; add the rest in a second pass.`;
    }
    this.draw();
  }

  paintMathPreview() {
    if (!this.previewEl) return;
    this.previewEl.empty();
    if (!str(this.answer).trim()) {
      this.previewEl.createDiv({ cls: "qt-hint", text: t("frq-modal_0028") });
      return;
    }
    renderMarkdownInto(this.app, this.answer, this.previewEl, this.note && this.note.path, this);
  }

  renderResult(el, result) {
    if (!el) return;
    el.empty();
    if (!result) return;
    const head = el.createDiv({ cls: "qt-frq-result-head" });
    head.createEl("strong", { text: `${result.earned} / ${result.max} (${result.percent}%)` });
          head.createSpan({
        cls: "qt-hint",
        text: t("frq-modal_0058", {
          rating: result.rating || t("frq-modal_0059"),
          grader: result.gradedBy,
        }),
      });
    if (result.needsReview) {
      el.createDiv({
        cls: "qt-hint qt-frq-warning",
        text: t("frq-modal_0029"),
      });
    }
    const list = el.createDiv({ cls: "qt-frq-result-list" });
    for (const criterion of result.criteria) {
      const row = list.createDiv({ cls: "qt-frq-result-row" });
      const label = criterion.category && criterion.category !== "other"
        ? `${criterion.label} · ${rubricCategoryLabel(criterion.category)}`
        : criterion.label;
      row.createSpan({ cls: "qt-frq-result-label", text: label });
      row.createSpan({ cls: "qt-frq-result-points", text: `${criterion.awarded} / ${criterion.max}` });
      if (criterion.evidence) row.createDiv({ cls: "qt-hint", text: `“${criterion.evidence}”` });
      if (criterion.comment) row.createDiv({ cls: "qt-hint", text: criterion.comment });
    }
    if (result.comparison) {
      const box = el.createDiv({ cls: "qt-frq-comparison" });
      box.createEl("strong", {
        text: result.comparison.agrees
          ? t("frq-modal_0060")
          : tp("frq-modal_0061", result.comparison.disagreements.length),
      });
      box.createDiv({
        cls: "qt-hint",
        text: t("frq-modal_0062", {
          first: result.comparison.firstTotal,
          max: result.comparison.max,
          second: result.comparison.secondTotal,
        }),
      });
      for (const item of result.comparison.disagreements) {
        box.createDiv({
          cls: "qt-hint",
          text: t("frq-modal_0063", {
            label: item.label,
            first: item.first === null ? "—" : item.first,
            max: item.max,
            second: item.second === null ? "—" : item.second,
          }),
        });
      }
    }
    if (result.overall) el.createDiv({ cls: "qt-hint", text: result.overall });
    if (result.missed.length) {
      el.createDiv({
        cls: "qt-hint",
        text: t("frq-modal_0057", { items: result.missedLabels.join(", ") }),
      });
    }
  }

  async runAi() {
    if (!this.note || this.grading) return;
    if (!str(this.answer).trim()) {
      this.message = "Write an answer before asking for AI feedback.";
      this.draw();
      return;
    }
    this.grading = true;
    this.message = "";
    this.draw();
    try {
      const out = await this.plugin.gradeFrqWithAi(this.note, this.answer);
      this.aiResult = out;
      this.aiScores = { ...out.scores };
      this.scores = { ...out.scores };
      this.secondResult = null;
      this.comparison = null;
      this.result = this.computeResult();
      this.message = "AI draft ready. A human decides: check the quotes, change any score, then save the attempt.";
    } catch (error) {
      this.message = str(error && error.message ? error.message : error);
    }
    this.grading = false;
    this.draw();
  }

  /** A second independent pass; disagreement is shown, never averaged away. */
  async runSecondPass() {
    if (!this.note || !this.aiResult || this.secondGrading) return;
    if (!str(this.answer).trim()) {
      this.message = "Write an answer before asking for a second pass.";
      this.draw();
      return;
    }
    this.secondGrading = true;
    this.message = "";
    this.draw();
    try {
      const out = await this.plugin.gradeFrqWithAi(this.note, this.answer);
      this.secondResult = out;
      this.comparison = compareFrqPasses(this.aiResult, out, this.note.rubric);
      this.result = this.computeResult();
      this.message = this.comparison && this.comparison.agrees
        ? `Second pass agrees with the first (${this.comparison.secondTotal}/${this.comparison.max}).`
        : `Second pass disagrees on ${this.comparison ? this.comparison.disagreements.length : 0} criteria. Resolve the scores before saving.`;
    } catch (error) {
      this.message = str(error && error.message ? error.message : error);
    }
    this.secondGrading = false;
    this.draw();
  }

  async save() {
    if (!this.note || this.saving) return;
    if (!str(this.answer).trim()) {
      this.message = "Write an answer before saving an attempt.";
      this.draw();
      return;
    }
    this.result = this.computeResult();
    if (!this.result || !this.result.max) {
      this.message = "Add a rubric with at least one point before saving.";
      this.draw();
      return;
    }
    this.saving = true;
    this.message = "";
    this.draw();
    try {
      const saved = await this.plugin.saveFrqAttempt(this.note, {
        ...this.result,
        answer: this.answer,
        answerSource: this.answerSource,
        answerModel: this.photoModel,
        answerPages: this.answerSource === "photo" ? this.photoPages : 0,
        model: this.aiResult ? this.plugin.aiModelLabel("frqGrading") : "",
        secondPass: !!this.secondResult,
        disagreed: this.comparison ? this.comparison.disagreements.map((item) => item.label) : [],
      });
      this.message = `Saved ${saved.path}`;
      this.attempts = await this.plugin.getFrqAttempts(this.note.path);
    } catch (error) {
      this.message = str(error && error.message ? error.message : error);
    }
    this.saving = false;
    this.draw();
  }

  onClose() {
    this.contentEl.empty();
  }
}

/* -------------------------------------------------------------- new note */

class NewFrqNoteModal extends QtModal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = typeof onDone === "function" ? onDone : null;
    this.courseId = FRQ_COURSES[0].id;
    this.kind = presetsForCourse(this.courseId)[0].id;
    this.rubricSource = "user";
    this.saving = false;
    this.error = "";
    this.errorEl = null;
  }

  setError(message) {
    this.error = str(message);
    if (this.errorEl) this.errorEl.setText(this.error);
  }

  onOpen() {
    this.draw();
  }

  draw() {
    const root = this.contentEl;
    root.empty();
    root.createEl("h2", { text: t("frq-modal_0030") });
    root.createDiv({
      cls: "qt-hint",
      text: t("frq-modal_0031"),
    });

    const courseRow = root.createDiv({ cls: "qt-row" });
    courseRow.createEl("label", { text: t("frq-modal_0032") });
    const course = courseRow.createEl("select", { cls: "dropdown" });
    course.setAttribute("aria-label", t("frq-modal_0067"));
    for (const item of FRQ_COURSES) course.createEl("option", { text: item.name, value: item.id });
    course.value = this.courseId;

    const kindRow = root.createDiv({ cls: "qt-row" });
    kindRow.createEl("label", { text: t("frq-modal_0033") });
    const kind = kindRow.createEl("select", { cls: "dropdown" });
    kind.setAttribute("aria-label", t("frq-modal_0068"));
    const fillKinds = () => {
      kind.empty();
      for (const preset of presetsForCourse(this.courseId)) kind.createEl("option", { text: preset.label, value: preset.id });
      kind.value = this.kind;
    };
    fillKinds();

    root.createEl("label", { text: t("frq-modal_0034") });
    const title = root.createEl("input", { type: "text", cls: "qt-modal-input", attr: { placeholder: t("frq-modal_0035"), "aria-label": t("frq-modal_0036") } });

    root.createEl("label", { text: t("frq-modal_0037") });
    const prompt = root.createEl("textarea", { cls: "qt-frq-answer", attr: { rows: "6", placeholder: t("frq-modal_0038"), "aria-label": t("frq-modal_0039") } });

    root.createEl("label", { text: t("frq-modal_0040") });
    const stimulus = root.createEl("textarea", { cls: "qt-frq-answer", attr: { rows: "4", placeholder: t("frq-modal_0041"), "aria-label": t("frq-modal_0042") } });

    root.createEl("label", { text: t("frq-modal_0043") });
    const rubric = root.createEl("textarea", { cls: "qt-frq-answer", attr: { rows: "8" } });
    rubric.setAttribute("aria-label", t("frq-modal_0069"));
    rubric.value = presetText(this.courseId, this.kind);
    root.createDiv({ cls: "qt-hint", text: t("frq-modal_0044") });

    const sourceRow = root.createDiv({ cls: "qt-row" });
    sourceRow.createEl("label", { text: t("frq-modal_0045") });
    const source = sourceRow.createEl("select", { cls: "dropdown" });
    source.setAttribute("aria-label", t("frq-modal_0070"));
    source.createEl("option", { text: t("frq-modal_0046"), value: "user" });
    source.createEl("option", { text: t("frq-modal_0047"), value: "official" });
    source.value = this.rubricSource;
    source.addEventListener("change", () => {
      this.rubricSource = source.value;
    });

    root.createEl("label", { text: t("frq-modal_0048") });
    const sample = root.createEl("textarea", { cls: "qt-frq-answer", attr: { rows: "4", placeholder: t("frq-modal_0049"), "aria-label": t("frq-modal_0050") } });

    const refreshPreset = () => {
      rubric.value = presetText(this.courseId, this.kind);
    };
    course.addEventListener("change", () => {
      this.courseId = course.value;
      this.kind = presetsForCourse(this.courseId)[0].id;
      this.saving = false;
      fillKinds();
      refreshPreset();
    });
    kind.addEventListener("change", () => {
      this.kind = kind.value;
      refreshPreset();
    });

    this.errorEl = root.createDiv({ cls: "qt-hint qt-frq-warning", text: this.error });

    const actions = root.createDiv({ cls: "qt-row" });
    actions.createEl("button", { text: t("frq-modal_0051"), cls: "qt-grow" }).addEventListener("click", () => this.close());
    const create = actions.createEl("button", { text: this.saving ? "Creating…" : "Create note", cls: "mod-cta qt-grow" });
    create.disabled = this.saving;
    create.addEventListener("click", async () => {
      if (this.saving) return;
      const parsed = parseRubric(rubric.value);
      const criteria = parsed.criteria.length ? parsed.criteria : presetFor(this.courseId, this.kind).criteria;
      if (!str(title.value).trim()) {
        this.setError("Add a title.");
        return;
      }
      if (!str(prompt.value).trim()) {
        this.setError("Paste the prompt.");
        return;
      }
      this.saving = true;
      try {
        const created = await this.plugin.createFrqNote({
          courseId: this.courseId,
          kind: this.kind,
          title: title.value,
          prompt: prompt.value,
          stimulus: stimulus.value,
          rubric: criteria,
          rubricSource: this.rubricSource,
          sampleAnswer: sample.value,
        });
        new Notice(t("frq-modal_0064", { path: created.path }));
        this.close();
        if (this.onDone) this.onDone(created);
      } catch (error) {
        this.saving = false;
        create.disabled = false;
        create.setText(t("frq-modal_0002"));
        this.setError(str(error && error.message ? error.message : error));
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = {
  FrqGraderModal,
  NewFrqNoteModal,
};
