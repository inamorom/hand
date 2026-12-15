# Handoff Notes — Antigravity → Claude (`inamorom/hand`)

> **Start with [`docs/collab/HANDOFF_TOTALE_PER_CLAUDE.md`](docs/collab/HANDOFF_TOTALE_PER_CLAUDE.md)** *(complete Round-1 review handoff, honest self-critique, 4 Gio photos summary & 8 review questions)* and [`CLAUDE.md`](CLAUDE.md) *(permanent rules, repo map & commands)*.
>
> **Round-1 Instruction:** Review critically and help organize work between Gio, Antigravity, and Claude first (**no edits to `src/` or `tests/` yet**). Save your audit in [`docs/collab/01_CLAUDE_REVIEW.md`](docs/collab/01_CLAUDE_REVIEW.md) if working locally on git, or reply directly in chat.

---

## Verified Repository Snapshot (`main` @ `8eaa9c3`)

- **Baseline + Wave 1 verified:** `npm run typecheck` (`0` errors), `npm test` (`9` test files / `164` tests passed in `73.87s`), `npm run build` (`76` modules, exit `0`, zero binaries committed).
- **What is implemented and tested:**
  - **Core Spine, Continuity & Envelopes (`src/core/`):** Hobby (1986), centripetal Catmull-Rom, curvature wobble, `dividePureSpine`, $G^0/G^1/C^1/G^2$ joins, `connectSocketsFair`, 1D `ParamEnvelope` (`step/C0/C1/C2` per-knot & per-span + global $s$ chain continuity), **plus Wave 1:** arbitrary-depth object nesting (`src/core/objects.ts`, strict `1:1` default scale, `#1..#N` openings, declarative selectors, `ConnectionObjectChoice` weighted-random/cycle/progress/skip), open `CurveGeneratorRegistry` (`src/core/curveGenerators.ts`, 8 families + safe recursive-descent `compileMathExpr`), and open `NodeBehaviorRegistry` (`src/core/nodeBehaviors.ts`, 8 composable behaviors).
  - **30 Parametric *Tratto* Engines + Break Mode (`src/pen/`, `src/studio/views/trattoLab.ts`):** Plamondon kinematics, 5 cached substrates, 5 sheet tones (default Pure White `#FFFFFF` + `#111214`), Kubelka-Munk pigment mixing, Proposals A–E, Macro Zoom (`0.75×–12×` up to `48 px/mm`), Wave 1 F1–F6 strategy calibration, and 100% parameter exposure (`57 PenParams + 7 WobbleConfig`) + `"Break the Pen (Unnatural)"` / `Mutate` / `Reset`. *(Note: Playwright visual PNG inspection after Wave 1 calibration has not run yet.)*
  - **Calligraphy, Meadow Compositor & A4 Capture (`src/calligraphy/`, `src/composition/`, `tools/`):** B1 metrics + `.otf` `calt` proof compiler (`tools/font/build_test_font.py`), printable exact-mm Fase 0/1 A4 PDFs + JSON layout (`tools/capture/generate_handwriting_pdfs.py`), and `composeMeadow` non-overlapping solver.
- **Intentionally Paused (Wave 2 — awaiting Claude's opinion):**
  - Re-exporting & wiring `curveGenerators.ts` + `nodeBehaviors.ts` inside `objects.ts`.
  - Encoding Gio's 4 real drawing photos into `src/core/gioMotifs.ts`.
  - Building the replacement Studio tab `src/studio/views/objectsView.ts` (replacing `ui_preview_deck.html`).
  - Post-calibration Playwright visual audit + updating public GitHub Pages (`https://inamorom.github.io/hand/`, currently still serving pre-Wave 1 `HTTP 200`).

---

## Where Previous Materials Live

- **Inside this repo:**
  - [`docs/collab/HANDOFF_TOTALE_PER_CLAUDE.md`](docs/collab/HANDOFF_TOTALE_PER_CLAUDE.md) — Total review handoff, 6 self-critique tensions, 4 uploaded drawing photo summaries, and 8 structured questions.
  - [`CLAUDE.md`](CLAUDE.md) — Gio's 8 permanent rules, repo map, 30-engine inventory, commands, and roadmap.
  - [`docs/references/curve-theory.md`](docs/references/curve-theory.md) — Freya Holmér splines, continuity, curvature, Hobby, and wobble theory.
  - [`docs/references/curve-generation-research.md`](docs/references/curve-generation-research.md) — 8-family mathematical & generative curve research report (Italian).
  - [`docs/references/tratto-experiments.md`](docs/references/tratto-experiments.md) — Engine proposals (`A–E`), substrate physics, provenance taxonomy, and Phase 0 calibration protocol.
- **Outside git (read-only archives):**
  - Google Drive (`1RF - 2611 - segno`, `1AA - vegetali`, `Fiori e visione animale`).
  - Gio's Windows machine (`C:\Users\giova\raccolta progetti personali`).

