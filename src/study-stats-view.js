"use strict";
/* Anki-style study statistics, separate from the existing Insights dashboard. */
const { ItemView, Notice } = require("obsidian");
const { VIEW_TYPE_STUDY_STATS } = require("./constants");
const { MATURITY_ORDER, WEEK_DAYS } = require("./study-stats");
const { counterDay } = require("./study-counters");
const { workloadLabel } = require("./review-calendar");
const { shortDay, str } = require("./util");
const { makeKeyboardClickable } = require("./view-helpers");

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
    return "Study statistics";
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
    head.createEl("h2", { text: "Study statistics" });
    head.createDiv({ cls: "qt-hint", text: "Read-only: true retention by maturity, memory-now, distributions, weekday rhythm, button mix, per-deck summaries, durable recall, a permanent heatmap and leeches." });

    const stats = root.createDiv({ cls: "qt-study-stats" });
    const stat = (value, label) => {
      const card = stats.createDiv({ cls: "qt-study-stat" });
      card.createDiv({ cls: "qt-study-stat-value", text: String(value) });
      card.createDiv({ cls: "qt-study-stat-label", text: label });
    };
    stat(data.totals.reviews, "Reviews");
    stat(data.totals.cardReviews, "Card reviews");
    stat(data.totals.studyDays, "Study days");
    stat(data.metrics.memoryNow === null ? "—" : pct(data.metrics.memoryNow), "Memory now");
    stat(data.leeches.length, "Leeches");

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
    card.createEl("h3", { text: "Study statistics is off" });
    card.createDiv({ cls: "qt-onboard-text", text: "Turn it on in Settings → Study statistics." });
    card.createEl("button", { text: "Open settings", cls: "mod-cta qt-primary" }).addEventListener("click", () => this.plugin.openSettings());
  }

  renderButtonMix(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Answer button mix" });
    const mix = data.buttonMix;
    if (!mix || !mix.total) {
      card.createDiv({ cls: "qt-study-empty", text: "No rated reviews yet. Grade a note, card or question to start the mix." });
      return;
    }
    const max = Math.max(...mix.buckets.map((bucket) => bucket.count), 1);
    for (const bucket of mix.buckets) {
      const row = card.createDiv({ cls: "qt-study-stats-dist-row" });
      row.createSpan({ cls: "qt-study-stats-dist-label", text: bucket.rating.charAt(0).toUpperCase() + bucket.rating.slice(1) });
      bar(row, bucket.count, max, `is-${bucket.rating}`, `${bucket.rating} reviews`);
      row.createSpan({ cls: "qt-study-stats-dist-count", text: `${bucket.count} · ${pct(bucket.share)}` });
    }
    card.createDiv({ cls: "qt-hint", text: `Again rate ${pct(mix.againRate)} across ${mix.total} rated review${mix.total === 1 ? "" : "s"}.` });
    const split = data.buttonMixByMaturity;
    if (split) {
      card.createDiv({ cls: "qt-study-stats-dist-title", text: "Again rate by maturity" });
      const table = statsTable(card, "Again rate by maturity");
      statsTableHead(table, ["Maturity", "Rated", "Again", "Again rate"]);
      for (const maturity of MATURITY_ORDER) {
        const bucket = split.byMaturity[maturity];
        const line = statsTableRow(table, "qt-study-stats-row is-mix");
        labeledCell(line, "Maturity", data.retention.byMaturity[maturity].label, "", "rowheader");
        labeledCell(line, "Rated", bucket.total);
        labeledCell(line, "Again", bucket.again);
        labeledCell(line, "Again rate", pct(bucket.againRate));
      }
    }
  }

  renderDurability(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Two-day durable recall" });
    const summary = data.durability;
    if (!summary || !summary.total) {
      card.createDiv({ cls: "qt-study-empty", text: "No item has recorded a recall day yet." });
      return;
    }
    card.createDiv({
      cls: "qt-hint",
      text: `${summary.durable} durable · ${summary.learning} still learning · ${pct(summary.retention)} of tracked items recalled on ${data.settings.durableDays}+ distinct days.`,
    });
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of summary.rows.slice(0, 20)) {
      const line = list.createDiv({ cls: "qt-study-row" });
      const main = line.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.title || row.path });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: `${row.count}/${row.requiredDays} day${row.count === 1 ? "" : "s"}${row.durableOn ? ` · durable ${row.durableOn}` : ""} · ${row.path}`,
      });
    }
  }

  renderHeatmap(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Study heatmap" });
    const map = data.heatmap;
    card.createDiv({
      cls: "qt-hint",
      text: `${map.activeDays} active day${map.activeDays === 1 ? "" : "s"} in the last ${map.weeks.length} week${map.weeks.length === 1 ? "" : "s"}. These counters are permanent and survive history trimming.`,
    });
    const grid = card.createDiv({ cls: "qt-study-stats-heatmap" });
    grid.setAttr("role", "grid");
    grid.setAttr("aria-label", "Daily review heatmap");
    // A grid wider than its card scrolls sideways; a keyboard user needs the
    // grid itself to be a stop and to hear that the strip scrolls.
    const hintId = "qt-heatmap-scroll-hint-" + (this.heatmapHintSeq = (this.heatmapHintSeq || 0) + 1);
    const scrollHint = card.createDiv({ cls: "qt-study-stats-heatmap-head", text: "Scroll sideways to see earlier weeks." });
    scrollHint.setAttr("id", hintId);
    grid.setAttr("tabindex", "0");
    grid.setAttr("aria-describedby", hintId);
    // Weekday headers and a week name per row: without them the grid announced
    // 84 unlabelled cells and no column structure. The head is visually hidden
    // so the 12 px chart keeps its exact layout.
    const head = grid.createDiv({ cls: "qt-study-stats-heatmap-head" });
    head.setAttr("role", "row");
    for (const label of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      head.createDiv({ text: label, attr: { role: "columnheader" } });
    }
    for (const week of map.weeks) {
      const column = grid.createDiv({ cls: "qt-study-stats-heatmap-week" });
      column.setAttr("role", "row");
      if (week.days.length) column.setAttr("aria-label", `Week of ${shortDay(week.days[0].date)}`);
      for (const day of week.days) {
        const cell = column.createDiv({ cls: `qt-study-stats-heatmap-cell is-level-${day.level}` });
        cell.setAttr("data-date", day.date);
        const when = shortDay(day.date);
        if (day.future) {
          /* A day that has not happened cannot be opened, so it is not a stop
             and it says what it is instead of reporting a zero. */
          cell.addClass("is-future");
          cell.setAttr("aria-label", `${when}: future day, nothing recorded yet`);
          cell.setAttr("aria-disabled", "true");
          cell.setAttr("role", "gridcell");
          continue;
        }
        cell.setAttr("aria-label", `${when}: ${day.reviews} review${day.reviews === 1 ? "" : "s"}, ${day.minutes} minutes`);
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
      panel.createDiv({ cls: "qt-study-row-meta", text: `No reviews recorded on ${shortDay(this.selectedHeatDay)}.` });
      return;
    }
    panel.createDiv({ cls: "qt-study-row-title", text: shortDay(this.selectedHeatDay) });
    panel.createDiv({
      cls: "qt-study-row-meta",
      text: `${detail.reviews} review${detail.reviews === 1 ? "" : "s"} · ${pct(detail.accuracy)} · ${detail.minutes} min · ${detail.cards} cards · ${detail.questions} questions · ${detail.notes} notes`,
    });
    panel.createDiv({ cls: "qt-study-row-meta", text: `Again ${detail.again} · Hard ${detail.hard} · Good ${detail.good} · Easy ${detail.easy}` });
  }

  renderDecks(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Per-deck breakdown" });
    if (!data.decks.length) {
      card.createDiv({ cls: "qt-study-empty", text: "No cards yet, so there is no deck to compare." });
      return;
    }
    const table = statsTable(card, "Per-deck breakdown");
    const labels = ["Deck", "Cards", "Reviews", "Retention", "Avg interval"];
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
    card.createEl("h3", { text: "True retention by maturity" });
    const table = statsTable(card, "True retention by maturity");
    statsTableHead(table, ["Maturity", "Reviews", "Retention"]);
    for (const id of MATURITY_ORDER) {
      const row = data.retention.byMaturity[id];
      const line = statsTableRow(table, "qt-study-stats-row");
      labeledCell(line, "Maturity", row.label, "", "rowheader");
      labeledCell(line, "Reviews", row.attempts);
      const value = labeledCell(line, "Retention", undefined, "qt-study-stats-retention");
      value.createSpan({ text: pct(row.retention) });
      bar(value, row.retention === null ? 0 : row.retention * 100, 100, "is-retention", `${row.label} retention`);
    }
    const total = statsTableRow(table, "qt-study-stats-row is-total");
    labeledCell(total, "Maturity", "All reviews", "", "rowheader");
    labeledCell(total, "Reviews", data.retention.all.attempts);
    labeledCell(total, "Retention", pct(data.retention.all.retention), "qt-study-stats-retention");
  }

  renderMemory(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Memory now" });
    if (data.metrics.memoryNow === null) {
      card.createDiv({ cls: "qt-study-empty", text: "No FSRS card state yet. Review a card with FSRS to estimate recall." });
      return;
    }
    const line = card.createDiv({ cls: "qt-study-stats-memory" });
    line.createDiv({ cls: "qt-study-stats-big", text: pct(data.metrics.memoryNow) });
    line.createDiv({ cls: "qt-study-row-meta", text: `${data.metrics.memoryCards} FSRS card${data.metrics.memoryCards === 1 ? "" : "s"} with a stability estimate.` });
    bar(card, data.metrics.memoryNow * 100, 100, "is-memory", "Chance of recall now");
  }

  renderDistributions(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Distributions" });
    const grid = card.createDiv({ cls: "qt-study-stats-grid" });
    for (const [key, label] of [
      ["seconds", "Answer time"],
      ["intervals", "Interval"],
      ["ease", "Ease"],
      ["stability", "FSRS stability"],
      ["difficulty", "FSRS difficulty"],
    ]) {
      const block = grid.createDiv({ cls: "qt-study-stats-dist" });
      block.createDiv({ cls: "qt-study-stats-dist-title", text: label });
      const dist = key === "seconds" ? data.timing && data.timing.seconds : data.metrics[key];
      if (!dist || !dist.total) {
        block.createDiv({ cls: "qt-study-empty", text: "No data yet." });
        continue;
      }
      if (dist.median !== null && dist.median !== undefined) {
        block.createDiv({ cls: "qt-study-row-meta", text: `Median ${formatMedian(dist.median, key)}` });
      }
      const max = Math.max(...dist.buckets.map((bucket) => bucket.count), 1);
      for (const bucket of dist.buckets) {
        const row = block.createDiv({ cls: "qt-study-stats-dist-row" });
        row.createSpan({ cls: "qt-study-stats-dist-label", text: bucket.label });
        bar(row, bucket.count, max, "is-dist", `${label}: ${bucket.label}`);
        row.createSpan({ cls: "qt-study-stats-dist-count", text: String(bucket.count) });
      }
    }
    const timing = data.timing;
    if (timing && timing.targeted) {
      card.createDiv({
        cls: "qt-hint",
        text: `${timing.slow.count} of ${timing.targeted} timed answer${timing.targeted === 1 ? "" : "s"} went over ${timing.slow.threshold}× target (${pct(timing.slow.share)}). Average ${timing.averageSeconds}s; ${timing.fast} were at or under 75% of target.`,
      });
      if (timing.slow.rows.length) {
        const list = card.createDiv({ cls: "qt-study-list" });
        for (const row of timing.slow.rows.slice(0, 5)) {
          list.createDiv({
            cls: "qt-study-row-meta",
            text: `${row.title || row.path} · ${row.seconds}s against ${row.target}s target (${row.ratio}×) · ${row.date}`,
          });
        }
      }
    } else {
      card.createDiv({ cls: "qt-hint", text: "Set target_seconds on a note to flag slow answers; timed reviews are counted even without a target." });
    }
  }

  renderWeekday(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Weekday rhythm" });
    const max = Math.max(...data.weekday.map((day) => day.attempts), 1);
    const grid = card.createDiv({ cls: "qt-study-stats-weekday" });
    for (const day of data.weekday) {
      const block = grid.createDiv({ cls: "qt-study-stats-weekday-col" });
      block.createDiv({ cls: "qt-study-stats-weekday-count", text: String(day.attempts) });
      const track = block.createDiv({ cls: "qt-study-stats-weekday-track" });
      const fill = track.createDiv({ cls: "qt-study-stats-weekday-fill" });
      if (fill.style) fill.style.height = `${Math.round((day.attempts / max) * 100)}%`;
      block.createDiv({ cls: "qt-study-stats-weekday-label", text: day.label });
      block.createDiv({ cls: "qt-study-row-meta", text: pct(day.accuracy) });
    }
  }

  renderDays(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Day detail" });
    if (!data.days.length) {
      card.createDiv({ cls: "qt-study-empty", text: "No review history yet." });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const day of data.days.slice(0, 30)) {
      const row = list.createDiv({ cls: "qt-study-row qt-study-stats-day" });
      const main = row.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: day.date });
      main.createDiv({
        cls: "qt-study-row-meta",
        text: `${day.attempts} review${day.attempts === 1 ? "" : "s"} · ${pct(day.accuracy)} · ${day.minutes} min · ${day.cards} cards · ${day.questions} questions · ${day.notes} notes`,
      });
      const buttons = row.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: day.date === this.selectedDay ? "Shown" : "Show" }).addEventListener("click", () => {
        this.selectedDay = this.selectedDay === day.date ? "" : day.date;
        this.render();
      });
      if (this.selectedDay === day.date) {
        const detail = card.createDiv({ cls: "qt-study-stats-day-detail" });
        for (const item of day.items) {
          detail.createDiv({
            cls: "qt-study-row-meta",
            text: `${item.kind} · ${item.title} · ${item.correct ? "correct" : "missed"} · ${item.maturity}`,
          });
        }
      }
    }
  }

  renderLeeches(root, data) {
    const card = root.createDiv({ cls: "qt-study-card" });
    card.createEl("h3", { text: "Leeches worth refactoring" });
    if (!data.leeches.length) {
      card.createDiv({ cls: "qt-study-empty", text: "No item has reached the leech threshold." });
      return;
    }
    const list = card.createDiv({ cls: "qt-study-list" });
    for (const row of data.leeches) {
      const line = list.createDiv({ cls: "qt-study-row" });
      const main = line.createDiv({ cls: "qt-study-row-main" });
      main.createDiv({ cls: "qt-study-row-title", text: row.title });
      main.createDiv({ cls: "qt-study-row-meta", text: `${row.kind} · ${row.lapses} lapse${row.lapses === 1 ? "" : "s"} · ${row.path}` });
      const buttons = line.createDiv({ cls: "qt-study-row-actions" });
      buttons.createEl("button", { text: "Open" }).addEventListener("click", () => {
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
