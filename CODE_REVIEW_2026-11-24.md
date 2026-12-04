# Code Review — mcq-tracker vs plan.md (Nov 24, 2026)

**Repo:** `github.com/ifriedenson/mcq-tracker`
**Reviewed commit:** `7ba3c3a` — Release 1.307.35 (`package.json` + `manifest.json` both `1.307.35`)
**Plan source:** `plan.md` (3,072 lines), plus `plan-to-implement.md`, `plan-completed.md`, `docs/plan-decisions.md`, `docs/plan-implementation-audit.md`, `docs/whisper-plan.md`
**Code measured:** `src/*.js` = 389 modules, `tests/*.test.js` = 376 files
**Method:** static review only — read plan headings/gate table, probed `src/` for each gated capability, checked documented limits. No live Obsidian window, device, provider key, Anki desktop, or CouchDB server was available here, which is exactly what the gates require. Full test suite was **not** re-run for this review; the last recorded gates are `npm run check` clean + ~3,190 pass / 0 fail (AGENTS.md, 1.307.35).

> Note: the existing `code-review.md` at repo root is stale — it reviews v1.168.1 from Nov 1, 2026 ("What you need to learn" handoff). This file supersedes it for the "what is unfinished?" question. It is intentionally **not** overwriting that file.

## Verdict

**There are 0 unfinished, locally-buildable plan rows.** Every checkbox in `plan.md` is `[x]` (112 roadmap rows; 0 `[~]`, 0 `[ ]` — the one `- [ ]` string in the file is prose about the Tasks plugin's syntax, not a plan row). This matches `plan-to-implement.md` ("0 unchecked, 0 partial, no locally implementable row left open") and the Nov 22 audit in `docs/plan-implementation-audit.md`.

Everything still "unfinished" falls into one of three buckets, all **by plan design**:

1. **13 gated rows** (§3.9.6) — each needs an owner input this environment does not have (provider/key, OAuth account, fixture, device, or security decision). "Gated means the feature is not implemented because the named external input is absent; it is not a claim that the feature works" (plan.md §11).
2. **2 documented implementation limits** from the 1.307.25 finish-scope pass — shipped with limits stated, not hidden.
3. **Deferred / decided-against tracks** — explicitly not near-term work; proposing them again needs an owner decision.

## 1. Gated rows (the only true "unfinished" list) — §3.9.6

Verified by code search on this checkout. "Absent" means no implementing module exists; local slices noted where the plan says they ship.

| # | Blocked row | Evidence in this checkout | What unblocks it (owner) |
|---|---|---|---|
| 1 | Whisper / Lecture Transcriber / Advanced Audio Recorder — full scope | Local slice **ships**: `src/whisper-registry.js`, `whisper-wav.js`, `whisper-run.js`, `whisper-note.js`, `whisper-install.js`, `whisper-picker.js`; plan `docs/whisper-plan.md`; verified end-to-end on Linux in 1.307.34. Still out: mobile capture, hosted transcription, auto-graded transcripts | Owner mic + live-window half in `docs/whisper-smoke-test.md` |
| 2 | AI tutor scoring and embedding RAG | No embedding index/model. Only hit for "embedding" in `src/` is the model-discovery filter that *excludes* embedding/speech models + docs stating "no embeddings" | Approved paid provider + model allow-list (§11 decision 3). Feynman feedback on user's own provider already ships |
| 3 | Web lookup, AnkiWeb search, off-device semantic search | No search-provider client in `src/` (only a link URL in `src/ap-resources.js`). Local cited vault search ships | Endpoint + citation/rate-limit policy (§11 decision 5) |
| 4 | Canvas LMS sync and Google Classroom OAuth | No OAuth client, no LMS sync code (`canvas*lms`, `classroom*oauth`, `CanvasSync`: no hits) | Registered OAuth clients + owning account (§11 decision 6) |
| 5 | CBT `.vce` converter | Only an explicit exclusion note (`src/study-tool-settings.js:688`: "The binary .vce converter is not included") | Public format fixture/spec (§11 decision 8) |
| 6 | SAT scaled-score prediction | No `scaledScore` / `rawToScaled` in `src/`; local solver ships | Licensed official raw-to-scaled curve (§11 decision 8) |
| 7 | Code Runner in-plugin execution | `child_process` only manages the OpenCode server (`src/opencode-manager.js`); `runUserCode` / `codeRunner`: no hits | Security decision + sandbox/language allow-list (§11 decision 12) |
| 8 | Misconception diagnosis on a miss | `topMisconceptions` in `src/knowledge-record.js` only groups existing error tags; no named-misconception field, no auto re-check question | Taxonomy + timing + provider fallback decision (§11 decision 13 / D4) |
| 9 | Quiz Generator wider providers and locales | BYOK path + 22 languages ship; no additional provider allow-list | Provider/model allow-list + locale validation (§11 decision 3) |
| 10 | Spaceforge objective tutor | No tutor provider/objective model; mind map, review bar, statistics ship | Approved tutor provider + objective model (§11 decision 4) |
| 11 | Live AnkiConnect smoke test + live CouchDB two-device verification | Mocked-request tests only | Owner runs `docs/anki-smoke-test.md` on a desktop; CouchDB path needs 3.x + two devices (§11 E7–E8) |
| 12 | Factual spot-check of AI-generated Spaced Repetition quizzes | Round-trip syntax validation only | Owner review in a real vault (§11 E10) |
| 13 | MDC AI-vision + legacy binary `.ppt`/`.doc` import | Vision is BYOK-keyed only; binary paths are explicit refusals. Text OOXML (`.pptx/.pptm/.ppsx/.docx/.docm/.odt/.odp`) ships | Approved vision provider + binary fixtures (§11 decision 3) |

Owner-facing form with options and recommended defaults: `docs/plan-decisions.md`.

## 2. Documented limits (shipped, not hidden)

From the 1.307.25 finish-scope pass (`plan.md` Current focus + AGENTS.md):

- **Task chips have no Live Preview (CodeMirror) overlay** — reading-view postprocessor only (`src/task-chips.js`, `tests/task-chips.test.js`). Reason recorded: untestable here + bundle risk.
- **Week-image PNG export needs the app window** — SVG content is unit-pinned (`src/week-image.js`, `tests/week-image.test.js`); rasterization runs in-app.

Both are recorded limits, not open rows.

## 3. Owner-run procedures still pending (not code work)

- `docs/anki-smoke-test.md` — owner desktop run (Nov 23, 2026 sheet).
- `docs/whisper-smoke-test.md` — now **only** the owner's microphone + live-window half; headless half is done.
- `docs/mobile-layout.md` checklist — optional owner follow-up. Code level is closed (18/18 `tests/mobile-practice.test.js`, 600 px render); **no physical iOS/Android device result is claimed**.

## 4. Deferred / decided-against (do not treat as unfinished)

- **Standalone mobile + monetization** (`plan.md` §10c, `plan-to-implement.md`): explicitly long-term, not near-term. React Native/Expo, EAS, auth/storage/compliance, and freemium/AI-packs/content-packs are exploratory options only.
- **§C decided-against**: bundled OCR engine, provider TTS / audio commute, pronunciation scoring, paid AI scoring on the user's behalf, web/AnkiWeb search, Canvas/Google Classroom sync, `.vce` + SAT curves, in-plugin code execution, full 1/2/3/U keyboard map, second AI runtime, Dataview/Excalidraw/Zotero stores, vault-wide rewrites, named misconception taxonomy. Verified absent (e.g. no bundled `rrule` library — the `rrule` strings are the ICS property parsed locally; `src/practice-keys.js` is the minimal map; no Stripe/checkout in `src/`).
- **Canvas "Still not implemented" lists** (`docs/canvas-mind-map.md`, `canvas-auto-link.md`, `canvas-kanban.md`, `canvas-presentations.md`): drawing/ink, column view, ELK loop + orthogonal layouts, smart groups, portals, minimap, frames, etc. These are **deliberately not absorbed** (EPL-2.0 engine declined; plugin stays dependency-free; no `x-opc` private model in user boards) — not open plan rows.

## 5. Probes run for this review

```bash
git remote -v          # origin https://github.com/ifriedenson/mcq-tracker.git
git log --oneline -5   # 7ba3c3a Release 1.307.35 at HEAD
ls src/*.js | wc -l    # 389
ls tests/*.test.js | wc -l  # 376
grep -rni "embedding" src/            # only exclusion/filter hits
grep -rni "canvas.*lms|classroom.*oauth|CanvasSync" src/  # no hits
grep -rni "scaledScore|rawToScaled" src/                  # no hits
grep -rni "runUserCode|codeRunner" src/                    # no hits
grep -rn "Still not implemented" docs/*.md                # 4 canvas docs (deliberate)
```

## 6. Recommended next steps

There is **no code to write locally** until an owner gate resolves. If the owner wants movement, the cheapest order is the one the plan already ranks:

1. Run the two owner sheets (`docs/anki-smoke-test.md`, `docs/whisper-smoke-test.md` mic/live half) and record results — closes gates 1 and 11 without new code.
2. Decide one provider question (§11 decision 3: tutor scoring/RAG vs. Quiz Generator locales vs. MDC vision) — a single allow-list entry unblocks a whole row.
3. Keep the deferred mobile/monetization track deferred; revisit only on demand + data-portability story + maintenance capacity.

*Static review only. Behavioural claims rest on the recorded suite and the live-drive notes in `docs/release-notes/`, not on a new live pass.*
