import type { RasterStampLayer } from '../../src/core/types';

/**
 * Measuring tools for a wash laid along a straight horizontal stroke on y = 0 (the Woody wet
 * tests). They read the finished raster, the same pixels Gio sees.
 */

export interface BandMean {
  /** Mean coverage (alpha, 0..1). */
  alpha: number;
  /** Mean optical density: alpha x darkness. */
  density: number;
  count: number;
}

/** Mean coverage and density of the pixels with `x0 <= x <= x1` and `lo <= |y| <= hi` (mm). */
export function bandMean(
  layer: RasterStampLayer,
  x0: number,
  x1: number,
  lo: number,
  hi: number,
): BandMean {
  const topMm = layer.boundsMm.y + layer.boundsMm.height;
  const invPx = 1 / layer.pxPerMm;
  let alpha = 0;
  let density = 0;
  let count = 0;
  for (let py = 0; py < layer.heightPx; py++) {
    const absY = Math.abs(topMm - (py + 0.5) * invPx);
    if (absY < lo || absY > hi) continue;
    for (let px = 0; px < layer.widthPx; px++) {
      const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
      if (xMm < x0 || xMm > x1) continue;
      const idx = (py * layer.widthPx + px) * 4;
      const a = layer.rgba[idx + 3] / 255;
      const lum =
        (0.2126 * layer.rgba[idx] + 0.7152 * layer.rgba[idx + 1] + 0.0722 * layer.rgba[idx + 2]) /
        255;
      alpha += a;
      density += a * (1 - lum);
      count++;
    }
  }
  return {
    alpha: alpha / Math.max(1, count),
    density: density / Math.max(1, count),
    count,
  };
}

export interface WetEdgeProfile {
  /** Mean distance (mm) of the upper and lower wash boundary from the stroke axis. */
  upperMean: number;
  lowerMean: number;
  /** How much each boundary wanders along the stroke (standard deviation, mm). */
  upperStd: number;
  lowerStd: number;
  /** Mean |upper - lower| per column (mm): 0 would be a mirrored, mechanical outline. */
  bankAsymmetry: number;
  /** 90th percentile of the distance (mm) over which the wash goes from visible to nothing. */
  falloffP90: number;
}

/**
 * Walks every pixel column with `x0 <= x <= x1` and finds where the mark ends above and below
 * the axis. "Visible" is alpha > 0.15, "nothing" is alpha <= 0.02.
 */
export function wetEdgeProfile(layer: RasterStampLayer, x0: number, x1: number): WetEdgeProfile {
  const topMm = layer.boundsMm.y + layer.boundsMm.height;
  const invPx = 1 / layer.pxPerMm;
  const upper: number[] = [];
  const lower: number[] = [];
  const falloff: number[] = [];
  for (let px = 0; px < layer.widthPx; px++) {
    const xMm = layer.boundsMm.x + (px + 0.5) * invPx;
    if (xMm < x0 || xMm > x1) continue;
    let upVisible = NaN;
    let upFaint = NaN;
    let lowVisible = NaN;
    let lowFaint = NaN;
    for (let py = 0; py < layer.heightPx; py++) {
      const yMm = topMm - (py + 0.5) * invPx;
      const a = layer.rgba[(py * layer.widthPx + px) * 4 + 3] / 255;
      if (a > 0.02) {
        if (Number.isNaN(upFaint)) upFaint = yMm;
        lowFaint = yMm;
      }
      if (a > 0.15) {
        if (Number.isNaN(upVisible)) upVisible = yMm;
        lowVisible = yMm;
      }
    }
    if (Number.isNaN(upVisible)) continue;
    upper.push(upVisible);
    lower.push(-lowVisible);
    falloff.push(upFaint - upVisible, lowVisible - lowFaint);
  }
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
  const std = (v: number[]) => {
    const m = mean(v);
    return Math.sqrt(mean(v.map((x) => (x - m) * (x - m))));
  };
  const sorted = [...falloff].sort((a, b) => a - b);
  return {
    upperMean: mean(upper),
    lowerMean: mean(lower),
    upperStd: std(upper),
    lowerStd: std(lower),
    bankAsymmetry: mean(upper.map((u, i) => Math.abs(u - lower[i]))),
    falloffP90: sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.9)] : 0,
  };
}
