# Obsidian visual check

The suite, the token tests and the built bundle prove state and markup, not
pixels. This is the short pass a person runs in a real Obsidian window after a
UI change; it is deliberately ten minutes, not an audit.

No Obsidian window is available in the agent workspace, so a round that touches
`styles.css` or a view's markup is reported as **not viewed** until this list
has been run.

## Before starting

1. `npm test` and `npm run check` are green, and `main.js` is rebuilt.
2. Open a disposable vault with one question note, one card and two study tasks.
3. Settings → Appearance: run the list once in the default light theme and once
   in the default dark theme. A community theme (for example Primary) is a third
   pass only when the change is colour-related.

## The pass

| Surface | What to open | What to check |
|---|---|---|
| Practice home | Ribbon, then **Practice** | Buttons are aligned, nothing overflows, the shortcut row wraps below 520px |
| Practice | Start a quick session | Question, choices and the Submit bar fit; feedback is readable |
| Task list | Right sidebar | Rows, star, repeat and delete icons line up; no icon is clipped |
| Calendar | Plan hub → Calendar | Month cells, layer chips and the day list render; the header fits a narrow pane |
| Study workspace | Study hub → Workspace | Tabs wrap instead of scrolling sideways; each tab draws its first card |
| Review dock | Open a note with review on | The dock sits at the bottom, grading buttons are reachable |
| Chat panel | Study agent, if AI is configured | Messages, composer and the library drawer stack correctly |
| What's New | Command palette → **Show what's new** | Short bullet list, both buttons reachable, no clipped last line |
| Settings | Settings → MCQ Tracker | Section list and page controls are 44px tall and wrap |

At 300–390px wide (a right sidebar, or the phone layout), repeat the task list,
calendar and What's New rows only; those are the surfaces with container-query
rules.

## What "pass" means

- No horizontal scrolling on any plugin surface.
- No text below 4.5:1 against its background, in either theme.
- No control smaller than 32px (44px on a touch device).
- No clipped control, and no icon-only button whose meaning is unclear.
- Every visible change is described by one of the release bullets.

If something fails, fix it and record the surface in the release note. If the
pass could not be run, say so in the release note; do not describe the change
as verified.

## Screenshots

`docs/images/` predates the icon and token rounds. When this pass is run,
refresh the screenshots of the surfaces it touched and drop the stale files in
the same change, so the README never shows an interface that no longer exists.
