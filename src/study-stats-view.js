"use strict";
/* Anki-style study statistics, separate from the existing Insights dashboard. */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_STUDY_STATS } = require("./constants");
const { MATURITY_ORDER, WEEK_DAYS } = require("./study-stats");
const { counterDay } = require("./study-counters");
const { workloadLabel } = require("./review-calendar");
const { shortDay, str } = require("./util");
const { makeKeyboardClickable } = require("./view-helpers");
const { t, tp } = require("./strings");

/* Weekday labels are the calendar's own catalogue keys (Mon..Sun). */
function weekdayLabel(name) {
  if (name === "Mon") return t("calendar-model_0023");
  if (name === "Tue") return t("calendar-model_0024");
  if (name === "Wed") return t("calendar-model_0025");
  if (name === "Thu") return t("calendar-model_0026");
  if (name === "Fri") return t("calendar-model_0027");
  if (name === "Sat") return t("calendar-model_0028");
  if (name === "Sun") return t("calendar-model_0029");
  return name;
}

function pct(value) {
  return value === null || value === undefined ? "—" : `${Math.round(Number(value) * 100)}%`;
}

function formatMedian(value, key) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const text = String(Math.round(number * 100) / 100);
  if (key === "seconds") return `${text}s`;
  return key === "intervals" || key === "stability" ? `${text}d` : text;
}

function bar(container, value, max, cls, label) {
  const limit = Math.max(0, Number(max) || 0);
  const at = Math.max(0, Math.min(limit, Number(value) || 0));
  const track = container.createDiv({
    cls: `qt-stat-bar ${cls || ""}`.trim(),
    attr: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(limit), "aria-valuenow": String(at) },
  });
  if (label) track.setAttr("aria-label", label);
  const width = limit > 0 ? Math.max(0, Math.min(100, (at / limit) * 100)) : 0;
  const fill = track.createDiv({ cls: "qt-stat-bar-fill" });
  if (fill.style) fill.style.width = `${width}%`;
  return track;
}

function labeledCell(row, label, text, cls, role) {
  const cell = row.createDiv({ cls: cls || "" });
  cell.setAttr("data-label", label);
  // A real table role per cell, so a reader hears the column with the value
  // instead of a flat run of divs; the first column names its row.
  cell.setAttr("role", role || "cell");
  if (text !== undefined) cell.setText(String(text));
  return cell;
}

/** One div table with roles a screen reader can walk: table, row, columnheader. */
function statsTable(container, label) {
  const table = container.createDiv({ cls: "qt-study-stats-table" });
  table.setAttr("role", "table");
  table.setAttr("aria-label", label);
  return table;
}

function statsTableHead(table, labels) {
  const header = table.createDiv({ cls: "qt-study-stats-row is-head" });
  header.setAttr("role", "row");
  for (const label of labels) {
    const cell = header.createDiv({ text: label });
    cell.setAttr("role", "columnheader");
  }
  return header;
}

function statsTableRow(table, cls) {
  const row = table.createDiv({ cls });
  row.setAttr("role", "row");
  return row;
}

class StudyStatsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.selectedDay = "";
    this.selectedHeatDay = "";
  }

  getViewType() {
    return VIEW_TYPE_STUDY_STATS;
  }

  getDisplayText() {
    return t("study-stats-view_0001");
  }

  getIcon() {
    return "bar-chart-3";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  async onClose() {}

  render() {
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-study-stats-view qt-screen" });
    if (!this.plugin.studyStatsEnabled()) {
      this.renderOff(root);
      return;
    }
    const data = this.plugin.studyStatsSnapshot();
    const head = root.createDiv({ cls: "qt-study-stats-head qt-screen-head" });
    head.createEl("h2", { text: t("study-stats-view_0001") });
    head.createDiv({ cls: "qt-hint", text: t("study-stats-view_0002") });

    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(data.totals.reviews, t("study-stats-view_0053"));
    stat(data.totals.cardReviews, t("study-stats-view_0054"));
    stat(data.totals.studyDays, t("study-stats-view_0055"));
    stat(data.metrics.memoryNow === null ? "—" : pct(data.metrics.memoryNow), t("study-stats-view_0056"));
    stat(data.leeches.length, t("study-stats-view_0057"));

    this.renderButtonMix(root, data);
    this.renderDurability(root, data);
    this.renderHeatmap(root, data);
    this.renderRetention(root, data);
    this.renderMemory(root, data);
    this.renderDistributions(root, data);
    this.renderWeekday(root, data);
    this.renderDecks(root, data);
    this.renderDays(root, data);
    this.renderLeeches(root, data);
  }

  renderOff(root) {
    const card = root.createDiv({ cls: "qt-onboard-card" });
    card.createEl("h3", { text: t("study-stats-view_0003") });
    card.createDiv({ cls: "qt-onboard-text", text: t("study-stats-view_0004") });
    card.createEl("button", { text: t("study-stats-view_0005"), cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  renderButtonMix(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0006") });
    const mix = data.buttonMix;
    if (!mix || !mix.total) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0007") });
      return;
    }
    const max = Math.max(...mix.buckets.map((bucket) => bucket.count), 1);
    for (const bucket of mix.buckets) {
      const row = card.createDiv({ cls: "qt-study-stats-dist-row" });
      row.createSpan({ cls: "qt-study-stats-dist-label", text: bucket.rating.charAt(0).toUpperCase() + bucket.rating.slice(1) });
      bar(row, bucket.count, max, `is-${bucket.rating}`, t("study-stats-view_0058", { rating: bucket.rating }));
      row.createSpan({ cls: "qt-study-stats-dist-count", text: t("study-stats-view_0029", { count: bucket.count, share: pct(bucket.share) }) });
    }
    card.createDiv({ cls: "qt-hint", text: tp("study-stats-view_0030", mix.total, { rate: pct(mix.againRate) }) });
    const split = data.buttonMixByMaturity;
    if (split) {
      card.createDiv({ cls: "qt-study-stats-dist-title", text: t("study-stats-view_0008") });
      const table = statsTable(card, t("study-stats-view_0008"));
      const labels = {
        maturity: t("study-stats-view_0059"),
        rated: t("study-stats-view_0060"),
        again: t("study-stats-view_0061"),
        rate: t("study-stats-view_0062"),
      };
      statsTableHead(table, [labels.maturity, labels.rated, labels.again, labels.rate]);
      for (const maturity of MATURITY_ORDER) {
        const bucket = split.byMaturity[maturity];
        const line = statsTableRow(table, "qt-study-stats-row is-mix");
        labeledCell(line, labels.maturity, data.retention.byMaturity[maturity].label, "", "rowheader");
        labeledCell(line, labels.rated, bucket.total);
        labeledCell(line, labels.again, bucket.again);
        labeledCell(line, labels.rate, pct(bucket.againRate));
      }
    }
  }

  renderDurability(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0009") });
    const summary = data.durability;
    if (!summary || !summary.total) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0010") });
      return;
    }
    card.createDiv({
      cls: "qt-hint",
      text: t("study-stats-view_0031", { durable: summary.durable, learning: summary.learning, retention: pct(summary.retention), days: data.settings.durableDays }),
    });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of summary.rows.slice(0, 20)) {
      const line = list.createDiv({ cls: "qt-study-row" });
      const main = line.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.title || row.path });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: tp("study-stats-view_0032", row.count, { required: row.requiredDays, durable: row.durableOn ? t("study-stats-view_0033", { date: row.durableOn }) : "", path: row.path }),
      });
    }
  }

  renderHeatmap(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0011") });
    const map = data.heatmap;
    card.createDiv({
      cls: "qt-hint",
      text: t("study-stats-view_0036", { days: tp("study-stats-view_0034", map.activeDays), weeks: tp("study-stats-view_0035", map.weeks.length) }),
    });
    const grid = card.createDiv({ cls: "qt-study-stats-heatmap" });
    grid.setAttr("role", "grid");
    grid.setAttr("aria-label", t("study-stats-view_0027"));
    // A grid wider than its card scrolls sideways; a keyboard user needs the
    // grid itself to be a stop and to hear that the strip scrolls.
    const hintId = "qt-heatmap-scroll-hint-" + (this.heatmapHintSeq = (this.heatmapHintSeq || 0) + 1);
    const scrollHint = card.createDiv({ cls: "qt-study-stats-heatmap-head", text: t("study-stats-view_0012") });
    scrollHint.setAttr("id", hintId);
    grid.setAttr("tabindex", "0");
    grid.setAttr("aria-describedby", hintId);
    // Weekday headers and a week name per row: without them the grid announced
    // 84 unlabelled cells and no column structure. The head is visually hidden
    // so the 12 px chart keeps its exact layout.
    const head = grid.createDiv({ cls: "qt-study-stats-heatmap-head" });
    head.setAttr("role", "row");
    for (const label of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      head.createDiv({ text: weekdayLabel(label), attr: { role: "columnheader" } });
    }
    for (const week of map.weeks) {
      const column = grid.createDiv({ cls: "qt-study-stats-heatmap-week" });
      column.setAttr("role", "row");
      if (week.days.length) column.setAttr("aria-label", t("study-stats-view_0037", { day: shortDay(week.days[0].date) }));
      for (const day of week.days) {
        const cell = column.createDiv({ cls: `qt-study-stats-heatmap-cell is-level-${day.level}` });
        cell.setAttr("data-date", day.date);
        const when = shortDay(day.date);
        if (day.future) {
          /* A day that has not happened cannot be opened, so it is not a stop
             and it says what it is instead of reporting a zero. */
          cell.addClass("is-future");
          cell.setAttr("aria-label", t("study-stats-view_0028", { when }));
          cell.setAttr("aria-disabled", "true");
          cell.setAttr("role", "gridcell");
          continue;
        }
        cell.setAttr("aria-label", tp("study-stats-view_0038", day.reviews, { when, minutes: day.minutes }));
        makeKeyboardClickable(cell, () => {
          this.selectedHeatDay = this.selectedHeatDay === day.date ? "" : day.date;
          this.render();
        }, { role: "gridcell" });
      }
    }
    if (!this.selectedHeatDay) return;
    const detail = counterDay(data.counters, this.selectedHeatDay);
    const panel = card.createDiv({ cls: "qt-study-stats-day-detail" });
    if (!detail) {
        panel.createDiv({ cls: "qt-study-row-meta", text: t("study-stats-view_0039", { day: shortDay(this.selectedHeatDay) }) });
      return;
    }
    panel.createDiv({ cls: "qt-study-row-title", text: shortDay(this.selectedHeatDay) });
    panel.createDiv({
      cls: "qt-study-row-meta",
      text: tp("study-stats-view_0040", detail.reviews, { accuracy: pct(detail.accuracy), minutes: detail.minutes, cards: detail.cards, questions: detail.questions, notes: detail.notes }),
    });
    panel.createDiv({ cls: "qt-study-row-meta", text: t("study-stats-view_0041", { again: detail.again, hard: detail.hard, good: detail.good, easy: detail.easy }) });
  }

  renderDecks(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0013") });
    if (!data.decks.length) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0014") });
      return;
    }
    const table = statsTable(card, t("study-stats-view_0013"));
    const labels = [
      t("study-stats-view_0063"),
      t("study-stats-view_0064"),
      t("study-stats-view_0053"),
      t("study-stats-view_0065"),
      t("study-stats-view_0066"),
    ];
    statsTableHead(table, labels);
    for (const deck of data.decks) {
      const line = statsTableRow(table, "qt-study-stats-row");
      const values = [
        deck.deck,
        String(deck.cards),
        String(deck.reviews),
        pct(deck.retention),
        deck.averageInterval === null ? "—" : `${Math.round(deck.averageInterval)}d`,
      ];
      values.forEach((value, index) => labeledCell(line, labels[index], value, "", index === 0 ? "rowheader" : "cell"));
    }
  }

  renderRetention(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0015") });
    const table = statsTable(card, t("study-stats-view_0015"));
    const labels = {
      maturity: t("study-stats-view_0059"),
      reviews: t("study-stats-view_0053"),
      retention: t("study-stats-view_0065"),
    };
    statsTableHead(table, [labels.maturity, labels.reviews, labels.retention]);
    for (const id of MATURITY_ORDER) {
      const row = data.retention.byMaturity[id];
      const line = statsTableRow(table, "qt-study-stats-row");
      labeledCell(line, labels.maturity, row.label, "", "rowheader");
      labeledCell(line, labels.reviews, row.attempts);
      const value = labeledCell(line, labels.retention, undefined, "qt-study-stats-retention");
      value.createSpan({ text: pct(row.retention) });
      bar(value, row.retention === null ? 0 : row.retention * 100, 100, "is-retention", t("study-stats-view_0068", { label: row.label }));
    }
    const total = statsTableRow(table, "qt-study-stats-row is-total");
    labeledCell(total, labels.maturity, t("study-stats-view_0067"), "", "rowheader");
    labeledCell(total, labels.reviews, data.retention.all.attempts);
    labeledCell(total, labels.retention, pct(data.retention.all.retention), "qt-study-stats-retention");
  }

  renderMemory(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0016") });
    if (data.metrics.memoryNow === null) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0017") });
      return;
    }
    const line = card.createDiv({ cls: "qt-study-stats-memory" });
    line.createDiv({ cls: "qt-study-stats-big", text: pct(data.metrics.memoryNow) });
    line.createDiv({ cls: "qt-study-row-meta", text: tp("study-stats-view_0042", data.metrics.memoryCards) });
    bar(card, data.metrics.memoryNow * 100, 100, "is-memory", t("study-stats-view_0069"));
  }

  renderDistributions(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0018") });
    const grid = card.createDiv({ cls: "qt-study-stats-grid" });
    for (const [key, label] of [
      ["seconds", t("study-stats-view_0070")],
      ["intervals", t("study-stats-view_0071")],
      ["ease", t("study-stats-view_0072")],
      ["stability", t("study-stats-view_0073")],
      ["difficulty", t("study-stats-view_0074")],
    ]) {
      const block = grid.createDiv({ cls: "qt-study-stats-dist" });
      block.createDiv({ cls: "qt-study-stats-dist-title", text: label });
      const dist = key === "seconds" ? data.timing && data.timing.seconds : data.metrics[key];
      if (!dist || !dist.total) {
        block.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0019") });
        continue;
      }
      if (dist.median !== null && dist.median !== undefined) {
        block.createDiv({ cls: "qt-study-row-meta", text: t("study-stats-view_0043", { median: formatMedian(dist.median, key) }) });
      }
      const max = Math.max(...dist.buckets.map((bucket) => bucket.count), 1);
      for (const bucket of dist.buckets) {
        const row = block.createDiv({ cls: "qt-study-stats-dist-row" });
        row.createSpan({ cls: "qt-study-stats-dist-label", text: bucket.label });
        bar(row, bucket.count, max, "is-dist", t("study-stats-view_0075", { label, bucket: bucket.label }));
        row.createSpan({ cls: "qt-study-stats-dist-count", text: String(bucket.count) });
      }
    }
    const timing = data.timing;
    if (timing && timing.targeted) {
      card.createDiv({
        cls: "qt-hint",
        text: tp("study-stats-view_0044", timing.targeted, { slow: timing.slow.count, threshold: timing.slow.threshold, share: pct(timing.slow.share), avg: timing.averageSeconds, fast: timing.fast }),
      });
      if (timing.slow.rows.length) {
        const list = card.createDiv({ cls: "qt-study-list" });
        for (const row of timing.slow.rows.slice(0, 5)) {
          list.createDiv({
            cls: "qt-study-row-meta",
            text: t("study-stats-view_0045", { title: row.title || row.path, seconds: row.seconds, target: row.target, ratio: row.ratio, date: row.date }),
          });
        }
      }
    } else {
      card.createDiv({ cls: "qt-hint", text: t("study-stats-view_0020") });
    }
  }

  renderWeekday(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0021") });
    const max = Math.max(...data.weekday.map((day) => day.attempts), 1);
    const grid = card.createDiv({ cls: "qt-study-stats-weekday" });
    for (const day of data.weekday) {
      const block = grid.createDiv({ cls: "qt-study-stats-weekday-col" });
      block.createDiv({ cls: "qt-study-stats-weekday-count", text: String(day.attempts) });
      const track = block.createDiv({ cls: "qt-study-stats-weekday-track" });
      const fill = track.createDiv({ cls: "qt-study-stats-weekday-fill" });
      if (fill.style) fill.style.height = `${Math.round((day.attempts / max) * 100)}%`;
      block.createDiv({ cls: "qt-study-stats-weekday-label", text: weekdayLabel(day.label) });
      block.createDiv({ cls: "qt-study-row-meta", text: pct(day.accuracy) });
    }
  }

  renderDays(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0022") });
    if (!data.days.length) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0023") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const day of data.days.slice(0, 30)) {
      const row = list.createDiv({ cls: "qt-study-row qt-study-stats-day" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: day.date });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: tp("study-stats-view_0046", day.attempts, { accuracy: pct(day.accuracy), minutes: day.minutes, cards: day.cards, questions: day.questions, notes: day.notes }),
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: day.date === this.selectedDay ? t("study-stats-view_0051") : t("study-stats-view_0052") }).addEventListener("click", () => {
        this.selectedDay = this.selectedDay === day.date ? "" : day.date;
        this.render();
      });
      if (this.selectedDay === day.date) {
        const detail = card.createDiv({ cls: "qt-study-stats-day-detail" });
        for (const item of day.items) {
          detail.createDiv({
            cls: "qt-study-row-meta",
            text: t("study-stats-view_0047", { kind: item.kind, title: item.title, verdict: item.correct ? t("study-stats-view_0048") : t("study-stats-view_0049"), maturity: item.maturity }),
          });
        }
      }
    }
  }

  renderLeeches(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: t("study-stats-view_0024") });
    if (!data.leeches.length) {
      card.createDiv({ cls: "qt-study-empty", text: t("study-stats-view_0025") });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of data.leeches) {
      const line = list.createDiv({ cls: "qt-study-row" });
      const main = line.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.title });
      main.createDiv({ cls: "qt-study-row-meta", text: tp("study-stats-view_0050", row.lapses, { kind: row.kind, path: row.path }) });
      const buttons = line.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: t("study-stats-view_0026") }).addEventListener("click", () => {
        const file = this.plugin.app.vault.getAbstractFileByPath(row.path);
        if (file) this.plugin.app.workspace.getLeaf("tab").openFile(file);
      });
    }
  }
}

module.exports = {
  StudyStatsView,
  pct,
};
