/**
 * Pure-Spine Parametric Rules Engine for `inamorom/hand`.
 *
 * Focuses exclusively on **pure spine geometry** (zero wobble / zero jaggedness):
 * defines how a path grows, bends, leans, seeks, bridges, or glides through space
 * across 7 distinct mathematical & physical paradigms (+ `derivative-graph-chain`
 * in `spineChains.ts`, making 8 total).
 *
 * Every paradigm outputs the canonical `hand` spine contract (`CubicBezier[]`,
 * uniform arc-length `SpineSample[]`, `entry`/`exit` `SocketFrame`s, exact
 * diagnostic telemetry `theta(u)`, `kappa(u)`, `dkappaDs(u)`, inflections, and
 * optional construction guides) and registers into `CurveGeneratorRegistry`.
 *
 * Coordinate space: right-handed y-up millimeters (`+x` right, `+y` up).
 */

import type {
  CubicBezier,
  SocketFrame,
  SpineSample,
  Vec2,
} from './types';
import type { EnvelopeKnot, KnotContinuity, SpanInterpMode } from './envelopes';
import {
  addVec,
  buildSpineArcLut,
  distVec,
  evalSpineAtArcLength,
  fitHobbySpline,
  hobbyVelocity,
  lenVec,
  normVec,
  perpLeft,
  scaleVec,
  subVec,
} from './geometry';
import { connectSocketsFair, createSocket } from './socket';
import {
  buildGeneratedCurveResult,
  fitCubicChainToSamples,
  registerCurveGenerator,
  type CurveGenerateOptions,
  type CurveGeneratorDescriptor,
  type GeneratedCurveResult,
} from './curveGenerators';

const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
/** 1 deg/cm in rad/mm: `(pi / 180) / 10`. */
export const DEG_PER_CM_TO_RAD_MM = DEG / 10;
export const RAD_MM_TO_DEG_PER_CM = RAD_TO_DEG * 10;

// ---------------------------------------------------------------------------
// Shared Pure-Spine Contracts
// ---------------------------------------------------------------------------

export type SpineParadigmId =
  | 'start-jet'
  | 'derivative-graph-chain'
  | 'aesthetic-law'
  | 'heavy-elastica'
  | 'homing-steering'
  | 'two-end-bridge'
  | 'shape-traits'
  | 'corridor-glide';

export type SpineParadigmGroup = 'start-only' | 'beyond-start';

export interface SpineTelemetryPoint {
  u: number;
  sMm: number;
  x: number;
  y: number;
  thetaRad: number;
  /** Signed curvature in rad/mm (positive turns CCW / left). */
  kappa: number;
  /** Rate of change of curvature d(kappa)/ds in rad/mm^2. */
  dkappaDs: number;
  linkIndex?: number;
}

export interface SpineInflectionPoint {
  u: number;
  sMm: number;
  pos: Vec2;
}

export type SpineHandleKind = 'position' | 'angle' | 'vector' | 'scalar';

export interface SpineHandleMeta {
  id: string;
  kind: SpineHandleKind;
  /** Concise 1–2 word label shown beside the handle at rest on the canvas. */
  shortLabel?: string;
  /** Plain-Italian hover instruction displayed in the canvas hint bar. */
  hint: string;
  /** Live formatted drag pill text. */
  valueText?: string;
  /** Right-inspector slider keys to pulse on hover/drag. */
  paramKeys?: string[];
  /** Unit axis in world coordinates for Type-B scalar drag (+value direction). */
  railAxis?: Vec2;
  /** World anchor of neutral rail center. */
  railOrigin?: Vec2;
  /** Visual guide rail half-length in millimeters. */
  railHalfSpanMm?: number;
  /** Numeric parameter value snapshotted on pointerdown for jump-free Type-B drags. */
  initialValue?: number;
  /** Neutral reset value applied on double-click. */
  resetValue?: number;
  /** Protractor 0-degree reference angle in radians (or incoming G0 theta). */
  baseAngleRad?: number;
  /** True when force magnitude is ~0 (rendered as a subtle dashed hollow stub). */
  dormant?: boolean;
  /** Role ink color (hex). */
  color?: string;
  /** Optional angle clamp half-cone in degrees (e.g. corridor ±70°). */
  coneHalfAngleDeg?: number;
}

export type SpineConstructionGuide =
  | {
      kind: 'ray';
      from: Vec2;
      to: Vec2;
      label?: string;
      role?: 'start' | 'end' | 'force';
      draggableId?: string;
      handle?: SpineHandleMeta;
      linkIndex?: number;
    }
  | {
      kind: 'point';
      pos: Vec2;
      label?: string;
      role?: 'start' | 'target' | 'end' | 'apex' | 'junction';
      draggableId?: string;
      handle?: SpineHandleMeta;
      junctionLinkIndex?: number;
      junctionAnchored?: boolean;
      /** Continuity the line really has at this junction; the pill shows it when it is less than the one asked (`label`). */
      junctionAchieved?: 'G0' | 'G1' | 'G2' | 'G3';
      linkIndex?: number;
    }
  | {
      kind: 'polyline';
      points: Vec2[];
      dashed?: boolean;
      label?: string;
      role?: 'wall' | 'axis' | 'chord';
      linkIndex?: number;
    }
  | {
      kind: 'circle';
      center: Vec2;
      radiusMm: number;
      label?: string;
      role?: 'stop' | 'orbit';
      linkIndex?: number;
    };

export interface PureSpineResult {
  paradigmId: SpineParadigmId;
  spine: CubicBezier[];
  samples: SpineSample[];
  telemetry: SpineTelemetryPoint[];
  inflections: SpineInflectionPoint[];
  entry: SocketFrame;
  exit: SocketFrame;
  arcLengthMm: number;
  maxAbsKappa: number;
  totalTurningDeg: number;
  guides: SpineConstructionGuide[];
  metadata: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Unbounded 1D Knot Graph Evaluator (Rule-3 Compliant: step / C0 / C1 / C2)
// ---------------------------------------------------------------------------

export interface SpineGraphEval {
  value: number;
  dvDu: number;
  d2vDu2: number;
}

interface CleanKnot {
  u: number;
  v: number;
  continuity: KnotContinuity;
  spanMode: SpanInterpMode;
  inSlope?: number;
  outSlope?: number;
}

function resolveCont(k: EnvelopeKnot): KnotContinuity {
  if (k.continuity === 'step' || k.continuity === 'C0' || k.continuity === 'C1' || k.continuity === 'C2') {
    return k.continuity;
  }
  if (k.handleMode === 'corner') return 'C0';
  if (k.handleMode === 'manual') return 'C1';
  return 'C2';
}

function resolveSpan(k: EnvelopeKnot): SpanInterpMode {
  if (k.spanMode === 'linear' || k.spanMode === 'smooth' || k.spanMode === 'step') {
    return k.spanMode;
  }
  return 'auto';
}

function cleanKnots(knots: EnvelopeKnot[]): CleanKnot[] {
  const sorted = knots
    .filter((k) => Number.isFinite(k.u) && Number.isFinite(k.v))
    .map((k) => ({
      u: Math.max(0, Math.min(1, k.u)),
      v: k.v,
      continuity: resolveCont(k),
      spanMode: resolveSpan(k),
      inSlope: typeof k.slope === 'number' && Number.isFinite(k.slope) ? k.slope : undefined,
      outSlope:
        typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)
          ? k.outSlope
          : typeof k.slope === 'number' && Number.isFinite(k.slope)
            ? k.slope
            : undefined,
    }))
    .sort((a, b) => a.u - b.u);

  const dedup: CleanKnot[] = [];
  for (const k of sorted) {
    if (dedup.length > 0 && Math.abs(k.u - dedup[dedup.length - 1].u) < 1e-5) {
      dedup[dedup.length - 1] = k;
    } else {
      dedup.push(k);
    }
  }
  return dedup;
}

/**
 * Solves a natural C2 cubic spline over a contiguous smooth sub-chain of knots,
 * returning slopes `m[i]` at each knot in `sub`.
 */
function solveNaturalC2Slopes(sub: CleanKnot[]): number[] {
  const n = sub.length;
  if (n <= 1) return [0];
  if (n === 2) {
    const h = Math.max(1e-6, sub[1].u - sub[0].u);
    const s = (sub[1].v - sub[0].v) / h;
    return [s, s];
  }

  // Standard tridiagonal system for natural cubic spline second derivatives M_i
  const h: number[] = new Array(n - 1);
  const d: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(1e-6, sub[i + 1].u - sub[i].u);
    d[i] = (sub[i + 1].v - sub[i].v) / h[i];
  }

  const a: number[] = new Array(n).fill(0);
  const b: number[] = new Array(n).fill(1);
  const c: number[] = new Array(n).fill(0);
  const rhs: number[] = new Array(n).fill(0);

  for (let i = 1; i < n - 1; i++) {
    a[i] = h[i - 1];
    b[i] = 2 * (h[i - 1] + h[i]);
    c[i] = h[i];
    rhs[i] = 6 * (d[i] - d[i - 1]);
  }

  // Thomas algorithm
  for (let i = 1; i < n; i++) {
    const factor = a[i] / (b[i - 1] || 1e-9);
    b[i] -= factor * c[i - 1];
    rhs[i] -= factor * rhs[i - 1];
  }
  const M: number[] = new Array(n).fill(0);
  M[n - 1] = rhs[n - 1] / (b[n - 1] || 1e-9);
  for (let i = n - 2; i >= 0; i--) {
    M[i] = (rhs[i] - c[i] * M[i + 1]) / (b[i] || 1e-9);
  }

  const slopes: number[] = new Array(n);
  for (let i = 0; i < n - 1; i++) {
    slopes[i] = d[i] - (h[i] / 6) * (2 * M[i] + M[i + 1]);
  }
  slopes[n - 1] = d[n - 2] + (h[n - 2] / 6) * (M[n - 2] + 2 * M[n - 1]);
  return slopes;
}

export interface CompiledSpineGraph {
  knots: CleanKnot[];
  /** Outgoing slope mOut[i] and incoming slope mIn[i+1] for span i -> i+1 */
  spanSlopes: Array<{ m0: number; m1: number; isStep: boolean; isLinear: boolean }>;
}

export function compileSpineGraph(knots: EnvelopeKnot[]): CompiledSpineGraph {
  const ks = cleanKnots(knots);
  const n = ks.length;
  if (n <= 1) return { knots: ks, spanSlopes: [] };

  // Compute default C2 slopes over contiguous C2 runs; fallback to secant at C0/step/linear boundaries
  const defaultOut: number[] = new Array(n).fill(0);
  const defaultIn: number[] = new Array(n).fill(0);

  // Secant slopes for every span
  const secant: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const h = Math.max(1e-6, ks[i + 1].u - ks[i].u);
    secant[i] = (ks[i + 1].v - ks[i].v) / h;
  }

  // First pass: Catmull-Rom / secant baseline
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      defaultOut[i] = secant[0];
      defaultIn[i] = secant[0];
    } else if (i === n - 1) {
      defaultIn[i] = secant[n - 2];
      defaultOut[i] = secant[n - 2];
    } else {
      const avg = 0.5 * (secant[i - 1] + secant[i]);
      defaultIn[i] = avg;
      defaultOut[i] = avg;
    }
  }

  // Solve natural C2 cubic runs across consecutive smooth spans where interior knots are C2
  let runStart = 0;
  while (runStart < n - 1) {
    const kStart = ks[runStart];
    if (kStart.continuity === 'step' || kStart.spanMode === 'step' || kStart.spanMode === 'linear') {
      runStart++;
      continue;
    }
    let runEnd = runStart + 1;
    while (runEnd < n - 1) {
      const kMid = ks[runEnd];
      if (
        kMid.continuity !== 'C2' ||
        kMid.spanMode === 'step' ||
        kMid.spanMode === 'linear'
      ) {
        break;
      }
      runEnd++;
    }
    const sub = ks.slice(runStart, runEnd + 1);
    if (sub.length >= 2) {
      const slopes = solveNaturalC2Slopes(sub);
      for (let j = 0; j < sub.length; j++) {
        const idx = runStart + j;
        if (j === 0) {
          if (ks[idx].continuity === 'C2') defaultOut[idx] = slopes[j];
        } else if (j === sub.length - 1) {
          if (ks[idx].continuity === 'C2') defaultIn[idx] = slopes[j];
        } else {
          defaultIn[idx] = slopes[j];
          defaultOut[idx] = slopes[j];
        }
      }
    }
    runStart = runEnd;
  }

  const spanSlopes: CompiledSpineGraph['spanSlopes'] = [];
  for (let i = 0; i < n - 1; i++) {
    const k0 = ks[i];
    const k1 = ks[i + 1];
    const isStep = k0.continuity === 'step' || k0.spanMode === 'step';
    const isLinear =
      !isStep &&
      (k0.spanMode === 'linear' ||
        (k0.spanMode === 'auto' && k0.continuity === 'C0' && k1.continuity === 'C0'));

    if (isStep) {
      spanSlopes.push({ m0: 0, m1: 0, isStep: true, isLinear: false });
      continue;
    }
    if (isLinear) {
      spanSlopes.push({ m0: secant[i], m1: secant[i], isStep: false, isLinear: true });
      continue;
    }

    let m0 = defaultOut[i];
    if (k0.continuity === 'C0') {
      m0 = k0.outSlope ?? secant[i];
    } else if (k0.continuity === 'C1') {
      m0 = k0.outSlope ?? k0.inSlope ?? defaultOut[i];
    }

    let m1 = defaultIn[i + 1];
    if (k1.continuity === 'C0') {
      m1 = k1.inSlope ?? secant[i];
    } else if (k1.continuity === 'C1') {
      m1 = k1.inSlope ?? k1.outSlope ?? defaultIn[i + 1];
    }

    spanSlopes.push({ m0, m1, isStep: false, isLinear: false });
  }

  return { knots: ks, spanSlopes };
}

/**
 * Second derivative of the graph at one end of a span (`t` 0 or 1). At the two ends of the
 * whole graph it used to be given as 0 whatever the span did: true for a natural smooth
 * graph, false for a span with tangents, whose line then claimed a rate of curvature it
 * did not have, and the link after it (joined G3) started from the wrong one.
 */
function endSecondDerivative(compiled: CompiledSpineGraph, seg: number, t: 0 | 1): number {
  const sp = compiled.spanSlopes[seg];
  if (!sp || sp.isStep || sp.isLinear) return 0;
  const k0 = compiled.knots[seg];
  const k1 = compiled.knots[seg + 1];
  const h = Math.max(1e-6, k1.u - k0.u);
  return ((12 * t - 6) * k0.v + (-12 * t + 6) * k1.v) / (h * h) + ((6 * t - 4) * sp.m0 + (6 * t - 2) * sp.m1) / h;
}

export function evalCompiledSpineGraph(
  compiled: CompiledSpineGraph,
  uRaw: number,
  fallback = 0,
): SpineGraphEval {
  const ks = compiled.knots;
  if (ks.length === 0) return { value: fallback, dvDu: 0, d2vDu2: 0 };
  if (ks.length === 1) return { value: ks[0].v, dvDu: 0, d2vDu2: 0 };

  const u = Math.max(0, Math.min(1, uRaw));
  if (u <= ks[0].u) {
    const first = compiled.spanSlopes[0];
    return { value: ks[0].v, dvDu: first.isStep ? 0 : first.m0, d2vDu2: endSecondDerivative(compiled, 0, 0) };
  }
  const lastIdx = ks.length - 1;
  if (u >= ks[lastIdx].u) {
    const last = compiled.spanSlopes[lastIdx - 1];
    return { value: ks[lastIdx].v, dvDu: last.isStep ? 0 : last.m1, d2vDu2: endSecondDerivative(compiled, lastIdx - 1, 1) };
  }

  let seg = 0;
  for (let i = 0; i < lastIdx; i++) {
    if (u <= ks[i + 1].u) {
      seg = i;
      break;
    }
  }
  const k0 = ks[seg];
  const k1 = ks[seg + 1];
  const sp = compiled.spanSlopes[seg];
  if (sp.isStep) {
    return { value: k0.v, dvDu: 0, d2vDu2: 0 };
  }
  const h = Math.max(1e-6, k1.u - k0.u);
  const t = Math.max(0, Math.min(1, (u - k0.u) / h));
  if (sp.isLinear) {
    return { value: k0.v + (k1.v - k0.v) * t, dvDu: (k1.v - k0.v) / h, d2vDu2: 0 };
  }

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const value = h00 * k0.v + h10 * h * sp.m0 + h01 * k1.v + h11 * h * sp.m1;
  const dh00 = 6 * t2 - 6 * t;
  const dh10 = 3 * t2 - 4 * t + 1;
  const dh01 = -6 * t2 + 6 * t;
  const dh11 = 3 * t2 - 2 * t;
  const dvDu = (dh00 * k0.v + dh01 * k1.v) / h + dh10 * sp.m0 + dh11 * sp.m1;

  const d2h00 = 12 * t - 6;
  const d2h10 = 6 * t - 4;
  const d2h01 = -12 * t + 6;
  const d2h11 = 6 * t - 2;
  const d2vDu2 = (d2h00 * k0.v + d2h01 * k1.v) / (h * h) + (d2h10 * sp.m0 + d2h11 * sp.m1) / h;

  return { value, dvDu, d2vDu2 };
}

export function evalSpineGraph(
  knots: EnvelopeKnot[],
  u: number,
  fallback = 0,
): SpineGraphEval {
  return evalCompiledSpineGraph(compileSpineGraph(knots), u, fallback);
}

// ---------------------------------------------------------------------------
// Internal Geometry & Diagnostic Builder
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

interface TelemetryFrame {
  pos: Vec2;
  tangent: Vec2;
  normal: Vec2;
  thetaRad: number;
  kappa: number;
}

function sampleTelemetryFrame(telemetry: SpineTelemetryPoint[], uRaw: number): TelemetryFrame {
  const n = telemetry.length;
  if (n === 0) {
    return {
      pos: { x: 0, y: 0 },
      tangent: { x: 1, y: 0 },
      normal: { x: 0, y: 1 },
      thetaRad: 0,
      kappa: 0,
    };
  }
  const u = clamp(uRaw, 0, 1);
  if (n === 1 || u <= telemetry[0].u) {
    const t = telemetry[0];
    const tx = Math.cos(t.thetaRad);
    const ty = Math.sin(t.thetaRad);
    return {
      pos: { x: t.x, y: t.y },
      tangent: { x: tx, y: ty },
      normal: { x: -ty, y: tx },
      thetaRad: t.thetaRad,
      kappa: t.kappa,
    };
  }
  if (u >= telemetry[n - 1].u) {
    const t = telemetry[n - 1];
    const tx = Math.cos(t.thetaRad);
    const ty = Math.sin(t.thetaRad);
    return {
      pos: { x: t.x, y: t.y },
      tangent: { x: tx, y: ty },
      normal: { x: -ty, y: tx },
      thetaRad: t.thetaRad,
      kappa: t.kappa,
    };
  }
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (telemetry[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = telemetry[lo];
  const b = telemetry[hi];
  const du = Math.max(1e-9, b.u - a.u);
  const f = clamp((u - a.u) / du, 0, 1);
  const th = a.thetaRad + wrapAngle(b.thetaRad - a.thetaRad) * f;
  const tx = Math.cos(th);
  const ty = Math.sin(th);
  return {
    pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
    tangent: { x: tx, y: ty },
    normal: { x: -ty, y: tx },
    thetaRad: th,
    kappa: a.kappa + (b.kappa - a.kappa) * f,
  };
}

function fmtSigned(v: number, decimals = 0): string {
  const clean = Math.abs(v) < Math.pow(10, -(decimals + 1)) ? 0 : v;
  const sign = clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(decimals)}`;
}

export function detectInflections(telemetry: SpineTelemetryPoint[]): SpineInflectionPoint[] {
  const out: SpineInflectionPoint[] = [];
  const eps = 1e-4;
  let lastSign = 0;
  let lastIdx = -1;
  for (let i = 0; i < telemetry.length; i++) {
    const k = telemetry[i].kappa;
    const sgn = k > eps ? 1 : k < -eps ? -1 : 0;
    if (sgn === 0) continue;
    if (lastSign !== 0 && sgn !== lastSign && lastIdx >= 0) {
      const a = telemetry[lastIdx];
      const b = telemetry[i];
      const f = Math.abs(a.kappa) / Math.max(1e-9, Math.abs(a.kappa) + Math.abs(b.kappa));
      out.push({
        u: a.u + (b.u - a.u) * f,
        sMm: a.sMm + (b.sMm - a.sMm) * f,
        pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
      });
    }
    lastSign = sgn;
    lastIdx = i;
  }
  return out;
}

export function finalizePureSpineFromTelemetry(
  paradigmId: SpineParadigmId,
  telemetry: SpineTelemetryPoint[],
  guides: SpineConstructionGuide[],
  metadata: Record<string, unknown>,
  options?: {
    cornerIndices?: number[];
    precomputedSpine?: CubicBezier[];
    maxSegments?: number;
  },
): PureSpineResult {
  const pts: Vec2[] = telemetry.map((p) => ({ x: p.x, y: p.y }));
  const totalLen = telemetry.length > 0 ? telemetry[telemetry.length - 1].sMm : 0;

  let spine: CubicBezier[];
  if (options?.precomputedSpine && options.precomputedSpine.length > 0) {
    spine = options.precomputedSpine;
  } else {
    const corners = (options?.cornerIndices ?? [])
      .filter((i) => i > 0 && i < pts.length - 1)
      .sort((a, b) => a - b);
    const splits = [0, ...corners, pts.length - 1];
    spine = [];
    for (let r = 0; r < splits.length - 1; r++) {
      const slice = pts.slice(splits[r], splits[r + 1] + 1);
      if (slice.length < 2) continue;
      let runTurn = 0;
      for (let i = splits[r] + 1; i <= splits[r + 1]; i++) {
        runTurn += Math.abs(wrapAngle(telemetry[i].thetaRad - telemetry[i - 1].thetaRad));
      }
      const runLen = telemetry[splits[r + 1]].sMm - telemetry[splits[r]].sMm;
      const segBudget = Math.max(
        1,
        Math.min(
          options?.maxSegments ?? 36,
          Math.ceil(runTurn / (Math.PI / 3.5)) + Math.ceil(runLen / 24),
        ),
      );
      const fitted = fitCubicChainToSamples(slice, segBudget);
      if (fitted.length > 0) {
        fitted[0].p0 = { ...slice[0] };
        fitted[fitted.length - 1].p3 = { ...slice[slice.length - 1] };
        spine.push(...fitted);
      }
    }
  }

  // Compute numerical dkappaDs where caller left NaN
  for (let i = 0; i < telemetry.length; i++) {
    if (!Number.isFinite(telemetry[i].dkappaDs)) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(telemetry.length - 1, i + 1);
      const ds = Math.max(1e-6, telemetry[i1].sMm - telemetry[i0].sMm);
      telemetry[i].dkappaDs = (telemetry[i1].kappa - telemetry[i0].kappa) / ds;
    }
  }

  let maxAbsKappa = 0;
  let totalTurningRad = 0;
  for (let i = 0; i < telemetry.length; i++) {
    const ak = Math.abs(telemetry[i].kappa);
    if (ak > maxAbsKappa) maxAbsKappa = ak;
    if (i > 0) {
      totalTurningRad += wrapAngle(telemetry[i].thetaRad - telemetry[i - 1].thetaRad);
    }
  }

  const samples: SpineSample[] = telemetry.map((t) => {
    const tx = Math.cos(t.thetaRad);
    const ty = Math.sin(t.thetaRad);
    return {
      s: t.sMm,
      u: t.u,
      pos: { x: t.x, y: t.y },
      tangent: { x: tx, y: ty },
      normal: { x: -ty, y: tx },
      curvature: t.kappa,
      segmentIndex: 0,
      segmentT: t.u,
    };
  });

  const first = telemetry[0] ?? { x: 0, y: 0, thetaRad: 0, kappa: 0 };
  const last = telemetry[telemetry.length - 1] ?? first;
  const entry = createSocket(
    { x: first.x, y: first.y },
    { x: Math.cos(first.thetaRad), y: Math.sin(first.thetaRad) },
    'free',
    'G2',
    first.kappa,
  );
  const exit = createSocket(
    { x: last.x, y: last.y },
    { x: Math.cos(last.thetaRad), y: Math.sin(last.thetaRad) },
    'free',
    'G2',
    last.kappa,
  );

  return {
    paradigmId,
    spine,
    samples,
    telemetry,
    inflections: detectInflections(telemetry),
    entry,
    exit,
    arcLengthMm: totalLen,
    maxAbsKappa,
    totalTurningDeg: totalTurningRad * RAD_TO_DEG,
    guides,
    metadata,
  };
}

/**
 * Integrates `(x', y', theta') = (cos theta, sin theta, kappa(s, theta))` with RK4
 * over `[0, lengthMm]` and returns rich differential telemetry.
 */
export function integrateForwardOde(
  lengthMm: number,
  startPos: Vec2,
  startThetaRad: number,
  kappaFn: (sMm: number, u: number, thetaRad: number) => number,
  dkappaDsFn?: (sMm: number, u: number, thetaRad: number) => number,
  stepMm = 0.45,
): SpineTelemetryPoint[] {
  const L = Math.max(0.5, lengthMm);
  const steps = Math.max(16, Math.min(720, Math.ceil(L / Math.max(0.15, stepMm))));
  const h = L / steps;

  let x = startPos.x;
  let y = startPos.y;
  let th = startThetaRad;

  const out: SpineTelemetryPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i * h;
    const u = s / L;
    const kNow = kappaFn(s, u, th);
    const dkNow = dkappaDsFn ? dkappaDsFn(s, u, th) : Number.NaN;
    out.push({ u, sMm: s, x, y, thetaRad: th, kappa: kNow, dkappaDs: dkNow });
    if (i === steps) break;

    const k1Th = kNow;
    const k1X = Math.cos(th);
    const k1Y = Math.sin(th);

    const sMid = s + 0.5 * h;
    const uMid = sMid / L;
    const th2 = th + 0.5 * h * k1Th;
    const k2Th = kappaFn(sMid, uMid, th2);
    const k2X = Math.cos(th2);
    const k2Y = Math.sin(th2);

    const th3 = th + 0.5 * h * k2Th;
    const k3Th = kappaFn(sMid, uMid, th3);
    const k3X = Math.cos(th3);
    const k3Y = Math.sin(th3);

    const sNext = s + h;
    const uNext = sNext / L;
    const th4 = th + h * k3Th;
    const k4Th = kappaFn(sNext, uNext, th4);
    const k4X = Math.cos(th4);
    const k4Y = Math.sin(th4);

    x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
    y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
    th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Paradigm 1: Start-Jet (Pure Starting-Point Differential Parameters)
// ---------------------------------------------------------------------------

export interface StartJetParams {
  lengthMm: number;
  startAngleDeg: number;
  /** Initial curvature in deg/cm (0 = straight). */
  kappa0DegPerCm: number;
  /** Rate of change of curvature in deg/cm^2 (clothoid tightening). */
  kappaRateDegPerCm2: number;
  /** Acceleration of curvature rate in deg/cm^3 (J-hooks, S-whips). */
  kappaAccelDegPerCm3: number;
  /** Exponential damping (>0 uncurls) or amplification (<0 tightens) over length. */
  expDecay: number;
  /** Target lean direction in degrees (tropism / gravity / wind). */
  leanAngleDeg: number;
  /** Tropism steering strength (0 = off, 1 = strong). */
  leanPull: number;
  /** Smooth harmonic sway amplitude in deg/cm (zero noise/wobble). */
  swayAmpDegPerCm: number;
  /** Number of smooth oscillation cycles along the spine. */
  swayCycles: number;
  /** Growth (>0) or decay (<0) of smooth sway toward tip. */
  swayGrowth: number;
}

export const DEFAULT_START_JET_PARAMS: StartJetParams = {
  lengthMm: 75,
  startAngleDeg: 75,
  kappa0DegPerCm: 10,
  kappaRateDegPerCm2: 14,
  kappaAccelDegPerCm3: -6,
  expDecay: 0,
  leanAngleDeg: 90,
  leanPull: 0,
  swayAmpDegPerCm: 0,
  swayCycles: 1.5,
  swayGrowth: 0,
};

export function generateStartJetSpine(
  raw: Partial<StartJetParams> = {},
): PureSpineResult {
  const p: StartJetParams = { ...DEFAULT_START_JET_PARAMS, ...raw };
  const L = clamp(p.lengthMm, 2, 400);
  const th0 = p.startAngleDeg * DEG;
  const k0 = p.kappa0DegPerCm * DEG_PER_CM_TO_RAD_MM;
  // Convert cm^-2 -> mm^-2 (/100) and cm^-3 -> mm^-3 (/1000)
  const k1 = (p.kappaRateDegPerCm2 * DEG) / 100;
  const k2 = (p.kappaAccelDegPerCm3 * DEG) / 1000;
  const decay = clamp(p.expDecay, -4, 6);
  const leanRad = p.leanAngleDeg * DEG;
  const leanPull = clamp(p.leanPull, 0, 5) / Math.max(10, L * 0.45);
  const swayAmp = p.swayAmpDegPerCm * DEG_PER_CM_TO_RAD_MM;
  const swayCycles = clamp(p.swayCycles, 0, 6);
  const swayGrowth = clamp(p.swayGrowth, -3, 3);

  const kappaFn = (s: number, u: number, th: number): number => {
    const poly = k0 + k1 * s + 0.5 * k2 * s * s;
    const damped = Math.abs(decay) > 1e-6 ? poly * Math.exp(-decay * u) : poly;
    const swayEnv = Math.abs(swayGrowth) > 1e-6 ? Math.exp(swayGrowth * (u - 0.5)) : 1;
    const sway =
      Math.abs(swayAmp) > 1e-9 && swayCycles > 0
        ? swayAmp * swayEnv * Math.sin(2 * Math.PI * swayCycles * u)
        : 0;
    const lean = leanPull > 0 ? leanPull * Math.sin(leanRad - th) : 0;
    return clamp(damped + sway + lean, -0.45, 0.45);
  };

  const telemetry = integrateForwardOde(L, { x: 0, y: 0 }, th0, kappaFn);
  const rayLen = Math.min(24, Math.max(10, L * 0.28));
  const f16 = sampleTelemetryFrame(telemetry, 0.16);
  const f38 = sampleTelemetryFrame(telemetry, 0.38);
  const f62 = sampleTelemetryFrame(telemetry, 0.62);
  const fEnd = sampleTelemetryFrame(telemetry, 1);

  const k0Off = clamp(p.kappa0DegPerCm * 0.25, -24, 24);
  const krOff = clamp(p.kappaRateDegPerCm2 * 0.45, -24, 24);
  const leanDormant = p.leanPull <= 0.02;
  const leanLen = leanDormant ? 11 : clamp(5 + p.leanPull * 8, 9, 29);

  const guides: SpineConstructionGuide[] = [
    {
      kind: 'point',
      pos: { x: 0, y: 0 },
      role: 'start',
    },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(th0) * rayLen, y: Math.sin(th0) * rayLen },
      role: 'start',
      draggableId: 'jet-start-angle',
      handle: {
        id: 'jet-start-angle',
        kind: 'angle',
        shortLabel: 'Angolo',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: p.startAngleDeg,
        paramKeys: ['startAngleDeg'],
        valueText: `θ₀ ${Math.round(p.startAngleDeg)}°`,
        hint: `Ruota la direzione iniziale θ₀ (${Math.round(p.startAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'point',
      pos: addVec(f16.pos, scaleVec(f16.normal, k0Off)),
      draggableId: 'jet-kappa0',
      handle: {
        id: 'jet-kappa0',
        kind: 'scalar',
        shortLabel: 'Curvatura',
        color: '#0E7490',
        railOrigin: f16.pos,
        railAxis: f16.normal,
        railHalfSpanMm: 22,
        initialValue: p.kappa0DegPerCm,
        resetValue: 0,
        paramKeys: ['kappa0DegPerCm'],
        valueText: `κ₀ ${fmtSigned(p.kappa0DegPerCm, 0)} °/cm`,
        hint: `Trascina lateralmente per variare la curvatura iniziale κ₀ (${fmtSigned(p.kappa0DegPerCm, 0)} °/cm · doppio clic azzera)`,
      },
    },
    {
      kind: 'ray',
      from: f38.pos,
      to: {
        x: f38.pos.x + Math.cos(leanRad) * leanLen,
        y: f38.pos.y + Math.sin(leanRad) * leanLen,
      },
      role: 'force',
      draggableId: 'jet-lean',
      handle: {
        id: 'jet-lean',
        kind: 'vector',
        shortLabel: 'Tropismo',
        color: '#B45309',
        dormant: leanDormant,
        baseAngleRad: 0,
        initialValue: p.leanPull,
        resetValue: 0,
        paramKeys: ['leanAngleDeg', 'leanPull'],
        valueText: leanDormant
          ? 'Inclinazione 0'
          : `Inclinazione ${Math.round(p.leanAngleDeg)}° · ${p.leanPull.toFixed(2)}`,
        hint: leanDormant
          ? 'Trascina verso l’esterno per attivare la forza di inclinazione'
          : `Orienta e dosa la forza di inclinazione (${Math.round(p.leanAngleDeg)}° · ${p.leanPull.toFixed(2)} · doppio clic azzera)`,
      },
    },
    {
      kind: 'point',
      pos: addVec(f62.pos, scaleVec(f62.normal, krOff)),
      draggableId: 'jet-kappa-rate',
      handle: {
        id: 'jet-kappa-rate',
        kind: 'scalar',
        shortLabel: 'Variazione',
        color: '#7C3AED',
        railOrigin: f62.pos,
        railAxis: f62.normal,
        railHalfSpanMm: 22,
        initialValue: p.kappaRateDegPerCm2,
        resetValue: 0,
        paramKeys: ['kappaRateDegPerCm2'],
        valueText: `κ′₀ ${fmtSigned(p.kappaRateDegPerCm2, 1)} °/cm²`,
        hint: `Trascina lateralmente per la variazione di curvatura κ′₀ (${fmtSigned(p.kappaRateDegPerCm2, 1)} °/cm² · doppio clic azzera)`,
      },
    },
    {
      kind: 'point',
      pos: fEnd.pos,
      draggableId: 'jet-length',
      handle: {
        id: 'jet-length',
        kind: 'scalar',
        shortLabel: 'Lunghezza',
        color: '#111214',
        railOrigin: fEnd.pos,
        railAxis: fEnd.tangent,
        railHalfSpanMm: 20,
        initialValue: p.lengthMm,
        paramKeys: ['lengthMm'],
        valueText: `L ${Math.round(p.lengthMm)} mm`,
        hint: `Trascina lungo la punta per variare la lunghezza (${Math.round(p.lengthMm)} mm)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry('start-jet', telemetry, guides, { params: p });
}

// ---------------------------------------------------------------------------
// Paradigm 3: Intrinsic Aesthetic Law (LAC / GLAC / Euler / Nielsen / Catenary)
// ---------------------------------------------------------------------------

export interface AestheticLawParams {
  law: 'log-aesthetic' | 'glac-s' | 'intrinsic-catenary';
  lengthMm: number;
  startAngleDeg: number;
  /** Log-aesthetic slope alpha: -1 = Euler clothoid, 0 = Nielsen spiral, 1 = Log spiral, 2 = Involute. */
  alpha: number;
  /** Start curvature in deg/cm. */
  kappaStartDegPerCm: number;
  /** End curvature in deg/cm (used in log-aesthetic & glac-s). */
  kappaEndDegPerCm: number;
  /** Inflection position u in (0.15..0.85) for GLAC S-curve. */
  inflectionU: number;
  /** Catenary sag parameter a in mm (smaller = tighter vertex). */
  catenaryParamMm: number;
}

export const DEFAULT_AESTHETIC_LAW_PARAMS: AestheticLawParams = {
  law: 'log-aesthetic',
  lengthMm: 78,
  startAngleDeg: 65,
  alpha: 0.5,
  kappaStartDegPerCm: 6,
  kappaEndDegPerCm: 48,
  inflectionU: 0.52,
  catenaryParamMm: 18,
};

function evalLacMagnitude(u: number, kA: number, kB: number, alpha: number): number {
  const a = Math.max(1e-4, Math.abs(kA));
  const b = Math.max(1e-4, Math.abs(kB));
  if (Math.abs(alpha) < 1e-3) {
    // Nielsen exponential spiral: log(k) linear in u
    return a * Math.pow(b / a, u);
  }
  const pA = Math.pow(a, -alpha);
  const pB = Math.pow(b, -alpha);
  const interp = Math.max(1e-9, pA + (pB - pA) * u);
  return Math.pow(interp, -1 / alpha);
}

export function generateAestheticLawSpine(
  raw: Partial<AestheticLawParams> = {},
): PureSpineResult {
  const p: AestheticLawParams = { ...DEFAULT_AESTHETIC_LAW_PARAMS, ...raw };
  const L = clamp(p.lengthMm, 2, 400);
  const th0 = p.startAngleDeg * DEG;
  const kA = p.kappaStartDegPerCm * DEG_PER_CM_TO_RAD_MM;
  const kB = p.kappaEndDegPerCm * DEG_PER_CM_TO_RAD_MM;
  const alpha = clamp(p.alpha, -2.5, 3.0);
  const uInf = clamp(p.inflectionU, 0.15, 0.85);
  const catA = clamp(p.catenaryParamMm, 3, 120);

  const kappaFn = (s: number, u: number): number => {
    if (p.law === 'intrinsic-catenary') {
      const centered = s - 0.5 * L;
      const sign = kA >= 0 ? 1 : -1;
      return clamp((sign * catA) / (centered * centered + catA * catA), -0.45, 0.45);
    }
    if (p.law === 'glac-s') {
      // Generalized Log-Aesthetic S-curve crossing kappa = 0 smoothly at uInf
      const peakA = Math.max(0.002, Math.abs(kA));
      const peakB = Math.max(0.002, Math.abs(kB));
      const sgn = kA >= 0 ? 1 : -1;
      const gamma = clamp(1 / Math.max(0.35, 1.5 - 0.35 * alpha), 0.5, 2.8);
      if (u <= uInf) {
        const local = 1 - u / uInf; // 1 at start -> 0 at inflection
        return clamp(sgn * peakA * Math.pow(local, gamma), -0.45, 0.45);
      }
      const local = (u - uInf) / Math.max(1e-6, 1 - uInf); // 0 -> 1
      return clamp(-sgn * peakB * Math.pow(local, gamma), -0.45, 0.45);
    }
    // Classic Log-Aesthetic Curve: alpha = -1 is exact Euler clothoid (linear kappa)
    if (Math.abs(alpha + 1) < 1e-3 || kA * kB <= 0) {
      return clamp(kA + (kB - kA) * u, -0.45, 0.45);
    }
    const sign = kA >= 0 ? 1 : -1;
    return clamp(sign * evalLacMagnitude(u, kA, kB, alpha), -0.45, 0.45);
  };

  const telemetry = integrateForwardOde(L, { x: 0, y: 0 }, th0, kappaFn);
  const rayLen = Math.min(24, Math.max(10, L * 0.28));
  const fEnd = sampleTelemetryFrame(telemetry, 1);

  const guides: SpineConstructionGuide[] = [
    { kind: 'point', pos: { x: 0, y: 0 }, role: 'start' },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(th0) * rayLen, y: Math.sin(th0) * rayLen },
      role: 'start',
      draggableId: 'lac-start-angle',
      handle: {
        id: 'lac-start-angle',
        kind: 'angle',
        shortLabel: 'Angolo',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: p.startAngleDeg,
        paramKeys: ['startAngleDeg'],
        valueText: `θ₀ ${Math.round(p.startAngleDeg)}°`,
        hint: `Ruota l’angolo iniziale θ₀ (${Math.round(p.startAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'point',
      pos: fEnd.pos,
      draggableId: 'lac-length',
      handle: {
        id: 'lac-length',
        kind: 'scalar',
        shortLabel: 'Lunghezza',
        color: '#111214',
        railOrigin: fEnd.pos,
        railAxis: fEnd.tangent,
        railHalfSpanMm: 20,
        initialValue: p.lengthMm,
        paramKeys: ['lengthMm'],
        valueText: `L ${Math.round(p.lengthMm)} mm`,
        hint: `Trascina lungo la punta per variare la lunghezza (${Math.round(p.lengthMm)} mm)`,
      },
    },
  ];

  if (p.law === 'log-aesthetic') {
    const f16 = sampleTelemetryFrame(telemetry, 0.16);
    const f50 = sampleTelemetryFrame(telemetry, 0.5);
    const f84 = sampleTelemetryFrame(telemetry, 0.84);
    const kStartOff = clamp(p.kappaStartDegPerCm * 0.22, -22, 22);
    const alphaOff = clamp(p.alpha * 6, -18, 18);
    const kEndOff = clamp(p.kappaEndDegPerCm * 0.22, -22, 22);

    guides.push(
      {
        kind: 'point',
        pos: addVec(f16.pos, scaleVec(f16.normal, kStartOff)),
        draggableId: 'lac-kappa-start',
        handle: {
          id: 'lac-kappa-start',
          kind: 'scalar',
          shortLabel: 'Curv. inizio',
          color: '#0E7490',
          railOrigin: f16.pos,
          railAxis: f16.normal,
          railHalfSpanMm: 22,
          initialValue: p.kappaStartDegPerCm,
          resetValue: 0,
          paramKeys: ['kappaStartDegPerCm'],
          valueText: `κ inizio ${fmtSigned(p.kappaStartDegPerCm, 0)} °/cm`,
          hint: `Trascina lateralmente per la curvatura iniziale (${fmtSigned(p.kappaStartDegPerCm, 0)} °/cm · doppio clic azzera)`,
        },
      },
      {
        kind: 'point',
        pos: addVec(f50.pos, scaleVec(f50.normal, alphaOff)),
        draggableId: 'lac-alpha',
        handle: {
          id: 'lac-alpha',
          kind: 'scalar',
          shortLabel: 'Forma α',
          color: '#7C3AED',
          railOrigin: f50.pos,
          railAxis: f50.normal,
          railHalfSpanMm: 18,
          initialValue: p.alpha,
          resetValue: 0,
          paramKeys: ['alpha'],
          valueText: `α ${fmtSigned(p.alpha, 2)}`,
          hint: `Trascina per variare l’esponente estetico α (${fmtSigned(p.alpha, 2)} · Shift aggancia a −1, 0, +1, +2)`,
        },
      },
      {
        kind: 'point',
        pos: addVec(f84.pos, scaleVec(f84.normal, kEndOff)),
        draggableId: 'lac-kappa-end',
        handle: {
          id: 'lac-kappa-end',
          kind: 'scalar',
          shortLabel: 'Curv. fine',
          color: '#0E7490',
          railOrigin: f84.pos,
          railAxis: f84.normal,
          railHalfSpanMm: 22,
          initialValue: p.kappaEndDegPerCm,
          resetValue: 0,
          paramKeys: ['kappaEndDegPerCm'],
          valueText: `κ fine ${fmtSigned(p.kappaEndDegPerCm, 0)} °/cm`,
          hint: `Trascina lateralmente per la curvatura finale (${fmtSigned(p.kappaEndDegPerCm, 0)} °/cm · doppio clic azzera)`,
        },
      },
    );
  } else if (p.law === 'glac-s') {
    const sgn = kA >= 0 ? 1 : -1;
    const fInf = sampleTelemetryFrame(telemetry, uInf);
    const fLobe1 = sampleTelemetryFrame(telemetry, 0.5 * uInf);
    const fLobe2 = sampleTelemetryFrame(telemetry, uInf + 0.5 * (1 - uInf));
    const rail1 = scaleVec(fLobe1.normal, sgn);
    const rail2 = scaleVec(fLobe2.normal, -sgn);
    const off1 = clamp(Math.abs(p.kappaStartDegPerCm) * 0.22, 4, 22);
    const off2 = clamp(Math.abs(p.kappaEndDegPerCm) * 0.22, 4, 22);

    guides.push(
      {
        kind: 'point',
        pos: fInf.pos,
        draggableId: 'lac-inflection-u',
        handle: {
          id: 'lac-inflection-u',
          kind: 'scalar',
          shortLabel: 'Flesso',
          color: '#7C3AED',
          railOrigin: fInf.pos,
          railAxis: fInf.tangent,
          railHalfSpanMm: Math.min(26, L * 0.28),
          initialValue: uInf,
          resetValue: 0.5,
          paramKeys: ['inflectionU'],
          valueText: `Flesso ${Math.round(uInf * 100)}%`,
          hint: `Scorri lungo la curva per spostare il punto di flesso (${Math.round(uInf * 100)}%)`,
        },
      },
      {
        kind: 'point',
        pos: addVec(fLobe1.pos, scaleVec(rail1, off1)),
        draggableId: 'lac-kappa-start',
        handle: {
          id: 'lac-kappa-start',
          kind: 'scalar',
          shortLabel: 'Curv. inizio',
          color: '#0E7490',
          railOrigin: fLobe1.pos,
          railAxis: fLobe1.normal,
          railHalfSpanMm: 22,
          initialValue: p.kappaStartDegPerCm,
          resetValue: 0,
          paramKeys: ['kappaStartDegPerCm'],
          valueText: `κ lobo 1 ${fmtSigned(p.kappaStartDegPerCm, 0)} °/cm`,
          hint: `Trascina lateralmente per la curvatura del primo lobo (${fmtSigned(p.kappaStartDegPerCm, 0)} °/cm)`,
        },
      },
      {
        kind: 'point',
        pos: addVec(fLobe2.pos, scaleVec(rail2, off2)),
        draggableId: 'lac-kappa-end',
        handle: {
          id: 'lac-kappa-end',
          kind: 'scalar',
          shortLabel: 'Curv. fine',
          color: '#0E7490',
          railOrigin: fLobe2.pos,
          railAxis: rail2,
          railHalfSpanMm: 22,
          initialValue: Math.abs(p.kappaEndDegPerCm),
          resetValue: 20,
          paramKeys: ['kappaEndDegPerCm'],
          valueText: `κ lobo 2 ${Math.round(Math.abs(p.kappaEndDegPerCm))} °/cm`,
          hint: `Trascina verso l’esterno per la curvatura del secondo lobo (${Math.round(Math.abs(p.kappaEndDegPerCm))} °/cm)`,
        },
      },
    );
  } else {
    const sgn = kA >= 0 ? 1 : -1;
    const f50 = sampleTelemetryFrame(telemetry, 0.5);
    const catRail = scaleVec(f50.normal, -sgn);
    const catOff = clamp(catA * 0.35, 6, 22);

    guides.push({
      kind: 'point',
      pos: addVec(f50.pos, scaleVec(catRail, catOff)),
      draggableId: 'lac-catenary-a',
      handle: {
        id: 'lac-catenary-a',
        kind: 'scalar',
        shortLabel: 'Ampiezza',
        color: '#7C3AED',
        railOrigin: f50.pos,
        railAxis: catRail,
        railHalfSpanMm: 22,
        initialValue: p.catenaryParamMm,
        resetValue: 18,
        paramKeys: ['catenaryParamMm'],
        valueText: `Catenaria a ${Math.round(p.catenaryParamMm)} mm`,
        hint: `Trascina verso l’esterno per aprire o stringere il vertice della catenaria (a = ${Math.round(p.catenaryParamMm)} mm)`,
      },
    });
  }

  return finalizePureSpineFromTelemetry('aesthetic-law', telemetry, guides, { params: p });
}

// ---------------------------------------------------------------------------
// Paradigm 4: Heavy Elastica (Physical Cantilever Stem BVP — Shooting RK4)
// ---------------------------------------------------------------------------

export interface HeavyElasticaParams {
  lengthMm: number;
  rootAngleDeg: number;
  /** Base flexural rigidity EI (higher = stiffer upright stem). */
  stiffness: number;
  /** Tip-to-base radius ratio (0.2 = strongly tapered tip -> bends more near top via r^4!). */
  taperRatio: number;
  /** Concentrated flower weight pulling downward at the tip. */
  tipLoad: number;
  /** Distributed stem self-weight pulling downward. */
  selfWeight: number;
  /** Lateral wind force pushing the stem. */
  windForce: number;
  /** Wind direction in degrees (0 = right, 180 = left). */
  windAngleDeg: number;
}

export const DEFAULT_HEAVY_ELASTICA_PARAMS: HeavyElasticaParams = {
  lengthMm: 82,
  rootAngleDeg: 84,
  stiffness: 1.4,
  taperRatio: 0.42,
  tipLoad: 1.3,
  selfWeight: 0.55,
  windForce: 0.25,
  windAngleDeg: 0,
};

function shootElastica(
  k0: number,
  L: number,
  th0: number,
  EI0: number,
  rTip: number,
  tipLoad: number,
  selfWeight: number,
  windX: number,
  windY: number,
  steps: number,
): { tipMoment: number; traj: Array<{ s: number; u: number; x: number; y: number; th: number; k: number }> } {
  const h = L / steps;
  const B = (u: number) => {
    const r = 1 - (1 - rTip) * u;
    return Math.max(0.015, EI0 * r * r * r * r);
  };
  const dBds = (u: number) => {
    const r = 1 - (1 - rTip) * u;
    return (EI0 * 4 * r * r * r * (-(1 - rTip))) / L;
  };
  // Force balance: d/ds (B(s) theta'(s)) = F_x(s) sin(theta) - F_y(s) cos(theta)
  // where F(s) is total force acting on the remaining distal segment [s, L].
  const rhs = (s: number, th: number, k: number): number => {
    const u = clamp(s / L, 0, 1);
    const rem = 1 - u;
    const fx = windX * rem;
    const fy = -(tipLoad + selfWeight * rem) + windY * rem;
    const bVal = B(u);
    const torque = fx * Math.sin(th) - fy * Math.cos(th);
    return (torque - dBds(u) * k) / bVal;
  };

  let x = 0;
  let y = 0;
  let th = th0;
  let k = k0;
  const traj = [{ s: 0, u: 0, x, y, th, k }];
  for (let i = 0; i < steps; i++) {
    const s = i * h;
    const k1Th = k;
    const k1K = rhs(s, th, k);
    const k1X = Math.cos(th);
    const k1Y = Math.sin(th);

    const s2 = s + 0.5 * h;
    const th2 = th + 0.5 * h * k1Th;
    const k2 = k + 0.5 * h * k1K;
    const k2Th = k2;
    const k2K = rhs(s2, th2, k2);
    const k2X = Math.cos(th2);
    const k2Y = Math.sin(th2);

    const th3 = th + 0.5 * h * k2Th;
    const k3 = k + 0.5 * h * k2K;
    const k3Th = k3;
    const k3K = rhs(s2, th3, k3);
    const k3X = Math.cos(th3);
    const k3Y = Math.sin(th3);

    const s4 = s + h;
    const th4 = th + h * k3Th;
    const k4 = k + h * k3K;
    const k4Th = k4;
    const k4K = rhs(s4, th4, k4);
    const k4X = Math.cos(th4);
    const k4Y = Math.sin(th4);

    x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
    y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
    th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
    k += (h / 6) * (k1K + 2 * k2K + 2 * k3K + k4K);
    if (!Number.isFinite(k) || Math.abs(k) > 5) {
      k = Math.sign(k || 1) * 5;
    }
    traj.push({ s: s4, u: s4 / L, x, y, th, k });
  }
  return { tipMoment: B(1) * k, traj };
}

export function generateHeavyElasticaSpine(
  raw: Partial<HeavyElasticaParams> = {},
): PureSpineResult {
  const p: HeavyElasticaParams = { ...DEFAULT_HEAVY_ELASTICA_PARAMS, ...raw };
  const L = clamp(p.lengthMm, 8, 300);
  const th0 = p.rootAngleDeg * DEG;
  const rTip = clamp(p.taperRatio, 0.25, 1.0);
  // Dimensionless physical scaling normalized to L^2 so sliders feel intuitive at any length
  const scaleEI = Math.max(0.18, p.stiffness) * (L * L) * 0.65;
  const tipLoad = clamp(p.tipLoad, 0, 8);
  const selfWeight = clamp(p.selfWeight, 0, 8);
  const windRad = p.windAngleDeg * DEG;
  const windX = clamp(p.windForce, 0, 6) * Math.cos(windRad);
  const windY = clamp(p.windForce, 0, 6) * Math.sin(windRad);

  const coarseSteps = 48;
  // Bracket root curvature k0 such that tipMoment(k0) = 0
  const maxK = 0.22;
  const sampleCount = 24;
  let lo = -maxK;
  let hi = maxK;
  let bestK = 0;
  let bestAbs = Infinity;
  let prevK = -maxK;
  let prevM = shootElastica(prevK, L, th0, scaleEI, rTip, tipLoad, selfWeight, windX, windY, coarseSteps).tipMoment;
  let bracketed = false;

  if (Math.abs(prevM) < bestAbs) {
    bestAbs = Math.abs(prevM);
    bestK = prevK;
  }

  for (let i = 1; i <= sampleCount; i++) {
    const curK = -maxK + (2 * maxK * i) / sampleCount;
    const curM = shootElastica(curK, L, th0, scaleEI, rTip, tipLoad, selfWeight, windX, windY, coarseSteps).tipMoment;
    if (Math.abs(curM) < bestAbs) {
      bestAbs = Math.abs(curM);
      bestK = curK;
    }
    if (!bracketed && prevM * curM <= 0) {
      lo = prevK;
      hi = curK;
      bracketed = true;
    }
    prevK = curK;
    prevM = curM;
  }

  let solvedK0 = bestK;
  if (bracketed) {
    let fLo = shootElastica(lo, L, th0, scaleEI, rTip, tipLoad, selfWeight, windX, windY, coarseSteps).tipMoment;
    for (let iter = 0; iter < 26; iter++) {
      const mid = 0.5 * (lo + hi);
      const fMid = shootElastica(mid, L, th0, scaleEI, rTip, tipLoad, selfWeight, windX, windY, coarseSteps).tipMoment;
      if (Math.abs(fMid) < 1e-7) {
        solvedK0 = mid;
        break;
      }
      if (fLo * fMid <= 0) {
        hi = mid;
      } else {
        lo = mid;
        fLo = fMid;
      }
      solvedK0 = 0.5 * (lo + hi);
    }
  }

  const fineSteps = Math.max(48, Math.min(240, Math.ceil(L / 0.55)));
  const solved = shootElastica(solvedK0, L, th0, scaleEI, rTip, tipLoad, selfWeight, windX, windY, fineSteps);
  const telemetry: SpineTelemetryPoint[] = solved.traj.map((pt) => ({
    u: pt.u,
    sMm: pt.s,
    x: pt.x,
    y: pt.y,
    thetaRad: pt.th,
    kappa: pt.k,
    dkappaDs: Number.NaN,
  }));

  const tip = solved.traj[solved.traj.length - 1];
  const f25 = sampleTelemetryFrame(telemetry, 0.25);
  const f55 = sampleTelemetryFrame(telemetry, 0.55);
  const fEnd = sampleTelemetryFrame(telemetry, 1);

  const bendSign = Math.abs(f25.kappa) > 1e-4 ? Math.sign(f25.kappa) : -1;
  const stiffRail = scaleVec(f25.normal, -bendSign);
  const stiffOff = clamp(4 + p.stiffness * 3.5, 5, 22);

  const windDormant = p.windForce <= 0.04;
  const wLen = windDormant ? 11 : clamp(4.5 + p.windForce * 6.5, 8, 28);

  const tipDormant = tipLoad <= 0.04;
  const tLen = tipDormant ? 11 : clamp(5 + tipLoad * 7, 8, 30);
  const tipPos: Vec2 = { x: tip.x, y: tip.y };
  const lenPos = addVec(fEnd.pos, scaleVec(fEnd.tangent, 8));

  const guides: SpineConstructionGuide[] = [
    { kind: 'point', pos: { x: 0, y: 0 }, role: 'start' },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(th0) * 18, y: Math.sin(th0) * 18 },
      role: 'start',
      draggableId: 'elastica-root-angle',
      handle: {
        id: 'elastica-root-angle',
        kind: 'angle',
        shortLabel: 'Base',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: p.rootAngleDeg,
        paramKeys: ['rootAngleDeg'],
        valueText: `Radice ${Math.round(p.rootAngleDeg)}°`,
        hint: `Ruota l’angolo d’incastro alla radice (${Math.round(p.rootAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'point',
      pos: addVec(f25.pos, scaleVec(stiffRail, stiffOff)),
      draggableId: 'elastica-stiffness',
      handle: {
        id: 'elastica-stiffness',
        kind: 'scalar',
        shortLabel: 'Rigidezza',
        color: '#047857',
        railOrigin: f25.pos,
        railAxis: stiffRail,
        railHalfSpanMm: 20,
        initialValue: p.stiffness,
        resetValue: 1.4,
        paramKeys: ['stiffness'],
        valueText: `EI ${p.stiffness.toFixed(2)}`,
        hint: `Trascina verso l’esterno per irrigidire lo stelo (EI ${p.stiffness.toFixed(2)} · doppio clic ripristina)`,
      },
    },
    {
      kind: 'ray',
      from: f55.pos,
      to: { x: f55.pos.x + Math.cos(windRad) * wLen, y: f55.pos.y + Math.sin(windRad) * wLen },
      role: 'force',
      draggableId: 'elastica-wind',
      handle: {
        id: 'elastica-wind',
        kind: 'vector',
        shortLabel: 'Vento',
        color: '#0E7490',
        dormant: windDormant,
        baseAngleRad: 0,
        initialValue: p.windForce,
        resetValue: 0,
        paramKeys: ['windForce', 'windAngleDeg'],
        valueText: windDormant
          ? 'Vento 0'
          : `Vento ${p.windForce.toFixed(2)} · ${Math.round(p.windAngleDeg)}°`,
        hint: windDormant
          ? 'Trascina verso l’esterno per aggiungere forza del vento'
          : `Orienta e dosa il vento (${p.windForce.toFixed(2)} · ${Math.round(p.windAngleDeg)}° · doppio clic azzera)`,
      },
    },
    {
      kind: 'ray',
      from: tipPos,
      to: { x: tipPos.x, y: tipPos.y - tLen },
      role: 'force',
      draggableId: 'elastica-tip-load',
      handle: {
        id: 'elastica-tip-load',
        kind: 'vector',
        shortLabel: 'Peso fiore',
        color: '#B45309',
        dormant: tipDormant,
        railOrigin: tipPos,
        railAxis: { x: 0, y: -1 },
        railHalfSpanMm: 24,
        baseAngleRad: -Math.PI * 0.5,
        initialValue: p.tipLoad,
        resetValue: 0,
        paramKeys: ['tipLoad'],
        valueText: tipDormant ? 'Peso fiore 0' : `Peso fiore ${p.tipLoad.toFixed(2)}`,
        hint: tipDormant
          ? 'Trascina verso il basso per aggiungere il peso del fiore'
          : `Trascina verso il basso per variare il peso del fiore (${p.tipLoad.toFixed(2)} · doppio clic azzera)`,
      },
    },
    {
      kind: 'point',
      pos: lenPos,
      draggableId: 'elastica-length',
      handle: {
        id: 'elastica-length',
        kind: 'scalar',
        shortLabel: 'Lunghezza',
        color: '#111214',
        railOrigin: lenPos,
        railAxis: fEnd.tangent,
        railHalfSpanMm: 20,
        initialValue: p.lengthMm,
        paramKeys: ['lengthMm'],
        valueText: `L ${Math.round(p.lengthMm)} mm`,
        hint: `Trascina lungo la punta per variare la lunghezza dello stelo (${Math.round(p.lengthMm)} mm)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry('heavy-elastica', telemetry, guides, {
    params: p,
    solvedRootKappa: solvedK0,
    tipKappaResidual: tip.k,
  });
}

// ---------------------------------------------------------------------------
// Paradigm 5: Homing / Orbit Steering (Free Start + Spatial Attractor)
// ---------------------------------------------------------------------------

export interface HomingSteeringParams {
  maxLengthMm: number;
  startAngleDeg: number;
  kappa0DegPerCm: number;
  targetX: number;
  targetY: number;
  /** How eagerly the path steers toward the target (0.1..5). */
  turnAgility: number;
  /** Curvature inertia / damping (higher = smoother, less whip). */
  damping: number;
  /** 0 = aim straight into target; +1/-1 = orbit CCW/CW around target! */
  orbitBias: number;
  /** Stop automatically when coming within this radius of target (mm). */
  stopRadiusMm: number;
}

export const DEFAULT_HOMING_STEERING_PARAMS: HomingSteeringParams = {
  maxLengthMm: 115,
  startAngleDeg: 110,
  kappa0DegPerCm: 4,
  targetX: 48,
  targetY: 36,
  turnAgility: 1.5,
  damping: 1.2,
  orbitBias: 0.35,
  stopRadiusMm: 2.5,
};

export function generateHomingSteeringSpine(
  raw: Partial<HomingSteeringParams> = {},
): PureSpineResult {
  const p: HomingSteeringParams = { ...DEFAULT_HOMING_STEERING_PARAMS, ...raw };
  const maxL = clamp(p.maxLengthMm, 5, 450);
  const step = 0.45;
  const maxSteps = Math.max(20, Math.min(900, Math.ceil(maxL / step)));
  const h = maxL / maxSteps;

  let x = 0;
  let y = 0;
  let th = p.startAngleDeg * DEG;
  let k = p.kappa0DegPerCm * DEG_PER_CM_TO_RAD_MM;

  const agility = clamp(p.turnAgility, 0.05, 6) * 0.0022;
  const damp = clamp(p.damping, 0.1, 6) * 0.06;
  const orbitAngle = clamp(p.orbitBias, -1.2, 1.2) * (Math.PI * 0.48);
  const stopR = clamp(p.stopRadiusMm, 0.4, 25);

  const rawPts: Array<{ s: number; x: number; y: number; th: number; k: number; dk: number }> = [];
  let reachedTarget = false;

  const accel = (cx: number, cy: number, cth: number, ck: number): number => {
    const dx = p.targetX - cx;
    const dy = p.targetY - cy;
    const dist = Math.hypot(dx, dy);
    const bearing = Math.atan2(dy, dx);
    // Blend orbital offset as we get closer to target
    const nearFactor = 1 / (1 + dist / 45);
    const desired = bearing + orbitAngle * (0.45 + 0.55 * nearFactor);
    const err = wrapAngle(desired - cth);
    const gain = agility * (0.6 + 22 / (dist + 12));
    return clamp(gain * err - damp * ck, -0.05, 0.05);
  };

  for (let i = 0; i <= maxSteps; i++) {
    const s = i * h;
    const dk = accel(x, y, th, k);
    rawPts.push({ s, x, y, th, k, dk });
    if (i > 4 && Math.hypot(p.targetX - x, p.targetY - y) <= stopR) {
      reachedTarget = true;
      break;
    }
    if (i === maxSteps) break;

    const k1X = Math.cos(th);
    const k1Y = Math.sin(th);
    const k1Th = k;
    const k1K = dk;

    const x2 = x + 0.5 * h * k1X;
    const y2 = y + 0.5 * h * k1Y;
    const th2 = th + 0.5 * h * k1Th;
    const k2 = clamp(k + 0.5 * h * k1K, -0.35, 0.35);
    const k2X = Math.cos(th2);
    const k2Y = Math.sin(th2);
    const k2Th = k2;
    const k2K = accel(x2, y2, th2, k2);

    const x3 = x + 0.5 * h * k2X;
    const y3 = y + 0.5 * h * k2Y;
    const th3 = th + 0.5 * h * k2Th;
    const k3 = clamp(k + 0.5 * h * k2K, -0.35, 0.35);
    const k3X = Math.cos(th3);
    const k3Y = Math.sin(th3);
    const k3Th = k3;
    const k3K = accel(x3, y3, th3, k3);

    const x4 = x + h * k3X;
    const y4 = y + h * k3Y;
    const th4 = th + h * k3Th;
    const k4 = clamp(k + h * k3K, -0.35, 0.35);
    const k4X = Math.cos(th4);
    const k4Y = Math.sin(th4);
    const k4Th = k4;
    const k4K = accel(x4, y4, th4, k4);

    x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
    y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
    th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
    k = clamp(k + (h / 6) * (k1K + 2 * k2K + 2 * k3K + k4K), -0.35, 0.35);
  }

  const totalL = rawPts[rawPts.length - 1]?.s || 1;
  const telemetry: SpineTelemetryPoint[] = rawPts.map((pt) => ({
    u: pt.s / totalL,
    sMm: pt.s,
    x: pt.x,
    y: pt.y,
    thetaRad: pt.th,
    kappa: pt.k,
    dkappaDs: pt.dk,
  }));

  const targetPos: Vec2 = { x: p.targetX, y: p.targetY };
  const tDist = lenVec(targetPos);
  const bUnit: Vec2 = tDist > 1e-4 ? scaleVec(targetPos, 1 / tDist) : { x: 1, y: 0 };
  const leftAxis = perpLeft(bUnit);
  const orbitR = Math.max(stopR + 8, 14);
  const pOrbitBase = subVec(targetPos, scaleVec(bUnit, orbitR));
  const pOrbitHandle = addVec(pOrbitBase, scaleVec(leftAxis, p.orbitBias * 14));
  const pStopHandle = addVec(targetPos, scaleVec(bUnit, stopR));

  const guides: SpineConstructionGuide[] = [
    { kind: 'circle', center: targetPos, radiusMm: orbitR, role: 'orbit' },
    { kind: 'circle', center: targetPos, radiusMm: stopR, role: 'stop' },
    { kind: 'point', pos: { x: 0, y: 0 }, role: 'start' },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(p.startAngleDeg * DEG) * 18, y: Math.sin(p.startAngleDeg * DEG) * 18 },
      role: 'start',
      draggableId: 'homing-launch-angle',
      handle: {
        id: 'homing-launch-angle',
        kind: 'angle',
        shortLabel: 'Lancio',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: p.startAngleDeg,
        paramKeys: ['startAngleDeg'],
        valueText: `Lancio ${Math.round(p.startAngleDeg)}°`,
        hint: `Ruota l’angolo di lancio (${Math.round(p.startAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'point',
      pos: targetPos,
      role: 'target',
      draggableId: 'target',
      handle: {
        id: 'target',
        kind: 'position',
        shortLabel: 'Meta',
        color: '#1D4ED8',
        paramKeys: ['targetX', 'targetY'],
        valueText: `Meta (${Math.round(p.targetX)}, ${Math.round(p.targetY)}) mm`,
        hint: `Trascina il bersaglio nello spazio (${Math.round(p.targetX)}, ${Math.round(p.targetY)} mm)`,
      },
    },
    {
      kind: 'point',
      pos: pOrbitHandle,
      draggableId: 'homing-orbit',
      handle: {
        id: 'homing-orbit',
        kind: 'scalar',
        shortLabel: 'Orbita',
        color: '#7C3AED',
        railOrigin: pOrbitBase,
        railAxis: leftAxis,
        railHalfSpanMm: 16,
        initialValue: p.orbitBias,
        resetValue: 0,
        paramKeys: ['orbitBias'],
        valueText: `Orbita ${fmtSigned(p.orbitBias, 2)}`,
        hint: `Trascina lateralmente per variare la tendenza all’orbita (${fmtSigned(p.orbitBias, 2)} · doppio clic azzera)`,
      },
    },
    {
      kind: 'point',
      pos: pStopHandle,
      draggableId: 'homing-stop-radius',
      handle: {
        id: 'homing-stop-radius',
        kind: 'scalar',
        shortLabel: 'Raggio',
        color: '#047857',
        railOrigin: targetPos,
        railAxis: bUnit,
        railHalfSpanMm: 18,
        initialValue: p.stopRadiusMm,
        resetValue: 2.5,
        paramKeys: ['stopRadiusMm'],
        valueText: `Arresto ${p.stopRadiusMm.toFixed(1)} mm`,
        hint: `Trascina radialmente per regolare il raggio di arresto (${p.stopRadiusMm.toFixed(1)} mm)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry('homing-steering', telemetry, guides, {
    params: p,
    reachedTarget,
    finalDistToTargetMm: Math.hypot(p.targetX - x, p.targetY - y),
  });
}

// ---------------------------------------------------------------------------
// Paradigm 6: Two-End Bridge (Boundary-Constrained Pure Spines)
// ---------------------------------------------------------------------------

export interface TwoEndBridgeParams {
  solver: 'mvc-g2' | 'hobby-g2' | 'biarc';
  spanMm: number;
  heightOffsetMm: number;
  startAngleDeg: number;
  endAngleDeg: number;
  /** 0.35 = slack/generous, 1.0 = balanced, 2.2 = taut. */
  tension: number;
  /** -0.6..0.6 shifts visual weight toward start or end. */
  asymmetry: number;
  /** Midpoint normal bulge in mm (used by hobby-g2 / loop arches). */
  bulgeMm: number;
}

export const DEFAULT_TWO_END_BRIDGE_PARAMS: TwoEndBridgeParams = {
  solver: 'mvc-g2',
  spanMm: 72,
  heightOffsetMm: 14,
  startAngleDeg: 55,
  endAngleDeg: -35,
  tension: 1.0,
  asymmetry: 0,
  bulgeMm: 0,
};

function telemetryFromCubicSpine(spine: CubicBezier[], stepMm = 0.45): SpineTelemetryPoint[] {
  const lut = buildSpineArcLut(spine, 32);
  const L = Math.max(1e-4, lut.totalLen);
  const steps = Math.max(20, Math.min(500, Math.ceil(L / Math.max(0.15, stepMm))));
  const out: SpineTelemetryPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * L;
    const ev = evalSpineAtArcLength(spine, lut, s);
    const th = Math.atan2(ev.tangent.y, ev.tangent.x);
    out.push({
      u: s / L,
      sMm: s,
      x: ev.pos.x,
      y: ev.pos.y,
      thetaRad: th,
      kappa: Number.isFinite(ev.curvature) ? ev.curvature : 0,
      dkappaDs: Number.NaN,
    });
  }
  return out;
}

function buildBiarcCubics(
  p0: Vec2,
  t0: Vec2,
  p1: Vec2,
  t1: Vec2,
  asym: number,
): CubicBezier[] {
  const v = subVec(p1, p0);
  const d = lenVec(v);
  if (d < 1e-4) {
    return [{ p0, p1: p0, p2: p1, p3: p1 }];
  }
  // Smooth parametric biarc approximation with join point G biased by asymmetry
  const uMid = clamp(0.5 + asym * 0.35, 0.2, 0.8);
  const chordDir = scaleVec(v, 1 / d);
  const n0 = perpLeft(chordDir);
  const cross0 = chordDir.x * t0.y - chordDir.y * t0.x;
  const cross1 = chordDir.x * t1.y - chordDir.y * t1.x;
  const sag = d * 0.22 * (cross0 - cross1);
  const mid = addVec(addVec(p0, scaleVec(v, uMid)), scaleVec(n0, sag));

  const dirMid = normVec(addVec(scaleVec(t0, 1 - uMid), scaleVec(t1, uMid)));
  const lenA = distVec(p0, mid);
  const lenB = distVec(mid, p1);
  const hA = lenA * 0.36;
  const hB = lenB * 0.36;
  return [
    {
      p0,
      p1: addVec(p0, scaleVec(t0, hA)),
      p2: subVec(mid, scaleVec(dirMid, hA)),
      p3: mid,
    },
    {
      p0: mid,
      p1: addVec(mid, scaleVec(dirMid, hB)),
      p2: subVec(p1, scaleVec(t1, hB)),
      p3: p1,
    },
  ];
}

function hobbyCubicSegment(
  p0: Vec2,
  p1: Vec2,
  dir0: number,
  dir1: number,
  tension: number,
  scaleA = 1,
  scaleB = 1,
): CubicBezier {
  const chord = subVec(p1, p0);
  const d = Math.max(1e-6, lenVec(chord));
  const a = Math.atan2(chord.y, chord.x);
  const th = wrapAngle(dir0 - a);
  const ph = wrapAngle(a - dir1);
  const alpha = (hobbyVelocity(th, ph) / Math.max(0.4, tension)) * d * scaleA;
  const beta = (hobbyVelocity(ph, th) / Math.max(0.4, tension)) * d * scaleB;
  return {
    p0,
    p1: { x: p0.x + Math.cos(dir0) * alpha, y: p0.y + Math.sin(dir0) * alpha },
    p2: { x: p1.x - Math.cos(dir1) * beta, y: p1.y - Math.sin(dir1) * beta },
    p3: p1,
  };
}

export function generateTwoEndBridgeSpine(
  raw: Partial<TwoEndBridgeParams> = {},
): PureSpineResult {
  const p: TwoEndBridgeParams = { ...DEFAULT_TWO_END_BRIDGE_PARAMS, ...raw };
  const p0: Vec2 = { x: 0, y: 0 };
  const p1: Vec2 = { x: clamp(p.spanMm, 4, 300), y: clamp(p.heightOffsetMm, -150, 150) };
  const dir0 = p.startAngleDeg * DEG;
  const dir1 = p.endAngleDeg * DEG;
  const t0: Vec2 = { x: Math.cos(dir0), y: Math.sin(dir0) };
  const t1: Vec2 = { x: Math.cos(dir1), y: Math.sin(dir1) };
  const tension = clamp(p.tension, 0.35, 2.5);
  const asym = clamp(p.asymmetry, -0.65, 0.65);

  let spine: CubicBezier[];
  if (p.solver === 'biarc') {
    spine = buildBiarcCubics(p0, t0, p1, t1, asym);
  } else if (p.solver === 'hobby-g2') {
    const chord = subVec(p1, p0);
    const n = perpLeft(normVec(chord));
    if (Math.abs(p.bulgeMm) > 0.25) {
      const midU = clamp(0.5 + asym * 0.35, 0.18, 0.82);
      const mid = addVec(addVec(p0, scaleVec(chord, midU)), scaleVec(n, p.bulgeMm));
      const midDir = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      spine = [
        hobbyCubicSegment(p0, mid, dir0, midDir, tension),
        hobbyCubicSegment(mid, p1, midDir, dir1, tension),
      ];
    } else {
      spine = [
        hobbyCubicSegment(
          p0,
          p1,
          dir0,
          dir1,
          tension,
          clamp(1 - asym * 0.45, 0.35, 1.75),
          clamp(1 + asym * 0.45, 0.35, 1.75),
        ),
      ];
    }
  } else {
    // MVC G2 via connectSocketsFair, modulated smoothly by tension & asymmetry
    const s0 = createSocket(p0, t0, 'free', 'G2', 0);
    const s1 = createSocket(p1, t1, 'free', 'G2', 0);
    const seg = connectSocketsFair(s0, s1, 'G1', p.bulgeMm * 0.4);
    const h0 = subVec(seg.p1, seg.p0);
    const h1 = subVec(seg.p2, seg.p3);
    const sA = clamp(1 - asym * 0.55, 0.3, 1.8) / Math.pow(tension, 0.6);
    const sB = clamp(1 + asym * 0.55, 0.3, 1.8) / Math.pow(tension, 0.6);
    spine = [
      {
        p0,
        p1: addVec(p0, scaleVec(h0, sA)),
        p2: addVec(p1, scaleVec(h1, sB)),
        p3: p1,
      },
    ];
  }

  const telemetry = telemetryFromCubicSpine(spine);
  const chord = subVec(p1, p0);
  const chordLen = Math.max(1e-4, lenVec(chord));
  const cDir = scaleVec(chord, 1 / chordLen);
  const nChord = perpLeft(cDir);
  const ray = Math.min(20, Math.max(10, chordLen * 0.25));
  const midU = clamp(0.5 + asym * 0.35, 0.18, 0.82);
  const chordMid = addVec(p0, scaleVec(chord, 0.5));
  const isBiarc = p.solver === 'biarc';
  const midPos = addVec(
    addVec(p0, scaleVec(chord, midU)),
    scaleVec(nChord, isBiarc ? 0 : p.bulgeMm),
  );

  const guides: SpineConstructionGuide[] = [
    { kind: 'polyline', points: [p0, p1], dashed: true, role: 'chord' },
    { kind: 'point', pos: p0, role: 'start' },
    {
      kind: 'ray',
      from: p0,
      to: addVec(p0, scaleVec(t0, ray)),
      role: 'start',
      draggableId: 'bridge-start-angle',
      handle: {
        id: 'bridge-start-angle',
        kind: 'angle',
        shortLabel: 'Angolo A',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: p.startAngleDeg,
        paramKeys: ['startAngleDeg'],
        valueText: `Capo A ${Math.round(p.startAngleDeg)}°`,
        hint: `Ruota l’angolo al capo A (${Math.round(p.startAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'ray',
      from: p1,
      to: addVec(p1, scaleVec(t1, ray)),
      role: 'end',
      draggableId: 'bridge-end-angle',
      handle: {
        id: 'bridge-end-angle',
        kind: 'angle',
        shortLabel: 'Angolo B',
        color: '#4338CA',
        baseAngleRad: 0,
        initialValue: p.endAngleDeg,
        paramKeys: ['endAngleDeg'],
        valueText: `Capo B ${Math.round(p.endAngleDeg)}°`,
        hint: `Ruota l’angolo al capo B (${Math.round(p.endAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
    {
      kind: 'point',
      pos: p1,
      role: 'end',
      draggableId: 'end',
      handle: {
        id: 'end',
        kind: 'position',
        shortLabel: 'Arrivo',
        color: '#1D4ED8',
        paramKeys: ['spanMm', 'heightOffsetMm'],
        valueText: `Capo B (${Math.round(p.spanMm)}, ${Math.round(p.heightOffsetMm)}) mm`,
        hint: `Trascina il capo B (${Math.round(p.spanMm)}, ${Math.round(p.heightOffsetMm)} mm)`,
      },
    },
    {
      kind: 'point',
      pos: midPos,
      draggableId: 'bridge-mid',
      handle: {
        id: 'bridge-mid',
        kind: 'scalar',
        shortLabel: 'Pancia',
        color: '#7C3AED',
        railOrigin: chordMid,
        railAxis: isBiarc ? cDir : nChord,
        railHalfSpanMm: isBiarc ? clamp(chordLen * 0.25, 14, 34) : 26,
        initialValue: isBiarc ? p.asymmetry : p.bulgeMm,
        resetValue: 0,
        paramKeys: isBiarc ? ['asymmetry'] : ['asymmetry', 'bulgeMm'],
        valueText: isBiarc
          ? `Asimm. ${fmtSigned(p.asymmetry, 2)}`
          : `Asimm. ${fmtSigned(p.asymmetry, 2)} · Pancia ${fmtSigned(p.bulgeMm, 0)} mm`,
        hint: isBiarc
          ? `Scorri lungo la corda per l’asimmetria (${fmtSigned(p.asymmetry, 2)} · doppio clic azzera)`
          : `Trascina per modellare asimmetria e pancia centrale (${fmtSigned(p.bulgeMm, 0)} mm · doppio clic azzera)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry('two-end-bridge', telemetry, guides, { params: p }, { precomputedSpine: spine });
}

// ---------------------------------------------------------------------------
// Paradigm 7: Perceptual Shape Traits (Zero Handle Thinking!)
// ---------------------------------------------------------------------------

export interface ShapeTraitsParams {
  spanMm: number;
  archHeightMm: number;
  /** Where the highest arch peak sits along span (0.15..0.85). */
  apexU: number;
  /** 0.2 = pointed tent, 0.6 = classic organic arch, 1.4 = broad full shoulder. */
  fullness: number;
  /** 0 = single arch; +/-1 = full S-curve wave with clean inflection. */
  sWave: number;
  /** Curl added to the finishing tip in degrees (-180..180). */
  tipCurlDeg: number;
}

export const DEFAULT_SHAPE_TRAITS_PARAMS: ShapeTraitsParams = {
  spanMm: 78,
  archHeightMm: 26,
  apexU: 0.44,
  fullness: 0.85,
  sWave: 0.35,
  tipCurlDeg: 35,
};

export function generateShapeTraitsSpine(
  raw: Partial<ShapeTraitsParams> = {},
): PureSpineResult {
  const p: ShapeTraitsParams = { ...DEFAULT_SHAPE_TRAITS_PARAMS, ...raw };
  const span = clamp(p.spanMm, 8, 300);
  const arch = clamp(p.archHeightMm, -120, 120);
  const apexU = clamp(p.apexU, 0.18, 0.82);
  const full = clamp(p.fullness, 0.2, 1.8);
  const sWave = clamp(p.sWave, -1.2, 1.2);
  const tipCurl = clamp(p.tipCurlDeg, -220, 220) * DEG;

  // Build pure high-level anchor skeleton from perceptual traits
  const p0: Vec2 = { x: 0, y: 0 };
  const pPeak: Vec2 = { x: span * apexU, y: arch };
  const sTroughU = clamp(apexU + (1 - apexU) * 0.56, apexU + 0.14, 0.9);
  const pEnd: Vec2 = { x: span, y: 0 };

  const anchors: Vec2[] =
    Math.abs(sWave) > 0.08
      ? [p0, pPeak, { x: span * sTroughU, y: -arch * 0.62 * sWave }, pEnd]
      : [p0, pPeak, pEnd];

  const tension = clamp(1.75 - full * 0.55, 0.78, 1.9);
  let spine = fitHobbySpline(anchors, tension, 1);

  // Optionally blend pure tip curl by rotating local curvature smoothly in the last 35%
  let telemetry = telemetryFromCubicSpine(spine);
  if (Math.abs(tipCurl) > 0.02) {
    const L = telemetry[telemetry.length - 1]?.sMm || 1;
    const baseK = telemetry.map((pt) => pt.kappa);
    const th0 = telemetry[0].thetaRad;
    const curlStartU = 0.62;
    // Smooth bump integrating to tipCurl over [curlStartU, 1]
    const curlLen = Math.max(1e-3, (1 - curlStartU) * L);
    telemetry = integrateForwardOde(L, { x: 0, y: 0 }, th0, (_s, u) => {
      const idx = clamp(Math.round(u * (baseK.length - 1)), 0, baseK.length - 1);
      let extra = 0;
      if (u > curlStartU) {
        const w = (u - curlStartU) / (1 - curlStartU);
        // integral_0^1 2*w dw = 1 -> linear curvature ramp ending at tip
        extra = (tipCurl * (2 * w)) / curlLen;
      }
      return clamp(baseK[idx] + extra, -0.45, 0.45);
    });
    spine = [];
  }

  const shoulderSpan = 6 + full * 10;
  const archRef = Math.abs(arch) >= 8 ? arch : arch >= 0 ? 22 : -22;
  const swaveOrigin: Vec2 = { x: span * sTroughU, y: 0 };
  const swavePos: Vec2 = { x: span * sTroughU, y: -archRef * 0.62 * sWave };
  const swaveAxis: Vec2 = { x: 0, y: archRef >= 0 ? -1 : 1 };
  const fEnd = sampleTelemetryFrame(telemetry, 1);

  const guides: SpineConstructionGuide[] = [
    { kind: 'polyline', points: [p0, pEnd], dashed: true, role: 'chord' },
    {
      kind: 'polyline',
      points: [
        { x: pPeak.x - shoulderSpan, y: pPeak.y },
        { x: pPeak.x + shoulderSpan, y: pPeak.y },
      ],
      dashed: true,
      role: 'axis',
    },
    { kind: 'point', pos: p0, role: 'start' },
    {
      kind: 'ray',
      from: fEnd.pos,
      to: addVec(fEnd.pos, scaleVec(fEnd.tangent, 14)),
      role: 'force',
      draggableId: 'traits-tip-curl',
      handle: {
        id: 'traits-tip-curl',
        kind: 'angle',
        shortLabel: 'Ricciolo',
        color: '#B45309',
        railOrigin: fEnd.pos,
        railAxis: fEnd.normal,
        railHalfSpanMm: 22,
        baseAngleRad: fEnd.thetaRad,
        initialValue: p.tipCurlDeg,
        resetValue: 0,
        paramKeys: ['tipCurlDeg'],
        valueText: `Ricciolo ${fmtSigned(p.tipCurlDeg, 0)}°`,
        hint: `Trascina lateralmente la punta per avvolgere il ricciolo (${fmtSigned(p.tipCurlDeg, 0)}° · doppio clic azzera)`,
      },
    },
    {
      kind: 'point',
      pos: pEnd,
      role: 'end',
      draggableId: 'traits-span',
      handle: {
        id: 'traits-span',
        kind: 'position',
        shortLabel: 'Apertura',
        color: '#1D4ED8',
        railOrigin: p0,
        railAxis: { x: 1, y: 0 },
        initialValue: p.spanMm,
        paramKeys: ['spanMm'],
        valueText: `Apertura ${Math.round(p.spanMm)} mm`,
        hint: `Trascina lungo la base per variare l’apertura (${Math.round(p.spanMm)} mm)`,
      },
    },
    {
      kind: 'point',
      pos: pPeak,
      role: 'apex',
      draggableId: 'traits-apex',
      handle: {
        id: 'traits-apex',
        kind: 'position',
        shortLabel: 'Picco',
        color: '#7C3AED',
        paramKeys: ['apexU', 'archHeightMm'],
        valueText: `Picco ${Math.round(apexU * 100)}% · Freccia ${fmtSigned(p.archHeightMm, 0)} mm`,
        hint: `Trascina il picco per posizione (${Math.round(apexU * 100)}%) e freccia (${fmtSigned(p.archHeightMm, 0)} mm)`,
      },
    },
    {
      kind: 'point',
      pos: { x: pPeak.x - shoulderSpan, y: pPeak.y },
      draggableId: 'traits-fullness',
      handle: {
        id: 'traits-fullness',
        kind: 'scalar',
        shortLabel: 'Pienezza',
        color: '#047857',
        railOrigin: { x: pPeak.x - 6, y: pPeak.y },
        railAxis: { x: -1, y: 0 },
        railHalfSpanMm: 18,
        initialValue: p.fullness,
        resetValue: 0.85,
        paramKeys: ['fullness'],
        valueText: `Pienezza ${p.fullness.toFixed(2)}`,
        hint: `Trascina orizzontalmente per allargare o affusolare la spalla (${p.fullness.toFixed(2)})`,
      },
    },
    {
      kind: 'point',
      pos: swavePos,
      draggableId: 'traits-swave',
      handle: {
        id: 'traits-swave',
        kind: 'scalar',
        shortLabel: 'Onda S',
        color: '#0E7490',
        railOrigin: swaveOrigin,
        railAxis: swaveAxis,
        railHalfSpanMm: Math.max(14, Math.abs(archRef * 0.62 * 1.1)),
        initialValue: p.sWave,
        resetValue: 0,
        paramKeys: ['sWave'],
        valueText: `Onda S ${fmtSigned(p.sWave, 2)}`,
        hint: `Trascina verticalmente per modellare l’onda a S (${fmtSigned(p.sWave, 2)} · doppio clic azzera)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry(
    'shape-traits',
    telemetry,
    guides,
    { params: p },
    spine.length > 0 ? { precomputedSpine: spine } : undefined,
  );
}

// ---------------------------------------------------------------------------
// Paradigm 8: Spatial Corridor Glide (Space-Bounded Pure Spine)
// ---------------------------------------------------------------------------

export interface CorridorGlideParams {
  lengthMm: number;
  corridorWidthMm: number;
  /** Total bend of the invisible corridor centerline in degrees. */
  corridorBendDeg: number;
  /** Launch angle relative to corridor axis at start. */
  launchAngleDeg: number;
  /** Natural tendency to turn inside the corridor (deg/cm). */
  naturalTurnDegPerCm: number;
  /** How firmly the walls push the spine back inside (0.4 = soft glide, 4 = crisp rebound). */
  wallStiffness: number;
}

export const DEFAULT_CORRIDOR_GLIDE_PARAMS: CorridorGlideParams = {
  lengthMm: 110,
  corridorWidthMm: 22,
  corridorBendDeg: 28,
  launchAngleDeg: 38,
  naturalTurnDegPerCm: 4,
  wallStiffness: 1.8,
};

export function generateCorridorGlideSpine(
  raw: Partial<CorridorGlideParams> = {},
): PureSpineResult {
  const p: CorridorGlideParams = { ...DEFAULT_CORRIDOR_GLIDE_PARAMS, ...raw };
  const L = clamp(p.lengthMm, 12, 400);
  const halfW = clamp(p.corridorWidthMm, 4, 120) * 0.5;
  const bendRad = clamp(p.corridorBendDeg, -180, 180) * DEG;
  const kAxis = bendRad / Math.max(10, L);
  const kNat = p.naturalTurnDegPerCm * DEG_PER_CM_TO_RAD_MM;
  const stiff = clamp(p.wallStiffness, 0.25, 5.0);

  // Solve in corridor-intrinsic coordinates (xi along corridor axis, eta lateral in [-halfW, halfW], phi = relative angle)
  // then map smoothly onto the bent corridor frame so the spine ALWAYS stays strictly inside!
  const step = 0.45;
  const steps = Math.max(30, Math.min(800, Math.ceil(L / step)));
  const h = L / steps;

  let xi = 0;
  let eta = 0;
  let phi = clamp(p.launchAngleDeg, -72, 72) * DEG;

  const axisPosAndAngle = (sAxis: number): { pos: Vec2; ang: number } => {
    if (Math.abs(kAxis) < 1e-5) {
      return { pos: { x: sAxis, y: 0 }, ang: 0 };
    }
    const r = 1 / kAxis;
    const a = kAxis * sAxis;
    return {
      pos: { x: r * Math.sin(a), y: r * (1 - Math.cos(a)) },
      ang: a,
    };
  };

  const turnRate = (cEta: number, cPhi: number): number => {
    const ratio = clamp(cEta / Math.max(1e-3, halfW), -0.98, 0.98);
    // Smooth barrier potential pushing steering back inward as |eta| -> halfW
    const wallPush = (-stiff * 0.14 * Math.sign(ratio) * Math.pow(Math.abs(ratio), 2.4)) / (1 - Math.abs(ratio) * 0.65);
    const centeringDamp = -0.025 * Math.sin(cPhi) * Math.abs(ratio);
    return clamp(kNat + wallPush + centeringDamp, -0.32, 0.32);
  };

  const telemetry: SpineTelemetryPoint[] = [];
  let maxEtaRatio = 0;

  for (let i = 0; i <= steps; i++) {
    const s = i * h;
    const ax = axisPosAndAngle(xi);
    const nx = -Math.sin(ax.ang);
    const ny = Math.cos(ax.ang);
    const worldX = ax.pos.x + nx * eta;
    const worldY = ax.pos.y + ny * eta;
    const worldTh = ax.ang + phi;
    const dPhiDs = turnRate(eta, phi);
    const worldKappa = kAxis * Math.cos(phi) + dPhiDs;

    maxEtaRatio = Math.max(maxEtaRatio, Math.abs(eta) / halfW);
    telemetry.push({
      u: s / L,
      sMm: s,
      x: worldX,
      y: worldY,
      thetaRad: worldTh,
      kappa: worldKappa,
      dkappaDs: Number.NaN,
    });
    if (i === steps) break;

    // RK4 in (xi, eta, phi) with soft wall clamp
    const k1Xi = Math.cos(phi);
    const k1Eta = Math.sin(phi);
    const k1Phi = dPhiDs;

    const eta2 = clamp(eta + 0.5 * h * k1Eta, -halfW * 0.97, halfW * 0.97);
    const phi2 = phi + 0.5 * h * k1Phi;
    const k2Xi = Math.cos(phi2);
    const k2Eta = Math.sin(phi2);
    const k2Phi = turnRate(eta2, phi2);

    const eta3 = clamp(eta + 0.5 * h * k2Eta, -halfW * 0.97, halfW * 0.97);
    const phi3 = phi + 0.5 * h * k2Phi;
    const k3Xi = Math.cos(phi3);
    const k3Eta = Math.sin(phi3);
    const k3Phi = turnRate(eta3, phi3);

    const eta4 = clamp(eta + h * k3Eta, -halfW * 0.97, halfW * 0.97);
    const phi4 = phi + h * k3Phi;
    const k4Xi = Math.cos(phi4);
    const k4Eta = Math.sin(phi4);
    const k4Phi = turnRate(eta4, phi4);

    xi += (h / 6) * (k1Xi + 2 * k2Xi + 2 * k3Xi + k4Xi);
    eta = clamp(eta + (h / 6) * (k1Eta + 2 * k2Eta + 2 * k3Eta + k4Eta), -halfW * 0.96, halfW * 0.96);
    phi = clamp(phi + (h / 6) * (k1Phi + 2 * k2Phi + 2 * k3Phi + k4Phi), -1.42, 1.42);
  }

  // Build corridor wall polylines as construction guides
  const maxXi = Math.max(10, xi + 4);
  const wallEnd = Math.max(maxXi, L);
  const wallN = 48;
  const leftWall: Vec2[] = [];
  const rightWall: Vec2[] = [];
  const axisLine: Vec2[] = [];
  for (let i = 0; i <= wallN; i++) {
    const sA = (i / wallN) * wallEnd;
    const ax = axisPosAndAngle(sA);
    const nx = -Math.sin(ax.ang);
    const ny = Math.cos(ax.ang);
    axisLine.push(ax.pos);
    leftWall.push({ x: ax.pos.x + nx * halfW, y: ax.pos.y + ny * halfW });
    rightWall.push({ x: ax.pos.x - nx * halfW, y: ax.pos.y - ny * halfW });
  }

  const launchRad = clamp(p.launchAngleDeg, -70, 70) * DEG;
  const axMid = axisPosAndAngle(L * 0.5);
  const nMid: Vec2 = { x: -Math.sin(axMid.ang), y: Math.cos(axMid.ang) };
  const widthPos = addVec(axMid.pos, scaleVec(nMid, halfW));
  const axEnd = axisPosAndAngle(L);
  const f25 = sampleTelemetryFrame(telemetry, 0.25);
  const ntOff = clamp(p.naturalTurnDegPerCm * 0.4, -18, 18);

  const guides: SpineConstructionGuide[] = [
    { kind: 'polyline', points: leftWall, dashed: true, role: 'wall' },
    { kind: 'polyline', points: rightWall, dashed: true, role: 'wall' },
    { kind: 'polyline', points: axisLine, dashed: true, role: 'axis' },
    { kind: 'point', pos: { x: 0, y: 0 }, role: 'start' },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(launchRad) * 18, y: Math.sin(launchRad) * 18 },
      role: 'start',
      draggableId: 'corridor-launch-angle',
      handle: {
        id: 'corridor-launch-angle',
        kind: 'angle',
        shortLabel: 'Lancio',
        color: '#1D4ED8',
        baseAngleRad: 0,
        coneHalfAngleDeg: 70,
        initialValue: p.launchAngleDeg,
        resetValue: 0,
        paramKeys: ['launchAngleDeg'],
        valueText: `Lancio ${fmtSigned(p.launchAngleDeg, 0)}°`,
        hint: `Ruota l’angolo di lancio nel corridoio (${fmtSigned(p.launchAngleDeg, 0)}° · limite ±70° · Shift 5°)`,
      },
    },
    {
      kind: 'point',
      pos: widthPos,
      draggableId: 'corridor-width',
      handle: {
        id: 'corridor-width',
        kind: 'scalar',
        shortLabel: 'Larghezza',
        color: '#0E7490',
        railOrigin: axMid.pos,
        railAxis: nMid,
        railHalfSpanMm: 45,
        initialValue: p.corridorWidthMm,
        resetValue: 22,
        paramKeys: ['corridorWidthMm'],
        valueText: `Larghezza ${Math.round(p.corridorWidthMm)} mm`,
        hint: `Trascina la parete per allargare o stringere il corridoio (${Math.round(p.corridorWidthMm)} mm)`,
      },
    },
    {
      kind: 'point',
      pos: axEnd.pos,
      role: 'end',
      draggableId: 'corridor-bend-length',
      handle: {
        id: 'corridor-bend-length',
        kind: 'position',
        shortLabel: 'Curva',
        color: '#4338CA',
        initialValue: p.lengthMm,
        paramKeys: ['corridorBendDeg', 'lengthMm'],
        valueText: `Curva ${fmtSigned(p.corridorBendDeg, 0)}° · L ${Math.round(p.lengthMm)} mm`,
        hint: `Trascina l’uscita per curvare (${fmtSigned(p.corridorBendDeg, 0)}°) e allungare il corridoio (${Math.round(p.lengthMm)} mm · Shift blocca L)`,
      },
    },
    {
      kind: 'point',
      pos: addVec(f25.pos, scaleVec(f25.normal, ntOff)),
      draggableId: 'corridor-natural-turn',
      handle: {
        id: 'corridor-natural-turn',
        kind: 'scalar',
        shortLabel: 'Sterzata',
        color: '#B45309',
        railOrigin: f25.pos,
        railAxis: f25.normal,
        railHalfSpanMm: 18,
        initialValue: p.naturalTurnDegPerCm,
        resetValue: 0,
        paramKeys: ['naturalTurnDegPerCm'],
        valueText: `Curv. nat. ${fmtSigned(p.naturalTurnDegPerCm, 1)} °/cm`,
        hint: `Trascina lateralmente per la tendenza naturale di sterzata (${fmtSigned(p.naturalTurnDegPerCm, 1)} °/cm · doppio clic azzera)`,
      },
    },
  ];

  return finalizePureSpineFromTelemetry('corridor-glide', telemetry, guides, {
    params: p,
    maxEtaRatio,
    corridorSpanMm: maxXi,
  });
}

// ---------------------------------------------------------------------------
// CurveGeneratorRegistry Integration (Seamless Hook into hand & grammatica)
// ---------------------------------------------------------------------------

function toGeneratedResult(
  id: string,
  res: PureSpineResult,
  options?: CurveGenerateOptions,
): GeneratedCurveResult {
  return buildGeneratedCurveResult(
    id,
    res.spine,
    {
      paradigmId: res.paradigmId,
      maxAbsKappa: res.maxAbsKappa,
      totalTurningDeg: res.totalTurningDeg,
      inflectionCount: res.inflections.length,
      ...res.metadata,
    },
    options,
  );
}

const numParam = (raw: Record<string, unknown>, k: string, fallback: number): number =>
  typeof raw[k] === 'number' && Number.isFinite(raw[k] as number) ? (raw[k] as number) : fallback;

const strParam = <T extends string>(raw: Record<string, unknown>, k: string, fallback: T): T =>
  typeof raw[k] === 'string' && raw[k] ? (raw[k] as T) : fallback;

const startJetDescriptor: CurveGeneratorDescriptor = {
  id: 'start-jet',
  name: 'Partenza Differenziale (Start-Jet)',
  family: 'intrinsic',
  description:
    'Controlla la spina interamente dal punto di partenza: angolo, curvatura iniziale, tasso di curvatura, accelerazione, smorzamento, inclinazione e onda armonica.',
  paramSchema: [
    { key: 'lengthMm', label: 'Lunghezza', type: 'range', default: 75, min: 5, max: 240, step: 1, unit: 'mm' },
    { key: 'startAngleDeg', label: 'Direzione iniziale', type: 'range', default: 75, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'kappa0DegPerCm', label: 'Curvatura iniziale κ₀', type: 'range', default: 10, min: -120, max: 120, step: 1, unit: '°/cm' },
    { key: 'kappaRateDegPerCm2', label: 'Variazione curvatura κ′₀', type: 'range', default: 14, min: -80, max: 80, step: 0.5, unit: '°/cm²' },
    { key: 'kappaAccelDegPerCm3', label: 'Accelerazione κ″₀', type: 'range', default: -6, min: -60, max: 60, step: 0.5, unit: '°/cm³' },
    { key: 'expDecay', label: 'Smorzamento esponenziale λ', type: 'range', default: 0, min: -3, max: 5, step: 0.1 },
    { key: 'leanAngleDeg', label: 'Direzione inclinazione', type: 'range', default: 90, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'leanPull', label: 'Forza inclinazione', type: 'range', default: 0, min: 0, max: 3, step: 0.05 },
    { key: 'swayAmpDegPerCm', label: 'Ampiezza onda armonica', type: 'range', default: 0, min: -90, max: 90, step: 1, unit: '°/cm' },
    { key: 'swayCycles', label: 'Cicli onda', type: 'range', default: 1.5, min: 0, max: 5, step: 0.1 },
    { key: 'swayGrowth', label: 'Crescita onda verso punta', type: 'range', default: 0, min: -2.5, max: 2.5, step: 0.1 },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'start-jet',
      generateStartJetSpine({
        lengthMm: numParam(params, 'lengthMm', 75),
        startAngleDeg: numParam(params, 'startAngleDeg', 75),
        kappa0DegPerCm: numParam(params, 'kappa0DegPerCm', 10),
        kappaRateDegPerCm2: numParam(params, 'kappaRateDegPerCm2', 14),
        kappaAccelDegPerCm3: numParam(params, 'kappaAccelDegPerCm3', -6),
        expDecay: numParam(params, 'expDecay', 0),
        leanAngleDeg: numParam(params, 'leanAngleDeg', 90),
        leanPull: numParam(params, 'leanPull', 0),
        swayAmpDegPerCm: numParam(params, 'swayAmpDegPerCm', 0),
        swayCycles: numParam(params, 'swayCycles', 1.5),
        swayGrowth: numParam(params, 'swayGrowth', 0),
      }),
      options,
    ),
};

const aestheticLawDescriptor: CurveGeneratorDescriptor = {
  id: 'aesthetic-law',
  name: 'Legge Estetica Intrinseca (LAC / GLAC)',
  family: 'intrinsic',
  description:
    'Un solo parametro percettivo α spazza Clotoide (-1), Spirale di Nielsen (0), Spirale Logaritmica (1) e Evolvente (2), con S-curve GLAC e Catenaria.',
  paramSchema: [
    {
      key: 'law',
      label: 'Legge',
      type: 'select',
      default: 'log-aesthetic',
      options: [
        { value: 'log-aesthetic', label: 'Log-Estetica (LAC)' },
        { value: 'glac-s', label: 'GLAC a flesso (S-curve)' },
        { value: 'intrinsic-catenary', label: 'Catenaria intrinseca' },
      ],
    },
    { key: 'lengthMm', label: 'Lunghezza', type: 'range', default: 78, min: 5, max: 240, step: 1, unit: 'mm' },
    { key: 'startAngleDeg', label: 'Angolo iniziale', type: 'range', default: 65, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'alpha', label: 'Esponente α', type: 'range', default: 0.5, min: -2, max: 2.5, step: 0.05 },
    { key: 'kappaStartDegPerCm', label: 'Curvatura iniziale', type: 'range', default: 6, min: -100, max: 100, step: 1, unit: '°/cm' },
    { key: 'kappaEndDegPerCm', label: 'Curvatura finale', type: 'range', default: 48, min: -100, max: 100, step: 1, unit: '°/cm' },
    { key: 'inflectionU', label: 'Posizione flesso', type: 'range', default: 0.52, min: 0.15, max: 0.85, step: 0.01 },
    { key: 'catenaryParamMm', label: 'Parametro catenaria a', type: 'range', default: 18, min: 4, max: 90, step: 1, unit: 'mm' },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'aesthetic-law',
      generateAestheticLawSpine({
        law: strParam(params, 'law', 'log-aesthetic'),
        lengthMm: numParam(params, 'lengthMm', 78),
        startAngleDeg: numParam(params, 'startAngleDeg', 65),
        alpha: numParam(params, 'alpha', 0.5),
        kappaStartDegPerCm: numParam(params, 'kappaStartDegPerCm', 6),
        kappaEndDegPerCm: numParam(params, 'kappaEndDegPerCm', 48),
        inflectionU: numParam(params, 'inflectionU', 0.52),
        catenaryParamMm: numParam(params, 'catenaryParamMm', 18),
      }),
      options,
    ),
};

const heavyElasticaDescriptor: CurveGeneratorDescriptor = {
  id: 'heavy-elastica',
  name: 'Elastica Pesante (Equilibrio Fisico)',
  family: 'intrinsic',
  description:
    'Stelo flessibile rastremato (rigidezza proporzionale a r⁴) che si piega in equilibrio sotto peso del fiore, peso proprio e vento.',
  paramSchema: [
    { key: 'lengthMm', label: 'Lunghezza stelo', type: 'range', default: 82, min: 15, max: 220, step: 1, unit: 'mm' },
    { key: 'rootAngleDeg', label: 'Angolo radice', type: 'range', default: 84, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'stiffness', label: 'Rigidezza EI', type: 'range', default: 1.4, min: 0.25, max: 6, step: 0.05 },
    { key: 'taperRatio', label: 'Rastremazione punta', type: 'range', default: 0.42, min: 0.25, max: 1.0, step: 0.02 },
    { key: 'tipLoad', label: 'Peso fiore in cima', type: 'range', default: 1.3, min: 0, max: 6, step: 0.05 },
    { key: 'selfWeight', label: 'Peso proprio', type: 'range', default: 0.55, min: 0, max: 5, step: 0.05 },
    { key: 'windForce', label: 'Forza vento', type: 'range', default: 0.25, min: 0, max: 4, step: 0.05 },
    { key: 'windAngleDeg', label: 'Direzione vento', type: 'range', default: 0, min: -180, max: 180, step: 1, unit: '°' },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'heavy-elastica',
      generateHeavyElasticaSpine({
        lengthMm: numParam(params, 'lengthMm', 82),
        rootAngleDeg: numParam(params, 'rootAngleDeg', 84),
        stiffness: numParam(params, 'stiffness', 1.4),
        taperRatio: numParam(params, 'taperRatio', 0.42),
        tipLoad: numParam(params, 'tipLoad', 1.3),
        selfWeight: numParam(params, 'selfWeight', 0.55),
        windForce: numParam(params, 'windForce', 0.25),
        windAngleDeg: numParam(params, 'windAngleDeg', 0),
      }),
      options,
    ),
};

const homingSteeringDescriptor: CurveGeneratorDescriptor = {
  id: 'homing-steering',
  name: 'Sterzata verso Bersaglio / Orbita',
  family: 'field',
  description:
    'Parte libero dal punto iniziale ma sterza fluidamente verso (o in orbita attorno a) un bersaglio nello spazio.',
  paramSchema: [
    { key: 'maxLengthMm', label: 'Lunghezza max', type: 'range', default: 115, min: 15, max: 320, step: 1, unit: 'mm' },
    { key: 'startAngleDeg', label: 'Angolo lancio', type: 'range', default: 110, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'kappa0DegPerCm', label: 'Curvatura lancio', type: 'range', default: 4, min: -80, max: 80, step: 1, unit: '°/cm' },
    { key: 'targetX', label: 'Bersaglio X', type: 'range', default: 48, min: -100, max: 140, step: 1, unit: 'mm' },
    { key: 'targetY', label: 'Bersaglio Y', type: 'range', default: 36, min: -100, max: 140, step: 1, unit: 'mm' },
    { key: 'turnAgility', label: 'Agilità sterzata', type: 'range', default: 1.5, min: 0.1, max: 5, step: 0.05 },
    { key: 'damping', label: 'Smorzamento', type: 'range', default: 1.2, min: 0.15, max: 5, step: 0.05 },
    { key: 'orbitBias', label: 'Tendenza orbita', type: 'range', default: 0.35, min: -1.1, max: 1.1, step: 0.05 },
    { key: 'stopRadiusMm', label: 'Raggio arresto', type: 'range', default: 2.5, min: 0.5, max: 18, step: 0.5, unit: 'mm' },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'homing-steering',
      generateHomingSteeringSpine({
        maxLengthMm: numParam(params, 'maxLengthMm', 115),
        startAngleDeg: numParam(params, 'startAngleDeg', 110),
        kappa0DegPerCm: numParam(params, 'kappa0DegPerCm', 4),
        targetX: numParam(params, 'targetX', 48),
        targetY: numParam(params, 'targetY', 36),
        turnAgility: numParam(params, 'turnAgility', 1.5),
        damping: numParam(params, 'damping', 1.2),
        orbitBias: numParam(params, 'orbitBias', 0.35),
        stopRadiusMm: numParam(params, 'stopRadiusMm', 2.5),
      }),
      options,
    ),
};

const twoEndBridgeDescriptor: CurveGeneratorDescriptor = {
  id: 'two-end-bridge',
  name: 'Ponte tra Due Estremi (MVC / Hobby / Biarco)',
  family: 'spline',
  description:
    'Controlla una spina pura tramite partenza, arrivo, angoli ai capi, tensione e asimmetria senza manipolare maniglie Bézier.',
  paramSchema: [
    {
      key: 'solver',
      label: 'Risolutore',
      type: 'select',
      default: 'mvc-g2',
      options: [
        { value: 'mvc-g2', label: 'Minima variazione (MVC)' },
        { value: 'hobby-g2', label: 'Hobby G2' },
        { value: 'biarc', label: 'Biarco morbido' },
      ],
    },
    { key: 'spanMm', label: 'Distanza X', type: 'range', default: 72, min: 10, max: 200, step: 1, unit: 'mm' },
    { key: 'heightOffsetMm', label: 'Dislivello Y', type: 'range', default: 14, min: -100, max: 100, step: 1, unit: 'mm' },
    { key: 'startAngleDeg', label: 'Angolo capo A', type: 'range', default: 55, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'endAngleDeg', label: 'Angolo capo B', type: 'range', default: -35, min: -180, max: 180, step: 1, unit: '°' },
    { key: 'tension', label: 'Tensione', type: 'range', default: 1.0, min: 0.4, max: 2.4, step: 0.05 },
    { key: 'asymmetry', label: 'Asimmetria', type: 'range', default: 0, min: -0.6, max: 0.6, step: 0.02 },
    { key: 'bulgeMm', label: 'Pancia centrale', type: 'range', default: 0, min: -50, max: 50, step: 1, unit: 'mm' },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'two-end-bridge',
      generateTwoEndBridgeSpine({
        solver: strParam(params, 'solver', 'mvc-g2'),
        spanMm: numParam(params, 'spanMm', 72),
        heightOffsetMm: numParam(params, 'heightOffsetMm', 14),
        startAngleDeg: numParam(params, 'startAngleDeg', 55),
        endAngleDeg: numParam(params, 'endAngleDeg', -35),
        tension: numParam(params, 'tension', 1.0),
        asymmetry: numParam(params, 'asymmetry', 0),
        bulgeMm: numParam(params, 'bulgeMm', 0),
      }),
      options,
    ),
};

const shapeTraitsDescriptor: CurveGeneratorDescriptor = {
  id: 'shape-traits',
  name: 'Tratti Geometrici Percettivi',
  family: 'spline',
  description:
    'Descrive la spina per tratti visivi (apertura, freccia, posizione del picco, pienezza, onda S, ricciolo in punta) senza maniglie.',
  paramSchema: [
    { key: 'spanMm', label: 'Apertura', type: 'range', default: 78, min: 15, max: 220, step: 1, unit: 'mm' },
    { key: 'archHeightMm', label: 'Freccia arco', type: 'range', default: 26, min: -80, max: 80, step: 1, unit: 'mm' },
    { key: 'apexU', label: 'Posizione picco', type: 'range', default: 0.44, min: 0.18, max: 0.82, step: 0.01 },
    { key: 'fullness', label: 'Pienezza', type: 'range', default: 0.85, min: 0.25, max: 1.75, step: 0.05 },
    { key: 'sWave', label: 'Onda S', type: 'range', default: 0.35, min: -1.1, max: 1.1, step: 0.05 },
    { key: 'tipCurlDeg', label: 'Ricciolo punta', type: 'range', default: 35, min: -200, max: 200, step: 5, unit: '°' },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'shape-traits',
      generateShapeTraitsSpine({
        spanMm: numParam(params, 'spanMm', 78),
        archHeightMm: numParam(params, 'archHeightMm', 26),
        apexU: numParam(params, 'apexU', 0.44),
        fullness: numParam(params, 'fullness', 0.85),
        sWave: numParam(params, 'sWave', 0.35),
        tipCurlDeg: numParam(params, 'tipCurlDeg', 35),
      }),
      options,
    ),
};

const corridorGlideDescriptor: CurveGeneratorDescriptor = {
  id: 'corridor-glide',
  name: 'Corridoio Spaziale (Corridor Glide)',
  family: 'field',
  description:
    'La spina scorre dentro una fascia nello spazio con pareti elastiche: curva in libertà ma non esce mai dal corridoio.',
  paramSchema: [
    { key: 'lengthMm', label: 'Lunghezza', type: 'range', default: 110, min: 20, max: 320, step: 1, unit: 'mm' },
    { key: 'corridorWidthMm', label: 'Larghezza corridoio', type: 'range', default: 22, min: 6, max: 90, step: 1, unit: 'mm' },
    { key: 'corridorBendDeg', label: 'Curvatura corridoio', type: 'range', default: 28, min: -160, max: 160, step: 1, unit: '°' },
    { key: 'launchAngleDeg', label: 'Angolo lancio', type: 'range', default: 38, min: -70, max: 70, step: 1, unit: '°' },
    { key: 'naturalTurnDegPerCm', label: 'Curvatura naturale', type: 'range', default: 4, min: -40, max: 40, step: 0.5, unit: '°/cm' },
    { key: 'wallStiffness', label: 'Forza pareti', type: 'range', default: 1.8, min: 0.3, max: 4.5, step: 0.1 },
  ],
  generate: (params, options) =>
    toGeneratedResult(
      'corridor-glide',
      generateCorridorGlideSpine({
        lengthMm: numParam(params, 'lengthMm', 110),
        corridorWidthMm: numParam(params, 'corridorWidthMm', 22),
        corridorBendDeg: numParam(params, 'corridorBendDeg', 28),
        launchAngleDeg: numParam(params, 'launchAngleDeg', 38),
        naturalTurnDegPerCm: numParam(params, 'naturalTurnDegPerCm', 4),
        wallStiffness: numParam(params, 'wallStiffness', 1.8),
      }),
      options,
    ),
};

export function registerPureSpineGenerators(): void {
  registerCurveGenerator(startJetDescriptor);
  registerCurveGenerator(aestheticLawDescriptor);
  registerCurveGenerator(heavyElasticaDescriptor);
  registerCurveGenerator(homingSteeringDescriptor);
  registerCurveGenerator(twoEndBridgeDescriptor);
  registerCurveGenerator(shapeTraitsDescriptor);
  registerCurveGenerator(corridorGlideDescriptor);
}

registerPureSpineGenerators();
