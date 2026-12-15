import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm, getEnvelopeTiltScale } from '../dynamics';
import { getPaperField, getPaperPhysicalProps, samplePaperHeight } from '../paper';
import {
  deepenPigmentKM,
  glazeOverPaperKM,
  PAPER_SHEET_TONES,
  parseInkColorRgb,
} from '../pigment';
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
 * Simulates water-activated STABILO woody 880/405 strokes with continuous
 * water activation (`wetWaterAmount: 0..3` and optional per-sample `sample.wetness`):
 * - `0.0`: pure dry Rudolf smeared wax crayon catching paper crests
 * - `0.3..0.7` with low `edgeDarkening` (~0.22): authentic STABILO Woody 3-in-1 wash —
 *   visible dry wax crayon ghost underneath soft feathered watercolor washes (zero dark outline)
 * - high `edgeDarkening` (~0.78+): Curtis-inspired watercolor wash + gritty crest wax resist +
 *   subpixel 2-pass Chamfer EDT Kubelka-Munk coffee-ring perimeter backrun +
 *   flocculated valley pigment settling (`1 - h`)
 */
export function generateWoodyWetStrategy(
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
  if (kinematics.length === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const seedNum = hashSeed(seed);
  const baseRgb = parseInkColorRgb(inkColor || params.defaultInkColor);
  const [baseR, baseG, baseB] = baseRgb;
  const baseWaterAmt = clamp(finiteOr(params.wetWaterAmount, 0.72), 0, 3.0);
  const hasSampleWetness = kinematics.some((k) => k.wetness !== undefined);
  let maxWaterAmt = baseWaterAmt;
  if (hasSampleWetness) {
    maxWaterAmt = 0;
    for (let i = 0; i < kinematics.length; i++) {
      const w = clamp(finiteOr(kinematics[i].wetness, baseWaterAmt), 0, 3.0);
      if (w > maxWaterAmt) maxWaterAmt = w;
    }
  }
  const edgeDark = clamp(finiteOr(params.edgeDarkening, 0.22), 0, 3.0);
  const smearAmount = clamp(finiteOr(params.waxSmearAmount, 0.44), 0, 4.0);
  const rawGrainContrast = clamp(finiteOr(params.grainContrast, 0.58), 0, 3.5);
  const pressureFill = clamp(finiteOr(params.pressureFill, 0.72), 0, 2.5);

  // Calibrated real-photo Woody wash regime when edgeDarkening is low (~0.22):
  // keeps visible dry wax crayon ghost underneath softly feathered wash with zero artificial dark ring,
  // while preserving full asymmetric K-M backrun metrics at higher edgeDarkening (>= 0.72).
  const lowEdgeWash = 1 - smoothstep(0.26, 0.62, edgeDark);
  const rimStrength =
    edgeDark < 0.72 ? Math.pow(edgeDark / 0.72, 1.75) * 0.72 : edgeDark;

  // Precompute Kubelka-Munk optical wash palette (rich luminous interior -> saturated masstone -> deep backrun)
  const isNeutralInk =
    Math.max(baseR, baseG, baseB) - Math.min(baseR, baseG, baseB) <= 6;
  const washGroundRgb = isNeutralInk
    ? PAPER_SHEET_TONES.white.rgb
    : PAPER_SHEET_TONES.cotton.rgb;
  const lightWashRgb = isNeutralInk
    ? glazeOverPaperKM(washGroundRgb, baseRgb, 0.92)
    : glazeOverPaperKM(washGroundRgb, baseRgb, 0.72);
  const midWashRgb = isNeutralInk
    ? deepenPigmentKM(baseRgb, 0.14)
    : glazeOverPaperKM(washGroundRgb, baseRgb, 1.48);
  const deepBackrunRgb = deepenPigmentKM(baseRgb, isNeutralInk ? 0.55 : 1.15);
  const dryDeepRgb = deepenPigmentKM(baseRgb, 0.65);

  const maxBloomExtra = Math.min(
    2.15,
    1 + 0.3 * Math.min(maxWaterAmt, 2.2) + 0.06 + 0.08 * lowEdgeWash * clamp01(maxWaterAmt),
  );

  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];
  const halfWidths = new Float64Array(kinematics.length);
  const sampleWater = new Float64Array(kinematics.length);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  for (let i = 0; i < kinematics.length; i++) {
    const k = kinematics[i];
    const localWater = hasSampleWetness
      ? clamp(finiteOr(k.wetness, baseWaterAmt), 0, 3.0)
      : baseWaterAmt;
    sampleWater[i] = localWater;
    const tiltScale = getEnvelopeTiltScale(k, 1.12, 1.35);
    const hw = clamp(
      Math.max(0.14, 0.5 * finiteOr(computeStrokeWidthMm(k, params), 4.6) * tiltScale),
      0.14,
      30,
    );
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    const localSpread = 1 + 0.2 * Math.min(localWater, 2.6);
    const wetHw = hw * localSpread;
    leftEdge.push(addVec(k.pos, scaleVec(k.normal, wetHw)));
    rightEdge.push(addVec(k.pos, scaleVec(k.normal, -wetHw)));

    const reach = wetHw * maxBloomExtra;
    if (k.pos.x - reach < minX) minX = k.pos.x - reach;
    if (k.pos.y - reach < minY) minY = k.pos.y - reach;
    if (k.pos.x + reach > maxX) maxX = k.pos.x + reach;
    if (k.pos.y + reach > maxY) maxY = k.pos.y + reach;
  }

  const padMm = clamp(
    Math.max(
      1.4,
      maxHalfW * 0.38 +
        1.0 +
        Math.max(0, maxWaterAmt - 1) * 2.2 +
        Math.min(smearAmount, 4.0) * 0.4,
    ),
    1.4,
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

  const nPx = widthPx * heightPx;
  const minDistNorm = new Float32Array(nPx);
  minDistNorm.fill(10);
  const bestWetR = new Float32Array(nPx);
  const bestDryNorm = new Float32Array(nPx);
  bestDryNorm.fill(10);
  const bestLatNorm = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);
  const bestSpeed = new Float32Array(nPx);
  const bestU = new Float32Array(nPx);
  const bestTanX = new Float32Array(nPx);
  const bestTanY = new Float32Array(nPx);
  const bestCurvature = new Float32Array(nPx);
  const bestWater = new Float32Array(nPx);
  bestWater.fill(baseWaterAmt);

  const segCount = Math.max(1, kinematics.length - 1);
  const topMm = boundsMm.y + boundsMm.height;
  const maxWetSpread = 1 + 0.2 * Math.min(maxWaterAmt, 2.6);
  const outerBoundScale = maxWetSpread * maxBloomExtra;

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const i1 = Math.min(i + 1, kinematics.length - 1);
    const k1 = kinematics[i1];
    const r0 = halfWidths[i];
    const r1 = halfWidths[i1];
    const w0 = sampleWater[i];
    const w1 = sampleWater[i1];
    const segMaxR = Math.max(r0, r1) * outerBoundScale + 0.25;

    const segMinX = Math.min(k0.pos.x, k1.pos.x) - segMaxR;
    const segMaxX = Math.max(k0.pos.x, k1.pos.x) + segMaxR;
    const segMinY = Math.min(k0.pos.y, k1.pos.y) - segMaxR;
    const segMaxY = Math.max(k0.pos.y, k1.pos.y) + segMaxR;

    const px0 = clamp(Math.floor((segMinX - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const px1 = clamp(Math.ceil((segMaxX - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const py0 = clamp(Math.floor((topMm - segMaxY) * effPxPerMm), 0, heightPx - 1);
    const py1 = clamp(Math.ceil((topMm - segMinY) * effPxPerMm), 0, heightPx - 1);

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOffset = py * widthPx;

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
        const r = Math.max(0.05, r0 + (r1 - r0) * t);
        const localW = w0 + (w1 - w0) * t;
        const wetR = r * (1 + 0.2 * Math.min(localW, 2.6));
        const maxReach = wetR * maxBloomExtra;
        const distSq = ox * ox + oy * oy;
        if (distSq > maxReach * maxReach) continue;

        const dist = Math.sqrt(distSq);
        const wetNorm = dist / wetR;
        const dryNorm = dist / r;

        const idx = rowOffset + px;
        if (wetNorm < minDistNorm[idx]) {
          minDistNorm[idx] = wetNorm;
          bestWetR[idx] = wetR;
          bestDryNorm[idx] = dryNorm;
          bestWater[idx] = localW;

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

          bestLatNorm[idx] = (ox * nx + oy * ny) / r;
          bestPressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
          bestSpeed[idx] = k0.speed + (k1.speed - k0.speed) * t;
          bestU[idx] = k0.u + (k1.u - k0.u) * t;
          bestCurvature[idx] = k0.curvature + (k1.curvature - k0.curvature) * t;
          bestTanX[idx] = ny;
          bestTanY[idx] = -nx;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const effectiveContrast =
    rawGrainContrast * clamp(0.45 + 0.65 * paperProps.roughness, 0.4, 1.15);

  // Pass 1: Build organically ruffled wet meniscus & raw dry wax crest layer
  const paperH = new Float32Array(nPx);
  const capFlowBuf = new Float32Array(nPx);
  const wetSignedMm = new Float32Array(nPx);
  wetSignedMm.fill(-10);
  const distInPx = new Float32Array(nPx);
  const rawWaxBuf = new Float32Array(nPx);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOffset + px;
      const baseWetNorm = minDistNorm[idx];
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      paperH[idx] = h;

      if (baseWetNorm > maxBloomExtra) continue;

      const localWaterAmt = bestWater[idx];
      const clampedWaterEdge = Math.min(localWaterAmt, 2.4);
      // World-space capillary puddle perturbation + slight valley preference
      const capFlow = fbm2D(xMm * 0.58, yMm * 0.58, seedNum + 311, 3);
      capFlowBuf[idx] = capFlow;
      const microBloom = fbm2D(xMm * 2.3, yMm * 2.3, seedNum + 709, 2);
      const valleyPull = (0.5 - h) * 0.085;
      const edgeScale =
        1 +
        clampedWaterEdge *
          (0.15 * capFlow + 0.048 * microBloom + valleyPull * paperProps.absorbency);
      const rEdge = baseWetNorm / Math.max(0.58, edgeScale);
      const signedMm = (1.0 - rEdge) * bestWetR[idx];
      wetSignedMm[idx] = signedMm;

      if (signedMm > 0) {
        distInPx[idx] = 1e6;
      }

      // Underlying dry wax crest deposition (preserves visible STABILO Woody crayon ghost under low-edge wash)
      const dryNorm = bestDryNorm[idx];
      if (dryNorm < 1.03) {
        const crown = 1 - smoothstep(0.36, 1.01, dryNorm);
        const striation =
          0.78 +
          0.34 *
            (0.5 + 0.5 * fbm1D(bestLatNorm[idx] * 8.0 + bestU[idx] * 1.1, seedNum + 131, 2));
        const speedMod = clamp(1.08 - 0.12 * bestSpeed[idx], 0.76, 1.18);
        const waxDrive =
          crown *
          (0.16 + 0.88 * bestPressure[idx]) *
          speedMod *
          striation *
          (0.46 + 0.88 * pressureFill);
        const toothRes = Math.pow(Math.max(0, 1 - h), 1.08) * (0.44 + 0.74 * effectiveContrast);
        const crumb = fbm2D(xMm * 3.8, yMm * 3.8, seedNum + 977, 2) * 0.055;
        rawWaxBuf[idx] = smoothstep(-0.04, 0.22, waxDrive - toothRes + crumb);
      }
    }
  }

  // Pass 1b: Rudolf directional wax smearing on the dry wax layer (fades cleanly as water dissolves wax)
  const drySmearedWax = new Float32Array(nPx);
  const waterDissolveRate = 0.58 - 0.16 * lowEdgeWash;
  const maxDrySmear =
    smearAmount *
    (hasSampleWetness ? 1 : Math.max(0, 1 - waterDissolveRate * Math.min(baseWaterAmt, 1.7)));
  if (maxDrySmear > 0.01) {
    const tapDistsMm = [0.1, 0.24, 0.42, 0.62];
    const tapWeights = [0.38, 0.29, 0.2, 0.13];
    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const dryNorm = bestDryNorm[idx];
        const rawW = rawWaxBuf[idx];
        if (dryNorm > 1.04 && rawW <= 0.002) continue;

        const drySmearStrength =
          smearAmount * Math.max(0, 1 - waterDissolveRate * Math.min(bestWater[idx], 1.7));
        if (drySmearStrength <= 0.01) {
          drySmearedWax[idx] = rawW;
          continue;
        }

        const tx = bestTanX[idx];
        const ty = bestTanY[idx];
        const hHere = paperH[idx];
        const upPxX = -tx * effPxPerMm;
        const upPxY = ty * effPxPerMm;
        const smearReach = clamp(0.58 + 0.75 * drySmearStrength, 0.58, 3.2);
        let carry = 0;
        for (let k = 0; k < tapDistsMm.length; k++) {
          const distMm = tapDistsMm[k] * smearReach;
          const upW = sampleBufBilinear(
            rawWaxBuf,
            widthPx,
            heightPx,
            px + upPxX * distMm,
            py + upPxY * distMm,
          );
          if (upW <= 0.01) continue;
          const upH = sampleBufBilinear(
            paperH,
            widthPx,
            heightPx,
            px + upPxX * distMm,
            py + upPxY * distMm,
          );
          const leeDrop = clamp01((upH - hHere) * 2.2 + 0.16);
          carry += upW * tapWeights[k] * leeDrop * (0.38 + 0.75 * (1 - hHere));
        }
        const edgeGate = 1 - smoothstep(0.84, 1.04, dryNorm);
        drySmearedWax[idx] = clamp01(
          rawW + carry * Math.min(drySmearStrength, 3.2) * 0.82 * edgeGate * (1 - rawW * 0.5),
        );
      }
    }
  } else {
    drySmearedWax.set(rawWaxBuf);
  }

  // Pass 2: Subpixel wet-boundary initialization & 2-pass Chamfer EDT (skipped when bone-dry)
  const maxWashPresence = smoothstep(0.01, 0.18, maxWaterAmt);
  if (maxWashPresence > 0.001) {
    const diag = Math.SQRT2;
    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        if (wetSignedMm[idx] <= 0) continue;

        const touchesOutside =
          px === 0 ||
          px === widthPx - 1 ||
          py === 0 ||
          py === heightPx - 1 ||
          wetSignedMm[idx - 1] <= 0 ||
          wetSignedMm[idx + 1] <= 0 ||
          wetSignedMm[idx - widthPx] <= 0 ||
          wetSignedMm[idx + widthPx] <= 0;

        if (touchesOutside) {
          distInPx[idx] = clamp(wetSignedMm[idx] * effPxPerMm, 0.08, 1.0);
        }
      }
    }

    // Forward Chamfer pass
    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        let d = distInPx[idx];
        if (d <= 0) continue;
        if (px > 0) {
          const cand = distInPx[idx - 1] + 1;
          if (cand < d) d = cand;
        }
        if (py > 0) {
          const up = idx - widthPx;
          const cand = distInPx[up] + 1;
          if (cand < d) d = cand;
          if (px > 0) {
            const candUL = distInPx[up - 1] + diag;
            if (candUL < d) d = candUL;
          }
          if (px < widthPx - 1) {
            const candUR = distInPx[up + 1] + diag;
            if (candUR < d) d = candUR;
          }
        }
        distInPx[idx] = d;
      }
    }

    // Backward Chamfer pass
    for (let py = heightPx - 1; py >= 0; py--) {
      const rowOff = py * widthPx;
      for (let px = widthPx - 1; px >= 0; px--) {
        const idx = rowOff + px;
        let d = distInPx[idx];
        if (d <= 0) continue;
        if (px < widthPx - 1) {
          const cand = distInPx[idx + 1] + 1;
          if (cand < d) d = cand;
        }
        if (py < heightPx - 1) {
          const dn = idx + widthPx;
          const cand = distInPx[dn] + 1;
          if (cand < d) d = cand;
          if (px < widthPx - 1) {
            const candDR = distInPx[dn + 1] + diag;
            if (candDR < d) d = candDR;
          }
          if (px > 0) {
            const candDL = distInPx[dn - 1] + diag;
            if (candDL < d) d = candDL;
          }
        }
        distInPx[idx] = d;
      }
    }
  }

  // Pass 3: Composite continuous dry-wax ghost <-> soft feathered watercolor wash + asymmetric K-M backrun
  const rgba = new Uint8ClampedArray(nPx * 4);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOffset + px;
      const signedMm = wetSignedMm[idx];
      const smearedWax = drySmearedWax[idx];
      const wetR = Math.max(0.25, bestWetR[idx]);
      const localWaterAmt = bestWater[idx];
      const water01 = clamp01(localWaterAmt);
      const waterExtra = Math.max(0, localWaterAmt - 1);
      const featherReachMm = wetR * (0.22 + 0.12 * lowEdgeWash * water01);
      if (signedMm <= -featherReachMm && smearedWax <= 0.004) continue;

      const washPresence = smoothstep(0.01, 0.18, localWaterAmt);
      // Real STABILO Woody wash keeps a visible dry wax crayon ghost underneath when edgeDarkening is low (~0.22)
      const ghostRetain = lowEdgeWash * 0.26 * water01 * (1 - 0.55 * clamp01(waterExtra));
      const resistRemain = clamp(
        1 - 0.86 * Math.pow(Math.min(localWaterAmt, 1.45), 0.78) + ghostRetain,
        0.06,
        1.0,
      );

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = paperH[idx];
      const capFlow = capFlowBuf[idx];

      // --- Layer 1: Dry Rudolf smeared wax -> visible crayon ghost / gritty wax resist ---
      const crestSelect = lerp(
        1.0,
        smoothstep(0.38 - 0.14 * lowEdgeWash, 0.82 - 0.1 * lowEdgeWash, h),
        water01 * (0.8 - 0.26 * lowEdgeWash),
      );
      const alphaWax = clamp01(smearedWax * resistRemain * crestSelect * 0.97);

      // --- Layer 2: Rich undulating watercolor wash + valley granulation + broken asymmetric backrun ---
      let alphaWash = 0;
      let rimBell = 0;
      let valleyPool = 0;
      let tideVar = 0.5;
      let fluidBloom = 0.5;
      let edgeGate = 0.5;

      if (washPresence > 0.001 && signedMm > -featherReachMm) {
        // Multi-scale asymmetric drying backrun gate (0.08 .. 1.0) so pigment gathers
        // irregularly along segments & concave pockets while opposite/dry stretches feather cleanly
        const driftNoise = 0.5 + 0.5 * fbm2D(xMm * 0.25, yMm * 0.25, seedNum + 823, 2);
        const breakNoise = 0.5 + 0.5 * fbm2D(xMm * 0.72, yMm * 0.72, seedNum + 911, 3);
        const sideWave = fbm1D(bestU[idx] * 4.2 + 0.5, seedNum + 1031, 2);
        const bankAsym = clamp01(
          0.5 + 0.52 * Math.tanh(bestLatNorm[idx] * 1.5) * sideWave,
        );
        const concaveBonus =
          clamp01(bestCurvature[idx] * bestLatNorm[idx] * 1.45) * 0.34;
        const slowBonus = clamp01((1.05 - bestSpeed[idx]) * 0.55) * 0.22;
        const rawGate = clamp01(
          0.38 * driftNoise +
            0.38 * breakNoise +
            0.36 * bankAsym +
            concaveBonus +
            slowBonus -
            0.09,
        );
        // Distinct bimodal shaping: soft bare edges drop to ~0.08; active drying pockets rise to 1.0
        edgeGate = 0.08 + 0.92 * smoothstep(0.14, 0.84, rawGate);

        const granulation = 0.5 + 0.5 * fbm2D(xMm * 3.2, yMm * 3.2, seedNum + 503, 2);
        const edgeToothNibble = (0.5 - h) * 0.044 + (granulation - 0.5) * 0.032;
        // Softly feathered liquid edge (broad watercolour feather when edgeDark is low ~0.22,
        // crisp-organic meniscus when high)
        const featherLo =
          lerp(-0.145, -0.062, edgeGate) * (1 + 0.72 * lowEdgeWash * water01);
        const featherHi =
          lerp(0.088, 0.036, edgeGate) * (1 + 0.45 * lowEdgeWash * water01);
        const outerFade = smoothstep(
          featherLo,
          featherHi,
          signedMm / wetR + edgeToothNibble,
        );

        if (outerFade > 0.002) {
          const dEdgeMm = Math.max(0, distInPx[idx] * invPxPerMm);
          const backrunDepth = dEdgeMm / Math.max(0.55, wetR);

          // Domain-warped fluid wet turbulence + stroke-direction water-drag flow streaks
          const warpX = xMm + 1.15 * fbm2D(xMm * 0.32, yMm * 0.32, seedNum + 211, 2);
          const warpY = yMm + 1.15 * fbm2D(xMm * 0.32, yMm * 0.32, seedNum + 277, 2);
          const washCloud = 0.5 + 0.5 * fbm2D(warpX * 0.46, warpY * 0.46, seedNum + 467, 3);
          const tx = bestTanX[idx];
          const ty = bestTanY[idx];
          const flowAlong = xMm * tx + yMm * ty;
          const flowAcross = -xMm * ty + yMm * tx;
          const flowStreak =
            0.5 + 0.5 * fbm2D(flowAlong * 0.28, flowAcross * 1.6, seedNum + 641, 2);
          const rawBloom = clamp01(0.62 * washCloud + 0.38 * flowStreak);
          fluidBloom = smoothstep(0.16, 0.86, rawBloom);

          // Paper-valley pigment granulation & flocculation
          const invH = Math.max(0, 1 - h);
          const washWater = Math.min(localWaterAmt, 2.4);
          valleyPool =
            Math.pow(invH, 1.32) * (0.34 + 0.5 * effectiveContrast) * washWater;
          const flocculate =
            Math.pow(granulation, 1.18) * Math.pow(invH, 1.38) * washWater;
          const speedDilute = clamp(1.06 - 0.09 * bestSpeed[idx], 0.8, 1.14);

          // Lush, non-hollow undulating interior wash (rich blooms ~0.62 next to luminous troughs ~0.28)
          const interiorWash =
            (0.11 +
              0.12 * bestPressure[idx] +
              0.27 * fluidBloom +
              0.26 * valleyPool +
              0.15 * flocculate) *
            speedDilute *
            (0.52 + 0.44 * washWater);

          // Broken, irregular capillary drying backrun concentrated asymmetrically in wet pockets
          tideVar = 0.5 + 0.5 * capFlow;
          const peakDepth = 0.088 + 0.052 * tideVar + 0.03 * (1 - edgeGate);
          const deltaDepth = backrunDepth - peakDepth;
          const sigma =
            deltaDepth < 0
              ? lerp(0.095, 0.056, edgeGate)
              : lerp(0.21, 0.135, edgeGate) + 0.045 * tideVar;
          rimBell = Math.exp(-(deltaDepth * deltaDepth) / (sigma * sigma));
          const rimTooth = 0.54 + 0.68 * invH + 0.28 * granulation;
          const rimConcentration =
            rimStrength *
            rimBell *
            edgeGate *
            rimTooth *
            (0.46 + 0.62 * washWater);

          // Gentle capillary evacuation strictly behind active drying backrun pockets
          const rimEvac = clamp(
            1 - 0.14 * rimBell * edgeGate * Math.min(rimStrength, 2.5) * Math.min(localWaterAmt, 2.0),
            0.15,
            1.0,
          );
          alphaWash = clamp01(
            (interiorWash * rimEvac + rimConcentration) * outerFade * washPresence,
          );
        }
      }

      const totalAlpha = clamp01(alphaWax + alphaWash * (1 - alphaWax * 0.48));
      if (totalAlpha <= 0.004) continue;

      // Kubelka-Munk pigment shading:
      // - Undulating luminous-to-rich K-M glazed watercolor interior (never washed-out hollow)
      // - Granulated rich K-M midtone settling in paper valleys & fluid blooms
      // - Asymmetric deep K-M backrun darkening strictly in active drying pockets
      const edgeDeepen = clamp01(
        rimBell * edgeGate * rimStrength * (0.72 + 0.32 * tideVar) * washPresence +
          valleyPool * 0.44 +
          Math.max(0, fluidBloom - 0.52) * 0.32,
      );
      const centerLift = clamp01(
        (1 - rimBell * edgeGate) *
          water01 *
          (0.28 + 0.34 * (1 - fluidBloom)) *
          (1 - alphaWax * 0.85),
      );

      let washR = lerp(midWashRgb[0], lightWashRgb[0], centerLift * 0.68);
      let washG = lerp(midWashRgb[1], lightWashRgb[1], centerLift * 0.68);
      let washB = lerp(midWashRgb[2], lightWashRgb[2], centerLift * 0.68);

      washR = lerp(washR, deepBackrunRgb[0], edgeDeepen * 0.74);
      washG = lerp(washG, deepBackrunRgb[1], edgeDeepen * 0.74);
      washB = lerp(washB, deepBackrunRgb[2], edgeDeepen * 0.74);

      // Dry / resist wax tone (Kubelka-Munk compressed on dense press, subtle lift on thin graze)
      const dryComp = clamp01(
        Math.max(0, smearedWax - 0.5) * 1.2 + Math.max(0, bestPressure[idx] - 0.5) * 0.45,
      );
      let waxR = lerp(baseR, dryDeepRgb[0], dryComp);
      let waxG = lerp(baseG, dryDeepRgb[1], dryComp);
      let waxB = lerp(baseB, dryDeepRgb[2], dryComp);
      const dryGraze =
        clamp01((0.6 - smearedWax) * 0.9 + Math.max(0, h - 0.6) * 0.35) * (1 - 0.6 * dryComp);
      waxR += (232 - waxR) * 0.14 * dryGraze;
      waxG += (238 - waxG) * 0.15 * dryGraze;
      waxB += (254 - waxB) * 0.2 * dryGraze;

      const waxShare = clamp01(alphaWax / Math.max(0.01, totalAlpha));
      const finalR = lerp(washR, waxR, waxShare);
      const finalG = lerp(washG, waxG, waxShare);
      const finalB = lerp(washB, waxB, waxShare);

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(finalR), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(finalG), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(finalB), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(totalAlpha * 255), 0, 255);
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
        kind: 'woody-wet',
        blendMode: 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
