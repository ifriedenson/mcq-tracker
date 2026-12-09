# Spanish render pass (1.310.1 pre-tag)

Real-window pass on the Spanish UI, run before tagging 1.310.1 because the
audit fixes changed strings and nothing had been looked at on screen.

## Rig

- Xvfb `:102`, real Obsidian desktop 1.15.1, CDP `:9222`.
- Throwaway vault `/tmp/rig/vault` (12 ES questions), plugin language Español.
- Widths: 1280x800 and 390px phone window. Jobs:
  `tools/ui-audit/jobs-es-rerun.mjs`, `jobs-es-blocks.mjs`,
  `jobs-es-final.mjs` (definitive captures, runs `es2-*` / `es3-*`).
- Harness rule used throughout: a `wide` element inside an `overflow-x:
  auto` strip with zero page horizontal overflow is a swipeable strip, not a
  defect. Native `<select>` truncation at 390px is OS rendering, not a defect.

## Results

overflow is `[x, y, scroll]` (x must be 0); `clip` counts visually clipped
labels; `tiny`/`contrast` are 0 everywhere and omitted.

| Surface | 1280 | 390 | Verdict | Fix |
|---|---|---|---|---|
| Today hub | of [0,0,155], wide 0, clip 0 | of [0,0,454], wide 0, clip 0 | pass | — |
| Practice (session) | of [0,0,0], wide 0, clip 0, touch 4 | of [0,0,0], wide 0, clip 0 | pass | exam foot wraps (`flex-wrap`), was 113px overflow at 390; filter fields keyed (`practice-view_0387`–`_0395`) |
| Review sidebar | of [0,0,0], wide 0, clip 2 | of [0,0,202], wide 0, clip 2 | pass | tabs/titles/stats keyed (`review-sidebar_0046`–`_0064`, `review-model_0001`, `calendar_0001`); time select 78→116px so "Añadir" fits; clip 2 = sr-only strings only, now Spanish |
| Reference / print | of [0,0,3502], wide 0, clip 0 | of [0,0,10595], wide 0, clip 0 | pass | section picker/tabs keyed (`reference-view_0354`–`_0366`, reuse `_0152`) |
| Study workspace hub | of [0,0,137], wide 0, clip 1 | of [0,0,491], wide 0, clip 1 | pass | section tabs keyed (`study-workspace-view` / `study-tools-view` labelKey); clip 1 = sr-only heading |
| Time-blocks rows | of [0,0,2914], wide 0, clip 6 | of [0,0,4703], wide 3, clip 6 | pass | wide 3 = the tab strip swiping ("Backlo" at the edge is the swipeable strip, page x-overflow 0); clip 6 = sr-only + ellipsis-guarded bars + canvas |
| Cards | of [0,0,0], wide 0, clip 0 | same | pass | — |
| Insights | of [0,0,0], wide 0, clip 0 | same | pass | empty state keyed (`insights-view_0219`–`_0224`, incl. plural pairs; verified warm: "12 preguntas listas" / "1 tarjeta lista", buttons "Practicar una pregunta" / "Repasar tarjetas" / "Registrar tiempo de estudio") |
| Welcome modal | of [0,0,514], wide 0, clip 0 | of [0,0,1176], wide 0, clip 0 | pass with noted exception | title/intro Spanish; step cards stay English — deferred item 3 (see below) |
| Settings | wide 0, clip 0 (DOM) | wide 0, clip 0 (DOM + shot) | pass | mode bar (`settings-tab_0290`–`_0295`), overview copy (`settings-global_0087`–`_0088`), search-empty (`settings-tab_0296`), nav labels made live (see below) |

- `es2-practice` reports `unverified` for the `.qt-exam` marker only: the
  measured leaf holds the session while a hidden leaf also carries the
  marker. The checks prove the session (`exam: true`, 30 choice buttons).
- touch 4 at 1280 practice = 24px pause button + 22px marks (noted, not
  changed). touch 4 at 390 blocks = 33px bars (owner call, not changed).
- Browser-tab title garble in the screenshots is a headless-CDFF capture
  artifact, not product chrome.

## Live switch (mid-session, real window)

`applyLanguage('en')` then back to `'es'`: settings category pills, the
breadcrumb and the Global sub-tabs render English and return to Spanish
("Práctica" / "Tarjetas y memoria" / …; "App y documentos · Módulos y
opciones generales"; "Módulos" / "General" / "Acerca de"). Previously the
nav labels stayed in the load language (see below).

## Note-canonical check (real window, es mode)

`createCard({front: 'Capital de España', back: 'Madrid'})` wrote
`Cards/RenderPass/Capital de España.md` with English frontmatter
(`card_id`, `item_type`, `deck`, `attempts`, …) and `## Front` / `## Back`
headings; only the user's content is Spanish. Probe note removed.

## The load-time-label defect (fixed)

Settings category pills, the page list, the breadcrumb and the Global
sub-tabs rendered English under Español because their labels were `t()`
calls frozen at bundle evaluation, before the plugin knows its language.
Fix, following the existing `tabLabel` convention in
`src/study-tools-view.js`: the trees now store `labelKey` and expose `label`
through a live getter, resolved at render time. `Object.assign` and spread
evaluate getters, so `SETTINGS_PAGES` copies get their getter via
`Object.defineProperty`. No render call-site changes; tests pinning `.label`
strings still pass (32/32 settings suites). This also fixed the
below-fold tool index ("Notas Cornell", "Registro de clases", …).

## Still deferred (not touched)

The 6 items in `docs/ui-audit.md` stay as Isaac left them:

- Practice confidence buttons ("Guessing" / "Probably Right" /
  "Confident") stay English — deferred item 4 (practice ternary strings).
- Welcome step cards ("Try a ready-made question", …) stay English —
  deferred item 3 (`whats-new` / `first-run` / `welcome` data copy;
  `tests/whats-new.test.js` and `tests/first-run.test.js` pin English, so a
  lean fix is impossible).
- "TUESDAY, DECEMBER 8" (OS-locale date) and "2026-12-08" (ISO span) stay —
  deferred date items.
- 19 hard-coded English tab titles, `import-window` re-render, Quick Chat
  pinned lines, "Español (Spanish)" naming — untouched.

## Totals

- Catalogue 9,434 → 9,501 keys (67 new), en/es agree, gate green.
- Full suite + `npm run check`: see the release commit (green before tagging).
- Screenshots in this folder: 11 definitive captures + 2 settings shots.

## 1.310.3 Spanish completeness pass (Dec 9, 2026)

Obsidian 1.15.1 on Xvfb, a fresh vault with 6 question notes, driven over CDP.
Captures in `artifacts/render-1.310.3/` (outside git).

**Desktop 1280x800, both languages.** Today, Practice, the welcome guide, the
What's New note and Settings were captured in English and in Spanish. Spanish
results: Today reads `Hoy · Estadísticas · Pomodoro`, `MIÉRCOLES, 9 DE
DICIEMBRE`, `5 pendientes · 1 nuevas · 6 preguntas`, bands `Sin intentar /
Necesita trabajo / En desarrollo / Sólido / Dominado`, tasks card `Repasar 5
elementos pendientes`; the update note reads `NOVEDADES`, `El español llega a
las notas, la guía y las pestañas`, `Versión 1.310.3 · 9 de diciembre de 2026`;
the welcome guide reads `EMPIEZA AQUÍ / Bienvenido a MCQ Tracker`. Tab titles
after a live switch: `Hoy`, `Tareas`, `Estudio`, `Práctica`; back to English:
`Today`, `Assignments`, `Study`, `Practice`. Switch times: 355–446 ms
English→Spanish, 362–410 ms Spanish→English, no reload, no exception.

**Phone 390x844 with `app.emulateMobile(true)`.** Practice preset row: the
first button is 151x44 with "Guardar como preajuste" on two lines, "Actualizar"
beside it, "Eliminar" full width below (was a 76 px column with three lines).
Settings: search field ends 544, reset row starts 552 (8 px, was ~140 px of
blank space). Every captured screen had `scrollWidth == clientWidth`, no key
text and no `{placeholder}`.

**What's New once-rule.** With `mcqTrackerWhatsNew.seenVersion` set to 1.310.2,
the first reload opened the popup automatically (`ACTUALIZADO A LA VERSIÓN
1.310.3`) and closing it stored `1.310.3`; the second reload showed no popup.

**Console.** No plugin exception and no console error in any run; the plugin
loaded with no error on every launch.

**Defects found in this pass and fixed:** mastery band labels and hub titles
frozen at module load; raw English title and subtitle in the Today tasks card;
open tab headers keeping the old language after a switch; the two 390 px
layout defects above.

**Still English in Spanish (recorded, not fixed):** OS dates outside the Today
header (recent files, study tools, task list, focus day) still call
`Intl.DateTimeFormat(undefined, …)`; brand names, file names and AP course
names stay canonical.
