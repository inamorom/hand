import { computeCurvatureComb } from '../core/continuity';
import {
  ENVELOPE_CHANNEL_META,
  evaluateParamEnvelope,
  evaluateSolvedSegment,
  resolveKnotContinuity,
  type EnvelopeChannelId,
  type EnvelopeContinuity,
  type KnotContinuity,
  type SolvedEnvelopeChain,
  type SolvedSegmentSpline,
} from '../core/envelopes';
import {
  polygonSignedArea,
  sampleSpineByArcLength,
} from '../core/geometry';
import type {
  CompositionScene,
  CubicBezier,
  EvaluatedStroke,
  KinematicsSample,
  PaperConfig,
  PaperKind,
  PaperSheetTone,
  PenParams,
  PenStrategyId,
  RasterStampLayer,
  SocketFrame,
  SpineSample,
  Stroke,
  StrokeRenderOverlays,
  Vec2,
  VectorContour,
} from '../core/types';
import { applyWobbleToSamples } from '../core/wobble';
import { reverseSpineSamples, synthesizeKinematics } from './dynamics';
import {
  MONOCHROME_INK,
  MONOCHROME_SECONDARY_INK,
  adjustInkForDarkMode,
  liftRasterRgbaForDarkGround,
} from './inkRules';
import { getRingCurveSegments } from './outlineCurves';
import { PAPER_SHEET_TONES, parseInkColorRgb } from './pigment';
import { getPenParams } from './presets';
import { generateArchitectNibStrategy } from './strategies/architectNib';
import { generateBambooReedStrategy } from './strategies/bambooReed';
import { generateBicBallpointStrategy } from './strategies/bicBallpoint';
import { generateBristleStrategy } from './strategies/bristle';
import {
  generateBroadNibStrategy,
  generatePointedFlexStrategy,
} from './strategies/calligraphyNib';
import { generateCharcoalVineStrategy } from './strategies/charcoalVine';
import { generateDipQuillStrategy } from './strategies/dipQuill';
import { generateEngravingBurinStrategy } from './strategies/engravingBurin';
import { generateGessoPastelStrategy } from './strategies/gessoPastel';
import { generateGraphitePencilStrategy } from './strategies/graphitePencil';
import { generateHybridGrainStrategy } from './strategies/hybridGrain';
import { generateInkHatchStrategy } from './strategies/inkHatch';
import { generateKakimoriBrassStrategy } from './strategies/kakimoriBrass';
import { generateMarkerHaloStrategy } from './strategies/markerHalo';
import { generatePentelHyperrealStrategy } from './strategies/pentelHyperreal';
import { generatePilotParallelStrategy } from './strategies/pilotParallel';
import { generateQuiltedExemplarStrategy } from './strategies/quiltedExemplar';
import { generateRibbonStrategy } from './strategies/ribbon';
import { generateRibbon3dStrategy } from './strategies/ribbon3d';
import { generateRulingPenStrategy } from './strategies/rulingPen';
import { generateSailorFudeStrategy } from './strategies/sailorFude';
import { generateSkeletalStrategy } from './strategies/skeletal';
import { generateSketchyMultipassStrategy } from './strategies/sketchyPass';
import { generateStipplePointillismStrategy } from './strategies/stipplePointillism';
import { generateSumiWickStrategy } from './strategies/sumiWick';
import { generateWoodyWaxStrategy } from './strategies/woodyWax';
import { generateWoodyWetStrategy } from './strategies/woodyWet';

export interface EvaluateStrokeOptions {
  rasterPxPerMm?: number;
  paperConfig?: Partial<PaperConfig>;
  monochromeBlack?: boolean;
  recordedPressures?: number[];
  recordedTilts?: number[];
  solvedEnvelopes?: Record<
    string,
    Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>
  >;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function isPaperSheetTone(val: unknown): val is PaperSheetTone {
  return (
    val === 'white' ||
    val === 'cotton' ||
    val === 'bristol' ||
    val === 'kraft' ||
    val === 'slate'
  );
}

function applyPaperConfigOverride(
  params: PenParams,
  paperConfig?: Partial<PaperConfig>,
): PenParams {
  if (!paperConfig) return params;
  const next: PenParams = { ...params };
  if (paperConfig.kind !== undefined) {
    next.paperKind = paperConfig.kind;
  }
  if (
    paperConfig.scaleMm !== undefined &&
    Number.isFinite(paperConfig.scaleMm) &&
    paperConfig.scaleMm > 0
  ) {
    next.paperScaleMm = paperConfig.scaleMm;
  }
  if (
    paperConfig.roughness !== undefined &&
    Number.isFinite(paperConfig.roughness)
  ) {
    const r = Math.max(0, paperConfig.roughness);
    next.grainContrast = clamp(next.grainContrast * r, 0, 3.5);
  }
  if (
    paperConfig.absorbency !== undefined &&
    Number.isFinite(paperConfig.absorbency)
  ) {
    const absNorm = clamp(paperConfig.absorbency, 0.02, 3.0);
    const absFactor = absNorm / 0.68;
    if (next.wickDistanceMm !== undefined && next.wickDistanceMm > 0) {
      next.wickDistanceMm = clamp(next.wickDistanceMm * absFactor, 0.1, 18.0);
    }
  }
  return next;
}

const PURE_SPINE_CACHE = new WeakMap<CubicBezier[], SpineSample[]>();
const RASTER_CANVAS_CACHE = new WeakMap<
  Uint8ClampedArray,
  HTMLCanvasElement | OffscreenCanvas
>();
const RASTER_DARK_CANVAS_CACHE = new WeakMap<
  Uint8ClampedArray,
  HTMLCanvasElement | OffscreenCanvas
>();
const SHEET_PAPER_PATTERN_CACHE = new Map<
  string,
  HTMLCanvasElement | OffscreenCanvas
>();

function getCachedPureSpineSamples(spine: CubicBezier[]): SpineSample[] {
  let cached = PURE_SPINE_CACHE.get(spine);
  if (!cached) {
    cached = sampleSpineByArcLength(spine, 0.45);
    PURE_SPINE_CACHE.set(spine, cached);
  }
  return cached;
}

function getOffscreenCanvasForRaster(
  layer: RasterStampLayer,
  darkLift = false,
): HTMLCanvasElement | OffscreenCanvas | null {
  const cache = darkLift ? RASTER_DARK_CANVAS_CACHE : RASTER_CANVAS_CACHE;
  const cached = cache.get(layer.rgba);
  if (cached) return cached;

  let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(layer.widthPx, layer.heightPx);
  } else if (typeof document !== 'undefined') {
    const el = document.createElement('canvas');
    el.width = layer.widthPx;
    el.height = layer.heightPx;
    canvas = el;
  }
  if (!canvas) return null;

  const offCtx = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!offCtx) return null;

  const imgData = offCtx.createImageData(layer.widthPx, layer.heightPx);
  if (!darkLift) {
    imgData.data.set(layer.rgba);
  } else {
    liftRasterRgbaForDarkGround(layer.rgba, imgData.data);
  }
  offCtx.putImageData(imgData, 0, 0);

  cache.set(layer.rgba, canvas);
  return canvas;
}

function getSheetPaperPattern(
  ctx: CanvasRenderingContext2D,
  sheetTone: PaperSheetTone,
  paperKind?: PaperKind,
): CanvasPattern | null {
  const kindKey = paperKind ?? 'cold-press';
  const cacheKey = `${sheetTone}:${kindKey}`;
  let tile = SHEET_PAPER_PATTERN_CACHE.get(cacheKey);
  if (!tile) {
    const size = 96;
    let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(size, size);
    } else if (typeof document !== 'undefined') {
      const el = document.createElement('canvas');
      el.width = size;
      el.height = size;
      canvas = el;
    }
    if (!canvas) return null;

    const pCtx = canvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!pCtx) return null;

    const toneSpec = PAPER_SHEET_TONES[sheetTone] ?? PAPER_SHEET_TONES.cotton;
    const [baseR, baseG, baseB] = toneSpec.rgb;
    const grainAmp =
      sheetTone === 'bristol'
        ? 4.0
        : sheetTone === 'kraft'
          ? 14.0
          : sheetTone === 'slate'
            ? 10.5
            : 9.0;

    const img = pCtx.createImageData(size, size);
    const data = img.data;
    let seed =
      0x51a7b3d ^
      (sheetTone.charCodeAt(0) * 0x1f123bb5) ^
      (kindKey.charCodeAt(0) * 0x9e3779b9);

    for (let py = 0; py < size; py++) {
      // Subtle periodic laid horizontal vergelle modulation when paperKind === 'laid'
      const laidBias =
        kindKey === 'laid'
          ? Math.sin((py / size) * Math.PI * 2 * 8) * (sheetTone === 'slate' ? 2.4 : 2.8)
          : 0;
      for (let px = 0; px < size; px++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const n = (seed >>> 24) / 255;
        let delta = (n - 0.5) * grainAmp + laidBias;

        if (sheetTone === 'kraft') {
          // Occasional natural darker/lighter cellulose pulp flecks on kraft paper
          const fleckRoll = ((seed >>> 16) & 0xff) / 255;
          if (fleckRoll > 0.965) delta -= 14;
          else if (fleckRoll < 0.025) delta += 9;
        } else if (kindKey === 'raw-rice') {
          // Subtle diagonal Xuan mulberry fiber glints
          const diag = Math.sin(((px * 0.65 + py * 1.15) / size) * Math.PI * 2 * 5);
          delta += diag * (sheetTone === 'slate' ? 1.8 : 2.2);
        }

        const idx = (py * size + px) * 4;
        data[idx] = clamp(Math.round(baseR + delta), 0, 255);
        data[idx + 1] = clamp(Math.round(baseG + delta * 0.96), 0, 255);
        data[idx + 2] = clamp(Math.round(baseB + delta * 1.04), 0, 255);
        data[idx + 3] = 255;
      }
    }
    pCtx.putImageData(img, 0, 0);
    SHEET_PAPER_PATTERN_CACHE.set(cacheKey, canvas);
    tile = canvas;
  }

  return ctx.createPattern(tile, 'repeat');
}

/**
 * Evaluates a single parametric stroke from its pure Bezier spine through
 * arc-length resampling, optional wobble perturbation, synthetic hand kinematics,
 * global parametric paperConfig override, and strategy-specific vector/raster generation.
 */
export function evaluateStrokeGeometry(
  stroke: Stroke,
  overrideParams?: Partial<PenParams>,
  options?: EvaluateStrokeOptions,
): EvaluatedStroke {
  const t0 = performance.now();
  const rawParams = getPenParams(stroke.penId, {
    ...(stroke.penOverrides ?? {}),
    ...(overrideParams ?? {}),
  });
  const params = applyPaperConfigOverride(rawParams, options?.paperConfig);
  const monochromeBlack = options?.monochromeBlack === true;
  let inkColor =
    overrideParams?.defaultInkColor ?? (stroke.inkColor || params.defaultInkColor);
  if (monochromeBlack) {
    inkColor = MONOCHROME_INK;
    params.defaultInkColor = MONOCHROME_INK;
    params.secondaryInkColor = MONOCHROME_SECONDARY_INK;
  }
  const rasterPxPerMm = options?.rasterPxPerMm ?? 14;

  const pureSamples = sampleSpineByArcLength(stroke.spine, params.sampleStepMm);
  const drawnSamples = stroke.wobble
    ? applyWobbleToSamples(pureSamples, stroke.wobble, stroke.seed)
    : pureSamples;
  // "Verso: indietro": the line is turned round once, here, before any pen. The path
  // (wobble included) does not move; attack, tail and ink follow the hand.
  const lineReversed = stroke.direction === -1;
  const samples = lineReversed ? reverseSpineSamples(drawnSamples) : drawnSamples;

  const recordedPressures = options?.recordedPressures ?? stroke.recordedPressures;
  const recordedTilts = options?.recordedTilts ?? stroke.recordedTilts;
  const solvedSplines =
    options?.solvedEnvelopes?.[stroke.id] ?? stroke.solvedEnvelopeSplines;
  const kinematics = synthesizeKinematics(
    samples,
    params,
    stroke.seed,
    stroke.widthProfile,
    recordedPressures || recordedTilts
      ? { pressures: recordedPressures, tilts: recordedTilts }
      : undefined,
    stroke.envelopes,
    solvedSplines,
    { lineReversed },
  );

  let contours: VectorContour[] = [];
  let rasterLayers: RasterStampLayer[] = [];
  let leftEdge: Vec2[] = [];
  let rightEdge: Vec2[] = [];
  let foldClamps: Vec2[] = [];

  switch (params.strategy) {
    case 's1-fineliner-308': {
      const res = generateRibbonStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's1-lumocolor-halo': {
      const res = generateMarkerHaloStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's2-pocket-brush': {
      const res = generateBristleStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-pentel-hyperreal': {
      const res = generatePentelHyperrealStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's3-woody-dry':
    case 's3-woody-dry-side': {
      const res = generateWoodyWaxStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      break;
    }
    case 's3-woody-wet': {
      const res = generateWoodyWetStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      break;
    }
    case 's-bic-ballpoint': {
      const res = generateBicBallpointStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-gesso-pastel':
    case 's-gesso-conte': {
      const res = generateGessoPastelStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's4-quilted-exemplar': {
      const res = generateQuiltedExemplarStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-sumi-wick': {
      const res = generateSumiWickStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      break;
    }
    case 's-sailor-fude': {
      const res = generateSailorFudeStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-kakimori-brass': {
      const res = generateKakimoriBrassStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      break;
    }
    case 's-pilot-parallel': {
      const res = generatePilotParallelStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      break;
    }
    case 's-ruling-pen': {
      const res = generateRulingPenStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's5-broad-nib': {
      const res = generateBroadNibStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's5-pointed-flex': {
      const res = generatePointedFlexStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's5-architect-nib': {
      const res = generateArchitectNibStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-dip-quill': {
      const res = generateDipQuillStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-bamboo-reed': {
      const res = generateBambooReedStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-graphite-pencil': {
      const res = generateGraphitePencilStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-charcoal-vine': {
      const res = generateCharcoalVineStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
        rasterPxPerMm,
      );
      rasterLayers = res.rasterLayers;
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's5-skeletal-brush': {
      const res = generateSkeletalStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's6-hybrid-grain': {
      const res = generateHybridGrainStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-ink-hatch': {
      const res = generateInkHatchStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-stipple-pointillism': {
      const res = generateStipplePointillismStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-engraving-burin': {
      const res = generateEngravingBurinStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-sketchy-multipass': {
      const res = generateSketchyMultipassStrategy(
        kinematics,
        params,
        inkColor,
        stroke.seed,
      );
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    case 's-calligraphic-ribbon-3d': {
      const res = generateRibbon3dStrategy(kinematics, params, inkColor, stroke.seed);
      contours = res.contours;
      leftEdge = res.leftEdge;
      rightEdge = res.rightEdge;
      foldClamps = res.foldClamps;
      break;
    }
    default: {
      const _exhaustive: never = params.strategy;
      void _exhaustive;
      break;
    }
  }

  let nodeCount = 0;
  let holeCount = 0;
  for (let i = 0; i < contours.length; i++) {
    const c = contours[i];
    for (let r = 0; r < c.rings.length; r++) {
      const ring = c.rings[r];
      nodeCount += ring.length;
      if (ring.length >= 3 && polygonSignedArea(ring) < -1e-6) {
        holeCount++;
      }
    }
  }

  const lengthMm = samples.length > 0 ? samples[samples.length - 1].s : 0;
  const computeMs = Math.max(0, performance.now() - t0);

  return {
    strokeId: stroke.id,
    penId: params.strategy,
    outputKind: params.outputKind,
    inkColor,
    spine: stroke.spine,
    samples,
    kinematics,
    contours,
    rasterLayers,
    leftEdge,
    rightEdge,
    foldClamps,
    stats: {
      lengthMm,
      nodeCount,
      contourCount: contours.length,
      holeCount,
      computeMs,
    },
  };
}

function extractSolvedEnvelopesFromMetadata(
  metadata?: Record<string, unknown>,
): Record<string, Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>> | undefined {
  if (!metadata) return undefined;
  const out: Record<
    string,
    Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>
  > = {};
  let found = false;

  const ingestChain = (candidate: unknown) => {
    if (
      typeof candidate !== 'object' ||
      candidate === null ||
      !Array.isArray((candidate as SolvedEnvelopeChain).segments)
    ) {
      return;
    }
    const chain = candidate as SolvedEnvelopeChain;
    for (const seg of chain.segments) {
      if (!seg || typeof seg.id !== 'string') continue;
      if (!out[seg.id]) out[seg.id] = {};
      out[seg.id][seg.channel] = seg;
      found = true;
    }
  };

  ingestChain(metadata.solvedEnvelopeChain);
  const chainsMap = metadata.solvedEnvelopeChains;
  if (typeof chainsMap === 'object' && chainsMap !== null) {
    for (const ch of Object.values(chainsMap as Record<string, unknown>)) {
      ingestChain(ch);
    }
  }

  return found ? out : undefined;
}

/**
 * Evaluates all strokes in a CompositionScene with optional global pen, parameter,
 * and parametric paper substrate (`paperConfig`) overrides.
 */
export function evaluateScene(
  scene: CompositionScene,
  overridePenId?: PenStrategyId,
  overrideParams?: Partial<PenParams>,
  options?: EvaluateStrokeOptions,
): EvaluatedStroke[] {
  const metaSolved = extractSolvedEnvelopesFromMetadata(scene.metadata);
  const mergedSolved =
    metaSolved || options?.solvedEnvelopes
      ? {
          ...(metaSolved ?? {}),
          ...(options?.solvedEnvelopes ?? {}),
        }
      : undefined;
  const evalOptions: EvaluateStrokeOptions | undefined = mergedSolved
    ? { ...(options ?? {}), solvedEnvelopes: mergedSolved }
    : options;

  return scene.strokes.map((stroke) => {
    const effectiveStroke = overridePenId
      ? { ...stroke, penId: overridePenId }
      : stroke;
    return evaluateStrokeGeometry(effectiveStroke, overrideParams, evalOptions);
  });
}

function drawContours(
  ctx: CanvasRenderingContext2D,
  contours: VectorContour[],
  toX: (x: number) => number,
  toY: (y: number) => number,
  dark: boolean,
): void {
  for (let cIdx = 0; cIdx < contours.length; cIdx++) {
    const contour = contours[cIdx];
    if (contour.rings.length === 0) continue;

    ctx.save();
    ctx.globalAlpha = clamp01(contour.opacity);
    ctx.globalCompositeOperation =
      !dark && contour.blendMode === 'multiply' ? 'multiply' : 'source-over';
    ctx.fillStyle = adjustInkForDarkMode(contour.fill, dark);

    ctx.beginPath();
    for (let rIdx = 0; rIdx < contour.rings.length; rIdx++) {
      const ring = contour.rings[rIdx];
      if (ring.length < 3) continue;
      // True curves through the points of the outline, the same the SVG writes
      // (lista unica 143): no straight pieces at 8× or in a large print.
      const chain = getRingCurveSegments(ring);
      if (!chain) continue;
      ctx.moveTo(toX(chain.startX), toY(chain.startY));
      for (let p = 0; p < chain.segments.length; p++) {
        const seg = chain.segments[p];
        if (
          seg.c1x !== undefined &&
          seg.c1y !== undefined &&
          seg.c2x !== undefined &&
          seg.c2y !== undefined
        ) {
          ctx.bezierCurveTo(
            toX(seg.c1x),
            toY(seg.c1y),
            toX(seg.c2x),
            toY(seg.c2y),
            toX(seg.x),
            toY(seg.y),
          );
        } else {
          ctx.lineTo(toX(seg.x), toY(seg.y));
        }
      }
      ctx.closePath();
    }
    ctx.fill('nonzero');
    ctx.restore();
  }
}

function drawRasterLayers(
  ctx: CanvasRenderingContext2D,
  layers: RasterStampLayer[],
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  isDarkGround: boolean,
): void {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const isOpaqueNormal = layer.blendMode === 'normal';
    // CRITICAL: opaque Gesso chalk/Conté & Vine Charcoal use raw pigment via 'source-over'
    // on BOTH light and dark/slate grounds — never invert or brighten via dark-mode lift!
    const useDarkLift = isDarkGround && !isOpaqueNormal;
    const offscreen = getOffscreenCanvasForRaster(layer, useDarkLift);
    if (!offscreen) continue;

    const sx = toX(layer.boundsMm.x);
    const sy = toY(layer.boundsMm.y + layer.boundsMm.height);
    const sw = layer.boundsMm.width * scale;
    const sh = layer.boundsMm.height * scale;

    ctx.save();
    ctx.globalCompositeOperation = isOpaqueNormal
      ? 'source-over'
      : isDarkGround
        ? 'screen'
        : 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(offscreen, sx, sy, sw, sh);
    ctx.restore();
  }
}

/**
 * Lays evaluated strokes on a canvas with the caller's own projection: the one painter
 * of the ink, for a page with its own view as for `renderSceneToCanvas`.
 * `scale` is px per mm; `dark` says whether the sheet under the ink is a dark one.
 */
export function paintInk(
  ctx: CanvasRenderingContext2D,
  evaluated: EvaluatedStroke[],
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  dark: boolean,
): void {
  for (const ev of evaluated) {
    drawRasterLayers(ctx, ev.rasterLayers, toX, toY, scale, dark);
    drawContours(ctx, ev.contours, toX, toY, dark);
  }
}

/** Fills a rectangle (canvas units) with the paper: its tone and its visible fibres. */
export function paintSheet(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  sheetTone: PaperSheetTone,
  paperKind?: PaperKind,
): void {
  ctx.save();
  ctx.fillStyle = (PAPER_SHEET_TONES[sheetTone] ?? PAPER_SHEET_TONES.cotton).hex;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  // Pure White (`'white'`) stays crisp `#FFFFFF` with zero beige/tinted paper pattern wash
  const pat = sheetTone === 'white' ? null : getSheetPaperPattern(ctx, sheetTone, paperKind);
  if (pat) {
    ctx.globalAlpha = sheetTone === 'slate' ? 0.72 : 0.65;
    ctx.fillStyle = pat;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
  ctx.restore();
}

function findSampleIndexAtS(
  samples: SpineSample[],
  localS: number,
): { idx: number; pos: Vec2 } {
  if (samples.length === 0) return { idx: 0, pos: { x: 0, y: 0 } };
  if (localS <= samples[0].s) return { idx: 0, pos: samples[0].pos };
  const last = samples.length - 1;
  if (localS >= samples[last].s) return { idx: last, pos: samples[last].pos };

  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= localS) lo = mid;
    else hi = mid;
  }

  const s0 = samples[lo].s;
  const s1 = samples[hi].s;
  const t = s1 > s0 + 1e-6 ? (localS - s0) / (s1 - s0) : 0;
  return {
    idx: lo,
    pos: {
      x: samples[lo].pos.x + (samples[hi].pos.x - samples[lo].pos.x) * t,
      y: samples[lo].pos.y + (samples[hi].pos.y - samples[lo].pos.y) * t,
    },
  };
}

function applyProgressiveStrokeClip(
  ctx: CanvasRenderingContext2D,
  ev: EvaluatedStroke,
  cutIdx: number,
  tipPos: Vec2,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
): void {
  const samples = ev.samples;
  if (samples.length === 0) return;

  // Estimate generous clip margin so wide bristles / halos / sumi wick / ruling spatter never slice laterally
  let maxHalfW = 1.6;
  if (ev.leftEdge.length === samples.length && ev.rightEdge.length === samples.length) {
    for (let i = 0; i <= cutIdx && i < samples.length; i++) {
      const dx = ev.leftEdge[i].x - ev.rightEdge[i].x;
      const dy = ev.leftEdge[i].y - ev.rightEdge[i].y;
      const hw = Math.hypot(dx, dy) * 0.5;
      if (hw > maxHalfW) maxHalfW = hw;
    }
  }
  const hasSumiWick =
    ev.penId === 's-sumi-wick' || ev.rasterLayers.some((l) => l.kind === 'sumi-wick');
  const hasChalkOrCharcoal =
    ev.penId === 's-gesso-pastel' ||
    ev.penId === 's-gesso-conte' ||
    ev.penId === 's-charcoal-vine' ||
    ev.rasterLayers.some(
      (l) =>
        l.kind === 'gesso-pastel' ||
        l.kind === 'gesso-conte' ||
        l.kind === 'charcoal-vine',
    );
  const hasPentelHyper =
    ev.penId === 's-pentel-hyperreal' ||
    ev.rasterLayers.some((l) => l.kind === 'pentel-hyperreal');
  const hasQuiltedOrWet =
    ev.penId === 's4-quilted-exemplar' ||
    ev.penId === 's3-woody-wet' ||
    ev.penId === 's-pilot-parallel' ||
    ev.penId === 's-kakimori-brass' ||
    ev.rasterLayers.some(
      (l) =>
        l.kind === 'quilted-exemplar' ||
        l.kind === 'woody-wet' ||
        l.kind === 'pilot-parallel' ||
        l.kind === 'kakimori-brass',
    );
  const extraBleedMm = hasSumiWick
    ? 4.0
    : ev.penId === 's-ruling-pen'
      ? 4.2
      : hasChalkOrCharcoal
        ? 3.4
        : hasPentelHyper
          ? 2.2
          : ev.penId === 's-stipple-pointillism'
            ? 2.0
            : hasQuiltedOrWet
              ? 1.8
              : 0;
  const marginMm = Math.max(2.2, maxHalfW * 1.48 + 1.2) + extraBleedMm;
  const endIdx = clamp(cutIdx, 0, samples.length - 1);

  ctx.beginPath();
  // Forward left bank + backward right bank + end circle cap around active tip
  const leftPts: Vec2[] = [];
  const rightPts: Vec2[] = [];
  for (let i = 0; i <= endIdx; i++) {
    const s = samples[i];
    leftPts.push({
      x: s.pos.x + s.normal.x * marginMm,
      y: s.pos.y + s.normal.y * marginMm,
    });
    rightPts.push({
      x: s.pos.x - s.normal.x * marginMm,
      y: s.pos.y - s.normal.y * marginMm,
    });
  }

  // Start cap
  const startTan = samples[0].tangent;
  const startCap = {
    x: samples[0].pos.x - startTan.x * marginMm,
    y: samples[0].pos.y - startTan.y * marginMm,
  };
  ctx.moveTo(toX(startCap.x), toY(startCap.y));
  for (let i = 0; i < leftPts.length; i++) {
    ctx.lineTo(toX(leftPts[i].x), toY(leftPts[i].y));
  }
  const endTan = samples[endIdx].tangent;
  const tipCap = {
    x: tipPos.x + endTan.x * marginMm * 0.4,
    y: tipPos.y + endTan.y * marginMm * 0.4,
  };
  ctx.lineTo(toX(tipCap.x), toY(tipCap.y));
  for (let i = rightPts.length - 1; i >= 0; i--) {
    ctx.lineTo(toX(rightPts[i].x), toY(rightPts[i].y));
  }
  ctx.closePath();

  // Union start/tip circular caps via subpaths (nonzero)
  const tipPxR = marginMm * 0.65 * scale;
  ctx.moveTo(toX(tipPos.x) + tipPxR, toY(tipPos.y));
  ctx.arc(toX(tipPos.x), toY(tipPos.y), tipPxR, 0, Math.PI * 2);

  ctx.clip('nonzero');
}

interface ScreenBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function boxesOverlap(a: ScreenBox, b: ScreenBox, margin = 2): boolean {
  return !(
    a.x1 + margin < b.x0 ||
    b.x1 + margin < a.x0 ||
    a.y1 + margin < b.y0 ||
    b.y1 + margin < a.y0
  );
}

function drawPillLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  fgColor: string,
  maxWidthPx?: number,
  maxHeightPx?: number,
): ScreenBox {
  ctx.save();
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  const metrics = ctx.measureText(text);
  const padX = 5;
  const w = metrics.width + padX * 2;
  const h = 18;
  let rx = x;
  let ry = y - h * 0.5;
  if (maxWidthPx !== undefined) {
    rx = clamp(rx, 4, Math.max(4, maxWidthPx - w - 4));
  }
  if (maxHeightPx !== undefined) {
    ry = clamp(ry, 4, Math.max(4, maxHeightPx - h - 4));
  }

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, w, h, 4);
  } else {
    ctx.rect(rx, ry, w, h);
  }
  ctx.fill();

  ctx.fillStyle = fgColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, rx + padX, ry + h * 0.5 + 0.5);
  ctx.restore();
  return { x0: rx, y0: ry, x1: rx + w, y1: ry + h };
}

function formatCleanSocketBadge(
  sock: { label?: string; heightClass: string; continuity: string },
): string {
  if (!sock.label) {
    return `${sock.heightClass}·${sock.continuity}`;
  }
  let lbl = sock.label.trim();
  // Condense verbose internal calligraphy socket tokens while preserving exact meaning
  lbl = lbl.replace(/\s*\((alta|bassa)\)\s*$/i, '').trim();
  lbl = lbl.replace(/\.in\b/g, '').replace(/\.out\b/g, '');
  if (/fiore\.exit\s*->\s*Gambo_S\.origin/i.test(lbl)) {
    return 'fiore → Gambo_S (G2 seam)';
  }
  if (/(join|seam|pivot|cusp|pinned|exit)/i.test(lbl)) {
    return lbl;
  }
  if (/\.alta\b/i.test(lbl)) {
    return lbl;
  }
  if (sock.heightClass === 'high') {
    return `${lbl} (.alta)`;
  }
  return lbl;
}

export interface CanvasCamera {
  zoom: number;
  panXMm: number;
  panYMm: number;
}

export interface SceneProjection {
  scale: number;
  baseScale: number;
  zoom: number;
  centerWorldX: number;
  centerWorldY: number;
  toX: (xMm: number) => number;
  toY: (yMm: number) => number;
  fromScreenPx: (px: number, py: number) => Vec2;
}

/**
 * Computes the world-mm <-> CSS-px projection for a CompositionScene with
 * optional microscope zoom & pan camera (`zoom = 1, pan = 0` matches the exact
 * centered fit-to-bounds view bit-for-bit).
 */
export function computeSceneProjection(
  scene: CompositionScene,
  widthPx: number,
  heightPx: number,
  paddingMm = 6,
  camera?: Partial<CanvasCamera>,
): SceneProjection {
  const wPx = Math.max(1, widthPx);
  const hPx = Math.max(1, heightPx);
  const pad = Number.isFinite(paddingMm) ? paddingMm : 6;
  const b = scene.boundsMm;
  const minX = b.x - pad;
  const minY = b.y - pad;
  const worldW = Math.max(4, b.width + pad * 2);
  const worldH = Math.max(4, b.height + pad * 2);

  const baseScale = Math.min(wPx / worldW, hPx / worldH);
  const rawZoom =
    camera?.zoom !== undefined && Number.isFinite(camera.zoom)
      ? camera.zoom
      : 1;
  const zoom = clamp(rawZoom, 0.25, 24);
  const panXMm =
    camera?.panXMm !== undefined && Number.isFinite(camera.panXMm)
      ? camera.panXMm
      : 0;
  const panYMm =
    camera?.panYMm !== undefined && Number.isFinite(camera.panYMm)
      ? camera.panYMm
      : 0;

  const scale = baseScale * zoom;
  const centerWorldX = minX + worldW * 0.5 + panXMm;
  const centerWorldY = minY + worldH * 0.5 + panYMm;
  const halfW = wPx * 0.5;
  const halfH = hPx * 0.5;

  const toX = (xMm: number) => halfW + (xMm - centerWorldX) * scale;
  const toY = (yMm: number) => halfH + (centerWorldY - yMm) * scale;
  const fromScreenPx = (px: number, py: number): Vec2 => ({
    x: centerWorldX + (px - halfW) / scale,
    y: centerWorldY - (py - halfH) / scale,
  });

  return {
    scale,
    baseScale,
    zoom,
    centerWorldX,
    centerWorldY,
    toX,
    toY,
    fromScreenPx,
  };
}

function drawMillimeterScaleBar(
  ctx: CanvasRenderingContext2D,
  scale: number,
  zoom: number,
  widthPx: number,
  heightPx: number,
  dark: boolean,
): void {
  const candidates = [0.5, 1, 2, 5, 10, 20];
  let chosenMm = candidates[0];
  let bestScore = Infinity;

  for (const mm of candidates) {
    const px = mm * scale;
    // Prefer candidates strictly within [55, 115] CSS px, centered around ~85 px
    const inRange = px >= 55 && px <= 115;
    const score = inRange
      ? Math.abs(px - 85)
      : 1000 + Math.min(Math.abs(px - 55), Math.abs(px - 115));
    if (score < bestScore) {
      bestScore = score;
      chosenMm = mm;
    }
  }

  const barPx = clamp(chosenMm * scale, 28, Math.max(48, widthPx * 0.36));
  const mmText = chosenMm < 1 ? chosenMm.toFixed(1) : String(chosenMm);
  const label = `${mmText} mm · ${zoom.toFixed(1)}×`;

  ctx.save();
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = ctx.measureText(label).width;
  const padX = 10;
  const pillW = Math.max(barPx, tw) + padX * 2;
  const pillH = 36;
  const rx = Math.max(8, widthPx - pillW - 12);
  const ry = Math.max(8, heightPx - pillH - 12);

  // Readable contrast pill on both light & dark grounds
  ctx.fillStyle = dark ? 'rgba(18, 21, 28, 0.88)' : 'rgba(255, 253, 248, 0.92)';
  ctx.strokeStyle = dark ? 'rgba(239, 236, 227, 0.28)' : 'rgba(23, 25, 30, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, pillW, pillH, 6);
  } else {
    ctx.rect(rx, ry, pillW, pillH);
  }
  ctx.fill();
  ctx.stroke();

  const fg = dark ? '#EFECE3' : '#17191E';
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(label, rx + pillW * 0.5, ry + 5);

  // Crisp millimeter caliper bar with vertical end ticks
  const barX0 = rx + (pillW - barPx) * 0.5;
  const barX1 = barX0 + barPx;
  const barY = ry + pillH - 9;

  ctx.strokeStyle = fg;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(barX0, barY - 3.5);
  ctx.lineTo(barX0, barY + 3.5);
  ctx.moveTo(barX0, barY);
  ctx.lineTo(barX1, barY);
  ctx.moveTo(barX1, barY - 3.5);
  ctx.lineTo(barX1, barY + 3.5);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders an evaluated CompositionScene onto a HiDPI Canvas 2D surface with
 * world-aligned mm->px projection, optional macro microscope zoom/pan camera,
 * parametric sheet tone & tactile paper ground (`white` / `cotton` / `bristol` /
 * `kraft` / `slate`), progressive animation slicing, opaque normal vs
 * multiply/screen raster blending, and legible >=12px Microscope Overlays.
 */
/** Which drafting guides `renderSceneToCanvas` draws under the ink. */
export interface SceneGuides {
  /** Hairline rectangle around `scene.boundsMm`. Default: on. */
  frame?: boolean;
  /** 10 mm reference grid, plus the 1–2 mm sub-grid at macro zoom. Default: on. */
  grid?: boolean;
  /** Millimetre scale bar in the corner at macro zoom. Default: on. */
  scaleBar?: boolean;
}

export function renderSceneToCanvas(
  ctx: CanvasRenderingContext2D,
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  view: {
    widthPx: number;
    heightPx: number;
    dpr?: number;
    dark?: boolean;
    sheetTone?: PaperSheetTone;
    paperConfig?: Partial<PaperConfig>;
    progress?: number;
    overlays?: StrokeRenderOverlays;
    paddingMm?: number;
    camera?: Partial<CanvasCamera>;
    /**
     * Drafting guides under the ink: the hairline frame of the sheet and the 10 mm
     * grid (with its fine sub-grid at macro zoom). Both are on by default on screen.
     * Exported files switch them off unless Gio asks for them (lista unica 55).
     */
    guides?: SceneGuides;
    /** `false` leaves the sheet out: ink on a transparent ground. Default `true`. */
    paper?: boolean;
  },
): void {
  const widthPx = Math.max(1, view.widthPx);
  const heightPx = Math.max(1, view.heightPx);
  const dpr = Math.max(1, view.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));
  const metaTone = isPaperSheetTone(scene.metadata?.sheetTone)
    ? scene.metadata.sheetTone
    : undefined;
  const effectiveSheetTone: PaperSheetTone =
    view.sheetTone ?? view.paperConfig?.sheetTone ?? metaTone ?? 'cotton';
  const explicitDark = view.dark === true;
  const toneSpec = PAPER_SHEET_TONES[effectiveSheetTone] ?? PAPER_SHEET_TONES.cotton;
  const dark = explicitDark || toneSpec.isDark;
  const overlays = view.overlays ?? {};
  // Reserve generous vertical/horizontal clearance when On-Line Parameter Envelope ribbon is active
  const basePad = view.paddingMm ?? 6;
  const pad = overlays.paramEnvelope ? Math.max(basePad, 14) : basePad;
  const progress = clamp01(view.progress ?? 1);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Tactile paper (`white`, `cotton`, `bristol`, `kraft`, `slate`) or explicit dark drafting ground
  if (view.paper === false) {
    ctx.clearRect(0, 0, widthPx, heightPx);
  } else if (explicitDark && !toneSpec.isDark) {
    ctx.fillStyle = '#12151C';
    ctx.fillRect(0, 0, widthPx, heightPx);
  } else {
    paintSheet(ctx, { x: 0, y: 0, width: widthPx, height: heightPx }, effectiveSheetTone, view.paperConfig?.kind);
  }

  // 2. Fit-to-bounds mm -> px projection with optional microscope camera zoom/pan
  const b = scene.boundsMm;
  const proj = computeSceneProjection(scene, widthPx, heightPx, pad, view.camera);
  const { scale, zoom, toX, toY } = proj;

  // Hairline mm drafting frame & subtle 10mm reference grid (plus 2mm subgrid at macro zoom)
  const frameX = toX(b.x);
  const frameY = toY(b.y + b.height);
  const frameW = b.width * scale;
  const frameH = b.height * scale;

  const showFrame = view.guides?.frame !== false;
  const showGrid = view.guides?.grid !== false;
  const showScaleBar = view.guides?.scaleBar !== false;

  ctx.save();
  if (showGrid && zoom >= 3.5 && scale >= 16) {
    ctx.strokeStyle = dark
      ? 'rgba(148, 163, 184, 0.045)'
      : effectiveSheetTone === 'white'
        ? 'rgba(15, 23, 42, 0.032)'
        : 'rgba(120, 113, 108, 0.045)';
    ctx.lineWidth = 1;
    const subStep = scale >= 36 ? 1 : 2;
    const visLeft = Math.max(b.x, proj.fromScreenPx(0, 0).x);
    const visRight = Math.min(b.x + b.width, proj.fromScreenPx(widthPx, 0).x);
    const visTop = Math.min(b.y + b.height, proj.fromScreenPx(0, 0).y);
    const visBot = Math.max(b.y, proj.fromScreenPx(0, heightPx).y);
    const subX0 = Math.ceil(visLeft / subStep) * subStep;
    for (let gx = subX0; gx <= visRight; gx += subStep) {
      const sx = toX(gx);
      ctx.beginPath();
      ctx.moveTo(sx, Math.max(0, frameY));
      ctx.lineTo(sx, Math.min(heightPx, frameY + frameH));
      ctx.stroke();
    }
    const subY0 = Math.ceil(visBot / subStep) * subStep;
    for (let gy = subY0; gy <= visTop; gy += subStep) {
      const sy = toY(gy);
      ctx.beginPath();
      ctx.moveTo(Math.max(0, frameX), sy);
      ctx.lineTo(Math.min(widthPx, frameX + frameW), sy);
      ctx.stroke();
    }
  }

  if (showGrid) {
    ctx.strokeStyle = dark
      ? 'rgba(148, 163, 184, 0.08)'
      : effectiveSheetTone === 'white'
        ? 'rgba(15, 23, 42, 0.055)'
        : 'rgba(120, 113, 108, 0.08)';
    ctx.lineWidth = 1;
    const startGridX = Math.ceil(b.x / 10) * 10;
    for (let gx = startGridX; gx <= b.x + b.width; gx += 10) {
      const sx = toX(gx);
      ctx.beginPath();
      ctx.moveTo(sx, frameY);
      ctx.lineTo(sx, frameY + frameH);
      ctx.stroke();
    }
    const startGridY = Math.ceil(b.y / 10) * 10;
    for (let gy = startGridY; gy <= b.y + b.height; gy += 10) {
      const sy = toY(gy);
      ctx.beginPath();
      ctx.moveTo(frameX, sy);
      ctx.lineTo(frameX + frameW, sy);
      ctx.stroke();
    }
  }

  if (showFrame) {
    ctx.strokeStyle = dark
      ? 'rgba(148, 163, 184, 0.24)'
      : effectiveSheetTone === 'white'
        ? 'rgba(15, 23, 42, 0.16)'
        : 'rgba(120, 113, 108, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(frameX, frameY, frameW, frameH);
  }
  ctx.restore();

  // 3. Metric Lines overlay (behind calligraphy/botanical strokes)
  if (overlays.metricLines && scene.metricLinesMm && scene.metricLinesMm.length > 0) {
    ctx.save();
    ctx.font = 'italic 12px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';

    for (const line of scene.metricLinesMm) {
      const sy = toY(line.y);
      let strokeCol: string;
      let dash: number[];
      switch (line.kind) {
        case 'base':
          strokeCol = dark ? 'rgba(226, 232, 240, 0.38)' : 'rgba(87, 83, 78, 0.42)';
          dash = [];
          break;
        case 'x':
        case 'low':
          strokeCol = dark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.34)';
          dash = [5, 4];
          break;
        default:
          strokeCol = dark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(120, 113, 108, 0.26)';
          dash = [3, 4];
          break;
      }

      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(frameX, sy);
      ctx.lineTo(frameX + frameW, sy);
      ctx.stroke();

      ctx.fillStyle = dark ? 'rgba(203, 213, 225, 0.78)' : 'rgba(87, 83, 78, 0.78)';
      ctx.fillText(line.label, frameX + 4, sy - 2);
    }
    ctx.restore();
  }

  // Pair scene strokes with evaluated results in deterministic paint order
  const evalById = new Map<string, EvaluatedStroke>();
  for (const ev of evaluated) {
    evalById.set(ev.strokeId, ev);
  }
  const orderedPairs = scene.strokes
    .map((stroke, idx) => ({
      stroke,
      ev: evalById.get(stroke.id) ?? evaluated[idx],
    }))
    .filter((pair): pair is { stroke: Stroke; ev: EvaluatedStroke } => Boolean(pair.ev))
    .sort((a, b) => a.stroke.order - b.stroke.order);

  // 4. Optional pureSpine overlay (drawn cleanly underneath ink if active)
  if (overlays.pureSpine) {
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(2, 132, 199, 0.75)';
    ctx.lineWidth = 1.25;
    for (const { ev } of orderedPairs) {
      const pure = getCachedPureSpineSamples(ev.spine);
      if (pure.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(toX(pure[0].pos.x), toY(pure[0].pos.y));
      for (let i = 1; i < pure.length; i++) {
        ctx.lineTo(toX(pure[i].pos.x), toY(pure[i].pos.y));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Progressive Stroke Playback & Ink Compositing
  let totalLengthMm = 0;
  for (const { ev } of orderedPairs) {
    totalLengthMm += Math.max(0.01, ev.stats.lengthMm);
  }
  const targetLenMm = progress * totalLengthMm;

  let cumLenMm = 0;
  let prevEndPos: Vec2 | null = null;
  let activeTipPos: Vec2 | null = null;

  for (const { stroke, ev } of orderedPairs) {
    const strokeLen = Math.max(0.01, ev.stats.lengthMm);
    if (progress < 1 && cumLenMm >= targetLenMm - 1e-6) {
      break;
    }

    const startPos = ev.samples[0]?.pos;
    const showAirJumps = progress < 1;
    if (
      showAirJumps &&
      prevEndPos &&
      startPos &&
      (stroke.penUpBefore || progress < 1) &&
      Math.hypot(startPos.x - prevEndPos.x, startPos.y - prevEndPos.y) > 0.4
    ) {
      // Subtle dashed air-jump trail during progressive playback
      ctx.save();
      ctx.strokeStyle = dark
        ? 'rgba(148, 163, 184, 0.42)'
        : 'rgba(100, 116, 139, 0.36)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(toX(prevEndPos.x), toY(prevEndPos.y));
      ctx.lineTo(toX(startPos.x), toY(startPos.y));
      ctx.stroke();
      ctx.restore();
    }

    if (progress >= 1 || cumLenMm + strokeLen <= targetLenMm + 1e-6) {
      paintInk(ctx, [ev], toX, toY, scale, dark);
      prevEndPos = ev.samples[ev.samples.length - 1]?.pos ?? prevEndPos;
    } else {
      const localS = targetLenMm - cumLenMm;
      const { idx, pos } = findSampleIndexAtS(ev.samples, localS);
      activeTipPos = pos;

      ctx.save();
      applyProgressiveStrokeClip(ctx, ev, idx, pos, toX, toY, scale);
      paintInk(ctx, [ev], toX, toY, scale, dark);
      ctx.restore();
      break;
    }

    cumLenMm += strokeLen;
  }

  // Active animated pen-nib cursor dot
  if (progress > 0 && progress < 1 && activeTipPos) {
    const cx = toX(activeTipPos.x);
    const cy = toY(activeTipPos.y);
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(56, 189, 248, 0.25)' : 'rgba(21, 51, 168, 0.22)';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = dark ? '#38BDF8' : '#1533A8';
    ctx.strokeStyle = dark ? '#0F172A' : '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6. Microscope Overlays (drawn crisp on top of ink)
  if (overlays.curvatureComb) {
    drawCurvatureCombOverlay(ctx, orderedPairs, toX, toY, dark);
  }

  if (overlays.normals) {
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(52, 211, 153, 0.78)' : 'rgba(5, 150, 105, 0.75)';
    ctx.lineWidth = 1;
    const tickMm = 1.6;
    for (const { ev } of orderedPairs) {
      const step = Math.max(1, Math.floor(ev.samples.length / 40));
      for (let i = 0; i < ev.samples.length; i += step) {
        const s = ev.samples[i];
        ctx.beginPath();
        ctx.moveTo(toX(s.pos.x), toY(s.pos.y));
        ctx.lineTo(
          toX(s.pos.x + s.normal.x * tickMm),
          toY(s.pos.y + s.normal.y * tickMm),
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (overlays.kinematicsHeatmap) {
    ctx.save();
    for (const { ev } of orderedPairs) {
      const step = Math.max(1, Math.floor(ev.kinematics.length / 65));
      for (let i = 0; i < ev.kinematics.length; i += step) {
        const k = ev.kinematics[i];
        const t = clamp01((k.speed - 0.3) / 1.4);
        let col: string;
        if (t < 0.5) {
          // Teal (#0D9488) -> Amber (#F59E0B)
          const f = t * 2;
          const r = Math.round(13 + (245 - 13) * f);
          const g = Math.round(148 + (158 - 148) * f);
          const b = Math.round(136 + (11 - 136) * f);
          col = `rgb(${r},${g},${b})`;
        } else {
          // Amber (#F59E0B) -> Magenta (#DB2777)
          const f = (t - 0.5) * 2;
          const r = Math.round(245 + (219 - 245) * f);
          const g = Math.round(158 + (39 - 158) * f);
          const b = Math.round(11 + (119 - 11) * f);
          col = `rgb(${r},${g},${b})`;
        }
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(toX(k.pos.x), toY(k.pos.y), 2.1 + k.pressure * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  if (overlays.foldClamps) {
    ctx.save();
    for (const { ev } of orderedPairs) {
      for (const pt of ev.foldClamps) {
        const cx = toX(pt.x);
        const cy = toY(pt.y);
        const r = 4.5;
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = dark ? '#0F172A' : '#7C2D12';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const placedLabelBoxes: ScreenBox[] = [];

  if (overlays.headBounds && scene.headBounds && scene.headBounds.length > 0) {
    ctx.save();
    ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
    for (const hb of scene.headBounds) {
      const cx = toX(hb.center.x);
      const cy = toY(hb.center.y);
      const rPx = hb.radiusMm * scale;
      const collided = Boolean(hb.collided);

      ctx.strokeStyle = collided
        ? 'rgba(225, 29, 72, 0.88)'
        : dark
          ? 'rgba(45, 212, 191, 0.7)'
          : 'rgba(13, 148, 136, 0.72)';
      ctx.fillStyle = collided
        ? 'rgba(225, 29, 72, 0.08)'
        : 'rgba(13, 148, 136, 0.05)';
      ctx.lineWidth = collided ? 2 : 1.3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (hb.label) {
        ctx.setLineDash([]);
        ctx.fillStyle = collided ? '#E11D48' : dark ? '#5EEAD4' : '#0F766E';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const ly = cy - rPx - 3;
        ctx.fillText(hb.label, cx, ly);
        const tw = ctx.measureText(hb.label).width;
        placedLabelBoxes.push({
          x0: cx - tw * 0.5 - 2,
          y0: ly - 14,
          x1: cx + tw * 0.5 + 2,
          y1: ly + 2,
        });
      }
    }
    ctx.restore();
  }

  if (overlays.sockets && scene.sockets && scene.sockets.length > 0) {
    drawSocketsOverlay(
      ctx,
      scene.sockets,
      toX,
      toY,
      dark,
      widthPx,
      heightPx,
      placedLabelBoxes,
    );
  }

  if (overlays.divisionDots && scene.divisionDots && scene.divisionDots.length > 0) {
    ctx.save();
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (const dot of scene.divisionDots) {
      const cx = toX(dot.pos.x);
      const cy = toY(dot.pos.y);

      ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
      ctx.strokeStyle = dark ? '#38BDF8' : '#0284C7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (dot.label) {
        const tw = ctx.measureText(dot.label).width;
        const candidates: Array<{ x: number; y: number }> = [
          { x: cx + 7, y: cy },
          { x: cx - tw - 7, y: cy },
          { x: cx + 6, y: cy - 11 },
          { x: cx + 6, y: cy + 11 },
        ];
        for (const cand of candidates) {
          const lx = clamp(cand.x, 4, Math.max(4, widthPx - tw - 4));
          const ly = clamp(cand.y, 10, Math.max(10, heightPx - 10));
          const box: ScreenBox = { x0: lx - 1, y0: ly - 7, x1: lx + tw + 1, y1: ly + 7 };
          const collides = placedLabelBoxes.some((b) => boxesOverlap(box, b, 2));
          if (!collides) {
            // Subtle readable halo behind mono dot label on light grounds
            ctx.fillStyle = dark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.82)';
            ctx.fillRect(lx - 2, ly - 7, tw + 4, 14);
            ctx.fillStyle = dark ? '#BAE6FD' : '#0369A1';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            ctx.fillText(dot.label, lx, ly);
            placedLabelBoxes.push(box);
            break;
          }
        }
      }
    }
    ctx.restore();
  }

  if (overlays.paramEnvelope) {
    drawParamEnvelopeOverlay(
      ctx,
      scene,
      orderedPairs,
      overlays.paramEnvelope,
      toX,
      toY,
      dark,
      widthPx,
      heightPx,
    );
  }

  // 7. Physical Millimeter Scale Bar when zoomed into Microscope view (> 1.05x)
  if (showScaleBar && zoom > 1.05) {
    drawMillimeterScaleBar(ctx, scale, zoom, widthPx, heightPx, dark);
  }

  ctx.restore();
}

function drawCurvatureCombOverlay(
  ctx: CanvasRenderingContext2D,
  orderedPairs: Array<{ stroke: Stroke; ev: EvaluatedStroke }>,
  toX: (x: number) => number,
  toY: (y: number) => number,
  dark: boolean,
): void {
  ctx.save();
  ctx.setLineDash([]);
  const combColor = dark ? 'rgba(251, 191, 36, 0.85)' : 'rgba(217, 119, 6, 0.82)';
  const envColor = dark ? 'rgba(251, 191, 36, 0.5)' : 'rgba(217, 119, 6, 0.48)';

  for (const { ev } of orderedPairs) {
    // Evaluate analytical Bezier curvature comb strictly per stroke on pure spine
    const pureSamples = getCachedPureSpineSamples(ev.spine);
    const comb = computeCurvatureComb(
      pureSamples.length >= 2 ? pureSamples : ev.samples,
      6.5,
    );
    if (comb.length < 2) continue;

    ctx.strokeStyle = combColor;
    ctx.lineWidth = 1;
    const tipPts: Vec2[] = [];
    const basePts: Vec2[] = [];

    const step = Math.max(1, Math.floor(comb.length / 90));
    for (let i = 0; i < comb.length; i++) {
      const needle = comb[i];
      const dx = needle.tip.x - needle.base.x;
      const dy = needle.tip.y - needle.base.y;
      const rawLenMm = Math.hypot(dx, dy);
      // Smooth hyperbolic saturation gently compresses extreme high-curvature spikes
      const lenMm = 14 * Math.tanh(rawLenMm / 14);
      const clampedTip: Vec2 =
        rawLenMm > 1e-6
          ? {
              x: needle.base.x + (dx / rawLenMm) * lenMm,
              y: needle.base.y + (dy / rawLenMm) * lenMm,
            }
          : needle.base;

      basePts.push(needle.base);
      tipPts.push(clampedTip);
      if (i % step === 0 || i === comb.length - 1) {
        ctx.beginPath();
        ctx.moveTo(toX(needle.base.x), toY(needle.base.y));
        ctx.lineTo(toX(clampedTip.x), toY(clampedTip.y));
        ctx.stroke();
      }
    }

    // Draw outer comb envelope strictly within contiguous pieces of this stroke
    // (never bridge across disconnected gaps or sharp cusp normal flips)
    ctx.strokeStyle = envColor;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(toX(tipPts[0].x), toY(tipPts[0].y));
    for (let i = 1; i < tipPts.length; i++) {
      const baseJump = Math.hypot(
        basePts[i].x - basePts[i - 1].x,
        basePts[i].y - basePts[i - 1].y,
      );
      const tipJump = Math.hypot(
        tipPts[i].x - tipPts[i - 1].x,
        tipPts[i].y - tipPts[i - 1].y,
      );
      if (baseJump > 2.2 || tipJump > 8.5) {
        ctx.moveTo(toX(tipPts[i].x), toY(tipPts[i].y));
      } else {
        ctx.lineTo(toX(tipPts[i].x), toY(tipPts[i].y));
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawSocketsOverlay(
  ctx: CanvasRenderingContext2D,
  sockets: Array<SocketFrame & { label?: string }>,
  toX: (x: number) => number,
  toY: (y: number) => number,
  dark: boolean,
  widthPx: number,
  heightPx: number,
  placedLabelBoxes: ScreenBox[],
): void {
  ctx.save();
  ctx.setLineDash([]);
  const isDenseSockets = sockets.length > 10;

  // Pass 1: ALWAYS draw clean socket anchor dots + direction arrows for every socket
  for (const sock of sockets) {
    const cx = toX(sock.pos.x);
    const cy = toY(sock.pos.y);
    const arrowLenPx = isDenseSockets ? 11 : 17;
    // Note y-flip on tangent.y for screen space
    const tx = sock.tangent.x;
    const ty = -sock.tangent.y;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;

    const palette =
      sock.heightClass === 'high'
        ? { fg: '#FFF1F2', bg: '#E11D48', stroke: '#FB7185' }
        : sock.heightClass === 'low'
          ? { fg: '#ECFDF5', bg: '#059669', stroke: '#34D399' }
          : sock.heightClass === 'desc'
            ? { fg: '#F5F3FF', bg: '#7C3AED', stroke: '#A78BFA' }
            : { fg: '#F8FAFC', bg: '#475569', stroke: '#94A3B8' };

    const ax = cx + ux * arrowLenPx;
    const ay = cy + uy * arrowLenPx;

    ctx.strokeStyle = palette.stroke;
    ctx.fillStyle = palette.bg;
    ctx.lineWidth = isDenseSockets ? 1.4 : 1.75;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    // Arrowhead
    const px = -uy;
    const py = ux;
    const ah = isDenseSockets ? 4.5 : 6;
    const aw = isDenseSockets ? 2.6 : 3.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - ux * ah + px * aw, ay - uy * ah + py * aw);
    ctx.lineTo(ax - ux * ah - px * aw, ay - uy * ah - py * aw);
    ctx.closePath();
    ctx.fill();

    // Socket anchor dot
    ctx.strokeStyle = dark ? '#0F172A' : '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, isDenseSockets ? 3.1 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Pass 2: collision-free pill labels prioritized by semantic importance:
  // seam boundaries (0) -> .alta high-entry joins (1) -> routine .bassa sockets (2) -> punctuation (3)
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  const prioritized = sockets
    .map((sock, index) => {
      const lbl = sock.label ?? '';
      const isSeam = /(seam|join|pivot|cusp|pinned|exit|Gambo|Fiore)/i.test(lbl);
      const isHigh = sock.heightClass === 'high' || /\.alta\b/i.test(lbl);
      const isPunct = /periodcentered|space/i.test(lbl);
      const priority = isSeam ? 0 : isHigh ? 1 : isPunct ? 3 : 2;
      return { sock, index, priority, isSeam, isHigh, isPunct };
    })
    .sort((a, b) => a.priority - b.priority || a.index - b.index);

  const labeledAnchors: Array<{ x: number; y: number }> = [];

  for (const item of prioritized) {
    const { sock, isSeam, isHigh, isPunct } = item;
    // In dense cursive / multi-glyph scenes, keep strokes clean: prioritize seams & .alta high-entry joins
    if (isDenseSockets && !isSeam && !isHigh) continue;
    if (isDenseSockets && isPunct) continue;

    const cx = toX(sock.pos.x);
    const cy = toY(sock.pos.y);

    // Skip pills outside the visible viewport
    if (cx < -20 || cx > widthPx + 20 || cy < -20 || cy > heightPx + 20) continue;

    // Avoid redundant duplicate labels anchored at the exact same join point
    if (
      !isSeam &&
      labeledAnchors.some((pt) => Math.hypot(pt.x - cx, pt.y - cy) < 14)
    ) {
      continue;
    }

    const palette =
      sock.heightClass === 'high'
        ? { fg: '#FFF1F2', bg: '#E11D48' }
        : sock.heightClass === 'low'
          ? { fg: '#ECFDF5', bg: '#059669' }
          : sock.heightClass === 'desc'
            ? { fg: '#F5F3FF', bg: '#7C3AED' }
            : { fg: '#F8FAFC', bg: '#475569' };

    const badge = formatCleanSocketBadge(sock);
    const pillW = ctx.measureText(badge).width + 10;
    const pillH = 18;

    const yUp = isHigh ? cy - 22 : cy - 18;
    const yDown = cy + 18;
    const candidates: Array<{ x: number; y: number }> = [
      { x: cx + 8, y: yUp },
      { x: cx - pillW - 8, y: yUp },
      { x: cx + 8, y: yDown },
      { x: cx - pillW - 8, y: yDown },
      { x: cx - pillW * 0.5, y: yUp - 14 },
      { x: cx - pillW * 0.5, y: yDown + 14 },
    ];

    for (const cand of candidates) {
      const rx = clamp(cand.x, 4, Math.max(4, widthPx - pillW - 4));
      const ry = clamp(cand.y - pillH * 0.5, 4, Math.max(4, heightPx - pillH - 4));
      const box: ScreenBox = { x0: rx, y0: ry, x1: rx + pillW, y1: ry + pillH };
      const collides = placedLabelBoxes.some((b) => boxesOverlap(box, b, 5));
      if (!collides) {
        const placed = drawPillLabel(
          ctx,
          rx,
          ry + pillH * 0.5,
          badge,
          palette.bg,
          palette.fg,
          widthPx,
          heightPx,
        );
        placedLabelBoxes.push(placed);
        labeledAnchors.push({ x: cx, y: cy });
        break;
      }
    }
  }
  ctx.restore();
}

const DARK_ENVELOPE_COLORS: Record<EnvelopeChannelId, string> = {
  width: '#60A5FA',
  pressure: '#2DD4BF',
  tilt: '#FBBF24',
  azimuth: '#C084FC',
  speed: '#38BDF8',
  wetness: '#34D399',
};

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseInkColorRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha).toFixed(3)})`;
}

function wrapDegreesSigned(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

function sampleKinematicsAtU(
  kinematics: KinematicsSample[],
  uRaw: number,
): { pos: Vec2; normal: Vec2; curvature: number } {
  const n = kinematics.length;
  if (n === 0) {
    return { pos: { x: 0, y: 0 }, normal: { x: 0, y: 1 }, curvature: 0 };
  }
  const u = clamp01(uRaw);
  if (u <= kinematics[0].u || n === 1) {
    return {
      pos: kinematics[0].pos,
      normal: kinematics[0].normal,
      curvature: kinematics[0].curvature,
    };
  }
  const last = kinematics[n - 1];
  if (u >= last.u) {
    return { pos: last.pos, normal: last.normal, curvature: last.curvature };
  }
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (kinematics[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = kinematics[lo];
  const b = kinematics[hi];
  const span = Math.max(1e-6, b.u - a.u);
  const t = clamp01((u - a.u) / span);
  let nx = a.normal.x + (b.normal.x - a.normal.x) * t;
  let ny = a.normal.y + (b.normal.y - a.normal.y) * t;
  const nLen = Math.hypot(nx, ny) || 1;
  nx /= nLen;
  ny /= nLen;
  return {
    pos: {
      x: a.pos.x + (b.pos.x - a.pos.x) * t,
      y: a.pos.y + (b.pos.y - a.pos.y) * t,
    },
    normal: { x: nx, y: ny },
    curvature: a.curvature + (b.curvature - a.curvature) * t,
  };
}

function extractSolvedChainForChannel(
  metadata: Record<string, unknown> | undefined,
  channel: EnvelopeChannelId,
): SolvedEnvelopeChain | undefined {
  if (!metadata) return undefined;
  const chainsMap = metadata.solvedEnvelopeChains as
    | Partial<Record<EnvelopeChannelId, SolvedEnvelopeChain>>
    | undefined;
  if (chainsMap && chainsMap[channel] && Array.isArray(chainsMap[channel]?.segments)) {
    return chainsMap[channel];
  }
  const singleChain = metadata.solvedEnvelopeChain as SolvedEnvelopeChain | undefined;
  if (
    singleChain &&
    singleChain.channel === channel &&
    Array.isArray(singleChain.segments)
  ) {
    return singleChain;
  }
  return undefined;
}

function continuityBadgeColors(cont: EnvelopeContinuity): { bg: string; fg: string } {
  switch (cont) {
    case 'C2':
      return { bg: '#0F766E', fg: '#F0FDFA' };
    case 'C1':
      return { bg: '#1D4ED8', fg: '#EFF6FF' };
    case 'C0':
      return { bg: '#B45309', fg: '#FFFBEB' };
    case 'none':
    default:
      return { bg: '#475569', fg: '#F8FAFC' };
  }
}

function drawParamEnvelopeOverlay(
  ctx: CanvasRenderingContext2D,
  scene: CompositionScene,
  orderedPairs: Array<{ stroke: Stroke; ev: EvaluatedStroke }>,
  cfg: { channel: EnvelopeChannelId; showJunctions?: boolean },
  toX: (x: number) => number,
  toY: (y: number) => number,
  dark: boolean,
  widthPx: number,
  heightPx: number,
): void {
  const channel = cfg.channel;
  const meta = ENVELOPE_CHANNEL_META[channel];
  const color = dark ? DARK_ENVELOPE_COLORS[channel] : meta.color;
  const valSpan = Math.max(1e-6, meta.max - meta.min);
  const maxHeightMm = channel === 'width' ? 9.5 : 10.0;
  const baseClearanceMm = 0.85;

  const solvedChain = extractSolvedChainForChannel(scene.metadata, channel);
  const chainSegById = new Map<string, SolvedSegmentSpline>();
  if (solvedChain) {
    for (const seg of solvedChain.segments) {
      chainSegById.set(seg.id, seg);
    }
  }

  const evalSampleValue = (
    stroke: Stroke,
    ev: EvaluatedStroke,
    k: KinematicsSample,
    solvedSeg: SolvedSegmentSpline | undefined,
  ): number => {
    // Graphs are read where they were placed on the line, whichever way the hand goes.
    const uLine = stroke.direction === -1 ? 1 - k.u : k.u;
    if (solvedSeg) {
      return evaluateSolvedSegment(solvedSeg, uLine, k.curvature).value;
    }
    const env = stroke.envelopes?.channels?.[channel];
    if (env) {
      return evaluateParamEnvelope(
        env,
        uLine,
        Math.max(1e-4, ev.stats.lengthMm),
        k.curvature,
      ).value;
    }
    switch (channel) {
      case 'width':
        return k.widthScale ?? 1.0;
      case 'pressure':
        return k.pressure;
      case 'tilt':
        return (k.tilt * 180) / Math.PI;
      case 'azimuth':
        return wrapDegreesSigned((k.azimuth * 180) / Math.PI);
      case 'speed':
        return k.speed;
      case 'wetness':
        return k.wetness ?? meta.defaultVal;
    }
  };

  ctx.save();

  for (let pIdx = 0; pIdx < orderedPairs.length; pIdx++) {
    const { stroke, ev } = orderedPairs[pIdx];
    const kin = ev.kinematics;
    if (kin.length < 2) continue;

    const solvedSeg =
      stroke.solvedEnvelopeSplines?.[channel] ?? chainSegById.get(stroke.id);
    const env = stroke.envelopes?.channels?.[channel];

    const spinePts: Vec2[] = new Array(kin.length);
    const topPts: Vec2[] = new Array(kin.length);
    const mirrorPts: Vec2[] | null =
      channel === 'width' ? new Array(kin.length) : null;

    for (let i = 0; i < kin.length; i++) {
      const k = kin[i];
      const val = evalSampleValue(stroke, ev, k, solvedSeg);
      const norm = clamp01((val - meta.min) / valSpan);
      const offsetMm = baseClearanceMm + norm * maxHeightMm;
      spinePts[i] = k.pos;
      topPts[i] = {
        x: k.pos.x + k.normal.x * offsetMm,
        y: k.pos.y + k.normal.y * offsetMm,
      };
      if (mirrorPts) {
        mirrorPts[i] = {
          x: k.pos.x - k.normal.x * offsetMm * 0.55,
          y: k.pos.y - k.normal.y * offsetMm * 0.55,
        };
      }
    }

    // 1. Translucent channel-colored envelope band
    ctx.fillStyle = hexToRgba(color, dark ? 0.22 : 0.16);
    ctx.beginPath();
    ctx.moveTo(toX(spinePts[0].x), toY(spinePts[0].y));
    for (let i = 1; i < spinePts.length; i++) {
      ctx.lineTo(toX(spinePts[i].x), toY(spinePts[i].y));
    }
    for (let i = topPts.length - 1; i >= 0; i--) {
      ctx.lineTo(toX(topPts[i].x), toY(topPts[i].y));
    }
    ctx.closePath();
    ctx.fill();

    // Optional delicate lower symmetric guide for Width Scale
    if (mirrorPts) {
      ctx.save();
      ctx.strokeStyle = hexToRgba(color, dark ? 0.36 : 0.3);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(toX(mirrorPts[0].x), toY(mirrorPts[0].y));
      for (let i = 1; i < mirrorPts.length; i++) {
        ctx.lineTo(toX(mirrorPts[i].x), toY(mirrorPts[i].y));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2. Delicate perpendicular hairline ticks every ~6 mm along arc length
    ctx.save();
    ctx.strokeStyle = hexToRgba(color, dark ? 0.52 : 0.44);
    ctx.lineWidth = 1;
    let lastTickS = -999;
    for (let i = 0; i < kin.length; i++) {
      const s = kin[i].s;
      if (i === 0 || i === kin.length - 1 || s - lastTickS >= 6.0) {
        lastTickS = s;
        ctx.beginPath();
        ctx.moveTo(toX(spinePts[i].x), toY(spinePts[i].y));
        ctx.lineTo(toX(topPts[i].x), toY(topPts[i].y));
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Dashed reference baseline along the spine
    ctx.save();
    ctx.strokeStyle = hexToRgba(color, dark ? 0.55 : 0.48);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(spinePts[0].x), toY(spinePts[0].y));
    for (let i = 1; i < spinePts.length; i++) {
      ctx.lineTo(toX(spinePts[i].x), toY(spinePts[i].y));
    }
    ctx.stroke();
    ctx.restore();

    // 4. Sharp boundary curve along the envelope top
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(toX(topPts[0].x), toY(topPts[0].y));
    for (let i = 1; i < topPts.length; i++) {
      ctx.lineTo(toX(topPts[i].x), toY(topPts[i].y));
    }
    ctx.stroke();
    ctx.restore();

    // 5. Plotted knot markers matching per-knot continuity (■ step / ◆ C0 / ● C1 / ◎ C2)
    const knotEntries: Array<{ u: number; cont: KnotContinuity }> =
      solvedSeg && solvedSeg.knots.length > 0
        ? solvedSeg.knots.map((kn) => ({
            u: kn.u,
            cont: kn.continuity ?? 'C1',
          }))
        : env && env.knots.length > 0
          ? env.knots.map((kn) => ({
              u: kn.u,
              cont: resolveKnotContinuity(kn),
            }))
          : [
              { u: 0, cont: 'C1' },
              { u: 0.5, cont: 'C1' },
              { u: 1, cont: 'C1' },
            ];

    ctx.save();
    for (let ki = 0; ki < knotEntries.length; ki++) {
      const u = clamp01(knotEntries[ki].u);
      const cont = knotEntries[ki].cont;
      const st = sampleKinematicsAtU(kin, u);
      const val = solvedSeg
        ? evaluateSolvedSegment(solvedSeg, u, st.curvature).value
        : env
          ? evaluateParamEnvelope(
              env,
              u,
              Math.max(1e-4, ev.stats.lengthMm),
              st.curvature,
            ).value
          : meta.defaultVal;
      const norm = clamp01((val - meta.min) / valSpan);
      const offsetMm = baseClearanceMm + norm * maxHeightMm;
      const kx = toX(st.pos.x + st.normal.x * offsetMm);
      const ky = toY(st.pos.y + st.normal.y * offsetMm);

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      if (cont === 'step') {
        const s = 4.2;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.rect(kx - s, ky - s, s * 2, s * 2);
        ctx.fill();
        ctx.strokeStyle = dark ? '#0F172A' : '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (cont === 'C0') {
        const d = 5.2;
        ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(kx, ky - d);
        ctx.lineTo(kx + d, ky);
        ctx.lineTo(kx, ky + d);
        ctx.lineTo(kx - d, ky);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (cont === 'C2') {
        ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(kx, ky, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(kx, ky, 2.7, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(kx, ky, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(kx, ky, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 6. Multi-segment chain junction markers & `J1 · C1` / `J2 · C2` pills
  if (cfg.showJunctions && orderedPairs.length > 1) {
    for (let j = 1; j < orderedPairs.length; j++) {
      const currPair = orderedPairs[j];
      const prevPair = orderedPairs[j - 1];
      const kStart = currPair.ev.kinematics[0];
      if (!kStart) continue;

      const cont: EnvelopeContinuity =
        solvedChain?.junctions[j - 1]?.requestedContinuity ??
        currPair.stroke.envelopes?.entryContinuity?.[channel] ??
        'none';
      const badgeColors = continuityBadgeColors(cont);
      const cText = cont === 'none' ? 'Free' : cont;
      const pillText = `J${j} · ${cText}`;

      const solvedPrev =
        prevPair.stroke.solvedEnvelopeSplines?.[channel] ??
        chainSegById.get(prevPair.stroke.id);
      const solvedCurr =
        currPair.stroke.solvedEnvelopeSplines?.[channel] ??
        chainSegById.get(currPair.stroke.id);
      const prevLastK = prevPair.ev.kinematics[prevPair.ev.kinematics.length - 1];
      const valBefore = prevLastK
        ? evalSampleValue(prevPair.stroke, prevPair.ev, prevLastK, solvedPrev)
        : meta.defaultVal;
      const valAfter = evalSampleValue(
        currPair.stroke,
        currPair.ev,
        kStart,
        solvedCurr,
      );
      const maxNorm = Math.max(
        clamp01((valBefore - meta.min) / valSpan),
        clamp01((valAfter - meta.min) / valSpan),
      );
      const topOffMm = baseClearanceMm + maxNorm * maxHeightMm + 2.2;
      const botOffMm = -3.2;

      const xTop = toX(kStart.pos.x + kStart.normal.x * topOffMm);
      const yTop = toY(kStart.pos.y + kStart.normal.y * topOffMm);
      const xBot = toX(kStart.pos.x + kStart.normal.x * botOffMm);
      const yBot = toY(kStart.pos.y + kStart.normal.y * botOffMm);
      const xAnchor = toX(kStart.pos.x);
      const yAnchor = toY(kStart.pos.y);

      ctx.save();
      ctx.strokeStyle = badgeColors.bg;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xBot, yBot);
      ctx.lineTo(xTop, yTop);
      ctx.stroke();
      ctx.setLineDash([]);

      // Spine junction anchor ring
      ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
      ctx.strokeStyle = badgeColors.bg;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(xAnchor, yAnchor, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawPillLabel(ctx, xTop + 6, yTop - 4, pillText, badgeColors.bg, badgeColors.fg, widthPx, heightPx);
    }
  }

  ctx.restore();
}
