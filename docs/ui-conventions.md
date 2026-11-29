# UI conventions

The rules the plugin's interface is held to, in one page, so a polish round
starts from the agreed baseline instead of re-deriving it. They come from the
reading digest kept in `clippings/` (the ten UI/UX notes and
`clippings/UI-UX-playbook.md`); the notes stay local reference, this page is
the version that ships.

`npm run check` and `node --test` enforce most of these. Where a rule is not
machine-checkable, the manual pass is in
[ui-obsidian-checklist.md](ui-obsidian-checklist.md).

## Colour and type

- Style with the Obsidian theme variables and the `--qt-*` tokens. A raw hex
  colour is only allowed as a `color-mix()` endpoint (`#000`, `#fff`); anything
  else belongs in a token. `tests/ui-tokens.test.js` fails on a new literal.
- Every plugin surface inherits `--qt-read-text-muted`; muted text must clear
  4.5:1 in both themes. Dark themes that dim `--text-muted` are the usual
  offender, so the shared token borrows `--text-normal` there.
- Counters, timers and percentages use `font-variant-numeric: tabular-nums`, so
  a value changing does not shift the layout.
- Headings use `text-wrap: balance`; body copy uses `text-wrap: pretty`.

## Icons

- Chrome is drawn with Lucide through `setIcon`, never with a text glyph
  (`★`, `×`, `+`, `▾`). The one deliberate exception is the study-task mirror,
  which writes Tasks-compatible `📅 ⏰ 🔁 ⏫` into note lines; that is file
  content, not interface. `tests/task-mirror-syntax.test.js` pins it.
- An icon-only button needs an accessible name (`aria-label`, or a `title` when
  the icon is the only content). A button with a visible text label does not
  need one. `tests/icon-buttons-named.test.js` scans every button that receives
  an icon.
- Icons that repaint (`paintIcon`) go through the shared `.qt-ic` span so the
  size lives in one rule.

## Controls and layout

- Hit targets are at least 32px on desktop and 44px on coarse pointers; the
  `--qt-touch-target` token carries the second number.
- Narrow rules key off the pane, not the window: inline-size containers and
  `@container` queries, never a viewport media query that cannot see a 300px
  sidebar inside a 1280px window.
- A control that changes state says so: `aria-pressed` for toggles,
  `aria-expanded` for disclosures.
- Focus is always visible: the shared focus ring token, never `outline: none`
  without a replacement.

## Motion

- Durations and easings come from the `--qt-duration-*` and `--qt-ease-*`
  tokens. `prefers-reduced-motion` collapses them to zero, so a literal
  `transition: 0.4s` is a bug even when it looks fine.
- Press feedback is a small `scale(0.96)` under
  `prefers-reduced-motion: no-preference`. Nothing loops unless the loop is the
  point (a shimmer, a spinner).
- No `:has()`, no `clip-path`, no `column-gap` and no `!important`; the release
  scanner rejects them. `tests/release-hygiene.test.js` holds the list.

## Copy

- The update window (`src/whats-new.js`) is written for the person who just
  updated: one to five short bullets naming a new feature or a fix. Never
  tests, checks, verification, screenshots, measurements, numbers, evidence or
  reasons — those stay in `docs/release-notes/`.
  `tests/whats-new.test.js` rejects that vocabulary in every entry.
- Empty states say what to do next, in one sentence, without an emoji.
- An action's name matches its command-palette name, so a screenshot and the
  palette read the same.
