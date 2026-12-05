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

Backlog below is not fixed.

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

## Today — `src/today-view.js`, `src/hub-view.js`

- **P1** `today-view.js:51` (+ `:281-285`, `:312-315`, `:323-326`, `:596`) — every state change re-renders through `el.empty()`, dropping focus on the mastery select, day chips, attendance, resources and async grading.
- **P1** `hub-view.js:178` — `showHubTab()` calls `render()` on an already-mounted child, so switching tabs discards unsubmitted text in a child's input.
- **P2** `today-view.js:308-310` — visible label is a `span`, not associated with the select (and the select repeats it in `aria-label`).
- **P2** `today-view.js:658` — "Discard" ends a running focus session with no confirm/undo.
- **P2** `styles.css:4968`, `:4974` — `.qt-today-title` / `.qt-today-meta` have no `overflow-wrap`; long course/exam names overflow *(needs measurement)*.
- **P2** `today-view.js:76-77` — date precedes the `h2` in DOM order.
- **P2** `today-view.js:78` — 60 s count rewrite has no live region.
- **P2** `today-view.js:180`, `:181`, `:226` — three tick branches call `render()` and can wipe focus mid-interaction.
- **P2** `today-view.js:589-596` — async "Grade pending" outcome only via `Notice` (not a live region).
- **P2** `today-view.js:667` — focus-session course field: placeholder-only label, no `autocomplete="off"`.
- **P2** `hub-view.js:80-107` — tablist lacks roving tabindex, `id`/`aria-controls`, `aria-labelledby` panels and Home/End.

## Practice — `src/practice-view.js`

- **P0** `:1633`, `:1625-1628`, `:1665-1672` — `aria-pressed` set once at render and never updated on click; the true/false branch never sets it. Selection state invisible/contradictory to AT.
- **P0** `:581-641` — Submit replaces the view; focus drops to `<body>` and the verdict is never announced.
- **P1** `:1573`, `:1730-1746` — Submit is gated on confidence, but the gate is unnamed and the buttons expose no pressed state.
- **P1** `:818-828`, `:790` — filter chips: selection is class-only; field labels have no `for`.
- **P1** `:1874-1912` — question menu is `role="dialog"` without `aria-modal`, no focus move/trap/restore, Esc handled elsewhere (ends the session).
- **P1** `:1985-2000` — "This Module Is Over" auto-advances in 2.2 s, never announced.
- **P1** `:1223-1237` + `styles.css:15415` — pause/resume icon is 22×22 (under 24), and clicking it re-renders.
- **P1** `:1640-1662` — crossing out a choice re-renders; `aria-pressed` never becomes true (replaced by Undo).
- **P2** `styles.css:15605-15612` — eliminated choice fades below AA (line-through alone would do).
- **P2** `:1318-1360`, `:3282-3300` — `role="tablist"` without roving tabindex/arrow keys/`aria-controls`/`tabpanel`.
- **P2** `:812`, `:2556-2557`, `:2634`, `:3147` — `"..."` instead of `…`; several inputs lack `name`/`autocomplete`.
- **P2** `:1218`, `:1933` + `styles.css:15410` — countdown lacks `role="timer"`, label and tabular figures.

## Study workspace — `src/study-workspace-view.js`

- **P0** `:279` (+ `:1280`, `:1583`, `:1792`, `:1654`, `:1721`, `:1166`) — typing in any search/filter calls `render()`, which empties the pane on the first keystroke, so the second character goes nowhere.
- **P1** `:341`, `:351`, `:361`, `:293` — visible labels never associated with their controls (no `for`, not wrapping) across all 21 sections.
- **P1** `:297-303` — 21 `aria-pressed` buttons plus a duplicate `<select>` for one mutually exclusive choice; no tablist semantics or arrow keys.
- **P1** `:279` + ~60 render sites — focus destroyed on reveal, grade, add, delete, select.
- **P1** `:2121`, `:2141-2151` — day-timeline canvas is pointer-only; container has an `aria-label` on a roleless div.
- **P1** `:2402-2445` — moving a block/task between days is drag-only; Edit has no date field (2.5.7).
- **P1** `:2408-2440` — "right-click to cancel" / 550 ms long-press has no keyboard path.
- **P1** `:2716`, `:2773`, `:2996`, `:3118`, `:3161`, `:3626` — six deletes bypass `deleteWithUndo`.
- **P2** `:301`/`:782`/`:2060` — section tabs misuse `aria-pressed`; selected tab never scrolled into view.
- **P2** `:2141` — resize handle is a roleless, unfocusable div with an `aria-label`.
- **P2** `:2580` — grid cells' `aria-label` omits the visible duration (2.5.3); grid is divs, not a table.
- **P2** `:2716`, `:2773`, `:3118` — bare "Delete" with no row name.

## Study tools — `src/study-tools-view.js`

- **P1** `:101` — message line has no `role="status"`/`aria-live`; validation and success are silent.
- **P1** `:191-192` — labels unassociated; inputs named by a different `aria-label`.
- **P1** `:94-99` — tabs are `aria-pressed` buttons in a plain div.
- **P1** `render()` (from `:99` and every add/delete) — focus drops to `<body>`.
- **P1** `:313-325` — bulk-paste issues have no live region and silently truncate at 8.
- **P2** `:189-196` — number inputs lack `inputmode="numeric"`, `min`/`max`/`step`, `name`, `autocomplete`; negative target accepted.
- **P2** `:110` — off state goes h2-less straight to `h3`.
- **P2** `:240` — stat counts lack `tabular-nums`.
- **P2** `:315`, `:326`, `:357` — raw ISO dates instead of Intl.
- **P2** `:250-260` — "+15m"/"Done" carry no goal name.

## Reference — `src/reference-view.js`

- **P1** `:344-355` — 14 tabs selected by `mod-cta` only; no `aria-pressed`/`aria-selected`; duplicate `<select>`.
- **P1** `:349-353` (+ `:2849`, `:2964`, `:2923`, `:585`, `:1321`) — tab/choice click re-renders the shell, dropping focus.
- **P1** `:2816-2834` — `role="grid"` → `gridcell` buttons with no rows, overriding the button role; selection is border-only.
- **P1** `:2836-2852` — element search re-filters with no live region or result count.
- **P1** `:735-741` — geometry canvas is `role="application"` with no keydown handler.
- **P1** `:2882-2893` — SMILES SVG has no `role="img"`/`<title>`; errors are not live.
- **P1** `:2964-2970` (+ `:395-405`, `:2923`) — unit/calculator/subject chips mark selection with colour only.
- **P2** `:2966-2980` — converter amount has no visible label.
- **P2** `:3028` — `->` instead of `→`; `String(number)` instead of `Intl.NumberFormat`; no `tabular-nums`.
- **P2** `:2914-2924`, `:3039-3043` — formula/constant search filters silently.
- **P2** `:443-450` — keypad function keys announced literally ("s i n open paren").
- **P2** `:2790` — "Tap an element" in a desktop dock.
- **P2** — calculator/matrix/graph inputs lack `name` and `autocomplete`.

## Advanced Tables dock — `src/table-controls-view.js`

- **P1** `:100-103` — five group labels are bare spans; 18 buttons read as one flat run.
- **P1** `:93-96` — every action calls `draw()`, which empties the container; focus lost per press.
- **P1** `styles.css:13536-13539` — buttons ≈22 px tall; dock is outside `.qt-wrap` so the 44 px rule never applies *(needs measurement)*.
- **P2** `:86-90` — status line is not a live region.
- **P2** `:82` — first heading is `h4`.
- **P2** `:107` — `aria-label` duplicates visible text; arrow glyphs announced as arrows.
- **P2** `:33-40` — delete row/column sits among insert buttons with no confirmation note.

## Flashcards — `src/cards-view.js`

- **P1** `:1088-1093` — reveal re-renders, destroying the focused button; the answer is not announced.
- **P1** `:168-196` — document keydown ignores only input/textarea/select, so Space on a focused button flips the card and 1–4 rate while a control is focused.
- **P1** `styles.css:78` — `--qt-text-faint: var(--text-muted)` resolves at `:root`, bypassing the readable remap (fixed globally in this pass).
- **P1** `:566-578`, `styles.css:18530` — bulk checkbox 18×18, text not a label, ticking re-renders.
- **P1** `:531-541`, `:713-724` — deck/course/quality chips are class-only selection.
- **P1** `:686-690` — `aria-label` "Edit X" with visible text "Fix" (2.5.3).
- **P1** `:616-633` — `ensureTriage` awaits vault reads then re-renders; `closed` is never set.
- **P2** `:1316-1321` — "Your answer" label not associated; textarea has two names.
- **P2** `:1331-1337` — dictate `aria-label` never updates when text becomes "Stop dictation".
- **P2** `:471-475`, `styles.css:5241` — "Cram session"/"Cram" hints not linked; truncated titles have no `title`.

## Review sidebar — `src/review-sidebar.js`

- **P0** `:66-70` + `src/plugin.js:10081-10088`, `:1430` — same 1 s Pomodoro rebuild: focus, open dropdowns and half-typed "Extra hours" values destroyed every second (Focus day fixed; this view still needs the `refreshTimer` pattern).
- **P1** `:275` + `src/view-helpers.js:109-125` — row is `role="button"` and contains real buttons.
- **P1** `:97-104` — List/Calendar as `aria-pressed` buttons, no tablist.
- **P1** `:145`, `:155`, `:166` — three visible labels not associated; controls named differently.
- **P1** `:270-274` — "Remove from review" is immediate, no undo.
- **P1** `:103`, `:120`, `:190`, `:253` — tab/day/expand/grade/postpone rebuild the pane; focus lost.
- **P2** `:126-133` — stat explanations only in `title`.
- **P2** `styles.css:16886` — other-month cells use the faint ink alias (see global fix).
- **P2** `:167`, `:175`, `styles.css:16845` — number inputs lack `inputmode`/`name`; 28 px tall.

## Review calendar — `src/review-calendar-view.js`

- **P1** `:200-212`, `:175-187`, `:165` — month/workload/mobile cells are divs with `role="button"`; 28–31 tab stops, no arrows.
- **P1** `:197-208` — `aria-label` is the date only, so the due count is never announced; mobile zero day reads "middle dot".
- **P1** `styles.css:9257` — `.is-other-month { opacity: .45 }` fails 4.5:1 in every theme *(needs measurement)*.
- **P1** `:199-204`, `:160-163` — today/selected conveyed by border/background only.
- **P1** `:210-212`, `:181-185` — day select re-renders; focus lost.
- **P1** `:138` — "Prev" overridden by `aria-label="Previous day"` (2.5.3).
- **P2** `:6-9` — hardcoded English weekday/month arrays.
- **P2** `:218` — selected-day heading falls back to the ISO key.
- **P2** `:216-244` — day panel change not announced.

## Study agent — `src/agent-view.js`, `src/chat-panel.js`

- **P1** `chat-panel.js:2929-2937`, `:3060` — every streamed delta rebuilds all messages and forces scroll to bottom: can't read earlier text, `<details>` collapse, selection lost.
- **P1** `chat-panel.js:267` — transcript is a bare div: no `role="log"`, no label, no live region; reply start/end silent.
- **P1** `agent-view.js:1282-1305`, `:1308-1320` — vault search status/results not live.
- **P2** `chat-panel.js:1424-1429` — "Show archived" state is class-only.
- **P2** `agent-view.js:627-648` — conversation tabs marked `is-active` only.
- **P2** `styles.css:14398-14412` — toolbar icons 26×26 (passes 24, under the project's 32).
- **P2** `chat-panel.js:368-376` — Enter/Shift+Enter hint only in `title`.
- **P2** `agent-view.js:137`, `:1312` — `"..."`; `prepareQuestion` overwrites typed search text.
- **P2** `chat-panel.js:1416-1420`, `:1456` — text inputs lack `autocomplete="off"`.

## Web browser — `src/web-browser-view.js`

- **P1** `:198-212` — `role="tablist"`/`tab` with no `tabpanel`, `aria-controls` or arrow keys, and a close button inside each tab.
- **P1** `:182` — bookmark star has no state; `☆`→`★` under a static label.
- **P1** `:264-266` — "Clear history" with no confirm/undo.
- **P2** `:171-174` — address field lacks `inputmode="url"`/`autocomplete="off"`.
- **P2** `:182`, `:185`, `:192` — toolbar buttons 28 px (passes 24, under 32).
- **P2** `:208-212` — closing a tab is immediate; close button inside the tablist.
- **P2** `:246-252` — private-tab notice is a plain div beside `role="note"` hints.

## Recent files — `src/recent-files-view.js`

- **P2** `:99-116` — pin filter re-renders; focus lost.
- **P2** `:100-104` — filter state is `mod-cta` + label swap, no `aria-pressed`.
- **P2** `src/recent-files.js:45-56` — `relativeTime` hardcodes English instead of `Intl.RelativeTimeFormat`.
- **P2** `:88-92` — search input lacks `autocomplete="off"`.
- **P2** `:134-137` — row name runs note + folder with no separator.

## Calendar — `src/calendar-view.js`

- **P1** `:652-665` — `role="grid"` with `gridcell`s, no `row` and no `columnheader`.
- **P1** `:621-637`, `:917` — only day cells restore focus; mode buttons, layer chips, Prev/Next/Today/break/sync/settings all drop focus.
- **P1** `:194-195` — event card is `role="button"` containing real buttons.
- **P1** `styles.css:643-646` — other-month cell `opacity: .45` on a focusable cell.
- **P2** `:663-664` — every gridcell `tabindex="0"` (35–42 stops/month).
- **P2** `:678-691` — class dots colour-only; dots carry only `title`.
- **P2** `src/calendar-model.js:110-111`, `:644`, `:652` — hardcoded English month/weekday/day headings.
- **P2** `:401`, `:473` — decorative 🎓/📅 read aloud.
- **P2** `:186-230` — week grid is absolutely positioned divs; hour gutter not associated *(needs measurement at 300 px)*.
- **P2** `:786-800` — 30 s countdown rewrite and class-boundary re-render not announced.

## Local events — `src/local-events-view.js`

- **P1** `:196-199`, `:244-248` — filter/day/month actions re-render; no focus restore.
- **P1** `:192-194` — category filter is class-only selection.
- **P1** `styles.css:9257` — other-month `opacity: .45`.
- **P1** `:228-238` — event chip `role="button"` nested inside a `role="button"` day cell.
- **P1** `:50-53`, `:64-67`, `:69-72`, `:74-77`, `:85-88` — labels not associated with their inputs.
- **P1** `:229` + `styles.css:9323` — `--text-on-accent` over a user-chosen event colour; unguaranteed contrast.
- **P1** `:283`, `:290` — "Prev"/"Next" overridden by labels (2.5.3).
- **P2** `:250` — selected-day `h3` is the raw ISO key.
- **P2** `:239-248` — day cells are focusable divs, ~35 stops/month, no arrows.
- **P2** `:25-28` — hardcoded English month/day arrays.

## Pomodoro — `src/pomodoro-view.js`

- **P0** `src/plugin.js:1430`, `:10124-10131` + `pomodoro-view.js:32-36` — 1 s tick re-renders; Adjust minute inputs reset to saved values every second, so durations cannot be edited.
- **P1** `:60-77` — every action button re-renders; focus lost.
- **P1** `:41-58` — phase end announced only by the chime.
- **P1** `:95-100` — labels not associated; input named differently.
- **P2** `:69-70` — Reset/Skip discard the session without confirm.
- **P2** `styles.css:9305-9308` — progress fills animate `width` (layout every frame); reduced motion is handled.
- **P2** `:95-115` — Save silently clamps 0/500 to 1/180 without saying so.
- **P2** `:46` — clock is a plain div; add `role="timer"`.

## Timed test — `src/exam-view.js`

- **P0** `:663`, `:669`, `:672`, `:685`, `:688`, `:744` — chosen answer/confidence is `is-selected` only: no `aria-pressed`/`aria-checked`/radiogroup anywhere; selection is colour-only.
- **P1** `:232`, `:241-243` — time-out auto-submits with no warning and no announcement.
- **P1** `:243` — section boundary silently jumps to the next section.
- **P1** `:759-767` — navigator buttons are a bare number; no answered/flagged/current state in the name.
- **P1** `:270`, `:275`, `:767`, `:1003`, `:1043` — navigation/filter/expand re-render; focus lost.
- **P1** `:779-790` — "Finish test" submits immediately when everything is answered (no confirm/undo).
- **P2** `:313`, `:913` — page title is `h3`.
- **P2** `:138-152` — setup fields named individually but not grouped.
- **P2** `:116` — 500 ms clock rewrite; if announced, must be per-minute.
- **P2** `:362` — disabled "Remove" has no reachable explanation.

## Insights — `src/insights-view.js`

- **P1** `:151-159` — five tabs as `aria-pressed` buttons; re-render on switch, no tabpanel association.
- **P1** `:104-112` — any vault metadata change schedules a full re-render, dropping focus and expanded state.
- **P1** `:346-352` — Overview field chips are class-only, unlike the window chips at `:517`.
- **P2** `:328-336` — heatmap is 84 non-interactive divs; values only in `title`/`aria-label`.
- **P2** `:550` — mastery stack segments carry data only in `title` (legend repeats it).
- **P2** `:600-610` — course meters have no progressbar semantics (percentage text is adjacent).
- **P2** `:860`, `:937`, `:1036` — `<a>` with no `href` (no Cmd/Ctrl-click or middle-click).
- **P2** `:1044` — "Show all N" re-renders, no `aria-expanded`.
- **P2** `:1018-1030` — error-log groups have no heading/list structure.

## Study dashboard embed — `src/analytics-embed.js`

Renders Insights' charts, retention, calibration and the Progress heatmap.

- **P1** `:105-107` — heatmap is 84 bare divs with `aria-label` but no role, tab stop or text alternative; per-day values exist only in `title`.
- **P1** `:155-156` — retention columns carry their week only in `title`; the visible label is the percentage alone.
- **P1** `:187` — every weak-spot button is named just "Practice" (unlike `:327-328`).
- **P1** `:101` — the only horizontal scroller has no `tabindex`/role/label, so it cannot be scrolled by keyboard *(needs measurement at 26 weeks)*.
- **P2** `:294-295` — mastery trend "↑ 12" means nothing without `title`.
- **P2** `:316-318`, `:320-330` — mastery segments are colour + `title`; the legend already carries the text.
- **P2** `:110-112` — legend swatches and future heat cells should be hidden from AT.
- **P2** `:106-107`, `:156` — ISO dates in labels/titles instead of Intl.
- **P2** `:198` — literal `**Don't know**` markdown renders with asterisks.
- **P2** `:64-66`, `:344` — embed title is a div and every section is `h3`.
- **P2** `:124-126`, `:180-182` — calibration/breakdown meters lack progressbar semantics (values are adjacent text).

## Study statistics — `src/study-stats-view.js`

- **P1** `:184-187` + `styles.css:9294` — heatmap cells are 12×12, half the 24 px minimum, 84 of them at 1 px gaps.
- **P1** `:184-187` + `styles.css:191-195` — cells are focusable `gridcell` divs, but the global focus ring excludes `[role="gridcell"]`: 84 keyboard stops with no visible focus.
- **P1** `:174-188` — `role="grid"`/`row` without column headers, selection or arrow navigation.
- **P1** `:127-137`, `:212-226`, `:232-247` — three div "tables" with only `data-label`; no header association.
- **P2** `:44-50` — `bar()` has no progressbar semantics (number printed beside it).
- **P2** `:184` — future days are focusable but only say "no counter recorded"; CSS says `cursor: default`.
- **P2** `:42`, `:185`, `:190` — `selectedHeatDay` never initialised.
- **P2** `styles.css:9868` — stats rows `min-width: 360px` in a 300 px sidebar *(needs measurement)*.
- **P2** `:74-80` — lowercase KPI labels against Title Case headings.

## Task list — `src/task-list-view.js`

- **P1** `:64` — `render()` empties the pane and never preserves `scrollTop`, unlike Assignments; completing a task deep in a long list jumps to the top.
- **P1** `:82-86` — `aria-label` on a generic `span` is not exposed; the count reads "3/7".
- **P1** `:288-295` — row tag chips toggle the filter with no `aria-pressed`.
- **P1** `:165` — empty/rejected title returns silently; nothing explains why Add did nothing.
- **P1** `:311-331` — Escape in the tag editor can still commit via the blur handler.
- **P2** `:215-222` — filter chip name is only `#math`.
- **P2** `:178` — live preview rewritten on every keystroke.
- **P2** `:57-63` — raw ISO dates in due pills.
- **P2** `:136-160` — add-row inputs lack `name`/`autocomplete`.

## Assignments — `src/assignments-view.js`

- **P1** `:156-163` — Open/All/Graded filter is `is-active` only; `aria-pressed` appears nowhere in the file.
- **P1** `:232`, `:234`, `:243` — every row repeats "Open"/"Mark done"/"Grade" with no task context.
- **P1** `:130-132` — filter change announces no count or empty result.
- **P2** `:157` — filter row has no group name.
- **P2** `:67-72` — summary spans run together without separators.

## Import window — `src/import-window.js`

- **P1** `:57-66` — `createSession()` assigns `contentEl`/`modalEl` by hand and calls `onOpen()` directly, bypassing `QtModal.open()`, so `describeDialog()` never names the panel: no `role`, no `aria-modal`, no label; in window mode the document has no `h1`/`h2`.
- **P2** `:89-90` — reopening empties and re-appends the panel, dropping focus.

## Import dialog — `src/import-modal.js`

- **P1** `:1580` + `:456-462` — the only status line is a plain hint div and the bar is `aria-hidden` with no progressbar role/values; the estimate is never announced.
- **P1** `:1594-1606` — stopping a running import is only inside a collapsed "Advanced import controls" disclosure; no visible Cancel.
- **P1** `:1572-1580` — Start empties and rebuilds the screen, so focus falls to `<body>` when the long operation begins (also `:2595-2602`, `:2677-2679`).
- **P1** `:2579-2589` — failures render into a `.qt-error` div with no `role="alert"`, after `el.empty()`.
- **P1** `styles.css:3434-3435`, `:3449-3455` — both import bars run an infinite shimmer and no reduced-motion rule covers them.
- **P2** `:2623-2629` — review "Add N of M" count updates silently.
- **P2** `:2645-2646` — truncated titles/labels use `"..."`.
- **P2** `:1583-1586` — "Add more files..." and an explanation only in `title`.
- **P2** `:255-270` — `ImportProgressNotice` draws a second unlabelled bar.
- **P2** `:1088-1093` — the overnight option's meaning is only in `title`.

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

### Still unverified

This pass used Obsidian's default light and dark themes only; other themes,
snippets and user accent colours were not run, so their contrast is unmeasured.
The phone layout was measured as a 320 px sidebar inside a desktop window, not
in the mobile app. Focus visibility was checked through the harness's sixteen Tab
stops and the focused input's computed ring, not with a screen reader or a
sighted keyboard-only walkthrough. The Pomodoro phase change across a real
boundary and the hover/pressed visuals were not screenshotted.

## Cross-cutting findings

1. **Full re-render as the update model** is the single biggest source of P1s:
   Practice, Study workspace, Study tools, Reference, Calendar, Local events,
   Review sidebar/calendar, Exam, Insights, Table dock, Today, Hub, Cards and
   Pomodoro all call `render()`/`empty()` from interaction handlers, destroying
   the focused control. The Focus day fix (`refreshTimer` + targeted patching)
   is the pattern to copy.
2. **`is-selected` / `is-active` / `mod-cta` as the only selection state**
   (Practice, Exam, Reference, Cards, Insights, Assignments, Local events,
   Review calendar, Task list row tags, Calendar) — needs `aria-pressed` or
   `aria-selected`, updated in the same handler that flips the class.
3. **`opacity` dimming** for other-month cells and completed rows
   (`styles.css:643`, `:9257`, `:18530`, `:17966`) fails AA; the task list
   already shows the right fix (normal ink + a non-colour cue).
4. **`--qt-text-faint` at `:root`** bypassed the readable muted remap; fixed
   in `.qt-root` this pass.
5. **Hardcoded English date vocabulary** (Focus day, Calendar model, Local
   events, Review calendar, Study tools, Recent files, Task list) instead of
   `Intl.DateTimeFormat` / `Intl.RelativeTimeFormat`.
6. **Pointer-only interactions**: day-timeline canvas, drag-to-reschedule,
   right-click/long-press cancel (WCAG 2.5.7).
