# Code Review — mcq-tracker vs plan.md (Dec 4, 2026)

**Repo:** `github.com/ifriedenson/mcq-tracker`
**Reviewed tag:** `1.307.43` — commit `e13c0d8` — "Release 1.307.43: the stimulus release ships; the suite can no longer stall" — dated 2026-12-04
**Version verified from tags:** `git show 1.307.43:package.json` → `"version": "1.307.43"`, `git show 1.307.43:manifest.json` → `"version": "1.307.43"` (`versions.json` carries `1.307.43: 1.8.7`)
**Previous baseline:** `1.307.35` — commit `7ba3c3a` — 2026-11-24 (still covered by `CODE_REVIEW_2026-11-24.md`, preserved unmodified)
**Plan source at this tag:** `git show 1.307.43:plan.md` — Status line `v1.307.43 (Dec 4, 2026)`, sweep result `112 checked [x], 0 [~], 0 [ ]`, gate table §3.9.6 with 13 rows (unchanged apart from the status/sweep date lines)
**Code measured at this tag:** `git ls-tree -r --name-only 1.307.43 -- src/` = 390 `.js` files; `tests/` = 382 `.test.js` files; plan header claims `3,234 tests pass, 0 fail`, `npm run check` clean, `main.js` from 391 modules at 4,382,003 bytes
**Method:** static review against tag objects only (`git show` / `git grep 1.307.43` / `git diff 1.307.35..1.307.43`). Working-tree HEAD was left untouched at `7ba3c3a`; no checkout, commit, push, merge, or deletion performed. No live Obsidian window, device, provider key, Anki desktop, or CouchDB server was available — exactly what the gates require. The full suite was **not** re-run here; behavioural claims rest on the recorded suite in `docs/release-notes/`.

> This file supersedes nothing: `CODE_REVIEW_2026-11-24.md` (1.307.35) remains the record for Nov 24. This file is the record for Dec 4 / 1.307.43.

## Verdict

**There are 0 unfinished, locally-buildable plan rows at 1.307.43.** Plan sweep (Dec 4, 2026): 112 checked, 0 partial, 0 unchecked — same as Nov 24. The `1.307.35..1.307.43` drift adds no new open roadmap row: it ships a folder-share (ZIP) feature, stimulus layout fixes + render harness, and release-process hardening.

Everything still "unfinished" falls in the same three buckets as Nov 24, **by plan design**:

1. **13 gated rows** (§3.9.6) — each needs an owner input this environment does not have. Re-probed at tag `1.307.43`; absence evidence holds.
2. **Documented implementation limits** — shipped with limits stated, not hidden (carried over; no new hidden limit introduced in this drift).
3. **Deferred / decided-against tracks** — explicitly not near-term; proposing them again needs an owner decision.

## 1. Gated rows — re-verified at 1.307.43 (the only true "unfinished" list)

Gate table counted programmatically at the tag: 13 rows. "Absent" means `git grep <pattern> 1.307.43 -- src/` returns no implementing module.

| # | Blocked row | Evidence at 1.307.43 | What unblocks it (owner) |
|---|---|---|---|
| 1 | Whisper / Lecture Transcriber / Advanced Audio Recorder — full scope | Local slice ships: `src/whisper-registry.js`, `whisper-wav.js`, `whisper-run.js`, `whisper-note.js`, `whisper-install.js`, `whisper-picker.js` all present at tag. Still out: mobile capture, hosted transcription, auto-graded transcripts | Owner mic + live-window half in `docs/whisper-smoke-test.md` |
| 2 | AI tutor scoring and embedding RAG | No embedding index/model at tag (only model-discovery exclusion of embedding/speech models + "no embeddings" docs, per Nov 24 probe; no drift file adds one) | Approved paid provider + model allow-list (§11 decision 3) |
| 3 | Web lookup, AnkiWeb search, off-device semantic search | No search-provider client at tag (drift adds no search provider; `src/ap-resources.js` link only) | Endpoint + citation/rate-limit policy (§11 decision 5) |
| 4 | Canvas LMS sync and Google Classroom OAuth | `git grep -i "CanvasSync" 1.307.43 -- src/` → no hits; `classroom.*oauth` → no hits | Registered OAuth clients + owning account (§11 decision 6) |
| 5 | CBT `.vce` converter | Explicit exclusion note retained (no drift file implements a converter) | Public format fixture/spec (§11 decision 8) |
| 6 | SAT scaled-score prediction | `git grep -i "scaledScore\|rawToScaled" 1.307.43 -- src/` → no hits; local solver ships | Licensed official raw-to-scaled curve (§11 decision 8) |
| 7 | Code Runner in-plugin execution | `git grep -i "runUserCode\|codeRunner" 1.307.43 -- src/` → no hits (`child_process` still only manages the OpenCode server) | Security decision + sandbox/language allow-list (§11 decision 12) |
| 8 | Misconception diagnosis on a miss | `topMisconceptions` still only groups existing error tags; no named-misconception taxonomy field | Taxonomy + timing + provider fallback decision (§11 decision 13 / D4) |
| 9 | Quiz Generator wider providers and locales | BYOK path + 22 languages ship; no additional provider allow-list added in drift | Provider/model allow-list + locale validation (§11 decision 3) |
| 10 | Spaceforge objective tutor | No tutor provider/objective model at tag; mind map, review bar, statistics ship | Approved tutor provider + objective model (§11 decision 4) |
| 11 | Live AnkiConnect smoke test + live CouchDB two-device verification | Mocked-request tests only; needs owner desktop + 3.x + two devices | Owner runs `docs/anki-smoke-test.md` (§11 E7–E8) |
| 12 | Factual spot-check of AI-generated Spaced Repetition quizzes | Round-trip syntax validation only | Owner review in a real vault (§11 E10) |
| 13 | MDC AI-vision + legacy binary `.ppt`/`.doc` import | Vision is BYOK-keyed only; binary paths are explicit refusals; text OOXML ships | Approved vision provider + binary fixtures (§11 decision 3) |

Owner-facing form with options and recommended defaults: `docs/plan-decisions.md`.

## 2. Drift 1.307.35..1.307.43 — what changed (all shipped, no new open row)

Commits (10, oldest first): `2d5fc09` 1.307.36 → `b5bab2a` 1.307.37 → `fa62d74` retention-history local-day → `17b4f3d` 1.307.38 → `cf03bdb` 1.307.39 → `aafbc3a` 1.307.40 → `ba4433d` 1.307.41 → `21079ef` 1.307.42 (never tagged/published — CI stall) → `84b89ee` harness-notes → `e13c0d8` 1.307.43. Stat: **86 files changed, +3,844 / -876**.

- **ZIP folder-sharing (1.307.36, shipped):** new `src/folder-share.js` — share picker lists the question folder first ("whole vault" when unconfigured), then every folder directly holding a question note with counts (subfolders included); the archive is the existing study-bundle ZIP with `folder` in the manifest, existing notes never overwritten on restore. Surfaced in practice-home shortcut row, Settings → Practice row, and palette commands. Tests: `tests/folder-share.test.js`. Not unfinished — shipped feature, not a plan gate.
- **Stimulus layout fixes + render harness (1.307.39..1.307.43, shipped):** eight-column tables scroll inside `.qt-table-wrap` instead of crushing columns; capped-picture 1 px border no longer overflows its pane; narrow timed tests get separately scrolling panes so timer/finish stay visible. New `tools/stimulus-render/` (`README.md`, `run.mjs`, `fixtures.mjs`, `browser.mjs`): four fixtures (long passage, wide table with unbroken strings, 1200×320 image, long-choice passage) rendered through `PracticeView` + `TestView` at 390 px and 1280 px, measured in headless Chromium, metrics to `artifacts/stimulus-render/metrics.json`. Tests: `tests/stimulus-layout.test.js` (36 cases, one browser), `tests/stimulus-narrow.test.js`. Environment-gated, not unfinished: the test runs only when `QT_CHROME`/`CHROME` names a browser, with per-wait deadlines (20 s connect / 30 s command / 3 min run, test gives up after 4 min) — added because 1.307.42's untagged run stalled CI until the six-hour runner limit. `npm test` without a browser skips it by design.
- **Release-process hardening (1.307.37/1.307.38/fa62d74, shipped):** update notes list only features/fixes, short bullet window, startup headroom, retention-test history derived from the local day. No behaviour contract changed.
- **Plan/doc drift:** only the status line (`v1.307.43 Dec 4`), the verified-numbers line (3,234 pass / 390 source files / 391 modules / 4,382,003 bytes), and the sweep-result date (Dec 4). Gate table, decisions, and audit conclusions unchanged.

## 3. Documented limits (shipped, not hidden; carried over)

- Task chips: no Live Preview (CodeMirror) overlay — reading-view postprocessor only.
- Week-image PNG export: rasterization needs the app window; SVG content is unit-pinned.
- Stimulus layout test: skipped without `QT_CHROME`/`CHROME` by design (see above) — a stated environment condition, not a hidden gap.

## 4. Deferred / decided-against (do not treat as unfinished)

Unchanged from Nov 24: standalone mobile + monetization (§10c, long-term); §C decided-against list (bundled OCR engine, provider TTS/audio commute, pronunciation scoring, paid AI scoring on the user's behalf, web/AnkiWeb search, Canvas/Classroom sync, `.vce` + SAT curves, in-plugin code execution, full keyboard map, second AI runtime, Dataview/Excalibur/Zotero stores, vault-wide rewrites, named misconception taxonomy); Canvas "Still not implemented" lists are deliberate non-absorptions. Verified absent at tag where probed: no bundled `rrule` import, no Stripe/checkout code (`git grep -i "stripe|checkout.*paid" 1.307.43 -- src/` → no hits).

## 5. Probes run for this review (all read-only; HEAD untouched)

```bash
git log -1 --format="%H %ad %s" 1.307.43        # e13c0d8 2026-12-04
git log -1 --format="%H %ad %s" 1.307.35        # 7ba3c3a 2026-11-24
git show 1.307.43:package.json | grep version   # 1.307.43
git show 1.307.43:manifest.json | grep version  # 1.307.43
git diff --name-only 1.307.35..1.307.43         # 86 files incl. folder-share + stimulus-render
git diff 1.307.35..1.307.43 -- plan.md          # status/sweep dates + verified numbers only
git grep -i "scaledScore|rawToScaled" 1.307.43 -- src/      # no hits
git grep -i "runUserCode|codeRunner" 1.307.43 -- src/        # no hits
git grep -i "CanvasSync" 1.307.43 -- src/                    # no hits
git grep -i "classroom.*oauth" 1.307.43 -- src/              # no hits
git grep -i "stripe|checkout.*paid" 1.307.43 -- src/         # no hits
git ls-tree -r --name-only 1.307.43 -- src/ | grep whisper  # 6 modules
```

## 6. Recommended next steps

There is **no code to write locally** until an owner gate resolves. Cheapest order is the one the plan already ranks:

1. Run the two owner sheets (`docs/anki-smoke-test.md`, `docs/whisper-smoke-test.md` mic/live half) and record results.
2. Decide one provider question (§11 decision 3: tutor scoring/RAG vs. Quiz Generator locales vs. MDC vision) — a single allow-list entry unblocks a whole row.
3. Keep the deferred mobile/monetization track deferred; revisit only on demand + data-portability story + maintenance capacity.

*Static review only, against tag 1.307.43 objects. Behavioural claims rest on the recorded suite (3,234 pass / 0 fail per plan header) and the live-drive notes in `docs/release-notes/`, not on a new live pass.*
