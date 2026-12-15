import type {
  CompositionScene,
  Continuity,
  CubicBezier,
  PenStrategyId,
  SocketFrame,
  Stroke,
  StrokeRenderOverlays,
  Vec2,
} from '../core/types';
import {
  addVec,
  composeModuleChain,
  computeSpineBounds,
  createSocket,
  distVec,
  dividePureSpine,
  enforceChainContinuity,
  evalCubicCurvature,
  evalCubicDeriv1,
  fitHobbySpline,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
} from '../core/index';
import { PEN_PRESETS, PEN_STRATEGY_ORDER } from '../pen/presets';
import { parseInkColorRgb } from '../pen/pigment';
import { synthesizeCalligraphy } from '../calligraphy/synthesizer';
import type { CalligraphyScale } from '../calligraphy/metrics';
import {
  buildFioreCampana,
  buildFioreRadiale,
  buildFoglia,
  buildGamboS,
  buildInfiorescenza,
  createGamboSModule,
} from './botanical';
import { composeMeadow } from './compositor';

export type PresetSceneId =
  | 'tratto-matrix'
  | 'all-engines-showcase'
  | 'tratto-macro-sheet'
  | 'continuity-stress'
  | 'calligraphy-flow'
  | 'cursive-grows-flower'
  | 'meadow-composed'
  | 'herbarium-plate'
  | 'gessi-on-slate'
  | 'abstract-bw-study';

export const PRESET_SCENE_IDS: PresetSceneId[] = [
  'tratto-matrix',
  'all-engines-showcase',
  'tratto-macro-sheet',
  'continuity-stress',
  'calligraphy-flow',
  'cursive-grows-flower',
  'meadow-composed',
  'herbarium-plate',
  'gessi-on-slate',
  'abstract-bw-study',
];

export interface PresetSceneMeta {
  id: PresetSceneId;
  title: string;
  subtitle: string;
  description: string;
  recommendedOverlays?: Partial<StrokeRenderOverlays>;
}

export const PRESET_SCENE_CATALOG: Record<PresetSceneId, PresetSceneMeta> = {
  'tratto-matrix': {
    id: 'tratto-matrix',
    title: 'Atlante del Tratto (30 Engines)',
    subtitle: '6×5 comparative atlas of identical G2 S-curve + tight directional hairpin across all 30 engines',
    description:
      'Complete 30-engine atlas comparing vector, hyper-real physical raster, quilted exemplar, Sumi wicking, Gesso chalk & Conté, graphite/charcoal, bent fude, brass reservoir, K-M two-tone parallel plate, crowquill, split reed, stipple, burin, and 3D twisted ribbon strategies.',
    recommendedOverlays: { pureSpine: false },
  },
  'all-engines-showcase': {
    id: 'all-engines-showcase',
    title: 'All-Engines Studio Sampler',
    subtitle: 'Mixed-media botanical & calligraphic study combining core physical & calligraphic stroke engines',
    description:
      'Unites broad wax rubs, wet capillary watercolor washes, quilted dry-brush bands, Sumi cellulose wicking, vector grain voids, bristle dry-brush grass, italic/flex/architect lettering, ruling pen flourish, and fine hatched flora.',
  },
  'tratto-macro-sheet': {
    id: 'tratto-macro-sheet',
    title: 'Tratto Macro Inspection Sheet (12 Panels)',
    subtitle: '4×3 high-zoom diagnostic plate isolating 12 flagship physical media & nib phenomena',
    description:
      'Macro sheet isolating Lumocolor multiply X-crossings, fold-clamped Fineliner 308 spiral, Pentel 36-hair hyper-real flick, STABILO woody Rudolf smear, woody wet backrun, Bic Cristal pressure + globs, Sailor Fude 55° tilt flip, Kakimori Brass decay, Pilot Parallel K-M Black↔Ultramarine bleed, RealBrush quilting, Chu & Tai MoXi Sumi wicking, and Ruling Pen spatter.',
    recommendedOverlays: { foldClamps: true },
  },
  'continuity-stress': {
    id: 'continuity-stress',
    title: 'Continuity & Clamp Stress Lab',
    subtitle: 'G0 / G1 / C1 / G2 join comparison, tight coil fold-clamping & pinned wobble',
    description:
      'Diagnostic sheet isolating curvature discontinuities, inner-evolute clamping on tight spirals, and endpoint-pinned integrated-curvature stem wobble.',
    recommendedOverlays: {
      pureSpine: true,
      curvatureComb: true,
      foldClamps: true,
      sockets: true,
      divisionDots: true,
    },
  },
  'calligraphy-flow': {
    id: 'calligraphy-flow',
    title: 'Calligraphy Flow · Segno B1',
    subtitle: 'Italian cursive with b/o/v/w/r .alta joins, fair socket bridges, 4-slot calt rotation & B1 grid',
    description:
      'Synthesizes multi-line connected cursive with Playwrite fair socket bridges, high-entry .alta variants, and pen-up dots/crossbars/accents.',
    recommendedOverlays: { metricLines: true, sockets: true },
  },
  'cursive-grows-flower': {
    id: 'cursive-grows-flower',
    title: 'Fiore · Cursive Grows Into Flora',
    subtitle: 'Unbroken G2 socket continuity from Italian cursive "fiore" into Gambo_S → Gambo_S → Poppy',
    description:
      'Proves one unified stroke & socket grammar connects handwriting and botany: the final exit socket of cursive "fiore" (y=100, G2) flows unbroken without pen-up into a double-nested stem and blooming Papaver cup.',
    recommendedOverlays: { sockets: true, divisionDots: true, metricLines: true },
  },
  'meadow-composed': {
    id: 'meadow-composed',
    title: 'Composed Botanical Meadow',
    subtitle: 'Hobby-smoothed Gambo_S chains, dividePureSpine leaves & non-overlapping flower head solver',
    description:
      'Places diverse radial and bellflower stems along a Hobby-smoothed baseline while solving flower head clearance iteratively.',
    recommendedOverlays: { divisionDots: true, headBounds: true, sockets: true },
  },
  'herbarium-plate': {
    id: 'herbarium-plate',
    title: 'Erbario · Papaver Plate',
    subtitle: 'Showstopper museum plate: ink botanical structure, sculpted #1533A8 cup wash & B1 script',
    description:
      'Botanical plate pairing crisp ink poppy/anemone anatomy, sculpted calyx cups, and leaf venation with interior STABILO ultramarine woody dry & wet washes.',
  },
  'gessi-on-slate': {
    id: 'gessi-on-slate',
    title: 'Gessi e Fiore · su ardesia',
    subtitle: 'Opaque Soft Chalk Pastel, Rectangular Conté Gessetto, Vine Charcoal & Quill on dark slate (#1F242E)',
    description:
      'Expressive wild poppy & anemone botanical study drawn with opaque Gesso Pastel, angled Conté chalk facets, compressed vine charcoal shadows, and luminous ivory/ultramarine/sanguine quill highlights on textured dark slate.',
  },
  'abstract-bw-study': {
    id: 'abstract-bw-study',
    title: 'Studio Astratto B&W · Connessioni',
    subtitle: 'Gallery-grade pure black (#111214) connected S-sweeps, G2 junctions, cusps & tactile weights on Pure White (#FFFFFF)',
    description:
      'Monochrome abstract study showcasing pure physical material contrast on crisp white paper: connected G2 Pentel 36-hair brush sweeps, black Gesso Pastel sculptural diagonal, STABILO woody dry wax counterpoint, sharp-cusp Sailor Fude ribbon, tangential Fineliner 308 filaments, and Bic Cristal cross-hatched veil.',
    recommendedOverlays: { sockets: false, pureSpine: false },
  },
};

export interface PresetSceneOverrides {
  penId?: PenStrategyId;
  inkColor?: string;
  seed?: string | number;
  continuity?: Continuity;
  enforceNonOverlap?: boolean;
  wobbleAmpMm?: number;
  scale?: CalligraphyScale;
  text?: string;
}

function computeCombinedBounds(
  strokes: Stroke[],
  extraPts: Vec2[] = [],
  pad = 8
): { x: number; y: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const st of strokes) {
    if (st.spine.length === 0) continue;
    const b = computeSpineBounds(st.spine);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  for (const pt of extraPts) {
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x + 1);
    maxY = Math.max(maxY, pt.y + 1);
  }

  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 120, height: 80 };
  }

  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(20, maxX - minX + pad * 2),
    height: Math.max(20, maxY - minY + pad * 2),
  };
}

/**
 * Exact interior coordinate frame matching `buildFioreCampana` so supplemental
 * watercolor/wax washes nestle strictly inside the silk poppy cup throat.
 */
function buildCampanaCupFrame(
  stemExit: SocketFrame,
  radiusMm: number,
  droopDeg: number
): (alongFrac: number, acrossFrac: number) => Vec2 {
  const tIn = normVec(stemExit.tangent);
  const droopRad = (droopDeg * Math.PI) / 180;
  const cupAxis = normVec(rotVec(tIn, droopRad));
  const cupN = perpLeft(cupAxis);
  const cupBase = addVec(
    addVec(stemExit.pos, scaleVec(tIn, radiusMm * 0.18)),
    scaleVec(cupAxis, radiusMm * 0.24)
  );
  const cupH = radiusMm * 1.44;
  const cupW = radiusMm * 0.88;
  return (alongFrac: number, acrossFrac: number): Vec2 =>
    addVec(
      addVec(cupBase, scaleVec(cupAxis, cupH * alongFrac)),
      scaleVec(cupN, cupW * acrossFrac)
    );
}

/**
 * Resolves a legible ink color for light cotton paper in the 30-engine atlas:
 * if a chalk preset defaults to near-white ivory, swap to rich studio chalk pigment
 * so its powdery tooth reads clearly on cotton paper.
 */
function resolveAtlasInkColor(penId: PenStrategyId, defaultInkColor: string): string {
  const [r, g, b] = parseInkColorRgb(defaultInkColor);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum > 0.82) {
    if (penId === 's-gesso-conte') return '#C95A3A';
    return '#1533A8';
  }
  return defaultInkColor;
}

/**
 * 6×5 "Atlante del Tratto" showcasing ALL 30 stroke strategies in `PEN_STRATEGY_ORDER`
 * with generous cell margins (64×44 mm) so 9–11 mm Gesso/Woody-side strokes and
 * Ruling Pen spatter never collide with neighboring cells.
 */
function buildTrattoMatrixScene(overrides: PresetSceneOverrides = {}): CompositionScene {
  const cols = 6;
  const rows = Math.max(1, Math.ceil(PEN_STRATEGY_ORDER.length / cols));
  const cellW = 66;
  const cellH = 44;
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];

  for (let i = 0; i < PEN_STRATEGY_ORDER.length; i++) {
    const penId = PEN_STRATEGY_ORDER[i];
    const preset = PEN_PRESETS[penId];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * cellW;
    const oy = (rows - 1 - row) * cellH; // top row first in y-up space
    const inkColor =
      overrides.inkColor ?? resolveAtlasInkColor(penId, preset?.defaultInkColor ?? '#17191E');
    const shortLabel = preset?.shortLabel ?? penId;

    // Graceful compound G2 S-sweep inset >=7 mm from cell perimeter
    const sCurve: CubicBezier[] = [
      {
        p0: { x: ox + 7, y: oy + 11 },
        p1: { x: ox + 13, y: oy + 29 },
        p2: { x: ox + 20, y: oy + 27 },
        p3: { x: ox + 24, y: oy + 18 },
      },
      {
        p0: { x: ox + 24, y: oy + 18 },
        p1: { x: ox + 28, y: oy + 9 },
        p2: { x: ox + 31, y: oy + 8 },
        p3: { x: ox + 34, y: oy + 20 },
      },
    ];
    sCurve[1] = enforceChainContinuity(sCurve[0], sCurve[1], 'G2');

    // Cleanly separated tight directional hairpin loop on right side (>=12 mm internal gap)
    const hairpinPts: Vec2[] = [
      { x: ox + 46, y: oy + 29 },
      { x: ox + 57, y: oy + 26 },
      { x: ox + 56, y: oy + 12 },
      { x: ox + 47, y: oy + 10 },
    ];
    const loopStroke = fitHobbySpline(hairpinPts, 1.05, 0.9);

    strokes.push({
      id: `matrix-${penId}-s`,
      spine: sCurve,
      direction: 1,
      order: strokes.length,
      seed: `${overrides.seed ?? 'matrix'}:${penId}:s`,
      penId,
      inkColor,
      penUpBefore: true,
      meta: { role: 'specimen-sweep', module: shortLabel },
    });
    strokes.push({
      id: `matrix-${penId}-loop`,
      spine: loopStroke,
      direction: 1,
      order: strokes.length,
      seed: `${overrides.seed ?? 'matrix'}:${penId}:loop`,
      penId,
      inkColor,
      penUpBefore: true,
      meta: { role: 'specimen-loop', module: shortLabel },
    });

    const startSock = createSocket(sCurve[0].p0, normVec({ x: 6, y: 18 }), 'free', 'G2');
    sockets.push({
      ...startSock,
      label: shortLabel,
    });
  }

  return {
    id: 'tratto-matrix',
    title: PRESET_SCENE_CATALOG['tratto-matrix'].title,
    subtitle: PRESET_SCENE_CATALOG['tratto-matrix'].subtitle,
    boundsMm: computeCombinedBounds(strokes, [], 12),
    strokes,
    sockets,
    metadata: {
      presetId: 'tratto-matrix',
      strategyCount: PEN_STRATEGY_ORDER.length,
      grid: { rows, cols },
    },
  };
}

/**
 * Mixed-media studio sampler uniting ALL 16 stroke engines into one cohesive composition.
 */
function buildAllEnginesShowcaseScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];
  const seed = overrides.seed ?? 'all-engines';

  // 1. Broad tilted STABILO woody dry-side sky/horizon wash band
  strokes.push({
    id: 'showcase-woody-side-band',
    spine: [
      {
        p0: { x: 8, y: 86 },
        p1: { x: 52, y: 98 },
        p2: { x: 112, y: 90 },
        p3: { x: 164, y: 95 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:side`,
    penId: 's3-woody-dry-side',
    inkColor: '#1533A8',
    penUpBefore: true,
    meta: { role: 'background-wash', module: 'WoodySide' },
  });

  // 2. RealBrush quilted exemplar textural band framing upper left
  strokes.push({
    id: 'showcase-quilted-band',
    spine: fitHobbySpline(
      [
        { x: 12, y: 74 },
        { x: 34, y: 80 },
        { x: 56, y: 75 },
      ],
      1.0,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:quilt`,
    penId: 's4-quilted-exemplar',
    inkColor: '#1B1D24',
    penUpBefore: true,
    meta: { role: 'exemplar-band', module: 'QuiltedExemplar' },
  });

  // 3. Hybrid vector grain contour arc across upper right
  strokes.push({
    id: 'showcase-hybrid-grain-arc',
    spine: [
      {
        p0: { x: 98, y: 70 },
        p1: { x: 120, y: 86 },
        p2: { x: 144, y: 82 },
        p3: { x: 160, y: 68 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:hybrid`,
    penId: 's6-hybrid-grain',
    inkColor: '#1533A8',
    penUpBefore: true,
    meta: { role: 'grain-accent', module: 'HybridGrain' },
  });

  // 4. Chu & Tai Sumi capillary wicking shadow wave across lower-mid backdrop
  strokes.push({
    id: 'showcase-sumi-wick',
    spine: fitHobbySpline(
      [
        { x: 112, y: 36 },
        { x: 132, y: 44 },
        { x: 156, y: 38 },
      ],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:sumi`,
    penId: 's-sumi-wick',
    inkColor: '#141518',
    penUpBefore: true,
    meta: { role: 'sumi-accent', module: 'SumiWick' },
  });

  // 5. Multi-pass sketchy construction framing arcs
  strokes.push({
    id: 'showcase-sketchy-frame',
    spine: [
      {
        p0: { x: 14, y: 18 },
        p1: { x: 16, y: 58 },
        p2: { x: 26, y: 96 },
        p3: { x: 66, y: 102 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:sketchy`,
    penId: 's-sketchy-multipass',
    inkColor: '#2B303A',
    penUpBefore: true,
    meta: { role: 'sketch-construction', module: 'MultiPass' },
  });

  // 6. Lumocolor alcohol halo shadow curve
  strokes.push({
    id: 'showcase-lumocolor-halo',
    spine: [
      {
        p0: { x: 24, y: 20 },
        p1: { x: 58, y: 30 },
        p2: { x: 104, y: 24 },
        p3: { x: 148, y: 26 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:halo`,
    penId: 's1-lumocolor-halo',
    inkColor: '#1E3A5F',
    penUpBefore: true,
    meta: { role: 'ground-halo', module: 'Lumocolor' },
  });

  // 7. Expressive Pocket Brush sweeping botanical blades
  const brushCoords: CubicBezier[][] = [
    [
      { p0: { x: 28, y: 20 }, p1: { x: 22, y: 44 }, p2: { x: 34, y: 64 }, p3: { x: 46, y: 76 } },
    ],
    [
      { p0: { x: 34, y: 20 }, p1: { x: 42, y: 42 }, p2: { x: 52, y: 54 }, p3: { x: 66, y: 60 } },
    ],
  ];
  brushCoords.forEach((sp, idx) => {
    strokes.push({
      id: `showcase-pocket-brush-${idx}`,
      spine: sp,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:brush:${idx}`,
      penId: 's2-pocket-brush',
      inkColor: '#121316',
      penUpBefore: true,
      meta: { role: 'brush-grass', module: 'PocketBrush' },
    });
  });

  // 8. Skeletal Brush flourish curve + Ruling Pen whip accent
  strokes.push({
    id: 'showcase-skeletal-brush',
    spine: [
      {
        p0: { x: 132, y: 22 },
        p1: { x: 146, y: 38 },
        p2: { x: 140, y: 56 },
        p3: { x: 126, y: 66 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:skeletal`,
    penId: 's5-skeletal-brush',
    inkColor: '#16181D',
    penUpBefore: true,
    meta: { role: 'brush-flourish', module: 'Skeletal' },
  });

  strokes.push({
    id: 'showcase-ruling-pen-flick',
    spine: fitHobbySpline(
      [
        { x: 148, y: 46 },
        { x: 162, y: 56 },
        { x: 152, y: 68 },
      ],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:ruling`,
    penId: 's-ruling-pen',
    inkColor: '#191C22',
    penUpBefore: true,
    meta: { role: 'ruling-accent', module: 'RulingPen' },
  });

  // 9. Central botanical stem (`s1-fineliner-308` + `s-ink-hatch`) + wet & dry woody blossoms
  const centerOrigin = createSocket({ x: 84, y: 20 }, { x: 0.08, y: 0.99 }, 'free', 'G2');
  const infior = buildInfiorescenza(
    centerOrigin,
    {
      branchCount: 2,
      mainLengthMm: 62,
      penId: 's1-fineliner-308',
      accentPenId: 's3-woody-wet',
      inkColor: '#17191E',
      accentColor: '#1533A8',
      continuity: 'G2',
      idPrefix: 'showcase-flora',
    },
    `${seed}:flora`
  );
  for (const s of infior.strokes) {
    strokes.push({
      ...s,
      penId: s.meta?.role === 'leaf-margin' ? 's-ink-hatch' : s.penId,
      order: strokes.length,
    });
  }
  divisionDots.push(...infior.divisionDots);
  sockets.push(centerOrigin, infior.exit);

  // 10. STABILO woody dry ultramarine botanical shadow stroke beside flower head
  strokes.push({
    id: 'showcase-woody-dry-accent',
    spine: [
      {
        p0: { x: 76, y: 74 },
        p1: { x: 84, y: 84 },
        p2: { x: 96, y: 86 },
        p3: { x: 106, y: 78 },
      },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:dry`,
    penId: 's3-woody-dry',
    inkColor: '#1533A8',
    penUpBefore: true,
    meta: { role: 'wax-accent', module: 'WoodyDry' },
  });

  // 11. Italic Broad Nib, Pointed Flex & Architect Nib cursive/flourish labels
  const broadLabel = synthesizeCalligraphy('Segno', {
    penId: 's5-broad-nib',
    scale: 'S',
    originMm: { x: 14, y: 4 },
    inkColor: '#1C1917',
    seed: `${seed}:broad`,
  });
  for (const s of broadLabel.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  const flexLabel = synthesizeCalligraphy('tratto', {
    penId: 's5-pointed-flex',
    scale: 'S',
    originMm: { x: 72, y: 4 },
    inkColor: '#1A1714',
    seed: `${seed}:flex`,
  });
  for (const s of flexLabel.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  const archLabel = synthesizeCalligraphy('arte', {
    penId: 's5-architect-nib',
    scale: 'S',
    originMm: { x: 126, y: 4 },
    inkColor: '#1E293B',
    seed: `${seed}:architect`,
  });
  for (const s of archLabel.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  return {
    id: 'all-engines-showcase',
    title: PRESET_SCENE_CATALOG['all-engines-showcase'].title,
    subtitle: PRESET_SCENE_CATALOG['all-engines-showcase'].subtitle,
    boundsMm: computeCombinedBounds(strokes, [], 8),
    strokes,
    sockets,
    divisionDots,
    headBounds: infior.headBounds.map((hb) => ({ ...hb, collided: false })),
    metadata: { presetId: 'all-engines-showcase', strategyCount: PEN_STRATEGY_ORDER.length },
  };
}

/**
 * High-detail 4×3 (12-panel) macro diagnostic showcase isolating 12 flagship physical
 * stroke phenomena for crisp high-zoom inspection.
 */
function buildTrattoMacroSheetScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const seed = overrides.seed ?? 'tratto-macro';
  const cellW = 62;
  const cellH = 44;
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];

  const cellOrigin = (col: number, rowFromTop: number): Vec2 => ({
    x: col * cellW,
    y: (2 - rowFromTop) * cellH,
  });

  // Panel (0,0): Lumocolor X-crossings (translucent multiply overlap + slow dwell pools)
  {
    const o = cellOrigin(0, 0);
    const x1 = fitHobbySpline(
      [
        { x: o.x + 8, y: o.y + 8 },
        { x: o.x + 29, y: o.y + 21 },
        { x: o.x + 50, y: o.y + 34 },
      ],
      1.05,
      0.9
    );
    const x2 = fitHobbySpline(
      [
        { x: o.x + 10, y: o.y + 34 },
        { x: o.x + 30, y: o.y + 21 },
        { x: o.x + 51, y: o.y + 9 },
      ],
      1.05,
      0.9
    );
    const x3 = fitHobbySpline(
      [
        { x: o.x + 6, y: o.y + 21 },
        { x: o.x + 30, y: o.y + 23 },
        { x: o.x + 54, y: o.y + 20 },
      ],
      1.05,
      0.9
    );
    for (const [idx, sp] of [x1, x2, x3].entries()) {
      strokes.push({
        id: `macro-lumocolor-x-${idx}`,
        spine: sp,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:lumo:${idx}`,
        penId: 's1-lumocolor-halo',
        inkColor: idx === 2 ? '#1533A8' : '#1B2234',
        penUpBefore: true,
        penOverrides: { baseWidthMm: 1.65, minWidthMm: 1.25, maxWidthMm: 2.1 },
        meta: { role: 'macro-lumocolor-x', module: 'Lumocolor X' },
      });
    }
    sockets.push({
      ...createSocket({ x: o.x + 29, y: o.y + 21 }, { x: 1, y: 0 }, 'free', 'G1'),
      label: '1 · Lumocolor X Multiply',
    });
  }

  // Panel (1,0): Fineliner 308 tight fold-clamped spiral (inner evolute clamp 0.92/|kappa|)
  {
    const o = cellOrigin(1, 0);
    const cx = o.x + 31;
    const cy = o.y + 22;
    const spiralPts: Vec2[] = [];
    const steps = 16;
    for (let k = 0; k <= steps; k++) {
      const frac = k / steps;
      const theta = frac * Math.PI * 4.25;
      const r = 14.0 * (1 - frac * 0.86);
      spiralPts.push({ x: cx + Math.cos(theta) * r, y: cy + Math.sin(theta) * r });
    }
    strokes.push({
      id: 'macro-fineliner-spiral',
      spine: fitHobbySpline(spiralPts, 1.0, 1.0),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:spiral`,
      penId: 's1-fineliner-308',
      inkColor: '#17191E',
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.78, minWidthMm: 0.65, maxWidthMm: 0.92 },
      meta: { role: 'macro-fold-spiral', module: 'Fineliner 308 Spiral' },
    });
    sockets.push({
      ...createSocket({ x: cx, y: cy }, { x: 1, y: 0 }, 'free', 'G2'),
      label: '2 · Fineliner 308 Spiral',
    });
  }

  // Panel (2,0): Pentel 36-Hair Hyper-Real brush flick (glossy core -> 36 micro-hair dry split)
  {
    const o = cellOrigin(2, 0);
    const flickPts: Vec2[] = [
      { x: o.x + 8, y: o.y + 13 },
      { x: o.x + 19, y: o.y + 32 },
      { x: o.x + 32, y: o.y + 11 },
      { x: o.x + 44, y: o.y + 27 },
      { x: o.x + 54, y: o.y + 34 },
    ];
    strokes.push({
      id: 'macro-pentel-hyperreal-flick',
      spine: fitHobbySpline(flickPts, 1.02, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:pentel-hyper`,
      penId: 's-pentel-hyperreal',
      inkColor: '#111216',
      penUpBefore: true,
      meta: { role: 'macro-pentel-hyperreal', module: 'Pentel 36-Hair Flick' },
    });
    sockets.push({
      ...createSocket(flickPts[0], { x: 0.5, y: 0.86 }, 'free', 'G2'),
      label: '3 · Pentel 36-Hair Hyper-Real',
    });
  }

  // Panel (3,0): STABILO Woody Dry + Rudolf Directional Smear (tilted side rub + pointed sweep)
  {
    const o = cellOrigin(3, 0);
    const sideRub = fitHobbySpline(
      [
        { x: o.x + 8, y: o.y + 13 },
        { x: o.x + 30, y: o.y + 17 },
        { x: o.x + 52, y: o.y + 12 },
      ],
      1.0,
      0.9
    );
    const dryPoint = fitHobbySpline(
      [
        { x: o.x + 8, y: o.y + 30 },
        { x: o.x + 25, y: o.y + 34 },
        { x: o.x + 40, y: o.y + 25 },
        { x: o.x + 53, y: o.y + 31 },
      ],
      1.05,
      0.9
    );
    strokes.push({
      id: 'macro-woody-side',
      spine: sideRub,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:woody-side`,
      penId: 's3-woody-dry-side',
      inkColor: '#1533A8',
      penUpBefore: true,
      penOverrides: { waxSmearAmount: 0.58 },
      meta: { role: 'macro-woody-side', module: 'Woody Side Rudolf Smear' },
    });
    strokes.push({
      id: 'macro-woody-dry-point',
      spine: dryPoint,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:woody-dry`,
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
      penUpBefore: true,
      penOverrides: { waxSmearAmount: 0.52 },
      meta: { role: 'macro-woody-dry', module: 'Woody Dry Point' },
    });
    sockets.push({
      ...createSocket({ x: o.x + 8, y: o.y + 30 }, { x: 1, y: 0.2 }, 'free', 'G1'),
      label: '4 · Woody Dry + Rudolf Smear',
    });
  }

  // Panel (0,1): STABILO Woody Wet Backrun Wash (translucent granulated valleys + K-M coffee-ring rim)
  {
    const o = cellOrigin(0, 1);
    const washLoop = fitHobbySpline(
      [
        { x: o.x + 9, y: o.y + 13 },
        { x: o.x + 23, y: o.y + 33 },
        { x: o.x + 40, y: o.y + 26 },
        { x: o.x + 51, y: o.y + 11 },
      ],
      1.02,
      0.9
    );
    strokes.push({
      id: 'macro-woody-wet-wash',
      spine: washLoop,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:woody-wet`,
      penId: 's3-woody-wet',
      inkColor: '#1533A8',
      penUpBefore: true,
      penOverrides: {
        baseWidthMm: 6.2,
        minWidthMm: 4.0,
        maxWidthMm: 7.8,
        wetWaterAmount: 0.84,
        edgeDarkening: 0.82,
      },
      meta: { role: 'macro-woody-wet', module: 'Woody Wet Backrun' },
    });
    sockets.push({
      ...createSocket({ x: o.x + 9, y: o.y + 13 }, { x: 0.6, y: 0.8 }, 'free', 'G2'),
      label: '5 · Woody Wet Backrun',
    });
  }

  // Panel (1,1): Bic Cristal Ballpoint (oily pressure translucency veil + crisp turn ink-globs)
  {
    const o = cellOrigin(1, 1);
    // Multi-turn angular Z-hairpin triggering ball socket turn globs & speed variation
    const bicTurns: CubicBezier[] = [
      {
        p0: { x: o.x + 8, y: o.y + 33 },
        p1: { x: o.x + 20, y: o.y + 34 },
        p2: { x: o.x + 36, y: o.y + 31 },
        p3: { x: o.x + 48, y: o.y + 32 },
      },
      {
        p0: { x: o.x + 48, y: o.y + 32 },
        p1: { x: o.x + 34, y: o.y + 25 },
        p2: { x: o.x + 22, y: o.y + 18 },
        p3: { x: o.x + 11, y: o.y + 12 },
      },
      {
        p0: { x: o.x + 11, y: o.y + 12 },
        p1: { x: o.x + 26, y: o.y + 10 },
        p2: { x: o.x + 40, y: o.y + 13 },
        p3: { x: o.x + 53, y: o.y + 11 },
      },
    ];
    strokes.push({
      id: 'macro-bic-turns',
      spine: bicTurns,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:bic-turns`,
      penId: 's-bic-ballpoint',
      inkColor: '#162870',
      penUpBefore: true,
      penOverrides: { globIntensity: 0.9, skipProbability: 0.24 },
      meta: { role: 'macro-bic-globs', module: 'Bic Cristal Globs' },
    });
    // Translucent cross-hatch pressure gradient sweeps layered underneath/across
    for (let h = 0; h < 3; h++) {
      const yOff = o.y + 16 + h * 5.2;
      strokes.push({
        id: `macro-bic-grad-${h}`,
        spine: fitHobbySpline(
          [
            { x: o.x + 9, y: yOff - 2 },
            { x: o.x + 30, y: yOff + 2 },
            { x: o.x + 52, y: yOff - 1 },
          ],
          1.05,
          0.9
        ),
        direction: 1,
        order: strokes.length,
        seed: `${seed}:bic-grad:${h}`,
        penId: 's-bic-ballpoint',
        inkColor: '#162870',
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: 0.28 },
          { u: 0.5, widthMm: 0.36 + h * 0.04 },
          { u: 1.0, widthMm: 0.44 },
        ],
        meta: { role: 'macro-bic-gradient', module: 'Bic Cristal Gradient' },
      });
    }
    sockets.push({
      ...createSocket({ x: o.x + 8, y: o.y + 33 }, { x: 1, y: 0 }, 'free', 'G0'),
      label: '6 · Bic Cristal Pressure + Globs',
    });
  }

  // Panel (2,1): Sailor Fude 55° Bent Nib (instant 10× tilt contrast from 0.26 mm hairline to 4.2 mm belly)
  {
    const o = cellOrigin(2, 1);
    const fudePts: Vec2[] = [
      { x: o.x + 9, y: o.y + 34 },
      { x: o.x + 17, y: o.y + 11 },
      { x: o.x + 31, y: o.y + 32 },
      { x: o.x + 42, y: o.y + 10 },
      { x: o.x + 54, y: o.y + 26 },
    ];
    strokes.push({
      id: 'macro-sailor-fude-flip',
      spine: fitHobbySpline(fudePts, 1.05, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:fude`,
      penId: 's-sailor-fude',
      inkColor: '#151926',
      penUpBefore: true,
      penOverrides: { fudeBendDeg: 55 },
      meta: { role: 'macro-sailor-fude', module: 'Sailor Fude 55°' },
    });
    sockets.push({
      ...createSocket(fudePts[0], { x: 0.3, y: -0.95 }, 'free', 'G2'),
      label: '7 · Sailor Fude 55° Tilt Flip',
    });
  }

  // Panel (3,1): Kakimori Brass Conical Dip Nib (long ~84 mm sweep showing juicy start -> dry brass tail)
  {
    const o = cellOrigin(3, 1);
    const kakiPts: Vec2[] = [
      { x: o.x + 8, y: o.y + 33 },
      { x: o.x + 28, y: o.y + 35 },
      { x: o.x + 51, y: o.y + 27 },
      { x: o.x + 28, y: o.y + 20 },
      { x: o.x + 10, y: o.y + 14 },
      { x: o.x + 31, y: o.y + 9 },
      { x: o.x + 53, y: o.y + 11 },
    ];
    strokes.push({
      id: 'macro-kakimori-decay',
      spine: fitHobbySpline(kakiPts, 1.05, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:kakimori`,
      penId: 's-kakimori-brass',
      inkColor: '#1E2430',
      penUpBefore: true,
      meta: { role: 'macro-kakimori-decay', module: 'Kakimori Brass Decay' },
    });
    sockets.push({
      ...createSocket(kakiPts[0], { x: 1, y: 0.1 }, 'free', 'G2'),
      label: '8 · Kakimori Brass Decay',
    });
  }

  // Panel (0,2): Pilot Parallel 3.8 mm Plate Pen with Kubelka-Munk Black↔Ultramarine two-tone bleed
  {
    const o = cellOrigin(0, 2);
    const parWave = fitHobbySpline(
      [
        { x: o.x + 9, y: o.y + 31 },
        { x: o.x + 22, y: o.y + 12 },
        { x: o.x + 38, y: o.y + 31 },
        { x: o.x + 52, y: o.y + 13 },
      ],
      1.04,
      0.9
    );
    strokes.push({
      id: 'macro-pilot-parallel-km',
      spine: parWave,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:parallel`,
      penId: 's-pilot-parallel',
      inkColor: '#141416',
      penUpBefore: true,
      penOverrides: { secondaryInkColor: '#1533A8' },
      meta: { role: 'macro-pilot-parallel', module: 'Pilot Parallel K-M' },
    });
    sockets.push({
      ...createSocket({ x: o.x + 9, y: o.y + 31 }, { x: 0.6, y: -0.8 }, 'free', 'G2'),
      label: '9 · Pilot Parallel K-M Bleed',
    });
  }

  // Panel (1,2): RealBrush Quilted Exemplar band (DP min-error stitched fibrous patches)
  {
    const o = cellOrigin(1, 2);
    const quiltPts: Vec2[] = [
      { x: o.x + 7, y: o.y + 14 },
      { x: o.x + 21, y: o.y + 29 },
      { x: o.x + 38, y: o.y + 15 },
      { x: o.x + 53, y: o.y + 28 },
    ];
    strokes.push({
      id: 'macro-quilted-exemplar',
      spine: fitHobbySpline(quiltPts, 1.0, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:quilt`,
      penId: 's4-quilted-exemplar',
      inkColor: '#1B1D24',
      penUpBefore: true,
      meta: { role: 'macro-quilted-band', module: 'RealBrush Quilted' },
    });
    sockets.push({
      ...createSocket(quiltPts[0], { x: 0.7, y: 0.7 }, 'free', 'G2'),
      label: '10 · RealBrush Quilted Exemplar',
    });
  }

  // Panel (2,2): Chu & Tai MoXi Sumi capillary wicking (dense carbon core + feathered cellulose halo)
  {
    const o = cellOrigin(2, 2);
    const sumiPts: Vec2[] = [
      { x: o.x + 9, y: o.y + 29 },
      { x: o.x + 23, y: o.y + 13 },
      { x: o.x + 39, y: o.y + 27 },
      { x: o.x + 52, y: o.y + 15 },
    ];
    strokes.push({
      id: 'macro-sumi-wick',
      spine: fitHobbySpline(sumiPts, 1.04, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:sumi`,
      penId: 's-sumi-wick',
      inkColor: '#141518',
      penUpBefore: true,
      meta: { role: 'macro-sumi-wick', module: 'MoXi Sumi Wicking' },
    });
    sockets.push({
      ...createSocket(sumiPts[0], { x: 0.7, y: -0.7 }, 'free', 'G2'),
      label: '11 · MoXi Sumi Wicking',
    });
  }

  // Panel (3,2): Ruling Pen dramatic blade flip + tangential velocity ink spatter flick
  {
    const o = cellOrigin(3, 2);
    const whipPts: Vec2[] = [
      { x: o.x + 9, y: o.y + 10 },
      { x: o.x + 23, y: o.y + 31 },
      { x: o.x + 34, y: o.y + 29 },
      { x: o.x + 28, y: o.y + 14 },
      { x: o.x + 51, y: o.y + 24 },
    ];
    strokes.push({
      id: 'macro-ruling-pen-spatter',
      spine: fitHobbySpline(whipPts, 1.0, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:ruling`,
      penId: 's-ruling-pen',
      inkColor: '#14161A',
      penUpBefore: true,
      meta: { role: 'macro-ruling-spatter', module: 'Ruling Pen Spatter' },
    });
    sockets.push({
      ...createSocket(whipPts[0], { x: 0.5, y: 0.86 }, 'free', 'G2'),
      label: '12 · Ruling Pen Spatter',
    });
  }

  return {
    id: 'tratto-macro-sheet',
    title: PRESET_SCENE_CATALOG['tratto-macro-sheet'].title,
    subtitle: PRESET_SCENE_CATALOG['tratto-macro-sheet'].subtitle,
    boundsMm: computeCombinedBounds(strokes, [], 12),
    strokes,
    sockets,
    metadata: {
      presetId: 'tratto-macro-sheet',
      panelCount: 12,
      grid: { rows: 3, cols: 4 },
      panels: [
        'lumocolor-x',
        'fineliner-spiral',
        'pentel-hyperreal-flick',
        'woody-dry-rudolf-smear',
        'woody-wet-backrun',
        'bic-ballpoint-globs',
        'sailor-fude-tilt-flip',
        'kakimori-brass-decay',
        'pilot-parallel-km-bleed',
        'quilted-exemplar',
        'sumi-wick',
        'ruling-pen-spatter',
      ],
    },
  };
}

function buildContinuityStressScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const penId: PenStrategyId = overrides.penId ?? 's1-fineliner-308';
  const inkColor =
    overrides.inkColor ?? PEN_PRESETS[penId]?.defaultInkColor ?? '#17191E';
  const levels: Continuity[] = ['G0', 'G1', 'C1', 'G2'];
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const ox = i * 44;
    const oy = 46;

    const seg0: CubicBezier = {
      p0: { x: ox, y: oy },
      p1: { x: ox + 4, y: oy + 16 },
      p2: { x: ox + 12, y: oy + 22 },
      p3: { x: ox + 20, y: oy + 16 },
    };
    const rawSeg1: CubicBezier = {
      p0: { x: ox + 20, y: oy + 16 },
      p1:
        level === 'G0'
          ? { x: ox + 27, y: oy + 28 }
          : { x: ox + 28, y: oy + 10 },
      p2: { x: ox + 32, y: oy + 2 },
      p3: { x: ox + 38, y: oy + 18 },
    };
    const seg1 = enforceChainContinuity(seg0, rawSeg1, level);

    strokes.push({
      id: `stress-join-${level}`,
      spine: [seg0, seg1],
      direction: 1,
      order: strokes.length,
      seed: `stress:${level}`,
      penId,
      inkColor,
      penUpBefore: true,
      meta: { role: 'continuity-pair', module: level },
    });

    const tIn = normVec(evalCubicDeriv1(seg0, 1));
    const kIn = evalCubicCurvature(seg0, 1);
    sockets.push({
      ...createSocket(seg0.p3, tIn, 'free', level, kIn),
      label: `${level} join`,
    });
  }

  // Tight hairpin spiral coil to exercise inner-evolute fold clamp
  const cx = 36;
  const cy = 16;
  const coilSpine: CubicBezier[] = [
    {
      p0: { x: cx - 18, y: cy - 6 },
      p1: { x: cx - 18, y: cy + 14 },
      p2: { x: cx + 16, y: cy + 16 },
      p3: { x: cx + 14, y: cy - 2 },
    },
    {
      p0: { x: cx + 14, y: cy - 2 },
      p1: { x: cx + 12, y: cy - 12 },
      p2: { x: cx - 6, y: cy - 11 },
      p3: { x: cx - 5, y: cy + 1 },
    },
    {
      p0: { x: cx - 5, y: cy + 1 },
      p1: { x: cx - 4, y: cy + 6 },
      p2: { x: cx + 4, y: cy + 5 },
      p3: { x: cx + 2, y: cy - 1 },
    },
  ];
  coilSpine[1] = enforceChainContinuity(coilSpine[0], coilSpine[1], 'G2');
  coilSpine[2] = enforceChainContinuity(coilSpine[1], coilSpine[2], 'G2');

  strokes.push({
    id: 'stress-tight-coil',
    spine: coilSpine,
    direction: 1,
    order: strokes.length,
    seed: 'stress:coil',
    penId: overrides.penId ?? 's5-skeletal-brush',
    inkColor: overrides.inkColor ?? '#1533A8',
    penUpBefore: true,
    meta: { role: 'fold-clamp-coil', module: 'CoilStress' },
  });

  // Pinned-endpoint wobbled Gambo_S with dividePureSpine stations
  const wobbleAmp = overrides.wobbleAmpMm ?? 1.1;
  const wOrigin = createSocket({ x: 112, y: 2 }, { x: 0.05, y: 0.99 }, 'free', 'G2');
  const wGambo = buildGamboS(
    wOrigin,
    {
      lengthMm: 34,
      swayMm: 7.5,
      divisionCount: 7,
      includeLeaves: false,
      includeBasalSheath: false,
      penId,
      inkColor,
      continuity: 'G2',
      wobble: {
        normalAmpMm: wobbleAmp,
        normalFreq: 3.5,
        curvatureAmp: wobbleAmp * 0.2,
        jagAmpMm: wobbleAmp * 0.35,
        jagDensity: 12,
        endpointWindowPower: 2,
      },
      idPrefix: 'stress-wobble',
    },
    overrides.seed ?? 'stress-wobble'
  );
  for (const s of wGambo.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  divisionDots.push(...wGambo.divisionDots);
  sockets.push({ ...wOrigin, label: 'pinned-start' }, { ...wGambo.exit, label: 'pinned-end' });

  // Pure spine divider invariant preview dots on G2 sample
  const g2Dots = dividePureSpine(strokes[3].spine, 4, 0.15, 0.15);
  for (let d = 0; d < g2Dots.length; d++) {
    divisionDots.push({ pos: g2Dots[d].pos, label: `G2-${d + 1}` });
  }

  return {
    id: 'continuity-stress',
    title: PRESET_SCENE_CATALOG['continuity-stress'].title,
    subtitle: PRESET_SCENE_CATALOG['continuity-stress'].subtitle,
    boundsMm: computeCombinedBounds(strokes, [], 10),
    strokes,
    sockets,
    divisionDots,
    metadata: { presetId: 'continuity-stress', wobbleAmpMm: wobbleAmp },
  };
}

function buildCalligraphyFlowScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const text =
    overrides.text ??
    'fiore · gambo · segno\ncamomilla e papavero\nbontà · vorrebbe · oro · rosa';
  const scene = synthesizeCalligraphy(text, {
    penId: overrides.penId ?? 's5-pointed-flex',
    inkColor: overrides.inkColor,
    scale: overrides.scale ?? 'M',
    continuity: overrides.continuity ?? 'G1',
    variantRotation: true,
    seed: overrides.seed ?? 'calligraphy-flow',
    wobble:
      overrides.wobbleAmpMm && overrides.wobbleAmpMm > 0
        ? { normalAmpMm: overrides.wobbleAmpMm, normalFreq: 3.2, endpointWindowPower: 2 }
        : undefined,
    title: PRESET_SCENE_CATALOG['calligraphy-flow'].title,
    subtitle: PRESET_SCENE_CATALOG['calligraphy-flow'].subtitle,
  });
  return {
    ...scene,
    id: 'calligraphy-flow',
    metadata: { ...scene.metadata, presetId: 'calligraphy-flow' },
  };
}

/**
 * Flagship scene proving one continuous socket grammar unites cursive handwriting and flora:
 * Italian cursive "fiore" exits at y=100 (G2) and flows UNBROKEN (penUpBefore: false,
 * consecutive stroke order, dist < 0.001 mm) into Gambo_S -> Gambo_S -> Fiore_Campana!
 */
function buildCursiveGrowsFlowerScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const inkDark = overrides.inkColor ?? '#1A1714';
  const ultramarine = '#1533A8';
  const seed = overrides.seed ?? 'cursive-grows-flower';
  const scale: CalligraphyScale = overrides.scale ?? 'M';
  const continuity: Continuity = overrides.continuity ?? 'G2';
  const scriptPen: PenStrategyId = overrides.penId ?? 's5-pointed-flex';
  const stemPen: PenStrategyId = 's1-fineliner-308';

  // 1. Synthesize Italian cursive "fiore" along lower-left baseline
  const wordScene = synthesizeCalligraphy(overrides.text ?? 'fiore', {
    penId: scriptPen,
    inkColor: inkDark,
    scale,
    continuity,
    variantRotation: false,
    originMm: { x: 10, y: 18 },
    seed: `${seed}:word`,
  });

  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [...(wordScene.sockets ?? [])];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];

  for (const s of wordScene.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  // Locate exact exit socket of the final body glyph ('e' of "fiore")
  let finalBodyStroke = strokes[strokes.length - 1];
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].meta?.role === 'body') {
      finalBodyStroke = strokes[i];
      break;
    }
  }
  const eLastSeg = finalBodyStroke.spine[finalBodyStroke.spine.length - 1];
  const fioreExitPos = { x: eLastSeg.p3.x, y: eLastSeg.p3.y };
  const fioreExitTan = normVec(evalCubicDeriv1(eLastSeg, 1));
  const fioreExitKappa = evalCubicCurvature(eLastSeg, 1);
  const fioreExitOrder = finalBodyStroke.order;

  const seamSocket = createSocket(
    fioreExitPos,
    fioreExitTan,
    'low',
    continuity,
    fioreExitKappa
  );

  // Replace/annotate the final exit socket label so overlays highlight the shared cursive->flora seam
  sockets.push({
    ...seamSocket,
    label: 'fiore.exit -> Gambo_S.origin (G2 seam)',
  });

  // 2. Unbroken nested Gambo_S -> Gambo_S rising gracefully out of the final 'e' exit socket!
  // `turnDeg: 44` sweeps smoothly upward from the ~35° rising exit of 'e' toward ~79° upright!
  const lowerStemMod = createGamboSModule('FioreStem-1', {
    lengthMm: 38,
    swayMm: 5.5,
    curvatureBias: 0.16,
    turnDeg: 44,
    divisionCount: 4,
    penId: stemPen,
    inkColor: inkDark,
    continuity,
    taperFlare: true,
    isBasalRoot: false, // seamlessly continues the fine rising hairline of 'e' without thick step!
    leafLengthMm: 12.2,
    leafWidthMm: 4.1,
    idPrefix: 'cgf-gambo-1',
  });
  const upperStemMod = createGamboSModule('FioreStem-2', {
    lengthMm: 40,
    swayMm: -4.2,
    curvatureBias: -0.08,
    divisionCount: 3,
    penId: stemPen,
    inkColor: inkDark,
    continuity,
    taperFlare: true,
    isBasalRoot: false,
    leafLengthMm: 10.2,
    leafWidthMm: 3.4,
    idPrefix: 'cgf-gambo-2',
  });

  const stemChain = composeModuleChain(
    seamSocket,
    [lowerStemMod, upperStemMod],
    continuity,
    `${seed}:stem-chain`
  );

  // Verify exact stem origin match & assign strictly continuous order directly after "fiore"
  const firstStemStroke = stemChain.strokes[0];
  const stemOriginPos = { ...firstStemStroke.spine[0].p0 };
  const seamDistanceMm = distVec(fioreExitPos, stemOriginPos);

  let stemOriginOrder = strokes.length;
  for (let i = 0; i < stemChain.strokes.length; i++) {
    const st = stemChain.strokes[i];
    const order = strokes.length;
    if (i === 0) {
      stemOriginOrder = order;
      // Ensure seamless unbroken continuity with zero pen-up lift right off 'e'
      strokes.push({
        ...st,
        order,
        penUpBefore: false,
        widthProfile: [
          { u: 0.0, widthMm: 0.22 },
          { u: 0.24, widthMm: 0.36 },
          { u: 0.65, widthMm: 0.34 },
          { u: 1.0, widthMm: 0.3 },
        ],
      });
    } else {
      strokes.push({ ...st, order });
    }
  }

  divisionDots.push(...stemChain.divisionDots);
  for (const s of stemChain.sockets.slice(1)) {
    sockets.push(s);
  }

  // 3. Blooming Poppy (`Fiore_Campana`) nodding poetically back toward "fiore"
  const poppyHead = buildFioreCampana(
    stemChain.finalExit,
    {
      radiusMm: 19.5,
      petalCount: 4,
      droopDeg: 22,
      penId: stemPen,
      accentPenId: 's3-woody-wet',
      inkColor: inkDark,
      accentColor: ultramarine,
      idPrefix: 'cgf-poppy',
    },
    `${seed}:poppy`
  );

  // Softly sculpted ultramarine basal pool tucked cleanly INSIDE the lower poppy cup throat
  const toCup = buildCampanaCupFrame(stemChain.finalExit, 19.5, 22);
  strokes.push({
    id: 'cgf-poppy-throat-wash',
    spine: fitHobbySpline(
      [toCup(0.14, -0.3), toCup(0.22, 0.0), toCup(0.18, 0.34)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:throat-wash`,
    penId: 's3-woody-wet',
    inkColor: ultramarine,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 3.6,
      minWidthMm: 2.2,
      maxWidthMm: 4.4,
      pressureFill: 0.42,
      edgeDarkening: 0.42,
    },
    meta: { role: 'botanical-wash', module: 'WoodyWet' },
  });
  strokes.push({
    id: 'cgf-poppy-base-grain',
    spine: fitHobbySpline(
      [toCup(0.26, 0.24), toCup(0.16, 0.0), toCup(0.24, -0.22)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:base-grain`,
    penId: 's3-woody-dry',
    inkColor: ultramarine,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 1.8, minWidthMm: 1.1, maxWidthMm: 2.3, pressureFill: 0.4 },
    meta: { role: 'petal-wax', module: 'WoodyDry' },
  });

  for (const s of poppyHead.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  return {
    id: 'cursive-grows-flower',
    title: PRESET_SCENE_CATALOG['cursive-grows-flower'].title,
    subtitle: PRESET_SCENE_CATALOG['cursive-grows-flower'].subtitle,
    boundsMm: computeCombinedBounds(strokes, [], 10),
    strokes,
    sockets,
    divisionDots,
    metricLinesMm: wordScene.metricLinesMm,
    headBounds: [
      {
        center: poppyHead.center,
        radiusMm: poppyHead.radiusMm,
        label: 'Fiore_Campana',
        collided: false,
      },
    ],
    metadata: {
      presetId: 'cursive-grows-flower',
      text: overrides.text ?? 'fiore',
      continuity,
      fioreExitPos,
      stemOriginPos,
      seamDistanceMm,
      fioreExitOrder,
      stemOriginOrder,
      unbrokenSeam: seamDistanceMm < 0.05 && stemOriginOrder === fioreExitOrder + 1,
    },
  };
}

function buildMeadowComposedScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const scene = composeMeadow({
    plantCount: 6,
    widthMm: 176,
    minGapMm: 5,
    enforceNonOverlap: overrides.enforceNonOverlap ?? true,
    primaryPen: overrides.penId ?? 's1-fineliner-308',
    accentPen: 's3-woody-wet',
    inkColor: overrides.inkColor,
    divisionCount: 6,
    wobbleAmpMm: overrides.wobbleAmpMm ?? 0.3,
    continuity: overrides.continuity ?? 'G2',
    seed: overrides.seed ?? 'meadow-prima',
    title: PRESET_SCENE_CATALOG['meadow-composed'].title,
    subtitle: PRESET_SCENE_CATALOG['meadow-composed'].subtitle,
  });
  return {
    ...scene,
    id: 'meadow-composed',
    metadata: { ...scene.metadata, presetId: 'meadow-composed' },
  };
}

function buildHerbariumPlateScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const inkDark = overrides.inkColor ?? '#1B1917';
  const ultramarine = '#1533A8';
  const frameInk = '#3C3730';
  const seed = overrides.seed ?? 'herbarium-papaver';
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];
  const headBounds: NonNullable<CompositionScene['headBounds']> = [];

  const W = 192;
  const H = 236;

  // 1. Museum Herbarium Plate Double Border Frame
  const makeRect = (
    id: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    widthMm: number
  ): Stroke => ({
    id,
    spine: [
      { p0: { x: x0, y: y0 }, p1: { x: x0, y: (y0 + y1) / 2 }, p2: { x: x0, y: y1 }, p3: { x: x0, y: y1 } },
      { p0: { x: x0, y: y1 }, p1: { x: (x0 + x1) / 2, y: y1 }, p2: { x: x1, y: y1 }, p3: { x: x1, y: y1 } },
      { p0: { x: x1, y: y1 }, p1: { x: x1, y: (y0 + y1) / 2 }, p2: { x: x1, y: y0 }, p3: { x: x1, y: y0 } },
      { p0: { x: x1, y: y0 }, p1: { x: (x0 + x1) / 2, y: y0 }, p2: { x: x0, y: y0 }, p3: { x: x0, y: y0 } },
    ],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:${id}`,
    penId: 's1-fineliner-308',
    inkColor: frameInk,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: widthMm,
      minWidthMm: widthMm * 0.9,
      maxWidthMm: widthMm * 1.1,
      edgeRoughnessMm: 0.008,
    },
    meta: { role: 'plate-frame', module: 'HerbariumFrame' },
  });

  strokes.push(makeRect('plate-outer-frame', 0, 0, W, H, 0.34));
  strokes.push(makeRect('plate-inner-frame', 3.5, 3.5, W - 3.5, H - 3.5, 0.18));

  // 2. Main Papaver (Poppy) specimen rising tall and proud into the upper center of the plate
  const papaverOrigin = createSocket({ x: 92, y: 34 }, { x: -0.04, y: 0.999 }, 'free', 'G2');
  const lowerStem = buildGamboS(
    papaverOrigin,
    {
      lengthMm: 72,
      swayMm: 3.6,
      curvatureBias: 0.12,
      divisionCount: 5,
      penId: 's1-fineliner-308',
      inkColor: inkDark,
      continuity: 'G2',
      isBasalRoot: true,
      includeBasalSheath: true,
      leafLengthMm: 16.5,
      leafWidthMm: 5.5,
      idPrefix: 'herb-papaver-low',
    },
    `${seed}:papaver:low`
  );
  for (const s of lowerStem.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  divisionDots.push(...lowerStem.divisionDots);
  sockets.push({ ...papaverOrigin, label: 'Papaver.root' }, { ...lowerStem.exit, label: 'Papaver.mid' });

  // Gently re-center upper stem tangent upward before continuing into the tall nodding neck
  const midUpTangent = normVec({
    x: lowerStem.exit.tangent.x * 0.35 + 0.04,
    y: Math.max(0.88, lowerStem.exit.tangent.y),
  });
  const upperOrigin = createSocket(
    lowerStem.exit.pos,
    midUpTangent,
    'free',
    'G1',
    0
  );
  const upperStem = buildGamboS(
    upperOrigin,
    {
      lengthMm: 64,
      swayMm: -3.8,
      curvatureBias: -0.08,
      divisionCount: 3,
      penId: 's1-fineliner-308',
      inkColor: inkDark,
      continuity: 'G2',
      isBasalRoot: false,
      leafLengthMm: 12,
      leafWidthMm: 4.2,
      idPrefix: 'herb-papaver-hi',
    },
    `${seed}:papaver:hi`
  );
  for (const s of upperStem.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  divisionDots.push(...upperStem.divisionDots);
  sockets.push({ ...upperStem.exit, label: 'Papaver.calyx' });

  // Expressive brush line shadow accent along lower Papaver stem
  const stemStroke = lowerStem.strokes[0];
  strokes.push({
    id: 'herb-papaver-stem-brush',
    spine: stemStroke.spine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:stem-brush`,
    penId: 's2-pocket-brush',
    inkColor: inkDark,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 0.56,
      minWidthMm: 0.14,
      maxWidthMm: 0.98,
      dryBrushThreshold: 0.56,
    },
    meta: { role: 'stem-accent', module: 'PocketBrush' },
  });

  // Hero Poppy Cup (`FioreCampana`) crowning the upper center of the plate
  const poppyHead = buildFioreCampana(
    upperStem.exit,
    {
      radiusMm: 22.5,
      petalCount: 4,
      droopDeg: 14,
      penId: 's1-fineliner-308',
      accentPenId: 's3-woody-wet',
      inkColor: inkDark,
      accentColor: ultramarine,
      idPrefix: 'herb-papaver-head',
    },
    `${seed}:papaver:head`
  );
  // Softly sculpted ultramarine basal pool tucked strictly INSIDE the lower poppy cup throat
  const toCup = buildCampanaCupFrame(upperStem.exit, 22.5, 14);
  strokes.push({
    id: 'herb-poppy-throat-wash',
    spine: fitHobbySpline(
      [toCup(0.14, -0.32), toCup(0.22, 0.0), toCup(0.18, 0.36)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:throat-wash`,
    penId: 's3-woody-wet',
    inkColor: ultramarine,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 4.0,
      minWidthMm: 2.4,
      maxWidthMm: 4.8,
      pressureFill: 0.44,
      edgeDarkening: 0.42,
    },
    meta: { role: 'botanical-wash', module: 'WoodyWet' },
  });

  // Subtle dry wax heart grain nestled deeply at the lower cup bowl of the poppy
  strokes.push({
    id: 'herb-poppy-dry-grain',
    spine: fitHobbySpline(
      [toCup(0.28, 0.28), toCup(0.16, 0.0), toCup(0.26, -0.26)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:dry-grain`,
    penId: 's3-woody-dry',
    inkColor: ultramarine,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 2.0, minWidthMm: 1.3, maxWidthMm: 2.6, pressureFill: 0.42 },
    meta: { role: 'petal-wax', module: 'WoodyDry' },
  });

  // Draw crisp poppy ink anatomy on top of its ultramarine washes
  for (const s of poppyHead.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  headBounds.push({
    center: poppyHead.center,
    radiusMm: poppyHead.radiusMm,
    label: 'Papaver',
    collided: false,
  });

  // 3. Companion radial Anemone specimen fanning cleanly outward-left (no stem collision)
  const sideOrigin = createSocket({ x: 56, y: 34 }, { x: -0.26, y: 0.965 }, 'free', 'G2');
  const sideStem = buildGamboS(
    sideOrigin,
    {
      lengthMm: 66,
      swayMm: 6.4,
      divisionCount: 4,
      penId: 's1-fineliner-308',
      inkColor: inkDark,
      continuity: 'G2',
      isBasalRoot: true,
      includeBasalSheath: true,
      leafLengthMm: 11.5,
      leafWidthMm: 3.9,
      idPrefix: 'herb-anemone-stem',
    },
    `${seed}:anemone:stem`
  );
  for (const s of sideStem.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  divisionDots.push(...sideStem.divisionDots);
  const anemone = buildFioreRadiale(
    sideStem.exit,
    {
      petalCount: 9,
      radiusMm: 14.5,
      layers: 2,
      droopDeg: 14,
      petalShape: 'anemone',
      penId: 's1-fineliner-308',
      accentPenId: 's3-woody-wet',
      inkColor: inkDark,
      accentColor: ultramarine,
      idPrefix: 'herb-anemone-head',
    },
    `${seed}:anemone:head`
  );
  for (const s of anemone.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }
  headBounds.push({
    center: anemone.center,
    radiusMm: anemone.radiusMm,
    label: 'Anemone',
    collided: false,
  });

  // 4. Enlarged botanical leaf dissection study on right side (crisp margins + midrib + lateral veins + dry wax)
  const leafStation = {
    s: 0,
    u: 0.5,
    pos: { x: 142, y: 58 },
    tangent: normVec({ x: 0.14, y: 0.99 }),
    normal: normVec({ x: -0.99, y: 0.14 }),
    curvature: 0.008,
  };
  const studyLeaf = buildFoglia(
    leafStation,
    1,
    {
      lengthMm: 54,
      widthMm: 18,
      angleDeg: 8,
      penId: 's1-fineliner-308',
      inkColor: inkDark,
      continuity: 'G1',
      includeVein: true,
      idPrefix: 'herb-leaf-study',
    },
    `${seed}:leaf-study`
  );

  // Sample exact points along the study leaf midrib vein so lateral veins and wax shade hug it accurately!
  const midribStroke = studyLeaf.strokes.find((s) => s.meta?.role === 'leaf-vein');
  const midribStations = midribStroke
    ? dividePureSpine(midribStroke.spine, 4, 0.18, 0.24)
    : [];

  // Subtle ultramarine dry wax shading nestled cleanly along the right blade half
  if (midribStations.length >= 3) {
    const waxPts = midribStations.map((ms) => ({
      x: ms.pos.x + ms.normal.x * -2.6,
      y: ms.pos.y + ms.normal.y * -2.6,
    }));
    strokes.push({
      id: 'herb-leaf-wax-shade',
      spine: fitHobbySpline(waxPts, 1.05, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:leaf-wax`,
      penId: 's3-woody-dry',
      inkColor: ultramarine,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 2.2, minWidthMm: 1.4, maxWidthMm: 2.7 },
      meta: { role: 'leaf-wax-shade', module: 'WoodyDry' },
    });
  }

  for (const s of studyLeaf.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  // Secondary lateral veins fanning organically from exact Hobby midrib stations
  for (let v = 0; v < midribStations.length; v++) {
    const ms = midribStations[v];
    for (const side of [-1, 1] as const) {
      const span = Math.max(2.2, (side === 1 ? 5.2 : 4.4) * (1.0 - v * 0.15));
      const midPt = {
        x: ms.pos.x + ms.tangent.x * (span * 0.45) + ms.normal.x * (side * span * 0.48),
        y: ms.pos.y + ms.tangent.y * (span * 0.45) + ms.normal.y * (side * span * 0.48),
      };
      const tipPt = {
        x: ms.pos.x + ms.tangent.x * (span * 0.92) + ms.normal.x * (side * span * 0.85),
        y: ms.pos.y + ms.tangent.y * (span * 0.92) + ms.normal.y * (side * span * 0.85),
      };
      strokes.push({
        id: `herb-leaf-latvein-${v + 1}-${side}`,
        spine: fitHobbySpline([ms.pos, midPt, tipPt], 1.05, 0.9),
        direction: 1,
        order: strokes.length,
        seed: `${seed}:vein:${v}:${side}`,
        penId: 's1-fineliner-308',
        inkColor: inkDark,
        penUpBefore: true,
        penOverrides: { baseWidthMm: 0.15, minWidthMm: 0.1, maxWidthMm: 0.19 },
        meta: { role: 'lateral-vein', module: 'LeafStudy' },
      });
    }
  }

  // 5. Ground soil stroke anchoring the root zone
  strokes.push({
    id: 'herb-ground-line',
    spine: fitHobbySpline(
      [
        { x: 26, y: 34 },
        { x: 58, y: 33.2 },
        { x: 92, y: 34.4 },
        { x: 124, y: 33.4 },
      ],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:ground`,
    penId: 's2-pocket-brush',
    inkColor: inkDark,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 0.62, minWidthMm: 0.16, maxWidthMm: 1.18 },
    meta: { role: 'ground', module: 'HerbariumGround' },
  });

  // 6. Cursive Italian specimen label centered gracefully inside bottom margin
  const labelScene = synthesizeCalligraphy('Papaver · studio del tratto', {
    penId: 's5-pointed-flex',
    inkColor: inkDark,
    scale: 'S',
    continuity: 'G1',
    variantRotation: true,
    originMm: { x: 16, y: 12.5 },
    tracking: 0.96,
    seed: `${seed}:label`,
  });
  for (const s of labelScene.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  return {
    id: 'herbarium-plate',
    title: PRESET_SCENE_CATALOG['herbarium-plate'].title,
    subtitle: PRESET_SCENE_CATALOG['herbarium-plate'].subtitle,
    boundsMm: { x: -4, y: -4, width: W + 8, height: H + 8 },
    strokes,
    sockets,
    divisionDots,
    headBounds,
    metadata: {
      presetId: 'herbarium-plate',
      specimen: 'Papaver · studio del tratto',
      palette: { inkDark, ultramarine },
    },
  };
}

/**
 * Showpiece chiaroscuro botanical study on dark slate (`#1F242E`):
 * Two expressive wild poppy & anemone stems and cupped blossoms rendered with
 * opaque Soft Gesso Pastel (`s-gesso-pastel`), Rectangular Conté Gessetto (`s-gesso-conte`),
 * Compressed Vine Charcoal (`s-charcoal-vine`), and luminous 308 / Dip Quill highlight filaments,
 * titled with cursive `"Gessi e Fiore · su ardesia"` beneath.
 */
function buildGessiOnSlateScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const seed = overrides.seed ?? 'gessi-on-slate';
  const ultramarineBright = '#5A82FF';
  const ultramarineDeep = '#1533A8';
  const sanguine = '#D96B48';
  const ivory = '#F4F0E6';
  const charcoal = '#101218';

  const W = 192;
  const H = 224;

  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];
  const headBounds: NonNullable<CompositionScene['headBounds']> = [];

  // 1. Subtle slate-ground chiaroscuro: deep vine charcoal root shadow & sunlit Conté ground line
  strokes.push({
    id: 'gessi-charcoal-ground-shadow',
    spine: fitHobbySpline(
      [
        { x: 26, y: 39.5 },
        { x: 64, y: 38.2 },
        { x: 108, y: 39.6 },
        { x: 158, y: 37.8 },
      ],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:charcoal-ground`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 6.2, minWidthMm: 3.8, maxWidthMm: 8.2, dustScatterMm: 2.2 },
    meta: { role: 'ground-shadow', module: 'CharcoalVine' },
  });

  // Subtle atmospheric charcoal backdrop depth smudge behind lower-right foliage
  strokes.push({
    id: 'gessi-charcoal-atmosphere',
    spine: fitHobbySpline(
      [
        { x: 84, y: 54 },
        { x: 112, y: 74 },
        { x: 132, y: 102 },
      ],
      1.08,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:charcoal-atmo`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 7.5, minWidthMm: 4.5, maxWidthMm: 9.2, pressureFill: 0.42 },
    meta: { role: 'backdrop-shadow', module: 'CharcoalVine' },
  });

  // Tapered Rectangular Conté warm sanguine horizon accent anchoring the stems
  strokes.push({
    id: 'gessi-conte-ground-line',
    spine: fitHobbySpline(
      [
        { x: 28, y: 40.8 },
        { x: 74, y: 40.0 },
        { x: 118, y: 41.2 },
        { x: 158, y: 40.2 },
      ],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:conte-ground`,
    penId: 's-gesso-conte',
    inkColor: sanguine,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 0.45 },
      { u: 0.25, widthMm: 2.0 },
      { u: 0.55, widthMm: 2.4 },
      { u: 0.82, widthMm: 1.8 },
      { u: 1.0, widthMm: 0.4 },
    ],
    penOverrides: {
      baseWidthMm: 1.8,
      minWidthMm: 0.45,
      maxWidthMm: 2.6,
      nibAngleDeg: 18,
      chalkOpacity: 0.84,
    },
    meta: { role: 'ground-accent', module: 'GessoConte' },
  });

  // 2. Hero Wild Poppy Stem (right-center, rising gracefully from x=112, y=41 -> y≈166)
  const heroOrigin = createSocket({ x: 112, y: 41 }, { x: -0.06, y: 0.998 }, 'free', 'G2');
  const heroLow = buildGamboS(
    heroOrigin,
    {
      lengthMm: 66,
      swayMm: 4.5,
      curvatureBias: 0.14,
      divisionCount: 4,
      includeLeaves: false,
      penId: 's-dip-quill',
      inkColor: ivory,
      continuity: 'G2',
      isBasalRoot: true,
      idPrefix: 'gessi-hero-low',
    },
    `${seed}:hero:low`
  );
  const heroMidTan = normVec({
    x: heroLow.exit.tangent.x * 0.4 + 0.03,
    y: Math.max(0.88, heroLow.exit.tangent.y),
  });
  const heroUpperOrigin = createSocket(heroLow.exit.pos, heroMidTan, 'free', 'G1', 0);
  const heroHigh = buildGamboS(
    heroUpperOrigin,
    {
      lengthMm: 58,
      swayMm: -4.6,
      curvatureBias: -0.08,
      divisionCount: 3,
      includeLeaves: false,
      penId: 's-dip-quill',
      inkColor: ivory,
      continuity: 'G2',
      isBasalRoot: false,
      idPrefix: 'gessi-hero-hi',
    },
    `${seed}:hero:hi`
  );

  const heroR = 23.5;
  const heroDroop = 16;
  const toHeroCup = buildCampanaCupFrame(heroHigh.exit, heroR, heroDroop);
  // Seamless final neck connector into poppy calyx base so Conté & charcoal join cleanly
  const heroNeckConnector = fitHobbySpline(
    [heroHigh.exit.pos, toHeroCup(0.0, 0.0)],
    1.0,
    0.9
  );
  const heroFullSpine = [...heroLow.spine, ...heroHigh.spine, ...heroNeckConnector];
  divisionDots.push(...heroLow.divisionDots, ...heroHigh.divisionDots);
  sockets.push(
    { ...heroOrigin, label: 'Papaver.root' },
    { ...heroHigh.exit, label: 'Papaver.calyx' }
  );

  // Shaded charcoal under-stroke along right side of hero stem
  strokes.push({
    id: 'gessi-hero-stem-charcoal',
    spine: heroFullSpine.map((seg) => ({
      p0: { x: seg.p0.x + 0.95, y: seg.p0.y - 0.35 },
      p1: { x: seg.p1.x + 0.95, y: seg.p1.y - 0.35 },
      p2: { x: seg.p2.x + 0.95, y: seg.p2.y - 0.35 },
      p3: { x: seg.p3.x + 0.95, y: seg.p3.y - 0.35 },
    })),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:hero-stem-charcoal`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 2.8 },
      { u: 0.45, widthMm: 2.1 },
      { u: 1.0, widthMm: 1.2 },
    ],
    penOverrides: { baseWidthMm: 2.1, minWidthMm: 1.1, maxWidthMm: 2.9, dustScatterMm: 1.0 },
    meta: { role: 'stem-shadow', module: 'CharcoalVine' },
  });

  // Slender tapered Conté ivory body of hero stem
  strokes.push({
    id: 'gessi-hero-stem-conte',
    spine: heroFullSpine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:hero-stem-conte`,
    penId: 's-gesso-conte',
    inkColor: ivory,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 2.3 },
      { u: 0.35, widthMm: 1.75 },
      { u: 0.78, widthMm: 1.35 },
      { u: 1.0, widthMm: 1.05 },
    ],
    penOverrides: {
      baseWidthMm: 1.55,
      minWidthMm: 0.75,
      maxWidthMm: 2.35,
      nibAngleDeg: 78,
      chalkOpacity: 0.92,
    },
    meta: { role: 'stem-body', module: 'GessoConte' },
  });

  // Delicate Quill highlight filament tracing sunlit left edge of hero stem
  strokes.push({
    id: 'gessi-hero-stem-quill',
    spine: heroFullSpine.map((seg) => ({
      p0: { x: seg.p0.x - 0.55, y: seg.p0.y + 0.2 },
      p1: { x: seg.p1.x - 0.55, y: seg.p1.y + 0.2 },
      p2: { x: seg.p2.x - 0.55, y: seg.p2.y + 0.2 },
      p3: { x: seg.p3.x - 0.55, y: seg.p3.y + 0.2 },
    })),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:hero-stem-quill`,
    penId: 's-dip-quill',
    inkColor: ivory,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 0.32, minWidthMm: 0.11, maxWidthMm: 0.55 },
    meta: { role: 'stem-highlight', module: 'DipQuill' },
  });

  // Botanical pointed Foglia leaves with powdery Gesso Pastel fills & crisp ivory quill/308 outlines
  const heroLeafStations = dividePureSpine(heroLow.spine, 4, 0.16, 0.18);
  for (let i = 0; i < heroLeafStations.length; i++) {
    const st = heroLeafStations[i];
    const side: 1 | -1 = i % 2 === 0 ? -1 : 1;
    const leafLen = 20.5 - i * 2.1;
    const leafW = 6.8 - i * 0.5;
    const foglia = buildFoglia(
      st,
      side,
      {
        lengthMm: leafLen,
        widthMm: leafW,
        angleDeg: 38,
        penId: 's1-fineliner-308',
        inkColor: ivory,
        continuity: 'G1',
        includeVein: true,
        idPrefix: `gessi-hero-leaf-${i}`,
      },
      `${seed}:hero-leaf:${i}`
    );

    const vein = foglia.strokes.find((s) => s.meta?.role === 'leaf-vein');
    if (vein) {
      // Soft tapered chalk pastel blade filling cleanly inside the botanical leaf silhouette
      strokes.push({
        id: `gessi-hero-leaf-pastel-${i}`,
        spine: vein.spine,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:hero-leaf-p:${i}`,
        penId: i % 2 === 0 ? 's-gesso-pastel' : 's-gesso-conte',
        inkColor: i % 2 === 0 ? ultramarineBright : ivory,
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: 0.6 },
          { u: 0.36, widthMm: leafW * 0.58 },
          { u: 0.68, widthMm: leafW * 0.44 },
          { u: 1.0, widthMm: 0.4 },
        ],
        penOverrides: {
          baseWidthMm: leafW * 0.48,
          minWidthMm: 0.5,
          maxWidthMm: leafW * 0.64,
          chalkOpacity: i % 2 === 0 ? 0.78 : 0.76,
          dustScatterMm: 0.7,
        },
        meta: { role: 'leaf-pastel', module: 'GessoPastel' },
      });
    }

    for (const ls of foglia.strokes) {
      strokes.push({
        ...ls,
        order: strokes.length,
        penOverrides: {
          ...(ls.penOverrides ?? {}),
          baseWidthMm: ls.meta?.role === 'leaf-vein' ? 0.18 : 0.28,
          minWidthMm: 0.12,
          maxWidthMm: 0.34,
        },
      });
    }
  }

  // 3. Hero Cupped Poppy Blossom (`R = 23.5 mm`, crowning heroHigh.exit)
  // 3a. Back ruffled silk crown petals painted in lush opaque Warm Sanguine Soft Pastel
  strokes.push({
    id: 'gessi-poppy-back-sanguine',
    spine: fitHobbySpline(
      [toHeroCup(0.46, -0.4), toHeroCup(0.78, -0.16), toHeroCup(0.86, 0.2), toHeroCup(0.64, 0.44)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-back-sang`,
    penId: 's-gesso-pastel',
    inkColor: sanguine,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 6.8,
      minWidthMm: 4.2,
      maxWidthMm: 8.4,
      chalkOpacity: 0.92,
      smudgeAmount: 0.55,
      dustScatterMm: 1.6,
    },
    meta: { role: 'petal-pastel-back', module: 'GessoPastel' },
  });

  // 3b. Deep Ultramarine (#1533A8) lower-cup interior shade + bright Ultramarine (#5A82FF) left lobe
  strokes.push({
    id: 'gessi-poppy-cup-deepblue',
    spine: fitHobbySpline(
      [toHeroCup(0.14, -0.26), toHeroCup(0.28, 0.06), toHeroCup(0.46, 0.32)],
      1.05,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-deepblue`,
    penId: 's-gesso-pastel',
    inkColor: ultramarineDeep,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 6.0, minWidthMm: 3.8, maxWidthMm: 7.4, chalkOpacity: 0.9 },
    meta: { role: 'petal-throat', module: 'GessoPastel' },
  });

  strokes.push({
    id: 'gessi-poppy-lobe-left-ultra',
    spine: fitHobbySpline(
      [toHeroCup(0.16, 0.16), toHeroCup(0.46, 0.52), toHeroCup(0.78, 0.62), toHeroCup(0.86, 0.28)],
      1.06,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-left-ultra`,
    penId: 's-gesso-pastel',
    inkColor: ultramarineBright,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 6.2,
      minWidthMm: 3.8,
      maxWidthMm: 7.6,
      chalkOpacity: 0.92,
      smudgeAmount: 0.5,
      dustScatterMm: 1.4,
    },
    meta: { role: 'petal-pastel-left', module: 'GessoPastel' },
  });

  // 3c. Right flaring poppy silk petal in Warm Sanguine Soft Gesso Pastel
  strokes.push({
    id: 'gessi-poppy-lobe-right-sanguine',
    spine: fitHobbySpline(
      [toHeroCup(0.16, -0.14), toHeroCup(0.42, -0.5), toHeroCup(0.76, -0.6), toHeroCup(0.82, -0.22)],
      1.06,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-right-sang`,
    penId: 's-gesso-pastel',
    inkColor: sanguine,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 6.2,
      minWidthMm: 3.8,
      maxWidthMm: 7.6,
      chalkOpacity: 0.94,
      smudgeAmount: 0.48,
      dustScatterMm: 1.4,
    },
    meta: { role: 'petal-pastel-right', module: 'GessoPastel' },
  });

  // 3d. Sunlit Rectangular Conté Gessetto petal rim highlights tucked cleanly inside upper lips
  strokes.push({
    id: 'gessi-poppy-rim-conte-left',
    spine: fitHobbySpline(
      [toHeroCup(0.56, 0.56), toHeroCup(0.84, 0.64), toHeroCup(0.9, 0.36), toHeroCup(0.8, 0.08)],
      1.08,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-rim-l`,
    penId: 's-gesso-conte',
    inkColor: ivory,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 3.1,
      minWidthMm: 1.1,
      maxWidthMm: 4.3,
      nibAngleDeg: 38,
      chalkOpacity: 0.94,
      dustScatterMm: 0.9,
    },
    meta: { role: 'petal-rim-conte', module: 'GessoConte' },
  });

  strokes.push({
    id: 'gessi-poppy-rim-conte-right',
    spine: fitHobbySpline(
      [toHeroCup(0.86, -0.58), toHeroCup(0.88, -0.3), toHeroCup(0.78, -0.06)],
      1.08,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-rim-r`,
    penId: 's-gesso-conte',
    inkColor: ivory,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 2.8,
      minWidthMm: 1.0,
      maxWidthMm: 3.9,
      nibAngleDeg: 28,
      chalkOpacity: 0.9,
      dustScatterMm: 0.9,
    },
    meta: { role: 'petal-rim-conte', module: 'GessoConte' },
  });

  // 3e. Deep Compressed Vine Charcoal poppy heart shadow (authentic Papaver black ovary cup!)
  strokes.push({
    id: 'gessi-poppy-heart-charcoal',
    spine: fitHobbySpline(
      [toHeroCup(0.18, -0.18), toHeroCup(0.38, -0.06), toHeroCup(0.42, 0.14), toHeroCup(0.22, 0.16)],
      1.08,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:poppy-charcoal`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 4.4, minWidthMm: 2.4, maxWidthMm: 5.8, dustScatterMm: 1.3 },
    meta: { role: 'ovary-shadow', module: 'CharcoalVine' },
  });

  // 3f. Crisp 308 & Dip Quill luminous ivory/ultramarine botanical contours, veins, and stamens on top!
  const heroAnatomy = buildFioreCampana(
    heroHigh.exit,
    {
      radiusMm: heroR,
      petalCount: 4,
      droopDeg: heroDroop,
      penId: 's1-fineliner-308',
      accentPenId: 's-dip-quill',
      inkColor: ivory,
      accentColor: ultramarineBright,
      idPrefix: 'gessi-poppy-quill',
    },
    `${seed}:poppy:anatomy`
  );
  for (const s of heroAnatomy.strokes) {
    // Skip internal broad wash roles since we already painted rich opaque Gesso Pastel lobes underneath
    if (s.meta?.role === 'petal-inner') continue;
    const isHighlightFil = s.meta?.role === 'stamen' || s.meta?.role === 'petal-rim';
    strokes.push({
      ...s,
      penId: isHighlightFil ? 's-dip-quill' : 's1-fineliner-308',
      inkColor: s.meta?.role === 'anther' ? ivory : s.meta?.role === 'stamen' ? ultramarineBright : ivory,
      order: strokes.length,
    });
  }
  headBounds.push({
    center: heroAnatomy.center,
    radiusMm: heroAnatomy.radiusMm,
    label: 'Papaver (Gessi)',
    collided: false,
  });

  // 4. Companion Wild Anemone Stem & Blossom (left, arching gracefully from x=66, y=41 -> x≈48, y≈128)
  const compOrigin = createSocket({ x: 66, y: 41 }, { x: -0.24, y: 0.97 }, 'free', 'G2');
  const compStem = buildGamboS(
    compOrigin,
    {
      lengthMm: 78,
      swayMm: 6.2,
      curvatureBias: 0.14,
      divisionCount: 3,
      includeLeaves: false,
      penId: 's-dip-quill',
      inkColor: ivory,
      continuity: 'G2',
      isBasalRoot: true,
      idPrefix: 'gessi-comp-stem',
    },
    `${seed}:comp:stem`
  );
  divisionDots.push(...compStem.divisionDots);
  sockets.push(
    { ...compOrigin, label: 'Anemone.root' },
    { ...compStem.exit, label: 'Anemone.calyx' }
  );

  // Shaded charcoal under-stroke along companion stem
  strokes.push({
    id: 'gessi-comp-stem-charcoal',
    spine: compStem.spine.map((seg) => ({
      p0: { x: seg.p0.x + 0.85, y: seg.p0.y - 0.3 },
      p1: { x: seg.p1.x + 0.85, y: seg.p1.y - 0.3 },
      p2: { x: seg.p2.x + 0.85, y: seg.p2.y - 0.3 },
      p3: { x: seg.p3.x + 0.85, y: seg.p3.y - 0.3 },
    })),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:comp-stem-charcoal`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 2.4 },
      { u: 0.5, widthMm: 1.8 },
      { u: 1.0, widthMm: 1.1 },
    ],
    penOverrides: { baseWidthMm: 1.8, minWidthMm: 1.0, maxWidthMm: 2.5, dustScatterMm: 0.9 },
    meta: { role: 'stem-shadow', module: 'CharcoalVine' },
  });

  // Slender tapered Warm Sanguine Rectangular Conté companion stem
  strokes.push({
    id: 'gessi-comp-stem-conte',
    spine: compStem.spine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:comp-stem-conte`,
    penId: 's-gesso-conte',
    inkColor: sanguine,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 2.0 },
      { u: 0.45, widthMm: 1.5 },
      { u: 1.0, widthMm: 0.95 },
    ],
    penOverrides: {
      baseWidthMm: 1.4,
      minWidthMm: 0.7,
      maxWidthMm: 2.1,
      nibAngleDeg: 75,
      chalkOpacity: 0.92,
    },
    meta: { role: 'stem-body', module: 'GessoConte' },
  });

  // Crisp luminous ivory 308 stem highlight
  strokes.push({
    id: 'gessi-comp-stem-308',
    spine: compStem.spine.map((seg) => ({
      p0: { x: seg.p0.x - 0.5, y: seg.p0.y + 0.18 },
      p1: { x: seg.p1.x - 0.5, y: seg.p1.y + 0.18 },
      p2: { x: seg.p2.x - 0.5, y: seg.p2.y + 0.18 },
      p3: { x: seg.p3.x - 0.5, y: seg.p3.y + 0.18 },
    })),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:comp-stem-308`,
    penId: 's1-fineliner-308',
    inkColor: ivory,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 0.25, minWidthMm: 0.16, maxWidthMm: 0.32 },
    meta: { role: 'stem-highlight', module: 'Fineliner308' },
  });

  // Companion pointed Foglia leaves with powdery chalk fills & ivory 308 outlines
  const compLeafStations = dividePureSpine(compStem.spine, 3, 0.2, 0.24);
  for (let i = 0; i < compLeafStations.length; i++) {
    const st = compLeafStations[i];
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const leafLen = 15.8 - i * 1.5;
    const leafW = 5.4 - i * 0.4;
    const foglia = buildFoglia(
      st,
      side,
      {
        lengthMm: leafLen,
        widthMm: leafW,
        angleDeg: 38,
        penId: 's1-fineliner-308',
        inkColor: ivory,
        continuity: 'G1',
        includeVein: true,
        idPrefix: `gessi-comp-leaf-${i}`,
      },
      `${seed}:comp-leaf:${i}`
    );

    const vein = foglia.strokes.find((s) => s.meta?.role === 'leaf-vein');
    if (vein) {
      strokes.push({
        id: `gessi-comp-leaf-pastel-${i}`,
        spine: vein.spine,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:comp-leaf-p:${i}`,
        penId: i === 1 ? 's-gesso-pastel' : 's-gesso-conte',
        inkColor: i === 1 ? sanguine : ultramarineBright,
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: 0.5 },
          { u: 0.38, widthMm: leafW * 0.56 },
          { u: 0.72, widthMm: leafW * 0.4 },
          { u: 1.0, widthMm: 0.35 },
        ],
        penOverrides: {
          baseWidthMm: leafW * 0.45,
          minWidthMm: 0.45,
          maxWidthMm: leafW * 0.6,
          chalkOpacity: 0.82,
          dustScatterMm: 0.6,
        },
        meta: { role: 'leaf-conte', module: 'GessoConte' },
      });
    }

    for (const ls of foglia.strokes) {
      strokes.push({
        ...ls,
        order: strokes.length,
        penOverrides: {
          ...(ls.penOverrides ?? {}),
          baseWidthMm: ls.meta?.role === 'leaf-vein' ? 0.16 : 0.25,
          minWidthMm: 0.11,
          maxWidthMm: 0.3,
        },
      });
    }
  }

  // 4a. Companion Wild Anemone Blossom (R = 17.5 mm) painted in layered Ultramarine, Sanguine & Ivory Gessi
  const anemR = 17.5;
  const anemAxis = rotVec(normVec(compStem.exit.tangent), (12 * Math.PI) / 180);
  const anemCenter = addVec(compStem.exit.pos, scaleVec(anemAxis, anemR * 0.32));

  // Soft Gesso Pastel radiating petals (7 overlapping velvety petals)
  const anemPetalCount = 7;
  for (let p = 0; p < anemPetalCount; p++) {
    const ang = Math.atan2(anemAxis.y, anemAxis.x) + (p / anemPetalCount) * Math.PI * 2;
    const pDir: Vec2 = { x: Math.cos(ang), y: Math.sin(ang) };
    const pN = perpLeft(pDir);
    const p0 = addVec(anemCenter, scaleVec(pDir, anemR * 0.2));
    const p1 = addVec(addVec(anemCenter, scaleVec(pDir, anemR * 0.56)), scaleVec(pN, (p % 2 === 0 ? 1 : -1) * 1.4));
    const p2 = addVec(anemCenter, scaleVec(pDir, anemR * 0.92));
    const pSpine = fitHobbySpline([p0, p1, p2], 1.04, 0.9);
    const petalCol =
      p % 3 === 0 ? ultramarineBright : p % 3 === 1 ? ultramarineDeep : sanguine;

    strokes.push({
      id: `gessi-anemone-petal-pastel-${p}`,
      spine: pSpine,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:anem-p:${p}`,
      penId: 's-gesso-pastel',
      inkColor: petalCol,
      penUpBefore: true,
      penOverrides: {
        baseWidthMm: 5.4,
        minWidthMm: 3.4,
        maxWidthMm: 6.8,
        chalkOpacity: 0.9,
        smudgeAmount: 0.48,
      },
      meta: { role: 'anemone-pastel', module: 'GessoPastel' },
    });

    // Sunlit upper-left Conté ivory facet accent on selected petals
    if (p === 0 || p === 1 || p === 6) {
      const hiStart = addVec(anemCenter, scaleVec(pDir, anemR * 0.45));
      const hiEnd = addVec(anemCenter, scaleVec(pDir, anemR * 0.96));
      strokes.push({
        id: `gessi-anemone-petal-conte-${p}`,
        spine: fitHobbySpline([hiStart, hiEnd], 1.02, 0.9),
        direction: 1,
        order: strokes.length,
        seed: `${seed}:anem-c:${p}`,
        penId: 's-gesso-conte',
        inkColor: ivory,
        penUpBefore: true,
        penOverrides: { baseWidthMm: 3.2, minWidthMm: 1.1, maxWidthMm: 4.4, chalkOpacity: 0.92 },
        meta: { role: 'anemone-highlight', module: 'GessoConte' },
      });
    }
  }

  // Deep vine charcoal anemone disc shadow at center
  const discLoopPts: Vec2[] = [];
  for (let k = 0; k <= 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const r = anemR * 0.22;
    discLoopPts.push({ x: anemCenter.x + Math.cos(a) * r, y: anemCenter.y + Math.sin(a) * r });
  }
  strokes.push({
    id: 'gessi-anemone-charcoal-disc',
    spine: fitHobbySpline(discLoopPts, 1.0, 1.0),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:anem-charcoal`,
    penId: 's-charcoal-vine',
    inkColor: charcoal,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 3.6, minWidthMm: 2.2, maxWidthMm: 4.8 },
    meta: { role: 'disc-shadow', module: 'CharcoalVine' },
  });

  // Crisp botanical anatomy & luminous Quill / 308 highlight filaments crowning the anemone
  const anemAnatomy = buildFioreRadiale(
    compStem.exit,
    {
      petalCount: 7,
      radiusMm: anemR,
      layers: 1,
      droopDeg: 12,
      petalShape: 'anemone',
      penId: 's1-fineliner-308',
      accentPenId: 's-dip-quill',
      inkColor: ivory,
      accentColor: sanguine,
      idPrefix: 'gessi-anemone-quill',
    },
    `${seed}:anem:anatomy`
  );
  for (const s of anemAnatomy.strokes) {
    if (s.meta?.role === 'petal-accent') continue;
    const useQuill = s.meta?.role === 'stamen' || s.meta?.role === 'petal-vein';
    strokes.push({
      ...s,
      penId: useQuill ? 's-dip-quill' : 's1-fineliner-308',
      inkColor:
        s.meta?.role === 'anther' || s.meta?.role === 'disc-seed'
          ? ivory
          : s.meta?.role === 'stamen'
            ? sanguine
            : ivory,
      order: strokes.length,
    });
  }
  headBounds.push({
    center: anemAnatomy.center,
    radiusMm: anemAnatomy.radiusMm,
    label: 'Anemone (Gessi)',
    collided: false,
  });

  // 5. Cursive Italian inscription `"Gessi e Fiore · su ardesia"` cleanly beneath in luminous Chalk Ivory
  const labelScene = synthesizeCalligraphy('Gessi e Fiore · su ardesia', {
    penId: 's-dip-quill',
    inkColor: ivory,
    scale: 'S',
    continuity: 'G1',
    variantRotation: true,
    originMm: { x: 16, y: 12.5 },
    tracking: 0.96,
    seed: `${seed}:label`,
  });
  for (const s of labelScene.strokes) {
    strokes.push({ ...s, order: strokes.length });
  }

  return {
    id: 'gessi-on-slate',
    title: PRESET_SCENE_CATALOG['gessi-on-slate'].title,
    subtitle: PRESET_SCENE_CATALOG['gessi-on-slate'].subtitle,
    boundsMm: { x: -4, y: -4, width: W + 8, height: H + 8 },
    strokes,
    sockets,
    divisionDots,
    headBounds,
    metadata: {
      presetId: 'gessi-on-slate',
      sheetTone: 'slate',
      inscription: 'Gessi e Fiore · su ardesia',
      palette: {
        slate: '#1F242E',
        ultramarineBright,
        ultramarineDeep,
        sanguine,
        ivory,
        charcoal,
      },
    },
  };
}

/**
 * Gallery-grade Abstract Connected B&W Study (`'abstract-bw-study'`):
 * Pure `#111214` black ink on Pure White (`#FFFFFF`, `sheetTone: 'white'`).
 * Contrasts six tactile material weights across open gallery negative space:
 *  - `s-gesso-pastel` (deep carbon chalk sculptural diagonal with open white tooth crevices)
 *  - `s3-woody-dry` (sculptural Rudolf directional wax rub counterpoint)
 *  - `s-pentel-hyperreal` (two unbroken G2-joined sweeping S-curves with 36-hair dry-brush breakaway)
 *  - `s-sailor-fude` (decisive sharp-cusp V-turn bent-nib angular counter-ribbon)
 *  - `s1-fineliner-308` (analytical tangential G2/G1 filaments + resonance spiral coil)
 *  - `s-bic-ballpoint` (intimate cross-hatched tonal veil nestled in the central inflection pocket)
 */
function buildAbstractBwStudyScene(
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  const seed = overrides.seed ?? 'abstract-bw-study';
  const ink = overrides.inkColor ?? '#111214';
  const continuity: Continuity = overrides.continuity ?? 'G2';
  const penOverride = overrides.penId;

  const W = 196;
  const H = 148;

  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];

  // 1. Broad sculptural black Gesso Pastel diagonal mass (upper-left to lower-center)
  //    Anchors the composition with powdery carbon tooth & crisp white crevices.
  const chalkSpine = fitHobbySpline(
    [
      { x: 26, y: 118 },
      { x: 54, y: 94 },
      { x: 76, y: 66 },
      { x: 96, y: 42 },
    ],
    1.08,
    0.92
  );
  strokes.push({
    id: 'bw-gesso-diagonal',
    spine: chalkSpine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:gesso-diag`,
    penId: penOverride ?? 's-gesso-pastel',
    inkColor: ink,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 5.2 },
      { u: 0.35, widthMm: 9.4 },
      { u: 0.72, widthMm: 7.8 },
      { u: 1.0, widthMm: 4.4 },
    ],
    penOverrides: {
      baseWidthMm: 7.8,
      minWidthMm: 4.2,
      maxWidthMm: 9.8,
      chalkOpacity: 0.88,
      dustScatterMm: 1.65,
      smudgeAmount: 0.36,
      grainContrast: 0.9,
      pressureFill: 0.56,
    },
    meta: { role: 'chalk-mass', module: 'GessoPastel' },
  });

  // 2. Sculptural black STABILO woody dry wax counterpoint sweeping beneath right inflection
  const woodySpine = fitHobbySpline(
    [
      { x: 64, y: 26 },
      { x: 102, y: 31 },
      { x: 138, y: 42 },
      { x: 168, y: 35 },
    ],
    1.05,
    0.9
  );
  strokes.push({
    id: 'bw-woody-counterpoint',
    spine: woodySpine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:woody-dry`,
    penId: penOverride ?? 's3-woody-dry',
    inkColor: ink,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: 3.2 },
      { u: 0.42, widthMm: 5.6 },
      { u: 0.78, widthMm: 4.8 },
      { u: 1.0, widthMm: 2.6 },
    ],
    penOverrides: {
      baseWidthMm: 4.8,
      minWidthMm: 2.4,
      maxWidthMm: 6.0,
      waxTiltRatio: 0.48,
      waxSmearAmount: 0.54,
      grainContrast: 0.86,
      pressureFill: 0.58,
    },
    meta: { role: 'wax-counterpoint', module: 'WoodyDry' },
  });

  // 3. Intimate Bic Cristal Ballpoint cross-hatched tonal veil nestled in the central inflection pocket
  const bicArcsA: Vec2[][] = [
    [{ x: 78, y: 74 }, { x: 96, y: 82 }, { x: 115, y: 76 }],
    [{ x: 80, y: 69 }, { x: 98, y: 77 }, { x: 117, y: 71 }],
    [{ x: 83, y: 64 }, { x: 101, y: 72 }, { x: 119, y: 66 }],
    [{ x: 86, y: 59 }, { x: 103, y: 66 }, { x: 120, y: 61 }],
    [{ x: 90, y: 54 }, { x: 106, y: 61 }, { x: 121, y: 56 }],
  ];
  const bicArcsB: Vec2[][] = [
    [{ x: 88, y: 84 }, { x: 96, y: 69 }, { x: 103, y: 54 }],
    [{ x: 95, y: 84 }, { x: 103, y: 69 }, { x: 110, y: 54 }],
    [{ x: 102, y: 83 }, { x: 109, y: 68 }, { x: 116, y: 55 }],
  ];
  const allBicArcs = [...bicArcsA, ...bicArcsB];
  for (let i = 0; i < allBicArcs.length; i++) {
    strokes.push({
      id: `bw-bic-veil-${i + 1}`,
      spine: fitHobbySpline(allBicArcs[i], 1.04, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:bic:${i}`,
      penId: penOverride ?? 's-bic-ballpoint',
      inkColor: ink,
      penUpBefore: true,
      penOverrides: {
        baseWidthMm: 0.42,
        minWidthMm: 0.32,
        maxWidthMm: 0.48,
        globIntensity: 0.58,
        skipProbability: 0.2,
      },
      meta: { role: 'tonal-hatch', module: 'BicBallpoint' },
    });
  }

  // 4. Hero Connected S-Sweep in Pentel 36-Hair Hyper-Real Brush:
  //    Two cubic-chain segments joined with exact G2 continuity at the central pivot (92, 82),
  //    surging cleanly from lower-left through high crest into an expressive right dry-brush flick.
  const heroSeg1: CubicBezier = {
    p0: { x: 20, y: 34 },
    p1: { x: 34, y: 98 },
    p2: { x: 66, y: 124 },
    p3: { x: 94, y: 84 },
  };
  const heroSeg2Raw: CubicBezier = {
    p0: { x: 94, y: 84 },
    p1: { x: 118, y: 48 },
    p2: { x: 146, y: 58 },
    p3: { x: 174, y: 108 },
  };
  const heroSeg2 = enforceChainContinuity(heroSeg1, heroSeg2Raw, continuity);
  const heroSpine: CubicBezier[] = [heroSeg1, heroSeg2];

  const heroPivotTan = normVec(evalCubicDeriv1(heroSeg1, 1));
  const heroPivotKappa = evalCubicCurvature(heroSeg1, 1);
  sockets.push(
    createSocket(heroSeg1.p0, normVec(evalCubicDeriv1(heroSeg1, 0)), 'low', continuity, evalCubicCurvature(heroSeg1, 0)),
    {
      ...createSocket(heroSeg1.p3, heroPivotTan, 'high', continuity, heroPivotKappa),
      label: `G2 pivot`,
    },
    {
      ...createSocket(heroSeg2.p3, normVec(evalCubicDeriv1(heroSeg2, 1)), 'high', continuity, evalCubicCurvature(heroSeg2, 1)),
      label: 'Flick exit',
    }
  );

  strokes.push({
    id: 'bw-pentel-hero-sweep',
    spine: heroSpine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:pentel-hero`,
    penId: penOverride ?? 's-pentel-hyperreal',
    inkColor: ink,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 2.8,
      minWidthMm: 0.28,
      maxWidthMm: 5.6,
      bristleCount: 36,
      dryBrushThreshold: 0.44,
      inkDepletion: 0.56,
      bristleLagMm: 1.1,
    },
    meta: { role: 'hero-sweep', module: 'PentelHyperreal' },
  });

  // Secondary lighter Pentel echo arc soaring in open upper-right negative space
  const echoStart: Vec2 = { x: 124, y: 126 };
  const echoSpine = fitHobbySpline(
    [
      echoStart,
      { x: 144, y: 118 },
      { x: 162, y: 122 },
      { x: 178, y: 132 },
    ],
    1.05,
    0.9
  );
  strokes.push({
    id: 'bw-pentel-upper-echo',
    spine: echoSpine,
    direction: 1,
    order: strokes.length,
    seed: `${seed}:pentel-echo`,
    penId: penOverride ?? 's-pentel-hyperreal',
    inkColor: ink,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 1.35,
      minWidthMm: 0.22,
      maxWidthMm: 2.9,
      inkDepletion: 0.68,
      dryBrushThreshold: 0.5,
    },
    meta: { role: 'upper-echo', module: 'PentelHyperreal' },
  });

  // 5. Decisive Sharp-Cusp Sailor Fude 55° Bent-Nib Counter-Ribbon (two G0 sharp cusps!)
  //    Showcases dramatic razor-thin hairline upstrokes snapping into sculptural wide downstrokes.
  const fudeLeg1: CubicBezier = {
    p0: { x: 106, y: 108 },
    p1: { x: 112, y: 86 },
    p2: { x: 126, y: 66 },
    p3: { x: 136, y: 46 },
  };
  const fudeLeg2: CubicBezier = {
    p0: { x: 136, y: 46 },
    p1: { x: 145, y: 68 },
    p2: { x: 158, y: 84 },
    p3: { x: 176, y: 69 },
  };
  const fudeLeg3: CubicBezier = {
    p0: { x: 176, y: 69 },
    p1: { x: 173, y: 49 },
    p2: { x: 162, y: 31 },
    p3: { x: 146, y: 18 },
  };
  sockets.push(
    {
      ...createSocket(fudeLeg1.p3, normVec(evalCubicDeriv1(fudeLeg1, 1)), 'low', 'G0', 0),
      label: 'Cusp V1',
    },
    {
      ...createSocket(fudeLeg2.p3, normVec(evalCubicDeriv1(fudeLeg2, 1)), 'free', 'G0', 0),
      label: 'Cusp V2',
    }
  );
  strokes.push({
    id: 'bw-sailor-fude-cusp',
    spine: [fudeLeg1, fudeLeg2, fudeLeg3],
    direction: 1,
    order: strokes.length,
    seed: `${seed}:sailor-fude`,
    penId: penOverride ?? 's-sailor-fude',
    inkColor: ink,
    penUpBefore: true,
    penOverrides: {
      baseWidthMm: 2.0,
      minWidthMm: 0.22,
      maxWidthMm: 3.9,
      fudeBendDeg: 55,
      nibAngleDeg: 38,
    },
    meta: { role: 'cusp-ribbon', module: 'SailorFude' },
  });

  // 6. Analytical Fineliner 308 Tangential Branching Filaments + Resonance Spiral Coil
  //    Sample exact tangential stations along the pure hero spine via dividePureSpine
  const heroStations = dividePureSpine(heroSpine, 5, 0.14, 0.14);
  for (let i = 0; i < heroStations.length; i++) {
    const st = heroStations[i];
    divisionDots.push({ pos: { x: st.pos.x, y: st.pos.y }, label: `t${i + 1}` });
  }

  // Tangential G1/G2 filament peeling smoothly off station 0 upward-left into open negative space
  if (heroStations.length >= 4) {
    const st0 = heroStations[0];
    const t0 = normVec(st0.tangent);
    const n0 = perpLeft(t0);
    const fil0Pts: Vec2[] = [
      st0.pos,
      addVec(st0.pos, scaleVec(t0, 14)),
      addVec(addVec(st0.pos, scaleVec(t0, 29)), scaleVec(n0, 12)),
      addVec(addVec(st0.pos, scaleVec(t0, 42)), scaleVec(n0, 26)),
    ];
    strokes.push({
      id: 'bw-308-tangent-left',
      spine: fitHobbySpline(fil0Pts, 1.06, 0.92),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:308-tan-l`,
      penId: penOverride ?? 's1-fineliner-308',
      inkColor: ink,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.32, minWidthMm: 0.24, maxWidthMm: 0.38 },
      meta: { role: 'tangent-filament', module: 'Fineliner308' },
    });

    // Tangential counter-filament peeling smoothly off station 2 sweeping low-right
    const st2 = heroStations[2];
    const t2 = normVec(st2.tangent);
    const n2 = perpLeft(t2);
    const fil2Pts: Vec2[] = [
      st2.pos,
      addVec(st2.pos, scaleVec(t2, 16)),
      addVec(addVec(st2.pos, scaleVec(t2, 34)), scaleVec(n2, -10)),
      addVec(addVec(st2.pos, scaleVec(t2, 54)), scaleVec(n2, -2)),
    ];
    strokes.push({
      id: 'bw-308-tangent-mid',
      spine: fitHobbySpline(fil2Pts, 1.06, 0.92),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:308-tan-m`,
      penId: penOverride ?? 's1-fineliner-308',
      inkColor: ink,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.3, minWidthMm: 0.22, maxWidthMm: 0.36 },
      meta: { role: 'tangent-filament', module: 'Fineliner308' },
    });

    // Delicate architectural echo parallel to upper-right Pentel curve
    const st3 = heroStations[3];
    const t3 = normVec(st3.tangent);
    const n3 = perpLeft(t3);
    const fil3Pts: Vec2[] = [
      addVec(st3.pos, scaleVec(n3, 3.6)),
      addVec(addVec(st3.pos, scaleVec(t3, 18)), scaleVec(n3, 5.2)),
      addVec(addVec(st3.pos, scaleVec(t3, 38)), scaleVec(n3, 9.5)),
    ];
    strokes.push({
      id: 'bw-308-parallel-echo',
      spine: fitHobbySpline(fil3Pts, 1.04, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:308-echo`,
      penId: penOverride ?? 's1-fineliner-308',
      inkColor: ink,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.26, minWidthMm: 0.2, maxWidthMm: 0.32 },
      meta: { role: 'parallel-hairline', module: 'Fineliner308' },
    });
  }

  // Tight fold-clamped Fineliner 308 resonance spiral in the open lower-left gallery breathing pocket
  const coilPts: Vec2[] = [];
  const coilCx = 44;
  const coilCy = 44;
  const coilSteps = 18;
  for (let k = 0; k <= coilSteps; k++) {
    const frac = k / coilSteps;
    const theta = -0.4 + frac * Math.PI * 3.55;
    const r = 13.5 * (1 - frac * 0.82);
    coilPts.push({ x: coilCx + Math.cos(theta) * r, y: coilCy + Math.sin(theta) * r });
  }
  strokes.push({
    id: 'bw-308-resonance-coil',
    spine: fitHobbySpline(coilPts, 1.02, 0.95),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:308-coil`,
    penId: penOverride ?? 's1-fineliner-308',
    inkColor: ink,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 0.34, minWidthMm: 0.26, maxWidthMm: 0.4 },
    meta: { role: 'resonance-coil', module: 'Fineliner308' },
  });

  // Minimalist structural horizon baseline hairline anchoring the open space
  strokes.push({
    id: 'bw-308-horizon-rule',
    spine: fitHobbySpline(
      [
        { x: 18, y: 19 },
        { x: 76, y: 18.4 },
        { x: 132, y: 19.6 },
        { x: 178, y: 18.8 },
      ],
      1.04,
      0.9
    ),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:308-rule`,
    penId: penOverride ?? 's1-fineliner-308',
    inkColor: ink,
    penUpBefore: true,
    penOverrides: { baseWidthMm: 0.24, minWidthMm: 0.18, maxWidthMm: 0.3 },
    meta: { role: 'horizon-rule', module: 'Fineliner308' },
  });

  return {
    id: 'abstract-bw-study',
    title: PRESET_SCENE_CATALOG['abstract-bw-study'].title,
    subtitle: PRESET_SCENE_CATALOG['abstract-bw-study'].subtitle,
    boundsMm: { x: 0, y: 0, width: W, height: H },
    strokes,
    sockets,
    divisionDots,
    metadata: {
      presetId: 'abstract-bw-study',
      sheetTone: 'white',
      monochrome: true,
      engines: [
        's-gesso-pastel',
        's3-woody-dry',
        's-bic-ballpoint',
        's-pentel-hyperreal',
        's-sailor-fude',
        's1-fineliner-308',
      ],
    },
  };
}

export function buildPresetScene(
  id: PresetSceneId,
  overrides: PresetSceneOverrides = {}
): CompositionScene {
  switch (id) {
    case 'tratto-matrix':
      return buildTrattoMatrixScene(overrides);
    case 'all-engines-showcase':
      return buildAllEnginesShowcaseScene(overrides);
    case 'tratto-macro-sheet':
      return buildTrattoMacroSheetScene(overrides);
    case 'continuity-stress':
      return buildContinuityStressScene(overrides);
    case 'calligraphy-flow':
      return buildCalligraphyFlowScene(overrides);
    case 'cursive-grows-flower':
      return buildCursiveGrowsFlowerScene(overrides);
    case 'meadow-composed':
      return buildMeadowComposedScene(overrides);
    case 'herbarium-plate':
      return buildHerbariumPlateScene(overrides);
    case 'gessi-on-slate':
      return buildGessiOnSlateScene(overrides);
    case 'abstract-bw-study':
      return buildAbstractBwStudyScene(overrides);
    default:
      return buildAbstractBwStudyScene(overrides);
  }
}
