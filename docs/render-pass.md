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

- **(a) Keep it.** Stop stays behind the disclosure.
- **(b) Promote one Stop.** A single Stop button on the running bar, which opens the same choices.
- **(c) Promote Stop and keep Undo hidden.** Stop on the bar; Undo stays in the disclosure.

### D4 — "This Module Is Over" pacing

Today the module-over screen saves and moves on by itself after 2.2 seconds. The
announcement half is already fixed; the timing is open.

- **(a) Keep 2.2 s.**
- **(b) Eight seconds.**
- **(c) Wait for a press.** A **Continue** button, and no timer.
- **(d) Eight seconds, pausing while the keyboard is in the screen.**

---

When these come back, the audit's Blocked rows can be closed: each measurement
either confirms the current behaviour (and the row becomes a pin with a test) or
names a fix, and each decision becomes a small, testable change.
