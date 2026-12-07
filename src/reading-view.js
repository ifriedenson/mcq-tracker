"use strict";
/*
 * Render a `reading-plan` block. Progress is stored in the plugin's local
 * settings, keyed by the plan's stable id, so logging pages survives a restart
 * without changing the note or the MCQ/card scheduler.
 */
const { localDate } = require("./util");
const { Notice } = require("obsidian");
const { MAX_PROGRESS_ENTRIES, formatDay, parseReadingPlan, planReading, readingProgress } = require("./reading");
const { t, tp } = require("./strings");

const STATUS_LABELS = {
  complete: "reading-view_0010",
  "not-started": "reading-view_0011",
  "off-pace": "reading-view_0012",
  behind: "reading-view_0013",
  ahead: "reading-view_0014",
  "on-track": "reading-view_0015",
};

function pageLabel(count) {
  return tp("reading-view_0016", count);
}

function paceText(plan) {
  if (plan.status === "complete") return t("reading-view_0017", { pages: pageLabel(plan.parsed.pages) });
  if (plan.status === "not-started") return t("reading-view_0024", { day: formatDay(plan.parsed.start) });
  if (plan.status === "off-pace") {
    return t("reading-view_0025", { page: plan.read });
  }
  if (plan.status === "behind") {
    return t("reading-view_0018", {
      behind: pageLabel(plan.behindBy),
      remaining: pageLabel(plan.remainingPages),
      days: tp("reading-view_0019", plan.daysLeft),
    });
  }
  if (plan.status === "ahead") return t("reading-view_0020", { pages: pageLabel(plan.aheadBy) });
  return tp("reading-view_0026", plan.daysLeft);
}

function todayText(plan) {
  if (plan.status === "complete" || plan.status === "off-pace") return "";
  if (plan.todayChunk > 0) return t("reading-view_0021", { pages: pageLabel(plan.todayChunk) });
  if (plan.nextDate) {
    const next = plan.schedule[0];
    return t("reading-view_0022", { day: formatDay(next.date), pages: pageLabel(next.pages) });
  }
  return "";
}

async function renderReadingPlanBlock(plugin, source, el, ctx) {
  const parsed = parseReadingPlan(source);
  if (plugin.rememberReadingPlan) plugin.rememberReadingPlan(parsed, ctx);
  const box = el.createDiv({ cls: "qt-reading-plan" });
  const today = ctx && ctx.today ? ctx.today : localDate();

  const paint = () => {
    box.empty();
    box.createDiv({ cls: "qt-reading-title", text: parsed.title || t("reading-view_0027") });
    if (parsed.author) box.createDiv({ cls: "qt-reading-author", text: parsed.author });
    if (parsed.course || parsed.due) {
      box.createDiv({ cls: "qt-reading-author", text: [parsed.course ? t("reading-view_0028", { course: parsed.course }) : "", parsed.due ? t("reading-view_0029", { due: parsed.due }) : ""].filter(Boolean).join(" · ") });
    }

    if (!parsed.valid) {
      for (const issue of parsed.issues) box.createDiv({ cls: "qt-reading-issue", text: issue });
      return;
    }

    const read = readingProgress(parsed, plugin.settings.reading && plugin.settings.reading.progress);
    const plan = planReading(parsed, { today, read });
    if (!plan.ok) {
      box.createDiv({ cls: "qt-reading-issue", text: plan.issue });
      return;
    }

    const head = box.createDiv({ cls: "qt-reading-head" });
    const statusKey = STATUS_LABELS[plan.status];
    head.createSpan({ cls: `qt-reading-status is-${plan.status}`, text: statusKey ? t(statusKey) : plan.status }); // i18n-allow-dynamic: statusKey is always one of the STATUS_LABELS literals above
    head.createSpan({ cls: "qt-reading-count", text: t("reading-view_0008", { read: plan.read, total: parsed.pages }) });

    const bar = box.createDiv({ cls: "qt-reading-bar" });
    const fill = bar.createDiv({ cls: "qt-reading-fill" });
    fill.style.width = `${plan.pct}%`;
    box.createDiv({ cls: "qt-reading-pct", text: t("reading-view_0009", { pct: plan.pct }) });
    box.createDiv({ cls: "qt-reading-pace", text: paceText(plan) });
    const todayLine = todayText(plan);
    if (todayLine) box.createDiv({ cls: "qt-reading-today", text: todayLine });

    if (plan.schedule.length) {
      const details = box.createEl("details", { cls: "qt-reading-schedule" });
      details.createEl("summary", { text: t("reading-view_0005") });
      const list = details.createDiv({ cls: "qt-reading-days" });
      for (const item of plan.schedule) {
        list.createDiv({ cls: "qt-reading-day", text: t("reading-view_0023", { day: formatDay(item.date), pages: pageLabel(item.pages) }) });
      }
    }

    if (plan.status !== "complete") {
      const log = box.createDiv({ cls: "qt-reading-log" });
      const input = log.createEl("input", { cls: "qt-reading-pages", attr: { "aria-label": t("reading-view_0006") } });
      input.type = "number";
      input.min = "1";
      input.max = String(parsed.pages);
      input.placeholder = t("reading-view_0030");
      const button = log.createEl("button", { cls: "qt-reading-log-button", text: t("reading-view_0007") });
      const message = log.createDiv({ cls: "qt-reading-message" });
      button.addEventListener("click", async () => {
        const amount = Math.round(Number(input.value));
        if (!Number.isFinite(amount) || amount <= 0) {
          message.setText(t("reading-view_0001"));
          return;
        }
        const next = Math.min(parsed.pages, plan.read + amount);
        if (next === plan.read) {
          message.setText(t("reading-view_0002"));
          return;
        }
        plugin.settings.reading = plugin.settings.reading || { progress: {} };
        plugin.settings.reading.progress = plugin.settings.reading.progress || {};
        if (!Object.prototype.hasOwnProperty.call(plugin.settings.reading.progress, parsed.id) && Object.keys(plugin.settings.reading.progress).length >= MAX_PROGRESS_ENTRIES) {
          new Notice(t("reading-view_0003", { MAX_PROGRESS_ENTRIES }), 7000);
          return;
        }
        plugin.settings.reading.progress[parsed.id] = next;
        try {
          await plugin.save();
        } catch (e) {
          message.setText(t("reading-view_0004"));
          return;
        }
        paint();
      });
    }
  };

  paint();
}

module.exports = { renderReadingPlanBlock };
