import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WOBBLE,
  addVec,
  applyWobbleToSamples,
  attachBranchFromStation,
  computeCurvatureComb,
  computeSpineBounds,
  composeModuleChain,
  connectSockets,
  connectSocketsFair,
  createSocket,
  crossVec,
  cubicArcLength,
  distVec,
  dividePureSpine,
  dotVec,
  enforceChainContinuity,
  ensureWinding,
  evalCubic,
  evalCubicCurvature,
  evalCubicDeriv1,
  evalCubicDeriv2,
  fbm1D,
  fbm2D,
  fitHobbySpline,
  fitSmoothCubics,
  hashSeed,
  hobbyVelocity,
  lenVec,
  lerpVec,
  measureJoinDelta,
  mulberry32,
  normVec,
  parseStrokesJson,
  perpLeft,
  polygonSignedArea,
  rotVec,
  sampleSpineByArcLength,
  scaleVec,
  serializeStrokesJson,
  spineArcLength,
  subVec,
  valueNoise1D,
  type CubicBezier,
  type NamedModule,
  type PenStrategyId,
  type SocketFrame,
  type Stroke,
  type Vec2,
} from '../src/core/index';

describe('prng & noise', () => {
  it('hashSeed produces deterministic FNV-1a uint32 values', () => {
    const a1 = hashSeed('segno-core');
    const a2 = hashSeed('segno-core');
    const b = hashSeed('segno-core-2');
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(Number.isInteger(a1)).toBe(true);
    expect(a1).toBeGreaterThanOrEqual(0);
    expect(a1).toBeLessThanOrEqual(0xffffffff);
    expect(hashSeed(42)).toBe(hashSeed('42'));
    expect(hashSeed(0)).not.toBe(hashSeed(1));
  });

  it('mulberry32 is deterministic and yields values in [0, 1)', () => {
    const r1 = mulberry32(hashSeed('flower'));
    const r2 = mulberry32(hashSeed('flower'));
    let sum = 0;
    for (let i = 0; i < 500; i++) {
      const v1 = r1();
      const v2 = r2();
      expect(v1).toBe(v2);
      expect(v1).toBeGreaterThanOrEqual(0);
      expect(v1).toBeLessThan(1);
      sum += v1;
    }
    const mean = sum / 500;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.6);
  });

  it('valueNoise1D, fbm1D, and fbm2D stay strictly in [-1, 1] and remain smooth', () => {
    const seed = hashSeed('wobble-noise');
    let prev = valueNoise1D(0, seed);
    for (let i = 0; i <= 200; i++) {
      const x = i * 0.05;
      const n1 = valueNoise1D(x, seed);
      const f1 = fbm1D(x, seed);
      const f2 = fbm2D(x, x * 0.7 - 1.3, seed);
      expect(n1).toBeGreaterThanOrEqual(-1);
      expect(n1).toBeLessThanOrEqual(1);
      expect(f1).toBeGreaterThanOrEqual(-1);
      expect(f1).toBeLessThanOrEqual(1);
      expect(f2).toBeGreaterThanOrEqual(-1);
      expect(f2).toBeLessThanOrEqual(1);
      if (i > 0) {
        expect(Math.abs(n1 - prev)).toBeLessThan(0.25);
      }
      prev = n1;
    }
    expect(fbm1D(Number.NaN, seed)).toBe(0);
    expect(fbm2D(1, Number.POSITIVE_INFINITY, seed)).toBe(0);
  });
});

describe('geometry & arc-length precision', () => {
  it('vector operations and winding helpers satisfy right-handed y-up conventions', () => {
    const a: Vec2 = { x: 3, y: 4 };
    const b: Vec2 = { x: -1, y: 2 };
    expect(addVec(a, b)).toEqual({ x: 2, y: 6 });
    expect(subVec(a, b)).toEqual({ x: 4, y: 2 });
    expect(scaleVec(b, 2)).toEqual({ x: -2, y: 4 });
    expect(dotVec(a, b)).toBe(5);
    expect(crossVec({ x: 1, y: 0 }, { x: 0, y: 1 })).toBe(1);
    expect(lenVec(a)).toBeCloseTo(5, 10);
    expect(distVec({ x: 0, y: 0 }, a)).toBeCloseTo(5, 10);
    expect(normVec({ x: 0, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(perpLeft({ x: 1, y: 0 })).toEqual({ x: 0, y: 1 });
    expect(lerpVec({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.25)).toEqual({
      x: 2.5,
      y: 5,
    });
    const r = rotVec({ x: 1, y: 0 }, Math.PI / 2);
    expect(r.x).toBeCloseTo(0, 10);
    expect(r.y).toBeCloseTo(1, 10);

    const ccwSquare: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(polygonSignedArea(ccwSquare)).toBeCloseTo(100, 10);
    const cwSquare = ensureWinding(ccwSquare, false);
    expect(polygonSignedArea(cwSquare)).toBeCloseTo(-100, 10);
    expect(polygonSignedArea(ensureWinding(cwSquare, true))).toBeCloseTo(100, 10);
  });

  it('cubicArcLength matches straight line and quarter circle within < 0.1% error', () => {
    const line: CubicBezier = {
      p0: { x: 0, y: 0 },
      p1: { x: 10, y: 0 },
      p2: { x: 20, y: 0 },
      p3: { x: 30, y: 0 },
    };
    expect(cubicArcLength(line)).toBeCloseTo(30, 8);
    expect(evalCubicCurvature(line, 0.5)).toBe(0);

    // Classic cubic Bezier approximation of quarter circle of radius R = 20 mm
    const R = 20;
    const k = (4 / 3) * (Math.SQRT2 - 1);
    const quarterCircle: CubicBezier = {
      p0: { x: R, y: 0 },
      p1: { x: R, y: R * k },
      p2: { x: R * k, y: R },
      p3: { x: 0, y: R },
    };
    const expectedQuarter = (Math.PI * R) / 2;
    const measuredQuarter = cubicArcLength(quarterCircle);
    const relErr = Math.abs(measuredQuarter - expectedQuarter) / expectedQuarter;
    expect(relErr).toBeLessThan(0.001); // < 0.1%

    // Verify curvature of quarter circle at midpoint (~1/R = 0.05 1/mm, CCW positive)
    const kappaMid = evalCubicCurvature(quarterCircle, 0.5);
    expect(kappaMid).toBeCloseTo(1 / R, 3);
    expect(evalCubic(quarterCircle, 0)).toEqual({ x: R, y: 0 });
    expect(evalCubic(quarterCircle, 1)).toEqual({ x: 0, y: R });
    expect(evalCubicDeriv1(quarterCircle, 0).y).toBeCloseTo(3 * R * k, 8);
    expect(evalCubicDeriv2(quarterCircle, 0).x).toBeCloseTo(6 * (R * k - R), 8);

    // Zero-derivative safety
    const collapsed: CubicBezier = {
      p0: { x: 5, y: 5 },
      p1: { x: 5, y: 5 },
      p2: { x: 5, y: 5 },
      p3: { x: 5, y: 5 },
    };
    expect(evalCubicCurvature(collapsed, 0)).toBe(0);
    expect(cubicArcLength(collapsed)).toBe(0);
  });

  it('sampleSpineByArcLength produces uniform spacing, exact endpoints, unit frames, and clamps short segments', () => {
    const sCurve: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 0, y: 18 },
        p2: { x: 14, y: 22 },
        p3: { x: 18, y: 40 },
      },
      {
        p0: { x: 18, y: 40 },
        p1: { x: 22, y: 58 },
        p2: { x: 8, y: 74 },
        p3: { x: 12, y: 92 },
      },
    ];
    const totalLen = spineArcLength(sCurve);
    const samples = sampleSpineByArcLength(sCurve, 0.35);
    expect(samples.length).toBeGreaterThan(200);
    expect(samples[0].pos).toEqual(sCurve[0].p0);
    expect(samples[samples.length - 1].pos).toEqual(sCurve[1].p3);
    expect(samples[0].u).toBe(0);
    expect(samples[samples.length - 1].u).toBe(1);
    expect(samples[samples.length - 1].s).toBeCloseTo(totalLen, 6);

    const expectedStep = totalLen / (samples.length - 1);
    for (let i = 0; i < samples.length; i++) {
      const samp = samples[i];
      expect(lenVec(samp.tangent)).toBeCloseTo(1, 8);
      expect(lenVec(samp.normal)).toBeCloseTo(1, 8);
      expect(dotVec(samp.tangent, samp.normal)).toBeCloseTo(0, 8);
      expect(crossVec(samp.tangent, samp.normal)).toBeCloseTo(1, 8);
      if (i > 0) {
        const chordDist = distVec(samples[i - 1].pos, samp.pos);
        expect(Math.abs(chordDist - expectedStep)).toBeLessThan(0.02);
      }
    }

    // Very short & collapsed segments
    const tinySeg: CubicBezier[] = [
      {
        p0: { x: 1, y: 2 },
        p1: { x: 1.02, y: 2 },
        p2: { x: 1.04, y: 2 },
        p3: { x: 1.06, y: 2 },
      },
    ];
    const tinySamples = sampleSpineByArcLength(tinySeg, 0.35);
    expect(tinySamples).toHaveLength(2);
    expect(tinySamples[0].pos).toEqual({ x: 1, y: 2 });
    expect(tinySamples[1].pos).toEqual({ x: 1.06, y: 2 });
    expect(lenVec(tinySamples[0].tangent)).toBeCloseTo(1, 8);

    const zeroSeg: CubicBezier[] = [
      {
        p0: { x: 3, y: 4 },
        p1: { x: 3, y: 4 },
        p2: { x: 3, y: 4 },
        p3: { x: 3, y: 4 },
      },
    ];
    const zeroSamples = sampleSpineByArcLength(zeroSeg);
    expect(zeroSamples).toHaveLength(2);
    expect(Number.isFinite(zeroSamples[0].curvature)).toBe(true);
    expect(lenVec(zeroSamples[0].normal)).toBeCloseTo(1, 8);
  });

  it('computeSpineBounds finds tight extrema and fitSmoothCubics yields NaN-free G1 cubics', () => {
    const arch: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 0, y: 20 },
        p2: { x: 20, y: 20 },
        p3: { x: 20, y: 0 },
      },
    ];
    const bounds = computeSpineBounds(arch);
    expect(bounds.x).toBeCloseTo(0, 8);
    expect(bounds.y).toBeCloseTo(0, 8);
    expect(bounds.width).toBeCloseTo(20, 8);
    expect(bounds.height).toBeCloseTo(15, 8); // peak of 3*(0.5)*(0.5)*20 = 15

    const pts: Vec2[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 }, // duplicate point test
      { x: 8, y: 14 },
      { x: 18, y: 10 },
      { x: 28, y: 24 },
    ];
    const fitted = fitSmoothCubics(pts, 0.5);
    expect(fitted).toHaveLength(3);
    for (let i = 0; i < fitted.length; i++) {
      const seg = fitted[i];
      expect(Number.isFinite(seg.p1.x)).toBe(true);
      expect(Number.isFinite(seg.p2.y)).toBe(true);
      if (i > 0) {
        const join = measureJoinDelta(fitted[i - 1], seg);
        expect(join.posGapMm).toBeCloseTo(0, 8);
        expect(join.tangentAngleDeg).toBeLessThan(1e-4);
      }
    }
    expect(fitSmoothCubics([{ x: 1, y: 1 }])).toEqual([]);
  });
});

describe('continuity & curvature comb', () => {
  const prev: CubicBezier = {
    p0: { x: 0, y: 0 },
    p1: { x: -8, y: 12 },
    p2: { x: -4, y: 24 },
    p3: { x: 4, y: 32 },
  };
  const rawNext: CubicBezier = {
    p0: { x: 7, y: 35 },
    p1: { x: 18, y: 36 },
    p2: { x: 26, y: 48 },
    p3: { x: 20, y: 60 },
  };

  it('enforces G0, G1, C1, and exact G2 continuity across segment joins', () => {
    const g0 = enforceChainContinuity(prev, rawNext, 'G0');
    const d0 = measureJoinDelta(prev, g0);
    expect(d0.posGapMm).toBeCloseTo(0, 8);
    expect(d0.tangentAngleDeg).toBeGreaterThan(5);

    const g1 = enforceChainContinuity(prev, rawNext, 'G1', 1.2);
    const d1 = measureJoinDelta(prev, g1);
    expect(d1.posGapMm).toBeCloseTo(0, 8);
    expect(d1.tangentAngleDeg).toBeLessThan(1e-6);
    expect(distVec(g1.p0, g1.p1)).toBeCloseTo(distVec(prev.p2, prev.p3) * 1.2, 6);

    const c1 = enforceChainContinuity(prev, rawNext, 'C1');
    const dc1 = measureJoinDelta(prev, c1);
    expect(dc1.posGapMm).toBeCloseTo(0, 8);
    expect(dc1.tangentAngleDeg).toBeLessThan(1e-6);
    expect(evalCubicDeriv1(c1, 0).x).toBeCloseTo(evalCubicDeriv1(prev, 1).x, 8);
    expect(evalCubicDeriv1(c1, 0).y).toBeCloseTo(evalCubicDeriv1(prev, 1).y, 8);

    const g2 = enforceChainContinuity(prev, rawNext, 'G2', 0.85);
    const d2 = measureJoinDelta(prev, g2);
    expect(d2.posGapMm).toBeCloseTo(0, 8);
    expect(d2.tangentAngleDeg).toBeLessThan(1e-6);
    expect(Math.abs(d2.deltaKappa)).toBeLessThan(1e-4);
    expect(Math.abs(d2.deltaKappa)).toBeLessThan(1e-10);
  });

  it('attaches branches honoring continuity and computes curvature comb needles', () => {
    const samples = sampleSpineByArcLength([prev], 0.5);
    const mid = samples[Math.floor(samples.length / 2)];
    const target: Vec2 = { x: 24, y: 28 };

    const bG0 = attachBranchFromStation(mid, target, 'G0', -0.7);
    expect(bG0.p0).toEqual(mid.pos);
    expect(bG0.p3).toEqual(target);
    const angleG0 = Math.acos(
      Math.max(-1, Math.min(1, dotVec(mid.tangent, normVec(subVec(bG0.p1, bG0.p0))))),
    );
    expect(angleG0).toBeCloseTo(0.7, 4);

    const bG1 = attachBranchFromStation(mid, target, 'G1');
    expect(dotVec(mid.tangent, normVec(subVec(bG1.p1, bG1.p0)))).toBeCloseTo(1, 8);

    const bG2 = attachBranchFromStation(mid, target, 'G2');
    expect(dotVec(mid.tangent, normVec(subVec(bG2.p1, bG2.p0)))).toBeCloseTo(1, 8);
    expect(Math.abs(evalCubicCurvature(bG2, 0) - mid.curvature)).toBeLessThan(1e-6);

    const comb = computeCurvatureComb(samples, 10);
    expect(comb).toHaveLength(samples.length);
    for (let i = 0; i < comb.length; i++) {
      expect(distVec(comb[i].base, comb[i].tip)).toBeCloseTo(
        Math.abs(samples[i].curvature) * 10,
        6,
      );
    }
  });
});

describe('wobble deformation & endpoint pinning', () => {
  it('pins endpoints strictly within < 1e-6 mm under strong normal, curvature, and jag wobble', () => {
    const spine: CubicBezier[] = [
      {
        p0: { x: 2, y: 3 },
        p1: { x: 6, y: 24 },
        p2: { x: 18, y: 36 },
        p3: { x: 14, y: 58 },
      },
    ];
    const pure = sampleSpineByArcLength(spine, 0.35);

    const untouched = applyWobbleToSamples(pure, undefined, 'pin-test');
    expect(untouched[10].pos).toEqual(pure[10].pos);
    expect(DEFAULT_WOBBLE.normalAmpMm).toBe(0);

    const wobbled = applyWobbleToSamples(
      pure,
      {
        normalAmpMm: 1.4,
        normalFreq: 0.2,
        curvatureAmp: 0.32,
        curvatureFreq: 0.08,
        jagAmpMm: 0.75,
        jagDensity: 0.6,
        endpointWindowPower: 1.5,
      },
      'botanical-stem-seed',
    );

    expect(wobbled).toHaveLength(pure.length);
    expect(distVec(wobbled[0].pos, pure[0].pos)).toBeLessThan(1e-6);
    expect(
      distVec(wobbled[wobbled.length - 1].pos, pure[pure.length - 1].pos),
    ).toBeLessThan(1e-6);

    // Interior points actually moved deterministically
    const midIdx = Math.floor(pure.length / 2);
    expect(distVec(wobbled[midIdx].pos, pure[midIdx].pos)).toBeGreaterThan(0.05);

    // Recomputed frame validity
    for (let i = 0; i < wobbled.length; i++) {
      expect(lenVec(wobbled[i].tangent)).toBeCloseTo(1, 8);
      expect(lenVec(wobbled[i].normal)).toBeCloseTo(1, 8);
      expect(Number.isFinite(wobbled[i].curvature)).toBe(true);
      if (i > 0) {
        expect(wobbled[i].s).toBeGreaterThanOrEqual(wobbled[i - 1].s);
      }
    }

    // Same seed matches byte-for-byte
    const wobbledAgain = applyWobbleToSamples(
      pure,
      {
        normalAmpMm: 1.4,
        normalFreq: 0.2,
        curvatureAmp: 0.32,
        curvatureFreq: 0.08,
        jagAmpMm: 0.75,
        jagDensity: 0.6,
        endpointWindowPower: 1.5,
      },
      'botanical-stem-seed',
    );
    expect(wobbledAgain[midIdx].pos).toEqual(wobbled[midIdx].pos);
  });
});

describe('socket, graph division, module chaining & Segno JSON round-trip', () => {
  it('createSocket and connectSockets honor G0, G1, C1, and exact G2 curvature', () => {
    const exit = createSocket({ x: 0, y: 0 }, { x: 1, y: 1 }, 'low', 'G2', 0.045);
    const entry = createSocket({ x: 18, y: 10 }, { x: 1, y: -0.2 }, 'high', 'G1', 0);

    const segG2 = connectSockets(exit, entry, 'G2');
    expect(segG2.p0).toEqual(exit.pos);
    expect(segG2.p3).toEqual(entry.pos);
    expect(dotVec(normVec(evalCubicDeriv1(segG2, 0)), exit.tangent)).toBeCloseTo(1, 8);
    expect(Math.abs(evalCubicCurvature(segG2, 0) - exit.curvature)).toBeLessThan(1e-4);

    const segG1 = connectSockets(exit, entry, 'G1');
    expect(dotVec(normVec(evalCubicDeriv1(segG1, 0)), exit.tangent)).toBeCloseTo(1, 8);
    expect(dotVec(normVec(evalCubicDeriv1(segG1, 1)), entry.tangent)).toBeCloseTo(1, 8);
  });

  it('dividePureSpine never mutates spine and produces evenly spaced stations', () => {
    const spine: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: -12, y: 18 },
        p2: { x: 14, y: 38 },
        p3: { x: 2, y: 56 },
      },
    ];
    const snapshot = JSON.stringify(spine);
    const stations = dividePureSpine(spine, 6, 0.1, 0.1);
    expect(JSON.stringify(spine)).toBe(snapshot);
    expect(stations).toHaveLength(6);

    const total = spineArcLength(spine);
    const expectedGap = (total * 0.8) / 5;
    for (let i = 1; i < stations.length; i++) {
      expect(Math.abs(stations[i].s - stations[i - 1].s - expectedGap)).toBeLessThan(
        1e-4,
      );
    }
    expect(stations[0].u).toBeCloseTo(0.1, 8);
    expect(stations[5].u).toBeCloseTo(0.9, 8);
  });

  it('composeModuleChain chains Gambo -> Gambo preserving G2 flow and collecting dots/sockets', () => {
    const makeGambo = (lengthMm: number, swayMm: number): NamedModule => ({
      name: `Gambo_${lengthMm}`,
      build: (input: SocketFrame, seed) => {
        const dir = normVec(input.tangent);
        const n = perpLeft(dir);
        const p0 = input.pos;
        const h = lengthMm * 0.36;
        const p1 = addVec(p0, scaleVec(dir, h));
        const p3 = addVec(
          addVec(p0, scaleVec(dir, lengthMm)),
          scaleVec(n, swayMm),
        );
        const lat = 1.5 * input.curvature * h * h;
        const p2 = addVec(
          p1,
          addVec(scaleVec(dir, lengthMm * 0.38), scaleVec(n, lat)),
        );
        const seg: CubicBezier = { p0, p1, p2, p3 };
        const dots = dividePureSpine([seg], 3, 0.2, 0.2).map((st, idx) => ({
          pos: st.pos,
          label: `dot-${idx + 1}`,
        }));
        const exitTangent = normVec(evalCubicDeriv1(seg, 1));
        const exitCurvature = evalCubicCurvature(seg, 1);
        const exit = createSocket(
          p3,
          exitTangent,
          input.heightClass,
          input.continuity,
          exitCurvature,
        );
        const stroke: Stroke = {
          id: `gambo-${lengthMm}`,
          spine: [seg],
          direction: 1,
          order: 0,
          seed,
          penId: 's1-fineliner-308',
          inkColor: '#111111',
          meta: { module: `Gambo_${lengthMm}`, role: 'stem' },
        };
        return { strokes: [stroke], exit, divisionDots: dots };
      },
    });

    const origin = createSocket({ x: 0, y: 0 }, { x: 0.2, y: 1 }, 'low', 'G2', 0.015);
    const chained = composeModuleChain(
      origin,
      [makeGambo(40, 6), makeGambo(28, -5)],
      'G2',
      'meadow-1',
    );

    expect(chained.strokes).toHaveLength(2);
    expect(chained.sockets).toHaveLength(3);
    expect(chained.divisionDots).toHaveLength(6);

    const join = measureJoinDelta(
      chained.strokes[0].spine[0],
      chained.strokes[1].spine[0],
    );
    expect(join.posGapMm).toBeCloseTo(0, 8);
    expect(join.tangentAngleDeg).toBeLessThan(1e-5);
    expect(Math.abs(join.deltaKappa)).toBeLessThan(1e-4);
    expect(chained.finalExit.pos).toEqual(chained.strokes[1].spine[0].p3);
  });

  it('serializes and parses Segno Stroke arrays cleanly', () => {
    const strokes: Stroke[] = [
      {
        id: 'stem-01',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: 2, y: 12 },
            p2: { x: -3, y: 26 },
            p3: { x: 1, y: 38 },
          },
        ],
        direction: 1,
        order: 0,
        widthProfile: [
          { u: 0, widthMm: 0.6 },
          { u: 0.5, widthMm: 1.2 },
          { u: 1, widthMm: 0.3 },
        ],
        seed: 'flora-01',
        penId: 's2-pocket-brush',
        inkColor: '#1533A8',
        penUpBefore: false,
        wobble: { normalAmpMm: 0.25, normalFreq: 0.3 },
        penOverrides: { dryBrushThreshold: 0.45 },
        meta: { role: 'stem', module: 'Gambo_S', glyph: 'a' },
      },
    ];

    const json = serializeStrokesJson(strokes);
    const roundTrip = parseStrokesJson(json);
    expect(roundTrip).toEqual(strokes);

    const wrapped = JSON.stringify({ strokes });
    expect(parseStrokesJson(wrapped)).toEqual(strokes);

    expect(() => parseStrokesJson('not json')).toThrow();
    expect(() =>
      parseStrokesJson(JSON.stringify([{ id: 'bad', spine: [] }])),
    ).toThrow();
  });

  it('validates and round-trips all 16 PenStrategyId entries cleanly', () => {
    const allPenIds: PenStrategyId[] = [
      's1-fineliner-308',
      's1-lumocolor-halo',
      's2-pocket-brush',
      's3-woody-dry',
      's3-woody-dry-side',
      's3-woody-wet',
      's4-quilted-exemplar',
      's-sumi-wick',
      's5-broad-nib',
      's5-pointed-flex',
      's5-architect-nib',
      's5-skeletal-brush',
      's6-hybrid-grain',
      's-ink-hatch',
      's-sketchy-multipass',
      's-ruling-pen',
    ];
    const strokes: Stroke[] = allPenIds.map((penId, idx) => ({
      id: `pen-${idx}`,
      spine: [
        {
          p0: { x: 0, y: 0 },
          p1: { x: 4, y: 6 },
          p2: { x: 8, y: 6 },
          p3: { x: 12, y: 0 },
        },
      ],
      direction: 1,
      order: idx,
      seed: `seed-${idx}`,
      penId,
      inkColor: '#141416',
    }));
    const roundTrip = parseStrokesJson(serializeStrokesJson(strokes));
    expect(roundTrip).toEqual(strokes);

    expect(() =>
      parseStrokesJson(
        JSON.stringify([{ ...strokes[0], wobble: [1, 2, 3] }]),
      ),
    ).toThrow();
  });
});

describe('John Hobby (1986) interpolating spline (fitHobbySpline)', () => {
  it('hobbyVelocity matches exact circular-arc constants, reflection symmetry, and singularity clamps', () => {
    expect(hobbyVelocity(0, 0)).toBeCloseTo(1 / 3, 12);
    // Quarter circle: theta = phi = -pi/4 => velocity * sqrt(2) === 4/3*(sqrt(2) - 1)
    const qv = hobbyVelocity(-Math.PI / 4, -Math.PI / 4);
    expect(qv * Math.SQRT2).toBeCloseTo((4 / 3) * (Math.SQRT2 - 1), 12);
    // Mirror reflection invariance: f(-theta, -phi) === f(theta, phi)
    expect(hobbyVelocity(-0.7, 0.25)).toBeCloseTo(hobbyVelocity(0.7, -0.25), 12);
    // Extreme pi/pi denominator singularity clamped safely to MetaPost max 4/3
    expect(hobbyVelocity(Math.PI, Math.PI)).toBeCloseTo(4 / 3, 12);
    expect(Number.isFinite(hobbyVelocity(Number.NaN, 0))).toBe(true);
  });

  it('reproduces circular arcs with exact G1/G2 joins and classic quarter-circle radius', () => {
    const R = 25;
    const circlePts: Vec2[] = [
      { x: R, y: 0 },
      { x: 0, y: R },
      { x: -R, y: 0 },
      { x: 0, y: -R },
    ];
    const segs = fitHobbySpline(circlePts, 1, 1);
    expect(segs).toHaveLength(3);

    for (let i = 0; i < segs.length; i++) {
      expect(segs[i].p0).toEqual(circlePts[i]);
      expect(segs[i].p3).toEqual(circlePts[i + 1]);
      // Quarter circle midpoint radius should match R within < 0.05%
      const mid = evalCubic(segs[i], 0.5);
      expect(Math.abs(lenVec(mid) - R) / R).toBeLessThan(0.0005);
      expect(evalCubicCurvature(segs[i], 0.5)).toBeCloseTo(1 / R, 3);
      if (i > 0) {
        const join = measureJoinDelta(segs[i - 1], segs[i]);
        expect(join.posGapMm).toBeCloseTo(0, 10);
        expect(join.tangentAngleDeg).toBeLessThan(1e-8);
        expect(Math.abs(join.deltaKappa)).toBeLessThan(1e-8);
      }
    }
  });

  it('produces low-deltaKappa G2-smooth splines on S-curves, floral arcs, and freehand samples without overshoot', () => {
    const sCurvePts: Vec2[] = [
      { x: 0, y: 0 },
      { x: 5, y: 12 },
      { x: 2, y: 26 },
      { x: -6, y: 40 },
      { x: -2, y: 54 },
      { x: 7, y: 66 },
    ];
    const floralArcPts: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 14 },
      { x: 24, y: 20 },
      { x: 38, y: 16 },
      { x: 46, y: 4 },
      { x: 42, y: -10 },
    ];
    const freehandPts: Vec2[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 }, // adjacent duplicate
      { x: 4, y: 5 },
      { x: 12, y: 9 },
      { x: 22, y: 7 },
      { x: 30, y: 14 },
      { x: 36, y: 24 },
      { x: 44, y: 26 },
    ];

    for (const rawPts of [sCurvePts, floralArcPts, freehandPts]) {
      const deduped: Vec2[] = [];
      for (const p of rawPts) {
        if (deduped.length === 0 || distVec(p, deduped[deduped.length - 1]) > 1e-9) {
          deduped.push(p);
        }
      }
      const hobby = fitHobbySpline(rawPts, 1, 1);
      expect(hobby).toHaveLength(deduped.length - 1);

      let maxDeltaKappa = 0;
      for (let i = 0; i < hobby.length; i++) {
        const seg = hobby[i];
        expect(distVec(seg.p0, deduped[i])).toBeLessThan(1e-12);
        expect(distVec(seg.p3, deduped[i + 1])).toBeLessThan(1e-12);
        const chord = distVec(seg.p0, seg.p3);
        // No handle overshoot explosions
        expect(distVec(seg.p0, seg.p1)).toBeLessThan(chord * 1.4);
        expect(distVec(seg.p3, seg.p2)).toBeLessThan(chord * 1.4);
        if (i > 0) {
          const join = measureJoinDelta(hobby[i - 1], seg);
          expect(join.posGapMm).toBeCloseTo(0, 10);
          expect(join.tangentAngleDeg).toBeLessThan(1e-6);
          maxDeltaKappa = Math.max(maxDeltaKappa, Math.abs(join.deltaKappa));
        }
      }
      // Hobby mock-curvature continuity keeps real curvature jumps very small
      expect(maxDeltaKappa).toBeLessThan(0.025);
    }

    // Reversal symmetry: reversing knots produces exact reversed spline
    const fwd = fitHobbySpline(sCurvePts, 1.15, 0.7);
    const rev = fitHobbySpline([...sCurvePts].reverse(), 1.15, 0.7);
    expect(rev).toHaveLength(fwd.length);
    for (let i = 0; i < fwd.length; i++) {
      const a = fwd[i];
      const b = rev[rev.length - 1 - i];
      expect(distVec(a.p0, b.p3)).toBeLessThan(1e-9);
      expect(distVec(a.p1, b.p2)).toBeLessThan(1e-9);
      expect(distVec(a.p2, b.p1)).toBeLessThan(1e-9);
      expect(distVec(a.p3, b.p0)).toBeLessThan(1e-9);
    }

    // Natural curl = 0 yields near-zero endpoint curvature
    const natural = fitHobbySpline(sCurvePts, 1, 0);
    expect(Math.abs(evalCubicCurvature(natural[0], 0))).toBeLessThan(0.01);
    expect(
      Math.abs(evalCubicCurvature(natural[natural.length - 1], 1)),
    ).toBeLessThan(0.01);
  });

  it('handles edge cases (n < 2, n === 2, collinear knots, hairpin reversal, non-finite inputs)', () => {
    expect(fitHobbySpline([])).toEqual([]);
    expect(fitHobbySpline([{ x: 3, y: 4 }])).toEqual([]);
    expect(
      fitHobbySpline([
        { x: 3, y: 4 },
        { x: 3, y: 4 },
      ]),
    ).toEqual([]);

    const line2 = fitHobbySpline([
      { x: 0, y: 0 },
      { x: 12, y: 6 },
    ]);
    expect(line2).toHaveLength(1);
    expect(evalCubicCurvature(line2[0], 0.5)).toBeCloseTo(0, 10);

    const collinear = fitHobbySpline([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 15, y: 0 },
      { x: 20, y: 0 },
    ]);
    expect(collinear).toHaveLength(3);
    for (const seg of collinear) {
      expect(Math.abs(evalCubicCurvature(seg, 0.5))).toBeLessThan(1e-10);
    }

    const hairpin = fitHobbySpline([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 0 },
      { x: Number.NaN, y: 5 },
    ]);
    expect(hairpin).toHaveLength(2);
    for (const seg of hairpin) {
      expect(Number.isFinite(seg.p1.x)).toBe(true);
      expect(Number.isFinite(seg.p2.y)).toBe(true);
    }
  });
});

describe('true integrated curvature-space wobble smoothness', () => {
  it('produces clothoid-smooth sway with small adjacent angle jumps and pinned endpoints < 1e-6 mm', () => {
    const stem: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 2, y: 20 },
        p2: { x: -2, y: 40 },
        p3: { x: 0, y: 60 },
      },
    ];
    const pure = sampleSpineByArcLength(stem, 0.35);
    const swayed = applyWobbleToSamples(
      pure,
      {
        normalAmpMm: 0,
        jagAmpMm: 0,
        curvatureAmp: 0.45,
        curvatureFreq: 0.08,
        endpointWindowPower: 1.5,
      },
      'clothoid-stem-01',
    );

    expect(swayed).toHaveLength(pure.length);
    expect(distVec(swayed[0].pos, pure[0].pos)).toBeLessThan(1e-6);
    expect(
      distVec(swayed[swayed.length - 1].pos, pure[pure.length - 1].pos),
    ).toBeLessThan(1e-6);

    // Genuine interior sway (not degenerate zero movement)
    let maxDisp = 0;
    for (let i = 0; i < swayed.length; i++) {
      maxDisp = Math.max(maxDisp, distVec(swayed[i].pos, pure[i].pos));
    }
    expect(maxDisp).toBeGreaterThan(0.15);

    // Adjacent tangent angle jumps remain tiny (smooth integrated curvature, no high-freq jitter)
    let maxAdjAngleRad = 0;
    let sumDk2 = 0;
    for (let i = 1; i < swayed.length; i++) {
      const cosA = Math.max(-1, Math.min(1, dotVec(swayed[i - 1].tangent, swayed[i].tangent)));
      const sinA = Math.abs(crossVec(swayed[i - 1].tangent, swayed[i].tangent));
      const dAng = Math.atan2(sinA, cosA);
      maxAdjAngleRad = Math.max(maxAdjAngleRad, dAng);
      const dk = swayed[i].curvature - swayed[i - 1].curvature;
      sumDk2 += dk * dk;
    }
    const rmsDk = Math.sqrt(sumDk2 / (swayed.length - 1));
    expect(maxAdjAngleRad).toBeLessThan(0.035); // < ~2 degrees per 0.35 mm step
    expect(rmsDk).toBeLessThan(0.015);

    // Closed-loop curve (pStart === pEnd) stays pinned and finite
    const loop: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 18, y: 12 },
        p2: { x: 18, y: -12 },
        p3: { x: 0, y: 0 },
      },
    ];
    const loopSamples = sampleSpineByArcLength(loop, 0.35);
    const loopSwayed = applyWobbleToSamples(
      loopSamples,
      { curvatureAmp: 0.4, curvatureFreq: 0.1 },
      'closed-loop',
    );
    expect(distVec(loopSwayed[0].pos, loopSamples[0].pos)).toBeLessThan(1e-6);
    expect(
      distVec(
        loopSwayed[loopSwayed.length - 1].pos,
        loopSamples[loopSamples.length - 1].pos,
      ),
    ).toBeLessThan(1e-6);
    for (const s of loopSwayed) {
      expect(Number.isFinite(s.pos.x)).toBe(true);
      expect(Number.isFinite(s.curvature)).toBe(true);
    }
  });
});

describe('continuity hardening & connectSocketsFair energy minimization', () => {
  it('hardens enforceChainContinuity against zero handles, short chords, reversed cusps, and extreme kappaPrev', () => {
    const prev: CubicBezier = {
      p0: { x: 0, y: 0 },
      p1: { x: 0, y: 12 },
      p2: { x: 8, y: 20 },
      p3: { x: 16, y: 22 },
    };

    // Short chord with collapsed incoming handle (next.p1 === next.p0)
    const shortCollapsedHandle: CubicBezier = {
      p0: { x: 16, y: 22 },
      p1: { x: 16, y: 22 },
      p2: { x: 16.25, y: 22.1 },
      p3: { x: 16.4, y: 22.05 },
    };
    const g2Short = enforceChainContinuity(prev, shortCollapsedHandle, 'G2');
    const jShort = measureJoinDelta(prev, g2Short);
    expect(jShort.posGapMm).toBeCloseTo(0, 10);
    expect(jShort.tangentAngleDeg).toBeLessThan(1e-5);
    expect(Math.abs(jShort.deltaKappa)).toBeLessThan(1e-5);

    // Completely collapsed zero-chord segment stays bounded and NaN-free
    const zeroSeg: CubicBezier = {
      p0: { x: 16, y: 22 },
      p1: { x: 16, y: 22 },
      p2: { x: 16, y: 22 },
      p3: { x: 16, y: 22 },
    };
    const g2Zero = enforceChainContinuity(prev, zeroSeg, 'G2');
    expect(Number.isFinite(g2Zero.p2.x)).toBe(true);
    expect(distVec(g2Zero.p0, g2Zero.p2)).toBeLessThan(1e-2);

    // Reversed cusp on next (p2 placed behind p0 relative to outgoing tangent)
    const reversedNext: CubicBezier = {
      p0: { x: 16, y: 22 },
      p1: { x: 10, y: 21 },
      p2: { x: 8, y: 26 },
      p3: { x: 24, y: 30 },
    };
    const g2Rev = enforceChainContinuity(prev, reversedNext, 'G2');
    const jRev = measureJoinDelta(prev, g2Rev);
    expect(jRev.tangentAngleDeg).toBeLessThan(1e-5);
    expect(Math.abs(jRev.deltaKappa)).toBeLessThan(1e-5);

    // Extreme singular kappaPrev (tiny outgoing handle on prev => huge curvature)
    const singularPrev: CubicBezier = {
      p0: { x: 0, y: 0 },
      p1: { x: 0, y: 10 },
      p2: { x: 10, y: 10 - 1e-4 },
      p3: { x: 10, y: 10 },
    };
    const normalNext: CubicBezier = {
      p0: { x: 10, y: 10 },
      p1: { x: 10, y: 15 },
      p2: { x: 15, y: 20 },
      p3: { x: 20, y: 20 },
    };
    const g2Extreme = enforceChainContinuity(singularPrev, normalNext, 'G2');
    expect(Number.isFinite(g2Extreme.p1.x)).toBe(true);
    expect(Number.isFinite(g2Extreme.p2.y)).toBe(true);
    expect(distVec(g2Extreme.p0, g2Extreme.p2)).toBeLessThan(2e4);
  });

  it('connectSocketsFair reduces discrete bending curvature variation energy while preserving G1 and G2 joins', () => {
    // Independent quadrature of int_0^L (kappa'(s))^2 ds
    const measureMvcEnergy = (seg: CubicBezier, steps = 64): number => {
      const dt = 1 / steps;
      let prevK = evalCubicCurvature(seg, 0);
      let prevSpd = lenVec(evalCubicDeriv1(seg, 0));
      let energy = 0;
      for (let i = 1; i <= steps; i++) {
        const t = i * dt;
        const k = evalCubicCurvature(seg, t);
        const spd = lenVec(evalCubicDeriv1(seg, t));
        const ds = Math.max(1e-9, 0.5 * (prevSpd + spd) * dt);
        const dk = k - prevK;
        energy += (dk * dk) / ds;
        prevK = k;
        prevSpd = spd;
      }
      return energy;
    };

    // Case 1: Asymmetric G1 bridge (steep exit, gentle entry)
    const exitG1 = createSocket({ x: 0, y: 0 }, { x: 0.25, y: 1 }, 'low', 'G1', 0);
    const entryG1 = createSocket({ x: 24, y: 8 }, { x: 1, y: 0.1 }, 'high', 'G1', 0);

    const fixedG1 = connectSockets(exitG1, entryG1, 'G1');
    const fairG1 = connectSocketsFair(exitG1, entryG1, 'G1');
    const dist1 = distVec(exitG1.pos, entryG1.pos);
    const arbitraryTightG1: CubicBezier = {
      p0: exitG1.pos,
      p1: addVec(exitG1.pos, scaleVec(exitG1.tangent, dist1 * 0.18)),
      p2: subVec(entryG1.pos, scaleVec(entryG1.tangent, dist1 * 0.72)),
      p3: entryG1.pos,
    };

    expect(fairG1.p0).toEqual(exitG1.pos);
    expect(fairG1.p3).toEqual(entryG1.pos);
    expect(dotVec(normVec(evalCubicDeriv1(fairG1, 0)), exitG1.tangent)).toBeCloseTo(1, 8);
    expect(dotVec(normVec(evalCubicDeriv1(fairG1, 1)), entryG1.tangent)).toBeCloseTo(1, 8);
    expect(measureMvcEnergy(fairG1)).toBeLessThan(measureMvcEnergy(fixedG1));
    expect(measureMvcEnergy(fairG1)).toBeLessThan(measureMvcEnergy(arbitraryTightG1));

    // Case 2: Semicircular U-turn G1 arch (fixed 0.38 is far from optimal ~0.667)
    const uExit = createSocket({ x: 0, y: 0 }, { x: 0, y: 1 }, 'high', 'G1', 0);
    const uEntry = createSocket({ x: 20, y: 0 }, { x: 0, y: -1 }, 'high', 'G1', 0);
    const uFixed = connectSockets(uExit, uEntry, 'G1');
    const uFair = connectSocketsFair(uExit, uEntry, 'G1');
    expect(dotVec(normVec(evalCubicDeriv1(uFair, 0)), uExit.tangent)).toBeCloseTo(1, 8);
    expect(dotVec(normVec(evalCubicDeriv1(uFair, 1)), uEntry.tangent)).toBeCloseTo(1, 8);
    expect(measureMvcEnergy(uFair)).toBeLessThan(measureMvcEnergy(uFixed) * 0.5);

    // Case 3: G2 bridge (exact exit G1 + exit G2 curvature + entry G1 tangent)
    const exitG2 = createSocket({ x: 0, y: 0 }, { x: 0.7, y: 0.7 }, 'low', 'G2', 0.045);
    const entryG2 = createSocket({ x: 22, y: 10 }, { x: 1, y: -0.25 }, 'high', 'G1', 0);
    const fixedG2 = connectSockets(exitG2, entryG2, 'G2');
    const fairG2 = connectSocketsFair(exitG2, entryG2, 'G2');

    expect(fairG2.p0).toEqual(exitG2.pos);
    expect(fairG2.p3).toEqual(entryG2.pos);
    expect(dotVec(normVec(evalCubicDeriv1(fairG2, 0)), exitG2.tangent)).toBeCloseTo(1, 8);
    expect(dotVec(normVec(evalCubicDeriv1(fairG2, 1)), entryG2.tangent)).toBeCloseTo(1, 8);
    expect(Math.abs(evalCubicCurvature(fairG2, 0) - exitG2.curvature)).toBeLessThan(1e-6);
    expect(measureMvcEnergy(fairG2)).toBeLessThan(measureMvcEnergy(fixedG2));

    // Case 4: Parallel-tangent G2 step (Regime B exact parallel exit-G2 + entry-G1)
    const parExit = createSocket({ x: 0, y: 0 }, { x: 1, y: 0 }, 'low', 'G2', 0.03);
    const parEntry = createSocket({ x: 20, y: 5 }, { x: 1, y: 0 }, 'high', 'G1', 0);
    const parFair = connectSocketsFair(parExit, parEntry, 'G2');
    expect(dotVec(normVec(evalCubicDeriv1(parFair, 0)), parExit.tangent)).toBeCloseTo(1, 8);
    expect(dotVec(normVec(evalCubicDeriv1(parFair, 1)), parEntry.tangent)).toBeCloseTo(1, 8);
    expect(Math.abs(evalCubicCurvature(parFair, 0) - parExit.curvature)).toBeLessThan(1e-6);
  });
});
