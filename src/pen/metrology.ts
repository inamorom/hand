import { polygonSignedArea } from '../core/geometry';
import type {
  EvaluatedStroke,
  RasterStampLayer,
  StrokeMetrology,
  Vec2,
  VectorContour,
} from '../core/types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function contourNetArea(contour: VectorContour): number {
  let area = 0;
  for (let r = 0; r < contour.rings.length; r++) {
    const ring = contour.rings[r];
    if (ring.length >= 3) {
      area += polygonSignedArea(ring);
    }
  }
  return Math.max(0, area);
}

/**
 * Computes exact pixel-level coverage inside the physical stroke footprint for
 * raster stamp layers (fraction of stroke-footprint pixels with alpha > 24).
 */
function computeRasterFootprintCoverage(
  layers: RasterStampLayer[],
  centers: Vec2[],
  halfWidths: Float64Array,
  envelopeAreaMm2: number
): number {
  let totalFootprintPx = 0;
  let totalPaintedPx = 0;

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    const wPx = layer.widthPx | 0;
    const hPx = layer.heightPx | 0;
    const pxPerMm = layer.pxPerMm;
    if (wPx <= 0 || hPx <= 0 || !Number.isFinite(pxPerMm) || pxPerMm <= 0) {
      continue;
    }

    const totalPixels = wPx * hPx;
    if (centers.length === 0) {
      // Fallback when no spine samples are available: use painted count / expected area
      let painted = 0;
      for (let i = 3; i < layer.rgba.length; i += 4) {
        if (layer.rgba[i] > 24) painted++;
      }
      const denom = Math.max(1, envelopeAreaMm2 * pxPerMm * pxPerMm);
      totalPaintedPx += painted;
      totalFootprintPx += denom;
      continue;
    }

    // Subsample stride only if a giant canvas (> 360k px) is ever passed
    const stride = totalPixels > 360_000 ? 2 : 1;
    const gridW = Math.ceil(wPx / stride);
    const gridH = Math.ceil(hPx / stride);
    const mask = new Uint8Array(gridW * gridH);

    const originX = layer.boundsMm.x;
    const topY = layer.boundsMm.y + layer.boundsMm.height;
    const invPxPerMm = 1 / pxPerMm;

    const segCount = Math.max(1, centers.length - 1);
    for (let s = 0; s < segCount; s++) {
      const a = centers[s];
      const b = centers[Math.min(centers.length - 1, s + 1)];
      const ra = Math.max(0.05, halfWidths[s] || 0.2);
      const rb = Math.max(
        0.05,
        halfWidths[Math.min(halfWidths.length - 1, s + 1)] || ra
      );
      const maxR = Math.max(ra, rb);

      const minXMm = Math.min(a.x, b.x) - maxR;
      const maxXMm = Math.max(a.x, b.x) + maxR;
      const minYMm = Math.min(a.y, b.y) - maxR;
      const maxYMm = Math.max(a.y, b.y) + maxR;

      const gx0 = clamp(
        Math.floor(((minXMm - originX) * pxPerMm) / stride),
        0,
        gridW - 1
      );
      const gx1 = clamp(
        Math.ceil(((maxXMm - originX) * pxPerMm) / stride),
        0,
        gridW - 1
      );
      // Raster row 0 corresponds to topY (y-up -> raster y-down)
      const gy0 = clamp(
        Math.floor(((topY - maxYMm) * pxPerMm) / stride),
        0,
        gridH - 1
      );
      const gy1 = clamp(
        Math.ceil(((topY - minYMm) * pxPerMm) / stride),
        0,
        gridH - 1
      );

      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abLen2 = abx * abx + aby * aby;

      for (let gy = gy0; gy <= gy1; gy++) {
        const py = gy * stride;
        const yMm = topY - (py + 0.5) * invPxPerMm;
        const rowOff = gy * gridW;
        for (let gx = gx0; gx <= gx1; gx++) {
          if (mask[rowOff + gx]) continue;
          const px = gx * stride;
          const xMm = originX + (px + 0.5) * invPxPerMm;
          let t = 0;
          if (abLen2 > 1e-9) {
            t = clamp(((xMm - a.x) * abx + (yMm - a.y) * aby) / abLen2, 0, 1);
          }
          const cx = a.x + abx * t;
          const cy = a.y + aby * t;
          const r = ra + (rb - ra) * t;
          const dx = xMm - cx;
          const dy = yMm - cy;
          if (dx * dx + dy * dy <= r * r) {
            mask[rowOff + gx] = 1;
          }
        }
      }
    }

    for (let gy = 0; gy < gridH; gy++) {
      const py = gy * stride;
      if (py >= hPx) continue;
      const rowOff = gy * gridW;
      const imgRowOff = py * wPx;
      for (let gx = 0; gx < gridW; gx++) {
        if (!mask[rowOff + gx]) continue;
        const px = gx * stride;
        if (px >= wPx) continue;
        totalFootprintPx++;
        const alphaIdx = (imgRowOff + px) * 4 + 3;
        if (alphaIdx < layer.rgba.length && layer.rgba[alphaIdx] > 24) {
          totalPaintedPx++;
        }
      }
    }
  }

  if (totalFootprintPx <= 0) return 0;
  return clamp(totalPaintedPx / totalFootprintPx, 0, 1);
}

/**
 * Performs physical stroke metrology matching Segno `A1-03-profilo.md` §5:
 * - Width statistics (`meanWidthMm`, `stdWidthMm`, `minWidthMm`, `maxWidthMm`)
 * - Line-Edge Roughness RMS (`edgeRoughnessRmsMm`) as RMS radial deviation from
 *   a 5-tap smoothed local width envelope
 * - Ink `coverageFraction` (painted pixel ratio alpha > 24 inside stroke footprint
 *   for raster layers; contour-to-envelope fill ratio for vector/hybrid layers)
 * - Geometry & performance counters (`foldClampCount`, `nodeCount`, `contourCount`,
 *   `holeCount`, `lengthMm`, `computeMs`)
 */
export function analyzeEvaluatedStroke(ev: EvaluatedStroke): StrokeMetrology {
  const m = Math.min(ev.leftEdge.length, ev.rightEdge.length);
  const hasMatchingSamples = ev.samples.length === m && m > 0;
  const hasMatchingKin = ev.kinematics.length === m && m > 0;

  const widths = new Float64Array(m);
  const rLeft = new Float64Array(m);
  const rRight = new Float64Array(m);
  const centers: Vec2[] = new Array(m);
  const halfWidths = new Float64Array(m);

  let minWidthMm = m > 0 ? Infinity : 0;
  let maxWidthMm = 0;
  let sumW = 0;

  for (let i = 0; i < m; i++) {
    const L = ev.leftEdge[i];
    const R = ev.rightEdge[i];
    const w = Math.hypot(L.x - R.x, L.y - R.y);
    const safeW = Number.isFinite(w) ? w : 0;
    widths[i] = safeW;
    halfWidths[i] = safeW * 0.5;

    if (safeW < minWidthMm) minWidthMm = safeW;
    if (safeW > maxWidthMm) maxWidthMm = safeW;
    sumW += safeW;

    const center: Vec2 = hasMatchingSamples
      ? ev.samples[i].pos
      : hasMatchingKin
        ? ev.kinematics[i].pos
        : { x: 0.5 * (L.x + R.x), y: 0.5 * (L.y + R.y) };
    centers[i] = center;

    if (hasMatchingSamples || hasMatchingKin) {
      rLeft[i] = Math.hypot(L.x - center.x, L.y - center.y);
      rRight[i] = Math.hypot(R.x - center.x, R.y - center.y);
    } else {
      rLeft[i] = safeW * 0.5;
      rRight[i] = safeW * 0.5;
    }
  }

  const meanWidthMm = m > 0 ? sumW / m : 0;

  let varSum = 0;
  for (let i = 0; i < m; i++) {
    const d = widths[i] - meanWidthMm;
    varSum += d * d;
  }
  const stdWidthMm = m > 0 ? Math.sqrt(varSum / m) : 0;

  // Line-Edge Roughness RMS: radial deviation from 5-tap uniform moving-average local envelope
  let edgeRoughnessRmsMm = 0;
  if (m >= 3) {
    const startIdx = m >= 5 ? 2 : 0;
    const endIdx = m >= 5 ? m - 3 : m - 1;
    let sqErrSum = 0;
    let count = 0;

    for (let i = startIdx; i <= endIdx; i++) {
      let avgL = 0;
      let avgR = 0;
      let taps = 0;
      for (let d = -2; d <= 2; d++) {
        const idx = clamp(i + d, 0, m - 1);
        avgL += rLeft[idx];
        avgR += rRight[idx];
        taps++;
      }
      avgL /= taps;
      avgR /= taps;

      const devL = rLeft[i] - avgL;
      const devR = rRight[i] - avgR;
      sqErrSum += devL * devL + devR * devR;
      count += 2;
    }
    edgeRoughnessRmsMm = count > 0 ? Math.sqrt(sqErrSum / count) : 0;
  }

  // Swept envelope area (mm^2) across left/right edges
  let envelopeAreaMm2 = 0;
  if (m === 1) {
    envelopeAreaMm2 = Math.PI * halfWidths[0] * halfWidths[0];
  } else if (m >= 2) {
    for (let i = 0; i < m - 1; i++) {
      const ds = hasMatchingSamples
        ? Math.max(0, ev.samples[i + 1].s - ev.samples[i].s)
        : Math.hypot(
            centers[i + 1].x - centers[i].x,
            centers[i + 1].y - centers[i].y
          );
      envelopeAreaMm2 += 0.5 * (widths[i] + widths[i + 1]) * ds;
    }
    // Include nominal semicircular cap allowance at both stroke ends
    envelopeAreaMm2 +=
      0.5 *
      Math.PI *
      (halfWidths[0] * halfWidths[0] + halfWidths[m - 1] * halfWidths[m - 1]);
  }

  // Geometry counts directly verified from contours
  let nodeCount = 0;
  let holeCount = 0;
  for (let c = 0; c < ev.contours.length; c++) {
    const rings = ev.contours[c].rings;
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      nodeCount += ring.length;
      if (ring.length >= 3 && polygonSignedArea(ring) < -1e-6) {
        holeCount++;
      }
    }
  }
  if (nodeCount === 0 && ev.stats?.nodeCount > 0 && ev.contours.length === 0) {
    nodeCount = ev.stats.nodeCount;
  }

  // Coverage fraction
  let coverageFraction = 0;
  if (ev.rasterLayers.length > 0) {
    coverageFraction = computeRasterFootprintCoverage(
      ev.rasterLayers,
      centers,
      halfWidths,
      envelopeAreaMm2
    );
  } else if (ev.contours.length > 0 && envelopeAreaMm2 > 1e-6) {
    // Select primary body contour(s) so auxiliary halos/shading overlays don't inflate coverage
    const primaryRoles = new Set([
      'core',
      'ribbon',
      'bristle',
      'broad-nib',
      'pointed-flex',
      'architect-base',
      'skeletal',
      'hybrid-grain',
      'contour',
      'pass-0',
      'ruling-pen',
    ]);
    const primaryContours = ev.contours.filter(
      (c) => c.role && primaryRoles.has(c.role)
    );
    const chosen =
      primaryContours.length > 0 ? primaryContours : [ev.contours[0]];

    let netArea = 0;
    for (let i = 0; i < chosen.length; i++) {
      netArea += contourNetArea(chosen[i]);
    }
    coverageFraction = clamp(netArea / envelopeAreaMm2, 0, 1);
  }

  const lengthMm =
    Number.isFinite(ev.stats?.lengthMm) && ev.stats.lengthMm > 0
      ? ev.stats.lengthMm
      : ev.samples.length > 0
        ? ev.samples[ev.samples.length - 1].s
        : 0;

  return {
    lengthMm,
    meanWidthMm,
    stdWidthMm,
    minWidthMm: Number.isFinite(minWidthMm) ? minWidthMm : 0,
    maxWidthMm,
    edgeRoughnessRmsMm,
    coverageFraction,
    foldClampCount: ev.foldClamps.length,
    nodeCount,
    contourCount: ev.contours.length,
    holeCount,
    computeMs: Number.isFinite(ev.stats?.computeMs) ? ev.stats.computeMs : 0,
  };
}
