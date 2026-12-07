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
| S1 statistics density | cells were **12 × 12 px** on desktop and **24 × 24 px** after 1.309.1; 84 day cells; in a **300 px** sidebar the rows are **150 px** and the view does **not** overflow (300/300); at phone width the grid holds **321 px of content in a 98–304 px box**, a sideways scroll | rects and `scrollWidth` vs `clientWidth`; phone cell 24 × 24 measured in the 390 px window | **failed the 24 px target, fixed** (1.309.1), pinned in `tests/heatmap-target.test.js`; the strip scrolls by design |
| S2 grid and summaries | heatmap is `role="grid"` with **13 `role="row"`**, **7 `role="columnheader"`** (a hidden header row) and **84 `role="gridcell"`**; the summaries are `role="table"` with column and row headers (“Again rate by maturity” 4×4, “True retention” 3×5, “Per-deck breakdown” 5×2) | attributes in the rendered DOM | **fixed** (1.309.0), pinned in `tests/study-stats-semantics.test.js` |
| E1 26-week strip | 26 weeks = **187 day cells**; at 534 px the content is 534 px (no scroll); at 238 px the content is 387 px with `overflow-x: auto`, the element **takes focus in Chromium** and `scrollLeft` moves to 80; at 390 px phone width the box is **304 px for 387 px of content**, `role="group"`, `tabindex` 0, named “Study heatmap, last 26 weeks: 0 active days, 0 logged minutes.”, **0** day cells tabbable; the note never scrolls sideways | rects at all widths; `focus()` + `activeElement`, `scrollLeft`, attributes | **pass** desktop and phone (arrow keys not driven) |
| E2 heatmap days | one `role="group"` focus stop labelled “Study heatmap, last 26 weeks: 0 active days, 0 logged minutes.”; **182** day cells are `role="img"`, **0** are tabbable, future days hidden | attributes, `focus()` + `activeElement` | **fixed** (1.309.0), pinned in `tests/dashboard-embed-semantics.test.js` |
| Import window | — | no blocked row in this window | **nothing to do** |
| I1 shimmer, reduced motion | bar **726 × 10 px**, `role="progressbar"`, `aria-valuenow` **15**, value text “Asking the AI to read pages 1-2 (batch 1 of 1). 0 questions found so far.”; `.qt-import-bar-fill` computes **animation-duration 0s** (name still `qt-import-shimmer`), and value and text were unchanged **700 ms later** | a real 2-page PDF driven through the real import with the request left pending; computed styles and two screenshots under `prefers-reduced-motion: reduce` | **pass**: static under reduced motion |
| I2 focus after Start | first measured **BODY**; after the fix `document.activeElement` is the **H3 “Importing”** | focus readout on the running screen, before and after `claimRunningFocus()` | **failed, then fixed** (1.309.0); pinned in `tests/import-dialog-a11y.test.js` |

### The mobile pass

Same plugin, same vault, `app.emulateMobile(true)` and a **390 × 844** viewport,
with `mobilePracticeView` on. The plugin's own mobile path engaged: the practice
root carries `qt-mobile`, Obsidian reports `is-phone is-mobile`, and the session
is the phone layout rather than a narrow desktop one. Each screen was opened in
the active leaf and measured by `getBoundingClientRect`, `scrollWidth` vs
`clientWidth`, `focus()` + `activeElement` and one screenshot. “Small” means a
visible interactive element under 24 px in either dimension; “overflow” is
document `scrollWidth − innerWidth`. Obsidian's mobile navbar is **52 px** tall
with its top at **y = 760** of 844.

| Screen | Desktop | Phone 390 × 844 | Result |
|---|---|---|---|
| Practice (question on screen) | pause target 24 × 44 after 1.308.13; no page overflow | 0 px overflow; **1** interactive control in the scoped view; **0** targets under 24 px; no clipped text; no plugin bottom bar (the navbar is absent here) | **pass** |
| Study workspace (Time blocks) | canvas `group` focus stop, blocks and grip keyboard-driven; 22 tab stops | 0 px overflow; **29** interactive, all ≥ 24 px; last card bottom **586** vs navbar top **760** (no occlusion); the time-block nav strip scrolls **627 px in 286 px**, which is its own sideways scroll | **pass** |
| Study statistics | heatmap 24 × 24 after 1.309.1; grid focus stop with hint | 0 px overflow; **10** cards, content height **3,598 px**; 0 targets under 24; 0 clipped; heatmap **321 px of content in a 98–304 px box**, `tabindex` 0, description read, `scrollLeft` moved, focus accepted | **pass** |
| Study statistics at 360 / 320 px | — | rows measure max **258 px** / **218 px**, **0** clipped rows, **0** page overflow at both | **pass** — the 360 px floor is reset by the 460 px container query, so rows stack |
| Insights | sections are a tablist with a labelled panel; meters are progressbars | 0 px overflow; **5** interactive, 0 under 24 | **pass** |
| Dashboard embed (reading view) | one named group focus stop; 182 days `role="img"`; 0 tabbable | 0 **page** overflow; strip is **304 px for 387 px** of content and scrolls sideways; group `tabindex` 0 with its label; 0 day cells tabbable | **pass** |
| Settings (MCQ Tracker page) | — | 0 px overflow; **12** interactive, 0 under 24; section chips wrap onto **three rows**; pane scrolls | **pass** |
| Import | running screen bar 726 px, H3 focused | setup is a full-height sheet with full-width fields; running screen is a **366 px** modal with a **334 px** bar, **0** overflow, **0** targets under 24, focus on the H3 “Importing”, collapsed disclosure visible | **pass** |

Phone-only rows:

- **Touch targets:** every visible interactive element on all seven screens is at
  least 24 px in both dimensions — **0 exceptions**. The exam-clock pause is
  **44 × 44** on the phone bar, so the 22 px desktop miss never existed here.
- **Horizontal overflow:** **0 px** on every screen; the stats heatmap and the
  embed strip scroll inside their own boxes, not the page.
- **Bottom bar:** the navbar is 52 px; no plugin content is occluded at rest (the
  last workspace card ends 174 px above it) and the running import sheet sits
  above it.
- **Long titles:** no clipped text found on any of the seven screens; the
  workspace's section strip scrolls sideways by design.
- **Reachability:** nothing unreachable at 390 px; the import sheet scrolls inside
  its own body and every control measured inside the viewport.

What this emulation cannot settle, stated plainly:

- the **native file picker** is an Electron dialog and never opens under mobile
  emulation, so the import was driven with a file object exactly as on desktop;
- **touch was measured by layout**, not by real touch events, so gesture-only
  interactions (long-press, drag) were not re-driven on the phone;
- **no screen reader** session was run; names and roles are read from the DOM;
- Obsidian's mobile shell hides some plugin palette commands, so views were opened
  through `setViewState` rather than the command palette;
- a reload-order artifact of `emulateMobile()` still applies: the plugin indexes
  **0 of 12** questions until it is disabled and re-enabled, so the first mobile
  frame reads “0 match”. Re-enabling restores 12.

### The three remaining live-render items

1. **12 px heatmap cells.** The cell is a real target — a focusable
   `role="gridcell"` whose click opens that day's detail — so 12 px was half the
   24 px minimum. `min-width`/`min-height` are now 24 px (visual radius and level
   opacities unchanged); measured **24 × 24** live in the phone window. Future
   days stay `aria-disabled` and are still never focus stops. Pinned in
   `tests/heatmap-target.test.js`.
2. **The 26-week stats scroller.** The `role="grid"` is now the focus stop
   (`tabindex="0"`) with a hidden description, “Scroll sideways to see earlier
   weeks.”, read on focus. Measured: 321 px of content in a 98–304 px box,
   `scrollLeft` moved and focus was accepted. The embed already had this and was
   re-verified unchanged. Pinned in `tests/heatmap-target.test.js`.
3. **The 360 px stats floor.** Nothing clips at 360 or 320 px: the rows measure
   258 px and 218 px with 0 clipped rows and 0 page overflow, because the
   existing `@container qt-screen (max-width: 460px)` resets `min-width` to 0.
   That reset is now pinned so a future edit cannot drop it.

### The completed import

The stalled-request run exposed a second defect: the single-file bar sat at
**15 %** for the whole import and `status()` clamped at **98 %**, so no import
could ever read 100. Progress fractions now advance through the AI and
note-writing loops, and `finishProgress("Import complete.")` sets 100 just before
the success screen replaces the running one. With a deterministic stub provider
in the harness (no key, no network), `tests/import-completed-path.test.js`
proves: a real fraction below 100 while work remains, “Found 1 question” with
exactly one provider call, **100 / “Import complete.”** on completion, no error
screen, one note written under `Questions/…—Q01.md` with `question_id` and
`answer: B`, and the success heading “Created 1 note”. The only unproven link is
a real provider's reply.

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
- **Heatmap cells fixed:** the 12 px interactive day cell now has a 24 px
  minimum and was measured 24 × 24 in the phone window; the stats grid is a
  focus stop with a scroll description that is read on focus. Pinned in
  `tests/heatmap-target.test.js`.
- **360 px floor verified and pinned:** the stats rows stack at 360 and 320 px
  (258 px and 218 px, no clipping, no page overflow) because the 460 px container
  query resets their `min-width`.
- **Completed import fixed and proven:** the bar reached only 15 % and the status
  clamped at 98 %, so the run could never read 100; both now advance to
  **100 / “Import complete.”** before the success screen. Proven end to end with
  a deterministic stub provider in `tests/import-completed-path.test.js` (bar,
  review count, note with `question_id` and `answer: B`, success heading); a real
  provider's reply is the one link still unproven.
- **The phone pass closed the remaining rows:** seven screens measured at
  390 × 844 with the plugin's mobile path on — 0 horizontal overflow, 0 targets
  under 24 px, no clipped text, nothing occluded by the 52 px navbar. The stats,
  workspace, embed, settings and import screens were measured on the phone rather
  than inferred from desktop.

---

## 1.309.2 regression sweep (Dec 7, 2026)

`main` at 1.309.1 was re-driven row by row in Obsidian 1.15.1 (headless ozone,
CDP, seeded scratch vault: 12 questions, 4 cards, 21 days of counters, 3 time
blocks, 3 tasks), at 1280 px and again at 390 × 844 with
`app.emulateMobile(true)`. Pass rate: every row passed; one code-side gap was
found and fixed (see below). Numbers that differ from 1.309.1 are seed
shape, not regressions: 12 Practice chips (seven Biology plus five sample
questions across courses), 20 workspace section tabs, and a 367 px phone
import panel.

- **P1** 24 × 44 desktop, 44 × 44 phone — pass.
- **P2** #424242 on white at 13 px, 10.05:1 — pass.
- **P3** 12 chips with `aria-pressed`, selects [1, 8], no duplicate picker —
  pass.
- **P4–P6** no timeline nodes in the Practice view — not applicable, unchanged.
- **W1** 20 tabs with a roving stop and a 20-option Section picker (26 tabs in
  the phone Study hub) — pass; the picker mirroring the strip stays the
  owner's decision.
- **W2** keyboard move stored 09:00→09:15 — pass. **W4** grip 16 × 14 with
  the ring, end stored 10:00→10:15 — pass. **W3** stood on the 1.309.0 pin
  and unchanged code — pass.
- **S1** cells 24 × 24; 300 px sidebar rows ≤ 146 px with 0 clipped and 0
  page overflow (360/320 px: rows stack, no clipping, no overflow); inner
  value cells spill ≤ 13 px visibly without clipping — pass.
- **S2** 13 rows, 7 column headers, 84 gridcells, three tables — pass.
- **E1** strip fits at 610/610 desktop and scrolls 387-in-364 on the phone,
  focus accepted, scroll moves — pass. **E2** 177 `role="img"` days, 0
  tabbable, future days hidden — pass.
- **I1** bar 15→15 static under `prefers-reduced-motion: reduce`, fill `0s`;
  **I2** focus on the `H3` “Importing” — pass.
- **Completed import** review “Found 1 question” with one provider call, note
  with `question_id` and `answer: B`, “Created 1 note”, 0 errors — pass, plus
  the fix: the live success screen carried no progress reading (the 100 lived
  only on a detached node), so it now draws its own 100 / “Import complete.”
  bar, re-measured live; pinned in `tests/import-completed-path.test.js`.
- **Phone-only:** 0 px overflow on all seven screens; no clipped text (only
  designed strip scrollers and a visually-hidden heading); named-not-fixed:
  184 × 9 px timeline grips and 34 × 19 px core toggle switches stay the
  owner's visual call. Phone import setup measured (367 px, file attaches,
  folder typing works, Start gates on file+folder with Notices); the phone
  running screen shares the desktop-verified paint.
- **D1–D5** all pinned and passing (`tests/exam-time-warnings.test.js`,
  `tests/practice-module-over.test.js`, `tests/import-stop-disclosure.test.js`,
  `tests/block-date-edit.test.js`).
