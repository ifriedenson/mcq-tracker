# Stimulus render harness

Renders stimulus-based MCQs through the shipping views and measures them in a
real layout engine, then reports anything a big stimulus breaks at a phone
width and a desktop width.

The four fixtures are a several-hundred-word passage, an eight-column table
with long unbroken cell strings, a 1200×320 image, and a passage with four very
long answer choices. Each one is rendered by `PracticeView` (question page,
passage tab, armed answer bar, review page) and by `TestView` (timed test), so
every surface that shows a stimulus is covered.

## How it renders

1. The fixture note goes through the real view (`loadQuestion`, `render`,
   `submit`, the tab and choice handlers) against the test harness fake app.
2. The fake element tree is serialized to HTML, with `MarkdownRenderer`
   replaced by a small Markdown converter so tables, images and code blocks are
   real elements. Set icons are not serialized, so icon buttons render empty.
3. The page loads the plugin's own `styles.css` inside an Obsidian-shaped
   leaf with the default light variable set.
4. Headless Chromium measures it with `getBoundingClientRect`, `scrollWidth`
   and `clientWidth`; nothing is inferred from the stylesheet.

## Running

```bash
node tools/stimulus-render/run.mjs                 # every fixture and surface
node tools/stimulus-render/run.mjs wide-table      # one fixture
node tools/stimulus-render/run.mjs "" exam         # the timed test only
```

Raw numbers are written to `artifacts/stimulus-render/metrics.json`.

The browser is found at `QT_CHROME`, `CHROME`, a `chrome`/`chrome-headless-shell`
on `PATH`, or a Playwright/Puppeteer cache. A portable Chromium download needs
its shared libraries and fonts beside it:

```bash
QT_CHROME=/tmp/chromium QT_CHROME_LIBS=/tmp/al2023/lib QT_FONTS=/tmp/fonts/fonts.conf \
  node tools/stimulus-render/run.mjs
```

Without fonts every glyph measures zero wide, which silently hides layout
problems; without the library folder the browser does not start.

## As a test

`tests/stimulus-layout.test.js` runs the same measurements in one browser and
fails on: a page that scrolls sideways, a stimulus/pane/scroller that overflows
its box, a practice bar or armed answer bar off screen, a narrow page that
scrolls its bar away, an image wider than its pane or stretched out of
proportion, a table wider than its box that cannot scroll, and a choice whose
text runs under its letter. It runs only when `QT_CHROME` or `CHROME` names a
browser, so `npm test` never drives whatever Chrome a machine happens to have;
every wait has a deadline (20 s to connect, 30 s per command, 3 minutes for the
run) and the test itself gives up after four.

## As a timed test

`exam-audit.mjs` builds a four-question timed test in `TestView` — a
1,046-word passage, a ten-column twelve-row table, a 1600x1200 image and a
plain question — at 1280, 700 and 390 px, and measures the timer, Finish test,
question nav, Previous/Next, both panes, the table wrapper and the image:

```sh
QT_CHROME=/tmp/chromium QT_CHROME_LIBS=/tmp/lib QT_FONTS=/tmp/fonts/fonts.conf \
  node tools/stimulus-render/exam-audit.mjs shots
# audit a downloaded release instead of the workspace build:
QT_MAIN=/tmp/rel43/main.js QT_CSS=/tmp/rel43/styles.css \
  node tools/stimulus-render/exam-audit.mjs
```

It writes `artifacts/stimulus-render/exam-audit/metrics.json` and one
screenshot per case, and exits non-zero on any problem.
`tests/stimulus-exam-layout.test.js` runs the same cases without screenshots.

Screenshots of the practice fixtures are in `artifacts/stimulus-render/`.
