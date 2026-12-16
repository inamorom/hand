/**
 * Arbitrary-Nesting Parametric Object Engine for `inamorom/hand`.
 *
 * Core invariants:
 * - **1:1 Default Scale (Zero Automatic Shrinking):** repeating or nesting
 *   `A -> A -> A` strictly preserves `scale = 1.0` unless the user explicitly
 *   configures a scaling override or progression.
 * - **Arbitrary Nesting:** any composite object may contain primitive objects
 *   or other composite objects to arbitrary depth, guarded against circular
 *   self-recursion via `wouldCreateCycle`, `maxDepth` (default 8), and
 *   `maxStrokes` (default 600).
 * - **Numbered Openings & Promotion:** primitives derive non-destructive
 *   numbered stations along their cubic Bézier spine via `dividePureSpine`
 *   plus optional `entry`/`exit` endpoints; composites bubble up unoccupied
 *   exposed openings (`'auto-unoccupied'`) or explicitly promoted openings
 *   (`'manual'`) and re-index `#1..#N`.
 * - **Declarative Port Selector Rules:** `matchOpenings` supports both UI
 *   port filtering (`'manual-filter'`) and automatic expansion
 *   (`'auto-populate'`) with parity (`even`/`odd`), index lists, position,
 *   tags, role, occupancy, continuity, side, and `sourceOpeningRole`
 *   (`'entry' | 'exit'`).
 * - **Deterministic Per-Instance Variation with Locked Sockets:**
 *   `controlPointWobbleMm`, `lengthScale`, `bendDeg`, `scale`,
 *   `wobbleNormalMm`, and `widthScale` are deterministically seeded via
 *   `prng.ts` (`seed + instancePath + matchIndex`) while strictly pinning
 *   connected endpoints to their joined sockets so `G0/G1/C1/G2` continuity
 *   remains unbroken unless `penUp` is true.
 */

import type {
  CompositionScene,
  Continuity,
  CubicBezier,
  EnvelopeChannelId,
  HeightClass,
  PenParams,
  PenStrategyId,
  SocketFrame,
  Stroke,
  StrokeEnvelopeSet,
  Vec2,
  WobbleConfig,
} from './types';
import {
  ENVELOPE_CHANNEL_META,
  createDefaultEnvelope,
  enforceEnvelopeChainContinuity,
  type EnvelopeChainSegmentInput,
  type EnvelopeContinuity,
} from './envelopes';
import {
  addVec,
  buildSpineArcLut,
  computeSpineBounds,
  crossVec,
  distVec,
  dotVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  evalSpineAtArcLength,
  lenVec,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  spineArcLength,
  subVec,
} from './geometry';
import { enforceChainContinuity } from './continuity';
import { dividePureSpine } from './graph';
import { connectSocketsFair } from './socket';
import { hashSeed, mulberry32 } from './prng';
import {
  applyNodeBehaviorChain,
  createNodeBehaviorContext,
  type NodeBehaviorInstance,
} from './nodeBehaviors';

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export type OpeningRole = 'entry' | 'exit' | 'station' | 'custom';
export type OpeningSide = 'center' | 'left' | 'right';
export type StationSidePattern =
  | 'center'
  | 'left'
  | 'right'
  | 'alternate-lr'
  | 'alternate-rl';
export type OpeningPromotionMode = 'auto-unoccupied' | 'manual';

export interface OpeningMetadata {
  id: string;
  /** 1-based contiguous opening index (`1..N`) */
  index: number;
  label: string;
  role: OpeningRole;
  tags: string[];
  side: OpeningSide;
  /** Optional normalized arc-length coordinate in `[0, 1]` along spine */
  u?: number;
  continuity: Continuity;
  allowedContinuities?: Continuity[];
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp: boolean;
  angleOffsetDeg: number;
  maxConnections: number;
  exposed: boolean;
}

export interface OpeningOverride {
  label?: string;
  role?: OpeningRole;
  tags?: string[];
  addTags?: string[];
  removeTags?: string[];
  side?: OpeningSide;
  continuity?: Continuity;
  allowedContinuities?: Continuity[];
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp?: boolean;
  angleOffsetDeg?: number;
  maxConnections?: number;
  exposed?: boolean;
}

export interface PrimitiveCustomOpening {
  id: string;
  label: string;
  role?: OpeningRole;
  tags?: string[];
  side?: OpeningSide;
  /** Either attach parametrically along the primary spine at `u` in `[0, 1]`... */
  u?: number;
  /** ...or place at an explicit object-local position + tangent. */
  pos?: Vec2;
  tangent?: Vec2;
  curvature?: number;
  continuity?: Continuity;
  allowedContinuities?: Continuity[];
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp?: boolean;
  angleOffsetDeg?: number;
  maxConnections?: number;
  exposed?: boolean;
}

export interface PrimitiveExtraStroke {
  id?: string;
  spine: CubicBezier[];
  penId?: PenStrategyId;
  inkColor?: string;
  direction?: 1 | -1;
  penUpBefore?: boolean;
  wobble?: Partial<WobbleConfig>;
  penOverrides?: Partial<PenParams>;
  role?: string;
}

export type SelectorMode = 'auto-populate' | 'manual-filter';
export type ParityFilter = 'any' | 'even' | 'odd';
export type PositionFilter = 'any' | 'first' | 'last' | 'interior';
export type RoleFilter = OpeningRole | 'any';
export type ContinuityFilter = Continuity | 'any';
export type SideFilter = OpeningSide | 'any';

export interface PortSelectorRule {
  mode: SelectorMode;
  parity?: ParityFilter;
  indexList?: number[];
  positionFilter?: PositionFilter;
  requiredTags?: string[];
  roleFilter?: RoleFilter;
  onlyUnoccupied?: boolean;
  requiredContinuity?: ContinuityFilter;
  sideFilter?: SideFilter;
  /** Attach either the child object's `'entry'` or `'exit'` opening onto each matched opening. */
  sourceOpeningRole?: 'entry' | 'exit';
}

export type OpeningMatchCandidate = OpeningMetadata & {
  connectionCount?: number;
  occupied?: boolean;
};

export type VariationMode = 'fixed' | 'random' | 'progression';

export interface VariationSpec {
  base: number;
  mode: VariationMode;
  range?: number;
  step?: number;
  min?: number;
  max?: number;
}

export interface InstanceVariationParams {
  /** Uniform geometric scale (strictly defaults to fixed `1.0` — zero automatic shrinking). */
  scale: VariationSpec;
  /** Longitudinal spine length scale factor around 1.0. */
  lengthScale: VariationSpec;
  /** Smooth interior bend angle in degrees preserving internal C1 smoothness. */
  bendDeg: VariationSpec;
  /** Interior Bézier control-point wobble amplitude in mm with connected sockets strictly locked. */
  controlPointWobbleMm: VariationSpec;
  /** Procedural normal wobble amplitude in mm passed to `Stroke.wobble.normalAmpMm`. */
  wobbleNormalMm: VariationSpec;
  /** Multiplicative stroke width scale factor around 1.0. */
  widthScale: VariationSpec;
  /**
   * Optional sideways scale across the line's start direction (1.0 = exact identity,
   * 0 = flattened onto the start direction, negative = mirrored to the other side).
   * The start tangent is preserved, so the joint continuity is untouched.
   */
  sideScale?: VariationSpec;
}

export interface ResolvedVariationValues {
  scale: number;
  lengthScale: number;
  bendDeg: number;
  controlPointWobbleMm: number;
  wobbleNormalMm: number;
  widthScale: number;
  sideScale: number;
}

export interface ConnectionObjectCandidate {
  /** Target object ID in `ObjectLibrary`, or `null` to skip / leave the opening unoccupied. */
  objectId: string | null;
  weight: number;
  minU?: number;
  maxU?: number;
}

export interface ConnectionObjectChoice {
  mode: 'single' | 'weighted-random' | 'cycle' | 'by-progress';
  candidates: ConnectionObjectCandidate[];
  seedOffset?: number;
}

export interface ResolveConnectionChoiceContext {
  /** Normalized progress in `[0, 1]` along the parent spine / match sequence. */
  u?: number;
  /** Zero-based index among matched openings (`0, 1, 2, ...`, defaults to 0). */
  matchIndex?: number;
  /** Total matched openings (used as fallback when `u` is omitted). */
  totalMatches?: number;
  /** Deterministic evaluation seed (defaults to `'choice'`). */
  seed?: string | number;
  /** Optional disambiguating instance path or rule key. */
  instancePath?: string;
  /** Fallback object ID if `choice` is omitted or has no candidates. */
  fallbackObjectId?: string | null;
}

export interface CompositeAttachmentSpec {
  /** Earlier node ID inside this composite, or `'*'` to target across all existing nodes. */
  targetNodeId: string;
  targetOpeningId?: string;
  targetOpeningIndex?: number;
  targetOpeningRole?: OpeningRole;
  /** Optional selector; if `mode === 'auto-populate'`, spawns one child per matched opening. */
  selector?: PortSelectorRule;
  /** Optional parametric/random object choice per matched opening (`null` skips opening). */
  choice?: ConnectionObjectChoice;
  sourceOpeningRole?: 'entry' | 'exit';
  sourceOpeningId?: string;
  continuity?: Continuity;
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp?: boolean;
  angleOffsetDeg?: number;
  gapMm?: number;
  useFairBridge?: boolean;
}

export interface CompositeNodeDef {
  id: string;
  objectId: string;
  label?: string;
  attachTo?: CompositeAttachmentSpec;
  offsetMm?: Vec2;
  rotationDeg?: number;
  variation?: Partial<InstanceVariationParams>;
  penIdOverride?: PenStrategyId;
  inkColorOverride?: string;
  enabled?: boolean;
}

export interface CompositeAttachmentRule {
  id: string;
  label?: string;
  /** Target node ID inside this composite, or `'*'` to match openings across all nodes placed so far. */
  targetNodeId: string;
  /** Default child object ID (used directly when `choice` is omitted, or as fallback). */
  childObjectId?: string;
  /** Optional parametric/random object choice per matched opening (`null` skips opening). */
  choice?: ConnectionObjectChoice;
  selector: PortSelectorRule;
  sourceOpeningRole?: 'entry' | 'exit';
  sourceOpeningId?: string;
  continuity?: Continuity;
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp?: boolean;
  angleOffsetDeg?: number;
  gapMm?: number;
  useFairBridge?: boolean;
  variation?: Partial<InstanceVariationParams>;
  penIdOverride?: PenStrategyId;
  inkColorOverride?: string;
  enabled?: boolean;
}

export interface PromotedOpeningSpec {
  id?: string;
  sourceNodeId: string;
  sourceOpeningId?: string;
  sourceOpeningIndex?: number;
  sourceOpeningRole?: OpeningRole;
  label?: string;
  role?: OpeningRole;
  tags?: string[];
  side?: OpeningSide;
  continuity?: Continuity;
  allowedContinuities?: Continuity[];
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp?: boolean;
  angleOffsetDeg?: number;
  maxConnections?: number;
  exposed?: boolean;
}

export interface PrimitiveObjectDef {
  id: string;
  name: string;
  kind: 'primitive';
  description?: string;
  tags: string[];
  category?: string;
  spine: CubicBezier[];
  extraStrokes?: PrimitiveExtraStroke[];
  penId: PenStrategyId;
  inkColor: string;
  direction: 1 | -1;
  widthProfile?: Array<{ u: number; widthMm: number }>;
  envelopes?: StrokeEnvelopeSet;
  wobble?: Partial<WobbleConfig>;
  penOverrides?: Partial<PenParams>;
  divisionCount: number;
  divisionMarginStart: number;
  divisionMarginEnd: number;
  stationSidePattern: StationSidePattern;
  stationAngleOffsetDeg: number;
  includeEntryOpening: boolean;
  includeExitOpening: boolean;
  entryContinuity: Continuity;
  exitContinuity: Continuity;
  stationContinuity: Continuity;
  entryAllowedContinuities?: Continuity[];
  exitAllowedContinuities?: Continuity[];
  stationAllowedContinuities?: Continuity[];
  entryChannelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  exitChannelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  stationChannelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  entryPenUp: boolean;
  exitPenUp: boolean;
  stationPenUp: boolean;
  stationMaxConnections: number;
  endpointMaxConnections: number;
  stationTags: string[];
  entryTags: string[];
  exitTags: string[];
  customOpenings?: PrimitiveCustomOpening[];
  openingOverrides?: Record<string, OpeningOverride>;
  variation: InstanceVariationParams;
  defaultSelector?: PortSelectorRule;
  headBoundRadiusMm?: number;
  /**
   * Optional recipe the spine was generated from (a curve family of the open
   * `CurveGeneratorRegistry` plus its parameters). Evaluation only reads `spine`;
   * the recipe is kept so an editor can change the parameters and regenerate.
   */
  spineSource?: PrimitiveSpineSource;
  /**
   * Optional ordered steps from the open `NodeBehaviorRegistry` applied to the
   * line of every instance, in sheet coordinates, after placement and wobble
   * and before the joint continuity is enforced (so the joint always holds).
   * Absent or empty: nothing changes. An unknown behaviour id is skipped and
   * reported in the evaluation warnings; it is never silently replaced.
   */
  behaviors?: NodeBehaviorInstance[];
}

export interface PrimitiveSpineSource {
  generatorId: string;
  params: Record<string, unknown>;
}

export interface CompositeObjectDef {
  id: string;
  name: string;
  kind: 'composite';
  description?: string;
  tags: string[];
  category?: string;
  nodes: CompositeNodeDef[];
  rules: CompositeAttachmentRule[];
  openingPromotion: OpeningPromotionMode;
  promotedOpenings?: PromotedOpeningSpec[];
  openingOverrides?: Record<string, OpeningOverride>;
  variation: InstanceVariationParams;
  defaultSelector?: PortSelectorRule;
}

export type ObjectDefinition = PrimitiveObjectDef | CompositeObjectDef;
export type ObjectLibrary = Record<string, ObjectDefinition>;

export interface EvaluatedOpening extends OpeningMetadata {
  pos: Vec2;
  tangent: Vec2;
  normal: Vec2;
  curvature: number;
  heightClass: HeightClass;
  /** Physical incoming/outgoing cubic handle length (for exact C1 velocity match). */
  handleLenMm?: number;
  connectionCount: number;
  occupied: boolean;
  ownerInstancePath: string;
  sourceOpeningId: string;
  originObjectId: string;
  strokeId?: string;
  /** True for trunk/primary-node openings as opposed to rule-spawned branch openings. */
  isPrimaryTrunk?: boolean;
}

export interface EvaluatedInstance {
  instancePath: string;
  nodeId: string;
  objectId: string;
  objectName: string;
  kind: 'primitive' | 'composite';
  depth: number;
  matchIndex: number;
  parentInstancePath?: string;
  /** Local scale applied directly to this instance (default 1.0). */
  scale: number;
  /** Cumulative world scale from root to this instance (default 1.0). */
  cumulativeScale: number;
  resolvedVariation: ResolvedVariationValues;
  strokeIds: string[];
  openingIds: string[];
  originPos: Vec2;
  boundsMm: { x: number; y: number; width: number; height: number };
}

export interface EvaluatedConnection {
  id: string;
  parentInstancePath: string;
  childInstancePath: string;
  targetOpeningId: string;
  targetOpeningIndex: number;
  sourceOpeningId: string;
  sourceOpeningRole: 'entry' | 'exit';
  continuity: Continuity;
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  penUp: boolean;
  angleOffsetDeg: number;
  pos: Vec2;
  parentTangent: Vec2;
  childTangent: Vec2;
  posGapMm: number;
  tangentAngleDeg: number;
  deltaKappa: number;
  parentStrokeId?: string;
  childStrokeId?: string;
  viaRuleId?: string;
}

export interface EvaluateObjectOptions {
  seed?: string | number;
  maxDepth?: number;
  maxStrokes?: number;
  origin?: SocketFrame;
  penIdOverride?: PenStrategyId;
  inkColorOverride?: string;
  continuityOverride?: Continuity;
  rootVariationOverride?: Partial<InstanceVariationParams>;
  includeUnexposedOpenings?: boolean;
}

export interface EvaluatedObjectResult {
  rootId: string;
  strokes: Stroke[];
  openings: EvaluatedOpening[];
  instances: EvaluatedInstance[];
  connections: EvaluatedConnection[];
  sockets: Array<
    SocketFrame & {
      label?: string;
      openingId?: string;
      index?: number;
      role?: OpeningRole;
      occupied?: boolean;
    }
  >;
  divisionDots: Array<{
    pos: Vec2;
    label?: string;
    openingId?: string;
    index?: number;
    occupied?: boolean;
  }>;
  headBounds: Array<{
    center: Vec2;
    radiusMm: number;
    label?: string;
    collided?: boolean;
  }>;
  boundsMm: { x: number; y: number; width: number; height: number };
  warnings: string[];
}

export interface ObjectSceneOptions extends EvaluateObjectOptions {
  id?: string;
  title?: string;
  subtitle?: string;
  paddingMm?: number;
}

// ---------------------------------------------------------------------------
// Constants & Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_MAX_DEPTH = 8;
export const DEFAULT_MAX_STROKES = 600;

export const DEFAULT_SCALE_VARIATION: VariationSpec = {
  base: 1.0,
  mode: 'fixed',
  range: 0,
  step: 0,
  min: 0.1,
  max: 5.0,
};

/** Neutral sideways scale: used when an object asks for `sideScale` without giving every field. */
export const DEFAULT_SIDE_SCALE_VARIATION: VariationSpec = {
  base: 1.0,
  mode: 'fixed',
  range: 0,
  step: 0,
  min: -5.0,
  max: 5.0,
};

export const DEFAULT_INSTANCE_VARIATION: InstanceVariationParams = {
  scale: { base: 1.0, mode: 'fixed', range: 0, step: 0, min: 0.1, max: 5.0 },
  lengthScale: {
    base: 1.0,
    mode: 'fixed',
    range: 0,
    step: 0,
    min: 0.1,
    max: 5.0,
  },
  bendDeg: { base: 0, mode: 'fixed', range: 0, step: 0, min: -180, max: 180 },
  controlPointWobbleMm: {
    base: 0,
    mode: 'fixed',
    range: 0,
    step: 0,
    min: 0,
    max: 25,
  },
  wobbleNormalMm: {
    base: 0,
    mode: 'fixed',
    range: 0,
    step: 0,
    min: 0,
    max: 10,
  },
  widthScale: {
    base: 1.0,
    mode: 'fixed',
    range: 0,
    step: 0,
    min: 0.1,
    max: 5.0,
  },
};

const CONTINUITY_ORDER: readonly Continuity[] = ['G0', 'G1', 'C1', 'G2'];
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const HANDLE_EPS = 1e-4;

// ---------------------------------------------------------------------------
// Low-level Numeric & Geometry Helpers
// ---------------------------------------------------------------------------

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function cloneVec(v: Vec2): Vec2 {
  return { x: v.x, y: v.y };
}

function cloneCubic(seg: CubicBezier): CubicBezier {
  return {
    p0: cloneVec(seg.p0),
    p1: cloneVec(seg.p1),
    p2: cloneVec(seg.p2),
    p3: cloneVec(seg.p3),
  };
}

function cloneSpine(spine: readonly CubicBezier[]): CubicBezier[] {
  return spine.map(cloneCubic);
}

function cloneVariationSpec(spec: VariationSpec): VariationSpec {
  return {
    base: spec.base,
    mode: spec.mode,
    ...(spec.range !== undefined ? { range: spec.range } : {}),
    ...(spec.step !== undefined ? { step: spec.step } : {}),
    ...(spec.min !== undefined ? { min: spec.min } : {}),
    ...(spec.max !== undefined ? { max: spec.max } : {}),
  };
}

export function createDefaultVariationParams(
  overrides?: Partial<InstanceVariationParams>,
): InstanceVariationParams {
  return {
    scale: cloneVariationSpec(
      overrides?.scale ?? DEFAULT_INSTANCE_VARIATION.scale,
    ),
    lengthScale: cloneVariationSpec(
      overrides?.lengthScale ?? DEFAULT_INSTANCE_VARIATION.lengthScale,
    ),
    bendDeg: cloneVariationSpec(
      overrides?.bendDeg ?? DEFAULT_INSTANCE_VARIATION.bendDeg,
    ),
    controlPointWobbleMm: cloneVariationSpec(
      overrides?.controlPointWobbleMm ??
        DEFAULT_INSTANCE_VARIATION.controlPointWobbleMm,
    ),
    wobbleNormalMm: cloneVariationSpec(
      overrides?.wobbleNormalMm ?? DEFAULT_INSTANCE_VARIATION.wobbleNormalMm,
    ),
    widthScale: cloneVariationSpec(
      overrides?.widthScale ?? DEFAULT_INSTANCE_VARIATION.widthScale,
    ),
    ...(overrides?.sideScale
      ? { sideScale: cloneVariationSpec(overrides.sideScale) }
      : {}),
  };
}

export function createDefaultSelectorRule(
  overrides?: Partial<PortSelectorRule>,
): PortSelectorRule {
  return {
    mode: overrides?.mode ?? 'auto-populate',
    parity: overrides?.parity ?? 'any',
    ...(overrides?.indexList ? { indexList: [...overrides.indexList] } : {}),
    positionFilter: overrides?.positionFilter ?? 'any',
    ...(overrides?.requiredTags
      ? { requiredTags: [...overrides.requiredTags] }
      : {}),
    roleFilter: overrides?.roleFilter ?? 'any',
    onlyUnoccupied: overrides?.onlyUnoccupied ?? true,
    requiredContinuity: overrides?.requiredContinuity ?? 'any',
    sideFilter: overrides?.sideFilter ?? 'any',
    sourceOpeningRole: overrides?.sourceOpeningRole ?? 'entry',
  };
}

function mergeVariationParams(
  base: InstanceVariationParams,
  override?: Partial<InstanceVariationParams>,
): InstanceVariationParams {
  if (!override) {
    return createDefaultVariationParams(base);
  }
  return {
    scale: cloneVariationSpec(override.scale ?? base.scale),
    lengthScale: cloneVariationSpec(override.lengthScale ?? base.lengthScale),
    bendDeg: cloneVariationSpec(override.bendDeg ?? base.bendDeg),
    controlPointWobbleMm: cloneVariationSpec(
      override.controlPointWobbleMm ?? base.controlPointWobbleMm,
    ),
    wobbleNormalMm: cloneVariationSpec(
      override.wobbleNormalMm ?? base.wobbleNormalMm,
    ),
    widthScale: cloneVariationSpec(override.widthScale ?? base.widthScale),
    ...((override.sideScale ?? base.sideScale)
      ? {
          sideScale: cloneVariationSpec(
            (override.sideScale ?? base.sideScale) as VariationSpec,
          ),
        }
      : {}),
  };
}

export function resolveVariationSpec(
  spec: VariationSpec,
  seed: string | number,
  instancePath: string,
  matchIndex: number,
  channelKey = 'param',
): number {
  const base = finiteOr(spec.base, 0);
  let val = base;

  if (spec.mode === 'random') {
    const range = finiteOr(spec.range, 0);
    if (range !== 0) {
      const h = hashSeed(
        `${String(seed)}|${instancePath}|${matchIndex}|${channelKey}`,
      );
      const rng = mulberry32(h);
      const u = rng() * 2 - 1;
      val = base + u * range;
    }
  } else if (spec.mode === 'progression') {
    const step = finiteOr(spec.step, 0);
    val = base + step * matchIndex;
  }

  if (spec.min !== undefined && Number.isFinite(spec.min) && val < spec.min) {
    val = spec.min;
  }
  if (spec.max !== undefined && Number.isFinite(spec.max) && val > spec.max) {
    val = spec.max;
  }
  return Number.isFinite(val) ? val : base;
}

export function resolveInstanceVariation(
  params: InstanceVariationParams,
  seed: string | number,
  instancePath: string,
  matchIndex: number,
): ResolvedVariationValues {
  return {
    scale: Math.max(
      1e-3,
      resolveVariationSpec(params.scale, seed, instancePath, matchIndex, 'scale'),
    ),
    lengthScale: Math.max(
      1e-3,
      resolveVariationSpec(
        params.lengthScale,
        seed,
        instancePath,
        matchIndex,
        'lengthScale',
      ),
    ),
    bendDeg: resolveVariationSpec(
      params.bendDeg,
      seed,
      instancePath,
      matchIndex,
      'bendDeg',
    ),
    controlPointWobbleMm: Math.max(
      0,
      resolveVariationSpec(
        params.controlPointWobbleMm,
        seed,
        instancePath,
        matchIndex,
        'controlPointWobbleMm',
      ),
    ),
    wobbleNormalMm: Math.max(
      0,
      resolveVariationSpec(
        params.wobbleNormalMm,
        seed,
        instancePath,
        matchIndex,
        'wobbleNormalMm',
      ),
    ),
    widthScale: Math.max(
      0.05,
      resolveVariationSpec(
        params.widthScale,
        seed,
        instancePath,
        matchIndex,
        'widthScale',
      ),
    ),
    sideScale: params.sideScale
      ? resolveVariationSpec(
          params.sideScale,
          seed,
          instancePath,
          matchIndex,
          'sideScale',
        )
      : 1,
  };
}

function outgoingTangentOfSeg(seg: CubicBezier): Vec2 {
  const d = subVec(seg.p3, seg.p2);
  if (lenVec(d) > 1e-9) return normVec(d);
  const dEnd = evalCubicDeriv1(seg, 0.999);
  if (lenVec(dEnd) > 1e-9) return normVec(dEnd);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-9) return normVec(chord);
  return { x: 0, y: 1 };
}

function incomingTangentOfSeg(seg: CubicBezier): Vec2 {
  const d = subVec(seg.p1, seg.p0);
  if (lenVec(d) > 1e-9) return normVec(d);
  const dStart = evalCubicDeriv1(seg, 0.001);
  if (lenVec(dStart) > 1e-9) return normVec(dStart);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-9) return normVec(chord);
  return { x: 0, y: 1 };
}

function tangentAngleBetweenDeg(a: Vec2, b: Vec2): number {
  const ua = normVec(a);
  const ub = normVec(b);
  const s = Math.abs(crossVec(ua, ub));
  const c = dotVec(ua, ub);
  return Math.atan2(s, c) * RAD_TO_DEG;
}

function mergeBounds(
  a: { x: number; y: number; width: number; height: number } | null,
  b: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  if (!a) return { ...b };
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function includePointInBounds(
  bounds: { x: number; y: number; width: number; height: number } | null,
  pt: Vec2,
  radius = 0,
): { x: number; y: number; width: number; height: number } {
  const r = Math.max(0, radius);
  return mergeBounds(bounds, {
    x: pt.x - r,
    y: pt.y - r,
    width: 2 * r,
    height: 2 * r,
  });
}

// ---------------------------------------------------------------------------
// Continuity Negotiation
// ---------------------------------------------------------------------------

export function negotiateContinuity(
  target: Pick<OpeningMetadata, 'continuity' | 'allowedContinuities'>,
  source: Pick<OpeningMetadata, 'continuity' | 'allowedContinuities'>,
  requested?: Continuity,
): Continuity {
  const desired: Continuity =
    requested ?? target.continuity ?? source.continuity ?? 'G1';

  const tAllowed =
    target.allowedContinuities && target.allowedContinuities.length > 0
      ? target.allowedContinuities
      : null;
  const sAllowed =
    source.allowedContinuities && source.allowedContinuities.length > 0
      ? source.allowedContinuities
      : null;

  let pool: readonly Continuity[];
  if (tAllowed && sAllowed) {
    const inter = tAllowed.filter((c) => sAllowed.includes(c));
    pool = inter.length > 0 ? inter : ['G0'];
  } else if (tAllowed) {
    pool = tAllowed;
  } else if (sAllowed) {
    pool = sAllowed;
  } else {
    return desired;
  }

  if (pool.includes(desired)) return desired;
  const desiredIdx = CONTINUITY_ORDER.indexOf(desired);
  for (let i = desiredIdx - 1; i >= 0; i--) {
    if (pool.includes(CONTINUITY_ORDER[i])) {
      return CONTINUITY_ORDER[i];
    }
  }
  return pool[0] ?? 'G0';
}

// ---------------------------------------------------------------------------
// Spine Geometry Transforms, Wobble & Exact Socket Continuity Locking
// ---------------------------------------------------------------------------

function applyLocalShapeVariation(
  rawSpine: readonly CubicBezier[],
  scaleFactor: number,
  lengthScale: number,
  bendDeg: number,
  sideScale = 1,
): CubicBezier[] {
  if (rawSpine.length === 0) return [];
  let spine = cloneSpine(rawSpine);

  const origin = cloneVec(spine[0].p0);

  // 0. Sideways scale across the start direction (1.0 = exact identity, negative = mirror).
  //    The axis is the start tangent, so the tangent at the joint does not change.
  if (Math.abs(sideScale - 1) > 1e-12) {
    const eAlong = incomingTangentOfSeg(spine[0]);
    const eSide = perpLeft(eAlong);
    const sidePt = (p: Vec2): Vec2 => {
      const rel = subVec(p, origin);
      return addVec(
        origin,
        addVec(
          scaleVec(eAlong, dotVec(rel, eAlong)),
          scaleVec(eSide, dotVec(rel, eSide) * sideScale),
        ),
      );
    };
    spine = spine.map((seg) => ({
      p0: sidePt(seg.p0),
      p1: sidePt(seg.p1),
      p2: sidePt(seg.p2),
      p3: sidePt(seg.p3),
    }));
  }

  // 1. Uniform scale around local origin (1.0 = exact identity)
  if (Math.abs(scaleFactor - 1) > 1e-12) {
    const scalePt = (p: Vec2): Vec2 =>
      addVec(origin, scaleVec(subVec(p, origin), scaleFactor));
    spine = spine.map((seg) => ({
      p0: scalePt(seg.p0),
      p1: scalePt(seg.p1),
      p2: scalePt(seg.p2),
      p3: scalePt(seg.p3),
    }));
  }

  // 2. Longitudinal lengthScale along primary chord axis (1.0 = exact identity)
  if (Math.abs(lengthScale - 1) > 1e-12) {
    const pStart = spine[0].p0;
    const pEnd = spine[spine.length - 1].p3;
    const chord = subVec(pEnd, pStart);
    const eLong =
      lenVec(chord) > 1e-9 ? normVec(chord) : incomingTangentOfSeg(spine[0]);
    const eTrans = perpLeft(eLong);
    const stretchPt = (p: Vec2): Vec2 => {
      const rel = subVec(p, pStart);
      const along = dotVec(rel, eLong) * lengthScale;
      const across = dotVec(rel, eTrans);
      return addVec(
        pStart,
        addVec(scaleVec(eLong, along), scaleVec(eTrans, across)),
      );
    };
    spine = spine.map((seg) => ({
      p0: stretchPt(seg.p0),
      p1: stretchPt(seg.p1),
      p2: stretchPt(seg.p2),
      p3: stretchPt(seg.p3),
    }));
  }

  // 3. Smooth cumulative beam bend preserving exact edge lengths & interior C1/G1 smoothness
  if (Math.abs(bendDeg) > 1e-9) {
    const bendRad = bendDeg * DEG_TO_RAD;
    const n = spine.length;
    const bent: CubicBezier[] = new Array(n);
    let cursor = cloneVec(spine[0].p0);

    for (let i = 0; i < n; i++) {
      const seg = spine[i];
      const a0 = (i / n) * bendRad;
      const a1 = ((i + 0.5) / n) * bendRad;
      const a2 = ((i + 1) / n) * bendRad;

      const d1 = rotVec(subVec(seg.p1, seg.p0), a0);
      const d2 = rotVec(subVec(seg.p2, seg.p1), a1);
      const d3 = rotVec(subVec(seg.p3, seg.p2), a2);

      const p0 = cursor;
      const p1 = addVec(p0, d1);
      const p2 = addVec(p1, d2);
      const p3 = addVec(p2, d3);
      bent[i] = { p0, p1, p2, p3 };
      cursor = cloneVec(p3);
    }
    spine = bent;
  }

  return spine;
}

function transformPointRigid(
  pt: Vec2,
  fromOrigin: Vec2,
  toOrigin: Vec2,
  rotRad: number,
  scale = 1,
): Vec2 {
  const rel = subVec(pt, fromOrigin);
  const scaled = scale === 1 ? rel : scaleVec(rel, scale);
  const rotated = Math.abs(rotRad) > 1e-15 ? rotVec(scaled, rotRad) : scaled;
  return addVec(toOrigin, rotated);
}

function transformSpineRigid(
  spine: readonly CubicBezier[],
  fromOrigin: Vec2,
  toOrigin: Vec2,
  rotRad: number,
  scale = 1,
): CubicBezier[] {
  return spine.map((seg) => ({
    p0: transformPointRigid(seg.p0, fromOrigin, toOrigin, rotRad, scale),
    p1: transformPointRigid(seg.p1, fromOrigin, toOrigin, rotRad, scale),
    p2: transformPointRigid(seg.p2, fromOrigin, toOrigin, rotRad, scale),
    p3: transformPointRigid(seg.p3, fromOrigin, toOrigin, rotRad, scale),
  }));
}

interface SocketLock {
  pos: Vec2;
  tangent: Vec2;
  curvature: number;
  handleLenMm?: number;
  continuity: Continuity;
}

/**
 * Perturbs interior Bézier control points and interior knots deterministically
 * per instance while leaving endpoint coordinates untouched (and preserving
 * internal C1/G1 smoothness at interior knots).
 */
function applyControlPointWobble(
  spine: CubicBezier[],
  ampMm: number,
  seed: string | number,
  instancePath: string,
  matchIndex: number,
  lockStartEndpoint: boolean,
  lockEndEndpoint: boolean,
): CubicBezier[] {
  if (spine.length === 0 || !Number.isFinite(ampMm) || ampMm <= 1e-9) {
    return cloneSpine(spine);
  }

  const out = cloneSpine(spine);
  const h = hashSeed(
    `${String(seed)}|${instancePath}|${matchIndex}|cp-wobble`,
  );
  const rng = mulberry32(h);
  const randSigned = (): number => rng() * 2 - 1;
  const n = out.length;

  if (n === 1) {
    const seg = out[0];
    const chord = subVec(seg.p3, seg.p0);
    const chordLen = Math.max(1e-3, lenVec(chord));
    const tChord = lenVec(chord) > 1e-9 ? normVec(chord) : incomingTangentOfSeg(seg);
    const nChord = perpLeft(tChord);
    const effectiveAmp = Math.min(ampMm, chordLen * 0.35);

    const dn1 = randSigned() * effectiveAmp;
    const dt1 = randSigned() * effectiveAmp * 0.55;
    const dn2 = randSigned() * effectiveAmp;
    const dt2 = randSigned() * effectiveAmp * 0.55;

    seg.p1 = addVec(
      seg.p1,
      addVec(scaleVec(nChord, dn1), scaleVec(tChord, dt1)),
    );
    seg.p2 = addVec(
      seg.p2,
      addVec(scaleVec(nChord, dn2), scaleVec(tChord, dt2)),
    );

    // Ensure handles don't collapse onto endpoints
    if (distVec(seg.p1, seg.p0) < HANDLE_EPS * 10) {
      seg.p1 = addVec(seg.p0, scaleVec(tChord, Math.max(0.25, chordLen * 0.25)));
    }
    if (distVec(seg.p3, seg.p2) < HANDLE_EPS * 10) {
      seg.p2 = subVec(seg.p3, scaleVec(tChord, Math.max(0.25, chordLen * 0.25)));
    }
    return out;
  }

  // Multi-segment spine: perturb interior knots + interior handles smoothly while
  // keeping boundary endpoints pinned cleanly (and unconstrained boundary handles wobbled).
  for (let k = 1; k < n; k++) {
    const prev = out[k - 1];
    const next = out[k];
    const knot = cloneVec(prev.p3);
    const segSpan = Math.min(
      Math.max(1e-3, distVec(prev.p0, prev.p3)),
      Math.max(1e-3, distVec(next.p0, next.p3)),
    );
    const localAmp = Math.min(ampMm, segSpan * 0.32);
    const tKnot = outgoingTangentOfSeg(prev);
    const nKnot = perpLeft(tKnot);

    const shift = addVec(
      scaleVec(nKnot, randSigned() * localAmp),
      scaleVec(tKnot, randSigned() * localAmp * 0.4),
    );

    const newKnot = addVec(knot, shift);
    const rotRad = randSigned() * Math.min(0.26, localAmp / 10);
    const scaleIn = 1 + randSigned() * Math.min(0.2, localAmp / 12);
    const scaleOut = 1 + randSigned() * Math.min(0.2, localAmp / 12);

    const hIn = scaleVec(rotVec(subVec(prev.p2, knot), rotRad), scaleIn);
    const hOut = scaleVec(rotVec(subVec(next.p1, knot), rotRad), scaleOut);

    prev.p3 = cloneVec(newKnot);
    next.p0 = cloneVec(newKnot);
    prev.p2 = addVec(newKnot, hIn);
    next.p1 = addVec(newKnot, hOut);
  }

  // Also gently wobble first segment's outgoing handle & last segment's incoming handle
  const first = out[0];
  const firstChord = subVec(first.p3, first.p0);
  const firstT =
    lenVec(firstChord) > 1e-9 ? normVec(firstChord) : incomingTangentOfSeg(first);
  const firstN = perpLeft(firstT);
  const firstAmp = Math.min(ampMm * 0.65, Math.max(1e-3, lenVec(firstChord)) * 0.25);
  first.p1 = addVec(
    first.p1,
    addVec(
      scaleVec(firstT, randSigned() * firstAmp * 0.55),
      scaleVec(firstN, lockStartEndpoint ? 0 : randSigned() * firstAmp),
    ),
  );

  const last = out[n - 1];
  const lastChord = subVec(last.p3, last.p0);
  const lastT =
    lenVec(lastChord) > 1e-9 ? normVec(lastChord) : outgoingTangentOfSeg(last);
  const lastN = perpLeft(lastT);
  const lastAmp = Math.min(ampMm * 0.65, Math.max(1e-3, lenVec(lastChord)) * 0.25);
  last.p2 = addVec(
    last.p2,
    addVec(
      scaleVec(lastT, randSigned() * lastAmp * 0.55),
      scaleVec(lastN, lockEndEndpoint ? 0 : randSigned() * lastAmp),
    ),
  );

  return out;
}

/**
 * Strictly enforces `G0`, `G1`, `C1`, or `G2` continuity at the entry (`t = 0`
 * of `spine[0]`) and/or exit (`t = 1` of `spine[last]`) of a cubic Bézier spine.
 * Runs AFTER `controlPointWobbleMm` so connected sockets are never broken.
 */
function enforceEndpointLocks(
  spine: CubicBezier[],
  startLock?: SocketLock,
  endLock?: SocketLock,
): CubicBezier[] {
  if (spine.length === 0) return [];
  const out = cloneSpine(spine);
  const n = out.length;

  if (startLock) {
    const seg = out[0];
    const origChord = Math.max(1e-3, distVec(seg.p3, startLock.pos));
    seg.p0 = cloneVec(startLock.pos);

    if (startLock.continuity !== 'G0') {
      const t0 = normVec(startLock.tangent);
      const n0 = perpLeft(t0);
      const rawH0 = dotVec(subVec(seg.p1, seg.p0), t0);
      const origH0 = distVec(seg.p1, seg.p0);
      let h0 =
        startLock.continuity === 'C1' &&
        startLock.handleLenMm !== undefined &&
        Number.isFinite(startLock.handleLenMm) &&
        startLock.handleLenMm > HANDLE_EPS
          ? startLock.handleLenMm
          : rawH0 > 0.2
            ? rawH0
            : Math.max(0.25, origH0 > 0.2 ? origH0 : origChord * 0.33);

      seg.p1 = addVec(seg.p0, scaleVec(t0, h0));

      if (startLock.continuity === 'G2') {
        const kappa = Number.isFinite(startLock.curvature)
          ? startLock.curvature
          : 0;
        let lat = 1.5 * kappa * h0 * h0;
        const maxSafeLat = Math.max(1e4, 50 * Math.max(origChord, h0, 1));
        if (!Number.isFinite(lat)) {
          lat = 0;
        } else if (Math.abs(lat) > maxSafeLat) {
          if (Math.abs(kappa) > 1e-12) {
            const maxH = Math.sqrt(maxSafeLat / (1.5 * Math.abs(kappa)));
            h0 = Math.max(HANDLE_EPS, Math.min(h0, maxH));
            seg.p1 = addVec(seg.p0, scaleVec(t0, h0));
            lat = 1.5 * kappa * h0 * h0;
          }
          if (Math.abs(lat) > maxSafeLat) {
            lat = Math.sign(lat) * maxSafeLat;
          }
        }
        const rawAlong = dotVec(subVec(seg.p2, seg.p1), t0);
        const along = Number.isFinite(rawAlong) ? rawAlong : origChord * 0.33;
        seg.p2 = addVec(
          seg.p1,
          addVec(scaleVec(t0, along), scaleVec(n0, lat)),
        );

        // Preserve internal G1 smoothness at interior knot without altering seg 0
        if (n >= 2) {
          out[1] = enforceChainContinuity(out[0], out[1], 'G1');
        }
      }
    }
  }

  if (endLock) {
    const seg = out[n - 1];
    const origChord = Math.max(1e-3, distVec(endLock.pos, seg.p0));
    seg.p3 = cloneVec(endLock.pos);

    if (endLock.continuity !== 'G0') {
      const tEnd = normVec(endLock.tangent);
      const nEnd = perpLeft(tEnd);
      const rawHEnd = dotVec(subVec(seg.p3, seg.p2), tEnd);
      const origHEnd = distVec(seg.p3, seg.p2);
      let hEnd =
        endLock.continuity === 'C1' &&
        endLock.handleLenMm !== undefined &&
        Number.isFinite(endLock.handleLenMm) &&
        endLock.handleLenMm > HANDLE_EPS
          ? endLock.handleLenMm
          : rawHEnd > 0.2
            ? rawHEnd
            : Math.max(0.25, origHEnd > 0.2 ? origHEnd : origChord * 0.33);

      seg.p2 = subVec(seg.p3, scaleVec(tEnd, hEnd));

      if (endLock.continuity === 'G2') {
        // Exact G2 at t = 1:
        // kappa(1) = (2/3) * dot(p1 - p2, perpLeft(tEnd)) / hEnd^2
        // => dot(p1 - p2, nEnd) = 1.5 * kappa * hEnd^2
        const kappa = Number.isFinite(endLock.curvature)
          ? endLock.curvature
          : 0;
        let lat = 1.5 * kappa * hEnd * hEnd;
        const maxSafeLat = Math.max(1e4, 50 * Math.max(origChord, hEnd, 1));
        if (!Number.isFinite(lat)) {
          lat = 0;
        } else if (Math.abs(lat) > maxSafeLat) {
          if (Math.abs(kappa) > 1e-12) {
            const maxH = Math.sqrt(maxSafeLat / (1.5 * Math.abs(kappa)));
            hEnd = Math.max(HANDLE_EPS, Math.min(hEnd, maxH));
            seg.p2 = subVec(seg.p3, scaleVec(tEnd, hEnd));
            lat = 1.5 * kappa * hEnd * hEnd;
          }
          if (Math.abs(lat) > maxSafeLat) {
            lat = Math.sign(lat) * maxSafeLat;
          }
        }
        const rawAlong = dotVec(subVec(seg.p1, seg.p2), tEnd);
        const along = Number.isFinite(rawAlong) ? rawAlong : -origChord * 0.33;
        seg.p1 = addVec(
          seg.p2,
          addVec(scaleVec(tEnd, along), scaleVec(nEnd, lat)),
        );

        // Preserve internal G1 smoothness at interior knot without altering last seg
        if (n >= 2) {
          const prev = out[n - 2];
          const tIn = incomingTangentOfSeg(seg);
          const prevHandle = Math.max(HANDLE_EPS, distVec(prev.p3, prev.p2));
          prev.p3 = cloneVec(seg.p0);
          prev.p2 = subVec(prev.p3, scaleVec(tIn, prevHandle));
        }
      }
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Object Builders
// ---------------------------------------------------------------------------

export interface CreatePrimitiveObjectInput {
  id: string;
  name: string;
  spine: CubicBezier[];
  description?: string;
  tags?: string[];
  category?: string;
  extraStrokes?: PrimitiveExtraStroke[];
  penId?: PenStrategyId;
  inkColor?: string;
  direction?: 1 | -1;
  widthProfile?: Array<{ u: number; widthMm: number }>;
  envelopes?: StrokeEnvelopeSet;
  wobble?: Partial<WobbleConfig>;
  penOverrides?: Partial<PenParams>;
  divisionCount?: number;
  divisionMarginStart?: number;
  divisionMarginEnd?: number;
  stationSidePattern?: StationSidePattern;
  stationAngleOffsetDeg?: number;
  includeEntryOpening?: boolean;
  includeExitOpening?: boolean;
  entryContinuity?: Continuity;
  exitContinuity?: Continuity;
  stationContinuity?: Continuity;
  entryAllowedContinuities?: Continuity[];
  exitAllowedContinuities?: Continuity[];
  stationAllowedContinuities?: Continuity[];
  entryChannelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  exitChannelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  stationChannelContinuity?: Partial<
    Record<EnvelopeChannelId, EnvelopeContinuity>
  >;
  entryPenUp?: boolean;
  exitPenUp?: boolean;
  stationPenUp?: boolean;
  stationMaxConnections?: number;
  endpointMaxConnections?: number;
  stationTags?: string[];
  entryTags?: string[];
  exitTags?: string[];
  customOpenings?: PrimitiveCustomOpening[];
  openingOverrides?: Record<string, OpeningOverride>;
  variation?: Partial<InstanceVariationParams>;
  defaultSelector?: Partial<PortSelectorRule>;
  headBoundRadiusMm?: number;
  spineSource?: PrimitiveSpineSource;
  behaviors?: NodeBehaviorInstance[];
}

export function createPrimitiveObject(
  input: CreatePrimitiveObjectInput,
): PrimitiveObjectDef {
  return {
    id: input.id,
    name: input.name,
    kind: 'primitive',
    ...(input.description !== undefined
      ? { description: input.description }
      : {}),
    tags: input.tags ? [...input.tags] : ['primitive'],
    ...(input.category !== undefined ? { category: input.category } : {}),
    spine: cloneSpine(input.spine),
    ...(input.extraStrokes
      ? {
          extraStrokes: input.extraStrokes.map((es) => ({
            ...es,
            spine: cloneSpine(es.spine),
            ...(es.wobble ? { wobble: { ...es.wobble } } : {}),
            ...(es.penOverrides ? { penOverrides: { ...es.penOverrides } } : {}),
          })),
        }
      : {}),
    penId: input.penId ?? 's1-fineliner-308',
    inkColor: input.inkColor ?? '#1C2B22',
    direction: input.direction ?? 1,
    ...(input.widthProfile
      ? { widthProfile: input.widthProfile.map((w) => ({ ...w })) }
      : {}),
    ...(input.envelopes
      ? {
          envelopes: JSON.parse(
            JSON.stringify(input.envelopes),
          ) as StrokeEnvelopeSet,
        }
      : {}),
    ...(input.wobble ? { wobble: { ...input.wobble } } : {}),
    ...(input.penOverrides ? { penOverrides: { ...input.penOverrides } } : {}),
    divisionCount: Math.max(0, Math.floor(finiteOr(input.divisionCount, 3))),
    divisionMarginStart: clamp(finiteOr(input.divisionMarginStart, 0.12), 0, 0.49),
    divisionMarginEnd: clamp(finiteOr(input.divisionMarginEnd, 0.12), 0, 0.49),
    stationSidePattern: input.stationSidePattern ?? 'alternate-lr',
    stationAngleOffsetDeg: finiteOr(input.stationAngleOffsetDeg, 0),
    includeEntryOpening: input.includeEntryOpening ?? true,
    includeExitOpening: input.includeExitOpening ?? true,
    entryContinuity: input.entryContinuity ?? 'G2',
    exitContinuity: input.exitContinuity ?? 'G2',
    stationContinuity: input.stationContinuity ?? 'G1',
    ...(input.entryAllowedContinuities
      ? { entryAllowedContinuities: [...input.entryAllowedContinuities] }
      : {}),
    ...(input.exitAllowedContinuities
      ? { exitAllowedContinuities: [...input.exitAllowedContinuities] }
      : {}),
    ...(input.stationAllowedContinuities
      ? { stationAllowedContinuities: [...input.stationAllowedContinuities] }
      : {}),
    ...(input.entryChannelContinuity
      ? { entryChannelContinuity: { ...input.entryChannelContinuity } }
      : {}),
    ...(input.exitChannelContinuity
      ? { exitChannelContinuity: { ...input.exitChannelContinuity } }
      : {}),
    ...(input.stationChannelContinuity
      ? { stationChannelContinuity: { ...input.stationChannelContinuity } }
      : {}),
    entryPenUp: input.entryPenUp ?? false,
    exitPenUp: input.exitPenUp ?? false,
    stationPenUp: input.stationPenUp ?? false,
    stationMaxConnections: Math.max(
      1,
      Math.floor(finiteOr(input.stationMaxConnections, 1)),
    ),
    endpointMaxConnections: Math.max(
      1,
      Math.floor(finiteOr(input.endpointMaxConnections, 1)),
    ),
    stationTags: input.stationTags ? [...input.stationTags] : ['station'],
    entryTags: input.entryTags ? [...input.entryTags] : ['entry', 'endpoint'],
    exitTags: input.exitTags ? [...input.exitTags] : ['exit', 'endpoint'],
    ...(input.customOpenings
      ? {
          customOpenings: input.customOpenings.map((co) => ({
            ...co,
            ...(co.tags ? { tags: [...co.tags] } : {}),
            ...(co.pos ? { pos: cloneVec(co.pos) } : {}),
            ...(co.tangent ? { tangent: cloneVec(co.tangent) } : {}),
            ...(co.allowedContinuities
              ? { allowedContinuities: [...co.allowedContinuities] }
              : {}),
            ...(co.channelContinuity
              ? { channelContinuity: { ...co.channelContinuity } }
              : {}),
          })),
        }
      : {}),
    ...(input.openingOverrides
      ? {
          openingOverrides: JSON.parse(
            JSON.stringify(input.openingOverrides),
          ) as Record<string, OpeningOverride>,
        }
      : {}),
    variation: createDefaultVariationParams(input.variation),
    ...(input.defaultSelector
      ? { defaultSelector: createDefaultSelectorRule(input.defaultSelector) }
      : {}),
    ...(input.headBoundRadiusMm !== undefined
      ? { headBoundRadiusMm: Math.max(0, input.headBoundRadiusMm) }
      : {}),
    ...(input.spineSource && typeof input.spineSource.generatorId === 'string'
      ? {
          spineSource: {
            generatorId: input.spineSource.generatorId,
            params: { ...(input.spineSource.params ?? {}) },
          },
        }
      : {}),
    ...(Array.isArray(input.behaviors) && input.behaviors.length > 0
      ? {
          behaviors: input.behaviors.map((b) => ({
            id: String(b.id),
            behaviorId: String(b.behaviorId),
            enabled: b.enabled !== false,
            params: { ...(b.params ?? {}) },
          })),
        }
      : {}),
  };
}

export interface CreateCompositeObjectInput {
  id: string;
  name: string;
  description?: string;
  tags?: string[];
  category?: string;
  nodes: CompositeNodeDef[];
  rules?: CompositeAttachmentRule[];
  openingPromotion?: OpeningPromotionMode;
  promotedOpenings?: PromotedOpeningSpec[];
  openingOverrides?: Record<string, OpeningOverride>;
  variation?: Partial<InstanceVariationParams>;
  defaultSelector?: Partial<PortSelectorRule>;
}

function cloneConnectionChoice(
  choice: ConnectionObjectChoice,
): ConnectionObjectChoice {
  return {
    mode: choice.mode,
    candidates: choice.candidates.map((c) => ({
      objectId: c.objectId,
      weight: finiteOr(c.weight, 1),
      ...(c.minU !== undefined ? { minU: c.minU } : {}),
      ...(c.maxU !== undefined ? { maxU: c.maxU } : {}),
    })),
    ...(choice.seedOffset !== undefined ? { seedOffset: choice.seedOffset } : {}),
  };
}

export function createCompositeObject(
  input: CreateCompositeObjectInput,
): CompositeObjectDef {
  return {
    id: input.id,
    name: input.name,
    kind: 'composite',
    ...(input.description !== undefined
      ? { description: input.description }
      : {}),
    tags: input.tags ? [...input.tags] : ['composite'],
    ...(input.category !== undefined ? { category: input.category } : {}),
    nodes: input.nodes.map((node) => ({
      ...node,
      ...(node.attachTo
        ? {
            attachTo: {
              ...node.attachTo,
              ...(node.attachTo.selector
                ? { selector: createDefaultSelectorRule(node.attachTo.selector) }
                : {}),
              ...(node.attachTo.choice
                ? { choice: cloneConnectionChoice(node.attachTo.choice) }
                : {}),
              ...(node.attachTo.channelContinuity
                ? { channelContinuity: { ...node.attachTo.channelContinuity } }
                : {}),
            },
          }
        : {}),
      ...(node.offsetMm ? { offsetMm: cloneVec(node.offsetMm) } : {}),
      ...(node.variation
        ? {
            variation: JSON.parse(
              JSON.stringify(node.variation),
            ) as Partial<InstanceVariationParams>,
          }
        : {}),
    })),
    rules: (input.rules ?? []).map((rule) => ({
      ...rule,
      selector: createDefaultSelectorRule(rule.selector),
      ...(rule.choice ? { choice: cloneConnectionChoice(rule.choice) } : {}),
      ...(rule.channelContinuity
        ? { channelContinuity: { ...rule.channelContinuity } }
        : {}),
      ...(rule.variation
        ? {
            variation: JSON.parse(
              JSON.stringify(rule.variation),
            ) as Partial<InstanceVariationParams>,
          }
        : {}),
    })),
    openingPromotion: input.openingPromotion ?? 'auto-unoccupied',
    ...(input.promotedOpenings
      ? {
          promotedOpenings: input.promotedOpenings.map((po) => ({
            ...po,
            ...(po.tags ? { tags: [...po.tags] } : {}),
            ...(po.allowedContinuities
              ? { allowedContinuities: [...po.allowedContinuities] }
              : {}),
            ...(po.channelContinuity
              ? { channelContinuity: { ...po.channelContinuity } }
              : {}),
          })),
        }
      : {}),
    ...(input.openingOverrides
      ? {
          openingOverrides: JSON.parse(
            JSON.stringify(input.openingOverrides),
          ) as Record<string, OpeningOverride>,
        }
      : {}),
    variation: createDefaultVariationParams(input.variation),
    ...(input.defaultSelector
      ? { defaultSelector: createDefaultSelectorRule(input.defaultSelector) }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Cycle Detection
// ---------------------------------------------------------------------------

/**
 * Returns `true` if adding `candidateChildId` inside `compositeId` would
 * introduce a circular dependency cycle in `library`.
 */
export function wouldCreateCycle(
  library: ObjectLibrary,
  compositeId: string,
  candidateChildId: string,
): boolean {
  if (!compositeId || !candidateChildId) return false;
  if (compositeId === candidateChildId) return true;

  const visited = new Set<string>();
  const stack: string[] = [candidateChildId];

  const pushCandidate = (id: string | null | undefined): boolean => {
    if (!id) return false;
    if (id === compositeId) return true;
    if (!visited.has(id)) stack.push(id);
    return false;
  };

  while (stack.length > 0) {
    const currId = stack.pop()!;
    if (currId === compositeId) return true;
    if (visited.has(currId)) continue;
    visited.add(currId);

    const def = library[currId];
    if (!def || def.kind !== 'composite') continue;

    for (let i = 0; i < def.nodes.length; i++) {
      const n = def.nodes[i];
      if (n.enabled === false) continue;
      if (pushCandidate(n.objectId)) return true;
      const choiceCands = n.attachTo?.choice?.candidates;
      if (choiceCands) {
        for (let c = 0; c < choiceCands.length; c++) {
          if (pushCandidate(choiceCands[c].objectId)) return true;
        }
      }
    }
    for (let i = 0; i < def.rules.length; i++) {
      const r = def.rules[i];
      if (r.enabled === false) continue;
      if (pushCandidate(r.childObjectId)) return true;
      const choiceCands = r.choice?.candidates;
      if (choiceCands) {
        for (let c = 0; c < choiceCands.length; c++) {
          if (pushCandidate(choiceCands[c].objectId)) return true;
        }
      }
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Parametric / Random Object Choice at Connections
// ---------------------------------------------------------------------------

function pickWeightedCandidate(
  candidates: readonly ConnectionObjectCandidate[],
  seed: string | number,
  instancePath: string,
  matchIndex: number,
  seedOffset: number,
): string | null {
  let totalWeight = 0;
  for (let i = 0; i < candidates.length; i++) {
    const w = finiteOr(candidates[i].weight, 0);
    if (w > 0) totalWeight += w;
  }
  if (totalWeight <= 0) return null;

  const h = hashSeed(
    `${String(seed)}|${instancePath}|${matchIndex}|${seedOffset}`,
  );
  const r = mulberry32(h)() * totalWeight;

  let acc = 0;
  let lastPositive: ConnectionObjectCandidate | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const w = finiteOr(candidates[i].weight, 0);
    if (w <= 0) continue;
    lastPositive = candidates[i];
    acc += w;
    if (r < acc) {
      return candidates[i].objectId;
    }
  }
  return lastPositive ? lastPositive.objectId : null;
}

/**
 * Deterministically resolves which child object ID (or `null` to skip and leave
 * the opening unoccupied) should be instantiated at a matched connection opening.
 */
export function resolveConnectionChoice(
  choice: ConnectionObjectChoice | undefined,
  ctx: ResolveConnectionChoiceContext,
): string | null {
  if (!choice || !Array.isArray(choice.candidates) || choice.candidates.length === 0) {
    return ctx.fallbackObjectId ?? null;
  }

  const matchIdx = Math.floor(finiteOr(ctx.matchIndex, 0));
  const seedVal: string | number = ctx.seed ?? 'choice';

  const uEff =
    ctx.u !== undefined && Number.isFinite(ctx.u)
      ? clamp(ctx.u, 0, 1)
      : ctx.totalMatches !== undefined && ctx.totalMatches > 1
        ? clamp(matchIdx / (ctx.totalMatches - 1), 0, 1)
        : 0.5;

  const inUWindow = (c: ConnectionObjectCandidate): boolean => {
    const minOk =
      c.minU === undefined || !Number.isFinite(c.minU) || uEff >= c.minU - 1e-12;
    const maxOk =
      c.maxU === undefined || !Number.isFinite(c.maxU) || uEff <= c.maxU + 1e-12;
    return minOk && maxOk;
  };

  const seedOffset = finiteOr(choice.seedOffset, 0);
  const pathKey = ctx.instancePath ?? 'choice';

  switch (choice.mode) {
    case 'single': {
      const eligible = choice.candidates.filter(inUWindow);
      if (eligible.length === 0) return null;
      return eligible[0].objectId;
    }

    case 'cycle': {
      const eligible = choice.candidates.filter(inUWindow);
      if (eligible.length === 0) return null;
      const idx =
        ((matchIdx % eligible.length) + eligible.length) % eligible.length;
      return eligible[idx].objectId;
    }

    case 'by-progress': {
      const hasExplicitWindows = choice.candidates.some(
        (c) =>
          (c.minU !== undefined && Number.isFinite(c.minU)) ||
          (c.maxU !== undefined && Number.isFinite(c.maxU)),
      );

      if (hasExplicitWindows) {
        const matched = choice.candidates.filter(inUWindow);
        if (matched.length === 0) return null;
        if (matched.length === 1) return matched[0].objectId;

        // Clean half-open tie-breaker when adjacent bands touch at c.maxU === uEff === next.minU
        const interiorMatch = matched.filter((c) => {
          const lo = c.minU !== undefined && Number.isFinite(c.minU) ? c.minU : 0;
          const hi = c.maxU !== undefined && Number.isFinite(c.maxU) ? c.maxU : 1;
          return uEff >= lo - 1e-12 && (uEff < hi - 1e-12 || hi >= 1 - 1e-12);
        });
        if (interiorMatch.length === 1) return interiorMatch[0].objectId;

        const pool = interiorMatch.length > 0 ? interiorMatch : matched;
        return pickWeightedCandidate(
          pool,
          seedVal,
          pathKey,
          matchIdx,
          seedOffset,
        );
      }

      // Implicit weight-proportional progress bands across [0, 1]
      const cands = choice.candidates;
      let totalWeight = 0;
      for (let i = 0; i < cands.length; i++) {
        const w = finiteOr(cands[i].weight, 0);
        if (w > 0) totalWeight += w;
      }
      if (totalWeight <= 0) {
        const idx = Math.min(cands.length - 1, Math.floor(uEff * cands.length));
        return cands[idx].objectId;
      }
      const target = uEff * totalWeight;
      let acc = 0;
      let lastPositive: ConnectionObjectCandidate | null = null;
      for (let i = 0; i < cands.length; i++) {
        const w = finiteOr(cands[i].weight, 0);
        if (w <= 0) continue;
        lastPositive = cands[i];
        acc += w;
        if (target < acc || i === cands.length - 1) {
          return cands[i].objectId;
        }
      }
      return lastPositive ? lastPositive.objectId : null;
    }

    case 'weighted-random': {
      const eligible = choice.candidates.filter(inUWindow);
      if (eligible.length === 0) return null;
      return pickWeightedCandidate(
        eligible,
        seedVal,
        pathKey,
        matchIdx,
        seedOffset,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Declarative Port Selector Matching
// ---------------------------------------------------------------------------

function isOpeningOccupied(o: OpeningMatchCandidate): boolean {
  if (o.occupied === true) return true;
  if (o.maxConnections <= 0) return true;
  if (o.connectionCount !== undefined && o.connectionCount >= o.maxConnections) {
    return true;
  }
  return false;
}

/**
 * Evaluates a `PortSelectorRule` against a list of candidate openings.
 * Used both for interactive UI port highlighting (`mode: 'manual-filter'`)
 * and automatic composite attachment expansion (`mode: 'auto-populate'`).
 */
export function matchOpenings<T extends OpeningMatchCandidate>(
  openings: readonly T[],
  selector?: Partial<PortSelectorRule>,
): T[] {
  let pool = openings.filter((o) => o.exposed !== false);
  if (!selector) {
    return pool;
  }

  if (selector.onlyUnoccupied === true) {
    pool = pool.filter((o) => !isOpeningOccupied(o));
  }

  if (selector.roleFilter && selector.roleFilter !== 'any') {
    const role = selector.roleFilter;
    pool = pool.filter((o) => o.role === role);
  }

  if (selector.sideFilter && selector.sideFilter !== 'any') {
    const side = selector.sideFilter;
    pool = pool.filter((o) => o.side === side);
  }

  if (selector.requiredTags && selector.requiredTags.length > 0) {
    const reqTags = selector.requiredTags;
    pool = pool.filter((o) => reqTags.every((t) => o.tags.includes(t)));
  }

  if (selector.requiredContinuity && selector.requiredContinuity !== 'any') {
    const reqCont = selector.requiredContinuity;
    pool = pool.filter(
      (o) =>
        o.continuity === reqCont ||
        (Array.isArray(o.allowedContinuities) &&
          o.allowedContinuities.includes(reqCont)),
    );
  }

  if (selector.positionFilter && selector.positionFilter !== 'any') {
    if (pool.length === 0) return [];
    switch (selector.positionFilter) {
      case 'first':
        pool = [pool[0]];
        break;
      case 'last':
        pool = [pool[pool.length - 1]];
        break;
      case 'interior':
        pool = pool.length > 2 ? pool.slice(1, -1) : [];
        break;
    }
  }

  if (selector.parity && selector.parity !== 'any') {
    if (selector.parity === 'even') {
      pool = pool.filter((o) => o.index % 2 === 0);
    } else if (selector.parity === 'odd') {
      pool = pool.filter((o) => o.index % 2 === 1);
    }
  }

  if (selector.indexList && selector.indexList.length > 0) {
    const allowed = new Set<number>(selector.indexList);
    pool = pool.filter((o) => allowed.has(o.index));
  }

  return pool;
}

// ---------------------------------------------------------------------------
// Opening Overrides & Primitive Opening Derivation
// ---------------------------------------------------------------------------

function applyOpeningOverride(
  opening: EvaluatedOpening,
  override?: OpeningOverride,
): void {
  if (!override) return;
  if (override.label !== undefined) opening.label = override.label;
  if (override.role !== undefined) opening.role = override.role;
  if (override.tags !== undefined) opening.tags = [...override.tags];
  if (override.addTags && override.addTags.length > 0) {
    for (const tag of override.addTags) {
      if (!opening.tags.includes(tag)) opening.tags.push(tag);
    }
  }
  if (override.removeTags && override.removeTags.length > 0) {
    const rem = new Set(override.removeTags);
    opening.tags = opening.tags.filter((t) => !rem.has(t));
  }
  if (override.side !== undefined) opening.side = override.side;
  if (override.continuity !== undefined) opening.continuity = override.continuity;
  if (override.allowedContinuities !== undefined) {
    opening.allowedContinuities = [...override.allowedContinuities];
  }
  if (override.channelContinuity !== undefined) {
    opening.channelContinuity = {
      ...(opening.channelContinuity ?? {}),
      ...override.channelContinuity,
    };
  }
  if (override.penUp !== undefined) opening.penUp = override.penUp;
  if (override.angleOffsetDeg !== undefined) {
    opening.angleOffsetDeg = override.angleOffsetDeg;
  }
  if (override.maxConnections !== undefined) {
    opening.maxConnections = Math.max(0, Math.floor(override.maxConnections));
    opening.occupied = opening.connectionCount >= opening.maxConnections;
  }
  if (override.exposed !== undefined) opening.exposed = override.exposed;
}

function lookupOpeningOverride(
  overrides: Record<string, OpeningOverride> | undefined,
  opening: EvaluatedOpening,
): OpeningOverride | undefined {
  if (!overrides) return undefined;
  return (
    overrides[opening.id] ??
    overrides[opening.sourceOpeningId] ??
    overrides[String(opening.index)] ??
    overrides[`#${opening.index}`]
  );
}

function resolveStationSide(
  pattern: StationSidePattern,
  zeroBasedIdx: number,
): OpeningSide {
  switch (pattern) {
    case 'center':
      return 'center';
    case 'left':
      return 'left';
    case 'right':
      return 'right';
    case 'alternate-lr':
      return zeroBasedIdx % 2 === 0 ? 'left' : 'right';
    case 'alternate-rl':
      return zeroBasedIdx % 2 === 0 ? 'right' : 'left';
  }
}

function resolveStationAngleOffset(
  baseDeg: number,
  side: OpeningSide,
): number {
  if (!Number.isFinite(baseDeg) || baseDeg === 0) return 0;
  if (side === 'left') return Math.abs(baseDeg);
  if (side === 'right') return -Math.abs(baseDeg);
  return baseDeg;
}

function derivePrimitiveOpenings(
  prim: PrimitiveObjectDef,
  worldSpine: CubicBezier[],
  instancePath: string,
  strokeId: string,
  includeUnexposed: boolean,
): EvaluatedOpening[] {
  const openings: EvaluatedOpening[] = [];
  if (worldSpine.length === 0) return openings;

  const lut = buildSpineArcLut(worldSpine);

  // 1. Stations derived non-destructively along the Bézier spine via dividePureSpine
  if (prim.divisionCount > 0) {
    const stations = dividePureSpine(
      worldSpine,
      prim.divisionCount,
      prim.divisionMarginStart,
      prim.divisionMarginEnd,
    );
    for (let i = 0; i < stations.length; i++) {
      const sample = stations[i];
      const side = resolveStationSide(prim.stationSidePattern, i);
      const angleOffsetDeg = resolveStationAngleOffset(
        prim.stationAngleOffsetDeg,
        side,
      );
      const opening: EvaluatedOpening = {
        id: `station-${i + 1}`,
        index: i + 1,
        label: `#${i + 1}`,
        role: 'station',
        tags: [...prim.stationTags],
        side,
        u: sample.u,
        continuity: prim.stationContinuity,
        ...(prim.stationAllowedContinuities
          ? { allowedContinuities: [...prim.stationAllowedContinuities] }
          : {}),
        ...(prim.stationChannelContinuity
          ? { channelContinuity: { ...prim.stationChannelContinuity } }
          : {}),
        penUp: prim.stationPenUp,
        angleOffsetDeg,
        maxConnections: prim.stationMaxConnections,
        exposed: true,
        pos: cloneVec(sample.pos),
        tangent: normVec(sample.tangent),
        normal: perpLeft(normVec(sample.tangent)),
        curvature: sample.curvature,
        heightClass: 'free',
        connectionCount: 0,
        occupied: false,
        ownerInstancePath: instancePath,
        sourceOpeningId: `station-${i + 1}`,
        originObjectId: prim.id,
        strokeId,
        isPrimaryTrunk: true,
      };
      openings.push(opening);
    }
  }

  // 2. Custom openings
  if (prim.customOpenings && prim.customOpenings.length > 0) {
    for (let i = 0; i < prim.customOpenings.length; i++) {
      const co = prim.customOpenings[i];
      let pos: Vec2;
      let tangent: Vec2;
      let curvature = finiteOr(co.curvature, 0);
      let u = co.u;

      if (co.u !== undefined && Number.isFinite(co.u)) {
        const clampedU = clamp(co.u, 0, 1);
        const sample = evalSpineAtArcLength(
          worldSpine,
          lut,
          clampedU * lut.totalLen,
        );
        pos = cloneVec(sample.pos);
        tangent = normVec(sample.tangent);
        curvature = sample.curvature;
        u = clampedU;
      } else {
        pos = co.pos ? cloneVec(co.pos) : cloneVec(worldSpine[0].p0);
        tangent = co.tangent
          ? normVec(co.tangent)
          : incomingTangentOfSeg(worldSpine[0]);
      }

      const idx = openings.length + 1;
      openings.push({
        id: co.id,
        index: idx,
        label: co.label,
        role: co.role ?? 'custom',
        tags: co.tags ? [...co.tags] : ['custom'],
        side: co.side ?? 'center',
        ...(u !== undefined ? { u } : {}),
        continuity: co.continuity ?? prim.stationContinuity,
        ...(co.allowedContinuities
          ? { allowedContinuities: [...co.allowedContinuities] }
          : {}),
        ...(co.channelContinuity
          ? { channelContinuity: { ...co.channelContinuity } }
          : {}),
        penUp: co.penUp ?? false,
        angleOffsetDeg: finiteOr(co.angleOffsetDeg, 0),
        maxConnections: Math.max(1, Math.floor(finiteOr(co.maxConnections, 1))),
        exposed: co.exposed ?? true,
        pos,
        tangent,
        normal: perpLeft(tangent),
        curvature,
        heightClass: 'free',
        connectionCount: 0,
        occupied: false,
        ownerInstancePath: instancePath,
        sourceOpeningId: co.id,
        originObjectId: prim.id,
        strokeId,
        isPrimaryTrunk: true,
      });
    }
  }

  // 3. Entry endpoint
  if (prim.includeEntryOpening) {
    const first = worldSpine[0];
    const tIn = incomingTangentOfSeg(first);
    const idx = openings.length + 1;
    openings.push({
      id: 'entry',
      index: idx,
      label: 'Entry',
      role: 'entry',
      tags: [...prim.entryTags],
      side: 'center',
      u: 0,
      continuity: prim.entryContinuity,
      ...(prim.entryAllowedContinuities
        ? { allowedContinuities: [...prim.entryAllowedContinuities] }
        : {}),
      ...(prim.entryChannelContinuity
        ? { channelContinuity: { ...prim.entryChannelContinuity } }
        : {}),
      penUp: prim.entryPenUp,
      angleOffsetDeg: 0,
      maxConnections: prim.endpointMaxConnections,
      exposed: true,
      pos: cloneVec(first.p0),
      tangent: tIn,
      normal: perpLeft(tIn),
      curvature: evalCubicCurvature(first, 0),
      heightClass: 'free',
      handleLenMm: distVec(first.p1, first.p0),
      connectionCount: 0,
      occupied: false,
      ownerInstancePath: instancePath,
      sourceOpeningId: 'entry',
      originObjectId: prim.id,
      strokeId,
      isPrimaryTrunk: true,
    });
  }

  // 4. Exit endpoint
  if (prim.includeExitOpening) {
    const last = worldSpine[worldSpine.length - 1];
    const tOut = outgoingTangentOfSeg(last);
    const idx = openings.length + 1;
    openings.push({
      id: 'exit',
      index: idx,
      label: 'Exit',
      role: 'exit',
      tags: [...prim.exitTags],
      side: 'center',
      u: 1,
      continuity: prim.exitContinuity,
      ...(prim.exitAllowedContinuities
        ? { allowedContinuities: [...prim.exitAllowedContinuities] }
        : {}),
      ...(prim.exitChannelContinuity
        ? { channelContinuity: { ...prim.exitChannelContinuity } }
        : {}),
      penUp: prim.exitPenUp,
      angleOffsetDeg: 0,
      maxConnections: prim.endpointMaxConnections,
      exposed: true,
      pos: cloneVec(last.p3),
      tangent: tOut,
      normal: perpLeft(tOut),
      curvature: evalCubicCurvature(last, 1),
      heightClass: 'free',
      handleLenMm: distVec(last.p3, last.p2),
      connectionCount: 0,
      occupied: false,
      ownerInstancePath: instancePath,
      sourceOpeningId: 'exit',
      originObjectId: prim.id,
      strokeId,
      isPrimaryTrunk: true,
    });
  }

  // Apply per-opening overrides (rename/hide/retag/override continuity)
  for (let i = 0; i < openings.length; i++) {
    const ov = lookupOpeningOverride(prim.openingOverrides, openings[i]);
    applyOpeningOverride(openings[i], ov);
  }

  // Re-index exposed openings contiguously 1..N
  const visible = includeUnexposed
    ? openings
    : openings.filter((o) => o.exposed !== false);
  let nextIdx = 1;
  for (let i = 0; i < visible.length; i++) {
    if (visible[i].exposed !== false) {
      visible[i].index = nextIdx++;
    }
  }
  return visible;
}

// ---------------------------------------------------------------------------
// Width-scale Envelope Helper
// ---------------------------------------------------------------------------

function applyWidthScaleToStrokeData(
  baseWidthProfile: Array<{ u: number; widthMm: number }> | undefined,
  baseEnvelopes: StrokeEnvelopeSet | undefined,
  widthScale: number,
): {
  widthProfile?: Array<{ u: number; widthMm: number }>;
  envelopes?: StrokeEnvelopeSet;
} {
  const widthProfile = baseWidthProfile
    ? baseWidthProfile.map((w) => ({
        u: w.u,
        widthMm: w.widthMm * widthScale,
      }))
    : undefined;

  let envelopes = baseEnvelopes
    ? (JSON.parse(JSON.stringify(baseEnvelopes)) as StrokeEnvelopeSet)
    : undefined;

  if (Math.abs(widthScale - 1.0) > 1e-6) {
    const wMeta = ENVELOPE_CHANNEL_META.width;
    const clampedScale = clamp(widthScale, wMeta.min, wMeta.max);
    if (!envelopes) {
      envelopes = {
        channels: {
          width: {
            channel: 'width',
            mode: 'manual',
            mix: 1,
            knots: [
              { u: 0, v: clampedScale },
              { u: 1, v: clampedScale },
            ],
          },
        },
      };
    } else if (envelopes.channels.width) {
      const wEnv = envelopes.channels.width;
      wEnv.knots = wEnv.knots.map((k) => ({
        ...k,
        v: clamp(k.v * widthScale, wMeta.min, wMeta.max),
      }));
      if (wEnv.procedural) {
        if (wEnv.procedural.startVal !== undefined) {
          wEnv.procedural.startVal = clamp(
            wEnv.procedural.startVal * widthScale,
            wMeta.min,
            wMeta.max,
          );
        }
        if (wEnv.procedural.endVal !== undefined) {
          wEnv.procedural.endVal = clamp(
            wEnv.procedural.endVal * widthScale,
            wMeta.min,
            wMeta.max,
          );
        }
        if (wEnv.procedural.peakVal !== undefined) {
          wEnv.procedural.peakVal = clamp(
            wEnv.procedural.peakVal * widthScale,
            wMeta.min,
            wMeta.max,
          );
        }
      }
    } else {
      envelopes.channels.width = {
        channel: 'width',
        mode: 'manual',
        mix: 1,
        knots: [
          { u: 0, v: clampedScale },
          { u: 1, v: clampedScale },
        ],
      };
    }
  }

  return { widthProfile, envelopes };
}

// ---------------------------------------------------------------------------
// Internal Recursive Evaluator
// ---------------------------------------------------------------------------

interface EvalContext {
  library: ObjectLibrary;
  seed: string | number;
  maxDepth: number;
  maxStrokes: number;
  penIdOverride?: PenStrategyId;
  inkColorOverride?: string;
  continuityOverride?: Continuity;
  includeUnexposedOpenings: boolean;
  strokeCounter: number;
  connectionCounter: number;
  warnings: string[];
  reportedCycles: Set<string>;
  strokeLimitWarned: boolean;
}

interface SubEvalOutput {
  strokes: Stroke[];
  openings: EvaluatedOpening[];
  instances: EvaluatedInstance[];
  connections: EvaluatedConnection[];
  headBounds: Array<{
    center: Vec2;
    radiusMm: number;
    label?: string;
    collided?: boolean;
  }>;
  boundsMm: { x: number; y: number; width: number; height: number } | null;
}

interface SubEvalPlacement {
  targetSocket?: SocketFrame & { handleLenMm?: number };
  sourceOpeningRole: 'entry' | 'exit';
  sourceOpeningId?: string;
  continuity?: Continuity;
  penUp: boolean;
  angleOffsetDeg: number;
  offsetMm?: Vec2;
  rotationDeg?: number;
  parentScale: number;
  variationOverride?: Partial<InstanceVariationParams>;
  penIdOverride?: PenStrategyId;
  inkColorOverride?: string;
  nodeId: string;
  matchIndex: number;
  parentInstancePath?: string;
}

function emptySubEval(): SubEvalOutput {
  return {
    strokes: [],
    openings: [],
    instances: [],
    connections: [],
    headBounds: [],
    boundsMm: null,
  };
}

function findOpeningOnList(
  openings: readonly EvaluatedOpening[],
  spec: {
    openingId?: string;
    openingIndex?: number;
    openingRole?: OpeningRole;
  },
): EvaluatedOpening | undefined {
  if (spec.openingId) {
    const byId = openings.find((o) => o.id === spec.openingId);
    if (byId) return byId;
    const bySrc = openings.find((o) => o.sourceOpeningId === spec.openingId);
    if (bySrc) return bySrc;
  }
  if (spec.openingIndex !== undefined) {
    const byIdx = openings.find((o) => o.index === spec.openingIndex);
    if (byIdx) return byIdx;
  }
  if (spec.openingRole) {
    // Prefer primary trunk opening of that role so multi-level chains connect trunk-to-trunk
    const primary = openings.find(
      (o) => o.role === spec.openingRole && o.isPrimaryTrunk !== false,
    );
    if (primary) return primary;
    const anyRole = openings.find((o) => o.role === spec.openingRole);
    if (anyRole) return anyRole;
  }
  return undefined;
}

function rigidTransformSubEval(
  sub: SubEvalOutput,
  fromOrigin: Vec2,
  toOrigin: Vec2,
  rotRad: number,
  scale = 1,
): void {
  const xformPt = (p: Vec2): Vec2 =>
    transformPointRigid(p, fromOrigin, toOrigin, rotRad, scale);
  const xformDir = (d: Vec2): Vec2 =>
    Math.abs(rotRad) > 1e-15 ? normVec(rotVec(d, rotRad)) : normVec(d);

  let newBounds: { x: number; y: number; width: number; height: number } | null =
    null;

  for (const stroke of sub.strokes) {
    stroke.spine = transformSpineRigid(
      stroke.spine,
      fromOrigin,
      toOrigin,
      rotRad,
      scale,
    );
    if (stroke.spine.length > 0) {
      newBounds = mergeBounds(newBounds, computeSpineBounds(stroke.spine));
    }
  }

  for (const op of sub.openings) {
    op.pos = xformPt(op.pos);
    op.tangent = xformDir(op.tangent);
    op.normal = perpLeft(op.tangent);
    if (scale !== 1 && scale > 1e-9) {
      op.curvature = op.curvature / scale;
      if (op.handleLenMm !== undefined) op.handleLenMm *= scale;
    }
  }

  for (const inst of sub.instances) {
    inst.originPos = xformPt(inst.originPos);
    // Recompute instance bounds from its transformed strokes
    let ib: { x: number; y: number; width: number; height: number } | null =
      null;
    for (const sid of inst.strokeIds) {
      const s = sub.strokes.find((st) => st.id === sid);
      if (s && s.spine.length > 0) {
        ib = mergeBounds(ib, computeSpineBounds(s.spine));
      }
    }
    inst.boundsMm = ib ?? { x: inst.originPos.x, y: inst.originPos.y, width: 0, height: 0 };
  }

  for (const conn of sub.connections) {
    conn.pos = xformPt(conn.pos);
    conn.parentTangent = xformDir(conn.parentTangent);
    conn.childTangent = xformDir(conn.childTangent);
  }

  for (const hb of sub.headBounds) {
    hb.center = xformPt(hb.center);
    hb.radiusMm *= scale;
    newBounds = includePointInBounds(newBounds, hb.center, hb.radiusMm);
  }

  sub.boundsMm = newBounds;
}

function spineIsFinite(spine: CubicBezier[]): boolean {
  for (const seg of spine) {
    for (const p of [seg.p0, seg.p1, seg.p2, seg.p3]) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    }
  }
  return true;
}

/**
 * Runs the line's behaviour steps on its placed spine. The end the line is
 * attached by (its start, or its end when it hangs from its exit) is put back
 * exactly where it was, so a behaviour can bend or warp the line but cannot
 * detach it. A step that returns an empty or non-finite line is discarded with
 * a warning and the line keeps the shape it had before the steps.
 */
function applyLineBehaviors(
  prim: PrimitiveObjectDef,
  spine: CubicBezier[],
  ctx: EvalContext,
  instancePath: string,
  instanceIndex: number,
  attachedByExit: boolean,
): CubicBezier[] {
  if (spine.length === 0 || !prim.behaviors) return spine;
  const anchorBefore = attachedByExit
    ? spine[spine.length - 1].p3
    : spine[0].p0;

  let out;
  try {
    out = applyNodeBehaviorChain(
      createNodeBehaviorContext({
        nodeId: prim.id,
        seed: `${String(ctx.seed)}|${instancePath}|behaviors`,
        instanceIndex,
        spine,
        lockedSockets: { entry: !attachedByExit, exit: attachedByExit },
        continuity: { entry: prim.entryContinuity, exit: prim.exitContinuity },
      }),
      prim.behaviors,
    );
  } catch (err) {
    ctx.warnings.push(
      `Behaviours of "${prim.name}" failed at "${instancePath}": ${
        err instanceof Error ? err.message : String(err)
      }; the line keeps its shape.`,
    );
    return spine;
  }

  for (const w of out.warnings) {
    const msg = `${prim.name}: ${w}`;
    if (!ctx.warnings.includes(msg)) ctx.warnings.push(msg);
  }

  if (out.spine.length === 0 || !spineIsFinite(out.spine)) {
    const msg = `Behaviours of "${prim.name}" returned an empty or non-finite line; the line keeps its shape.`;
    if (!ctx.warnings.includes(msg)) ctx.warnings.push(msg);
    return spine;
  }

  const anchorAfter = attachedByExit
    ? out.spine[out.spine.length - 1].p3
    : out.spine[0].p0;
  const dx = anchorBefore.x - anchorAfter.x;
  const dy = anchorBefore.y - anchorAfter.y;
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return out.spine;
  const shift = (p: Vec2): Vec2 => ({ x: p.x + dx, y: p.y + dy });
  return out.spine.map((seg) => ({
    p0: shift(seg.p0),
    p1: shift(seg.p1),
    p2: shift(seg.p2),
    p3: shift(seg.p3),
  }));
}

function evalPrimitiveInstance(
  prim: PrimitiveObjectDef,
  ctx: EvalContext,
  instancePath: string,
  depth: number,
  placement: SubEvalPlacement,
): SubEvalOutput {
  if (ctx.strokeCounter >= ctx.maxStrokes) {
    if (!ctx.strokeLimitWarned) {
      ctx.strokeLimitWarned = true;
      ctx.warnings.push(
        `Max stroke budget (${ctx.maxStrokes}) reached at "${instancePath}"; remaining geometry truncated.`,
      );
    }
    return emptySubEval();
  }

  const mergedVar = mergeVariationParams(
    prim.variation,
    placement.variationOverride,
  );
  const resolved = resolveInstanceVariation(
    mergedVar,
    ctx.seed,
    instancePath,
    placement.matchIndex,
  );

  // Strict 1:1 default: parentScale (1.0) * resolved.scale (1.0) === 1.0
  const cumulativeScale = placement.parentScale * resolved.scale;

  // 1. Local shape variation (scale, lengthScale, bendDeg)
  let spine = applyLocalShapeVariation(
    prim.spine,
    cumulativeScale,
    resolved.lengthScale,
    resolved.bendDeg,
    resolved.sideScale,
  );

  let extraSpines: CubicBezier[][] = (prim.extraStrokes ?? []).map((es) =>
    applyLocalShapeVariation(
      es.spine,
      cumulativeScale,
      resolved.lengthScale,
      resolved.bendDeg,
      resolved.sideScale,
    ),
  );

  // 2. Align to target socket (or root offset/rotation)
  let startLock: SocketLock | undefined;
  let endLock: SocketLock | undefined;

  if (spine.length > 0) {
    if (placement.targetSocket) {
      const target = placement.targetSocket;
      const tDir = normVec(target.tangent);
      const desiredAttachDir = rotVec(tDir, placement.angleOffsetDeg * DEG_TO_RAD);

      let srcPos: Vec2;
      let srcTan: Vec2;
      if (placement.sourceOpeningRole === 'exit') {
        const last = spine[spine.length - 1];
        srcPos = cloneVec(last.p3);
        srcTan = outgoingTangentOfSeg(last);
      } else {
        const first = spine[0];
        srcPos = cloneVec(first.p0);
        srcTan = incomingTangentOfSeg(first);
      }

      const rotRad =
        Math.atan2(desiredAttachDir.y, desiredAttachDir.x) -
        Math.atan2(srcTan.y, srcTan.x);

      spine = transformSpineRigid(spine, srcPos, target.pos, rotRad, 1);
      extraSpines = extraSpines.map((es) =>
        transformSpineRigid(es, srcPos, target.pos, rotRad, 1),
      );

      if (!placement.penUp) {
        const effCont: Continuity =
          ctx.continuityOverride ??
          placement.continuity ??
          (placement.sourceOpeningRole === 'exit'
            ? prim.exitContinuity
            : prim.entryContinuity);
        const lock: SocketLock = {
          pos: cloneVec(target.pos),
          tangent: tDir,
          curvature: finiteOr(target.curvature, 0),
          handleLenMm: target.handleLenMm,
          continuity: effCont,
        };
        if (placement.sourceOpeningRole === 'exit') {
          endLock = lock;
        } else {
          startLock = lock;
        }
      }
    } else if (placement.offsetMm || placement.rotationDeg) {
      const offset = placement.offsetMm ?? { x: 0, y: 0 };
      const rotRad = finiteOr(placement.rotationDeg, 0) * DEG_TO_RAD;
      const localOrigin = cloneVec(spine[0].p0);
      const destOrigin = addVec(localOrigin, offset);
      spine = transformSpineRigid(spine, localOrigin, destOrigin, rotRad, 1);
      extraSpines = extraSpines.map((es) =>
        transformSpineRigid(es, localOrigin, destOrigin, rotRad, 1),
      );
    }

    // 3. Per-instance interior control-point wobble (strictly pinning connected sockets)
    if (resolved.controlPointWobbleMm > 1e-9) {
      spine = applyControlPointWobble(
        spine,
        resolved.controlPointWobbleMm,
        ctx.seed,
        instancePath,
        placement.matchIndex,
        startLock !== undefined,
        endLock !== undefined,
      );
    }

    // 3b. Node behaviours of the line (open `NodeBehaviorRegistry`), in sheet
    //     coordinates. The attached end never moves: the joint stays where it is.
    if (prim.behaviors && prim.behaviors.some((b) => b && b.enabled !== false)) {
      spine = applyLineBehaviors(
        prim,
        spine,
        ctx,
        instancePath,
        placement.matchIndex,
        placement.sourceOpeningRole === 'exit',
      );
    }

    // 4. Enforce exact G0/G1/C1/G2 continuity on locked endpoints AFTER wobble
    if (startLock || endLock) {
      spine = enforceEndpointLocks(spine, startLock, endLock);
    }
  }

  // 5. Build primary Stroke (and any extra strokes)
  const strokes: Stroke[] = [];
  const strokeIds: string[] = [];
  const primaryStrokeId = `${instancePath}:stroke-0`;
  const effectivePenId: PenStrategyId =
    placement.penIdOverride ?? ctx.penIdOverride ?? prim.penId;
  const effectiveInkColor: string =
    placement.inkColorOverride ?? ctx.inkColorOverride ?? prim.inkColor;

  const combinedWobble: Partial<WobbleConfig> | undefined =
    prim.wobble || resolved.wobbleNormalMm > 0
      ? {
          ...(prim.wobble ?? {}),
          normalAmpMm:
            (prim.wobble?.normalAmpMm ?? 0) + resolved.wobbleNormalMm,
        }
      : undefined;

  const { widthProfile, envelopes } = applyWidthScaleToStrokeData(
    prim.widthProfile,
    prim.envelopes,
    resolved.widthScale,
  );

  const primaryStroke: Stroke = {
    id: primaryStrokeId,
    spine,
    direction: prim.direction,
    order: ctx.strokeCounter++,
    seed: `${String(ctx.seed)}|${instancePath}|${placement.matchIndex}`,
    penId: effectivePenId,
    inkColor: effectiveInkColor,
    ...(placement.penUp ? { penUpBefore: true } : {}),
    ...(widthProfile ? { widthProfile } : {}),
    ...(envelopes ? { envelopes } : {}),
    ...(combinedWobble ? { wobble: combinedWobble } : {}),
    ...(prim.penOverrides ? { penOverrides: { ...prim.penOverrides } } : {}),
    meta: {
      role: prim.category ?? 'object-primitive',
      module: prim.id,
      groupId: instancePath,
    },
  };
  strokes.push(primaryStroke);
  strokeIds.push(primaryStrokeId);

  if (prim.extraStrokes && extraSpines.length > 0) {
    for (let i = 0; i < prim.extraStrokes.length; i++) {
      if (ctx.strokeCounter >= ctx.maxStrokes) break;
      const es = prim.extraStrokes[i];
      const esId = `${instancePath}:extra-${es.id ?? i}`;
      strokes.push({
        id: esId,
        spine: extraSpines[i],
        direction: es.direction ?? prim.direction,
        order: ctx.strokeCounter++,
        seed: `${String(ctx.seed)}|${instancePath}|extra|${i}`,
        penId: placement.penIdOverride ?? ctx.penIdOverride ?? es.penId ?? effectivePenId,
        inkColor:
          placement.inkColorOverride ??
          ctx.inkColorOverride ??
          es.inkColor ??
          effectiveInkColor,
        ...(es.penUpBefore ? { penUpBefore: true } : {}),
        ...(es.wobble ? { wobble: { ...es.wobble } } : {}),
        ...(es.penOverrides ? { penOverrides: { ...es.penOverrides } } : {}),
        meta: {
          role: es.role ?? 'object-extra',
          module: prim.id,
          groupId: instancePath,
        },
      });
      strokeIds.push(esId);
    }
  }

  // 6. Derive openings AFTER wobble & continuity locking so stations lie exactly on the final Bézier spine
  const openings = derivePrimitiveOpenings(
    prim,
    spine,
    instancePath,
    primaryStrokeId,
    ctx.includeUnexposedOpenings,
  );

  let bounds: { x: number; y: number; width: number; height: number } | null =
    null;
  for (const s of strokes) {
    if (s.spine.length > 0) {
      bounds = mergeBounds(bounds, computeSpineBounds(s.spine));
    }
  }

  const headBounds: SubEvalOutput['headBounds'] = [];
  if (
    prim.headBoundRadiusMm !== undefined &&
    prim.headBoundRadiusMm > 0 &&
    spine.length > 0
  ) {
    // Place head bound at the free tip (entry if attached by exit, else exit)
    const tipPos =
      placement.sourceOpeningRole === 'exit'
        ? cloneVec(spine[0].p0)
        : cloneVec(spine[spine.length - 1].p3);
    const radius = prim.headBoundRadiusMm * cumulativeScale;
    headBounds.push({
      center: tipPos,
      radiusMm: radius,
      label: prim.name,
      collided: false,
    });
    bounds = includePointInBounds(bounds, tipPos, radius);
  }

  const originPos =
    spine.length > 0
      ? placement.sourceOpeningRole === 'exit'
        ? cloneVec(spine[spine.length - 1].p3)
        : cloneVec(spine[0].p0)
      : { x: 0, y: 0 };

  const instRecord: EvaluatedInstance = {
    instancePath,
    nodeId: placement.nodeId,
    objectId: prim.id,
    objectName: prim.name,
    kind: 'primitive',
    depth,
    matchIndex: placement.matchIndex,
    ...(placement.parentInstancePath
      ? { parentInstancePath: placement.parentInstancePath }
      : {}),
    scale: resolved.scale,
    cumulativeScale,
    resolvedVariation: resolved,
    strokeIds,
    openingIds: openings.map((o) => o.id),
    originPos,
    boundsMm: bounds ?? { x: originPos.x, y: originPos.y, width: 0, height: 0 },
  };

  return {
    strokes,
    openings,
    instances: [instRecord],
    connections: [],
    headBounds,
    boundsMm: bounds,
  };
}

function measureConnectionMetrics(
  target: EvaluatedOpening,
  childSub: SubEvalOutput,
  sourceOpening: EvaluatedOpening | undefined,
  sourceRole: 'entry' | 'exit',
): {
  posGapMm: number;
  tangentAngleDeg: number;
  deltaKappa: number;
  childTangent: Vec2;
  childStrokeId?: string;
} {
  if (!sourceOpening) {
    return {
      posGapMm: 0,
      tangentAngleDeg: 0,
      deltaKappa: 0,
      childTangent: cloneVec(target.tangent),
    };
  }
  const childStroke = sourceOpening.strokeId
    ? childSub.strokes.find((s) => s.id === sourceOpening.strokeId)
    : childSub.strokes[0];

  if (childStroke && childStroke.spine.length > 0) {
    if (sourceRole === 'exit') {
      const last = childStroke.spine[childStroke.spine.length - 1];
      const childTan = outgoingTangentOfSeg(last);
      const childKappa = evalCubicCurvature(last, 1);
      return {
        posGapMm: distVec(target.pos, last.p3),
        tangentAngleDeg: tangentAngleBetweenDeg(target.tangent, childTan),
        deltaKappa: childKappa - target.curvature,
        childTangent: childTan,
        childStrokeId: childStroke.id,
      };
    } else {
      const first = childStroke.spine[0];
      const childTan = incomingTangentOfSeg(first);
      const childKappa = evalCubicCurvature(first, 0);
      return {
        posGapMm: distVec(target.pos, first.p0),
        tangentAngleDeg: tangentAngleBetweenDeg(target.tangent, childTan),
        deltaKappa: childKappa - target.curvature,
        childTangent: childTan,
        childStrokeId: childStroke.id,
      };
    }
  }

  return {
    posGapMm: distVec(target.pos, sourceOpening.pos),
    tangentAngleDeg: tangentAngleBetweenDeg(
      target.tangent,
      sourceOpening.tangent,
    ),
    deltaKappa: sourceOpening.curvature - target.curvature,
    childTangent: cloneVec(sourceOpening.tangent),
    childStrokeId: sourceOpening.strokeId,
  };
}

interface PlacedNodeRecord {
  nodeId: string;
  isRuleSpawned: boolean;
  sub: SubEvalOutput;
}

function evalCompositeInstance(
  comp: CompositeObjectDef,
  ctx: EvalContext,
  instancePath: string,
  depth: number,
  callStack: readonly string[],
  placement: SubEvalPlacement,
): SubEvalOutput {
  const mergedVar = mergeVariationParams(
    comp.variation,
    placement.variationOverride,
  );
  const resolved = resolveInstanceVariation(
    mergedVar,
    ctx.seed,
    instancePath,
    placement.matchIndex,
  );

  // Strict 1:1 default: parentScale (1.0) * resolved.scale (1.0) === 1.0
  const cumulativeScale = placement.parentScale * resolved.scale;
  const nextCallStack = [...callStack, comp.id];

  // Determine whether we can evaluate directly in world space (exact forward G2 chain!)
  // or should evaluate in local space and rigidly align to targetSocket afterward.
  const firstEnabledNode = comp.nodes.find((n) => n.enabled !== false);
  const canForwardWorldAttach =
    placement.targetSocket !== undefined &&
    placement.sourceOpeningRole === 'entry' &&
    !placement.sourceOpeningId &&
    firstEnabledNode !== undefined &&
    !firstEnabledNode.attachTo &&
    (!firstEnabledNode.offsetMm ||
      (firstEnabledNode.offsetMm.x === 0 && firstEnabledNode.offsetMm.y === 0)) &&
    !firstEnabledNode.rotationDeg;

  const placedNodes: PlacedNodeRecord[] = [];
  const allStrokes: Stroke[] = [];
  const allInstances: EvaluatedInstance[] = [];
  const allConnections: EvaluatedConnection[] = [];
  const allHeadBounds: SubEvalOutput['headBounds'] = [];
  let aggBounds: { x: number; y: number; width: number; height: number } | null =
    null;

  const collectSub = (sub: SubEvalOutput): void => {
    for (const s of sub.strokes) allStrokes.push(s);
    for (const inst of sub.instances) allInstances.push(inst);
    for (const conn of sub.connections) allConnections.push(conn);
    for (const hb of sub.headBounds) allHeadBounds.push(hb);
    if (sub.boundsMm) aggBounds = mergeBounds(aggBounds, sub.boundsMm);
  };

  const getCandidateOpeningsForTarget = (
    targetNodeId: string,
  ): EvaluatedOpening[] => {
    const out: EvaluatedOpening[] = [];
    for (const pn of placedNodes) {
      if (targetNodeId === '*' || pn.nodeId === targetNodeId) {
        for (const op of pn.sub.openings) {
          out.push(op);
        }
      }
    }
    return out;
  };

  const attachChildToOpening = (
    childObjId: string,
    childNodeId: string,
    targetOpening: EvaluatedOpening,
    spec: {
      sourceOpeningRole: 'entry' | 'exit';
      sourceOpeningId?: string;
      continuity?: Continuity;
      channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
      penUp?: boolean;
      angleOffsetDeg?: number;
      gapMm?: number;
      useFairBridge?: boolean;
      variation?: Partial<InstanceVariationParams>;
      penIdOverride?: PenStrategyId;
      inkColorOverride?: string;
      matchIndex: number;
      isRuleSpawned: boolean;
      viaRuleId?: string;
    },
  ): void => {
    if (ctx.strokeCounter >= ctx.maxStrokes) {
      if (!ctx.strokeLimitWarned) {
        ctx.strokeLimitWarned = true;
        ctx.warnings.push(
          `Max stroke budget (${ctx.maxStrokes}) reached inside "${instancePath}".`,
        );
      }
      return;
    }

    if (targetOpening.connectionCount >= targetOpening.maxConnections) {
      return;
    }

    const childDef = ctx.library[childObjId];
    if (!childDef) {
      ctx.warnings.push(
        `Missing referenced object "${childObjId}" inside "${comp.id}" (${instancePath}).`,
      );
      return;
    }

    const effectivePenUp = spec.penUp ?? targetOpening.penUp;
    const effectiveAngleOffsetDeg =
      finiteOr(targetOpening.angleOffsetDeg, 0) +
      finiteOr(spec.angleOffsetDeg, 0);

    // Negotiate continuity using target opening and child's default endpoint continuity
    const childDefaultCont: Continuity =
      childDef.kind === 'primitive'
        ? spec.sourceOpeningRole === 'exit'
          ? childDef.exitContinuity
          : childDef.entryContinuity
        : targetOpening.continuity;
    const childAllowedCont =
      childDef.kind === 'primitive'
        ? spec.sourceOpeningRole === 'exit'
          ? childDef.exitAllowedContinuities
          : childDef.entryAllowedContinuities
        : undefined;

    const negotiatedCont: Continuity =
      ctx.continuityOverride ??
      negotiateContinuity(
        targetOpening,
        {
          continuity: childDefaultCont,
          allowedContinuities: childAllowedCont,
        },
        spec.continuity,
      );

    const gapMm = Math.max(0, finiteOr(spec.gapMm, 0));
    const attachPos =
      gapMm > 1e-6
        ? addVec(targetOpening.pos, scaleVec(targetOpening.tangent, gapMm))
        : cloneVec(targetOpening.pos);

    const targetSocket: SocketFrame & { handleLenMm?: number } = {
      pos: attachPos,
      tangent: cloneVec(targetOpening.tangent),
      curvature: targetOpening.curvature,
      heightClass: targetOpening.heightClass,
      continuity: negotiatedCont,
      handleLenMm: targetOpening.handleLenMm,
    };

    const childPath = `${instancePath}/${childNodeId}`;
    const childSub = evalObjectNode(
      childObjId,
      ctx,
      childPath,
      depth + 1,
      nextCallStack,
      {
        targetSocket,
        sourceOpeningRole: spec.sourceOpeningRole,
        sourceOpeningId: spec.sourceOpeningId,
        continuity: negotiatedCont,
        penUp: effectivePenUp,
        angleOffsetDeg: effectiveAngleOffsetDeg,
        parentScale: cumulativeScale,
        variationOverride: spec.variation,
        penIdOverride: spec.penIdOverride ?? placement.penIdOverride,
        inkColorOverride: spec.inkColorOverride ?? placement.inkColorOverride,
        nodeId: childNodeId,
        matchIndex: spec.matchIndex,
        parentInstancePath: instancePath,
      },
    );

    if (childSub.instances.length === 0 && childSub.strokes.length === 0) {
      return;
    }

    // Optional fair bridge stroke when gapMm > 0 and useFairBridge is requested
    if (gapMm > 1e-6 && spec.useFairBridge && !effectivePenUp && ctx.strokeCounter < ctx.maxStrokes) {
      const childEntryOp = findOpeningOnList(childSub.openings, {
        openingId: spec.sourceOpeningId,
        openingRole: spec.sourceOpeningRole,
      });
      if (childEntryOp) {
        const bridgeSeg = connectSocketsFair(
          {
            pos: targetOpening.pos,
            tangent: targetOpening.tangent,
            curvature: targetOpening.curvature,
            heightClass: targetOpening.heightClass,
            continuity: negotiatedCont,
          },
          {
            pos: childEntryOp.pos,
            tangent: childEntryOp.tangent,
            curvature: childEntryOp.curvature,
            heightClass: childEntryOp.heightClass,
            continuity: negotiatedCont,
          },
          negotiatedCont,
        );
        const refStroke = childSub.strokes[0];
        const bridgeStroke: Stroke = {
          id: `${childPath}:bridge`,
          spine: [bridgeSeg],
          direction: 1,
          order: ctx.strokeCounter++,
          seed: `${String(ctx.seed)}|${childPath}|bridge`,
          penId: refStroke?.penId ?? ctx.penIdOverride ?? 's1-fineliner-308',
          inkColor: refStroke?.inkColor ?? ctx.inkColorOverride ?? '#1C2B22',
          meta: {
            role: 'connector',
            module: comp.id,
            groupId: childPath,
          },
        };
        allStrokes.push(bridgeStroke);
        aggBounds = mergeBounds(aggBounds, computeSpineBounds(bridgeStroke.spine));
      }
    }

    // Mark occupancy on both target opening and child's matched source opening
    targetOpening.connectionCount += 1;
    targetOpening.occupied =
      targetOpening.connectionCount >= targetOpening.maxConnections;

    const childSourceOp = findOpeningOnList(childSub.openings, {
      openingId: spec.sourceOpeningId,
      openingRole: spec.sourceOpeningRole,
    });
    if (childSourceOp) {
      childSourceOp.connectionCount += 1;
      childSourceOp.occupied =
        childSourceOp.connectionCount >= childSourceOp.maxConnections;
    }

    const mergedChannelCont:
      | Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>
      | undefined =
      targetOpening.channelContinuity ||
      childSourceOp?.channelContinuity ||
      spec.channelContinuity
        ? {
            ...(targetOpening.channelContinuity ?? {}),
            ...(childSourceOp?.channelContinuity ?? {}),
            ...(spec.channelContinuity ?? {}),
          }
        : undefined;

    const metrics = measureConnectionMetrics(
      targetOpening,
      childSub,
      childSourceOp,
      spec.sourceOpeningRole,
    );

    allConnections.push({
      id: `conn-${++ctx.connectionCounter}`,
      parentInstancePath: targetOpening.ownerInstancePath,
      childInstancePath: childPath,
      targetOpeningId: targetOpening.id,
      targetOpeningIndex: targetOpening.index,
      sourceOpeningId: childSourceOp?.id ?? spec.sourceOpeningRole,
      sourceOpeningRole: spec.sourceOpeningRole,
      continuity: negotiatedCont,
      ...(mergedChannelCont ? { channelContinuity: mergedChannelCont } : {}),
      penUp: effectivePenUp,
      angleOffsetDeg: effectiveAngleOffsetDeg,
      pos: cloneVec(targetOpening.pos),
      parentTangent: cloneVec(targetOpening.tangent),
      childTangent: metrics.childTangent,
      posGapMm: metrics.posGapMm,
      tangentAngleDeg: metrics.tangentAngleDeg,
      deltaKappa: metrics.deltaKappa,
      parentStrokeId: targetOpening.strokeId,
      childStrokeId: metrics.childStrokeId,
      ...(spec.viaRuleId ? { viaRuleId: spec.viaRuleId } : {}),
    });

    placedNodes.push({
      nodeId: childNodeId,
      isRuleSpawned: spec.isRuleSpawned,
      sub: childSub,
    });
    collectSub(childSub);
  };

  // 1. Evaluate declared composite nodes in topological order
  let isFirstPlaced = true;
  for (let i = 0; i < comp.nodes.length; i++) {
    const node = comp.nodes[i];
    if (node.enabled === false) continue;

    if (!node.attachTo) {
      // Root / unattached node inside composite
      const childPath = `${instancePath}/${node.id}`;
      const forwardTarget =
        isFirstPlaced && canForwardWorldAttach
          ? placement.targetSocket
          : undefined;
      const nodeSub = evalObjectNode(
        node.objectId,
        ctx,
        childPath,
        depth + 1,
        nextCallStack,
        {
          targetSocket: forwardTarget,
          sourceOpeningRole: 'entry',
          continuity: forwardTarget ? placement.continuity : undefined,
          penUp: forwardTarget ? placement.penUp : false,
          angleOffsetDeg: forwardTarget ? placement.angleOffsetDeg : 0,
          offsetMm: forwardTarget ? undefined : node.offsetMm,
          rotationDeg: forwardTarget ? undefined : node.rotationDeg,
          parentScale: cumulativeScale,
          variationOverride: node.variation,
          penIdOverride: node.penIdOverride ?? placement.penIdOverride,
          inkColorOverride: node.inkColorOverride ?? placement.inkColorOverride,
          nodeId: node.id,
          matchIndex: i,
          parentInstancePath: instancePath,
        },
      );
      isFirstPlaced = false;
      placedNodes.push({ nodeId: node.id, isRuleSpawned: false, sub: nodeSub });
      collectSub(nodeSub);
      continue;
    }

    isFirstPlaced = false;
    const attach = node.attachTo;
    const candidates = getCandidateOpeningsForTarget(attach.targetNodeId);

    const resolveNodeSourceRole = (resolvedId: string): 'entry' | 'exit' => {
      const def = ctx.library[resolvedId];
      return (
        attach.sourceOpeningRole ??
        attach.selector?.sourceOpeningRole ??
        def?.defaultSelector?.sourceOpeningRole ??
        'entry'
      );
    };

    if (attach.selector && attach.selector.mode === 'auto-populate') {
      const effectiveSelector: PortSelectorRule = {
        ...attach.selector,
        onlyUnoccupied: attach.selector.onlyUnoccupied ?? true,
      };
      const matched = matchOpenings(candidates, effectiveSelector);
      for (let m = 0; m < matched.length; m++) {
        const targetOp = matched[m];
        const chosenId = attach.choice
          ? resolveConnectionChoice(attach.choice, {
              u: targetOp.u,
              matchIndex: m,
              totalMatches: matched.length,
              seed: ctx.seed,
              instancePath: `${instancePath}/${node.id}`,
              fallbackObjectId: node.objectId,
            })
          : node.objectId;
        if (chosenId === null) {
          // Intentionally skip spawning so opening remains unoccupied & available
          continue;
        }
        attachChildToOpening(
          chosenId,
          `${node.id}#${targetOp.index}`,
          targetOp,
          {
            sourceOpeningRole: resolveNodeSourceRole(chosenId),
            sourceOpeningId: attach.sourceOpeningId,
            continuity: attach.continuity,
            channelContinuity: attach.channelContinuity,
            penUp: attach.penUp,
            angleOffsetDeg: attach.angleOffsetDeg,
            gapMm: attach.gapMm,
            useFairBridge: attach.useFairBridge,
            variation: node.variation,
            penIdOverride: node.penIdOverride,
            inkColorOverride: node.inkColorOverride,
            matchIndex: m,
            isRuleSpawned: true,
            viaRuleId: node.id,
          },
        );
      }
    } else {
      const filtered = attach.selector
        ? matchOpenings(candidates, attach.selector)
        : candidates;
      const targetOp =
        findOpeningOnList(filtered, {
          openingId: attach.targetOpeningId,
          openingIndex: attach.targetOpeningIndex,
          openingRole: attach.targetOpeningRole,
        }) ?? (attach.selector ? filtered[0] : undefined);

      if (!targetOp) {
        ctx.warnings.push(
          `Node "${node.id}" in "${comp.id}" could not find target opening on "${attach.targetNodeId}".`,
        );
        continue;
      }

      const chosenId = attach.choice
        ? resolveConnectionChoice(attach.choice, {
            u: targetOp.u,
            matchIndex: i,
            totalMatches: 1,
            seed: ctx.seed,
            instancePath: `${instancePath}/${node.id}`,
            fallbackObjectId: node.objectId,
          })
        : node.objectId;
      if (chosenId === null) {
        continue;
      }

      attachChildToOpening(chosenId, node.id, targetOp, {
        sourceOpeningRole: resolveNodeSourceRole(chosenId),
        sourceOpeningId: attach.sourceOpeningId,
        continuity: attach.continuity,
        channelContinuity: attach.channelContinuity,
        penUp: attach.penUp,
        angleOffsetDeg: attach.angleOffsetDeg,
        gapMm: attach.gapMm,
        useFairBridge: attach.useFairBridge,
        variation: node.variation,
        penIdOverride: node.penIdOverride,
        inkColorOverride: node.inkColorOverride,
        matchIndex: i,
        isRuleSpawned: false,
      });
    }
  }

  // 2. Evaluate declarative attachment rules (`auto-populate` / `manual-filter`)
  for (let rIdx = 0; rIdx < comp.rules.length; rIdx++) {
    const rule = comp.rules[rIdx];
    if (rule.enabled === false) continue;

    const fallbackChildDef = rule.childObjectId
      ? ctx.library[rule.childObjectId]
      : undefined;
    if (!rule.choice && !fallbackChildDef) {
      ctx.warnings.push(
        `Rule "${rule.id}" in "${comp.id}" references missing object "${String(rule.childObjectId)}".`,
      );
      continue;
    }

    const effectiveSelector: PortSelectorRule = {
      ...(fallbackChildDef?.defaultSelector ?? {}),
      ...rule.selector,
      onlyUnoccupied: rule.selector.onlyUnoccupied ?? true,
    };

    const candidates = getCandidateOpeningsForTarget(rule.targetNodeId);
    const matched = matchOpenings(candidates, effectiveSelector);

    // In `manual-filter` mode, a rule only filters/highlights unless explicitly attached;
    // in `auto-populate` mode, instantiate a child on every matched opening.
    if (effectiveSelector.mode === 'manual-filter') {
      continue;
    }

    for (let m = 0; m < matched.length; m++) {
      const targetOp = matched[m];
      const chosenId = rule.choice
        ? resolveConnectionChoice(rule.choice, {
            u: targetOp.u,
            matchIndex: m,
            totalMatches: matched.length,
            seed: ctx.seed,
            instancePath: `${instancePath}/${rule.id}`,
            fallbackObjectId: rule.childObjectId ?? null,
          })
        : (rule.childObjectId ?? null);

      if (chosenId === null) {
        // Skip spawning cleanly so opening stays unoccupied & available
        continue;
      }

      const chosenDef = ctx.library[chosenId];
      if (!chosenDef) {
        ctx.warnings.push(
          `Rule "${rule.id}" in "${comp.id}" chose missing object "${chosenId}".`,
        );
        continue;
      }

      const sourceRole: 'entry' | 'exit' =
        rule.sourceOpeningRole ??
        rule.selector.sourceOpeningRole ??
        chosenDef.defaultSelector?.sourceOpeningRole ??
        'entry';

      const childNodeId = `${rule.id}_${targetOp.index}_${m}`;
      attachChildToOpening(chosenId, childNodeId, targetOp, {
        sourceOpeningRole: sourceRole,
        sourceOpeningId: rule.sourceOpeningId,
        continuity: rule.continuity,
        channelContinuity: rule.channelContinuity,
        penUp: rule.penUp,
        angleOffsetDeg: rule.angleOffsetDeg,
        gapMm: rule.gapMm,
        useFairBridge: rule.useFairBridge,
        variation: rule.variation,
        penIdOverride: rule.penIdOverride,
        inkColorOverride: rule.inkColorOverride,
        matchIndex: m,
        isRuleSpawned: true,
        viaRuleId: rule.id,
      });
    }
  }

  // 3. Promote openings onto the composite (`'auto-unoccupied'` or `'manual'`)
  const promotedOpenings = promoteCompositeOpenings(
    comp,
    placedNodes,
    instancePath,
    ctx.includeUnexposedOpenings,
  );

  const originPos =
    allStrokes.length > 0 && allStrokes[0].spine.length > 0
      ? cloneVec(allStrokes[0].spine[0].p0)
      : { x: 0, y: 0 };

  const compInst: EvaluatedInstance = {
    instancePath,
    nodeId: placement.nodeId,
    objectId: comp.id,
    objectName: comp.name,
    kind: 'composite',
    depth,
    matchIndex: placement.matchIndex,
    ...(placement.parentInstancePath
      ? { parentInstancePath: placement.parentInstancePath }
      : {}),
    scale: resolved.scale,
    cumulativeScale,
    resolvedVariation: resolved,
    strokeIds: allStrokes.map((s) => s.id),
    openingIds: promotedOpenings.map((o) => o.id),
    originPos,
    boundsMm: aggBounds ?? { x: originPos.x, y: originPos.y, width: 0, height: 0 },
  };

  const out: SubEvalOutput = {
    strokes: allStrokes,
    openings: promotedOpenings,
    instances: [compInst, ...allInstances],
    connections: allConnections,
    headBounds: allHeadBounds,
    boundsMm: aggBounds,
  };

  // 4. General rigid alignment fallback (e.g., composite attached by `exit`, custom opening,
  //    or composite with root offset/rotation).
  if (placement.targetSocket && !canForwardWorldAttach) {
    const target = placement.targetSocket;
    const srcOp = findOpeningOnList(out.openings, {
      openingId: placement.sourceOpeningId,
      openingRole: placement.sourceOpeningRole,
    });
    if (srcOp) {
      const tDir = normVec(target.tangent);
      const desiredAttachDir = rotVec(
        tDir,
        placement.angleOffsetDeg * DEG_TO_RAD,
      );
      const rotRad =
        Math.atan2(desiredAttachDir.y, desiredAttachDir.x) -
        Math.atan2(srcOp.tangent.y, srcOp.tangent.x);

      rigidTransformSubEval(out, srcOp.pos, target.pos, rotRad, 1);

      // Apply exact socket lock onto the stroke owning `srcOp` when !penUp
      if (!placement.penUp && srcOp.strokeId) {
        const ownerStroke = out.strokes.find((s) => s.id === srcOp.strokeId);
        if (ownerStroke && ownerStroke.spine.length > 0) {
          const effCont: Continuity =
            ctx.continuityOverride ?? placement.continuity ?? srcOp.continuity;
          const lock: SocketLock = {
            pos: cloneVec(target.pos),
            tangent: tDir,
            curvature: finiteOr(target.curvature, 0),
            handleLenMm: target.handleLenMm,
            continuity: effCont,
          };
          if (placement.sourceOpeningRole === 'exit') {
            ownerStroke.spine = enforceEndpointLocks(
              ownerStroke.spine,
              undefined,
              lock,
            );
            const lastSeg = ownerStroke.spine[ownerStroke.spine.length - 1];
            srcOp.pos = cloneVec(lastSeg.p3);
            srcOp.tangent = outgoingTangentOfSeg(lastSeg);
            srcOp.normal = perpLeft(srcOp.tangent);
            srcOp.curvature = evalCubicCurvature(lastSeg, 1);
          } else {
            ownerStroke.spine = enforceEndpointLocks(
              ownerStroke.spine,
              lock,
              undefined,
            );
            const firstSeg = ownerStroke.spine[0];
            srcOp.pos = cloneVec(firstSeg.p0);
            srcOp.tangent = incomingTangentOfSeg(firstSeg);
            srcOp.normal = perpLeft(srcOp.tangent);
            srcOp.curvature = evalCubicCurvature(firstSeg, 0);
          }
        }
      }
    }
  } else if (!placement.targetSocket && (placement.offsetMm || placement.rotationDeg)) {
    const offset = placement.offsetMm ?? { x: 0, y: 0 };
    const rotRad = finiteOr(placement.rotationDeg, 0) * DEG_TO_RAD;
    rigidTransformSubEval(out, { x: 0, y: 0 }, offset, rotRad, 1);
  }

  return out;
}

function promoteCompositeOpenings(
  comp: CompositeObjectDef,
  placedNodes: readonly PlacedNodeRecord[],
  _instancePath: string,
  includeUnexposed: boolean,
): EvaluatedOpening[] {
  const promoted: EvaluatedOpening[] = [];
  const usedIds = new Set<string>();

  const makeUniqueId = (baseId: string): string => {
    if (!usedIds.has(baseId)) {
      usedIds.add(baseId);
      return baseId;
    }
    let k = 2;
    while (usedIds.has(`${baseId}-${k}`)) k++;
    const uid = `${baseId}-${k}`;
    usedIds.add(uid);
    return uid;
  };

  if (comp.openingPromotion === 'manual') {
    const specs = comp.promotedOpenings ?? [];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const pn = placedNodes.find((n) => n.nodeId === sp.sourceNodeId);
      if (!pn) continue;
      const orig = findOpeningOnList(pn.sub.openings, {
        openingId: sp.sourceOpeningId,
        openingIndex: sp.sourceOpeningIndex,
        openingRole: sp.sourceOpeningRole,
      });
      if (!orig) continue;

      const remainingCap = Math.max(0, orig.maxConnections - orig.connectionCount);
      const id = makeUniqueId(sp.id ?? `${pn.nodeId}.${orig.id}`);
      const clone: EvaluatedOpening = {
        ...orig,
        id,
        index: promoted.length + 1,
        label: sp.label ?? orig.label,
        role: sp.role ?? orig.role,
        tags: sp.tags ? [...sp.tags] : [...orig.tags],
        side: sp.side ?? orig.side,
        continuity: sp.continuity ?? orig.continuity,
        ...(sp.allowedContinuities
          ? { allowedContinuities: [...sp.allowedContinuities] }
          : orig.allowedContinuities
            ? { allowedContinuities: [...orig.allowedContinuities] }
            : {}),
        ...(sp.channelContinuity
          ? { channelContinuity: { ...sp.channelContinuity } }
          : orig.channelContinuity
            ? { channelContinuity: { ...orig.channelContinuity } }
            : {}),
        penUp: sp.penUp ?? orig.penUp,
        angleOffsetDeg: sp.angleOffsetDeg ?? orig.angleOffsetDeg,
        maxConnections: sp.maxConnections ?? Math.max(1, remainingCap),
        exposed: sp.exposed ?? true,
        pos: cloneVec(orig.pos),
        tangent: cloneVec(orig.tangent),
        normal: cloneVec(orig.normal),
        connectionCount: 0,
        occupied: false,
        sourceOpeningId: `${pn.nodeId}.${orig.id}`,
        isPrimaryTrunk: !pn.isRuleSpawned && orig.isPrimaryTrunk !== false,
      };
      promoted.push(clone);
    }
  } else {
    // `'auto-unoccupied'`: bubble up every unoccupied exposed opening from child instances
    const stationsAndCustom: Array<{ pn: PlacedNodeRecord; op: EvaluatedOpening }> =
      [];
    const primaryEntries: Array<{ pn: PlacedNodeRecord; op: EvaluatedOpening }> = [];
    const primaryExits: Array<{ pn: PlacedNodeRecord; op: EvaluatedOpening }> = [];
    const secondaryEndpoints: Array<{
      pn: PlacedNodeRecord;
      op: EvaluatedOpening;
    }> = [];

    // Compute cumulative arc-length spans across primary nodes so promoted stations
    // on multi-node composites (e.g., B = A1 + A2) receive monotonic global u in (0, 1).
    const primaryNodes = placedNodes.filter((pn) => !pn.isRuleSpawned);
    const primarySpanByNode = new Map<
      PlacedNodeRecord,
      { startS: number; lenS: number }
    >();
    let totalPrimaryLenS = 0;
    for (const pn of primaryNodes) {
      let nodeLen = 0;
      for (const st of pn.sub.strokes) {
        nodeLen += spineArcLength(st.spine);
      }
      if (nodeLen <= 1e-6) nodeLen = 1;
      primarySpanByNode.set(pn, { startS: totalPrimaryLenS, lenS: nodeLen });
      totalPrimaryLenS += nodeLen;
    }

    for (const pn of placedNodes) {
      for (const op of pn.sub.openings) {
        if (op.exposed === false) continue;
        if (op.connectionCount >= op.maxConnections) continue;

        if (op.role === 'station' || op.role === 'custom') {
          stationsAndCustom.push({ pn, op });
        } else if (!pn.isRuleSpawned && op.isPrimaryTrunk !== false) {
          if (op.role === 'entry') {
            primaryEntries.push({ pn, op });
          } else {
            primaryExits.push({ pn, op });
          }
        } else {
          secondaryEndpoints.push({ pn, op });
        }
      }
    }

    const ordered = [
      ...stationsAndCustom,
      ...primaryEntries,
      ...primaryExits,
      ...secondaryEndpoints,
    ];

    let hasPrimaryEntry = false;
    let hasPrimaryExit = false;

    for (let i = 0; i < ordered.length; i++) {
      const { pn, op } = ordered[i];
      const remainingCap = Math.max(1, op.maxConnections - op.connectionCount);
      const isPrimaryTrunk = !pn.isRuleSpawned && op.isPrimaryTrunk !== false;

      let preferredId: string;
      if (op.role === 'entry' && isPrimaryTrunk && !hasPrimaryEntry) {
        preferredId = 'entry';
        hasPrimaryEntry = true;
      } else if (op.role === 'exit' && isPrimaryTrunk && !hasPrimaryExit) {
        preferredId = 'exit';
        hasPrimaryExit = true;
      } else {
        preferredId = `${pn.nodeId}.${op.id}`;
      }

      const id = makeUniqueId(preferredId);
      const newIdx = promoted.length + 1;
      const isDefaultNumberLabel =
        op.role === 'station' && /^#\d+$/.test(op.label.trim());

      // Remap `u` monotonically across multi-node primary trunks when applicable
      let promotedU = op.u;
      if (
        (op.role === 'station' || op.role === 'custom') &&
        primaryNodes.length > 1 &&
        totalPrimaryLenS > 1e-6 &&
        op.u !== undefined &&
        Number.isFinite(op.u)
      ) {
        const span = primarySpanByNode.get(pn);
        if (span) {
          promotedU = clamp(
            (span.startS + clamp(op.u, 0, 1) * span.lenS) / totalPrimaryLenS,
            0,
            1,
          );
        }
      }

      const clone: EvaluatedOpening = {
        ...op,
        id,
        index: newIdx,
        label: isDefaultNumberLabel ? `#${newIdx}` : op.label,
        ...(promotedU !== undefined ? { u: promotedU } : {}),
        tags: [...op.tags],
        ...(op.allowedContinuities
          ? { allowedContinuities: [...op.allowedContinuities] }
          : {}),
        ...(op.channelContinuity
          ? { channelContinuity: { ...op.channelContinuity } }
          : {}),
        maxConnections: remainingCap,
        exposed: true,
        pos: cloneVec(op.pos),
        tangent: cloneVec(op.tangent),
        normal: cloneVec(op.normal),
        connectionCount: 0,
        occupied: false,
        sourceOpeningId: `${pn.nodeId}.${op.id}`,
        isPrimaryTrunk,
      };
      promoted.push(clone);
    }
  }

  // Apply composite-level per-opening overrides (rename/hide/retag/override continuity)
  for (let i = 0; i < promoted.length; i++) {
    const ov = lookupOpeningOverride(comp.openingOverrides, promoted[i]);
    applyOpeningOverride(promoted[i], ov);
  }

  // Filter hidden openings (unless includeUnexposed) and re-index exposed openings 1..N
  const finalList = includeUnexposed
    ? promoted
    : promoted.filter((o) => o.exposed !== false);

  let nextIdx = 1;
  for (let i = 0; i < finalList.length; i++) {
    const op = finalList[i];
    if (op.exposed !== false) {
      const prevIdx = op.index;
      op.index = nextIdx++;
      if (op.role === 'station' && op.label === `#${prevIdx}`) {
        op.label = `#${op.index}`;
      }
    }
  }

  return finalList;
}

function evalObjectNode(
  objectId: string,
  ctx: EvalContext,
  instancePath: string,
  depth: number,
  callStack: readonly string[],
  placement: SubEvalPlacement,
): SubEvalOutput {
  const def = ctx.library[objectId];
  if (!def) {
    ctx.warnings.push(
      `Object "${objectId}" not found in library (at "${instancePath}").`,
    );
    return emptySubEval();
  }

  if (callStack.includes(objectId)) {
    const cycleKey = `${callStack.join('->')}->${objectId}`;
    if (!ctx.reportedCycles.has(cycleKey)) {
      ctx.reportedCycles.add(cycleKey);
      ctx.warnings.push(
        `Circular self-recursion detected (${cycleKey}); bounded by maxDepth=${ctx.maxDepth} and maxStrokes=${ctx.maxStrokes}.`,
      );
    }
  }

  if (depth > ctx.maxDepth) {
    ctx.warnings.push(
      `Max nesting depth (${ctx.maxDepth}) exceeded at "${instancePath}" (${objectId}); skipping deeper expansion.`,
    );
    return emptySubEval();
  }

  if (ctx.strokeCounter >= ctx.maxStrokes) {
    if (!ctx.strokeLimitWarned) {
      ctx.strokeLimitWarned = true;
      ctx.warnings.push(
        `Max stroke budget (${ctx.maxStrokes}) reached at "${instancePath}".`,
      );
    }
    return emptySubEval();
  }

  if (def.kind === 'primitive') {
    return evalPrimitiveInstance(def, ctx, instancePath, depth, placement);
  }

  return evalCompositeInstance(
    def,
    ctx,
    instancePath,
    depth,
    callStack,
    placement,
  );
}

// ---------------------------------------------------------------------------
// Cross-Stroke Parameter Envelope Continuity Solver
// ---------------------------------------------------------------------------

function solveConnectedEnvelopeChains(
  strokes: Stroke[],
  connections: readonly EvaluatedConnection[],
): void {
  if (strokes.length < 2 || connections.length === 0) return;

  const strokeById = new Map<string, Stroke>();
  for (const s of strokes) strokeById.set(s.id, s);

  // Build directed endpoint-to-endpoint chains (`entry` connections with !penUp and channelContinuity)
  const nextConnByParent = new Map<string, EvaluatedConnection>();
  const hasIncoming = new Set<string>();

  for (const conn of connections) {
    if (conn.penUp) continue;
    if (conn.sourceOpeningRole !== 'entry') continue;
    if (!conn.parentStrokeId || !conn.childStrokeId) continue;
    if (!conn.channelContinuity) continue;
    if (nextConnByParent.has(conn.parentStrokeId)) continue;
    nextConnByParent.set(conn.parentStrokeId, conn);
    hasIncoming.add(conn.childStrokeId);
  }

  if (nextConnByParent.size === 0) return;

  const visited = new Set<string>();
  for (const [startStrokeId] of nextConnByParent) {
    if (hasIncoming.has(startStrokeId) || visited.has(startStrokeId)) continue;

    const chainStrokes: Stroke[] = [];
    const chainConns: Array<EvaluatedConnection | null> = [];
    let currId: string | undefined = startStrokeId;
    let incomingConn: EvaluatedConnection | null = null;

    while (currId && !visited.has(currId)) {
      const s = strokeById.get(currId);
      if (!s) break;
      visited.add(currId);
      chainStrokes.push(s);
      chainConns.push(incomingConn);
      const nextC = nextConnByParent.get(currId);
      if (!nextC || !nextC.childStrokeId) break;
      incomingConn = nextC;
      currId = nextC.childStrokeId;
    }

    if (chainStrokes.length < 2) continue;

    // Collect all channels requested across this chain
    const channels = new Set<EnvelopeChannelId>();
    for (let i = 1; i < chainConns.length; i++) {
      const cc = chainConns[i]?.channelContinuity;
      if (!cc) continue;
      for (const ch of Object.keys(cc) as EnvelopeChannelId[]) {
        if (cc[ch] && cc[ch] !== 'none') channels.add(ch);
      }
    }

    for (const ch of channels) {
      const hasAnyEnv = chainStrokes.some((s) => s.envelopes?.channels[ch]);
      if (!hasAnyEnv) continue;

      const segInputs: EnvelopeChainSegmentInput[] = chainStrokes.map(
        (s, idx) => {
          const env = s.envelopes?.channels[ch] ?? createDefaultEnvelope(ch);
          const cont: EnvelopeContinuity =
            idx === 0 ? 'none' : chainConns[idx]?.channelContinuity?.[ch] ?? 'none';
          return {
            id: s.id,
            lengthMm: Math.max(1e-3, spineArcLength(s.spine)),
            envelope: env,
            entryContinuity: cont,
          };
        },
      );

      const solved = enforceEnvelopeChainContinuity(segInputs);
      for (let i = 0; i < chainStrokes.length; i++) {
        const s = chainStrokes[i];
        if (!s.envelopes) s.envelopes = { channels: {} };
        if (!s.envelopes.channels[ch]) {
          s.envelopes.channels[ch] = segInputs[i].envelope;
        }
        if (!s.solvedEnvelopeSplines) s.solvedEnvelopeSplines = {};
        s.solvedEnvelopeSplines[ch] = solved.segments[i];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Public Evaluator & Scene Conversion
// ---------------------------------------------------------------------------

export function evaluateObject(
  library: ObjectLibrary,
  rootId: string,
  options?: EvaluateObjectOptions,
): EvaluatedObjectResult {
  const ctx: EvalContext = {
    library,
    seed: options?.seed ?? 'objects-v1',
    maxDepth: Math.max(0, Math.floor(finiteOr(options?.maxDepth, DEFAULT_MAX_DEPTH))),
    maxStrokes: Math.max(
      1,
      Math.floor(finiteOr(options?.maxStrokes, DEFAULT_MAX_STROKES)),
    ),
    penIdOverride: options?.penIdOverride,
    inkColorOverride: options?.inkColorOverride,
    continuityOverride: options?.continuityOverride,
    includeUnexposedOpenings: options?.includeUnexposedOpenings ?? false,
    strokeCounter: 0,
    connectionCounter: 0,
    warnings: [],
    reportedCycles: new Set<string>(),
    strokeLimitWarned: false,
  };

  const sub = evalObjectNode(rootId, ctx, 'root', 0, [], {
    targetSocket: options?.origin,
    sourceOpeningRole: 'entry',
    continuity: options?.origin?.continuity,
    penUp: false,
    angleOffsetDeg: 0,
    parentScale: 1.0, // Strict 1:1 root scale
    variationOverride: options?.rootVariationOverride,
    penIdOverride: options?.penIdOverride,
    inkColorOverride: options?.inkColorOverride,
    nodeId: 'root',
    matchIndex: 0,
  });

  // Solve any cross-stroke parameter envelope continuity across connected chains
  solveConnectedEnvelopeChains(sub.strokes, sub.connections);

  // Flag pairwise headBound collisions for visual overlays
  for (let i = 0; i < sub.headBounds.length; i++) {
    for (let j = i + 1; j < sub.headBounds.length; j++) {
      const a = sub.headBounds[i];
      const b = sub.headBounds[j];
      if (distVec(a.center, b.center) < a.radiusMm + b.radiusMm) {
        a.collided = true;
        b.collided = true;
      }
    }
  }

  // Build viewport overlay arrays (sockets & divisionDots)
  const sockets: EvaluatedObjectResult['sockets'] = [];
  const divisionDots: EvaluatedObjectResult['divisionDots'] = [];

  for (const op of sub.openings) {
    sockets.push({
      pos: cloneVec(op.pos),
      tangent: cloneVec(op.tangent),
      curvature: op.curvature,
      heightClass: op.heightClass,
      continuity: op.continuity,
      label: op.label,
      openingId: op.id,
      index: op.index,
      role: op.role,
      occupied: op.occupied,
    });
    if (op.role === 'station' || op.role === 'custom') {
      divisionDots.push({
        pos: cloneVec(op.pos),
        label: op.label,
        openingId: op.id,
        index: op.index,
        occupied: op.occupied,
      });
    }
  }

  // Also include occupied connection junctions as sockets for clear visualization
  for (const conn of sub.connections) {
    sockets.push({
      pos: cloneVec(conn.pos),
      tangent: cloneVec(conn.parentTangent),
      curvature: 0,
      heightClass: 'free',
      continuity: conn.continuity,
      label: `${conn.continuity} #${conn.targetOpeningIndex}`,
      openingId: conn.targetOpeningId,
      index: conn.targetOpeningIndex,
      occupied: true,
    });
  }

  const boundsMm = sub.boundsMm ?? { x: 0, y: 0, width: 0, height: 0 };

  return {
    rootId,
    strokes: sub.strokes,
    openings: sub.openings,
    instances: sub.instances,
    connections: sub.connections,
    sockets,
    divisionDots,
    headBounds: sub.headBounds,
    boundsMm,
    warnings: ctx.warnings,
  };
}

export function objectToCompositionScene(
  library: ObjectLibrary,
  rootId: string,
  options?: ObjectSceneOptions,
): CompositionScene;
export function objectToCompositionScene(
  evaluated: EvaluatedObjectResult,
  options?: {
    id?: string;
    title?: string;
    subtitle?: string;
    paddingMm?: number;
  },
): CompositionScene;
export function objectToCompositionScene(
  libraryOrEvaluated: ObjectLibrary | EvaluatedObjectResult,
  rootIdOrOptions?:
    | string
    | {
        id?: string;
        title?: string;
        subtitle?: string;
        paddingMm?: number;
      },
  maybeOptions?: ObjectSceneOptions,
): CompositionScene {
  let evaluated: EvaluatedObjectResult;
  let defaultTitle: string;
  let defaultSubtitle: string;
  let sceneOpts: {
    id?: string;
    title?: string;
    subtitle?: string;
    paddingMm?: number;
  };

  if (typeof rootIdOrOptions === 'string') {
    const library = libraryOrEvaluated as ObjectLibrary;
    const rootId = rootIdOrOptions;
    const def = library[rootId];
    evaluated = evaluateObject(library, rootId, maybeOptions);
    defaultTitle = def?.name ?? rootId;
    defaultSubtitle =
      def?.description ??
      `${evaluated.strokes.length} strokes · ${evaluated.openings.length} openings · ${evaluated.connections.length} joins`;
    sceneOpts = maybeOptions ?? {};
  } else {
    evaluated = libraryOrEvaluated as EvaluatedObjectResult;
    defaultTitle = evaluated.rootId;
    defaultSubtitle = `${evaluated.strokes.length} strokes · ${evaluated.openings.length} openings · ${evaluated.connections.length} joins`;
    sceneOpts = rootIdOrOptions ?? {};
  }

  const pad = Math.max(0, finiteOr(sceneOpts.paddingMm, 8));
  const b = evaluated.boundsMm;
  const paddedBounds = {
    x: b.x - pad,
    y: b.y - pad,
    width: Math.max(10, b.width + 2 * pad),
    height: Math.max(10, b.height + 2 * pad),
  };

  return {
    id: sceneOpts.id ?? `object-scene:${evaluated.rootId}`,
    title: sceneOpts.title ?? defaultTitle,
    subtitle: sceneOpts.subtitle ?? defaultSubtitle,
    boundsMm: paddedBounds,
    strokes: evaluated.strokes,
    sockets: evaluated.sockets,
    divisionDots: evaluated.divisionDots,
    headBounds: evaluated.headBounds,
    metadata: {
      rootId: evaluated.rootId,
      strokeCount: evaluated.strokes.length,
      instanceCount: evaluated.instances.length,
      connectionCount: evaluated.connections.length,
      openingCount: evaluated.openings.length,
      warnings: evaluated.warnings,
      openings: evaluated.openings,
      instances: evaluated.instances,
      connections: evaluated.connections,
    },
  };
}

// ---------------------------------------------------------------------------
// Preloaded Starter Library (`obj-A`, `obj-B`, `obj-C`, `obj-D`)
// ---------------------------------------------------------------------------

export function createDefaultObjectLibrary(): ObjectLibrary {
  // obj-A: 2-segment smooth S-stem with exact interior C2 inflection at (0, 19),
  // 5 numbered openings #1..#5 + entry/exit, G2 endpoint continuity,
  // mild per-instance controlPointWobbleMm, and strict 1:1 scale.
  const objA = createPrimitiveObject({
    id: 'obj-A',
    name: 'A · Gambo Base',
    description:
      'Stelo botanico base con 5 aperture numerate #1..#5 + entry/exit, continuità G2 agli estremi e lieve wobble dei punti di controllo per istanza.',
    tags: ['stem', 'primitive', 'gambo'],
    category: 'stem',
    spine: [
      {
        p0: { x: 0, y: 0 },
        p1: { x: -3.2, y: 6.34 },
        p2: { x: -1.6, y: 12.67 },
        p3: { x: 0, y: 19.0 },
      },
      {
        p0: { x: 0, y: 19.0 },
        p1: { x: 1.6, y: 25.33 },
        p2: { x: 3.2, y: 31.66 },
        p3: { x: 0, y: 38.0 },
      },
    ],
    penId: 's2-pocket-brush',
    inkColor: '#1E3A2F',
    divisionCount: 5,
    divisionMarginStart: 0.14,
    divisionMarginEnd: 0.14,
    stationSidePattern: 'alternate-lr',
    stationAngleOffsetDeg: 34,
    includeEntryOpening: true,
    includeExitOpening: true,
    entryContinuity: 'G2',
    exitContinuity: 'G2',
    stationContinuity: 'G2',
    entryAllowedContinuities: ['G0', 'G1', 'C1', 'G2'],
    exitAllowedContinuities: ['G0', 'G1', 'C1', 'G2'],
    stationAllowedContinuities: ['G0', 'G1', 'C1', 'G2'],
    entryChannelContinuity: { width: 'C2', pressure: 'C1' },
    exitChannelContinuity: { width: 'C2', pressure: 'C1' },
    stationTags: ['station', 'stem'],
    entryTags: ['entry', 'endpoint', 'stem'],
    exitTags: ['exit', 'endpoint', 'stem'],
    variation: {
      scale: { base: 1.0, mode: 'fixed', range: 0, step: 0, min: 0.1, max: 5.0 },
      lengthScale: {
        base: 1.0,
        mode: 'fixed',
        range: 0,
        step: 0,
        min: 0.25,
        max: 4.0,
      },
      bendDeg: { base: 0, mode: 'fixed', range: 0, step: 0, min: -90, max: 90 },
      controlPointWobbleMm: {
        base: 1.1,
        mode: 'fixed',
        range: 0,
        step: 0,
        min: 0,
        max: 12,
      },
      wobbleNormalMm: {
        base: 0.08,
        mode: 'fixed',
        range: 0,
        step: 0,
        min: 0,
        max: 4,
      },
      widthScale: {
        base: 1.0,
        mode: 'fixed',
        range: 0,
        step: 0,
        min: 0.25,
        max: 2.4,
      },
    },
  });

  // obj-B: Composite nesting A1 -> A2 at exact 1:1 scale (zero shrinking!)
  // and auto-promoting all 10 free stations (#1..#10) + entry (#11) + exit (#12).
  const objB = createCompositeObject({
    id: 'obj-B',
    name: 'B · Coppia A + A',
    description:
      'Annida A1 → A2 in scala 1:1 esatta (zero rimpicciolimento automatico) con continuità G2 e promozione automatica delle 10 aperture libere.',
    tags: ['composite', 'stem-pair'],
    category: 'composite',
    nodes: [
      {
        id: 'A1',
        objectId: 'obj-A',
        label: 'A1 (Base)',
      },
      {
        id: 'A2',
        objectId: 'obj-A',
        label: 'A2 (Prolungamento 1:1)',
        attachTo: {
          targetNodeId: 'A1',
          targetOpeningRole: 'exit',
          sourceOpeningRole: 'entry',
          continuity: 'G2',
        },
      },
    ],
    rules: [],
    openingPromotion: 'auto-unoccupied',
  });

  // obj-C: Botanical branchlet / bud configured with parity: 'even' and
  // sourceOpeningRole: 'exit' ("alla fine di C collega solo alle aperture pari"),
  // plus deterministic per-instance variation and 1:1 default scale.
  const objC = createPrimitiveObject({
    id: 'obj-C',
    name: 'C · Rametto / Bocciolo',
    description:
      'Rametto/bocciolo configurato con regola pari (`parity: even`) e aggancio dall’uscita (`sourceOpeningRole: exit`) più variazione deterministica per istanza.',
    tags: ['branch', 'petal', 'bud', 'primitive'],
    category: 'branch',
    spine: [
      {
        p0: { x: 0, y: 0 },
        p1: { x: -1.4, y: 3.1 },
        p2: { x: -0.9, y: 6.2 },
        p3: { x: 0, y: 9.2 },
      },
      {
        p0: { x: 0, y: 9.2 },
        p1: { x: 0.9, y: 12.2 },
        p2: { x: 1.8, y: 15.2 },
        p3: { x: 0.6, y: 18.0 },
      },
    ],
    penId: 's2-pocket-brush',
    inkColor: '#2D5A3D',
    divisionCount: 2,
    divisionMarginStart: 0.25,
    divisionMarginEnd: 0.25,
    stationSidePattern: 'alternate-lr',
    stationAngleOffsetDeg: 28,
    includeEntryOpening: true,
    includeExitOpening: true,
    entryContinuity: 'G1',
    exitContinuity: 'G2',
    stationContinuity: 'G1',
    entryAllowedContinuities: ['G0', 'G1', 'C1', 'G2'],
    exitAllowedContinuities: ['G0', 'G1', 'C1', 'G2'],
    stationTags: ['station', 'branch'],
    entryTags: ['entry', 'tip', 'bud'],
    exitTags: ['exit', 'endpoint', 'branch'],
    headBoundRadiusMm: 2.6,
    defaultSelector: {
      mode: 'auto-populate',
      parity: 'even',
      roleFilter: 'station',
      onlyUnoccupied: true,
      sourceOpeningRole: 'exit',
    },
    variation: {
      scale: { base: 1.0, mode: 'fixed', range: 0, step: 0, min: 0.1, max: 5.0 },
      lengthScale: {
        base: 1.0,
        mode: 'random',
        range: 0.18,
        step: 0,
        min: 0.5,
        max: 2.0,
      },
      bendDeg: {
        base: 6,
        mode: 'random',
        range: 14,
        step: 0,
        min: -90,
        max: 90,
      },
      controlPointWobbleMm: {
        base: 1.0,
        mode: 'random',
        range: 0.45,
        step: 0,
        min: 0,
        max: 10,
      },
      wobbleNormalMm: {
        base: 0.12,
        mode: 'random',
        range: 0.06,
        step: 0,
        min: 0,
        max: 4,
      },
      widthScale: {
        base: 0.92,
        mode: 'random',
        range: 0.12,
        step: 0,
        min: 0.3,
        max: 2.4,
      },
    },
  });

  // obj-D: Nests B (A + A) and auto-attaches C onto every even-numbered
  // station opening of B (#2, #4, #6, #8, #10) with live G2 continuity and
  // deterministic per-instance variation.
  const objD = createCompositeObject({
    id: 'obj-D',
    name: 'D · Nested B + C [Solo Pari]',
    description:
      'Annida B (A + A) e collega automaticamente C su tutte le aperture pari di B (#2, #4, #6, #8, #10) con continuità G2 viva e variazione per istanza.',
    tags: ['composite', 'nested', 'botanical', 'even-only'],
    category: 'composite',
    nodes: [
      {
        id: 'B1',
        objectId: 'obj-B',
        label: 'B1 (Coppia A + A)',
      },
    ],
    rules: [
      {
        id: 'rule-even-C',
        label: 'Rametto C solo su aperture pari',
        targetNodeId: 'B1',
        childObjectId: 'obj-C',
        selector: {
          mode: 'auto-populate',
          parity: 'even',
          roleFilter: 'station',
          onlyUnoccupied: true,
          sourceOpeningRole: 'exit',
        },
        sourceOpeningRole: 'exit',
        continuity: 'G2',
        enabled: true,
      },
    ],
    openingPromotion: 'auto-unoccupied',
  });

  return {
    [objA.id]: objA,
    [objB.id]: objB,
    [objC.id]: objC,
    [objD.id]: objD,
  };
}

// ---------------------------------------------------------------------------
// Serialization & Validation
// ---------------------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFinitePoint(v: unknown): v is Vec2 {
  if (!isPlainObject(v)) return false;
  return (
    typeof v.x === 'number' &&
    Number.isFinite(v.x) &&
    typeof v.y === 'number' &&
    Number.isFinite(v.y)
  );
}

function validateCubic(raw: unknown, label: string): CubicBezier {
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid cubic segment in ${label}`);
  }
  if (
    !isFinitePoint(raw.p0) ||
    !isFinitePoint(raw.p1) ||
    !isFinitePoint(raw.p2) ||
    !isFinitePoint(raw.p3)
  ) {
    throw new Error(`Invalid control point in ${label}`);
  }
  return {
    p0: { x: raw.p0.x, y: raw.p0.y },
    p1: { x: raw.p1.x, y: raw.p1.y },
    p2: { x: raw.p2.x, y: raw.p2.y },
    p3: { x: raw.p3.x, y: raw.p3.y },
  };
}

function validateVariationSpec(
  raw: unknown,
  fallback: VariationSpec,
): VariationSpec {
  if (!isPlainObject(raw)) return cloneVariationSpec(fallback);
  const mode: VariationMode =
    raw.mode === 'fixed' || raw.mode === 'random' || raw.mode === 'progression'
      ? raw.mode
      : fallback.mode;
  const base =
    typeof raw.base === 'number' && Number.isFinite(raw.base)
      ? raw.base
      : fallback.base;
  const out: VariationSpec = { base, mode };
  if (typeof raw.range === 'number' && Number.isFinite(raw.range)) {
    out.range = raw.range;
  } else if (fallback.range !== undefined) {
    out.range = fallback.range;
  }
  if (typeof raw.step === 'number' && Number.isFinite(raw.step)) {
    out.step = raw.step;
  } else if (fallback.step !== undefined) {
    out.step = fallback.step;
  }
  if (typeof raw.min === 'number' && Number.isFinite(raw.min)) {
    out.min = raw.min;
  } else if (fallback.min !== undefined) {
    out.min = fallback.min;
  }
  if (typeof raw.max === 'number' && Number.isFinite(raw.max)) {
    out.max = raw.max;
  } else if (fallback.max !== undefined) {
    out.max = fallback.max;
  }
  return out;
}

function validateVariationParams(raw: unknown): InstanceVariationParams {
  if (!isPlainObject(raw)) return createDefaultVariationParams();
  return {
    scale: validateVariationSpec(raw.scale, DEFAULT_INSTANCE_VARIATION.scale),
    lengthScale: validateVariationSpec(
      raw.lengthScale,
      DEFAULT_INSTANCE_VARIATION.lengthScale,
    ),
    bendDeg: validateVariationSpec(
      raw.bendDeg,
      DEFAULT_INSTANCE_VARIATION.bendDeg,
    ),
    controlPointWobbleMm: validateVariationSpec(
      raw.controlPointWobbleMm,
      DEFAULT_INSTANCE_VARIATION.controlPointWobbleMm,
    ),
    wobbleNormalMm: validateVariationSpec(
      raw.wobbleNormalMm,
      DEFAULT_INSTANCE_VARIATION.wobbleNormalMm,
    ),
    widthScale: validateVariationSpec(
      raw.widthScale,
      DEFAULT_INSTANCE_VARIATION.widthScale,
    ),
    ...(isPlainObject(raw.sideScale)
      ? {
          sideScale: validateVariationSpec(
            raw.sideScale,
            DEFAULT_SIDE_SCALE_VARIATION,
          ),
        }
      : {}),
  };
}

function validateConnectionChoice(
  raw: unknown,
  label: string,
): ConnectionObjectChoice {
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid choice object in ${label}`);
  }
  const mode = raw.mode;
  if (
    mode !== 'single' &&
    mode !== 'weighted-random' &&
    mode !== 'cycle' &&
    mode !== 'by-progress'
  ) {
    throw new Error(`Invalid choice mode "${String(mode)}" in ${label}`);
  }
  if (!Array.isArray(raw.candidates)) {
    throw new Error(`Missing candidates array in ${label}`);
  }
  const candidates: ConnectionObjectCandidate[] = raw.candidates.map(
    (c, idx) => {
      if (!isPlainObject(c)) {
        throw new Error(`Invalid candidate #${idx} in ${label}`);
      }
      if (c.objectId !== null && typeof c.objectId !== 'string') {
        throw new Error(`Invalid candidate #${idx} objectId in ${label}`);
      }
      const weight =
        typeof c.weight === 'number' && Number.isFinite(c.weight)
          ? c.weight
          : 1;
      const out: ConnectionObjectCandidate = {
        objectId: c.objectId,
        weight,
      };
      if (typeof c.minU === 'number' && Number.isFinite(c.minU)) {
        out.minU = c.minU;
      }
      if (typeof c.maxU === 'number' && Number.isFinite(c.maxU)) {
        out.maxU = c.maxU;
      }
      return out;
    },
  );
  const out: ConnectionObjectChoice = { mode, candidates };
  if (typeof raw.seedOffset === 'number' && Number.isFinite(raw.seedOffset)) {
    out.seedOffset = raw.seedOffset;
  }
  return out;
}

function validateObjectDefinition(raw: unknown, key: string): ObjectDefinition {
  if (!isPlainObject(raw)) {
    throw new Error(`Object definition "${key}" must be an object`);
  }
  const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : key;
  const name =
    typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : id;

  if (raw.kind === 'primitive') {
    if (!Array.isArray(raw.spine)) {
      throw new Error(`Primitive object "${id}" is missing a spine array`);
    }
    const spine = raw.spine.map((seg, idx) =>
      validateCubic(seg, `primitive "${id}" spine[${idx}]`),
    );
    const cloned = JSON.parse(JSON.stringify(raw)) as PrimitiveObjectDef;
    return createPrimitiveObject({
      ...cloned,
      id,
      name,
      spine,
      variation: validateVariationParams(raw.variation),
    });
  }

  if (raw.kind === 'composite') {
    if (!Array.isArray(raw.nodes)) {
      throw new Error(`Composite object "${id}" is missing a nodes array`);
    }
    const cloned = JSON.parse(JSON.stringify(raw)) as CompositeObjectDef;
    const nodes = cloned.nodes.map((n, idx) => {
      if (n.attachTo?.choice !== undefined) {
        return {
          ...n,
          attachTo: {
            ...n.attachTo,
            choice: validateConnectionChoice(
              n.attachTo.choice,
              `composite "${id}" node[${idx}].attachTo.choice`,
            ),
          },
        };
      }
      return n;
    });
    const rules = (Array.isArray(cloned.rules) ? cloned.rules : []).map(
      (r, idx) => {
        if (r.choice !== undefined) {
          return {
            ...r,
            choice: validateConnectionChoice(
              r.choice,
              `composite "${id}" rule[${idx}].choice`,
            ),
          };
        }
        return r;
      },
    );
    return createCompositeObject({
      ...cloned,
      id,
      name,
      nodes,
      rules,
      openingPromotion:
        raw.openingPromotion === 'manual' ? 'manual' : 'auto-unoccupied',
      variation: validateVariationParams(raw.variation),
    });
  }

  throw new Error(
    `Object "${id}" has invalid kind "${String(raw.kind)}" (expected "primitive" or "composite")`,
  );
}

export function serializeObjectLibrary(library: ObjectLibrary): string {
  const sanitized: ObjectLibrary = {};
  for (const key of Object.keys(library)) {
    sanitized[key] = validateObjectDefinition(library[key], key);
  }
  return JSON.stringify({ version: 1, objects: sanitized }, null, 2);
}

export function deserializeObjectLibrary(json: string): ObjectLibrary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error(
      `Failed to parse ObjectLibrary JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!isPlainObject(parsed)) {
    throw new Error('ObjectLibrary JSON must be a JSON object');
  }

  const rawMap = isPlainObject(parsed.objects) ? parsed.objects : parsed;
  const out: ObjectLibrary = {};

  for (const key of Object.keys(rawMap)) {
    if (key === 'version' && typeof rawMap[key] === 'number') continue;
    const def = validateObjectDefinition(rawMap[key], key);
    out[def.id] = def;
  }

  return out;
}
