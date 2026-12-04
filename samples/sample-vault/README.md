# Sample vault

A tiny Obsidian vault holding five question notes and one flashcard in this plugin's own note formats, so anyone can open it and practise without writing a question first.

It exists for demoing and for creator outreach: zip it, attach it, or point at this folder, and the person on the other end has something to click instead of an empty vault and a suggestion to author test questions on camera.

## Open it in a minute

1. In Obsidian, choose **Open folder as vault** and pick this `samples/sample-vault` folder.
2. Install and enable **MCQ Tracker** from **Settings → Community plugins** (or enable it if you already have it installed).
3. Open the plugin's practice home from its ribbon icon or the command palette.
4. Filter to the course **Sample Course** and start practising.

## What is in it

| Path | What it is |
| --- | --- |
| `Questions/sample-001.md` … `sample-004.md` | Four multiple-choice questions in the standard four-choice format, with the key inside a collapsed callout |
| `Questions/math-audit.md` | A math and chemistry rendering check — simple formulas through the built-in fallback, mhchem syntax left for an mhchem-enabled MathJax setup |
| `Cards/sample-card.md` | One flashcard in the front/back note format |
| `.gitignore` | Keeps a copied plugin build (`main.js`, `manifest.json`, `styles.css`) out of commits if you enable the plugin by copying files into `.obsidian/plugins/mcq-tracker/` |

Every question is written for this folder: none of it comes from a textbook, a question bank or a real exam.

## What it is not

This is not the starter pack. For ready-made questions to paste into your own vault — AP World History and SAT Math, plus the format template — use [`../starter-pack`](../starter-pack).
