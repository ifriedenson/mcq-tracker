# MCQ Tracker: Anki comparison, tracking parity, prior art and growth plan

Compiled 2026-12-04 from the research done in a single Codebuff chat, because none of it was saved anywhere else.

**Scope and method.** Everything about other tools comes from their public READMEs, community-plugin listings and the authors' own posts. None of those plugins was installed or run for this research; neither Obsidian nor Anki was available in the environment where it was written. Claims about MCQ Tracker itself come from reading its source and docs in this repository, so those are checked against code rather than marketing.

**Baseline:** MCQ Tracker v1.307.36 (2026-11-25).

---

## 1. Can Anki add-ons replicate everything MCQ Tracker does?

### 1.1 What the Anki bridge actually is

MCQ Tracker is an Obsidian community plugin, not an Anki add-on. Anki support is an optional module, and it is **off by default**:

| Detail | Value |
| --- | --- |
| Setting default | `DEFAULT_ANKI_CONNECT.enabled: false` |
| Endpoint | `http://127.0.0.1:8765` (AnkiConnect's default) |
| Protocol version | `ANKI_VERSION = 6` |
| Request timeout | 20 s |
| Direction | Obsidian → Anki (push), plus `.apkg` import/export |

The important implementation detail is in `src/anki-connect.js`. The note builder and the `cardAnswer()` helper push **only the correct choice**. Distractors are dropped, so a question pushed to Anki arrives as a Basic or Cloze note, not as an interactive multiple-choice card. Anki never presents the options, never records which wrong option you picked, and never grades the pick.

Scheduling metadata is also one-way in practice: `anki_due`, `anki_interval`, `anki_reps` and `anki_lapses` are kept on the note as metadata "rather than translated into a different scheduler". MCQ Tracker keeps its own `next_review`, `srs`/`sm2` and `scheduler` fields.

### 1.2 Verdict on the narrow question: yes, add-ons can cover the bridge

Technically there is no barrier here, because **AnkiConnect is itself an add-on**. If the question is "can an Anki add-on do what MCQ Tracker's Anki integration does", the answer is trivially yes — the integration is a client for an add-on's HTTP API. The ecosystem already contains multiple-choice add-ons and Markdown-to-Anki add-ons, so both halves (authoring MCQs in Markdown, getting them into Anki) exist independently.

Two caveats that matter more than the technical answer:

- **Add-ons are desktop-only.** AnkiDroid and AnkiMobile run no add-ons, so anything built this way stops at the desktop boundary. That is a real limitation for a student who reviews on a phone.
- **The bridge is the least differentiated part of MCQ Tracker.** Matching it is not the same as matching the product.

### 1.3 Where MCQ Tracker is weaker inside Anki

Being honest about the direction of the comparison: if your goal is *practising MCQs inside Anki*, MCQ Tracker is not the tool. Because the pushed note keeps only the correct answer:

- there is no distractor set to choose between;
- there is no record of which wrong option you chose;
- there is no per-option feedback;
- the review is a flashcard review wearing a question's clothes.

If that is what you want, an Anki MCQ add-on (or a note type with the options as fields) is the better answer, not MCQ Tracker.

### 1.4 Why someone would still choose MCQ Tracker over an Anki setup

The case does not rest on the bridge. It rests on the workspace *around* it, which no Anki add-on reproduces because it is not an Anki-shaped problem:

| What you get | Why an Anki add-on does not cover it |
| --- | --- |
| Question notes are ordinary Markdown in your vault | Add-on state lives in Anki's collection, not your notes |
| Timed, multi-section practice tests with a navigator, mark-for-review, option shuffle and a pass mark | Anki has no exam-simulation layer |
| Free response, student-produced response, numeric and units, matching, select-all | Anki note types can render these, but nothing grades or times them as an exam |
| Per-attempt history written into the question note's properties | Add-on data is inside `collection.anki2` |
| Confidence rating and mistake tag per attempt | Not an Anki concept |
| Gradebook and calendar over the same data | Separate app, separate store |
| Works with AI fully off; no account, no telemetry | Comparable, but adds no advantage |

The one-sentence version: **an Anki add-on can replace the pipe; it cannot replace the exam.**

---

## 2. Could an existing Anki user get MCQ-Tracker-style tracking?

This was the second question, and the answer is "partly, and the gap is specific".

Anki does record a lot. The `revlog` table has columns `id, cid, usn, ease, ivl, lastIvl, factor, time, type`, where `ease` is the button pressed (1 = Again, 2 = Hard, 3 = Good, 4 = Easy) and `time` is milliseconds spent. Built-in stats include an **Answer Buttons** graph with a "% correct" figure and a **True Retention** table broken down by card maturity, and Card Info shows a card's history. So the raw material for tracking is there.

The difference is what "correct" means. **Anki records a self-assessment; MCQ Tracker records an objective outcome.** That is the whole gap, and everything else follows from it.

| # | Dimension | Anki built-in | Anki + add-ons | MCQ Tracker |
| --- | --- | --- | --- | --- |
| 1 | Per-attempt record | Yes, in `revlog` | Yes, richer | Yes, in the note's `history` |
| 2 | What is recorded as the outcome | Button pressed (`ease` 1–4) | Can record the chosen answer | The chosen option, graded against the key (`result`) |
| 3 | Which answer was chosen | No | Possible with a custom note type | Yes (`last_answer`, per-history-row `answer`) |
| 4 | Time per attempt | Yes, `time` in ms | Yes | Yes, `seconds` per history row + `time_spent_total` |
| 5 | Confidence rating | No | Custom field only | Yes, per attempt (`last_confidence`) |
| 6 | Why it was missed | No | Custom field only | Yes, mistake tag (`last_error_type`) |
| 7 | Attempt counter and streak | Derived from reviews | Yes | Yes (`attempts`, `correct_count`, `streak`) |
| 8 | Free-text answer grading | No | Add-on dependent | Yes, FRQ/SPR with rubrics |
| 9 | Per-topic / per-skill accuracy | Deck and tag level, not skill | Possible via tags | Yes, by course/skill/difficulty |
| 10 | Where the history lives | `collection.anki2` | Collection, or a sidecar | The question note's YAML properties |
| 11 | Scheduler | SM-2 (FSRS optional) | Add-on schedulers | Interval ladder by default; FSRS and SM-2 available |
| 12 | Leech handling | Built-in leech tag/suspend | Extendable | `leech`, `needs_fixing`, `study_status` |
| 13 | Retention and maturity stats | True Retention, Answer Buttons | Extended stats add-ons | `retentionByMaturity`, `maturityOf`, insights dashboard |
| 14 | Portability of the data | Collection database | Collection database | Plain Markdown properties, readable without the plugin |

### The two consequences worth remembering

**1. "Accuracy" means different things in the two systems.** Anki's "% correct" is the share of reviews where you pressed Good or Easy. MCQ Tracker's accuracy is the share of attempts where you picked the right option. A student can have excellent Anki stats and still be guessing on exam-style questions, because Anki never asked them to discriminate between plausible answers.

**2. Adopting both gives you two schedules unless you decide otherwise.** MCQ Tracker keeps Anki's scheduling values as metadata rather than treating Anki as the scheduler. Running both without setting `contentAuthority: "obsidian"` means two review queues disagreeing about when you should see a question.

If you are an existing Anki user, the sane migration is: keep Anki for recall, bring only the exam-style questions here, and let one system own the schedule.

---

## 3. Prior art: has anyone built something like MCQ Tracker?

The premise behind the original question ("and if not, why?") turned out to be false. **Several tools are close, and at least one is closer than expected.** What nobody has built is the specific union.

### 3.1 The near-misses

| Tool | Closest to | Where it stops |
| --- | --- | --- |
| **Yiji Study** | The closest overall: question banks, PDF/DOCX import with per-item review, mock papers, a mistake notebook, consolidation on a 1/3/7/14/30-day ladder | Chinese UI, three question types, no FSRS/SM-2, ~149 installs |
| **EasyQuiz** | Per-question `stats` and `history` in note YAML, five types, error-rate round filters | No PDF import, no timed test, cross-round stats explicitly unimplemented |
| **CBT Exam Simulator** | Seven types including select-all, matching, short and long answer; timed exams; adaptive mode; sidecar `{exam-title}-history.md` | No extraction from PDFs, no scheduler, ~2k installs |
| **CQuiz** | Timed exams, penalty scoring, exam-history dashboard, SM-2 priority | History is per exam, not per question; two commits total |
| **Omni Quiz** | Question authoring and practice inside Obsidian | No schedule driven by objective results |
| **Smart Quiz Tutor** | Tutoring flow over questions | No exam simulation, no attempt-level analytics |
| **Spaceforge** | FSRS, calendar, Pomodoro, AI tutor, objective tracking | Card- and objective-first; no timed multi-section exam, no FRQ, no mistake analytics |
| **LearnKit** | The category leader (~29.5k installs), native study system, Anki import | Card-first by design; the exam layer is absent |
| **Adaptive Practice** | Fluency-aware scheduling, broad provider support | No question-first exam workflow |
| **RemNote** | Notes plus spaced repetition plus a paid AI MCQ mode | MCQ generation is a paid AI feature, not an exam workflow |
| **Notion / Excel error logs** | Exactly the thing students actually use today: log the question, the wrong answer, the reason | Manual, no scheduling, no timed practice, no extraction |

### 3.2 What only MCQ Tracker combines

Six capabilities appear together in no other tool found:

1. **Objective grading of the chosen option drives the schedule** — not a self-rating, not a "seen it" counter.
2. **Per-attempt history stored on the question note** — timestamp, result, seconds, the answer given, confidence, mistake tag, attempt id, variant.
3. **Confidence calibration** — you record how sure you were, so "right but unsure" is visible as a distinct state from "right and confident".
4. **Blind, answer-key-verified PDF extraction** — questions and the printed key are read separately, then checked against each other, so a model's guess cannot silently become the answer.
5. **Multi-section timed tests** with FRQ, SPR, numeric-with-units and matching, not just multiple choice.
6. **A gradebook and calendar over the same attempts** — the practice data and the course data are one dataset.

Each of those exists somewhere. The intersection does not.

### 3.3 Why the union is still unbuilt

Six structural reasons, in rough order of weight:

1. **Content is the moat, not the software.** The tools with traction ship or source question banks. A tracker with no questions asks the user to do the hardest part first.
2. **PDF and answer-key extraction is per-source grind.** Every exam board, textbook and scanned handout lays out differently. It is unglamorous, hard to test, and never "done" — which is exactly why it is defensible once built.
3. **The market is tiny.** Across this niche the install ceiling is roughly 30k, the plugins are free and MIT-licensed, and the buyers are students.
4. **The free incumbent is a spreadsheet.** An error log in Notion or Excel costs nothing and is good enough for most people, so the product must be dramatically better before it is worth switching.
5. **Ecosystem gravity pulls toward flashcards.** RemNote's own documentation discourages using MCQ as the primary mode, because recall-first is the better default for most material.
6. **The full scope is a solo-developer year.** Extraction, exam simulation, scheduling, analytics, gradebook and calendar is not a weekend plugin, and each piece needs its own tests.

**The honest summary:** the components are unoriginal and the combination is unclaimed. That is a good position only if the extraction and the exam layer are real — which is why they are the parts worth defending.

---

## 4. Growth plan

Source: `docs/grow.md` (written 2026-11-16, baseline 1.307.16) and `docs/growth/README.md`. Numbers below are from Obsidian Stats and the community listing, read on 2026-11-16.

### 4.1 The scoreboard

| Plugin | Listed since | Downloads | Stars | Days listed | Downloads/day | Issues | Commits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LearnKit** (was Sprout) | 2026-05-14 | 29,575 | 183 | 143 | ~207 | 116 | 634 |
| **Spaceforge** | ~May 2026 | 2,667 | 15 | 180 | ~15 | 1 | 55 |
| **Adaptive Practice** | ~Aug 2026 | 686 | 1 | 75 | ~9 | 0 | 134 |
| **MCQ Tracker** | ~2026-10-31 | 884 | 2 | 17 | ~52 | 0 | 570 |

Three readings of that table:

- **Distribution, not engineering, is the gap.** Adaptive Practice has more commits than Spaceforge and the fewest downloads. LearnKit is 43× Adaptive Practice on roughly comparable effort per feature.
- **The download counter counts installs *and* updates.** This repo shipped dozens of point releases in 17 days, so its 884 is the least trustworthy number in the table. It does not mean "second only to LearnKit".
- **Three things are certain regardless of the counter:** the plugin had never been announced in any public channel, the listing showed **0 reviews**, and GitHub showed **0 issues**.

### 4.2 What the two that grew actually did

**LearnKit** — six months of build-in-public, then a rename:

- beta shipped via BRAT months before listing, with at least three Reddit posts before it was installable from the store;
- the first stable post contained a heading literally titled "Why Sprout and not other spaced repetition plugins?";
- the follow-up post was built on user requests ("one of the most requested additions was audio support");
- renamed Sprout → LearnKit and broadened the category from "flashcards" to "a native study system for your Obsidian vault";
- invested in the listing surface: docs site, branded banners, FAQ, privacy disclosure, translations;
- used Anki import as the wedge into the largest addressable pool;
- result: 116 issues and 104 PRs.

**Spaceforge** — the update-post play:

- launch post was a dense feature dump, flaired `showcase`, and it worked slowly (~15/day);
- came back with version in the title: "Spaceforge v1.1.0 — Anki support, adaptive AI tutor…";
- credited a commenter by username for a UX fix;
- fought in the comments, politely, on positioning;
- ~1,907 downloads at day 157 → 2,667 at day 180, i.e. ~33/day after the post against a ~15/day lifetime average. **A single good update post roughly doubled the run rate** (inference: timing is close, attribution is not measured).

**Adaptive Practice** — the cautionary tale: 134 commits of sophisticated work, 686 downloads, and an entire public launch consisting of one post titled "Adaptive Practice is on the community page!" with ~1 upvote.

Common threads in the two that grew: public, specific, dated, repeated posts; a **named audience** (medical student, language learners, Anki refugees — not "Obsidian users"); positioning stated in the post *and* in the comments; a migration path from Anki rather than a demand to abandon it; shipping what users asked for and saying so by name; a polished listing.

### 4.3 The plan, ranked by return per hour

**This week**

1. **Post the launch on r/ObsidianMD.** Listed for 17 days, never announced. Flair `showcase`, personal account, and **sit in the comments for the first four hours** — that is where Spaceforge's positioning happened. Copy in `grow.md` §4.1.
2. **Post the forum release thread.** `forum.obsidian.md` → Share & showcase → Plugins, tag `plugin-release`. Permanent and indexed, so it goes first. `grow.md` §4.3.
3. **Post in Discord `#updates`.** Needs the developer role. Two sentences and a link. `grow.md` §4.4.
4. **Ask the existing users for a review.** The listing sits at 0 reviews while LearnKit shows two 5-star write-ups, and reviews are visible inside Obsidian. `grow.md` §4.6.

**Next two weeks**

5. **Run the update-post loop every 3–4 weeks.** The most proven tactic in the data. Version in the title, three changes, one user credited. `grow.md` §4.2.
6. **Pitch the two newsletters** — This Week in Obsidian and Obsidian Stats. One short plain-text email each. `grow.md` §4.7.
7. **Reposition from "flashcards" to "exam practice"** in the manifest description, README title, landing page H1 and every post title. LearnKit won by renaming into a bigger category; this category is uncrowded.

**Next month**

8. **Get into a video.** Target Obsidian productivity channels and exam-prep channels separately; offer the demo vault in `samples/sample-vault` so nobody has to author questions on camera.
9. **Ship one thing a named audience asked for**, using the Tally form as input, and say who asked.
10. **Enter Obsidian October** and any fitting Gems of the Year category next cycle.

### 4.4 Anti-playbook

- Don't launch with "it's available now" — that is Adaptive Practice's entire footprint.
- Don't rely on the listing; 10,000+ plugins are in the directory. It is a checkout page, not a shop window.
- Don't publish a feature dump with no user in it.
- Don't let downloads stand in for a community.
- Don't ship silently for 570 commits, which is what has happened so far.

### 4.5 What to measure

Record weekly, on a Monday, in the table in `grow.md` §7:

| Week of | Downloads (total) | Δ week | Listing reviews | GitHub stars | Issues | Tally responses |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-16 | 884 | — (baseline) | 0 | 2 | 0 | not measured |

Watch **Δ week**, not the total. A good post shows up within 48 hours. A post that produces downloads but no reviews and no form responses did not produce engaged users — judge the first four hours by comments, not by the counter.

### 4.6 The 30-day checklist

Done in the repo: README review ask, category rename, metrics baseline row, demo vault (`samples/sample-vault`).

Yours to send, in this order — each needs an account this repo cannot log into:

- [ ] Forum Share & showcase thread, `plugin-release` tag (`grow.md` §4.3)
- [ ] Discord `#updates` message, after getting the developer role (`grow.md` §4.4)
- [ ] r/ObsidianMD launch post (`grow.md` §4.1), replies for four hours
- [ ] Two newsletter emails (`grow.md` §4.7)
- [ ] One creator outreach per channel type, demo vault offered (`grow.md` §4.8)
- [ ] Next release: version-in-title update post (`grow.md` §4.2)

Order matters: the forum thread and Discord message are permanent and indexed, so they should exist *before* Reddit drives people to search.

### 4.7 Positioning lines, ready to paste

- **One-liner:** `Exam-style practice from your notes: timed tests, confidence ratings, mistake tags and spaced review. Works offline. AI is optional.`
- **Category sentence:** "Question-first, not card-first."
- **Long line:** "The other study plugins help you remember facts. MCQ Tracker helps you sit the exam."
- **Technical credibility:** "Your review state lives in your notes' properties, not in a plugin database — so it survives a reinstall and stays readable without the plugin."
- **Honesty line (keep it; it converts better than hype):** "It ships no questions. You bring those."

---

## 5. Open items this research surfaced

Things that need a human, not another commit:

- `docs/anki-smoke-test.md` — the live AnkiConnect sheet. The automated suite mocks every AnkiConnect request, so real Anki behaviour is still unverified.
- `docs/whisper-smoke-test.md` — a real microphone, a live Obsidian window, multilingual audio, a 45-minute lecture's memory use.
- The gated rows in `plan.md` §3.9.6 that need a dependency, credential, device or an owner decision.

## 6. Sources and caveats

- **Anki facts:** `revlog` schema and `ease` semantics, built-in Answer Buttons / True Retention stats, Card Info history, and the desktop-only nature of add-ons — from Anki's documentation and manual.
- **MCQ Tracker facts:** `src/anki-connect.js`, `src/apkg.js`, `src/apkg-export.js`, `src/anki-schedule.js`, `src/auto-anki.js`, `src/text2anki.js`, `docs/property-schema.md`, `docs/PARITY_AUDIT.md`, `docs/capability-inventory.md`, `README.md`.
- **Prior art:** the community-plugin listings and READMEs for Yiji Study, EasyQuiz, CBT Exam Simulator, CQuiz, Omni Quiz, Smart Quiz Tutor, Spaceforge, LearnKit, Adaptive Practice and RemNote. Install counts from Obsidian Stats or the listings, read November 2026.
- **Growth numbers:** `docs/grow.md` §1 and §9, from Obsidian Stats plugin pages and the authors' own r/ObsidianMD posts (`1qo80o1`, `1qztt9u`, `1rhts0x`, `1tjcsg6`, `1x9pu45`, `1uqnvo2`).
- **Caveats that must travel with this file:**
  - Comparisons of other plugins are **README- and listing-based**, not hands-on. A feature described in a README may be shallower in practice.
  - Install counts include update events, so they overstate users — and overstate them most for whichever plugin ships the most versions, which is this one.
  - The LearnKit community-page body did not render when checked; that row relies on its blurb and `docs/grow.md`.
  - The "~33/day after the update post" figure assumes the post caused it. That is inference, not measured attribution.
  - No tool in this comparison exposes analytics, so **nothing here is a user count**.
