# Handoff Notes — Antigravity → Claude Code (`inamorom/hand`)

> **Start with [`CLAUDE.md`](CLAUDE.md)** — it contains Gio's permanent rules, full repository map, commands, and open decisions (`[D1]`) and is loaded automatically when starting `claude` in the repository root.

---

## Status Summary (Completed Foundation)

The initial repository scaffolding, mathematical core, 30-engine *tratto* laboratory, connected-flow calligraphy module, exploratory botanical compositor, printable A4 capture generator, and offline 6-tab Atelier Studio are built and tested in `main`:

- **Core Curve & Envelope Mathematics (`src/core/`):**
  - **John Hobby (1986)** fair spline fitter + centripetal Catmull-Rom + endpoint-pinned curvature wobble (`wobble.ts`).
  - **Decoupled curve stations (`dividePureSpine`)**, explicit **$G^0 / G^1 / C^1 / G^2$ chain & socket continuity**, minimum-variation $G^2$ bridges (`connectSocketsFair`), and nested `StrokeGraph` modules.
  - **1D Parameter Envelope Engine (`src/core/envelopes.ts`):** Manual knots + 6 procedural generators (`plamondon`, `swell`, `taper`, `wave`, `ramp`, `curvature`) across 6 physical channels (`width`, `tilt`, `pressure`, `azimuth`, `speed`, `wetness`), supporting **per-knot & per-span continuity (`step`, `C0`, `C1`, `C2`)** plus global arc-length $s$ **cross-stroke junction continuity (`none`, `C0`, `C1`, `C2`)** across unequal stroke lengths.

- **30 Parametric Tratto Engines & 5 Architecture Proposals (`src/pen/`):**
  - Landmark-anchored Plamondon Sigma-Lognormal kinematics (`dynamics.ts`), 5 cached seamless `512×512` paper substrates (`cold-press`, `laid`, `sketch`, `smooth`, `raw-rice`), 5 sheet tones defaulting to **Pure White `#FFFFFF`** + **Monochrome Black `#111214`**, Kubelka-Munk `K/S` optical pigment mixing (`pigment.ts`), and 5 documented SOTA Engine Architecture Proposals (`A–E`).
  - Full metrological analyzer (`analyzeEvaluatedStroke`), SVG export (`exportSvg.ts`), and interactive world-space camera (`src/studio/camera.ts`, `0.75×–12×` zoom, pan, physical mm scale bar, and debounced macro re-evaluation up to `48 px/mm`).

- **6-Tab Offline Atelier Studio (`src/studio/`):**
  - **Pure White + Black Ink** default with 1-click toggle to **Instrument Colors**, **Dark Slate `#1F242E`**, and 4 additional sheet tones.
  - **7-Color Provenance X-Ray View (`[data-testid="toggle-provenance-xray"]`)** OFF by default to keep normal drafting clean, revealing all 7 color-coded origin/status tags + solo filter + hover rationale bar when enabled.
  - Passive `PointerEvent` (`pressure`, `tiltX`, `tiltY`, `touch-action: none`) support on the Freehand canvas so desktop mouse/trackpad works effortlessly and iPad Air + Apple Pencil works zero-install in Safari.

- **Typography & Printable A4 Capture Kit (`tools/`):**
  - [`tools/font/build_test_font.py`](tools/font/build_test_font.py): compiles an 8-glyph Segno B1 §5 proof-of-concept `.otf` (`CFF` + `GSUB` `calt` cyclic & `.alta` high-entry joins + `OS/2`).
  - [`tools/capture/generate_handwriting_pdfs.py`](tools/capture/generate_handwriting_pdfs.py) + [`tools/capture/data/combinazioni_proposte.csv`](tools/capture/data/combinazioni_proposte.csv): generates exact-mm A4 PDFs (Fase 0 discovery + 6-pen calibration lanes; Fase 1 B3 Minimum Set) plus machine-readable box JSON for future OpenCV scan extraction.

---

## Where Previous Materials Live

- **Inside this repo:**
  - [`CLAUDE.md`](CLAUDE.md) — rules, architecture map, 30-engine inventory, commands, and roadmap.
  - [`README.md`](README.md) — quickstart and overview.
  - [`docs/references/curve-theory.md`](docs/references/curve-theory.md) — spline continuity and curvature theory.
  - [`docs/references/tratto-experiments.md`](docs/references/tratto-experiments.md) — technical reference for all 30 engines, papers, proposals, and Phase 0 calibration.
  - `docs/handoff/` — reserved cleanly for any extra code snippets or excerpts Gio may add manually.
- **Outside git (read-only archives):**
  - Google Drive (`1RF - 2611 - segno`, `1AA - vegetali`, `Fiori e visione animale`).
  - Gio's Windows machine (`C:\Users\giova\raccolta progetti personali`).
  - Print-ready PDFs, high-res specimen PNGs, and offline `tratto_lab.html` live as downloadable session artifacts outside GitHub so the repository stays tiny and fast to clone.
