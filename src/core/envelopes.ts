/**
 * 1D Parametric Parameter Envelope Engine with Cross-Stroke Arc-Length Continuity
 * (None / C0 / C1 / C2).
 *
 * All multi-stroke continuity constraints are formulated in physical arc-length
 * coordinates `s` (millimeters) so unequal stroke lengths `[L_0, L_1, ...]` join
 * without parameter-rescaling kinks in value, slope (`dv/ds`), or curvature (`d²v/ds²`).
 */

export type EnvelopeChannelId =
  | 'width'
  | 'pressure'
  | 'tilt'
  | 'azimuth'
  | 'speed'
  | 'wetness';

export type EnvelopeContinuity = 'none' | 'C0' | 'C1' | 'C2';

export type KnotContinuity = 'step' | 'C0' | 'C1' | 'C2';

export type SpanInterpMode = 'auto' | 'linear' | 'smooth' | 'step';

export type EnvelopeGeneratorKind =
  | 'manual'
  | 'plamondon'
  | 'swell'
  | 'taper'
  | 'wave'
  | 'ramp'
  | 'curvature';

export interface EnvelopeKnot {
  u: number;
  v: number;
  /** Optional explicit tangent `dv/du` used when `handleMode === 'manual'`. */
  slope?: number;
  /** Optional independent outgoing tangent `dv/du` for broken (`C0`) tangents. */
  outSlope?: number;
  handleMode?: 'auto' | 'manual' | 'corner';
  /** Per-knot continuity across this point (`'step' | 'C0' | 'C1' | 'C2'`, default `'C1'`). */
  continuity?: KnotContinuity;
  /** Outgoing span interpolation mode for `[s_i, s_{i+1})` (`'auto' | 'linear' | 'smooth' | 'step'`, default `'auto'`). */
  spanMode?: SpanInterpMode;
}

export interface EnvelopeProceduralParams {
  startVal?: number;
  endVal?: number;
  peakVal?: number;
  peakU?: number;
  cycles?: number;
  amplitude?: number;
  phase?: number;
}

export interface ParamEnvelope {
  channel: EnvelopeChannelId;
  mode: EnvelopeGeneratorKind;
  mix: number;
  knots: EnvelopeKnot[];
  procedural?: EnvelopeProceduralParams;
}

export interface ChannelBoundaryState {
  value: number;
  slopePerMm: number;
  curvaturePerMm2: number;
}

export interface StrokeEnvelopeSet {
  channels: Partial<Record<EnvelopeChannelId, ParamEnvelope>>;
  entryContinuity?: Partial<Record<EnvelopeChannelId, EnvelopeContinuity>>;
}

export interface EnvelopeChannelMeta {
  id: EnvelopeChannelId;
  label: string;
  shortLabel: string;
  unit: string;
  min: number;
  max: number;
  defaultVal: number;
  color: string;
  description: string;
}

export const ENVELOPE_CHANNEL_META: Record<
  EnvelopeChannelId,
  EnvelopeChannelMeta
> = {
  width: {
    id: 'width',
    label: 'Width Scale',
    shortLabel: 'Width',
    unit: '×',
    min: 0.25,
    max: 2.4,
    defaultVal: 1.0,
    color: '#1D4ED8',
    description: 'Multiplicative stroke width scale factor along arc length',
  },
  pressure: {
    id: 'pressure',
    label: 'Pressure',
    shortLabel: 'Press',
    unit: '',
    min: 0,
    max: 1,
    defaultVal: 0.62,
    color: '#0F766E',
    description:
      'Normalized tip load from feather touch (0) to full compression (1)',
  },
  tilt: {
    id: 'tilt',
    label: 'Tilt Elevation',
    shortLabel: 'Tilt',
    unit: '°',
    min: 12,
    max: 88,
    defaultVal: 64,
    color: '#B45309',
    description: 'Pen barrel elevation angle from the paper plane in degrees',
  },
  azimuth: {
    id: 'azimuth',
    label: 'Azimuth',
    shortLabel: 'Azim',
    unit: '°',
    min: -180,
    max: 180,
    defaultVal: 0,
    color: '#7C3AED',
    description: 'Nib and barrel rotation angle around the paper normal',
  },
  speed: {
    id: 'speed',
    label: 'Gesture Speed',
    shortLabel: 'Speed',
    unit: '×',
    min: 0.2,
    max: 2.0,
    defaultVal: 1.0,
    color: '#0369A1',
    description: 'Normalized gesture velocity multiplier along the stroke',
  },
  wetness: {
    id: 'wetness',
    label: 'Wetness',
    shortLabel: 'Wet',
    unit: '',
    min: 0,
    max: 1,
    defaultVal: 0.4,
    color: '#047857',
    description: 'Pigment saturation, ink flow, and fluid bleed intensity',
  },
};

export const ENVELOPE_CHANNEL_ORDER: readonly EnvelopeChannelId[] = [
  'width',
  'tilt',
  'pressure',
  'azimuth',
  'speed',
  'wetness',
];

/**
 * Single cubic polynomial piece in segment-local physical arc-length `s`:
 *   f(s) = a + b * dx + c * dx^2 + d * dx^3,  dx = s - sStartMm
 */
export interface ArcLengthCubicPiece {
  sStartMm: number;
  sEndMm: number;
  a: number;
  b: number;
  c: number;
  d: number;
  /** True when outgoing span `[sStartMm, sEndMm)` is a constant step hold jumping at `sEndMm`. */
  isStep?: boolean;
  /** Target value after the vertical jump at `sEndMm` (used when this is the final piece). */
  stepEndValue?: number;
}

export interface SolvedSegmentKnot {
  sMm: number;
  u: number;
  value: number;
  slopePerMm: number;
  continuity?: KnotContinuity;
  spanMode?: SpanInterpMode;
  handleMode?: 'auto' | 'manual' | 'corner';
}

export interface SolvedSegmentSpline {
  id: string;
  channel: EnvelopeChannelId;
  lengthMm: number;
  sStartMm: number;
  sEndMm: number;
  entryContinuity: EnvelopeContinuity;
  pieces: ArcLengthCubicPiece[];
  knots: SolvedSegmentKnot[];
  sourceEnvelope: ParamEnvelope;
}

export interface JunctionContinuityReport {
  index: number;
  sMm: number;
  requestedContinuity: EnvelopeContinuity;
  valueBefore: number;
  valueAfter: number;
  deltaValue: number;
  slopeBeforePerMm: number;
  slopeAfterPerMm: number;
  deltaSlopePerMm: number;
  curvatureBeforePerMm2: number;
  curvatureAfterPerMm2: number;
  deltaCurvaturePerMm2: number;
}

export interface SolvedEnvelopeChain {
  channel: EnvelopeChannelId;
  totalLengthMm: number;
  segments: SolvedSegmentSpline[];
  junctions: JunctionContinuityReport[];
}

export interface EnvelopeChainSegmentInput {
  id: string;
  lengthMm: number;
  envelope: ParamEnvelope;
  entryContinuity: EnvelopeContinuity;
}

// ---------------------------------------------------------------------------
// Internal numeric helpers
// ---------------------------------------------------------------------------

const EPS_U = 1e-9;
const MIN_LENGTH_MM = 1e-4;
const PLAMONDON_SIGMA = 0.85;
const CURVATURE_HALF_SAT = 0.35;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function safeLengthMm(lengthMm: number): number {
  return Number.isFinite(lengthMm) ? Math.max(MIN_LENGTH_MM, lengthMm) : 1;
}

function safeMix(mix: number): number {
  return Number.isFinite(mix) ? clamp(mix, 0, 1) : 1;
}

/** Quintic smootherstep with exact 0th, 1st, and 2nd derivatives in `t in [0, 1]`. */
function smootherstepDeriv(t: number): { s: number; ds: number; d2s: number } {
  const x = clamp(t, 0, 1);
  const x2 = x * x;
  const x3 = x2 * x;
  const xm1 = x - 1;
  return {
    s: x3 * (x * (x * 6 - 15) + 10),
    ds: 30 * x2 * xm1 * xm1,
    d2s: 60 * x * xm1 * (2 * x - 1),
  };
}

interface ResolvedProceduralParams {
  startVal: number;
  endVal: number;
  peakVal: number;
  peakU: number;
  cycles: number;
  amplitude: number;
  phase: number;
}

function defaultProceduralForChannel(
  channel: EnvelopeChannelId,
  mode: EnvelopeGeneratorKind,
): ResolvedProceduralParams {
  const meta = ENVELOPE_CHANNEL_META[channel];
  const baseByChannel: Record<EnvelopeChannelId, ResolvedProceduralParams> = {
    width: {
      startVal: 0.72,
      endVal: 0.62,
      peakVal: 1.42,
      peakU: 0.42,
      cycles: 2,
      amplitude: 0.28,
      phase: 0,
    },
    pressure: {
      startVal: 0.36,
      endVal: 0.28,
      peakVal: 0.84,
      peakU: 0.44,
      cycles: 2,
      amplitude: 0.22,
      phase: 0,
    },
    tilt: {
      startVal: 68,
      endVal: 72,
      peakVal: 44,
      peakU: 0.48,
      cycles: 1.5,
      amplitude: 14,
      phase: 0,
    },
    azimuth: {
      startVal: -24,
      endVal: -18,
      peakVal: 32,
      peakU: 0.5,
      cycles: 1.5,
      amplitude: 45,
      phase: 0,
    },
    speed: {
      startVal: 0.65,
      endVal: 0.72,
      peakVal: 1.48,
      peakU: 0.43,
      cycles: 2,
      amplitude: 0.35,
      phase: 0,
    },
    wetness: {
      startVal: 0.64,
      endVal: 0.24,
      peakVal: 0.82,
      peakU: 0.36,
      cycles: 1.5,
      amplitude: 0.2,
      phase: 0,
    },
  };

  const base = { ...baseByChannel[channel] };
  const span = meta.max - meta.min;

  switch (mode) {
    case 'taper': {
      if (channel === 'tilt') {
        base.startVal = 46;
        base.endVal = 78;
      } else if (channel === 'azimuth') {
        base.startVal = 40;
        base.endVal = -40;
      } else {
        base.startVal = clamp(meta.defaultVal + span * 0.24, meta.min, meta.max);
        base.endVal = clamp(meta.min + span * 0.08, meta.min, meta.max);
      }
      base.peakU = 0.45;
      break;
    }
    case 'ramp': {
      if (channel === 'azimuth') {
        base.startVal = -60;
        base.endVal = 60;
      } else if (channel === 'tilt') {
        base.startVal = 76;
        base.endVal = 42;
      } else {
        base.startVal = clamp(meta.defaultVal - span * 0.18, meta.min, meta.max);
        base.endVal = clamp(meta.defaultVal + span * 0.24, meta.min, meta.max);
      }
      break;
    }
    case 'wave': {
      base.startVal = meta.defaultVal;
      base.endVal = meta.defaultVal;
      break;
    }
    case 'curvature': {
      if (channel === 'speed') {
        base.startVal = 1.25;
        base.endVal = 1.25;
        base.peakVal = 0.42;
      } else if (channel === 'tilt') {
        base.startVal = 66;
        base.endVal = 66;
        base.peakVal = 42;
      } else if (channel === 'azimuth') {
        base.startVal = 0;
        base.endVal = 0;
        base.peakVal = 55;
      } else {
        base.startVal = meta.defaultVal;
        base.endVal = meta.defaultVal;
        base.peakVal = clamp(meta.defaultVal + span * 0.28, meta.min, meta.max);
      }
      break;
    }
    case 'plamondon':
    case 'swell':
    case 'manual':
      break;
  }

  return base;
}

function resolveProceduralParams(
  env: ParamEnvelope,
): ResolvedProceduralParams {
  const defaults = defaultProceduralForChannel(env.channel, env.mode);
  const p = env.procedural;
  if (!p) return defaults;
  return {
    startVal: finiteOr(p.startVal, defaults.startVal),
    endVal: finiteOr(p.endVal, defaults.endVal),
    peakVal: finiteOr(p.peakVal, defaults.peakVal),
    peakU: clamp(finiteOr(p.peakU, defaults.peakU), 0.12, 0.88),
    cycles: Math.max(0.1, finiteOr(p.cycles, defaults.cycles)),
    amplitude: finiteOr(p.amplitude, defaults.amplitude),
    phase: finiteOr(p.phase, defaults.phase),
  };
}

// ---------------------------------------------------------------------------
// Fritsch-Carlson Monotone Piecewise Cubic Hermite (PCHIP)
// ---------------------------------------------------------------------------

interface SanitizedKnot {
  u: number;
  v: number;
  slope?: number;
  outSlope?: number;
  handleMode: 'auto' | 'manual' | 'corner';
  continuity: KnotContinuity;
  spanMode: SpanInterpMode;
  hasExplicitContinuity: boolean;
}

interface HermiteTable {
  knots: SanitizedKnot[];
  /** Left (incoming) derivative `dv/du` at each knot `i` (used on interval `i-1`). */
  mLeft: Float64Array;
  /** Right (outgoing) derivative `dv/du` at each knot `i` (used on interval `i`). */
  mRight: Float64Array;
}

export function resolveKnotContinuity(knot: Pick<EnvelopeKnot, 'continuity' | 'handleMode'>): KnotContinuity {
  if (
    knot.continuity === 'step' ||
    knot.continuity === 'C0' ||
    knot.continuity === 'C1' ||
    knot.continuity === 'C2'
  ) {
    return knot.continuity;
  }
  return knot.handleMode === 'corner' ? 'C0' : 'C1';
}

export function resolveSpanMode(knot: Pick<EnvelopeKnot, 'spanMode'>): SpanInterpMode {
  if (
    knot.spanMode === 'auto' ||
    knot.spanMode === 'linear' ||
    knot.spanMode === 'smooth' ||
    knot.spanMode === 'step'
  ) {
    return knot.spanMode;
  }
  return 'auto';
}

function sanitizeKnots(
  knots: EnvelopeKnot[],
  meta: EnvelopeChannelMeta,
): SanitizedKnot[] {
  if (!knots || knots.length === 0) return [];
  const raw: Array<SanitizedKnot & { origIdx: number }> = [];
  for (let i = 0; i < knots.length; i++) {
    const k = knots[i];
    const u = clamp(finiteOr(k.u, 0), 0, 1);
    const v = clamp(finiteOr(k.v, meta.defaultVal), meta.min, meta.max);
    const handleMode = k.handleMode ?? 'auto';
    const slope =
      k.slope !== undefined && Number.isFinite(k.slope) ? k.slope : undefined;
    const outSlope =
      k.outSlope !== undefined && Number.isFinite(k.outSlope) ? k.outSlope : undefined;
    const hasExplicitContinuity =
      k.continuity === 'step' ||
      k.continuity === 'C0' ||
      k.continuity === 'C1' ||
      k.continuity === 'C2';
    const continuity = resolveKnotContinuity(k);
    const spanMode = resolveSpanMode(k);
    raw.push({
      u,
      v,
      slope,
      outSlope,
      handleMode,
      continuity,
      spanMode,
      hasExplicitContinuity,
      origIdx: i,
    });
  }
  raw.sort((a, b) => (a.u !== b.u ? a.u - b.u : a.origIdx - b.origIdx));

  const deduped: SanitizedKnot[] = [];
  for (let i = 0; i < raw.length; i++) {
    const curr = raw[i];
    const entry: SanitizedKnot = {
      u: curr.u,
      v: curr.v,
      slope: curr.slope,
      outSlope: curr.outSlope,
      handleMode: curr.handleMode,
      continuity: curr.continuity,
      spanMode: curr.spanMode,
      hasExplicitContinuity: curr.hasExplicitContinuity,
    };
    if (
      deduped.length > 0 &&
      Math.abs(entry.u - deduped[deduped.length - 1].u) <= EPS_U
    ) {
      deduped[deduped.length - 1] = entry;
    } else {
      deduped.push(entry);
    }
  }
  return deduped;
}

function isSameSign(a: number, b: number): boolean {
  return (a > 0 && b > 0) || (a < 0 && b < 0);
}

/**
 * Computes shape-preserving Fritsch-Carlson / Brodlie piecewise cubic Hermite
 * slopes (`dv/du`) over arbitrary sorted coordinates, preserving:
 * - Zero overshoot on monotone segments and flat plateaus (`auto` mode)
 * - Explicit user tangents when `handleMode === 'manual'`
 * - Crisp `C0` one-sided secant tangents when `handleMode === 'corner'`
 */
function buildHermiteSlopes(knots: SanitizedKnot[]): HermiteTable {
  const n = knots.length;
  const mLeft = new Float64Array(n);
  const mRight = new Float64Array(n);
  if (n < 2) {
    return { knots, mLeft, mRight };
  }

  const h = new Float64Array(n - 1);
  const delta = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(EPS_U, knots[i + 1].u - knots[i].u);
    delta[i] = (knots[i + 1].v - knots[i].v) / h[i];
  }

  // Step 1: initial Fritsch-Carlson / Brodlie estimates for auto knots
  const autoSlope = new Float64Array(n);
  if (n === 2) {
    autoSlope[0] = delta[0];
    autoSlope[1] = delta[0];
  } else {
    // Left endpoint (non-centered three-point shape-preserving formula)
    if (knots[1].handleMode === 'corner' || delta[0] === 0) {
      autoSlope[0] = delta[0];
    } else {
      let d0 =
        ((2 * h[0] + h[1]) * delta[0] - h[0] * delta[1]) / (h[0] + h[1]);
      if (!isSameSign(d0, delta[0])) {
        d0 = 0;
      } else if (!isSameSign(delta[0], delta[1]) && Math.abs(d0) > 3 * Math.abs(delta[0])) {
        d0 = 3 * delta[0];
      }
      autoSlope[0] = d0;
    }

    // Interior knots: weighted harmonic mean (Brodlie / Fritsch-Butland)
    for (let i = 1; i < n - 1; i++) {
      const dPrev = delta[i - 1];
      const dNext = delta[i];
      if (dPrev * dNext <= 0) {
        autoSlope[i] = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        autoSlope[i] = (w1 + w2) / (w1 / dPrev + w2 / dNext);
      }
    }

    // Right endpoint
    const last = n - 1;
    if (knots[last - 1].handleMode === 'corner' || delta[last - 1] === 0) {
      autoSlope[last] = delta[last - 1];
    } else {
      let dn =
        ((2 * h[last - 1] + h[last - 2]) * delta[last - 1] -
          h[last - 1] * delta[last - 2]) /
        (h[last - 1] + h[last - 2]);
      if (!isSameSign(dn, delta[last - 1])) {
        dn = 0;
      } else if (
        !isSameSign(delta[last - 1], delta[last - 2]) &&
        Math.abs(dn) > 3 * Math.abs(delta[last - 1])
      ) {
        dn = 3 * delta[last - 1];
      }
      autoSlope[last] = dn;
    }
  }

  // Assign per-side tangents honoring handleMode
  for (let i = 0; i < n; i++) {
    const k = knots[i];
    if (k.handleMode === 'manual' && k.slope !== undefined) {
      mLeft[i] = k.slope;
      mRight[i] = k.slope;
    } else if (k.handleMode === 'corner') {
      mLeft[i] = i > 0 ? delta[i - 1] : delta[0];
      mRight[i] = i < n - 1 ? delta[i] : delta[n - 2];
    } else {
      mLeft[i] = autoSlope[i];
      mRight[i] = autoSlope[i];
    }
  }

  // Step 2: Fritsch-Carlson circle monotonicity guard for auto endpoints
  for (let i = 0; i < n - 1; i++) {
    const leftAuto = knots[i].handleMode === 'auto';
    const rightAuto = knots[i + 1].handleMode === 'auto';
    const sec = delta[i];

    if (Math.abs(sec) <= 1e-15) {
      if (leftAuto) {
        mRight[i] = 0;
        if (i === 0 || Math.abs(delta[i - 1]) <= 1e-15) mLeft[i] = 0;
      }
      if (rightAuto) {
        mLeft[i + 1] = 0;
        if (i + 1 === n - 1 || Math.abs(delta[i + 1]) <= 1e-15) mRight[i + 1] = 0;
      }
      continue;
    }

    if (leftAuto && rightAuto) {
      const alpha = mRight[i] / sec;
      const beta = mLeft[i + 1] / sec;
      const sq = alpha * alpha + beta * beta;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        const sL = tau * alpha * sec;
        const sR = tau * beta * sec;
        mRight[i] = sL;
        mLeft[i] = sL;
        mLeft[i + 1] = sR;
        mRight[i + 1] = sR;
      }
    }
  }

  return { knots, mLeft, mRight };
}

function evaluateManualKnotsPhysical(
  sanitized: SanitizedKnot[],
  uRaw: number,
  lengthMm: number,
  fallbackValue: number,
): ChannelBoundaryState {
  const n = sanitized.length;
  if (n === 0) {
    return { value: fallbackValue, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  if (n === 1) {
    return { value: sanitized[0].v, slopePerMm: 0, curvaturePerMm2: 0 };
  }

  const L = safeLengthMm(lengthMm);
  const u = clamp(Number.isFinite(uRaw) ? uRaw : 0, 0, 1);
  if (u < sanitized[0].u - 1e-12) {
    return { value: sanitized[0].v, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  if (u > sanitized[n - 1].u + 1e-12) {
    return { value: sanitized[n - 1].v, slopePerMm: 0, curvaturePerMm2: 0 };
  }

  const physKnots: PhysicalKnot[] = sanitized.map((k) => ({
    s: k.u * L,
    v: k.v,
    continuity: k.continuity,
    spanMode: k.spanMode,
    handleMode: k.handleMode,
    slopePerMm: k.slope !== undefined ? k.slope / L : undefined,
    outSlopePerMm: k.outSlope !== undefined ? k.outSlope / L : undefined,
  }));

  const compiled = compilePhysicalSpline(physKnots);
  return evalCompiledPiecesAtS(compiled.pieces, u * L, fallbackValue);
}

/**
 * Evaluates a bare list of knots as a graph `v(u)` for `u` in `[0, 1]`, with the
 * same per-knot continuity (`step | C0 | C1 | C2`) and per-span interpolation
 * (`auto | linear | smooth | step`) as a manual `ParamEnvelope`, but without a
 * pen channel: values are not clamped to any channel range. It is the graph
 * used by the grammar (`src/core/grammatica`) for "per posizione" and "lungo la
 * linea" values, so every graph Gio edits obeys the same continuity rules.
 */
export function evaluateKnotGraph(
  knots: EnvelopeKnot[],
  u: number,
  fallbackValue = 0,
): number {
  if (!knots || knots.length === 0) return fallbackValue;
  const sanitized = sanitizeKnots(knots, UNBOUNDED_GRAPH_META);
  const out = evaluateManualKnotsPhysical(sanitized, u, 1, fallbackValue);
  return Number.isFinite(out.value) ? out.value : fallbackValue;
}

/**
 * The same graph as `evaluateKnotGraph`, prepared once and read many times:
 * for whoever reads one graph at every point of a line. Same numbers, the
 * knots are tidied and compiled a single time instead of at every reading.
 * The knots are read when this is called: a later edit needs a new call.
 */
export function compileKnotGraph(knots: EnvelopeKnot[], fallbackValue = 0): (u: number) => number {
  if (!knots || knots.length === 0) return () => fallbackValue;
  const sanitized = sanitizeKnots(knots, UNBOUNDED_GRAPH_META);
  const n = sanitized.length;
  if (n < 2) {
    return (u) => {
      const out = evaluateManualKnotsPhysical(sanitized, u, 1, fallbackValue);
      return Number.isFinite(out.value) ? out.value : fallbackValue;
    };
  }
  const L = safeLengthMm(1);
  const compiled = compilePhysicalSpline(
    sanitized.map((k) => ({
      s: k.u * L,
      v: k.v,
      continuity: k.continuity,
      spanMode: k.spanMode,
      handleMode: k.handleMode,
      slopePerMm: k.slope !== undefined ? k.slope / L : undefined,
      outSlopePerMm: k.outSlope !== undefined ? k.outSlope / L : undefined,
    })),
  );
  return (uRaw) => {
    const u = clamp(Number.isFinite(uRaw) ? uRaw : 0, 0, 1);
    let value: number;
    if (u < sanitized[0].u - 1e-12) value = sanitized[0].v;
    else if (u > sanitized[n - 1].u + 1e-12) value = sanitized[n - 1].v;
    else value = evalCompiledPiecesAtS(compiled.pieces, u * L, fallbackValue).value;
    return Number.isFinite(value) ? value : fallbackValue;
  };
}

const UNBOUNDED_GRAPH_META: EnvelopeChannelMeta = {
  id: 'width',
  label: 'graph',
  shortLabel: 'g',
  unit: '',
  min: -Infinity,
  max: Infinity,
  defaultVal: 0,
  color: '#111214',
  description: 'Unbounded graph (no pen channel)',
};

// ---------------------------------------------------------------------------
// Analytical Procedural Evaluators (value, dv/du, d²v/du²)
// ---------------------------------------------------------------------------

function evaluateProceduralDerivativesU(
  env: ParamEnvelope,
  uRaw: number,
  curvature?: number,
): { value: number; dvDu: number; d2vDu2: number } {
  const meta = ENVELOPE_CHANNEL_META[env.channel];
  const t = clamp(Number.isFinite(uRaw) ? uRaw : 0, 0, 1);

  if (env.mode === 'manual') {
    const sanitized = sanitizeKnots(env.knots, meta);
    const st = evaluateManualKnotsPhysical(sanitized, t, 1.0, meta.defaultVal);
    return {
      value: st.value,
      dvDu: st.slopePerMm,
      d2vDu2: st.curvaturePerMm2,
    };
  }

  const p = resolveProceduralParams(env);

  switch (env.mode) {
    case 'ramp': {
      const { s, ds, d2s } = smootherstepDeriv(t);
      const diff = p.endVal - p.startVal;
      return {
        value: p.startVal + diff * s,
        dvDu: diff * ds,
        d2vDu2: diff * d2s,
      };
    }

    case 'taper': {
      // Smooth calligraphic taper holding body strength before gracefully fading to endVal.
      // Exponent gamma >= 1.15 guarantees zero 1st & 2nd derivatives at both endpoints.
      const gamma = 1.0 + 1.5 * p.peakU;
      const diff = p.endVal - p.startVal;
      if (t <= 1e-12) {
        return { value: p.startVal, dvDu: 0, d2vDu2: 0 };
      }
      if (t >= 1 - 1e-12) {
        return { value: p.endVal, dvDu: 0, d2vDu2: 0 };
      }
      const w = Math.pow(t, gamma);
      const dw = gamma * Math.pow(t, gamma - 1);
      const d2w = gamma * (gamma - 1) * Math.pow(t, gamma - 2);
      const { s, ds, d2s } = smootherstepDeriv(w);
      return {
        value: p.startVal + diff * s,
        dvDu: diff * ds * dw,
        d2vDu2: diff * (d2s * dw * dw + ds * d2w),
      };
    }

    case 'wave': {
      const omega = 2 * Math.PI * p.cycles;
      const angle = omega * t + p.phase;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const slopeBase = p.endVal - p.startVal;
      return {
        value: p.startVal + slopeBase * t + p.amplitude * sinA,
        dvDu: slopeBase + p.amplitude * omega * cosA,
        d2vDu2: -p.amplitude * omega * omega * sinA,
      };
    }

    case 'swell': {
      // Asymmetric C2 Beta-kernel bell peaking strictly at t = peakU with alpha, beta >= 2
      const pk = p.peakU;
      const alpha = pk <= 0.5 ? 2.0 : (2.0 * pk) / (1 - pk);
      const beta = pk <= 0.5 ? (2.0 * (1 - pk)) / pk : 2.0;

      const aBase = t / pk;
      const cBase = (1 - t) / (1 - pk);

      const A = Math.pow(aBase, alpha);
      const dA = (alpha / pk) * Math.pow(aBase, alpha - 1);
      const d2A =
        ((alpha * (alpha - 1)) / (pk * pk)) * Math.pow(aBase, alpha - 2);

      const C = Math.pow(cBase, beta);
      const dC = -(beta / (1 - pk)) * Math.pow(cBase, beta - 1);
      const d2C =
        ((beta * (beta - 1)) / ((1 - pk) * (1 - pk))) *
        Math.pow(cBase, beta - 2);

      const B = A * C;
      const dB = dA * C + A * dC;
      const d2B = d2A * C + 2 * dA * dC + A * d2C;

      const base = smootherstepDeriv(t);
      const basePk = smootherstepDeriv(pk).s;
      const baseDiff = p.endVal - p.startVal;
      const baseVal = p.startVal + baseDiff * base.s;
      const baseAtPk = p.startVal + baseDiff * basePk;
      const amp = p.peakVal - baseAtPk;

      return {
        value: baseVal + amp * B,
        dvDu: baseDiff * base.ds + amp * dB,
        d2vDu2: baseDiff * base.d2s + amp * d2B,
      };
    }

    case 'plamondon': {
      // C-infinity logit-lognormal ballistic Plamondon pulse peaking cleanly at t = peakU
      const pk = p.peakU;
      const base = smootherstepDeriv(t);
      const basePk = smootherstepDeriv(pk).s;
      const baseDiff = p.endVal - p.startVal;
      const baseVal = p.startVal + baseDiff * base.s;
      const baseAtPk = p.startVal + baseDiff * basePk;
      const amp = p.peakVal - baseAtPk;

      let L = 0;
      let dL = 0;
      let d2L = 0;
      if (t > 1e-7 && t < 1 - 1e-7) {
        const invSig2 = 1 / (PLAMONDON_SIGMA * PLAMONDON_SIGMA);
        const z = Math.log((t * (1 - pk)) / (pk * (1 - t)));
        const dz = 1 / (t * (1 - t));
        const d2z = (2 * t - 1) / (t * t * (1 - t) * (1 - t));
        L = Math.exp(-0.5 * z * z * invSig2);
        const q = -z * invSig2 * dz;
        const dq = -invSig2 * (dz * dz + z * d2z);
        dL = q * L;
        d2L = (dq + q * q) * L;
      }

      return {
        value: baseVal + amp * L,
        dvDu: baseDiff * base.ds + amp * dL,
        d2vDu2: baseDiff * base.d2s + amp * d2L,
      };
    }

    case 'curvature': {
      const kAbs =
        curvature !== undefined && Number.isFinite(curvature)
          ? Math.abs(curvature)
          : 0;
      const kNorm = kAbs / (kAbs + CURVATURE_HALF_SAT);
      const base = smootherstepDeriv(t);
      const baseDiff = p.endVal - p.startVal;
      const baseVal = p.startVal + baseDiff * base.s;
      const targetVal =
        env.procedural?.peakVal !== undefined &&
        Number.isFinite(env.procedural.peakVal)
          ? p.peakVal
          : env.procedural?.amplitude !== undefined &&
              Number.isFinite(env.procedural.amplitude)
            ? baseVal + p.amplitude
            : p.peakVal;

      // For fixed local curvature at u, kNorm is constant in u
      const value = lerp(baseVal, targetVal, kNorm);
      const usesAmpTarget =
        env.procedural?.peakVal === undefined &&
        env.procedural?.amplitude !== undefined &&
        Number.isFinite(env.procedural.amplitude);
      const derivScale = usesAmpTarget ? 1 : 1 - kNorm;

      return {
        value,
        dvDu: baseDiff * base.ds * derivScale,
        d2vDu2: baseDiff * base.d2s * derivScale,
      };
    }
  }
}

function clampBoundaryState(
  rawValue: number,
  rawSlopePerMm: number,
  rawCurvaturePerMm2: number,
  meta: EnvelopeChannelMeta,
): ChannelBoundaryState {
  const clampEps = 1e-12 * Math.max(1, meta.max - meta.min);
  if (rawValue < meta.min - clampEps) {
    return { value: meta.min, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  if (rawValue > meta.max + clampEps) {
    return { value: meta.max, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  return {
    value: clamp(rawValue, meta.min, meta.max),
    slopePerMm: Number.isFinite(rawSlopePerMm) ? rawSlopePerMm : 0,
    curvaturePerMm2: Number.isFinite(rawCurvaturePerMm2)
      ? rawCurvaturePerMm2
      : 0,
  };
}

// ---------------------------------------------------------------------------
// Public Single-Envelope API
// ---------------------------------------------------------------------------

/**
 * Creates a clean default `ParamEnvelope` for the specified channel and optional
 * generator mode, with knots strictly in `u in [0, 1]` and values inside channel bounds.
 */
export function createDefaultEnvelope(
  channel: EnvelopeChannelId,
  mode: EnvelopeGeneratorKind = 'manual',
): ParamEnvelope {
  const meta = ENVELOPE_CHANNEL_META[channel];
  const procedural = defaultProceduralForChannel(channel, mode);

  if (mode === 'manual') {
    return {
      channel,
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0, v: meta.defaultVal, handleMode: 'auto' },
        { u: 0.5, v: meta.defaultVal, handleMode: 'auto' },
        { u: 1, v: meta.defaultVal, handleMode: 'auto' },
      ],
      procedural,
    };
  }

  const temp: ParamEnvelope = {
    channel,
    mode,
    mix: 1,
    knots: [],
    procedural,
  };

  const sampleCount = 5;
  const knots: EnvelopeKnot[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = i / (sampleCount - 1);
    const v = evaluateProceduralChannel(temp, u);
    knots.push({ u, v, handleMode: 'auto' });
  }

  return {
    channel,
    mode,
    mix: 1,
    knots,
    procedural,
  };
}

/**
 * Evaluates a channel envelope's procedural (or manual) generator at normalized
 * arc-length `u in [0, 1]`, clamped cleanly to `[meta.min, meta.max]`.
 */
export function evaluateProceduralChannel(
  env: ParamEnvelope,
  u: number,
  curvature?: number,
): number {
  const meta = ENVELOPE_CHANNEL_META[env.channel];
  const { value } = evaluateProceduralDerivativesU(env, u, curvature);
  return clamp(Number.isFinite(value) ? value : meta.defaultVal, meta.min, meta.max);
}

/**
 * Evaluates a `ParamEnvelope` at normalized parameter `u in [0, 1]` on a stroke
 * of physical length `lengthMm`, returning value plus exact arc-length derivatives
 * `slopePerMm = (dv/du) / L` and `curvaturePerMm2 = (d²v/du²) / L²`.
 */
export function evaluateParamEnvelope(
  env: ParamEnvelope,
  u: number,
  lengthMm: number,
  curvature?: number,
): ChannelBoundaryState {
  const meta = ENVELOPE_CHANNEL_META[env.channel];
  const L = safeLengthMm(lengthMm);
  const mix = safeMix(env.mix);

  if (env.mode === 'manual') {
    const sanitized = sanitizeKnots(env.knots, meta);
    const rawS = evaluateManualKnotsPhysical(sanitized, u, L, meta.defaultVal);
    return clampBoundaryState(
      lerp(meta.defaultVal, rawS.value, mix),
      rawS.slopePerMm * mix,
      rawS.curvaturePerMm2 * mix,
      meta,
    );
  }

  const raw = evaluateProceduralDerivativesU(env, u, curvature);
  const blendedValue = lerp(meta.defaultVal, raw.value, mix);
  const blendedDvDu = raw.dvDu * mix;
  const blendedD2vDu2 = raw.d2vDu2 * mix;

  return clampBoundaryState(
    blendedValue,
    blendedDvDu / L,
    blendedD2vDu2 / (L * L),
    meta,
  );
}

function sampleCurvatureArray(curvatures: number[], u: number): number {
  if (curvatures.length === 0) return 0;
  if (curvatures.length === 1) return finiteOr(curvatures[0], 0);
  const scaled = clamp(u, 0, 1) * (curvatures.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(curvatures.length - 1, i0 + 1);
  const frac = scaled - i0;
  return lerp(finiteOr(curvatures[i0], 0), finiteOr(curvatures[i1], 0), frac);
}

/**
 * Converts any procedural (or manual) envelope into `knotCount` (default 7)
 * editable `manual` knots matching the envelope values and local slopes.
 */
export function bakeProceduralToKnots(
  env: ParamEnvelope,
  knotCount = 7,
  curvatures?: number[],
): ParamEnvelope {
  const meta = ENVELOPE_CHANNEL_META[env.channel];
  const count = Math.max(2, Math.round(Number.isFinite(knotCount) ? knotCount : 7));
  const hasCurvatures = Array.isArray(curvatures) && curvatures.length > 0;
  const varyingCurvatureMode = env.mode === 'curvature' && hasCurvatures;

  const knots: EnvelopeKnot[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const curv = hasCurvatures ? sampleCurvatureArray(curvatures, u) : undefined;
    const state = evaluateParamEnvelope(env, u, 1.0, curv);
    knots.push({
      u,
      v: clamp(state.value, meta.min, meta.max),
      slope: state.slopePerMm,
      handleMode: varyingCurvatureMode ? 'auto' : 'manual',
    });
  }

  // If curvature varies along u, compute monotone Fritsch-Carlson slopes from the
  // sampled curvature-driven values so local slopes reflect d(curvature)/du accurately.
  if (varyingCurvatureMode) {
    const sanitized = sanitizeKnots(knots, meta);
    const table = buildHermiteSlopes(sanitized);
    for (let i = 0; i < knots.length; i++) {
      knots[i].slope = 0.5 * (table.mLeft[i] + table.mRight[i]);
    }
  }

  return {
    channel: env.channel,
    mode: 'manual',
    mix: 1,
    knots,
    procedural: env.procedural ? { ...env.procedural } : undefined,
  };
}

// ---------------------------------------------------------------------------
// Arc-Length Cubic Spline Construction & Tridiagonal C2 Solver
// ---------------------------------------------------------------------------

function makeHermiteCubicPieceS(
  s0: number,
  s1: number,
  v0: number,
  v1: number,
  m0: number,
  m1: number,
): ArcLengthCubicPiece {
  const h = Math.max(EPS_U, s1 - s0);
  const invH = 1 / h;
  const invH2 = invH * invH;
  const invH3 = invH2 * invH;
  const dv = v1 - v0;
  return {
    sStartMm: s0,
    sEndMm: s1,
    a: v0,
    b: m0,
    c: (3 * dv - h * (2 * m0 + m1)) * invH2,
    d: (-2 * dv + h * (m0 + m1)) * invH3,
  };
}

function makeC2CubicPieceS(
  s0: number,
  s1: number,
  v0: number,
  v1: number,
  M0: number,
  M1: number,
): ArcLengthCubicPiece {
  const h = Math.max(EPS_U, s1 - s0);
  return {
    sStartMm: s0,
    sEndMm: s1,
    a: v0,
    b: (v1 - v0) / h - (h / 6) * (2 * M0 + M1),
    c: 0.5 * M0,
    d: (M1 - M0) / (6 * h),
  };
}

function evalCubicPieceS(
  piece: ArcLengthCubicPiece,
  sLocal: number,
  isFinalPiece = false,
): ChannelBoundaryState {
  if (piece.isStep) {
    if (
      isFinalPiece &&
      piece.stepEndValue !== undefined &&
      sLocal >= piece.sEndMm - 1e-12
    ) {
      return { value: piece.stepEndValue, slopePerMm: 0, curvaturePerMm2: 0 };
    }
    return { value: piece.a, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  const dx = clamp(sLocal - piece.sStartMm, 0, Math.max(0, piece.sEndMm - piece.sStartMm));
  const { a, b, c, d } = piece;
  const value = a + dx * (b + dx * (c + dx * d));
  const slopePerMm = b + dx * (2 * c + 3 * d * dx);
  const curvaturePerMm2 = 2 * c + 6 * d * dx;
  return { value, slopePerMm, curvaturePerMm2 };
}

function evalCompiledPiecesAtS(
  pieces: ArcLengthCubicPiece[],
  sLocal: number,
  fallbackValue: number,
): ChannelBoundaryState {
  if (pieces.length === 0) {
    return { value: fallbackValue, slopePerMm: 0, curvaturePerMm2: 0 };
  }
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sLocal < pieces[mid].sEndMm) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return evalCubicPieceS(pieces[lo], sLocal, lo === pieces.length - 1);
}

/**
 * Solves the strictly diagonally dominant tridiagonal linear system for the
 * exact C2 cubic spline second derivatives `M[i] = f''(s[i])` in global physical
 * arc-length `s`. Supports natural (`undefined`) or clamped (`number`) boundary slopes.
 */
function solveTridiagonalC2Moments(
  s: number[],
  y: number[],
  clampedLeftSlope?: number,
  clampedRightSlope?: number,
): Float64Array {
  const n = s.length;
  const M = new Float64Array(n);
  if (n < 2) return M;

  const h = new Float64Array(n - 1);
  const delta = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(EPS_U, s[i + 1] - s[i]);
    delta[i] = (y[i + 1] - y[i]) / h[i];
  }

  const lower = new Float64Array(n);
  const diag = new Float64Array(n);
  const upper = new Float64Array(n);
  const rhs = new Float64Array(n);

  // Left boundary
  if (clampedLeftSlope !== undefined && Number.isFinite(clampedLeftSlope)) {
    diag[0] = 2 * h[0];
    upper[0] = h[0];
    rhs[0] = 6 * (delta[0] - clampedLeftSlope);
  } else {
    diag[0] = 1;
    upper[0] = 0;
    rhs[0] = 0;
  }

  // Interior C2 continuity equations:
  // h_{i-1} M_{i-1} + 2(h_{i-1} + h_i) M_i + h_i M_{i+1} = 6 (delta_i - delta_{i-1})
  for (let i = 1; i < n - 1; i++) {
    lower[i] = h[i - 1];
    diag[i] = 2 * (h[i - 1] + h[i]);
    upper[i] = h[i];
    rhs[i] = 6 * (delta[i] - delta[i - 1]);
  }

  // Right boundary
  const last = n - 1;
  if (clampedRightSlope !== undefined && Number.isFinite(clampedRightSlope)) {
    lower[last] = h[last - 1];
    diag[last] = 2 * h[last - 1];
    rhs[last] = 6 * (clampedRightSlope - delta[last - 1]);
  } else {
    lower[last] = 0;
    diag[last] = 1;
    rhs[last] = 0;
  }

  // Thomas algorithm (strictly diagonally dominant -> unconditionally stable)
  const cPrime = new Float64Array(n);
  const dPrime = new Float64Array(n);
  cPrime[0] = upper[0] / diag[0];
  dPrime[0] = rhs[0] / diag[0];

  for (let i = 1; i < n; i++) {
    const denom = diag[i] - lower[i] * cPrime[i - 1];
    cPrime[i] = i < last ? upper[i] / denom : 0;
    dPrime[i] = (rhs[i] - lower[i] * dPrime[i - 1]) / denom;
  }

  M[last] = dPrime[last];
  for (let i = last - 1; i >= 0; i--) {
    M[i] = dPrime[i] - cPrime[i] * M[i + 1];
  }

  return M;
}

interface PhysicalKnot {
  s: number;
  v: number;
  continuity: KnotContinuity;
  spanMode: SpanInterpMode;
  handleMode: 'auto' | 'manual' | 'corner';
  slopePerMm?: number;
  outSlopePerMm?: number;
}

interface CompiledPhysicalSpline {
  pieces: ArcLengthCubicPiece[];
  mLeft: Float64Array;
  mRight: Float64Array;
}

/**
 * Compiles arbitrary physical arc-length knots with mixed per-knot continuity
 * (`step` / `C0` / `C1` / `C2`) and per-span interpolation (`auto` / `linear` /
 * `smooth` / `step`) into exact piecewise cubic polynomials in `s` (mm).
 *
 * - `step` knot or `spanMode === 'step'`: constant hold `v_i` with crisp jump at `s_{i+1}`.
 * - `spanMode === 'linear'` or consecutive `C0` knots: exact straight line (`c = d = 0`).
 * - `C0` knot: breaks tangent continuity across the knot; right span may still be smooth.
 * - `C1` knot: matches value and physical slope `dv/ds` (PCHIP auto or explicit manual).
 * - Maximal contiguous interior `C2` runs: exact tridiagonal C2 cubic spline in `s`,
 *   clamped to adjacent `C1` slopes or natural (`f'' = 0`) at `C0` / ends.
 */
function compilePhysicalSpline(
  knots: PhysicalKnot[],
  opts?: {
    clampedStartSlopePerMm?: number;
    clampedEndSlopePerMm?: number;
  },
): CompiledPhysicalSpline {
  const n = knots.length;
  const mLeft = new Float64Array(n);
  const mRight = new Float64Array(n);
  if (n < 2) {
    return { pieces: [], mLeft, mRight };
  }

  const h = new Float64Array(n - 1);
  const delta = new Float64Array(n - 1);
  const spanKind: Array<'step' | 'linear' | 'smooth'> = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(EPS_U, knots[i + 1].s - knots[i].s);
    delta[i] = (knots[i + 1].v - knots[i].v) / h[i];

    const ki = knots[i];
    const kn = knots[i + 1];
    if (ki.continuity === 'step' || ki.spanMode === 'step') {
      spanKind[i] = 'step';
    } else if (
      ki.spanMode === 'linear' ||
      (ki.spanMode === 'auto' && ki.continuity === 'C0' && kn.continuity === 'C0')
    ) {
      spanKind[i] = 'linear';
    } else {
      spanKind[i] = 'smooth';
    }
  }

  const pieces: ArcLengthCubicPiece[] = new Array(n - 1);

  // Emit exact step and linear spans immediately
  for (let i = 0; i < n - 1; i++) {
    const s0 = knots[i].s;
    const s1 = knots[i + 1].s;
    const v0 = knots[i].v;
    const v1 = knots[i + 1].v;
    if (spanKind[i] === 'step') {
      pieces[i] = {
        sStartMm: s0,
        sEndMm: s1,
        a: v0,
        b: 0,
        c: 0,
        d: 0,
        isStep: true,
        stepEndValue: v1,
      };
      mRight[i] = 0;
      mLeft[i + 1] = 0;
    } else if (spanKind[i] === 'linear') {
      pieces[i] = {
        sStartMm: s0,
        sEndMm: s1,
        a: v0,
        b: delta[i],
        c: 0,
        d: 0,
      };
      mRight[i] = delta[i];
      mLeft[i + 1] = delta[i];
    }
  }

  const solveSmoothSubChain = (a: number, b: number): void => {
    const subN = b - a + 1;
    const subH = new Float64Array(subN - 1);
    const subDelta = new Float64Array(subN - 1);
    for (let j = 0; j < subN - 1; j++) {
      subH[j] = h[a + j];
      subDelta[j] = delta[a + j];
    }

    // 1. Fritsch-Carlson / Brodlie PCHIP estimates in physical arc-length `s`
    const autoSlope = new Float64Array(subN);
    if (subN === 2) {
      const explicitSmooth = knots[a].spanMode === 'smooth';
      autoSlope[0] =
        explicitSmooth && knots[a].continuity === 'C0' ? 0 : subDelta[0];
      autoSlope[1] =
        explicitSmooth && knots[b].continuity === 'C0' ? 0 : subDelta[0];
    } else {
      // Left endpoint of sub-chain
      if (
        (knots[a].handleMode === 'corner' && knots[a].spanMode !== 'smooth') ||
        subDelta[0] === 0
      ) {
        autoSlope[0] = subDelta[0];
      } else {
        let d0 =
          ((2 * subH[0] + subH[1]) * subDelta[0] - subH[0] * subDelta[1]) /
          (subH[0] + subH[1]);
        if (!isSameSign(d0, subDelta[0])) {
          d0 = 0;
        } else if (
          !isSameSign(subDelta[0], subDelta[1]) &&
          Math.abs(d0) > 3 * Math.abs(subDelta[0])
        ) {
          d0 = 3 * subDelta[0];
        }
        autoSlope[0] = d0;
      }

      // Interior knots (every interior knot in [a .. b] is C1 or C2)
      for (let j = 1; j < subN - 1; j++) {
        const dPrev = subDelta[j - 1];
        const dNext = subDelta[j];
        if (dPrev * dNext <= 0) {
          autoSlope[j] = 0;
        } else {
          const w1 = 2 * subH[j] + subH[j - 1];
          const w2 = subH[j] + 2 * subH[j - 1];
          autoSlope[j] = (w1 + w2) / (w1 / dPrev + w2 / dNext);
        }
      }

      // Right endpoint of sub-chain
      const last = subN - 1;
      if (
        (knots[b].handleMode === 'corner' && knots[b - 1].spanMode !== 'smooth') ||
        subDelta[last - 1] === 0
      ) {
        autoSlope[last] = subDelta[last - 1];
      } else {
        let dn =
          ((2 * subH[last - 1] + subH[last - 2]) * subDelta[last - 1] -
            subH[last - 1] * subDelta[last - 2]) /
          (subH[last - 1] + subH[last - 2]);
        if (!isSameSign(dn, subDelta[last - 1])) {
          dn = 0;
        } else if (
          !isSameSign(subDelta[last - 1], subDelta[last - 2]) &&
          Math.abs(dn) > 3 * Math.abs(subDelta[last - 1])
        ) {
          dn = 3 * subDelta[last - 1];
        }
        autoSlope[last] = dn;
      }
    }

    const sL = new Float64Array(subN);
    const sR = new Float64Array(subN);
    const isPinned = new Uint8Array(subN);

    // Left boundary `a`
    let leftBoundaryClamped = false;
    const ka = knots[a];
    const startManualSlope = ka.outSlopePerMm ?? ka.slopePerMm;
    if (
      a === 0 &&
      opts?.clampedStartSlopePerMm !== undefined &&
      Number.isFinite(opts.clampedStartSlopePerMm)
    ) {
      sR[0] = opts.clampedStartSlopePerMm;
      sL[0] = sR[0];
      isPinned[0] = 1;
      leftBoundaryClamped = true;
    } else if (ka.handleMode === 'manual' && startManualSlope !== undefined) {
      sR[0] = startManualSlope;
      sL[0] = startManualSlope;
      isPinned[0] = 1;
      leftBoundaryClamped = true;
    } else if (a > 0 && spanKind[a - 1] === 'linear' && ka.continuity === 'C1') {
      sR[0] = delta[a - 1];
      sL[0] = delta[a - 1];
      isPinned[0] = 1;
      leftBoundaryClamped = true;
    } else {
      sR[0] = autoSlope[0];
      sL[0] = autoSlope[0];
    }

    // Interior knots `a + 1 .. b - 1`
    for (let j = 1; j < subN - 1; j++) {
      const k = knots[a + j];
      if (k.handleMode === 'manual' && k.slopePerMm !== undefined) {
        sL[j] = k.slopePerMm;
        sR[j] = k.slopePerMm;
        isPinned[j] = 1;
      } else {
        sL[j] = autoSlope[j];
        sR[j] = autoSlope[j];
      }
    }

    // Right boundary `b`
    let rightBoundaryClamped = false;
    const kb = knots[b];
    const last = subN - 1;
    if (
      b === n - 1 &&
      opts?.clampedEndSlopePerMm !== undefined &&
      Number.isFinite(opts.clampedEndSlopePerMm)
    ) {
      sL[last] = opts.clampedEndSlopePerMm;
      sR[last] = sL[last];
      isPinned[last] = 1;
      rightBoundaryClamped = true;
    } else if (kb.handleMode === 'manual' && kb.slopePerMm !== undefined) {
      sL[last] = kb.slopePerMm;
      sR[last] = kb.slopePerMm;
      isPinned[last] = 1;
      rightBoundaryClamped = true;
    } else if (b < n - 1 && spanKind[b] === 'linear' && kb.continuity === 'C1') {
      sL[last] = delta[b];
      sR[last] = delta[b];
      isPinned[last] = 1;
      rightBoundaryClamped = true;
    } else {
      sL[last] = autoSlope[last];
      sR[last] = autoSlope[last];
    }

    // 2. Fritsch-Carlson circle monotonicity guard for unpinned auto endpoints
    for (let j = 0; j < subN - 1; j++) {
      const leftAuto = isPinned[j] === 0 && knots[a + j].handleMode === 'auto';
      const rightAuto =
        isPinned[j + 1] === 0 && knots[a + j + 1].handleMode === 'auto';
      const sec = subDelta[j];

      if (Math.abs(sec) <= 1e-15) {
        if (leftAuto) {
          sR[j] = 0;
          if (j === 0 || Math.abs(subDelta[j - 1]) <= 1e-15) sL[j] = 0;
        }
        if (rightAuto) {
          sL[j + 1] = 0;
          if (j + 1 === subN - 1 || Math.abs(subDelta[j + 1]) <= 1e-15) {
            sR[j + 1] = 0;
          }
        }
        continue;
      }

      if (leftAuto && rightAuto) {
        const alpha = sR[j] / sec;
        const beta = sL[j + 1] / sec;
        const sq = alpha * alpha + beta * beta;
        if (sq > 9) {
          const tau = 3 / Math.sqrt(sq);
          const adjL = tau * alpha * sec;
          const adjR = tau * beta * sec;
          sR[j] = adjL;
          sL[j] = adjL;
          sL[j + 1] = adjR;
          sR[j + 1] = adjR;
        }
      }
    }

    // 3. Solve every maximal contiguous interior C2 run via exact tridiagonal C2 spline
    const solvedByC2 = new Uint8Array(subN - 1);
    for (let j = 1; j < subN - 1; j++) {
      if (knots[a + j].continuity !== 'C2') continue;
      const rStart = j;
      let rEnd = j;
      while (rEnd + 1 < subN - 1 && knots[a + rEnd + 1].continuity === 'C2') {
        rEnd++;
      }

      const lIdx = rStart - 1;
      const rIdx = rEnd + 1;
      const clampedL =
        lIdx > 0
          ? sR[lIdx]
          : leftBoundaryClamped
            ? sR[0]
            : undefined;
      const clampedR =
        rIdx < subN - 1
          ? sL[rIdx]
          : rightBoundaryClamped
            ? sL[last]
            : undefined;

      const runS: number[] = [];
      const runY: number[] = [];
      for (let t = lIdx; t <= rIdx; t++) {
        runS.push(knots[a + t].s);
        runY.push(knots[a + t].v);
      }

      const moments = solveTridiagonalC2Moments(runS, runY, clampedL, clampedR);
      for (let t = lIdx; t < rIdx; t++) {
        const mIdx = t - lIdx;
        const piece = makeC2CubicPieceS(
          knots[a + t].s,
          knots[a + t + 1].s,
          knots[a + t].v,
          knots[a + t + 1].v,
          moments[mIdx],
          moments[mIdx + 1],
        );
        pieces[a + t] = piece;
        solvedByC2[t] = 1;
        mRight[a + t] = piece.b;
        mLeft[a + t + 1] = evalCubicPieceS(piece, piece.sEndMm).slopePerMm;
      }

      j = rEnd;
    }

    // 4. Emit Hermite pieces for remaining smooth spans in [a .. b]
    for (let j = 0; j < subN - 1; j++) {
      if (solvedByC2[j]) continue;
      const k0 = knots[a + j];
      const k1 = knots[a + j + 1];
      pieces[a + j] = makeHermiteCubicPieceS(
        k0.s,
        k1.s,
        k0.v,
        k1.v,
        sR[j],
        sL[j + 1],
      );
      mRight[a + j] = sR[j];
      mLeft[a + j + 1] = sL[j + 1];
    }
  };

  // Partition smooth spans into maximal sub-chains split at non-smooth spans and interior C0 knots
  let cur = 0;
  while (cur < n - 1) {
    if (spanKind[cur] !== 'smooth') {
      cur++;
      continue;
    }
    const a = cur;
    let b = cur + 1;
    while (
      b < n - 1 &&
      spanKind[b] === 'smooth' &&
      knots[b].continuity !== 'C0'
    ) {
      b++;
    }
    solveSmoothSubChain(a, b);
    cur = b;
  }

  return { pieces, mLeft, mRight };
}

/**
 * Extracts normalized, mix-applied physical-ready knots on `[0, 1]` for a segment
 * so both manual and procedural envelopes enter the chain continuity solver cleanly.
 */
function extractSegmentKnotsU(env: ParamEnvelope): SanitizedKnot[] {
  const meta = ENVELOPE_CHANNEL_META[env.channel];
  const mix = safeMix(env.mix);

  if (env.mode !== 'manual') {
    const p = resolveProceduralParams(env);
    const knotCount =
      env.mode === 'wave'
        ? clamp(Math.ceil(p.cycles * 8) + 1, 9, 33)
        : 9;
    const baked = bakeProceduralToKnots(env, knotCount);
    return sanitizeKnots(baked.knots, meta);
  }

  const rawSanitized = sanitizeKnots(env.knots, meta);
  if (rawSanitized.length === 0) {
    return [
      {
        u: 0,
        v: meta.defaultVal,
        handleMode: 'auto',
        continuity: 'C1',
        spanMode: 'auto',
        hasExplicitContinuity: false,
      },
      {
        u: 1,
        v: meta.defaultVal,
        handleMode: 'auto',
        continuity: 'C1',
        spanMode: 'auto',
        hasExplicitContinuity: false,
      },
    ];
  }

  // Apply env.mix directly to knot values and any explicit manual slopes
  const mixed: SanitizedKnot[] = rawSanitized.map((k) => ({
    u: k.u,
    v: clamp(lerp(meta.defaultVal, k.v, mix), meta.min, meta.max),
    slope: k.slope !== undefined ? k.slope * mix : undefined,
    outSlope: k.outSlope !== undefined ? k.outSlope * mix : undefined,
    handleMode: k.handleMode,
    continuity: k.continuity,
    spanMode: k.spanMode,
    hasExplicitContinuity: k.hasExplicitContinuity,
  }));

  // Ensure exact boundary knots at u = 0 and u = 1
  if (mixed[0].u > 1e-6) {
    mixed.unshift({
      u: 0,
      v: mixed[0].v,
      handleMode: 'auto',
      continuity: 'C1',
      spanMode: 'auto',
      hasExplicitContinuity: false,
    });
  } else {
    mixed[0].u = 0;
  }

  if (mixed[mixed.length - 1].u < 1 - 1e-6) {
    mixed.push({
      u: 1,
      v: mixed[mixed.length - 1].v,
      handleMode: 'auto',
      continuity: 'C1',
      spanMode: 'auto',
      hasExplicitContinuity: false,
    });
  } else {
    mixed[mixed.length - 1].u = 1;
  }

  if (mixed.length === 1) {
    mixed.push({
      u: 1,
      v: mixed[0].v,
      handleMode: 'auto',
      continuity: 'C1',
      spanMode: 'auto',
      hasExplicitContinuity: false,
    });
  }

  return mixed;
}

function buildStandaloneSolvedSegment(
  input: EnvelopeChainSegmentInput,
  sStartMm: number,
  prevExit?: ChannelBoundaryState,
): SolvedSegmentSpline {
  const channel = input.envelope.channel;
  const meta = ENVELOPE_CHANNEL_META[channel];
  const L = safeLengthMm(input.lengthMm);
  const knotsU = extractSegmentKnotsU(input.envelope).map((k) => ({ ...k }));

  const continuity = prevExit ? input.entryContinuity : 'none';

  if (prevExit && (continuity === 'C0' || continuity === 'C1')) {
    knotsU[0].v = clamp(prevExit.value, meta.min, meta.max);
    if (continuity === 'C0' && knotsU[0].handleMode === 'manual') {
      // Allow smooth adaptation from the newly matched C0 boundary
      knotsU[0].handleMode = 'auto';
      knotsU[0].slope = undefined;
      knotsU[0].outSlope = undefined;
    }
  }

  let clampedStartSlopePerMm: number | undefined;
  if (prevExit && continuity === 'C1') {
    clampedStartSlopePerMm = prevExit.slopePerMm;
  }

  const physKnots: PhysicalKnot[] = knotsU.map((k) => ({
    s: k.u * L,
    v: k.v,
    continuity: k.continuity,
    spanMode: k.spanMode,
    handleMode: k.handleMode,
    slopePerMm: k.slope !== undefined ? k.slope / L : undefined,
    outSlopePerMm: k.outSlope !== undefined ? k.outSlope / L : undefined,
  }));

  const compiled = compilePhysicalSpline(physKnots, { clampedStartSlopePerMm });
  const solvedKnots: SolvedSegmentKnot[] = [];

  for (let i = 0; i < knotsU.length; i++) {
    const k = knotsU[i];
    const slopePerMm =
      i === 0
        ? compiled.mRight[0]
        : i === knotsU.length - 1
          ? compiled.mLeft[i]
          : 0.5 * (compiled.mLeft[i] + compiled.mRight[i]);
    solvedKnots.push({
      sMm: k.u * L,
      u: k.u,
      value: k.v,
      slopePerMm,
      continuity: k.continuity,
      spanMode: k.spanMode,
      handleMode: k.handleMode,
    });
  }

  return {
    id: input.id,
    channel,
    lengthMm: L,
    sStartMm,
    sEndMm: sStartMm + L,
    entryContinuity: input.entryContinuity,
    pieces: compiled.pieces,
    knots: solvedKnots,
    sourceEnvelope: input.envelope,
  };
}

/**
 * Solves a contiguous `C2`-linked span of segments `[spanStart .. spanEnd]`
 * (`spanEnd > spanStart`) via the unified physical arc-length spline compiler,
 * enforcing exact tridiagonal `C2` continuity across linked segment junctions
 * while honoring any explicit per-knot `step` / `C0` / `C1` / `C2` or `spanMode`
 * overrides inside each segment.
 */
function buildC2SpanSolvedSegments(
  inputs: EnvelopeChainSegmentInput[],
  spanStart: number,
  spanEnd: number,
  segStartsMm: number[],
  prevExit?: ChannelBoundaryState,
): SolvedSegmentSpline[] {
  const channel = inputs[spanStart].envelope.channel;
  const meta = ENVELOPE_CHANNEL_META[channel];
  const spanCount = spanEnd - spanStart + 1;

  // Extract per-segment knots on [0, 1]
  const segKnotsU: SanitizedKnot[][] = [];
  const segLengths: number[] = [];
  for (let idx = 0; idx < spanCount; idx++) {
    const segInput = inputs[spanStart + idx];
    segKnotsU.push(extractSegmentKnotsU(segInput.envelope));
    segLengths.push(safeLengthMm(segInput.lengthMm));
  }

  // Assemble merged global arc-length knots, eliminating duplicate junction s values
  // and folding near-boundary interior knots to keep the tridiagonal system well-conditioned.
  const globalKnots: PhysicalKnot[] = [];
  const boundaryKnotIndices: number[] = [];

  for (let idx = 0; idx < spanCount; idx++) {
    const L = segLengths[idx];
    const sOffset = segStartsMm[spanStart + idx];
    const knots = segKnotsU[idx];
    const minInteriorGap = Math.max(1e-5, L * 1e-4);

    if (idx === 0) {
      let vStart = knots[0].v;
      const entryCont = prevExit ? inputs[spanStart].entryContinuity : 'none';
      if (prevExit && (entryCont === 'C0' || entryCont === 'C1')) {
        vStart = clamp(prevExit.value, meta.min, meta.max);
      }
      const k0 = knots[0];
      const useManual =
        !(prevExit && (entryCont === 'C0' || entryCont === 'C1')) &&
        k0.handleMode === 'manual';
      boundaryKnotIndices.push(globalKnots.length);
      globalKnots.push({
        s: sOffset,
        v: vStart,
        continuity:
          !k0.hasExplicitContinuity && k0.handleMode === 'auto' && k0.spanMode === 'auto'
            ? 'C2'
            : k0.continuity,
        spanMode: k0.spanMode,
        handleMode: useManual ? 'manual' : 'auto',
        slopePerMm:
          useManual && k0.slope !== undefined ? k0.slope / L : undefined,
        outSlopePerMm:
          useManual && k0.outSlope !== undefined ? k0.outSlope / L : undefined,
      });
    } else {
      // Merge segment idx-1 exit knot and segment idx entry knot at exact C2 junction sOffset
      const prevKnots = segKnotsU[idx - 1];
      const vBefore = prevKnots[prevKnots.length - 1].v;
      const vAfter = knots[0].v;
      const vMerged = clamp(0.5 * (vBefore + vAfter), meta.min, meta.max);
      boundaryKnotIndices.push(globalKnots.length);
      globalKnots.push({
        s: sOffset,
        v: vMerged,
        continuity: 'C2',
        spanMode: 'auto',
        handleMode: 'auto',
      });
    }

    // Add strictly interior knots of segment idx
    let lastPushedS = globalKnots[globalKnots.length - 1].s;
    const segEndGlobalS = sOffset + L;
    for (let j = 1; j < knots.length - 1; j++) {
      const k = knots[j];
      const sKnot = sOffset + k.u * L;
      if (
        sKnot - lastPushedS >= minInteriorGap &&
        segEndGlobalS - sKnot >= minInteriorGap
      ) {
        // Default unspecified auto interior knots inside a C2-linked chain to C2
        // (preserving exact backwards-compatible global C2 curves) while honoring
        // any explicit per-knot continuity / spanMode / manual handle override!
        const effectiveCont: KnotContinuity =
          !k.hasExplicitContinuity && k.handleMode === 'auto' && k.spanMode === 'auto'
            ? 'C2'
            : k.continuity;
        const effectiveHandleMode: 'auto' | 'manual' | 'corner' =
          effectiveCont === 'C2' ? 'auto' : k.handleMode;
        globalKnots.push({
          s: sKnot,
          v: k.v,
          continuity: effectiveCont,
          spanMode: k.spanMode,
          handleMode: effectiveHandleMode,
          slopePerMm:
            effectiveHandleMode === 'manual' && k.slope !== undefined
              ? k.slope / L
              : undefined,
          outSlopePerMm:
            effectiveHandleMode === 'manual' && k.outSlope !== undefined
              ? k.outSlope / L
              : undefined,
        });
        lastPushedS = sKnot;
      }
    }

    // Append final right-most boundary knot of the span
    if (idx === spanCount - 1) {
      const kLast = knots[knots.length - 1];
      boundaryKnotIndices.push(globalKnots.length);
      globalKnots.push({
        s: segEndGlobalS,
        v: kLast.v,
        continuity:
          !kLast.hasExplicitContinuity && kLast.handleMode === 'auto'
            ? 'C2'
            : kLast.continuity,
        spanMode: 'auto',
        handleMode: kLast.handleMode === 'manual' ? 'manual' : 'auto',
        slopePerMm:
          kLast.handleMode === 'manual' && kLast.slope !== undefined
            ? kLast.slope / L
            : undefined,
      });
    }
  }

  // Clamp left slope if this C2 span enters from a C1 junction
  const entryCont = prevExit ? inputs[spanStart].entryContinuity : 'none';
  const clampedLeftSlope =
    prevExit && entryCont === 'C1' ? prevExit.slopePerMm : undefined;

  const compiled = compilePhysicalSpline(globalKnots, {
    clampedStartSlopePerMm: clampedLeftSlope,
  });

  // Split solved global pieces back into per-segment local arc-length coordinates [0, L_k]
  const out: SolvedSegmentSpline[] = [];
  for (let idx = 0; idx < spanCount; idx++) {
    const segInput = inputs[spanStart + idx];
    const L = segLengths[idx];
    const sOffset = segStartsMm[spanStart + idx];
    const kStart = boundaryKnotIndices[idx];
    const kEnd = boundaryKnotIndices[idx + 1];

    const pieces: ArcLengthCubicPiece[] = [];
    const solvedKnots: SolvedSegmentKnot[] = [];

    for (let g = kStart; g < kEnd; g++) {
      const gp = compiled.pieces[g];
      pieces.push({
        sStartMm: gp.sStartMm - sOffset,
        sEndMm: gp.sEndMm - sOffset,
        a: gp.a,
        b: gp.b,
        c: gp.c,
        d: gp.d,
        ...(gp.isStep ? { isStep: true, stepEndValue: gp.stepEndValue } : {}),
      });
    }

    for (let g = kStart; g <= kEnd; g++) {
      const sLocal = clamp(globalKnots[g].s - sOffset, 0, L);
      const slopePerMm =
        g < kEnd
          ? compiled.mRight[g]
          : compiled.mLeft[g];
      solvedKnots.push({
        sMm: sLocal,
        u: L > 0 ? sLocal / L : 0,
        value: globalKnots[g].v,
        slopePerMm,
        continuity: globalKnots[g].continuity,
        spanMode: globalKnots[g].spanMode,
        handleMode: globalKnots[g].handleMode,
      });
    }

    out.push({
      id: segInput.id,
      channel,
      lengthMm: L,
      sStartMm: sOffset,
      sEndMm: sOffset + L,
      entryContinuity: segInput.entryContinuity,
      pieces,
      knots: solvedKnots,
      sourceEnvelope: segInput.envelope,
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Public Multi-Stroke Continuity & Evaluation API
// ---------------------------------------------------------------------------

/**
 * Solves cross-stroke parameter continuity (`none`, `C0`, `C1`, `C2`) across a
 * chain of strokes of arbitrary unequal physical lengths `[L_0, L_1, ...]` in
 * global physical arc-length coordinates `s in [0, sum L_k]`.
 */
export function enforceEnvelopeChainContinuity(
  segments: EnvelopeChainSegmentInput[],
): SolvedEnvelopeChain {
  if (segments.length === 0) {
    return {
      channel: 'width',
      totalLengthMm: 0,
      segments: [],
      junctions: [],
    };
  }

  const channel = segments[0].envelope.channel;
  const segStartsMm: number[] = [];
  let accumS = 0;
  for (let i = 0; i < segments.length; i++) {
    segStartsMm.push(accumS);
    accumS += safeLengthMm(segments[i].lengthMm);
  }
  const totalLengthMm = accumS;

  const solved: SolvedSegmentSpline[] = [];
  let cursor = 0;

  while (cursor < segments.length) {
    const prevExit =
      cursor > 0
        ? evaluateSolvedSegment(solved[cursor - 1], 1)
        : undefined;

    // Identify maximal contiguous C2-linked span starting at `cursor`
    let spanEnd = cursor;
    while (
      spanEnd + 1 < segments.length &&
      segments[spanEnd + 1].entryContinuity === 'C2'
    ) {
      spanEnd++;
    }

    if (spanEnd > cursor) {
      const spanSolved = buildC2SpanSolvedSegments(
        segments,
        cursor,
        spanEnd,
        segStartsMm,
        prevExit,
      );
      for (let j = 0; j < spanSolved.length; j++) {
        solved.push(spanSolved[j]);
      }
      cursor = spanEnd + 1;
    } else {
      solved.push(
        buildStandaloneSolvedSegment(
          segments[cursor],
          segStartsMm[cursor],
          prevExit,
        ),
      );
      cursor++;
    }
  }

  const junctions: JunctionContinuityReport[] = [];
  for (let k = 1; k < solved.length; k++) {
    const before = evaluateSolvedSegment(solved[k - 1], 1);
    const after = evaluateSolvedSegment(solved[k], 0);
    junctions.push({
      index: k,
      sMm: solved[k].sStartMm,
      requestedContinuity: segments[k].entryContinuity,
      valueBefore: before.value,
      valueAfter: after.value,
      deltaValue: after.value - before.value,
      slopeBeforePerMm: before.slopePerMm,
      slopeAfterPerMm: after.slopePerMm,
      deltaSlopePerMm: after.slopePerMm - before.slopePerMm,
      curvatureBeforePerMm2: before.curvaturePerMm2,
      curvatureAfterPerMm2: after.curvaturePerMm2,
      deltaCurvaturePerMm2: after.curvaturePerMm2 - before.curvaturePerMm2,
    });
  }

  return {
    channel,
    totalLengthMm,
    segments: solved,
    junctions,
  };
}

/**
 * Evaluates a solved arc-length segment spline at normalized position `u in [0, 1]`.
 */
export function evaluateSolvedSegment(
  seg: SolvedSegmentSpline,
  u: number,
  curvature?: number,
): ChannelBoundaryState {
  void curvature;
  const meta = ENVELOPE_CHANNEL_META[seg.channel];
  const pieces = seg.pieces;
  if (pieces.length === 0) {
    return { value: meta.defaultVal, slopePerMm: 0, curvaturePerMm2: 0 };
  }

  const clampedU = clamp(Number.isFinite(u) ? u : 0, 0, 1);
  const sLocal = clampedU * seg.lengthMm;

  const raw = evalCompiledPiecesAtS(pieces, sLocal, meta.defaultVal);
  return clampBoundaryState(
    raw.value,
    raw.slopePerMm,
    raw.curvaturePerMm2,
    meta,
  );
}

/**
 * Evaluates a solved multi-stroke envelope chain at global physical arc-length
 * `sMm in [0, chain.totalLengthMm]`.
 */
export function evaluateChainAtArcLength(
  chain: SolvedEnvelopeChain,
  sMm: number,
): { segmentIndex: number; segmentId: string; localU: number } & ChannelBoundaryState {
  const meta = ENVELOPE_CHANNEL_META[chain.channel];
  const segs = chain.segments;
  if (segs.length === 0) {
    return {
      segmentIndex: -1,
      segmentId: '',
      localU: 0,
      value: meta.defaultVal,
      slopePerMm: 0,
      curvaturePerMm2: 0,
    };
  }

  const s = clamp(
    Number.isFinite(sMm) ? sMm : 0,
    0,
    Math.max(0, chain.totalLengthMm),
  );

  // Half-open ownership [sStartMm, sEndMm) for non-final segments, closed for final segment
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (s < segs[mid].sEndMm) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }

  const seg = segs[lo];
  const localS = clamp(s - seg.sStartMm, 0, seg.lengthMm);
  const localU = seg.lengthMm > 0 ? clamp(localS / seg.lengthMm, 0, 1) : 0;
  const state = evaluateSolvedSegment(seg, localU);

  return {
    segmentIndex: lo,
    segmentId: seg.id,
    localU,
    ...state,
  };
}
