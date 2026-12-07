"use strict";
const { ItemView } = require("obsidian");
const { VIEW_TYPE_POMODORO } = require("./constants");
const { phaseLabel } = require("./pomodoro");
const { t, tp } = require("./strings");

class PomodoroView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.adjusting = false;
    /* `focusKey` names the control a click rebuilt, so that control gets the
       keyboard back once the new tree exists (the Focus day pattern). */
    this.focusKey = "";
    /* The nodes the one-second tick patches instead of re-rendering. */
    this.timerRefs = null;
    this.lastPhase = "";
  }

  getViewType() {
    return VIEW_TYPE_POMODORO;
  }

  getDisplayText() {
    return "Pomodoro";
  }

  getIcon() {
    return "timer";
  }

  async onOpen() {
    this.contentEl.addClass("qt-root");
    this.render();
  }

  async onClose() {}

  claimFocus(key, el) {
    if (!this.focusKey || this.focusKey !== key) return;
    this.focusKey = "";
    if (el && typeof el.focus === "function") el.focus();
  }

  /**
   * The tick runs every second. Patch the clock, phase, progress and status in
   * place so the Adjust form keeps whatever is typed in it, then let the next
   * second do the same.
   */
  refreshTimer() {
    if (!this.timerRefs || !this.plugin.pomodoroEnabled()) {
      this.render();
      return;
    }
    const data = this.plugin.pomodoroSnapshot();
    if (!data) return;
    this.paintTimer(data);
  }

  paintTimer(data) {
    const refs = this.timerRefs;
    const elapsed = Math.min(data.phaseSeconds, Math.max(0, data.phaseSeconds - data.remaining));
    const percent = data.phaseSeconds ? Math.round((elapsed / data.phaseSeconds) * 1000) / 10 : 0;
    refs.phase.setText(phaseLabel(data.phase));
    refs.clock.setText(data.display);
    refs.progress.setAttr("aria-label", `${data.label} progress`);
    refs.progress.setAttr("aria-valuemin", "0");
    refs.progress.setAttr("aria-valuemax", String(data.phaseSeconds));
    refs.progress.setAttr("aria-valuenow", String(elapsed));
    refs.progress.setAttr("aria-valuetext", `${data.display} remaining`);
    refs.fill.style.width = `${percent}%`;
    refs.fill.toggleClass("is-running", data.running);
    refs.fill.toggleClass("is-break", data.phase !== "work");
    if (data.running) {
      refs.fill.style.setProperty("--qt-pomodoro-duration", `${data.phaseSeconds}s`);
      if (elapsed) refs.fill.style.animationDelay = `-${elapsed}s`;
    } else {
      refs.fill.style.animationDelay = "";
    }
    refs.status.setText(`${data.completed} completed · ${data.workSessions} work session${data.workSessions === 1 ? "" : "s"} · ${data.running ? "running" : "paused"}`
    );
    refs.primary.setText(data.running ? "Pause" : data.remaining < data.phaseSeconds ? "Resume" : "Start");
    if (this.lastPhase && data.phase !== this.lastPhase) refs.announce.setText(`${phaseLabel(data.phase)} started.`);
    this.lastPhase = data.phase;
  }

  render(focusKey) {
    this.focusKey = focusKey || "";
    this.timerRefs = null;
    const el = this.contentEl;
    el.empty();
    const root = el.createDiv({ cls: "qt-wrap qt-pomodoro-view qt-screen" });
    if (!this.plugin.pomodoroEnabled()) {
      const card = root.createDiv({ cls: "qt-onboard-card" });
      card.createEl("h3", { text: t("pomodoro-view_0001") });
      card.createDiv({ cls: "qt-onboard-text", text: t("pomodoro-view_0002") });
      const settings = card.createEl("button", { text: t("pomodoro-view_0003"), cls: "mod-cta qt-primary" });
      settings.addEventListener("click", () => this.plugin.openSettings());
      this.claimFocus("focus:settings", settings);
      return;
    }
    const data = this.plugin.pomodoroSnapshot();
    const card = root.createDiv({ cls: "qt-pomodoro-card" });
    const phase = card.createDiv({ cls: "qt-pomodoro-phase" });
    const clock = card.createDiv({ cls: "qt-pomodoro-clock" });
    clock.setAttr("role", "timer");
    clock.setAttr("aria-live", "off");
    const progress = card.createDiv({ cls: "qt-meter-track qt-pomodoro-progress" });
    progress.setAttr("role", "progressbar");
    const fill = progress.createDiv({ cls: "qt-meter-fill qt-pomodoro-progress-fill" });
    const status = card.createDiv({ cls: "qt-hint" });
    /* Announced only when the phase changes, so a screen reader is not read a
       new sentence every second. */
    const announce = card.createDiv({ cls: "qt-sr-only", attr: { role: "status" } });
    const actions = card.createDiv({ cls: "qt-row qt-pomodoro-actions" });
    const primary = actions.createEl("button", {
      text: data.running ? "Pause" : data.remaining < data.phaseSeconds ? "Resume" : "Start",
      cls: "mod-cta",
    });
    primary.addEventListener("click", () => {
      this.plugin.togglePomodoro().catch(() => {});
      this.render("focus:primary");
    });
    const reset = actions.createEl("button", { text: t("pomodoro-view_0004"), cls: "qt-pomodoro-secondary" });
    reset.addEventListener("click", () => {
      this.plugin.resetPomodoro().catch(() => {});
      this.render("focus:reset");
    });
    const skip = actions.createEl("button", { text: t("pomodoro-view_0005"), cls: "qt-pomodoro-secondary" });
    skip.addEventListener("click", () => {
      this.plugin.skipPomodoro().catch(() => {});
      this.render("focus:skip");
    });
    const adjust = actions.createEl("button", { text: this.adjusting ? "Close" : "Adjust", cls: "qt-pomodoro-secondary" });
    adjust.addEventListener("click", () => {
      this.adjusting = !this.adjusting;
      this.render("focus:adjust");
    });
    this.timerRefs = { phase, clock, progress, fill, status, primary, announce };
    this.lastPhase = "";
    this.paintTimer(data);
    this.claimFocus("focus:primary", primary);
    this.claimFocus("focus:reset", reset);
    this.claimFocus("focus:skip", skip);
    this.claimFocus("focus:adjust", adjust);
    const settings = data.settings;
    if (this.adjusting) this.renderAdjust(card, settings);
    else {
      card.createDiv({
        cls: "qt-hint",
        text: `Focus ${settings.workMinutes} min · short ${settings.shortBreakMinutes} min · long ${settings.longBreakMinutes} min every ${settings.longBreakEvery} sessions`,
      });
    }
  }

  renderAdjust(card, settings) {
    const form = card.createDiv({ cls: "qt-pomodoro-adjust" });
    const fields = [
      { key: "workMinutes", label: t("pomodoro-view_0006"), value: settings.workMinutes },
      { key: "shortBreakMinutes", label: t("pomodoro-view_0007"), value: settings.shortBreakMinutes },
      { key: "longBreakMinutes", label: t("pomodoro-view_0008"), value: settings.longBreakMinutes },
    ];
    const inputs = {};
    for (const field of fields) {
      const row = form.createDiv({ cls: "qt-pomodoro-adjust-row" });
      const id = `qt-pomodoro-${field.key}`;
      row.createEl("label", { text: `${field.label} (min)`, attr: { for: id } });
      inputs[field.key] = row.createEl("input", {
        type: "number",
        cls: "qt-input",
        attr: {
          id,
          "aria-label": `${field.label} (min)`,
          name: `qt-pomodoro-${field.key}`,
          inputmode: "numeric",
          autocomplete: "off",
          min: "1",
          max: "180",
          step: "1",
        },
      });
      inputs[field.key].value = String(field.value);
      this.claimFocus(`focus:adjust-${field.key}`, inputs[field.key]);
    }
    const message = form.createDiv({ cls: "qt-hint", attr: { role: "status" } });
    const buttons = form.createDiv({ cls: "qt-row qt-pomodoro-actions" });
    const save = buttons.createEl("button", { text: t("pomodoro-view_0009"), cls: "mod-cta" });
    save.addEventListener("click", async () => {
      const durations = {};
      for (const field of fields) durations[field.key] = Number(inputs[field.key].value);
      const bad = fields.find((field) => {
        const value = durations[field.key];
        return !Number.isFinite(value) || value < 1 || value > 180 || Math.round(value) !== value;
      });
      if (bad) {
        message.setText(`${bad.label} must be a whole number of minutes from 1 to 180.`);
        inputs[bad.key].focus();
        return;
      }
      await this.plugin.setPomodoroDurations(durations);
      this.adjusting = false;
      this.render("focus:adjust");
    });
    const cancel = buttons.createEl("button", { text: t("pomodoro-view_0010"), cls: "qt-pomodoro-secondary" });
    cancel.addEventListener("click", () => {
      this.adjusting = false;
      this.render("focus:adjust");
    });
    this.claimFocus("focus:adjust-save", save);
    this.claimFocus("focus:adjust-cancel", cancel);
  }
}

module.exports = { PomodoroView };
