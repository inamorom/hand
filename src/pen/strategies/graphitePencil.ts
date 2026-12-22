import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm } from '../dynamics';
import { getPaperField, getPaperPhysicalProps, samplePaperHeight } from '../paper';
import { parseInkColorRgb } from '../pigment';
import { resolvePaperTileScaleMm } from './woodyWax';

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

function sampleBufBilinear(
  buf: Float32Array,
  w: number,
  h: number,
  fx: number,
  fy: number,
): number {
  if (fx < 0 || fy < 0 || fx > w - 1 || fy > h - 1) return 0;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * w;
  const r1 = y1 * w;
  const top = buf[r0 + x0] + (buf[r0 + x1] - buf[r0 + x0]) * tx;
  const bot = buf[r1 + x0] + (buf[r1 + x1] - buf[r1 + x0]) * tx;
  return top + (bot - top) * ty;
}

/**
 * `s-graphite-pencil` — Soft 4B/6B Graphite Pencil on Laid / Cartridge Sketch Paper:
 * - Asymmetric conical graphite tip: firm crisp dark core edge on one side (`latNorm ~ -0.44`)
 *   tapering smoothly into a crisp powdery tilted side bevel catching laid wire ridges & sketch tooth.
 * - Arc-length separated multi-pass graphite buildup (cross-hatching darkens smoothly with zero
 *   false curve blobs) + directional crystalline graphite flake drag.
 * - Subtle cool silvery metallic graphite luster on burnished high-pressure peaks (`blendMode: 'multiply'`).
 */
export function generateGraphitePencilStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
  pxPerMm = 14,
): {
  rasterLayers: RasterStampLayer[];
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  const n = kinematics.length;
  if (n === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const seedNum = hashSeed(seed);
  const [baseR, baseG, baseB] = parseInkColorRgb(inkColor || params.defaultInkColor);
  const dragAmount = clamp(finiteOr(params.smudgeAmount, 0.24), 0, 4.0);

  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const halfWidths = new Float64Array(n);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.4;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const rawW = finiteOr(computeStrokeWidthMm(k, params), 1.15);
    // Low pen elevation widens the tilted conical graphite bevel naturally
    const bevelTiltGain = 1 + 0.42 * clamp01(1.15 - finiteOr(k.tilt, 1.0));
    const hw = clamp(Math.max(0.16, 0.5 * rawW * bevelTiltGain), 0.16, 30);
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
    rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

    const reach = hw * 1.12;
    if (k.pos.x - reach < minX) minX = k.pos.x - reach;
    if (k.pos.y - reach < minY) minY = k.pos.y - reach;
    if (k.pos.x + reach > maxX) maxX = k.pos.x + reach;
    if (k.pos.y + reach > maxY) maxY = k.pos.y + reach;
  }

  const padMm = clamp(
    Math.max(0.95, maxHalfW * 0.45 + 0.65 + Math.min(dragAmount, 4.0) * 0.65),
    0.95,
    26,
  );
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(finiteOr(pxPerMm, 14), 4, 32);
  const maxDimPx = 2200;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm),
    );
    effPxPerMm = Math.max(0.5, effPxPerMm * scaleDown);
  }

  const widthPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawWidth * effPxPerMm)));
  const heightPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawHeight * effPxPerMm)));
  const invPxPerMm = 1 / effPxPerMm;
  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };
  const topMm = boundsMm.y + boundsMm.height;
  const nPx = widthPx * heightPx;

  const maxExposure = new Float32Array(nPx);
  const coreFocusBuf = new Float32Array(nPx);
  const curPassMax = new Float32Array(nPx);
  const curPassPeakArc = new Float32Array(nPx);
  curPassPeakArc.fill(-1e9);
  const curPassLastArc = new Float32Array(nPx);
  curPassLastArc.fill(-1e9);
  const priorPassesExposure = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);
  const bestTanX = new Float32Array(nPx);
  const bestTanY = new Float32Array(nPx);
  const bestLatMm = new Float32Array(nPx);
  const bestArc = new Float32Array(nPx);

  const segCount = Math.max(1, n - 1);

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, n - 1)];
    const segMaxR = Math.max(r0, r1) * 1.1 + 0.14;

    const px0 = clamp(
      Math.floor((Math.min(k0.pos.x, k1.pos.x) - segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1,
    );
    const px1 = clamp(
      Math.ceil((Math.max(k0.pos.x, k1.pos.x) + segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1,
    );
    const py0 = clamp(
      Math.floor((topMm - (Math.max(k0.pos.y, k1.pos.y) + segMaxR)) * effPxPerMm),
      0,
      heightPx - 1,
    );
    const py1 = clamp(
      Math.ceil((topMm - (Math.min(k0.pos.y, k1.pos.y) - segMaxR)) * effPxPerMm),
      0,
      heightPx - 1,
    );

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
            : 0;
        const cx = k0.pos.x + t * dx;
        const cy = k0.pos.y + t * dy;
        const ox = xMm - cx;
        const oy = yMm - cy;
        const r = Math.max(0.08, r0 + (r1 - r0) * t);
        const distSq = ox * ox + oy * oy;
        const maxDist = r * 1.08;
        if (distSq > maxDist * maxDist) continue;

        let nx = k0.normal.x + (k1.normal.x - k0.normal.x) * t;
        let ny = k0.normal.y + (k1.normal.y - k0.normal.y) * t;
        const nLen = Math.hypot(nx, ny);
        if (nLen > 1e-6) {
          nx /= nLen;
          ny /= nLen;
        } else {
          nx = 0;
          ny = 1;
        }

        const latSigned = ox * nx + oy * ny;
        const latNorm = latSigned / r;
        if (Math.abs(latNorm) > 1.06) continue;

        // Asymmetric conical 4B/6B graphite lead profile:
        // Crisp dark tip edge near latNorm = -0.44, falling into a lush powdery side bevel toward +1.0
        const tipCore = Math.exp(-Math.pow((latNorm + 0.44) / 0.34, 2));
        let bevelProfile: number;
        if (latNorm < -0.44) {
          // Firm crisp lead shoulder on tip side
          bevelProfile = 1 - smoothstep(-0.44, -1.03, latNorm);
        } else {
          // Powdery tilted graphite cone bevel feathering gently across paper tooth ridges
          const uBevel = clamp01((latNorm + 0.44) / 1.48);
          bevelProfile = Math.pow(1 - uBevel, 1.18) * 0.9 + 0.24 * tipCore;
        }
        const crown = clamp01(Math.max(bevelProfile, tipCore * 0.98));
        if (crown <= 0.004) continue;

        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;
        const sCurr = k0.s + (k1.s - k0.s) * t;
        const speedMod = clamp(1.08 - 0.14 * speed, 0.72, 1.18);
        const exposure = crown * (0.2 + 0.88 * pressure) * speedMod;

        const idx = rowOff + px;
        const sepThreshold = Math.max(3.2, r * 1.6);
        const reenterGap = Math.max(1.0, r * 0.48);

        if (curPassPeakArc[idx] < -1e8) {
          curPassMax[idx] = exposure;
          curPassPeakArc[idx] = sCurr;
          curPassLastArc[idx] = sCurr;
        } else {
          const arcFromPeak = Math.abs(sCurr - curPassPeakArc[idx]);
          const arcGap = Math.abs(sCurr - curPassLastArc[idx]);
          if (arcFromPeak > sepThreshold && (arcGap > reenterGap || arcFromPeak > sepThreshold * 1.6)) {
            priorPassesExposure[idx] += curPassMax[idx];
            curPassMax[idx] = exposure;
            curPassPeakArc[idx] = sCurr;
          } else if (exposure > curPassMax[idx]) {
            curPassMax[idx] = exposure;
            curPassPeakArc[idx] = sCurr;
          }
          curPassLastArc[idx] = sCurr;
        }

        if (exposure > maxExposure[idx]) {
          maxExposure[idx] = exposure;
          coreFocusBuf[idx] = tipCore;
          bestPressure[idx] = pressure;
          bestTanX[idx] = ny;
          bestTanY[idx] = -nx;
          bestLatMm[idx] = latSigned;
          bestArc[idx] = sCurr;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const rawGrain = finiteOr(params.grainContrast, 0.76);
  const clampedGrain = clamp(rawGrain > 0 ? rawGrain : 0.76, 0.05, 3.5);
  const effectiveContrast = clamp(
    clampedGrain * (0.5 + 0.65 * paperProps.roughness),
    0.1,
    3.8,
  );
  const rawFill = finiteOr(params.pressureFill, 0.58);
  const pressureFill = clamp(rawFill > 0 ? rawFill : 0.58, 0, 2.5);

  const paperH = new Float32Array(nPx);
  const rawGraphite = new Float32Array(nPx);
  const streakBuf = new Float32Array(nPx);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      paperH[idx] = h;

      const baseExp = maxExposure[idx];
      if (baseExp <= 0.004) continue;

      const revisit = Math.max(0, priorPassesExposure[idx] + curPassMax[idx] - baseExp);
      const revisitBoost = Math.min(0.5, revisit * 0.55);
      const tipCore = coreFocusBuf[idx];

      // Crisp crystalline graphite tip striations & fine Ingres/sketch micro-tooth pits
      const streak = fbm2D(bestLatMm[idx] * 9.6, bestArc[idx] * 0.36, seedNum + 313, 3);
      const microFlake = fbm2D(xMm * 6.8, yMm * 6.8, seedNum + 787, 2);
      const fineGrit = 0.5 + 0.5 * fbm2D(xMm * 13.5, yMm * 13.5, seedNum + 1423, 2);
      streakBuf[idx] = streak;

      const effExp = clamp01((baseExp + revisitBoost) * (0.82 + 0.34 * (0.5 + 0.5 * streak)));
      // Core edge cuts firmer into tooth while powdery side bevel skims crisp laid/sketch ridges
      const toothH = clamp01(h * 0.88 + fineGrit * 0.12);
      const toothRes =
        Math.pow(Math.max(0, 1 - toothH), 1.04) *
        (0.42 + 0.74 * effectiveContrast) *
        (1.08 - 0.34 * tipCore);
      const drive =
        effExp * (0.48 + 0.82 * pressureFill + 0.24 * tipCore) + revisitBoost * 0.32;
      const contact = drive - toothRes + microFlake * 0.058;

      const edgeEnv = smoothstep(0.015, 0.14, baseExp);
      rawGraphite[idx] = clamp01(smoothstep(-0.04, 0.2, contact) * edgeEnv * 0.94);
    }
  }

  // Directional crystalline graphite flake drag / blending stump smear
  const finalGraphite = new Float32Array(nPx);
  if (dragAmount > 0.01) {
    const tapDists = [0.08, 0.19, 0.34];
    const tapW = [0.5, 0.32, 0.18];
    const reachScale = clamp(0.65 + 0.75 * dragAmount, 0.65, 3.65);
    const extraBreakSmear = clamp01((dragAmount - 1) * 0.28);
    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const rawG = rawGraphite[idx];
        const baseExp = maxExposure[idx];
        if (baseExp <= 0.004 && rawG <= 0.002 && extraBreakSmear <= 0) continue;

        const upX = -bestTanX[idx] * effPxPerMm;
        const upY = bestTanY[idx] * effPxPerMm;
        const hHere = paperH[idx];
        let carry = 0;
        for (let k = 0; k < tapDists.length; k++) {
          const dMm = tapDists[k] * reachScale;
          const upG = sampleBufBilinear(
            rawGraphite,
            widthPx,
            heightPx,
            px + upX * dMm,
            py + upY * dMm,
          );
          if (upG <= 0.01) continue;
          const upH = sampleBufBilinear(
            paperH,
            widthPx,
            heightPx,
            px + upX * dMm,
            py + upY * dMm,
          );
          carry += upG * tapW[k] * clamp01((upH - hHere) * 2.1 + 0.2);
        }
        const gate = Math.max(smoothstep(0.02, 0.18, baseExp), extraBreakSmear);
        finalGraphite[idx] = clamp01(
          rawG + carry * Math.min(dragAmount, 3.4) * 0.62 * gate * (1 - rawG * 0.55),
        );
      }
    }
  } else {
    finalGraphite.set(rawGraphite);
  }

  const rgba = new Uint8ClampedArray(nPx * 4);
  for (let py = 0; py < heightPx; py++) {
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const alpha = finalGraphite[idx];
      if (alpha <= 0.004) continue;

      const h = paperH[idx];
      const press = bestPressure[idx];
      const tipCore = coreFocusBuf[idx];
      const streak = streakBuf[idx];

      // Deep velvety 6B graphite base in core edge, softer slate-gray on airy bevel
      const coreDarken = clamp01(tipCore * 0.45 + smoothstep(0.55, 0.94, alpha) * 0.42);
      let r = baseR * (1 - 0.34 * coreDarken);
      let g = baseG * (1 - 0.33 * coreDarken);
      let b = baseB * (1 - 0.3 * coreDarken);

      // Subtle cool silvery metallic graphite sheen on burnished pressed peaks
      const burnishSheen =
        smoothstep(0.58, 0.92, alpha) *
        smoothstep(0.52, 0.9, h) *
        smoothstep(0.42, 0.9, press) *
        (0.55 + 0.45 * smoothstep(-0.1, 0.65, streak));
      r = lerp(r, Math.max(r, 92), burnishSheen * 0.36);
      g = lerp(g, Math.max(g, 96), burnishSheen * 0.38);
      b = lerp(b, Math.max(b, 106), burnishSheen * 0.42);

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(r), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(g), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(b), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(clamp01(alpha) * 255), 0, 255);
    }
  }

  return {
    rasterLayers: [
      {
        boundsMm,
        widthPx,
        heightPx,
        pxPerMm: effPxPerMm,
        rgba,
        kind: 'graphite-pencil',
        blendMode: 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
