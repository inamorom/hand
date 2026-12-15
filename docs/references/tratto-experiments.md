# Tratto Engines, Parametric Paper & Architecture Reference

This technical companion to [`docs/references/curve-theory.md`](curve-theory.md) documents the physical media models, 5 SOTA Engine Architecture Proposals (`A–E`), 7-color Provenance X-Ray taxonomy, and Phase 0 calibration protocol implemented in `src/pen/` and `src/studio/`.

---

## 1. The 5 Engine Architecture Proposals (`src/pen/engineProposals.ts`)

| Proposal | Architecture | Best Used For | Compatibility Highlights |
| :--- | :--- | :--- | :--- |
| **A · Analytical Vector** | Euler-spiral / Hobby centerline + `polygon-clipping` self-intersection removal + inner-evolute fold clamping (`w <= 0.92 / |κ|`) | Clean calligraphy, technical ink (`s1-fineliner-308`, nibs, ruling pen, burin), `.otf` export, AxiDraw plotters | Native SVG, Direct Plotter, Rhino NURBS, Standard CFF `.otf` |
| **B · Custom Physical Media** *(Rec. for Hyper-Realism)* | Sequential physical substrate interaction: toroidal paper height-fields, Rudolf directional wax smearing, Kubelka-Munk `K/S` reflectance mixing, 36-hair elastic particle bristles, Chamfer EDT backruns, opaque `source-over` chalks | Tactile realism across Woody, Gessi on Slate, Bic Cristal, Pentel 36-hair, Sumi wicking, Graphite & Charcoal | Embeds high-DPI raster (`8–48 px/mm`), procedural parametric control |
| **C · Data-Driven Quilting** | Minimum-error Efros-Freeman dynamic-programming patch seam stitching from scanned exemplar textures (`256×96` bank) + skeletal templates | Reproducing exact physical scan signatures (`s4-quilted-exemplar`) with zero periodic tiling | Hybrid contour/raster, ideal post-Phase 0 when 20–30 pen scans exist |
| **D · Dual-Pipeline Hybrid "Nucleo + Uscite"** *(Rec. Core)* | Agreed Segno Core architecture (`A2` / `A1`): single deterministic `CubicBezier[]` spine + `SocketFrame` + `ParamEnvelope` grammar dispatching simultaneously to analytical vectors and physical raster renderers | Permanent repository backbone uniting clean authoring (`A`) with rich tactile materiality (`B`) | Supports SVG, Rhino NURBS/hatch, `.otf` glyphs, and raster canvases from one spine |
| **E · External Studio / GPU Bridge** | Phase-2 WebGPU compute fluid/particle pipeline or external Python/Rhino 9 / Grasshopper JSON bridge | Massive interactive compositions (1,000+ strokes at 60 FPS) & direct Rhino/GH integration | Streams the exact same Segno JSON schema |

---

## 2. Parametric Substrates (`src/pen/paper.ts`, `src/pen/pigment.ts`)

Five seamless, normalized `[0, 1]` `512×512` height-fields tuned via **Tooth Scale (`mm`)**, **Roughness**, and **Absorbency**:

1. **`cold-press`** — Multi-scale cotton watercolor valleys and crests (1.45 mm nominal cell scale).
2. **`laid`** — Directional vergella chain/wire lines with fibrous cellulose bias for ink/chalk grain.
3. **`sketch`** — Fine medium tooth suited to Bic Cristal ballpoint, graphite pencils, and rapid studies.
4. **`smooth`** — Ultra-low-relief plate bristol for razor-sharp fineliner and pointed flex hairlines.
5. **`raw-rice`** — Irregular long cellulose fibers driving anisotropic capillary wicking (`s-sumi-wick`).

Paired with 5 **Sheet Tones** (`PAPER_SHEET_TONES`): **`white` (`#FFFFFF`, default Pure White)**, `cotton` (`#FAF7F0`), `bristol` (`#F7F9FC`), `kraft` (`#DFCFAF`), and `slate` (`#1F242E`, dark slate ground for luminous normal-blend `s-gesso-pastel` & `s-gesso-conte`).

---

## 3. 1D Parameter Envelopes, Continuity & Macro Zoom

- **Per-Knot & Per-Span Continuity (`src/core/envelopes.ts`):** Every knot carries `continuity ∈ {'step', 'C0', 'C1', 'C2'}` and outgoing `spanMode ∈ {'auto', 'linear', 'smooth', 'step'}` compiled in physical arc-length `s` (mm), with interactive **C1 tangent handles** in `src/studio/views/envelopeEditor.ts`.
- **Cross-Stroke Chain Continuity (`enforceEnvelopeChainContinuity`):** Solves `none`, `C0`, `C1` (`dv/ds`), and global tridiagonal `C2` (`d²v/ds²`) splines across unequal physical segment lengths (`Seg 1 → J1 → Seg 2 → J2 → Seg 3`) without $u$-rescaling kinks.
- **Macro Microscope Zoom (`src/studio/camera.ts`):** `0.75×–12×` zoom + pan + millimeter scale bar, automatically triggering debounced high-DPI raster re-evaluation up to `48 px/mm` (~1200 DPI equivalent) so individual brush bristles, wax valley filling, and chalk crumbs stay crisp under zoom.

---

## 4. 7-Color Provenance X-Ray Taxonomy (`src/studio/provenance.ts`)

Hidden by default (`[data-testid="toggle-provenance-xray"]` OFF) so normal drafting stays quiet; when toggled ON:
- **`U1` Cobalt (`#1D4ED8`)** — Explicitly requested by Gio (`Chiesto da te`).
- **`U2` Indigo (`#4338CA`)** — Inherited from Segno / Alberi / Drive (`Progetti / Drive`).
- **`A1` Emerald (`#047857`)** — SOTA capabilities & proposals explored per request (`Ricerca SOTA`).
- **`A2` Teal (`#0E7490`)** — Technical/mathematical engineering (`Motore Matematico`).
- **`A3` Violet (`#7C3AED`)** — Optional experimental extras (`Esperimento Bonus`).
- **`H1` Amber (`#B45309`)** — Parametric defaults awaiting real-pen scan calibration (`Ipotesi Parametrica`).
- **`D1` Crimson (`#BE123C`)** — Open design decisions awaiting Gio's input (`Tua Opinione`).

---

## 5. Phase 0 Real Scan Calibration Workflow

1. Generate the print-ready A4 PDFs via [`tools/capture/generate_handwriting_pdfs.py`](../../tools/capture/generate_handwriting_pdfs.py).
2. Print **Page 1 (`F0-01`) first at exact 100% / Actual Size** (never "Fit to Page") and verify both `100.0 mm` rulers with a steel ruler.
3. Fill the 4 grid color bands with your 6 physical pens, complete **Fase 0** (discovery + page 5 physical pen speed/pressure/tilt/hairpin/join calibration) and **Fase 1** (`536` Minimum Set boxes).
4. Scan at **600 DPI 24-bit RGB uncompressed PNG/TIFF** (auto-contrast and sharpening disabled), drop out the `#E0569C` magenta guides using the corner registration fiducials (`TL/TR/BL/BR`) and layout JSON, and replace `[H1]` preset defaults with measured stroke curves.
