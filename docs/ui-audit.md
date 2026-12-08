# UI audit baseline — 1.310.0 codebase

Baseline audit of every user-facing surface for language completeness and
consistency (English and Spanish), layout and overflow, live language
switching, and anything the plugin writes into notes. Audited from source,
the catalogue, the stylesheet and the mounted-DOM suites; no live Obsidian
render was driven for this pass.

Prior per-section accessibility work is recorded in
`docs/ui-audit-1.307.36.md` and the 1.308.x release notes. This document is
the language-and-layout baseline on top of the shipped 1.310.0 Spanish
version (`docs/release-notes/1.310.0.md`).

## Method

- Catalogue: `src/strings.js` dispatcher, `src/i18n-en.js` /
  `src/i18n-es.js` built by `tools/i18n-merge.mjs` from
  `tools/i18n-frag/*.json`, enforced by `scripts/check-i18n.js` and
  `tests/i18n-catalogue.test.js`. At this commit: 9,434 keys, en/es agree,
  every key used, no raw literals at UI positions.
- Sweeps run for this audit: es/en length ratio over all 9,434 keys (both
  directions), es values containing untranslated English words, raw
  `name:` in all 233 `addCommand` calls, keyed vs raw ribbon tooltips,
  `render()` presence on every registered view, modal base classes and
  `refreshLanguage` overrides, `white-space: nowrap` rules in `styles.css`
  without ellipsis, and keyed lookups inside note-writing paths.
- Spanish quality bar: `docs/i18n-glossary.md` (neutral es-ES, study
  vocabulary, no tuteo).

## Surface inventory

| Surface | Count | Audit result |
|---|---|---|
| Workspace views (`src/constants.js` view types) | 22 types, 25 registrations | All render in both languages; `render()` present except import window (deferred) |
| Modals | ~66 classes, all extend `src/a11y.js` `QtModal` | Chrome keyed; open modals keep language until reopened (documented, by design) |
| Palette commands | 233 `addCommand` | 0 raw names; all keyed and re-registered on switch |
| Ribbon buttons | all via keyed helper | Tooltips renamed on switch through `_keyedRibbons` |
| Settings | single tab, all renderers through `display()` | Covered by `applyLanguage()`; Language dropdown present |
| Note-writing paths | import finalizer, Quick add, compile, export | Canonical English preserved; no keyed string leaks into notes |

## Language completeness

- The gate proves every UI-position literal is keyed. Spot sweeps found the
  positions the gate cannot see (ternaries, concatenation, data files) and
  they are inventoried below as deferred, except the 38 keys fixed in this
  pass.
- Length sweep: 102 keys with es at least twice en length, all legitimate
  short-label expansions (e.g. "Due date" becomes "Fecha de vencimiento");
  2 keys with en longer than es, both legitimate. No truncation risk found
  beyond normal wrapping.
- Leftover-English sweep: 10 hits, all false positives (`{from}`/`{to}`
  placeholders, the GIFT format name, an attribution line).
- Chat export (`src/agent-view.js` via `src/chat-export.js`) writes
  `agent-view_0037` / `agent-view_0041` (`"{text}\n"`, identical en/es) into
  exported notes: newline guard only, no language fork.

## Live switching (`src/plugin.js` `applyLanguage`)

Re-renders open views, re-registers commands, renames keyed ribbons,
re-displays settings, calls `refreshLanguage()` on open modals. Only
`src/flagged-answers-modal.js` overrides it; every other open modal keeps
its language until reopened, which the code comment documents. Tab titles
(`getDisplayText`) are read by Obsidian at leaf creation and are not
refreshed; 19 of 25 are hard-coded English (deferred, needs owner decision).

## Layout and overflow (`styles.css`)

95 `nowrap` rules; 43 without ellipsis, all sampled: tab strips and chip
rows scroll sideways (`overflow-x: auto`), action rows wrap (`flex-wrap`),
badges and pills hold short labels, the rest are ellipsis-guarded. Long
Spanish labels wrap rather than clip; no fixed-pixel text container found
in the six layout-risk files re-read for this audit.

## Defects fixed in this pass

| # | Defect | Fix |
|---|---|---|
| 1 | `settings-tab_0132` es carried the `settings-tab_0133` paragraph as a setting name | Correct es value in `tools/i18n-frag/settings-tab.json` |
| 2 | `src/welcome-modal.js` progress line ternary raw ("Optional setup" / "More workflows") | New `welcome-modal_0051`, reuse `welcome-modal_0026` |
| 3 | `src/welcome-modal.js` guide step state raw ("Done" / "To do") | New `welcome-modal_0052` / `welcome-modal_0053` |
| 4 | 6 raw settings-nav descriptions in `src/settings-categories.js` | New `settings-categories_0023` to `settings-categories_0028` |
| 5 | 20 raw graph/print/clipboard status strings in `src/reference-view.js` | New `reference-view_0334` to `reference-view_0353` (with `reference-view_0350` plural pair; "Copied 1 expressions" becomes "Copied 1 expression") |
| 6 | 9 raw pomodoro/empty-state/group strings in `src/review-sidebar.js` | New `review-sidebar_0037` to `review-sidebar_0045` |
| 7 | `src/table-controls-view.js` had no `render()`, skipped on switch | Added `render(focusKey)` delegating to `draw(focusKey)` |

38 new keys; 9,396 becomes 9,434 keys en/es; English unchanged except fix 5
("Copied 1 expressions" grammar). No version bump, no release, no gate
change.

## Deferred (not defects in scope)

| Item | Rationale |
|---|---|
| 19 hard-coded English tab titles | Needs owner decision on tab-title refresh; Obsidian reads titles at leaf creation |
| `src/import-window.js` has no `render()` | Rebuilding the panel on switch is behavior change, not a lean fix |
| `src/whats-new.js`, `src/first-run.js`, `src/welcome.js` data copy in English | Needs a keyed-data convention plus test updates; `tests/whats-new.test.js` and `tests/first-run.test.js` currently pin English |
| ~60 ternary/concat UI strings (chat panel, exam, timers, cards, practice, tasks, settings, insights, calendar) | Each needs its own key; inventoried for a follow-up keying pass, not this baseline |
| 2 raw Quick Chat lines in `src/quick-chat-modal.js` | Pinned request-path exception in `tests/notice-sweep.test.js` |
| `language_spanish` shows "Español (Spanish)" | Symmetric native-first naming, not a defect |

## Verification

`scripts/check-i18n.js` green at 9,434 keys. Affected suites
(`tests/i18n-catalogue.test.js`, `tests/reference-tools.test.js`,
`tests/reference.test.js`, `tests/review-sidebar.test.js`,
`tests/welcome.test.js`, `tests/calculator.test.js`) pass. Full
`npm run check` plus suite result is recorded in the session log, not here.
