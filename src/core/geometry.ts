import type { CubicBezier, SpineSample, Vec2 } from './types';

const EPS = 1e-12;
const DERIV_EPS = 1e-9;

// 8-point Gauss-Legendre quadrature nodes and weights on [-1, 1]
const GL8_NODES: readonly number[] = [
  -0.96028985649753623,
  -0.79666647741362674,
  -0.52553240991632899,
  -0.18343464249564980,
   0.18343464249564980,
   0.52553240991632899,
   0.79666647741362674,
   0.96028985649753623,
];

const GL8_WEIGHTS: readonly number[] = [
  0.10122853629037626,
  0.22238103445337447,
  0.31370664587788729,
  0.36268378337836198,
  0.36268378337836198,
  0.31370664587788729,
  0.22238103445337447,
  0.10122853629037626,
];

export function addVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function subVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scaleVec(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

export function dotVec(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function crossVec(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function lenVec(v: Vec2): number {
  return hypot2(v.x, v.y);
}

export function distVec(a: Vec2, b: Vec2): number {
  return hypot2(a.x - b.x, a.y - b.y);
}

export function normVec(v: Vec2): Vec2 {
  const len = hypot2(v.x, v.y);
  if (!Number.isFinite(len) || len < EPS) {
    return { x: 1, y: 0 };
  }
  return { x: v.x / len, y: v.y / len };
}

export function perpLeft(v: Vec2): Vec2 {
  return { x: v.y === 0 ? 0 : -v.y, y: v.x === 0 ? 0 : v.x };
}

export function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function rotVec(v: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const x = v.x * c - v.y * s;
  const y = v.x * s + v.y * c;
  return {
    x: x === 0 ? 0 : x,
    y: y === 0 ? 0 : y,
  };
}

export function evalCubic(seg: CubicBezier, t: number): Vec2 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const w0 = mt2 * mt;
  const w1 = 3 * mt2 * t;
  const w2 = 3 * mt * t2;
  const w3 = t2 * t;
  return {
    x: w0 * seg.p0.x + w1 * seg.p1.x + w2 * seg.p2.x + w3 * seg.p3.x,
    y: w0 * seg.p0.y + w1 * seg.p1.y + w2 * seg.p2.y + w3 * seg.p3.y,
  };
}

export function evalCubicDeriv1(seg: CubicBezier, t: number): Vec2 {
  const mt = 1 - t;
  const w0 = 3 * mt * mt;
  const w1 = 6 * mt * t;
  const w2 = 3 * t * t;
  return {
    x:
      w0 * (seg.p1.x - seg.p0.x) +
      w1 * (seg.p2.x - seg.p1.x) +
      w2 * (seg.p3.x - seg.p2.x),
    y:
      w0 * (seg.p1.y - seg.p0.y) +
      w1 * (seg.p2.y - seg.p1.y) +
      w2 * (seg.p3.y - seg.p2.y),
  };
}

export function evalCubicDeriv2(seg: CubicBezier, t: number): Vec2 {
  const a = 6 * (1 - t);
  const b = 6 * t;
  return {
    x:
      a * (seg.p2.x - 2 * seg.p1.x + seg.p0.x) +
      b * (seg.p3.x - 2 * seg.p2.x + seg.p1.x),
    y:
      a * (seg.p2.y - 2 * seg.p1.y + seg.p0.y) +
      b * (seg.p3.y - 2 * seg.p2.y + seg.p1.y),
  };
}

export function evalCubicCurvature(seg: CubicBezier, t: number): number {
  const d1 = evalCubicDeriv1(seg, t);
  const speed2 = d1.x * d1.x + d1.y * d1.y;
  if (!Number.isFinite(speed2) || speed2 < DERIV_EPS * DERIV_EPS) {
    return 0;
  }
  const denom = speed2 * Math.sqrt(speed2);
  if (!Number.isFinite(denom) || denom < 1e-18) {
    return 0;
  }
  const d2 = evalCubicDeriv2(seg, t);
  const cross = d1.x * d2.y - d1.y * d2.x;
  const kappa = cross / denom;
  return Number.isFinite(kappa) ? kappa : 0;
}

/**
 * The length of (x, y): the very number `hypot2(x, y)` gives, to the last bit, computed in
 * line. `Math.hypot` is a call into the engine that takes any count of numbers, and it is the
 * single most expensive thing in measuring a curve; what it does with two numbers (divide both
 * by the larger, sum the squares, square root, multiply back) is a handful of plain operations,
 * which every browser rounds the same way.
 */
export function hypot2(x: number, y: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const max = ax > ay ? ax : ay;
  // Zero, infinite and not-a-number are left to the engine: they are never met while drawing.
  if (max === 0 || max === Infinity || ax !== ax || ay !== ay) return Math.hypot(x, y);
  const nx = ax / max;
  const ny = ay / max;
  return Math.sqrt(nx * nx + ny * ny) * max;
}

function gl8PanelLength(seg: CubicBezier, a: number, b: number): number {
  const half = 0.5 * (b - a);
  const mid = 0.5 * (a + b);
  // The first derivative, written out with the same arithmetic as `evalCubicDeriv1` (same
  // numbers to the last bit) but without making a point for each of the eight nodes: this
  // is the innermost loop of every length measured in the project.
  const ax = seg.p1.x - seg.p0.x;
  const bx = seg.p2.x - seg.p1.x;
  const cx = seg.p3.x - seg.p2.x;
  const ay = seg.p1.y - seg.p0.y;
  const by = seg.p2.y - seg.p1.y;
  const cy = seg.p3.y - seg.p2.y;
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const t = mid + half * GL8_NODES[i];
    const mt = 1 - t;
    const w0 = 3 * mt * mt;
    const w1 = 6 * mt * t;
    const w2 = 3 * t * t;
    sum += GL8_WEIGHTS[i] * hypot2(w0 * ax + w1 * bx + w2 * cx, w0 * ay + w1 * by + w2 * cy);
  }
  return half * sum;
}

export function cubicArcLength(
  seg: CubicBezier,
  t0 = 0,
  t1 = 1,
): number {
  const a = Math.max(0, Math.min(1, t0));
  const b = Math.max(0, Math.min(1, t1));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a + 1e-15) {
    return 0;
  }
  // Subdivide broad spans into 4 Gauss-Legendre 8-point panels so inflections and
  // near-cusps maintain sub-microscopic error alongside exact 8-point quadrature.
  const span = b - a;
  if (span <= 0.25) {
    return gl8PanelLength(seg, a, b);
  }
  const panels = 4;
  const step = span / panels;
  let total = 0;
  for (let p = 0; p < panels; p++) {
    const ta = a + p * step;
    const tb = p === panels - 1 ? b : a + (p + 1) * step;
    total += gl8PanelLength(seg, ta, tb);
  }
  return total;
}

export function spineArcLength(spine: CubicBezier[]): number {
  let total = 0;
  for (let i = 0; i < spine.length; i++) {
    total += cubicArcLength(spine[i], 0, 1);
  }
  return total;
}

export interface SpineArcLut {
  stepsPerSeg: number;
  cumS: Float64Array;
  totalLen: number;
}

const LUT_STEPS_PER_SEG = 64;

/**
 * The lengths of the small steps of one segment, remembered on the segment itself: the same
 * segment is measured again and again (while fitting, for the openings, by the pen), and the
 * measure is by far the most expensive thing done to it. The eight coordinates are checked
 * at every use, so a segment that was moved is measured anew; the numbers are the same to
 * the last bit as measuring from scratch.
 */
interface SegmentPanels {
  steps: number;
  /** The eight coordinates the measure was taken on, then the length of each step. */
  data: Float64Array;
  /** The measure with another count of steps (the grammar measures with 24, the pen with 64). */
  other?: SegmentPanels;
}

const SEGMENT_PANELS = new WeakMap<CubicBezier, SegmentPanels>();

function sameCoords(seg: CubicBezier, c: Float64Array): boolean {
  return (
    c[0] === seg.p0.x && c[1] === seg.p0.y && c[2] === seg.p1.x && c[3] === seg.p1.y &&
    c[4] === seg.p2.x && c[5] === seg.p2.y && c[6] === seg.p3.x && c[7] === seg.p3.y
  );
}

function segmentPanels(seg: CubicBezier, steps: number): Float64Array {
  const kept = SEGMENT_PANELS.get(seg);
  if (kept) {
    if (kept.steps === steps && sameCoords(seg, kept.data)) return kept.data;
    const other = kept.other;
    if (other && other.steps === steps && sameCoords(seg, other.data)) return other.data;
  }
  const data = new Float64Array(8 + steps);
  data[0] = seg.p0.x;
  data[1] = seg.p0.y;
  data[2] = seg.p1.x;
  data[3] = seg.p1.y;
  data[4] = seg.p2.x;
  data[5] = seg.p2.y;
  data[6] = seg.p3.x;
  data[7] = seg.p3.y;
  for (let k = 0; k < steps; k++) data[8 + k] = gl8PanelLength(seg, k / steps, (k + 1) / steps);
  const entry: SegmentPanels = { steps, data };
  // The measure with the other count of steps is kept beside, if the segment has not moved since.
  if (kept) {
    const beside = kept.steps !== steps ? kept : kept.other;
    if (beside && beside.steps !== steps && sameCoords(seg, beside.data)) entry.other = { steps: beside.steps, data: beside.data };
  }
  SEGMENT_PANELS.set(seg, entry);
  return data;
}

/**
 * A copy of a spine (new segments, new points) that keeps the measures already taken on the
 * original: for a spine that is handed out more than once and may be reshaped by who gets it.
 */
export function cloneSpineKeepingLengths(spine: CubicBezier[]): CubicBezier[] {
  const out: CubicBezier[] = new Array(spine.length);
  for (let i = 0; i < spine.length; i++) {
    const seg = spine[i];
    const copy: CubicBezier = {
      p0: { x: seg.p0.x, y: seg.p0.y },
      p1: { x: seg.p1.x, y: seg.p1.y },
      p2: { x: seg.p2.x, y: seg.p2.y },
      p3: { x: seg.p3.x, y: seg.p3.y },
    };
    // A measure is never written after it is made, and is checked against the coordinates
    // at every use: the copy can share it, and loses it by itself when it is reshaped.
    const kept = SEGMENT_PANELS.get(seg);
    if (kept) SEGMENT_PANELS.set(copy, kept);
    out[i] = copy;
  }
  return out;
}

export function buildSpineArcLut(
  spine: CubicBezier[],
  stepsPerSeg = LUT_STEPS_PER_SEG,
): SpineArcLut {
  const steps = Number.isFinite(stepsPerSeg)
    ? Math.max(1, Math.floor(stepsPerSeg))
    : LUT_STEPS_PER_SEG;
  const nSeg = spine.length;
  const totalEntries = nSeg * steps + 1;
  const cumS = new Float64Array(totalEntries);
  let acc = 0;
  let idx = 1;
  for (let s = 0; s < nSeg; s++) {
    const panels = segmentPanels(spine[s], steps);
    for (let k = 0; k < steps; k++) {
      acc += panels[8 + k];
      cumS[idx++] = acc;
    }
  }
  return { stepsPerSeg: steps, cumS, totalLen: acc };
}

function resolveSegmentTangent(
  spine: CubicBezier[],
  segIdx: number,
  t: number,
): Vec2 {
  const seg = spine[segIdx];
  const d1 = evalCubicDeriv1(seg, t);
  if (hypot2(d1.x, d1.y) > DERIV_EPS) {
    return normVec(d1);
  }
  // Nudge slightly inward if handle collapses onto endpoint
  const nudgedT = t < 0.5 ? Math.min(1, t + 1e-3) : Math.max(0, t - 1e-3);
  const d1Nudged = evalCubicDeriv1(seg, nudgedT);
  if (hypot2(d1Nudged.x, d1Nudged.y) > DERIV_EPS) {
    return normVec(d1Nudged);
  }
  // Try mid-segment derivative or endpoint chord
  const d1Mid = evalCubicDeriv1(seg, 0.5);
  if (hypot2(d1Mid.x, d1Mid.y) > DERIV_EPS) {
    return normVec(d1Mid);
  }
  const chord = subVec(seg.p3, seg.p0);
  if (hypot2(chord.x, chord.y) > DERIV_EPS) {
    return normVec(chord);
  }
  // Search neighboring segments if this segment is completely collapsed
  for (let offset = 1; offset < spine.length; offset++) {
    if (segIdx - offset >= 0) {
      const prev = spine[segIdx - offset];
      const v = subVec(prev.p3, prev.p0);
      if (hypot2(v.x, v.y) > DERIV_EPS) {
        const dPrev = evalCubicDeriv1(prev, 0.999);
        return hypot2(dPrev.x, dPrev.y) > DERIV_EPS ? normVec(dPrev) : normVec(v);
      }
    }
    if (segIdx + offset < spine.length) {
      const next = spine[segIdx + offset];
      const v = subVec(next.p3, next.p0);
      if (hypot2(v.x, v.y) > DERIV_EPS) {
        const dNext = evalCubicDeriv1(next, 0.001);
        return hypot2(dNext.x, dNext.y) > DERIV_EPS ? normVec(dNext) : normVec(v);
      }
    }
  }
  return { x: 1, y: 0 };
}

/**
 * Only the point of `evalSpineAtArcLength`, the same to the last bit: for who compares a spine
 * with many points and has no use for direction and curvature at each of them.
 */
export function spinePointAtArcLength(
  spine: CubicBezier[],
  lut: SpineArcLut,
  targetS: number,
): Vec2 {
  const { stepsPerSeg, cumS, totalLen } = lut;
  const clampedS =
    totalLen <= 0 ? 0 : Math.max(0, Math.min(totalLen, targetS));
  if (spine.length === 0) return { x: 0, y: 0 };
  if (clampedS <= 0 || totalLen <= EPS) return { x: spine[0].p0.x, y: spine[0].p0.y };
  if (clampedS >= totalLen) {
    const last = spine[spine.length - 1];
    return { x: last.p3.x, y: last.p3.y };
  }
  let lo = 0;
  let hi = cumS.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= clampedS) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  while (lo + 1 < cumS.length - 1 && cumS[lo + 1] <= clampedS && cumS[lo + 1] === cumS[lo]) {
    lo++;
  }
  const segIdx = Math.min(spine.length - 1, Math.floor(lo / stepsPerSeg));
  const k = lo - segIdx * stepsPerSeg;
  const s0 = cumS[lo];
  const s1 = cumS[lo + 1];
  const ds = s1 - s0;
  const frac = ds > EPS ? (clampedS - s0) / ds : 0;
  const t = Math.max(0, Math.min(1, (k + frac) / stepsPerSeg));
  return evalCubic(spine[segIdx], t);
}

export function evalSpineAtArcLength(
  spine: CubicBezier[],
  lut: SpineArcLut,
  targetS: number,
): SpineSample {
  const { stepsPerSeg, cumS, totalLen } = lut;
  const clampedS =
    totalLen <= 0 ? 0 : Math.max(0, Math.min(totalLen, targetS));
  const u = totalLen > EPS ? clampedS / totalLen : 0;

  if (spine.length === 0) {
    return {
      s: 0,
      u: 0,
      pos: { x: 0, y: 0 },
      tangent: { x: 1, y: 0 },
      normal: { x: 0, y: 1 },
      curvature: 0,
    };
  }

  if (clampedS <= 0 || totalLen <= EPS) {
    const tangent = resolveSegmentTangent(spine, 0, 0);
    return {
      s: 0,
      u: 0,
      pos: { x: spine[0].p0.x, y: spine[0].p0.y },
      tangent,
      normal: perpLeft(tangent),
      curvature: evalCubicCurvature(spine[0], 0),
    };
  }

  if (clampedS >= totalLen) {
    const lastIdx = spine.length - 1;
    const tangent = resolveSegmentTangent(spine, lastIdx, 1);
    return {
      s: totalLen,
      u: 1,
      pos: { x: spine[lastIdx].p3.x, y: spine[lastIdx].p3.y },
      tangent,
      normal: perpLeft(tangent),
      curvature: evalCubicCurvature(spine[lastIdx], 1),
    };
  }

  // Binary search in monotone cumS for interval [lo, lo + 1] with cumS[lo] <= clampedS <= cumS[lo + 1]
  let lo = 0;
  let hi = cumS.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= clampedS) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  // Skip forward over any flat zero-length plateau entries if we haven't reached end
  while (lo + 1 < cumS.length - 1 && cumS[lo + 1] <= clampedS && cumS[lo + 1] === cumS[lo]) {
    lo++;
  }

  const segIdx = Math.min(spine.length - 1, Math.floor(lo / stepsPerSeg));
  const k = lo - segIdx * stepsPerSeg;
  const s0 = cumS[lo];
  const s1 = cumS[lo + 1];
  const ds = s1 - s0;
  const frac = ds > EPS ? (clampedS - s0) / ds : 0;
  const t = Math.max(0, Math.min(1, (k + frac) / stepsPerSeg));

  const seg = spine[segIdx];
  const pos = evalCubic(seg, t);
  const tangent = resolveSegmentTangent(spine, segIdx, t);
  const normal = perpLeft(tangent);
  const curvature = evalCubicCurvature(seg, t);

  return {
    s: clampedS,
    u,
    pos,
    tangent,
    normal,
    curvature,
  };
}

export function sampleSpineByArcLength(
  spine: CubicBezier[],
  stepMm = 0.35,
): SpineSample[] {
  if (spine.length === 0) return [];
  const step = Number.isFinite(stepMm) ? Math.max(1e-3, stepMm) : 0.35;
  const lut = buildSpineArcLut(spine);
  const totalLen = lut.totalLen;

  if (totalLen < 1e-7) {
    const tangent = resolveSegmentTangent(spine, 0, 0);
    const normal = perpLeft(tangent);
    const lastSeg = spine[spine.length - 1];
    return [
      {
        s: 0,
        u: 0,
        pos: { x: spine[0].p0.x, y: spine[0].p0.y },
        tangent,
        normal,
        curvature: 0,
      },
      {
        s: totalLen,
        u: 1,
        pos: { x: lastSeg.p3.x, y: lastSeg.p3.y },
        tangent,
        normal,
        curvature: 0,
      },
    ];
  }

  const count = Math.max(2, Math.ceil(totalLen / step) + 1);
  const samples: SpineSample[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const targetS = u * totalLen;
    const sample = evalSpineAtArcLength(spine, lut, targetS);
    sample.u = u;
    sample.s = targetS;
    if (i === 0) {
      sample.pos = { x: spine[0].p0.x, y: spine[0].p0.y };
    } else if (i === count - 1) {
      const lastSeg = spine[spine.length - 1];
      sample.pos = { x: lastSeg.p3.x, y: lastSeg.p3.y };
    }
    samples[i] = sample;
  }
  return samples;
}

function collectCubicCoordExtrema(
  c0: number,
  c1: number,
  c2: number,
  c3: number,
  outT: number[],
): void {
  // B'(t) / 3 = A t^2 + 2 B t + C
  const a = -c0 + 3 * c1 - 3 * c2 + c3;
  const b = c2 - 2 * c1 + c0;
  const c = c1 - c0;

  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      const t = -c / (2 * b);
      if (t > 0 && t < 1) outT.push(t);
    }
    return;
  }

  const disc = b * b - a * c;
  if (disc < 0) return;
  const sqrtD = Math.sqrt(disc);
  const q = -(b + (b >= 0 ? sqrtD : -sqrtD));
  if (Math.abs(q) > 1e-18) {
    const t1 = q / a;
    const t2 = c / q;
    if (t1 > 0 && t1 < 1) outT.push(t1);
    if (t2 > 0 && t2 < 1 && Math.abs(t2 - t1) > 1e-12) outT.push(t2);
  } else {
    const t1 = (-b - sqrtD) / a;
    const t2 = (-b + sqrtD) / a;
    if (t1 > 0 && t1 < 1) outT.push(t1);
    if (t2 > 0 && t2 < 1 && Math.abs(t2 - t1) > 1e-12) outT.push(t2);
  }
}

export function computeSpineBounds(spine: CubicBezier[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (spine.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const candT: number[] = [];
  for (let i = 0; i < spine.length; i++) {
    const seg = spine[i];
    candT.length = 0;
    candT.push(0, 1);
    collectCubicCoordExtrema(seg.p0.x, seg.p1.x, seg.p2.x, seg.p3.x, candT);
    collectCubicCoordExtrema(seg.p0.y, seg.p1.y, seg.p2.y, seg.p3.y, candT);
    for (let j = 0; j < candT.length; j++) {
      const pt = evalCubic(seg, candT[j]);
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function fitSmoothCubics(
  points: Vec2[],
  tension = 0.5,
): CubicBezier[] {
  if (points.length < 2) return [];

  // Deduplicate adjacent identical points so zero-length segments never cause NaNs
  const pts: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (pts.length === 0 || distVec(p, pts[pts.length - 1]) > 1e-9) {
      pts.push({ x: p.x, y: p.y });
    }
  }
  if (pts.length < 2) return [];

  const n = pts.length;
  const scale = Number.isFinite(tension) ? Math.max(0, Math.min(2, tension * 2)) : 1.0;

  if (n === 2) {
    return [
      {
        p0: { ...pts[0] },
        p1: lerpVec(pts[0], pts[1], 1 / 3),
        p2: lerpVec(pts[0], pts[1], 2 / 3),
        p3: { ...pts[1] },
      },
    ];
  }

  // Centripetal knot spacing d_i = sqrt(|P_{i+1} - P_i|)
  const d: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    d[i] = Math.max(1e-6, Math.sqrt(distVec(pts[i], pts[i + 1])));
  }

  // Compute derivative v_i in parameter t for interior knots
  const v: Vec2[] = new Array(n);
  for (let i = 1; i < n - 1; i++) {
    const d0 = d[i - 1];
    const d1 = d[i];
    const w0 = d1 / (d0 * (d0 + d1));
    const w1 = d0 / (d1 * (d0 + d1));
    v[i] = {
      x: w0 * (pts[i].x - pts[i - 1].x) + w1 * (pts[i + 1].x - pts[i].x),
      y: w0 * (pts[i].y - pts[i - 1].y) + w1 * (pts[i + 1].y - pts[i].y),
    };
  }

  // Natural quadratic boundary velocities (zero endpoint curvature when tension=0.5)
  const chord0 = subVec(pts[1], pts[0]);
  const m1In = scaleVec(v[1], d[0]);
  v[0] = scaleVec(
    subVec(scaleVec(chord0, 1.5), scaleVec(m1In, 0.5)),
    1 / d[0],
  );

  const chordLast = subVec(pts[n - 1], pts[n - 2]);
  const mPrevOut = scaleVec(v[n - 2], d[n - 2]);
  v[n - 1] = scaleVec(
    subVec(scaleVec(chordLast, 1.5), scaleVec(mPrevOut, 0.5)),
    1 / d[n - 2],
  );

  const segs: CubicBezier[] = new Array(n - 1);
  const k = scale / 3;
  for (let i = 0; i < n - 1; i++) {
    const mOut = scaleVec(v[i], d[i]);
    const mIn = scaleVec(v[i + 1], d[i]);
    segs[i] = {
      p0: { ...pts[i] },
      p1: addVec(pts[i], scaleVec(mOut, k)),
      p2: subVec(pts[i + 1], scaleVec(mIn, k)),
      p3: { ...pts[i + 1] },
    };
  }
  return segs;
}

const HOBBY_PHI_A = 0.5 * (Math.sqrt(5) - 1);
const HOBBY_PHI_B = 0.5 * (3 - Math.sqrt(5));

/**
 * Hobby (1986) MetaPost velocity function returning handle length fraction
 * rho(theta, phi) / 3 for a cubic segment with outgoing angle `theta` and
 * incoming angle `phi` relative to the chord, clamped cleanly to [0.05, 4/3]
 * matching MetaPost's max_velocity = 4 guard.
 */
export function hobbyVelocity(theta: number, phi: number): number {
  if (!Number.isFinite(theta) || !Number.isFinite(phi)) return 1 / 3;
  const st = Math.sin(theta);
  const sp = Math.sin(phi);
  const ct = Math.cos(theta);
  const cp = Math.cos(phi);
  const num =
    2 + Math.SQRT2 * (st - sp / 16) * (sp - st / 16) * (ct - cp);
  const denom = 3 * (1 + HOBBY_PHI_A * ct + HOBBY_PHI_B * cp);
  if (!Number.isFinite(denom) || denom <= 1e-6) {
    return 4 / 3;
  }
  const v = num / denom;
  if (!Number.isFinite(v)) return 1 / 3;
  return Math.max(0.05, Math.min(4 / 3, v));
}

/**
 * John D. Hobby (1986, MetaPost) interpolating spline algorithm:
 * solves the strictly diagonally dominant tridiagonal mock-curvature continuity
 * system across all interior knots with open curl boundary conditions, then
 * computes cubic Bézier control handles via `hobbyVelocity`.
 *
 * @param points  Ordered 2D knots in mm (duplicates / non-finite points filtered safely)
 * @param tension MetaPost tension (default 1.0, clamped to [0.75, 10])
 * @param curl    Endpoint curl ratio kappa_end / kappa_adjacent (default 1.0 = circular arc, 0 = natural)
 */
export function fitHobbySpline(
  points: Vec2[],
  tension = 1,
  curl = 1,
): CubicBezier[] {
  if (points.length < 2) return [];

  // Deduplicate adjacent coincident and non-finite points safely
  const pts: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (pts.length === 0 || distVec(p, pts[pts.length - 1]) > 1e-9) {
      pts.push({ x: p.x, y: p.y });
    }
  }
  if (pts.length < 2) return [];

  const m = pts.length;
  if (m === 2) {
    return [
      {
        p0: { x: pts[0].x, y: pts[0].y },
        p1: lerpVec(pts[0], pts[1], 1 / 3),
        p2: lerpVec(pts[0], pts[1], 2 / 3),
        p3: { x: pts[1].x, y: pts[1].y },
      },
    ];
  }

  const n = m - 1; // number of cubic segments (>= 2)
  const tau = Number.isFinite(tension) ? Math.max(0.75, Math.min(10, tension)) : 1;
  const gamma = Number.isFinite(curl) ? Math.max(0, Math.min(100, curl)) : 1;
  const c = 3 * tau - 1; // >= 1.25 > 1 => strictly diagonally dominant tridiagonal system
  const chi = (1 + c * gamma) / (c + gamma);

  const deltas: Vec2[] = new Array(n);
  const d = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const delta = subVec(pts[k + 1], pts[k]);
    deltas[k] = delta;
    d[k] = Math.max(1e-9, lenVec(delta));
  }

  // Turning angles psi[k] in (-PI, PI] from chord k-1 to chord k
  const psi = new Float64Array(n + 1);
  for (let k = 1; k < n; k++) {
    let ang = Math.atan2(
      crossVec(deltas[k - 1], deltas[k]),
      dotVec(deltas[k - 1], deltas[k]),
    );
    if (ang <= -Math.PI) ang = Math.PI;
    psi[k] = ang;
  }

  // Assemble n x n tridiagonal system for outgoing relative angles theta[0..n-1]:
  //   Start curl:   theta[0] + chi * theta[1] = -chi * psi[1]
  //   Interior k:   d[k]*theta[k-1] + c*(d[k-1]+d[k])*theta[k] + d[k-1]*theta[k+1]
  //                   = -c*d[k]*psi[k] - d[k-1]*psi[k+1]
  //   End curl n-1: d[n-1]*theta[n-2] + (c*(d[n-2]+d[n-1]) - chi*d[n-2])*theta[n-1]
  //                   = -c*d[n-1]*psi[n-1]
  const sub = new Float64Array(n);
  const diag = new Float64Array(n);
  const sup = new Float64Array(n);
  const rhs = new Float64Array(n);

  sub[0] = 0;
  diag[0] = 1;
  sup[0] = chi;
  rhs[0] = -chi * psi[1];

  for (let k = 1; k < n - 1; k++) {
    sub[k] = d[k];
    diag[k] = c * (d[k - 1] + d[k]);
    sup[k] = d[k - 1];
    rhs[k] = -c * d[k] * psi[k] - d[k - 1] * psi[k + 1];
  }

  sub[n - 1] = d[n - 1];
  diag[n - 1] = c * (d[n - 2] + d[n - 1]) - chi * d[n - 2];
  sup[n - 1] = 0;
  rhs[n - 1] = -c * d[n - 1] * psi[n - 1];

  // Thomas algorithm (forward sweep + back substitution)
  const cp = new Float64Array(n);
  const dp = new Float64Array(n);
  cp[0] = sup[0] / diag[0];
  dp[0] = rhs[0] / diag[0];

  for (let k = 1; k < n; k++) {
    const denom = diag[k] - sub[k] * cp[k - 1];
    const safeDenom =
      Math.abs(denom) > 1e-15 ? denom : denom >= 0 ? 1e-15 : -1e-15;
    cp[k] = k < n - 1 ? sup[k] / safeDenom : 0;
    dp[k] = (rhs[k] - sub[k] * dp[k - 1]) / safeDenom;
  }

  const theta = new Float64Array(n);
  theta[n - 1] = dp[n - 1];
  for (let k = n - 2; k >= 0; k--) {
    theta[k] = dp[k] - cp[k] * theta[k + 1];
  }

  // Incoming relative angles phi[1..n] satisfying G1: theta[k] + phi[k] = -psi[k]
  const phi = new Float64Array(n + 1);
  for (let k = 1; k < n; k++) {
    phi[k] = -psi[k] - theta[k];
  }
  phi[n] = chi * theta[n - 1];

  const segs: CubicBezier[] = new Array(n);
  for (let k = 0; k < n; k++) {
    const th = theta[k];
    const ph = phi[k + 1];
    const alpha = hobbyVelocity(th, ph) / tau;
    const beta = hobbyVelocity(ph, th) / tau;
    const delta = deltas[k];
    const p1 = addVec(pts[k], scaleVec(rotVec(delta, th), alpha));
    const p2 = subVec(pts[k + 1], scaleVec(rotVec(delta, -ph), beta));
    segs[k] = {
      p0: { x: pts[k].x, y: pts[k].y },
      p1,
      p2,
      p3: { x: pts[k + 1].x, y: pts[k + 1].y },
    };
  }
  return segs;
}

export function polygonSignedArea(ring: Vec2[]): number {
  if (ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
  }
  return 0.5 * sum;
}

export function ensureWinding(ring: Vec2[], ccw: boolean): Vec2[] {
  const copy = ring.map((p) => ({ x: p.x, y: p.y }));
  const area = polygonSignedArea(copy);
  if (ccw ? area < 0 : area > 0) {
    copy.reverse();
  }
  return copy;
}
