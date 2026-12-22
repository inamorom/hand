# CLAUDE.md — Project Guide & Permanent Working Contract (`inamorom/hand`)

> [!IMPORTANT]
> **COLLABORATION CONTRACT (`INTENTO.md` · `PIANO.md` · PR Review · Drive `HAND`):**
> 1. **Read [`INTENTO.md`](INTENTO.md) (Gio's literal voice & intent vs specs) and [`PIANO.md`](PIANO.md) first; update `PIANO.md` (and `INTENTO.md` if intent changes) in place.** No extra or numbered handoff docs!
> 2. **Code work goes through a Pull Request** explaining what changed, verification results, and what remains; the other agent reviews before merge. *(Plan: two tracks in waves, see `PIANO.md` §2.)*
> 3. **Photos, scans, and renders go in Google Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U)** (`1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U`), never in git.

Welcome, Claude Code! **Gio** (based in Italy) is building a unified parametric drawing, pen-physics (*tratto*), connected-flow composition, and handwriting-to-font workbench. Every domain — **Part 1 (Tratto / Pen Engine)**, **Part 2 (Objects, Openings & Parametric Curves)**, **Part 3 (Scene Compositor)**, and **Part 4 (Handwriting & OpenType Font)** — shares one mathematical **Spine (`CubicBezier[]`) + Continuity + Socket + 1D Parameter Envelope** grammar.

> **Important collaboration stance:** Gio is a visual artist/designer, **not** a software developer. Treat Gio's technical phrasing as design intent and proposals: explain trade-offs in clear plain language (Italian or English), propose better architectures when appropriate, and avoid assuming prior software-engineering familiarity.

---

## 1. Gio's Eight Permanent Non-Negotiable Rules

1. **Always Parameterize Material & Aesthetic Decisions:**
   Never hardcode a single "best" look. Expose paper grain (`cold-press`, `laid`, `sketch`, `smooth`, `raw-rice`), sheet tones (`white`, `cotton`, `bristol`, `kraft`, `slate`), chalk character (**Dry/Powdery ↔ Creamy/Smudged**), color vs monochrome, tilt, smear, water wash, and geometry tolerances as parametric controls.

2. **Default Canvas: Pure White (`#FFFFFF`) + Pure Black Ink (`#111214`):**
   Gio's current abstract study focus is monochrome black-on-white (`sheetTone: 'white'`, `monochromeBlack: true`, composition default `'abstract-bw-study'`). Keep instrument colors (`Instrument Colors` toggle) and botanical compositions one click away for later compositor sessions. *(When selecting `'slate'` `#1F242E` paper or `'gessi-on-slate'`, auto-switch to instrument chalk colors so chalk remains vividly visible.)*

3. **Graph Editor Continuity Invariant (Mandatory on EVERY Graph Editor):**
   Whenever you build or extend **any** 1D graph or curve editor, ALWAYS let Gio control continuity **at every single knot AND between consecutive points**:
   - **Per-knot modes:** `step` (`■` flat hold + step jump), `C0` (`◆` sharp corner), `C1` (`●` smooth slope + draggable tangent handles), `C2` (`◎` continuous curvature cubic spline).
   - **Per-span modes:** `auto`, `linear` (straight ramp, zero S-bend overshoot), `smooth`, `step`.
   - **Multi-stroke junction continuity (`Free / C0 / C1 / C2`)** normalized in **global physical arc-length `s` (mm)** (`df/ds`, `d²f/ds²`) so unequal segment lengths join seamlessly (`src/core/envelopes.ts`).

4. **Clean Normal UI + Toggleable 7-Color Provenance X-Ray View (`src/studio/provenance.ts`):**
   Do not clutter the normal drafting interface with permanent provenance pills/colors. Keep the dedicated **`Provenance View` (`[data-testid="toggle-provenance-xray"]`)** toggle in the header; when activated (`body[data-provenance-view="on"]`), highlight UI blocks/features across all 7 categories without shifting layout and update the live hover rationale bar:
   - `U1` `#1D4ED8` **Chiesto da te** (`user-explicit`)
   - `U2` `#4338CA` **Progetti / Drive** (`user-inherited`)
   - `A1` `#047857` **Ricerca SOTA** (`agent-sota-expansion`)
   - `A2` `#0E7490` **Motore Matematico** (`agent-math-infra`)
   - `A3` `#7C3AED` **Esperimento Bonus** (`agent-experimental`)
   - `H1` `#B45309` **Ipotesi Parametrica** (`parametric-hypothesis`)
   - `D1` `#BE123C` **Tua Opinione** (`needs-your-decision`)

5. **Never Trust Numeric Unit Tests Alone for Visual Strokes:**
   Whenever modifying any rendering strategy (`src/pen/strategies/*`, `src/pen/renderer.ts`, `src/composition/presets.ts`), **render actual high-resolution PNG screenshots via headless Chrome/Playwright and visually inspect them** for artificial artifacts (concentric cartoon halo rings, hollow outlined watercolor pipes, smooth Gaussian blur airbrush glows, visible circular pool dots, cow-spot borders, overlapping labels, or clipping).

6. **Desktop-First + Passive iPad Apple Pencil Support + Keep GitHub Light:**
   - Software targets **desktop/laptop first** (browser / local Vite dev / desktop offline HTML, zero iPad app installs). Preserve passive `PointerEvent` capture (`touch-action: none`, `pressure`, `tiltX`, `tiltY` on iPad Air + magnetic Apple Pencil 2nd Gen or USB-C fallback to Plamondon).
   - **NEVER commit** binaries (`*.png`, `*.otf`, `*.ttf`, `*.pdf`, `node_modules/`, `dist/`, `dist-single/`, `dist-prove/`, `.venv/`) to GitHub. Keep `.gitignore` strict.

7. **1:1 Default Scale + Parametric/Random Object Choice at Connections:**
   - Repeated or nested objects (`A -> A -> A`) MUST default to exact `1:1` scale (`scale = 1.0`, `mode: 'fixed'`, zero automatic shrinking). Only scale when explicitly configured.
   - Declarative opening selectors (`even`/`odd`/tags/role/`entry|exit`) must support parametric/random object choice per connection (`ConnectionObjectChoice`: `single | weighted-random | cycle | by-progress`, including `null` skip).

8. **"Break the Pen" Unnatural Range + Extensible Curve & Behavior Registries:**
   - Expose 100% of `PenParams` and `WobbleConfig` fields in `trattoLab.ts`, including an explicit `"Break the Pen (Unnatural)"` mode that unlocks physical upper bounds so Gio can intentionally break pens.
   - Keep curve families (`CurveGeneratorRegistry`, 8 families) and composable node behaviors (`NodeBehaviorRegistry`) as open extensible registries.

---

## 2. Repository Map

```text
inamorom/hand/
├── CLAUDE.md                                # Auto-loaded project rules & PR workflow
├── INTENTO.md                               # Gio's organized creative intent & literal messages (#1..#106)
├── PIANO.md                                 # Single living plan (where we are, decisions, open questions)
├── README.md                                # Quickstart, scripts, and system overview
├── index.html                               # Vite SPA shell (100% offline, 0 external CDNs)
├── prove.html                               # [S1/S2] Shell of the trial page (dev: /prove.html; `npm run build:prove` -> dist-prove/)
├── segno.html                               # [S4] The one interface Gio chose, four phases: oggetto, tela, inchiostro, esporta (dev: /segno.html; `npm run build:segno` -> dist-segno/)
├── package.json                             # Vite + Vitest + TypeScript + polygon-clipping
├── docs/
│   ├── handoff/                             # Reserved slot if Gio adds extra local excerpts
│   └── references/
│       ├── curve-theory.md                  # Freya Holmér splines, G/C continuity, Hobby, wobble
│       ├── curve-generation-research.md     # 8-family mathematical & generative curve research (Italian)
│       └── tratto-experiments.md            # 30 engines, 5 papers, Proposals A–E, Phase 0 guide
├── src/
│   ├── core/
│   │   ├── types.ts                         # Shared Segno types, PaperKind/Tone, 30 PenStrategyIds
│   │   ├── geometry.ts                      # John Hobby 1986 spline solver, Catmull-Rom, arc-length
│   │   ├── continuity.ts                    # G0/G1/C1/G2 chain joins, dividePureSpine stations
│   │   ├── socket.ts                        # SocketFrame + connectSocketsFair minimum-variation
│   │   ├── wobble.ts                        # Endpoint-pinned curvature-space wobble
│   │   ├── envelopes.ts                     # 1D Parameter Envelopes (step/C0/C1/C2 + s-chain solver)
│   │   ├── graph.ts                         # Connected stroke graph & nested module chains
│   │   ├── objects.ts                       # [Wave 1] Arbitrary nesting, openings, selectors, choice
│   │   ├── curveGenerators.ts               # [Wave 1] Extensible 8-family registry + compileMathExpr
│   │   ├── nodeBehaviors.ts                 # [Wave 1] Extensible 8-behavior node plugin registry ([S2] applied by objects.ts as steps on a line: `behaviors`)
│   │   ├── pieces.ts                        # [S1/S2] Base pieces as pure helpers over objects.ts (line, dot, ring of openings, attach-to-self, line families, line behaviours)
│   │   ├── grammatica/                      # [S2] The one grammar (INTENTO #65): Linea, Gruppo di aperture, Giunto, Regola, Oggetto; one Valore; addresses;
│   │   │                                    # one precedence; open step registry with four places. Outputs `Stroke`. Replaces objects.ts + pieces.ts (next PR)
│   │   │                                    # variabili.ts: the map of every variable with who wanted it (Gio #N, photos, or the agent and why)
│   │   ├── prng.ts                          # Deterministic seeded PRNG + 1D/2D fBm
│   │   ├── stroke.ts                        # PEN_ID_REGISTRY & Segno JSON serialization
│   │   └── index.ts                         # [S2] Single entry point: objects, pieces, curveGenerators, nodeBehaviors and `grammatica` (namespace) are all re-exported
│   ├── pen/
│   │   ├── presets.ts                       # All 30 parametric instrument presets
│   │   ├── dynamics.ts                      # Landmark-anchored Plamondon Sigma-Lognormal + envelopes + Break bounds
│   │   ├── paper.ts                         # 5 seamless 512x512 paper height-fields
│   │   ├── pigment.ts                       # Kubelka-Munk K/S optical mixing & 5 PAPER_SHEET_TONES
│   │   ├── engineProposals.ts               # 5 SOTA Engine Architecture Proposals (A–E)
│   │   ├── metrology.ts                     # Width stats, LER RMS, coverage %, nodes, computeMs
│   │   ├── exportSvg.ts                     # Clean vector SVG + Segno/Font glyph JSON export
│   │   ├── inkRules.ts                      # One place for ink-on-paper colour rules (screen, SVG, PNG, every page)
│   │   ├── exportScene.ts                   # The one export for every page: SVG in mm, PNG with dpi, work file, file names
│   │   ├── png.ts                           # PNG writer (dpi in the file, compressed pictures)
│   │   ├── stylus.ts                        # Recorded pressure/tilt placed where on the line they happened
│   │   ├── outlineCurves.ts                 # Polygon outlines -> true cubic curves (screen and SVG)
│   │   ├── renderer.ts                      # 30-engine dispatch, camera/zoom projection, overlays
│   │   └── strategies/                      # 27 strategy modules implementing all 30 engines (Wave 1 calibrated)
│   ├── calligraphy/                         # Segno B1 metrics (UPM 1000, x=400, low=100, high=400),
│   │                                        # .alta joins after b/o/v/w/r, 4-slot calt rotation
│   ├── composition/                         # Botanical Gambo_S, Fiore, Strict Non-Overlapping Meadow
│   │                                        # Solver, and 10 preset scenes (default: abstract-bw-study)
│   │                                        # nestedChain.ts: [S2] 1:1 module sizes of the Studio nested chain (rule 7)
│   │                                        # disegni/: [S2] Gio's drawings written as data for the grammar (cascade, meadow flower, anemones, dandelion, ribbon); index.ts lists them with who chose their numbers
│   ├── prove/                               # [S2] Trial page (NOT the Studio): the map of each of Gio's drawings on the one grammar (#65).
│   │                                        # modello.ts = the one list of variables (cards, rows, map; no DOM); nodi.ts (node map), disegno.ts (click on the drawing),
│   │                                        # scheda.ts (the card), valoreUi.ts + graficoUi.ts (one control for every Valore, graphs with per-knot/per-span continuity)
│   ├── segno/                               # [S4] Page segno.html. No model of its own: a drawing is an `Oggetto` of core/grammatica, a "mossa" is one of its rules
│   │                                        # modello.ts (edits write addresses, unknown ones survive; cheVaria/cheStaFermo), calcolo.ts (one object), foglio.ts (endless canvas, copies cached one by one),
│   │                                        # area.ts (where each point can fall, and its orange handles), vivo.ts (the object that keeps varying), pittore.ts (quick lines), mano.ts (freehand -> moves),
│   │                                        # stato.ts (document, undo, autosave, file), esempi.ts, inchiostro.ts + campioni.ts + esporta.ts (real pens, swatches, PNG/SVG),
│   │                                        # palco.ts (drawing), partitura.ts (score + graphs), pannelli.ts (commands of the four phases), pagina.ts (DOM, view, redraw), azioni.ts (buttons), mani.ts (gestures), main.ts
│   └── studio/                              # 6-tab offline Atelier Studio UI (`>=12px` typography)
│       ├── app.ts                           # Header, Global Paper Bar, Monochrome/Slate, __HAND_APP__
│       ├── camera.ts                        # Macro Microscope Zoom (0.75x–12x), Pan, 48px/mm re-eval
│       ├── provenance.ts                    # 7-Color Provenance X-Ray spectrum & rationale lookups
│       ├── styles.css                       # Light Parchment & Dark Chrome tokens (0 external URLs)
│       └── views/                           # trattoLab (with 100% params + Break Mode), envelopeEditor,
│                                            # experimentMatrix, proposalsView, calligraphyView, compositionView, notesView
│                                            # (Wave 2 PAUSED: objectsView.ts not created yet)
├── tests/                                   # Vitest suites (segno, pen-export, prove-mappa, scene-fingerprints + helpers/fingerprint.ts, prove-pieces, one-model, object-fingerprints, grammatica, grammatica-disegni, grammatica-impronte, core, envelopes, object-nesting,
│                                            # curve-generators, pen-vector, pen-texture, pen-hyperreal,
│                                            # pen-explorations, calligraphy-composition)
└── tools/
    ├── font/build_test_font.py              # B1 §5 8-glyph .otf CFF + GSUB calt compiler (ufoLib2/ufo2ft)
    └── capture/
        ├── generate_handwriting_pdfs.py     # Print-ready 1:1 mm SVG->A4 PDF generator (Fase 0 & Fase 1)
        └── data/combinazioni_proposte.csv   # Segno B3 869-row Italian capture corpus (87 KB)
```

---

## 3. All 30 Tratto Engines, 5 Papers & 5 Architecture Proposals

### Gio's 4 Core Instruments + Direct Expansions (`Real + Hyper` & `Bic & Gessi`)
- `s1-fineliner-308` (STAEDTLER pigment liner 308 0.3), `s1-lumocolor-halo` (STAEDTLER Lumocolor F 318 multiply + organic felt bleed)
- `s2-pocket-brush` (Pentel GFKP 14-bristle vector), `s-pentel-hyperreal` (36-hair elastic particle brush)
- `s3-woody-dry` (STABILO Woody 880/405 point), `s3-woody-dry-side` (broad flat bevel tilt), `s3-woody-wet` (continuous 0–100% water wash + Chamfer EDT backrun)
- `s-bic-ballpoint` (oily translucent ballpoint paste + turn globs + fast skips)
- `s-gesso-pastel` (Soft Chalk Pastel with Dry↔Creamy parametric slider & opaque `normal` blend), `s-gesso-conte` (Rectangular Conté Gessetto `1.1↔8.2 mm` edge/plane flip)

### Specialty Nibs, Dry/Wet Media & Graphic Experiments (Remaining 20 Engines)
- **Nibs (9):** `s-sailor-fude`, `s-kakimori-brass`, `s-pilot-parallel`, `s-ruling-pen`, `s5-broad-nib`, `s5-pointed-flex`, `s5-architect-nib`, `s-dip-quill`, `s-bamboo-reed`
- **Dry & Wet Media (4):** `s4-quilted-exemplar` (Efros-Freeman DP quilting), `s-sumi-wick` (anisotropic capillary tendrils), `s-graphite-pencil`, `s-charcoal-vine`
- **Graphic & Experimental (7):** `s5-skeletal-brush`, `s6-hybrid-grain` (Marching-Squares hybrid), `s-ink-hatch`, `s-stipple-pointillism`, `s-engraving-burin`, `s-sketchy-multipass`, `s-calligraphic-ribbon-3d`

### 5 Engine Architecture Proposals (`src/pen/engineProposals.ts`)
- **A · Analytical Vector Curve Engine** (Levien & Uguray 2024 Euler-Spiral + polygon union)
- **B · Custom Physical Media Engine** *(Recommended for Hyper-Realism)* (Rudolf wax smear + Kubelka-Munk + particle bristles + tactile raster substrates)
- **C · Data-Driven Scan Exemplar & Quilting** (RealBrush + Efros-Freeman min-error seam cut)
- **D · Dual-Pipeline Hybrid "Nucleo + Uscite" Architecture** *(Recommended Core)* (Shared Segno spine + continuity outputting both clean vector & rich raster)
- **E · External Studio / GPU Compute Bridge** (Phase-2 WebGPU compute or Rhino 9 / Grasshopper JSON-bridge)

---

## 4. Essential Commands

```bash
# 1. Install & develop locally
npm install
npm run dev                  # Live Vite dev server (opens Studio in browser)

# 2. Verify TypeScript, unit tests, and production bundles
npm run typecheck            # tsc --noEmit
npm test                     # Vitest (all suites, incl. scene fingerprints; font test needs tools/requirements.txt)
npm run test:update          # Re-record fingerprints after an INTENDED drawing change (explain why in the PR)
npm run build                # Multi-file production build -> dist/
npm run build:single         # Self-contained offline single HTML -> dist-single/index.html
npm run build:segno          # The new interface as one self-contained HTML -> dist-segno/segno.html
npm run build:prove          # Trial page (map of the drawings) as one self-contained HTML -> dist-prove/prove.html

# 3. Optional Python tools (separate venv recommended, never commit binaries)
python3 tools/font/build_test_font.py --input contours.json --output out.otf
python3 tools/capture/generate_handwriting_pdfs.py \
  --csv tools/capture/data/combinazioni_proposte.csv \
  --out-fase0 /tmp/hand_fase0_scoperta_e_penne_A4.pdf \
  --out-fase1 /tmp/hand_fase1_cattura_minimo_A4.pdf \
  --out-layout /tmp/handwriting_capture_layout.json
```

---

## 5. External Archives, Live Previews & Reference Sources (Read-Only!)

- **Live Public Web Previews (`gh-pages` orphan branch — currently pre-Wave 1, verified `HTTP 200`):**
  - Hub: <https://inamorom.github.io/hand/>
  - Studio Interactive (`trattoLab` 6 tab): <https://inamorom.github.io/hand/tratto_lab.html>
  - Vector → Raster Pipeline Explorer (`Stage 0..8` & Proposals `A–E`): <https://inamorom.github.io/hand/pipeline.html>
- **Shared Media Folder (`Il mio Drive / HAND`) + Gio's 5 Drawing Reference Photos (`15-12-26 alle 23.14–23.15`):**
  - Photos, scans, and visual renders live in Google Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U) (`1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U`), never in git.
  - All 5 deduplicated `.jpg` sketch photos (`23.14.jpg`, `23.14_#2.jpg`, `23.15.jpg`, `23.15_#2.jpg`, `23.15_#3.jpg`) are uploaded in [`HAND / foto_disegni`](https://drive.google.com/drive/folders/1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb) (`1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb`); individual file IDs, direct links, and extracted grammars live in [`PIANO.md`](PIANO.md) Section 5.
- **Google Drive Historical Archives (`Computer -> Il mio laptop / Desktop`, NOT root of `Il mio Drive`, keep read-only):**
  - `Il mio laptop / Desktop / 1RF - 2611 - segno` — ID `16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt` — <https://drive.google.com/drive/folders/16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt> (`00 - mappa.md`, `00 - condivisi/`, `00 - libri/`, `A1`, `A2`, `B1`, `B2`, `B3`; key CSV mirrored locally at `tools/capture/data/combinazioni_proposte.csv`).
  - `Il mio laptop / Desktop / 1AA - vegetali` — ID `1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW` — <https://drive.google.com/drive/folders/1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW> (`1_ricerca/`, `2_fonti/`, `3_grasshopper/`, `riepilogo_20-11.png`).
  - `Il mio laptop / Desktop / 1 / Fiori e visione animale` — ID `1acE5uichkmCBD08q5XVf-jQwSWShnj3L` — <https://drive.google.com/drive/folders/1acE5uichkmCBD08q5XVf-jQwSWShnj3L> (`Indice.html`, `01`–`04`).
  - `Il mio laptop / Desktop / 1 / tralicci alta tensione` *(workflow / parametric joints reference)* — ID `1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y` — <https://drive.google.com/drive/folders/1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y> (`CLAUDE.md`, `README.md`, `decisioni.md`, `sessioni.md`, `specifiche parametrizzazione.md`, `A`–`D`).
- **Gio's Windows PC Local Archive (outside git):**
  - `C:\Users\giova\raccolta progetti personali` (`A - alberi e vegetali`, `B - tralicci alta tensione`, `C - segno penne e font`).

---

## 6. Next Priorities: Two Tracks in Waves (see [`PIANO.md`](PIANO.md) §2)

Since 16/12/2026 the work is organized in two separate tracks, as Gio asked: **S · Editor dei segni** (spines, continuity, openings, motifs, scenes: `src/core/`, `src/composition/`) and **T · Tratto** (pens, paper, water, grain: `src/pen/`). The contract between them is the `Stroke` type in `src/core/types.ts`; changing it is a PR of its own reviewed by both agents. Waves: **0** safety net (fingerprint tests, CI, clean test env), **S1** first visible slice (Gio's anemone built from base pieces, tried in three trial interfaces: direct canvas, blocks, nodes), **S2** one object model (keeping everything Gio asked for), **S3** Gio's other drawings from the same pieces, **S4** sign editor in the Studio, **S5** scene compositor; **T0** pen safety net (pen fingerprints, headless render), **T1** compare each pen family with the real pen and fix it (no pen set aside, no parameter hidden), **T2** see every step from vector to raster, **T3** common pen engine + registry behind the scenes, **T4** fluid drawing, **T5** calibration on Gio's scans. Waves marked ⏸ in `PIANO.md` wait for Gio's answers in §4 there. `PIANO.md` is the source of truth; update it, not this section.
