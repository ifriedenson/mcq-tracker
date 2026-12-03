/*
 * Measures every stimulus fixture in headless Chromium and prints the layout
 * problems it finds. Each surface state is produced by the real view code:
 * the passage tab is opened by the view's own tab handler, the review page by
 * the view's own submit, the answer bar by the view's own choice handler.
 *
 *   QT_CHROME=/path/to/chrome QT_CHROME_LIBS=/path/to/libs \
 *   QT_FONTS=/path/to/fonts.conf node tools/stimulus-render/run.mjs [fixture] [state]
 *
 * Raw numbers go to artifacts/stimulus-render/metrics.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURES, measureFixture, stimulusProblems } from "./fixtures.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, "..", "..", "artifacts", "stimulus-render", "metrics.json");

const onlyFixture = process.argv[2] || "";
const onlyState = process.argv[3] || "";
const kinds = Object.keys(FIXTURES).filter((kind) => !onlyFixture || kind.includes(onlyFixture));

const SURFACES = [
  { name: "phone-question", mobile: true, state: "question", width: 390, height: 844 },
  { name: "phone-passage", mobile: true, state: "passage", width: 390, height: 844 },
  { name: "phone-armed", mobile: true, state: "armed", width: 390, height: 844 },
  { name: "phone-review", mobile: true, state: "review", width: 390, height: 844 },
  { name: "phone-review-passage", mobile: true, state: "review-passage", width: 390, height: 844 },
  { name: "desktop-question", mobile: false, state: "question", width: 1280, height: 900 },
  { name: "desktop-review", mobile: false, state: "review", width: 1280, height: 900 },
  { name: "exam-phone", mobile: true, state: "test", surface: "exam", width: 390, height: 844 },
  { name: "exam-desktop", mobile: false, state: "test", surface: "exam", width: 1280, height: 900 },
];

const surfaces = SURFACES.filter((surface) => !onlyState || surface.name.includes(onlyState));
const report = {};
let failed = 0;
let pairs = 0;
for (const kind of kinds) {
  for (const surface of surfaces) {
    pairs += 1;
    const metrics = await measureFixture(kind, { mobile: surface.mobile, width: surface.width, height: surface.height, state: surface.state, surface: surface.surface || "practice" });
    const problems = stimulusProblems(metrics, { width: surface.width });
    report[`${kind}-${surface.name}`] = { metrics, problems };
    if (problems.length) failed += 1;
    const scroller = metrics.scroller;
    const pane = metrics.pane;
    const line = [
      `${kind} @ ${surface.name}`,
      `doc ${metrics.doc.scrollWidth}/${metrics.doc.clientWidth}`,
      `bar ${metrics.bar ? metrics.bar.y + ".." + metrics.bar.bottom : "none"}`,
      `answer ${metrics.answerBar ? metrics.answerBar.y + ".." + metrics.answerBar.bottom : "none"}`,
      `scroller ${scroller ? scroller.w + "x" + scroller.clientHeight + "/" + scroller.scrollHeight : "none"}`,
      `passage ${pane ? pane.w + "x" + pane.clientHeight + "/" + pane.scrollHeight : "none"}`,
      `image ${metrics.image ? metrics.image.rect.w : "none"}`,
      `table ${metrics.table ? metrics.table.w + "/" + (metrics.table.wrap ? metrics.table.wrap.clientWidth : "?") : "none"}`,
    ].join(" · ");
    console.log(`\n== ${line}`);
    for (const problem of problems) console.log(`   ! ${problem}`);
    if (!problems.length) console.log("   ok");
  }
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n");
console.log(`\nwrote ${path.relative(process.cwd(), outFile)}`);
console.log(failed ? `${failed} of ${pairs} surface pairs have problems` : `no problems in ${pairs} surface pairs`);
process.exit(failed ? 1 : 0);
