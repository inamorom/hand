# inamorom / hand · Parametric Tratto, Connected Flow & Composition Atelier

A unified parametric drawing, physical media simulation, connected-flow calligraphy, and procedural composition workbench built around one shared geometric backbone:

**`Spline Spine (CubicBezier[])` → `Continuity & Socket Frame (G0/G1/C1/G2)` → `1D Parameter Envelopes (step/C0/C1/C2)` → `Plamondon Kinematics` → `30 Parametric Pen/Chalk/Nib Engines`**

Designed for desktop browser drafting (and zero-install offline HTML), defaulting to **Monochrome Black (`#111214`) on Pure White (`#FFFFFF`)** abstract study with instant switching to **5 parametric paper textures**, **5 sheet tones** (including `#1F242E` Drafting Slate for opaque chalks), and a dedicated toggleable **7-Color Provenance X-Ray View**.

---

## Quick Start

```bash
npm install
npm run dev           # Start live local development server
npm run typecheck     # Strict TypeScript check (tsc --noEmit)
npm test              # Run all Vitest suites (incl. scene fingerprints)
npm run test:update   # Re-record fingerprints after an INTENDED drawing change (say why in the PR)
npm run build         # Production multi-file build -> dist/
npm run build:single  # Single offline zero-CDN HTML -> dist-single/index.html
npm run build:prove   # S1 trial page (anemone from base pieces: nodes and direct click) as one HTML -> dist-prove/prove.html
```

The font test needs Python with `tools/requirements.txt` (`python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt`, then `FONT_PYTHON=.venv/bin/python npm test`); without it that one test is skipped with a warning. Every PR runs typecheck, tests and build in GitHub Actions (`.github/workflows/ci.yml`).

---

## Key Capabilities

- **30 Parametric *Tratto* Engines Across 5 Architecture Families (Proposals A–E):**
  - **Gio's 4 Real Pens + Hyper-Real:** `s1-fineliner-308`, `s1-lumocolor-halo`, `s2-pocket-brush`, `s-pentel-hyperreal` (36-hair elastic bristle particles), `s3-woody-dry`, `s3-woody-dry-side`, `s3-woody-wet` (continuous 0–100% K-M watercolor wash).
  - **Bic & Gessi Chalks:** `s-bic-ballpoint` (oily paste veil, turn globs, skips), `s-gesso-pastel` (Soft Chalk with Dry↔Creamy macro balance slider), `s-gesso-conte` (Rectangular Conté `1.1↔8.2 mm` edge/plane flip).
  - **Specialty & Calligraphy Nibs:** `s-sailor-fude`, `s-kakimori-brass`, `s-pilot-parallel` (Kubelka-Munk twin-ink blend), `s-ruling-pen` (+ velocity spatter), `s5-broad-nib`, `s5-pointed-flex`, `s5-architect-nib`, `s-dip-quill`, `s-bamboo-reed`.
  - **Dry, Wet & Graphic Experiments:** `s4-quilted-exemplar` (Efros-Freeman min-error quilting), `s-sumi-wick` (anisotropic capillary fibrils), `s-graphite-pencil`, `s-charcoal-vine`, `s5-skeletal-brush`, `s6-hybrid-grain`, `s-ink-hatch`, `s-stipple-pointillism`, `s-engraving-burin`, `s-sketchy-multipass`, `s-calligraphic-ribbon-3d`.
- **5 Parametric Paper Substrates & 5 Sheet Tones:** `cold-press`, `laid`, `sketch`, `smooth`, `raw-rice` paired with `white` (`#FFFFFF` default), `cotton` (`#FAF7F0`), `bristol` (`#F7F9FC`), `kraft` (`#DFCFAF`), and `slate` (`#1F242E`).
- **1D Parameter Envelope & Cross-Stroke Continuity Editor:** Interactive arc-length graph (`Width`, `Tilt °`, `Pressure`, `Azimuth °`, `Speed`, `Wetness`) with **per-knot & per-span continuity (`■ Step`, `◆ C0`, `● C1 + tangent handles`, `◎ C2`)**, **global arc-length multi-segment chain continuity (`Free / C0 / C1 / C2`)**, and a live **On-Line Envelope Overlay**.
- **Macro Microscope Zoom (`0.75×–12×`) & Pan:** Cursor-centered wheel/pinch zoom, synchronized A/B camera lockstep, live physical `mm` scale bar, and automatic debounced raster macro re-evaluation up to `48 px/mm`.
- **Printable A4 Capture Kit (`tools/capture/generate_handwriting_pdfs.py`):** Exact-mm vector A4 PDFs for Segno Fase 0 (print scale check + 4 drop-out grid bands + discovery + 6-pen physics calibration) and Fase 1 Minimum Set (derived from `tools/capture/data/combinazioni_proposte.csv`), plus machine-readable box JSON for OpenCV extraction.
- **OpenType B1 §5 Test Font Compiler (`tools/font/build_test_font.py`):** Compiles 8 evaluated glyphs (`a`, `a.v2`, `a.v3`, `o`, `n`, `n.alta`, `space`, `.notdef`) into a `CFF` `.otf` with `GSUB` `calt` rules.

---

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — Permanent working rules, repository map, and PR workflow for Claude & Antigravity.
- [`INTENTO.md`](INTENTO.md) — Gio's creative intent (Intent vs proposed Spec) and organized verbatim message log.
- [`PIANO.md`](PIANO.md) — Single living collaboration plan (where we are, decisions & rationale, open questions for Gio, and Drive `HAND` media links).
- [`docs/references/curve-theory.md`](docs/references/curve-theory.md) — Spline continuity ($G^0/G^1/C^1/G^2$), curvature, John Hobby (1986), and endpoint-pinned wobble theory.
- [`docs/references/curve-generation-research.md`](docs/references/curve-generation-research.md) — Deep-dive research on 8 mathematical & generative curve families (Italian).
- [`docs/references/tratto-experiments.md`](docs/references/tratto-experiments.md) — Engine architecture proposals (`A–E`), substrate physics, provenance taxonomy, and Phase 0 calibration protocol.
