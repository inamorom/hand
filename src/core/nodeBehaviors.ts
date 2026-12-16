/**
 * Open Extensible Node Behavior Plugin Architecture (`NodeBehaviorRegistry`).
 *
 * Allows new composable node behaviors (filtering, continuity, per-instance
 * variations, attachment generators, botanical tropism, vector-field warps,
 * geometric transforms, head collision tags, and custom user plugins) to be
 * registered at runtime without modifying UI or evaluators.
 */

import type {
  Continuity,
  CubicBezier,
  EnvelopeChannelId,
  SocketFrame,
  SpineSample,
  StrokeEnvelopeSet,
  Vec2,
  WobbleConfig,
} from './types';
import {
  addVec,
  buildSpineArcLut,
  distVec,
  dotVec,
  evalCubic,
  evalCubicCurvature,
  evalCubicDeriv1,
  lenVec,
  lerpVec,
  normVec,
  perpLeft,
  rotVec,
  sampleSpineByArcLength,
  scaleVec,
  spineArcLength,
  subVec,
} from './geometry';
import { enforceChainContinuity, measureJoinDelta } from './continuity';
import { createSocket } from './socket';
import { hashSeed, mulberry32 } from './prng';
import {
  ENVELOPE_CHANNEL_ORDER,
  enforceEnvelopeChainContinuity,
  type EnvelopeContinuity,
  type ParamEnvelope,
  type SolvedSegmentSpline,
} from './envelopes';
import {
  createVectorFieldEvaluator,
  fitCubicChainToSamples,
  type CurveParamSchemaField,
  type VectorFieldPresetId,
} from './curveGenerators';
// Types only (erased at build time): the object model owns these shapes.
import type { OpeningMetadata, VariationSpec } from './objects';

// ---------------------------------------------------------------------------
// Plugin Architecture & Context Contracts
// ---------------------------------------------------------------------------

export type NodeBehaviorCategory =
  | 'geometry'
  | 'attachment'
  | 'filtering'
  | 'variation'
  | 'field'
  | 'continuity'
  | 'custom';

/**
 * An opening as a behaviour sees it: the same `OpeningMetadata` the object
 * model uses (number, label, role, tags, side, continuity, pen-up…), plus its
 * frame on the sheet and how many connections it already carries.
 */
export interface BehaviorOpening extends OpeningMetadata {
  frame: SocketFrame;
  occupiedCount: number;
}

export interface BehaviorChildPlacement {
  id: string;
  sourceOpeningId?: string;
  frame: SocketFrame;
  angleOffsetDeg: number;
  tiltDeg: number;
  scale: number;
  index: number;
  tags: string[];
  metadata?: Record<string, unknown>;
}

export interface BehaviorHeadBound {
  center: Vec2;
  radiusMm: number;
  label?: string;
  groupTag?: string;
  avoidancePriority?: number;
  collided?: boolean;
}

export interface BehaviorContinuityConfig {
  entry: Continuity;
  exit: Continuity;
  handleRatio?: number;
  penUpBefore?: boolean;
  channelContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
  prevSegment?: CubicBezier;
  nextSegment?: CubicBezier;
}

/** The one variation description of hand: the object model's `VariationSpec`. */
export type VariationParamSpec = VariationSpec;

export interface NodeBehaviorContext {
  nodeId: string;
  seed: number | string;
  instanceIndex: number;
  spine: CubicBezier[];
  samples: SpineSample[];
  entry: SocketFrame;
  exit: SocketFrame;
  lockedSockets?: {
    entry?: boolean;
    exit?: boolean;
  };
  openings: BehaviorOpening[];
  placements: BehaviorChildPlacement[];
  continuity?: BehaviorContinuityConfig;
  envelopes?: StrokeEnvelopeSet;
  solvedEnvelopeSplines?: Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>;
  headBounds: BehaviorHeadBound[];
  widthScale: number;
  wobble?: Partial<WobbleConfig>;
  metadata: Record<string, unknown>;
  appliedBehaviors: string[];
  warnings: string[];
}

export interface NodeBehaviorDefinition {
  id: string;
  name: string;
  category: NodeBehaviorCategory;
  description: string;
  paramSchema: CurveParamSchemaField[];
  apply: (
    ctx: NodeBehaviorContext,
    params: Record<string, unknown>,
  ) => NodeBehaviorContext;
}

export interface NodeBehaviorInstance {
  id: string;
  behaviorId: string;
  enabled: boolean;
  params: Record<string, unknown>;
}

export interface CreateNodeBehaviorContextInput {
  nodeId?: string;
  seed?: number | string;
  instanceIndex?: number;
  spine: CubicBezier[];
  sampleStepMm?: number;
  lockedSockets?: { entry?: boolean; exit?: boolean };
  openings?: BehaviorOpening[];
  placements?: BehaviorChildPlacement[];
  continuity?: BehaviorContinuityConfig;
  envelopes?: StrokeEnvelopeSet;
  headBounds?: BehaviorHeadBound[];
  widthScale?: number;
  wobble?: Partial<WobbleConfig>;
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Internal Geometry & Context Cloning Helpers
// ---------------------------------------------------------------------------

function clampNum(v: number, lo: number, hi: number): number {
  const a = lo <= hi ? lo : hi;
  const b = lo <= hi ? hi : lo;
  return v < a ? a : v > b ? b : v;
}

function numParam(
  params: Record<string, unknown>,
  key: string,
  fallback: number,
  min = -1e9,
  max = 1e9,
): number {
  const raw = params[key];
  const val = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(val)) return fallback;
  return clampNum(val, min, max);
}

function boolParam(
  params: Record<string, unknown>,
  key: string,
  fallback: boolean,
): boolean {
  const raw = params[key];
  if (typeof raw === 'boolean') return raw;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function strParam(
  params: Record<string, unknown>,
  key: string,
  fallback: string,
): string {
  const raw = params[key];
  return typeof raw === 'string' ? raw : fallback;
}

function cloneSeg(seg: CubicBezier): CubicBezier {
  return {
    p0: { x: seg.p0.x, y: seg.p0.y },
    p1: { x: seg.p1.x, y: seg.p1.y },
    p2: { x: seg.p2.x, y: seg.p2.y },
    p3: { x: seg.p3.x, y: seg.p3.y },
  };
}

function cloneSocket(s: SocketFrame): SocketFrame {
  return {
    pos: { x: s.pos.x, y: s.pos.y },
    tangent: { x: s.tangent.x, y: s.tangent.y },
    curvature: s.curvature,
    heightClass: s.heightClass,
    continuity: s.continuity,
    ...(s.channelState
      ? {
          channelState: Object.fromEntries(
            Object.entries(s.channelState).map(([k, v]) => [k, v ? { ...v } : v]),
          ) as SocketFrame['channelState'],
        }
      : {}),
  };
}

function cloneOpening(op: BehaviorOpening): BehaviorOpening {
  return {
    ...op,
    tags: [...op.tags],
    frame: cloneSocket(op.frame),
    ...(op.channelContinuity
      ? { channelContinuity: { ...op.channelContinuity } }
      : {}),
  };
}

function resolveSegEntryTangent(seg: CubicBezier): Vec2 {
  const d = subVec(seg.p1, seg.p0);
  if (lenVec(d) > 1e-8) return normVec(d);
  const dNear = evalCubicDeriv1(seg, 0.002);
  if (lenVec(dNear) > 1e-8) return normVec(dNear);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-8) return normVec(chord);
  return { x: 1, y: 0 };
}

function resolveSegExitTangent(seg: CubicBezier): Vec2 {
  const d = subVec(seg.p3, seg.p2);
  if (lenVec(d) > 1e-8) return normVec(d);
  const dNear = evalCubicDeriv1(seg, 0.998);
  if (lenVec(dNear) > 1e-8) return normVec(dNear);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-8) return normVec(chord);
  return { x: 1, y: 0 };
}

function deriveEndFrames(
  spine: CubicBezier[],
  entryCont: Continuity = 'G1',
  exitCont: Continuity = 'G1',
): { entry: SocketFrame; exit: SocketFrame } {
  if (spine.length === 0) {
    return {
      entry: createSocket({ x: 0, y: 0 }, { x: 1, y: 0 }, 'free', entryCont, 0),
      exit: createSocket({ x: 0, y: 0 }, { x: 1, y: 0 }, 'free', exitCont, 0),
    };
  }
  const first = spine[0];
  const last = spine[spine.length - 1];
  return {
    entry: createSocket(
      first.p0,
      resolveSegEntryTangent(first),
      'free',
      entryCont,
      evalCubicCurvature(first, 0),
    ),
    exit: createSocket(
      last.p3,
      resolveSegExitTangent(last),
      'free',
      exitCont,
      evalCubicCurvature(last, 1),
    ),
  };
}

function cloneContext(ctx: NodeBehaviorContext): NodeBehaviorContext {
  return {
    nodeId: ctx.nodeId,
    seed: ctx.seed,
    instanceIndex: ctx.instanceIndex,
    spine: ctx.spine.map(cloneSeg),
    samples: ctx.samples.map((s) => ({
      s: s.s,
      u: s.u,
      pos: { x: s.pos.x, y: s.pos.y },
      tangent: { x: s.tangent.x, y: s.tangent.y },
      normal: { x: s.normal.x, y: s.normal.y },
      curvature: s.curvature,
    })),
    entry: cloneSocket(ctx.entry),
    exit: cloneSocket(ctx.exit),
    ...(ctx.lockedSockets ? { lockedSockets: { ...ctx.lockedSockets } } : {}),
    openings: ctx.openings.map(cloneOpening),
    placements: ctx.placements.map((p) => ({
      ...p,
      frame: cloneSocket(p.frame),
      tags: [...p.tags],
      ...(p.metadata ? { metadata: { ...p.metadata } } : {}),
    })),
    ...(ctx.continuity
      ? {
          continuity: {
            ...ctx.continuity,
            ...(ctx.continuity.channelContinuity
              ? { channelContinuity: { ...ctx.continuity.channelContinuity } }
              : {}),
            ...(ctx.continuity.prevSegment
              ? { prevSegment: cloneSeg(ctx.continuity.prevSegment) }
              : {}),
            ...(ctx.continuity.nextSegment
              ? { nextSegment: cloneSeg(ctx.continuity.nextSegment) }
              : {}),
          },
        }
      : {}),
    ...(ctx.envelopes
      ? {
          envelopes: {
            channels: { ...ctx.envelopes.channels },
            ...(ctx.envelopes.entryContinuity
              ? { entryContinuity: { ...ctx.envelopes.entryContinuity } }
              : {}),
          },
        }
      : {}),
    ...(ctx.solvedEnvelopeSplines
      ? { solvedEnvelopeSplines: { ...ctx.solvedEnvelopeSplines } }
      : {}),
    headBounds: ctx.headBounds.map((hb) => ({
      ...hb,
      center: { x: hb.center.x, y: hb.center.y },
    })),
    widthScale: ctx.widthScale,
    ...(ctx.wobble ? { wobble: { ...ctx.wobble } } : {}),
    metadata: { ...ctx.metadata },
    appliedBehaviors: [...ctx.appliedBehaviors],
    warnings: [...ctx.warnings],
  };
}

function syncContextGeometry(
  ctx: NodeBehaviorContext,
  newSpine: CubicBezier[],
  sampleStepMm = 0.5,
): NodeBehaviorContext {
  const spine = newSpine.map(cloneSeg);
  const samples = sampleSpineByArcLength(spine, sampleStepMm);
  const entryCont = ctx.continuity?.entry ?? ctx.entry.continuity ?? 'G1';
  const exitCont = ctx.continuity?.exit ?? ctx.exit.continuity ?? 'G1';
  const { entry, exit } = deriveEndFrames(spine, entryCont, exitCont);
  return {
    ...ctx,
    spine,
    samples,
    entry,
    exit,
  };
}

export function createNodeBehaviorContext(
  input: CreateNodeBehaviorContextInput,
): NodeBehaviorContext {
  const spine = input.spine.map(cloneSeg);
  const samples = sampleSpineByArcLength(spine, input.sampleStepMm ?? 0.5);
  const entryCont = input.continuity?.entry ?? 'G1';
  const exitCont = input.continuity?.exit ?? 'G1';
  const { entry, exit } = deriveEndFrames(spine, entryCont, exitCont);

  return {
    nodeId: input.nodeId ?? 'node',
    seed: input.seed ?? 'node-seed',
    instanceIndex: input.instanceIndex ?? 0,
    spine,
    samples,
    entry,
    exit,
    ...(input.lockedSockets ? { lockedSockets: { ...input.lockedSockets } } : {}),
    openings: (input.openings ?? []).map(cloneOpening),
    placements: (input.placements ?? []).map((p) => ({
      ...p,
      frame: cloneSocket(p.frame),
      tags: [...p.tags],
      ...(p.metadata ? { metadata: { ...p.metadata } } : {}),
    })),
    ...(input.continuity ? { continuity: { ...input.continuity } } : {}),
    ...(input.envelopes
      ? {
          envelopes: {
            channels: { ...input.envelopes.channels },
            ...(input.envelopes.entryContinuity
              ? { entryContinuity: { ...input.envelopes.entryContinuity } }
              : {}),
          },
        }
      : {}),
    headBounds: (input.headBounds ?? []).map((hb) => ({
      ...hb,
      center: { x: hb.center.x, y: hb.center.y },
    })),
    widthScale:
      input.widthScale !== undefined && Number.isFinite(input.widthScale)
        ? input.widthScale
        : 1.0,
    ...(input.wobble ? { wobble: { ...input.wobble } } : {}),
    metadata: { ...(input.metadata ?? {}) },
    appliedBehaviors: [],
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Exact de Casteljau Subdivision for Trimming
// ---------------------------------------------------------------------------

function splitCubicAt(seg: CubicBezier, tRaw: number): [CubicBezier, CubicBezier] {
  const t = clampNum(tRaw, 0, 1);
  const p01 = lerpVec(seg.p0, seg.p1, t);
  const p12 = lerpVec(seg.p1, seg.p2, t);
  const p23 = lerpVec(seg.p2, seg.p3, t);
  const p012 = lerpVec(p01, p12, t);
  const p123 = lerpVec(p12, p23, t);
  const p0123 = lerpVec(p012, p123, t);
  return [
    { p0: { ...seg.p0 }, p1: p01, p2: p012, p3: p0123 },
    { p0: { ...p0123 }, p1: p123, p2: p23, p3: { ...seg.p3 } },
  ];
}

function locateArcLengthParam(
  spine: CubicBezier[],
  targetS: number,
): { segIdx: number; t: number } {
  if (spine.length === 0) return { segIdx: 0, t: 0 };
  const lut = buildSpineArcLut(spine, 64);
  const { stepsPerSeg, cumS, totalLen } = lut;
  if (totalLen <= 1e-12 || targetS <= 0) return { segIdx: 0, t: 0 };
  if (targetS >= totalLen) return { segIdx: spine.length - 1, t: 1 };

  let lo = 0;
  let hi = cumS.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= targetS) lo = mid;
    else hi = mid;
  }
  const segIdx = Math.min(spine.length - 1, Math.floor(lo / stepsPerSeg));
  const k = lo - segIdx * stepsPerSeg;
  const ds = cumS[lo + 1] - cumS[lo];
  const frac = ds > 1e-12 ? (targetS - cumS[lo]) / ds : 0;
  return { segIdx, t: clampNum((k + frac) / stepsPerSeg, 0, 1) };
}

function trimSpineByNormalizedArcLength(
  spine: CubicBezier[],
  uStartRaw: number,
  uEndRaw: number,
): CubicBezier[] {
  if (spine.length === 0) return [];
  const uStart = clampNum(uStartRaw, 0, 0.999);
  const uEnd = clampNum(uEndRaw, uStart + 1e-4, 1);
  if (uStart <= 1e-6 && uEnd >= 1 - 1e-6) {
    return spine.map(cloneSeg);
  }

  const totalLen = spineArcLength(spine);
  if (totalLen < 1e-9) return spine.map(cloneSeg);

  const locStart = locateArcLengthParam(spine, uStart * totalLen);
  const locEnd = locateArcLengthParam(spine, uEnd * totalLen);

  if (locStart.segIdx === locEnd.segIdx) {
    const [, afterStart] = splitCubicAt(spine[locStart.segIdx], locStart.t);
    const rem = 1 - locStart.t;
    const localEndT = rem > 1e-9 ? clampNum((locEnd.t - locStart.t) / rem, 0, 1) : 1;
    const [mid] = splitCubicAt(afterStart, localEndT);
    return [mid];
  }

  const out: CubicBezier[] = [];
  if (locStart.t < 1 - 1e-6) {
    const [, firstPart] = splitCubicAt(spine[locStart.segIdx], locStart.t);
    out.push(firstPart);
  }
  for (let i = locStart.segIdx + 1; i < locEnd.segIdx; i++) {
    out.push(cloneSeg(spine[i]));
  }
  if (locEnd.t > 1e-6) {
    const [lastPart] = splitCubicAt(spine[locEnd.segIdx], locEnd.t);
    out.push(lastPart);
  }
  return out.length > 0 ? out : [cloneSeg(spine[0])];
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ---------------------------------------------------------------------------
// 8 Built-In Composable Node Behaviors
// ---------------------------------------------------------------------------

function parseNumberList(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v >= 1)
      .map((v) => Math.floor(v));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw
      .split(/[,\s;]+/)
      .map((s) => Number(s.trim()))
      .filter((v) => Number.isFinite(v) && v >= 1)
      .map((v) => Math.floor(v));
  }
  return [];
}

function parseTagList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => String(v).trim())
      .filter((v) => v.length > 0);
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

const openingFilterBehavior: NodeBehaviorDefinition = {
  id: 'opening-filter',
  name: 'Opening Filter',
  category: 'filtering',
  description:
    'Filters available node openings by parity (even/odd), modulo, explicit index list, first/last/interior position, tags, side, role, and occupancy.',
  paramSchema: [
    {
      key: 'parity',
      label: 'Index Parity',
      type: 'select',
      default: 'any',
      options: [
        { value: 'any', label: 'Any' },
        { value: 'even', label: 'Even (#2, #4, #6...)' },
        { value: 'odd', label: 'Odd (#1, #3, #5...)' },
      ],
    },
    { key: 'modulo', label: 'Modulo N (0 = off)', type: 'number', default: 0, min: 0, max: 32, step: 1 },
    { key: 'moduloRemainder', label: 'Modulo Remainder', type: 'number', default: 0, min: 0, max: 31, step: 1 },
    { key: 'indexList', label: 'Explicit Indices (e.g. 1,3,5)', type: 'string', default: '' },
    {
      key: 'positionFilter',
      label: 'Sequence Position',
      type: 'select',
      default: 'any',
      options: [
        { value: 'any', label: 'Any Position' },
        { value: 'first', label: 'First Only' },
        { value: 'last', label: 'Last Only' },
        { value: 'interior', label: 'Interior Only' },
      ],
    },
    { key: 'requiredTags', label: 'Required Tags (comma-sep)', type: 'string', default: '' },
    {
      key: 'side',
      label: 'Side',
      type: 'select',
      default: 'any',
      options: [
        { value: 'any', label: 'Any Side' },
        { value: 'center', label: 'Center' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
    },
    {
      key: 'role',
      label: 'Opening Role',
      type: 'select',
      default: 'any',
      options: [
        { value: 'any', label: 'Any Role' },
        { value: 'station', label: 'Station' },
        { value: 'entry', label: 'Entry' },
        { value: 'exit', label: 'Exit' },
        { value: 'custom', label: 'Custom' },
      ],
    },
    { key: 'onlyUnoccupied', label: 'Only Unoccupied', type: 'boolean', default: false },
    { key: 'invert', label: 'Invert Match', type: 'boolean', default: false },
  ],
  apply: (ctx, params) => {
    const out = cloneContext(ctx);
    const parity = strParam(params, 'parity', 'any');
    const modulo = Math.floor(numParam(params, 'modulo', 0, 0, 1000));
    const moduloRem = Math.floor(numParam(params, 'moduloRemainder', 0, -1000, 1000));
    const indexList = parseNumberList(params.indexList);
    const indexSet = indexList.length > 0 ? new Set(indexList) : null;
    const positionFilter = strParam(params, 'positionFilter', 'any');
    const requiredTags = parseTagList(params.requiredTags);
    const side = strParam(params, 'side', 'any');
    const role = strParam(params, 'role', 'any');
    const onlyUnoccupied = boolParam(params, 'onlyUnoccupied', false);
    const invert = boolParam(params, 'invert', false);

    const total = out.openings.length;
    const matched: BehaviorOpening[] = [];
    const rejectedIds: string[] = [];

    for (let pos = 0; pos < total; pos++) {
      const op = out.openings[pos];
      let ok = true;

      if (parity === 'even' && op.index % 2 !== 0) ok = false;
      if (parity === 'odd' && op.index % 2 === 0) ok = false;

      if (ok && modulo >= 1) {
        const expected = ((moduloRem % modulo) + modulo) % modulo;
        const actual = ((op.index % modulo) + modulo) % modulo;
        if (actual !== expected) ok = false;
      }

      if (ok && indexSet && !indexSet.has(op.index)) ok = false;

      if (ok && positionFilter === 'first' && pos !== 0) ok = false;
      if (ok && positionFilter === 'last' && pos !== total - 1) ok = false;
      if (ok && positionFilter === 'interior' && (pos === 0 || pos === total - 1)) {
        ok = false;
      }

      if (ok && requiredTags.length > 0) {
        for (const tag of requiredTags) {
          if (!op.tags.includes(tag)) {
            ok = false;
            break;
          }
        }
      }

      if (ok && side !== 'any' && op.side !== side) ok = false;
      if (ok && role !== 'any' && op.role !== role) ok = false;
      if (ok && onlyUnoccupied && op.occupiedCount >= op.maxConnections) ok = false;

      const keep = invert ? !ok : ok;
      if (keep) matched.push(op);
      else rejectedIds.push(op.id);
    }

    out.openings = matched;
    out.metadata = {
      ...out.metadata,
      openingFilter: {
        matchedCount: matched.length,
        rejectedCount: rejectedIds.length,
        matchedIds: matched.map((m) => m.id),
      },
    };
    return out;
  },
};

const continuityEnforcerBehavior: NodeBehaviorDefinition = {
  id: 'continuity-enforcer',
  name: 'Continuity Enforcer',
  category: 'continuity',
  description:
    'Enforces per-endpoint geometric continuity (G0/G1/C1/G2), cross-stroke 1D channel continuity (width/pressure/tilt/speed/wetness), and pen-up jumps.',
  paramSchema: [
    {
      key: 'entryContinuity',
      label: 'Entry Continuity',
      type: 'select',
      default: 'G2',
      options: [
        { value: 'G0', label: 'G0 (Position)' },
        { value: 'G1', label: 'G1 (Tangent)' },
        { value: 'C1', label: 'C1 (Velocity)' },
        { value: 'G2', label: 'G2 (Curvature)' },
      ],
    },
    {
      key: 'exitContinuity',
      label: 'Exit Continuity',
      type: 'select',
      default: 'G2',
      options: [
        { value: 'G0', label: 'G0 (Position)' },
        { value: 'G1', label: 'G1 (Tangent)' },
        { value: 'C1', label: 'C1 (Velocity)' },
        { value: 'G2', label: 'G2 (Curvature)' },
      ],
    },
    { key: 'handleRatio', label: 'Handle Ratio (0 = auto)', type: 'range', default: 0, min: 0, max: 2.0, step: 0.05 },
    { key: 'penUpBefore', label: 'Pen-Up Jump Before', type: 'boolean', default: false },
    { key: 'enforceInternalJoints', label: 'Enforce Internal Joints', type: 'boolean', default: true },
    {
      key: 'widthContinuity',
      label: 'Width 1D Continuity',
      type: 'select',
      default: 'C1',
      options: [
        { value: 'none', label: 'None' },
        { value: 'C0', label: 'C0' },
        { value: 'C1', label: 'C1' },
        { value: 'C2', label: 'C2' },
      ],
    },
    {
      key: 'pressureContinuity',
      label: 'Pressure 1D Continuity',
      type: 'select',
      default: 'C1',
      options: [
        { value: 'none', label: 'None' },
        { value: 'C0', label: 'C0' },
        { value: 'C1', label: 'C1' },
        { value: 'C2', label: 'C2' },
      ],
    },
    {
      key: 'tiltContinuity',
      label: 'Tilt 1D Continuity',
      type: 'select',
      default: 'C1',
      options: [
        { value: 'none', label: 'None' },
        { value: 'C0', label: 'C0' },
        { value: 'C1', label: 'C1' },
        { value: 'C2', label: 'C2' },
      ],
    },
    {
      key: 'speedContinuity',
      label: 'Speed 1D Continuity',
      type: 'select',
      default: 'C0',
      options: [
        { value: 'none', label: 'None' },
        { value: 'C0', label: 'C0' },
        { value: 'C1', label: 'C1' },
        { value: 'C2', label: 'C2' },
      ],
    },
    {
      key: 'wetnessContinuity',
      label: 'Wetness 1D Continuity',
      type: 'select',
      default: 'C1',
      options: [
        { value: 'none', label: 'None' },
        { value: 'C0', label: 'C0' },
        { value: 'C1', label: 'C1' },
        { value: 'C2', label: 'C2' },
      ],
    },
  ],
  apply: (ctx, params) => {
    let out = cloneContext(ctx);
    const entryCont = strParam(params, 'entryContinuity', 'G2') as Continuity;
    const exitCont = strParam(params, 'exitContinuity', 'G2') as Continuity;
    const rawRatio = numParam(params, 'handleRatio', 0, 0, 5);
    const handleRatio = rawRatio > 0 ? rawRatio : undefined;
    const penUpBefore = boolParam(params, 'penUpBefore', false);
    const enforceInternal = boolParam(params, 'enforceInternalJoints', true);

    const channelContinuity: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>> = {
      width: strParam(params, 'widthContinuity', 'C1') as EnvelopeContinuity,
      pressure: strParam(params, 'pressureContinuity', 'C1') as EnvelopeContinuity,
      tilt: strParam(params, 'tiltContinuity', 'C1') as EnvelopeContinuity,
      speed: strParam(params, 'speedContinuity', 'C0') as EnvelopeContinuity,
      wetness: strParam(params, 'wetnessContinuity', 'C1') as EnvelopeContinuity,
    };

    const spine = out.spine.map(cloneSeg);
    let entryJoinReport: ReturnType<typeof measureJoinDelta> | undefined;
    const internalJoins: Array<ReturnType<typeof measureJoinDelta>> = [];

    if (!penUpBefore && out.continuity?.prevSegment && spine.length > 0) {
      spine[0] = enforceChainContinuity(
        out.continuity.prevSegment,
        spine[0],
        entryCont,
        handleRatio,
      );
      entryJoinReport = measureJoinDelta(out.continuity.prevSegment, spine[0]);
    }

    if (enforceInternal && spine.length > 1) {
      for (let i = 1; i < spine.length; i++) {
        spine[i] = enforceChainContinuity(spine[i - 1], spine[i], entryCont, handleRatio);
        internalJoins.push(measureJoinDelta(spine[i - 1], spine[i]));
      }
    }

    out.continuity = {
      ...(out.continuity ?? {}),
      entry: entryCont,
      exit: exitCont,
      ...(handleRatio !== undefined ? { handleRatio } : {}),
      penUpBefore,
      channelContinuity,
    };

    out = syncContextGeometry(out, spine);

    // Update envelopes & solve optional cross-stroke 1D continuity if previous envelope provided
    if (out.envelopes) {
      out.envelopes = {
        ...out.envelopes,
        entryContinuity: {
          ...(out.envelopes.entryContinuity ?? {}),
          ...channelContinuity,
        },
      };

      const prevEnv = out.metadata.prevEnvelopes as
        | { lengthMm: number; channels: Partial<Record<EnvelopeChannelId, ParamEnvelope>> }
        | undefined;
      if (prevEnv && !penUpBefore) {
        const curLen = Math.max(0.1, spineArcLength(out.spine));
        const solvedMap: Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>> = {
          ...(out.solvedEnvelopeSplines ?? {}),
        };
        for (const ch of ENVELOPE_CHANNEL_ORDER) {
          const curChEnv = out.envelopes.channels[ch];
          const prevChEnv = prevEnv.channels[ch];
          const chCont = channelContinuity[ch] ?? 'none';
          if (curChEnv && prevChEnv && chCont !== 'none') {
            const solved = enforceEnvelopeChainContinuity([
              {
                id: `${out.nodeId}:prev`,
                lengthMm: prevEnv.lengthMm,
                envelope: prevChEnv,
                entryContinuity: 'none',
              },
              {
                id: out.nodeId,
                lengthMm: curLen,
                envelope: curChEnv,
                entryContinuity: chCont,
              },
            ]);
            if (solved.segments[1]) {
              solvedMap[ch] = solved.segments[1];
            }
          }
        }
        out.solvedEnvelopeSplines = solvedMap;
      }
    }

    // Propagate continuity & penUp flags onto entry/exit openings
    out.openings = out.openings.map((op) => {
      if (op.role === 'entry') {
        return {
          ...op,
          continuity: entryCont,
          penUp: penUpBefore,
          channelContinuity: { ...op.channelContinuity, ...channelContinuity },
          frame: cloneSocket(out.entry),
        };
      }
      if (op.role === 'exit') {
        return {
          ...op,
          continuity: exitCont,
          channelContinuity: { ...op.channelContinuity, ...channelContinuity },
          frame: cloneSocket(out.exit),
        };
      }
      return op;
    });

    out.metadata = {
      ...out.metadata,
      continuityReport: {
        entry: entryCont,
        exit: exitCont,
        penUpBefore,
        channelContinuity,
        ...(entryJoinReport ? { entryJoin: entryJoinReport } : {}),
        internalJoins,
      },
    };
    return out;
  },
};

function evalVariation(
  base: number,
  variation: number,
  mode: 'fixed' | 'random' | 'progression',
  rng: () => number,
  instanceIndex: number,
  min: number,
  max: number,
  specOverride?: VariationParamSpec,
): number {
  const effectiveBase = specOverride ? specOverride.base : base;
  const effectiveMode = specOverride ? specOverride.mode : mode;
  const lo = specOverride?.min ?? min;
  const hi = specOverride?.max ?? max;
  if (effectiveMode === 'fixed') {
    return clampNum(effectiveBase, lo, hi);
  }
  if (effectiveMode === 'progression') {
    const step = specOverride?.step ?? variation;
    return clampNum(effectiveBase + instanceIndex * step, lo, hi);
  }
  const range = specOverride?.range ?? variation;
  return clampNum(effectiveBase + (rng() * 2 - 1) * range, lo, hi);
}

const instanceVariationBehavior: NodeBehaviorDefinition = {
  id: 'instance-variation',
  name: 'Instance Variation',
  category: 'variation',
  description:
    'Deterministic per-instance variation (fixed/random/progression) for control-point wobble with locked connected sockets, length, bend, explicit 1:1 scale, spine wobble, and width.',
  paramSchema: [
    {
      key: 'mode',
      label: 'Variation Mode',
      type: 'select',
      default: 'random',
      options: [
        { value: 'fixed', label: 'Fixed' },
        { value: 'random', label: 'Seeded Random' },
        { value: 'progression', label: 'Index Progression' },
      ],
    },
    { key: 'controlPointWobbleMm', label: 'Control-Point Wobble', type: 'range', default: 0, min: 0, max: 16, step: 0.2, unit: 'mm' },
    { key: 'lockConnectedSockets', label: 'Lock Connected Sockets', type: 'boolean', default: true },
    { key: 'lengthScale', label: 'Length Scale', type: 'range', default: 1.0, min: 0.2, max: 3.0, step: 0.05 },
    { key: 'lengthVariation', label: 'Length Variation / Step', type: 'range', default: 0, min: -0.8, max: 0.8, step: 0.02 },
    { key: 'bendDeg', label: 'Bend Angle', type: 'range', default: 0, min: -90, max: 90, step: 1, unit: '°' },
    { key: 'bendVariationDeg', label: 'Bend Variation / Step', type: 'range', default: 0, min: -45, max: 45, step: 1, unit: '°' },
    { key: 'scale', label: 'Explicit Uniform Scale', type: 'range', default: 1.0, min: 0.1, max: 4.0, step: 0.05 },
    { key: 'scaleVariation', label: 'Scale Variation / Step', type: 'range', default: 0, min: -0.5, max: 0.5, step: 0.02 },
    { key: 'spineWobbleNormalMm', label: 'Spine Wobble Amp', type: 'range', default: 0, min: 0, max: 6, step: 0.1, unit: 'mm' },
    { key: 'spineWobbleCurvature', label: 'Spine Curvature Wobble', type: 'range', default: 0, min: 0, max: 4, step: 0.1 },
    { key: 'widthScale', label: 'Width Scale', type: 'range', default: 1.0, min: 0.2, max: 3.0, step: 0.05 },
    { key: 'widthVariation', label: 'Width Variation / Step', type: 'range', default: 0, min: -0.6, max: 0.6, step: 0.02 },
  ],
  apply: (ctx, params) => {
    let out = cloneContext(ctx);
    const mode = strParam(params, 'mode', 'random') as
      | 'fixed'
      | 'random'
      | 'progression';
    const lockSockets = boolParam(params, 'lockConnectedSockets', true);
    const specs = (params.specs ?? {}) as Partial<
      Record<string, VariationParamSpec>
    >;

    const rng = mulberry32(
      hashSeed(`${out.seed}:${out.nodeId}:var:${out.instanceIndex}`),
    );

    const cpWobbleMm = evalVariation(
      numParam(params, 'controlPointWobbleMm', 0, 0, 40),
      0,
      'fixed',
      rng,
      out.instanceIndex,
      0,
      40,
      specs.controlPointWobbleMm,
    );
    const lengthScale = evalVariation(
      numParam(params, 'lengthScale', 1.0, 0.1, 5.0),
      numParam(params, 'lengthVariation', 0, -2, 2),
      mode,
      rng,
      out.instanceIndex,
      0.1,
      5.0,
      specs.lengthScale,
    );
    const bendDeg = evalVariation(
      numParam(params, 'bendDeg', 0, -180, 180),
      numParam(params, 'bendVariationDeg', 0, -90, 90),
      mode,
      rng,
      out.instanceIndex,
      -180,
      180,
      specs.bendDeg,
    );
    // Explicit 1.0 default: never shrinks automatically unless user changes scale / scaleVariation!
    const uniformScale = evalVariation(
      numParam(params, 'scale', 1.0, 0.05, 10.0),
      numParam(params, 'scaleVariation', 0, -2, 2),
      mode,
      rng,
      out.instanceIndex,
      0.05,
      10.0,
      specs.scale,
    );
    const spineWobbleNormalMm = evalVariation(
      numParam(params, 'spineWobbleNormalMm', 0, 0, 20),
      0,
      'fixed',
      rng,
      out.instanceIndex,
      0,
      20,
      specs.wobbleNormalMm,
    );
    const spineWobbleCurvature = numParam(params, 'spineWobbleCurvature', 0, 0, 20);
    const widthScale = evalVariation(
      numParam(params, 'widthScale', 1.0, 0.1, 5.0),
      numParam(params, 'widthVariation', 0, -2, 2),
      mode,
      rng,
      out.instanceIndex,
      0.1,
      5.0,
      specs.widthScale,
    );

    const entryLocked = lockSockets && (out.lockedSockets?.entry ?? true);
    const exitLocked = lockSockets && (out.lockedSockets?.exit ?? false);
    const entryCont = out.continuity?.entry ?? out.entry.continuity ?? 'G1';
    const exitCont = out.continuity?.exit ?? out.exit.continuity ?? 'G1';

    const spine = out.spine.map(cloneSeg);
    if (spine.length > 0) {
      const origin = { ...spine[0].p0 };
      const tEntry = resolveSegEntryTangent(spine[0]);
      const nEntry = perpLeft(tEntry);
      const tExitOrig = resolveSegExitTangent(spine[spine.length - 1]);

      // 1) Explicit uniform scale & axial length scale anchored at entry (only if exit isn't locked)
      const effScale = uniformScale;
      const effLen = lengthScale;
      if (!exitLocked && (Math.abs(effScale - 1) > 1e-6 || Math.abs(effLen - 1) > 1e-6)) {
        const scalePt = (p: Vec2): Vec2 => {
          const rel = subVec(p, origin);
          const along = dotVec(rel, tEntry) * effScale * effLen;
          const across = dotVec(rel, nEntry) * effScale;
          return addVec(
            origin,
            addVec(scaleVec(tEntry, along), scaleVec(nEntry, across)),
          );
        };
        for (let i = 0; i < spine.length; i++) {
          spine[i] = {
            p0: scalePt(spine[i].p0),
            p1: scalePt(spine[i].p1),
            p2: scalePt(spine[i].p2),
            p3: scalePt(spine[i].p3),
          };
        }
      }

      // 2) Smooth progressive bend (0 deg at entry, bendDeg at exit -> preserves locked entry position & tangent!)
      if (!exitLocked && Math.abs(bendDeg) > 1e-5) {
        const bendRad = (bendDeg * Math.PI) / 180;
        const nSeg = spine.length;
        const bendPt = (p: Vec2, frac: number): Vec2 => {
          const rel = subVec(p, origin);
          return addVec(origin, rotVec(rel, bendRad * frac));
        };
        for (let i = 0; i < nSeg; i++) {
          const f0 = i / nSeg;
          const f1 = (i + 1 / 3) / nSeg;
          const f2 = (i + 2 / 3) / nSeg;
          const f3 = (i + 1) / nSeg;
          spine[i] = {
            p0: i === 0 && entryLocked ? { ...origin } : bendPt(spine[i].p0, f0),
            p1:
              i === 0 && entryLocked && entryCont !== 'G0'
                ? { ...spine[i].p1 }
                : bendPt(spine[i].p1, f1),
            p2: bendPt(spine[i].p2, f2),
            p3: bendPt(spine[i].p3, f3),
          };
        }
      }

      // 3) Control-point wobble strictly respecting locked connected sockets & G0/G1/C1/G2 continuity
      if (cpWobbleMm > 1e-6) {
        const randOffset2D = (): Vec2 => ({
          x: (rng() * 2 - 1) * cpWobbleMm,
          y: (rng() * 2 - 1) * cpWobbleMm,
        });
        const randScalar = (): number => (rng() * 2 - 1) * cpWobbleMm;
        const nSeg = spine.length;

        // First perturb interior segment junction anchors (keeping C0 shared point & handle offsets)
        for (let i = 0; i < nSeg - 1; i++) {
          const dJ = randOffset2D();
          spine[i].p3 = addVec(spine[i].p3, dJ);
          spine[i].p2 = addVec(spine[i].p2, dJ);
          spine[i + 1].p0 = { ...spine[i].p3 };
          spine[i + 1].p1 = addVec(spine[i + 1].p1, dJ);
        }

        // Perturb handles while respecting locked entry/exit continuity invariants
        for (let i = 0; i < nSeg; i++) {
          const seg = spine[i];
          const isFirst = i === 0;
          const isLast = i === nSeg - 1;

          // p1 of segment i
          if (isFirst && entryLocked) {
            if (entryCont === 'G0') {
              seg.p1 = addVec(seg.p1, randOffset2D());
            } else if (entryCont === 'G1') {
              // Slide p1 along tEntry only -> exact 0-degree entry tangent preserved
              const curLen = distVec(seg.p1, seg.p0);
              const delta = clampNum(randScalar(), -curLen * 0.45, curLen * 0.65);
              seg.p1 = addVec(seg.p1, scaleVec(tEntry, delta));
            }
            // C1 and G2 lock p1 strictly so velocity and |p1-p0| stay exact
          } else if (isLast && exitLocked && exitCont === 'G2' && nSeg > 1) {
            // Slide p1 along exit tangent -> exact exit G2 curvature preserved
            seg.p1 = addVec(seg.p1, scaleVec(tExitOrig, randScalar()));
          } else {
            seg.p1 = addVec(seg.p1, randOffset2D());
          }

          // p2 of segment i
          if (isFirst && entryLocked && entryCont === 'G2') {
            if (!(isLast && exitLocked && (exitCont === 'C1' || exitCont === 'G2'))) {
              // Slide p2 strictly along tEntry -> cross(p1 - p0, p2 - p1) is algebraically invariant -> EXACT G2!
              seg.p2 = addVec(seg.p2, scaleVec(tEntry, randScalar()));
            }
          } else if (isLast && exitLocked) {
            if (exitCont === 'G0') {
              seg.p2 = addVec(seg.p2, randOffset2D());
            } else if (exitCont === 'G1') {
              const curLen = distVec(seg.p3, seg.p2);
              const delta = clampNum(randScalar(), -curLen * 0.45, curLen * 0.65);
              seg.p2 = addVec(seg.p2, scaleVec(tExitOrig, -delta));
            }
            // C1 and G2 lock p2 strictly
          } else {
            seg.p2 = addVec(seg.p2, randOffset2D());
          }

          // Free endpoints when unlocked
          if (isFirst && !entryLocked) {
            seg.p0 = addVec(seg.p0, randOffset2D());
          }
          if (isLast && !exitLocked) {
            seg.p3 = addVec(seg.p3, randOffset2D());
          }
        }
      }
    }

    out = syncContextGeometry(out, spine);
    out.widthScale = clampNum(out.widthScale * widthScale, 0.1, 8.0);
    if (spineWobbleNormalMm > 0 || spineWobbleCurvature > 0) {
      out.wobble = {
        ...(out.wobble ?? {}),
        normalAmpMm: (out.wobble?.normalAmpMm ?? 0) + spineWobbleNormalMm,
        curvatureAmp: (out.wobble?.curvatureAmp ?? 0) + spineWobbleCurvature,
      };
    }

    out.metadata = {
      ...out.metadata,
      appliedVariation: {
        mode,
        instanceIndex: out.instanceIndex,
        controlPointWobbleMm: cpWobbleMm,
        lengthScale,
        bendDeg,
        scale: uniformScale,
        spineWobbleNormalMm,
        spineWobbleCurvature,
        widthScale,
        entryLocked,
        exitLocked,
      },
    };
    return out;
  },
};

const radialFanBehavior: NodeBehaviorDefinition = {
  id: 'radial-fan',
  name: 'Radial Fan Placement',
  category: 'attachment',
  description:
    'Radiates N child placement frames across a configurable angular spread with alternating left/right tilt for petals, florets, and calligraphy sprays.',
  paramSchema: [
    { key: 'count', label: 'Fan Count', type: 'range', default: 5, min: 1, max: 24, step: 1 },
    { key: 'spreadDeg', label: 'Total Spread', type: 'range', default: 96, min: 0, max: 360, step: 2, unit: '°' },
    {
      key: 'anchor',
      label: 'Anchor Location',
      type: 'select',
      default: 'exit',
      options: [
        { value: 'exit', label: 'Exit Socket' },
        { value: 'entry', label: 'Entry Socket' },
        { value: 'mid', label: 'Mid-Spine (u=0.5)' },
        { value: 'openings', label: 'All Active Openings' },
      ],
    },
    { key: 'baseAngleOffsetDeg', label: 'Base Angle Offset', type: 'range', default: 0, min: -180, max: 180, step: 2, unit: '°' },
    { key: 'alternatingTiltDeg', label: 'Alternating Tilt', type: 'range', default: 8, min: 0, max: 45, step: 1, unit: '°' },
    { key: 'radiusOffsetMm', label: 'Radial Offset', type: 'range', default: 0, min: 0, max: 40, step: 0.5, unit: 'mm' },
    { key: 'childScale', label: 'Child Scale (1:1 default)', type: 'range', default: 1.0, min: 0.2, max: 3.0, step: 0.05 },
    { key: 'tag', label: 'Placement Tag', type: 'string', default: 'radial-fan' },
  ],
  apply: (ctx, params) => {
    const out = cloneContext(ctx);
    const count = Math.round(numParam(params, 'count', 5, 1, 64));
    const spreadDeg = numParam(params, 'spreadDeg', 96, 0, 360);
    const anchor = strParam(params, 'anchor', 'exit');
    const baseOffsetDeg = numParam(params, 'baseAngleOffsetDeg', 0, -360, 360);
    const altTiltDeg = numParam(params, 'alternatingTiltDeg', 8, -90, 90);
    const radiusOffsetMm = numParam(params, 'radiusOffsetMm', 0, 0, 200);
    const childScale = numParam(params, 'childScale', 1.0, 0.1, 10);
    const tag = strParam(params, 'tag', 'radial-fan').trim() || 'radial-fan';

    const anchorFrames: Array<{ sourceId?: string; frame: SocketFrame }> = [];
    if (anchor === 'entry') {
      anchorFrames.push({ sourceId: `${out.nodeId}:entry`, frame: out.entry });
    } else if (anchor === 'mid') {
      const midSample =
        out.samples[Math.floor(out.samples.length / 2)] ??
        sampleSpineByArcLength(out.spine, 0.5)[0];
      const midFrame = midSample
        ? createSocket(
            midSample.pos,
            midSample.tangent,
            'free',
            out.entry.continuity,
            midSample.curvature,
          )
        : out.exit;
      anchorFrames.push({ sourceId: `${out.nodeId}:mid`, frame: midFrame });
    } else if (anchor === 'openings' && out.openings.length > 0) {
      for (const op of out.openings) {
        anchorFrames.push({ sourceId: op.id, frame: op.frame });
      }
    } else {
      anchorFrames.push({ sourceId: `${out.nodeId}:exit`, frame: out.exit });
    }

    const added: BehaviorChildPlacement[] = [];
    for (let aIdx = 0; aIdx < anchorFrames.length; aIdx++) {
      const { sourceId, frame } = anchorFrames[aIdx];
      const baseTan = normVec(frame.tangent);
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
        const fanDeg =
          spreadDeg >= 360 - 1e-6 && count > 1
            ? (i / count) * 360
            : frac * spreadDeg;
        const tiltDeg = (i % 2 === 0 ? 1 : -1) * altTiltDeg;
        const totalAngleDeg = baseOffsetDeg + fanDeg;
        const totalAngleRad = (totalAngleDeg * Math.PI) / 180;
        const dir = rotVec(baseTan, totalAngleRad);
        const pos =
          radiusOffsetMm > 0
            ? addVec(frame.pos, scaleVec(dir, radiusOffsetMm))
            : { x: frame.pos.x, y: frame.pos.y };

        added.push({
          id: `${out.nodeId}:fan:${aIdx}:${i + 1}`,
          sourceOpeningId: sourceId,
          frame: createSocket(pos, dir, frame.heightClass, frame.continuity, 0),
          angleOffsetDeg: totalAngleDeg,
          tiltDeg,
          scale: childScale,
          index: i + 1,
          tags: [tag, i % 2 === 0 ? 'tilt-pos' : 'tilt-neg'],
          metadata: { fanIndex: i, fanCount: count, fanDeg },
        });
      }
    }

    out.placements = [...out.placements, ...added];
    out.metadata = {
      ...out.metadata,
      radialFan: {
        count,
        spreadDeg,
        anchor,
        alternatingTiltDeg: altTiltDeg,
        emittedCount: added.length,
      },
    };
    return out;
  },
};

const tropismVectorBehavior: NodeBehaviorDefinition = {
  id: 'tropism-vector',
  name: 'Tropism Vector (Light / Gravity)',
  category: 'field',
  description:
    'Smoothly bends a curve toward a botanical light/gravity tropism vector (tx, ty) while keeping its entry socket strictly pinned.',
  paramSchema: [
    { key: 'tx', label: 'Tropism X', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
    { key: 'ty', label: 'Tropism Y (+up light, -down gravity)', type: 'range', default: 1, min: -1, max: 1, step: 0.05 },
    { key: 'strength', label: 'Tropism Strength', type: 'range', default: 0.65, min: 0, max: 3.0, step: 0.05 },
    { key: 'falloffPower', label: 'Growth Falloff Power', type: 'range', default: 1.4, min: 0.3, max: 4.0, step: 0.1 },
    { key: 'preserveLength', label: 'Preserve Arc Length', type: 'boolean', default: true },
    { key: 'pinExit', label: 'Pin Exit Point Too', type: 'boolean', default: false },
  ],
  apply: (ctx, params) => {
    let out = cloneContext(ctx);
    const tx = numParam(params, 'tx', 0, -100, 100);
    const ty = numParam(params, 'ty', 1, -100, 100);
    const strength = numParam(params, 'strength', 0.65, 0, 10);
    const falloff = numParam(params, 'falloffPower', 1.4, 0.1, 8);
    const preserveLength = boolParam(params, 'preserveLength', true);
    const pinExit = boolParam(params, 'pinExit', false);

    const tropMag = Math.hypot(tx, ty);
    if (out.spine.length === 0 || tropMag < 1e-8 || strength < 1e-8) {
      return out;
    }

    const tropDir: Vec2 = { x: tx / tropMag, y: ty / tropMag };
    const tropAngle = Math.atan2(tropDir.y, tropDir.x);

    const totalLen = Math.max(1e-6, spineArcLength(out.spine));
    const stepMm = Math.min(0.6, totalLen / 72);
    const samples = sampleSpineByArcLength(out.spine, Math.max(0.05, stepMm));
    const n = samples.length;
    if (n < 2) return out;

    const origStart = { ...out.spine[0].p0 };
    const origEnd = { ...out.spine[out.spine.length - 1].p3 };
    const newPts: Vec2[] = new Array(n);
    newPts[0] = { ...origStart };

    if (preserveLength) {
      // Bend, do not flatten. Every piece of the line keeps its own turning
      // (a curl stays a curl, a hook stays a hook) and the whole line leans a
      // little more toward the tropism direction at every step. The lean is
      // one continuous angle carried along the line, so two neighbouring
      // pieces can never be turned opposite ways: no cusps, no zig-zag where
      // the line points away from the direction.
      //
      // Per step the remaining angle d to the direction follows d' = -sin(d)
      // over the pull gained in that step, solved exactly:
      // tan(d1 / 2) = tan(d0 / 2) * exp(-pull). On a straight line and for
      // small angles this is the same exp(-strength * u^falloff) approach as
      // before; it cannot overshoot whatever the strength.
      let lean = 0;
      for (let i = 1; i < n; i++) {
        const d = subVec(samples[i].pos, samples[i - 1].pos);
        const ds = lenVec(d);
        if (ds < 1e-9) {
          newPts[i] = { ...newPts[i - 1] };
          continue;
        }
        const curAngle = Math.atan2(d.y, d.x);
        const stepPull =
          strength *
          (Math.pow(samples[i].u, falloff) - Math.pow(samples[i - 1].u, falloff));
        const remaining = wrapAngleRad(tropAngle - (curAngle + lean));
        if (stepPull > 0 && Math.abs(remaining) < Math.PI - 1e-6) {
          const after =
            2 * Math.atan(Math.tan(remaining / 2) * Math.exp(-stepPull));
          lean += remaining - after;
        }
        const nextAngle = curAngle + lean;
        newPts[i] = {
          x: newPts[i - 1].x + Math.cos(nextAngle) * ds,
          y: newPts[i - 1].y + Math.sin(nextAngle) * ds,
        };
      }
    } else {
      for (let i = 1; i < n; i++) {
        const u = samples[i].u;
        const disp = strength * totalLen * 0.35 * Math.pow(u, falloff);
        newPts[i] = addVec(samples[i].pos, scaleVec(tropDir, disp));
      }
    }

    if (pinExit) {
      const residual = subVec(newPts[n - 1], origEnd);
      for (let i = 1; i < n; i++) {
        newPts[i] = subVec(newPts[i], scaleVec(residual, samples[i].u));
      }
      newPts[n - 1] = { ...origEnd };
    }
    newPts[0] = { ...origStart };

    const maxSegs = Math.max(12, out.spine.length * 2);
    const fitted = fitCubicChainToSamples(newPts, maxSegs);
    if (fitted.length > 0) {
      fitted[0].p0 = { ...origStart };
      if (pinExit) {
        fitted[fitted.length - 1].p3 = { ...origEnd };
      }
    }

    out = syncContextGeometry(out, fitted);
    out.metadata = {
      ...out.metadata,
      tropism: {
        dir: tropDir,
        strength,
        falloffPower: falloff,
        preserveLength,
        entryPinned: true,
      },
    };
    return out;
  },
};

const vectorFieldWarpBehavior: NodeBehaviorDefinition = {
  id: 'vector-field-warp',
  name: 'Vector Field Warp',
  category: 'field',
  description:
    'Deflects an existing curve through any 2D preset or custom mathematical vector field (Vx(x,y), Vy(x,y)) with optional start/end pinning.',
  paramSchema: [
    {
      key: 'preset',
      label: 'Vector Field Preset',
      type: 'select',
      default: 'curl-flow',
      options: [
        { value: 'wind-gravity', label: 'Wind + Gravity' },
        { value: 'curl-flow', label: 'Divergence-Free Curl Flow' },
        { value: 'vortex-spiral', label: 'Vortex Spiral' },
        { value: 'dipole', label: 'Magnetic Dipole' },
        { value: 'radial-attractor', label: 'Radial Attractor' },
        { value: 'custom-field', label: 'Custom (exprVx, exprVy)' },
      ],
    },
    { key: 'strengthMm', label: 'Warp Displacement', type: 'range', default: 8, min: -40, max: 40, step: 0.5, unit: 'mm' },
    { key: 'iterations', label: 'Advection Steps', type: 'range', default: 4, min: 1, max: 12, step: 1 },
    { key: 'normalizeField', label: 'Unit-Normalize Field', type: 'boolean', default: true },
    { key: 'pinStart', label: 'Pin Entry Endpoint', type: 'boolean', default: true },
    { key: 'pinEnd', label: 'Pin Exit Endpoint', type: 'boolean', default: false },
    { key: 'a', label: 'Field Param a', type: 'number', default: 1.0, min: -20, max: 20, step: 0.1 },
    { key: 'b', label: 'Field Param b', type: 'number', default: 0.35, min: -20, max: 20, step: 0.1 },
    { key: 'c', label: 'Field Param c', type: 'number', default: 0.6, min: -20, max: 20, step: 0.1 },
    {
      key: 'exprVx',
      label: 'Vx(x, y, a, b, c)',
      type: 'expr',
      default: 'sin(0.08 * y) * a',
      showWhen: { key: 'preset', equals: 'custom-field' },
    },
    {
      key: 'exprVy',
      label: 'Vy(x, y, a, b, c)',
      type: 'expr',
      default: 'cos(0.08 * x) * b',
      showWhen: { key: 'preset', equals: 'custom-field' },
    },
  ],
  apply: (ctx, params) => {
    let out = cloneContext(ctx);
    const preset = strParam(params, 'preset', 'curl-flow') as VectorFieldPresetId;
    const strengthMm = numParam(params, 'strengthMm', 8, -200, 200);
    const iterations = Math.round(numParam(params, 'iterations', 4, 1, 24));
    const normalizeField = boolParam(params, 'normalizeField', true);
    const pinStart = boolParam(params, 'pinStart', true);
    const pinEnd = boolParam(params, 'pinEnd', false);
    const a = numParam(params, 'a', 1.0, -100, 100);
    const b = numParam(params, 'b', 0.35, -100, 100);
    const c = numParam(params, 'c', 0.6, -100, 100);

    if (out.spine.length === 0 || Math.abs(strengthMm) < 1e-8) {
      return out;
    }

    const field = createVectorFieldEvaluator({
      preset,
      exprVx: strParam(params, 'exprVx', 'sin(0.08 * y) * a'),
      exprVy: strParam(params, 'exprVy', 'cos(0.08 * x) * b'),
      a,
      b,
      c,
      seed: `${out.seed}:${out.nodeId}:warp`,
    });
    if (field.error) {
      out.warnings.push(`vector-field-warp expression error: ${field.error}`);
    }

    const totalLen = Math.max(1e-6, spineArcLength(out.spine));
    const samples = sampleSpineByArcLength(
      out.spine,
      Math.max(0.08, Math.min(0.65, totalLen / 72)),
    );
    const n = samples.length;
    if (n < 2) return out;

    const origStart = { ...out.spine[0].p0 };
    const origEnd = { ...out.spine[out.spine.length - 1].p3 };
    const pts: Vec2[] = samples.map((s) => ({ x: s.pos.x, y: s.pos.y }));
    const dt = strengthMm / iterations;

    const evalStepVec = (p: Vec2, sVal: number, uVal: number): Vec2 => {
      const v = field.evaluate(p.x, p.y, sVal, uVal);
      const mag = Math.hypot(v.x, v.y);
      if (!Number.isFinite(mag) || mag < 1e-9) return { x: 0, y: 0 };
      if (normalizeField) {
        return { x: v.x / mag, y: v.y / mag };
      }
      const cap = Math.min(mag, 25);
      return { x: (v.x / mag) * cap, y: (v.y / mag) * cap };
    };

    const pinWeight = (u: number): number => {
      if (pinStart && pinEnd) return Math.sin(Math.PI * u);
      if (pinStart && !pinEnd) return Math.sin(0.5 * Math.PI * u);
      if (!pinStart && pinEnd) return Math.cos(0.5 * Math.PI * u);
      return 1;
    };

    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < n; i++) {
        if ((i === 0 && pinStart) || (i === n - 1 && pinEnd)) continue;
        const u = samples[i].u;
        const w = pinWeight(u);
        const step = dt * w;
        const p = pts[i];
        const v1 = evalStepVec(p, samples[i].s, u);
        const mid: Vec2 = {
          x: p.x + 0.5 * step * v1.x,
          y: p.y + 0.5 * step * v1.y,
        };
        const v2 = evalStepVec(mid, samples[i].s, u);
        pts[i] = {
          x: p.x + step * v2.x,
          y: p.y + step * v2.y,
        };
      }
    }

    if (pinStart) pts[0] = { ...origStart };
    if (pinEnd) pts[n - 1] = { ...origEnd };

    const maxSegs = Math.max(14, out.spine.length * 2);
    const fitted = fitCubicChainToSamples(pts, maxSegs);
    if (fitted.length > 0) {
      if (pinStart) fitted[0].p0 = { ...origStart };
      if (pinEnd) fitted[fitted.length - 1].p3 = { ...origEnd };
    }

    out = syncContextGeometry(out, fitted);
    out.metadata = {
      ...out.metadata,
      vectorFieldWarp: {
        preset,
        strengthMm,
        iterations,
        pinStart,
        pinEnd,
      },
    };
    return out;
  },
};

const curveTransformBehavior: NodeBehaviorDefinition = {
  id: 'curve-transform',
  name: 'Curve Transform',
  category: 'geometry',
  description:
    'Applies exact de Casteljau arc-length trimming [uStart, uEnd], X/Y mirroring, reversal, rotation, and explicit uniform scaling.',
  paramSchema: [
    { key: 'uStart', label: 'Trim Start u', type: 'range', default: 0, min: 0, max: 0.95, step: 0.02 },
    { key: 'uEnd', label: 'Trim End u', type: 'range', default: 1, min: 0.05, max: 1, step: 0.02 },
    { key: 'mirrorX', label: 'Mirror X (Flip Horizontal)', type: 'boolean', default: false },
    { key: 'mirrorY', label: 'Mirror Y (Flip Vertical)', type: 'boolean', default: false },
    { key: 'reverse', label: 'Reverse Direction', type: 'boolean', default: false },
    { key: 'rotateDeg', label: 'Rotate CCW', type: 'range', default: 0, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'scale', label: 'Explicit Scale', type: 'range', default: 1.0, min: 0.1, max: 4.0, step: 0.05 },
    {
      key: 'pivot',
      label: 'Transform Pivot',
      type: 'select',
      default: 'entry',
      options: [
        { value: 'entry', label: 'Entry Point' },
        { value: 'origin', label: 'World Origin (0,0)' },
        { value: 'center', label: 'Curve Midpoint' },
      ],
    },
  ],
  apply: (ctx, params) => {
    let out = cloneContext(ctx);
    const uStart = numParam(params, 'uStart', 0, 0, 0.99);
    const uEnd = numParam(params, 'uEnd', 1, 0.01, 1);
    const mirrorX = boolParam(params, 'mirrorX', false);
    const mirrorY = boolParam(params, 'mirrorY', false);
    const reverse = boolParam(params, 'reverse', false);
    const rotateDeg = numParam(params, 'rotateDeg', 0, -360, 360);
    const scale = numParam(params, 'scale', 1.0, 0.05, 10.0);
    const pivotMode = strParam(params, 'pivot', 'entry');

    if (out.spine.length === 0) return out;

    // 1) Exact de Casteljau arc-length trim
    const trimmed = trimSpineByNormalizedArcLength(out.spine, uStart, uEnd);

    // 2) Reverse segment ordering & control point direction
    const ordered: CubicBezier[] = reverse
      ? trimmed
          .slice()
          .reverse()
          .map((seg) => ({
            p0: { ...seg.p3 },
            p1: { ...seg.p2 },
            p2: { ...seg.p1 },
            p3: { ...seg.p0 },
          }))
      : trimmed;

    // 3) Resolve pivot
    let pivot: Vec2;
    if (pivotMode === 'origin') {
      pivot = { x: 0, y: 0 };
    } else if (pivotMode === 'center') {
      const midSeg = ordered[Math.floor(ordered.length / 2)];
      pivot = evalCubic(midSeg, 0.5);
    } else {
      pivot = { ...ordered[0].p0 };
    }

    const rotRad = (rotateDeg * Math.PI) / 180;
    const sx = (mirrorX ? -1 : 1) * scale;
    const sy = (mirrorY ? -1 : 1) * scale;
    const flipsHandedness = (mirrorX ? 1 : 0) + (mirrorY ? 1 : 0) === 1;

    const xformPt = (p: Vec2): Vec2 => {
      const rel = subVec(p, pivot);
      const scaled: Vec2 = { x: rel.x * sx, y: rel.y * sy };
      return addVec(pivot, rotVec(scaled, rotRad));
    };

    const xformDir = (v: Vec2): Vec2 => {
      const scaled: Vec2 = { x: v.x * sx, y: v.y * sy };
      return normVec(rotVec(scaled, rotRad));
    };

    const finalSpine: CubicBezier[] = ordered.map((seg) => ({
      p0: xformPt(seg.p0),
      p1: xformPt(seg.p1),
      p2: xformPt(seg.p2),
      p3: xformPt(seg.p3),
    }));

    // Transform openings & headBounds consistently
    const uSpan = Math.max(1e-6, Math.min(1, uEnd) - Math.max(0, uStart));
    const flipSide = flipsHandedness !== reverse;
    out.openings = out.openings
      .filter((op) => op.u === undefined || (op.u >= uStart - 1e-6 && op.u <= uEnd + 1e-6))
      .map((op) => {
        const nextU =
          op.u !== undefined
            ? reverse
              ? 1 - (op.u - uStart) / uSpan
              : (op.u - uStart) / uSpan
            : undefined;
        const nextSide =
          flipSide && op.side !== 'center'
            ? op.side === 'left'
              ? 'right'
              : 'left'
            : op.side;
        const baseTan = reverse
          ? { x: -op.frame.tangent.x, y: -op.frame.tangent.y }
          : op.frame.tangent;
        const nextFrame = createSocket(
          xformPt(op.frame.pos),
          xformDir(baseTan),
          op.frame.heightClass,
          op.frame.continuity,
          (flipsHandedness ? -1 : 1) * (op.frame.curvature / Math.max(1e-6, scale)),
        );
        return {
          ...op,
          ...(nextU !== undefined ? { u: clampNum(nextU, 0, 1) } : {}),
          side: nextSide,
          frame: nextFrame,
        };
      });

    out.headBounds = out.headBounds.map((hb) => ({
      ...hb,
      center: xformPt(hb.center),
      radiusMm: hb.radiusMm * scale,
    }));

    out = syncContextGeometry(out, finalSpine);
    out.metadata = {
      ...out.metadata,
      curveTransform: {
        uStart,
        uEnd,
        mirrorX,
        mirrorY,
        reverse,
        rotateDeg,
        scale,
        pivot: pivotMode,
      },
    };
    return out;
  },
};

const headCollisionTagBehavior: NodeBehaviorDefinition = {
  id: 'head-collision-tag',
  name: 'Head Collision Tag',
  category: 'attachment',
  description:
    'Attaches collision-avoidance bounding circles (`headBounds`) with group tags and priority metadata for non-overlapping botanical heads and motifs.',
  paramSchema: [
    { key: 'radiusMm', label: 'Avoidance Radius', type: 'range', default: 12, min: 1, max: 100, step: 0.5, unit: 'mm' },
    {
      key: 'anchor',
      label: 'Bound Anchor',
      type: 'select',
      default: 'exit',
      options: [
        { value: 'exit', label: 'Exit Tip' },
        { value: 'entry', label: 'Entry Base' },
        { value: 'centroid', label: 'Spine Centroid' },
        { value: 'openings', label: 'All Active Openings' },
      ],
    },
    { key: 'offsetAlongTangentMm', label: 'Tangent Offset', type: 'range', default: 0, min: -40, max: 40, step: 0.5, unit: 'mm' },
    { key: 'groupTag', label: 'Collision Group Tag', type: 'string', default: 'flower-head' },
    { key: 'label', label: 'Bound Label', type: 'string', default: '' },
    { key: 'avoidancePriority', label: 'Avoidance Priority', type: 'range', default: 1, min: 0, max: 10, step: 1 },
    { key: 'detectOverlap', label: 'Flag Existing Overlaps', type: 'boolean', default: true },
  ],
  apply: (ctx, params) => {
    const out = cloneContext(ctx);
    const radiusMm = numParam(params, 'radiusMm', 12, 0.5, 300);
    const anchor = strParam(params, 'anchor', 'exit');
    const tangentOffset = numParam(params, 'offsetAlongTangentMm', 0, -200, 200);
    const groupTag = strParam(params, 'groupTag', 'flower-head').trim() || 'flower-head';
    const labelBase = strParam(params, 'label', '').trim() || `${out.nodeId}:${groupTag}`;
    const priority = numParam(params, 'avoidancePriority', 1, 0, 100);
    const detectOverlap = boolParam(params, 'detectOverlap', true);

    const targets: Array<{ center: Vec2; label: string }> = [];
    if (anchor === 'entry') {
      targets.push({
        center: addVec(out.entry.pos, scaleVec(out.entry.tangent, tangentOffset)),
        label: labelBase,
      });
    } else if (anchor === 'centroid') {
      let sx = 0;
      let sy = 0;
      const n = out.samples.length;
      if (n > 0) {
        for (const s of out.samples) {
          sx += s.pos.x;
          sy += s.pos.y;
        }
        targets.push({ center: { x: sx / n, y: sy / n }, label: labelBase });
      } else {
        targets.push({ center: { ...out.exit.pos }, label: labelBase });
      }
    } else if (anchor === 'openings' && out.openings.length > 0) {
      for (const op of out.openings) {
        targets.push({
          center: addVec(op.frame.pos, scaleVec(op.frame.tangent, tangentOffset)),
          label: `${labelBase}#${op.index}`,
        });
      }
    } else {
      targets.push({
        center: addVec(out.exit.pos, scaleVec(out.exit.tangent, tangentOffset)),
        label: labelBase,
      });
    }

    const newBounds: BehaviorHeadBound[] = [];
    for (const target of targets) {
      let collided = false;
      if (detectOverlap) {
        for (const existing of out.headBounds) {
          if (distVec(existing.center, target.center) < existing.radiusMm + radiusMm) {
            collided = true;
            existing.collided = true;
          }
        }
      }
      newBounds.push({
        center: target.center,
        radiusMm,
        label: target.label,
        groupTag,
        avoidancePriority: priority,
        collided,
      });
    }

    out.headBounds = [...out.headBounds, ...newBounds];
    const prevTags = Array.isArray(out.metadata.headCollisionTags)
      ? (out.metadata.headCollisionTags as Array<Record<string, unknown>>)
      : [];
    out.metadata = {
      ...out.metadata,
      headCollisionTags: [
        ...prevTags,
        {
          groupTag,
          radiusMm,
          avoidancePriority: priority,
          anchor,
          addedCount: newBounds.length,
          anyCollided: newBounds.some((b) => b.collided),
        },
      ],
    };
    return out;
  },
};

// ---------------------------------------------------------------------------
// Open Extensible NodeBehaviorRegistry
// ---------------------------------------------------------------------------

const nodeBehaviorRegistry = new Map<string, NodeBehaviorDefinition>();

export function registerNodeBehavior(def: NodeBehaviorDefinition): void {
  if (!def || typeof def.id !== 'string' || !def.id.trim()) {
    throw new Error('Node behavior definition must have a non-empty string id');
  }
  nodeBehaviorRegistry.set(def.id, def);
}

export function unregisterNodeBehavior(id: string): boolean {
  return nodeBehaviorRegistry.delete(id);
}

export function getNodeBehavior(
  id: string,
): NodeBehaviorDefinition | undefined {
  return nodeBehaviorRegistry.get(id);
}

export function listNodeBehaviors(
  category?: NodeBehaviorCategory,
): NodeBehaviorDefinition[] {
  const all = Array.from(nodeBehaviorRegistry.values());
  return category ? all.filter((b) => b.category === category) : all;
}

export function getNodeBehaviorDefaults(
  behaviorId: string,
): Record<string, unknown> {
  const def = nodeBehaviorRegistry.get(behaviorId);
  if (!def) return {};
  const defaults: Record<string, unknown> = {};
  for (const field of def.paramSchema) {
    defaults[field.key] = field.default;
  }
  return defaults;
}

export function createNodeBehaviorInstance(
  behaviorId: string,
  params: Record<string, unknown> = {},
  id?: string,
  enabled = true,
): NodeBehaviorInstance {
  return {
    id: id ?? `${behaviorId}-${Date.now().toString(36)}`,
    behaviorId,
    enabled,
    params: {
      ...getNodeBehaviorDefaults(behaviorId),
      ...params,
    },
  };
}

/**
 * Sequentially applies an ordered chain of `NodeBehaviorInstance` plugins to a
 * `NodeBehaviorContext`, skipping disabled instances and recording warnings for
 * any unregistered behavior IDs without throwing.
 */
export function applyNodeBehaviorChain(
  initialCtx: NodeBehaviorContext,
  instances: NodeBehaviorInstance[],
): NodeBehaviorContext {
  let current = cloneContext(initialCtx);

  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i];
    if (!inst || !inst.enabled) continue;

    const def = nodeBehaviorRegistry.get(inst.behaviorId);
    if (!def) {
      current.warnings.push(
        `Unknown node behavior "${inst.behaviorId}" (instance "${inst.id}") skipped`,
      );
      continue;
    }

    const mergedParams: Record<string, unknown> = {
      ...getNodeBehaviorDefaults(inst.behaviorId),
      ...(inst.params ?? {}),
    };

    const next = def.apply(current, mergedParams);
    next.appliedBehaviors = [...next.appliedBehaviors, inst.id || inst.behaviorId];
    current = next;
  }

  return current;
}

// Register all 8 built-in composable node behaviors on module load
registerNodeBehavior(openingFilterBehavior);
registerNodeBehavior(continuityEnforcerBehavior);
registerNodeBehavior(instanceVariationBehavior);
registerNodeBehavior(radialFanBehavior);
registerNodeBehavior(tropismVectorBehavior);
registerNodeBehavior(vectorFieldWarpBehavior);
registerNodeBehavior(curveTransformBehavior);
registerNodeBehavior(headCollisionTagBehavior);
