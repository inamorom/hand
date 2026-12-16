import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm2D, hashSeed } from '../../core/prng';
import { deepenPigmentKM } from '../pigment';
import {
  computeWoodyWaxField,
  makeWoodyWaxPalette,
  shadeWoodyWaxPixel,
} from './woodyWax';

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

/** One horizontal + one vertical running-sum box blur of half-width `r` pixels (edges clamp). */
function boxBlur(src: Float32Array, tmp: Float32Array, w: number, h: number, r: number): void {
  if (r < 1) return;
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[row + (x < 0 ? 0 : x >= w ? w - 1 : x)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * norm;
      const xOut = x - r;
      const xIn = x + r + 1;
      acc += src[row + (xIn >= w ? w - 1 : xIn)] - src[row + (xOut < 0 ? 0 : xOut)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x];
    for (let y = 0; y < h; y++) {
      src[y * w + x] = acc * norm;
      const yOut = y - r;
      const yIn = y + r + 1;
      acc += tmp[(yIn >= h ? h - 1 : yIn) * w + x] - tmp[(yOut < 0 ? 0 : yOut) * w + x];
    }
  }
}

/** Three box passes: a close approximation of a Gaussian of standard deviation `sigmaPx`. */
function gaussianBlur(buf: Float32Array, tmp: Float32Array, w: number, h: number, sigmaPx: number): void {
  const r = Math.max(0, Math.round(sigmaPx - 0.5));
  if (r < 1) return;
  for (let pass = 0; pass < 3; pass++) boxBlur(buf, tmp, w, h, r);
}

/**
 * STABILO Woody 3 in 1 used the way it is used on paper: the crayon is drawn dry, then a wet
 * brush goes over it. The model follows that order instead of painting a "wet look":
 *
 * 1. Dry wax layer: exactly the dry Woody engine (`computeWoodyWaxField`). With
 *    `wetWaterAmount = 0` this engine IS the dry one, pixel for pixel.
 * 2. Wet footprint: where the brush water went. Wider than the crayon mark (`wetSpread`), with an
 *    irregular hand-made boundary that follows the paper tooth.
 * 3. Dissolution: inside the footprint a share of the wax pigment (`waxSolubility` x water) leaves
 *    the wax. What stays is the crayon ghost you still see under a real Woody wash.
 * 4. Transport: the dissolved pigment spreads through the water (masked diffusion, so nothing
 *    leaks outside the wet footprint and nothing is lost), with brush streaks along the stroke.
 * 5. Drying: pigment settles in the paper valleys (granulation) and is carried to the drying
 *    boundary (`edgeDarkening`), which gives the thin darker line at the edge of a wash that
 *    dried on dry paper. `wetEdgeSoftness` turns that crisp edge into a wet-in-wet feather.
 *
 * There is deliberately no blurred glow outside the wet footprint: a wash ends where the water ended.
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
  const baseWaterAmt = clamp(finiteOr(params.wetWaterAmount, 0.72), 0, 3.0);
  const hasSampleWetness = kinematics.some((k) => k.wetness !== undefined);
  const edgeDark = clamp(finiteOr(params.edgeDarkening, 0.6), 0, 3.0);
  const solubility = clamp(finiteOr(params.waxSolubility, 0.65), 0, 1.5);
  const edgeSoftness = clamp(finiteOr(params.wetEdgeSoftness, 0.1), 0, 2.0);
  const spread = clamp(finiteOr(params.wetSpread, 0.42), 0, 2.0);
  const wobbleAmt = clamp(finiteOr(params.wetEdgeWobble, 1.0), 0, 2.0);
  const granulation = clamp(finiteOr(params.wetGranulation, 0.6), 0, 4.0);
  const streaks = clamp(finiteOr(params.wetStreaks, 0.4), 0, 3.0);
  const tint = clamp(finiteOr(params.wetTint, 3.2), 0, 10.0);
  const mixing = clamp(finiteOr(params.wetMixing, 0.12), 0, 4.0);
  const edgeLineMm = clamp(finiteOr(params.wetEdgeLineMm, 0.09), 0.01, 1.5);
  const deepening = clamp(finiteOr(params.wetDeepening, 0.55), 0, 1);

  const sampleWater = new Float64Array(kinematics.length);
  let maxWaterAmt = 0;
  for (let i = 0; i < kinematics.length; i++) {
    const w = hasSampleWetness
      ? clamp(finiteOr(kinematics[i].wetness, baseWaterAmt), 0, 3.0)
      : baseWaterAmt;
    sampleWater[i] = w;
    if (w > maxWaterAmt) maxWaterAmt = w;
  }

  // The wash can reach past the crayon mark: ask the wax field for the extra room.
  const maxSpreadMul = 1 + spread * Math.min(maxWaterAmt, 2.6);
  // Hand-made wobble of the wet boundary (see `wobble` below) can push it out by `wetEdgeWobble`.
  const wobbleReach = 1 + wobbleAmt * 0.85;
  // The brush is a second gesture: it does not retrace the crayon line exactly. Its path drifts
  // to one side and back (so the wash is wider on one bank, absent on the other, never a band
  // of constant width around the mark) and its width breathes with the hand. This does not
  // depend on how much water there is: a nearly dry brush is just as imprecise.
  const driftNoise = new Float64Array(kinematics.length);
  const breathMul = new Float64Array(kinematics.length);
  let maxAbsDrift = 0;
  let maxBreath = 1;
  for (let i = 0; i < kinematics.length; i++) {
    const sMm = kinematics[i].s;
    driftNoise[i] = fbm2D(sMm * 0.085, 7.31, seedNum + 1907, 2);
    breathMul[i] = Math.max(0.55, 1 + wobbleAmt * 0.55 * fbm2D(sMm * 0.13, 91.7, seedNum + 2389, 2));
    if (Math.abs(driftNoise[i]) > maxAbsDrift) maxAbsDrift = Math.abs(driftNoise[i]);
    if (breathMul[i] > maxBreath) maxBreath = breathMul[i];
  }
  // Half-widths are owned by the wax field, which needs the padding before it runs: the padding
  // uses the preset's widest possible stroke instead.
  const roughMaxHalfW = Math.max(0.5, 0.5 * finiteOr(params.maxWidthMm, 6.4) * 1.4);
  const featherMm = Math.pow(edgeSoftness, 1.5) * 0.9 * roughMaxHalfW;
  const extraPadMm =
    maxWaterAmt > 0.005
      ? roughMaxHalfW * (maxSpreadMul * maxBreath * wobbleReach - 1) +
        roughMaxHalfW * wobbleAmt * 1.5 * maxAbsDrift +
        featherMm +
        0.6
      : 0;

  const field = computeWoodyWaxField(kinematics, params, seed, pxPerMm, extraPadMm);
  const { boundsMm, widthPx, heightPx, waxAlpha, paperH, halfWidths } = field;
  const effPxPerMm = field.pxPerMm;
  const invPxPerMm = 1 / effPxPerMm;
  const nPx = widthPx * heightPx;
  const topMm = boundsMm.y + boundsMm.height;

  const wetHalf = new Float64Array(kinematics.length);
  const wetCenter: Vec2[] = [];
  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];
  let meanWetR = 0;
  for (let i = 0; i < kinematics.length; i++) {
    const k = kinematics[i];
    const wetHw = halfWidths[i] * (1 + spread * Math.min(sampleWater[i], 2.6)) * breathMul[i];
    wetHalf[i] = wetHw;
    meanWetR += wetHw;
    const c = addVec(k.pos, scaleVec(k.normal, halfWidths[i] * wobbleAmt * 1.5 * driftNoise[i]));
    wetCenter.push(c);
    leftEdge.push(addVec(c, scaleVec(k.normal, wetHw)));
    rightEdge.push(addVec(c, scaleVec(k.normal, -wetHw)));
  }
  meanWetR /= kinematics.length;

  const palette = makeWoodyWaxPalette(inkColor || params.defaultInkColor);
  const rgba = new Uint8ClampedArray(nPx * 4);
  const rgb: [number, number, number] = [0, 0, 0];

  // Bone dry: this is the dry Woody.
  if (maxWaterAmt <= 0.005) {
    for (let idx = 0; idx < nPx; idx++) {
      const alpha = waxAlpha[idx];
      if (alpha <= 0.004) continue;
      shadeWoodyWaxPixel(field, idx, alpha, palette, rgb);
      const o = idx * 4;
      rgba[o] = clamp(Math.round(rgb[0]), 0, 255);
      rgba[o + 1] = clamp(Math.round(rgb[1]), 0, 255);
      rgba[o + 2] = clamp(Math.round(rgb[2]), 0, 255);
      rgba[o + 3] = clamp(Math.round(alpha * 255), 0, 255);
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

  // --- Pass 1: wet footprint as a signed distance (mm, positive inside) to the union of wet discs ---
  const wetSigned = new Float32Array(nPx);
  wetSigned.fill(-1e6);
  const wetRadius = new Float32Array(nPx);
  const waterAt = new Float32Array(nPx);
  const tanX = new Float32Array(nPx);
  const tanY = new Float32Array(nPx);
  const segCount = Math.max(1, kinematics.length - 1);

  for (let i = 0; i < segCount; i++) {
    const i1 = Math.min(i + 1, kinematics.length - 1);
    // Wet footprint follows the brush path (`wetCenter`), not the crayon axis.
    const k0 = { pos: wetCenter[i], normal: kinematics[i].normal };
    const k1 = { pos: wetCenter[i1], normal: kinematics[i1].normal };
    const w0 = sampleWater[i];
    const w1 = sampleWater[i1];
    const wr0 = wetHalf[i];
    const wr1 = wetHalf[i1];
    const reach = Math.max(wr0, wr1) * wobbleReach + featherMm + 0.3;

    const px0 = clamp(Math.floor((Math.min(k0.pos.x, k1.pos.x) - reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const px1 = clamp(Math.ceil((Math.max(k0.pos.x, k1.pos.x) + reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const py0 = clamp(Math.floor((topMm - Math.max(k0.pos.y, k1.pos.y) - reach) * effPxPerMm), 0, heightPx - 1);
    const py1 = clamp(Math.ceil((topMm - Math.min(k0.pos.y, k1.pos.y) + reach) * effPxPerMm), 0, heightPx - 1);

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;
    const segLen = Math.sqrt(segLenSq);
    const tx = segLen > 1e-6 ? dx / segLen : k0.normal.y;
    const ty = segLen > 1e-6 ? dy / segLen : -k0.normal.x;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const row = py * widthPx;
      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
            : 0;
        const ox = xMm - (k0.pos.x + t * dx);
        const oy = yMm - (k0.pos.y + t * dy);
        const wetR = wr0 + (wr1 - wr0) * t;
        const sd = wetR - Math.sqrt(ox * ox + oy * oy);
        const idx = row + px;
        if (sd > wetSigned[idx]) {
          wetSigned[idx] = sd;
          wetRadius[idx] = wetR;
          waterAt[idx] = w0 + (w1 - w0) * t;
          tanX[idx] = tx;
          tanY[idx] = ty;
        }
      }
    }
  }

  // --- Pass 2: hand-made wet boundary, dissolution of the wax, pigment source ---
  const wetMask = new Float32Array(nPx);
  const pigment = new Float32Array(nPx);
  const dissolved = new Float32Array(nPx);
  const edgeDistPx = new Float32Array(nPx);
  let anyWet = false;

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const row = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = row + px;
      const sd0 = wetSigned[idx];
      if (sd0 < -1e5) continue;
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const water = waterAt[idx];
      const water01 = clamp01(water);
      const wetR = Math.max(0.2, wetRadius[idx]);

      // The brush does not follow the crayon mark exactly: slow wobble of the wet boundary,
      // a finer ripple, and the water creeping a little further along the paper valleys.
      const sway = fbm2D(xMm * 0.15, yMm * 0.15, seedNum + 173, 2);
      const wobble = fbm2D(xMm * 0.42, yMm * 0.42, seedNum + 311, 3);
      const ripple = fbm2D(xMm * 1.9, yMm * 1.9, seedNum + 709, 2);
      const h = paperH[idx];
      const sd =
        sd0 +
        wetR * (0.3 + 0.7 * water01) * wobbleAmt * (0.5 * sway + 0.42 * wobble + 0.13 * ripple) +
        (0.5 - h) * 0.14 * water01;

      const halfEdge = 0.03 + Math.pow(edgeSoftness, 1.5) * 0.9 * wetR;
      const m = smoothstep(-halfEdge, halfEdge, sd) * smoothstep(0.0, 0.1, water);
      if (m <= 0.001) {
        wetSigned[idx] = sd;
        continue;
      }
      anyWet = true;
      wetSigned[idx] = sd;
      wetMask[idx] = m;
      if (sd > 0) edgeDistPx[idx] = 1e6;

      // Share of the wax pigment that goes into the water.
      const dFrac = clamp01(solubility * (1 - Math.exp(-2.3 * water))) * m;
      dissolved[idx] = dFrac;
      pigment[idx] = waxAlpha[idx] * dFrac;
    }
  }

  // --- Pass 3: distance to the drying boundary inside the wet footprint (2-pass chamfer) ---
  if (anyWet) {
    const diag = Math.SQRT2;
    for (let py = 0; py < heightPx; py++) {
      const row = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = row + px;
        if (edgeDistPx[idx] <= 0) continue;
        const touchesOutside =
          px === 0 ||
          px === widthPx - 1 ||
          py === 0 ||
          py === heightPx - 1 ||
          wetSigned[idx - 1] <= 0 ||
          wetSigned[idx + 1] <= 0 ||
          wetSigned[idx - widthPx] <= 0 ||
          wetSigned[idx + widthPx] <= 0;
        if (touchesOutside) edgeDistPx[idx] = clamp(wetSigned[idx] * effPxPerMm, 0.08, 1.0);
      }
    }
    for (let py = 0; py < heightPx; py++) {
      const row = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = row + px;
        let d = edgeDistPx[idx];
        if (d <= 0) continue;
        if (px > 0 && edgeDistPx[idx - 1] + 1 < d) d = edgeDistPx[idx - 1] + 1;
        if (py > 0) {
          const up = idx - widthPx;
          if (edgeDistPx[up] + 1 < d) d = edgeDistPx[up] + 1;
          if (px > 0 && edgeDistPx[up - 1] + diag < d) d = edgeDistPx[up - 1] + diag;
          if (px < widthPx - 1 && edgeDistPx[up + 1] + diag < d) d = edgeDistPx[up + 1] + diag;
        }
        edgeDistPx[idx] = d;
      }
    }
    for (let py = heightPx - 1; py >= 0; py--) {
      const row = py * widthPx;
      for (let px = widthPx - 1; px >= 0; px--) {
        const idx = row + px;
        let d = edgeDistPx[idx];
        if (d <= 0) continue;
        if (px < widthPx - 1 && edgeDistPx[idx + 1] + 1 < d) d = edgeDistPx[idx + 1] + 1;
        if (py < heightPx - 1) {
          const dn = idx + widthPx;
          if (edgeDistPx[dn] + 1 < d) d = edgeDistPx[dn] + 1;
          if (px < widthPx - 1 && edgeDistPx[dn + 1] + diag < d) d = edgeDistPx[dn + 1] + diag;
          if (px > 0 && edgeDistPx[dn - 1] + diag < d) d = edgeDistPx[dn - 1] + diag;
        }
        edgeDistPx[idx] = d;
      }
    }
  }

  // --- Pass 4: the dissolved pigment spreads through the water, and only through the water ---
  // Masked diffusion: blur(pigment) / blur(mask) keeps the total pigment and lets it pile up
  // against the wet boundary instead of fading out past it.
  const tmp = new Float32Array(nPx);
  const maskBlur = new Float32Array(wetMask);
  const mixWater = Math.min(maxWaterAmt, 1.6);
  const sigmaMm = meanWetR * (0.28 + mixing * mixWater);
  const sigmaPx = Math.max(1.2, sigmaMm * effPxPerMm);
  // What the whole wash holds on average: the drying edge draws from this pool, so the edge line
  // is there even where the wash itself has thinned out to almost nothing.
  let pigmentTotal = 0;
  let maskTotal = 0;
  for (let idx = 0; idx < nPx; idx++) {
    pigmentTotal += pigment[idx];
    maskTotal += wetMask[idx];
  }
  const poolMean = maskTotal > 0 ? pigmentTotal / maskTotal : 0;
  gaussianBlur(pigment, tmp, widthPx, heightPx, sigmaPx);
  gaussianBlur(maskBlur, tmp, widthPx, heightPx, sigmaPx);

  // --- Pass 5: drying (granulation, edge line), residual wax, composite ---
  const washDeep = deepenPigmentKM(palette.base, deepening);
  const rimSigmaMm = edgeLineMm + 0.1 * clamp01(maxWaterAmt) + 0.5 * edgeSoftness;
  const rimFade = 1 - 0.85 * clamp01(edgeSoftness * 1.4);
  const granAmt = clamp(field.effectiveContrast, 0, 2.5);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const row = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = row + px;
      const m = wetMask[idx];
      const wax0 = waxAlpha[idx];
      if (m <= 0.001 && wax0 <= 0.004) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = paperH[idx];
      const water = waterAt[idx];
      const water01 = clamp01(water);

      let washAlpha = 0;
      let washDensity = 0;
      if (m > 0.001) {
        // Mostly mixed by the brush across the wet width; a part stays where the crayon was heavy.
        const mixed = pigment[idx] / Math.max(0.05, maskBlur[idx]);
        const local = wax0 * dissolved[idx];
        const keepLocal = 0.3 - 0.16 * water01;
        let c = mixed * (1 - keepLocal) + local * keepLocal;

        // Brush streaks along the stroke and slow clouds where the water sat longer.
        const tx = tanX[idx];
        const ty = tanY[idx];
        const along = xMm * tx + yMm * ty;
        const across = -xMm * ty + yMm * tx;
        const streak = fbm2D(across * 1.7, along * 0.11, seedNum + 641, 2);
        const cloud = fbm2D(xMm * 0.33, yMm * 0.33, seedNum + 467, 3);
        c *= 1 + water01 * (streaks * streak + 0.8 * streaks * cloud);

        // Granulation: the pigment settles in the valleys of the paper.
        const settle = 1 - h - 0.5;
        const floc = fbm2D(xMm * 5.5, yMm * 5.5, seedNum + 503, 2);
        c *= Math.max(0.2, 1 + granAmt * granulation * (settle + 0.17 * floc));

        // Drying edge: evaporation is fastest at the boundary and drags pigment there. The line
        // is thin, sits right at the edge, and breaks where less water was left.
        const dEdgeMm = Math.max(0, edgeDistPx[idx] * invPxPerMm);
        const ring = Math.exp(-Math.pow(dEdgeMm / rimSigmaMm, 1.35));
        const rimBreak =
          0.45 + 0.75 * smoothstep(-0.35, 0.45, fbm2D(xMm * 0.21, yMm * 0.21, seedNum + 823, 2));
        const rim = edgeDark * rimFade * ring * rimBreak * (0.55 + 0.45 * water01);
        c = c * (1 - 0.2 * Math.min(edgeDark, 1.5) * rimFade * (1 - ring) + 1.6 * rim) + 0.85 * rim * poolMean;

        washDensity = tint * Math.max(0, c);
        washAlpha = (1 - Math.exp(-washDensity)) * m;
      }

      // What is left of the crayon: the ghost under the wash.
      const waxLeft = wax0 * (1 - dissolved[idx]);
      const total = 1 - (1 - waxLeft) * (1 - washAlpha);
      if (total <= 0.004) continue;

      let r = 0;
      let g = 0;
      let b = 0;
      if (waxLeft > 0.004) {
        shadeWoodyWaxPixel(field, idx, waxLeft, palette, rgb);
        r = rgb[0] * waxLeft;
        g = rgb[1] * waxLeft;
        b = rgb[2] * waxLeft;
      }
      if (washAlpha > 0.002) {
        const deepT = clamp01((washDensity - 0.8) * 0.5);
        const share = (1 - waxLeft) * washAlpha;
        r += lerp(palette.base[0], washDeep[0], deepT) * share;
        g += lerp(palette.base[1], washDeep[1], deepT) * share;
        b += lerp(palette.base[2], washDeep[2], deepT) * share;
      }

      const o = idx * 4;
      rgba[o] = clamp(Math.round(r / total), 0, 255);
      rgba[o + 1] = clamp(Math.round(g / total), 0, 255);
      rgba[o + 2] = clamp(Math.round(b / total), 0, 255);
      rgba[o + 3] = clamp(Math.round(total * 255), 0, 255);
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
