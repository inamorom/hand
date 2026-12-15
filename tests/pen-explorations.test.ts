import { describe, expect, it } from 'vitest';
import {
  distVec,
  dotVec,
  normVec,
  polygonSignedArea,
  sampleSpineByArcLength,
} from '../src/core/geometry';
import type {
  CubicBezier,
  KinematicsSample,
  PenStrategyId,
  ProposalFamilyId,
  Vec2,
} from '../src/core/types';
import { synthesizeKinematics } from '../src/pen/dynamics';
import {
  ENGINE_PROPOSALS,
  getEngineProposal,
} from '../src/pen/engineProposals';
import {
  getPenParams,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
} from '../src/pen/presets';
import { generateBambooReedStrategy } from '../src/pen/strategies/bambooReed';
import { generateDipQuillStrategy } from '../src/pen/strategies/dipQuill';
import { generateEngravingBurinStrategy } from '../src/pen/strategies/engravingBurin';
import { generateKakimoriBrassStrategy } from '../src/pen/strategies/kakimoriBrass';
import { generatePilotParallelStrategy } from '../src/pen/strategies/pilotParallel';
import { generateRibbon3dStrategy } from '../src/pen/strategies/ribbon3d';
import { generateSailorFudeStrategy } from '../src/pen/strategies/sailorFude';
import { generateStipplePointillismStrategy } from '../src/pen/strategies/stipplePointillism';

function makeSCurveSpine(lengthScale = 1): CubicBezier[] {
  const s = lengthScale;
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 10 * s, y: 18 * s },
      p2: { x: 22 * s, y: 18 * s },
      p3: { x: 30 * s, y: 0 },
    },
    {
      p0: { x: 30 * s, y: 0 },
      p1: { x: 38 * s, y: -18 * s },
      p2: { x: 50 * s, y: -16 * s },
      p3: { x: 60 * s, y: 4 * s },
    },
  ];
}

function makeStraightSpine(p0: Vec2, p3: Vec2): CubicBezier[] {
  return [
    {
      p0,
      p1: { x: p0.x + (p3.x - p0.x) / 3, y: p0.y + (p3.y - p0.y) / 3 },
      p2: {
        x: p0.x + ((p3.x - p0.x) * 2) / 3,
        y: p0.y + ((p3.y - p0.y) * 2) / 3,
      },
      p3,
    },
  ];
}

function makeHairpinLoopSpine(): CubicBezier[] {
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 12, y: 22 },
      p2: { x: 24, y: 22 },
      p3: { x: 18, y: 4 },
    },
    {
      p0: { x: 18, y: 4 },
      p1: { x: 14, y: -12 },
      p2: { x: 26, y: -16 },
      p3: { x: 38, y: 6 },
    },
  ];
}

function buildKinematics(
  spine: CubicBezier[],
  penId: PenStrategyId,
  seed = 42,
  overrides?: Parameters<typeof getPenParams>[1]
): KinematicsSample[] {
  const params = getPenParams(penId, overrides);
  const samples = sampleSpineByArcLength(spine, params.sampleStepMm);
  return synthesizeKinematics(samples, params, seed);
}

function assertAllRingsFiniteAndNonDegenerate(rings: Vec2[][]): void {
  for (const ring of rings) {
    expect(ring.length).toBeGreaterThanOrEqual(3);
    for (const p of ring) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
    expect(Math.abs(polygonSignedArea(ring))).toBeGreaterThan(1e-6);
  }
}

function ringCentroid(ring: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of ring) {
    x += p.x;
    y += p.y;
  }
  return { x: x / ring.length, y: y / ring.length };
}

function sampleRasterRegionStats(
  layer: {
    boundsMm: { x: number; y: number; width: number; height: number };
    widthPx: number;
    heightPx: number;
    pxPerMm: number;
    rgba: Uint8ClampedArray;
  },
  minXMm: number,
  maxXMm: number,
  minYMm = -Infinity,
  maxYMm = Infinity
): {
  paintedPx: number;
  totalPx: number;
  meanAlpha: number;
  meanPaintedAlpha: number;
  meanR: number;
  meanG: number;
  meanB: number;
} {
  const topMm = layer.boundsMm.y + layer.boundsMm.height;
  const invPx = 1 / layer.pxPerMm;
  let totalPx = 0;
  let paintedPx = 0;
  let alphaSum = 0;
  let paintedAlphaSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;

  for (let py = 0; py < layer.heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPx;
    if (yMm < minYMm || yMm > maxYMm) continue;
    const row = py * layer.widthPx;
    for (let px = 0; px < layer.widthPx; px++) {
      const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
      if (xMm < minXMm || xMm > maxXMm) continue;
      totalPx++;
      const idx = (row + px) * 4;
      const a = layer.rgba[idx + 3];
      alphaSum += a;
      if (a > 16) {
        paintedPx++;
        paintedAlphaSum += a;
        rSum += layer.rgba[idx];
        gSum += layer.rgba[idx + 1];
        bSum += layer.rgba[idx + 2];
      }
    }
  }

  return {
    paintedPx,
    totalPx,
    meanAlpha: totalPx > 0 ? alphaSum / (totalPx * 255) : 0,
    meanPaintedAlpha: paintedPx > 0 ? paintedAlphaSum / (paintedPx * 255) : 0,
    meanR: paintedPx > 0 ? rSum / paintedPx : 0,
    meanG: paintedPx > 0 ? gSum / paintedPx : 0,
    meanB: paintedPx > 0 ? bSum / paintedPx : 0,
  };
}

describe('Capability-Stress-Test Nibs & Vector Experiments (8 New Engines)', () => {
  it('1. Sailor Fude 55° achieves dramatic >= 10x width contrast from upright hairline to flat bent belly with multiply shading', () => {
    const params = getPenParams('s-sailor-fude');
    // (a) Explicit pen elevation sweep from 33 deg (flat bent belly) to 82 deg (upright pinpoint)
    const straight = makeStraightSpine({ x: 0, y: 0 }, { x: 60, y: 0 });
    const baseKin = buildKinematics(straight, 's-sailor-fude', 101);
    const tiltSweepKin: KinematicsSample[] = baseKin.map((k) => ({
      ...k,
      // Smooth wave sweeping from 32 deg (0.56 rad) -> 83 deg (1.45 rad) -> 32 deg
      tilt: 0.56 + 0.89 * Math.sin(k.u * Math.PI),
    }));

    const resExplicit = generateSailorFudeStrategy(
      tiltSweepKin,
      params,
      params.defaultInkColor,
      101
    );
    expect(resExplicit.contours.length).toBeGreaterThanOrEqual(1);
    expect(resExplicit.contours[0].blendMode).toBe('multiply');
    for (const c of resExplicit.contours) {
      assertAllRingsFiniteAndNonDegenerate(c.rings);
    }

    const widthsExplicit = resExplicit.leftEdge.map((l, i) =>
      distVec(l, resExplicit.rightEdge[i])
    );
    const minWExplicit = Math.min(...widthsExplicit);
    const maxWExplicit = Math.max(...widthsExplicit);
    expect(minWExplicit).toBeLessThan(0.36);
    expect(maxWExplicit).toBeGreaterThan(3.5);
    expect(maxWExplicit / minWExplicit).toBeGreaterThanOrEqual(10);

    // (b) Expressive S-curve with synthesized kinematics also flips >= 10x and emits shading pool contour
    const sKin = buildKinematics(makeSCurveSpine(1), 's-sailor-fude', 77);
    const resCurve = generateSailorFudeStrategy(
      sKin,
      params,
      params.defaultInkColor,
      77
    );
    const widthsCurve = resCurve.leftEdge.map((l, i) =>
      distVec(l, resCurve.rightEdge[i])
    );
    const minWCurve = Math.min(...widthsCurve);
    const maxWCurve = Math.max(...widthsCurve);
    expect(maxWCurve / minWCurve).toBeGreaterThanOrEqual(10);
    expect(resCurve.contours.some((c) => c.role === 'shading')).toBe(true);
  });

  it('2. Kakimori Brass Conical Dip Nib shows exponential start-to-end reservoir decay and conical rolling width modulation', () => {
    const params = getPenParams('s-kakimori-brass', { inkReservoirMm: 42 });
    const longLine = makeStraightSpine({ x: 0, y: 0 }, { x: 100, y: 0 });
    const kin = buildKinematics(longLine, 's-kakimori-brass', 202, {
      inkReservoirMm: 42,
    }).map((k) => ({
      ...k,
      // Roll cone smoothly from pointed tip to broad side along stroke
      azimuth: 0.1 + k.u * Math.PI * 1.5,
      tilt: 0.65 + 0.55 * Math.cos(k.u * Math.PI * 2),
    }));

    const res = generateKakimoriBrassStrategy(
      kin,
      params,
      params.defaultInkColor,
      202,
      12
    );

    expect(res.contours).toHaveLength(0);
    expect(res.rasterLayers).toHaveLength(1);
    const layer = res.rasterLayers[0];
    expect(layer.kind).toBe('kakimori-brass');
    expect(layer.blendMode).toBe('multiply');
    expect(layer.widthPx).toBeGreaterThan(20);
    expect(layer.heightPx).toBeGreaterThan(10);

    // Start-vs-end ink reservoir exhaustion ratio (wet meniscus start vs dry striated end)
    const startStats = sampleRasterRegionStats(layer, 2, 18);
    const endStats = sampleRasterRegionStats(layer, 80, 98);
    expect(startStats.paintedPx).toBeGreaterThan(50);
    expect(endStats.paintedPx).toBeGreaterThan(15);
    expect(startStats.meanPaintedAlpha).toBeGreaterThan(
      endStats.meanPaintedAlpha * 1.45
    );
    expect(startStats.meanAlpha / Math.max(1e-4, endStats.meanAlpha)).toBeGreaterThan(
      1.6
    );

    // Conical roll modulates contact width cleanly
    const edgeWidths = res.leftEdge.map((l, i) => distVec(l, res.rightEdge[i]));
    expect(Math.max(...edgeWidths) / Math.min(...edgeWidths)).toBeGreaterThan(
      1.6
    );
  });

  it('3. Pilot Parallel 3.8 mm plate sweeps razor chisel and mixes primary->secondary ink via Kubelka-Munk across blade and arc length', () => {
    const params = getPenParams('s-pilot-parallel', {
      defaultInkColor: '#141416',
      secondaryInkColor: '#1533A8',
    });
    const sweep = makeStraightSpine({ x: 0, y: 0 }, { x: 55, y: 0 });
    const kin = buildKinematics(sweep, 's-pilot-parallel', 303);

    const res = generatePilotParallelStrategy(
      kin,
      params,
      '#141416',
      303,
      12
    );

    expect(res.contours).toHaveLength(0);
    expect(res.rasterLayers).toHaveLength(1);
    const layer = res.rasterLayers[0];
    expect(layer.kind).toBe('pilot-parallel');
    expect(layer.blendMode).toBe('multiply');

    // Measure start (near black #141416) vs end (ultramarine #1533A8) color shift
    const startColor = sampleRasterRegionStats(layer, 2, 12);
    const endColor = sampleRasterRegionStats(layer, 42, 53);
    expect(startColor.paintedPx).toBeGreaterThan(40);
    expect(endColor.paintedPx).toBeGreaterThan(40);

    const startBlueBias = startColor.meanB - startColor.meanR;
    const endBlueBias = endColor.meanB - endColor.meanR;
    expect(endBlueBias).toBeGreaterThan(startBlueBias + 35);

    // Measure cross-blade gradient in the middle of the stroke (lower vs upper side of 35-deg blade)
    const lowerBlade = sampleRasterRegionStats(layer, 20, 35, -3.5, -0.35);
    const upperBlade = sampleRasterRegionStats(layer, 20, 35, 0.35, 3.5);
    expect(lowerBlade.paintedPx).toBeGreaterThan(20);
    expect(upperBlade.paintedPx).toBeGreaterThan(20);
    expect(
      Math.abs(
        upperBlade.meanB -
          upperBlade.meanR -
          (lowerBlade.meanB - lowerBlade.meanR)
      )
    ).toBeGreaterThan(15);

    // Verify true Kubelka-Munk subtractive mixing (Ultramarine + Ochre Yellow -> greenish mid-band!)
    const kmParams = getPenParams('s-pilot-parallel', {
      defaultInkColor: '#1533A8',
      secondaryInkColor: '#EBBE28',
    });
    const resKM = generatePilotParallelStrategy(
      kin,
      kmParams,
      '#1533A8',
      303,
      10
    );
    const midBand = sampleRasterRegionStats(resKM.rasterLayers[0], 22, 34, -0.6, 0.6);
    expect(midBand.paintedPx).toBeGreaterThan(30);
    // In Kubelka-Munk mixing, blue + yellow shifts green above both red and blue or strongly luminous teal-green
    expect(midBand.meanG).toBeGreaterThan(midBand.meanR);
  });

  it('4. Brause Crowquill (s-dip-quill) delivers sub-0.1mm razor upstrokes, springy flex swells, and reversal ink-catch beads', () => {
    const params = getPenParams('s-dip-quill');
    const kin = buildKinematics(makeHairpinLoopSpine(), 's-dip-quill', 404);
    const res = generateDipQuillStrategy(kin, params, params.defaultInkColor, 404);

    expect(res.contours.length).toBeGreaterThanOrEqual(1);
    expect(res.contours[0].blendMode).toBe('normal');
    for (const c of res.contours) {
      assertAllRingsFiniteAndNonDegenerate(c.rings);
    }

    const widths = res.leftEdge.map((l, i) => distVec(l, res.rightEdge[i]));
    const minW = Math.min(...widths);
    const maxW = Math.max(...widths);
    // Sub-0.1 mm razor precision on light upstrokes + crisp >1.0 mm springy downstroke flex
    expect(minW).toBeLessThanOrEqual(0.115);
    expect(maxW).toBeGreaterThan(0.9);
    expect(maxW / minW).toBeGreaterThan(8);

    // Emits micro ink-catch dots on sharp direction reversals
    const catchContour = res.contours.find((c) => c.role === 'ink-catch');
    expect(catchContour).toBeDefined();
    expect(catchContour!.rings.length).toBeGreaterThan(0);
  });

  it('5. Split Bamboo / Qalam Reed (s-bamboo-reed) carves a crisp negative interior split-tine channel when width > 1.1 mm', () => {
    const params = getPenParams('s-bamboo-reed');
    // Vertical downstroke perpendicular to 32-deg chisel -> wide ~2.4 mm projection -> triggers split channel!
    const broadDown = makeStraightSpine({ x: 0, y: 40 }, { x: 0, y: 0 });
    const kinBroad = buildKinematics(broadDown, 's-bamboo-reed', 505);
    const resBroad = generateBambooReedStrategy(
      kinBroad,
      params,
      params.defaultInkColor,
      505
    );

    expect(resBroad.contours).toHaveLength(1);
    const rings = resBroad.contours[0].rings;
    assertAllRingsFiniteAndNonDegenerate(rings);

    // Must contain negative interior CW hole ring(s) carved by cleanDifferencePolygons!
    const holes = rings.filter((r) => polygonSignedArea(r) < -1e-5);
    expect(holes.length).toBeGreaterThanOrEqual(1);

    // Compare net area against a narrow hairline movement parallel to the 32-deg blade (< 1.1 mm -> no split)
    const ang = (32 * Math.PI) / 180;
    const thinParallel = makeStraightSpine(
      { x: 0, y: 0 },
      { x: Math.cos(ang) * 35, y: Math.sin(ang) * 35 }
    );
    const kinThin = buildKinematics(thinParallel, 's-bamboo-reed', 505);
    const resThin = generateBambooReedStrategy(
      kinThin,
      params,
      params.defaultInkColor,
      505
    );
    expect(resThin.contours).toHaveLength(1);
    const thinHoles = resThin.contours[0].rings.filter(
      (r) => polygonSignedArea(r) < -1e-5
    );
    expect(thinHoles).toHaveLength(0);
  });

  it('6. Botanical Scientific Stippling synthesizes shadow-weighted deterministic micro-dots with no continuous outline', () => {
    const params = getPenParams('s-stipple-pointillism');
    const spine = makeStraightSpine({ x: 0, y: 0 }, { x: 50, y: 0 });
    const kin = buildKinematics(spine, 's-stipple-pointillism', 606);

    const resA = generateStipplePointillismStrategy(
      kin,
      params,
      params.defaultInkColor,
      606
    );
    const resB = generateStipplePointillismStrategy(
      kin,
      params,
      params.defaultInkColor,
      606
    );

    expect(resA.foldClamps).toHaveLength(0);
    expect(resA.contours.length).toBeGreaterThanOrEqual(1);

    const allDots = resA.contours.flatMap((c) => c.rings);
    const allDotsB = resB.contours.flatMap((c) => c.rings);
    // Strict determinism
    expect(allDots.length).toBe(allDotsB.length);
    // Sane dot budget (~200-700 micro-dots)
    expect(allDots.length).toBeGreaterThanOrEqual(180);
    expect(allDots.length).toBeLessThanOrEqual(700);

    // Every ring is a compact micro-dot (no continuous full-stroke outline)
    const lightDir = normVec({ x: -0.65, y: 0.76 });
    const shadowSign = dotVec({ x: 0, y: 1 }, lightDir) >= 0 ? -1 : 1; // For horizontal stroke normal=(0,1), shadow is -y
    let shadowProjectionSum = 0;
    for (const dot of allDots) {
      const area = polygonSignedArea(dot);
      expect(area).toBeGreaterThan(1e-4);
      expect(area).toBeLessThan(0.25);
      const c = ringCentroid(dot);
      shadowProjectionSum += c.y * shadowSign;
    }
    // Dots must be significantly biased toward bottom-right shadow side
    expect(shadowProjectionSum / allDots.length).toBeGreaterThan(0.15);
  });

  it('7. Copperplate Engraving Burin emits parallel variable-swell vector grooves matching burinLineCount', () => {
    const params5 = getPenParams('s-engraving-burin');
    const kin = buildKinematics(makeSCurveSpine(0.9), 's-engraving-burin', 707);
    const res5 = generateEngravingBurinStrategy(
      kin,
      params5,
      params5.defaultInkColor,
      707
    );

    expect(res5.contours).toHaveLength(5);
    for (const c of res5.contours) {
      expect(c.rings.length).toBeGreaterThanOrEqual(1);
      assertAllRingsFiniteAndNonDegenerate(c.rings);
    }

    const params7 = getPenParams('s-engraving-burin', { burinLineCount: 7 });
    const res7 = generateEngravingBurinStrategy(
      kin,
      params7,
      params7.defaultInkColor,
      707
    );
    expect(res7.contours).toHaveLength(7);
  });

  it('8. Twisted 3D Shaded Ribbon splits top (0.90) and reversed underside (0.42) cleanly at cos(alpha)=0 zero-crossings', () => {
    const params = getPenParams('s-calligraphic-ribbon-3d', { twistRate: 2.5 });
    const kin = buildKinematics(
      makeSCurveSpine(0.85),
      's-calligraphic-ribbon-3d',
      808
    );
    const res = generateRibbon3dStrategy(
      kin,
      params,
      params.defaultInkColor,
      808
    );

    expect(res.foldClamps).toHaveLength(0);
    const tops = res.contours.filter((c) => c.role === 'ribbon3d-top');
    const undersides = res.contours.filter(
      (c) => c.role === 'ribbon3d-underside'
    );
    expect(tops.length).toBeGreaterThanOrEqual(1);
    expect(undersides.length).toBeGreaterThanOrEqual(1);

    for (const t of tops) {
      expect(t.opacity).toBeCloseTo(0.9, 3);
      assertAllRingsFiniteAndNonDegenerate(t.rings);
    }
    for (const u of undersides) {
      expect(u.opacity).toBeCloseTo(0.42, 3);
      expect(u.fill).not.toBe(params.defaultInkColor);
      assertAllRingsFiniteAndNonDegenerate(u.rings);
    }

    // Doubling twistRate creates strictly more alternating 3D corkscrew segments
    const fastParams = getPenParams('s-calligraphic-ribbon-3d', {
      twistRate: 5.5,
    });
    const resFast = generateRibbon3dStrategy(
      kin,
      fastParams,
      fastParams.defaultInkColor,
      808
    );
    expect(resFast.contours.length).toBeGreaterThan(res.contours.length);
  });
});

describe('30-Engine Preset Registry & 5 SOTA Engine Proposals', () => {
  it('registers all 30 PenStrategyId presets with complete metadata and proposalFamily tags', () => {
    expect(PEN_STRATEGY_ORDER).toHaveLength(30);
    const unique = new Set(PEN_STRATEGY_ORDER);
    expect(unique.size).toBe(30);
    expect(Object.keys(PEN_PRESETS)).toHaveLength(30);

    const validFamilies = new Set<ProposalFamilyId>(['A', 'B', 'C', 'D', 'E']);
    for (const id of PEN_STRATEGY_ORDER) {
      const preset = PEN_PRESETS[id];
      expect(preset).toBeDefined();
      expect(preset.strategy).toBe(id);
      expect(preset.label.length).toBeGreaterThan(3);
      expect(preset.shortLabel.length).toBeGreaterThan(2);
      expect(preset.description.length).toBeGreaterThan(15);
      expect(preset.minWidthMm).toBeGreaterThan(0);
      expect(preset.maxWidthMm).toBeGreaterThanOrEqual(preset.minWidthMm);
      expect(validFamilies.has(preset.proposalFamily!)).toBe(true);
      expect(Object.keys(preset.provenance).length).toBeGreaterThan(0);
    }

    // Spot-check critical blendMode contracts (opaque Gessi must be 'normal'!)
    expect(PEN_PRESETS['s-gesso-pastel'].blendMode).toBe('normal');
    expect(PEN_PRESETS['s-gesso-conte'].blendMode).toBe('normal');
    expect(PEN_PRESETS['s-sailor-fude'].blendMode).toBe('multiply');
    expect(PEN_PRESETS['s-pilot-parallel'].secondaryInkColor).toBe('#1533A8');
  });

  it('exports all 5 concrete SOTA Engine Architecture Proposals (A-E) with valid representativePens and recommendations', () => {
    expect(ENGINE_PROPOSALS).toHaveLength(5);
    const ids = ENGINE_PROPOSALS.map((p) => p.id);
    expect(ids).toEqual(['A', 'B', 'C', 'D', 'E']);

    for (const id of ids) {
      const prop = getEngineProposal(id);
      expect(prop.id).toBe(id);
      expect(prop.name.length).toBeGreaterThan(5);
      expect(prop.tagline.length).toBeGreaterThan(5);
      expect(prop.summary.length).toBeGreaterThan(30);
      expect(prop.strengths.length).toBeGreaterThanOrEqual(3);
      expect(prop.tradeoffs.length).toBeGreaterThanOrEqual(2);
      expect(prop.representativePens.length).toBeGreaterThanOrEqual(2);
      expect(prop.whenToChoose.length).toBeGreaterThan(20);

      for (const penId of prop.representativePens) {
        expect(PEN_PRESETS[penId]).toBeDefined();
        expect(PEN_PRESETS[penId].proposalFamily).toBe(id);
      }
    }

    expect(getEngineProposal('B').recommended).toBe(true);
    expect(getEngineProposal('D').recommended).toBe(true);
    expect(getEngineProposal('D').provenance).toBe('yours');
  });
});
