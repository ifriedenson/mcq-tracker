"use strict";
/*
 * A timed test with genuinely huge stimuli, rendered through TestView and
 * measured by a browser: a 1,100-word passage, a ten-column, twelve-row table
 * and a 1600x1200 image, each with its stem and four choices, plus a plain
 * question for contrast, at 1280, 700 and 390 px.
 *
 * It fails when the page or a pane overflows sideways, a pane cannot scroll a
 * tall stimulus, the timer or Finish test is off screen, hidden or covered,
 * a question-nav button or Previous/Next cannot be reached, the bar overlaps
 * the passage, the table cannot scroll or its columns collapse, the image is
 * wider than its pane or squashed, or a choice's text runs under its letter.
 * The timer is asserted from the real 500 ms tick with the clock moved on.
 *
 * The cases run only when QT_CHROME (or CHROME) names a browser, like the
 * other layout harness, so `npm test` never drives a machine's own Chrome.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

test("a timed test keeps huge stimuli readable and its timer reachable", { timeout: 240000 }, async (t) => {
  if (!process.env.QT_CHROME && !process.env.CHROME) {
    t.skip("set QT_CHROME to a chrome/chrome-headless-shell binary to run the layout harness");
    return;
  }
  const { audit, QUESTIONS } = await import(path.join("..", "tools", "stimulus-render", "exam-audit.mjs"));
  const results = await audit({ shots: false });
  assert.equal(results.length, QUESTIONS.length * 3, "every question was measured at every width");

  const failures = [];
  for (const item of results) {
    for (const problem of item.problems) {
      failures.push(`${item.surface} ${item.width}px · ${item.question}: ${problem}`);
    }
  }
  assert.deepEqual(failures, [], `${failures.length} measured exam layout problem(s)`);

  const words = QUESTIONS[0].words;
  assert.ok(words >= 1000, `the passage fixture stays over 1000 words (${words})`);
  for (const item of results) {
    assert.match(item.timerAfter, /^\d+:\d\d$/, `${item.surface} ${item.width}px · ${item.question}: the timer reads a clock`);
    assert.notEqual(item.timerAfter, item.timerBefore,
      `${item.surface} ${item.width}px · ${item.question}: the timer ticked down`);
    assert.equal(item.metrics.navButtons.length, QUESTIONS.length,
      `${item.surface} ${item.width}px · ${item.question}: every question has a nav button`);
  }
});
