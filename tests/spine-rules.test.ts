import { describe, expect, it } from 'vitest';
import type { EnvelopeKnot } from '../src/core/envelopes';
import {
  generateCurve,
  getCurveGenerator,
  type GeneratedCurveResult,
} from '../src/core/curveGenerators';
import { distVec, evalCubicDeriv1, normVec } from '../src/core/geometry';
import {
  compileSpineGraph,
  DEG_PER_CM_TO_RAD_MM,
  evalCompiledSpineGraph,
  evalSpineGraph,
  generateAestheticLawSpine,
  generateCorridorGlideSpine,
  generateHeavyElasticaSpine,
  generateHomingSteeringSpine,
  generateShapeTraitsSpine,
  generateStartJetSpine,
  generateTwoEndBridgeSpine,
  type PureSpineResult,
  type SpineHandleKind,
  type SpineParadigmId,
} from '../src/core/spineRules';
import {
  DEFAULT_DERIVATIVE_CHAIN_PARAMS,
  DERIVATIVE_CHAIN_PRESETS,
  generateDerivativeChainSpine,
  type SpineChainLink,
} from '../src/core/spineChains';
import {
  buildQuickShapeKnots,
  fitPolylineToRule3Knots,
  type GraphQuickShapeId,
} from '../src/spine/graphEditor';

const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function linearR2(xs: number[], ys: number[]): { slope: number; intercept: number; r2: number } {
  const n = xs.length;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const slope = denX > 1e-18 ? num / denX : 0;
  const intercept = my - slope * mx;
  const r2 = denX > 1e-18 && denY > 1e-18 ? (num * num) / (denX * denY) : 1;
  return { slope, intercept, r2 };
}

function assertValidPureSpine(res: PureSpineResult, expectedId: SpineParadigmId): void {
  expect(res.paradigmId).toBe(expectedId);
  expect(res.spine.length).toBeGreaterThan(0);
  expect(res.samples.length).toBeGreaterThanOrEqual(2);
  expect(res.telemetry.length).toBeGreaterThanOrEqual(2);
  expect(Number.isFinite(res.arcLengthMm)).toBe(true);
  expect(res.arcLengthMm).toBeGreaterThan(0);
  expect(Number.isFinite(res.maxAbsKappa)).toBe(true);
  expect(Number.isFinite(res.totalTurningDeg)).toBe(true);

  for (const seg of res.spine) {
    for (const pt of [seg.p0, seg.p1, seg.p2, seg.p3]) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  }
  for (const tp of res.telemetry) {
    expect(Number.isFinite(tp.u)).toBe(true);
    expect(Number.isFinite(tp.sMm)).toBe(true);
    expect(Number.isFinite(tp.x)).toBe(true);
    expect(Number.isFinite(tp.y)).toBe(true);
    expect(Number.isFinite(tp.thetaRad)).toBe(true);
    expect(Number.isFinite(tp.kappa)).toBe(true);
    expect(Number.isFinite(tp.dkappaDs)).toBe(true);
  }
  expect(Math.hypot(res.entry.tangent.x, res.entry.tangent.y)).toBeCloseTo(1, 5);
  expect(Math.hypot(res.exit.tangent.x, res.exit.tangent.y)).toBeCloseTo(1, 5);
}

function assertValidGeneratedCurve(res: GeneratedCurveResult, id: string): void {
  expect(res.generatorId).toBe(id);
  expect(res.spine.length).toBeGreaterThan(0);
  expect(res.samples.length).toBeGreaterThanOrEqual(2);
  expect(Number.isFinite(res.arcLengthMm)).toBe(true);
  expect(res.arcLengthMm).toBeGreaterThan(0);
  for (const seg of res.spine) {
    for (const pt of [seg.p0, seg.p1, seg.p2, seg.p3]) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  }
  expect(Math.hypot(res.entry.tangent.x, res.entry.tangent.y)).toBeCloseTo(1, 5);
  expect(Math.hypot(res.exit.tangent.x, res.exit.tangent.y)).toBeCloseTo(1, 5);
}

// ---------------------------------------------------------------------------
// 0. Unbounded 1D Spine Graph Evaluator (Rule 3: step / C0 / C1 / C2 / linear / smooth)
// ---------------------------------------------------------------------------

describe('evalSpineGraph (Rule-3 1D derivative graph evaluator)', () => {
  it('holds constant value and jumps cleanly on step continuity and step spanMode', () => {
    const knots: EnvelopeKnot[] = [
      { u: 0, v: 10, continuity: 'step' },
      { u: 0.5, v: 45, continuity: 'C0', spanMode: 'step' },
      { u: 1, v: -20, continuity: 'C0' },
    ];
    const compiled = compileSpineGraph(knots);

    const beforeJump = evalCompiledSpineGraph(compiled, 0.25);
    expect(beforeJump.value).toBeCloseTo(10, 8);
    expect(beforeJump.dvDu).toBe(0);
    expect(beforeJump.d2vDu2).toBe(0);

    const atJumpLeft = evalCompiledSpineGraph(compiled, 0.5);
    expect(atJumpLeft.value).toBeCloseTo(10, 8);

    const afterJump = evalCompiledSpineGraph(compiled, 0.75);
    expect(afterJump.value).toBeCloseTo(45, 8);
    expect(afterJump.dvDu).toBe(0);

    const atEnd = evalCompiledSpineGraph(compiled, 1);
    expect(atEnd.value).toBeCloseTo(-20, 8);
  });

  it('produces crisp broken slopes at C0 knots and exact linear ramps on linear spans', () => {
    const knots: EnvelopeKnot[] = [
      { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
      { u: 0.5, v: 30, continuity: 'C0', spanMode: 'linear' },
      { u: 1, v: 10, continuity: 'C0' },
    ];
    const mid1 = evalSpineGraph(knots, 0.25);
    expect(mid1.value).toBeCloseTo(15, 8);
    expect(mid1.dvDu).toBeCloseTo(60, 6);
    expect(mid1.d2vDu2).toBeCloseTo(0, 8);

    const atPeak = evalSpineGraph(knots, 0.5);
    expect(atPeak.value).toBeCloseTo(30, 8);
    const leftOfPeak = evalSpineGraph(knots, 0.5 - 1e-6);
    const rightOfPeak = evalSpineGraph(knots, 0.5 + 1e-6);
    expect(leftOfPeak.value).toBeCloseTo(30, 3);
    expect(rightOfPeak.value).toBeCloseTo(30, 3);
    expect(leftOfPeak.dvDu).toBeCloseTo(60, 4);
    expect(rightOfPeak.dvDu).toBeCloseTo(-40, 4);
  });

  it('preserves first derivative across C1 knots and smooth spans', () => {
    const knots: EnvelopeKnot[] = [
      { u: 0, v: 0, continuity: 'C0', spanMode: 'smooth' },
      { u: 0.5, v: 25, continuity: 'C1', spanMode: 'smooth', slope: 12 },
      { u: 1, v: 10, continuity: 'C0' },
    ];
    const compiled = compileSpineGraph(knots);
    const left = evalCompiledSpineGraph(compiled, 0.5 - 1e-6);
    const right = evalCompiledSpineGraph(compiled, 0.5 + 1e-6);

    expect(left.value).toBeCloseTo(25, 3);
    expect(right.value).toBeCloseTo(25, 3);
    expect(left.dvDu).toBeCloseTo(12, 2);
    expect(right.dvDu).toBeCloseTo(12, 2);
    expect(Math.abs(left.dvDu - right.dvDu)).toBeLessThan(1e-2);
  });

  it('solves natural C2 spline with continuous value, 1st, and 2nd derivatives across interior C2 knots', () => {
    const knots: EnvelopeKnot[] = [
      { u: 0, v: 5, continuity: 'C2' },
      { u: 0.35, v: 32, continuity: 'C2' },
      { u: 0.72, v: -14, continuity: 'C2' },
      { u: 1, v: 18, continuity: 'C2' },
    ];
    const compiled = compileSpineGraph(knots);

    for (const knot of [knots[1], knots[2]]) {
      expect(evalCompiledSpineGraph(compiled, knot.u).value).toBeCloseTo(knot.v, 8);
      const eps = 1e-6;
      const l = evalCompiledSpineGraph(compiled, knot.u - eps);
      const r = evalCompiledSpineGraph(compiled, knot.u + eps);
      expect(Math.abs(l.value - r.value)).toBeLessThan(1e-3);
      expect(Math.abs(l.dvDu - r.dvDu)).toBeLessThan(1e-2);
      expect(Math.abs(l.d2vDu2 - r.d2vDu2)).toBeLessThan(0.05);
    }
  });

  it('handles empty, single, and unsorted knots safely', () => {
    expect(evalSpineGraph([], 0.5, 7).value).toBe(7);
    expect(evalSpineGraph([{ u: 0.5, v: 12 }], 0.2).value).toBe(12);
    const unsorted: EnvelopeKnot[] = [
      { u: 1, v: 20, continuity: 'C0', spanMode: 'linear' },
      { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
    ];
    expect(evalSpineGraph(unsorted, 0.5).value).toBeCloseTo(10, 6);
  });
});

// ---------------------------------------------------------------------------
// 1. Paradigm #1: start-jet
// ---------------------------------------------------------------------------

describe('Paradigm #1: start-jet', () => {
  it('produces an exact circular arc of radius 1/|kappa| and total turn kappa0 * L for constant kappa0', () => {
    const L = 80;
    const startAngleDeg = 25;
    const kappa0DegPerCm = 22.5; // 22.5 deg/cm * 8 cm = 180 deg semicircle!
    const res = generateStartJetSpine({
      lengthMm: L,
      startAngleDeg,
      kappa0DegPerCm,
      kappaRateDegPerCm2: 0,
      kappaAccelDegPerCm3: 0,
      expDecay: 0,
      leanPull: 0,
      swayAmpDegPerCm: 0,
    });

    assertValidPureSpine(res, 'start-jet');

    const kRadMm = kappa0DegPerCm * DEG_PER_CM_TO_RAD_MM;
    const expectedR = 1 / Math.abs(kRadMm);
    const expectedTurnDeg = kappa0DegPerCm * (L / 10);

    expect(res.arcLengthMm).toBeCloseTo(L, 4);
    expect(res.totalTurningDeg).toBeCloseTo(expectedTurnDeg, 2);

    // Center of curvature from origin along left normal of start tangent
    const th0 = startAngleDeg * DEG;
    const cx = -Math.sin(th0) * expectedR;
    const cy = Math.cos(th0) * expectedR;

    let maxRadialErr = 0;
    for (const pt of res.telemetry) {
      const r = Math.hypot(pt.x - cx, pt.y - cy);
      maxRadialErr = Math.max(maxRadialErr, Math.abs(r - expectedR));
      expect(pt.kappa).toBeCloseTo(kRadMm, 6);
    }
    expect(maxRadialErr).toBeLessThan(1e-3);
  });

  it('produces exact linear curvature kappa(s) with R^2 > 0.9999 for constant kappaRate', () => {
    const L = 70;
    const kappaRateDegPerCm2 = 16;
    const res = generateStartJetSpine({
      lengthMm: L,
      startAngleDeg: 0,
      kappa0DegPerCm: 4,
      kappaRateDegPerCm2,
      kappaAccelDegPerCm3: 0,
      expDecay: 0,
      leanPull: 0,
      swayAmpDegPerCm: 0,
    });

    assertValidPureSpine(res, 'start-jet');

    const ss = res.telemetry.map((p) => p.sMm);
    const ks = res.telemetry.map((p) => p.kappa);
    const fit = linearR2(ss, ks);
    const expectedSlope = (kappaRateDegPerCm2 * DEG) / 100;

    expect(fit.r2).toBeGreaterThan(0.9999);
    expect(fit.slope).toBeCloseTo(expectedSlope, 6);
    expect(fit.intercept).toBeCloseTo(4 * DEG_PER_CM_TO_RAD_MM, 6);
  });
});

// ---------------------------------------------------------------------------
// 2. Paradigm #2: derivative-graph-chain
// ---------------------------------------------------------------------------

describe('Paradigm #2: derivative-graph-chain', () => {
  it('produces a straight horizontal line (max |y| < 1e-4) for flat zero curvature', () => {
    const L = 90;
    const res = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        {
          id: 'flat',
          label: 'Retta',
          lengthMm: L,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          knots: [
            { u: 0, v: 0, continuity: 'C2' },
            { u: 1, v: 0, continuity: 'C2' },
          ],
        },
      ],
    });

    assertValidPureSpine(res, 'derivative-graph-chain');
    let maxAbsY = 0;
    for (const pt of res.telemetry) {
      maxAbsY = Math.max(maxAbsY, Math.abs(pt.y));
    }
    expect(maxAbsY).toBeLessThan(1e-4);
    expect(res.telemetry[res.telemetry.length - 1].x).toBeCloseTo(L, 4);
    expect(res.maxAbsKappa).toBeLessThan(1e-6);
    expect(res.linkBoundaries).toHaveLength(0);
    expect(res.cornerIndices).toHaveLength(0);
  });

  it('integrates constant curvature-rate into exact linear kappa(s) and quadratic theta(s)', () => {
    const L = 72;
    const th0Deg = 15;
    const k0DegCm = 5;
    const dkDegCm2 = 12;

    const res = generateDerivativeChainSpine({
      startAngleDeg: th0Deg,
      links: [
        {
          id: 'const-dk',
          label: 'Clotoide κ′',
          lengthMm: L,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          startKappaDegPerCm: k0DegCm,
          knots: [
            { u: 0, v: dkDegCm2, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: dkDegCm2, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });

    assertValidPureSpine(res, 'derivative-graph-chain');

    const th0 = th0Deg * DEG;
    const k0 = k0DegCm * DEG_PER_CM_TO_RAD_MM;
    const dk = (dkDegCm2 * DEG) / 100;

    const ss = res.telemetry.map((p) => p.sMm);
    const ks = res.telemetry.map((p) => p.kappa);
    const linFit = linearR2(ss, ks);
    expect(linFit.r2).toBeGreaterThan(0.9999);
    expect(linFit.slope).toBeCloseTo(dk, 6);

    let maxKappaErr = 0;
    let maxThetaErr = 0;
    for (const pt of res.telemetry) {
      const s = pt.sMm;
      const expectedK = k0 + dk * s;
      const expectedTh = th0 + k0 * s + 0.5 * dk * s * s;
      maxKappaErr = Math.max(maxKappaErr, Math.abs(pt.kappa - expectedK));
      maxThetaErr = Math.max(maxThetaErr, Math.abs(pt.thetaRad - expectedTh));
    }
    expect(maxKappaErr).toBeLessThan(1e-6);
    expect(maxThetaErr).toBeLessThan(1e-5);
  });

  it('integrates constant curvature-accel into exact quadratic kappa(s) and cubic theta(s)', () => {
    const L = 60;
    const th0Deg = 10;
    const k0DegCm = 3;
    const dk0DegCm2 = 4;
    const ddkDegCm3 = 6;

    const res = generateDerivativeChainSpine({
      startAngleDeg: th0Deg,
      links: [
        {
          id: 'const-ddk',
          label: 'Accelerazione κ″',
          lengthMm: L,
          driveOrder: 'curvature-accel',
          scale: 1,
          joinContinuity: 'G3',
          startKappaDegPerCm: k0DegCm,
          startKappaRateDegPerCm2: dk0DegCm2,
          knots: [
            { u: 0, v: ddkDegCm3, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: ddkDegCm3, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });

    assertValidPureSpine(res, 'derivative-graph-chain');

    const th0 = th0Deg * DEG;
    const k0 = k0DegCm * DEG_PER_CM_TO_RAD_MM;
    const dk0 = (dk0DegCm2 * DEG) / 100;
    const ddk = (ddkDegCm3 * DEG) / 1000;

    let maxDkErr = 0;
    let maxKappaErr = 0;
    let maxThetaErr = 0;
    for (const pt of res.telemetry) {
      const s = pt.sMm;
      const expectedDk = dk0 + ddk * s;
      const expectedK = k0 + dk0 * s + 0.5 * ddk * s * s;
      const expectedTh = th0 + k0 * s + 0.5 * dk0 * s * s + (ddk * s * s * s) / 6;
      maxDkErr = Math.max(maxDkErr, Math.abs(pt.dkappaDs - expectedDk));
      maxKappaErr = Math.max(maxKappaErr, Math.abs(pt.kappa - expectedK));
      maxThetaErr = Math.max(maxThetaErr, Math.abs(pt.thetaRad - expectedTh));
    }
    expect(maxDkErr).toBeLessThan(1e-6);
    expect(maxKappaErr).toBeLessThan(1e-6);
    expect(maxThetaErr).toBeLessThan(1e-5);
  });

  it('enforces exact G0 corner jump, G1 tangent, G2 curvature, and G3 curvature-rate continuity across a multi-link chain', () => {
    const links: SpineChainLink[] = [
      {
        id: 'l0',
        label: 'Base',
        lengthMm: 35,
        driveOrder: 'curvature',
        scale: 1,
        joinContinuity: 'G1',
        knots: [
          { u: 0, v: 6, continuity: 'C2' },
          { u: 1, v: 26, continuity: 'C2' },
        ],
      },
      {
        id: 'l1',
        label: 'Corner G0',
        lengthMm: 30,
        driveOrder: 'curvature',
        scale: 1,
        joinContinuity: 'G0',
        cornerTurnDeg: 55,
        knots: [
          { u: 0, v: -12, continuity: 'C2' },
          { u: 1, v: -20, continuity: 'C2' },
        ],
      },
      {
        id: 'l2',
        label: 'Tangent G1',
        lengthMm: 32,
        driveOrder: 'curvature',
        scale: 1,
        joinContinuity: 'G1',
        knots: [
          { u: 0, v: 18, continuity: 'C2' },
          { u: 1, v: 30, continuity: 'C2' },
        ],
      },
      {
        id: 'l3',
        label: 'Curvature G2',
        lengthMm: 36,
        driveOrder: 'curvature-rate',
        scale: 1,
        joinContinuity: 'G2',
        knots: [
          { u: 0, v: 5, continuity: 'C2' },
          { u: 1, v: 11, continuity: 'C2' },
        ],
      },
      {
        id: 'l4',
        label: 'Curvature-Rate G3',
        lengthMm: 36,
        driveOrder: 'curvature-rate',
        scale: 1,
        joinContinuity: 'G3',
        knots: [
          // Intentionally offset graph start value (2 vs prev 11) to verify exact G3 shift!
          { u: 0, v: 2, continuity: 'C2' },
          { u: 1, v: -4, continuity: 'C2' },
        ],
      },
    ];

    const res = generateDerivativeChainSpine({ startAngleDeg: 20, links });
    assertValidPureSpine(res, 'derivative-graph-chain');

    expect(res.linkBoundaries).toHaveLength(4);
    expect(res.cornerIndices.length).toBe(1);

    const endOf = (idx: number) => {
      const pts = res.telemetry.filter((p) => p.linkIndex === idx);
      return pts[pts.length - 1];
    };
    const startOf = (idx: number) => {
      const pts = res.telemetry.filter((p) => p.linkIndex === idx);
      return pts[0];
    };

    // 0 -> 1: G0 exact +55 deg corner jump & cubic split without rounding
    const l0End = endOf(0);
    const l1Start = startOf(1);
    const g0DeltaDeg = wrapAngle(l1Start.thetaRad - l0End.thetaRad) * RAD_TO_DEG;
    expect(g0DeltaDeg).toBeCloseTo(55, 3);
    expect(distVec({ x: l0End.x, y: l0End.y }, { x: l1Start.x, y: l1Start.y })).toBeLessThan(1e-9);

    // Verify CubicBezier[] splits cleanly at the G0 corner position
    const cornerPos = res.linkBoundaries[0].pos;
    const cornerSegIdx = res.spine.findIndex((seg) => distVec(seg.p3, cornerPos) < 1e-4);
    expect(cornerSegIdx).toBeGreaterThanOrEqual(0);
    expect(cornerSegIdx).toBeLessThan(res.spine.length - 1);
    const tIn = normVec(evalCubicDeriv1(res.spine[cornerSegIdx], 1));
    const tOut = normVec(evalCubicDeriv1(res.spine[cornerSegIdx + 1], 0));
    const cubicCornerDeg =
      wrapAngle(Math.atan2(tOut.y, tOut.x) - Math.atan2(tIn.y, tIn.x)) * RAD_TO_DEG;
    expect(Math.abs(cubicCornerDeg - 55)).toBeLessThan(3);

    // 1 -> 2: G1 tangent continuous, curvature resets cleanly
    const l1End = endOf(1);
    const l2Start = startOf(2);
    expect(Math.abs(wrapAngle(l2Start.thetaRad - l1End.thetaRad))).toBeLessThan(1e-6);
    expect(Math.abs(l2Start.kappa - l1End.kappa)).toBeGreaterThan(0.02);

    // 2 -> 3: G2 tangent & curvature continuous (|dkappa| < 1e-3)
    const l2End = endOf(2);
    const l3Start = startOf(3);
    expect(Math.abs(wrapAngle(l3Start.thetaRad - l2End.thetaRad))).toBeLessThan(1e-6);
    expect(Math.abs(l3Start.kappa - l2End.kappa)).toBeLessThan(1e-3);

    // 3 -> 4: G3 tangent, curvature, AND curvature-rate continuous (|ddkappa| < 1e-3)
    const l3End = endOf(3);
    const l4Start = startOf(4);
    expect(Math.abs(wrapAngle(l4Start.thetaRad - l3End.thetaRad))).toBeLessThan(1e-6);
    expect(Math.abs(l4Start.kappa - l3End.kappa)).toBeLessThan(1e-3);
    expect(Math.abs(l4Start.dkappaDs - l3End.dkappaDs)).toBeLessThan(1e-3);

    // Junction construction guides exist with G0/G1/G2/G3 labels
    const junctionLabels = res.guides
      .filter((g) => g.kind === 'point' && g.role === 'junction')
      .map((g) => g.label);
    expect(junctionLabels).toEqual(['G0', 'G1', 'G2', 'G3']);
  });

  it('handles angle driveOrder with G1 anchoring and interior step corners cleanly', () => {
    const res = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        {
          id: 'ang-step',
          label: 'Angolo a gradino',
          lengthMm: 60,
          driveOrder: 'angle',
          scale: 1,
          joinContinuity: 'G1',
          knots: [
            { u: 0, v: 0, continuity: 'step' },
            { u: 0.5, v: 90, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 90, continuity: 'C0' },
          ],
        },
        {
          id: 'ang-g1',
          label: 'Proseguimento G1',
          lengthMm: 30,
          driveOrder: 'angle',
          scale: 1,
          joinContinuity: 'G1',
          knots: [
            // Non-zero v(0)=35 must be anchored to thetaIn so theta never jumps at G1!
            { u: 0, v: 35, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 65, continuity: 'C0' },
          ],
        },
      ],
    });

    assertValidPureSpine(res, 'derivative-graph-chain');
    expect(res.cornerIndices.length).toBeGreaterThanOrEqual(1);

    const l0Pts = res.telemetry.filter((p) => p.linkIndex === 0);
    const l1Pts = res.telemetry.filter((p) => p.linkIndex === 1);
    const end0 = l0Pts[l0Pts.length - 1];
    const start1 = l1Pts[0];
    // Anchor check: no jump at G1 join
    expect(Math.abs(wrapAngle(start1.thetaRad - end0.thetaRad))).toBeLessThan(1e-6);
    // Corner geometry check: went +30mm along +x then +30mm along +y
    expect(end0.x).toBeCloseTo(30, 1);
    expect(end0.y).toBeCloseTo(30, 1);
  });

  it('evaluates all 6 DERIVATIVE_CHAIN_PRESETS cleanly with finite CubicBezier[] and valid linkBoundaries', () => {
    const expectedKeys = [
      'straight-to-bend',
      'accelerating-hook',
      'chain-g2-g0-g3',
      's-wave-kappa-rate',
      'teardrop-loop',
      'stem-to-curl-g3',
    ];
    expect(Object.keys(DERIVATIVE_CHAIN_PRESETS).sort()).toEqual([...expectedKeys].sort());

    for (const key of expectedKeys) {
      const preset = DERIVATIVE_CHAIN_PRESETS[key];
      expect(preset.label.length).toBeGreaterThan(0);
      expect(preset.description.length).toBeGreaterThan(0);

      const res = generateDerivativeChainSpine(preset.params);
      assertValidPureSpine(res, 'derivative-graph-chain');
      expect(res.linkBoundaries).toHaveLength(preset.params.links.length - 1);

      let prevU = 0;
      for (const b of res.linkBoundaries) {
        expect(b.u).toBeGreaterThan(prevU);
        expect(b.u).toBeLessThan(1);
        expect(b.sMm).toBeGreaterThan(0);
        expect(b.sMm).toBeLessThan(res.arcLengthMm);
        expect(Number.isFinite(b.pos.x)).toBe(true);
        expect(Number.isFinite(b.pos.y)).toBe(true);
        expect(Number.isFinite(b.thetaDeg)).toBe(true);
        expect(Number.isFinite(b.kappaRadMm)).toBe(true);
        expect(Number.isFinite(b.dkappaDsRadMm2)).toBe(true);
        prevU = b.u;
      }
    }

    // Specific preset invariants
    const sWave = generateDerivativeChainSpine(DERIVATIVE_CHAIN_PRESETS['s-wave-kappa-rate'].params);
    // Curvature crosses smoothly from positive start through zero to negative end
    expect(sWave.telemetry[0].kappa).toBeGreaterThan(0);
    expect(sWave.telemetry[sWave.telemetry.length - 1].kappa).toBeLessThan(0);
    expect(sWave.inflections.length).toBeGreaterThanOrEqual(1);

    const chain3 = generateDerivativeChainSpine(DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params);
    expect(chain3.cornerIndices.length).toBeGreaterThanOrEqual(1);
    expect(chain3.linkBoundaries.map((b) => b.joinContinuity)).toEqual(['G2', 'G0', 'G3']);

    // Default params evaluate cleanly
    const defRes = generateDerivativeChainSpine(DEFAULT_DERIVATIVE_CHAIN_PARAMS);
    assertValidPureSpine(defRes, 'derivative-graph-chain');
  });

  it('respects explicit anchorGraphToJoin: true (smooth inherited start) vs anchorGraphToJoin: false (raw absolute graph values + explicit overrides)', () => {
    const baseLink: SpineChainLink = {
      id: 'base',
      label: 'Base',
      lengthMm: 40,
      driveOrder: 'curvature-rate',
      scale: 1,
      joinContinuity: 'G1',
      startKappaDegPerCm: 10,
      knots: [
        { u: 0, v: 5, continuity: 'C0', spanMode: 'linear' },
        { u: 1, v: 5, continuity: 'C0', spanMode: 'linear' },
      ],
    };
    // After 4 cm with k0 = 10 deg/cm and constant dk = 5 deg/cm^2:
    // end kappa = 10 + 5 * 4 = 30 deg/cm, end dk = 5 deg/cm^2

    // 1. G2 curvature link: anchorGraphToJoin = true shifts graph(0)=4 to 30; false keeps raw 4 -> 14
    const curvAnchored = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'curv-a',
          label: 'Anchored G2',
          lengthMm: 30,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          anchorGraphToJoin: true,
          knots: [
            { u: 0, v: 4, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 14, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });
    const curvRaw = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'curv-r',
          label: 'Raw G2',
          lengthMm: 30,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          anchorGraphToJoin: false,
          knots: [
            { u: 0, v: 4, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 14, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });

    const aL0End = curvAnchored.telemetry.filter((p) => p.linkIndex === 0).at(-1)!;
    const aL1 = curvAnchored.telemetry.filter((p) => p.linkIndex === 1);
    expect(aL1[0].kappa).toBeCloseTo(aL0End.kappa, 6);
    expect(aL1[aL1.length - 1].kappa).toBeCloseTo(40 * DEG_PER_CM_TO_RAD_MM, 5);
    expect(curvAnchored.linkBoundaries[0].anchoredToJoin).toBe(true);

    const rL1 = curvRaw.telemetry.filter((p) => p.linkIndex === 1);
    expect(rL1[0].kappa).toBeCloseTo(4 * DEG_PER_CM_TO_RAD_MM, 6);
    expect(rL1[rL1.length - 1].kappa).toBeCloseTo(14 * DEG_PER_CM_TO_RAD_MM, 6);
    expect(curvRaw.linkBoundaries[0].anchoredToJoin).toBe(false);

    // 2. G3 curvature-rate link: anchorGraphToJoin = true shifts dk(0)=-2 to 5; false keeps raw dk=-2 and honors startKappaOverrideDegPerCm
    const dkAnchored = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'dk-a',
          label: 'Anchored G3',
          lengthMm: 30,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          anchorGraphToJoin: true,
          knots: [
            { u: 0, v: -2, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: -2, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });
    const dkRawOverride = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'dk-r',
          label: 'Raw G3 + override',
          lengthMm: 30,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          anchorGraphToJoin: false,
          startKappaOverrideDegPerCm: -12,
          knots: [
            { u: 0, v: -2, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: -2, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });

    const dkAL1 = dkAnchored.telemetry.filter((p) => p.linkIndex === 1);
    expect(dkAL1[0].kappa).toBeCloseTo(30 * DEG_PER_CM_TO_RAD_MM, 5);
    expect(dkAL1[0].dkappaDs).toBeCloseTo((5 * DEG) / 100, 6);

    const dkRL1 = dkRawOverride.telemetry.filter((p) => p.linkIndex === 1);
    expect(dkRL1[0].kappa).toBeCloseTo(-12 * DEG_PER_CM_TO_RAD_MM, 6);
    expect(dkRL1[0].dkappaDs).toBeCloseTo((-2 * DEG) / 100, 6);

    // 3. G1 link: explicit startKappaOverrideDegPerCm overrides kappa, whereas omitting it inherits prevKappa cleanly
    const g1Inherited = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'g1-inh',
          label: 'G1 default inherit',
          lengthMm: 25,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G1',
          knots: [
            { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 0, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });
    const g1Override = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'g1-ovr',
          label: 'G1 explicit override',
          lengthMm: 25,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G1',
          startKappaOverrideDegPerCm: -8,
          knots: [
            { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 0, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });

    expect(g1Inherited.telemetry.filter((p) => p.linkIndex === 1)[0].kappa).toBeCloseTo(
      30 * DEG_PER_CM_TO_RAD_MM,
      5,
    );
    expect(g1Override.telemetry.filter((p) => p.linkIndex === 1)[0].kappa).toBeCloseTo(
      -8 * DEG_PER_CM_TO_RAD_MM,
      6,
    );

    // 4. G1 angle link with anchorGraphToJoin: false keeps raw non-zero start angle & splits corner
    const angRaw = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'ang-raw',
          label: 'Raw angle',
          lengthMm: 25,
          driveOrder: 'angle',
          scale: 1,
          joinContinuity: 'G1',
          anchorGraphToJoin: false,
          knots: [
            { u: 0, v: 30, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 50, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });
    const angBaseEnd = angRaw.telemetry.filter((p) => p.linkIndex === 0).at(-1)!;
    const angL1Start = angRaw.telemetry.filter((p) => p.linkIndex === 1)[0];
    expect(wrapAngle(angL1Start.thetaRad - angBaseEnd.thetaRad) * RAD_TO_DEG).toBeCloseTo(30, 3);
    expect(angRaw.cornerIndices.length).toBeGreaterThanOrEqual(1);

    // 5. G3 curvature-accel with anchorGraphToJoin: false honors both startKappaOverrideDegPerCm and startKappaRateOverrideDegPerCm2
    const accelRaw = generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        baseLink,
        {
          id: 'acc-raw',
          label: 'Raw accel + overrides',
          lengthMm: 25,
          driveOrder: 'curvature-accel',
          scale: 1,
          joinContinuity: 'G3',
          anchorGraphToJoin: false,
          startKappaOverrideDegPerCm: -6,
          startKappaRateOverrideDegPerCm2: -3,
          knots: [
            { u: 0, v: 2, continuity: 'C0', spanMode: 'linear' },
            { u: 1, v: 2, continuity: 'C0', spanMode: 'linear' },
          ],
        },
      ],
    });
    const accL1 = accelRaw.telemetry.filter((p) => p.linkIndex === 1);
    expect(accL1[0].kappa).toBeCloseTo(-6 * DEG_PER_CM_TO_RAD_MM, 6);
    expect(accL1[0].dkappaDs).toBeCloseTo((-3 * DEG) / 100, 6);
  });
});

// ---------------------------------------------------------------------------
// 3. Paradigm #3: aesthetic-law
// ---------------------------------------------------------------------------

describe('Paradigm #3: aesthetic-law', () => {
  it('matches Euler clothoid (linear kappa) when alpha = -1', () => {
    const res = generateAestheticLawSpine({
      law: 'log-aesthetic',
      lengthMm: 80,
      startAngleDeg: 30,
      alpha: -1,
      kappaStartDegPerCm: 5,
      kappaEndDegPerCm: 45,
    });

    assertValidPureSpine(res, 'aesthetic-law');

    const ss = res.telemetry.map((p) => p.sMm);
    const ks = res.telemetry.map((p) => p.kappa);
    const fit = linearR2(ss, ks);
    expect(fit.r2).toBeGreaterThan(0.9999);
    expect(res.telemetry[0].kappa).toBeCloseTo(5 * DEG_PER_CM_TO_RAD_MM, 6);
    expect(res.telemetry[res.telemetry.length - 1].kappa).toBeCloseTo(
      45 * DEG_PER_CM_TO_RAD_MM,
      6,
    );
  });

  it('matches Nielsen exponential spiral (log kappa linear in s) when alpha = 0', () => {
    const res = generateAestheticLawSpine({
      law: 'log-aesthetic',
      lengthMm: 75,
      startAngleDeg: 45,
      alpha: 0,
      kappaStartDegPerCm: 4,
      kappaEndDegPerCm: 40,
    });

    assertValidPureSpine(res, 'aesthetic-law');

    const ss = res.telemetry.map((p) => p.sMm);
    const logKs = res.telemetry.map((p) => Math.log(Math.abs(p.kappa)));
    const fit = linearR2(ss, logKs);
    expect(fit.r2).toBeGreaterThan(0.9999);

    const mid = res.telemetry[Math.floor(res.telemetry.length / 2)];
    const expectedMid =
      4 * DEG_PER_CM_TO_RAD_MM * Math.pow(40 / 4, mid.u);
    expect(mid.kappa).toBeCloseTo(expectedMid, 5);
  });

  it('produces an inflection near inflectionU in glac-s mode', () => {
    const targetU = 0.42;
    const res = generateAestheticLawSpine({
      law: 'glac-s',
      lengthMm: 85,
      startAngleDeg: 40,
      alpha: 0.4,
      kappaStartDegPerCm: 32,
      kappaEndDegPerCm: 36,
      inflectionU: targetU,
    });

    assertValidPureSpine(res, 'aesthetic-law');
    expect(res.inflections.length).toBeGreaterThanOrEqual(1);
    expect(Math.abs(res.inflections[0].u - targetU)).toBeLessThan(0.03);
  });
});

// ---------------------------------------------------------------------------
// 4. Paradigm #4: heavy-elastica
// ---------------------------------------------------------------------------

describe('Paradigm #4: heavy-elastica', () => {
  it('solves the cantilever BVP with tip curvature residual near zero (|tipKappa| < 0.01)', () => {
    const res = generateHeavyElasticaSpine({
      lengthMm: 82,
      rootAngleDeg: 80,
      stiffness: 1.5,
      taperRatio: 0.45,
      tipLoad: 1.4,
      selfWeight: 0.6,
      windForce: 0.2,
      windAngleDeg: 0,
    });

    assertValidPureSpine(res, 'heavy-elastica');
    const tipKappa = res.telemetry[res.telemetry.length - 1].kappa;
    expect(Math.abs(tipKappa)).toBeLessThan(0.01);
    expect(Math.abs(Number(res.metadata.tipKappaResidual))).toBeLessThan(0.01);
  });

  it('increases downward droop with higher tipLoad and reduces droop with higher stiffness', () => {
    const lightTip = generateHeavyElasticaSpine({
      lengthMm: 80,
      rootAngleDeg: 75,
      stiffness: 1.5,
      taperRatio: 0.5,
      tipLoad: 0.3,
      selfWeight: 0.2,
      windForce: 0,
    });
    const heavyTip = generateHeavyElasticaSpine({
      lengthMm: 80,
      rootAngleDeg: 75,
      stiffness: 1.5,
      taperRatio: 0.5,
      tipLoad: 2.4,
      selfWeight: 0.2,
      windForce: 0,
    });

    const lightTipY = lightTip.exit.pos.y;
    const heavyTipY = heavyTip.exit.pos.y;
    expect(heavyTipY).toBeLessThan(lightTipY - 2);

    const flexible = generateHeavyElasticaSpine({
      lengthMm: 80,
      rootAngleDeg: 75,
      stiffness: 0.7,
      taperRatio: 0.5,
      tipLoad: 1.5,
      selfWeight: 0.4,
      windForce: 0,
    });
    const stiff = generateHeavyElasticaSpine({
      lengthMm: 80,
      rootAngleDeg: 75,
      stiffness: 3.5,
      taperRatio: 0.5,
      tipLoad: 1.5,
      selfWeight: 0.4,
      windForce: 0,
    });

    expect(stiff.exit.pos.y).toBeGreaterThan(flexible.exit.pos.y + 2);
  });
});

// ---------------------------------------------------------------------------
// 5. Paradigm #5: homing-steering
// ---------------------------------------------------------------------------

describe('Paradigm #5: homing-steering', () => {
  it('reaches the target cleanly when orbitBias = 0', () => {
    const stopRadiusMm = 3.0;
    const target = { x: 52, y: 28 };
    const res = generateHomingSteeringSpine({
      maxLengthMm: 140,
      startAngleDeg: 75,
      kappa0DegPerCm: 0,
      targetX: target.x,
      targetY: target.y,
      turnAgility: 2.2,
      damping: 1.4,
      orbitBias: 0,
      stopRadiusMm,
    });

    assertValidPureSpine(res, 'homing-steering');
    expect(res.metadata.reachedTarget).toBe(true);
    expect(distVec(res.exit.pos, target)).toBeLessThanOrEqual(stopRadiusMm + 0.5);
  });

  it('orbits cleanly around the target when orbitBias > 0', () => {
    const target = { x: 42, y: 22 };
    const res = generateHomingSteeringSpine({
      maxLengthMm: 160,
      startAngleDeg: 20,
      kappa0DegPerCm: 2,
      targetX: target.x,
      targetY: target.y,
      turnAgility: 2.0,
      damping: 1.1,
      orbitBias: 0.9,
      stopRadiusMm: 2.0,
    });

    assertValidPureSpine(res, 'homing-steering');
    // Orbits without collapsing into the center immediately and sweeps a large continuous turn
    expect(res.metadata.reachedTarget).toBe(false);
    expect(Math.abs(res.totalTurningDeg)).toBeGreaterThan(120);
  });
});

// ---------------------------------------------------------------------------
// 6. Paradigm #6: two-end-bridge
// ---------------------------------------------------------------------------

describe('Paradigm #6: two-end-bridge', () => {
  const solvers: Array<'mvc-g2' | 'hobby-g2' | 'biarc'> = ['mvc-g2', 'hobby-g2', 'biarc'];

  it.each(solvers)('hits exact start and end endpoints for solver "%s"', (solver) => {
    const spanMm = 76;
    const heightOffsetMm = 18;
    const res = generateTwoEndBridgeSpine({
      solver,
      spanMm,
      heightOffsetMm,
      startAngleDeg: 50,
      endAngleDeg: -30,
      tension: 1.1,
      asymmetry: 0.15,
      bulgeMm: solver === 'hobby-g2' ? 8 : 0,
    });

    assertValidPureSpine(res, 'two-end-bridge');
    const expectedStart = { x: 0, y: 0 };
    const expectedEnd = { x: spanMm, y: heightOffsetMm };

    expect(distVec(res.spine[0].p0, expectedStart)).toBeLessThan(1e-4);
    expect(distVec(res.spine[res.spine.length - 1].p3, expectedEnd)).toBeLessThan(1e-4);
    expect(distVec(res.entry.pos, expectedStart)).toBeLessThan(1e-4);
    expect(distVec(res.exit.pos, expectedEnd)).toBeLessThan(1e-4);
  });
});

// ---------------------------------------------------------------------------
// 7. Paradigm #7: shape-traits
// ---------------------------------------------------------------------------

describe('Paradigm #7: shape-traits', () => {
  it('respects spanMm and produces an inflection when sWave > 0.5', () => {
    const spanMm = 84;
    const archOnly = generateShapeTraitsSpine({
      spanMm,
      archHeightMm: 24,
      apexU: 0.5,
      fullness: 0.9,
      sWave: 0,
      tipCurlDeg: 0,
    });
    assertValidPureSpine(archOnly, 'shape-traits');
    expect(archOnly.exit.pos.x).toBeCloseTo(spanMm, 2);
    expect(archOnly.exit.pos.y).toBeCloseTo(0, 2);

    const sCurve = generateShapeTraitsSpine({
      spanMm,
      archHeightMm: 26,
      apexU: 0.36,
      fullness: 0.9,
      sWave: 0.85,
      tipCurlDeg: 0,
    });
    assertValidPureSpine(sCurve, 'shape-traits');
    expect(sCurve.exit.pos.x).toBeCloseTo(spanMm, 2);
    expect(sCurve.exit.pos.y).toBeCloseTo(0, 2);
    expect(sCurve.inflections.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// 8. Paradigm #8: corridor-glide
// ---------------------------------------------------------------------------

describe('Paradigm #8: corridor-glide', () => {
  it('stays strictly inside the corridor (maxEtaRatio <= 1.0) across straight and bent corridors', () => {
    const cases = [
      { lengthMm: 110, corridorWidthMm: 20, corridorBendDeg: 0, launchAngleDeg: 55, naturalTurnDegPerCm: 8, wallStiffness: 1.8 },
      { lengthMm: 130, corridorWidthMm: 16, corridorBendDeg: 45, launchAngleDeg: -60, naturalTurnDegPerCm: -12, wallStiffness: 2.2 },
      { lengthMm: 100, corridorWidthMm: 12, corridorBendDeg: -65, launchAngleDeg: 65, naturalTurnDegPerCm: 15, wallStiffness: 3.0 },
    ];

    for (const params of cases) {
      const res = generateCorridorGlideSpine(params);
      assertValidPureSpine(res, 'corridor-glide');
      const maxEtaRatio = Number(res.metadata.maxEtaRatio);
      expect(Number.isFinite(maxEtaRatio)).toBe(true);
      expect(maxEtaRatio).toBeLessThanOrEqual(1.0);
    }
  });
});

// ---------------------------------------------------------------------------
// 9. CurveGeneratorRegistry: All 8 Pure-Spine Paradigms
// ---------------------------------------------------------------------------

describe('CurveGeneratorRegistry: all 8 pure-spine paradigms', () => {
  const allEightIds: SpineParadigmId[] = [
    'start-jet',
    'derivative-graph-chain',
    'aesthetic-law',
    'heavy-elastica',
    'homing-steering',
    'two-end-bridge',
    'shape-traits',
    'corridor-glide',
  ];

  it('registers all 8 pure-spine paradigm IDs and generates valid curves via generateCurve(id)', () => {
    for (const id of allEightIds) {
      const desc = getCurveGenerator(id);
      expect(desc, `Expected generator "${id}" to be registered`).toBeDefined();
      const result = generateCurve(id);
      assertValidGeneratedCurve(result, id);
    }
  });

  it('supports preset, lengthScale, startAngleDeg, and scale overrides on derivative-graph-chain via generateCurve', () => {
    const base = generateCurve('derivative-graph-chain', {
      preset: 'chain-g2-g0-g3',
      lengthScale: 1,
      startAngleDeg: 80,
      scale: 1,
    });
    const scaled = generateCurve('derivative-graph-chain', {
      preset: 'chain-g2-g0-g3',
      lengthScale: 1.25,
      startAngleDeg: 45,
      scale: 0.8,
    });
    assertValidGeneratedCurve(base, 'derivative-graph-chain');
    assertValidGeneratedCurve(scaled, 'derivative-graph-chain');
    expect(scaled.arcLengthMm).toBeGreaterThan(base.arcLengthMm * 1.15);
    const entryAngleDeg = Math.atan2(scaled.entry.tangent.y, scaled.entry.tangent.x) * RAD_TO_DEG;
    expect(Math.abs(wrapAngle((entryAngleDeg - 45) * DEG) * RAD_TO_DEG)).toBeLessThan(2);
  });
});

// ---------------------------------------------------------------------------
// 10. Direct-on-Sign Rich Handle Guides & Chain Junction Metadata
// ---------------------------------------------------------------------------

describe('Direct-on-Sign rich handles across all 8 paradigms', () => {
  const validKinds = new Set<SpineHandleKind>(['position', 'angle', 'vector', 'scalar']);

  function assertRichHandles(label: string, res: PureSpineResult, minCount = 3): void {
    const handleGuides = res.guides.filter(
      (g): g is Extract<typeof g, { kind: 'point' | 'ray' }> =>
        (g.kind === 'point' || g.kind === 'ray') && Boolean(g.handle),
    );
    expect(
      handleGuides.length,
      `Expected >= ${minCount} rich handle guides for ${label}`,
    ).toBeGreaterThanOrEqual(minCount);

    const seenIds = new Set<string>();
    for (const g of handleGuides) {
      const h = g.handle!;
      expect(typeof h.id).toBe('string');
      expect(h.id.length).toBeGreaterThan(0);
      expect(seenIds.has(h.id), `Duplicate handle id "${h.id}" in ${label}`).toBe(false);
      seenIds.add(h.id);
      expect(g.draggableId).toBe(h.id);
      expect(validKinds.has(h.kind), `Invalid handle kind "${h.kind}" for ${h.id}`).toBe(true);
      expect(typeof h.hint).toBe('string');
      expect(h.hint.trim().length).toBeGreaterThan(5);

      if (g.kind === 'point') {
        expect(Number.isFinite(g.pos.x)).toBe(true);
        expect(Number.isFinite(g.pos.y)).toBe(true);
      } else {
        expect(Number.isFinite(g.from.x)).toBe(true);
        expect(Number.isFinite(g.from.y)).toBe(true);
        expect(Number.isFinite(g.to.x)).toBe(true);
        expect(Number.isFinite(g.to.y)).toBe(true);
      }

      if (h.railOrigin) {
        expect(Number.isFinite(h.railOrigin.x)).toBe(true);
        expect(Number.isFinite(h.railOrigin.y)).toBe(true);
      }
      if (h.railAxis) {
        expect(Number.isFinite(h.railAxis.x)).toBe(true);
        expect(Number.isFinite(h.railAxis.y)).toBe(true);
        const axisLen = Math.hypot(h.railAxis.x, h.railAxis.y);
        expect(axisLen).toBeCloseTo(1, 3);
      }
    }
  }

  it('emits >= 3 valid rich handle guides with Italian hints and finite unit railAxis for all 8 paradigms', () => {
    const cases: Array<{ label: string; res: PureSpineResult }> = [
      {
        label: 'derivative-graph-chain',
        res: generateDerivativeChainSpine(DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params, 1),
      },
      { label: 'start-jet', res: generateStartJetSpine() },
      {
        label: 'aesthetic-law (log-aesthetic)',
        res: generateAestheticLawSpine({ law: 'log-aesthetic' }),
      },
      {
        label: 'aesthetic-law (glac-s)',
        res: generateAestheticLawSpine({ law: 'glac-s' }),
      },
      {
        label: 'aesthetic-law (intrinsic-catenary)',
        res: generateAestheticLawSpine({ law: 'intrinsic-catenary' }),
      },
      { label: 'heavy-elastica', res: generateHeavyElasticaSpine() },
      { label: 'homing-steering', res: generateHomingSteeringSpine() },
      { label: 'two-end-bridge', res: generateTwoEndBridgeSpine() },
      { label: 'shape-traits', res: generateShapeTraitsSpine() },
      { label: 'corridor-glide', res: generateCorridorGlideSpine() },
    ];

    for (const c of cases) {
      assertRichHandles(c.label, c.res, 3);
    }
  });

  it('emits chain handles, G0 corner handles, and junctionLinkIndex + junctionAnchored metadata for selectedLinkIndex', () => {
    const preset = DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params;
    for (let sel = 0; sel < preset.links.length; sel++) {
      const res = generateDerivativeChainSpine(preset, sel);
      const handleMap = new Map(
        res.guides
          .filter(
            (g): g is Extract<typeof g, { kind: 'point' | 'ray' }> =>
              (g.kind === 'point' || g.kind === 'ray') && Boolean(g.handle),
          )
          .map((g) => [g.handle!.id, g]),
      );

      expect(handleMap.has('chain-start-angle')).toBe(true);
      expect(handleMap.has('chain-link-length')).toBe(true);
      expect(handleMap.has('chain-link-scale')).toBe(true);
      expect(handleMap.get('chain-link-length')?.linkIndex).toBe(sel);
      expect(handleMap.get('chain-link-scale')?.linkIndex).toBe(sel);
      // Link index 2 in chain-g2-g0-g3 is G0 -> must emit chain-corner-2
      expect(handleMap.has('chain-corner-2')).toBe(true);
      expect(handleMap.get('chain-corner-2')?.handle?.kind).toBe('angle');

      const junctions = res.guides.filter(
        (g): g is Extract<typeof g, { kind: 'point' }> =>
          g.kind === 'point' && g.role === 'junction',
      );
      expect(junctions.map((j) => j.junctionLinkIndex)).toEqual([1, 2, 3]);
      for (const j of junctions) {
        expect(typeof j.junctionAnchored).toBe('boolean');
        expect(Number.isFinite(j.pos.x)).toBe(true);
        expect(Number.isFinite(j.pos.y)).toBe(true);
      }
      // Link 1 (G2) anchored true, Link 2 (G0) anchored false, Link 3 (G3) anchored true
      expect(junctions.map((j) => j.junctionAnchored)).toEqual([true, false, true]);
    }
  });
});

// ---------------------------------------------------------------------------
// 11. Graph Studio Pure Helpers: fitPolylineToRule3Knots & buildQuickShapeKnots
// ---------------------------------------------------------------------------

describe('Graph Studio pure helpers', () => {
  function sampleFn(fn: (u: number) => number, count = 80): Array<{ u: number; v: number }> {
    const out: Array<{ u: number; v: number }> = [];
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      out.push({ u, v: fn(u) });
    }
    return out;
  }

  function maxReconError(knots: EnvelopeKnot[], fn: (u: number) => number, samples = 60): number {
    const compiled = compileSpineGraph(knots);
    let maxErr = 0;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const err = Math.abs(evalCompiledSpineGraph(compiled, u).value - fn(u));
      if (err > maxErr) maxErr = err;
    }
    return maxErr;
  }

  it('fitPolylineToRule3Knots reconstructs smooth ramp, arch, and S-wave within tolerance using <= 7 knots', () => {
    const smoothCases: Array<{
      name: string;
      fn: (u: number) => number;
      maxTol: number;
    }> = [
      { name: 'ramp', fn: (u) => -10 + 50 * u, maxTol: 1.5 },
      { name: 'arch', fn: (u) => 40 * Math.sin(Math.PI * u), maxTol: 2.5 },
      { name: 's-wave', fn: (u) => 36 * Math.sin(2 * Math.PI * u), maxTol: 3.5 },
    ];

    for (const c of smoothCases) {
      const knots = fitPolylineToRule3Knots(sampleFn(c.fn, 96), {
        maxKnots: 7,
        relTolerance: 0.03,
      });
      expect(knots.length, `${c.name} knot count`).toBeGreaterThanOrEqual(2);
      expect(knots.length, `${c.name} knot cap`).toBeLessThanOrEqual(7);
      expect(knots[0].u).toBeCloseTo(0, 6);
      expect(knots[knots.length - 1].u).toBeCloseTo(1, 6);
      for (let i = 1; i < knots.length; i++) {
        expect(knots[i].u).toBeGreaterThan(knots[i - 1].u);
      }
      const err = maxReconError(knots, c.fn);
      expect(err, `${c.name} reconstruction error`).toBeLessThanOrEqual(c.maxTol);
    }
  });

  it('fitPolylineToRule3Knots detects and preserves sharp C0 V-corners', () => {
    const vCorner = (u: number) => (u <= 0.5 ? 80 * u : 80 * (1 - u));
    const knots = fitPolylineToRule3Knots(sampleFn(vCorner, 96), {
      maxKnots: 7,
      relTolerance: 0.03,
    });
    expect(knots.length).toBeGreaterThanOrEqual(3);
    expect(knots.length).toBeLessThanOrEqual(7);

    const apexKnot = knots.find(
      (k) => Math.abs(k.u - 0.5) < 0.06 && k.continuity === 'C0',
    );
    expect(apexKnot, 'Expected sharp C0 corner knot near u = 0.5').toBeDefined();
    expect(apexKnot!.v).toBeGreaterThan(34);
    expect(maxReconError(knots, vCorner)).toBeLessThan(3.5);
  });

  it('buildQuickShapeKnots produces valid strictly monotonic knots for all 6 quick shapes', () => {
    const shapes: GraphQuickShapeId[] = ['flat', 'ramp', 'arch', 's-wave', 'peak', 'mirror-y'];
    const current: EnvelopeKnot[] = [
      { u: 0, v: 12, continuity: 'C1', slope: 20, outSlope: 20 },
      { u: 0.5, v: 30, continuity: 'C2' },
      { u: 1, v: -18, continuity: 'C1', slope: -15 },
    ];
    const safeScale = 30;
    const yMin = -60;
    const yMax = 60;

    for (const shape of shapes) {
      const out = buildQuickShapeKnots(shape, current, safeScale, yMin, yMax);
      expect(out.length, `shape ${shape}`).toBeGreaterThanOrEqual(2);
      expect(out[0].u).toBe(0);
      expect(out[out.length - 1].u).toBe(1);
      for (let i = 0; i < out.length; i++) {
        expect(Number.isFinite(out[i].u)).toBe(true);
        expect(Number.isFinite(out[i].v)).toBe(true);
        expect(out[i].v).toBeGreaterThanOrEqual(yMin);
        expect(out[i].v).toBeLessThanOrEqual(yMax);
        if (i > 0) {
          expect(out[i].u).toBeGreaterThan(out[i - 1].u);
        }
      }

      if (shape === 'flat') {
        expect(out.every((k) => k.v === 0)).toBe(true);
      } else if (shape === 'ramp') {
        expect(out[out.length - 1].v).toBeGreaterThan(out[0].v);
      } else if (shape === 'arch') {
        const mid = out.find((k) => Math.abs(k.u - 0.5) < 1e-6);
        expect(mid?.v).toBeCloseTo(safeScale, 4);
      } else if (shape === 's-wave') {
        expect(out.some((k) => k.v > 0)).toBe(true);
        expect(out.some((k) => k.v < 0)).toBe(true);
      } else if (shape === 'peak') {
        const mid = out.find((k) => Math.abs(k.u - 0.5) < 1e-6);
        expect(mid?.continuity).toBe('C0');
        expect(mid?.v).toBeCloseTo(safeScale, 4);
      } else if (shape === 'mirror-y') {
        expect(out[0].v).toBe(-12);
        expect(out[0].slope).toBe(-20);
        expect(out[0].outSlope).toBe(-20);
        expect(out[1].v).toBe(-30);
        expect(out[2].v).toBe(18);
      }
    }
  });
});

