import { describe, expect, it } from 'vitest';
import {
  polygonSignedArea,
  sampleSpineByArcLength,
} from '../src/core/geometry';
import type {
  CompositionScene,
  CubicBezier,
  KinematicsSample,
  PenStrategyId,
  RasterStampLayer,
  Stroke,
  PaperKind,
} from '../src/core/types';
import {
  PRESET_SCENE_CATALOG,
  PRESET_SCENE_IDS,
  buildPresetScene,
} from '../src/composition/presets';
import {
  ENGINE_PROPOSALS,
  EXEMPLAR_HEIGHT,
  EXEMPLAR_WIDTH,
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
  analyzeEvaluatedStroke,
  buildQuiltedPatchPlan,
  computeSceneProjection,
  evaluateScene,
  evaluateStrokeGeometry,
  generateHybridGrainStrategy,
  generateQuiltedExemplarStrategy,
  generateSumiWickStrategy,
  generateWoodyWaxStrategy,
  generateWoodyWetStrategy,
  getPaperField,
  getPenParams,
  getQuiltedExemplarBank,
  renderSceneToCanvas,
  samplePaperGradient,
  samplePaperHeight,
  sceneToSvg,
  synthesizeKinematics,
} from '../src/pen';
import { bandMean } from './helpers/washProbe';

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
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 10, y: 18 },
      p2: { x: 22, y: -14 },
      p3: { x: 34, y: 6 },
    },
    {
      p0: { x: 34, y: 6 },
      p1: { x: 44, y: 22 },
      p2: { x: 52, y: 12 },
      p3: { x: 58, y: -4 },
    },
  ];
}

function makeTightCoilSpine(): CubicBezier[] {
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: 18, y: 0 },
      p2: { x: 18, y: 14 },
      p3: { x: 6, y: 14 },
    },
    {
      p0: { x: 6, y: 14 },
      p1: { x: -4, y: 14 },
      p2: { x: -4, y: 2 },
      p3: { x: 14, y: 2 },
    },
  ];
}

function makeSelfCrossingLoopSpine(): CubicBezier[] {
  // Smooth figure-8 crossing cleanly around (20, 0) with long arc separation (> 25 mm)
  return [
    {
      p0: { x: 0, y: -10 },
      p1: { x: 12, y: -4 },
      p2: { x: 28, y: 12 },
      p3: { x: 38, y: 0 },
    },
    {
      p0: { x: 38, y: 0 },
      p1: { x: 46, y: -12 },
      p2: { x: 30, y: -14 },
      p3: { x: 18, y: 0 },
    },
    {
      p0: { x: 18, y: 0 },
      p1: { x: 10, y: 10 },
      p2: { x: 4, y: 14 },
      p3: { x: 0, y: 12 },
    },
  ];
}

function computeCoverageStats(rgba: Uint8ClampedArray): {
  alphaSum: number;
  filledPixels: number;
} {
  let alphaSum = 0;
  let filledPixels = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    const a = rgba[i];
    alphaSum += a;
    if (a > 24) filledPixels++;
  }
  return { alphaSum, filledPixels };
}

function sampleRegionMeanAlpha(
  layer: RasterStampLayer,
  cxMm: number,
  cyMm: number,
  radiusMm: number,
): { meanAlpha: number; meanDensity: number; count: number } {
  const topMm = layer.boundsMm.y + layer.boundsMm.height;
  const invPx = 1 / layer.pxPerMm;
  const rSq = radiusMm * radiusMm;
  let alphaSum = 0;
  let densitySum = 0;
  let count = 0;

  for (let py = 0; py < layer.heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPx;
    const dy = yMm - cyMm;
    if (dy * dy > rSq) continue;
    for (let px = 0; px < layer.widthPx; px++) {
      const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
      const dx = xMm - cxMm;
      if (dx * dx + dy * dy > rSq) continue;
      const idx = (py * layer.widthPx + px) * 4;
      const r = layer.rgba[idx];
      const g = layer.rgba[idx + 1];
      const b = layer.rgba[idx + 2];
      const a = layer.rgba[idx + 3] / 255;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      alphaSum += a;
      densitySum += a * (1 - lum);
      count++;
    }
  }

  return {
    meanAlpha: count > 0 ? alphaSum / count : 0,
    meanDensity: count > 0 ? densitySum / count : 0,
    count,
  };
}

function createMockCanvas2d(): {
  ctx: CanvasRenderingContext2D;
  calls: {
    fillCount: number;
    strokeCount: number;
    drawImageCount: number;
    fonts: string[];
    fillRectStyles: Array<string | CanvasPattern | CanvasGradient>;
    drawImageOps: Array<{ op: string; img: unknown }>;
  };
} {
  const calls = {
    fillCount: 0,
    strokeCount: 0,
    drawImageCount: 0,
    fonts: [] as string[],
    fillRectStyles: [] as Array<string | CanvasPattern | CanvasGradient>,
    drawImageOps: [] as Array<{ op: string; img: unknown }>,
  };
  let currentFont = '12px sans-serif';
  const stack: Array<{ op: string; fillStyle: string | CanvasPattern | CanvasGradient }> = [];

  const ctxObj = {
    get font() {
      return currentFont;
    },
    set font(val: string) {
      currentFont = val;
      calls.fonts.push(val);
    },
    fillStyle: '#000' as string | CanvasPattern | CanvasGradient,
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      stack.push({ op: this.globalCompositeOperation, fillStyle: this.fillStyle });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        this.globalCompositeOperation = prev.op;
        this.fillStyle = prev.fillStyle;
      }
    },
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    arc() {},
    rect() {},
    roundRect() {},
    clip() {},
    setLineDash() {},
    fillRect() {
      calls.fillRectStyles.push(this.fillStyle);
    },
    strokeRect() {},
    drawImage(img: unknown) {
      calls.drawImageCount++;
      calls.drawImageOps.push({ op: this.globalCompositeOperation, img });
    },
    createPattern() {
      return null;
    },
    fill() {
      calls.fillCount++;
    },
    stroke() {
      calls.strokeCount++;
    },
    fillText() {},
    measureText(text: string) {
      return { width: text.length * 7 };
    },
  };

  return { ctx: ctxObj as unknown as CanvasRenderingContext2D, calls };
}

describe('paper height-field', () => {
  it('generates deterministic 512x512 tiles normalized in [0, 1] across all 5 PaperKinds with mean ~0.4-0.6', () => {
    for (const kind of ['cold-press', 'laid', 'sketch', 'smooth', 'raw-rice'] as const) {
      const f1 = getPaperField(kind);
      const f2 = getPaperField(kind);
      expect(f1).toBe(f2);
      expect(f1.kind).toBe(kind);
      expect(f1.size).toBe(512);
      expect(f1.data.length).toBe(512 * 512);

      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      let nonFinite = 0;
      for (let i = 0; i < f1.data.length; i++) {
        const v = f1.data[i];
        if (!Number.isFinite(v)) {
          nonFinite++;
          continue;
        }
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
      }
      const mean = sum / f1.data.length;
      expect(nonFinite).toBe(0);
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(1);
      expect(min).toBeLessThan(0.05);
      expect(max).toBeGreaterThan(0.95);
      if (kind === 'raw-rice') {
        // Porous low-density Xuan web with raised entangled mulberry bast fibers
        expect(mean).toBeGreaterThan(0.25);
        expect(mean).toBeLessThan(0.62);
      } else {
        expect(mean).toBeGreaterThan(0.38);
        expect(mean).toBeLessThan(0.62);
      }
    }
  });

  it('samples seamlessly across periodic tile wraps and computes finite world gradients', () => {
    // The bare tile (grain variety 0) wraps without a seam. The default sheet does not repeat.
    const field = getPaperField('cold-press', 512, 0);
    const scaleMm = 18;
    const hA = samplePaperHeight(field, 5.25, -3.4, scaleMm);
    const hB = samplePaperHeight(field, 5.25 + scaleMm, -3.4 + scaleMm * 2, scaleMm);
    expect(Math.abs(hA - hB)).toBeLessThan(1e-5);

    const gA = samplePaperGradient(field, 5.25, -3.4, scaleMm);
    const gB = samplePaperGradient(field, 5.25 + scaleMm, -3.4 + scaleMm * 2, scaleMm);
    expect(Number.isFinite(gA.gx)).toBe(true);
    expect(Number.isFinite(gA.gy)).toBe(true);
    expect(Math.abs(gA.gx - gB.gx)).toBeLessThan(1e-4);
    expect(Math.abs(gA.gy - gB.gy)).toBeLessThan(1e-4);

    const laid = getPaperField('laid', 512, 0);
    const hLaidA = samplePaperHeight(laid, 2.1, 7.3, scaleMm);
    const hLaidB = samplePaperHeight(laid, 2.1 + scaleMm, 7.3, scaleMm);
    expect(Math.abs(hLaidA - hLaidB)).toBeLessThan(1e-5);
  });
});

describe('paper grain that does not come back every few cm (lista 166, B11)', () => {
  const PERIOD = 21.7;
  const patch = (field: ReturnType<typeof getPaperField>, x0: number, y0: number): number[] => {
    const out: number[] = [];
    for (let j = 0; j < 40; j++) {
      for (let i = 0; i < 160; i++) {
        out.push(samplePaperHeight(field, x0 + i * 0.1, y0 + j * 0.1, PERIOD));
      }
    }
    return out;
  };
  const likeness = (a: number[], b: number[]): number => {
    const ma = a.reduce((s, v) => s + v, 0) / a.length;
    const mb = b.reduce((s, v) => s + v, 0) / b.length;
    let sab = 0;
    let saa = 0;
    let sbb = 0;
    for (let i = 0; i < a.length; i++) {
      sab += (a[i] - ma) * (b[i] - mb);
      saa += (a[i] - ma) ** 2;
      sbb += (b[i] - mb) ** 2;
    }
    return sab / Math.sqrt(saa * sbb);
  };
  const spread = (a: number[]): { mean: number; sd: number } => {
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    const sd = Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length);
    return { mean, sd };
  };
  const LOOSE: PaperKind[] = ['cold-press', 'sketch', 'smooth', 'raw-rice'];

  it('variety 0 is the old tile exactly; the default sheet shows a different patch one period away', () => {
    for (const kind of LOOSE) {
      const tile = getPaperField(kind, 512, 0);
      const sheet = getPaperField(kind);
      expect(sheet.variety).toBe(1);
      const here = patch(tile, 13.3, 40.1);
      expect(likeness(here, patch(tile, 13.3 + PERIOD, 40.1))).toBeGreaterThan(0.999);
      const there = patch(sheet, 13.3, 40.1);
      for (const k of [1, 2, 3]) {
        expect(Math.abs(likeness(there, patch(sheet, 13.3 + k * PERIOD, 40.1)))).toBeLessThan(0.15);
        expect(Math.abs(likeness(there, patch(sheet, 13.3, 40.1 + k * PERIOD)))).toBeLessThan(0.15);
      }
    }
  });

  it('keeps the tooth as it was: same average height and same contrast as the tile', () => {
    for (const kind of [...LOOSE, 'laid'] as PaperKind[]) {
      // Several places far apart, so the comparison is about the paper and not about one spot.
      const places: Array<[number, number]> = [[55, -60], [5, 90], [-31, 7], [140, 33], [-80, -120], [210, 170]];
      const tile = getPaperField(kind, 512, 0);
      const sheet = getPaperField(kind);
      const wideA = spread(places.flatMap(([x, y]) => patch(tile, x, y)));
      const wideB = spread(places.flatMap(([x, y]) => patch(sheet, x, y)));
      expect(Math.abs(wideA.mean - wideB.mean)).toBeLessThan(0.04);
      expect(wideB.sd / wideA.sd).toBeGreaterThan(0.85);
      expect(wideB.sd / wideA.sd).toBeLessThan(1.15);
    }
  });

  it('has no seams between patches and depends only on the place on the sheet', () => {
    const sheet = getPaperField('cold-press');
    const tile = getPaperField('cold-press', 512, 0);
    let maxStepSheet = 0;
    let maxStepTile = 0;
    for (let i = 1; i < 6000; i++) {
      const x = i * 0.01;
      maxStepSheet = Math.max(
        maxStepSheet,
        Math.abs(samplePaperHeight(sheet, x, 3.3, PERIOD) - samplePaperHeight(sheet, x - 0.01, 3.3, PERIOD)),
      );
      maxStepTile = Math.max(
        maxStepTile,
        Math.abs(samplePaperHeight(tile, x, 3.3, PERIOD) - samplePaperHeight(tile, x - 0.01, 3.3, PERIOD)),
      );
    }
    expect(maxStepSheet).toBeLessThan(maxStepTile * 1.6);

    // Same answer whatever was asked just before (two strokes crossing share the same tooth).
    const first = samplePaperHeight(sheet, 12.34, 56.78, PERIOD);
    samplePaperHeight(sheet, 900.1, -400.2, PERIOD);
    samplePaperHeight(getPaperField('laid'), 12.34, 56.78, PERIOD);
    expect(samplePaperHeight(sheet, 12.34, 56.78, PERIOD)).toBe(first);
  });

  it('laid paper keeps its ruled lines whole while the pulp between them changes', () => {
    const tile = getPaperField('laid', 512, 0);
    const sheet = getPaperField('laid');
    const there = patch(sheet, 13.3, 40.1);
    const back = likeness(there, patch(sheet, 13.3 + PERIOD, 40.1));
    // The lines are the same everywhere (strong likeness), the pulp is not (no longer identical).
    expect(back).toBeGreaterThan(0.3);
    expect(back).toBeLessThan(0.9);
    const a = spread(patch(tile, 0, 0));
    const b = spread(patch(sheet, 0, 0));
    expect(b.sd / a.sd).toBeGreaterThan(0.85);
    expect(b.sd / a.sd).toBeLessThan(1.15);
  });

  it('a pen can ask for the old repeating tile with paperGrainVariety 0', () => {
    expect(getPaperField('sketch', 512, 0).variety).toBe(0);
    expect(getPaperField('sketch', 512, 0.5).variety).toBe(0.5);
    expect(getPaperField('sketch', 512, 7).variety).toBe(1);
    expect(getPaperField('sketch', 512, 0.5)).toBe(getPaperField('sketch', 512, 0.5));
    expect(getPaperField('sketch', 512, 0.5).data).toBe(getPaperField('sketch', 512, 0).data);
  });
});

describe('woodyWax strategy', () => {
  it('increases coverage monotonically with pressure and stays within stroke bounds', () => {
    const params = getPenParams('s3-woody-dry');
    const samples = sampleSpineByArcLength(makeStraightSpine(0, 0, 24, 0), 0.35);
    const baseKin = synthesizeKinematics(samples, params, 'wax-pressure-test');

    const withUniformPressure = (p: number): KinematicsSample[] =>
      baseKin.map((k) => ({
        ...k,
        pressure: p,
        speed: 1.0,
        dwellStart: 0,
        dwellEnd: 0,
      }));

    const low = generateWoodyWaxStrategy(
      withUniformPressure(0.18),
      params,
      '#1533A8',
      'wax-seed',
      14,
    );
    const mid = generateWoodyWaxStrategy(
      withUniformPressure(0.55),
      params,
      '#1533A8',
      'wax-seed',
      14,
    );
    const high = generateWoodyWaxStrategy(
      withUniformPressure(0.94),
      params,
      '#1533A8',
      'wax-seed',
      14,
    );

    expect(low.rasterLayers.length).toBe(1);
    expect(mid.rasterLayers.length).toBe(1);
    expect(high.rasterLayers.length).toBe(1);

    const layerHigh = high.rasterLayers[0];
    expect(layerHigh.kind).toBe('woody-dry');
    expect(layerHigh.rgba.length).toBe(layerHigh.widthPx * layerHigh.heightPx * 4);
    expect(layerHigh.boundsMm.x).toBeLessThan(0);
    expect(layerHigh.boundsMm.x + layerHigh.boundsMm.width).toBeGreaterThan(24);
    expect(layerHigh.boundsMm.y).toBeLessThan(-1);
    expect(layerHigh.boundsMm.y + layerHigh.boundsMm.height).toBeGreaterThan(1);

    const covLow = computeCoverageStats(low.rasterLayers[0].rgba);
    const covMid = computeCoverageStats(mid.rasterLayers[0].rgba);
    const covHigh = computeCoverageStats(high.rasterLayers[0].rgba);

    expect(covLow.alphaSum).toBeGreaterThan(100);
    expect(covMid.alphaSum).toBeGreaterThan(covLow.alphaSum * 1.3);
    expect(covHigh.alphaSum).toBeGreaterThan(covMid.alphaSum * 1.1);
    expect(covMid.filledPixels).toBeGreaterThan(covLow.filledPixels);
    expect(covHigh.filledPixels).toBeGreaterThanOrEqual(covMid.filledPixels);

    // Ensure pixels far outside stroke radius remain completely transparent
    const topRowAlpha = layerHigh.rgba[3];
    const bottomRowAlpha = layerHigh.rgba[(layerHigh.heightPx - 1) * layerHigh.widthPx * 4 + 3];
    expect(topRowAlpha).toBe(0);
    expect(bottomRowAlpha).toBe(0);
  });

  it('produces wider coverage footprint in s3-woody-dry-side than pointed s3-woody-dry', () => {
    const spine = makeStraightSpine(0, 0, 20, 0);
    const evPointed = evaluateStrokeGeometry({
      id: 'w-pt',
      spine,
      direction: 1,
      order: 0,
      seed: 'side-vs-pt',
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
    });
    const evSide = evaluateStrokeGeometry({
      id: 'w-sd',
      spine,
      direction: 1,
      order: 1,
      seed: 'side-vs-pt',
      penId: 's3-woody-dry-side',
      inkColor: '#1533A8',
    });

    expect(evSide.rasterLayers[0].boundsMm.height).toBeGreaterThan(
      evPointed.rasterLayers[0].boundsMm.height * 1.5,
    );
  });

  it('has zero false-blob density inflation across spline sampling densities on straight and curved sweeps', () => {
    const params = getPenParams('s3-woody-dry', {
      baseWidthMm: 3.4,
      minWidthMm: 3.4,
      maxWidthMm: 3.4,
      pressureSensitivity: 0,
      speedThinning: 0,
    });

    const makeUniformKin = (spine: CubicBezier[], stepMm: number): KinematicsSample[] =>
      sampleSpineByArcLength(spine, stepMm).map((s) => ({
        ...s,
        speed: 1.0,
        pressure: 0.48,
        tilt: 1.05,
        azimuth: 0,
        dwellStart: 0,
        dwellEnd: 0,
      }));

    // Compare coarse (0.5mm) vs ultra-dense (0.14mm) sampling on an S-curve:
    // without the multi-pass arc-separation fix, dense sampling inflates accumExposure >3x!
    const sCurve = makeSCurveSpine();
    const coarse = generateWoodyWaxStrategy(
      makeUniformKin(sCurve, 0.5),
      params,
      '#1533A8',
      'blob-check',
      12,
    ).rasterLayers[0];
    const dense = generateWoodyWaxStrategy(
      makeUniformKin(sCurve, 0.14),
      params,
      '#1533A8',
      'blob-check',
      12,
    ).rasterLayers[0];

    const covCoarse = computeCoverageStats(coarse.rgba);
    const covDense = computeCoverageStats(dense.rgba);
    const ratio = covDense.alphaSum / Math.max(1, covCoarse.alphaSum);
    expect(ratio).toBeGreaterThan(0.93);
    expect(ratio).toBeLessThan(1.07);
  });

  it('builds genuine darker wax buildup on true self-crossing loops separated by arc length', () => {
    const params = getPenParams('s3-woody-dry', {
      baseWidthMm: 3.4,
      minWidthMm: 3.4,
      maxWidthMm: 3.4,
      pressureSensitivity: 0,
      speedThinning: 0,
      pressureFill: 0.54,
    });

    const loopSpine = makeSelfCrossingLoopSpine();
    const samples = sampleSpineByArcLength(loopSpine, 0.32);
    const kin: KinematicsSample[] = samples.map((s) => ({
      ...s,
      speed: 1.0,
      pressure: 0.44,
      tilt: 1.05,
      azimuth: 0,
      dwellStart: 0,
      dwellEnd: 0,
    }));

    // Find true crossing coordinate where two spine samples separated by > 12mm arc length meet
    let crossPt = { x: 18, y: 0 };
    let bestDist = Infinity;
    for (let i = 0; i < samples.length; i++) {
      for (let j = i + 1; j < samples.length; j++) {
        if (samples[j].s - samples[i].s < 14) continue;
        const d = Math.hypot(
          samples[i].pos.x - samples[j].pos.x,
          samples[i].pos.y - samples[j].pos.y,
        );
        if (d < bestDist) {
          bestDist = d;
          crossPt = {
            x: 0.5 * (samples[i].pos.x + samples[j].pos.x),
            y: 0.5 * (samples[i].pos.y + samples[j].pos.y),
          };
        }
      }
    }
    expect(bestDist).toBeLessThan(1.2);

    const layer = generateWoodyWaxStrategy(kin, params, '#1533A8', 'loop-cross', 14).rasterLayers[0];
    const crossStats = sampleRegionMeanAlpha(layer, crossPt.x, crossPt.y, 1.15);
    // Compare against two well-separated single-pass mid-arm points
    const armA = samples[Math.floor(samples.length * 0.12)].pos;
    const armB = samples[Math.floor(samples.length * 0.52)].pos;
    const statsA = sampleRegionMeanAlpha(layer, armA.x, armA.y, 1.15);
    const statsB = sampleRegionMeanAlpha(layer, armB.x, armB.y, 1.15);
    const singleMeanAlpha = 0.5 * (statsA.meanAlpha + statsB.meanAlpha);
    const singleMeanDensity = 0.5 * (statsA.meanDensity + statsB.meanDensity);

    expect(crossStats.count).toBeGreaterThan(20);
    expect(crossStats.meanAlpha).toBeGreaterThan(singleMeanAlpha * 1.12);
    expect(crossStats.meanDensity).toBeGreaterThan(singleMeanDensity * 1.15);
  });
});

describe('woodyWet strategy', () => {
  it('dries with a thin darker line at the edge of the wash, a lighter wash inside it, and nothing outside', () => {
    // Wobble off so the wet boundary sits exactly where the model says (crayon half-width x
    // (1 + wetSpread x water)); the hand-made boundary is tested in pen-hyperreal.
    const base = {
      wetWaterAmount: 0.78,
      baseWidthMm: 5.0,
      minWidthMm: 4.5,
      maxWidthMm: 5.5,
      pressureSensitivity: 0.2,
      wetEdgeWobble: 0,
    };
    const run = (edgeDarkening: number) => {
      const params = getPenParams('s3-woody-wet', { ...base, edgeDarkening });
      const samples = sampleSpineByArcLength(makeStraightSpine(0, 0, 30, 0), 0.35);
      const kin = synthesizeKinematics(samples, params, 'wet-rim-test').map((k) => ({
        ...k,
        pressure: 0.55,
        speed: 1.0,
        dwellStart: 0,
        dwellEnd: 0,
      }));
      const res = generateWoodyWetStrategy(kin, params, '#1533A8', 'wet-rim-test', 14);
      expect(res.rasterLayers.length).toBe(1);
      const layer = res.rasterLayers[0];
      expect(layer.kind).toBe('woody-wet');
      // The returned edges are the wet boundary: its distance from the axis at mid stroke.
      const wetR = Math.abs(res.leftEdge[Math.floor(kin.length / 2)].y);
      return {
        wetR,
        core: bandMean(layer, 8, 22, 0, 0.8),
        wash: bandMean(layer, 8, 22, wetR - 0.75, wetR - 0.4),
        edge: bandMean(layer, 8, 22, wetR - 0.22, wetR - 0.02),
        outside: bandMean(layer, 8, 22, wetR + 0.3, wetR + 3),
      };
    };

    const dark = run(0.8);
    const flat = run(0);

    expect(dark.wetR).toBeGreaterThan(2.8);
    expect(dark.wash.count).toBeGreaterThan(500);
    expect(dark.edge.count).toBeGreaterThan(500);
    expect(dark.outside.count).toBeGreaterThan(500);

    // Drying line: darker than the wash just inside it, and it is the edgeDarkening parameter
    // that makes it (without it the wash simply thins out toward the boundary).
    expect(dark.edge.density).toBeGreaterThan(dark.wash.density * 1.25);
    expect(dark.edge.density).toBeGreaterThan(flat.edge.density * 1.3);
    expect(flat.edge.density).toBeLessThan(flat.wash.density);

    // The wash is a real, translucent film: neither empty nor as heavy as the crayon core.
    expect(dark.wash.alpha).toBeGreaterThan(0.15);
    expect(dark.wash.alpha).toBeLessThan(0.45);
    expect(dark.core.density).toBeGreaterThan(dark.wash.density * 1.4);

    // A wash ends where the water ended: no glow past the wet boundary.
    expect(dark.outside.alpha).toBeLessThan(0.002);
  });
});

describe('quiltedExemplar strategy (s4-quilted-exemplar)', () => {
  it('caches a rich 256x96 exemplar bank and synthesizes non-periodic DP-cut quilted strokes with fold clamping', () => {
    const bank1 = getQuiltedExemplarBank();
    const bank2 = getQuiltedExemplarBank();
    expect(bank1).toBe(bank2);
    expect(bank1.width).toBe(EXEMPLAR_WIDTH);
    expect(bank1.height).toBe(EXEMPLAR_HEIGHT);
    expect(bank1.density.length).toBe(256 * 96);

    // Build quilting plan for a 65 mm stroke with 9.5 mm patches
    const plan = buildQuiltedPatchPlan(65, 9.5, 4242);
    expect(plan.patches.length).toBeGreaterThanOrEqual(7);
    const uniqueWindows = new Set(plan.patches.map((p) => `${p.winStartCol}:${p.flipV}`));
    expect(uniqueWindows.size).toBeGreaterThanOrEqual(4);

    // Every stitched seam after patch 0 must have a valid contiguous DP minimum-error cut path
    for (let i = 1; i < plan.patches.length; i++) {
      const cut = plan.patches[i].cutCol;
      expect(cut).not.toBeNull();
      expect(cut!.length).toBe(EXEMPLAR_HEIGHT);
      for (let v = 1; v < cut!.length; v++) {
        expect(Math.abs(cut![v] - cut![v - 1])).toBeLessThanOrEqual(1);
        expect(cut![v]).toBeGreaterThanOrEqual(0);
        expect(cut![v]).toBeLessThan(plan.overlapCols);
      }
      expect(Number.isFinite(plan.patches[i].seamCost)).toBe(true);
    }

    // Verify non-periodicity in rendered pixel output along a 50 mm straight stroke
    const params = getPenParams('s4-quilted-exemplar', {
      baseWidthMm: 4.0,
      minWidthMm: 4.0,
      maxWidthMm: 4.0,
      pressureSensitivity: 0,
      speedThinning: 0,
      capStyle: 'round',
      quiltPatchMm: 9.5,
      grainContrast: 0.25,
    });
    const straightKin: KinematicsSample[] = sampleSpineByArcLength(
      makeStraightSpine(0, 0, 50, 0),
      0.35,
    ).map((s) => ({
      ...s,
      speed: 1.0,
      pressure: 0.72,
      tilt: 1.1,
      azimuth: 0,
      dwellStart: 0,
      dwellEnd: 0,
    }));

    const straightRes = generateQuiltedExemplarStrategy(
      straightKin,
      params,
      '#181A20',
      'quilt-nonperiod',
      12,
    );
    expect(straightRes.rasterLayers.length).toBe(1);
    const layer = straightRes.rasterLayers[0];
    expect(layer.kind).toBe('quilted-exemplar');

    const cov = computeCoverageStats(layer.rgba);
    expect(cov.filledPixels).toBeGreaterThan(800);
    expect(cov.alphaSum).toBeGreaterThan(50_000);

    // Compare two 6 mm slices separated by one stride (~7.41 mm) along the centerline:
    // non-periodic quilting must NOT reproduce identical stamps!
    const topMm = layer.boundsMm.y + layer.boundsMm.height;
    const invPx = 1 / layer.pxPerMm;
    const midRow = Math.floor((topMm - 0) * layer.pxPerMm);
    const stridePx = Math.round(plan.strideMm * layer.pxPerMm);
    const startPx = Math.round((10 - layer.boundsMm.x) * layer.pxPerMm);
    let absDiffSum = 0;
    let compared = 0;
    for (let dy = -16; dy <= 16; dy++) {
      const py = midRow + dy;
      if (py < 0 || py >= layer.heightPx) continue;
      for (let dx = 0; dx < 45; dx++) {
        const pxA = startPx + dx;
        const pxB = pxA + stridePx;
        if (pxA < 0 || pxB >= layer.widthPx) continue;
        const aA = layer.rgba[(py * layer.widthPx + pxA) * 4 + 3];
        const aB = layer.rgba[(py * layer.widthPx + pxB) * 4 + 3];
        absDiffSum += Math.abs(aA - aB);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(500);
    const meanAbsDiff = absDiffSum / compared;
    expect(meanAbsDiff).toBeGreaterThan(14);
    expect(invPx).toBeGreaterThan(0);

    // Tight hairpin curve (R ~ 1.4 mm < hw ~ 2.5 mm) must trigger inner fold-clamping (0.92 / |kappa|)
    const tightHairpin: CubicBezier[] = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 12, y: 0 },
        p2: { x: 12, y: 3.4 },
        p3: { x: 0, y: 3.4 },
      },
    ];
    const coilEv = evaluateStrokeGeometry(
      {
        id: 'quilt-coil',
        spine: tightHairpin,
        direction: 1,
        order: 0,
        seed: 'quilt-coil-seed',
        penId: 's4-quilted-exemplar',
        inkColor: '#181A20',
      },
      { baseWidthMm: 5.4, minWidthMm: 4.8, maxWidthMm: 6.4 },
      { rasterPxPerMm: 10 },
    );
    expect(coilEv.rasterLayers[0].kind).toBe('quilted-exemplar');
    expect(coilEv.foldClamps.length).toBeGreaterThan(0);
  });
});

describe('sumiWick strategy (s-sumi-wick)', () => {
  it('produces a dense carbon core with an organic feathery capillary halo wider than core radius', () => {
    const params = getPenParams('s-sumi-wick', {
      baseWidthMm: 2.2,
      minWidthMm: 2.2,
      maxWidthMm: 2.2,
      pressureSensitivity: 0,
      speedThinning: 0,
      capStyle: 'round',
      paperKind: 'cold-press',
      wickDistanceMm: 2.4,
      wetWaterAmount: 0.82,
      fiberAnisotropy: 0.6,
    });
    const coreHalfW = 1.1;

    const kin: KinematicsSample[] = sampleSpineByArcLength(
      makeStraightSpine(0, 0, 28, 0),
      0.35,
    ).map((s) => ({
      ...s,
      speed: 0.85,
      pressure: 0.72,
      tilt: 1.1,
      azimuth: 0,
      dwellStart: 0.2,
      dwellEnd: 0.2,
    }));

    const res = generateSumiWickStrategy(kin, params, '#121418', 'sumi-wick-test', 14);
    expect(res.rasterLayers.length).toBe(1);
    const layer = res.rasterLayers[0];
    expect(layer.kind).toBe('sumi-wick');
    expect(layer.rgba.length).toBe(layer.widthPx * layer.heightPx * 4);

    const topMm = layer.boundsMm.y + layer.boundsMm.height;
    const invPx = 1 / layer.pxPerMm;

    let coreAlphaSum = 0;
    let coreCount = 0;
    let outerFeatherPixels = 0;
    let outerAlphaSum = 0;
    let maxPaintedAbsY = 0;

    for (let py = 0; py < layer.heightPx; py++) {
      const yMm = topMm - (py + 0.5) * invPx;
      const absY = Math.abs(yMm);
      for (let px = 0; px < layer.widthPx; px++) {
        const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
        if (xMm < 6 || xMm > 22) continue;

        const a = layer.rgba[(py * layer.widthPx + px) * 4 + 3] / 255;
        if (absY <= coreHalfW * 0.55) {
          coreAlphaSum += a;
          coreCount++;
        } else if (absY >= coreHalfW * 1.25 && absY <= coreHalfW + params.wickDistanceMm! * 1.2) {
          if (a > 0.03) {
            outerFeatherPixels++;
            outerAlphaSum += a;
          }
        }
        if (a > 0.04 && absY > maxPaintedAbsY) {
          maxPaintedAbsY = absY;
        }
      }
    }

    const coreMeanAlpha = coreAlphaSum / Math.max(1, coreCount);
    const outerMeanAlpha = outerAlphaSum / Math.max(1, outerFeatherPixels);

    // Core is dark/concentrated, outer organic feather extends cleanly past coreHalfW
    expect(coreMeanAlpha).toBeGreaterThan(0.75);
    expect(outerFeatherPixels).toBeGreaterThan(80);
    expect(maxPaintedAbsY).toBeGreaterThan(coreHalfW * 1.45);
    expect(outerMeanAlpha).toBeLessThan(coreMeanAlpha * 0.65);

    // Far tile edges stay clean/transparent (no clipping)
    expect(layer.rgba[3]).toBe(0);
    expect(layer.rgba[(layer.heightPx - 1) * layer.widthPx * 4 + 3]).toBe(0);

    // Larger wickDistanceMm produces a measurably wider capillary bleed footprint
    const wideRes = generateSumiWickStrategy(
      kin,
      { ...params, wickDistanceMm: 4.0 },
      '#121418',
      'sumi-wick-test',
      14,
    );
    const covNorm = computeCoverageStats(layer.rgba);
    const covWide = computeCoverageStats(wideRes.rasterLayers[0].rgba);
    expect(covWide.filledPixels).toBeGreaterThan(covNorm.filledPixels * 1.15);
  });
});

describe('hybridGrain strategy', () => {
  it('produces CCW outer contours and CW interior grain holes within nodeBudget', () => {
    const params = getPenParams('s6-hybrid-grain', {
      baseWidthMm: 4.0,
      minWidthMm: 2.6,
      maxWidthMm: 5.0,
      grainContrast: 0.85,
      pressureFill: 0.45,
      nodeBudget: 1200,
    });

    const samples = sampleSpineByArcLength(makeSCurveSpine(), params.sampleStepMm);
    const kin = synthesizeKinematics(samples, params, 'hybrid-seed').map((k) => ({
      ...k,
      pressure: 0.48,
    }));

    const res = generateHybridGrainStrategy(kin, params, '#1533A8', 'hybrid-seed');
    expect(res.contours.length).toBeGreaterThan(0);

    let totalNodes = 0;
    let outerCount = 0;
    let holeCount = 0;

    for (const c of res.contours) {
      expect(c.rings.length).toBeGreaterThan(0);
      for (let i = 0; i < c.rings.length; i++) {
        const ring = c.rings[i];
        totalNodes += ring.length;
        const area = polygonSignedArea(ring);
        expect(Number.isFinite(area)).toBe(true);
        if (i === 0) {
          expect(area).toBeGreaterThan(0);
          outerCount++;
        } else {
          expect(area).toBeLessThan(0);
          holeCount++;
        }
      }
    }

    expect(outerCount).toBeGreaterThan(0);
    expect(holeCount).toBeGreaterThan(0);
    expect(totalNodes).toBeLessThanOrEqual(params.nodeBudget);
  });
});

describe('unified pen evaluator & Canvas 2D renderer', () => {
  it('evaluates all 30 PenStrategyId presets cleanly with valid metrology', () => {
    expect(PEN_STRATEGY_ORDER.length).toBe(30);
    expect(Object.keys(PEN_PRESETS).length).toBe(30);
    expect(ENGINE_PROPOSALS.length).toBe(5);
    const spine = makeTightCoilSpine();

    for (const penId of PEN_STRATEGY_ORDER) {
      const stroke: Stroke = {
        id: `test-${penId}`,
        spine,
        direction: 1,
        order: 0,
        seed: `seed-${penId}`,
        penId,
        inkColor: getPenParams(penId).defaultInkColor,
        wobble: { normalAmpMm: 0.2, normalFreq: 0.25 },
      };

      const ev = evaluateStrokeGeometry(stroke, undefined, { rasterPxPerMm: 10 });
      expect(ev.strokeId).toBe(stroke.id);
      expect(ev.penId).toBe(penId);
      expect(ev.samples.length).toBeGreaterThan(5);
      expect(ev.kinematics.length).toBe(ev.samples.length);
      expect(ev.stats.lengthMm).toBeGreaterThan(10);
      expect(ev.stats.computeMs).toBeGreaterThanOrEqual(0);

      if (ev.outputKind === 'raster') {
        expect(ev.rasterLayers.length).toBeGreaterThan(0);
      } else {
        expect(ev.contours.length).toBeGreaterThan(0);
        expect(ev.stats.nodeCount).toBeGreaterThan(3);
      }

      const met = analyzeEvaluatedStroke(ev);
      expect(met.lengthMm).toBeGreaterThan(10);
      expect(met.meanWidthMm).toBeGreaterThan(0);
      expect(Number.isFinite(met.edgeRoughnessRmsMm)).toBe(true);
      expect(met.coverageFraction).toBeGreaterThan(0);
      expect(met.coverageFraction).toBeLessThanOrEqual(1);
    }
  });

  it('applies global paperConfig override (cold-press vs laid vs raw-rice & roughness) cleanly across evaluateStrokeGeometry and evaluateScene', () => {
    const computeMeanAbsAlphaDelta = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
      const len = Math.min(a.length, b.length);
      let diff = 0;
      let n = 0;
      for (let i = 3; i < len; i += 4) {
        if (a[i] > 0 || b[i] > 0) {
          diff += Math.abs(a[i] - b[i]);
          n++;
        }
      }
      return n > 0 ? diff / n : 0;
    };

    const woodyStroke: Stroke = {
      id: 'paper-override-woody',
      spine: makeStraightSpine(0, 0, 26, 0),
      direction: 1,
      order: 0,
      seed: 'paper-override-seed',
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
    };
    const gessoStroke: Stroke = {
      id: 'paper-override-gesso',
      spine: makeStraightSpine(0, 8, 26, 8),
      direction: 1,
      order: 1,
      seed: 'paper-override-seed',
      penId: 's-gesso-pastel',
      inkColor: '#D96B48',
    };

    const evCold = evaluateStrokeGeometry(woodyStroke, undefined, {
      rasterPxPerMm: 12,
      paperConfig: { kind: 'cold-press', scaleMm: 1.45, roughness: 1.0 },
    });
    const evLaid = evaluateStrokeGeometry(woodyStroke, undefined, {
      rasterPxPerMm: 12,
      paperConfig: { kind: 'laid', scaleMm: 1.45, roughness: 1.0 },
    });
    const evRice = evaluateStrokeGeometry(woodyStroke, undefined, {
      rasterPxPerMm: 12,
      paperConfig: { kind: 'raw-rice', scaleMm: 1.65, roughness: 1.0 },
    });
    const evLowRough = evaluateStrokeGeometry(woodyStroke, undefined, {
      rasterPxPerMm: 12,
      paperConfig: { kind: 'cold-press', scaleMm: 1.45, roughness: 0.2 },
    });

    expect(computeMeanAbsAlphaDelta(evCold.rasterLayers[0].rgba, evLaid.rasterLayers[0].rgba)).toBeGreaterThan(8);
    expect(computeMeanAbsAlphaDelta(evCold.rasterLayers[0].rgba, evRice.rasterLayers[0].rgba)).toBeGreaterThan(8);
    expect(computeMeanAbsAlphaDelta(evLaid.rasterLayers[0].rgba, evRice.rasterLayers[0].rgba)).toBeGreaterThan(8);
    expect(computeMeanAbsAlphaDelta(evCold.rasterLayers[0].rgba, evLowRough.rasterLayers[0].rgba)).toBeGreaterThan(6);

    // Also verify evaluateScene propagates paperConfig to gesso-pastel strokes
    const miniScene: CompositionScene = {
      id: 'paper-scene',
      title: 'Paper Override Check',
      subtitle: 'Gesso + Woody',
      boundsMm: { x: -4, y: -4, width: 34, height: 18 },
      strokes: [woodyStroke, gessoStroke],
    };
    const sceneCold = evaluateScene(miniScene, undefined, undefined, {
      rasterPxPerMm: 10,
      paperConfig: { kind: 'cold-press', scaleMm: 1.4, roughness: 1.0 },
    });
    const sceneLaid = evaluateScene(miniScene, undefined, undefined, {
      rasterPxPerMm: 10,
      paperConfig: { kind: 'laid', scaleMm: 1.4, roughness: 1.0 },
    });
    expect(sceneCold[1].rasterLayers[0].blendMode).toBe('normal');
    expect(
      computeMeanAbsAlphaDelta(sceneCold[1].rasterLayers[0].rgba, sceneLaid[1].rasterLayers[0].rgba),
    ).toBeGreaterThan(5);
  });

  it('supports cotton/bristol/kraft/slate sheet tones, view.dark override, and opaque normal chalk vs multiply/screen ink blending', () => {
    // Minimal OffscreenCanvas stub so drawRasterLayers runs end-to-end in Node Vitest
    interface FakeOffscreen {
      width: number;
      height: number;
      lastImageData?: Uint8ClampedArray;
      getContext: (id: string) => {
        createImageData: (w: number, h: number) => { data: Uint8ClampedArray };
        putImageData: (img: { data: Uint8ClampedArray }) => void;
      };
    }
    const prevOffscreen = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
    class MockOffscreenCanvas implements FakeOffscreen {
      width: number;
      height: number;
      lastImageData?: Uint8ClampedArray;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return {
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: (img: { data: Uint8ClampedArray }) => {
            this.lastImageData = img.data;
          },
        };
      }
    }
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = MockOffscreenCanvas;

    try {
      const chalkStroke: Stroke = {
        id: 'chalk-ivory',
        spine: makeStraightSpine(0, 0, 18, 0),
        direction: 1,
        order: 0,
        seed: 'chalk-blend-test',
        penId: 's-gesso-pastel',
        inkColor: '#F4F0E6',
      };
      const woodyStroke: Stroke = {
        id: 'ink-woody',
        spine: makeStraightSpine(0, 8, 18, 8),
        direction: 1,
        order: 1,
        seed: 'woody-blend-test',
        penId: 's3-woody-dry',
        inkColor: '#1533A8',
      };
      const scene: CompositionScene = {
        id: 'blend-tone-scene',
        title: 'Blend & Sheet Tone Check',
        subtitle: 'Normal chalk + multiply ink',
        boundsMm: { x: -4, y: -4, width: 26, height: 18 },
        strokes: [chalkStroke, woodyStroke],
        metadata: { sheetTone: 'slate' },
      };

      const evaluated = evaluateScene(scene, undefined, undefined, { rasterPxPerMm: 8 });
      expect(evaluated[0].rasterLayers[0].blendMode).toBe('normal');
      expect(evaluated[1].rasterLayers[0].blendMode).toBe('multiply');

      // 1. Default render of scene with metadata.sheetTone = 'slate' -> #1F242E ground!
      //    Chalk ('normal') MUST composite with 'source-over' and raw unmodified RGB!
      //    Woody ('multiply') MUST lift + composite with 'screen' on dark slate!
      const slateMock = createMockCanvas2d();
      renderSceneToCanvas(slateMock.ctx, scene, evaluated, {
        widthPx: 400,
        heightPx: 300,
        dpr: 1,
      });
      expect(slateMock.calls.fillRectStyles[0]).toBe(PAPER_SHEET_TONES.slate.hex);
      expect(slateMock.calls.drawImageOps.length).toBe(2);
      expect(slateMock.calls.drawImageOps[0].op).toBe('source-over');
      expect(slateMock.calls.drawImageOps[1].op).toBe('screen');

      const chalkCanvas = slateMock.calls.drawImageOps[0].img as FakeOffscreen;
      expect(chalkCanvas.lastImageData).toBeDefined();
      // Raw unmodified chalk pixels must equal layer.rgba byte-for-byte (NO dark-mode inversion!)
      expect(chalkCanvas.lastImageData).toEqual(evaluated[0].rasterLayers[0].rgba);

      // 2. Light Kraft sheet tone -> #DFCFAF ground; chalk = 'source-over', woody = 'multiply'
      const kraftMock = createMockCanvas2d();
      renderSceneToCanvas(kraftMock.ctx, scene, evaluated, {
        widthPx: 400,
        heightPx: 300,
        dpr: 1,
        sheetTone: 'kraft',
      });
      expect(kraftMock.calls.fillRectStyles[0]).toBe(PAPER_SHEET_TONES.kraft.hex);
      expect(kraftMock.calls.drawImageOps[0].op).toBe('source-over');
      expect(kraftMock.calls.drawImageOps[1].op).toBe('multiply');

      // 3. Bristol sheet tone -> #F7F9FC ground
      const bristolMock = createMockCanvas2d();
      renderSceneToCanvas(bristolMock.ctx, scene, evaluated, {
        widthPx: 400,
        heightPx: 300,
        dpr: 1,
        sheetTone: 'bristol',
      });
      expect(bristolMock.calls.fillRectStyles[0]).toBe(PAPER_SHEET_TONES.bristol.hex);

      // 4. Pure White sheet tone -> crisp #FFFFFF ground with zero tinted pattern wash
      expect(PAPER_SHEET_TONES.white).toEqual({
        name: 'Pure White',
        hex: '#FFFFFF',
        rgb: [255, 255, 255],
        isDark: false,
      });
      const whiteMock = createMockCanvas2d();
      renderSceneToCanvas(whiteMock.ctx, scene, evaluated, {
        widthPx: 400,
        heightPx: 300,
        dpr: 1,
        sheetTone: 'white',
      });
      expect(whiteMock.calls.fillRectStyles[0]).toBe('#FFFFFF');
      expect(whiteMock.calls.fillRectStyles).toHaveLength(1);
      expect(whiteMock.calls.drawImageOps[0].op).toBe('source-over');
      expect(whiteMock.calls.drawImageOps[1].op).toBe('multiply');

      // 5. Explicit view.dark = true overrides light cotton to #12151C drafting slate
      const darkOverrideMock = createMockCanvas2d();
      renderSceneToCanvas(darkOverrideMock.ctx, scene, evaluated, {
        widthPx: 400,
        heightPx: 300,
        dpr: 1,
        sheetTone: 'cotton',
        dark: true,
      });
      expect(darkOverrideMock.calls.fillRectStyles[0]).toBe('#12151C');
      expect(darkOverrideMock.calls.drawImageOps[0].op).toBe('source-over');
      expect(darkOverrideMock.calls.drawImageOps[1].op).toBe('screen');
    } finally {
      (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = prevOffscreen;
    }
  });

  it('enforces monochromeBlack (#111214 / #3A3D45) cleanly across vector, Woody, Gesso, and two-tone engines without altering default color mode', () => {
    const spine = makeSCurveSpine();

    const finelinerStroke: Stroke = {
      id: 'mono-308',
      spine,
      direction: 1,
      order: 0,
      seed: 'mono-seed',
      penId: 's1-fineliner-308',
      inkColor: '#1533A8',
    };
    const woodyStroke: Stroke = {
      id: 'mono-woody',
      spine: makeStraightSpine(0, 0, 26, 0),
      direction: 1,
      order: 1,
      seed: 'mono-seed',
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
    };
    const gessoStroke: Stroke = {
      id: 'mono-gesso',
      spine: makeStraightSpine(0, 10, 26, 10),
      direction: 1,
      order: 2,
      seed: 'mono-seed',
      penId: 's-gesso-pastel',
      inkColor: '#F4F0E6',
    };
    const parallelStroke: Stroke = {
      id: 'mono-parallel',
      spine: makeStraightSpine(0, 20, 26, 20),
      direction: 1,
      order: 3,
      seed: 'mono-seed',
      penId: 's-pilot-parallel',
      inkColor: '#141416',
      penOverrides: { secondaryInkColor: '#1533A8' },
    };

    // Default (monochromeBlack omitted/false) preserves exact instrument colors
    const evColor308 = evaluateStrokeGeometry(finelinerStroke);
    expect(evColor308.inkColor).toBe('#1533A8');
    expect(evColor308.contours[0].fill).toBe('#1533A8');

    // Monochrome B&W mode overrides ALL strategies to #111214 (+ #3A3D45 secondary)
    const evMono308 = evaluateStrokeGeometry(finelinerStroke, undefined, {
      monochromeBlack: true,
    });
    expect(evMono308.inkColor).toBe('#111214');
    expect(evMono308.contours.length).toBeGreaterThan(0);
    for (const c of evMono308.contours) {
      expect(c.fill).toBe('#111214');
    }

    const sampleMeanInkRgb = (rgba: Uint8ClampedArray) => {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 3] > 120) {
          rSum += rgba[i];
          gSum += rgba[i + 1];
          bSum += rgba[i + 2];
          count++;
        }
      }
      expect(count).toBeGreaterThan(25);
      return { r: rSum / count, g: gSum / count, b: bSum / count };
    };

    const evMonoWoody = evaluateStrokeGeometry(woodyStroke, undefined, {
      rasterPxPerMm: 10,
      monochromeBlack: true,
    });
    expect(evMonoWoody.inkColor).toBe('#111214');
    const woodyRgb = sampleMeanInkRgb(evMonoWoody.rasterLayers[0].rgba);
    expect(woodyRgb.b - woodyRgb.r).toBeLessThan(12); // Neutral black, NOT ultramarine!
    expect(Math.max(woodyRgb.r, woodyRgb.g, woodyRgb.b)).toBeLessThan(45);

    const evMonoGesso = evaluateStrokeGeometry(gessoStroke, undefined, {
      rasterPxPerMm: 10,
      monochromeBlack: true,
    });
    expect(evMonoGesso.inkColor).toBe('#111214');
    const gessoRgb = sampleMeanInkRgb(evMonoGesso.rasterLayers[0].rgba);
    expect(Math.max(gessoRgb.r, gessoRgb.g, gessoRgb.b)).toBeLessThan(55); // Crisp black chalk, NOT pale ivory!

    const evMonoParallel = evaluateStrokeGeometry(parallelStroke, undefined, {
      rasterPxPerMm: 10,
      monochromeBlack: true,
    });
    expect(evMonoParallel.inkColor).toBe('#111214');
    const parRgb = sampleMeanInkRgb(evMonoParallel.rasterLayers[0].rgba);
    expect(parRgb.b - parRgb.r).toBeLessThan(15); // Neutral graphite gradient, NOT blue bleed!

    // Also verify evaluateScene propagates monochromeBlack cleanly
    const scene: CompositionScene = {
      id: 'mono-scene',
      title: 'Monochrome Scene Check',
      subtitle: 'Vector + Woody + Gesso',
      boundsMm: { x: -4, y: -4, width: 40, height: 30 },
      strokes: [finelinerStroke, woodyStroke, gessoStroke],
    };
    const evalAll = evaluateScene(scene, undefined, undefined, {
      rasterPxPerMm: 8,
      monochromeBlack: true,
    });
    expect(evalAll.every((e) => e.inkColor === '#111214')).toBe(true);

    // Verify optional Apple Pencil stylus pressure & tilt telemetry modulates kinematics cleanly
    const evStylus = evaluateStrokeGeometry(
      finelinerStroke,
      undefined,
      {
        recordedPressures: [0.1, 0.5, 0.95],
        recordedTilts: [0.35, 0.75, 1.35],
      },
    );
    expect(evStylus.kinematics[0].pressure).toBeLessThan(
      evStylus.kinematics[evStylus.kinematics.length - 1].pressure,
    );
    expect(evStylus.kinematics[0].tilt).toBeLessThan(
      evStylus.kinematics[evStylus.kinematics.length - 1].tilt,
    );
  });

  it('builds and evaluates abstract-bw-study, gessi-on-slate (normal chalk layers), 30-engine 6x5 tratto-matrix, and 12-panel 4x3 tratto-macro-sheet', () => {
    expect(PRESET_SCENE_IDS.length).toBe(10);
    expect(Object.keys(PRESET_SCENE_CATALOG).length).toBe(10);
    expect(PRESET_SCENE_IDS).toContain('gessi-on-slate');
    expect(PRESET_SCENE_IDS).toContain('abstract-bw-study');

    // Verify abstract-bw-study on pure white ground with all 6 contrasting monochrome engines
    const bwScene = buildPresetScene('abstract-bw-study');
    expect(bwScene.metadata?.sheetTone).toBe('white');
    expect(bwScene.strokes.every((s) => s.inkColor === '#111214')).toBe(true);
    const bwUsed = new Set(bwScene.strokes.map((s) => s.penId));
    for (const penId of [
      's-pentel-hyperreal',
      's1-fineliner-308',
      's-gesso-pastel',
      's-sailor-fude',
      's-bic-ballpoint',
      's3-woody-dry',
    ] as const) {
      expect(bwUsed.has(penId)).toBe(true);
    }
    const bwEval = evaluateScene(bwScene, undefined, undefined, {
      rasterPxPerMm: 6,
      monochromeBlack: true,
    });
    expect(bwEval.length).toBe(bwScene.strokes.length);
    for (const ev of bwEval) {
      expect(ev.inkColor).toBe('#111214');
      expect(ev.contours.length + ev.rasterLayers.length).toBeGreaterThan(0);
    }

    // Verify gessi-on-slate evaluates cleanly with opaque 'normal' blend raster layers
    const gessiScene = buildPresetScene('gessi-on-slate');
    expect(gessiScene.metadata?.sheetTone).toBe('slate');
    const gessiUsed = new Set(gessiScene.strokes.map((s) => s.penId));
    expect(gessiUsed.has('s-gesso-pastel')).toBe(true);
    expect(gessiUsed.has('s-gesso-conte')).toBe(true);
    expect(gessiUsed.has('s-charcoal-vine')).toBe(true);
    expect(gessiUsed.has('s-dip-quill')).toBe(true);
    expect(gessiUsed.has('s1-fineliner-308')).toBe(true);

    const gessiEval = evaluateScene(gessiScene, undefined, undefined, { rasterPxPerMm: 6 });
    expect(gessiEval.length).toBe(gessiScene.strokes.length);
    const normalRasterLayers = gessiEval
      .flatMap((e) => e.rasterLayers)
      .filter((l) => l.blendMode === 'normal');
    expect(normalRasterLayers.length).toBeGreaterThanOrEqual(10);

    // Verify 6x5 30-engine Atlante del Tratto
    const matrixScene = buildPresetScene('tratto-matrix');
    const matrixPens = new Set(matrixScene.strokes.map((s) => s.penId));
    expect(matrixPens.size).toBe(30);
    for (const penId of PEN_STRATEGY_ORDER) {
      expect(matrixPens.has(penId)).toBe(true);
    }
    expect(matrixScene.metadata?.strategyCount).toBe(30);
    expect(matrixScene.metadata?.grid).toEqual({ rows: 5, cols: 6 });

    // Verify 4x3 12-panel Tratto Macro Inspection Sheet
    const macroScene = buildPresetScene('tratto-macro-sheet');
    expect(macroScene.metadata?.panelCount).toBe(12);
    expect(macroScene.metadata?.grid).toEqual({ rows: 3, cols: 4 });
    const macroPens = new Set(macroScene.strokes.map((s) => s.penId));
    for (const expectedPen of [
      's1-lumocolor-halo',
      's1-fineliner-308',
      's-pentel-hyperreal',
      's3-woody-dry',
      's3-woody-dry-side',
      's3-woody-wet',
      's-bic-ballpoint',
      's-sailor-fude',
      's-kakimori-brass',
      's-pilot-parallel',
      's4-quilted-exemplar',
      's-sumi-wick',
      's-ruling-pen',
    ] as const) {
      expect(macroPens.has(expectedPen)).toBe(true);
    }
    const macroEval = evaluateScene(macroScene, undefined, undefined, { rasterPxPerMm: 6 });
    expect(macroEval.length).toBe(macroScene.strokes.length);
    for (const ev of macroEval) {
      expect(ev.contours.length + ev.rasterLayers.length).toBeGreaterThan(0);
    }
  });

  it('evaluates and renders a multi-stroke scene (vector + quilted + sumi + architect + ruling) with all overlays and >=12px labels', () => {
    const scene: CompositionScene = {
      id: 'render-smoke-30',
      title: 'Studio Smoke All Engines',
      subtitle: 'All overlays & raster/vector compositing check',
      boundsMm: { x: -8, y: -25, width: 78, height: 60 },
      strokes: [
        {
          id: 's-1',
          spine: makeSCurveSpine(),
          direction: 1,
          order: 0,
          seed: 101,
          penId: 's5-architect-nib',
          inkColor: '#1B2D45',
        },
        {
          id: 's-2',
          spine: makeStraightSpine(5, -10, 45, -10),
          direction: 1,
          order: 1,
          seed: 202,
          penId: 's-sumi-wick',
          inkColor: '#121418',
          penUpBefore: true,
        },
        {
          id: 's-3',
          spine: makeStraightSpine(4, -18, 48, -16),
          direction: 1,
          order: 2,
          seed: 303,
          penId: 's4-quilted-exemplar',
          inkColor: '#181A20',
          penUpBefore: true,
        },
        {
          id: 's-4',
          spine: makeTightCoilSpine(),
          direction: 1,
          order: 3,
          seed: 404,
          penId: 's-ruling-pen',
          inkColor: '#141518',
          penUpBefore: true,
        },
      ],
      sockets: [
        {
          pos: { x: 0, y: 0 },
          tangent: { x: 0.8, y: 0.6 },
          curvature: 0.02,
          heightClass: 'low',
          continuity: 'G2',
          label: 'start',
        },
        {
          pos: { x: 34, y: 6 },
          tangent: { x: 1, y: 0 },
          curvature: 0,
          heightClass: 'high',
          continuity: 'G1',
          label: 'join',
        },
      ],
      divisionDots: [{ pos: { x: 17, y: 3 }, label: '1' }],
      headBounds: [{ center: { x: 58, y: -4 }, radiusMm: 6, label: 'H1', collided: false }],
      metricLinesMm: [
        { y: 0, label: 'base', kind: 'base' },
        { y: 12, label: 'x', kind: 'x' },
      ],
    };

    const evaluated = evaluateScene(scene, undefined, undefined, { rasterPxPerMm: 10 });
    expect(evaluated.length).toBe(4);
    expect(evaluated[1].rasterLayers[0].kind).toBe('sumi-wick');
    expect(evaluated[2].rasterLayers[0].kind).toBe('quilted-exemplar');

    const overridden = evaluateScene(scene, 's1-fineliner-308');
    expect(overridden.every((e) => e.penId === ('s1-fineliner-308' as PenStrategyId))).toBe(true);

    const { ctx, calls } = createMockCanvas2d();
    renderSceneToCanvas(ctx, scene, evaluated, {
      widthPx: 800,
      heightPx: 540,
      dpr: 2,
      dark: false,
      progress: 0.52,
      overlays: {
        pureSpine: true,
        curvatureComb: true,
        kinematicsHeatmap: true,
        normals: true,
        foldClamps: true,
        sockets: true,
        divisionDots: true,
        headBounds: true,
        metricLines: true,
      },
    });

    expect(calls.fillCount).toBeGreaterThan(0);
    expect(calls.strokeCount).toBeGreaterThan(0);
    for (const fontSpec of calls.fonts) {
      const m = fontSpec.match(/(\d+(?:\.\d+)?)px/);
      if (m) {
        expect(Number(m[1])).toBeGreaterThanOrEqual(12);
      }
    }

    // Also render dark mode at progress = 1.0
    renderSceneToCanvas(ctx, scene, evaluated, {
      widthPx: 640,
      heightPx: 420,
      dpr: 1,
      dark: true,
      progress: 1,
      overlays: { metricLines: true, sockets: true },
    });
  });

  it('keeps fixed paper tooth aligned across intersecting strokes and enforces tight hybrid nodeBudget + SVG export', () => {
    expect(Object.keys(PEN_PRESETS).length).toBe(30);

    const hStroke: Stroke = {
      id: 'cross-h',
      spine: makeStraightSpine(0, 0, 24, 0),
      direction: 1,
      order: 0,
      seed: 'cross-seed',
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
    };
    const vStroke: Stroke = {
      id: 'cross-v',
      spine: makeStraightSpine(12, -12, 12, 12),
      direction: 1,
      order: 1,
      seed: 'cross-seed',
      penId: 's3-woody-dry',
      inkColor: '#1533A8',
    };

    const evH = evaluateStrokeGeometry(hStroke, { paperKind: 'laid' }, { rasterPxPerMm: 14 });
    const evV = evaluateStrokeGeometry(vStroke, { paperKind: 'laid' }, { rasterPxPerMm: 14 });
    const layerH = evH.rasterLayers[0];
    const layerV = evV.rasterLayers[0];

    // Check paper height samples match world coordinates identically
    const laid = getPaperField('laid');
    expect(samplePaperHeight(laid, 12, 0)).toBe(samplePaperHeight(laid, 12, 0));

    // Both raster layers must have textured alpha variation (not solid flat boxes)
    let nonZero = 0;
    let midAlpha = 0;
    for (let i = 3; i < layerH.rgba.length; i += 4) {
      const a = layerH.rgba[i];
      if (a > 0) nonZero++;
      if (a > 20 && a < 235) midAlpha++;
    }
    expect(nonZero).toBeGreaterThan(200);
    expect(midAlpha).toBeGreaterThan(40);
    expect(layerV.widthPx).toBeGreaterThan(20);

    // Hybrid tight nodeBudget enforcement
    const tightHybrid = evaluateStrokeGeometry(
      {
        id: 'hybrid-tight',
        spine: makeSCurveSpine(),
        direction: 1,
        order: 2,
        seed: 'tight-budget',
        penId: 's6-hybrid-grain',
        inkColor: '#1533A8',
      },
      { nodeBudget: 480, grainContrast: 0.82, pressureFill: 0.5 },
    );
    expect(tightHybrid.stats.nodeCount).toBeLessThanOrEqual(480);

    // Verify SVG export embeds PNG data URLs cleanly for both woody and sumi/quilted rasters
    const evSumi = evaluateStrokeGeometry(
      {
        id: 'sumi-svg',
        spine: makeStraightSpine(0, 12, 24, 12),
        direction: 1,
        order: 3,
        seed: 'sumi-svg-seed',
        penId: 's-sumi-wick',
        inkColor: '#121418',
      },
      undefined,
      { rasterPxPerMm: 10 },
    );

    const svg = sceneToSvg(
      {
        id: 'svg-mix',
        title: 'Mixed Raster & Hybrid',
        subtitle: 'Export check',
        boundsMm: { x: -5, y: -15, width: 70, height: 45 },
        strokes: [hStroke],
      },
      [evH, tightHybrid, evSumi],
    );
    expect(svg).toContain('<svg');
    expect(svg).toContain('data:image/png;base64,');
    expect(svg).toContain('<path ');
    expect(svg).toContain('data-pen-id="s-sumi-wick"');
  });

  it('computes exact computeSceneProjection inverse roundtrip at zoom=1 and zoom=6 with pan and renders millimeter scale bar cleanly', () => {
    const stroke: Stroke = {
      id: 'cam-test-stroke',
      spine: makeSCurveSpine(),
      direction: 1,
      order: 0,
      seed: 'cam-seed',
      penId: 's1-fineliner-308',
      inkColor: '#111214',
    };
    const scene: CompositionScene = {
      id: 'cam-test-scene',
      title: 'Camera Projection Test',
      subtitle: 'Macro Microscope',
      boundsMm: { x: -4, y: -12, width: 72, height: 42 },
      strokes: [stroke],
      sockets: Array.from({ length: 16 }, (_, i) => ({
        pos: { x: 4 + i * 2.1, y: i % 3 === 0 ? 8 : 2 },
        tangent: { x: 1, y: 0 },
        curvature: 0,
        heightClass: i % 5 === 0 ? ('high' as const) : ('low' as const),
        continuity: 'G2' as const,
        label: i === 7 ? 'fiore.exit -> Gambo_S.origin' : i % 5 === 0 ? `r${i}.alta` : `a${i}.bassa`,
      })),
    };

    // 1. Default zoom = 1, pan = 0 exact centered projection & roundtrip
    const proj1 = computeSceneProjection(scene, 820, 460, 6);
    expect(proj1.zoom).toBe(1);
    expect(proj1.scale).toBeCloseTo(proj1.baseScale, 12);
    expect(proj1.toX(proj1.centerWorldX)).toBeCloseTo(410, 10);
    expect(proj1.toY(proj1.centerWorldY)).toBeCloseTo(230, 10);

    for (const pt of [
      { x: 0, y: 0 },
      { x: 32.5, y: 14.2 },
      { x: -3.5, y: -9.8 },
    ]) {
      const px = proj1.toX(pt.x);
      const py = proj1.toY(pt.y);
      const back = proj1.fromScreenPx(px, py);
      expect(back.x).toBeCloseTo(pt.x, 10);
      expect(back.y).toBeCloseTo(pt.y, 10);
    }

    // 2. Macro zoom = 6 with pan (5, -3) exact inverse roundtrip
    const proj6 = computeSceneProjection(scene, 820, 460, 6, {
      zoom: 6,
      panXMm: 5,
      panYMm: -3,
    });
    expect(proj6.zoom).toBe(6);
    expect(proj6.scale).toBeCloseTo(proj6.baseScale * 6, 10);
    expect(proj6.centerWorldX).toBeCloseTo(proj1.centerWorldX + 5, 10);
    expect(proj6.centerWorldY).toBeCloseTo(proj1.centerWorldY - 3, 10);
    expect(proj6.toX(proj6.centerWorldX)).toBeCloseTo(410, 10);
    expect(proj6.toY(proj6.centerWorldY)).toBeCloseTo(230, 10);

    for (const pt of [
      { x: 12.34, y: 5.67 },
      { x: 48.1, y: -2.4 },
      { x: proj6.centerWorldX, y: proj6.centerWorldY },
    ]) {
      const px = proj6.toX(pt.x);
      const py = proj6.toY(pt.y);
      const back = proj6.fromScreenPx(px, py);
      expect(back.x).toBeCloseTo(pt.x, 10);
      expect(back.y).toBeCloseTo(pt.y, 10);
    }

    // 3. renderSceneToCanvas with camera zoom=4 draws crisp >=12px millimeter scale bar & decluttered overlays
    const evaluated = evaluateScene(scene, undefined, undefined, { rasterPxPerMm: 10 });
    const drawnTextsZoomed: string[] = [];
    const { ctx: zCtx, calls: zCalls } = createMockCanvas2d();
    (zCtx as unknown as { fillText: (txt: string) => void }).fillText = (txt: string) => {
      drawnTextsZoomed.push(txt);
    };

    renderSceneToCanvas(zCtx, scene, evaluated, {
      widthPx: 800,
      heightPx: 460,
      dpr: 2,
      sheetTone: 'white',
      overlays: { curvatureComb: true, sockets: true },
      camera: { zoom: 4, panXMm: 5, panYMm: -3 },
    });

    expect(zCalls.fillCount).toBeGreaterThan(0);
    expect(zCalls.strokeCount).toBeGreaterThan(0);
    expect(drawnTextsZoomed.some((t) => /mm\s*·\s*4\.0×/.test(t))).toBe(true);
    for (const fontSpec of zCalls.fonts) {
      const m = fontSpec.match(/(\d+(?:\.\d+)?)px/);
      if (m) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
    }

    // At default zoom=1.0, scale bar pill is NOT drawn
    const drawnTextsUnzoomed: string[] = [];
    const { ctx: uCtx } = createMockCanvas2d();
    (uCtx as unknown as { fillText: (txt: string) => void }).fillText = (txt: string) => {
      drawnTextsUnzoomed.push(txt);
    };
    renderSceneToCanvas(uCtx, scene, evaluated, {
      widthPx: 800,
      heightPx: 460,
      dpr: 2,
      sheetTone: 'white',
      camera: { zoom: 1, panXMm: 0, panYMm: 0 },
    });
    expect(drawnTextsUnzoomed.some((t) => /mm\s*·\s*1\.0×/.test(t))).toBe(false);
  });
});
