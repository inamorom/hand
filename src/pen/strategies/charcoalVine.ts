import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm2D, hashSeed, mulberry32 } from '../../core/prng';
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
 * `s-charcoal-vine` — Compressed Vine Charcoal Engine:
 * - Dense velvety light-absorbing carbon black sticking dramatically to rough tooth peaks
 *   with bold irregular broken crevices and ragged organic deckled edges.
 * - Velvety smoky directional & lateral charcoal smudge (`smudgeAmount`) + powdery charcoal halo
 *   & stochastic fallen carbon dust splinters (`dustScatterMm`) around the perimeter.
 * - Uses `blendMode: 'normal'` to preserve deep opaque velvet contrast on both light papers
 *   and layered over luminous chalks on dark Slate sheets!
 */
export function generateCharcoalVineStrategy(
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

  const dustScatterMm = clamp(finiteOr(params.dustScatterMm, 2.6), 0, 10.0);
  const smudgeAmount = clamp(finiteOr(params.smudgeAmount, 0.46), 0, 4.0);

  const halfWidths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.6;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const hw = clamp(Math.max(0.32, 0.5 * finiteOr(computeStrokeWidthMm(k, params), 4.8)), 0.32, 30);
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
    rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

    const rReach = hw * 1.18;
    if (k.pos.x - rReach < minX) minX = k.pos.x - rReach;
    if (k.pos.y - rReach < minY) minY = k.pos.y - rReach;
    if (k.pos.x + rReach > maxX) maxX = k.pos.x + rReach;
    if (k.pos.y + rReach > maxY) maxY = k.pos.y + rReach;
  }

  const padMm = clamp(
    Math.max(1.5, dustScatterMm * 1.32 + Math.min(smudgeAmount, 4.0) * 1.05 + 0.85),
    1.5,
    26,
  );
  const haloReachMm = Math.min(padMm - 0.15, dustScatterMm * 1.32);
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
  const curPassMax = new Float32Array(nPx);
  const curPassPeakArc = new Float32Array(nPx);
  curPassPeakArc.fill(-1e9);
  const curPassLastArc = new Float32Array(nPx);
  curPassLastArc.fill(-1e9);
  const priorPassesExposure = new Float32Array(nPx);

  const bestPressure = new Float32Array(nPx);
  const bestTanX = new Float32Array(nPx);
  const bestTanY = new Float32Array(nPx);
  const bestLatNorm = new Float32Array(nPx);
  const bestArc = new Float32Array(nPx);
  const haloDistMm = new Float32Array(nPx);
  haloDistMm.fill(1e6);

  const segCount = Math.max(1, n - 1);

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, n - 1)];
    const segMaxR = Math.max(r0, r1) * 1.18 + haloReachMm + 0.2;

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
        const r = Math.max(0.2, r0 + (r1 - r0) * t);
        const dist = Math.hypot(ox, oy);
        const outDist = Math.max(0, dist - r);
        if (outDist > haloReachMm) continue;

        const idx = rowOff + px;
        if (outDist < haloDistMm[idx]) {
          haloDistMm[idx] = outDist;
        }

        const rNorm = dist / r;
        if (rNorm > 1.15) {
          if (maxExposure[idx] <= 0.002 && outDist <= haloDistMm[idx] + 1e-5) {
            const tx = k0.tangent.x + (k1.tangent.x - k0.tangent.x) * t;
            const ty = k0.tangent.y + (k1.tangent.y - k0.tangent.y) * t;
            const tl = Math.hypot(tx, ty) || 1;
            bestTanX[idx] = tx / tl;
            bestTanY[idx] = ty / tl;
            bestPressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
          }
          continue;
        }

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

        const latNorm = clamp((ox * nx + oy * ny) / r, -1.2, 1.2);
        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;
        const sCurr = k0.s + (k1.s - k0.s) * t;

        // Bold irregular vine charcoal crown with strong edge break
        const crown = 1 - smoothstep(0.32, 1.12, rNorm);
        const speedMod = clamp(1.14 - 0.17 * speed, 0.68, 1.24);
        const exposure = crown * (0.2 + 0.94 * pressure) * speedMod;

        const sepThreshold = Math.max(4.2, r * 1.45);
        const reenterGap = Math.max(1.4, r * 0.45);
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
          bestPressure[idx] = pressure;
          bestLatNorm[idx] = latNorm;
          bestArc[idx] = sCurr;
          bestTanX[idx] = ny;
          bestTanY[idx] = -nx;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const rawGrain = finiteOr(params.grainContrast, 0.9);
  const clampedGrain = clamp(rawGrain > 0 ? rawGrain : 0.9, 0.05, 3.5);
  const effectiveContrast = clamp(
    clampedGrain * (0.58 + 0.58 * paperProps.roughness),
    0.1,
    3.8,
  );
  const rawFill = finiteOr(params.pressureFill, 0.62);
  const pressureFill = clamp(rawFill > 0 ? rawFill : 0.62, 0, 2.5);

  // --- Pass 1: High-contrast velvety carbon deposition with bold broken crevices ---
  const paperH = new Float32Array(nPx);
  const rawCharcoal = new Float32Array(nPx);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      paperH[idx] = h;

      const baseExp = maxExposure[idx];
      if (baseExp <= 0.005) continue;

      const revisit = Math.max(0, priorPassesExposure[idx] + curPassMax[idx] - baseExp);
      const revisitBoost = Math.min(0.55, revisit * 0.58);

      // Irregular fractured woody charcoal twig facets & dramatic crevice breaks
      const twigFacet = fbm2D(bestLatNorm[idx] * 4.2, bestArc[idx] * 0.28, seedNum + 149, 3);
      const creviceNoise = fbm2D(xMm * 2.1, yMm * 2.1, seedNum + 523, 3);
      const sootGrit = fbm2D(xMm * 6.8, yMm * 6.8, seedNum + 1091, 2);

      const effExp = clamp01((baseExp + revisitBoost) * (0.7 + 0.56 * (0.5 + 0.5 * twigFacet)));
      // Dramatic cliff-edge tooth bite: dense velvet black on rough peaks, stark open paper crevices
      const toothH = clamp01(h * 0.9 + (0.5 + 0.5 * sootGrit) * 0.1);
      const toothCliff =
        Math.pow(Math.max(0, 1 - toothH), 1.02) * (0.52 + 0.84 * effectiveContrast);
      const carbonDrive =
        effExp * (0.56 + 0.96 * pressureFill) +
        revisitBoost * 0.34 +
        creviceNoise * 0.14 +
        sootGrit * 0.07;

      const edgeEnv = smoothstep(0.02, 0.18, baseExp + creviceNoise * 0.08);
      // Tight high-contrast threshold for bold velvety carbon islands
      rawCharcoal[idx] = clamp01(smoothstep(-0.02, 0.16, carbonDrive - toothCliff) * edgeEnv * 0.98);
    }
  }

  // --- Pass 2: Velvety smoky directional & lateral vine-charcoal smudge ---
  const finalCharcoal = new Float32Array(nPx);
  if (smudgeAmount > 0.005) {
    const tapDists = [0.11, 0.27, 0.48, 0.72, 1.02];
    const tapW = [0.32, 0.26, 0.2, 0.13, 0.09];
    const reachScale = clamp(0.55 + 0.95 * smudgeAmount, 0.55, 4.35);
    const smudgeMaxDist = Math.min(6.0, 1.4 + Math.max(0, smudgeAmount - 1) * 1.25);
    const sideStep1 = Math.min(1.4, 0.14 + 0.2 * smudgeAmount) * effPxPerMm;
    const sideStep2 = Math.min(2.6, 0.32 + 0.36 * smudgeAmount) * effPxPerMm;

    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const hDist = haloDistMm[idx];
        const rawC = rawCharcoal[idx];
        if (hDist > smudgeMaxDist && rawC <= 0.002) continue;

        const tx = bestTanX[idx];
        const ty = bestTanY[idx];
        const hHere = paperH[idx];
        const upX = -tx * effPxPerMm;
        const upY = ty * effPxPerMm;
        // Lateral cross-smudge vector perpendicular to tangent
        const latX = -ty;
        const latY = -tx;

        let carry = 0;
        for (let k = 0; k < tapDists.length; k++) {
          const dMm = tapDists[k] * reachScale;
          const upC = sampleBufBilinear(
            rawCharcoal,
            widthPx,
            heightPx,
            px + upX * dMm,
            py + upY * dMm,
          );
          if (upC <= 0.01) continue;
          const upH = sampleBufBilinear(
            paperH,
            widthPx,
            heightPx,
            px + upX * dMm,
            py + upY * dMm,
          );
          const leeDrop = clamp01((upH - hHere) * 1.7 + 0.28);
          carry += upC * tapW[k] * leeDrop;
        }

        // Velvety lateral charcoal cushion settling softly into adjacent valleys & half-tones
        const s1a = sampleBufBilinear(rawCharcoal, widthPx, heightPx, px + latX * sideStep1, py + latY * sideStep1);
        const s1b = sampleBufBilinear(rawCharcoal, widthPx, heightPx, px - latX * sideStep1, py - latY * sideStep1);
        const s2a = sampleBufBilinear(rawCharcoal, widthPx, heightPx, px + latX * sideStep2, py + latY * sideStep2);
        const s2b = sampleBufBilinear(rawCharcoal, widthPx, heightPx, px - latX * sideStep2, py - latY * sideStep2);
        const velvetSide =
          (0.64 * 0.5 * (s1a + s1b) + 0.36 * 0.5 * (s2a + s2b)) *
          Math.min(smudgeAmount, 2.6) *
          0.32 *
          (0.45 + 0.55 * hHere);

        const haloFalloff = 1 - smoothstep(0.0, 0.85 * reachScale, hDist);
        const smokyAdd =
          (carry * Math.min(smudgeAmount, 3.4) * 0.68 * (0.45 + 0.55 * hHere) + velvetSide) *
          haloFalloff;
        finalCharcoal[idx] = clamp01(rawC + smokyAdd * (1 - rawC * 0.6));
      }
    }
  } else {
    finalCharcoal.set(rawCharcoal);
  }

  // --- Pass 3: Powdery charcoal dust halo & fallen carbon splinters ---
  const dustOverlay = new Float32Array(nPx);
  if (dustScatterMm > 0.02) {
    // 3a. Smoky carbon powder halo clinging to rough peaks around edges
    for (let py = 0; py < heightPx; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const hDist = haloDistMm[idx];
        if (hDist <= 0.01 || hDist > haloReachMm) continue;

        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const h = paperH[idx];
        const radial = Math.exp(-Math.pow(hDist / Math.max(0.28, dustScatterMm * 0.52), 1.28));
        const smokeCloud = 0.5 + 0.5 * fbm2D(xMm * 1.65, yMm * 1.65, seedNum + 1721, 3);
        const fineSoot = Math.pow(0.5 + 0.5 * fbm2D(xMm * 8.2, yMm * 8.2, seedNum + 2357, 2), 1.15);

        const sootSig = radial * smokeCloud * fineSoot * (0.38 + 0.88 * h);
        const sootA = clamp01(
          smoothstep(0.11, 0.48, sootSig) * 0.48 * (0.55 + 0.45 * bestPressure[idx]),
        );
        if (sootA > 0.008) {
          dustOverlay[idx] = sootA;
        }
      }
    }

    // 3b. Stochastic fallen charcoal powder crumbs & broken carbon micro-splinters
    const rng = mulberry32(seedNum ^ 0x3a91c2b7);
    const totalLen = Math.max(0.5, kinematics[n - 1].s);
    const crumbCount = clamp(
      Math.round(totalLen * 4.8 * clamp(dustScatterMm / 2.4, 0.4, 3.4)),
      22,
      740,
    );

    for (let c = 0; c < crumbCount; c++) {
      const sIdx = Math.min(n - 1, Math.floor(rng() * n));
      const k = kinematics[sIdx];
      const hw = halfWidths[sIdx];
      const side = rng() < 0.5 ? 1 : -1;
      const radialEx = Math.min(
        haloReachMm,
        -Math.log(Math.max(0.035, rng())) * dustScatterMm * 0.36,
      );
      const alongJit = (rng() - 0.5) * 1.0;
      const gravDrop = -rng() * dustScatterMm * 0.18;

      const cx =
        k.pos.x + k.normal.x * side * (hw * 0.84 + radialEx) + k.tangent.x * alongJit;
      const cy =
        k.pos.y +
        k.normal.y * side * (hw * 0.84 + radialEx) +
        k.tangent.y * alongJit +
        gravDrop;

      const rad = 0.055 + Math.pow(rng(), 2.1) * 0.24;
      const strength =
        (0.34 + 0.62 * rng()) *
        (0.55 + 0.45 * k.pressure) *
        Math.exp(-radialEx / Math.max(0.45, dustScatterMm * 0.84));
      const aa = 0.8 * invPxPerMm;
      const reach = rad + aa;

      const px0 = clamp(Math.floor((cx - reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
      const px1 = clamp(Math.ceil((cx + reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
      const py0 = clamp(Math.floor((topMm - (cy + reach)) * effPxPerMm), 0, heightPx - 1);
      const py1 = clamp(Math.ceil((topMm - (cy - reach)) * effPxPerMm), 0, heightPx - 1);

      for (let py = py0; py <= py1; py++) {
        const yMm = topMm - (py + 0.5) * invPxPerMm;
        const rowOff = py * widthPx;
        for (let px = px0; px <= px1; px++) {
          const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
          const d = Math.hypot(xMm - cx, yMm - cy);
          if (d >= rad + aa) continue;
          const idx = rowOff + px;
          const h = paperH[idx];
          const val = clamp01(
            (1 - smoothstep(rad * 0.3, rad + aa, d)) * (0.55 + 0.65 * h) * strength,
          );
          if (val > dustOverlay[idx]) {
            dustOverlay[idx] = val;
          }
        }
      }
    }
  }

  // --- Pass 4: Deep matte velvety carbon black composite (`blendMode: 'normal'`) ---
  const rgba = new Uint8ClampedArray(nPx * 4);
  for (let py = 0; py < heightPx; py++) {
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const coreA = finalCharcoal[idx];
      const dustA = dustOverlay[idx];
      const alpha = clamp01(coreA + dustA * (1 - coreA));
      if (alpha <= 0.004) continue;

      // Pure light-absorbing matte carbon soot: deepest black in dense core, velvety charcoal-gray in smudge/halo
      const velvetCore = smoothstep(0.45, 0.92, coreA);
      const haloLift = (1 - velvetCore) * 0.16;
      const r = lerp(baseR * 0.85, baseR + (58 - baseR) * haloLift, 1 - velvetCore);
      const g = lerp(baseG * 0.85, baseG + (56 - baseG) * haloLift, 1 - velvetCore);
      const b = lerp(baseB * 0.85, baseB + (58 - baseB) * haloLift, 1 - velvetCore);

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
        kind: 'charcoal-vine',
        blendMode: 'normal',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
