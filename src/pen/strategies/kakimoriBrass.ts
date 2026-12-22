import { addVec, scaleVec } from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { getPaperField, samplePaperHeight } from '../paper';
import { deepenPigmentKM, parseInkColorRgb } from '../pigment';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function resolvePaperTileScaleMm(paperScaleMm: number): number {
  if (!Number.isFinite(paperScaleMm) || paperScaleMm <= 0) return 18;
  return paperScaleMm <= 4 ? paperScaleMm * 14 : paperScaleMm;
}

/**
 * Kakimori Brass Conical Dip Nib Strategy (`s-kakimori-brass`):
 * Stress-tests 3D conical rolling + continuous capillary ink-reservoir exhaustion.
 *
 * - Tracks `reservoir = clamp(Math.exp(-s / inkReservoirMm), 0.15, 1.0)` decaying
 *   organically from `1.0` freshly dipped wet pooled meniscus (with subtle corner & edge
 *   pooling) down to `0.15` grainy dry conical brass striations catching paper tooth!
 * - Varies contact width smoothly by 3D cone roll/azimuth & tilt from `0.4 mm` needle
 *   point to `2.8 mm` rolled fluted brass flank.
 */
export function generateKakimoriBrassStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
  pxPerMm = 14
): {
  rasterLayers: RasterStampLayer[];
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
} {
  const n = kinematics.length;
  if (n === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [] };
  }

  const seedNum = hashSeed(seed);
  const baseRgb = parseInkColorRgb(inkColor || params.defaultInkColor);
  const minW = clamp(
    Number.isFinite(params.minWidthMm) && params.minWidthMm > 0 ? params.minWidthMm : 0.4,
    0.08,
    24
  );
  const maxW = clamp(
    Math.max(minW * 1.4, Number.isFinite(params.maxWidthMm) && params.maxWidthMm > 0 ? params.maxWidthMm : 2.8),
    minW * 1.4,
    48
  );
  const inkReservoirMm = clamp(
    Number.isFinite(params.inkReservoirMm) ? params.inkReservoirMm! : 145,
    4,
    800
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.03,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.6,
    0.1,
    20
  );

  // Precompute conical roll width and reservoir state per sample
  const rawRoll = new Float64Array(n);
  const halfWidths = new Float64Array(n);
  const reservoirs = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const tanAng = Math.atan2(k.tangent.y, k.tangent.x);
    // Azimuth cross-roll (0 = pulled along needle axis, 1 = rolled sideways onto conical brass flutes)
    const azRoll = Math.abs(Math.sin(k.azimuth - tanAng));
    const tiltLow = clamp01((1.28 - k.tilt) / 0.86);
    const downRoll = clamp01(-k.tangent.y * 0.8 + 0.25);
    const rollWave =
      0.5 + 0.5 * fbm1D(k.s * 0.065, seedNum ^ 0x3b4d5e6f, 2);
    const pressRoll = clamp01(k.pressure);

    const combined =
      0.24 * azRoll +
      0.22 * tiltLow +
      0.34 * downRoll * (0.35 + 0.65 * pressRoll) +
      0.14 * pressRoll +
      0.26 * rollWave -
      0.2 * smoothstep(1.05, 1.75, k.speed);
    rawRoll[i] = smoothstep(0.18, 0.86, combined);
  }

  // Smooth roll profile so the machined brass cone rocks organically without jitter
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    let sum = 0;
    let wSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      sum += rawRoll[idx] * wt;
      wSum += wt;
    }
    const roll = clamp01(sum / wSum);

    // Reservoir decays organically from 1.0 freshly dipped down to 0.15 dry conical scratch
    const res = clamp(Math.exp(-k.s / inkReservoirMm), 0.15, 1.0);
    reservoirs[i] = res;

    // Slight capillary swell at wet start, slight narrowing as brass dries
    const wetSwell = 1 + 0.14 * smoothstep(0.6, 1.0, res) * (0.5 + 0.5 * k.dwellStart);
    const wScale =
      k.widthScale !== undefined && Number.isFinite(k.widthScale)
        ? clamp(k.widthScale, 0.05, 8.0)
        : 1;
    const edgeJag =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, seedNum ^ 0x517cc1b7, 2) * edgeRoughMm * 0.6
        : 0;
    const w = clamp(lerp(minW, maxW, Math.pow(roll, 1.15)) * wetSwell * wScale + edgeJag, 0.12, 52);
    const hw = Math.max(0.08, w * 0.5);
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
    rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

    if (k.pos.x - hw < minX) minX = k.pos.x - hw;
    if (k.pos.y - hw < minY) minY = k.pos.y - hw;
    if (k.pos.x + hw > maxX) maxX = k.pos.x + hw;
    if (k.pos.y + hw > maxY) maxY = k.pos.y + hw;
  }

  const padMm = clamp(Math.max(0.9, maxHalfW * 0.35 + 0.5 + edgeRoughMm * 0.4), 0.6, 26);
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(Number.isFinite(pxPerMm) ? pxPerMm : 14, 4, 32);
  const maxDimPx = 2200;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm)
    );
    effPxPerMm = Math.max(1.5, effPxPerMm * scaleDown);
  }
  const maxTotalPx = 1_100_000;
  if (rawWidth * rawHeight * effPxPerMm * effPxPerMm > maxTotalPx) {
    effPxPerMm = Math.max(
      1.5,
      Math.sqrt(maxTotalPx / Math.max(0.25, rawWidth * rawHeight))
    );
  }

  const widthPx = clamp(Math.ceil(rawWidth * effPxPerMm), 1, maxDimPx);
  const heightPx = clamp(Math.ceil(rawHeight * effPxPerMm), 1, maxDimPx);
  const invPxPerMm = 1 / effPxPerMm;

  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };
  const topMm = boundsMm.y + boundsMm.height;
  const nPx = widthPx * heightPx;

  const bestMask = new Float32Array(nPx);
  const bestRNorm = new Float32Array(nPx);
  const bestLatNorm = new Float32Array(nPx);
  const bestReservoir = new Float32Array(nPx);
  const bestArcMm = new Float32Array(nPx);
  const bestPool = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);

  const segCount = Math.max(1, n - 1);
  const outerReach = 1.08 + Math.min(0.45, edgeRoughMm * 0.14);
  const segStride =
    maxHalfW > 4.5 ? clamp(Math.floor(maxHalfW * 0.45), 1, 8) : 1;

  for (let i = 0; i < segCount; i += segStride) {
    const k0 = kinematics[i];
    const i1 = Math.min(i + segStride, n - 1);
    const k1 = kinematics[i1];
    const r0 = halfWidths[i];
    const r1 = halfWidths[i1];
    const res0 = reservoirs[i];
    const res1 = reservoirs[i1];
    const segMaxR = Math.max(r0, r1) * outerReach + 0.16;

    const px0 = clamp(
      Math.floor((Math.min(k0.pos.x, k1.pos.x) - segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1
    );
    const px1 = clamp(
      Math.ceil((Math.max(k0.pos.x, k1.pos.x) + segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1
    );
    const py0 = clamp(
      Math.floor((topMm - (Math.max(k0.pos.y, k1.pos.y) + segMaxR)) * effPxPerMm),
      0,
      heightPx - 1
    );
    const py1 = clamp(
      Math.ceil((topMm - (Math.min(k0.pos.y, k1.pos.y) - segMaxR)) * effPxPerMm),
      0,
      heightPx - 1
    );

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
        const distSq = ox * ox + oy * oy;

        const r = Math.max(0.08, r0 + (r1 - r0) * t);
        const maxDist = r * outerReach;
        if (distSq > maxDist * maxDist) continue;

        const dist = Math.sqrt(distSq);
        const rNorm = dist / r;
        const mask = 1 - smoothstep(0.76, 1.05, rNorm);
        if (mask <= 0.004) continue;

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
        const latNorm = clamp((ox * nx + oy * ny) / r, -1.1, 1.1);

        const res = res0 + (res1 - res0) * t;
        const sCurr = k0.s + (k1.s - k0.s) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;
        const curv = Math.abs(k0.curvature + (k1.curvature - k0.curvature) * t);
        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const dwell = Math.max(
          k0.dwellStart + (k1.dwellStart - k0.dwellStart) * t,
          k0.dwellEnd + (k1.dwellEnd - k0.dwellEnd) * t
        );

        // Corner & start-meniscus pooling intensity (strongest when nib is richly inked)
        const cornerPool =
          smoothstep(0.16, 0.72, curv) * smoothstep(1.05, 0.35, speed);
        const pool = clamp01(
          res * (0.45 * dwell + 0.55 * cornerPool + 0.25 * smoothstep(0.7, 1.0, res))
        );

        const idx = rowOffset + px;
        // Prefer wetter / stronger mask coverage when overlapping at turns
        if (mask > bestMask[idx] || (mask > bestMask[idx] * 0.9 && res > bestReservoir[idx])) {
          bestMask[idx] = mask;
          bestRNorm[idx] = rNorm;
          bestLatNorm[idx] = latNorm;
          bestReservoir[idx] = res;
          bestArcMm[idx] = sCurr;
          bestPool[idx] = pool;
          bestPressure[idx] = pressure;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const grainContrast = clamp(
    Number.isFinite(params.grainContrast) ? params.grainContrast : 0.72,
    0,
    3.5
  );
  const rgba = new Uint8ClampedArray(nPx * 4);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px <= widthPx - 1; px++) {
      const idx = rowOffset + px;
      const mask = bestMask[idx];
      if (mask <= 0.004) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);

      const res = bestReservoir[idx]; // [0.15 .. 1.0]
      const rNorm = bestRNorm[idx];
      const latNorm = bestLatNorm[idx];
      const sCurr = bestArcMm[idx];
      const pool = bestPool[idx];
      const press = bestPressure[idx];

      // Normalized wetness in [0, 1] mapping reservoir 0.15 -> 0.0 and 1.0 -> 1.0
      const wetness = clamp01((res - 0.15) / 0.85);
      const dryness = 1 - wetness;

      // Conical brass radial capillary flutes: create distinctive fine parallel brass
      // striations as the ink reservoir drops below ~0.6
      const fluteWave =
        0.5 +
        0.5 *
          Math.cos(
            latNorm * Math.PI * 6.5 +
              1.35 * fbm2D(latNorm * 2.0, sCurr * 0.1, seedNum + 173, 2)
          );
      const fluteSharp = Math.pow(fluteWave, 0.78);
      const microScratch =
        0.5 +
        0.5 * fbm2D(latNorm * 7.5, sCurr * 0.36, seedNum + 547, 3);
      const brassStriation = 0.68 * fluteSharp + 0.32 * microScratch;

      // Wet zone: continuous liquid ink fills valleys cleanly;
      // Dry zone: only paper crests aligned with brass flute ink channels deposit pigment!
      const toothThreshold =
        lerp(0.06, 0.62, Math.pow(dryness, 0.92)) * (0.72 + 0.45 * grainContrast);
      const inkAvailability =
        h * (0.48 + 0.58 * brassStriation) +
        0.38 * wetness +
        0.14 * press +
        0.16 * pool;
      const contact = smoothstep(
        toothThreshold - 0.14,
        toothThreshold + 0.2,
        inkAvailability
      );

      // Wet perimeter meniscus (ring darkening right near stroke outer rim when wet)
      const rimBand = smoothstep(0.55, 0.86, rNorm) * (1 - smoothstep(0.92, 1.05, rNorm));
      const wetMeniscus = rimBand * smoothstep(0.32, 0.95, wetness);

      // Alpha decays substantially from juicy wet start (~0.94) to crisp grainy dry striations (~0.32..0.55)
      const baseOpacity = lerp(0.42, 0.94, Math.pow(wetness, 0.65));
      const fluteFade = lerp(1.0, 0.36 + 0.84 * brassStriation, dryness);
      const alpha = clamp01(
        mask * contact * baseOpacity * fluteFade + wetMeniscus * 0.16 * mask
      );
      if (alpha <= 0.005) continue;

      // Kubelka-Munk optical depth shift: deep wet pools & meniscus rims darken richly,
      // while exhausted dry flutes lift subtly into silvery-warm dry ink over paper tooth
      const kmBoost =
        wetness * 0.45 + wetMeniscus * 0.65 + pool * 0.55 - dryness * 0.28;
      const [rKM, gKM, bKM] = deepenPigmentKM(baseRgb, kmBoost);

      const outIdx = idx * 4;
      rgba[outIdx] = rKM;
      rgba[outIdx + 1] = gKM;
      rgba[outIdx + 2] = bKM;
      rgba[outIdx + 3] = clamp(Math.round(alpha * 255), 0, 255);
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
        kind: 'kakimori-brass',
        blendMode: params.blendMode ?? 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
  };
}
