# UI audit — 1.307.36 (Dec 5, 2026)

Source-level audit of every registered view against the Vercel Web Interface
Guidelines (`https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md`)
and the WCAG 2.2 AA rules from the `accessibility` skill.

**Method.** Two passes. Focus day (`src/focus-day-view.js`) was audited in
full by the main agent and then measured inside a real Obsidian 1.15.1 window on
this machine — see [Live pass — Obsidian 1.15.1](#live-pass--obsidian-1151-on-this-vm-dec-5-2026).
The remaining 21 screens were split across nine read-only audit agents, one group
each, every finding pinned to a source line; for those, claims that depend on
rendered pixels or measured contrast are marked *(needs measurement)* because no
Obsidian window was used.

**Already global, so not reported as missing:** `.qt-root` remaps
`--text-muted` to `--qt-read-text-muted`; every `button`/`input` inside
`.qt-root` gets a global `:focus-visible` outline; `.qt-wrap button` has
`min-height: 44px`; a `prefers-reduced-motion` block zeroes the duration
tokens; `tests/helpers/a11y-audit.js` already guarantees a name on every
created input, textarea, select and button (0 gaps across 390 files).

**Totals:** 7 P0, 61 P1, 69 P2 across 22 views and the two embedded surfaces behind Insights and the import dialog.

**Status:** every finding below now carries a state. Focus day, the task list,
Study tools, Recent files and the Pomodoro view are fixed end to end (and each
fix is pinned in a test); the Study workspace (typing P0 and the whole focus
tail), the Review sidebar's Pomodoro strip, the Practice and Timed test P0 rows,
Practice's confidence gate, question-menu modal model, cross-out toggle and
phone tablists, Today's and the Review calendar's repaint focus, the Study
agent's streaming transcript and labelled log, the hubs' mount-once tabs and
roving tab strip, Flashcards' reveal announcement, keydown yield and
closed-pane triage guard, Today's tick patches, Calendar's repaint focus, Local
events' filter/month/day repaints, the timed test's navigation, review filters
and expander, Insights' tab switch and vault-change redraw, Reference's section
switch, the Advanced Tables dock's
action redraw, the Calendar month grid's ARIA rows and single tab stop, the
Review calendar's and Local events' roving day strips and the study heatmap's
focus ring are fixed and tested as well.
Every other row is marked **Blocked** with the reason that applies. No row is
left as a bare open item. In 1.309.1 the last three `live-render` rows (the 12 px
heatmap cells, the 26-week scroller and the 360 px stats floor) were measured and
closed, the phone pass ran in real mobile emulation at 390 × 844 across seven
screens, and the completed-import gap was closed for everything except a real
provider's reply. Rows whose fix is code-level are pinned by tests that
fail on the parent tree; claims that need a rendered window (contrast, target
size, reduced motion, real keyboard traversal, grid layout) stay in the live
queue at the end of this document.

---

## Fixed in this pass

| Fix | Where |
|---|---|
| Pomodoro tick no longer rebuilds Focus day: `refreshPomodoro` prefers a view's `refreshTimer()`; Focus day patches phase, clock, progress and status in place | `src/plugin.js`, `src/focus-day-view.js` |
| Focus day calendar: `role="grid"` with no rows replaced by a labelled group; weekday row hidden from AT; day buttons named with a full localised date | `src/focus-day-view.js` |
| Focus day `Prev`/`Next` accessible names now contain the visible word (2.5.3) | `src/focus-day-view.js` |
| Focus day Adjust inputs are inside their labels (clicking `Focus (min)` now focuses the field) | `src/focus-day-view.js`, `styles.css` |
| Focus day task rows: checkbox and text share one hit target; long task text wraps | `src/focus-day-view.js`, `styles.css` |
| Focus day task **Delete** goes through the shared `deleteWithUndo`: the row goes at once and the eight-second notice's Undo restores the scratch list, snapshotting the view's own tasks instead of settings | `src/focus-day-view.js`, `tests/focus-day.test.js` |
| Focus day month label and weekday strip come from `Intl.DateTimeFormat`, so a non-English Obsidian shows its own names; the English lists are only the no-`Intl` fallback | `src/focus-day.js`, `src/focus-day-view.js`, `tests/focus-day.test.js` |
| Focus day has one pane-level `h1` (`Focus day`, visually hidden) above the three card `h2`s | `src/focus-day-view.js`, `tests/focus-day.test.js` |
| Focus day hint copy uses typographic quotes (“tomorrow”, “Tuesday”, “at 3pm”, “in 2 hours”) | `src/focus-day-view.js`, `tests/focus-day.test.js` |
| Focus day keeps keyboard focus through its own re-renders: month Prev/Next, Start/Pause, Reset, Skip phase, Adjust and Save/Cancel, a task checkbox, task add and Delete land on the rebuilt control | `src/focus-day-view.js`, `tests/focus-day.test.js` |
| Focus day completed rows no longer drop below AA via 60% opacity | `styles.css` |
| Focus day placeholder `"Add a task..."` → `"Add a task…"`; inputs gained `name` + `autocomplete="off"` | `src/focus-day-view.js` |
| `--qt-text-faint` now follows the readable muted mix inside `.qt-root` (cross-cutting; clears the faint-ink contrast class on Cards, Review calendar/sidebar and others) | `styles.css` |
| Focus day narrow pane: cards bleed to a 9px margin so a 320px sidebar keeps 33x32 day cells (were 22-25px wide) | `styles.css` |
| Focus day today square: `--qt-accent-ink` per theme, 5.25:1 light / 5.28:1 dark (were 3.43:1 / 4.26:1) | `styles.css` |
| Focus day due chip wraps instead of pushing the 320px pane 12px sideways | `styles.css` |
| Focus day month grid: fixed 44px rows and a 476px cap, so wide panes no longer draw 118px-tall cells | `styles.css` |
| Focus day harness job and live Obsidian screenshots recorded, in light and dark at 1280 and 320 | `tools/ui-audit/jobs-focus-day.json`, `docs/ui-audit/live/` |
| Regression test: a tick patches the clock and the typed task survives | `tests/focus-day.test.js` |
| Two date-dependent fixtures moved relative to today (retention's 8-week window, the exported month) so the suite stops failing as the calendar advances | `tests/flashcard-generate.test.js`, `tests/term-calendar.test.js`, `src/plugin.js` |

| Task list: a repaint restores `scrollTop`; the count reads as a sentence (visually hidden); row tag chips and filter chips carry `aria-pressed`; an empty add says why; Escape no longer saves through the blur; due pills use `Intl`; the live preview only rewrites on a real change; the add row has `name`/`autocomplete` | `src/task-list-view.js`, `tests/task-list.test.js` |
| Study tools: message and bulk-issue lines are live regions; labels are tied to their fields with `for`/`id`; the tabs are a real tablist (arrow/Home/End, `aria-selected`, `aria-controls`, panel); every repaint keeps focus; number fields carry `inputmode`/`min`/`max`/`step`/`name`; goal and lecture dates use `Intl`; goal buttons name their goal; one visually hidden `h1` and stat figures use tabular numerals | `src/study-tools-view.js`, `styles.css`, `tests/study-tools.test.js` |
| Recent files: the pin filter is a pressed toggle that keeps focus; the search box has `name`/`autocomplete`; relative times use `Intl.RelativeTimeFormat`; rows separate file from folder and are named “Open <file> in <folder>” | `src/recent-files-view.js`, `src/recent-files.js`, `tests/recent-files.test.js` |
| Study workspace: all six search/filter fields call `render("focus:…")` and `claimFocus`, so the rebuilt field keeps focus and the text being typed; the pane gained its one visually hidden `h1` | `src/study-workspace-view.js`, `tests/study-workspace-tabs.test.js` |
| Pomodoro: the 1 s tick patches phase, clock, progress, fill, status, live region and primary label in place instead of re-rendering; every action keeps focus; phase changes are announced once in a `role="status"` line; the clock is a `timer`; Adjust labels are associated and its Save refuses out-of-range minutes instead of clamping | `src/pomodoro-view.js`, `tests/pomodoro-view.test.js` |
| Review sidebar: `refreshTimer()` patches the Pomodoro strip's label, clock and start button and draws nothing on tabs without the strip; tabs, calendar days, calendar navigation, the row expander and the toolbar controls keep focus; the extra-time inputs carry `name`/`inputmode`/`autocomplete` | `src/review-sidebar.js`, `tests/review-sidebar.test.js` |
| Practice: answer choices repaint `aria-pressed` with the selected class, so a second choice releases the first | `src/practice-view.js`, `tests/practice-interaction.test.js` |
| Practice: Submit focuses the verdict (`tabindex="-1"`) and the result banner is `role="status"` + `aria-live="polite"`, on desktop and phone | `src/practice-view.js`, `tests/practice-interaction.test.js` |
| Timed test: chosen answers, true/false and confidence chips expose `aria-pressed` that follows every click and survives navigation | `src/exam-view.js`, `tests/exam-block.test.js` |
| Study workspace: every repaint restores the focused control (focusin fingerprint) and the pane's `scrollTop`, covering all 183 bare `render()` sites without per-site keys | `src/study-workspace-view.js`, `tests/study-workspace-tabs.test.js` |
| Practice: Submit's confidence gate is named through `aria-describedby` and clears when a chip is chosen; the confidence host is a group and its chips carry `aria-pressed` | `src/practice-view.js`, `tests/practice-interaction.test.js` |
| Practice: the cross-out control is one in-place toggle (pressed state, label flips, no repaint) instead of a mark plus an Undo pill | `src/practice-view.js`, `tests/practice-interaction.test.js`, `tests/practice-chrome.test.js` |
| Practice: the question menu is a modal dialog — `aria-modal`, named by its title, focus on the current question, Tab contained, Escape returns focus to the pill | `src/practice-view.js`, `tests/practice-interaction.test.js` |
| Practice: both phone strips are real tablists with ids, `aria-controls`, `aria-selected`, roving tabindex, named panels and Arrow/Home/End | `src/practice-view.js`, `tests/mobile-practice.test.js` |
| Today: repaints via `render(focusKey)`/`paint()` with a focusin fingerprint, so every re-render keeps focus and `scrollTop`; `claimFocus` is available for explicit keys | `src/today-view.js`, `tests/today.test.js` |
| Review calendar: choosing a day keeps focus on the same cell and keeps the scroll offset; the fingerprint helpers now live in `view-helpers` and are shared by Study workspace, Today and Review calendar | `src/review-calendar-view.js`, `src/view-helpers.js`, `src/study-workspace-view.js`, `tests/review-calendar.test.js` |
| Study agent: a stream delta rewrites only the live bubble, finished turns keep their nodes, and the transcript follows the reply only when the reader was already at the bottom | `src/chat-panel.js`, `tests/chat-panel-copilot.test.js` |
| Study agent: the transcript is a labelled `role="log"` live region | `src/chat-panel.js`, `tests/chat-panel-copilot.test.js` |
| Hubs: switching tabs paints only a first mount, so a mounted child keeps its state and typed text; tabs gained ids, `aria-controls`, `aria-labelledby` panels, a roving tab stop and Home/End | `src/hub-view.js`, `tests/hub-views.test.js` |
| Flashcards: reveal repaints through `render(focusKey)` and moves focus to the answer, which is a labelled `role="status"` live region with `tabindex="-1"` | `src/cards-view.js`, `tests/card-reveal.test.js` |
| Flashcards: the review keydown yields to any focused control, so Space on a button no longer flips and rates the card | `src/cards-view.js`, `tests/card-reveal.test.js` |
| Flashcards: `onClose()` marks the pane closed, so a slow triage read that finishes afterwards no longer repaints it | `src/cards-view.js`, `tests/cards.test.js` |
| Flashcards: the deck/course/quality chips report `aria-pressed`, the triage Fix button leads with its visible word, the typed answer has one visible label, the dictate button is named by its current text, the Cram buttons describe their hints, and row titles carry their full text | `src/cards-view.js`, `tests/cards-a11y.test.js` |
| Review sidebar: List/Calendar is a tablist with a labelled panel, Sort/Show/Extra time labels name their controls, the stat explanations are read out, and Remove from review carries an Undo that restores the note | `src/review-sidebar.js`, `src/plugin.js`, `tests/review-sidebar-a11y.test.js` |
| Review calendar: every strip marks the selected day with `aria-pressed`, and the selected day is announced through one status node that is moved into each repaint instead of being rebuilt | `src/review-calendar-view.js`, `tests/review-calendar-a11y.test.js` |
| Study agent: the vault search announces its state in a labelled busy region without overwriting typed text, conversations are a tablist, the archived chip reports its press, the composer's send hint is described, and the library fields refuse autofill | `src/agent-view.js`, `src/chat-panel.js`, `tests/study-agent-a11y.test.js` |
| ~~Web browser: the private-tab notice is a `role="note"` landmark like the stage hints, so it is no longer an unlabelled div~~ | removed with the surface in 1.308.2 |
| Today: the tick patches the date and counts, a day rollover redraws only the panel grid, and a class/exam appearing redraws only the “Next up” panel — the frame's nodes survive | `src/today-view.js`, `tests/today.test.js` |
| Calendar: repaints through `render(focusKey)` with the shared focus fingerprint, so mode buttons, layer chips, navigation, break, sync and settings keep focus and `scrollTop` | `src/calendar-view.js`, `tests/calendar.test.js` |
| Local events: repaints through `render(focusKey)` with the shared focus fingerprint, so the category filter, month day cells, month navigation, Today and the phone Prev/Next day steps keep focus and `scrollTop` | `src/local-events-view.js`, `tests/local-events.test.js` |
| Timed test: repaints through `render(focusKey)` with the fingerprint, so the question navigator, Previous/Next, review filter chips and the row expander keep focus; the next module claims `"advance"` and the expanding row claims `detail:<n>` because its label flips | `src/exam-view.js`, `tests/exam-block.test.js` |
| Insights: repaints through `render(focusKey)` with the fingerprint, so a tab switch and the metadata-change redraw put the keyboard back on the tab | `src/insights-view.js`, `tests/views.test.js` |
| Insights: the five sections are a tablist with `aria-selected`, `aria-controls`, a roving tab stop and Arrow/Home/End, and the content is one labelled panel | `src/insights-view.js`, `tests/insights-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Insights: the field, weak-spot and 4/8/12-week chips are pressed toggles in named groups | `src/insights-view.js`, `tests/insights-a11y.test.js` |
| Insights: every meter is a named `progressbar`, and the mastery bar is one `role="img"` over an `aria-hidden` segment strip with the legend as its readable copy | `src/insights-view.js`, `tests/insights-a11y.test.js` |
| Insights: error-log groups are a labelled `group` with an `h4` and a real list, and "Show all" is an `aria-expanded` disclosure that collapses again | `src/insights-view.js`, `styles.css`, `tests/insights-a11y.test.js` |
| Study dashboard embed: the title is an `h2` over `h3` sections | `src/analytics-embed.js`, `styles.css`, `tests/analytics-embed-a11y.test.js` |
| Study dashboard embed: heatmap and retention days are written with `Intl`, future days are not read as zero, and legend swatches are decoration | `src/analytics-embed.js`, `tests/analytics-embed-a11y.test.js` |
| Study dashboard embed: each Practice button names its row, the mastery trend and bar read as sentences, and the skips hint has no markdown | `src/analytics-embed.js`, `tests/analytics-embed-a11y.test.js` |
| Meters: one shared `paintMeter()` in `src/meter.js` gives every bar a progressbar role, its values and a name from its row | `src/meter.js`, `src/analytics-embed.js`, `src/insights-view.js`, `tests/analytics-embed-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Study statistics: the KPI row is Title Case, a future heatmap day is not a control and says it is a future day, and the selected day is named in words | `src/study-stats-view.js`, `src/util.js`, `tests/study-stats-a11y.test.js` |
| Days: one `shortDay()` in `src/util.js` writes “Oct 27” for the embed and the statistics heatmap, with the ISO key only as the fallback | `src/util.js`, `src/analytics-embed.js`, `src/study-stats-view.js`, `tests/study-stats-a11y.test.js` |
| Assignments: every task action names its assignment, the counts read as one sentence, and a filter change announces its count from one status node | `src/assignments-view.js`, `tests/assignments-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Timed test: an h2 page title, named and stateful question buttons, one section status node, a silent clock, grouped setup fields and a disabled Remove that says why | `src/exam-view.js`, `tests/exam-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Import window: the import panel is a named, focusable region and reopening puts the keyboard back into the import | `src/import-window.js`, `tests/import-window-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Import dialog: both bars are named progress readings with values, failures are announced, the review count is a status line, truncated titles keep their text, and the queue and overnight buttons explain themselves on screen | `src/import-modal.js`, `tests/import-dialog-a11y.test.js`, `tests/ui-view-accessibility.test.js` |
| Reference: the frame (header, section picker, tab strip, body) mounts once and later repaints redraw only the strip and the body through `render(focusKey)` with the fingerprint, so a section switch keeps focus on the pressed tab and `scrollTop` without a teardown | `src/reference-view.js`, `tests/reference.test.js` |
| ~~Web browser: the chrome paints once and is patched in place, so selecting, closing or opening a tab keeps the toolbar and stage alive and hands the keyboard to the pressed tab, the surviving tab or the new tab (`claimFocus("tab:<id>")`)~~ | removed with the surface in 1.308.2 |
| Advanced Tables dock: `draw(focusKey)`/`paint()` with the fingerprint, so the action that was pressed keeps focus and the host's `scrollTop` across the redraw | `src/table-controls-view.js`, `tests/table-commands.test.js` |
| Calendar month grid: the weekday names are the grid's `columnheader` row and each week a `role="row"`, both `display: contents` so the 7-column layout does not move; only the selected day is a tab stop and the existing arrows move it (`focusClaimed` keeps an explicit key ahead of the fingerprint) | `src/calendar-view.js`, `styles.css`, `tests/calendar.test.js` |
| Review calendar: the month grid, the next-7-days strip and the phone week are each one tab stop on their selected day and arrow-navigable; `month:`/`week:`/`agenda:` keys claim the rebuilt cell | `src/review-calendar-view.js`, `tests/review-calendar.test.js` |
| Local events: the month grid is one tab stop on the selected day and the arrows step a day or a week with focus on the cell moved to | `src/local-events-view.js`, `tests/local-events.test.js` |
| Study statistics heatmap: focusable `gridcell`s take the shared `:focus-visible` ring instead of being skipped by it | `styles.css`, `tests/ui-tokens.test.js` |
| Assignments: the Open/All/Graded filter is a named group of pressed toggles, and the pressed state follows the filter | `src/assignments-view.js`, `tests/assignments.test.js` |
| Local events: the category filter is a named group of pressed toggles | `src/local-events-view.js`, `tests/local-events.test.js` |
| ~~Web browser: the bookmark star reports `aria-pressed` and its name flips to “Remove this bookmark” once saved~~ | removed with the surface in 1.308.2 |
| Review calendar: every day cell (month, week strip and phone agenda) names its due count, and a zero day reads 0 instead of “·” | `src/review-calendar-view.js`, `tests/review-calendar.test.js` |
| Study statistics: every meter is a `progressbar` with its own values and name | `src/study-stats-view.js`, `tests/study-stats.test.js` |
| Advanced Tables dock: an `h3` title, a `role="status"` line, one named `group` per control row, plain labels as the buttons' names and spelled-out names for the arrow/symbol buttons | `src/table-controls-view.js`, `tests/table-commands.test.js` |
| Calendar: the colour-only class dots are `aria-hidden`, with the cell's own label carrying the class and extra counts | `src/calendar-view.js`, `tests/calendar.test.js` |
| Calendar: the empty state's cap is `aria-hidden` on both the in-page and shared empty blocks | `src/calendar-view.js`, `tests/calendar.test.js` |
| Review calendar: the week step buttons read “Previous day”/“Next day” visibly, the selected day is headed by its readable label, and today carries `aria-current="date"` in all three grids | `src/review-calendar-view.js`, `tests/review-calendar.test.js` |
| Local events: the phone day steps read “Previous day”/“Next day” and the selected day is headed by its readable label | `src/local-events-view.js`, `tests/local-events.test.js` |
| ~~Web browser: the address field asks for a URL keyboard, disables autofill and is not spell-checked~~ | removed with the surface in 1.308.2 |
| Today: heading before the date in DOM order, the count line is a live region, the mastery filter is named by a real label, a grade run reports inline as well as in a Notice, and the course field is not autofilled | `src/today-view.js`, `styles.css`, `tests/today.test.js` |
| Practice: filter chips report `aria-pressed`, the folder/mode labels are tied to their controls, the module-over screen is a polite status, all seven free-text fields are named and not autofilled, and both timers are labelled `role="timer"` | `src/practice-view.js`, `tests/practice-interaction.test.js` |
| Study workspace: generated fields have real labels, the section strip is a tablist with `aria-selected` and a named tabpanel, the five bare deletes are named and go through the shared undo, and the time grid names its planned minutes | `src/study-workspace-view.js`, `tests/study-workspace-tabs.test.js` |
| Reference: element, formula and constant searches announce their counts, the structure preview is an image with a live error, subject/unit chips report `aria-pressed`, and the converter amount has a visible label and a real arrow | `src/reference-view.js`, `tests/reference.test.js` |
| Reference: the keypad spells its keys out, the periodic detail says “Select”, and the calculator/matrix/graph fields carry names and no autofill | `src/reference-view.js`, `tests/reference.test.js` |

The backlog below carries a state on every row.

---

## Focus day — `src/focus-day-view.js`

Fixed: P0 timer rebuild, grid semantics, 2.5.3 names, label association,
checkbox hit target, completed-row contrast, ellipsis, form attributes, and the
task **Delete** undo. The live Obsidian pass added the narrow-pane card margin
(33x32 day cells), the per-theme `--qt-accent-ink` fill for today, the wrapping
due chip and the fixed month-grid rows; measurements are in the live-pass
section.

Nothing from this pass is still open. The last four P2s — hardcoded English
month and weekday names, no `h1`, straight quotes in the hint, and focus lost
on a user-triggered re-render — are fixed as the table above records, and each
is pinned in `tests/focus-day.test.js`.

## Status of every open finding

The backlog below is the inventory the nine audit agents produced, with one
change: each finding now carries its state, so no row is a bare open item.

- **Fixed** — the code changed in this pass and a test in `tests/` fails on the
  old code and passes on the new one. The three panes finished end to end are
  the task list, Study tools and Recent files.
- **Blocked** — not changed. Every row names the reason that applies:
  - `interaction-model` — the fix replaces the pane's update or selection model
    (a grid with roving focus, an announced streaming transcript, a keyboard
    path where only a pointer exists, a view that paints instead of rebuilding).
    That is a scoped piece of work with its own tests, and converting half of a
    pane would leave the other half still dropping focus.
  - `live-render` — the finding is about rendered pixels, contrast or a real
    click/key target. A fix has to be seen in a running Obsidian window; this
    pass had none, so the row is recorded rather than guessed at.
  - `product-decision` — the fix changes what a control does (a confirm before a
    destructive action, an undo for a session-ending action), which is the
    owner's call.
  - `pane-pass` — a one-line semantic fix in a pane this pass did not open
    (label `for`, `aria-pressed`, `…`, `name`/`autocomplete`, an Intl date). It
    is queued with that pane's own pass so its tests are extended once, not
    twice.
  - `hardware` — needs the mobile app or a screen reader, neither available on
    this VM.

## Today — `src/today-view.js`, `src/hub-view.js`

All five code-only rows in this section (status-select label, heading order,
per-minute region, async grade status, course label) are **Fixed** with named
tests in `tests/today.test.js`. Still **Blocked**: “Discard” needs an owner
decision on whether an ended focus session can count again, and the
`overflow-wrap` row needs the 300 px rendered measurement.

- **P1** `today-view.js:51` (+ `:281-285`, `:312-315`, `:323-326`, `:596`) — every state change re-renders through `el.empty()`, dropping focus — **Fixed**: the pane now records the focused control on `focusin` (tag plus `aria-label`/`name`/text) and repaints through `render(focusKey)`/`paint()`, which hands focus back to the rebuilt control and restores the scroll offset. That covers the mastery select, day chips, attendance buttons, resources and async grading without naming each site; a caller that knows its control can also pass an explicit `focusKey` through `claimFocus()`. Pinned by `tests/today.test.js` (“today: a repaint hands focus and the scroll offset back”).
- **P1** `hub-view.js:178` — `showHubTab()` renders an already-mounted child, discarding typed text — **Fixed**: a tab switch now only paints a child the first time it is mounted (`onOpen` plus that first render); revisiting a tab toggles `is-active`/`aria-selected`/the tab stop and leaves the mounted view — and anything typed into it — untouched. Pinned by `tests/hub-views.test.js` (“hubs: revisiting a tab does not repaint the mounted child”), which fails on the old unconditional `view.render()`.
- **P2** `today-view.js:308-310` — visible label is a `span`, select repeats it — **Fixed**: the visible words are a real `<label for>` tied to the select's own generated id, the select is named by that label through `aria-labelledby`, and the duplicate `aria-label` is gone, so the accessible name is the visible text. Pinned by “today: the mastery filter is named by its visible label”.
- **P2** `today-view.js:658` — "Discard" ends a running focus session with no confirm/undo — **Blocked** `product-decision`: an undo has to restore the session's start time and logged minutes, and the owner has to say whether an ended session can count again.
- **P2** `styles.css:4968`, `:4974` — `.qt-today-title` / `.qt-today-meta` have no `overflow-wrap` *(needs measurement)* — **Blocked** `live-render`.
- **P2** `today-view.js:76-77` — date precedes the `h2` in DOM order — **Fixed**: the `h2` is built first and the date after it, with the date kept visually on top by `order: -1` on `.qt-today-date` in both header rules. Pinned by “today: the heading leads its header and the count announces changes”.
- **P2** `today-view.js:78` — 60 s count rewrite has no live region — **Fixed**: the count line is `role="status"` with `aria-live="polite"`, and the 60 s tick patches that same node (`setText`), so the update is announced once a minute rather than per second. Pinned by “today: the heading leads its header and the count announces changes”.
- **P2** `today-view.js:180`, `:181`, `:226` — three tick branches call `render()` — **Fixed** for the time-driven branches: a day rollover now patches the header date and the due/new counts and redraws only the panel grid (`refreshDay()`), and a class or exam appearing or vanishing between ticks redraws only the “Next up” panel in place (`repaintNext()`), so the hero, header and every other panel keep their nodes. The module-off branch still rebuilds, because that is a settings toggle that changes the pane's whole shape rather than a time change. Pinned by `tests/today.test.js` (“today: a day rollover patches the date and the grid without rebuilding the frame” and “today: a class appearing on the tick redraws only the Next up card”).
- **P2** `today-view.js:589-596` — async "Grade pending" outcome only via `Notice` — **Fixed**: the pending-grades card keeps a `role="status"` line; `gradePending()` repaints, then writes its outcome into that line (the message also survives the next repaint), and the Notice stays as the visual toast. Pinned by “today: a grade run reports its outcome inline, not only in a notice”.
- **P2** `today-view.js:667` — focus-session course field: placeholder-only label, no `autocomplete="off"` — **Fixed**: the field already carried `aria-label`; it now also carries `name="focus-course"`, `autocomplete="off"` and `spellcheck="false"`, so a course name is not autofilled or spell-checked. Pinned by “today: the focus course field asks for no autofill and keeps its name”.
- **P2** `hub-view.js:80-107` — tablist lacks roving tabindex, `id`/`aria-controls`, `aria-labelledby` panels and Home/End — **Fixed**: each hub tab has an id and `aria-controls`, each panel an id and `aria-labelledby`, only the selected tab is in the tab order (`paintTabStops()` moves it on every switch), and Arrow/Home/End move the selection and the keyboard. Pinned by “hubs: only the selected tab is in the tab order and Home/End reach the ends”.

## Practice — `src/practice-view.js`

This pass settled the section's four code-only rows (filter chips and labels,
the module-over announcement, field names/ellipsis, timer semantics). What is
still **Blocked** is only the owner/measurement set: Practice's 21 chips with
the duplicate `<select>`, the 22 px pause target and the eliminated-choice fade.

Re-read at 1.308.12 against `src/practice-view.js`, row by row: every **Fixed**
row above still holds — the two `role="timer"` countdowns at `:1293`/`:2092`,
the `aria-pressed` filter chips and their `for` labels, the seven named
free-text fields with `autocomplete="off"`, both phone tab strips as
`role="tablist"` with `role="tabpanel"` panels, and the status nodes at
`:2147`/`:3187`. Nothing code-only is left open here; **no row was converted
this pass and nothing was pinned**, because nothing was open. The
“Code-only queue” entry that listed these rows as outstanding was the stale
item, and it is corrected below.

- **P0** `:1633`, `:1625-1628`, `:1665-1672` — `aria-pressed` set once and never updated; the true/false branch never sets it — **Fixed**: the click path now repaints class *and* `aria-pressed` for every choice from `this.sel`/`picked`, so a second answer releases the first in single and multi modes. Pinned by `tests/practice-interaction.test.js` (“practice: the pressed state follows the answer instead of the first choice”), which fails on the old build-time-only attribute.
- **P0** `:581-641` — Submit replaces the view; focus drops and the verdict is not announced — **Fixed**: `submit()` sets `verdictFocus` before the repaint; the result banner is `role="status"` with `aria-live="polite"`, and its title is `tabindex="-1"` and receives focus, on both the desktop split and the phone result bar. Pinned by “practice: Submit hands focus to the verdict and marks it as a status”, which fails on the old build (no tabindex, no role, focus stays on the gone button).
- **P1** `:1573`, `:1730-1746` — Submit gated on confidence, gate unnamed, buttons unpressed — **Fixed**: the gate is a `span` with an id and Submit carries `aria-describedby`, so the reason Submit is disabled is announced with the button; while the gate is closed it reads “Choose how sure you are to enable Submit.” and clears once a chip is chosen. The confidence host is a labelled `group` and each chip reports `aria-pressed` on build and on every click. Pinned by `tests/practice-interaction.test.js` (“practice: the confidence gate is named and the chips report their press”), which fails on the old unnamed gate and attribute-less chips.
- **P1** `:818-828`, `:790` — filter chips class-only; labels have no `for` — **Fixed**: every filter chip reports `aria-pressed` on build, the folder field's visible label points at the search box with `for`, and the mode label points at its select (the duplicate `aria-label` is gone). Pinned by “practice: the filter chips report their press and the folder field is a named search box”.
- **P1** `:1874-1912` — question menu is `role="dialog"` without `aria-modal`, focus move or trap — **Fixed**: the panel is `aria-modal="true"` and named by its own title, focus moves to the cell for the question the reader is on, Tab/Shift+Tab cycle inside the panel (close button, cells, “Go to Review Page”), and Escape closes it and returns focus to the pill. Pinned by “practice: the question menu is a modal dialog that takes and returns focus” and “practice: Tab stays inside the open question menu”.
- **P1** `:1985-2000` — "This Module Is Over" auto-advances in 2.2 s, unannounced — **Fixed**: the announcement stays (`role="status"`, `aria-live="polite"`), and the 2.2 s timer is gone. The owner chose **wait for a press**: the screen stays until Continue is pressed, Continue is the control that receives focus when the screen appears, and there is no elapsed-time path to the next module. Pinned by “practice: the module-over screen waits for Continue” (no advance at 0.5 s, 2.2 s or 10 s; one advance per press; focus on Continue) and “practice: the module-over screen announces itself as a status”.
- **P1** `:1223-1237` + `styles.css:15415` — pause/resume icon 22×22 and its click re-renders — **Blocked** `live-render` for the target size; the re-render belongs to the interaction-model row above.
- **P1** `:1640-1662` — crossing out a choice re-renders and `aria-pressed` never becomes true — **Fixed**: the cross-out control is one in-place toggle — `aria-pressed`, a label that flips between “Cross out choice L” and “Bring back choice L”, and `is-eliminated` on the row and choice — so pressing it changes nothing but that row and no longer redraws the question (the old Undo pill is gone). Pinned by “practice: crossing a choice out toggles the same control without a rebuild”, which fails on the old re-render and its `aria-pressed`-less marks.
- **P2** `styles.css:15605-15612` — eliminated choice fades below AA — **Blocked** `live-render`.
- **P2** `:1318-1360`, `:3282-3300` — `role="tablist"` without roving tabindex, arrows, `aria-controls` or `tabpanel` — **Fixed** on both phone strips (question and result): the tabs carry ids, `aria-controls` and `aria-selected` with one tab in the tab order, the panels are `role="tabpanel"` named by their tab, and Arrow/Home/End move and select. Pinned by `tests/mobile-practice.test.js` (“mobile practice: the passage and question tabs are a real tablist”).
- **P2** `:812`, `:2556-2557`, `:2634`, `:3147` — `"..."` instead of `…`; inputs lack `name`/`autocomplete` — **Fixed**: all seven free-text fields in the view (answer, calculator, highlight note in both places, notes, folder search) carry a `name`, `autocomplete="off"` and, where a placeholder trails off, a real `…`. Pinned by “practice: every free-text field carries a name and does not invite autofill” and the folder-search assertions in the chips test.
- **P2** `:1218`, `:1933` + `styles.css:15410` — countdown lacks `role="timer"`, a label and tabular figures — **Fixed**: both timer spans (desktop header and phone bar) are `role="timer"` with the label “Time on this question”; `.qt-timer` already carried `font-variant-numeric: tabular-nums`, so the digits do not shift. Pinned by “practice: the question timer is a labelled timer”.

## Study workspace — `src/study-workspace-view.js`

This pass settled every code-only row here: the generated field labels, the
section strip as a tablist, the five unlabelled deletes and the time-grid
duration. Still **Blocked**: the 21 tabs plus duplicate `<select>` (owner picks
one control) and the drag-only date move (owner decides whether Edit gains a
date field).

- **P0** `:279` (+ `:1280`, `:1583`, `:1792`, `:1654`, `:1721`, `:1166`) — typing in a search/filter calls `render()`, so focus and the caret were destroyed and the second character went nowhere — **Fixed**: every one of the six filters (vault checklist, annotation index, dictionary, subjects, glossary lookup, WordNet lookup) now calls `render("focus:…")` and `claimFocus(key, input)` puts the keyboard back on the rebuilt field, whose value comes from the same instance state, so typing continues. Pinned by `tests/study-workspace-tabs.test.js` (“study workspace: a filter keeps focus and the typed text across its repaint”), which fails when the claim path is removed. The list is still rebuilt per keystroke; only the focus path was the P0.
- **P1** `:341`, `:351`, `:361`, `:293` — visible labels never associated with their controls — **Fixed**: every generated field (`renderField`/`renderTextarea`/`renderSelect`) gets an id and a `<label for>` pointing at it, and the Section picker's visible word is now a real label for the select. Pinned by “study workspace: every generated field is tied to its visible label”.
- **P1** `:297-303` — 21 `aria-pressed` buttons plus a duplicate `<select>` for one exclusive choice — **Blocked** `interaction-model`.
- **P1** `:279` + ~60 render sites — focus destroyed on reveal, grade, add, delete, select — **Fixed**: instead of keying each of the 183 bare `render()` calls by hand, the pane now records the focused control on `focusin` as a tag+name/text fingerprint and, after every repaint that did not claim an explicit key, hands focus back to the control with the same fingerprint; the wrap's `scrollTop` is saved before `empty()` and restored after. So reveal, grade, add, delete, section select and the rest keep the reader in place. Pinned by two tests in `tests/study-workspace-tabs.test.js` — “any repaint hands focus back to the same control” and “a repaint keeps the pane's scroll offset” — both of which fail against the parent tree. The fingerprint is name/text based, so two identical controls (two rows both called “Delete”) resolve to the first match; no such pair exists in the sections that repaint today.
- **P1** `:2121`, `:2141-2151` — day-timeline canvas is pointer-only; `aria-label` sits on a roleless div — **Fixed** in 1.309.0 without a parallel list: the canvas itself is a named, focusable `role="group"` (`tabIndex` 0, `focus()` accepted), each painted block is a focusable `role="button"` named “<title>, <start> to <end>. Arrow keys move it…”, Arrow Up/Down moves 15 minutes, Shift+Arrow resizes, and Enter/Space opens the editor. Writes go through the same `updateTimeBlock` call a drag makes, so Undo is unchanged, and a persistent `role="status"` line announces each result. Live: ArrowDown moved Cell biology revision 09:00 → 09:15 and announced “now 09:15 to 10:45”. Pinned by `tests/timeline-keyboard.test.js`.
- **P1** `:2402-2445` — moving a block/task between days is drag-only; Edit has no date field (2.5.7) — **Blocked** `product-decision`: an Edit date field changes how moved blocks are represented and undone.
- **P1** `:2408-2440` — "right-click to cancel" / 550 ms long-press has no keyboard path — **Fixed**: the task status button is focusable and named “Status of <task>: <state>. Click to advance; right-click or Shift+F10 to cancel.”, and the ContextMenu key (or Shift+F10) on it runs the same cancel as the hold. Live: ContextMenu on “Read the membrane notes” changed the task open → cancelled without a pointer. Pinned by `tests/timeline-keyboard.test.js`.
- **P1** `:2716`, `:2773`, `:2996`, `:3118`, `:3161`, `:3626` — six deletes bypass `deleteWithUndo` — **Fixed**: the five undecorated deletes (time-block routine, time-block project, citation, reading book, audio bookmark) now go through `deleteWithUndo` with the row's own name, matching the deletes that already did. Pinned by “study workspace: the undecorated deletes now carry names and undo”.
- **P2** `:301`/`:782`/`:2060` — section tabs misuse `aria-pressed`; selected tab never scrolled into view — **Fixed** for the section strip: it is a `role="tablist"`, every button is a `role="tab"` with `aria-selected` and `aria-controls`, only the selected tab is the tab stop, the body is a `tabpanel` named by that tab, and the selected tab is scrolled into view. The flow filter and time-block view toggles keep `aria-pressed` because they are genuine pressed toggles, not tabs. Pinned by “study workspace: the section strip is a tablist and the current tab is selected”.
- **P2** `:2141` — resize handle is a roleless, unfocusable div with an `aria-label` — **Fixed**: the grip is `role="separator"` with `tabIndex` 0 and the name “Resize <title>”, takes focus (it grows to 14 px under the focus ring), and Arrow Up/Down moves the block's end by 15 minutes through the same update path. Live: end 10:45 → 11:00. Pinned by `tests/timeline-keyboard.test.js`.
- **P2** `:2580` — grid cells' `aria-label` omits the visible duration (2.5.3) — **Fixed**: the time-grid cell now reads “<project> on <date>, <duration> planned” (or “, nothing planned”), so the visible duration is in its name. Pinned by the scan in “study workspace: the undecorated deletes now carry names and undo”.
- **P2** `:2716`, `:2773`, `:3118` — bare "Delete" with no row name — **Fixed**: all five bare buttons carry “Delete <routine|project|citation|book|bookmark> <name>”, and no `Delete` button is left without a name. Pinned by the same scan.

## Study tools — `src/study-tools-view.js`

Every finding in this section is **Fixed** this pass, pinned in
`tests/study-tools.test.js`.

| Finding | Fix |
|---|---|
| **P1** `:101` message line silent | `role="status"` + `aria-live="polite"`; the bulk-issue list is a second status region |
| **P1** `:191-192` labels unassociated; inputs named by a different `aria-label` | each label carries `for` to its input's generated `id`, and the duplicate `aria-label` is gone |
| **P1** `:94-99` tabs are `aria-pressed` buttons in a plain div | real `role="tablist"` / `role="tab"` with `aria-selected`, roving `tabindex`, `aria-controls` and a `role="tabpanel"`; Arrow/Home/End move between tabs |
| **P1** every add/delete render drops focus | `render(focusKey)` + `claimFocus()` on every action that repaints: tabs, Add goal, exam goal, +15m/+30m/Done/Reopen, Add lecture, bulk add, Create note, and the two delete paths |
| **P1** `:313-325` bulk issues not live and silently truncate at 8 | status region, and a counted "And N more lines that were not added." line |
| **P2** `:189-196` number inputs lack `inputmode`/`min`/`max`/`step`/`name`/`autocomplete` | the number field now carries `inputmode="numeric"`, `min="1"`, `max="600"`, `step="1"`, a name and `autocomplete="off"`; goal targets are clamped by `createStudyGoal` |
| **P2** `:110` off state goes `h2`-less straight to `h3` | one visually hidden `h1` per pane, and the off card is an `h2` |
| **P2** `:240` stat counts lack `tabular-nums` | `.qt-study-stat-value` sets `font-variant-numeric: tabular-nums` in both stylesheet blocks |
| **P2** `:315`, `:326`, `:357` raw ISO dates | goal and lecture dates use `Intl.DateTimeFormat` (medium date) with the ISO key as fallback |
| **P2** `:250-260` "+15m"/"Done" carry no goal name | each carries `Add 15 minutes to <goal>`, `Mark <goal> done`, `Reopen <goal>` |

## Reference — `src/reference-view.js`

The section now has no described-but-open rows. **Fixed** across the last two
passes: the element, formula and constant search counts, the SMILES image role
and live error, subject/unit chip press, the converter label and its real arrow,
the “Select an element” wording, the spelled-out keypad names and the
calculator/matrix/graph field names. **Blocked**, each on a decision: the tab
strip plus duplicate `<select>` and the periodic-table `grid` (which control
model wins), the geometry canvas (`role="application"` needs a keyboard model),
and the `Intl.NumberFormat` half of the converter row (`locale-seam`: identical
output under `en-US`).

- **P1** `:344-355` — 14 tabs selected by `mod-cta` only; no `aria-pressed`/`aria-selected`; duplicate `<select>` — **Blocked** `interaction-model`: the section `<select>` and the tab strip write the same state through two paths, so one has to go or become a real tablist with one roving tab stop; that is a control-model decision, not a repaint. The focus and teardown half of the same lines is fixed below.
- **P1** `:349-353` (+ `:2849`, `:2964`, `:2923`, `:585`, `:1321`) — tab/choice click re-renders the shell, dropping focus — **Fixed**: the pane mounts its frame once (header, section picker, tab strip, body) and later repaints redraw only the tab strip and the body through `render(focusKey)`/`paint()` with the shared focusin fingerprint, so a section switch keeps the keyboard on the pressed tab and restores `scrollTop` without tearing the pane down. Every other `render()` call in the pane (calculator mode, graph, period table, sheets, AP) goes through the same path. Pinned by `tests/reference.test.js` (“reference: switching a section keeps focus on the tab and keeps the frame”), which fails on the parent tree.
- **P1** `:2816-2834` — `role="grid"` → `gridcell` buttons with no rows, overriding the button role — **Blocked** `interaction-model`: the periodic table needs a real grid or plain buttons plus a labelled group; either is a rebuild of that section.
- **P1** `:2836-2852` — element search re-filters with no live region or result count — **Fixed**: the section keeps a `role="status"` line that says “N elements match” (or “No elements match that search.”) on every filter. Pinned by “reference: the periodic search announces how many elements match”.
- **P1** `:735-741` — geometry canvas is `role="application"` with no keydown handler — **Blocked** `interaction-model`.
- **P1** `:2882-2893` — SMILES SVG has no `role="img"`/`<title>`; errors are not live — **Fixed**: the preview is `role="img"` with a name that carries the SMILES string, and the error block is `role="alert"`. Pinned by “reference: the structure preview is an image and its error is an alert”.
- **P1** `:2964-2970` (+ `:395-405`, `:2923`) — unit/calculator/subject chips mark selection with colour only — **Fixed** for the subject and unit-category chips: each reports `aria-pressed`, so the pressed one is announced. Pinned by “reference: the subject and unit chips report their press”.
- **P2** `:2966-2980` — converter amount has no visible label — **Fixed**: a `<label for>` names the amount field, which also carries `name`/`autocomplete`. Pinned by “reference: the converter names its amount and reads with an arrow”.
- **P2** `:3028` — `->` instead of `→`; `String(number)` instead of `Intl.NumberFormat`; no `tabular-nums` — **Fixed** for the arrow: the converter result reads `<value> → <result> <unit>`. The `Intl.NumberFormat` half stays **Blocked** `locale-seam`: `formatReferenceNumber` already trims to six significant digits, and `Intl.NumberFormat` produces the same string under `en-US`, so the change needs one injected locale before a `de-DE` assertion can prove anything. Pinned for the arrow by “reference: the converter names its amount and reads with an arrow”.
- **P2** `:2914-2924`, `:3039-3043` — formula/constant search filters silently — **Fixed**: both sections keep a `role="status"` line with “N formulas/constants match”, updated on every keystroke. Pinned by “reference: the formula and constant searches announce their counts”.
- **P2** `:443-450` — keypad function keys announced literally ("s i n open paren") — **Fixed** (already satisfied in the source): every key carries a spelled-out `aria-label` such as “Insert sine”, “Insert open parenthesis” and “Insert square root”, so nothing is read token by token. No behaviour changed; pinned by “reference: the graph keypad spells its keys out”.
- **P2** `:2790` — "Tap an element" in a desktop dock — **Fixed**: the detail pane reads “Select an element to see its name, atomic mass and category.” Pinned by “reference: the periodic detail asks you to select, not tap”.
- **P2** — calculator/matrix/graph inputs lack `name` and `autocomplete` — **Fixed**: the calculator expression, matrix cells and scalar, graph bounds and grid step, graph expression rows and table column names all carry a `name` and `autocomplete="off"` (the text ones also `spellcheck="false"`). Pinned by “reference: the calculator, matrix and graph fields are named and not autofilled”.

## Advanced Tables dock — `src/table-controls-view.js`

- **P1** `:100-103` — five group labels are bare spans; 18 buttons read as one flat run — **Fixed**: each control row is a `role="group"` named by its caption (the visible caption is `aria-hidden` so it is not read twice), and the plain labels are the buttons' own names. Pinned by “the dock names its groups, announces its status and uses one heading level”.
- **P1** `:93-96` — every action calls `draw()`, which empties the container; focus lost per press — **Fixed**: `draw(focusKey)`/`paint()` redraw the panel with the shared focusin fingerprint and restore the host's `scrollTop`, so the action that was pressed keeps the keyboard. The editor is a separate element and keeps its own focus while the dock redraws, so the old blocker (“no model for the editor's focus”) did not apply once the panel watched its own focus. Pinned by `tests/table-commands.test.js` (“the docked panel keeps focus on the pressed action after it redraws”), which fails on the parent tree.
- **P1** `styles.css:13536-13539` — buttons ≈22 px tall; dock is outside `.qt-wrap` *(needs measurement)* — **Blocked** `live-render`.
- **P2** `:86-90` — status line is not a live region — **Fixed**: the line is `role="status"` with `aria-live="polite"`, so the table it reports is announced after a redraw. Pinned by the same dock test.
- **P2** `:82` — first heading is `h4` — **Fixed**: the dock's title is an `h3` under the leaf's own heading, with no `h4` left. Pinned by the same dock test.
- **P2** `:107` — `aria-label` duplicates visible text; arrow glyphs announced as arrows — **Fixed**: plain labels are their own name (no duplicate `aria-label`), and the seven glyph labels carry spelled-out names (“Move row down”, “Sort ascending”, “Sum formulas”) instead of being read as arrows. Pinned by the same dock test.
- **P2** `:33-40` — delete row/column sits among insert buttons with no confirmation note — **Blocked** `product-decision`.

## Flashcards — `src/cards-view.js`

The section has no described-but-open rows. **Fixed** across this audit: the
reveal paint path and its announced answer, the keydown that yields to focused
controls, the closed-flag guard on a slow triage read, the deck/course/quality
chips, the triage Fix name, the typed-answer label, the dictate name, the Cram
hints and the row titles. **Blocked**: only the 18×18 bulk checkbox, whose hit
area needs a rendered measurement at 1280 px against the 44 px target before it
can grow without repainting the row.

- **P1** `:1088-1093` — reveal re-renders, destroying the focused button; answer not announced — **Fixed**: the pane paints through `render(focusKey)`/`paint()` and `claimFocus()`, the answer block is `role="status"` + `aria-live="polite"` with `tabindex="-1"`, and `reveal()` repaints with `“focus:answer”` so the answer itself takes the keyboard and is announced. Pinned by `tests/card-reveal.test.js` (“cards: revealing focuses and announces the answer”).
- **P1** `:168-196` — document keydown ignores only inputs, so Space on a focused button flips and rates — **Fixed**: the document handler now yields to `input`, `textarea`, `select`, `button`, `a`, `summary`, `details` and any `contentEditable` target, so Space on a focused control is that control's press and the page-wide flip still works from the body. Pinned by “cards: Space on a focused button is a press, not a flip”.
- **P1** `styles.css:78` — `--qt-text-faint` resolves at `:root` — **Fixed** earlier in this audit: the token is remapped inside `.qt-root`.
- **P1** `:566-578`, `styles.css:18530` — bulk checkbox 18×18, text not a label, ticking re-renders — **Blocked** `live-render` for the target: the box is drawn 18×18 by the stylesheet and the project's target is 44 px, so whether the row can grow the hit area (or needs its label padded instead) is a rendered measurement at 1280 px, not an attribute edit; the re-render belongs to the interaction-model rows.
- **P1** `:531-541`, `:713-724` — deck/course/quality chips are class-only selection — **Fixed**: every deck, course and quality chip reports `aria-pressed`, including the quality filter, so the active filter is announced and not only shaded. Pinned by “flashcards: the deck, course and quality chips report their press”.
- **P1** `:686-690` — `aria-label` "Edit X" with visible text "Fix" (2.5.3) — **Fixed**: the triage button is named “Fix <title>”, so its visible word leads and speech input can say what is on screen. Pinned by “flashcards: the triage Fix button leads with the word it shows”.
- **P1** `:616-633` — `ensureTriage` awaits vault reads then re-renders; `closed` is never set — **Fixed**: the view marks itself closed in `onClose()` and clears it in `onOpen()`, and the triage read already refuses to repaint once closed, so a read that finishes after the pane is gone paints nothing. Pinned by `tests/cards.test.js` (“cards: a triage read that finishes after the view closed does not repaint”), which fails on the old never-set flag.
- **P2** `:1316-1321` — "Your answer" label not associated; textarea has two names — **Fixed**: the label carries `for="qt-cards-typed"`, the box carries that `id`, `name` and `autocomplete="off"`, and the duplicate `aria-label` is gone, so the box has one name that is visible. Pinned by “flashcards: the typed answer's label is tied to its box”.
- **P2** `:1331-1337` — dictate `aria-label` never updates when the text becomes "Stop dictation" — **Fixed**: the stale “Dictate your answer with the microphone” override is gone, so the button is named by its current text as it changes to “Stop dictation”, “Dictate again” and “Try dictation again”; the unavailable state keeps its own accurate name and reason. Pinned by “flashcards: the dictate button is named by its current text”.
- **P2** `:471-475`, `styles.css:5241` — "Cram session"/"Cram" hints not linked; truncated titles have no `title` — **Fixed**: both Cram buttons carry `aria-describedby` pointing at their hint, and every row title carries `title` with the same text it truncates. Pinned by “flashcards: the Cram buttons describe themselves and every row title carries its text”.

## Review sidebar — `src/review-sidebar.js`

The section has no described-but-open rows. **Fixed** across this audit: the
one-second Pomodoro tick, the tab/day/pane focus keys, the List/Calendar
tablist, the three field labels, the stat descriptions, and Remove from review
with its undo. **Blocked**, each on one decision: the row that is a
`role="button"` containing real buttons (which element owns the click), grade
and Postpone (where focus goes after the row they were pressed on disappears),
and the 28 px extra-time inputs (`live-render`: they need a rendered theme to
judge against the 44 px target).

- **P0** `:66-70` + `src/plugin.js:10081-10088`, `:1430` — the 1 s Pomodoro rebuild still applies to this view — **Fixed**: the strip keeps refs to its label, clock and start button, and `refreshTimer()` patches only those three strings. On any tab without the strip the method returns without drawing, so the tick now rebuilds nothing in this pane. Pinned by `tests/review-sidebar.test.js` (“review sidebar: the one-second tick patches the Pomodoro strip instead of rebuilding it”), which fails on the old `render()`-per-tick path.
- **P1** `:275` + `src/view-helpers.js:109-125` — row is `role="button"` and contains real buttons — **Blocked** `interaction-model`.
- **P1** `:97-104` — List/Calendar as `aria-pressed` buttons, no tablist — **Fixed**: the strip is a `role="tablist"` named “Review sidebar view”, each button is a `role="tab"` with `aria-selected` and `aria-controls`, and the list or calendar it switches sits in one `role="tabpanel"` labelled by the chosen tab. The paint path is unchanged — the tabs still pass a `focusKey` and claim it on the rebuilt tab. Pinned by “review sidebar: the List/Calendar switch is a tablist with a labelled panel”; the focus guard was updated from `aria-pressed` to `aria-selected` rather than dropped.
- **P1** `:145`, `:155`, `:166` — three labels not associated; controls named differently — **Fixed**: Sort, Show and Extra time each carry `for`, their control carries the matching `id` (plus a `name` on the two selects), and the controls drop the overriding `aria-label`, so each has one name and it is the visible word. Pinned by “review sidebar: the Sort, Show and Extra time labels name their controls”.
- **P1** `:270-274` — "Remove from review" is immediate, no undo — **Fixed**: the row goes through the shared `deleteWithUndo` with a capture/restore of `note_review_excluded`, so the notice says what happened, carries Undo for eight seconds and puts the note back in review; `removeNoteFromReview` gains a silent option so the removal is reported once. Pinned by “review sidebar: removing a note from review offers Undo and restores it”, which fails on the old immediate path.
- **P1** `:103`, `:120`, `:190`, `:253` — tab/day/expand/grade/postpone rebuild the pane; focus lost — **Fixed** for the List/Calendar tabs, calendar day cells, calendar Prev/Next/Today, the row expander and the sort/filter/extra-time/mode controls, which pass a `focusKey` and claim it on the rebuilt control (`render(focusKey)` + `claimFocus`); pinned by “switching tabs keeps focus on the pressed tab”. **Blocked** `product-decision` for grade and Postpone: they remove the row they were pressed on, so returning focus to “the row” has no target and someone has to choose between the next row, the section heading or the list start.
- **P2** `:126-133` — stat explanations only in `title` — **Fixed**: the two stats that have an explanation now render it in a `.qt-sr-only` line and their label carries `aria-describedby`, so it is read out and not only hovered; the tooltip is kept. Pinned by “review sidebar: the stat explanations are readable, not only in a tooltip”.
- **P2** `styles.css:16886` — other-month cells use the faint ink alias — **Fixed** earlier in this audit: the alias follows the readable mix.
- **P2** `:167`, `:175`, `styles.css:16845` — number inputs lack `inputmode`/`name`; 28 px tall — **Fixed** for the attributes (`name`, `inputmode`, `autocomplete` on both extra-time fields); **Blocked** `live-render` for the 28 px height, which needs a rendered theme to judge against the 44 px target.

## Review calendar — `src/review-calendar-view.js`

The section has no described-but-open rows. **Fixed** across this audit: the one
tab stop with arrow keys, the due count in every cell name, `aria-current` for
today, `aria-pressed` for the selected day, the day-panel announcement through a
status node that survives the paint, the day steps named by their visible words,
the readable selected-day heading and the focus/scroll handling on repaint.
**Blocked**, each on one decision: replacing the `role="button"` cells with real
`<button>`s (44 px minimum and native chrome would repaint 54/68 px cells, so it
needs a rendered check at 1280 and 390 px), the `.45` opacity on other-month
cells (measured against 4.5:1 in a rendered theme at 1280 px), and the hardcoded
weekday/month arrays (`locale-seam`: identical output under `en-US`).

- **P1** `:200-212`, `:175-187`, `:165` — month/workload/mobile cells are divs with `role="button"`; 28–31 tab stops, no arrows — **Fixed** for the keyboard model: each strip (month grid, next-7-days row, phone week) is one tab stop on its selected day, and Arrow keys step a day sideways and a week up/down with focus on the cell moved to (`month:`/`week:`/`agenda:` claim keys, and an explicit key wins over the fingerprint). Pinned by “review calendar: the month grid is one tab stop and the arrows walk it”. **Blocked** `live-render` for replacing the cells with real `<button>`s: `.qt-wrap button`'s 44px minimum and Obsidian's native button chrome would repaint the 54px (68px in `.qt-screen`) cells, so that half needs a rendered check at 1280 and 390 px before it can be claimed.
- **P1** `:197-208` — `aria-label` is the date only, so the due count is never announced; a mobile zero day reads "middle dot" — **Fixed**: every month, week-strip and phone-agenda cell is named `<weekday, date>, <n> due`, and a phone day with nothing due shows 0 instead of “·”. Pinned by “review calendar: a day cell announces how many items are due”.
- **P1** `styles.css:9257` — `.is-other-month { opacity: .45 }` *(needs measurement)* — **Blocked** `live-render`: whether `.45` leaves the other-month day and count above the 4.5:1 text target depends on the theme's own ink, so it has to be measured in a rendered theme at 1280 px; a stylesheet-only change cannot claim it.
- **P1** `:199-204`, `:160-163` — today/selected conveyed by border/background only — **Fixed** for both: every grid that draws today (month grid, week strip, phone agenda) sets `aria-current="date"`, and every cell in every strip now carries `aria-pressed` (`true` only on the selected day), so neither state lives in colour alone. Pinned by “review calendar: today's cell is marked as the current date, not just coloured” and “review calendar: every day strip marks the selected day as pressed”.
- **P1** `:210-212`, `:181-185` — day select re-renders; focus lost — **Fixed**: the view paints through `render(focusKey)`/`paint()` with the same focusin fingerprint Today uses, so choosing an agenda, workload or month cell and pressing Prev/Next/Today redraws the grid and puts the keyboard back on the same cell, keeping the scroll offset. Pinned by `tests/review-calendar.test.js` (“review calendar: choosing a day keeps focus on that day's cell”).
- **P1** `:138` — "Prev" overridden by `aria-label="Previous day"` (2.5.3) — **Fixed**: the steps read “Previous day”/“Next day” as their visible text, so no override hides a shorter word. Pinned by “review calendar: the day steps are named by their visible words and the day heading is a date”.
- **P2** `:6-9` — hardcoded English weekday/month arrays — **Blocked** `locale-seam`: swapping the literals for `Intl` is not observable in an `en-US` test run (the formatted output is the same string), so the change needs a seam first — a single `focusLocale()` read once and injected into the render, which a test can set to `de-DE` and assert on. Without that seam any test would pass on the current literals and prove nothing.
- **P2** `:218` — selected-day heading falls back to the ISO key — **Fixed**: the heading falls back to the readable day label (“Sunday, December 6”), not the key. Pinned by the same day-steps test.
- **P2** `:216-244` — day panel change not announced — **Fixed**: one `role="status"`/`aria-live="polite"` node is created on the first paint and *moved* into each later paint rather than rebuilt, so its text changes in place; `announceDay()` writes `“<day>: <n> items due.”` (or “nothing due”) whenever the selected day's content changes, from both the desktop and phone paths. Pinned by “review calendar: the selected day is announced through one node that survives the repaint”, which fails on the old per-paint node.

## Study agent — `src/agent-view.js`, `src/chat-panel.js`

The section has no described-but-open rows. **Fixed** across this audit: the
stream paint path and the scroll rule, the labelled `role="log"` transcript,
the vault-search status and busy region, the archived chip's press, the
conversation tablist, the composer's described send hint, the vault-search
placeholder and non-clobbering query, and the `autocomplete`/`name` on the
library and composer fields. **Blocked**: only the 26×26 toolbar icons, which
need a rendered 1280 px measurement before they grow to 32 px.

- **P1** `chat-panel.js:2929-2937`, `:3060` — every streamed delta rebuilds all messages and forces scroll to bottom — **Fixed**: a draw compares the finished state (turns, pending, error, busy, bookmarks, proposal card, mode) apart from the stream text, so a delta repaints only the live bubble (`paintStream()`) and leaves every finished turn in place; a full draw records whether the reader was at the bottom and only follows the reply when they were, otherwise it restores `scrollTop`. Pinned by `tests/chat-panel-copilot.test.js` (“study agent: a stream delta rewrites only the live reply” and “study agent: a delta does not drag the transcript back to the bottom”).
- **P1** `chat-panel.js:267` — transcript is a bare div: no `role="log"`, no label, no live region — **Fixed**: the transcript is `role="log"` with the label “Study agent conversation”, `aria-live="polite"` and `aria-relevant="additions text"`, so a new turn or reply is announced once instead of the whole thread being re-read. Pinned by “study agent: the transcript is a labelled live log”.
- **P1** `agent-view.js:1282-1305`, `:1308-1320` — vault search status/results not live — **Fixed**: the results are a labelled `role="region"` that reports `aria-busy` while a search runs, and one `role="status"`/`aria-live="polite"` line says “Searching…”, “N cited results.”, “No matching notes.” or the error, so the outcome is announced without the links being re-read. Pinned by “study agent: the vault search reports its state and keeps the reader's text”.
- **P2** `chat-panel.js:1424-1429` — "Show archived" state is class-only — **Fixed**: the chip carries `aria-pressed` alongside its `is-selected` class and keeps it in step as the label flips to “Hide archived”. Pinned by “study agent: the archived filter reports its state and the library fields refuse autofill”.
- **P2** `agent-view.js:627-648` — conversation tabs marked `is-active` only — **Fixed**: the strip is a `role="tablist"` named “Conversation tabs” and each conversation button is a `role="tab"` carrying `aria-selected`, so the open conversation is announced and not only shaded. Pinned by “study agent: conversation tabs are a tablist that marks the open conversation”.
- **P2** `styles.css:14398-14412` — toolbar icons 26×26 (passes 24, under the project's 32) — **Blocked** `live-render`: growing them to 32 px moves the surrounding rows, so the new height has to be measured at 1280 px in a rendered theme before it is claimed.
- **P2** `chat-panel.js:368-376` — Enter/Shift+Enter hint only in `title` — **Fixed**: the composer carries `aria-describedby` pointing at a `.qt-sr-only` line with the same “Enter to send · Shift+Enter for a new line” wording; the tooltip stays. Pinned by “study agent: the composer's send hint is described, not only a tooltip”.
- **P2** `agent-view.js:137`, `:1312` — `"..."`; `prepareQuestion` overwrites typed search text — **Fixed**: the placeholder uses a real ellipsis (“Search your vault…”), and sending a question fills the search field only when the reader has left it empty, so their typed query survives. Pinned by “study agent: the vault search reports its state and keeps the reader's text”.
- **P2** `chat-panel.js:1416-1420`, `:1456` — text inputs lack `autocomplete="off"` — **Fixed**: the conversation search and title fields carry `autocomplete="off"` and a `name` (as does the composer). Pinned by “study agent: the archived filter reports its state and the library fields refuse autofill”.

## Web browser — `src/web-browser-view.js`

**Removed in 1.308.2.** The owner decided a study plugin should not host remote
browsing, so this surface was deleted rather than kept behind a setting: the
view, its module, the `open-web-browser` command, its settings page, its styles
and its tests are gone, and every row below this heading is struck with it. The
reason is also that the view wrote the URLs and search terms it visited into
`data.json`; a saved `settings.webBrowser` block stays there, is never read and
costs nothing. Nothing in `src/` names the surface (pinned by
`tests/web-browser-removed.test.js`).

## Recent files — `src/recent-files-view.js`

Every finding in this section is **Fixed** this pass, pinned in
`tests/recent-files.test.js`.

| Finding | Fix |
|---|---|
| **P2** `:99-116` pin filter re-renders; focus lost | `render(focusKey)` + `claimFocus()` put focus back on the rebuilt filter |
| **P2** `:100-104` filter state is `mod-cta` + label swap, no `aria-pressed` | the toggle carries `aria-pressed` in both states (the visible label still says what a click will do) |
| **P2** `src/recent-files.js:45-56` `relativeTime` hardcodes English | `Intl.RelativeTimeFormat` for seconds through days, `Intl.DateTimeFormat` beyond two weeks, ISO as the last fallback |
| **P2** `:88-92` search input lacks `autocomplete="off"` | it carries `name="qt-recent-filter"` and `autocomplete="off"` |
| **P2** `:134-137` row name runs note + folder with no separator | a `·` separator sits between name and folder, and the open button is named "Open <file> in <folder>" |

## Calendar — `src/calendar-view.js`

- **P1** `:652-665` — `role="grid"` with `gridcell`s, no `row` and no `columnheader` — **Fixed**: the weekday names are the grid's first `role="row"` of `role="columnheader"` cells and every week is a `role="row"` wrapper, both `display: contents` so the seven columns and the 6px under the header do not move; the grid keeps its label. Pinned by “view: the month grid is a real grid with a header row and one tab stop” and “month grids expose real rows without moving a cell, and their cells take the shared ring”.
- **P1** `:621-637`, `:917` — only day cells restore focus; mode buttons, layer chips, Prev/Next/Today/break/sync/settings all drop it — **Fixed**: the view paints through `render(focusKey)`/`paint()` with the shared focusin fingerprint, so every repaint — the mode buttons, layer chips, Prev/Next/Today, the break control, sync, settings and the day cells — hands the keyboard back to the rebuilt control, and `scrollTop` is still restored. Pinned by `tests/calendar.test.js` (“view: switching the mode keeps focus on the mode button”).
- **P1** `:194-195` — event card is `role="button"` containing real buttons — **Blocked** `interaction-model`.
- **P1** `styles.css:643-646` — other-month cell `opacity: .45` on a focusable cell — **Blocked** `live-render`.
- **P2** `:663-664` — every gridcell `tabindex="0"` (35–42 stops/month) — **Fixed**: only the selected day is in the tab order (`0`), every other cell is `-1`, and the existing Arrow keys move the selection and put focus on the new cell through `_focusKey`/`focusDay`. `focusClaimed` now lets that explicit key win over the remembered fingerprint, so the cell arrowed to is not replaced by the old one. Pinned by the same test (exactly one `0`, on the selected day; every other cell `-1`).
- **P2** `:678-691` — class dots colour-only; dots carry only `title` — **Fixed**: the dot container is `aria-hidden`, so the colour is decoration and the cell's own label (“<date>, 2 classes, 3 more”) carries the information; the pointer tooltip stays. Pinned by “view: class dots are decoration and the cell itself names the count”.
- **P2** `src/calendar-model.js:110-111`, `:644`, `:652` — hardcoded English month/weekday/day headings — **Blocked** `locale-seam`: same reason as the Review calendar arrays — the `Intl` result is identical in `en-US`, so the model needs one injected locale (read from `moment.locale()` once) before a `de-DE` assertion can prove the change.
- **P2** `:401`, `:473` — decorative 🎓/📅 read aloud — **Fixed**: both empty-state icons (the in-page empty schedule and the shared `renderEmptyState`) are `aria-hidden`. Pinned by “view: the empty state's cap is decoration”.
- **P2** `:186-230` — week grid is absolutely positioned divs; hour gutter not associated *(needs measurement at 300 px)* — **Blocked** `live-render`.
- **P2** `:786-800` — 30 s countdown rewrite and class-boundary re-render not announced — **Blocked** `announce-cadence`: a live region on the 30 s countdown would speak every half minute; the owner must choose the cadence (announce only a class starting/ending, or each whole minute) before the region goes in.

## Local events — `src/local-events-view.js`

- **P1** `:196-199`, `:244-248` — filter/day/month actions re-render; no focus restore — **Fixed**: the pane paints through `render(focusKey)`/`paint()` with the shared focusin fingerprint and restores the wrap's `scrollTop`, so the category filter, a month day cell, Prev/Next month, Today and the phone Prev/Next day steps hand the keyboard back to the rebuilt control. Pinned by `tests/local-events.test.js` (“local events: the category filter keeps focus on the pressed tab”, “local events: choosing a day and changing the month keep focus on the control”, “local events: phone day navigation keeps focus on Prev and Next”), which fail on the parent tree.
- **P1** `:192-194` — category filter is class-only selection — **Fixed**: the categories are one `role="group"` named “Event category” and each button carries `aria-pressed`. Pinned by “local events: the category filter is a pressed toggle in a named group”.
- **P1** `styles.css:9257` — other-month `opacity: .45` — **Blocked** `live-render` (same rule as Review calendar).
- **P1** `:228-238` — event chip `role="button"` nested inside a `role="button"` day cell — **Blocked** `interaction-model`.
- **P1** `:50-53`, `:64-67`, `:69-72`, `:74-77`, `:85-88` — labels not associated with their inputs — **Blocked** `pane-pass`.
- **P1** `:229` + `styles.css:9323` — `--text-on-accent` over a user-chosen event colour; unguaranteed contrast — **Blocked** `live-render`: the fix is a per-colour on-accent calculation, which needs rendered samples.
- **P1** `:283`, `:290` — "Prev"/"Next" overridden by labels (2.5.3) — **Fixed**: the phone day steps read “Previous day”/“Next day” visibly, with no overriding label. Pinned by “local events: the day steps carry their words and the selected day is named as a date”.
- **P2** `:250` — selected-day `h3` is the raw ISO key — **Fixed**: the day card is headed by the readable day label. Pinned by the same day-steps test.
- **P2** `:239-248` — day cells are focusable divs, ~35 stops/month, no arrows — **Fixed**: the month grid is one tab stop on the selected day and the Arrow keys step a day or a week with focus on the cell moved to (`claimFocus("day:<key>")`, an explicit key ahead of the fingerprint). Pinned by “local events: the month grid is one tab stop and the arrows walk it”.
- **P2** `:25-28` — hardcoded English month/day arrays — **Blocked** `locale-seam`: same as the Review calendar arrays — identical output under `en-US`, so it needs the injected locale before a `de-DE` test can fail on the literals.

## Pomodoro — `src/pomodoro-view.js`

- **P0** `src/plugin.js:1430`, `:10124-10131` + `pomodoro-view.js:32-36` — the 1 s tick re-renders, so Adjust minute inputs reset every second — **Fixed**: the view keeps refs to its phase, clock, progress bar, fill, status line, live region and primary button, and `refreshTimer()` (the path `refreshPomodoro()` already prefers) patches them in place. The Adjust form is never rebuilt by a tick, so the value being typed survives. Pinned by `tests/pomodoro-view.test.js` (“a one-second tick patches the timer in place instead of rebuilding the pane”), which fails on the old render-every-tick behaviour.
- **P1** `:60-77` — every action button re-renders; focus lost — **Fixed**: `render(focusKey)` + `claimFocus()` put focus on the rebuilt Pause/Resume/Start, Reset, Skip phase and Adjust/Close buttons, and Save/Cancel of the form. The primary action is now a single `togglePomodoro()` button whose label is patched by the tick, so a phase ending mid-click cannot leave a stale handler. Pinned by “the Pomodoro actions keep focus across their repaint”.
- **P1** `:41-58` — phase end announced only by the chime — **Fixed**: a visually hidden `role="status"` line says “<phase> started.” the first time the phase changes, and stays silent on every other tick. Pinned by “a phase change is announced once in a live region”.
- **P1** `:95-100` — labels not associated; input named differently — **Fixed**: each Adjust label carries `for` to the input's generated id, the `aria-label` now repeats the visible label (“Short break (min)”), and the inputs carry `name`, `inputmode`, `autocomplete` and `min`/`max`/`step`.
- **P2** `:69-70` — Reset/Skip discard the session without confirm — **Blocked** `product-decision`.
- **P2** `styles.css:9305-9308` — progress fills animate `width`; reduced motion is handled — **Blocked** `live-render` (a transform-based fill needs a rendered check).
- **P2** `:95-115` — Save silently clamps 0/500 to 1/180 without saying so — **Fixed**: Save refuses a blank, fractional or out-of-range minute, puts “<field> must be a whole number of minutes from 1 to 180.” in a `role="status"` line, and leaves the form open on the offending field instead of silently saving a clamped value.
- **P2** `:46` — clock is a plain div; add `role="timer"` — **Fixed**: the clock carries `role="timer"` and `aria-live="off"` so it is not read every second.

## Timed test — `src/exam-view.js`

Settled this pass: five rows converted and one pinned, with the two rows an earlier pass fixed (the pressed answer/confidence state and the repaint focus) left untouched, and the two product decisions still **Blocked**. No Obsidian window was opened; the headings, names, groups and the section announcement are asserted through the mounted fake DOM, and the clock's silence is a markup fact, not a listened-to one.

- **P0** `:663`, `:669`, `:672`, `:685`, `:688`, `:744` — chosen answer/confidence is `is-selected` only: no `aria-pressed`/`aria-checked`/radiogroup — **Fixed** for the pressed state: `paintChoices()`/`paintTf()`/`paintConf()` now set `aria-pressed` with the class on every click, and the initial paint reads it from `it.sel`/`it.conf`, so navigating away and back reports the saved answer. Pinned by `tests/exam-block.test.js` (“timed test: the chosen answer and confidence expose a live pressed state”), which fails on the old attribute-less buttons. The radio-group role is still not used; the buttons are toggles, so `aria-pressed` is the accurate semantics.
- **P1** `:232`, `:241-243` — time-out auto-submits with no warning and no announcement — **Blocked** `product-decision`.
- **P1** `:243` — section boundary silently jumps to the next section — **Fixed**: one `role="status"` / `aria-live="polite"` node is moved into each repaint instead of being rebuilt, and a section that starts on its own says “Section 2 of 2: Section B.” before the redraw. Pinned by “a section that starts on its own is announced through one status node”, which also checks the same node survives the repaint.
- **P1** `:759-767` — navigator buttons are a bare number; no answered/flagged/current state in the name — **Fixed**: each button is named “Question 3”, carries `aria-current` for the question on screen, and points `aria-describedby` at a hidden line that reads “Answered” or “Not answered, marked for review”. The name stays state-free on purpose so the existing focus restore can still find the button after a repaint. Pinned by “every navigator button names its question and its state”.
- **P1** `:270`, `:275`, `:767`, `:1003`, `:1043` — navigation/filter/expand re-render; focus lost — **Fixed**: the view paints through `render(focusKey)`/`paint()` with the shared focusin fingerprint and restores `scrollTop`, so the question navigator, Previous/Next and the review filter chips keep the keyboard; starting the next module claims focus by key (`"advance"`) and the row expander, whose label flips between Review and Hide, claims `detail:<n>`. Pinned by `tests/exam-block.test.js` (“timed test: moving to another question keeps focus on the pressed navigator”, “timed test: starting the next module keeps the keyboard in the test”, “timed test review: the filter and the row expander keep focus”), which fail on the parent tree.
- **P1** `:779-790` — "Finish test" submits immediately when everything is answered — **Blocked** `product-decision`.
- **P2** `:313`, `:913` — page title is `h3` — **Fixed**: the setup screen, the results screen and the “something went wrong” fallback all lead with an `h2`. Pinned by “the screen title is a page heading, not a third-level one”.
- **P2** `:138-152` — setup fields named individually but not grouped — **Fixed**: the section rows, test options, question range and written-response rows are `role="group"` groups named Sections, Test options, Question range and Written responses. Pinned by “the fields are grouped, and a disabled Remove explains itself”.
- **P2** `:116` — 500 ms clock rewrite; if announced, it must be per-minute — **Pin**: the code already wrote the clock into a plain span with no live region, so nothing announced it; it now says `aria-live="off"` explicitly and the pin “the running clock is explicitly not a live region” keeps it that way.
- **P2** `:362` — disabled "Remove" has no reachable explanation — **Fixed**: when a test has one section the row says “A test needs at least one section, so Remove is unavailable until you add another.” and the disabled button carries the same reason as its `title`. Pinned by the same setup test.

## Insights — `src/insights-view.js`

Settled this pass: six rows are code-level and converted (`tests/insights-a11y.test.js`, five cases, fails on the parent tree 0 pass / 5 fail), and the two that need a rendered interaction model stay **Blocked** with the same blocker as before. Nothing was measured in an Obsidian window; the markup and its keyboard behaviour are asserted through the mounted fake DOM, and the ring, spacing and the bar's look were not viewed.

- **P1** `:151-159` — five tabs as `aria-pressed` buttons; re-render on switch, no tabpanel association — **Fixed**: the strip is a `role="tablist"` named “Insights sections”, each section is a `role="tab"` with an id, `aria-controls`, `aria-selected` and a roving `tabindex`, Arrow/Home/End walk it, and the content sits in one `role="tabpanel"` whose `aria-labelledby` follows the chosen tab. The keyboard path from the earlier pass is kept: the chosen tab takes focus through `claimFocus("tab:<id>")`. Pinned by “insights: the five sections are a tablist with one selected tab and a labelled panel”, and the `qt-tabbar` guard in `tests/ui-view-accessibility.test.js` now fails any strip of that class without tab roles, a panel, `aria-selected`, `aria-controls` and one tab stop.
- **P1** `:104-112` — any vault metadata change schedules a full re-render, dropping focus and expanded state — **Fixed** for focus: `later()` repaints through the same `render()` path, so the focused control is handed back after the 600 ms redraw, and the `showAll` expansions live on the instance and survive the repaint. Pinned by the same `tests/views.test.js` case, which repaints a second time with the tab focused.
- **P1** `:346-352` — Overview field chips are class-only, unlike the window chips at `:517` — **Fixed**: the three chips sit in a `role="group"` named “Break the overview down by” and each carries `aria-pressed`; the Weak-spots field chips and the 4/8/12-week range chips got the same treatment in the same pass. Pinned by “insights: the break-down chips are pressed toggles in a named group”.
- **P2** `:328-336` — heatmap is 84 non-interactive divs; values only in `title`/`aria-label` — **Blocked** `interaction-model`.
- **P2** `:550` — mastery stack segments carry data only in `title` (legend repeats it) — **Fixed**: the bar is one `role="img"` labelled with the bands that have counts (“Mastered: 3 questions (60%) · …”), and the segments are `aria-hidden` decoration with their pointer tooltips kept, because the legend below is the readable copy. Pinned by “insights: the mastery bar is one named image and the legend is its readable copy”.
- **P2** `:600-610` — course meters have no progressbar semantics — **Fixed**: every meter in the view is now one `progressbar` helper — course accuracy, study time by course, the FRQ average, weak-spot rows, adaptive-focus rows, knowledge-record coverage and concept rows — each with `aria-valuemin`/`max`/`now`, a name from its own row (“CHEM 101 practice accuracy”) and `aria-valuetext` where the number is minutes or a not-tried state. Pinned by “insights: every meter is a progressbar with its own values and name”.
- **P2** `:860`, `:937`, `:1036` — `<a>` with no `href` (no Cmd/Ctrl-click or middle-click) — **Blocked** `interaction-model`: real links mean routing through Obsidian's `openLinkText`, which changes the click contract.
- **P2** `:1044` — "Show all N" re-renders, no `aria-expanded` — **Fixed**: the group's list carries an id, the control is a real disclosure (`aria-expanded`, `aria-controls`), its label flips to “Show fewer”, it keeps focus across the repaint, and collapsing returns the first eight. Pinned by “insights: error-log groups are a heading over a list, and Show all is a disclosure”.
- **P2** `:1018-1030` — error-log groups have no heading/list structure — **Fixed**: each group is a `role="group"` labelled by a real `h4` and holds its misses in a `ul`/`li` list, which `styles.css` resets to the row layout it had. Pinned by the same two-part test.

## Study dashboard embed — `src/analytics-embed.js`

Settled this pass, and closed outright: nine rows converted in 1.308.5 and the last **Blocked** row (the 26-week scroller) was measured at 390 px in 1.309.1, so nothing here stays Blocked. The markup is asserted through the mounted fake DOM; the strip's box, focus and scroll were measured in the real window.

- **P1** `:105-107` — heatmap is 84 bare divs with `aria-label` but no role, tab stop or text alternative — **Fixed** without adding 84 tab stops: the heatmap is one `role="group"` focus stop named with its own summary (“Study heatmap, last 26 weeks: 0 active days, 0 logged minutes.”), every day is a `role="img"` whose name is its date and minutes, future days stay hidden, and **0** day cells are tabbable. Live at 1280: group `focus()` accepted, 182 cells `role="img"`. Pinned by `tests/dashboard-embed-semantics.test.js`.
- **P1** `:155-156` — retention columns carry their week only in `title` — **Fixed**: each column is a `role="img"` whose `aria-label` is the same sentence as its tooltip (“Oct 27: 60% of 5 review attempts”), so the chart is readable without hovering; the date is written with `Intl.DateTimeFormat` and the ISO key is only the fallback. Pinned by “the retention columns name their week instead of relying on a tooltip”.
- **P1** `:187` — every weak-spot button is named just "Practice" (unlike `:327-328`) — **Fixed**: each button reads “Practice skill: cells”, leading with its visible word and naming the row and field it starts. Pinned by “every practice button in the embed names the row it starts”.
- **P1** `:101` — the only horizontal scroller has no `tabindex`/role/label — **Fixed and measured** (re-verified in 1.309.1): the strip is a `role="group"` focus stop with `tabindex="0"` and its own summary label. At 390 px phone width it holds **387 px of content in a 304 px box**, scrolls sideways, takes focus, and **0** day cells are tabbable; the note itself never scrolls sideways. Pinned by `tests/dashboard-embed-semantics.test.js`.
- **P2** `:294-295` — mastery trend "↑ 12" means nothing without `title` — **Fixed**: the arrow span is a `role="img"` with the trend sentence as its name (“Up 1 mastered vs the previous window.”), and the heading keeps the tooltip. Pinned by “the mastery trend and bar read as sentences…”.
- **P2** `:316-318`, `:320-330` — mastery segments are colour + `title` — **Fixed**: the bar is one `role="img"` labelled with its counted bands, the segments are `aria-hidden` decoration with tooltips kept, and the legend swatches are `aria-hidden` because the legend rows carry the text. Pinned by the same case.
- **P2** `:110-112` — legend swatches and future heat cells should be hidden from AT — **Fixed**: the five legend swatches are `aria-hidden`, and a day after today is `aria-hidden` with no reading, so the heatmap no longer announces zeros for days that have not happened. Pinned by “the heatmap reads days as dates…”.
- **P2** `:106-107`, `:156` — ISO dates in labels/titles instead of Intl — **Fixed**: heatmap readings and tooltips and the retention columns format the day (“Oct 27”), with the ISO key kept only when `Intl` is unavailable. Pinned by the same two cases.
- **P2** `:198` — literal `**Don't know**` markdown renders with asterisks — **Fixed**: the empty-skips hint reads “Don’t know” with typographic quotes and no asterisks. Pinned by “the mastery trend and bar read as sentences, and the skips hint has no markdown”.
- **P2** `:64-66`, `:344` — embed title is a div and every section is `h3` — **Fixed**: the embed title is an `h2` and the sections remain `h3` beneath it, so the note gets a real heading pair instead of a stray div over siblings. Pinned by “the dashboard embed titles itself with a heading above the sections”.
- **P2** `:124-126`, `:180-182` — calibration/breakdown meters lack progressbar semantics — **Fixed**: every bar now comes from one shared helper, `src/meter.js` `paintMeter()`, as a `role="progressbar"` with min/max/now, a name from its row and `aria-valuetext` where the number is minutes or a not-tried state — calibration, breakdown, study time by course and the mastery copy, and Insights' own meters moved onto the same helper. Pinned by “every meter in the embed is a progressbar with its own values” and the src-wide guard “every meter is drawn by the shared helper, so each one is a progressbar”.

## Study statistics — `src/study-stats-view.js`

Settled this pass, and closed outright: three rows converted, the two already-Fixed rows (the shared focus ring and the progressbar meters) kept as they were, and the last two **Blocked** rows — the 12 px cells and the 360 px floor — were measured and fixed in 1.309.1. Nothing here stays Blocked. The heatmap's 24 × 24 cell, its focus stop and the 360/320 px rows were measured in the real window.

- **P1** `:184-187` + `styles.css:9294` — heatmap cells are 12×12, half the 24 px minimum — **Fixed** (1.309.1). The cell is a real target: a focusable `role="gridcell"` whose click opens that day's detail, so 12 px was too small. `min-width`/`min-height` are now **24 px** (radius, level opacities and hover ring unchanged), measured **24 × 24** live in the 390 px window; future days stay `aria-disabled` and are still never focus stops. Pinned by `tests/heatmap-target.test.js`.
- **P1** `:184-187` + `styles.css:191-195` — cells are focusable `gridcell` divs, but the global focus ring excludes `[role="gridcell"]` — **Fixed** by the ring, not by removing the cells from the keyboard: `[role="gridcell"]` joins the shared `:focus-visible` selector, so a heatmap cell draws the same token ring as every other control (no new colour, no change to the keyboard model). Pinned by “month grids expose real rows without moving a cell, and their cells take the shared ring”. The rendered ring was not viewed.
- **P1** `:174-188` — `role="grid"`/`row` without column headers, selection or arrow navigation — **Fixed** for structure in 1.309.0: the heatmap renders **13 `role="row"`** (one per time bucket), a hidden **7 `role="columnheader"`** weekday row inside the grid, and **84 `role="gridcell"`** days each named with its date and minutes; the existing roving cell focus is unchanged. Live at 1280: 13 / 7 / 84 counted in the rendered DOM. Pinned by `tests/study-stats-semantics.test.js`.
- **P1** `:127-137`, `:212-226`, `:232-247` — three div "tables" with only `data-label` — **Fixed**: each summary block is a `role="table"` with a header row of `role="columnheader"`s and a `role="rowheader"` for each bucket; live at 1280 the three tables report “Again rate by maturity” 4×4, “True retention by maturity” 3×5 and “Per-deck breakdown” 5×2 with their headers. Pinned by `tests/study-stats-semantics.test.js`.
- **P2** `:44-50` — `bar()` has no progressbar semantics — **Fixed**: every meter is a `progressbar` with `aria-valuemin`/`max`/`now` and a name from its row (“Chance of recall now”, “<bucket> retention”, “<distribution>: <bucket>”). Pinned by “study statistics: every meter is a progressbar with its own values”.
- **P2** `:184` — future days are focusable but only say "no counter recorded" — **Fixed**: a day after today is drawn with `aria-disabled="true"` and no control role, no `tabindex` and no handlers, and it reads “Oct 30: future day, nothing recorded yet” instead of reporting a zero; the selected-day panel now names its day in words and says “No reviews recorded on …” for a day with no counter, instead of the bare ISO key and “no counter recorded”. Pinned by “a future heatmap day is not a control and says what it is” and “the selected heatmap day is stated in words…”.
- **P2** `:42`, `:185`, `:190` — `selectedHeatDay` never initialised — **Fixed**: the constructor starts it at `""`, so the first paint reads a real value instead of `undefined` and the empty-detail branch is reached only when no day is chosen. Pinned by the selected-day case above, which asserts a fresh view has no day open.
- **P2** `styles.css:9868` — stats rows `min-width: 360px` in a 300 px sidebar — **Fixed / verified** (1.309.1): nothing clips at 360 or 320 px. The rows measure **258 px** and **218 px** with **0** clipped rows and **0** page overflow, because the existing `@container qt-screen (max-width: 460px)` resets `min-width` to 0 so the rows stack. The reset is pinned by `tests/heatmap-target.test.js` so it cannot be dropped.
- **P2** `:74-80` — lowercase KPI labels against Title Case headings — **Fixed**: the summary row reads Reviews, Card reviews, Study days, Memory now and Leeches, matching the card headings beside them. Pinned by “the KPI row reads in Title Case like the headings beside it”.

## Task list — `src/task-list-view.js`

Every finding in this section is **Fixed** this pass, pinned in
`tests/task-list.test.js`.

| Finding | Fix |
|---|---|
| **P1** `:64` — `render()` never preserves `scrollTop` | the pane records its scroll before `paint()` and restores it after; completing a task deep in a list no longer jumps to the top |
| **P1** `:82-86` — `aria-label` on a generic `span`; the count reads "3/7" | the fraction is `aria-hidden` decoration and a visually hidden "3 open of 7 tasks" carries the sentence |
| **P1** `:288-295` — row tag chips toggle the filter with no `aria-pressed` | each row chip carries `aria-pressed` and an `aria-label` that says what the filter does |
| **P1** `:165` — empty/rejected title returns silently | Add fills the live preview with "Give the task a name first." and returns focus to the box |
| **P1** `:311-331` — Escape in the tag editor can commit via blur | Escape sets a cancelled flag, so the blur that follows the repaint does not save |
| **P2** `:215-222` — filter chip name is only `#math` | the filter chip is named "Show tasks tagged #math" / "Show all tasks" |
| **P2** `:178` — live preview rewritten on every keystroke | the preview only rewrites its text when the sentence changes |
| **P2** `:57-63` — raw ISO dates in due pills | due pills use `Intl.DateTimeFormat` (short month + day) with the ISO key as fallback |
| **P2** `:136-160` — add-row inputs lack `name`/`autocomplete` | title, due and tags carry names; the text inputs carry `autocomplete="off"` |

## Assignments — `src/assignments-view.js`

Settled this pass: all three rows still open were code-level and are now Fixed, and the two an earlier pass had fixed (the pressed filter chips and their named group) were left exactly as they were. Nothing in this section stays **Blocked**. No Obsidian window was opened; the names, the one-sentence summary and the filter announcement are asserted through the mounted fake DOM.

- **P1** `:156-163` — Open/All/Graded filter is `is-active` only — **Fixed**: the chips sit in a `role="group"` named “Filter assignments” and each carries `aria-pressed` for the current filter. Pinned by “assignments: the filter chips are pressed toggles in a named group”.
- **P1** `:232`, `:234`, `:243` — every row repeats "Open"/"Mark done"/"Grade" with no task context — **Fixed**: each task action now carries an `aria-label` that starts with its visible word and names the note — “Open assignment: Paper”, “Mark done: Paper”, “Grade: Paper” (or “Edit grade: …”). Pinned by “assignments: every task action names the assignment it acts on”.
- **P1** `:130-132` — filter change announces no count or empty result — **Fixed**: one `role="status"` / `aria-live="polite"` node is moved into each repaint instead of being rebuilt, and it says “Showing 3 open assignments.” or “No graded assignments.” after every Open/All/Graded change. Pinned by “assignments: a filter change is announced with its count, and an empty filter says so”, which also checks the same node survives the repaint.
- **P2** `:157` — filter row has no group name — **Fixed**: the row is a `role="group"` named “Filter assignments”. Pinned by “assignments: the filter chips are pressed toggles in a named group”.
- **P2** `:67-72` — summary spans run together without separators — **Fixed**: the line is a `role="group"` named “Gradebook counts: 1 open, 0 overdue, 0 graded, 1 course.”, and the four visible count spans are `aria-hidden` so a reader hears one sentence instead of four runs of digits. Pinned by “assignments: the summary counts read as one sentence, not four runs of digits”.

## Import window — `src/import-window.js`

Settled this pass: both open rows converted, with no row left **Blocked**. Neither row was settled by moving the window onto `QtModal`: the panel deliberately outlives its popout and `PdfImportModal.onClose()` is reserved for an explicit cancel, so handing the lifecycle to `QtModal.open()` would have made closing a window abort a running import. The named-region and focus fixes below work on the panel itself and leave that contract alone. No Obsidian window was opened; the role, name and focus are asserted through the mounted fake DOM, so how a popout hands the keyboard over on reopen is not seen.

- **P1** `:57-66` — `createSession()` assigns `contentEl`/`modalEl` by hand and calls `onOpen()` directly, bypassing `QtModal.open()`, so `describeDialog()` never names the panel — **Fixed**: the panel itself is now a `role="region"` named “Import questions” with `tabindex="-1"`, set in one `namePanel()` helper for both the main-document and fallback panel, so the import no longer arrives unnamed. The window still builds its own session and closes on its own terms, because the panel outlives its popout and a window close must not cancel a running import; that is stated here rather than hidden. Pinned by “the panel is a named, focusable region”.
- **P2** `:89-90` — reopening empties and re-appends the panel, dropping focus — **Fixed**: `focusPanel(session)` runs after the reattach and after `rebuildForWindow()`, on a panel that is now focusable, so reopening lands in the import instead of on the window body; a fresh session focuses it the same way. Pinned by “reopening puts the keyboard back into the import”, which also checks the panel is moved rather than rebuilt.

## Import dialog — `src/import-modal.js`

Settled this pass: seven of the ten open rows converted, nothing newly pinned. The last three were settled in 1.309.0 — the owner chose (a) for the disclosure, the rebuild now hands focus to the heading, and the reduced-motion check was measured — so nothing here stays **Blocked**. The earlier `pane-pass` labels were deferrals, not blockers, so each of those rows was read against its own control code and settled here rather than carried forward. No Obsidian window was opened: the roles, values and sentences are asserted through the mounted fake DOM and the source guard.

- **P1** `:1580` + `:456-462` — the status line is a plain hint div and the bar is `aria-hidden` with no progressbar role/values — **Fixed**: the bar is now a `role="progressbar"` named “Import progress” with `aria-valuemin`/`aria-valuemax`/`aria-valuenow`, and `status()` keeps `aria-valuenow` and `aria-valuetext` current, so the step being run is the value's description. The line above it stays a plain hint on purpose: the wait clock repaints it every second, so a live region there would announce each second, and its sentence reaches assistive tech through the bar instead. The fill is `aria-hidden`, because it is the same reading drawn, not a second one. Pinned by “the running bar is the progress reading”.
- **P1** `:1594-1606` — stopping a running import is only inside a collapsed disclosure — **Settled as a decision** (owner chose (a), keep it): the running screen still draws one collapsed `details.qt-import-advanced` reading “Advanced import controls (Undo, stop options)”, which holds Undo everything, Finish this file then stop and Discard this file, and nothing was added to the running bar. Live on the running screen the disclosure was present, collapsed, reachable and opened, and the bar area carried only the progress reading. Pinned by `tests/import-stop-disclosure.test.js`.
- **P1** `:1572-1580` — Start empties and rebuilds the screen, so focus falls to `<body>` — **Fixed**: measured first on the real running screen, `document.activeElement` was `BODY`; `claimRunningFocus()` now marks the new heading `tabindex="-1"` and focuses it, so the keyboard lands on the H3 “Importing” instead of the window. Re-measured live after the change: active element is that H3. Pinned by “import dialog: Start puts the keyboard on the running screen” in `tests/import-dialog-a11y.test.js`.
- **P1** `:2579-2589` — failures render into a `.qt-error` div with no `role="alert"`, after `el.empty()` — **Fixed**: both failure screens (the single import and the per-file batch failure) draw their `.qt-error` with `role="alert"`, so a failure that replaces the screen is announced rather than silently swapped in. Pinned by “a failed import is announced, not only drawn”.
- **P1** `styles.css:3434-3435`, `:3449-3455` — both import bars run an infinite shimmer with no reduced-motion rule — **Pass, measured**: on a real import (a 2-page PDF, model request left pending) with `prefers-reduced-motion: reduce` emulated, the bar's fill computed `animation-name: qt-import-shimmer` with **`animation-duration: 0s`**, and `aria-valuenow` (15) and its value text were identical 700 ms later; two screenshots over that interval keep the bar static. No source change was needed. The un-reduced case still animates.
- **P2** `:2623-2629` — review "Add N of M" count updates silently — **Fixed**: the selection line is a `role="status"` / `aria-live="polite"` node, so ticking a question reports the new count. Pinned by “the review count is announced and long titles keep their text”.
- **P2** `:2645-2646` — truncated titles/labels use `"..."` — **Fixed**: a long question title is cut with a real ellipsis and carries the whole question in `title`, and the include checkbox is named by the whole question with no truncation, so the cut is visual only. Pinned by the same case.
- **P2** `:1583-1586` — "Add more files..." and an explanation only in `title` — **Fixed**: the running screen says “Add more files… joins another PDF, PowerPoint or Word file to the queue behind this one.” on the screen, and the button no longer relies on its tooltip. Pinned by “the running bar is the progress reading”.
- **P2** `:255-270` — `ImportProgressNotice` draws a second unlabelled bar — **Fixed**: the notice's track is a `role="progressbar"` named “Import progress”, `update()` writes `aria-valuenow` and the label plus detail as `aria-valuetext`, and its fill is decoration. Pinned by “the batch notice bar carries the progress too”.
- **P2** `:1088-1093` — the overnight option's meaning is only in `title` — **Fixed**: the setup screen prints “Overnight imports skip every review click and dialog: each file writes its notes, every note still gets its blind check, and a log note summarizes the run in the morning.” above the buttons. Pinned by “the overnight button explains itself on the screen”.

---

## Live pass — Obsidian 1.15.1 on this VM (Dec 5, 2026)

This screen was driven inside a real Obsidian window on the audit machine, not a
mock page. Obsidian 1.15.1 (Electron 43.8.9) ran on an Xvfb display with the
shipped bundle and `styles.css`, a scratch vault, and `--remote-debugging-port`;
`tools/ui-audit/run.mjs` drove the registered Focus day view through
`tools/ui-audit/jobs-focus-day.json` and measured the rendered DOM. This
supersedes the Chromium-only note from the earlier pass.

### Rebuilding the rig without root

The container has no X server, no GTK stack and an unprivileged user. Nothing
below installs system packages or registers anything with dpkg.

```sh
# 1. Packages: resolve Depends from the mirror indexes, unpack into a prefix.
curl -fsSL -o cache/main.Packages.xz     http://archive.ubuntu.com/ubuntu/dists/noble/main/binary-amd64/Packages.xz
curl -fsSL -o cache/universe.Packages.xz http://archive.ubuntu.com/ubuntu/dists/noble/universe/binary-amd64/Packages.xz
# … resolve the seeds (xvfb, xserver-common, x11-xkb-utils, xkb-data,
#   fonts-dejavu-core, fontconfig, libgtk-3-0t64, libnss3, libgbm1,
#   libasound2t64, the X/ATK/Cairo/Pango libraries) against those indexes,
#   skipping the host's own libc/libstdc++/zlib package, then:
dpkg-deb -x debs/*.deb root/

# 2. Obsidian: the AppImage unpacks without FUSE.
./Obsidian-1.15.1.AppImage --appimage-extract

# 3. Xvfb looks for xkbcomp at its compiled-in /usr/bin/xkbcomp, and it invokes
#    it through a shell, so /usr/bin must be a real directory copy (hardlinks are
#    refused on the overlay's lower layer: "Operation not permitted") with
#    root/usr/bin/xkbcomp added, bind-mounted inside a user namespace:
unshare -rm bash -c '
  mount --bind /tmp/rig/fakebin /usr/bin &&
  LD_LIBRARY_PATH=/tmp/rig/root/usr/lib/x86_64-linux-gnu \
  FONTCONFIG_FILE=/tmp/rig/fonts.conf \
  /tmp/rig/root/usr/bin/Xvfb :121 -screen 0 1920x1200x24 \
    -xkbdir /tmp/rig/root/usr/share/X11/xkb -nolisten tcp'

# 4. Obsidian against the scratch vault.
DISPLAY=:121 LD_LIBRARY_PATH=/tmp/rig/root/usr/lib/x86_64-linux-gnu:/tmp/rig/squashfs-root \
FONTCONFIG_FILE=/tmp/rig/fonts.conf HOME=/tmp/rig/home \
  /tmp/rig/squashfs-root/obsidian --no-sandbox --disable-gpu \
  --disable-dev-shm-usage --force-device-scale-factor=1 \
  --remote-debugging-port=9333 --user-data-dir=/tmp/rig/profile /tmp/rig/vault
```

Two rig details cost real time. `xkbcomp` is spawned through a shell, so a bind
that hides `/bin/sh` fails with `Keyboard initialization failed` — the bind needs
a full copy of `/usr/bin`, not just the compiler. And a fresh profile starts in
Restricted mode, so the plugin needs `app.plugins.setEnable(true)` before
`app.plugins.enablePlugin("mcq-tracker")`. The CDP port here is **9333** because
another process on the machine already served 9222; `run.mjs` and `cdp.mjs` both
honour `CDP_PORT`.

Note that `mcq-tracker:open-focus-day` opens the merged calendar in day mode
(1.307.14). The job therefore opens the registered `question-tracker-focus-day`
view directly, which is the screen this audit covers.

### What the live run measured

Twelve states per theme: empty, first task, a 90-character task, a task with a
parsed due date, a completed task, and the Pomodoro Adjust form. Tasks were
seeded by typing into the real input and pressing Enter; completion was a real
Space press on the checkbox.

| Configuration | Pane | Day cells | Controls under 32 px | Contrast failures | Today | Done text | Hint |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Wide 1280, light | 1180 / 1180 | 66x44 | 0 | 0 | 5.25:1 | 15.91:1 | 9.31:1 |
| Wide 1280, dark | 1180 / 1180 | 66x44 | 0 | 0 | 5.28:1 | 12.19:1 | 10.55:1 |
| Sidebar 320, light | 284 / 284 | 33x32 | 0 | 0 | 5.25:1 | 15.91:1 | 9.31:1 |
| Sidebar 320, dark | 284 / 284 | 33x32 | 0 | 0 | 5.28:1 | 12.19:1 | 10.55:1 |

Also verified in the window: a real Space on a task checkbox leaves
`view.tasks[0].done === true`; the month grid is `role="group"` named
"December 2026"; today carries `aria-current="date"` and the name
"Saturday, December 5, 2026, today"; the weekday strip is `aria-hidden`; the
placeholder is "Add a task…"; tabbing into the add field draws the 2 px accent
outline with a 2 px offset plus the ring; long task text wraps instead of
clipping; the 320 px pane keeps the month on one line with Prev/Next below it;
and no state scrolls the pane sideways.

### Defects the live render exposed, and their fixes

Every one of these was invisible to the source pass and to the earlier Chromium
harness, and each is now pinned in `tests/ui-tokens.test.js`.

1. **Today's square was below AA** — white on the raw accent measured 3.43:1
   light and 4.26:1 dark. The fill is now `--qt-accent-ink`, resolved per theme
   (light uses the 78% accent-fill token, dark mixes 88%), giving 5.25:1 and
   5.28:1. The mix cannot live in `:root`: there the light accent is a `calc()`
   hsl that `color-mix` fails to resolve, which left the token invalid and the
   square unpainted.
2. **Day cells were 22–25 px wide in a 320 px sidebar.** The screen's padding is
   viewport-sized, so inside a 1280 px window it kept 57 px of the 300 px pane.
   A container query cannot style its own container, so the cards now bleed out
   to a 9 px margin and use 8 px padding; cells measure 33x32.
3. **A due chip pushed the pane 12 px sideways.** The chip is `nowrap` by
   design and a "tomorrow at 3pm" chip is wider than the row; it now wraps.
4. **Day cells were 118 px tall at wide width.** The squares plus `aspect-ratio`
   inflated the grid rows; the grid now fixes rows at 44 px and caps itself to
   476 px so the month stays a compact calendar.
5. **The narrow header rules did not fire in the real pane.** Confirmed live on
   the current stylesheet: month on its own line, nav wrapped, add row stacked.

Screenshots from the Obsidian window, `Add a task…` plus three seeded tasks with
one completed:

- [Wide, light](ui-audit/live/focus-day-wide-light.png)
- [Wide, dark](ui-audit/live/focus-day-wide-dark.png)
- [320 px sidebar, light](ui-audit/live/focus-day-sidebar-light.png)
- [320 px sidebar, dark](ui-audit/live/focus-day-sidebar-dark.png)

Repeat it with:

```sh
node tools/ui-audit/run.mjs tools/ui-audit/jobs-focus-day.json light
node tools/ui-audit/run.mjs tools/ui-audit/jobs-focus-day.json dark
```

### The 1.309.0 re-check (Dec 6, 2026)

The five keyboard/semantic rows and the two import rows were re-measured in the
same Obsidian 1.15.1 window at 1280 × 900, after loading the rebuilt bundle.

| Row | Measured live | Result |
| --- | --- | --- |
| W2 timeline keyboard | canvas `role="group"` `tabIndex` 0, `focus()` accepted; block `role="button"`; ArrowDown 09:00 → 09:15, announced | fixed |
| W3 task cancel | status button focusable, ContextMenu changed open → cancelled | fixed |
| W4 resize grip | `role="separator"`, focus accepted, ArrowDown end 10:45 → 11:00 | fixed |
| S2 grid semantics | 13 rows, 7 column headers, 84 gridcells; three `role="table"` summaries | fixed |
| E2 embed days | one named `group` focus stop, 182 `role="img"` days, 0 tabbable | fixed |
| I1 shimmer | fill `animation-duration: 0s` under `prefers-reduced-motion`; value text unchanged 700 ms later | pass |
| I2 focus after Start | `BODY` before; H3 “Importing” after `claimRunningFocus()` | fixed |

The import was driven with a real 2-page PDF and the local Ollama preset, with
the model request left pending so the running screen stayed up. That run exposed
the last real defect: the single-file bar sat at **15 %** and `status()` clamped
at **98 %**, so no import could ever read 100. Progress now advances through the
AI and note-writing loops and `finishProgress("Import complete.")` sets 100 just
before the success screen. With a deterministic stub provider (no key, no
network), `tests/import-completed-path.test.js` proves the completed path: a real
fraction below 100 while work remains, “Found 1 question” with exactly one
provider call, **100 / “Import complete.”**, no error screen, one note written
with `question_id` and `answer: B`, and “Created 1 note”. Only a real provider's
reply remains unexercised.

### 1.309.2 re-check (Dec 7, 2026)

The 1.309.1 sweep was re-driven row by row at 1280 px and 390 px with no
regressions, and the live completed import exposed one gap the unit pin could
not see: the review and success screens rebuild the panel, so the running bar
that `finishProgress("Import complete.")` sets to 100 was wiped with it and
the live “Created 1 note” screen carried no progress reading — the 100 lived
only on a detached node the fake DOM still records. `showAgentDone` now draws
the completion reading on the finished screen itself (named progressbar, 100,
“Import complete.”, fill `aria-hidden`, only when notes were made),
re-measured live, and `tests/import-completed-path.test.js` asserts the bar
and fill are attached to the success screen while the ui-view-accessibility
guard counts three named import bars. Phone notes recorded, not fixed: the
184 × 9 px timeline resize grips and the 34 × 19 px core toggle switches stay
the owner's visual call.

### Still unverified

This pass used Obsidian's default light and dark themes only; other themes,
snippets and user accent colours were not run, so their contrast is unmeasured.
The phone pass is now a real mobile emulation (`app.emulateMobile(true)`,
390 × 844, `mobilePracticeView` on, plugin re-enabled after the shell switch):
seven screens measured, 0 horizontal overflow, 0 targets under 24 px, no clipped
text, no plugin content under the 52 px navbar. It still cannot settle the native
file-picker dialog (the import was driven with a file object), real touch or
long-press gestures, or a screen-reader session; views were opened through
`setViewState` because the mobile shell hides some palette commands. Focus
visibility was checked through focus/`activeElement` and the computed ring, not a
sighted keyboard-only walkthrough. The Pomodoro phase change across a real
boundary and the hover/pressed visuals were not screenshotted.

### 1.309.1 re-check (Dec 6, 2026)

The three remaining live-render items are measured and closed: the 12 px heatmap
cell is now a **24 × 24** target (`min-width`/`min-height`, pinned by
`tests/heatmap-target.test.js`), the 26-week stats grid is a **focus stop with a
scroll description** (“Scroll sideways to see earlier weeks.”, 321 px of content
in a 98–304 px box, focus and `scrollLeft` both accepted), and the **360 px floor**
is reset by the 460 px container query — rows measure 258 px at 360 and 218 px at
320 with no clipping. The completed-import gap is closed for everything but a real
provider's reply: the bar used to stall at 15 % and never reach 100, and now
advances to **100 / “Import complete.”** before the success screen, proven with a
deterministic stub in `tests/import-completed-path.test.js` (review count, one
provider call, a note with `question_id` and `answer: B`, success heading).


## The remaining rows: the exact blocker

Every row below is still **Blocked**. Each names either the owner decision, the
live measurement, or (for the code-only queue) the exact edit that is left — so
nothing here is a vague “needs work”.

### Owner decisions (no code change can settle these)

- **Review sidebar `:275`, Calendar `:194-195`, Local events `:228-238`** — a row/frame that is itself `role="button"` contains real buttons. The owner must choose which control owns the row's action: (a) the row keeps the click and the inner buttons move out of it, (b) the row becomes a plain container and a visible “Open” button carries the action, or (c) the row keeps the click and the inner buttons are removed. Each changes the click contract.
- **Practice `:297-303`** — 21 `aria-pressed` buttons plus a duplicate `<select>` drive one exclusive choice. Owner must say whether the `<select>` stays (then the chips become a listbox with one tab stop) or goes (then the chips become a radio group).
- **Study workspace `:2402-2445`** (drag-only moves) — owner must choose whether an Edit date field is added for moves (it changes how a move is represented and undone). The canvas itself is no longer a decision: it is a focusable `group` with focusable blocks (1.309.0).
- **Practice `:2408-2440`** — right-click / 550 ms long-press cancel has no keyboard path. Owner must choose the keyboard equivalent (context-menu key, Delete, or a per-block menu button).
- **Reference `:344-355`** — the section `<select>` and the tab strip write the same state. Owner must say which one goes (or that the select becomes the only switcher).
- **Reference `:2816-2834`** — periodic table `gridcell` buttons override the button role. Owner must choose a real grid (rows/headers) or plain buttons in a labelled group.
- **Web browser `:198-212`** — listbox restructure: owner must choose whether the close control moves outside each option and whether closing keeps an undo; then a rendered check at 1280 and 390 confirms the strip still fits.
- **Web browser `:264-266`**, **Timed test `:232`/`:779-790`**, **Pomodoro `:69-70`**, **Today `:658`**, **Table dock `:33-40`** — destructive or session-ending actions need a confirm/undo, which sets what “undo” restores (history, a submitted test, a focus session, played minutes). Owner decision.
- **Review sidebar `:103`** — grade/Postpone remove the row they were pressed on; owner must choose the focus destination (next row, section heading, list start).
- **Timed test `:243`** — the auto-advance pacing is the owner's. (Practice's module-over pacing was settled in 1.309.0 as wait-for-Continue.)
- **Insights `:860`, `:937`, `:1036`** — `<a>` without `href` needs Obsidian `openLinkText`, which changes the click contract. Owner decision.

### Live checks (need a rendered Obsidian window at a named size)

The sitting-down version of this list is [docs/render-pass.md](render-pass.md):
the six windows in the order you would open them, and for each row the number
that decides it.

- **300 px sidebar:** Calendar week grid (`:186-230`), Table dock button height (`styles.css:13536-13539`). The Review/Insights stats rows (`styles.css:9868`) and the analytics scroller (`:101`) closed in 1.309.1 (rows stack at 360/320 px; the strip focus stop was measured at 390 px).
- **390 px phone:** Practice pause/resume target (`:1223-1237`), Cards bulk checkbox (`:566-578`), Calendar/Review/Local-events other-month `opacity: .45`, eliminated-choice fade (`styles.css:15605-15612`), agent toolbar icons (`styles.css:14398-14412`), browser toolbar 28 px (`:185`).
- **Contrast samples:** Local events `--text-on-accent` over a user-chosen event colour (`:229`), Pomodoro transform fill (`styles.css:9305-9308`). The study heatmap 12 px cells (`styles.css:9294`) closed in 1.309.1 as a **24 × 24** target.
- Each needs the measured rectangle or ratio at that width before it can be called fixed.

### Code-only queue (no outside blocker; the exact edit is named)

Each section's own heading is authoritative: where a bullet here and its section
disagree, the section wins. The Practice, Study workspace and Import entries were
re-read against their source at 1.308.12 and now say what is actually left:

- **Today:** every row in this bullet is Fixed this pass — see the Today section.
- **Practice:** settled — no code-only row is open. The named filter chips and their `for` labels, the module-over status, `role="timer"` on both countdowns, the named fields with `…`/`autocomplete="off"` and the two tab strips all shipped in 1.308.0 and still hold (see the Practice section). What remains there is Blocked: the 21 chips with the duplicate `<select>`, the 22 px pause target and the eliminated-choice fade.
- **Study workspace:** settled — its six deletes carry names and `deleteWithUndo`, the section strip is a `role="tablist"`, the time-grid cell names its visible duration, and the generated fields are tied to their labels (see its section). Blocked: the 21 tabs with the duplicate `<select>` and the drag-only date move. The timeline canvas, long-press cancel and resize grip are Fixed in 1.309.0 (`tests/timeline-keyboard.test.js`).
- **Reference:** every item in this bullet is Fixed except the `Intl.NumberFormat`/tabular half of `:3028`, which stays Blocked on the locale seam — see the Reference section.
- **Cards:** `aria-pressed` on the deck/course/quality chips (`:531-541`, `:713-724`), the visible word in the “Fix” label (`:686-690`), one name for the answer textarea (`:1316-1321`), a dictation label that follows the text (`:1331-1337`), linked hints and `title` on truncated titles (`:471-475`).
- **Review sidebar:** `aria-pressed` on List/Calendar (`:97-104`), `for`/`aria-labelledby` on the three fields (`:145-166`), `deleteWithUndo` on “Remove from review” with its own restored-state test (`:270-274`), the stat explanations moved out of `title` (`:126-133`).
- **Review calendar:** `Intl` weekday/month names (Blocked, `locale-seam`), a live region for the day panel (Blocked, `persistent-live-region`).
- **Calendar:** `Intl` month/weekday/day headings (Blocked, `locale-seam`), a live region for the 30 s countdown (Blocked, `announce-cadence`).
- **Local events:** `for`/`aria-labelledby` on the event form (`:50-53`, `:64-88`), `Intl` month/day names (Blocked, `locale-seam`).
- **Agent:** live status/results for vault search (`agent-view.js:1282-1320`), `aria-pressed` on “Show archived” (`chat-panel.js:1424-1429`), selected conversation tab state (`agent-view.js:627-648`), the Enter hint moved out of `title` (`chat-panel.js:368-376`), `…` and search-text preservation (`agent-view.js:137`, `:1312`), `autocomplete="off"` (`chat-panel.js:1416-1420`, `:1456`).
- **Web browser:** `inputmode="url"`/`autocomplete="off"` on the address field (`:171-174`), the private-tab note tied to its `role="note"` hints (`:246-252`).
- **Insights:** `aria-pressed` on the Overview field chips (`:346-352`), `role="img"` with a text alternative and a hidden legend on the 84-cell heatmap (`:328-336`), the legend/mastery `title` repeats (`:316-318`, `:320-330`), `progressbar` on the course meters (`:600-610`), `aria-expanded` on “Show all” (`:1044`), heading/list structure in the error log (`:1018-1030`).
- **Analytics embed:** settled — every row in this bullet is Fixed, including the 26-week scroller (`:101`), which was measured at 390 px in 1.309.1 (named focus stop, 304 px box for 387 px of content, 0 tabbable days). The heatmap's role and text alternative (`:105-107`) closed in 1.309.0.
- **Study statistics:** settled — the headers, the three tables, the future-cell path, `selectedHeatDay` and the KPI casing are Fixed (1.308.x–1.309.0), and the last two live-render rows closed in 1.309.1: the heatmap cells are **24 × 24** targets and the **360 px floor** resets under 460 px (rows stack at 360/320 with no clipping). Pinned by `tests/heatmap-target.test.js`.
- **Assignments:** task context in the repeated row actions (`:232-243`), a count/empty announcement on filter change (`:130-132`), separators in the summary (`:67-72`).
- **Timed test:** navigator names carrying answered/flagged state (`:759-767`), a status line at the section boundary (`:243`), `h2` page titles (`:313`, `:913`), the setup fields grouped (`:138-152`), a per-minute clock announcement (`:116`), the disabled Remove explanation (`:362`).
- **Import window/dialog:** settled — the panel is a named, focusable region and reopening returns focus (1.308.10), and both bars are named progress readings, failures are announced, and the review count, long titles, queue button and overnight option read on screen (1.308.11). The window is deliberately **not** routed through `QtModal.open()`: the panel outlives its popout and closing a window must not cancel a running import, so the panel carries the name and focus itself (see the Import window section). All three former Blocked rows were settled in 1.309.0: the disclosure stays (owner chose (a), pinned by `tests/import-stop-disclosure.test.js`), Start focuses the running heading (pinned in `tests/import-dialog-a11y.test.js`), and the shimmer measures static under reduced motion. Nothing in this section is open.

## Established conversion

The conversion used by every focused pane above is now the project's model, and
the rows it covers are: Today, Review calendar, the timed test, Insights,
Reference (frame and section switch), the Web browser (painted chrome and tab
strip), the Advanced Tables dock, Study workspace (fingerprint only), Calendar,
Local events and the three day strips. Mount the frame once, then paint into it
through `render(focusKey)`/`paint()` with the shared `focusin` fingerprint from
`src/view-helpers.js`, patch in place where the shell must survive, restore the
`scrollTop` the pane already tracks, and give a rebuilt cell an explicit claim
key (`claimFocus`, `_focusKey`, `month:`/`week:`/`agenda:`/`tab:<id>`) when the
pressed control is replaced or its name changes. A pane that replaces only its
list may paint the list and leave the frame mounted; a pane whose whole shell
changes still restores the fingerprint after painting.

## Cross-cutting findings

1. **Full re-render as the update model** — the single biggest source of P1s
   (Practice, Study workspace, Study tools, Reference, Calendar, Local events,
   Review sidebar/calendar, Exam, Insights, Table dock, Today, Hub, Cards,
   Pomodoro). **Blocked** `interaction-model` for the panes outside this pass;
   the reference pattern is now proven several ways: Focus day's
   `refreshTimer` + `render(focusKey)`/`claimFocus`, the task list's paint +
   scroll restore, the Study tools tablist with claimed focus, the shared
   focusin fingerprint (Study workspace, Today, Review calendar, Calendar,
   Local events, the timed test, Insights, Reference and the table dock), a
   mount-once frame with a patched tab strip (the Web browser, Reference) and
   patch-in-place ticks (Today, Pomodoro, the Review sidebar strip). The
   remaining conversions need a new model, not a repaint: the Web browser's
   listbox restructure, real `<button>` grid cells (Calendar, Review calendar and
   Local events all still draw focusable divs, and the button chrome needs a
   rendered check) and the canvas interactions. The day grids' keyboard model is
   settled: one tab stop per strip, arrows moving it, and an explicit claim key
   ahead of the fingerprint.
2. **`is-selected` / `is-active` / `mod-cta` as the only selection state** —
   **Fixed** where this pass touched: task-list row tags and filter chips,
   Study tools tabs (`aria-selected` + tabpanel), the Recent files pin
   filter, the Assignments and Local events filters and the browser's bookmark
   star (`aria-pressed`). **Blocked** `interaction-model` for Practice, Exam,
   Reference, Cards, Insights, Review calendar and Calendar, where the class is
   still the only state the paint reads.
3. **`opacity` dimming** for other-month cells and completed rows — **Blocked**
   `live-render`: the replacement ink has to be measured per theme; the task
   list's completed rows (normal ink plus strikethrough) are the precedent.
4. **`--qt-text-faint` at `:root`** bypassed the readable muted remap —
   **Fixed** earlier in this audit inside `.qt-root`.
5. **Hardcoded English date vocabulary** — **Fixed** in Focus day
   (`focusMonthLabel`/`focusWeekdayLabels`), the task list (due pills) and
   Recent files (`Intl.RelativeTimeFormat`), and the Study tools goal/lecture
   dates. **Blocked** `pane-pass` for the Calendar model, Local events, Review
   calendar and the raw ISO labels elsewhere (Today, Exam, embed).
6. **Pointer-only interactions**: day-timeline canvas, drag-to-reschedule,
   right-click/long-press cancel (WCAG 2.5.7) — **Blocked**
   `interaction-model`, with the reschedule Edit field additionally
   `product-decision`.
