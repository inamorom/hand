import type { EngineProposal, ProposalFamilyId } from '../core/types';

/**
 * Five concrete SOTA Pen-Engine Architecture Proposals (A–E) grounded in 2024–2026
 * computer graphics, physical media, and computational typography research,
 * mapped directly to the 30 live engines in `inamorom/hand`.
 */
export const ENGINE_PROPOSALS: EngineProposal[] = [
  {
    id: 'A',
    name: 'Analytical Vector Curve Engine',
    tagline: 'Levien & Uguray (2024) Euler-Spiral / Polygon-Clipping Ribbon',
    provenance: 'proposed',
    paradigm:
      'Exact analytical offset envelopes, inner-evolute fold clamping, convex-hull chisel sweeps, and planar boolean polygon clipping producing watertight CCW/CW contours.',
    summary:
      'Synthesizes deterministic, resolution-independent closed vector rings directly from Segno cubic Bezier spines and kinematic profiles. Ideal for crisp technical ink, italic/flex nibs, crowquill hairlines, split reeds, and parallel burin engraving where exact geometry is non-negotiable.',
    representativePens: [
      's1-fineliner-308',
      's5-broad-nib',
      's5-pointed-flex',
      's-dip-quill',
      's-engraving-burin',
    ],
    strengths: [
      'Native resolution-independent SVG paths, Rhino NURBS/Hatch boundaries, and CFF `.otf` glyph winding (outer CCW, holes CW).',
      'Directly drives physical pen plotters (AxiDraw) and laser/CNC toolpaths with zero rasterization artifacts.',
      'Guaranteed bow-tie-free self-intersection removal and sub-0.1 mm precision even on extreme hairpin reversals.',
      'Compact node budgets and fast deterministic evaluation for large typographic paragraphs and variable fonts.',
    ],
    tradeoffs: [
      'Cannot capture continuous sub-pixel translucent washes, powdery chalk dust halos, or optical Kubelka-Munk wet capillary gradients without exploding polygon counts.',
      'Paper-tooth dry-brush grain must be approximated via coarse vector voids or stylized micro-hatches.',
    ],
    compatibility: {
      svgVector: 'native',
      penPlotter: 'direct',
      rhinoGrasshopper: 'native-curves',
      openTypeFont: 'standard-otf',
      tactileRealism: 'clean-graphic',
    },
    whenToChoose:
      'Choose when your primary output is an OpenType `.otf` typeface, AxiDraw pen-plotter drawing, architectural Rhino/Grasshopper CAD linework, or razor-sharp botanical engraving.',
  },

  {
    id: 'B',
    name: 'Custom Physical Media Engine',
    tagline:
      'Rudolf Wax Smear + Rebelle-style Particle Bristles + Kubelka-Munk + MoXi Diffusion',
    recommended: true,
    provenance: 'opinion',
    paradigm:
      'World-space parametric paper height-fields coupled with physics-driven pigment transport: directional Rudolf-Mould-Neufeld wax smearing, 36-hair elastic particle bristles, Kubelka-Munk spectral reflectance mixing, and opaque/translucent substrate deposition.',
    summary:
      'Built directly for Gio’s Hyper-Realism directive: treats physical pigment, binder, solvent, and paper tooth as first-class continuous fields. Unlocks tactile STABILO woody wax smearing, wet watercolor backruns, Pentel 36-hair brush breakaway, Bic Cristal oily paste & turn globs, and luminous opaque Gessi chalk on dark slate.',
    representativePens: [
      's3-woody-dry',
      's3-woody-wet',
      's-pentel-hyperreal',
      's-gesso-pastel',
      's-bic-ballpoint',
      's-sumi-wick',
    ],
    strengths: [
      'Unmatched tactile realism across dry wax, wet watercolor backruns, 36-hair brush dry streaks, oily ballpoint, graphite, charcoal, and opaque powdery Gessi on dark grounds.',
      'True Kubelka-Munk K/S optical pigment mixing prevents muddy sRGB grays and renders luminous glazes and backrun coffee rings.',
      'World-space toroidal paper height-fields ensure intersecting strokes share exact physical paper crests and valleys across all 5 parametric papers.',
      'Full interactive parametric control (water activation, wax tilt/smear, chalk dust scatter, capillary reservoir decay) without needing pre-scanned assets.',
    ],
    tradeoffs: [
      'Outputs high-resolution RGBA raster stamp layers rather than lightweight vector curves (not directly usable as standard CFF `.otf` outlines or plotter toolpaths).',
      'Higher per-stroke CPU memory and compute cost at ultra-high print DPI (24–32 px/mm) unless tiled or offloaded to WebGPU.',
    ],
    compatibility: {
      svgVector: 'raster-embed',
      penPlotter: 'no',
      rhinoGrasshopper: 'mesh-hatch',
      openTypeFont: 'no',
      tactileRealism: 'high-procedural',
    },
    whenToChoose:
      'Recommended when visual & tactile hyper-realism is the top priority — archival giclée prints, botanical watercolor/gesso plates, editorial illustrations, and high-res animations.',
  },

  {
    id: 'C',
    name: 'Data-Driven Scan Exemplar & Quilting',
    tagline: 'RealBrush (Lu et al.) + Efros-Freeman Minimum-Error Boundary Cut',
    provenance: 'proposed',
    paradigm:
      'Spine-aligned curvilinear texture synthesis and skeletal template warping that stitch real high-resolution scanned media swatches seamlessly along arbitrary new gestures via minimum-cost seam cuts.',
    summary:
      'Bridges real-world studio photography with procedural generation: once Gio scans 20–30 physical swatches of favorite pencils, brushes, or specialty markers, the engine quilts authentic physical micro-textures along new Segno spines with zero tiling repetition and zero manual parameter tuning.',
    representativePens: ['s4-quilted-exemplar', 's5-skeletal-brush'],
    strengths: [
      'Captures idiosyncratic real-world ink absorption, brush bristle defects, and specialty pigments that are difficult to approximate analytically.',
      'Minimum-error dynamic-programming boundary cuts hide patch seams naturally even along long sweeping stems and curves.',
      'Skeletal vector templates preserve exact millimeter-anchored calligraphic heads and tails across arbitrary stroke lengths.',
    ],
    tradeoffs: [
      'Requires capturing, lighting-normalizing, and alpha-matting a curated library of physical pen scans to achieve peak fidelity.',
      'Less physically reactive to extreme live parameter shifts (e.g., dynamically changing paper tooth or wet-on-wet watercolor chemistry mid-stroke).',
    ],
    compatibility: {
      svgVector: 'hybrid',
      penPlotter: 'no',
      rhinoGrasshopper: 'mesh-hatch',
      openTypeFont: 'high-node-or-color',
      tactileRealism: 'scan-exact',
    },
    whenToChoose:
      'Choose once you want exact signature reproduction of scanned physical studio swatches (e.g. a specific vintage Japanese brush or hand-ground pigment stick) without tuning dozens of simulation parameters.',
  },

  {
    id: 'D',
    name: 'Dual-Pipeline Hybrid "Nucleo + Uscite" Architecture',
    tagline:
      'Agreed Segno Core Standard: One Deterministic Spine Exporting Both Vector & Hyper-Real Raster',
    recommended: true,
    provenance: 'yours',
    paradigm:
      'Strict separation between a pure mathematical Segno JSON Core (G2 cubic Bezier spines, socket continuity, Plamondon sigma-lognormal hand kinematics) and swappable Vector + Physical Raster output backends.',
    summary:
      'Preserves the exact agreed "Nucleo + Uscite" foundation of `inamorom/hand`: a single deterministic gesture grammar simultaneously drives clean analytical vectors (SVG, Rhino NURBS, `.otf` fonts, plotter paths) AND hyper-real physical media passes (wax, chalk, bristle, sumi) with shared world-space registration.',
    representativePens: [
      's2-pocket-brush',
      's6-hybrid-grain',
      's1-lumocolor-halo',
      's5-architect-nib',
    ],
    strengths: [
      'Single source of truth: calligraphic words and botanical flora are authored once as pure Segno JSON spines and rendered into any medium without re-authoring.',
      'Supports hybrid compositions mixing crisp vector fineliner/quill skeletons with tactile watercolor washes, marker halos, and opaque gesso highlights on the exact same coordinate grid.',
      'Enables Marching-Squares vector grain extraction (`s6-hybrid-grain`) when tactile texture is needed inside pure vector/SVG workflows.',
      'Future-proof modular contract: new physical models (Proposal B) or GPU accelerators (Proposal E) plug straight into the same Segno stroke schema.',
    ],
    tradeoffs: [
      'Requires maintaining disciplined parity between vector and raster coordinate frames, blend modes (`normal` vs `multiply`), and SVG export fallbacks.',
      'Hybrid vector-grain paths carry higher vertex counts than minimalist fineliner curves and require careful `nodeBudget` governance.',
    ],
    compatibility: {
      svgVector: 'hybrid',
      penPlotter: 'partial',
      rhinoGrasshopper: 'native-curves',
      openTypeFont: 'high-node-or-color',
      tactileRealism: 'high-procedural',
    },
    whenToChoose:
      'Recommended as the permanent project backbone: lets Gio compose cursive + botanical systems once and output simultaneously to `.otf` fonts, Rhino/Grasshopper, plotters, and hyper-real archival prints.',
  },

  {
    id: 'E',
    name: 'External Studio / GPU Compute Bridge',
    tagline: 'WebGPU Euler Strokes + libmypaint / Rhino 9 Python Conduit',
    provenance: 'opinion',
    paradigm:
      'Compute-shader parallelization (WebGPU / WGSL) for 10,000+ stroke real-time meadows at 120 FPS, paired with native JSON/OSC conduits into Rhino 9 Python / Grasshopper and external studio brush engines (`libmypaint`).',
    summary:
      'Scaling and ecosystem layer for massive live interactive meadows, real-time stylus sketching, multi-thousand-dot stippling, and complex two-tone / 3D procedural strokes. Streams the same Segno JSON stroke grammar to GPU compute pipelines or external desktop CAD/painting hosts.',
    representativePens: [
      's-ruling-pen',
      's-pilot-parallel',
      's-stipple-pointillism',
    ],
    strengths: [
      'Scales smoothly to 10,000+ simultaneous strokes, dense pointillist stipple fields, and real-time 60–120 FPS interactive canvas panning & zooming.',
      'Unlocks true GPU-accelerated multi-fluid Kubelka-Munk simulation and real-time 3D brush tilt/twist feedback.',
      'Direct Segno JSON bridge connects browser experimentation seamlessly with Rhino 9 Python/Grasshopper geometry pipelines and desktop brush hosts.',
    ],
    tradeoffs: [
      'Introduces browser WebGPU availability checks or external native bridge setup (cannot rely purely on zero-dependency headless Node/Canvas evaluation).',
      'Best adopted as an incremental acceleration tier on top of Proposal D rather than replacing deterministic CPU reference evaluators.',
    ],
    compatibility: {
      svgVector: 'hybrid',
      penPlotter: 'partial',
      rhinoGrasshopper: 'json-bridge',
      openTypeFont: 'no',
      tactileRealism: 'high-procedural',
    },
    whenToChoose:
      'Choose as the Phase-2 performance & CAD-integration tier when interactive scenes grow beyond hundreds of strokes or when streaming live generative meadows directly into Rhino 9 / Grasshopper.',
  },
];

export const ENGINE_PROPOSAL_MAP: Record<ProposalFamilyId, EngineProposal> = {
  A: ENGINE_PROPOSALS[0],
  B: ENGINE_PROPOSALS[1],
  C: ENGINE_PROPOSALS[2],
  D: ENGINE_PROPOSALS[3],
  E: ENGINE_PROPOSALS[4],
};

export function getEngineProposal(id: ProposalFamilyId): EngineProposal {
  return ENGINE_PROPOSAL_MAP[id];
}
