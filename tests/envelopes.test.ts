import { describe, expect, it } from 'vitest';
import {
  ENVELOPE_CHANNEL_META,
  ENVELOPE_CHANNEL_ORDER,
  bakeProceduralToKnots,
  createDefaultEnvelope,
  enforceChainContinuity,
  enforceEnvelopeChainContinuity,
  evaluateChainAtArcLength,
  evaluateParamEnvelope,
  evaluateProceduralChannel,
  evaluateSolvedSegment,
  sampleSpineByArcLength,
  type CompositionScene,
  type CubicBezier,
  type EnvelopeChainSegmentInput,
  type EnvelopeChannelId,
  type EnvelopeContinuity,
  type EnvelopeGeneratorKind,
  type ParamEnvelope,
  type Stroke,
} from '../src/core/index';
import {
  analyzeEvaluatedStroke,
  evaluateScene,
  evaluateStrokeGeometry,
  renderSceneToCanvas,
} from '../src/pen/index';

const PROCEDURAL_MODES: readonly EnvelopeGeneratorKind[] = [
  'plamondon',
  'swell',
  'taper',
  'wave',
  'ramp',
  'curvature',
];

function makeDiscontinuousThreeSegmentInputs(
  continuity: EnvelopeContinuity,
  channel: EnvelopeChannelId = 'width',
): EnvelopeChainSegmentInput[] {
  // Three deliberately unequal lengths: L = [42, 18, 31] mm
  // with strong jumps in both endpoint values and slopes at both junctions.
  const seg0: ParamEnvelope = {
    channel,
    mode: 'manual',
    mix: 1,
    knots: [
      { u: 0, v: 0.65, handleMode: 'auto' },
      { u: 0.5, v: 1.25, handleMode: 'auto' },
      { u: 1, v: 1.85, handleMode: 'auto' },
    ],
  };

  const seg1: ParamEnvelope = {
    channel,
    mode: 'manual',
    mix: 1,
    knots: [
      { u: 0, v: 0.52, handleMode: 'auto' },
      { u: 0.5, v: 1.48, handleMode: 'auto' },
      { u: 1, v: 1.12, handleMode: 'auto' },
    ],
  };

  const seg2: ParamEnvelope = {
    channel,
    mode: 'manual',
    mix: 1,
    knots: [
      { u: 0, v: 2.05, handleMode: 'auto' },
      { u: 0.45, v: 1.35, handleMode: 'auto' },
      { u: 1, v: 0.48, handleMode: 'auto' },
    ],
  };

  return [
    { id: 'seg-0', lengthMm: 42, envelope: seg0, entryContinuity: 'none' },
    { id: 'seg-1', lengthMm: 18, envelope: seg1, entryContinuity: continuity },
    { id: 'seg-2', lengthMm: 31, envelope: seg2, entryContinuity: continuity },
  ];
}

describe('envelope channel metadata & defaults', () => {
  it('defines canonical metadata and channel order for all 6 channels', () => {
    expect(ENVELOPE_CHANNEL_ORDER).toEqual([
      'width',
      'tilt',
      'pressure',
      'azimuth',
      'speed',
      'wetness',
    ]);

    expect(ENVELOPE_CHANNEL_META.width).toMatchObject({
      min: 0.25,
      max: 2.4,
      unit: '×',
      defaultVal: 1.0,
      color: '#1D4ED8',
    });
    expect(ENVELOPE_CHANNEL_META.pressure).toMatchObject({
      min: 0,
      max: 1,
      unit: '',
      defaultVal: 0.62,
      color: '#0F766E',
    });
    expect(ENVELOPE_CHANNEL_META.tilt).toMatchObject({
      min: 12,
      max: 88,
      unit: '°',
      defaultVal: 64,
      color: '#B45309',
    });
    expect(ENVELOPE_CHANNEL_META.azimuth).toMatchObject({
      min: -180,
      max: 180,
      unit: '°',
      defaultVal: 0,
      color: '#7C3AED',
    });
    expect(ENVELOPE_CHANNEL_META.speed).toMatchObject({
      min: 0.2,
      max: 2.0,
      unit: '×',
      defaultVal: 1.0,
      color: '#0369A1',
    });
    expect(ENVELOPE_CHANNEL_META.wetness).toMatchObject({
      min: 0,
      max: 1,
      unit: '',
      defaultVal: 0.4,
      color: '#047857',
    });
  });

  it('createDefaultEnvelope produces valid sorted knots within bounds for all channels and modes', () => {
    const allModes: EnvelopeGeneratorKind[] = ['manual', ...PROCEDURAL_MODES];
    for (const channel of ENVELOPE_CHANNEL_ORDER) {
      const meta = ENVELOPE_CHANNEL_META[channel];
      for (const mode of allModes) {
        const env = createDefaultEnvelope(channel, mode);
        expect(env.channel).toBe(channel);
        expect(env.mode).toBe(mode);
        expect(env.mix).toBe(1);
        expect(env.knots.length).toBeGreaterThanOrEqual(3);
        expect(env.knots[0].u).toBe(0);
        expect(env.knots[env.knots.length - 1].u).toBe(1);

        for (let i = 0; i < env.knots.length; i++) {
          const k = env.knots[i];
          expect(k.v).toBeGreaterThanOrEqual(meta.min);
          expect(k.v).toBeLessThanOrEqual(meta.max);
          if (i > 0) {
            expect(k.u).toBeGreaterThan(env.knots[i - 1].u);
          }
        }
      }
    }
  });
});

describe('Fritsch-Carlson monotone piecewise cubic Hermite', () => {
  it('passes through every knot accurately with zero overshoot on flat interior and endpoint plateaus', () => {
    const plateauEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.45, handleMode: 'auto' },
        { u: 0.28, v: 1.85, handleMode: 'auto' },
        { u: 0.68, v: 1.85, handleMode: 'auto' },
        { u: 1.0, v: 0.72, handleMode: 'auto' },
      ],
    };

    const L = 50;
    // Exact knot interpolation
    for (const knot of plateauEnv.knots) {
      const st = evaluateParamEnvelope(plateauEnv, knot.u, L);
      expect(st.value).toBeCloseTo(knot.v, 11);
    }

    // Zero overshoot across entire flat plateau [0.28, 0.68] and global max bound
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      const st = evaluateParamEnvelope(plateauEnv, u, L);
      expect(st.value).toBeLessThanOrEqual(1.85 + 1e-12);
      expect(st.value).toBeGreaterThanOrEqual(0.45 - 1e-12);
      if (u >= 0.28 && u <= 0.68) {
        expect(st.value).toBeCloseTo(1.85, 11);
        expect(Math.abs(st.slopePerMm)).toBeLessThan(1e-11);
        if (u < 0.68) {
          expect(Math.abs(st.curvaturePerMm2)).toBeLessThan(1e-11);
        } else {
          expect(st.curvaturePerMm2).toBeLessThan(0);
        }
      }
    }

    // Endpoint flat plateau + monotone rise staircase
    const staircaseEnv: ParamEnvelope = {
      channel: 'pressure',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.2, handleMode: 'auto' },
        { u: 0.3, v: 0.2, handleMode: 'auto' },
        { u: 0.55, v: 0.75, handleMode: 'auto' },
        { u: 0.8, v: 0.75, handleMode: 'auto' },
        { u: 1.0, v: 0.95, handleMode: 'auto' },
      ],
    };

    let prev = evaluateParamEnvelope(staircaseEnv, 0, 40).value;
    for (let i = 1; i <= 200; i++) {
      const u = i / 200;
      const curr = evaluateParamEnvelope(staircaseEnv, u, 40).value;
      expect(curr).toBeGreaterThanOrEqual(prev - 1e-12);
      if (u <= 0.3) expect(curr).toBeCloseTo(0.2, 11);
      if (u >= 0.55 && u <= 0.8) expect(curr).toBeCloseTo(0.75, 11);
      prev = curr;
    }
  });

  it('honors explicit manual slopes, corner C0 discontinuities, and mix scaling', () => {
    const manualSlopeEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0, v: 0.8, handleMode: 'manual', slope: 1.6 },
        { u: 0.5, v: 1.3, handleMode: 'manual', slope: -0.9 },
        { u: 1, v: 0.9, handleMode: 'auto' },
      ],
    };
    const L = 40;
    const atStart = evaluateParamEnvelope(manualSlopeEnv, 0, L);
    const atMid = evaluateParamEnvelope(manualSlopeEnv, 0.5, L);
    expect(atStart.slopePerMm).toBeCloseTo(1.6 / L, 11);
    expect(atMid.slopePerMm).toBeCloseTo(-0.9 / L, 11);

    // Corner knot: sharp tent from 0.4 -> 1.6 -> 0.4
    const cornerEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0, v: 0.4, handleMode: 'auto' },
        { u: 0.5, v: 1.6, handleMode: 'corner' },
        { u: 1, v: 0.4, handleMode: 'auto' },
      ],
    };
    const leftOfCorner = evaluateParamEnvelope(cornerEnv, 0.5 - 1e-4, 20);
    const rightOfCorner = evaluateParamEnvelope(cornerEnv, 0.5 + 1e-4, 20);
    expect(leftOfCorner.slopePerMm).toBeCloseTo(2.4 / 20, 4);
    expect(rightOfCorner.slopePerMm).toBeCloseTo(-2.4 / 20, 4);

    // Mix scaling blends value toward defaultVal and scales derivatives linearly
    const halfMixEnv: ParamEnvelope = { ...manualSlopeEnv, mix: 0.5 };
    const full = evaluateParamEnvelope(manualSlopeEnv, 0.25, L);
    const half = evaluateParamEnvelope(halfMixEnv, 0.25, L);
    const defVal = ENVELOPE_CHANNEL_META.width.defaultVal;
    expect(half.value).toBeCloseTo(defVal + 0.5 * (full.value - defVal), 11);
    expect(half.slopePerMm).toBeCloseTo(0.5 * full.slopePerMm, 11);
    expect(half.curvaturePerMm2).toBeCloseTo(0.5 * full.curvaturePerMm2, 11);
  });

  it('computes exact arc-length 1st and 2nd derivatives matching central finite differences', () => {
    const env: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0, v: 0.6, handleMode: 'auto' },
        { u: 0.35, v: 1.5, handleMode: 'auto' },
        { u: 0.72, v: 1.9, handleMode: 'auto' },
        { u: 1, v: 0.85, handleMode: 'auto' },
      ],
    };
    const L = 37;
    const du = 1e-5;
    const ds = du * L;

    for (const u of [0.15, 0.52, 0.86]) {
      const center = evaluateParamEnvelope(env, u, L);
      const minus = evaluateParamEnvelope(env, u - du, L);
      const plus = evaluateParamEnvelope(env, u + du, L);
      const numSlope = (plus.value - minus.value) / (2 * ds);
      const numCurv = (plus.slopePerMm - minus.slopePerMm) / (2 * ds);

      expect(center.slopePerMm).toBeCloseTo(numSlope, 6);
      expect(center.curvaturePerMm2).toBeCloseTo(numCurv, 5);
    }
  });
});

describe('procedural envelope modes & bakeProceduralToKnots', () => {
  it('evaluates all procedural modes smoothly within [min, max] across every channel', () => {
    for (const channel of ENVELOPE_CHANNEL_ORDER) {
      const meta = ENVELOPE_CHANNEL_META[channel];
      for (const mode of PROCEDURAL_MODES) {
        const env = createDefaultEnvelope(channel, mode);
        let maxJump = 0;
        let prev = evaluateProceduralChannel(env, 0, 0.3);

        for (let i = 0; i <= 100; i++) {
          const u = i / 100;
          const curv = mode === 'curvature' ? 0.3 : undefined;
          const v = evaluateProceduralChannel(env, u, curv);
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(meta.min);
          expect(v).toBeLessThanOrEqual(meta.max);

          const st = evaluateParamEnvelope(env, u, 45, curv);
          expect(st.value).toBeCloseTo(v, 11);
          expect(Number.isFinite(st.slopePerMm)).toBe(true);
          expect(Number.isFinite(st.curvaturePerMm2)).toBe(true);

          if (i > 0) {
            maxJump = Math.max(maxJump, Math.abs(v - prev));
          }
          prev = v;
        }
        // Smoothness check: no discontinuous steps on 1/100 sampling grid
        expect(maxJump).toBeLessThan((meta.max - meta.min) * 0.25);
      }
    }
  });

  it('verifies analytical derivatives and expected profiles for each procedural generator', () => {
    const L = 40;
    const du = 1e-5;
    const ds = du * L;

    for (const mode of PROCEDURAL_MODES) {
      const env = createDefaultEnvelope('width', mode);
      const curv = mode === 'curvature' ? 0.45 : undefined;
      for (const u of [0.18, 0.42, 0.77]) {
        const c = evaluateParamEnvelope(env, u, L, curv);
        const m = evaluateParamEnvelope(env, u - du, L, curv);
        const p = evaluateParamEnvelope(env, u + du, L, curv);
        const numSlope = (p.value - m.value) / (2 * ds);
        const numCurv = (p.slopePerMm - m.slopePerMm) / (2 * ds);

        expect(c.slopePerMm).toBeCloseTo(numSlope, 5);
        expect(c.curvaturePerMm2).toBeCloseTo(numCurv, 4);
      }
    }

    // Plamondon & Swell exact peak placement
    const plam = createDefaultEnvelope('width', 'plamondon');
    const pkU = plam.procedural!.peakU!;
    expect(evaluateProceduralChannel(plam, 0)).toBeCloseTo(
      plam.procedural!.startVal!,
      10,
    );
    expect(evaluateProceduralChannel(plam, pkU)).toBeCloseTo(
      plam.procedural!.peakVal!,
      10,
    );
    expect(evaluateProceduralChannel(plam, 1)).toBeCloseTo(
      plam.procedural!.endVal!,
      10,
    );

    const swell = createDefaultEnvelope('pressure', 'swell');
    expect(evaluateProceduralChannel(swell, swell.procedural!.peakU!)).toBeCloseTo(
      swell.procedural!.peakVal!,
      10,
    );

    // Curvature mode responds to higher spine curvature
    const curvEnv = createDefaultEnvelope('speed', 'curvature');
    const straightSpeed = evaluateProceduralChannel(curvEnv, 0.5, 0);
    const tightBendSpeed = evaluateProceduralChannel(curvEnv, 0.5, 1.0);
    expect(tightBendSpeed).toBeLessThan(straightSpeed - 0.3);
  });

  it('bakeProceduralToKnots converts every procedural mode into matching manual knots within bounds', () => {
    const meta = ENVELOPE_CHANNEL_META.width;
    for (const mode of PROCEDURAL_MODES) {
      const procEnv = createDefaultEnvelope('width', mode);
      const curvatures =
        mode === 'curvature'
          ? [0, 0.2, 0.75, 0.9, 0.4, 0.1, 0]
          : undefined;
      const baked = bakeProceduralToKnots(procEnv, 7, curvatures);

      expect(baked.mode).toBe('manual');
      expect(baked.channel).toBe('width');
      expect(baked.mix).toBe(1);
      expect(baked.knots).toHaveLength(7);

      // Exact value match at every baked knot
      for (let i = 0; i < baked.knots.length; i++) {
        const k = baked.knots[i];
        const curv = curvatures ? curvatures[i] : undefined;
        const expected = evaluateParamEnvelope(procEnv, k.u, 30, curv);
        const actual = evaluateParamEnvelope(baked, k.u, 30);
        expect(actual.value).toBeCloseTo(expected.value, 10);
        if (mode !== 'curvature') {
          expect(actual.slopePerMm).toBeCloseTo(expected.slopePerMm, 10);
        }
      }

      // Smoothly inside [min, max] everywhere between baked knots
      for (let i = 0; i <= 100; i++) {
        const u = i / 100;
        const st = evaluateParamEnvelope(baked, u, 30);
        expect(st.value).toBeGreaterThanOrEqual(meta.min);
        expect(st.value).toBeLessThanOrEqual(meta.max);
      }
    }
  });
});

describe('multi-segment enforceEnvelopeChainContinuity across unequal lengths L = [42, 18, 31] mm', () => {
  it('none: preserves deliberate value jumps (> 0.15) across both junctions', () => {
    const chain = enforceEnvelopeChainContinuity(
      makeDiscontinuousThreeSegmentInputs('none'),
    );

    expect(chain.channel).toBe('width');
    expect(chain.totalLengthMm).toBeCloseTo(91, 10);
    expect(chain.segments).toHaveLength(3);
    expect(chain.junctions).toHaveLength(2);

    expect(chain.junctions[0].sMm).toBeCloseTo(42, 10);
    expect(chain.junctions[1].sMm).toBeCloseTo(60, 10);

    for (const j of chain.junctions) {
      expect(j.requestedContinuity).toBe('none');
      expect(Math.abs(j.deltaValue)).toBeGreaterThan(0.15);
    }
  });

  it('C0: eliminates value discontinuities (|deltaValue| < 1e-6) across unequal lengths', () => {
    const chain = enforceEnvelopeChainContinuity(
      makeDiscontinuousThreeSegmentInputs('C0'),
    );

    expect(chain.junctions).toHaveLength(2);
    for (const j of chain.junctions) {
      expect(j.requestedContinuity).toBe('C0');
      expect(Math.abs(j.deltaValue)).toBeLessThan(1e-6);
    }

    // Verify evaluation directly from solved segments matches junction reports
    const s0End = evaluateSolvedSegment(chain.segments[0], 1);
    const s1Start = evaluateSolvedSegment(chain.segments[1], 0);
    const s1End = evaluateSolvedSegment(chain.segments[1], 1);
    const s2Start = evaluateSolvedSegment(chain.segments[2], 0);
    expect(Math.abs(s1Start.value - s0End.value)).toBeLessThan(1e-9);
    expect(Math.abs(s2Start.value - s1End.value)).toBeLessThan(1e-9);
  });

  it('C1: enforces both value (|deltaValue| < 1e-6) and physical arc-length slope (|deltaSlopePerMm| < 1e-4)', () => {
    const chain = enforceEnvelopeChainContinuity(
      makeDiscontinuousThreeSegmentInputs('C1'),
    );

    expect(chain.junctions).toHaveLength(2);
    for (const j of chain.junctions) {
      expect(j.requestedContinuity).toBe('C1');
      expect(Math.abs(j.deltaValue)).toBeLessThan(1e-6);
      expect(Math.abs(j.deltaSlopePerMm)).toBeLessThan(1e-4);
    }

    // Verify physical arc-length C1 smoothness via symmetric finite differences across each junction
    const eps = 1e-4;
    for (const j of chain.junctions) {
      const left = evaluateChainAtArcLength(chain, j.sMm - eps);
      const right = evaluateChainAtArcLength(chain, j.sMm + eps);
      const centralSlope = (right.value - left.value) / (2 * eps);
      expect(Math.abs(right.value - left.value)).toBeLessThan(1e-3);
      expect(centralSlope).toBeCloseTo(j.slopeAfterPerMm, 3);
    }
  });

  it('C2: enforces exact value, slopePerMm, AND curvaturePerMm2 across unequal lengths L = [42, 18, 31] mm', () => {
    const chain = enforceEnvelopeChainContinuity(
      makeDiscontinuousThreeSegmentInputs('C2'),
    );

    expect(chain.totalLengthMm).toBeCloseTo(91, 10);
    expect(chain.junctions).toHaveLength(2);

    for (const j of chain.junctions) {
      expect(j.requestedContinuity).toBe('C2');
      expect(Math.abs(j.deltaValue)).toBeLessThan(1e-6);
      expect(Math.abs(j.deltaSlopePerMm)).toBeLessThan(1e-4);
      expect(Math.abs(j.deltaCurvaturePerMm2)).toBeLessThan(1e-3);
      // Confirm genuinely non-trivial curvature solved across the unequal-length bridge
      expect(Math.abs(j.curvatureAfterPerMm2)).toBeGreaterThan(1e-5);
    }

    // Verify physical second derivative continuously crosses every C2 junction
    const eps = 1e-4;
    for (const j of chain.junctions) {
      const left = evaluateChainAtArcLength(chain, j.sMm - eps);
      const right = evaluateChainAtArcLength(chain, j.sMm + eps);
      const numSlope = (right.value - left.value) / (2 * eps);
      const numCurv = (right.slopePerMm - left.slopePerMm) / (2 * eps);
      expect(numSlope).toBeCloseTo(j.slopeAfterPerMm, 4);
      expect(numCurv).toBeCloseTo(j.curvatureAfterPerMm2, 3);
    }

    // Verify every evaluated value across the entire 91 mm chain stays in channel bounds
    const meta = ENVELOPE_CHANNEL_META.width;
    for (let i = 0; i <= 364; i++) {
      const s = (i / 364) * chain.totalLengthMm;
      const sample = evaluateChainAtArcLength(chain, s);
      expect(sample.value).toBeGreaterThanOrEqual(meta.min);
      expect(sample.value).toBeLessThanOrEqual(meta.max);
      expect(Number.isFinite(sample.slopePerMm)).toBe(true);
      expect(Number.isFinite(sample.curvaturePerMm2)).toBe(true);
    }
  });

  it('handles mixed chains (C1 -> C2 -> C0 and procedural C2) plus boundary-min knots cleanly', () => {
    // 4 segments: seg0 ->(C1)-> seg1 ->(C2)-> seg2 ->(C0)-> seg3
    // Tests clamped-left C2 tridiagonal solver coupled to an upstream C1 segment!
    const base = makeDiscontinuousThreeSegmentInputs('C2', 'pressure');
    const seg3: EnvelopeChainSegmentInput = {
      id: 'seg-3',
      lengthMm: 27,
      entryContinuity: 'C0',
      envelope: {
        channel: 'pressure',
        mode: 'manual',
        mix: 1,
        knots: [
          { u: 0, v: 0.15, handleMode: 'auto' },
          { u: 0.5, v: 0.88, handleMode: 'auto' },
          { u: 1, v: 0.35, handleMode: 'auto' },
        ],
      },
    };
    const mixedInputs: EnvelopeChainSegmentInput[] = [
      {
        ...base[0],
        envelope: {
          channel: 'pressure',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.2, handleMode: 'auto' },
            { u: 0.5, v: 0.55, handleMode: 'auto' },
            { u: 1, v: 0.82, handleMode: 'auto' },
          ],
        },
      },
      {
        ...base[1],
        entryContinuity: 'C1',
        envelope: {
          channel: 'pressure',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.25, handleMode: 'auto' },
            { u: 0.5, v: 0.72, handleMode: 'auto' },
            { u: 1, v: 0.4, handleMode: 'auto' },
          ],
        },
      },
      {
        ...base[2],
        entryContinuity: 'C2',
        envelope: {
          channel: 'pressure',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.9, handleMode: 'auto' },
            { u: 0.5, v: 0.5, handleMode: 'auto' },
            { u: 1, v: 0.25, handleMode: 'auto' },
          ],
        },
      },
      seg3,
    ];

    const mixed = enforceEnvelopeChainContinuity(mixedInputs);
    expect(mixed.junctions).toHaveLength(3);

    // Junction 1: C1 into a C2 span (clamped left boundary!)
    expect(Math.abs(mixed.junctions[0].deltaValue)).toBeLessThan(1e-6);
    expect(Math.abs(mixed.junctions[0].deltaSlopePerMm)).toBeLessThan(1e-4);

    // Junction 2: interior C2 junction
    expect(Math.abs(mixed.junctions[1].deltaValue)).toBeLessThan(1e-6);
    expect(Math.abs(mixed.junctions[1].deltaSlopePerMm)).toBeLessThan(1e-4);
    expect(Math.abs(mixed.junctions[1].deltaCurvaturePerMm2)).toBeLessThan(1e-3);

    // Junction 3: C0 exit from C2 span
    expect(Math.abs(mixed.junctions[2].deltaValue)).toBeLessThan(1e-6);

    // Procedural envelopes chained with C2 across unequal lengths
    const procChain = enforceEnvelopeChainContinuity([
      {
        id: 'p0',
        lengthMm: 42,
        envelope: createDefaultEnvelope('tilt', 'swell'),
        entryContinuity: 'none',
      },
      {
        id: 'p1',
        lengthMm: 18,
        envelope: createDefaultEnvelope('tilt', 'taper'),
        entryContinuity: 'C2',
      },
      {
        id: 'p2',
        lengthMm: 31,
        envelope: createDefaultEnvelope('tilt', 'wave'),
        entryContinuity: 'C2',
      },
    ]);
    for (const j of procChain.junctions) {
      expect(Math.abs(j.deltaValue)).toBeLessThan(1e-6);
      expect(Math.abs(j.deltaSlopePerMm)).toBeLessThan(1e-4);
      expect(Math.abs(j.deltaCurvaturePerMm2)).toBeLessThan(1e-3);
    }

    // Boundary knot sitting exactly on channel min (0) in a C2 span preserves C2 without ULP zeroing
    const minTouchChain = enforceEnvelopeChainContinuity([
      {
        id: 'm0',
        lengthMm: 42,
        entryContinuity: 'none',
        envelope: {
          channel: 'pressure',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.7, handleMode: 'auto' },
            { u: 0.5, v: 0.3, handleMode: 'auto' },
            { u: 1, v: 0.0, handleMode: 'auto' },
          ],
        },
      },
      {
        id: 'm1',
        lengthMm: 18,
        entryContinuity: 'C2',
        envelope: {
          channel: 'pressure',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.0, handleMode: 'auto' },
            { u: 0.5, v: 0.4, handleMode: 'auto' },
            { u: 1, v: 0.8, handleMode: 'auto' },
          ],
        },
      },
    ]);
    expect(Math.abs(minTouchChain.junctions[0].deltaValue)).toBeLessThan(1e-9);
    expect(Math.abs(minTouchChain.junctions[0].deltaSlopePerMm)).toBeLessThan(1e-9);
    expect(
      Math.abs(minTouchChain.junctions[0].deltaCurvaturePerMm2),
    ).toBeLessThan(1e-9);

    // evaluateChainAtArcLength edge cases: start, end, out-of-range, empty chain
    const atZero = evaluateChainAtArcLength(procChain, -5);
    expect(atZero.segmentIndex).toBe(0);
    expect(atZero.segmentId).toBe('p0');
    expect(atZero.localU).toBe(0);

    const atEnd = evaluateChainAtArcLength(procChain, 999);
    expect(atEnd.segmentIndex).toBe(2);
    expect(atEnd.segmentId).toBe('p2');
    expect(atEnd.localU).toBe(1);

    const emptyChain = enforceEnvelopeChainContinuity([]);
    expect(emptyChain.totalLengthMm).toBe(0);
    const emptyEval = evaluateChainAtArcLength(emptyChain, 10);
    expect(emptyEval.segmentIndex).toBe(-1);
    expect(emptyEval.value).toBe(ENVELOPE_CHANNEL_META.width.defaultVal);
  });
});

describe('physics engine, strategies & Canvas 2D envelope integration', () => {
  const testSpine: CubicBezier[] = [
    {
      p0: { x: 6, y: 15 },
      p1: { x: 20, y: 36 },
      p2: { x: 42, y: 34 },
      p3: { x: 62, y: 18 },
    },
  ];

  function makeTestStroke(overrides: Partial<Stroke> = {}): Stroke {
    return {
      id: 'env-test-stroke',
      spine: testSpine,
      direction: 1,
      order: 0,
      seed: 'env-physics-seed',
      penId: 's1-fineliner-308',
      inkColor: '#141416',
      ...overrides,
    };
  }

  it('scales evaluated stroke widths measurably via width envelope up to 2.2x without premature clamping', () => {
    const baseEval = evaluateStrokeGeometry(makeTestStroke());
    const baseMet = analyzeEvaluatedStroke(baseEval);

    const wideEval = evaluateStrokeGeometry(
      makeTestStroke({
        envelopes: {
          channels: {
            width: {
              channel: 'width',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 2.1, handleMode: 'auto' },
                { u: 0.5, v: 2.2, handleMode: 'auto' },
                { u: 1, v: 2.1, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
    );
    const wideMet = analyzeEvaluatedStroke(wideEval);

    const thinEval = evaluateStrokeGeometry(
      makeTestStroke({
        envelopes: {
          channels: {
            width: {
              channel: 'width',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 0.45, handleMode: 'auto' },
                { u: 0.5, v: 0.45, handleMode: 'auto' },
                { u: 1, v: 0.45, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
    );
    const thinMet = analyzeEvaluatedStroke(thinEval);

    expect(wideEval.kinematics[Math.floor(wideEval.kinematics.length / 2)].widthScale).toBeCloseTo(
      2.2,
      2,
    );
    expect(wideMet.meanWidthMm).toBeGreaterThan(baseMet.meanWidthMm * 1.85);
    expect(thinMet.meanWidthMm).toBeLessThan(baseMet.meanWidthMm * 0.65);
  });

  it('modulates sample tilt and widens STABILO woody & Sailor Fude measurably under a low-angle tilt envelope', () => {
    const steepWoody = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's3-woody-dry',
        inkColor: '#1533A8',
        envelopes: {
          channels: {
            tilt: {
              channel: 'tilt',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 82, handleMode: 'auto' },
                { u: 1, v: 82, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
      undefined,
      { rasterPxPerMm: 8 },
    );

    const flatWoody = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's3-woody-dry',
        inkColor: '#1533A8',
        envelopes: {
          channels: {
            tilt: {
              channel: 'tilt',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 20, handleMode: 'auto' },
                { u: 1, v: 20, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
      undefined,
      { rasterPxPerMm: 8 },
    );

    const midSteep = steepWoody.kinematics[Math.floor(steepWoody.kinematics.length / 2)];
    const midFlat = flatWoody.kinematics[Math.floor(flatWoody.kinematics.length / 2)];
    expect((midSteep.tilt * 180) / Math.PI).toBeCloseTo(82, 1);
    expect((midFlat.tilt * 180) / Math.PI).toBeCloseTo(20, 1);

    const steepMet = analyzeEvaluatedStroke(steepWoody);
    const flatMet = analyzeEvaluatedStroke(flatWoody);
    expect(flatMet.meanWidthMm).toBeGreaterThan(steepMet.meanWidthMm * 1.6);

    // Sailor Fude bent nib flips cleanly between steep upright hairline and flat broad pad
    const fudeSteep = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's-sailor-fude',
        envelopes: {
          channels: {
            tilt: {
              channel: 'tilt',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 82, handleMode: 'auto' },
                { u: 1, v: 82, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
    );
    const fudeFlat = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's-sailor-fude',
        envelopes: {
          channels: {
            tilt: {
              channel: 'tilt',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 28, handleMode: 'auto' },
                { u: 1, v: 28, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
    );
    expect(analyzeEvaluatedStroke(fudeFlat).meanWidthMm).toBeGreaterThan(
      analyzeEvaluatedStroke(fudeSteep).meanWidthMm * 3.0,
    );
  });

  it('modulates wetness on woodyWet and azimuth chisel angle on broadNib cleanly', () => {
    const wetRamp = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's3-woody-wet',
        inkColor: '#1533A8',
        envelopes: {
          channels: {
            wetness: {
              channel: 'wetness',
              mode: 'ramp',
              mix: 1,
              knots: [],
              procedural: { startVal: 0.05, endVal: 0.95 },
            },
          },
        },
      }),
      undefined,
      { rasterPxPerMm: 8 },
    );
    expect(wetRamp.kinematics[0].wetness).toBeCloseTo(0.05, 2);
    expect(wetRamp.kinematics[wetRamp.kinematics.length - 1].wetness).toBeCloseTo(0.95, 2);
    expect(wetRamp.rasterLayers.length).toBe(1);

    const broadBase = evaluateStrokeGeometry(
      makeTestStroke({ penId: 's5-broad-nib' }),
    );
    const broadRotated = evaluateStrokeGeometry(
      makeTestStroke({
        penId: 's5-broad-nib',
        envelopes: {
          channels: {
            azimuth: {
              channel: 'azimuth',
              mode: 'manual',
              mix: 1,
              knots: [
                { u: 0, v: 65, handleMode: 'auto' },
                { u: 1, v: 65, handleMode: 'auto' },
              ],
            },
          },
        },
      }),
    );
    const avgNormalProjectedWidth = (ev: typeof broadBase) => {
      let sum = 0;
      for (let i = 0; i < ev.kinematics.length; i++) {
        const L = ev.leftEdge[i];
        const R = ev.rightEdge[i];
        const n = ev.kinematics[i].normal;
        sum += Math.abs((L.x - R.x) * n.x + (L.y - R.y) * n.y);
      }
      return sum / Math.max(1, ev.kinematics.length);
    };
    const baseProjW = avgNormalProjectedWidth(broadBase);
    const rotProjW = avgNormalProjectedWidth(broadRotated);
    expect(Math.abs(rotProjW - baseProjW)).toBeGreaterThan(0.35);
    expect(broadRotated.contours[0].rings.length).toBeGreaterThan(0);
  });

  it('applies solved cross-stroke C1/C2 envelope splines seamlessly in evaluateScene and draws paramEnvelope overlay cleanly', () => {
    const seg0: CubicBezier = {
      p0: { x: 6, y: 15 },
      p1: { x: 14, y: 40 },
      p2: { x: 27, y: 41 },
      p3: { x: 37, y: 31 },
    };
    const seg1 = enforceChainContinuity(
      seg0,
      {
        p0: { x: 37, y: 31 },
        p1: { x: 43, y: 24 },
        p2: { x: 47, y: 15 },
        p3: { x: 54, y: 15 },
      },
      'G2',
    );
    const seg2 = enforceChainContinuity(
      seg1,
      {
        p0: seg1.p3,
        p1: { x: 63, y: 15 },
        p2: { x: 72, y: 21 },
        p3: { x: 80, y: 33 },
      },
      'G2',
    );

    const spines = [[seg0], [seg1], [seg2]];
    const lengths = spines.map((sp) => {
      const s = sampleSpineByArcLength(sp, 0.5);
      return s[s.length - 1].s;
    });

    const solvedChain = enforceEnvelopeChainContinuity([
      {
        id: 'chain-0',
        lengthMm: lengths[0],
        entryContinuity: 'none',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.65, handleMode: 'auto' },
            { u: 0.5, v: 1.8, handleMode: 'auto' },
            { u: 1, v: 1.4, handleMode: 'auto' },
          ],
        },
      },
      {
        id: 'chain-1',
        lengthMm: lengths[1],
        entryContinuity: 'C1',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 0.7, handleMode: 'auto' },
            { u: 0.5, v: 1.35, handleMode: 'auto' },
            { u: 1, v: 0.9, handleMode: 'auto' },
          ],
        },
      },
      {
        id: 'chain-2',
        lengthMm: lengths[2],
        entryContinuity: 'C2',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0, v: 1.7, handleMode: 'auto' },
            { u: 0.5, v: 1.9, handleMode: 'auto' },
            { u: 1, v: 0.5, handleMode: 'auto' },
          ],
        },
      },
    ]);

    const strokes: Stroke[] = spines.map((sp, i) => ({
      id: `chain-${i}`,
      spine: sp,
      direction: 1,
      order: i,
      seed: `chain-seed-${i}`,
      penId: 's1-fineliner-308',
      inkColor: '#111214',
      envelopes: {
        channels: { width: solvedChain.segments[i].sourceEnvelope },
        ...(i > 0
          ? { entryContinuity: { width: solvedChain.segments[i].entryContinuity } }
          : {}),
      },
    }));

    const scene: CompositionScene = {
      id: 'chain-overlay-test',
      title: 'Chain Overlay Test',
      subtitle: 'J1 C1 · J2 C2',
      boundsMm: { x: 0, y: 0, width: 90, height: 54 },
      strokes,
      metadata: { solvedEnvelopeChains: { width: solvedChain } },
    };

    const evals = evaluateScene(scene);
    expect(evals).toHaveLength(3);

    // Cross-stroke widthScale must match continuously across both J1 and J2!
    const end0 = evals[0].kinematics[evals[0].kinematics.length - 1].widthScale!;
    const start1 = evals[1].kinematics[0].widthScale!;
    const end1 = evals[1].kinematics[evals[1].kinematics.length - 1].widthScale!;
    const start2 = evals[2].kinematics[0].widthScale!;
    expect(Math.abs(end0 - start1)).toBeLessThan(1e-6);
    expect(Math.abs(end1 - start2)).toBeLessThan(1e-6);

    // Mock Canvas 2D context verifies On-Line Parameter Envelope Overlay & J1/J2 pill rendering
    const drawnTexts: string[] = [];
    let arcCalls = 0;
    const mockCtx = {
      save: () => {},
      restore: () => {},
      setTransform: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      bezierCurveTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      clip: () => {},
      setLineDash: () => {},
      roundRect: () => {},
      rect: () => {},
      arc: () => {
        arcCalls++;
      },
      drawImage: () => {},
      createPattern: () => null,
      measureText: (txt: string) => ({ width: txt.length * 7 }),
      fillText: (txt: string) => {
        drawnTexts.push(txt);
      },
    } as unknown as CanvasRenderingContext2D;

    renderSceneToCanvas(mockCtx, scene, evals, {
      widthPx: 800,
      heightPx: 460,
      dpr: 2,
      sheetTone: 'white',
      overlays: { paramEnvelope: { channel: 'width', showJunctions: true } },
    });

    expect(arcCalls).toBeGreaterThanOrEqual(8);
    expect(drawnTexts).toContain('J1 · C1');
    expect(drawnTexts).toContain('J2 · C2');
  });
});

describe('per-knot & per-span continuity (step / C0 / C1 / C2 & linear / smooth / step spans)', () => {
  it('holds constant value on step knots and step spans with crisp vertical jump at next knot', () => {
    const stepEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.55, continuity: 'step' },
        { u: 0.35, v: 1.75, continuity: 'C1', spanMode: 'step' },
        { u: 0.72, v: 0.9, continuity: 'step' },
        { u: 1.0, v: 1.95, continuity: 'C1' },
      ],
    };
    const L = 50;

    // Span 0 [0, 0.35): constant 0.55 with zero slope & curvature
    for (const u of [0.0, 0.1, 0.25, 0.3499]) {
      const st = evaluateParamEnvelope(stepEnv, u, L);
      expect(st.value).toBeCloseTo(0.55, 11);
      expect(Math.abs(st.slopePerMm)).toBeLessThan(1e-12);
      expect(Math.abs(st.curvaturePerMm2)).toBeLessThan(1e-12);
    }
    // Crisp jump right at u = 0.35
    expect(evaluateParamEnvelope(stepEnv, 0.35, L).value).toBeCloseTo(1.75, 11);

    // Span 1 [0.35, 0.72) via spanMode: 'step': constant 1.75, jumps to 0.9 at 0.72
    for (const u of [0.35, 0.52, 0.7199]) {
      const st = evaluateParamEnvelope(stepEnv, u, L);
      expect(st.value).toBeCloseTo(1.75, 11);
      expect(Math.abs(st.slopePerMm)).toBeLessThan(1e-12);
    }
    expect(evaluateParamEnvelope(stepEnv, 0.72, L).value).toBeCloseTo(0.9, 11);

    // Final step span [0.72, 1.0): holds 0.9 up to 0.9999, jumps to 1.95 at u = 1.0
    expect(evaluateParamEnvelope(stepEnv, 0.9999, L).value).toBeCloseTo(0.9, 11);
    expect(evaluateParamEnvelope(stepEnv, 1.0, L).value).toBeCloseTo(1.95, 11);
  });

  it('produces exact zero-wobble linear spans for consecutive C0 knots or spanMode=linear, and breaks tangents at C0 smooth knots', () => {
    const linearEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.5, continuity: 'C0' },
        { u: 0.4, v: 1.7, continuity: 'C0' },
        { u: 0.75, v: 0.85, continuity: 'C1', spanMode: 'linear' },
        { u: 1.0, v: 1.85, continuity: 'C1' },
      ],
    };
    const L = 40;
    const expectedSlope0 = (1.7 - 0.5) / (0.4 * L);
    const expectedSlope2 = (1.85 - 0.85) / (0.25 * L);

    // Span 0 (consecutive C0): exact straight line with zero curvature everywhere
    for (const frac of [0.1, 0.35, 0.5, 0.85]) {
      const u = frac * 0.4;
      const st = evaluateParamEnvelope(linearEnv, u, L);
      expect(st.value).toBeCloseTo(0.5 + frac * (1.7 - 0.5), 11);
      expect(st.slopePerMm).toBeCloseTo(expectedSlope0, 11);
      expect(Math.abs(st.curvaturePerMm2)).toBeLessThan(1e-11);
    }

    // Span 2 (spanMode: 'linear'): exact straight line with zero curvature everywhere
    for (const frac of [0.15, 0.5, 0.85]) {
      const u = 0.75 + frac * 0.25;
      const st = evaluateParamEnvelope(linearEnv, u, L);
      expect(st.value).toBeCloseTo(0.85 + frac * (1.85 - 0.85), 11);
      expect(st.slopePerMm).toBeCloseTo(expectedSlope2, 11);
      expect(Math.abs(st.curvaturePerMm2)).toBeLessThan(1e-11);
    }

    // C0 knot with smooth outgoing span: independent incoming vs outgoing tangents, smooth right side
    const c0SmoothEnv: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.6, continuity: 'C1' },
        { u: 0.35, v: 1.8, continuity: 'C0', spanMode: 'smooth' },
        { u: 0.7, v: 0.85, continuity: 'C1' },
        { u: 1.0, v: 1.65, continuity: 'C1' },
      ],
    };
    const leftSide = evaluateParamEnvelope(c0SmoothEnv, 0.35 - 1e-4, L);
    const rightSide = evaluateParamEnvelope(c0SmoothEnv, 0.35 + 1e-4, L);
    expect(leftSide.value).toBeCloseTo(1.8, 2);
    expect(rightSide.value).toBeCloseTo(1.8, 2);
    expect(leftSide.slopePerMm).toBeGreaterThan(0.05);
    expect(rightSide.slopePerMm).toBeLessThan(-0.05);
    // Right side curves smoothly (non-zero curvature)
    const midRight = evaluateParamEnvelope(c0SmoothEnv, 0.52, L);
    expect(Math.abs(midRight.curvaturePerMm2)).toBeGreaterThan(1e-4);
  });

  it('solves contiguous interior C2 runs with exact f, f\', f\'\' continuity and clamps cleanly to adjacent C1 manual tangents', () => {
    const L = 60;
    const manualSlopeU = 1.8; // dv/du -> physical slope = 1.8 / 60 = 0.03 / mm
    const mixedC1C2: ParamEnvelope = {
      channel: 'width',
      mode: 'manual',
      mix: 1,
      knots: [
        { u: 0.0, v: 0.55, continuity: 'C1', handleMode: 'auto' },
        { u: 0.2, v: 1.15, continuity: 'C1', handleMode: 'manual', slope: manualSlopeU },
        { u: 0.45, v: 1.85, continuity: 'C2' },
        { u: 0.72, v: 0.95, continuity: 'C2' },
        { u: 1.0, v: 1.65, continuity: 'C1', handleMode: 'auto' },
      ],
    };

    const eps = 1e-6;
    // Exact manual C1 slope matched on both sides of knot 1 (u = 0.2)
    const c1Left = evaluateParamEnvelope(mixedC1C2, 0.2 - eps, L);
    const c1Right = evaluateParamEnvelope(mixedC1C2, 0.2 + eps, L);
    expect(Math.abs(c1Right.value - c1Left.value)).toBeLessThan(1e-4);
    expect(c1Left.slopePerMm).toBeCloseTo(manualSlopeU / L, 5);
    expect(c1Right.slopePerMm).toBeCloseTo(manualSlopeU / L, 5);
    expect(Math.abs(c1Right.slopePerMm - c1Left.slopePerMm)).toBeLessThan(1e-5);

    // Exact C2 continuity (value, 1st deriv, 2nd deriv) across BOTH C2 interior knots (u = 0.45 and u = 0.72)
    for (const uKnot of [0.45, 0.72]) {
      const left = evaluateParamEnvelope(mixedC1C2, uKnot - 1e-7, L);
      const right = evaluateParamEnvelope(mixedC1C2, uKnot + 1e-7, L);
      expect(Math.abs(right.value - left.value)).toBeLessThan(1e-5);
      expect(Math.abs(right.slopePerMm - left.slopePerMm)).toBeLessThan(1e-5);
      expect(Math.abs(right.curvaturePerMm2 - left.curvaturePerMm2)).toBeLessThan(1e-4);
      // Confirm genuinely curved C2 solution
      expect(Math.abs(right.curvaturePerMm2)).toBeGreaterThan(1e-4);
    }

    // Also verify solved segment piece coefficients match exact algebraic tolerances at knots
    const solved = enforceEnvelopeChainContinuity([
      { id: 'single-c2', lengthMm: L, envelope: mixedC1C2, entryContinuity: 'none' },
    ]).segments[0];
    expect(solved.pieces).toHaveLength(4);
    // Piece 1 ends at knot 2 (u=0.45), Piece 2 starts at knot 2; Piece 2 ends at knot 3 (u=0.72), Piece 3 starts at knot 3
    for (const pi of [1, 2]) {
      const pL = solved.pieces[pi];
      const pR = solved.pieces[pi + 1];
      const h = pL.sEndMm - pL.sStartMm;
      const vL = pL.a + h * (pL.b + h * (pL.c + h * pL.d));
      const d1L = pL.b + h * (2 * pL.c + 3 * pL.d * h);
      const d2L = 2 * pL.c + 6 * pL.d * h;
      const vR = pR.a;
      const d1R = pR.b;
      const d2R = 2 * pR.c;
      expect(Math.abs(vR - vL)).toBeLessThan(1e-9);
      expect(Math.abs(d1R - d1L)).toBeLessThan(1e-9);
      expect(Math.abs(d2R - d2L)).toBeLessThan(1e-9);
    }
  });

  it('honors mixed per-knot step, C0 linear, C1 manual, and C2 interior knots inside a 3-segment chain', () => {
    const chain = enforceEnvelopeChainContinuity([
      {
        id: 'mix-0',
        lengthMm: 42,
        entryContinuity: 'none',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0.0, v: 0.6, continuity: 'step' },
            { u: 0.4, v: 1.5, continuity: 'C0' },
            { u: 0.75, v: 0.9, continuity: 'C0' },
            { u: 1.0, v: 1.4, continuity: 'C1' },
          ],
        },
      },
      {
        id: 'mix-1',
        lengthMm: 18,
        entryContinuity: 'C1',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0.0, v: 0.8, continuity: 'C1' },
            { u: 0.5, v: 1.75, continuity: 'C1', handleMode: 'manual', slope: 0.5 },
            { u: 1.0, v: 1.25, continuity: 'C1' },
          ],
        },
      },
      {
        id: 'mix-2',
        lengthMm: 31,
        entryContinuity: 'C2',
        envelope: {
          channel: 'width',
          mode: 'manual',
          mix: 1,
          knots: [
            { u: 0.0, v: 1.25, continuity: 'C2' },
            { u: 0.35, v: 1.88, continuity: 'C2' },
            { u: 0.7, v: 0.82, continuity: 'C2' },
            { u: 1.0, v: 1.45, continuity: 'C1' },
          ],
        },
      },
    ]);

    expect(chain.segments).toHaveLength(3);
    expect(chain.junctions).toHaveLength(2);

    // Seg 0 span 0 [0, 16.8mm): step holds 0.6, jumps to 1.5 at 16.8mm
    expect(evaluateChainAtArcLength(chain, 10).value).toBeCloseTo(0.6, 10);
    expect(evaluateChainAtArcLength(chain, 16.79).value).toBeCloseTo(0.6, 10);
    expect(evaluateChainAtArcLength(chain, 16.81).value).toBeCloseTo(1.5, 1);

    // Seg 0 span 1 [16.8, 31.5mm): consecutive C0 -> exact straight line (zero curvature)
    const linMid = evaluateChainAtArcLength(chain, 24.15);
    expect(linMid.value).toBeCloseTo(1.2, 6);
    expect(Math.abs(linMid.curvaturePerMm2)).toBeLessThan(1e-11);

    // J1 (C1): continuous value & slope across unequal lengths 42mm -> 18mm
    expect(Math.abs(chain.junctions[0].deltaValue)).toBeLessThan(1e-6);
    expect(Math.abs(chain.junctions[0].deltaSlopePerMm)).toBeLessThan(1e-4);

    // Seg 1 interior knot (u=0.5, s=42+9=51mm) honors manual slope 0.5 / 18
    const seg1Mid = evaluateSolvedSegment(chain.segments[1], 0.5);
    expect(seg1Mid.slopePerMm).toBeCloseTo(0.5 / 18, 5);

    // J2 (C2): exact value, slope, AND curvature across 18mm -> 31mm
    expect(Math.abs(chain.junctions[1].deltaValue)).toBeLessThan(1e-6);
    expect(Math.abs(chain.junctions[1].deltaSlopePerMm)).toBeLessThan(1e-4);
    expect(Math.abs(chain.junctions[1].deltaCurvaturePerMm2)).toBeLessThan(1e-3);

    // Seg 2 interior C2 knots (u=0.35 and u=0.7) have exact C2 continuity
    const s2 = chain.segments[2];
    for (const pi of [0, 1]) {
      const pL = s2.pieces[pi];
      const pR = s2.pieces[pi + 1];
      const h = pL.sEndMm - pL.sStartMm;
      const d1L = pL.b + h * (2 * pL.c + 3 * pL.d * h);
      const d2L = 2 * pL.c + 6 * pL.d * h;
      expect(Math.abs(pR.b - d1L)).toBeLessThan(1e-9);
      expect(Math.abs(2 * pR.c - d2L)).toBeLessThan(1e-9);
    }
  });
});
