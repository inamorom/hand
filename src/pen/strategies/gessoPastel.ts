import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm2D, hashSeed, mulberry32 } from '../../core/prng';
import {
  computeStrokeWidthMm,
  getEnvelopeAzimuthDeltaRad,
  getEnvelopeTiltScale,
} from '../dynamics';
import { getPaperField, getPaperPhysicalProps, samplePaperHeight } from '../paper';
import { parseInkColorRgb } from '../pigment';
import { resolvePaperTileScaleMm } from './woodyWax';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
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
 * Exact analytical minimum of the oriented rectangular stick Chebyshev norm
 * `max(|U(t)|, |V(t)|)` over `t in [0, 1]` where `U(t) = u0 - t*du`, `V(t) = v0 - t*dv`.
 * Produces razor-crisp swept rectangular Conté chalk facets with zero stamp stepping.
 */
function minSweptBoxNorm(
  u0: number,
  du: number,
  v0: number,
  dv: number,
): { norm: number; tBest: number; uAtBest: number; vAtBest: number } {
  let bestNorm = Infinity;
  let bestT = 0;
  let bestU = u0;
  let bestV = v0;

  const tryT = (rawT: number) => {
    const t = clamp01(rawT);
    const u = u0 - t * du;
    const v = v0 - t * dv;
    const m = Math.max(Math.abs(u), Math.abs(v));
    if (m < bestNorm) {
      bestNorm = m;
      bestT = t;
      bestU = u;
      bestV = v;
    }
  };

  tryT(0);
  tryT(1);
  if (Math.abs(du) > 1e-8) tryT(u0 / du);
  if (Math.abs(dv) > 1e-8) tryT(v0 / dv);
  const diffSlope = du - dv;
  if (Math.abs(diffSlope) > 1e-8) tryT((u0 - v0) / diffSlope);
  const sumSlope = du + dv;
  if (Math.abs(sumSlope) > 1e-8) tryT((u0 + v0) / sumSlope);

  return { norm: bestNorm, tBest: bestT, uAtBest: bestU, vAtBest: bestV };
}

/**
 * Gio's Beloved *Gessi*! (`s-gesso-pastel` Soft Chalk Pastel & `s-gesso-conte` Rectangular Conté Gessetto):
 * - Emits `blendMode: 'normal'` so opaque powdery matte chalks (ivory, ultramarine, sanguine,
 *   ochre) sit physically ON TOP of dark Slate, Warm Kraft, or Cotton grounds without multiplying away!
 * - `s-gesso-pastel`: Broad velvety stick (~6.5 mm) catching paper tooth crests strongly with
 *   opaque matte pigment, crisp uninked valleys on light/medium pressure, directional smudge/stump
 *   blending smear (`smudgeAmount`), and loose stochastic chalk dust micro-crumbs (`dustScatterMm`).
 * - `s-gesso-conte`: Oriented rectangular Conté carré tilted at `nibAngleDeg`, smoothly flipping
 *   between crisp ~1.1 mm architectural facet lines and ~8.2 mm sweeping sculptural chalk planes
 *   depending on stroke direction, with firm crumbly Conté bite and fine architectural dust halo.
 */
export function generateGessoPastelStrategy(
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
  const isConte = params.strategy === 's-gesso-conte';
  const [baseR, baseG, baseB] = parseInkColorRgb(inkColor || params.defaultInkColor);

  const chalkOpacity = clamp(
    params.chalkOpacity !== undefined && Number.isFinite(params.chalkOpacity)
      ? params.chalkOpacity
      : isConte
        ? 0.95
        : 0.92,
    0.15,
    1.0,
  );
  const dustScatterMm = clamp(
    params.dustScatterMm !== undefined && Number.isFinite(params.dustScatterMm)
      ? params.dustScatterMm
      : isConte
        ? 1.55
        : 2.4,
    0,
    7.0,
  );
  const smudgeAmount = clamp01(
    params.smudgeAmount !== undefined && Number.isFinite(params.smudgeAmount)
      ? params.smudgeAmount
      : isConte
        ? 0.24
        : 0.42,
  );
  const hasSampleWetness = kinematics.some((k) => k.wetness !== undefined);

  // Oriented stick basis for Rectangular Conté Gessetto (preserve explicit 0 deg!)
  const angleDeg =
    params.nibAngleDeg !== undefined && Number.isFinite(params.nibAngleDeg)
      ? params.nibAngleDeg
      : 32;
  const baseStickAngleRad = (angleDeg * Math.PI) / 180;

  const conteLengthBaseMm = Math.max(
    4.0,
    params.maxWidthMm >= 5.5 ? params.maxWidthMm : Math.max(8.2, params.baseWidthMm * 1.45),
  );
  const conteThickBaseMm = clamp(
    params.minWidthMm > 0.3 && params.minWidthMm < 2.2
      ? params.minWidthMm
      : conteLengthBaseMm * clamp(params.nibThicknessRatio || 0.14, 0.09, 0.24),
    0.8,
    1.9,
  );

  const halfWidths = new Float64Array(n);
  const conteHalfL = new Float64Array(n);
  const conteHalfT = new Float64Array(n);
  const sampleStickAngles = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxReach = 0.8;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const tiltScale = getEnvelopeTiltScale(k, 1.12, 1.35);
    const localAngleRad = baseStickAngleRad + getEnvelopeAzimuthDeltaRad(k);
    sampleStickAngles[i] = localAngleRad;

    if (isConte) {
      const sUx = Math.cos(localAngleRad);
      const sUy = Math.sin(localAngleRad);
      const wScale =
        k.widthScale !== undefined && Number.isFinite(k.widthScale)
          ? clamp(k.widthScale, 0.2, 2.6)
          : 1;
      const pMod = 0.82 + 0.26 * k.pressure;
      const hl = conteLengthBaseMm * 0.5 * pMod * wScale * tiltScale;
      const ht = conteThickBaseMm * 0.5 * (0.88 + 0.22 * k.pressure) * wScale;
      conteHalfL[i] = hl;
      conteHalfT[i] = ht;
      // Projected cross-stroke half-width of the oriented rectangular stick
      const projNorm = Math.abs(sUx * k.normal.x + sUy * k.normal.y);
      const projTan = Math.abs(sUx * k.tangent.x + sUy * k.tangent.y);
      const hw = Math.max(0.42, hl * projNorm + ht * projTan);
      halfWidths[i] = hw;
      leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
      rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

      const boxRad = Math.hypot(hl, ht) + 0.25;
      if (boxRad > maxReach) maxReach = boxRad;
      if (k.pos.x - boxRad < minX) minX = k.pos.x - boxRad;
      if (k.pos.y - boxRad < minY) minY = k.pos.y - boxRad;
      if (k.pos.x + boxRad > maxX) maxX = k.pos.x + boxRad;
      if (k.pos.y + boxRad > maxY) maxY = k.pos.y + boxRad;
    } else {
      const rawW = computeStrokeWidthMm(k, params) * tiltScale;
      const hw = Math.max(0.35, rawW * 0.5);
      halfWidths[i] = hw;
      leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
      rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

      const rReach = hw * 1.12;
      if (rReach > maxReach) maxReach = rReach;
      if (k.pos.x - rReach < minX) minX = k.pos.x - rReach;
      if (k.pos.y - rReach < minY) minY = k.pos.y - rReach;
      if (k.pos.x + rReach > maxX) maxX = k.pos.x + rReach;
      if (k.pos.y + rReach > maxY) maxY = k.pos.y + rReach;
    }
  }

  // Generous bounds padding so loose chalk dust halo & smudge tails never clip
  const maxSmudgePad = hasSampleWetness ? Math.max(smudgeAmount, 0.92) : smudgeAmount;
  const padMm = Math.max(1.4, dustScatterMm * 1.38 + maxSmudgePad * 0.9 + 0.85);
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(pxPerMm, 4, 32);
  const maxDimPx = 2200;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm),
    );
    effPxPerMm = Math.max(2, effPxPerMm * scaleDown);
  }

  const widthPx = Math.max(1, Math.ceil(rawWidth * effPxPerMm));
  const heightPx = Math.max(1, Math.ceil(rawHeight * effPxPerMm));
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
  const bestWetness = hasSampleWetness ? new Float32Array(nPx) : null;
  if (bestWetness) bestWetness.fill(smudgeAmount);
  // Distance (mm) outside the stick perimeter for powdery chalk dust halo
  const haloDistMm = new Float32Array(nPx);
  haloDistMm.fill(1e6);

  const segCount = Math.max(1, n - 1);
  const haloReachMm = dustScatterMm * 1.25;

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const i1 = Math.min(i + 1, n - 1);
    const k1 = kinematics[i1];

    const segBodyR = isConte
      ? Math.max(
          Math.hypot(conteHalfL[i], conteHalfT[i]),
          Math.hypot(conteHalfL[i1], conteHalfT[i1]),
        ) + 0.2
      : Math.max(halfWidths[i], halfWidths[i1]) * 1.12 + 0.2;
    const segMaxR = segBodyR + haloReachMm;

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

    const segStickAngle = 0.5 * (sampleStickAngles[i] + sampleStickAngles[i1]);
    const stickUx = Math.cos(segStickAngle);
    const stickUy = Math.sin(segStickAngle);
    const stickVx = -stickUy;
    const stickVy = stickUx;

    const hlMid = isConte ? 0.5 * (conteHalfL[i] + conteHalfL[i1]) : 1;
    const htMid = isConte ? 0.5 * (conteHalfT[i] + conteHalfT[i1]) : 1;
    const invHL = 1 / Math.max(0.2, hlMid);
    const invHT = 1 / Math.max(0.2, htMid);
    const duStick = (dx * stickUx + dy * stickUy) * invHL;
    const dvStick = (dx * stickVx + dy * stickVy) * invHT;
    const w0 = k0.wetness ?? smudgeAmount;
    const w1 = k1.wetness ?? smudgeAmount;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const idx = rowOff + px;

        let t: number;
        let crown = 0;
        let outDistMm = 1e6;
        let latNorm = 0;
        let refR = 1;

        if (isConte) {
          const ox0 = xMm - k0.pos.x;
          const oy0 = yMm - k0.pos.y;
          const u0 = (ox0 * stickUx + oy0 * stickUy) * invHL;
          const v0 = (ox0 * stickVx + oy0 * stickVy) * invHT;
          const res = minSweptBoxNorm(u0, duStick, v0, dvStick);
          t = res.tBest;

          const exU = Math.max(0, Math.abs(res.uAtBest) - 1) * hlMid;
          const exV = Math.max(0, Math.abs(res.vAtBest) - 1) * htMid;
          outDistMm = Math.hypot(exU, exV);
          if (outDistMm > haloReachMm) continue;

          if (outDistMm < haloDistMm[idx]) {
            haloDistMm[idx] = outDistMm;
          }

          if (res.norm <= 1.06) {
            // Crisp architectural Conté bevel: sharp outer facet walls + subtle asymmetric lean toward -u edge
            const edgeCrisp = 1 - smoothstep(0.76, 1.05, res.norm);
            const leanBias = 0.84 + 0.24 * clamp01((0.75 - res.uAtBest) * 0.55);
            crown = edgeCrisp * leanBias;
            latNorm = clamp(res.uAtBest, -1.1, 1.1);
            refR = Math.max(0.8, halfWidths[i] + (halfWidths[i1] - halfWidths[i]) * t);
          }
        } else {
          t =
            segLenSq > 1e-10
              ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
              : 0;
          const cx = k0.pos.x + t * dx;
          const cy = k0.pos.y + t * dy;
          const ox = xMm - cx;
          const oy = yMm - cy;
          const r = Math.max(0.25, halfWidths[i] + (halfWidths[i1] - halfWidths[i]) * t);
          const dist = Math.hypot(ox, oy);
          outDistMm = Math.max(0, dist - r);
          if (outDistMm > haloReachMm) continue;

          if (outDistMm < haloDistMm[idx]) {
            haloDistMm[idx] = outDistMm;
          }

          const rNorm = dist / r;
          if (rNorm <= 1.09) {
            // Broad velvety round pastel stick with soft powdery feathered shoulder
            crown = 1 - smoothstep(0.36, 1.07, rNorm);
            let nx = k0.normal.x + (k1.normal.x - k0.normal.x) * t;
            let ny = k0.normal.y + (k1.normal.y - k0.normal.y) * t;
            const nLen = Math.hypot(nx, ny);
            if (nLen > 1e-6) {
              nx /= nLen;
              ny /= nLen;
            }
            latNorm = clamp((ox * nx + oy * ny) / r, -1.15, 1.15);
            refR = r;
          }
        }

        if (crown <= 0.002) {
          // Record local tangent/pressure even in outer halo for smudge/dust alignment
          if (maxExposure[idx] <= 0.002 && outDistMm <= haloDistMm[idx] + 1e-5) {
            const tx = k0.tangent.x + (k1.tangent.x - k0.tangent.x) * t;
            const ty = k0.tangent.y + (k1.tangent.y - k0.tangent.y) * t;
            const tl = Math.hypot(tx, ty) || 1;
            bestTanX[idx] = tx / tl;
            bestTanY[idx] = ty / tl;
            bestPressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
            if (bestWetness) {
              bestWetness[idx] = clamp01(w0 + (w1 - w0) * t);
            }
          }
          continue;
        }

        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;
        const sCurr = k0.s + (k1.s - k0.s) * t;

        const speedFactor = clamp(1.12 - 0.14 * speed, 0.72, 1.24);
        const exposure = crown * (0.18 + 0.92 * pressure) * speedFactor;

        // Arc-length separated pass tracking so curves never self-blob while crossings layer thickly
        const sepThreshold = Math.max(4.5, refR * 1.45);
        const reenterGap = Math.max(1.5, refR * 0.45);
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
          if (bestWetness) {
            bestWetness[idx] = clamp01(w0 + (w1 - w0) * t);
          }
          const tx = k0.tangent.x + (k1.tangent.x - k0.tangent.x) * t;
          const ty = k0.tangent.y + (k1.tangent.y - k0.tangent.y) * t;
          const tl = Math.hypot(tx, ty) || 1;
          bestTanX[idx] = tx / tl;
          bestTanY[idx] = ty / tl;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const effectiveContrast = clamp(
    (params.grainContrast > 0 ? params.grainContrast : isConte ? 0.84 : 0.78) *
      (0.5 + 0.65 * paperProps.roughness),
    0.26,
    1.15,
  );
  const effPressureFill = clamp01(params.pressureFill > 0 ? params.pressureFill : isConte ? 0.66 : 0.62);

  // --- Pass 1: Powdery opaque chalk crest deposition ---
  const paperH = new Float32Array(nPx);
  const rawChalk = new Float32Array(nPx);
  const powderSparkle = new Float32Array(nPx);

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
      const revisitBoost = Math.min(0.48, revisit * 0.52);

      // Dry powdery chalk micro-striations & crumbly stick tooth
      const stickGrain = fbm2D(
        bestLatNorm[idx] * (isConte ? 6.8 : 4.4),
        bestArc[idx] * 0.24,
        seedNum + 211,
        3,
      );
      const fineCrumb = fbm2D(xMm * 4.6, yMm * 4.6, seedNum + 641, 2);
      const microDust = fbm2D(xMm * 9.5, yMm * 9.5, seedNum + 1231, 2);
      powderSparkle[idx] = 0.5 + 0.5 * microDust;

      const grainMul = (isConte ? 0.8 : 0.76) + (isConte ? 0.36 : 0.42) * (0.5 + 0.5 * stickGrain);
      const effExp = clamp01((baseExp + revisitBoost) * grainMul);

      // Strong crest bite leaving textured paper valleys exposed at light/medium pressure
      const valleyResistance =
        Math.pow(1 - h, isConte ? 1.02 : 1.1) * (0.46 + 0.76 * effectiveContrast);
      const localWetBoost = bestWetness ? (bestWetness[idx] - 0.4) * 0.22 : 0;
      const chalkDrive =
        effExp * (0.54 + 0.94 * clamp01(effPressureFill + localWetBoost)) + revisitBoost * 0.3;
      const contact = chalkDrive - valleyResistance + fineCrumb * (isConte ? 0.095 : 0.075);

      const edgeEnv = smoothstep(0.015, isConte ? 0.1 : 0.16, baseExp);
      const rawA = smoothstep(-0.04, isConte ? 0.18 : 0.22, contact) * edgeEnv;
      const localOpacity = bestWetness
        ? clamp(chalkOpacity * (0.78 + 0.28 * bestWetness[idx]), 0.15, 1.0)
        : chalkOpacity;
      rawChalk[idx] = clamp01(rawA * localOpacity);
    }
  }

  // --- Pass 2: Directional smudge / stump blending smear ---
  const finalChalk = new Float32Array(nPx);
  const dustOverlay = new Float32Array(nPx);

  if (smudgeAmount > 0.004 || hasSampleWetness) {
    const tapDists = [0.1, 0.24, 0.42, 0.64, 0.88];
    const tapW = [0.34, 0.27, 0.19, 0.12, 0.08];

    for (let py = 0; py < heightPx; py++) {
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const hDist = haloDistMm[idx];
        const rawA = rawChalk[idx];
        if (hDist > 1.2 && rawA <= 0.002) continue;

        const localSmudge = bestWetness
          ? clamp01(0.04 + 0.94 * bestWetness[idx])
          : smudgeAmount;
        if (localSmudge <= 0.004) {
          finalChalk[idx] = rawA;
          continue;
        }
        const reachScale = 0.55 + 0.95 * localSmudge;

        const tx = bestTanX[idx];
        const ty = bestTanY[idx];
        const hHere = paperH[idx];
        const press = bestPressure[idx];
        // Upstream in image coords: world (-tx, -ty) => pixel (-tx, +ty)
        const upPxX = -tx * effPxPerMm;
        const upPxY = ty * effPxPerMm;
        // Slight lateral cross-stump softening perpendicular to tangent
        const latPxX = -ty * effPxPerMm;
        const latPxY = -tx * effPxPerMm;

        let carry = 0;
        for (let k = 0; k < tapDists.length; k++) {
          const dMm = tapDists[k] * reachScale * (0.74 + 0.42 * press);
          const upVal = sampleBufBilinear(
            rawChalk,
            widthPx,
            heightPx,
            px + upPxX * dMm,
            py + upPxY * dMm,
          );
          if (upVal <= 0.01) continue;
          const upH = sampleBufBilinear(
            paperH,
            widthPx,
            heightPx,
            px + upPxX * dMm,
            py + upPxY * dMm,
          );
          const leeFactor = clamp01((upH - hHere) * 1.85 + 0.34);
          carry += upVal * tapW[k] * leeFactor;
        }

        // Soft velvety stump side-bloom into immediate edge valleys
        const sideStep = (0.14 + 0.22 * localSmudge) * effPxPerMm;
        const sideA = sampleBufBilinear(rawChalk, widthPx, heightPx, px + latPxX * sideStep, py + latPxY * sideStep);
        const sideB = sampleBufBilinear(rawChalk, widthPx, heightPx, px - latPxX * sideStep, py - latPxY * sideStep);
        const sideSoft = 0.5 * (sideA + sideB) * localSmudge * 0.28 * (0.45 + 0.55 * hHere);

        const smudgeFalloff = 1 - smoothstep(0.0, 0.72 * reachScale, hDist);
        const powderAdd = (carry * localSmudge * 0.78 + sideSoft) * smudgeFalloff;
        finalChalk[idx] = clamp01(rawA + powderAdd * (1 - rawA * 0.55));
      }
    }
  } else {
    finalChalk.set(rawChalk);
  }

  // --- Pass 3: Stochastic loose chalk dust halo & fallen powdery micro-crumbs ---
  if (dustScatterMm > 0.02) {
    // 3a. Airy powdery chalk dust halo clinging to neighboring crests around perimeter
    for (let py = 0; py < heightPx; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOff + px;
        const hDist = haloDistMm[idx];
        if (hDist <= 0.01 || hDist > haloReachMm) continue;

        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const h = paperH[idx];
        const radialDecay = Math.exp(-Math.pow(hDist / Math.max(0.25, dustScatterMm * 0.52), 1.35));
        const dustCloud = 0.5 + 0.5 * fbm2D(xMm * 1.9, yMm * 1.9, seedNum + 1543, 2);
        const speckNoise = 0.5 + 0.5 * fbm2D(xMm * 8.2, yMm * 8.2, seedNum + 2089, 2);

        // Loose chalk dust settles in fine powdery halos preferentially catching tooth crests
        const dustSig = radialDecay * dustCloud * speckNoise * (0.35 + 0.85 * h);
        const dustA =
          smoothstep(isConte ? 0.16 : 0.12, 0.52, dustSig) *
          chalkOpacity *
          (isConte ? 0.34 : 0.44) *
          (0.55 + 0.45 * bestPressure[idx]);
        if (dustA > 0.008) {
          dustOverlay[idx] = Math.max(dustOverlay[idx], dustA);
        }
      }
    }

    // 3b. Discrete fallen powdery micro-crumbs scattered stochastically outside stroke edges
    const rng = mulberry32(seedNum ^ 0x6c8e9cf5);
    const totalLen = Math.max(0.5, kinematics[n - 1].s);
    const crumbsPerMm = (isConte ? 2.4 : 4.2) * clamp(dustScatterMm / 2.2, 0.4, 2.0);
    const crumbCount = clamp(Math.round(totalLen * crumbsPerMm), 16, 420);

    for (let c = 0; c < crumbCount; c++) {
      const sampleIdx = Math.min(n - 1, Math.floor(rng() * n));
      const k = kinematics[sampleIdx];
      const hw = halfWidths[sampleIdx];
      const side = rng() < 0.5 ? 1 : -1;
      // Exponential radial distribution: dense crisp dust near edge, rare stray flecks further out
      const radialEx = -Math.log(Math.max(0.04, rng())) * dustScatterMm * 0.36;
      const clampedEx = Math.min(dustScatterMm * 1.2, radialEx);
      const alongJitter = (rng() - 0.5) * 0.9;
      // Slight subtle gravity bias (-y) on loose chalk crumbs
      const gravDrop = -rng() * dustScatterMm * 0.18;

      const cx =
        k.pos.x + k.normal.x * side * (hw * 0.86 + clampedEx) + k.tangent.x * alongJitter;
      const cy =
        k.pos.y +
        k.normal.y * side * (hw * 0.86 + clampedEx) +
        k.tangent.y * alongJitter +
        gravDrop;

      const crumbRad = (isConte ? 0.055 : 0.065) + Math.pow(rng(), 2.2) * (isConte ? 0.15 : 0.22);
      const crumbStrength =
        chalkOpacity * (0.28 + 0.62 * rng()) * (0.55 + 0.45 * k.pressure) *
        Math.exp(-clampedEx / Math.max(0.4, dustScatterMm * 0.88));
      const aa = 0.8 * invPxPerMm;
      const reach = crumbRad + aa;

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
          if (d >= crumbRad + aa) continue;
          const idx = rowOff + px;
          const h = paperH[idx];
          const cov = (1 - smoothstep(crumbRad * 0.35, crumbRad + aa, d)) * (0.55 + 0.6 * h);
          const val = clamp01(cov * crumbStrength);
          if (val > dustOverlay[idx]) {
            dustOverlay[idx] = val;
          }
        }
      }
    }
  }

  // --- Pass 4: Matte powdery chalk composite (`blendMode: 'normal'`) ---
  const rgba = new Uint8ClampedArray(nPx * 4);
  const lum = (0.2126 * baseR + 0.7152 * baseG + 0.0722 * baseB) / 255;

  for (let py = 0; py < heightPx; py++) {
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const mainA = finalChalk[idx];
      const dustA = dustOverlay[idx];
      const alpha = clamp01(mainA + dustA * (1 - mainA));
      if (alpha <= 0.004) continue;

      const h = paperH[idx];
      const sparkle = powderSparkle[idx];
      const isDustDominated = dustA > mainA;

      // Matte chalk micro-texture: bright powdery dust on broken peaks, slightly richer velvety pigment in crushed core
      const crushRich = smoothstep(0.68, 0.96, mainA) * (0.5 + 0.5 * bestPressure[idx]);
      const darkChalkScale = lum < 0.14 ? 0.28 : 1.0;
      const powderyLift =
        (isDustDominated ? 0.14 : 0.085) *
        (0.45 + 0.55 * h) *
        (0.6 + 0.4 * sparkle) *
        (1 - 0.5 * crushRich) *
        darkChalkScale;

      // Preserve luminous pale chalks (e.g. ivory #F4F0E6) without dulling, while adding velvety pigment depth to midtones
      const depthFactor = lum > 0.8 ? 0.04 : 0.13;
      let r = baseR * (1 - depthFactor * crushRich) + (252 - baseR) * powderyLift;
      let g = baseG * (1 - depthFactor * crushRich) + (250 - baseG) * powderyLift;
      let b = baseB * (1 - depthFactor * crushRich) + (246 - baseB) * powderyLift;

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(r), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(g), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(b), 0, 255);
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
        kind: isConte ? 'gesso-conte' : 'gesso-pastel',
        blendMode: 'normal',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
