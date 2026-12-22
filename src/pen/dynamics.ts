import {
  ENVELOPE_CHANNEL_META,
  evaluateParamEnvelope,
  evaluateSolvedSegment,
  type EnvelopeChannelId,
  type ParamEnvelope,
  type SolvedSegmentSpline,
  type StrokeEnvelopeSet,
} from '../core/envelopes';
import { fbm1D, hashSeed, mulberry32 } from '../core/prng';
import type { KinematicsSample, PenParams, SpineSample } from '../core/types';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function unwrapAngleNear(angleRad: number, referenceRad: number): number {
  return referenceRad + shortestAngleDelta(referenceRad, angleRad);
}

/**
 * Normalized logistic S-curve mapping [0, 1] -> [0, 1] with delicate low-pressure
 * sensitivity, steep mid-pressure bloom around `center`, and bend saturation near 1.
 */
function logisticSCurve(x: number, steepness = 7.2, center = 0.5): number {
  const s = (v: number) => 1 / (1 + Math.exp(-steepness * (v - center)));
  const s0 = s(0);
  const s1 = s(1);
  const span = Math.max(1e-6, s1 - s0);
  return clamp((s(clamp(x, 0, 1)) - s0) / span, 0, 1);
}

function sampleWidthOverride(
  profile: Array<{ u: number; widthMm: number }>,
  u: number
): number {
  if (profile.length === 1) return profile[0].widthMm;
  const sorted =
    profile.length <= 8
      ? [...profile].sort((a, b) => a.u - b.u)
      : profile;
  if (u <= sorted[0].u) return sorted[0].widthMm;
  const last = sorted[sorted.length - 1];
  if (u >= last.u) return last.widthMm;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (u >= a.u && u <= b.u) {
      const span = Math.max(1e-6, b.u - a.u);
      return lerp(a.widthMm, b.widthMm, (u - a.u) / span);
    }
  }
  return last.widthMm;
}

export interface InternalKinematicsSample extends KinematicsSample {
  __widthOverrideMm?: number;
  /** 0..1: how far the hand has lifted here on its way into or out of a sharp reversal. */
  __cuspLift?: number;
  __tiltEnvelopeActive?: boolean;
  __azimuthEnvelopeRad?: number;
}

/**
 * Computes per-sample contact patch width scaling driven by pen elevation tilt.
 * Preserves nominal strokes (within ±0.14 rad synthetic micro-wobble) identically,
 * while responding smoothly and continuously whenever a tilt envelope or stylus
 * elevation sweep flattens or steepens the barrel along the arc.
 */
export function getEnvelopeTiltScale(
  sample: KinematicsSample,
  baseElevationRad: number,
  sensitivity = 1.35,
): number {
  const internal = sample as InternalKinematicsSample;
  const delta = baseElevationRad - sample.tilt;
  if (internal.__tiltEnvelopeActive) {
    return clamp(1 + delta * sensitivity, 0.55, 2.3);
  }
  const absDelta = Math.abs(delta);
  if (absDelta <= 0.14) return 1;
  const effectiveDelta = Math.sign(delta) * (absDelta - 0.14);
  return clamp(1 + effectiveDelta * sensitivity, 0.55, 2.3);
}

/**
 * Returns whether an explicit tilt envelope modulated this sample.
 */
export function hasTiltEnvelope(sample: KinematicsSample): boolean {
  return Boolean((sample as InternalKinematicsSample).__tiltEnvelopeActive);
}

/**
 * Returns the explicit azimuth-envelope rotation delta in radians (0 when no azimuth
 * envelope is active so fixed-angle calligraphy presets remain bit-identical).
 */
export function getEnvelopeAzimuthDeltaRad(sample: KinematicsSample): number {
  return (sample as InternalKinematicsSample).__azimuthEnvelopeRad ?? 0;
}

interface ActiveChannelEval {
  value: number;
  mix: number;
  fromSolved: boolean;
}

function evalActiveEnvelopeChannel(
  channel: EnvelopeChannelId,
  envelopes: StrokeEnvelopeSet | undefined,
  solvedSplines: Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>> | undefined,
  u: number,
  totalLengthMm: number,
  curvature: number,
): ActiveChannelEval | null {
  const solved = solvedSplines?.[channel];
  const env: ParamEnvelope | undefined = envelopes?.channels?.[channel];
  if (!solved && !env) return null;

  const rawMix = env?.mix ?? solved?.sourceEnvelope.mix ?? 1;
  const mix = Number.isFinite(rawMix) ? clamp(rawMix, 0, 1) : 1;
  if (mix <= 1e-6) return null;

  if (solved) {
    const st = evaluateSolvedSegment(solved, u, curvature);
    return { value: st.value, mix, fromSolved: true };
  }

  // For standalone non-width channels, evaluate the unmixed target curve so `lerp(baseline, val, mix)`
  // blends linearly without double-applying `mix`. For `width`, defaultVal is 1.0 so both match.
  const evalEnv =
    channel === 'width' ? env! : { ...env!, mix: 1 };
  const st = evaluateParamEnvelope(evalEnv, u, totalLengthMm, curvature);
  return { value: st.value, mix, fromSolved: false };
}

export type KinematicLandmarkKind =
  | 'start'
  | 'end'
  | 'bend'
  | 'inflection'
  | 'cusp';

/** Length in mm on each side of a sharp reversal over which the hand lifts, when the pen does not say. */
export const DEFAULT_CUSP_LIFT_SPAN_MM = 3;
/** Landmark strength (turn of about 30 degrees) below which a corner is not a reversal and the hand stays down. */
const CUSP_LIFT_FROM_STRENGTH = 0.6;
/** Landmark strength (turn of about 70 degrees) from which the hand lifts fully. */
const CUSP_LIFT_FULL_STRENGTH = 1.4;
/** Lightest touch at the tip of a reversal: the pen still marks, as thin as it can. */
const CUSP_LIFT_FLOOR_PRESSURE = 0.02;
/**
 * Shape of the thinning toward the tip: 2 gives a straight-sided point at the tip that
 * joins the full line without a shoulder (1 would be a wedge with a kink where it starts).
 */
const CUSP_LIFT_TIP_SHAPE = 2;

export interface KinematicLandmark {
  index: number;
  u: number;
  s: number;
  kind: KinematicLandmarkKind;
  strength: number;
}

interface LognormalPulse {
  t0: number;
  tauMode: number;
  sigma: number;
  amp: number;
}

function signedTangentAngleDiff(
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}

function landmarkPriority(kind: KinematicLandmarkKind): number {
  switch (kind) {
    case 'start':
    case 'end':
      return 4;
    case 'cusp':
      return 3;
    case 'bend':
      return 2;
    case 'inflection':
      return 1;
  }
}

/**
 * Detects real geometric sub-stroke segmentation events along a sampled spine:
 * - Sharp tangent reversals / corners (`cusp`)
 * - Sharp curvature local maxima (`bend`, |kappa| peaks above threshold)
 * - Curvature zero-crossings between curved lobes (`inflection`)
 */
export function detectKinematicLandmarks(
  samples: SpineSample[]
): KinematicLandmark[] {
  const n = samples.length;
  if (n === 0) return [];
  const totalLen = Math.max(1e-4, samples[n - 1].s);
  if (n < 4 || totalLen < 1.5) {
    return [
      { index: 0, u: 0, s: 0, kind: 'start', strength: 1 },
      { index: n - 1, u: 1, s: totalLen, kind: 'end', strength: 1 },
    ];
  }

  // 5-tap binomial smoothed signed & absolute curvature
  const smoothKappa = new Float64Array(n);
  const smoothAbsKappa = new Float64Array(n);
  const stepTurnRad = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    let wSum = 0;
    let kSigned = 0;
    let kAbs = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const w = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      kSigned += samples[idx].curvature * w;
      kAbs += Math.abs(samples[idx].curvature) * w;
      wSum += w;
    }
    smoothKappa[i] = kSigned / wSum;
    smoothAbsKappa[i] = kAbs / wSum;

    if (i > 0) {
      const prev = samples[i - 1].tangent;
      const curr = samples[i].tangent;
      stepTurnRad[i] = Math.abs(
        signedTangentAngleDiff(prev.x, prev.y, curr.x, curr.y)
      );
    }
  }

  const avgStepMm = Math.max(0.05, totalLen / Math.max(1, n - 1));
  const lobeWindow = clamp(Math.round(3.8 / avgStepMm), 4, 24);
  const candidates: KinematicLandmark[] = [];

  for (let i = 1; i < n - 1; i++) {
    const s = samples[i].s;
    const u = clamp(samples[i].u, 0, 1);

    // 1. Sharp tangent reversals / cusps (single-step corner or tight 3-sample reversal)
    const localTurn3 =
      stepTurnRad[i] +
      (i + 1 < n ? stepTurnRad[i + 1] : 0) * 0.5 +
      (i - 1 >= 0 ? stepTurnRad[i - 1] : 0) * 0.5;
    if (
      (stepTurnRad[i] > 0.36 || localTurn3 > 1.05) &&
      stepTurnRad[i] >= stepTurnRad[Math.max(0, i - 1)] &&
      stepTurnRad[i] >= stepTurnRad[Math.min(n - 1, i + 1)]
    ) {
      candidates.push({
        index: i,
        u,
        s,
        kind: 'cusp',
        strength: clamp(Math.max(stepTurnRad[i] / 0.85, localTurn3 / 1.4), 0.5, 1.5),
      });
      continue;
    }

    // 2. Curvature local maxima (tight bends where hand brakes into apex)
    const ka = smoothAbsKappa[i];
    if (ka > 0.22) {
      let isPeak = true;
      let strictlyGreater = false;
      for (let d = -2; d <= 2; d++) {
        if (d === 0) continue;
        const j = clamp(i + d, 0, n - 1);
        if (smoothAbsKappa[j] > ka + 1e-6) {
          isPeak = false;
          break;
        }
        if (ka > smoothAbsKappa[j] + 1e-5) {
          strictlyGreater = true;
        }
      }
      if (isPeak && strictlyGreater) {
        candidates.push({
          index: i,
          u,
          s,
          kind: 'bend',
          strength: clamp(ka / 0.9, 0.35, 1.5),
        });
      }
    }

    // 3. Curvature zero-crossings (inflection points between opposing curved lobes)
    const kPrev = smoothKappa[i - 1];
    const kCurr = smoothKappa[i];
    if ((kPrev > 1e-4 && kCurr <= 0) || (kPrev < -1e-4 && kCurr >= 0)) {
      let prevPeak = 0;
      for (let j = Math.max(0, i - lobeWindow); j < i; j++) {
        if (Math.sign(smoothKappa[j]) === Math.sign(kPrev)) {
          prevPeak = Math.max(prevPeak, Math.abs(smoothKappa[j]));
        }
      }
      let nextPeak = 0;
      const nextSign = -Math.sign(kPrev);
      for (let j = i; j <= Math.min(n - 1, i + lobeWindow); j++) {
        if (Math.sign(smoothKappa[j]) === nextSign) {
          nextPeak = Math.max(nextPeak, Math.abs(smoothKappa[j]));
        }
      }
      if (prevPeak >= 0.05 && nextPeak >= 0.05) {
        const denom = Math.abs(kPrev - kCurr);
        const frac = denom > 1e-7 ? clamp(Math.abs(kPrev) / denom, 0, 1) : 0.5;
        const sCross = lerp(samples[i - 1].s, s, frac);
        const uCross = clamp(sCross / totalLen, 0, 1);
        candidates.push({
          index: i,
          u: uCross,
          s: sCross,
          kind: 'inflection',
          strength: clamp(Math.min(prevPeak, nextPeak) * 2.4, 0.25, 1.0),
        });
      }
    }
  }

  // Merge interior landmarks that sit too close together, prioritizing cusp > bend > inflection
  const edgeMarginMm = Math.min(2.2, totalLen * 0.09);
  const minGapMm = Math.max(1.8, Math.min(4.2, totalLen * 0.055));
  const filtered = candidates
    .filter((lm) => lm.s >= edgeMarginMm && totalLen - lm.s >= edgeMarginMm)
    .sort((a, b) => a.s - b.s);

  const merged: KinematicLandmark[] = [];
  for (let i = 0; i < filtered.length; i++) {
    const lm = filtered[i];
    if (merged.length === 0) {
      merged.push(lm);
      continue;
    }
    const prev = merged[merged.length - 1];
    if (lm.s - prev.s < minGapMm) {
      const pCurr = landmarkPriority(lm.kind);
      const pPrev = landmarkPriority(prev.kind);
      if (pCurr > pPrev || (pCurr === pPrev && lm.strength > prev.strength)) {
        merged[merged.length - 1] = lm;
      }
    } else {
      merged.push(lm);
    }
  }

  // Assemble full chain [start, ...interior, end]
  const rawChain: KinematicLandmark[] = [
    { index: 0, u: 0, s: 0, kind: 'start', strength: 1 },
    ...merged,
    { index: n - 1, u: 1, s: totalLen, kind: 'end', strength: 1 },
  ];

  // Subdivide very long straight/featureless spans (> 28 mm) into comfortable ballistic reaches
  const finalChain: KinematicLandmark[] = [rawChain[0]];
  const maxSpanMm = 28;
  for (let i = 0; i < rawChain.length - 1; i++) {
    const a = rawChain[i];
    const b = rawChain[i + 1];
    const spanMm = b.s - a.s;
    if (spanMm > maxSpanMm) {
      const splits = clamp(Math.ceil(spanMm / 22), 2, 4);
      for (let k = 1; k < splits; k++) {
        const t = k / splits;
        const sSplit = lerp(a.s, b.s, t);
        const uSplit = clamp(sSplit / totalLen, 0, 1);
        finalChain.push({
          index: clamp(Math.round(lerp(a.index, b.index, t)), 1, n - 2),
          u: uSplit,
          s: sSplit,
          kind: 'inflection',
          strength: 0.2,
        });
      }
    }
    finalChain.push(b);
  }

  // Cap extreme landmark counts on very long spirals while preserving strongest features
  if (finalChain.length > 15) {
    const interior = finalChain.slice(1, -1);
    interior.sort(
      (a, b) =>
        landmarkPriority(b.kind) * 10 +
        b.strength -
        (landmarkPriority(a.kind) * 10 + a.strength)
    );
    const kept = interior.slice(0, 13).sort((a, b) => a.s - b.s);
    return [finalChain[0], ...kept, finalChain[finalChain.length - 1]];
  }

  return finalChain;
}

function buildCurvatureAnchoredPulses(
  landmarks: KinematicLandmark[],
  seed: number
): LognormalPulse[] {
  const rng = mulberry32(seed ^ 0x517cc1b7);
  const pulses: LognormalPulse[] = [];

  for (let j = 0; j < landmarks.length - 1; j++) {
    const a = landmarks[j];
    const b = landmarks[j + 1];
    const du = Math.max(0.025, b.u - a.u);
    const dsMm = Math.max(0.5, b.s - a.s);

    // Anticipatory overlap depends on the landmark type:
    // smooth inflections blend gracefully; bends & cusps brake cleanly before launching.
    let leadFrac: number;
    if (a.kind === 'start') {
      leadFrac = 0.14 + rng() * 0.05;
    } else if (a.kind === 'inflection') {
      leadFrac = 0.26 + rng() * 0.08;
    } else if (a.kind === 'bend') {
      leadFrac = 0.05 + rng() * 0.04;
    } else {
      // cusp / sharp reversal
      leadFrac = 0.015 + rng() * 0.02;
    }

    const boundedByBrake =
      a.kind === 'bend' ||
      a.kind === 'cusp' ||
      b.kind === 'bend' ||
      b.kind === 'cusp';

    // Mode peaks cleanly inside the sub-stroke sweep
    const modeFrac =
      a.kind === 'cusp' || a.kind === 'bend'
        ? 0.48 + rng() * 0.08
        : b.kind === 'cusp' || b.kind === 'bend'
          ? 0.41 + rng() * 0.07
          : 0.45 + rng() * 0.08;

    const lead = du * leadFrac;
    const t0 = a.u - lead;
    const uPeak = a.u + du * modeFrac;
    const tauMode = Math.max(0.015, uPeak - t0);

    // Tighter sigma around bends/cusps guarantees deep velocity decay into corners
    const sigma = boundedByBrake
      ? 0.30 + rng() * 0.06
      : 0.37 + rng() * 0.08;

    // Fitts-like motor scaling: longer uninterrupted sweeps achieve higher peak velocity
    const reachScale = 0.78 + 0.30 * smoothstep(2.5, 22.0, dsMm);
    const amp = clamp(reachScale + (rng() - 0.5) * 0.14, 0.65, 1.18);

    pulses.push({
      t0,
      tauMode,
      sigma,
      amp,
    });
  }

  return pulses;
}

function evalPulses(pulses: LognormalPulse[], u: number): number {
  let sum = 0;
  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    const tau = u - p.t0;
    if (tau <= 1e-4) continue;
    const ratio = Math.log(tau / p.tauMode);
    const val = Math.exp(-(ratio * ratio) / (2 * p.sigma * p.sigma));
    sum += val * p.amp;
  }
  return clamp(sum, 0, 1.45);
}

/**
 * The same line travelled the other way: last point first, tangent and left normal
 * turned round, curvature with the opposite sign. Positions do not move.
 *
 * `evaluateStrokeGeometry` calls it once, before any pen, for a stroke with
 * `direction: -1` ("Verso: indietro"): attack, tail, ink running out and every other
 * thing a pen does along the way then follow the hand (lista unica 163 / G42).
 */
export function reverseSpineSamples(samples: SpineSample[]): SpineSample[] {
  const n = samples.length;
  if (n === 0) return [];
  const total = samples[n - 1].s;
  const out: SpineSample[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const src = samples[n - 1 - i];
    out[i] = {
      s: total - src.s,
      u: 1 - src.u,
      pos: { x: src.pos.x, y: src.pos.y },
      tangent: { x: -src.tangent.x, y: -src.tangent.y },
      normal: { x: -src.normal.x, y: -src.normal.y },
      curvature: -src.curvature,
    };
  }
  // Exact ends, free of rounding
  out[0].s = 0;
  out[0].u = 0;
  out[n - 1].u = 1;
  return out;
}

export interface SynthesizeKinematicsOptions {
  /**
   * The samples run against the line as it was drawn in the editor (`direction: -1`).
   * Graphs along the line (width profile, parameter envelopes, solved splines) are
   * then read at `1 - u`, so that what Gio placed at a point of the line stays at
   * that point; only what the pen does by itself follows the hand.
   */
  lineReversed?: boolean;
}

export interface RecordedStylusTelemetry {
  pressures?: number[];
  tilts?: number[];
}

function sampleSeriesLinear(values: readonly number[], u: number): number {
  if (values.length === 0) return 0.5;
  if (values.length === 1) return values[0];
  const f = clamp(u, 0, 1) * (values.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(values.length - 1, i0 + 1);
  return lerp(values[i0], values[i1], f - i0);
}

/**
 * Synthesizes physically inspired hand kinematics along a sampled stroke spine:
 * - Curvature-anchored Plamondon sigma-lognormal ballistic velocity pulses
 *   segmented at actual curvature peaks, inflections, and tangent reversals
 * - 2/3 Power-Law curvature deceleration + discrete corner braking
 * - Attack dwell / exit flick vs pause profiles
 * - Downstroke vs upstroke directional pressure modulation (y-up space)
 * - Low-frequency human fBm pressure micro-variation
 * - Optional real stylus pressure & tilt elevation telemetry (e.g. Apple Pencil)
 */
export function synthesizeKinematics(
  samples: SpineSample[],
  params: PenParams,
  seed: number | string,
  widthOverride?: Array<{ u: number; widthMm: number }>,
  recorded?: RecordedStylusTelemetry,
  envelopes?: StrokeEnvelopeSet,
  solvedSplines?: Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>,
  options?: SynthesizeKinematicsOptions,
): KinematicsSample[] {
  const n = samples.length;
  if (n === 0) return [];
  const lineReversed = options?.lineReversed === true;

  const baseSeed = hashSeed(seed);
  const totalLen = Math.max(1e-4, samples[n - 1].s);
  const landmarks = detectKinematicLandmarks(samples);
  const pulses = buildCurvatureAnchoredPulses(landmarks, baseSeed);
  const kCoeff = 2.6;

  // Smooth absolute curvature across a 5-tap window + discrete angular corner turns
  const smoothAbsKappa = new Float64Array(n);
  const localTurnRad = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let wSum = 0;
    let kSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const w = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      kSum += Math.abs(samples[idx].curvature) * w;
      wSum += w;
    }
    smoothAbsKappa[i] = kSum / wSum;

    if (i > 0 && i < n - 1) {
      const prevT = samples[i - 1].tangent;
      const nextT = samples[i + 1].tangent;
      localTurnRad[i] = Math.abs(
        signedTangentAngleDiff(prevT.x, prevT.y, nextT.x, nextT.y)
      );
    }
  }

  // Sharp reversals where the hand lifts: a brush closes the first gesture to a point and
  // starts the second from a point (lista 105). Only true reversals count, gentle corners do not.
  const cuspLiftAmount = clamp(params.cuspLift ?? 0, 0, 1);
  const cuspLiftSpanMm = Math.max(0.05, params.cuspLiftSpanMm ?? DEFAULT_CUSP_LIFT_SPAN_MM);
  const liftCusps: Array<{ s: number; weight: number }> = [];
  if (cuspLiftAmount > 0) {
    for (const landmark of landmarks) {
      if (landmark.kind !== 'cusp') continue;
      const weight = smoothstep(CUSP_LIFT_FROM_STRENGTH, CUSP_LIFT_FULL_STRENGTH, landmark.strength);
      if (weight > 0) liftCusps.push({ s: landmark.s, weight });
    }
  }

  const out: InternalKinematicsSample[] = new Array(n);
  const isFlick = params.capStyle === 'taper-flick';
  const isDwellPool = params.capStyle === 'dwell-pool';
  const baseElevation =
    params.strategy === 's3-woody-dry-side'
      ? 0.36
      : params.strategy === 's5-broad-nib' || params.strategy === 's5-architect-nib'
        ? 0.78
        : 1.12;

  const hasRecordedPressures = Boolean(
    recorded?.pressures && recorded.pressures.length >= 2
  );
  const hasRecordedTilts = Boolean(
    recorded?.tilts && recorded.tilts.length >= 2
  );
  const hasEnvelopes = Boolean(envelopes || solvedSplines);
  let prevAzimuth: number | null = null;

  for (let i = 0; i < n; i++) {
    const sample = samples[i];
    const u = clamp(sample.u, 0, 1);
    // Where this sample sits on the line as authored (see `lineReversed`).
    const uLine = lineReversed ? 1 - u : u;
    const s = sample.s;

    // 1. 2/3 power-law curvature deceleration + discrete corner braking
    const curvFactor = 1 / Math.cbrt(1 + kCoeff * smoothAbsKappa[i]);
    const cuspBrake =
      localTurnRad[i] > 0.28
        ? 1 / (1 + 1.45 * (localTurnRad[i] - 0.28))
        : 1;

    // 2. Curvature-anchored Plamondon sigma-lognormal ballistic sub-stroke envelope
    const pulseEnv = evalPulses(pulses, u);
    const ballisticBase = 0.28 + 0.98 * pulseEnv;

    // 3. Attack & Exit velocity/dwell shaping
    const attackSpanMm = Math.min(3.5, totalLen * 0.22);
    const exitSpanMm = Math.min(4.2, totalLen * 0.26);
    const distFromEnd = Math.max(0, totalLen - s);

    const dwellStartRaw =
      Math.exp(-s / Math.max(0.6, attackSpanMm * 0.48)) *
      (isDwellPool ? 0.95 : isFlick ? 0.35 : 0.65) *
      clamp(0.45 + params.dwellPoolFactor * 1.4, 0.2, 1.0);

    const dwellEndRaw = isFlick
      ? 0.04 * Math.exp(-distFromEnd / 1.0)
      : Math.exp(-distFromEnd / Math.max(0.6, exitSpanMm * 0.48)) *
        (isDwellPool ? 1.0 : 0.55) *
        clamp(0.35 + params.dwellPoolFactor * 1.5, 0.15, 1.0);

    const dwellStart = clamp(dwellStartRaw, 0, 1);
    const dwellEnd = clamp(dwellEndRaw, 0, 1);

    // Entry deceleration if dwelling; exit acceleration for flick vs braking for dwell-pool
    const attackSpeedMod = isDwellPool
      ? lerp(0.32, 1.0, smoothstep(0, 0.14, u))
      : lerp(0.58, 1.0, smoothstep(0, 0.09, u));

    const exitSpeedMod = isFlick
      ? lerp(1.0, 1.52, smoothstep(0.72, 1.0, u))
      : isDwellPool
        ? lerp(1.0, 0.28, smoothstep(0.84, 1.0, u))
        : lerp(1.0, 0.72, smoothstep(0.88, 1.0, u));

    const speedNoise = 1 + 0.075 * fbm1D(s * 0.09, baseSeed ^ 0x2c1b3c6d, 2);
    let speed = clamp(
      curvFactor *
        cuspBrake *
        ballisticBase *
        attackSpeedMod *
        exitSpeedMod *
        speedNoise,
      0.15,
      2.05
    );

    if (hasEnvelopes) {
      const speedEval = evalActiveEnvelopeChannel(
        'speed',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (speedEval) {
        speed = clamp(lerp(speed, speedEval.value, speedEval.mix), 0.15, 2.05);
      }
    }

    // 4. Directional pressure (y-up: going DOWN -y increases pressure; going UP +y lightens)
    const downness = -sample.tangent.y; // +1 straight down, -1 straight up
    const dirWeight =
      params.category === 'nib' || params.category === 'brush' ? 0.32 : 0.14;
    const directionalPressure = downness * dirWeight;

    // Slower segments naturally permit slightly higher ink pressure
    const speedPressure = (0.95 - clamp(speed, 0.2, 2.0)) * 0.12;
    const microVar = 0.085 * fbm1D(s * 0.12, baseSeed ^ 0x9e3779b9, 3);

    // Attack / exit pressure shaping
    const attackPress = isFlick
      ? lerp(0.45, 1.0, smoothstep(0, 0.08, u))
      : isDwellPool
        ? lerp(1.08, 1.0, smoothstep(0, 0.1, u))
        : lerp(0.78, 1.0, smoothstep(0, 0.06, u));
    const exitPress = isFlick
      ? lerp(1.0, 0.08, Math.pow(smoothstep(0.68, 1.0, u), 1.1))
      : isDwellPool
        ? lerp(1.0, 1.12, smoothstep(0.85, 1.0, u))
        : lerp(1.0, 0.72, smoothstep(0.9, 1.0, u));

    const basePressure = 0.56 + directionalPressure + speedPressure + microVar;
    let pressure = clamp(basePressure * attackPress * exitPress, 0.04, 1.0);

    // The hand lifts into a sharp reversal and comes back down after it: the first gesture closes
    // to a point and the second starts from a point. A real pen's own pressure, an authored width
    // and the pressure graph, read just below, have the last word.
    let cuspLiftHere = 0;
    if (liftCusps.length > 0 && !hasRecordedPressures && !(widthOverride && widthOverride.length > 0)) {
      for (const cusp of liftCusps) {
        const near = 1 - Math.abs(s - cusp.s) / cuspLiftSpanMm;
        if (near > 0) {
          cuspLiftHere = Math.max(cuspLiftHere, cusp.weight * Math.pow(near, CUSP_LIFT_TIP_SHAPE));
        }
      }
      cuspLiftHere *= cuspLiftAmount;
      if (cuspLiftHere > 0) {
        pressure = Math.max(CUSP_LIFT_FLOOR_PRESSURE, pressure * (1 - cuspLiftHere));
      }
    }

    if (hasRecordedPressures && recorded?.pressures) {
      const recP = clamp(sampleSeriesLinear(recorded.pressures, u), 0.03, 1.0);
      pressure = lerp(pressure, recP, 0.92);
    }

    let widthOverrideMm: number | undefined;
    if (widthOverride && widthOverride.length > 0) {
      widthOverrideMm = Math.max(0.02, sampleWidthOverride(widthOverride, uLine));
      const span = Math.max(0.05, params.maxWidthMm - params.minWidthMm);
      const mapped = clamp((widthOverrideMm - params.minWidthMm) / span, 0.04, 1.0);
      pressure = lerp(pressure, mapped, 0.85);
    }

    const tangentAngle = Math.atan2(sample.tangent.y, sample.tangent.x);
    let tilt = clamp(
      baseElevation +
        0.08 * downness +
        0.05 * fbm1D(s * 0.06, baseSeed ^ 0x4a51e29, 2),
      0.22,
      Math.PI * 0.48
    );
    if (hasRecordedTilts && recorded?.tilts) {
      const recTilt = sampleSeriesLinear(recorded.tilts, u);
      if (Number.isFinite(recTilt)) {
        tilt = clamp(recTilt, 0.16, Math.PI * 0.49);
      }
    }
    let azimuth =
      tangentAngle -
      Math.PI * 0.62 +
      0.12 * fbm1D(s * 0.05, baseSeed ^ 0x7f4a7c15, 2);

    let widthScale: number | undefined;
    let wetness: number | undefined;
    let tiltEnvelopeActive = false;
    let azimuthEnvelopeRad: number | undefined;

    if (hasEnvelopes) {
      const pressEval = evalActiveEnvelopeChannel(
        'pressure',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (pressEval) {
        pressure = clamp(
          lerp(pressure, clamp(pressEval.value, 0, 1), pressEval.mix),
          0.02,
          1.0,
        );
        cuspLiftHere *= 1 - clamp(pressEval.mix, 0, 1);
      }

      const tiltEval = evalActiveEnvelopeChannel(
        'tilt',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (tiltEval) {
        const targetTiltRad = clamp(
          (tiltEval.value * Math.PI) / 180,
          0.16,
          Math.PI * 0.49,
        );
        tilt = clamp(lerp(tilt, targetTiltRad, tiltEval.mix), 0.16, Math.PI * 0.49);
        tiltEnvelopeActive = true;
      }

      const azEval = evalActiveEnvelopeChannel(
        'azimuth',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (azEval) {
        const targetAzRad = (azEval.value * Math.PI) / 180;
        if (azEval.mix >= 0.999) {
          azimuth = targetAzRad;
        } else {
          azimuth = azimuth + shortestAngleDelta(azimuth, targetAzRad) * azEval.mix;
        }
        if (prevAzimuth !== null) {
          azimuth = unwrapAngleNear(azimuth, prevAzimuth);
        }
        prevAzimuth = azimuth;
        azimuthEnvelopeRad = azEval.fromSolved
          ? targetAzRad
          : targetAzRad * azEval.mix;
      }

      const widthEval = evalActiveEnvelopeChannel(
        'width',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (widthEval) {
        widthScale = clamp(widthEval.value, 0.05, 8.0);
      }

      const wetEval = evalActiveEnvelopeChannel(
        'wetness',
        envelopes,
        solvedSplines,
        uLine,
        totalLen,
        sample.curvature,
      );
      if (wetEval) {
        const baseWet = clamp(
          Number.isFinite(params.wetWaterAmount)
            ? params.wetWaterAmount
            : ENVELOPE_CHANNEL_META.wetness.defaultVal,
          0,
          3.0,
        );
        wetness = clamp(
          lerp(baseWet, clamp(wetEval.value, 0, 3.0), wetEval.mix),
          0,
          3.0,
        );
      }
    }

    const record: InternalKinematicsSample = {
      ...sample,
      speed,
      pressure,
      tilt,
      azimuth,
      dwellStart,
      dwellEnd,
    };
    if (widthOverrideMm !== undefined) {
      record.__widthOverrideMm = widthOverrideMm;
    }
    if (cuspLiftHere > 0) {
      record.__cuspLift = cuspLiftHere;
    }
    if (widthScale !== undefined) {
      record.widthScale = widthScale;
    }
    if (wetness !== undefined) {
      record.wetness = wetness;
    }
    if (tiltEnvelopeActive) {
      record.__tiltEnvelopeActive = true;
    }
    if (azimuthEnvelopeRad !== undefined) {
      record.__azimuthEnvelopeRad = azimuthEnvelopeRad;
    }
    out[i] = record;
  }

  return out;
}

/**
 * How far the hand has lifted at this sample on its way into or out of a sharp reversal
 * (0 = fully down, 1 = only the finest tip touches). For pens that make their own width.
 */
export function getCuspLift(sample: KinematicsSample): number {
  const lift = (sample as InternalKinematicsSample).__cuspLift;
  return lift !== undefined && Number.isFinite(lift) ? clamp(lift, 0, 1) : 0;
}

/**
 * Computes physical stroke width in mm from kinematic state and pen parameters,
 * using instrument-specific nonlinear pressure transfer curves:
 * - `brush`: logistic S-curve (delicate tip toe, steep mid-bloom, bend saturation)
 * - `nib`: crisp super-linear tine spread (`min + (max - min) * eff^1.45`)
 * - `fineliner`: stiff linear micro-response tightly clustered near `baseWidthMm`
 */
export function computeStrokeWidthMm(
  sample: KinematicsSample,
  params: PenParams
): number {
  const internal = sample as InternalKinematicsSample;
  const p = clamp(sample.pressure, 0, 1);
  const rawSens = Number.isFinite(params.pressureSensitivity)
    ? Math.max(0, params.pressureSensitivity)
    : 0.4;
  // In calibrated regime [0, 1], behavior matches standard [0, 1]; > 1 amplifies variance cleanly in Break mode
  const sens = Math.min(rawSens, 1.0);
  const sensBoost = rawSens > 1.0 ? 1 + (rawSens - 1.0) * 0.85 : 1.0;

  let width: number;
  if (internal.__widthOverrideMm !== undefined) {
    width = internal.__widthOverrideMm;
  } else if (params.category === 'brush') {
    // Logistic S-curve: delicate low-pressure tip, steep mid bloom, bend saturation near maxWidthMm
    const sig = logisticSCurve(p, 7.2, 0.5);
    const sWidth = lerp(params.minWidthMm, params.maxWidthMm, sig);
    width = lerp(params.baseWidthMm, sWidth, sens) * (rawSens > 1.0 ? lerp(0.55, 1.65, sig) * sensBoost : 1);
  } else if (params.category === 'nib') {
    // Crisp quadratic tine spread curve
    const eff = clamp(lerp(0.5, p, sens), 0, 1);
    const span = params.maxWidthMm - params.minWidthMm;
    width = params.minWidthMm + span * Math.pow(eff, 1.45) * sensBoost;
  } else if (params.category === 'fineliner') {
    // Stiff linear micro-response in normal regime; amplifies above 1.0 in Break-the-Pen mode
    const stiffResp = rawSens <= 1.0 ? clamp(sens * 0.45, 0, 0.35) : clamp(rawSens * 0.45, 0, 2.2);
    const delta = (p - 0.5) * 2 * stiffResp;
    width =
      delta >= 0
        ? lerp(params.baseWidthMm, params.maxWidthMm, delta)
        : lerp(params.baseWidthMm, params.minWidthMm, -delta);
  } else {
    if (p >= 0.5) {
      const t = (p - 0.5) * 2;
      width = lerp(params.baseWidthMm, params.maxWidthMm, t * sens * sensBoost);
    } else {
      const t = (0.5 - p) * 2;
      width = lerp(params.baseWidthMm, params.minWidthMm, t * sens * sensBoost);
    }
  }

  // Speed thinning: rapid hand movement deposits a narrower line (supports extreme Break values)
  const rawThin = Number.isFinite(params.speedThinning) ? Math.max(0, params.speedThinning) : 0;
  const speedExcess = Math.max(0, sample.speed - 0.72);
  const speedScale = 1 / (1 + rawThin * speedExcess * 0.52);
  width *= speedScale;

  // Dwell pooling: pausing at entry or exit widens the ink pool
  const rawDwell = Number.isFinite(params.dwellPoolFactor) ? Math.max(0, params.dwellPoolFactor) : 0;
  const maxDwell = Math.max(sample.dwellStart, sample.dwellEnd);
  width *= 1 + rawDwell * 0.34 * maxDwell;

  // Taper-flick cap shaping (smooth attack & razor-sharp exit flick)
  if (params.capStyle === 'taper-flick') {
    const entryRamp = lerp(0.55, 1.0, smoothstep(0, 0.055, sample.u));
    const exitFade = smoothstep(0.76, 1.0, sample.u);
    const tipMin = Math.min(params.minWidthMm * 0.35, 0.07);
    width = lerp(width * entryRamp, tipMin, Math.pow(exitFade, 1.15));
  }

  // Lift at a sharp reversal: the line thins to the pen's finest tip, like the end of a flick.
  if (internal.__cuspLift !== undefined && internal.__cuspLift > 0) {
    const tipMin = Math.min(params.minWidthMm * 0.35, 0.07);
    width = lerp(width, Math.min(width, tipMin), clamp(internal.__cuspLift, 0, 1));
  }

  const widthScale =
    sample.widthScale !== undefined && Number.isFinite(sample.widthScale)
      ? Math.max(0.05, sample.widthScale)
      : 1;
  width *= widthScale;

  const floorW = Math.min(0.035, Math.max(0.02, params.minWidthMm * 0.3));
  const ceilBase = Math.max(params.maxWidthMm, params.baseWidthMm, 0.5);
  const dwellHeadroom = 1.32 + Math.max(0, rawDwell - 1) * 0.45 + (sensBoost > 1 ? sensBoost * 0.3 : 0);
  const ceilW = Math.min(
    64,
    (internal.__widthOverrideMm !== undefined
      ? Math.max(ceilBase, internal.__widthOverrideMm)
      : ceilBase) *
      dwellHeadroom *
      Math.max(1, widthScale),
  );
  return clamp(Number.isFinite(width) ? width : params.baseWidthMm, Math.max(0.02, floorW), Math.max(0.1, ceilW));
}
