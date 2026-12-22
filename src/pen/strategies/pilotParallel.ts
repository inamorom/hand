import {
  addVec,
  dotVec,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { fbm2D, hashSeed } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { getEnvelopeAzimuthDeltaRad } from '../dynamics';
import { getPaperField, samplePaperHeight } from '../paper';
import {
  deepenPigmentKM,
  mixPigmentsKM,
  parseInkColorRgb,
} from '../pigment';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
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
 * Exact analytical signed distance and closest parameter `t` from point `(pb, pt)` to
 * a moving oriented rectangle `[b(t) - halfW, b(t) + halfW] x [tp(t) - halfT, tp(t) + halfT]`
 * swept linearly from `(b0, t0)` to `(b1, t1)` for `t in [0, 1]`.
 *
 * Returns:
 * - `signedDist`: < 0 strictly inside the swept blade (magnitude = depth from nearest rim),
 *                 > 0 Euclidean distance outside the swept blade.
 * - `tBest`: parameter in `[0, 1]` along the segment.
 * - `bladeU`: normalized signed position along the 3.8 mm steel blade in `[-1, 1]`.
 */
function sweptPlateDistance(
  pb: number,
  pt: number,
  b0: number,
  t0: number,
  b1: number,
  t1: number,
  halfW: number,
  halfT: number
): { signedDist: number; tBest: number; bladeU: number } {
  const db = b1 - b0;
  const dt = t1 - t0;
  const eb0 = pb - b0;
  const et0 = pt - t0;

  // Solve |eb0 - t*db| <= halfW and |et0 - t*dt| <= halfT on t in [0, 1]
  let lo = 0;
  let hi = 1;
  let insidePossible = true;

  if (Math.abs(db) < 1e-9) {
    if (Math.abs(eb0) > halfW) insidePossible = false;
  } else {
    const a = (eb0 - halfW) / db;
    const b = (eb0 + halfW) / db;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) insidePossible = false;
  }

  if (insidePossible) {
    if (Math.abs(dt) < 1e-9) {
      if (Math.abs(et0) > halfT) insidePossible = false;
    } else {
      const a = (et0 - halfT) / dt;
      const b = (et0 + halfT) / dt;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      if (lo > hi) insidePossible = false;
    }
  }

  if (insidePossible) {
    // Strictly inside swept plate! Maximize interior margin along [lo, hi]
    const tMid = 0.5 * (lo + hi);
    const eb = eb0 - tMid * db;
    const et = et0 - tMid * dt;
    const marginB = halfW - Math.abs(eb);
    const marginT = halfT - Math.abs(et);
    const innerMargin = Math.min(marginB, marginT);
    return {
      signedDist: -Math.max(0, innerMargin),
      tBest: tMid,
      bladeU: clamp(eb / Math.max(1e-5, halfW), -1, 1),
    };
  }

  // Outside: Euclidean distance to swept box is minimized at one of the finite boundary candidates (zero-allocation)
  let bestDistSq = Infinity;
  let bestT = 0;
  let bestEb = eb0;
  const evalCand = (tcRaw: number) => {
    const tc = tcRaw <= 0 ? 0 : tcRaw >= 1 ? 1 : tcRaw;
    const eb = eb0 - tc * db;
    const et = et0 - tc * dt;
    const ox = Math.max(0, Math.abs(eb) - halfW);
    const oy = Math.max(0, Math.abs(et) - halfT);
    const dSq = ox * ox + oy * oy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = tc;
      bestEb = eb;
    }
  };

  evalCand(0);
  evalCand(1);
  if (Math.abs(db) > 1e-9) {
    evalCand(eb0 / db);
    evalCand((eb0 - halfW) / db);
    evalCand((eb0 + halfW) / db);
  }
  if (Math.abs(dt) > 1e-9) {
    evalCand(et0 / dt);
    evalCand((et0 - halfT) / dt);
    evalCand((et0 + halfT) / dt);
  }
  const lenSq = db * db + dt * dt;
  if (lenSq > 1e-10) {
    evalCand((eb0 * db + et0 * dt) / lenSq);
  }

  return {
    signedDist: Math.sqrt(bestDistSq),
    tBest: bestT,
    bladeU: clamp(bestEb / Math.max(1e-5, halfW), -1, 1),
  };
}

/**
 * Pilot Parallel 3.8 mm Plate Pen with Kubelka-Munk Two-Tone Bleed (`s-pilot-parallel`):
 * Stress-tests razor chisel plate geometry + physical Kubelka-Munk two-tone ink mixing
 * inside a single stroke.
 *
 * - Sweeps an exact fixed-angle razor parallel steel plate (`baseWidthMm ~ 3.8 mm`,
 *   `nibAngleDeg ~ 35°`, crisp corner geometry) into a `RasterStampLayer` (`blendMode: 'multiply'`).
 * - Smoothly mixes `inkColor` (e.g. `#141416` black) on one plate edge / stroke start into
 *   `secondaryInkColor` (e.g. `#1533A8` ultramarine) via `mixPigmentsKM` across both the
 *   3.8 mm blade width AND along stroke arc length!
 * - Adds subtle wet-edge capillary bleeding along the blade rim modulated by paper fibers.
 */
export function generatePilotParallelStrategy(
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
  const primaryRgb = parseInkColorRgb(inkColor || params.defaultInkColor);
  const secondaryRgb = parseInkColorRgb(params.secondaryInkColor || '#1533A8');

  const baseNibAngleRad =
    ((Number.isFinite(params.nibAngleDeg) ? params.nibAngleDeg : 35) * Math.PI) / 180;
  const plateW = clamp(
    Number.isFinite(params.baseWidthMm) && params.baseWidthMm > 0 ? params.baseWidthMm : 3.8,
    0.25,
    48
  );
  const thickRatio = clamp(
    Number.isFinite(params.nibThicknessRatio) && params.nibThicknessRatio > 0
      ? params.nibThicknessRatio
      : 0.08,
    0.02,
    1.5
  );
  // Razor twin-steel-plate thickness stays ultra-fine for sharp corners
  const plateT = clamp(
    plateW * thickRatio,
    0.075,
    thickRatio <= 0.25 ? 0.34 : Math.min(18, plateW * thickRatio)
  );
  const baseHalfW = plateW * 0.5;
  const halfT = plateT * 0.5;
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.014,
    0,
    4.0
  );
  const bleedReachMm = clamp(0.18 + edgeRoughMm * 0.85, 0.14, 3.6);
  const dwellPoolFactor = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.22,
    0,
    4.0
  );

  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const sampleAngles = new Float64Array(n);
  const sampleHalfW = new Float64Array(n);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const localAngleRad = baseNibAngleRad + getEnvelopeAzimuthDeltaRad(k);
    sampleAngles[i] = localAngleRad;
    const wScale =
      k.widthScale !== undefined && Number.isFinite(k.widthScale)
        ? clamp(k.widthScale, 0.05, 8.0)
        : 1;
    const hw = clamp(baseHalfW * wScale, 0.12, 26);
    sampleHalfW[i] = hw;

    const bladeDir = rotVec({ x: 1, y: 0 }, localAngleRad);
    const thickDir = perpLeft(bladeDir);
    const halfBladeVec = scaleVec(bladeDir, hw);
    const halfThickVec = scaleVec(thickDir, halfT);

    const c0 = addVec(k.pos, addVec(halfBladeVec, halfThickVec));
    const c1 = addVec(k.pos, subVec(halfThickVec, halfBladeVec));
    const c2 = subVec(k.pos, addVec(halfBladeVec, halfThickVec));
    const c3 = addVec(k.pos, subVec(halfBladeVec, halfThickVec));
    const corners = [c0, c1, c2, c3];

    let minProj = Infinity;
    let maxProj = -Infinity;
    let minPt = c0;
    let maxPt = c0;
    for (let j = 0; j < 4; j++) {
      const p = corners[j];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;

      const proj = dotVec(subVec(p, k.pos), k.normal);
      if (proj > maxProj) {
        maxProj = proj;
        maxPt = p;
      }
      if (proj < minProj) {
        minProj = proj;
        minPt = p;
      }
    }
    leftEdge[i] = maxPt;
    rightEdge[i] = minPt;
  }

  const padMm = clamp(Math.max(0.75, bleedReachMm + 0.45), 0.6, 26);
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
  // Keep total pixel budget fast & OOM-safe when Break mode widens plate dramatically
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

  const bestSignedDist = new Float32Array(nPx);
  bestSignedDist.fill(1e9);
  const bestCenterDistSq = new Float32Array(nPx);
  bestCenterDistSq.fill(1e9);
  const bestBladeU = new Float32Array(nPx);
  const bestArcU = new Float32Array(nPx);
  const bestArcMm = new Float32Array(nPx);
  const bestSpeed = new Float32Array(nPx);
  const bestDwellEnd = new Float32Array(nPx);

  const segCount = Math.max(1, n - 1);
  // In Break mode with giant plate widths (> 8 mm), stride dense sub-mm samples cleanly so interaction stays real-time
  const segStride =
    baseHalfW > 4.5 ? clamp(Math.floor(baseHalfW * 0.45), 1, 8) : 1;

  for (let i = 0; i < segCount; i += segStride) {
    const k0 = kinematics[i];
    const i1 = Math.min(i + segStride, n - 1);
    const k1 = kinematics[i1];
    const segAngle = 0.5 * (sampleAngles[i] + sampleAngles[i1]);
    const bladeDir = rotVec({ x: 1, y: 0 }, segAngle);
    const thickDir = perpLeft(bladeDir);
    const segHalfW = 0.5 * (sampleHalfW[i] + sampleHalfW[i1]);

    const b0 = k0.pos.x * bladeDir.x + k0.pos.y * bladeDir.y;
    const t0 = k0.pos.x * thickDir.x + k0.pos.y * thickDir.y;
    const b1 = k1.pos.x * bladeDir.x + k1.pos.y * bladeDir.y;
    const t1 = k1.pos.x * thickDir.x + k1.pos.y * thickDir.y;
    const segDx = k1.pos.x - k0.pos.x;
    const segDy = k1.pos.y - k0.pos.y;
    const segLenSq = segDx * segDx + segDy * segDy;

    const bladeExtentX =
      Math.abs(bladeDir.x * segHalfW) + Math.abs(thickDir.x * halfT) + bleedReachMm + 0.12;
    const bladeExtentY =
      Math.abs(bladeDir.y * segHalfW) + Math.abs(thickDir.y * halfT) + bleedReachMm + 0.12;

    const px0 = clamp(
      Math.floor((Math.min(k0.pos.x, k1.pos.x) - bladeExtentX - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1
    );
    const px1 = clamp(
      Math.ceil((Math.max(k0.pos.x, k1.pos.x) + bladeExtentX - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1
    );
    const py0 = clamp(
      Math.floor((topMm - (Math.max(k0.pos.y, k1.pos.y) + bladeExtentY)) * effPxPerMm),
      0,
      heightPx - 1
    );
    const py1 = clamp(
      Math.ceil((topMm - (Math.min(k0.pos.y, k1.pos.y) - bladeExtentY)) * effPxPerMm),
      0,
      heightPx - 1
    );

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOffset = py * widthPx;

      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const pb = xMm * bladeDir.x + yMm * bladeDir.y;
        const pt = xMm * thickDir.x + yMm * thickDir.y;

        const res = sweptPlateDistance(pb, pt, b0, t0, b1, t1, segHalfW, halfT);
        if (res.signedDist > bleedReachMm + invPxPerMm) continue;

        const idx = rowOffset + px;
        if (res.signedDist < bestSignedDist[idx]) {
          bestSignedDist[idx] = res.signedDist;
        }

        // Choose pigment coordinates (bladeU, arcU) from the nearest perpendicular spine projection
        // so curved strokes transition seamlessly with zero interior segment seams
        const tProj =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * segDx + (yMm - k0.pos.y) * segDy) / segLenSq)
            : res.tBest;
        const cx = k0.pos.x + tProj * segDx;
        const cy = k0.pos.y + tProj * segDy;
        const cDistSq = (xMm - cx) * (xMm - cx) + (yMm - cy) * (yMm - cy);

        if (cDistSq < bestCenterDistSq[idx]) {
          bestCenterDistSq[idx] = cDistSq;
          const bProj = b0 + tProj * (b1 - b0);
          bestBladeU[idx] = clamp((pb - bProj) / Math.max(1e-5, segHalfW), -1, 1);
          bestArcU[idx] = k0.u + (k1.u - k0.u) * tProj;
          bestArcMm[idx] = k0.s + (k1.s - k0.s) * tProj;
          bestSpeed[idx] = k0.speed + (k1.speed - k0.speed) * tProj;
          bestDwellEnd[idx] = k0.dwellEnd + (k1.dwellEnd - k0.dwellEnd) * tProj;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const grainContrast = clamp(
    Number.isFinite(params.grainContrast) ? params.grainContrast : 0.42,
    0,
    3.5
  );
  const rgba = new Uint8ClampedArray(nPx * 4);
  // Crisp sub-pixel razor plate anti-aliasing preserves razor edges & ultra-fine steel corners
  const aaWidthMm = Math.max(0.018, invPxPerMm * 0.62);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOffset + px;
      const sdRaw = bestSignedDist[idx];
      if (sdRaw > bleedReachMm + aaWidthMm) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);

      const bladeU = bestBladeU[idx]; // [-1, 1] across the 3.8 mm steel plate
      const arcU = clamp01(bestArcU[idx]);
      const sCurr = bestArcMm[idx];
      const speed = bestSpeed[idx];
      const dwellEnd = bestDwellEnd[idx];

      // Only roughen plate edge noticeably when edgeRoughnessMm is pushed above razor default
      const edgeNoise =
        edgeRoughMm > 0.025
          ? fbm2D(xMm * 2.4, yMm * 2.4, seedNum + 503, 2) * (edgeRoughMm - 0.02) * 0.55
          : 0;
      const sd = sdRaw + edgeNoise;

      // 1. Razor-crisp steel plate alpha with tight subpixel AA
      const coreAlpha = 1 - smoothstep(-aaWidthMm * 0.45, aaWidthMm * 0.55, sd);

      // 2. Subtle wet capillary bleeding along outer blade rim driven by paper fibers
      let bleedAlpha = 0;
      if (sd > -aaWidthMm && sd <= bleedReachMm) {
        const fiberReach =
          bleedReachMm *
          (0.38 + 0.62 * (1 - h)) *
          (0.68 + 0.5 * (0.5 + 0.5 * fbm2D(xMm * 4.4, yMm * 4.4, seedNum + 733, 2)));
        if (sd < fiberReach) {
          const rimFade = 1 - smoothstep(0, Math.max(0.03, fiberReach), Math.max(0, sd));
          bleedAlpha = rimFade * rimFade * 0.28 * clamp(1.15 - speed * 0.25, 0.45, 1.1);
        }
      }

      // Parallel-plate subtle micro-flow tracks & delicate paper tooth bite
      const plateStreak =
        0.5 + 0.5 * fbm2D(bladeU * 5.2, sCurr * 0.24, seedNum + 211, 2);
      const paperMod =
        1 - Math.min(0.65, grainContrast * 0.12) * (1 - h) * (0.68 + 0.32 * (1 - plateStreak));

      // Darker, richer lift-off end pooling where twin steel plates snap off paper
      const liftOffPool =
        smoothstep(0.86, 0.995, arcU) *
        (0.5 + 0.5 * clamp01(1.1 - speed * 0.45 + dwellEnd * 0.55)) *
        clamp(0.55 + dwellPoolFactor * 1.4, 0.3, 2.2);
      const touchDownMeniscus = smoothstep(0.07, 0.0, arcU) * 0.26;

      const corePeak = Math.min(0.985, 0.92 + liftOffPool * 0.065);
      const alpha = clamp01(Math.max(coreAlpha * corePeak * paperMod, bleedAlpha));
      if (alpha <= 0.005) continue;

      // 3. Kubelka-Munk two-tone ink bleeding: longitudinal sweep + contrasting lateral plate bleed!
      // Models the authentic Pilot Parallel "nib-kiss": contrasting ink channels run along opposite
      // steel corners while transitioning longitudinally along the stroke arc length.
      const bladeFrac = clamp01((bladeU + 1) * 0.5);
      const lateralContrast = smoothstep(0.08, 0.92, bladeFrac) - 0.5;
      const fluidFilament =
        fbm2D(bladeU * 3.1, sCurr * 0.14, seedNum + 409, 3) * 0.11;
      const diagFront = clamp01(
        arcU * 1.14 + lateralContrast * 0.86 + fluidFilament
      );

      // Compensate for optical tinting-strength disparity when mixing carbon black
      // (K/S ~ 32) with translucent dye ink (K/S ~ 0.5..4) so the mid-stroke transition
      // reveals luminous intermediate indigo/teal hues instead of staying blackened until u=0.95.
      const lumA =
        (0.2126 * primaryRgb[0] +
          0.7152 * primaryRgb[1] +
          0.0722 * primaryRgb[2]) /
        255;
      const lumB =
        (0.2126 * secondaryRgb[0] +
          0.7152 * secondaryRgb[1] +
          0.0722 * secondaryRgb[2]) /
        255;
      let mixT = diagFront;
      if (lumA < 0.15 && lumB > lumA + 0.06) {
        mixT = Math.pow(diagFront, 0.42);
      } else if (lumB < 0.15 && lumA > lumB + 0.06) {
        mixT = 1 - Math.pow(1 - diagFront, 0.42);
      }

      const kmMixed = mixPigmentsKM(primaryRgb, secondaryRgb, mixT);

      // Inner liquid rim concentration + darker lift-off end pooling meniscus
      const innerRim =
        sd <= 0 ? smoothstep(-0.22, -0.015, sd) * 0.36 : 0;
      const slowPool = smoothstep(0.88, 0.35, speed) * 0.18;
      const kmDepth = clamp(
        innerRim + slowPool + liftOffPool * 0.54 + touchDownMeniscus * 0.25 - (sd > 0 ? 0.14 : 0),
        -0.3,
        1.6
      );
      const [rOut, gOut, bOut] = deepenPigmentKM(kmMixed, kmDepth);

      const outIdx = idx * 4;
      rgba[outIdx] = rOut;
      rgba[outIdx + 1] = gOut;
      rgba[outIdx + 2] = bOut;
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
        kind: 'pilot-parallel',
        blendMode: params.blendMode ?? 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
  };
}
