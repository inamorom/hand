/**
 * Canonical coordinate & unit contract across `inamorom/hand`:
 * - Spatial units: millimeters (`mm`).
 * - Math coordinate space: right-handed (`+x` right, `+y` UP).
 * - Left unit normal: `(-tangent.y, tangent.x)` in y-up space.
 * - Vector contour winding in math space: outer rings CCW (positive signed area),
 *   interior holes CW (negative signed area), directly matching CFF `.otf` expectations.
 * - Viewport renderers (Canvas / SVG) handle the single `y`-flip to screen coordinates.
 */

import type {
  ChannelBoundaryState,
  EnvelopeChannelId,
  ParamEnvelope,
  SolvedSegmentSpline,
  StrokeEnvelopeSet,
} from './envelopes';

export type {
  ChannelBoundaryState,
  EnvelopeChannelId,
  ParamEnvelope,
  SolvedSegmentSpline,
  StrokeEnvelopeSet,
};

export interface Vec2 {
  x: number;
  y: number;
}

export interface CubicBezier {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
}

export type Continuity = 'G0' | 'G1' | 'C1' | 'G2';

export type HeightClass = 'low' | 'high' | 'desc' | 'free';

export interface SocketFrame {
  pos: Vec2;
  tangent: Vec2;
  curvature: number;
  heightClass: HeightClass;
  continuity: Continuity;
  /** Optional parameter channel boundary states carried across socket junctions */
  channelState?: Partial<Record<EnvelopeChannelId, ChannelBoundaryState>>;
}

export interface SpineSample {
  /** Arc length from start of stroke, in mm */
  s: number;
  /** Normalized arc-length progress in [0, 1] */
  u: number;
  pos: Vec2;
  tangent: Vec2;
  /** Left-hand unit normal `(-tangent.y, tangent.x)` in y-up space */
  normal: Vec2;
  /** Signed curvature kappa(s) in 1/mm (positive turns left/CCW) */
  curvature: number;
}

export interface KinematicsSample extends SpineSample {
  /** Normalized gesture speed (~0.15 slow .. ~2.0 fast sweep, 1.0 nominal) */
  speed: number;
  /** Synthetic pressure in [0, 1] */
  pressure: number;
  /** Pen elevation angle in radians from paper plane (0 flat .. PI/2 vertical) */
  tilt: number;
  /** Pen azimuth angle in radians */
  azimuth: number;
  /** Attack dwell factor in [0, 1] (high near t=0 if pen rests) */
  dwellStart: number;
  /** Exit dwell factor in [0, 1] (high near t=1 if pen pauses rather than flicks) */
  dwellEnd: number;
  /** Optional per-sample wetness / ink-flow intensity in [0, 1] */
  wetness?: number;
  /** Optional multiplicative width scale factor around 1.0 driven by parameter envelopes */
  widthScale?: number;
}

export interface WobbleConfig {
  normalAmpMm: number;
  normalFreq: number;
  curvatureAmp: number;
  curvatureFreq: number;
  jagAmpMm: number;
  jagDensity: number;
  endpointWindowPower: number;
}

export type PenStrategyId =
  | 's1-fineliner-308'
  | 's1-lumocolor-halo'
  | 's2-pocket-brush'
  | 's-pentel-hyperreal'
  | 's3-woody-dry'
  | 's3-woody-dry-side'
  | 's3-woody-wet'
  | 's-bic-ballpoint'
  | 's-gesso-pastel'
  | 's-gesso-conte'
  | 's4-quilted-exemplar'
  | 's-sumi-wick'
  | 's-sailor-fude'
  | 's-kakimori-brass'
  | 's-pilot-parallel'
  | 's-ruling-pen'
  | 's5-broad-nib'
  | 's5-pointed-flex'
  | 's5-architect-nib'
  | 's-dip-quill'
  | 's-bamboo-reed'
  | 's-graphite-pencil'
  | 's-charcoal-vine'
  | 's5-skeletal-brush'
  | 's6-hybrid-grain'
  | 's-ink-hatch'
  | 's-stipple-pointillism'
  | 's-engraving-burin'
  | 's-sketchy-multipass'
  | 's-calligraphic-ribbon-3d';

export type PaperKind = 'cold-press' | 'laid' | 'sketch' | 'smooth' | 'raw-rice';

export type PaperSheetTone = 'white' | 'cotton' | 'bristol' | 'kraft' | 'slate';

export type FeatureProvenanceId =
  | 'user-explicit'
  | 'user-inherited'
  | 'agent-sota-expansion'
  | 'agent-math-infra'
  | 'agent-experimental'
  | 'parametric-hypothesis'
  | 'needs-your-decision';

export interface PaperConfig {
  kind: PaperKind;
  scaleMm: number;
  roughness: number;
  absorbency: number;
  sheetTone: PaperSheetTone;
}

export type ProvenanceTag = 'measured' | 'manufacturer' | 'hypothesis';

export type CapStyle = 'round' | 'flat' | 'taper-flick' | 'dwell-pool';

export type SkeletalTemplateId = 'taper-brush' | 'dry-charcoal' | 'botanical-reed';

export type ProposalFamilyId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface EngineProposal {
  id: ProposalFamilyId;
  name: string;
  tagline: string;
  recommended?: boolean;
  provenance: 'yours' | 'proposed' | 'opinion';
  paradigm: string;
  summary: string;
  representativePens: PenStrategyId[];
  strengths: string[];
  tradeoffs: string[];
  compatibility: {
    svgVector: 'native' | 'hybrid' | 'raster-embed';
    penPlotter: 'direct' | 'partial' | 'no';
    rhinoGrasshopper: 'native-curves' | 'mesh-hatch' | 'json-bridge';
    openTypeFont: 'standard-otf' | 'high-node-or-color' | 'no';
    tactileRealism: 'clean-graphic' | 'high-procedural' | 'scan-exact';
  };
  whenToChoose: string;
}

export interface PenParams {
  strategy: PenStrategyId;
  label: string;
  shortLabel: string;
  category:
    | 'fineliner'
    | 'marker'
    | 'brush'
    | 'wax'
    | 'wash'
    | 'nib'
    | 'chalk'
    | 'dry'
    | 'ballpoint'
    | 'experimental';
  outputKind: 'vector' | 'raster' | 'hybrid';
  proposalFamily?: ProposalFamilyId;
  description: string;
  defaultInkColor: string;
  sampleStepMm: number;
  baseWidthMm: number;
  minWidthMm: number;
  maxWidthMm: number;
  pressureSensitivity: number;
  speedThinning: number;
  edgeRoughnessMm: number;
  roughnessCorrMm: number;
  capStyle: CapStyle;
  dwellPoolFactor: number;
  /**
   * How much the hand lifts at a sharp reversal of the line (0 = stays down and the tip swells,
   * 1 = the first gesture closes to a point and the second starts from a point). Missing = 0.
   */
  cuspLift?: number;
  /** Length in mm, on each side of the reversal, over which the hand lifts and comes back down. Missing = 3. */
  cuspLiftSpanMm?: number;
  // S1-halo
  haloWidthMul: number;
  haloAlpha: number;
  blendMode: 'normal' | 'multiply';
  // S2-bristle & hyperreal
  bristleCount: number;
  dryBrushThreshold: number;
  inkDepletion: number;
  bristleSpreadFactor: number;
  bristleLagMm?: number;
  // S3-woody, S4-quilt, Sumi & S6-hybrid
  paperKind: PaperKind;
  paperScaleMm: number;
  /** 0 = the grain tile repeats every few cm, 1 = every patch of the sheet is different. Missing = 1. */
  paperGrainVariety?: number;
  grainContrast: number;
  pressureFill: number;
  wetWaterAmount: number;
  edgeDarkening: number;
  nodeBudget: number;
  quiltPatchMm?: number;
  wickDistanceMm?: number;
  fiberAnisotropy?: number;
  waxSmearAmount?: number;
  waxTiltRatio?: number;
  /** 0 hard crayon (on/off crest speckle) .. 1 soft core that leaves a thin film on the tooth shoulders. */
  waxSoftness?: number;
  /** 0 soft, blurred wax film .. 1 the film breaks on the paper tooth into flecks with crisp edges. */
  waxCrispness?: number;
  /** How much the fine paper fibre (finer than the paper bumps) chips the edge of every wax fleck. */
  waxToothDetail?: number;
  /** 0 the pigment stays in the wax .. 1 all of it dissolves under the wet brush. */
  waxSolubility?: number;
  /** 0 wash dried on dry paper (crisp edge) .. 1 wet-in-wet feathered edge. */
  wetEdgeSoftness?: number;
  /** How much wider than the crayon mark the wet brush goes, per unit of water (in half-widths). */
  wetSpread?: number;
  /** Irregularity of the hand-made wet boundary (0 = perfect offset of the crayon mark). */
  wetEdgeWobble?: number;
  /** How strongly the dissolved pigment settles in the paper valleys while drying. */
  wetGranulation?: number;
  /** Brush streaks along the stroke and slow clouds inside the wash. */
  wetStreaks?: number;
  /** Tinting strength of the dissolved pigment (optical density per unit of pigment). */
  wetTint?: number;
  /** How far the brush mixes the pigment through the water, in wet half-widths per unit of water. */
  wetMixing?: number;
  /** Width (mm) of the darker line left where the wash dries. */
  wetEdgeLineMm?: number;
  /** How much the wash colour deepens where the pigment is thick (0 flat tint .. 1 strong). */
  wetDeepening?: number;
  // Two-tone / reservoir / Bic / Gessi / Experimental
  secondaryInkColor?: string;
  inkReservoirMm?: number;
  globIntensity?: number;
  skipProbability?: number;
  chalkOpacity?: number;
  dustScatterMm?: number;
  smudgeAmount?: number;
  splitSlitRatio?: number;
  stippleDensity?: number;
  burinLineCount?: number;
  twistRate?: number;
  fudeBendDeg?: number;
  // S5-calligraphy & skeletal
  nibAngleDeg: number;
  nibThicknessRatio: number;
  flexSpread: number;
  railroadThreshold: number;
  skeletalTemplate: SkeletalTemplateId;
  headAnchorMm?: number;
  tailAnchorMm?: number;
  shadingIntensity?: number;
  // Experimental hatch / multipass / ruling pen
  hatchSpacingMm: number;
  hatchLengthMm: number;
  passCount: number;
  passJitterMm: number;
  spatterDensity?: number;
  spatterThreshold?: number;
  provenance: Record<string, ProvenanceTag>;
}

/**
 * Shared Segno stroke format (`condivisi-decisioni.md` section 2).
 */
export interface Stroke {
  id: string;
  spine: CubicBezier[];
  direction: 1 | -1;
  order: number;
  widthProfile?: Array<{ u: number; widthMm: number }>;
  /** Optional recorded stylus pressure samples [0..1] along stroke (e.g. Apple Pencil) */
  recordedPressures?: number[];
  /** Optional recorded stylus elevation tilt angles in radians (0 flat .. PI/2 vertical) */
  recordedTilts?: number[];
  /** Optional per-channel 1D parametric envelopes (width, pressure, tilt, azimuth, speed, wetness) */
  envelopes?: StrokeEnvelopeSet;
  /** Optional pre-solved cross-stroke arc-length splines preserving exact C0/C1/C2 junction continuity */
  solvedEnvelopeSplines?: Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>;
  seed: number | string;
  penId: PenStrategyId;
  inkColor: string;
  penUpBefore?: boolean;
  wobble?: Partial<WobbleConfig>;
  penOverrides?: Partial<PenParams>;
  meta?: {
    role?: string;
    glyph?: string;
    module?: string;
    groupId?: string;
  };
}

export interface VectorContour {
  /** Closed polygon rings in y-up mm: outer CCW (+area), holes CW (-area) */
  rings: Vec2[][];
  fill: string;
  opacity: number;
  blendMode?: 'normal' | 'multiply';
  role?: string;
}

export interface RasterStampLayer {
  boundsMm: { x: number; y: number; width: number; height: number };
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  rgba: Uint8ClampedArray;
  kind:
    | 'woody-dry'
    | 'woody-wet'
    | 'quilted-exemplar'
    | 'sumi-wick'
    | 'pentel-hyperreal'
    | 'bic-ballpoint'
    | 'gesso-pastel'
    | 'gesso-conte'
    | 'graphite-pencil'
    | 'charcoal-vine'
    | 'pilot-parallel'
    | 'kakimori-brass';
  blendMode?: 'normal' | 'multiply';
}

export interface StrokeMetrology {
  lengthMm: number;
  meanWidthMm: number;
  stdWidthMm: number;
  minWidthMm: number;
  maxWidthMm: number;
  edgeRoughnessRmsMm: number;
  coverageFraction: number;
  foldClampCount: number;
  nodeCount: number;
  contourCount: number;
  holeCount: number;
  computeMs: number;
}

export interface EvaluatedStroke {
  strokeId: string;
  penId: PenStrategyId;
  outputKind: 'vector' | 'raster' | 'hybrid';
  /** Resolved ink color hex actually dispatched to the strategy (e.g. '#111214' in monochrome mode) */
  inkColor?: string;
  spine: CubicBezier[];
  samples: SpineSample[];
  kinematics: KinematicsSample[];
  contours: VectorContour[];
  rasterLayers: RasterStampLayer[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
  stats: {
    lengthMm: number;
    nodeCount: number;
    contourCount: number;
    holeCount: number;
    computeMs: number;
  };
}

export interface StrokeRenderOverlays {
  pureSpine?: boolean;
  curvatureComb?: boolean;
  kinematicsHeatmap?: boolean;
  normals?: boolean;
  foldClamps?: boolean;
  sockets?: boolean;
  divisionDots?: boolean;
  headBounds?: boolean;
  metricLines?: boolean;
  paramEnvelope?: { channel: EnvelopeChannelId; showJunctions?: boolean };
}

export interface CompositionScene {
  id: string;
  title: string;
  subtitle: string;
  boundsMm: { x: number; y: number; width: number; height: number };
  strokes: Stroke[];
  sockets?: Array<SocketFrame & { label?: string }>;
  divisionDots?: Array<{ pos: Vec2; label?: string }>;
  headBounds?: Array<{ center: Vec2; radiusMm: number; label?: string; collided?: boolean }>;
  metricLinesMm?: Array<{
    y: number;
    label: string;
    kind: 'asc' | 'cap' | 'x' | 'low' | 'base' | 'desc';
  }>;
  metadata?: Record<string, unknown>;
}
