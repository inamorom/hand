import { describe, expect, it } from 'vitest';
import {
  dotVec,
  polygonSignedArea,
  sampleSpineByArcLength,
  subVec,
} from '../src/core/geometry';
import type {
  CompositionScene,
  CubicBezier,
  EvaluatedStroke,
  KinematicsSample,
  PenStrategyId,
  Vec2,
} from '../src/core/types';
import {
  computeStrokeWidthMm,
  detectKinematicLandmarks,
  synthesizeKinematics,
} from '../src/pen/dynamics';
import {
  contoursToSvgPath,
  evaluatedGlyphsToFontJson,
  sceneToSvg,
} from '../src/pen/exportSvg';
import { analyzeEvaluatedStroke } from '../src/pen/metrology';
import {
  getPenParams,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
} from '../src/pen/presets';
import { generateArchitectNibStrategy } from '../src/pen/strategies/architectNib';
import { generateBristleStrategy } from '../src/pen/strategies/bristle';
import {
  generateBroadNibStrategy,
  generatePointedFlexStrategy,
} from '../src/pen/strategies/calligraphyNib';
import { generateInkHatchStrategy } from '../src/pen/strategies/inkHatch';
import { generateSailorFudeStrategy } from '../src/pen/strategies/sailorFude';
import { generateMarkerHaloStrategy } from '../src/pen/strategies/markerHalo';
import {
  cleanUnionPolygons,
  generateRibbonStrategy,
} from '../src/pen/strategies/ribbon';
import { generateRulingPenStrategy } from '../src/pen/strategies/rulingPen';
import { generateSkeletalStrategy } from '../src/pen/strategies/skeletal';
import { generateSketchyMultipassStrategy } from '../src/pen/strategies/sketchyPass';

function totalRingsArea(rings: Vec2[][]): number {
  let sum = 0;
  for (const r of rings) sum += polygonSignedArea(r);
  return sum;
}

function ringsBounds(rings: Vec2[][]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function makeLineSpine(p0: Vec2, p3: Vec2): CubicBezier[] {
  return [
    {
      p0,
      p1: { x: p0.x + (p3.x - p0.x) / 3, y: p0.y + (p3.y - p0.y) / 3 },
      p2: { x: p0.x + ((p3.x - p0.x) * 2) / 3, y: p0.y + ((p3.y - p0.y) * 2) / 3 },
      p3,
    },
  ];
}

function makeTightCoilSpine(): CubicBezier[] {
  // Overlapping tight spiral loop with small radius (< 1.5 mm) where thick strokes must fold-clamp and self-union
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 6, y: 0 },
      p2: { x: 8, y: 6 },
      p3: { x: 3, y: 6 },
    },
    {
      p0: { x: 3, y: 6 },
      p1: { x: -1.5, y: 6 },
      p2: { x: -1.5, y: 0.5 },
      p3: { x: 4, y: 1.5 },
    },
    {
      p0: { x: 4, y: 1.5 },
      p1: { x: 7.5, y: 2.2 },
      p2: { x: 6.5, y: 5.5 },
      p3: { x: 2.5, y: 4.5 },
    },
  ];
}

function makeHairpinSpine(): CubicBezier[] {
  // Extreme 180-degree hairpin reversal
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 12, y: 0 },
      p2: { x: 18, y: 0 },
      p3: { x: 18, y: 1.2 },
    },
    {
      p0: { x: 18, y: 1.2 },
      p1: { x: 18, y: 2.4 },
      p2: { x: 12, y: 2.4 },
      p3: { x: 0, y: 2.4 },
    },
  ];
}

function makeSCurveSpine(): CubicBezier[] {
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 10, y: 14 },
      p2: { x: 20, y: -12 },
      p3: { x: 34, y: 4 },
    },
  ];
}

function makeLeftArcSpine(radiusMm: number): CubicBezier[] {
  // Semicircle turning left (CCW, kappa = +1/R > 0, so -normal points outside)
  const k = 0.55228475 * radiusMm;
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: k, y: 0 },
      p2: { x: radiusMm, y: radiusMm - k },
      p3: { x: radiusMm, y: radiusMm },
    },
    {
      p0: { x: radiusMm, y: radiusMm },
      p1: { x: radiusMm, y: radiusMm + k },
      p2: { x: k, y: 2 * radiusMm },
      p3: { x: 0, y: 2 * radiusMm },
    },
  ];
}

function makeMockEvaluatedStroke(
  penId: PenStrategyId,
  spine: CubicBezier[],
  samples: ReturnType<typeof sampleSpineByArcLength>,
  kin: KinematicsSample[],
  out: {
    contours: EvaluatedStroke['contours'];
    leftEdge: Vec2[];
    rightEdge: Vec2[];
    foldClamps: Vec2[];
  },
  rasterLayers: EvaluatedStroke['rasterLayers'] = []
): EvaluatedStroke {
  let nodeCount = 0;
  let holeCount = 0;
  for (const c of out.contours) {
    for (const r of c.rings) {
      nodeCount += r.length;
      if (r.length >= 3 && polygonSignedArea(r) < -1e-6) holeCount++;
    }
  }
  return {
    strokeId: `mock-${penId}`,
    penId,
    outputKind: rasterLayers.length > 0 ? 'raster' : 'vector',
    spine,
    samples,
    kinematics: kin,
    contours: out.contours,
    rasterLayers,
    leftEdge: out.leftEdge,
    rightEdge: out.rightEdge,
    foldClamps: out.foldClamps,
    stats: {
      lengthMm: samples.length > 0 ? samples[samples.length - 1].s : 0,
      nodeCount,
      contourCount: out.contours.length,
      holeCount,
      computeMs: 1.25,
    },
  };
}

describe('presets registry', () => {
  it('contains all 30 PenStrategyId entries with refined physical defaults and returns defensive copies', () => {
    expect(PEN_STRATEGY_ORDER).toHaveLength(30);
    const ids: PenStrategyId[] = [
      's1-fineliner-308',
      's1-lumocolor-halo',
      's2-pocket-brush',
      's-pentel-hyperreal',
      's3-woody-dry',
      's3-woody-dry-side',
      's3-woody-wet',
      's-bic-ballpoint',
      's-gesso-pastel',
      's-gesso-conte',
      's4-quilted-exemplar',
      's-sumi-wick',
      's-sailor-fude',
      's-kakimori-brass',
      's-pilot-parallel',
      's-ruling-pen',
      's5-broad-nib',
      's5-pointed-flex',
      's5-architect-nib',
      's-dip-quill',
      's-bamboo-reed',
      's-graphite-pencil',
      's-charcoal-vine',
      's5-skeletal-brush',
      's6-hybrid-grain',
      's-ink-hatch',
      's-stipple-pointillism',
      's-engraving-burin',
      's-sketchy-multipass',
      's-calligraphic-ribbon-3d',
    ];
    for (const id of ids) {
      expect(PEN_STRATEGY_ORDER).toContain(id);
      expect(PEN_PRESETS[id].strategy).toBe(id);
      expect(Object.keys(PEN_PRESETS[id].provenance).length).toBeGreaterThan(0);
    }

    expect(PEN_PRESETS['s1-fineliner-308'].baseWidthMm).toBeCloseTo(0.35, 3);
    expect(PEN_PRESETS['s1-lumocolor-halo'].haloWidthMul).toBeCloseTo(1.75, 3);
    expect(PEN_PRESETS['s1-lumocolor-halo'].haloAlpha).toBeCloseTo(0.24, 3);
    expect(PEN_PRESETS['s1-lumocolor-halo'].blendMode).toBe('multiply');
    expect(PEN_PRESETS['s2-pocket-brush'].bristleCount).toBe(14);
    expect(PEN_PRESETS['s2-pocket-brush'].bristleLagMm).toBeCloseTo(0.9, 3);
    expect(PEN_PRESETS['s3-woody-dry'].defaultInkColor).toBe('#1533A8');
    expect(PEN_PRESETS['s3-woody-dry-side'].baseWidthMm).toBeCloseTo(8.8, 3);
    expect(PEN_PRESETS['s4-quilted-exemplar'].quiltPatchMm).toBeCloseTo(9.5, 3);
    expect(PEN_PRESETS['s-sumi-wick'].wickDistanceMm).toBeCloseTo(2.2, 3);
    expect(PEN_PRESETS['s5-broad-nib'].nibAngleDeg).toBe(35);
    expect(PEN_PRESETS['s5-pointed-flex'].railroadThreshold).toBeCloseTo(1.38, 3);
    expect(PEN_PRESETS['s5-architect-nib'].nibAngleDeg).toBe(18);
    expect(PEN_PRESETS['s5-skeletal-brush'].headAnchorMm).toBeCloseTo(3.2, 3);
    expect(PEN_PRESETS['s5-skeletal-brush'].tailAnchorMm).toBeCloseTo(4.5, 3);
    expect(PEN_PRESETS['s6-hybrid-grain'].nodeBudget).toBe(1200);
    expect(PEN_PRESETS['s-ruling-pen'].spatterThreshold).toBeCloseTo(0.22, 3);

    const custom = getPenParams('s1-fineliner-308', { baseWidthMm: 0.99 });
    expect(custom.baseWidthMm).toBe(0.99);
    expect(PEN_PRESETS['s1-fineliner-308'].baseWidthMm).toBeCloseTo(0.35, 3);
  });
});

describe('kinematics dynamics (curvature-anchored Plamondon & nonlinear width curves)', () => {
  it('anchors Plamondon sigma-lognormal pulses to real curvature peaks, cusps, and inflections', () => {
    const paramsBrush = getPenParams('s2-pocket-brush');
    const paramsMarker = getPenParams('s1-lumocolor-halo');

    // Sharp V-corner spine with two clean 18 mm straight sweeps meeting at a 120-deg cusp
    const vCornerSpine: CubicBezier[] = [
      ...makeLineSpine({ x: 0, y: 0 }, { x: 18, y: 0 }),
      ...makeLineSpine({ x: 18, y: 0 }, { x: 9, y: 15.5 }),
    ];
    const vSamples = sampleSpineByArcLength(vCornerSpine, 0.3);
    const vLandmarks = detectKinematicLandmarks(vSamples);
    expect(vLandmarks.some((lm) => lm.kind === 'cusp')).toBe(true);
    const cuspLm = vLandmarks.find((lm) => lm.kind === 'cusp')!;
    expect(cuspLm.u).toBeGreaterThan(0.42);
    expect(cuspLm.u).toBeLessThan(0.58);

    // S-curve detects inflection landmark
    const sSamples = sampleSpineByArcLength(makeSCurveSpine(), 0.3);
    const sLandmarks = detectKinematicLandmarks(sSamples);
    expect(sLandmarks.some((lm) => lm.kind === 'inflection')).toBe(true);

    // Speed genuinely brakes into the V-corner and surges on clean sweeps before & after
    const vKin = synthesizeKinematics(vSamples, paramsMarker, 'v-corner');
    const preSweepPeak = Math.max(
      ...vKin.filter((k) => k.u > 0.12 && k.u < 0.38).map((k) => k.speed)
    );
    const cornerMin = Math.min(
      ...vKin.filter((k) => k.u > 0.45 && k.u < 0.55).map((k) => k.speed)
    );
    const postSweepPeak = Math.max(
      ...vKin.filter((k) => k.u > 0.62 && k.u < 0.88).map((k) => k.speed)
    );
    expect(cornerMin).toBeLessThan(preSweepPeak * 0.65);
    expect(cornerMin).toBeLessThan(postSweepPeak * 0.65);

    // Sharp U-turn curve with straight lead-in and straight lead-out
    const bendSpine: CubicBezier[] = [
      { p0: { x: 0, y: 0 }, p1: { x: 14, y: 0 }, p2: { x: 16, y: 0 }, p3: { x: 20, y: 2 } },
      { p0: { x: 20, y: 2 }, p1: { x: 22, y: 3 }, p2: { x: 20, y: 5 }, p3: { x: 18, y: 4 } },
      { p0: { x: 18, y: 4 }, p1: { x: 10, y: 0 }, p2: { x: 4, y: -4 }, p3: { x: 0, y: -6 } },
    ];
    const samples = sampleSpineByArcLength(bendSpine, 0.3);
    const bendLandmarks = detectKinematicLandmarks(samples);
    expect(
      bendLandmarks.some((lm) => lm.kind === 'bend' || lm.kind === 'cusp')
    ).toBe(true);

    const kin = synthesizeKinematics(samples, paramsBrush, 'kin-seed');
    let minBendSpeed = Infinity;
    let maxStraightSpeed = 0;
    for (const k of kin) {
      if (Math.abs(k.curvature) > 0.6) {
        minBendSpeed = Math.min(minBendSpeed, k.speed);
      } else if (k.u > 0.15 && k.u < 0.85 && Math.abs(k.curvature) < 0.1) {
        maxStraightSpeed = Math.max(maxStraightSpeed, k.speed);
      }
    }
    expect(minBendSpeed).toBeLessThan(maxStraightSpeed);

    // Taper-flick vs dwell-pool exit comparison
    const lineSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 30, y: 0 }),
      0.3
    );
    const kinFlick = synthesizeKinematics(lineSamples, paramsBrush, 'exit-test');
    const kinDwell = synthesizeKinematics(lineSamples, paramsMarker, 'exit-test');
    const lastFlick = kinFlick[kinFlick.length - 1];
    const lastDwell = kinDwell[kinDwell.length - 1];
    expect(lastFlick.speed).toBeGreaterThan(lastDwell.speed);
    expect(lastDwell.dwellEnd).toBeGreaterThan(lastFlick.dwellEnd);
    expect(computeStrokeWidthMm(lastFlick, paramsBrush)).toBeLessThan(
      computeStrokeWidthMm(kinFlick[Math.floor(kinFlick.length / 2)], paramsBrush)
    );

    // Downstroke (-y) yields greater pressure than upstroke (+y)
    const downSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 20 }, { x: 0, y: 0 }),
      0.3
    );
    const upSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 0, y: 20 }),
      0.3
    );
    const kinDown = synthesizeKinematics(downSamples, paramsBrush, 'dir-test');
    const kinUp = synthesizeKinematics(upSamples, paramsBrush, 'dir-test');
    const midDown = kinDown[Math.floor(kinDown.length / 2)];
    const midUp = kinUp[Math.floor(kinUp.length / 2)];
    expect(midDown.pressure).toBeGreaterThan(midUp.pressure);
  });

  it('applies instrument-specific nonlinear pressure curves for brush (S-curve), nib (quadratic), and fineliner (stiff)', () => {
    const makeSample = (pressure: number): KinematicsSample => ({
      s: 10,
      u: 0.45,
      pos: { x: 10, y: 0 },
      tangent: { x: 1, y: 0 },
      normal: { x: 0, y: 1 },
      curvature: 0,
      speed: 0.72,
      pressure,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    });

    // 1. Brush logistic S-curve: steeper slope in mid-pressure bloom than at low tip toe OR high saturation
    const brushParams = getPenParams('s2-pocket-brush', { capStyle: 'round' });
    const b00 = computeStrokeWidthMm(makeSample(0.0), brushParams);
    const b20 = computeStrokeWidthMm(makeSample(0.2), brushParams);
    const b40 = computeStrokeWidthMm(makeSample(0.4), brushParams);
    const b60 = computeStrokeWidthMm(makeSample(0.6), brushParams);
    const b80 = computeStrokeWidthMm(makeSample(0.8), brushParams);
    const b100 = computeStrokeWidthMm(makeSample(1.0), brushParams);
    const lowSlope = b20 - b00;
    const midSlope = b60 - b40;
    const highSlope = b100 - b80;
    expect(midSlope).toBeGreaterThan(lowSlope * 2.2);
    expect(midSlope).toBeGreaterThan(highSlope * 2.2);

    // 2. Nib convex quadratic tine spread: min + (max - min) * eff^1.45
    const nibParams = getPenParams('s5-pointed-flex', { capStyle: 'flat' });
    const n10 = computeStrokeWidthMm(makeSample(0.1), nibParams);
    const n50 = computeStrokeWidthMm(makeSample(0.5), nibParams);
    const n90 = computeStrokeWidthMm(makeSample(0.9), nibParams);
    expect(n90 - n50).toBeGreaterThan(n50 - n10);

    // 3. Fineliner stiff micro-response tightly clustered near baseWidthMm (0.35 mm)
    const finelinerParams = getPenParams('s1-fineliner-308');
    const f0 = computeStrokeWidthMm(makeSample(0.0), finelinerParams);
    const f5 = computeStrokeWidthMm(makeSample(0.5), finelinerParams);
    const f1 = computeStrokeWidthMm(makeSample(1.0), finelinerParams);
    expect(f5).toBeCloseTo(0.35, 3);
    expect(f1 - f0).toBeLessThan(0.03);
    expect(f1).toBeGreaterThan(f0);
  });
});

describe('ribbon strategy and polygon union', () => {
  it('handles tight coils and 180-degree hairpins cleanly without bow-ties, with CCW outer / CW hole winding and fold clamps', () => {
    const params = getPenParams('s1-fineliner-308', {
      baseWidthMm: 2.8,
      minWidthMm: 2.4,
      maxWidthMm: 3.2,
    });
    const samples = sampleSpineByArcLength(makeTightCoilSpine(), 0.25);
    const kin = synthesizeKinematics(samples, params, 'coil-seed');
    const res = generateRibbonStrategy(kin, params, '#111111', 'coil-seed');

    expect(res.foldClamps.length).toBeGreaterThan(0);
    expect(res.contours.length).toBeGreaterThan(0);

    const rings = res.contours[0].rings;
    expect(rings.length).toBeGreaterThan(0);
    expect(polygonSignedArea(rings[0])).toBeGreaterThan(0);
    for (const r of rings) {
      expect(Math.abs(polygonSignedArea(r))).toBeGreaterThan(1e-4);
    }
    expect(totalRingsArea(rings)).toBeGreaterThan(10);

    // Extreme 180-degree hairpin turn across all 4 cap styles
    const hpSamples = sampleSpineByArcLength(makeHairpinSpine(), 0.25);
    for (const capStyle of ['round', 'flat', 'taper-flick', 'dwell-pool'] as const) {
      const hpParams = getPenParams('s1-fineliner-308', {
        baseWidthMm: 2.2,
        minWidthMm: 1.8,
        maxWidthMm: 2.6,
        capStyle,
      });
      const hpKin = synthesizeKinematics(hpSamples, hpParams, `hp-${capStyle}`);
      const hpRes = generateRibbonStrategy(hpKin, hpParams, '#111111', `hp-${capStyle}`);
      expect(hpRes.contours.length).toBeGreaterThan(0);
      expect(hpRes.foldClamps.length).toBeGreaterThan(0);
      const hpRings = hpRes.contours[0].rings;
      expect(polygonSignedArea(hpRings[0])).toBeGreaterThan(0);
      expect(totalRingsArea(hpRings)).toBeGreaterThan(20);
    }
  });

  it('cleanUnionPolygons safely unions overlapping boxes and preserves holes', () => {
    const frameParts: Vec2[][] = [
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 2 },
        { x: 0, y: 2 },
      ],
      [
        { x: 8, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 8, y: 10 },
      ],
      [
        { x: 0, y: 8 },
        { x: 10, y: 8 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 10 },
        { x: 0, y: 10 },
      ],
    ];
    const unioned = cleanUnionPolygons(frameParts);
    expect(unioned).toHaveLength(2);
    expect(polygonSignedArea(unioned[0])).toBeGreaterThan(0);
    expect(polygonSignedArea(unioned[1])).toBeLessThan(0);
    expect(totalRingsArea(unioned)).toBeCloseTo(64, 2);
  });
});

describe('marker halo and pocket brush strategies', () => {
  it('Lumocolor halo produces two-tier multiply capillary feathering (outer bleed + inner halo + core)', () => {
    const params = getPenParams('s1-lumocolor-halo');
    const samples = sampleSpineByArcLength(makeSCurveSpine(), params.sampleStepMm);
    const kin = synthesizeKinematics(samples, params, 'lumocolor-seed');
    const res = generateMarkerHaloStrategy(
      kin,
      params,
      params.defaultInkColor,
      'lumocolor-seed'
    );

    expect(res.contours.length).toBe(3);
    const outer = res.contours.find((c) => c.role === 'halo-outer');
    const halo = res.contours.find((c) => c.role === 'halo');
    const core = res.contours.find((c) => c.role === 'core');
    expect(outer).toBeDefined();
    expect(halo).toBeDefined();
    expect(core).toBeDefined();
    expect(outer?.blendMode).toBe('multiply');
    expect(halo?.blendMode).toBe('multiply');
    expect(core?.blendMode).toBe('multiply');
    expect(outer!.opacity).toBeLessThan(halo!.opacity);
    expect(outer!.opacity).toBeCloseTo(0.14, 1);
    expect(halo!.opacity).toBeCloseTo(0.24, 2);
    expect(core!.opacity).toBeCloseTo(0.9, 2);

    const outerArea = totalRingsArea(outer!.rings);
    const haloArea = totalRingsArea(halo!.rings);
    const coreArea = totalRingsArea(core!.rings);
    expect(outerArea).toBeGreaterThan(haloArea);
    expect(haloArea).toBeGreaterThan(coreArea);
  });

  it('Pocket Brush produces full-bodied core at high pressure, paper-crest dry-brush breakaway at low pressure, and inertial outer-bend flare on turns', () => {
    const params = getPenParams('s2-pocket-brush');
    const samples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 40, y: 0 }),
      0.28
    );

    const highKin: KinematicsSample[] = samples.map((s) => ({
      ...s,
      speed: 0.45,
      pressure: 0.92,
      tilt: 1.1,
      azimuth: -1.4,
      dwellStart: 0.2,
      dwellEnd: 0,
    }));

    const lowDryKin: KinematicsSample[] = samples.map((s) => ({
      ...s,
      speed: 1.65,
      pressure: 0.18,
      tilt: 1.1,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    }));

    const wetRes = generateBristleStrategy(highKin, params, '#121316', 'brush-1');
    const dryRes = generateBristleStrategy(lowDryKin, params, '#121316', 'brush-1');

    expect(wetRes.contours.length).toBeGreaterThan(0);
    expect(dryRes.contours.length).toBeGreaterThan(0);

    const wetArea = totalRingsArea(wetRes.contours[0].rings);
    const dryArea = totalRingsArea(dryRes.contours[0].rings);
    expect(wetArea).toBeGreaterThan(dryArea * 1.5);
    expect(dryRes.contours[0].rings.length).toBeGreaterThan(
      wetRes.contours[0].rings.length
    );

    // 2D inertial tip lag test on a left-turning circular arc (radius 5 mm, kappa > 0 -> outside is -normal)
    const arcSamples = sampleSpineByArcLength(makeLeftArcSpine(5), 0.25);
    const arcKin: KinematicsSample[] = arcSamples.map((s) => ({
      ...s,
      speed: 0.95,
      pressure: 0.72,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    }));
    const noLagRes = generateBristleStrategy(
      arcKin,
      getPenParams('s2-pocket-brush', { bristleLagMm: 0 }),
      '#121316',
      'lag-test'
    );
    const lagRes = generateBristleStrategy(
      arcKin,
      getPenParams('s2-pocket-brush', { bristleLagMm: 1.4 }),
      '#121316',
      'lag-test'
    );

    // Measure average outward excursion (-normal side) across mid-turn samples
    let noLagOuterSum = 0;
    let lagOuterSum = 0;
    let count = 0;
    for (let i = Math.floor(arcKin.length * 0.25); i < Math.floor(arcKin.length * 0.75); i++) {
      const k = arcKin[i];
      const noLagOut = -dotVec(subVec(noLagRes.rightEdge[i], k.pos), k.normal);
      const lagOut = -dotVec(subVec(lagRes.rightEdge[i], k.pos), k.normal);
      noLagOuterSum += noLagOut;
      lagOuterSum += lagOut;
      count++;
    }
    expect(lagOuterSum / count).toBeGreaterThan((noLagOuterSum / count) * 1.15);

    // Also verify contour bounding box extends farther outside the right (+x) apex of the semicircle
    const noLagMaxX = ringsBounds(noLagRes.contours[0].rings).maxX;
    const lagMaxX = ringsBounds(lagRes.contours[0].rings).maxX;
    expect(lagMaxX).toBeGreaterThan(noLagMaxX + 0.15);
  });
});

describe('calligraphy nib strategies (broad nib, pointed flex, architect nib)', () => {
  it('Broad Nib delivers > 2.5x directional anisotropy', () => {
    const params35 = getPenParams('s5-broad-nib');
    const alongBlade = sampleSpineByArcLength(
      makeLineSpine(
        { x: 0, y: 0 },
        {
          x: Math.cos((35 * Math.PI) / 180) * 20,
          y: Math.sin((35 * Math.PI) / 180) * 20,
        }
      ),
      0.3
    );
    const acrossBlade = sampleSpineByArcLength(
      makeLineSpine(
        { x: 0, y: 0 },
        {
          x: Math.cos((-55 * Math.PI) / 180) * 20,
          y: Math.sin((-55 * Math.PI) / 180) * 20,
        }
      ),
      0.3
    );

    const resAlong = generateBroadNibStrategy(
      synthesizeKinematics(alongBlade, params35, 'nib-a'),
      params35,
      '#1C1917',
      'nib-a'
    );
    const resAcross = generateBroadNibStrategy(
      synthesizeKinematics(acrossBlade, params35, 'nib-b'),
      params35,
      '#1C1917',
      'nib-b'
    );
    const areaAlong = totalRingsArea(resAlong.contours[0].rings);
    const areaAcross = totalRingsArea(resAcross.contours[0].rings);
    expect(areaAcross / areaAlong).toBeGreaterThan(2.5);

    const params0 = getPenParams('s5-broad-nib', { nibAngleDeg: 0 });
    const vertSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 20 }, { x: 0, y: 0 }),
      0.3
    );
    const horizSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 20, y: 0 }),
      0.3
    );
    const vertRes = generateBroadNibStrategy(
      synthesizeKinematics(vertSamples, params0, 'nib-v'),
      params0,
      '#1C1917',
      'nib-v'
    );
    const horizRes = generateBroadNibStrategy(
      synthesizeKinematics(horizSamples, params0, 'nib-h'),
      params0,
      '#1C1917',
      'nib-h'
    );
    const vertWidth = ringsBounds(vertRes.contours[0].rings).width;
    const horizHeight = ringsBounds(horizRes.contours[0].rings).height;
    expect(vertWidth / horizHeight).toBeGreaterThan(2.5);
  });

  it('Pointed Flex swells dramatically on downstrokes and railroads under fast heavy flex', () => {
    const params = getPenParams('s5-pointed-flex');

    const upSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 0, y: 24 }),
      0.25
    );
    const downSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 24 }, { x: 0, y: 0 }),
      0.25
    );

    const upRes = generatePointedFlexStrategy(
      synthesizeKinematics(upSamples, params, 'flex-up'),
      params,
      '#1A1714',
      'flex-up'
    );
    const downRes = generatePointedFlexStrategy(
      synthesizeKinematics(downSamples, params, 'flex-dn'),
      params,
      '#1A1714',
      'flex-dn'
    );

    const upWidth = ringsBounds(upRes.contours[0].rings).width;
    const downWidth = ringsBounds(downRes.contours[0].rings).width;
    expect(downWidth / upWidth).toBeGreaterThan(3.5);

    const fastDownKin: KinematicsSample[] = downSamples.map((s) => ({
      ...s,
      speed: s.u > 0.2 && s.u < 0.8 ? 1.85 : 0.7,
      pressure: 0.92,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0.1,
      dwellEnd: 0.1,
    }));
    const rrRes = generatePointedFlexStrategy(
      fastDownKin,
      params,
      '#1A1714',
      'flex-rr'
    );
    const rings = rrRes.contours[0].rings;
    const holeRings = rings.filter((r) => polygonSignedArea(r) < 0);
    expect(holeRings.length).toBeGreaterThanOrEqual(1);
    expect(polygonSignedArea(rings[0])).toBeGreaterThan(0);
  });

  it('Architect Nib delivers reverse-contrast horizontal > vertical anisotropy (> 2.5x) and multiply capillary shading pools', () => {
    const params = getPenParams('s5-architect-nib');
    const horizSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 24, y: 0 }),
      0.26
    );
    const vertSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 24 }, { x: 0, y: 0 }),
      0.26
    );

    const horizRes = generateArchitectNibStrategy(
      synthesizeKinematics(horizSamples, params, 'arch-h'),
      params,
      params.defaultInkColor,
      'arch-h'
    );
    const vertRes = generateArchitectNibStrategy(
      synthesizeKinematics(vertSamples, params, 'arch-v'),
      params,
      params.defaultInkColor,
      'arch-v'
    );

    const hBase = horizRes.contours.find((c) => c.role === 'architect-base')!;
    const hShade = horizRes.contours.find((c) => c.role === 'shading')!;
    const vBase = vertRes.contours.find((c) => c.role === 'architect-base')!;

    expect(hBase).toBeDefined();
    expect(hShade).toBeDefined();
    expect(hBase.opacity).toBeCloseTo(0.78, 2);
    expect(hShade.blendMode).toBe('multiply');
    expect(hShade.opacity).toBeGreaterThan(0.15);
    expect(hShade.opacity).toBeLessThan(0.5);

    // Reverse contrast: horizontal stroke area & cross-sectional height far exceed vertical downstroke
    const horizHeight = ringsBounds(hBase.rings).height;
    const vertWidth = ringsBounds(vBase.rings).width;
    expect(horizHeight / vertWidth).toBeGreaterThan(2.5);
    expect(totalRingsArea(hBase.rings) / totalRingsArea(vBase.rings)).toBeGreaterThan(
      2.5
    );
    // Shading pool stays smaller than base body (pooled only at deceleration/end meniscus)
    expect(totalRingsArea(hShade.rings)).toBeLessThan(totalRingsArea(hBase.rings));
    expect(totalRingsArea(hShade.rings)).toBeGreaterThan(0.2);
  });
});

describe('skeletal mm-anchoring, ruling pen spatter, ink hatch, sketchy multipass, metrology, and SVG/Font export', () => {
  it('Skeletal warp handles all 3 templates cleanly and preserves mm-anchored head & tail scale across short and long strokes', () => {
    const templates = ['taper-brush', 'dry-charcoal', 'botanical-reed'] as const;
    const coilSamples = sampleSpineByArcLength(makeTightCoilSpine(), 0.25);

    for (const tpl of templates) {
      const params = getPenParams('s5-skeletal-brush', {
        skeletalTemplate: tpl,
        baseWidthMm: 2.2,
      });
      const kin = synthesizeKinematics(coilSamples, params, `skel-${tpl}`);
      const res = generateSkeletalStrategy(kin, params, '#16181D', `skel-${tpl}`);
      expect(res.contours.length).toBeGreaterThan(0);
      const rings = res.contours[0].rings;
      expect(polygonSignedArea(rings[0])).toBeGreaterThan(0);
      expect(totalRingsArea(rings)).toBeGreaterThan(1);
    }

    // Compare 18 mm stroke vs 80 mm stroke with identical headAnchorMm=3.2 and tailAnchorMm=4.5
    const params = getPenParams('s5-skeletal-brush', {
      skeletalTemplate: 'taper-brush',
      headAnchorMm: 3.2,
      tailAnchorMm: 4.5,
    });
    const shortSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 18, y: 0 }),
      0.25
    );
    const longSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 80, y: 0 }),
      0.25
    );
    const shortKin = synthesizeKinematics(shortSamples, params, 'anchor-seed');
    const longKin = synthesizeKinematics(longSamples, params, 'anchor-seed');
    const shortRes = generateSkeletalStrategy(shortKin, params, '#16181D', 'anchor-seed');
    const longRes = generateSkeletalStrategy(longKin, params, '#16181D', 'anchor-seed');

    const widthAtArcS = (
      samps: typeof shortSamples,
      res: typeof shortRes,
      targetS: number
    ) => {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < samps.length; i++) {
        const d = Math.abs(samps[i].s - targetS);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return Math.hypot(
        res.leftEdge[bestIdx].x - res.rightEdge[bestIdx].x,
        res.leftEdge[bestIdx].y - res.rightEdge[bestIdx].y
      );
    };

    // At s = 1.6 mm (halfway through 3.2 mm head) and L - s = 2.0 mm (mid 4.5 mm tail), widths stay scale-invariant!
    const shortHeadW = widthAtArcS(shortSamples, shortRes, 1.6);
    const longHeadW = widthAtArcS(longSamples, longRes, 1.6);
    expect(Math.abs(shortHeadW - longHeadW) / Math.max(shortHeadW, longHeadW)).toBeLessThan(
      0.25
    );

    const shortTailW = widthAtArcS(shortSamples, shortRes, 18 - 2.0);
    const longTailW = widthAtArcS(longSamples, longRes, 80 - 2.0);
    expect(Math.abs(shortTailW - longTailW) / Math.max(shortTailW, longTailW)).toBeLessThan(
      0.25
    );

    // On the 80 mm stroke, s = 8 mm (u = 0.10) is well past the 3.2 mm head and already near full body width
    const longBody8 = widthAtArcS(longSamples, longRes, 8.0);
    const longBody40 = widthAtArcS(longSamples, longRes, 40.0);
    expect(longBody8 / longBody40).toBeGreaterThan(0.72);
  });

  it('Ruling Pen produces dramatic blade flip contrast and deterministic tangential spatter on curved flicks', () => {
    const params = getPenParams('s-ruling-pen');
    const coilSamples = sampleSpineByArcLength(makeTightCoilSpine(), 0.24);
    const coilKin = synthesizeKinematics(coilSamples, params, 'ruling-1');

    const resA = generateRulingPenStrategy(coilKin, params, '#141518', 'ruling-1');
    const resB = generateRulingPenStrategy(coilKin, params, '#141518', 'ruling-1');

    const body = resA.contours.find((c) => c.role === 'ruling-pen');
    const spatter = resA.contours.find((c) => c.role === 'spatter');
    expect(body).toBeDefined();
    expect(spatter).toBeDefined();
    expect(spatter!.rings.length).toBeGreaterThanOrEqual(2);
    expect(polygonSignedArea(body!.rings[0])).toBeGreaterThan(0);
    for (const drop of spatter!.rings) {
      expect(polygonSignedArea(drop)).toBeGreaterThan(0);
    }
    // Determinism check
    expect(resA.contours).toEqual(resB.contours);

    // Slow straight line along cutting edge stays razor-thin and emits zero spatter
    const edgeAngleRad = (params.nibAngleDeg * Math.PI) / 180;
    const alongSamples = sampleSpineByArcLength(
      makeLineSpine(
        { x: 0, y: 0 },
        { x: Math.cos(edgeAngleRad) * 20, y: Math.sin(edgeAngleRad) * 20 }
      ),
      0.25
    );
    const acrossSamples = sampleSpineByArcLength(
      makeLineSpine(
        { x: 0, y: 0 },
        { x: -Math.sin(edgeAngleRad) * 20, y: Math.cos(edgeAngleRad) * 20 }
      ),
      0.25
    );
    const slowAlongKin: KinematicsSample[] = alongSamples.map((s) => ({
      ...s,
      speed: 0.4,
      pressure: 0.35,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    }));
    const boldAcrossKin: KinematicsSample[] = acrossSamples.map((s) => ({
      ...s,
      speed: 0.9,
      pressure: 0.78,
      tilt: 0.9,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    }));
    const alongRes = generateRulingPenStrategy(slowAlongKin, params, '#141518', 'rp-a');
    const acrossRes = generateRulingPenStrategy(boldAcrossKin, params, '#141518', 'rp-b');
    expect(alongRes.contours.some((c) => c.role === 'spatter')).toBe(false);
    expect(
      totalRingsArea(acrossRes.contours[0].rings) /
        totalRingsArea(alongRes.contours[0].rings)
    ).toBeGreaterThan(3.0);
  });

  it('analyzeEvaluatedStroke computes accurate width stats, 5-tap LER RMS, and vector/raster coverageFraction', () => {
    const lineSpine = makeLineSpine({ x: 0, y: 0 }, { x: 24, y: 0 });
    const samples = sampleSpineByArcLength(lineSpine, 0.3);

    // 1. Smooth vs rough ribbon LER RMS comparison
    const smoothParams = getPenParams('s1-fineliner-308', {
      baseWidthMm: 1.0,
      minWidthMm: 1.0,
      maxWidthMm: 1.0,
      pressureSensitivity: 0,
      speedThinning: 0,
      dwellPoolFactor: 0,
      edgeRoughnessMm: 0,
      capStyle: 'flat',
    });
    const roughParams = getPenParams('s1-fineliner-308', {
      baseWidthMm: 1.0,
      minWidthMm: 1.0,
      maxWidthMm: 1.0,
      pressureSensitivity: 0,
      speedThinning: 0,
      dwellPoolFactor: 0,
      edgeRoughnessMm: 0.16,
      roughnessCorrMm: 0.4,
      capStyle: 'flat',
    });

    const smoothKin = synthesizeKinematics(samples, smoothParams, 'met-s');
    const roughKin = synthesizeKinematics(samples, roughParams, 'met-r');
    const smoothOut = generateRibbonStrategy(smoothKin, smoothParams, '#111', 'met-s');
    const roughOut = generateRibbonStrategy(roughKin, roughParams, '#111', 'met-r');

    const smoothMet = analyzeEvaluatedStroke(
      makeMockEvaluatedStroke('s1-fineliner-308', lineSpine, samples, smoothKin, smoothOut)
    );
    const roughMet = analyzeEvaluatedStroke(
      makeMockEvaluatedStroke('s1-fineliner-308', lineSpine, samples, roughKin, roughOut)
    );

    expect(smoothMet.lengthMm).toBeCloseTo(24, 1);
    expect(smoothMet.meanWidthMm).toBeCloseTo(1.0, 2);
    expect(smoothMet.stdWidthMm).toBeLessThan(0.01);
    expect(smoothMet.minWidthMm).toBeLessThanOrEqual(smoothMet.meanWidthMm);
    expect(smoothMet.maxWidthMm).toBeGreaterThanOrEqual(smoothMet.meanWidthMm);
    expect(smoothMet.edgeRoughnessRmsMm).toBeLessThan(0.002);
    expect(roughMet.edgeRoughnessRmsMm).toBeGreaterThan(0.015);
    expect(smoothMet.coverageFraction).toBeGreaterThan(0.85);
    expect(smoothMet.coverageFraction).toBeLessThanOrEqual(1.0);
    expect(smoothMet.nodeCount).toBeGreaterThan(0);
    expect(smoothMet.contourCount).toBe(1);
    expect(smoothMet.holeCount).toBe(0);

    // 2. Dry brush vector coverageFraction < wet brush coverageFraction
    const brushParams = getPenParams('s2-pocket-brush');
    const wetKin: KinematicsSample[] = samples.map((s) => ({
      ...s,
      speed: 0.45,
      pressure: 0.92,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0.1,
      dwellEnd: 0,
    }));
    const dryKin: KinematicsSample[] = samples.map((s) => ({
      ...s,
      speed: 1.65,
      pressure: 0.18,
      tilt: 1.0,
      azimuth: -1.4,
      dwellStart: 0,
      dwellEnd: 0,
    }));
    const wetMet = analyzeEvaluatedStroke(
      makeMockEvaluatedStroke(
        's2-pocket-brush',
        lineSpine,
        samples,
        wetKin,
        generateBristleStrategy(wetKin, brushParams, '#111', 'met-b')
      )
    );
    const dryMet = analyzeEvaluatedStroke(
      makeMockEvaluatedStroke(
        's2-pocket-brush',
        lineSpine,
        samples,
        dryKin,
        generateBristleStrategy(dryKin, brushParams, '#111', 'met-b')
      )
    );
    expect(dryMet.coverageFraction).toBeLessThan(wetMet.coverageFraction);

    // 3. Raster footprint coverageFraction: checkerboard 50% alpha > 24 inside stroke footprint -> ~0.50
    const pxPerMm = 4;
    const widthPx = 112; // x in [-2, 26] mm
    const heightPx = 24; // y in [-3, 3] mm
    const rgba = new Uint8ClampedArray(widthPx * heightPx * 4);
    for (let y = 0; y < heightPx; y++) {
      for (let x = 0; x < widthPx; x++) {
        const idx = (y * widthPx + x) * 4;
        const on = (x + y) % 2 === 0;
        rgba[idx] = 21;
        rgba[idx + 1] = 51;
        rgba[idx + 2] = 168;
        rgba[idx + 3] = on ? 220 : 0;
      }
    }
    const rasterEv = makeMockEvaluatedStroke(
      's3-woody-dry',
      lineSpine,
      samples,
      smoothKin,
      { contours: [], leftEdge: smoothOut.leftEdge, rightEdge: smoothOut.rightEdge, foldClamps: [] },
      [
        {
          boundsMm: { x: -2, y: -3, width: 28, height: 6 },
          widthPx,
          heightPx,
          pxPerMm,
          rgba,
          kind: 'woody-dry',
        },
      ]
    );
    const rasterMet = analyzeEvaluatedStroke(rasterEv);
    expect(rasterMet.coverageFraction).toBeGreaterThan(0.42);
    expect(rasterMet.coverageFraction).toBeLessThan(0.58);
  });

  it('Ink Hatch and Sketchy Multipass generate valid multi-contour vector strokes', () => {
    const sSamples = sampleSpineByArcLength(makeSCurveSpine(), 0.28);

    const hatchParams = getPenParams('s-ink-hatch');
    const hatchRes = generateInkHatchStrategy(
      synthesizeKinematics(sSamples, hatchParams, 'hatch-1'),
      hatchParams,
      '#16181D',
      'hatch-1'
    );
    expect(hatchRes.contours.some((c) => c.role === 'contour')).toBe(true);
    expect(hatchRes.contours.some((c) => c.role === 'hatch')).toBe(true);

    const sketchyParams = getPenParams('s-sketchy-multipass');
    const sketchyRes = generateSketchyMultipassStrategy(
      synthesizeKinematics(sSamples, sketchyParams, 'sketchy-1'),
      sketchyParams,
      '#1E222A',
      'sketchy-1'
    );
    expect(sketchyRes.contours.length).toBe(4);
  });

  it('exportSvg builds valid SVG paths, multiply blend SVG, all raster kinds PNG embeds, and OTF font JSON', () => {
    const paramsHalo = getPenParams('s1-lumocolor-halo');
    const spine = makeSCurveSpine();
    const samples = sampleSpineByArcLength(spine, 0.3);
    const kin = synthesizeKinematics(samples, paramsHalo, 'svg-test');
    const haloOut = generateMarkerHaloStrategy(
      kin,
      paramsHalo,
      '#1B2234',
      'svg-test'
    );

    const pathYUp = contoursToSvgPath(haloOut.contours[0].rings, 3);
    const pathYDown = contoursToSvgPath(haloOut.contours[0].rings, 3, 20);
    expect(pathYUp.startsWith('M ')).toBe(true);
    expect(pathYUp.endsWith(' Z')).toBe(true);
    expect(pathYDown).not.toEqual(pathYUp);

    const evaluated: EvaluatedStroke[] = [
      {
        strokeId: 'st-halo',
        penId: 's1-lumocolor-halo',
        outputKind: 'vector',
        spine,
        samples,
        kinematics: kin,
        contours: haloOut.contours,
        rasterLayers: [
          {
            boundsMm: { x: 0, y: 0, width: 2, height: 2 },
            widthPx: 2,
            heightPx: 2,
            pxPerMm: 1,
            rgba: new Uint8ClampedArray([
              21, 51, 168, 255, 21, 51, 168, 128,
              21, 51, 168, 64, 21, 51, 168, 0,
            ]),
            kind: 'sumi-wick',
          },
          {
            boundsMm: { x: 3, y: 0, width: 2, height: 2 },
            widthPx: 2,
            heightPx: 2,
            pxPerMm: 1,
            rgba: new Uint8ClampedArray([
              20, 22, 26, 255, 20, 22, 26, 180,
              20, 22, 26, 90, 20, 22, 26, 0,
            ]),
            kind: 'quilted-exemplar',
          },
        ],
        leftEdge: haloOut.leftEdge,
        rightEdge: haloOut.rightEdge,
        foldClamps: haloOut.foldClamps,
        stats: {
          lengthMm: samples[samples.length - 1].s,
          nodeCount: 100,
          contourCount: haloOut.contours.length,
          holeCount: 0,
          computeMs: 1,
        },
      },
    ];

    const scene: CompositionScene = {
      id: 'test-scene',
      title: 'Vector Test Scene',
      subtitle: 'Halo + PNG embed',
      boundsMm: { x: -2, y: -15, width: 40, height: 35 },
      strokes: [],
    };

    const svg = sceneToSvg(scene, evaluated);
    expect(svg).toContain('<svg ');
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('mix-blend-mode: multiply');
    expect(svg).toContain('data-kind="sumi-wick"');
    expect(svg).toContain('data-kind="quilted-exemplar"');
    expect(svg).toContain('data:image/png;base64,');
    expect(svg.trim().endsWith('</svg>')).toBe(true);

    // OTF Font JSON test with an outer + inner hole contour ('o')
    const oRingOuter: Vec2[] = [
      { x: 1, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 8 },
      { x: 1, y: 8 },
    ];
    const oRingHole: Vec2[] = [
      { x: 3, y: 2 },
      { x: 3, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 2 },
    ];
    const fontJsonStr = evaluatedGlyphsToFontJson(
      {
        o: {
          advanceWidth: 460,
          unicode: 0x006f,
          contours: [
            {
              rings: [oRingOuter, oRingHole],
              fill: '#111111',
              opacity: 1,
            },
          ],
        },
      },
      50
    );
    const parsed = JSON.parse(fontJsonStr) as {
      unitsPerEm: number;
      glyphs: Record<
        string,
        {
          advanceWidth: number;
          unicode?: number;
          contours: Array<Array<[number, number]>>;
        }
      >;
    };
    expect(parsed.unitsPerEm).toBe(1000);
    expect(parsed.glyphs.o.advanceWidth).toBe(460);
    expect(parsed.glyphs.o.unicode).toBe(111);
    expect(parsed.glyphs.o.contours).toHaveLength(2);
    const firstRingPts = parsed.glyphs.o.contours[0].map(([x, y]) => ({ x, y }));
    const holeRingPts = parsed.glyphs.o.contours[1].map(([x, y]) => ({ x, y }));
    expect(polygonSignedArea(firstRingPts)).toBeGreaterThan(0);
    expect(polygonSignedArea(holeRingPts)).toBeLessThan(0);

    const noBgSvg = sceneToSvg(scene, evaluated, { background: 'none' });
    expect(noBgSvg).not.toContain('<rect ');
  });

  it('handles degenerate short spines, deterministic seeds, widthOverride, and figure-8 self-intersections without NaN or exceptions', () => {
    const tinySpine = makeLineSpine({ x: 5, y: 5 }, { x: 5, y: 5 });
    const tinySamples = sampleSpineByArcLength(tinySpine, 0.3);
    const fineliner = getPenParams('s1-fineliner-308');
    const tinyKin = synthesizeKinematics(tinySamples, fineliner, 'tiny');
    expect(() => generateRibbonStrategy(tinyKin, fineliner, '#111', 'tiny')).not.toThrow();
    expect(() =>
      generateBroadNibStrategy(tinyKin, getPenParams('s5-broad-nib'), '#111', 'tiny')
    ).not.toThrow();
    expect(() =>
      generatePointedFlexStrategy(tinyKin, getPenParams('s5-pointed-flex'), '#111', 'tiny')
    ).not.toThrow();
    expect(() =>
      generateArchitectNibStrategy(tinyKin, getPenParams('s5-architect-nib'), '#111', 'tiny')
    ).not.toThrow();
    expect(() =>
      generateRulingPenStrategy(tinyKin, getPenParams('s-ruling-pen'), '#111', 'tiny')
    ).not.toThrow();
    expect(() =>
      generateSkeletalStrategy(tinyKin, getPenParams('s5-skeletal-brush'), '#111', 'tiny')
    ).not.toThrow();
    expect(() =>
      generateBristleStrategy(tinyKin, getPenParams('s2-pocket-brush'), '#111', 'tiny')
    ).not.toThrow();

    const fig8: Vec2[][] = [
      [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
    ];
    const cleanFig8 = cleanUnionPolygons(fig8);
    expect(cleanFig8.length).toBeGreaterThanOrEqual(2);
    for (const ring of cleanFig8) {
      expect(polygonSignedArea(ring)).toBeGreaterThan(0);
    }

    const longSamples = sampleSpineByArcLength(
      makeLineSpine({ x: 0, y: 0 }, { x: 30, y: 0 }),
      0.3
    );
    const taperedKin = synthesizeKinematics(longSamples, fineliner, 'taper', [
      { u: 0, widthMm: 0.2 },
      { u: 0.5, widthMm: 1.4 },
      { u: 1, widthMm: 0.25 },
    ]);
    const wStart = computeStrokeWidthMm(taperedKin[0], fineliner);
    const wMid = computeStrokeWidthMm(
      taperedKin[Math.floor(taperedKin.length / 2)],
      fineliner
    );
    expect(wMid).toBeGreaterThan(wStart * 3);

    const brushParams = getPenParams('s2-pocket-brush');
    const kinA = synthesizeKinematics(longSamples, brushParams, 'det-seed');
    const kinB = synthesizeKinematics(longSamples, brushParams, 'det-seed');
    const brushA = generateBristleStrategy(kinA, brushParams, '#121316', 'det-seed');
    const brushB = generateBristleStrategy(kinB, brushParams, '#121316', 'det-seed');
    expect(brushA.contours[0].rings).toEqual(brushB.contours[0].rings);
  });
});

describe('brush tips at a sharp reversal (lista 105, B5)', () => {
  const vSpine = (halfAngleDeg: number): CubicBezier[] => {
    const a = (halfAngleDeg * Math.PI) / 180;
    const corner: Vec2 = { x: 26 * Math.sin(a), y: -26 * Math.cos(a) };
    return [
      ...makeLineSpine({ x: 0, y: 0 }, corner),
      ...makeLineSpine(corner, { x: 2 * corner.x, y: 0 }),
    ];
  };
  const widthsAlong = (penId: PenStrategyId, spine: CubicBezier[], overrides: Partial<ReturnType<typeof getPenParams>> = {}) => {
    const params = { ...getPenParams(penId), ...overrides };
    const samples = sampleSpineByArcLength(spine, params.sampleStepMm);
    const kin = synthesizeKinematics(samples, params, 'punta');
    return kin.map((k) => ({ s: k.s, pressure: k.pressure, width: computeStrokeWidthMm(k, params) }));
  };
  const at = (rows: Array<{ s: number; width: number; pressure: number }>, sMm: number) =>
    rows.reduce((best, r) => (Math.abs(r.s - sMm) < Math.abs(best.s - sMm) ? r : best));

  it('the two Pentels close the first gesture to a point and start the second from a point', () => {
    for (const penId of ['s2-pocket-brush', 's-pentel-hyperreal'] as PenStrategyId[]) {
      const sharp = vSpine(42); // legs 84 degrees apart, like the Studio "Sharp Cusp V"
      const lifted = widthsAlong(penId, sharp);
      const held = widthsAlong(penId, sharp, { cuspLift: 0 });
      const tip = 26;
      expect(at(held, tip).width).toBeGreaterThan(0.8);
      expect(at(lifted, tip).width).toBeLessThan(0.2);
      // Thinner the closer to the tip, on both sides: a point, not a ball and not a neck
      for (const side of [-1, 1]) {
        const w1 = at(lifted, tip + side * 1).width;
        const w3 = at(lifted, tip + side * 3).width;
        const w5 = at(lifted, tip + side * 5).width;
        expect(w1).toBeLessThan(w3);
        expect(w3).toBeLessThan(w5);
        expect(w1).toBeLessThan(at(held, tip + side * 1).width * 0.5);
      }
      // Away from the tip nothing changes
      for (const far of [6, 14, 38, 46]) {
        expect(at(lifted, far).width).toBeCloseTo(at(held, far).width, 9);
        expect(at(lifted, far).pressure).toBeCloseTo(at(held, far).pressure, 9);
      }
    }
  });

  it('a gentle corner is not a reversal: the hand stays down', () => {
    const gentle = vSpine(78); // legs turn by 24 degrees
    const lifted = widthsAlong('s2-pocket-brush', gentle);
    const held = widthsAlong('s2-pocket-brush', gentle, { cuspLift: 0 });
    lifted.forEach((row, i) => expect(row.width).toBeCloseTo(held[i].width, 9));
  });

  it('is a parameter of every pen, off unless the pen asks for it, with its own length', () => {
    expect(getPenParams('s2-pocket-brush').cuspLift).toBeGreaterThan(0.5);
    expect(getPenParams('s-pentel-hyperreal').cuspLift).toBeGreaterThan(0.5);
    expect(getPenParams('s-sailor-fude').cuspLift).toBeGreaterThan(0.5);
    for (const penId of PEN_STRATEGY_ORDER) {
      if (['s2-pocket-brush', 's-pentel-hyperreal', 's-sailor-fude'].includes(penId)) continue;
      expect(getPenParams(penId).cuspLift ?? 0).toBe(0);
    }
    // Any pen can be given the lift, and a longer length makes a longer point
    const sharp = vSpine(42);
    const short = widthsAlong('s1-fineliner-308', sharp, { cuspLift: 1, cuspLiftSpanMm: 2 });
    const long = widthsAlong('s1-fineliner-308', sharp, { cuspLift: 1, cuspLiftSpanMm: 8 });
    const plain = widthsAlong('s1-fineliner-308', sharp);
    expect(at(short, 26).width).toBeLessThan(at(plain, 26).width * 0.5);
    expect(at(short, 26 - 4).width).toBeCloseTo(at(plain, 26 - 4).width, 9);
    expect(at(long, 26 - 4).width).toBeLessThan(at(plain, 26 - 4).width * 0.9);
  });

  it('a real pen recording and an authored width keep the last word', () => {
    const params = getPenParams('s2-pocket-brush');
    const samples = sampleSpineByArcLength(vSpine(42), params.sampleStepMm);
    const flat = { pressures: new Array(32).fill(0.8) };
    const withLift = synthesizeKinematics(samples, params, 'punta', undefined, flat);
    const noLift = synthesizeKinematics(samples, { ...params, cuspLift: 0 }, 'punta', undefined, flat);
    withLift.forEach((k, i) => {
      expect(k.pressure).toBeCloseTo(noLift[i].pressure, 9);
      expect(computeStrokeWidthMm(k, params)).toBeCloseTo(computeStrokeWidthMm(noLift[i], params), 9);
    });
    const authored = [
      { u: 0, widthMm: 2 },
      { u: 1, widthMm: 2 },
    ];
    const drawn = synthesizeKinematics(samples, params, 'punta', authored);
    const tipRow = drawn.reduce((best, k) => (Math.abs(k.s - 26) < Math.abs(best.s - 26) ? k : best));
    expect(computeStrokeWidthMm(tipRow, params)).toBeGreaterThan(1.5);
  });

  it('the Sailor Fude tilts upright onto its hairline at the reversal instead of leaving a ball', () => {
    const measure = (overrides: Partial<ReturnType<typeof getPenParams>>) => {
      const params = { ...getPenParams('s-sailor-fude'), ...overrides };
      const samples = sampleSpineByArcLength(vSpine(42), params.sampleStepMm);
      const kin = synthesizeKinematics(samples, params, 'punta');
      const out = generateSailorFudeStrategy(kin, params, '#111214', 'punta');
      const i = kin.reduce((best, k, idx) => (Math.abs(k.s - 26) < Math.abs(kin[best].s - 26) ? idx : best), 0);
      const l = out.leftEdge[i];
      const r = out.rightEdge[i];
      return Math.hypot(l.x - r.x, l.y - r.y);
    };
    const held = measure({ cuspLift: 0 });
    const lifted = measure({});
    expect(held).toBeGreaterThan(0.8);
    expect(lifted).toBeLessThan(0.45);
    expect(lifted).toBeLessThan(held * 0.5);
  });
});
