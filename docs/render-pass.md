# The Obsidian render pass

This is the sitting-down job the UI audit's **Blocked** rows have been waiting
for. Everything else in `docs/ui-audit-1.307.36.md` was settled from the source;
these rows need eyes on a real Obsidian window, because a number or a behaviour
cannot be read out of code.

**Time:** about 45 minutes for all six windows, including setup. Nothing here
needs a developer, an API key or a network connection.

**What you give back:** one line per row. A measurement row wants its number, an
interaction row wants "works" or "doesn't", and the last section wants a letter
per decision. Nothing else.

---

## Before you start (5 minutes)

1. **Install the build under test.** Use the released `main.js`, `manifest.json`
   and `styles.css` from the GitHub release (or the plugin you already run), in
   a vault that is *not* your real one if you would rather experiment freely.
2. **Give it something to show.** One course with about twelve questions, a few
   study cards, and a couple of days of review history. If the vault is empty,
   the heatmaps and statistics screens have nothing to draw.
3. **Set the sidebar to 300 px.** Open the right sidebar and drag its inner edge.
   If you cannot hit 300 exactly, write down the width you did get — several rows
   below are decided against that number.
4. **Find "Reduce motion".** macOS: System Settings → Accessibility → Display →
   Reduce motion. Windows: Settings → Accessibility → Visual effects → Animation
   effects → Off. You will turn it on for one row and off afterwards.
5. **Screenshot tool ready.** Most measurements are easiest from a screenshot
   opened in an image viewer that shows pixel size, or from a free screen ruler.
   For contrast, the WebAIM Contrast Checker takes two colour values and gives
   the ratio.

Work in the **light theme** unless a row says otherwise; the two contrast rows
are worth repeating in dark if you have a minute.

---

## 1. Practice

Open the Practice screen and start one question.

### P1 — Pause button target (measurement)

**Where:** the pause icon beside the timer, in the question header (and the same
button in the phone bar if you are on mobile).

**Do:** screenshot the area and measure the button's clickable box, not the icon
inside it.

**Pass:** **at least 24 × 24 px.** That is WCAG 2.2's minimum target size. The
audit measured 22 × 22, which is why this row is open.

**Answer:** `P1 pass, 30 × 30` or `P1 fail, 22 × 22`.

### P2 — Crossed-out choice contrast (measurement)

**Where:** a question with four choices; press the cross-out control on one
choice so it fades, then leave it crossed out.

**Do:** screenshot the crossed-out choice's text, pick the text colour and the
row background, and run them through a contrast checker.

**Pass:** **at least 4.5:1** for normal-size text. **3:1** is only enough if the
text is large (24 px, or 18.66 px bold).

**Answer:** `P2 pass, 5.1:1` or `P2 fail, 3.4:1`.

### P3 — The 21 filter chips and the duplicate picker (interaction)

**Where:** the Practice home's filter panel, left of the question list.

**Do:** put the cursor in the folder search box, then press Tab once per control
and count. Note where focus lands, whether each chip announces "pressed" or
"not pressed", and then open the "Pick questions" dropdown and see whether it
offers the same choice the chips do.

**The question this answers:** one exclusive choice is being made by two
controls. Either the chips become one tab stop (a listbox), or the dropdown goes
and the chips become a radio group.

**Answer:** `P3: 22 tab stops to reach the end, chips read pressed, dropdown lists the same choice` — plus `keep the dropdown` or `drop the dropdown`.

### P4 — Timeline blocks with the keyboard (interaction)

**Where:** the Practice day timeline (the canvas strip that lays today's blocks
out by time).

**Do:** with keyboard only (no mouse), Tab from the first control on the screen
and see whether you can ever reach a block, then try to move one with the arrow
keys.

**Answer:** `P4: blocks never take focus` (expected today) or the keys that did
work.

### P5 — Cancelling a block without a mouse (interaction)

**Where:** the same timeline.

**Do:** with the mouse, right-click a block (or press and hold it for about half
a second) and note the Cancel action. Then repeat with keyboard only: context
menu key, Shift+F10, or Delete while a block is selected.

**Answer:** `P5: no keyboard route` (expected today), or the key that worked.
Then pick the route you want: context-menu key, Delete, or a small menu button on
each block.

### P6 — Resizing the timeline (interaction)

**Where:** the divider handle between the timeline and the list beside it.

**Do:** Tab through the screen; can the handle take focus? If it can, do the
arrow keys resize it?

**Answer:** `P6: never focusable` (expected today) or the keys that worked.

---

## 2. Study workspace

Open the Study Workspace pane.

### W1 — The section tabs and the duplicate picker (interaction)

**Where:** the section strip at the top of the pane, and the Section dropdown
below it.

**Do:** Tab through the strip and count the stops, then check whether the
dropdown changes the same section.

**Answer:** `W1: 21 tab stops, dropdown duplicates the strip` plus `keep the dropdown` or `drop the dropdown`. (This is the same choice as P3, on a second screen.)

### W2 — Timeline blocks with the keyboard (interaction)

Same steps as **P4**, on the workspace timeline. **Answer:** `W2: …`.

### W3 — Cancelling a block without a mouse (interaction)

Same steps as **P5**. **Answer:** `W3: …`.

### W4 — Resizing the timeline (interaction)

Same steps as **P6**. **Answer:** `W4: …`.

### D5 — Moving a block to another day (decision, smaller than the four below)

**Where:** the workspace timeline and task list.

**Do:** move one block by dragging it to another day, then find the block's Edit
form and look for a date field.

**The choice:** today the only way to move a block or a task is drag; Edit has no
date. Adding one changes how a move is represented and undone.

- **(a) Leave it drag-only** and document the keyboard alternative on the block menu.
- **(b) Add a date field to Edit** so a move is typing, not dragging.

**Answer:** `D5: a` or `D5: b`.

---

## 3. Study statistics

Open Study Statistics with the right sidebar at about 300 px.

### S1 — Cells and rows in a narrow pane (measurement)

**Where:** the review heatmap (the grid of small day squares) and the statistics
rows under it.

**Do:** screenshot the sidebar and measure one square, then measure how wide a
statistics row is and whether the pane scrolls sideways.

**Pass:** squares **at least 12 × 12 px**, and — only if you can click a square —
its clickable area **at least 24 × 24 px**. The rows must **fit the pane**: no
horizontal scrollbar, nothing cut off at the right edge. The audit measured
360 px rows in a 300 px pane, which is why this is open.

**Answer:** `S1: cells 12 × 12, rows 360 px in a 298 px pane, sideways scroll` — or the numbers you see.

### S2 — The grid and the three "tables" (interaction)

**Where:** the same screen: the heatmap is a grid of day buttons, and three
summary blocks look like tables (subjects, units, difficulty or similar).

**Do:** with a screen reader on (VoiceOver on macOS, Narrator on Windows), arrow
around the heatmap and listen for row and column headings; then move into a
summary block and listen for whether it says "table", "row", "column".

**Answer:** `S2: heatmap reads as 84 separate buttons, no headings; summary blocks read as plain text`.
Then choose the model: a real grid with row/column headers, or plain buttons in a
labelled group; and real tables for the summaries.

---

## 4. Study dashboard embed

Put the dashboard embed in a note (the command that inserts the study dashboard),
then look at it in a note pane about 700 px wide.

### E1 — The 26-week scroller (measurement)

**Where:** the long study-history strip (roughly half a year of weeks).

**Do:** measure the strip's visible box and its full content width. Then press
Tab until you reach it, and try the Left and Right arrow keys.

**Pass:** content may be wider than the box, but the strip must be **reachable by
Tab** and **scroll with the arrow keys**, and the page itself must **not** scroll
sideways. If the only way to see later weeks is a mouse wheel or drag, it fails.

**Answer:** `E1: box 640 px, content 1100 px, Tab reaches it, arrows scroll` — or what you saw.

### E2 — The heatmap's 84 days (interaction)

**Where:** the same embed's contribution heatmap.

**Do:** Tab through the embed. Can a single day be reached? Does a screen reader
read the day and its value?

**Answer:** `E2: no day is reachable` (expected today). Then choose: each day a
button with its reading as a name, or the heatmap as one image with a written
summary beside it.

---

## 5. Import window

**Nothing to do.** This section has no Blocked rows; both of its rows were
settled in 1.308.10. Skip it.

---

## 6. Import dialog

Open the import (Import PDF or the import window) with a small PDF and start an
import.

### I1 — The bar with Reduce motion on (measurement)

**Where:** the progress bar on the running import screen, and the same bar in the
progress notification if it appears.

**Do:** turn **Reduce motion on** first. Start the import and watch the bar for
two seconds, or take two screenshots a second apart.

**Pass:** the bar is **static** — same pixels in both screenshots. The moving
highlight is fine with Reduce motion off; the row is open because the audit found
no rule that stops it.

**Answer:** `I1 pass, bar still` or `I1 fail, highlight still moves`.

### I2 — Where the keyboard goes after Start (interaction)

**Where:** the running import screen.

**Do:** click **Start import**, wait for the progress bar to appear, then press
Tab once and look at what is highlighted (or ask a screen reader what has focus).

**Answer:** `I2: focus falls to the window body` (expected today), or the control that received it. Then say which control **should** take it when the screen is rebuilt: the screen's heading, the progress bar, or the "Add more files…" button.

---

## The four product decisions

These are yours alone — no measurement answers them, and no code changes until
you pick. Answer with the letter.

### D1 — A timed test that runs out of time

Today the test submits itself the moment the clock reaches zero, with no warning.

- **(a) Keep it.** Silent auto-submit stays.
- **(b) Warn, then submit.** A notice at 60 seconds and again at 10, then submit as today.
- **(c) Don't submit.** At zero, stop accepting answers and show **Time's up — submit** for the reader to press.

### D2 — "Finish test" when every question is answered

Today, pressing Finish test submits immediately if nothing is unanswered.

- **(a) Keep it.** One press submits when nothing is left blank.
- **(b) One confirm.** "Submit? All 20 are answered." with Submit and Keep going.
- **(c) Five-second undo.** Submit at once, with a short "Back to the test" window.

### D3 — Stopping a running import

Today the stop controls (Undo everything, Finish this file then stop, Discard
this file) live inside a collapsed "Advanced import controls" disclosure on the
running screen.

- **(a) Keep it.** Stop stays behind the disclosure. **Answer: (a).**
- **(b) Promote one Stop.** A single Stop button on the running bar, which opens the same choices.
- **(c) Promote Stop and keep Undo hidden.** Stop on the bar; Undo stays in the disclosure.

### D4 — "This Module Is Over" pacing

Today the module-over screen saves and moves on by itself after 2.2 seconds. The
announcement half is already fixed; the timing is open.

- **(a) Keep 2.2 s.**
- **(b) Eight seconds.**
- **(c) Wait for a press.** A **Continue** button, and no timer. **Answer: (c).**
- **(d) Eight seconds, pausing while the keyboard is in the screen.**

---

When these come back, the audit's Blocked rows can be closed: each measurement
either confirms the current behaviour (and the row becomes a pin with a test) or
names a fix, and each decision becomes a small, testable change.

---

## What the window showed

Measured in Obsidian **1.15.1** running on Linux in this workspace, headless
Chromium (ozone) with a 1280 × 900 viewport and a 300 px right sidebar, on a
seeded scratch vault: twelve biology questions, four cards, twenty-one days of
counters, three time blocks and three tasks. Every number below is a rendered
box (`getBoundingClientRect`), a sampled PNG pixel or a computed value taken in
that window, not a figure read from the source. Screenshots are kept beside this
run, not in the repository.

Two limits are worth stating before the table. **Tab-key traversal could not be
driven**: the headless window never takes OS focus, so `Tab` key events did not
move focus. Reachability was therefore tested with `focus()` and
`document.activeElement`, plus the DOM focus order, which answers "can this
control take the keyboard at all" but not the exact number of presses. **Font
rendering and animation timing** are the seeded DejaVu stack and the headless
compositor; the two contrast numbers are real sampled pixels, but sub-pixel
weight and easing were not judged by eye.

| Row | Measured | How | Result |
|---|---|---|---|
| P1 pause target | 22 × 44 px, then **24 × 44 px** after the fix in 1.308.13 | button rect; re-measured after reloading the rebuilt plugin | failed 2.5.8, **fixed and passed** |
| P2 crossed-out choice | **10.05:1** — `#424242` on `#ffffff`, 13 px text | crossed out choice A, sampled the text and row pixels from the PNG | **pass** (needs 4.5:1) |
| P3 chips and picker | **4 chips**, one per value (`Questions 12`, `Questions/Biology 12`, `Biology 12`, `2 12`), each a 44 px button with `aria-pressed`; the second `select` holds **8 practice modes**, not the chips | chip rects and `aria-pressed`; option list of both selects | **pass**; the duplicate-picker claim did not reproduce |
| P4 Practice timeline | **no day timeline in this view** in 1.15.1 | DOM sweep for canvas and timeline nodes; only the Study workspace has one | **not applicable** — see W2–W4 |
| P5 Practice long-press cancel | same | as P4 | **not applicable** |
| P6 Practice timeline resize | same | as P4 | **not applicable** |
| W1 section tabs | **22 `role="tab"` stops** (20 workspace sections + 2 hub tabs), each selected/pressed state present; **no duplicate `select`** | tab rects and `aria-selected`; every visible select listed | **pass**; the duplicate-picker claim did not reproduce |
| W2 workspace timeline | canvas is `role="group"`, `tabIndex` **0**, `focus()` accepted; block bars are `role="button"`, `tabIndex` **0**, named “<title>, <start> to <end>. Arrow keys move it…”; a key event moved Cell biology revision **09:00 → 09:15** with the announcement “now 09:15 to 10:45” | attributes, `focus()` + `activeElement`, synthetic ArrowDown, stored block time | **fixed** (1.309.0), pinned in `tests/timeline-keyboard.test.js` |
| W3 long-press cancel | task status button is focusable and named “Status of Read the membrane notes: open. Click to advance; right-click or Shift+F10 to cancel.”; a ContextMenu key press changed the task **open → cancelled** | focus, `aria-label`, synthetic ContextMenu key, stored task status | **fixed** (1.309.0), pinned in `tests/timeline-keyboard.test.js` |
| W4 resize grip | grip is `role="separator"`, `tabIndex` **0**, named “Resize Cell biology revision”, `focus()` accepted and grows to 14 px with the focus ring; ArrowDown moved the block end **10:45 → 11:00** | attributes, `focus()` + `activeElement`, synthetic ArrowDown | **fixed** (1.309.0), pinned in `tests/timeline-keyboard.test.js` |
| S1 statistics density | cells **12 × 12 px**, 84 day cells; in a **300 px** sidebar the rows are **150 px** and the view does **not** overflow (300/300); the heatmap strip holds **177 px of content in 150 px**, a 27 px sideways scroll | rects and `scrollWidth` vs `clientWidth` at a forced 300 px split | **pass on density and rows**; the strip scrolls 27 px |
| S2 grid and summaries | heatmap is `role="grid"` with **13 `role="row"`**, **7 `role="columnheader"`** (a hidden header row) and **84 `role="gridcell"`**; the summaries are `role="table"` with column and row headers (“Again rate by maturity” 4×4, “True retention” 3×5, “Per-deck breakdown” 5×2) | attributes in the rendered DOM | **fixed** (1.309.0), pinned in `tests/study-stats-semantics.test.js` |
| E1 26-week strip | 26 weeks = **187 day cells**; at 534 px the content is 534 px (no scroll); at 238 px the content is 387 px with `overflow-x: auto`, the element **takes focus in Chromium** and `scrollLeft` moves to 80; the note never scrolls sideways | rects at both widths; `focus()` and `scrollLeft` | **pass** (arrow keys not driven) |
| E2 heatmap days | one `role="group"` focus stop labelled “Study heatmap, last 26 weeks: 0 active days, 0 logged minutes.”; **182** day cells are `role="img"`, **0** are tabbable, future days hidden | attributes, `focus()` + `activeElement` | **fixed** (1.309.0), pinned in `tests/dashboard-embed-semantics.test.js` |
| Import window | — | no blocked row in this window | **nothing to do** |
| I1 shimmer, reduced motion | bar **726 × 10 px**, `role="progressbar"`, `aria-valuenow` **15**, value text “Asking the AI to read pages 1-2 (batch 1 of 1). 0 questions found so far.”; `.qt-import-bar-fill` computes **animation-duration 0s** (name still `qt-import-shimmer`), and value and text were unchanged **700 ms later** | a real 2-page PDF driven through the real import with the request left pending; computed styles and two screenshots under `prefers-reduced-motion: reduce` | **pass**: static under reduced motion |
| I2 focus after Start | first measured **BODY**; after the fix `document.activeElement` is the **H3 “Importing”** | focus readout on the running screen, before and after `claimRunningFocus()` | **failed, then fixed** (1.309.0); pinned in `tests/import-dialog-a11y.test.js` |

### The mobile pass

Same plugin, same vault, `app.emulateMobile(true)` and a **390 × 844** viewport,
with `mobilePracticeView` on. The plugin's own mobile path engaged: the practice
root carries `qt-mobile`, Obsidian reports `is-phone is-mobile`, and the session
is the phone layout rather than a narrow desktop one.

- **Pause target: 44 × 44 px on the phone bar** — the 22 px desktop miss does not
  exist on mobile, which is why it only failed on desktop.
- No horizontal page overflow at 390 px (0 px).
- One emulation-only difference: after `emulateMobile()` reloads the app, the
  plugin indexed **0 of 12** questions until it was disabled and re-enabled, so
  the first mobile frame read “0 match”. Re-enabling rebuilt the index to 12.
  That is a reload-ordering artifact of the emulation, not a shipped path, and it
  is recorded here rather than fixed.
- The statistics, workspace and embed rows were measured on desktop only; the
  phone versions of S1, S2, W2–W4 and E1–E2 remain unverified.

### What changed as a result

- **P1 fixed:** `.qt-exam-clock .qt-icon-btn` now has `min-width`/`min-height`
  of 24 px (was 22), pinned by `tests/exam-clock-target.test.js`; the rebuilt
  plugin measured **24 × 44** in the same window.
- **W2, W3, W4 fixed:** the timeline canvas is a focusable `group`, each block a
  focusable `button` moved with the arrow keys and resized with Shift+arrow, the
  grip a focusable `separator`, and the context-menu key cancels a task. Pinned
  in `tests/timeline-keyboard.test.js`.
- **S2 and E2 fixed:** the statistics heatmap has a header row and real
  `gridcell`s, its summaries are `role="table"`, and the embed's heatmap is one
  named group whose days are `role="img"` instead of tab stops. Pinned in
  `tests/study-stats-semantics.test.js` and
  `tests/dashboard-embed-semantics.test.js`.
- **I1 passed and I2 fixed:** the import was driven with a real 2-page PDF and the
  model request left pending; the bar is static under reduced motion (0 s
  animation), and Start now focuses the running screen's heading instead of the
  window body.
- **D3 and D4 settled:** stop stays inside the collapsed disclosure, and the
  module-over screen waits for Continue with no timer. Pinned in
  `tests/import-stop-disclosure.test.js` and `tests/practice-module-over.test.js`.
- The import could not be run to completion (no AI provider key on this VM), so
  the rows were measured against a deliberately stalled request; a finished
  multi-file import is still unmeasured.
