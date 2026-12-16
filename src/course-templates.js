"use strict";
/*
 * Course note templates. Course Command Center's remaining local idea is
 * note-type/template mapping: choose a note type (lecture, unit, review,
 * assignment, syllabus) and get a consistent course note. Everything is local
 * and the templates are editable text in settings. No Canvas client, OAuth
 * flow or network request is involved.
 */
const { localDate, str } = require("./util");
const { t, tp } = require("./strings");

const MAX_TEMPLATES = 20;
const MAX_BODY = 20000;
const DEFAULT_FOLDER = "Courses";
const NOTE_TYPES = ["lecture", "unit", "review", "assignment", "syllabus"];

const DEFAULT_NAME_KEYS = {
  lecture: "course-templates_name_lecture",
  unit: "course-templates_name_unit",
  review: "course-templates_name_review",
  assignment: "course-templates_name_assignment",
  syllabus: "course-templates_name_syllabus",
};

const DEFAULT_TYPE_KEYS = {
  lecture: "course-templates_type_lecture",
  unit: "course-templates_type_unit",
  review: "course-templates_type_review",
  assignment: "course-templates_type_assignment",
  syllabus: "course-templates_type_syllabus",
};

const DEFAULT_HEADING_KEYS = {
  lecture: ["course-templates_h_overview", "course-templates_h_key_concepts", "course-templates_h_worked_examples", "course-templates_h_follow_up"],
  unit: ["course-templates_h_objectives", "course-templates_h_topics", "course-templates_h_readings", "course-templates_h_practice"],
  review: ["course-templates_h_exam_covers", "course-templates_h_weak_spots", "course-templates_h_practice_plan", "course-templates_h_formula_sheet"],
  assignment: ["course-templates_h_task", "course-templates_h_requirements", "course-templates_h_sources", "course-templates_h_checklist"],
  syllabus: ["course-templates_h_description", "course-templates_h_grading", "course-templates_h_schedule", "course-templates_h_policies"],
};

/** The default template name and body, resolved in the current language. */
function defaultTemplateName(type) {
  return t(DEFAULT_NAME_KEYS[type] || DEFAULT_NAME_KEYS.lecture); // i18n-allow-dynamic: key comes from DEFAULT_NAME_KEYS above
}

function defaultTemplateBody(type) {
  const keys = DEFAULT_HEADING_KEYS[type] || DEFAULT_HEADING_KEYS.lecture;
  return keys.map((key) => `## ${t(key)}`).join("\n\n"); // i18n-allow-dynamic: key comes from DEFAULT_HEADING_KEYS above
}

/** The translated note-type label for dropdowns and titles. */
function courseTemplateTypeLabel(type) {
  return t(DEFAULT_TYPE_KEYS[type] || DEFAULT_TYPE_KEYS.lecture); // i18n-allow-dynamic: key comes from DEFAULT_TYPE_KEYS above
}

const DEFAULT_TEMPLATES = [
  { id: "lecture", type: "lecture" },
  { id: "unit", type: "unit" },
  { id: "review", type: "review" },
  { id: "assignment", type: "assignment" },
  { id: "syllabus", type: "syllabus" },
];

function slug(value, fallback) {
  const clean = str(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return clean || fallback;
}

function normalizeTemplate(value, index) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const type = NOTE_TYPES.includes(str(source.type).toLowerCase()) ? str(source.type).toLowerCase() : "lecture";
  // A shipped default template (id === type) always resolves its name and body
  // in the current language, even when an earlier save stored them in English.
  const requestedId = slug(source.id || "", "");
  const stock = DEFAULT_TEMPLATES.some((entry) => entry.id === requestedId && entry.type === type);
  const name = stock ? defaultTemplateName(type) : str(source.name).replace(/\s+/g, " ").trim().slice(0, 120) || defaultTemplateName(type);
  const body = stock ? defaultTemplateBody(type) : str(source.body).slice(0, MAX_BODY) || defaultTemplateBody(type);
  return { id: slug(source.id || name, `template-${index + 1}`), name, type, body };
}

function normalizeCourseTemplates(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const folder = str(source.folder).trim().replace(/^\/+|\/+$/g, "");
  const raw = Array.isArray(source.templates) ? source.templates : DEFAULT_TEMPLATES;
  const templates = [];
  const seen = new Set();
  for (const entry of raw) {
    const template = normalizeTemplate(entry, templates.length);
    if (seen.has(template.id)) continue;
    seen.add(template.id);
    templates.push(template);
    if (templates.length >= MAX_TEMPLATES) break;
  }
  return {
    enabled: !(value === false || source.enabled === false),
    folder: folder && !/\.\./.test(folder) ? folder.slice(0, 160) : DEFAULT_FOLDER,
    templates: templates.length ? templates : DEFAULT_TEMPLATES.map((entry, index) => normalizeTemplate(entry, index)),
  };
}

function templateVariables(input) {
  const source = input && typeof input === "object" ? input : {};
  return {
    course: str(source.course).trim().slice(0, 120),
    title: str(source.title).trim().slice(0, 160),
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(source.date)) ? str(source.date) : localDate(),
    type: str(source.type).trim().toLowerCase() || "lecture",
  };
}

function fillTemplate(body, variables) {
  const vars = templateVariables(variables);
  return str(body).replace(/\{\{\s*(course|title|date|type)\s*\}\}/gi, (_match, key) => vars[key.toLowerCase()] || "");
}

function findTemplate(settings, typeOrId) {
  const wanted = str(typeOrId).trim().toLowerCase();
  return (
    settings.templates.find((template) => template.id === wanted) ||
    settings.templates.find((template) => template.type === wanted) ||
    settings.templates[0]
  );
}

function safeFileName(value) {
  return (
    str(value)
      .replace(/[\\/:*?"<>|#^[\]]+/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 90) || t("course-templates_0014")
  );
}

function renderCourseNote(input, settingsValue) {
  const settings = normalizeCourseTemplates(settingsValue);
  const vars = templateVariables(input);
  const template = findTemplate(settings, input && (input.template || input.type));
  const title = vars.title || `${vars.course || t("course-templates_untitled_course")} ${template.name}`;
  const fileName = safeFileName(title);
  const lines = [
    "---",
    "type: course-note",
  ];
  if (vars.course) lines.push(`course: ${JSON.stringify(vars.course)}`);
  lines.push(`course_note_type: ${template.type}`, `created: ${vars.date}`, "---", "", `# ${title}`, "");
  if (vars.course) lines.push(t("course-templates_course_line", { course: vars.course }), "");
  lines.push(fillTemplate(template.body, { ...vars, title }).trim(), "");
  return {
    title,
    fileName,
    type: template.type,
    templateId: template.id,
    folder: settings.folder,
    path: `${settings.folder}/${fileName}.md`,
    markdown: `${lines.join("\n").trim()}\n`,
  };
}

function templateChoices(settingsValue) {
  return normalizeCourseTemplates(settingsValue).templates.map((template) => ({
    value: template.id,
    label: t("course-templates_choice", { name: template.name, type: courseTemplateTypeLabel(template.type) }),
  }));
}

class CourseTemplateModal {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.error = "";
    this.busy = false;
    const settings = normalizeCourseTemplates(plugin && plugin.settings && plugin.settings.courseTemplates);
    this.values = { course: "", title: "", date: localDate(), template: settings.templates[0].id };
    const { QtModal } = require("./a11y");
    this.modal = new QtModal(app);
    this.modal.onOpen = () => this.draw();
    this.modal.onClose = () => this.modal.contentEl.empty();
  }

  open() {
    this.modal.open();
  }

  field(parent, label, type, placeholder, key) {
    const wrap = parent.createDiv({ cls: "qt-field" });
    wrap.createEl("label", { text: label });
    const input = wrap.createEl("input", { cls: "qt-input", attr: { "aria-label": label } });
    input.type = type || "text";
    if (placeholder) input.placeholder = placeholder;
    input.value = this.values[key] || "";
    input.addEventListener("input", () => (this.values[key] = input.value));
    return input;
  }

  draw() {
    const el = this.modal.contentEl;
    el.empty();
    el.createEl("h3", { text: t("course-templates_0001") });
    el.createDiv({ cls: "qt-hint", text: t("course-templates_0002") });
    this.field(el, t("course-templates_0006"), "text", t("course-templates_0007"), "course");
    this.field(el, t("course-templates_0008"), "text", t("course-templates_0009"), "title");
    this.field(el, t("course-templates_0010"), "date", "", "date");
    const wrap = el.createDiv({ cls: "qt-field" });
    wrap.createEl("label", { text: t("course-templates_0003") });
    const select = wrap.createEl("select", { cls: "dropdown", attr: { "aria-label": t("course-templates_0004") } });
    for (const choice of templateChoices(this.plugin.settings.courseTemplates)) {
      const option = select.createEl("option", { text: choice.label, value: choice.value });
      if (choice.value === this.values.template) option.selected = true;
    }
    select.addEventListener("change", () => (this.values.template = select.value));
    if (this.error) el.createDiv({ cls: "qt-error", text: this.error });
    const row = el.createDiv({ cls: "qt-row" });
    const create = row.createEl("button", { text: this.busy ? t("course-templates_0011") : t("course-templates_0012"), cls: "mod-cta" });
    create.disabled = this.busy;
    create.addEventListener("click", () => this.create());
    row.createEl("button", { text: t("course-templates_0005") }).addEventListener("click", () => this.modal.close());
  }

  async create() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    this.draw();
    try {
      const result = await this.plugin.createCourseNote(this.values);
      const { Notice } = require("obsidian");
      new Notice(t("course-templates_note_created", { path: result.path }), 5000);
      this.modal.close();
    } catch (e) {
      this.busy = false;
      this.error = str(e && e.message ? e.message : e) || t("course-templates_0013");
      this.draw();
    }
  }
}

module.exports = {
  DEFAULT_FOLDER,
  DEFAULT_TEMPLATES,
  MAX_TEMPLATES,
  NOTE_TYPES,
  CourseTemplateModal,
  fillTemplate,
  findTemplate,
  normalizeCourseTemplates,
  renderCourseNote,
  safeFileName,
  templateChoices,
  templateVariables,
};
