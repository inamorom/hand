import { describe, expect, it } from 'vitest';
import { enforceChainContinuity } from '../src/core/continuity';
import {
  fitHobbySpline,
  polygonSignedArea,
  sampleSpineByArcLength,
} from '../src/core/geometry';
import type {
  CubicBezier,
  KinematicsSample,
  PaperKind,
  PenParams,
  RasterStampLayer,
  Vec2,
} from '../src/core/types';
import { synthesizeKinematics } from '../src/pen/dynamics';
import {
  getPaperField,
  getPaperPhysicalProps,
  samplePaperGradient,
  samplePaperHeight,
} from '../src/pen/paper';
import {
  deepenPigmentKM,
  glazeOverPaperKM,
  mixMultiPigmentsKM,
  mixPigmentsKM,
  PAPER_SHEET_TONES,
  parseInkColorRgb,
  rgbToHex,
} from '../src/pen/pigment';
import { getPenParams } from '../src/pen/presets';
import { generateBicBallpointStrategy } from '../src/pen/strategies/bicBallpoint';
import { generateCharcoalVineStrategy } from '../src/pen/strategies/charcoalVine';
import { generateGessoPastelStrategy } from '../src/pen/strategies/gessoPastel';
import { generateGraphitePencilStrategy } from '../src/pen/strategies/graphitePencil';
import { generateHybridGrainStrategy } from '../src/pen/strategies/hybridGrain';
import { generateMarkerHaloStrategy } from '../src/pen/strategies/markerHalo';
import { generatePentelHyperrealStrategy } from '../src/pen/strategies/pentelHyperreal';
import { generateQuiltedExemplarStrategy } from '../src/pen/strategies/quiltedExemplar';
import { generateSailorFudeStrategy } from '../src/pen/strategies/sailorFude';
import { generateSumiWickStrategy } from '../src/pen/strategies/sumiWick';
import {
  generateWoodyWaxStrategy,
  parseInkColorRgb as reexportedParseRgb,
} from '../src/pen/strategies/woodyWax';
import { generateWoodyWetStrategy } from '../src/pen/strategies/woodyWet';
import { bandMean, wetEdgeProfile } from './helpers/washProbe';

function makeStraightSpine(x0: number, y0: number, x1: number, y1: number): CubicBezier[] {
  return [
    {
      p0: { x: x0, y: y0 },
      p1: { x: x0 + (x1 - x0) / 3, y: y0 + (y1 - y0) / 3 },
      p2: { x: x0 + ((x1 - x0) * 2) / 3, y: y0 + ((y1 - y0) * 2) / 3 },
      p3: { x: x1, y: y1 },
    },
  ];
}

function makeSCurveSpine(): CubicBezier[] {
  return fitHobbySpline([
    { x: 0, y: 2 },
    { x: 14, y: 15 },
    { x: 30, y: -4 },
    { x: 46, y: 10 },
  ]);
}

function makeHairpinSpine(): CubicBezier[] {
  return fitHobbySpline([
    { x: 0, y: 0 },
    { x: 14, y: 18 },
    { x: 20, y: 8 },
    { x: 11, y: 4 },
    { x: 25, y: 2 },
    { x: 38, y: 16 },
  ]);
}

function makeParams(overrides: Partial<PenParams>): PenParams {
  return {
    strategy: 's3-woody-dry',
    label: 'Test Pen',
    shortLabel: 'Test',
    category: 'wax',
    outputKind: 'raster',
    description: 'Unit test pen params',
    defaultInkColor: '#1533A8',
    sampleStepMm: 0.3,
    baseWidthMm: 3.6,
    minWidthMm: 2.0,
    maxWidthMm: 5.0,
    pressureSensitivity: 0.64,
    speedThinning: 0.28,
    edgeRoughnessMm: 0.14,
    roughnessCorrMm: 0.65,
    capStyle: 'round',
    dwellPoolFactor: 0.12,
    haloWidthMul: 1,
    haloAlpha: 0,
    blendMode: 'multiply',
    bristleCount: 36,
    dryBrushThreshold: 0.44,
    inkDepletion: 0.56,
    bristleSpreadFactor: 0.46,
    bristleLagMm: 1.05,
    paperKind: 'cold-press',
    paperScaleMm: 1.4,
    grainContrast: 0.78,
    pressureFill: 0.64,
    wetWaterAmount: 0.72,
    edgeDarkening: 0.68,
    nodeBudget: 1200,
    nibAngleDeg: 32,
    nibThicknessRatio: 0.14,
    flexSpread: 0,
    railroadThreshold: 2,
    skeletalTemplate: 'taper-brush',
    hatchSpacingMm: 1.2,
    hatchLengthMm: 2.2,
    passCount: 1,
    passJitterMm: 0,
    provenance: {},
    ...overrides,
  };
}

function uniformKin(
  spine: CubicBezier[],
  stepMm: number,
  opts?: Partial<Pick<KinematicsSample, 'pressure' | 'speed' | 'tilt' | 'dwellStart' | 'dwellEnd'>>,
): KinematicsSample[] {
  return sampleSpineByArcLength(spine, stepMm).map((s) => ({
    ...s,
    speed: opts?.speed ?? 1.0,
    pressure: opts?.pressure ?? 0.55,
    tilt: opts?.tilt ?? 1.05,
    azimuth: 0,
    dwellStart: opts?.dwellStart ?? 0,
    dwellEnd: opts?.dwellEnd ?? 0,
  }));
}

function layerStats(layer: RasterStampLayer): {
  alphaSum: number;
  filledPixels: number;
  meanPaintedAlpha: number;
  meanRgb: [number, number, number];
} {
  let alphaSum = 0;
  let filledPixels = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let painted = 0;
  const rgba = layer.rgba;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    alphaSum += a;
    if (a > 24) {
      filledPixels++;
      rSum += rgba[i];
      gSum += rgba[i + 1];
      bSum += rgba[i + 2];
      painted++;
    }
  }
  return {
    alphaSum,
    filledPixels,
    meanPaintedAlpha: painted > 0 ? alphaSum / (painted * 255) : 0,
    meanRgb:
      painted > 0 ? [rSum / painted, gSum / painted, bSum / painted] : [0, 0, 0],
  };
}

describe('Kubelka-Munk spectral pigment optics (src/pen/pigment.ts)', () => {
  it('parses colors, formats hex, and exposes all 4 sheet tone specs', () => {
    expect(parseInkColorRgb('#1533A8')).toEqual([21, 51, 168]);
    expect(parseInkColorRgb('#0f8')).toEqual([0, 255, 136]);
    expect(parseInkColorRgb('rgba(235, 190, 40, 0.7)')).toEqual([235, 190, 40]);
    expect(reexportedParseRgb('#1533A8')).toEqual([21, 51, 168]);
    expect(rgbToHex(21, 51, 168)).toBe('#1533A8');

    expect(PAPER_SHEET_TONES.cotton.hex).toBe('#FAF7F0');
    expect(PAPER_SHEET_TONES.cotton.isDark).toBe(false);
    expect(PAPER_SHEET_TONES.bristol.hex).toBe('#F7F9FC');
    expect(PAPER_SHEET_TONES.bristol.isDark).toBe(false);
    expect(PAPER_SHEET_TONES.kraft.hex).toBe('#DFCFAF');
    expect(PAPER_SHEET_TONES.kraft.isDark).toBe(false);
    expect(PAPER_SHEET_TONES.slate.hex).toBe('#1F242E');
    expect(PAPER_SHEET_TONES.slate.isDark).toBe(true);
  });

  it('mixes ultramarine blue + warm ochre/yellow into genuine teal/green instead of muddy gray', () => {
    const blue: [number, number, number] = [21, 51, 168];
    const yellow: [number, number, number] = [235, 190, 40];

    expect(mixPigmentsKM(blue, yellow, 0)).toEqual(blue);
    expect(mixPigmentsKM(blue, yellow, 1)).toEqual(yellow);

    const [r, g, b] = mixPigmentsKM(blue, yellow, 0.5);
    // Naive sRGB midpoint is [128, 121, 104] (red-brownish gray: r > g > b).
    // True Kubelka-Munk K/S reflectance mixing bends cleanly into green/teal: g > r and g > b!
    expect(g).toBeGreaterThan(r + 10);
    expect(g).toBeGreaterThan(b + 5);

    const multi = mixMultiPigmentsKM([
      { rgb: blue, weight: 0.5 },
      { rgb: yellow, weight: 0.5 },
    ]);
    expect(multi).toEqual([r, g, b]);
  });

  it('glazes pigments optically over paper and deepens masstone via K/S compression', () => {
    const cotton = PAPER_SHEET_TONES.cotton.rgb;
    const slate = PAPER_SHEET_TONES.slate.rgb;
    const blue: [number, number, number] = [21, 51, 168];
    const ivory: [number, number, number] = [244, 240, 230];

    expect(glazeOverPaperKM(cotton, blue, 0)).toEqual(cotton);

    const lightGlaze = glazeOverPaperKM(cotton, blue, 0.35);
    const heavyGlaze = glazeOverPaperKM(cotton, blue, 1.4);
    // Luminous blue channel stays strong at light glaze while red/green absorb faster
    expect(lightGlaze[2]).toBeGreaterThan(lightGlaze[0] + 90);
    expect(lightGlaze[2]).toBeGreaterThan(heavyGlaze[2]);
    expect(heavyGlaze[2]).toBeGreaterThan(heavyGlaze[0] + 60);

    // Opaque ivory chalk glaze over dark slate lifts brightness strongly
    const chalkOnSlate = glazeOverPaperKM(slate, ivory, 1.5);
    expect(chalkOnSlate[0]).toBeGreaterThan(175);
    expect(chalkOnSlate[1]).toBeGreaterThan(170);

    // K-M deepening darkens cleanly while preserving blue dominance
    const deepBlue = deepenPigmentKM(blue, 1.2);
    expect(deepBlue[2]).toBeLessThan(blue[2]);
    expect(deepBlue[2]).toBeGreaterThan(deepBlue[0] * 2.5);
  });
});

describe('5 parametric paper substrates (src/pen/paper.ts)', () => {
  const ALL_KINDS: PaperKind[] = ['cold-press', 'laid', 'sketch', 'smooth', 'raw-rice'];

  it('generates cached, seamless, normalized [0, 1] height-fields with distinct textures for all 5 kinds', () => {
    const fields = ALL_KINDS.map((kind) => getPaperField(kind, 256));

    for (let k = 0; k < ALL_KINDS.length; k++) {
      const kind = ALL_KINDS[k];
      const field = fields[k];
      expect(getPaperField(kind, 256)).toBe(field);
      expect(field.data.length).toBe(256 * 256);

      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      for (let i = 0; i < field.data.length; i++) {
        const v = field.data[i];
        expect(Number.isFinite(v)).toBe(true);
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
      }
      const mean = sum / field.data.length;
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(1);
      expect(mean).toBeGreaterThan(0.32);
      expect(mean).toBeLessThan(0.68);

      // Seamless periodic tile wrap check: the bare tile (grain variety 0) wraps without a seam.
      // With the default variety the sheet no longer repeats (lista 166): see pen-texture.test.ts.
      const scaleMm = 18;
      const tile = getPaperField(kind, 256, 0);
      const hA = samplePaperHeight(tile, 4.37, -2.81, scaleMm);
      const hB = samplePaperHeight(tile, 4.37 + scaleMm, -2.81 + 2 * scaleMm, scaleMm);
      expect(Math.abs(hA - hB)).toBeLessThan(1e-5);

      const gA = samplePaperGradient(field, 4.37, -2.81, scaleMm);
      expect(Number.isFinite(gA.gx)).toBe(true);
      expect(Number.isFinite(gA.gy)).toBe(true);

      const props = getPaperPhysicalProps(kind);
      expect(props.label.length).toBeGreaterThan(3);
      expect(props.defaultScaleMm).toBeGreaterThan(0.5);
      expect(props.roughness).toBeGreaterThan(0);
      expect(props.roughness).toBeLessThanOrEqual(1);
      expect(props.absorbency).toBeGreaterThan(0);
      expect(props.absorbency).toBeLessThanOrEqual(1);
    }

    // Physical ordering sanity
    expect(getPaperPhysicalProps('cold-press').roughness).toBeGreaterThan(
      getPaperPhysicalProps('smooth').roughness,
    );
    expect(getPaperPhysicalProps('raw-rice').absorbency).toBeGreaterThan(
      getPaperPhysicalProps('smooth').absorbency,
    );
    expect(getPaperPhysicalProps('laid').anisotropy).toBeGreaterThan(
      getPaperPhysicalProps('cold-press').anisotropy,
    );

    // Every pair of substrates must be measurably distinct
    for (let a = 0; a < fields.length; a++) {
      for (let b = a + 1; b < fields.length; b++) {
        let diffSum = 0;
        const da = fields[a].data;
        const db = fields[b].data;
        for (let i = 0; i < da.length; i += 4) {
          diffSum += Math.abs(da[i] - db[i]);
        }
        const mad = diffSum / (da.length / 4);
        expect(mad).toBeGreaterThan(0.08);
      }
    }
  });
});

describe('woodyWax & woodyWet upgrades (Rudolf smearing, tilt, continuous water)', () => {
  it('applies measurable Rudolf directional wax smearing into leeward valleys & smooth waxTiltRatio scaling', () => {
    const spine = makeStraightSpine(0, 0, 26, 0);
    const kin = uniformKin(spine, 0.32, { pressure: 0.48, speed: 1.0 });

    const pNoSmear = makeParams({
      strategy: 's3-woody-dry',
      waxSmearAmount: 0.0,
      waxTiltRatio: 0.0,
      grainContrast: 0.85,
      pressureFill: 0.56,
    });
    const pSmeared = { ...pNoSmear, waxSmearAmount: 0.72 };

    const resNo = generateWoodyWaxStrategy(kin, pNoSmear, '#1533A8', 'rudolf-seed', 14);
    const resSm = generateWoodyWaxStrategy(kin, pSmeared, '#1533A8', 'rudolf-seed', 14);

    expect(resNo.rasterLayers[0].blendMode).toBe('multiply');
    expect(resSm.rasterLayers[0].blendMode).toBe('multiply');

    const stNo = layerStats(resNo.rasterLayers[0]);
    const stSm = layerStats(resSm.rasterLayers[0]);
    // Directional leeward valley smearing increases total deposited wax area & alpha
    expect(stSm.alphaSum).toBeGreaterThan(stNo.alphaSum * 1.05);
    expect(stSm.filledPixels).toBeGreaterThan(stNo.filledPixels * 1.04);

    // Continuous waxTiltRatio 0.0 (~3.4mm) -> 0.5 -> 1.0 (~9.6mm) widens footprint smoothly
    const resMidTilt = generateWoodyWaxStrategy(
      kin,
      { ...pSmeared, waxTiltRatio: 0.5 },
      '#1533A8',
      'rudolf-seed',
      14,
    );
    const resFlatTilt = generateWoodyWaxStrategy(
      kin,
      { ...pSmeared, waxTiltRatio: 1.0 },
      '#1533A8',
      'rudolf-seed',
      14,
    );
    const h0 = resSm.rasterLayers[0].boundsMm.height;
    const hMid = resMidTilt.rasterLayers[0].boundsMm.height;
    const h1 = resFlatTilt.rasterLayers[0].boundsMm.height;
    expect(hMid).toBeGreaterThan(h0 * 1.35);
    expect(h1).toBeGreaterThan(hMid * 1.25);
  });

  it('waxCrispness turns the gray wax veil into flecks with sharp edges without changing how much wax there is', () => {
    const spine = makeStraightSpine(0, 0, 26, 0);
    const kin = uniformKin(spine, 0.32, { pressure: 0.5, speed: 1.0 });
    const pSoft = makeParams({
      strategy: 's3-woody-dry-side',
      waxTiltRatio: 1.0,
      waxSmearAmount: 0.5,
      waxSoftness: 0.7,
      waxCrispness: 0,
      waxToothDetail: 0,
      grainContrast: 0.85,
      pressureFill: 0.56,
    });
    const measure = (params: PenParams) => {
      const layer = generateWoodyWaxStrategy(kin, params, '#111214', 'crisp-seed', 14).rasterLayers[0];
      let covered = 0;
      let veil = 0;
      let alphaSum = 0;
      for (let i = 3; i < layer.rgba.length; i += 4) {
        const a = layer.rgba[i] / 255;
        if (a <= 0.02) continue;
        covered++;
        alphaSum += a;
        if (a > 0.2 && a < 0.8) veil++;
      }
      return { veilShare: veil / Math.max(1, covered), alphaSum };
    };

    const soft = measure(pSoft);
    const crisp = measure({ ...pSoft, waxCrispness: 1.0, waxToothDetail: 0.7 });

    // Soft film: a good share of the mark is half-covered gray. Crisp wax: almost none of it.
    expect(soft.veilShare).toBeGreaterThan(0.25);
    expect(crisp.veilShare).toBeLessThan(soft.veilShare * 0.5);
    // Same crayon, same pressure: the amount of wax on the paper stays in the same range.
    expect(crisp.alphaSum).toBeGreaterThan(soft.alphaSum * 0.7);
    expect(crisp.alphaSum).toBeLessThan(soft.alphaSum * 1.3);
  });

  it('bridges woodyWet from the dry crayon (water 0, identical to the dry Woody) to a full wash (water 1)', () => {
    const spine = makeStraightSpine(0, 0, 26, 0);
    const kin = uniformKin(spine, 0.34, { pressure: 0.54, speed: 1.0 });

    // Wobble off so the wet boundary sits exactly at crayon half-width x (1 + wetSpread x water).
    const pBase = makeParams({
      strategy: 's3-woody-wet',
      baseWidthMm: 4.8,
      minWidthMm: 4.4,
      maxWidthMm: 5.2,
      pressureSensitivity: 0.15,
      edgeDarkening: 0.78,
      grainContrast: 0.72,
      pressureFill: 0.62,
      wetEdgeWobble: 0,
    });

    const dryRes = generateWoodyWetStrategy(kin, { ...pBase, wetWaterAmount: 0.0 }, '#1533A8', 'wet-bridge', 14);
    const dampRes = generateWoodyWetStrategy(kin, { ...pBase, wetWaterAmount: 0.45 }, '#1533A8', 'wet-bridge', 14);
    const fullRes = generateWoodyWetStrategy(kin, { ...pBase, wetWaterAmount: 1.0 }, '#1533A8', 'wet-bridge', 14);
    const dry = dryRes.rasterLayers[0];
    const damp = dampRes.rasterLayers[0];
    const full = fullRes.rasterLayers[0];

    expect(dry.blendMode).toBe('multiply');
    expect(full.blendMode).toBe('multiply');

    // No water: this pen IS the dry Woody, pixel for pixel.
    const wax = generateWoodyWaxStrategy(kin, { ...pBase, wetWaterAmount: 0.0 }, '#1533A8', 'wet-bridge', 14)
      .rasterLayers[0];
    expect(dry.widthPx).toBe(wax.widthPx);
    expect(dry.heightPx).toBe(wax.heightPx);
    expect(Array.from(dry.rgba)).toEqual(Array.from(wax.rgba));

    // More water, wider wash.
    const mid = Math.floor(kin.length / 2);
    const rDry = Math.abs(dryRes.leftEdge[mid].y);
    const rDamp = Math.abs(dampRes.leftEdge[mid].y);
    const rFull = Math.abs(fullRes.leftEdge[mid].y);
    expect(rDamp).toBeGreaterThan(rDry * 1.1);
    expect(rFull).toBeGreaterThan(rDamp * 1.1);
    expect(full.boundsMm.height).toBeGreaterThan(dry.boundsMm.height * 1.12);

    const stDry = layerStats(dry);
    const stDamp = layerStats(damp);
    const stFull = layerStats(full);
    expect(stDry.filledPixels).toBeGreaterThan(400);
    expect(stDamp.filledPixels).toBeGreaterThan(stDry.filledPixels);
    expect(stFull.filledPixels).toBeGreaterThan(stDamp.filledPixels * 1.05);

    // The crayon mark stays the darkest part under the wash (the water does not hollow it out).
    const coreDry = bandMean(dry, 7, 19, 0, 0.8);
    const coreFull = bandMean(full, 7, 19, 0, 0.8);
    const washFull = bandMean(full, 7, 19, rFull - 0.75, rFull - 0.4);
    expect(coreFull.density).toBeGreaterThan(coreDry.density * 0.7);
    expect(coreFull.density).toBeGreaterThan(washFull.density * 1.3);

    // The pigment in the wash comes out of the crayon: a crayon that does not dissolve
    // (waxSolubility 0) leaves clear water around it, whatever the amount of water.
    const insoluble = generateWoodyWetStrategy(
      kin,
      { ...pBase, wetWaterAmount: 1.0, waxSolubility: 0 },
      '#1533A8',
      'wet-bridge',
      14,
    ).rasterLayers[0];
    expect(bandMean(insoluble, 7, 19, rFull - 0.75, rFull - 0.4).alpha).toBeLessThan(0.01);
    expect(bandMean(insoluble, 7, 19, 0, 0.8).density).toBeGreaterThan(coreDry.density * 0.95);

    // Where the dry crayon left bare paper, the full wash leaves a translucent film ...
    const bareDry = bandMean(dry, 7, 19, rFull - 0.75, rFull - 0.4);
    expect(bareDry.alpha).toBeLessThan(0.01);
    expect(washFull.alpha).toBeGreaterThan(0.15);
    expect(washFull.alpha).toBeLessThan(0.45);

    // ... with a thin darker drying line at its boundary and nothing beyond it (no glow).
    const edgeFull = bandMean(full, 7, 19, rFull - 0.22, rFull - 0.02);
    const outsideFull = bandMean(full, 7, 19, rFull + 0.3, rFull + 3);
    expect(edgeFull.count).toBeGreaterThan(400);
    expect(outsideFull.count).toBeGreaterThan(400);
    expect(edgeFull.density).toBeGreaterThan(washFull.density * 1.25);
    expect(outsideFull.alpha).toBeLessThan(0.002);
  });
});

describe('pentelHyperreal 36-hair particle bristle engine (s-pentel-hyperreal)', () => {
  it('coalesces into wet core at high pressure and splits into fine dry-brush streaks on fast flicks', () => {
    const p = makeParams({
      strategy: 's-pentel-hyperreal',
      category: 'brush',
      defaultInkColor: '#111215',
      baseWidthMm: 2.4,
      minWidthMm: 0.24,
      maxWidthMm: 5.0,
      pressureSensitivity: 0.9,
      speedThinning: 0.5,
      capStyle: 'taper-flick',
      bristleCount: 36,
      bristleLagMm: 1.15,
      dryBrushThreshold: 0.46,
      inkDepletion: 0.62,
      bristleSpreadFactor: 0.48,
      paperKind: 'cold-press',
      grainContrast: 0.78,
    });

    const spine = makeStraightSpine(0, 0, 28, 0);
    const wetKin = uniformKin(spine, 0.28, { pressure: 0.9, speed: 0.45 });
    const dryKin = uniformKin(spine, 0.28, { pressure: 0.32, speed: 1.75 });

    const resWet = generatePentelHyperrealStrategy(wetKin, p, '#111215', 'pentel-test', 16);
    const resDry = generatePentelHyperrealStrategy(
      dryKin,
      { ...p, dryBrushThreshold: 0.58 },
      '#111215',
      'pentel-test',
      16,
    );

    expect(resWet.rasterLayers.length).toBe(1);
    expect(resWet.rasterLayers[0].kind).toBe('pentel-hyperreal');
    expect(resWet.rasterLayers[0].blendMode).toBe('multiply');

    const stWet = layerStats(resWet.rasterLayers[0]);
    const stDry = layerStats(resDry.rasterLayers[0]);
    expect(stWet.filledPixels).toBeGreaterThan(1000);
    expect(stDry.filledPixels).toBeGreaterThan(200);
    expect(stWet.meanPaintedAlpha).toBeGreaterThan(stDry.meanPaintedAlpha * 1.12);

    // Curved stroke with bristleLagMm > 0 produces measurably different outer fan than zero lag
    const curveKin = synthesizeKinematics(sampleSpineByArcLength(makeHairpinSpine(), 0.28), p, 'pentel-bend');
    const lagged = generatePentelHyperrealStrategy(curveKin, p, '#111215', 'pentel-bend', 14).rasterLayers[0];
    const zeroLag = generatePentelHyperrealStrategy(
      curveKin,
      { ...p, bristleLagMm: 0 },
      '#111215',
      'pentel-bend',
      14,
    ).rasterLayers[0];
    expect(layerStats(lagged).filledPixels).not.toBe(layerStats(zeroLag).filledPixels);
  });
});

describe('bicBallpoint strategy (s-bic-ballpoint)', () => {
  const baseBic = makeParams({
    strategy: 's-bic-ballpoint',
    category: 'ballpoint',
    defaultInkColor: '#1A2E6C',
    sampleStepMm: 0.24,
    baseWidthMm: 0.38,
    minWidthMm: 0.3,
    maxWidthMm: 0.45,
    pressureSensitivity: 0.3,
    speedThinning: 0.14,
    paperKind: 'sketch',
    grainContrast: 0.45,
    globIntensity: 0.72,
    skipProbability: 0.32,
  });

  it('exhibits pressure-sensitive oily paste translucency, turn ink-globs, and fast starvation skips', () => {
    const straight = makeStraightSpine(0, 0, 24, 0);
    const lightRes = generateBicBallpointStrategy(
      uniformKin(straight, 0.24, { pressure: 0.18, speed: 0.85 }),
      { ...baseBic, skipProbability: 0, globIntensity: 0 },
      '#1A2E6C',
      'bic-press',
      20,
    );
    const heavyRes = generateBicBallpointStrategy(
      uniformKin(straight, 0.24, { pressure: 0.94, speed: 0.85 }),
      { ...baseBic, skipProbability: 0, globIntensity: 0 },
      '#1A2E6C',
      'bic-press',
      20,
    );

    expect(lightRes.rasterLayers[0].kind).toBe('bic-ballpoint');
    expect(lightRes.rasterLayers[0].blendMode).toBe('multiply');

    const stLight = layerStats(lightRes.rasterLayers[0]);
    const stHeavy = layerStats(heavyRes.rasterLayers[0]);
    expect(stLight.meanPaintedAlpha).toBeGreaterThan(0.16);
    expect(stLight.meanPaintedAlpha).toBeLessThan(0.55);
    expect(stHeavy.meanPaintedAlpha).toBeGreaterThan(stLight.meanPaintedAlpha * 1.7);

    // Turn ink-globs on tight hairpin turns deposit extra dark ink mass vs globIntensity = 0
    const hairpin = makeHairpinSpine();
    const kinHair = synthesizeKinematics(sampleSpineByArcLength(hairpin, 0.24), baseBic, 'bic-glob');
    const withGlobs = generateBicBallpointStrategy(
      kinHair,
      { ...baseBic, globIntensity: 0.85, skipProbability: 0 },
      '#1A2E6C',
      'bic-glob',
      20,
    ).rasterLayers[0];
    const noGlobs = generateBicBallpointStrategy(
      kinHair,
      { ...baseBic, globIntensity: 0, skipProbability: 0 },
      '#1A2E6C',
      'bic-glob',
      20,
    ).rasterLayers[0];
    const stWithGlobs = layerStats(withGlobs);
    const stNoGlobs = layerStats(noGlobs);
    expect(stWithGlobs.alphaSum).toBeGreaterThan(stNoGlobs.alphaSum + 10_000);
    expect(stWithGlobs.filledPixels).toBeGreaterThan(stNoGlobs.filledPixels + 50);

    // Fast starvation skips reduce total continuous fill compared to skipProbability = 0
    const fastKin = uniformKin(makeStraightSpine(0, 0, 36, 0), 0.24, {
      pressure: 0.32,
      speed: 1.75,
    });
    const noSkip = generateBicBallpointStrategy(
      fastKin,
      { ...baseBic, skipProbability: 0, globIntensity: 0 },
      '#1A2E6C',
      'bic-skip',
      20,
    ).rasterLayers[0];
    const withSkip = generateBicBallpointStrategy(
      fastKin,
      { ...baseBic, skipProbability: 0.55, globIntensity: 0 },
      '#1A2E6C',
      'bic-skip',
      20,
    ).rasterLayers[0];
    expect(layerStats(withSkip).alphaSum).toBeLessThan(layerStats(noSkip).alphaSum * 0.92);
  });
});

describe('gessoPastel & gessoConte (Gio’s Gessi, opaque normal blend)', () => {
  it('renders opaque luminous chalk with normal blendMode, dust crumbs, and smudge smear', () => {
    const pPastel = makeParams({
      strategy: 's-gesso-pastel',
      category: 'chalk',
      defaultInkColor: '#F4F0E6',
      baseWidthMm: 6.5,
      minWidthMm: 4.0,
      maxWidthMm: 8.5,
      paperKind: 'cold-press',
      grainContrast: 0.82,
      pressureFill: 0.62,
      chalkOpacity: 0.94,
      dustScatterMm: 2.6,
      smudgeAmount: 0.45,
      blendMode: 'normal',
    });

    const kin = uniformKin(makeSCurveSpine(), 0.35, { pressure: 0.62, speed: 0.9 });
    const full = generateGessoPastelStrategy(kin, pPastel, '#F4F0E6', 'gesso-ivory', 14);
    const noDust = generateGessoPastelStrategy(
      kin,
      { ...pPastel, dustScatterMm: 0 },
      '#F4F0E6',
      'gesso-ivory',
      14,
    );
    const noSmudge = generateGessoPastelStrategy(
      kin,
      { ...pPastel, smudgeAmount: 0, dustScatterMm: 0 },
      '#F4F0E6',
      'gesso-ivory',
      14,
    );

    const layer = full.rasterLayers[0];
    expect(layer.kind).toBe('gesso-pastel');
    // CRITICAL: opaque chalk MUST use normal blend so light chalk paints cleanly over dark Slate
    expect(layer.blendMode).toBe('normal');

    const stFull = layerStats(layer);
    const stNoDust = layerStats(noDust.rasterLayers[0]);
    const stNoSmudge = layerStats(noSmudge.rasterLayers[0]);

    // Luminous chalk ivory preserves high RGB brightness for compositing onto #1F242E dark slate
    expect(stFull.meanRgb[0]).toBeGreaterThan(225);
    expect(stFull.meanRgb[1]).toBeGreaterThan(220);
    expect(stFull.meanRgb[2]).toBeGreaterThan(210);
    // Loose chalk dust scatter expands painted pixel footprint outside the stick body
    expect(stFull.filledPixels).toBeGreaterThan(stNoDust.filledPixels * 1.05);
    // Directional smudge smear fills leeward valleys measurably vs smudge=0
    expect(stNoDust.alphaSum).toBeGreaterThan(stNoSmudge.alphaSum * 1.05);
  });

  it('flips Rectangular Conté Gessetto cleanly between ~1.1mm edge and ~8.2mm wide plane', () => {
    const pConte = makeParams({
      strategy: 's-gesso-conte',
      category: 'chalk',
      defaultInkColor: '#D96B48',
      baseWidthMm: 5.5,
      minWidthMm: 1.1,
      maxWidthMm: 8.2,
      nibAngleDeg: 0, // Horizontal stick edge: horizontal stroke = thin ~1.1mm, vertical stroke = broad ~8.2mm
      nibThicknessRatio: 0.14,
      paperKind: 'laid',
      grainContrast: 0.84,
      pressureFill: 0.68,
      chalkOpacity: 0.95,
      dustScatterMm: 0,
      smudgeAmount: 0.2,
      blendMode: 'normal',
    });

    const horizKin = uniformKin(makeStraightSpine(0, 0, 24, 0), 0.32, { pressure: 0.65 });
    const vertKin = uniformKin(makeStraightSpine(0, 0, 0, 24), 0.32, { pressure: 0.65 });

    const resThin = generateGessoPastelStrategy(horizKin, pConte, '#D96B48', 'conte-flip', 14);
    const resBroad = generateGessoPastelStrategy(vertKin, pConte, '#D96B48', 'conte-flip', 14);

    expect(resThin.rasterLayers[0].kind).toBe('gesso-conte');
    expect(resThin.rasterLayers[0].blendMode).toBe('normal');

    const stThin = layerStats(resThin.rasterLayers[0]);
    const stBroad = layerStats(resBroad.rasterLayers[0]);
    // Broad face sweep covers dramatically more area (>3.5x) than narrow facet line
    expect(stBroad.filledPixels).toBeGreaterThan(stThin.filledPixels * 3.5);
  });
});

describe('graphitePencil & charcoalVine (dry media)', () => {
  it('renders asymmetric conical 4B/6B graphite catching laid & sketch paper ridges', () => {
    const pGraph = makeParams({
      strategy: 's-graphite-pencil',
      category: 'dry',
      defaultInkColor: '#2B2D33',
      baseWidthMm: 2.4,
      minWidthMm: 1.8,
      maxWidthMm: 3.0,
      pressureSensitivity: 0.2,
      paperKind: 'laid',
      grainContrast: 0.82,
      pressureFill: 0.56,
      smudgeAmount: 0.24,
    });

    const kin = uniformKin(makeStraightSpine(0, 0, 26, 0), 0.3, { pressure: 0.58, tilt: 0.5 });
    const laidRes = generateGraphitePencilStrategy(kin, pGraph, '#2B2D33', 'graph-seed', 16);
    const sketchRes = generateGraphitePencilStrategy(
      kin,
      { ...pGraph, paperKind: 'sketch' },
      '#2B2D33',
      'graph-seed',
      16,
    );

    const layer = laidRes.rasterLayers[0];
    expect(layer.kind).toBe('graphite-pencil');
    expect(layer.blendMode).toBe('multiply');
    expect(layerStats(layer).filledPixels).toBeGreaterThan(600);
    expect(layerStats(sketchRes.rasterLayers[0]).filledPixels).toBeGreaterThan(600);

    // Verify asymmetric conical tip: bottom (-normal -> y < 0) core edge is denser than far +normal (+y) bevel
    const topMm = layer.boundsMm.y + layer.boundsMm.height;
    const invPx = 1 / layer.pxPerMm;
    let coreSum = 0;
    let coreN = 0;
    let bevelSum = 0;
    let bevelN = 0;
    for (let py = 0; py < layer.heightPx; py++) {
      const yMm = topMm - (py + 0.5) * invPx;
      for (let px = 0; px < layer.widthPx; px++) {
        const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
        if (xMm < 6 || xMm > 20) continue;
        const a = layer.rgba[(py * layer.widthPx + px) * 4 + 3] / 255;
        if (yMm < -0.15 && yMm > -1.05) {
          coreSum += a;
          coreN++;
        } else if (yMm > 0.55 && yMm < 1.35) {
          bevelSum += a;
          bevelN++;
        }
      }
    }
    expect(coreSum / Math.max(1, coreN)).toBeGreaterThan((bevelSum / Math.max(1, bevelN)) * 1.4);
  });

  it('renders deep velvety compressed vine charcoal with normal blend and powdery halo scatter', () => {
    const pChar = makeParams({
      strategy: 's-charcoal-vine',
      category: 'dry',
      defaultInkColor: '#141316',
      baseWidthMm: 5.0,
      minWidthMm: 2.2,
      maxWidthMm: 7.2,
      paperKind: 'cold-press',
      grainContrast: 0.9,
      pressureFill: 0.6,
      dustScatterMm: 2.8,
      smudgeAmount: 0.46,
      blendMode: 'normal',
    });

    const kin = uniformKin(makeSCurveSpine(), 0.34, { pressure: 0.64, speed: 0.85 });
    const withHalo = generateCharcoalVineStrategy(kin, pChar, '#141316', 'char-seed', 14);
    const noHalo = generateCharcoalVineStrategy(
      kin,
      { ...pChar, dustScatterMm: 0 },
      '#141316',
      'char-seed',
      14,
    );

    const layer = withHalo.rasterLayers[0];
    expect(layer.kind).toBe('charcoal-vine');
    expect(layer.blendMode).toBe('normal');

    const stWith = layerStats(layer);
    const stNo = layerStats(noHalo.rasterLayers[0]);
    // Deep matte carbon black stays genuinely dark (< 45 RGB)
    expect(stWith.meanRgb[0]).toBeLessThan(45);
    expect(stWith.meanRgb[1]).toBeLessThan(45);
    expect(stWith.meanRgb[2]).toBeLessThan(45);
    // Heavy powdery charcoal dust scatter expands painted halo measurably
    expect(stWith.filledPixels).toBeGreaterThan(stNo.filledPixels * 1.08);
  });
});

describe('wet-media & physical realism visual-defect regressions', () => {
  it('woodyWet wash is full (not hollow) with a crisp, hand-made, asymmetric boundary in Ultramarine and in Monochrome Black', () => {
    const spine = makeStraightSpine(0, 0, 34, 0);
    const kin = uniformKin(spine, 0.34, { pressure: 0.56, speed: 0.95 });
    // Preset defaults for the wash (wobble, spread, granulation, streaks): what Gio sees first.
    const pWet = getPenParams('s3-woody-wet', {
      baseWidthMm: 5.2,
      minWidthMm: 4.8,
      maxWidthMm: 5.6,
      pressureSensitivity: 0.15,
      wetWaterAmount: 0.8,
      edgeDarkening: 0.78,
    });

    const evalInk = (inkColor: string) => {
      const layer = generateWoodyWetStrategy(kin, pWet, inkColor, 'woody-asym-test', 14)
        .rasterLayers[0];
      // Interior along the stroke, in 16 buckets of 1.5 mm.
      const bucketAlphas: number[] = [];
      for (let b = 0; b < 16; b++) {
        bucketAlphas.push(bandMean(layer, 5 + b * 1.5, 6.5 + b * 1.5, 0, 0.9).alpha);
      }
      const meanA = bucketAlphas.reduce((s, v) => s + v, 0) / bucketAlphas.length;
      const stdA = Math.sqrt(
        bucketAlphas.reduce((s, v) => s + (v - meanA) * (v - meanA), 0) / bucketAlphas.length,
      );
      return {
        core: bandMean(layer, 5, 29, 0, 0.9),
        minBucketAlpha: Math.min(...bucketAlphas),
        bucketAlphaStd: stdA,
        edge: wetEdgeProfile(layer, 5, 29),
      };
    };

    const blue = evalInk('#1533A8');
    const mono = evalInk('#111214');

    for (const ink of [blue, mono]) {
      // Not a hollow pipe: the interior is covered everywhere along the stroke, without being
      // an opaque flat fill, and it is not mechanically even.
      expect(ink.core.alpha).toBeGreaterThan(0.32);
      expect(ink.core.alpha).toBeLessThan(0.95);
      expect(ink.minBucketAlpha).toBeGreaterThan(0.3);
      expect(ink.bucketAlphaStd).toBeGreaterThan(0.004);

      // The wash reaches past the crayon mark (half-width about 2.4 mm here) ...
      expect(ink.edge.upperMean).toBeGreaterThan(2.7);
      expect(ink.edge.lowerMean).toBeGreaterThan(2.7);
      // ... its boundary wanders like a brush led by hand, differently on the two banks
      // (never a uniform mechanical outline) ...
      expect(ink.edge.upperStd).toBeGreaterThan(0.12);
      expect(ink.edge.lowerStd).toBeGreaterThan(0.12);
      expect(ink.edge.bankAsymmetry).toBeGreaterThan(0.1);
      // ... and it is crisp: from visible to nothing in well under half a millimetre.
      // This is the check against the old blurred airbrush glow.
      expect(ink.edge.falloffP90).toBeLessThan(0.3);
    }
    expect(blue.core.density).toBeGreaterThan(0.24);
    expect(mono.core.density).toBeGreaterThan(0.28);

    // Water rising along one stroke (wetness = u): the start is the bare crayon, the end a wash.
    const rampedKin: KinematicsSample[] = kin.map((k) => ({
      ...k,
      wetness: k.u,
    }));
    const rampedLayer = generateWoodyWetStrategy(
      rampedKin,
      pWet,
      '#1533A8',
      'woody-wetness-ramp',
      14,
    ).rasterLayers[0];
    expect(layerStats(rampedLayer).filledPixels).toBeGreaterThan(800);
    const rampStart = wetEdgeProfile(rampedLayer, 3, 7);
    const rampEnd = wetEdgeProfile(rampedLayer, 27, 31);
    expect(rampEnd.upperMean + rampEnd.lowerMean).toBeGreaterThan(
      (rampStart.upperMean + rampStart.lowerMean) * 1.2,
    );
  });

  it('sumiWick renders sharp fibrous angular/spatial anisotropy rather than smooth isotropic Gaussian blur', () => {
    const horizKin = uniformKin(makeStraightSpine(0, 0, 30, 0), 0.34, {
      pressure: 0.72,
      speed: 0.8,
      dwellStart: 0.25,
      dwellEnd: 0.25,
    });
    const vertKin = uniformKin(makeStraightSpine(0, 0, 0, 30), 0.34, {
      pressure: 0.72,
      speed: 0.8,
      dwellStart: 0.25,
      dwellEnd: 0.25,
    });
    const coreHalfW = 1.1;
    const pLaid = getPenParams('s-sumi-wick', {
      baseWidthMm: 2.2,
      minWidthMm: 2.2,
      maxWidthMm: 2.2,
      pressureSensitivity: 0,
      speedThinning: 0,
      capStyle: 'round',
      paperKind: 'laid',
      wickDistanceMm: 2.4,
      wetWaterAmount: 0.82,
      fiberAnisotropy: 0.72,
    });

    // Vertical stroke crossing horizontal laid vergelle lines + horizontal stroke on tangled raw-rice paper
    const laidVertLayer = generateSumiWickStrategy(vertKin, pLaid, '#121418', 'sumi-aniso', 16)
      .rasterLayers[0];
    const riceHorizLayer = generateSumiWickStrategy(
      horizKin,
      { ...pLaid, paperKind: 'raw-rice' },
      '#121418',
      'sumi-aniso',
      16,
    ).rasterLayers[0];

    const measureHaloFibrosity = (layer: RasterStampLayer, verticalStroke: boolean) => {
      const topMm = layer.boundsMm.y + layer.boundsMm.height;
      const invPx = 1 / layer.pxPerMm;

      // Sample fixed radial band around ~1.5x coreHalfW where Gaussian blur would be smooth & uniform
      const ringAlphas: number[] = [];
      let sharpTendrilPx = 0;
      let cleanGapPx = 0;

      // Measure directional pixel-to-pixel gradients |dA/dx| vs |dA/dy| across outer wicking zone
      let gradXSum = 0;
      let gradYSum = 0;
      let gradN = 0;

      for (let py = 1; py < layer.heightPx - 1; py++) {
        const yMm = topMm - (py + 0.5) * invPx;
        for (let px = 1; px < layer.widthPx - 1; px++) {
          const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
          const along = verticalStroke ? yMm : xMm;
          const absOut = verticalStroke ? Math.abs(xMm) : Math.abs(yMm);
          if (along < 5 || along > 25) continue;

          const a = layer.rgba[(py * layer.widthPx + px) * 4 + 3] / 255;

          if (absOut >= coreHalfW * 1.35 && absOut <= coreHalfW * 1.85) {
            ringAlphas.push(a);
            if (a > 0.14) sharpTendrilPx++;
            if (a < 0.02) cleanGapPx++;
          }

          if (absOut >= coreHalfW * 1.25 && absOut <= coreHalfW + 2.2) {
            const ax1 = layer.rgba[(py * layer.widthPx + px + 1) * 4 + 3] / 255;
            const ay1 = layer.rgba[((py + 1) * layer.widthPx + px) * 4 + 3] / 255;
            if (a > 0.02 || ax1 > 0.02 || ay1 > 0.02) {
              gradXSum += Math.abs(ax1 - a);
              gradYSum += Math.abs(ay1 - a);
              gradN++;
            }
          }
        }
      }

      const mean = ringAlphas.reduce((s, v) => s + v, 0) / Math.max(1, ringAlphas.length);
      const std = Math.sqrt(
        ringAlphas.reduce((s, v) => s + (v - mean) * (v - mean), 0) /
          Math.max(1, ringAlphas.length),
      );
      return {
        cv: std / Math.max(1e-4, mean),
        sharpTendrilPx,
        cleanGapPx,
        meanGradX: gradXSum / Math.max(1, gradN),
        meanGradY: gradYSum / Math.max(1, gradN),
      };
    };

    const laidStats = measureHaloFibrosity(laidVertLayer, true);
    const riceStats = measureHaloFibrosity(riceHorizLayer, false);

    // High fibrous contrast along fixed radial band (crisp ink tendrils interleaved with clean paper gaps!)
    expect(laidStats.cv).toBeGreaterThan(0.5);
    expect(laidStats.sharpTendrilPx).toBeGreaterThan(60);
    expect(laidStats.cleanGapPx).toBeGreaterThan(100);

    expect(riceStats.cv).toBeGreaterThan(0.45);
    expect(riceStats.sharpTendrilPx).toBeGreaterThan(60);
    expect(riceStats.cleanGapPx).toBeGreaterThan(100);

    // On laid paper, horizontal vergelle capillary filaments produce stronger vertical than horizontal alpha gradient
    expect(laidStats.meanGradY).toBeGreaterThan(laidStats.meanGradX * 1.25);
  });

  it('markerHalo keeps tight organic capillary bleed (~1.04x-1.14x) without wide concentric cartoon tubes or oversized endpoint bulbs', () => {
    const params = getPenParams('s1-lumocolor-halo');
    const spine = makeSCurveSpine();
    const kin = synthesizeKinematics(
      sampleSpineByArcLength(spine, params.sampleStepMm),
      params,
      'lumo-tight-check',
    );
    const res = generateMarkerHaloStrategy(kin, params, params.defaultInkColor, 'lumo-tight-check');
    const areaOf = (rings: Vec2[][]) =>
      rings.reduce((acc, r) => acc + polygonSignedArea(r), 0);

    const outer = res.contours.find((c) => c.role === 'halo-outer')!;
    const halo = res.contours.find((c) => c.role === 'halo')!;
    const core = res.contours.find((c) => c.role === 'core')!;

    const coreArea = areaOf(core.rings);
    const haloArea = areaOf(halo.rings);
    const outerArea = areaOf(outer.rings);

    // Tight capillary bleed (roughly 1.04x-1.15x width -> area strictly < 1.38x core, never 1.8x-2.1x sausage!)
    expect(haloArea).toBeGreaterThan(coreArea);
    expect(outerArea).toBeGreaterThan(haloArea);
    expect(outerArea).toBeLessThan(coreArea * 1.38);

    // Endpoints stay restrained (cap protrusion & lateral spread near start/end stay < 0.72 * maxWidthMm,
    // proving zero oversized protruding circular lollipop bulbs)
    const kStart = kin[0];
    const kEnd = kin[kin.length - 1];
    let maxStartBack = 0;
    let maxStartLat = 0;
    let maxEndFwd = 0;
    let maxEndLat = 0;
    for (const pt of outer.rings[0]) {
      const dsx = pt.x - kStart.pos.x;
      const dsy = pt.y - kStart.pos.y;
      if (dsx * dsx + dsy * dsy < 1.44) {
        const back = -(dsx * kStart.tangent.x + dsy * kStart.tangent.y);
        const lat = Math.abs(dsx * kStart.normal.x + dsy * kStart.normal.y);
        if (back > maxStartBack) maxStartBack = back;
        if (back > -0.35 && lat > maxStartLat) maxStartLat = lat;
      }
      const dex = pt.x - kEnd.pos.x;
      const dey = pt.y - kEnd.pos.y;
      if (dex * dex + dey * dey < 1.44) {
        const fwd = dex * kEnd.tangent.x + dey * kEnd.tangent.y;
        const lat = Math.abs(dex * kEnd.normal.x + dey * kEnd.normal.y);
        if (fwd > maxEndFwd) maxEndFwd = fwd;
        if (fwd > -0.35 && lat > maxEndLat) maxEndLat = lat;
      }
    }
    const maxAllowedCapRadius = params.maxWidthMm * 0.72;
    expect(maxStartBack).toBeGreaterThan(0.15);
    expect(maxStartBack).toBeLessThan(maxAllowedCapRadius);
    expect(maxStartLat).toBeLessThan(maxAllowedCapRadius);
    expect(maxEndFwd).toBeGreaterThan(0.15);
    expect(maxEndFwd).toBeLessThan(maxAllowedCapRadius);
    expect(maxEndLat).toBeLessThan(maxAllowedCapRadius);
  });

  it('sailorFude emits smooth elongated longitudinal shading sub-ribbons with zero discrete circular pooling discs', () => {
    const params = getPenParams('s-sailor-fude', {
      baseWidthMm: 2.0,
      minWidthMm: 0.22,
      maxWidthMm: 3.9,
      fudeBendDeg: 55,
      nibAngleDeg: 38,
    });
    // Exact sharp-cusp 3-leg ribbon geometry matching abstract-bw-study
    const cuspSpine: CubicBezier[] = [
      { p0: { x: 106, y: 108 }, p1: { x: 112, y: 86 }, p2: { x: 126, y: 66 }, p3: { x: 136, y: 46 } },
      { p0: { x: 136, y: 46 }, p1: { x: 145, y: 68 }, p2: { x: 158, y: 84 }, p3: { x: 176, y: 69 } },
      { p0: { x: 176, y: 69 }, p1: { x: 173, y: 49 }, p2: { x: 162, y: 31 }, p3: { x: 146, y: 18 } },
    ];
    const kin = synthesizeKinematics(
      sampleSpineByArcLength(cuspSpine, params.sampleStepMm),
      params,
      'fude-cusp-nodiscs',
    );
    const res = generateSailorFudeStrategy(kin, params, '#111214', 'fude-cusp-nodiscs');
    const shading = res.contours.find((c) => c.role === 'shading');
    expect(shading).toBeDefined();

    // Every shading ring must be an elongated ribbon, NEVER a blunt circular disc (area ~ pi/4 * w * h with low aspect)
    for (const ring of shading!.rings) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of ring) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const bw = maxX - minX;
      const bh = maxY - minY;
      const diag = Math.hypot(bw, bh);
      const area = Math.abs(polygonSignedArea(ring));
      // A circular disk of diameter D has fill ratio area / (pi/4 * D^2) ~ 1.0 and D < 4 mm.
      // Elongated ribbons either span long diagonal >= 4.2 mm or stay slim (area / (0.785 * diag^2) < 0.45).
      const discFill = area / Math.max(1e-4, (Math.PI / 4) * diag * diag);
      expect(diag >= 4.2 || discFill < 0.45).toBe(true);
    }
  });

  it('quiltedExemplar clamps tight S-curve inflections cleanly (0.82/|kappa|) without starburst overshoot slivers, hybridGrain fragments edges within nodeBudget, and bicBallpoint delivers rich Pure White mid-pressure saturation', () => {
    // 1. Tight S-curve matching tratto-matrix cell where inner bend previously projected slivers
    const seg0: CubicBezier = {
      p0: { x: 7, y: 11 },
      p1: { x: 13, y: 29 },
      p2: { x: 20, y: 27 },
      p3: { x: 24, y: 18 },
    };
    const seg1 = enforceChainContinuity(
      seg0,
      {
        p0: { x: 24, y: 18 },
        p1: { x: 28, y: 9 },
        p2: { x: 31, y: 8 },
        p3: { x: 34, y: 20 },
      },
      'G2',
    );
    const tightS = [seg0, seg1];

    const qParams = getPenParams('s4-quilted-exemplar');
    const qKin = synthesizeKinematics(
      sampleSpineByArcLength(tightS, qParams.sampleStepMm),
      qParams,
      'quilt-s-sliver',
    );
    const qRes = generateQuiltedExemplarStrategy(qKin, qParams, '#181A20', 'quilt-s-sliver', 14);
    expect(qRes.foldClamps.length).toBeGreaterThan(0);

    // Verify no painted pixels project far below the bottom inflection apex (y < 7.2 mm would be an overshoot sliver)
    const qLayer = qRes.rasterLayers[0];
    const qTop = qLayer.boundsMm.y + qLayer.boundsMm.height;
    const qInv = 1 / qLayer.pxPerMm;
    let lowestPaintedY = Infinity;
    for (let py = 0; py < qLayer.heightPx; py++) {
      const yMm = qTop - (py + 0.5) * qInv;
      for (let px = 0; px < qLayer.widthPx; px++) {
        if (qLayer.rgba[(py * qLayer.widthPx + px) * 4 + 3] > 28) {
          if (yMm < lowestPaintedY) lowestPaintedY = yMm;
        }
      }
    }
    const minSpineY = Math.min(...qKin.map((k) => k.pos.y));
    // Stroke radius at bottom turn is ~1.8 mm -> lowest painted pixel must stay tightly bounded near spine
    expect(lowestPaintedY).toBeGreaterThan(minSpineY - 2.6);

    // 2. hybridGrain produces crisp fine voids within strict nodeBudget without oversized cow-spots
    const hParams = getPenParams('s6-hybrid-grain', { nodeBudget: 1200 });
    const hKin = synthesizeKinematics(
      sampleSpineByArcLength(tightS, hParams.sampleStepMm),
      hParams,
      'hybrid-fine-check',
    );
    const hRes = generateHybridGrainStrategy(hKin, hParams, '#1533A8', 'hybrid-fine-check');
    let hNodes = 0;
    let maxHoleArea = 0;
    let totalHoles = 0;
    for (const c of hRes.contours) {
      for (let r = 0; r < c.rings.length; r++) {
        hNodes += c.rings[r].length;
        if (r > 0) {
          totalHoles++;
          const a = Math.abs(polygonSignedArea(c.rings[r]));
          if (a > maxHoleArea) maxHoleArea = a;
        }
      }
    }
    expect(hNodes).toBeLessThanOrEqual(1200);
    expect(totalHoles).toBeGreaterThan(5);
    // Compact fine grain pores only (no giant cow-spot holes > 1.2 mm^2)
    expect(maxHoleArea).toBeLessThan(1.2);

    // 3. bicBallpoint normal sweep (pressure = 0.58) has crisp authoritative saturation on Pure White
    const bParams = getPenParams('s-bic-ballpoint', { skipProbability: 0, globIntensity: 0 });
    const bStraight = makeStraightSpine(0, 0, 24, 0);
    const bNormal = generateBicBallpointStrategy(
      uniformKin(bStraight, 0.24, { pressure: 0.58, speed: 0.9 }),
      bParams,
      '#162756',
      'bic-normal-sat',
      20,
    ).rasterLayers[0];
    expect(layerStats(bNormal).meanPaintedAlpha).toBeGreaterThan(0.55);
  });
});

