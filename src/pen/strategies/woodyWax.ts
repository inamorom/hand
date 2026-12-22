import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm, getEnvelopeTiltScale } from '../dynamics';
import { getPaperField, getPaperPhysicalProps, samplePaperHeight } from '../paper';
import { deepenPigmentKM, parseInkColorRgb } from '../pigment';

export { parseInkColorRgb };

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

export function resolvePaperTileScaleMm(paperScaleMm: number): number {
  if (!Number.isFinite(paperScaleMm) || paperScaleMm <= 0) return 18;
  // Support both tooth-multiplier conventions (~0.5..3.0 mm) and direct tile periods (~10..40 mm).
  return paperScaleMm <= 4 ? paperScaleMm * 14 : paperScaleMm;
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

export interface WoodyWaxField {
  boundsMm: { x: number; y: number; width: number; height: number };
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  /** Wax coverage 0..1 after crest deposition and directional smear. */
  waxAlpha: Float32Array;
  /** Paper height 0..1 sampled in world space for every pixel of the layer. */
  paperH: Float32Array;
  striation: Float32Array;
  revisit: Float32Array;
  smearShear: Float32Array;
  passCount: Uint8Array;
  pressure: Float32Array;
  tanX: Float32Array;
  tanY: Float32Array;
  /** Arc length (mm) of the stroke sample that owns each pixel; -1e9 where the crayon never touched. */
  arcMm: Float32Array;
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  halfWidths: Float64Array;
  smearAmount: number;
  effectiveContrast: number;
}

/**
 * Dry wax deposition shared by the dry Woody engines and by the wet Woody wash
 * (which dissolves this same wax layer with water): the wet engine at water = 0
 * is therefore exactly the dry engine.
 *
 * `extraPadMm` enlarges the raster around the stroke so a wash can spread past the crayon mark.
 */
export function computeWoodyWaxField(
  kinematics: KinematicsSample[],
  params: PenParams,
  seed: number | string,
  pxPerMm = 14,
  extraPadMm = 0,
): WoodyWaxField {
  const seedNum = hashSeed(seed);
  const isSidePreset = params.strategy === 's3-woody-dry-side';
  const baseElevation = isSidePreset ? 0.36 : 1.12;
  const tiltRatio = clamp(
    finiteOr(params.waxTiltRatio, isSidePreset ? 1.0 : 0.0),
    0,
    2.0,
  );
  const tilt01 = clamp01(tiltRatio);
  const smearAmount = clamp(finiteOr(params.waxSmearAmount, 0.48), 0, 4.0);
  const rawGrainContrast = clamp(finiteOr(params.grainContrast, 0.78), 0, 3.5);
  const rawPressureFill = clamp(finiteOr(params.pressureFill, 0.64), 0, 2.5);
  // Soft cores (Woody) leave a thin continuous film on the shoulders of the paper tooth instead of
  // an on/off speckle; hard crayons (softness 0) only mark the crests.
  const softness = clamp(finiteOr(params.waxSoftness, 0), 0, 3.0);
  // Crisp wax: a thin film does not stay a gray veil, it breaks on the paper tooth into flecks
  // with sharp edges, and the holes take the shape of the grain.
  const crispness = clamp(finiteOr(params.waxCrispness, 0), 0, 2.0);
  // Fine paper fibre, finer than the paper bumps: it chips the outline of every fleck.
  const toothDetail = clamp(finiteOr(params.waxToothDetail, 0), 0, 3.0);

  // Smooth continuous width scaling across waxTiltRatio 0.0 (~3.4 mm) <-> 1.0 (~9.6 mm)
  // while remaining proportional if caller overrides baseWidthMm directly.
  const presetNominalBase = isSidePreset ? 8.8 : 3.6;
  const targetTiltBase = 3.4 + (9.6 - 3.4) * tiltRatio;
  const tiltWidthScale =
    params.waxTiltRatio !== undefined && Number.isFinite(params.waxTiltRatio)
      ? targetTiltBase / presetNominalBase
      : 1.0;

  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];
  const halfWidths = new Float64Array(kinematics.length);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  for (let i = 0; i < kinematics.length; i++) {
    const k = kinematics[i];
    const sampleTiltScale = getEnvelopeTiltScale(k, baseElevation, 1.35);
    const rawW =
      finiteOr(computeStrokeWidthMm(k, params), presetNominalBase) *
      tiltWidthScale *
      sampleTiltScale;
    const tiltBoost = 1 + 0.16 * tilt01 * Math.cos(finiteOr(k.tilt, baseElevation));
    const hw = clamp(Math.max(0.12, 0.5 * rawW * tiltBoost), 0.12, 30);
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    const lPt = addVec(k.pos, scaleVec(k.normal, hw));
    const rPt = addVec(k.pos, scaleVec(k.normal, -hw));
    leftEdge.push(lPt);
    rightEdge.push(rPt);

    if (k.pos.x - hw < minX) minX = k.pos.x - hw;
    if (k.pos.y - hw < minY) minY = k.pos.y - hw;
    if (k.pos.x + hw > maxX) maxX = k.pos.x + hw;
    if (k.pos.y + hw > maxY) maxY = k.pos.y + hw;
  }

  const smearPadMm = smearAmount > 0 ? Math.min(8.5, 0.55 + 0.85 * smearAmount) : 0;
  const padMm = clamp(
    Math.max(1.2, maxHalfW * 0.3 + 0.8 + smearPadMm) + Math.max(0, finiteOr(extraPadMm, 0)),
    1.2,
    40,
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

  // Snap bounds width/height exactly to integer pixel grid so drawImage has zero subpixel stretch
  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };

  const nPx = widthPx * heightPx;
  const maxExposure = new Float32Array(nPx);
  const bestArcMm = new Float32Array(nPx);
  bestArcMm.fill(-1e9);

  // Arc-length separated multi-pass tracking (eliminates false blobs on curves/dense splines
  // while preserving authentic second-pass wax buildup on true self-crossings & double passes)
  const curPassMax = new Float32Array(nPx);
  const curPassPeakArc = new Float32Array(nPx);
  curPassPeakArc.fill(-1e9);
  const curPassLastArc = new Float32Array(nPx);
  curPassLastArc.fill(-1e9);
  const priorPassesExposure = new Float32Array(nPx);
  const passCount = new Uint8Array(nPx);

  const bestLatNorm = new Float32Array(nPx);
  const bestLatMm = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);
  const bestTanX = new Float32Array(nPx);
  const bestTanY = new Float32Array(nPx);

  const segCount = Math.max(1, kinematics.length - 1);
  const outerReach = lerp(1.04, 1.09, tilt01);
  const topMm = boundsMm.y + boundsMm.height;

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, kinematics.length - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, kinematics.length - 1)];
    const segMaxR = Math.max(r0, r1) * outerReach + 0.18;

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
        const distSq = ox * ox + oy * oy;

        const r = Math.max(0.05, r0 + (r1 - r0) * t);
        const maxDist = r * outerReach;
        if (distSq > maxDist * maxDist) continue;

        const dist = Math.sqrt(distSq);
        const rNorm = dist / r;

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
        // Right-handed y-up tangent from left normal (-ty, tx) -> (ny, -nx)
        const tx = ny;
        const ty = -nx;

        const latSigned = ox * nx + oy * ny;
        const latNorm = latSigned / r;

        // Smoothly interpolate between pointed wax crown and asymmetric flat side bevel
        const pointCrown = 1 - smoothstep(0.42, 1.02, rNorm);
        const shifted = latNorm + 0.16;
        let sideCrown = 1 - smoothstep(0.42, 1.04, Math.abs(shifted));
        if (latNorm < -0.55) {
          sideCrown *= 1 - 0.42 * smoothstep(-0.55, -1.04, latNorm);
        }
        // The flat side has no radial falloff of its own: without this the two ends of a side
        // rub stop on a hard circular arc (a visible clipping artefact).
        sideCrown *= 1 - smoothstep(0.78, 1.04, rNorm);
        const crown = lerp(pointCrown, sideCrown, tilt01);
        if (crown <= 0.002) continue;

        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;
        const sCurr = k0.s + (k1.s - k0.s) * t;
        const dwell = Math.max(
          k0.dwellStart + (k1.dwellStart - k0.dwellStart) * t,
          k0.dwellEnd + (k1.dwellEnd - k0.dwellEnd) * t,
        );

        const speedFactor = clamp(1.1 - 0.13 * speed, 0.74, 1.22);
        const pressureDrive = 0.15 + 0.92 * pressure + 0.1 * dwell;
        const exposure = crown * pressureDrive * speedFactor;

        const idx = rowOffset + px;
        const sepThreshold = Math.max(4.5, r * 1.4);
        const reenterGap = Math.max(1.4, r * 0.42);
        const foldBackThreshold = Math.max(5.5, r * 2.2);

        if (curPassPeakArc[idx] < -1e8) {
          curPassMax[idx] = exposure;
          curPassPeakArc[idx] = sCurr;
          curPassLastArc[idx] = sCurr;
          passCount[idx] = 1;
        } else {
          const arcFromPeak = Math.abs(sCurr - curPassPeakArc[idx]);
          const arcGap = Math.abs(sCurr - curPassLastArc[idx]);
          const isNewPass =
            arcFromPeak > sepThreshold &&
            (arcGap > reenterGap || arcFromPeak > foldBackThreshold);

          if (isNewPass) {
            priorPassesExposure[idx] += curPassMax[idx];
            curPassMax[idx] = exposure;
            curPassPeakArc[idx] = sCurr;
            if (passCount[idx] < 255) passCount[idx]++;
          } else if (exposure > curPassMax[idx]) {
            curPassMax[idx] = exposure;
            curPassPeakArc[idx] = sCurr;
          }
          curPassLastArc[idx] = sCurr;
        }

        if (exposure > maxExposure[idx]) {
          maxExposure[idx] = exposure;
          bestArcMm[idx] = sCurr;
          bestLatNorm[idx] = latNorm;
          bestLatMm[idx] = latSigned;
          bestPressure[idx] = pressure;
          bestTanX[idx] = tx;
          bestTanY[idx] = ty;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const roughnessScale = clamp(0.45 + 0.65 * paperProps.roughness, 0.42, 1.15);
  const effectiveContrast = rawGrainContrast * roughnessScale;

  // --- Pass 1: Compute primary Sousa-Buchanan / Rudolf windward crest wax deposition field ---
  const paperH = new Float32Array(nPx);
  const rawWaxAlpha = new Float32Array(nPx);
  const toothFibre = new Float32Array(nPx);
  const striationBuf = new Float32Array(nPx);
  const revisitBuf = new Float32Array(nPx);

  // Subtle tilt-dependent pressure fill softening on broad beveled side rubs
  const tiltFillMod =
    params.waxTiltRatio !== undefined && !isSidePreset
      ? lerp(1.0, 0.78, tilt01)
      : 1.0;
  const effPressureFill = clamp(rawPressureFill * tiltFillMod, 0, 2.5);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOffset + px;
      const baseExp = maxExposure[idx];
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      paperH[idx] = h;

      if (baseExp <= 0.005) continue;

      // Genuine multi-pass revisit buildup (strictly 0 on any single non-crossing sweep)
      const revisitExposure = Math.max(
        0,
        priorPassesExposure[idx] + curPassMax[idx] - baseExp,
      );
      revisitBuf[idx] = revisitExposure;
      const revisitBoost = Math.min(0.45, revisitExposure * 0.48);

      const tx = bestTanX[idx];
      const ty = bestTanY[idx];
      const alongWorld = xMm * tx + yMm * ty;
      const acrossWorld = -xMm * ty + yMm * tx;

      // Tactile Rudolf windward slope catch: paper faces rising into the oncoming wax stick
      // scrape extra chunky pigment off the crayon, while sheltered leeward faces wait for smear carry
      const hBehind = samplePaperHeight(paper, xMm - tx * 0.16, yMm - ty * 0.16, tileScaleMm);
      const windwardSlope = clamp(h - hBehind, -0.35, 0.35);
      const windwardCatch =
        Math.max(0, windwardSlope) * (0.34 + 0.16 * Math.min(effectiveContrast, 2.2)) -
        Math.max(0, -windwardSlope) * 0.12;

      const groovePitch = lerp(4.2, 3.1, tilt01);
      const tipGrooves = fbm2D(
        bestLatMm[idx] * groovePitch + bestLatNorm[idx] * 1.4,
        bestArcMm[idx] * 0.22,
        seedNum + 131,
        3,
      );
      const sheenStreaks = fbm2D(
        acrossWorld * lerp(4.6, 3.3, tilt01),
        alongWorld * 0.28,
        seedNum + 353,
        2,
      );
      const striationSignal = 0.65 * tipGrooves + 0.35 * sheenStreaks;
      striationBuf[idx] = striationSignal;

      const striationAmp = lerp(0.3, 0.48, tilt01);
      const striationBase = lerp(0.84, 0.72, tilt01);
      const striationMul = striationBase + striationAmp * (0.5 + 0.5 * striationSignal);

      const effExp = clamp01((baseExp + revisitBoost) * striationMul);

      // Crest thresholding: paper valleys resist wax on dry touch, windward crests scrape wax off stick
      const toothResistance =
        Math.pow(Math.max(0, 1 - h), 1.08) *
        (0.44 + 0.74 * effectiveContrast) *
        (1 - 0.3 * Math.min(softness, 1.5));
      const waxDrive = effExp * (0.48 + 0.92 * effPressureFill) + revisitBoost * 0.28;
      const crumb =
        fbm2D(xMm * 3.8, yMm * 3.8, seedNum + 977, 2) * 0.054 +
        fbm2D(xMm * 9.6, yMm * 9.6, seedNum + 1481, 2) * 0.026 * h;
      // Ridged fine noise: thin crease lines, like paper fibres, instead of round bumps.
      let fibre = 0;
      if (toothDetail > 0) {
        const g1 = fbm2D(xMm * 4.4 + 31.7, yMm * 4.4 - 12.3, seedNum + 2203, 3);
        const g2 = fbm2D(xMm * 11.0 - 5.1, yMm * 11.0 + 44.9, seedNum + 2957, 2);
        fibre = 0.5 - 2.2 * Math.abs(g1) + 0.6 * g2;
        toothFibre[idx] = fibre;
      }
      const contact =
        waxDrive - toothResistance + windwardCatch + crumb + toothDetail * 0.2 * fibre;

      const edgeEnvelope = smoothstep(0.015, 0.14, baseExp);
      // Hard wax: near on/off crest contact. Soft wax: the contact ramps over a wide band, so the
      // shoulders of each paper bump carry a thinner, lighter film.
      const deposit =
        smoothstep(-0.035 - 0.3 * softness, 0.2 + 0.34 * softness, contact) * edgeEnvelope;
      rawWaxAlpha[idx] = clamp01(deposit * lerp(0.97, 0.93, tilt01));
    }
  }

  // --- Pass 2: Rudolf, Mould & Neufeld Directional Wax Smearing into Leeward Valleys ---
  const finalWaxAlpha = new Float32Array(nPx);
  const smearShear = new Float32Array(nPx);

  if (smearAmount > 0.002) {
    // 5 directional upstream advection taps along -tangent (leeward valley wax shear)
    const tapDistsMm = [0.11, 0.26, 0.46, 0.72, 1.02];
    const tapWeights = [0.32, 0.27, 0.2, 0.13, 0.08];
    const reachScale = clamp(0.58 + 1.05 * smearAmount, 0.58, 4.6);

    for (let py = 0; py < heightPx; py++) {
      const rowOffset = py * widthPx;
      for (let px = 0; px < widthPx; px++) {
        const idx = rowOffset + px;
        const baseExp = maxExposure[idx];
        const rawA = rawWaxAlpha[idx];
        if (baseExp <= 0.005 && rawA <= 0.001) continue;

        const tx = bestTanX[idx];
        const ty = bestTanY[idx];
        const hHere = paperH[idx];
        const pressureHere = bestPressure[idx];
        // Pixel space y points DOWN while world y points UP: step upstream along (-tx, +ty)
        const upPxX = -tx * effPxPerMm;
        const upPxY = ty * effPxPerMm;

        let smearedCarry = 0;
        let crestDropSum = 0;
        const strokeEdgeGate = smoothstep(0.015, 0.18, baseExp);

        for (let k = 0; k < tapDistsMm.length; k++) {
          const distMm = tapDistsMm[k] * reachScale * (0.74 + 0.46 * pressureHere);
          const sx = px + upPxX * distMm;
          const sy = py + upPxY * distMm;
          const upWax = sampleBufBilinear(rawWaxAlpha, widthPx, heightPx, sx, sy);
          if (upWax <= 0.01) continue;

          const upH = sampleBufBilinear(paperH, widthPx, heightPx, sx, sy);
          // Leeward shear is strongest when upstream is a high tooth crest dropping into a valley
          const crestDrop = clamp01((upH - hHere) * 2.75 + 0.16);
          const valleyPocket = 0.36 + 0.92 * (1 - hHere);
          const contrib = upWax * tapWeights[k] * crestDrop * valleyPocket;
          smearedCarry += contrib;
          crestDropSum += upWax * tapWeights[k] * Math.max(0, upH - hHere);
        }

        // Conserve wax feel: slight windward crest shaving + unmistakable directional leeward comet tail
        const windwardShave =
          rawA *
          Math.min(smearAmount, 1.5) *
          0.085 *
          smoothstep(0.55, 0.92, hHere) *
          (1 - 0.5 * pressureHere);
        const leewardAdd =
          smearedCarry *
          Math.min(smearAmount, 3.6) *
          (0.98 + 0.42 * pressureHere) *
          strokeEdgeGate;

        const combined = clamp01(rawA - windwardShave + leewardAdd * (1 - rawA * 0.46));
        finalWaxAlpha[idx] = combined;
        smearShear[idx] = clamp01(
          leewardAdd * 1.55 + crestDropSum * Math.min(smearAmount, 3.0) * 1.35,
        );
      }
    }
  } else {
    finalWaxAlpha.set(rawWaxAlpha);
  }

  // --- Pass 3: crisp wax. Half-covered pixels are decided by the paper under them: crests and
  // fibres keep the wax, valleys lose it. Full and empty areas stay as they are. ---
  if (crispness > 0.002) {
    const c01 = Math.min(crispness, 1);
    const halfRamp = lerp(0.5, 0.06, c01);
    for (let idx = 0; idx < nPx; idx++) {
      const a = finalWaxAlpha[idx];
      if (a <= 0.003 || a >= 0.997) continue;
      const midTone = 1 - Math.abs(2 * a - 1);
      const bias =
        ((paperH[idx] - 0.5) * 0.55 * crispness + toothFibre[idx] * 0.16 * toothDetail) * midTone;
      const crisp = smoothstep(0.5 - halfRamp, 0.5 + halfRamp, a + bias);
      finalWaxAlpha[idx] = lerp(a, crisp, c01);
    }
  }

  return {
    boundsMm,
    widthPx,
    heightPx,
    pxPerMm: effPxPerMm,
    waxAlpha: finalWaxAlpha,
    paperH,
    striation: striationBuf,
    revisit: revisitBuf,
    smearShear,
    passCount,
    pressure: bestPressure,
    tanX: bestTanX,
    tanY: bestTanY,
    arcMm: bestArcMm,
    leftEdge,
    rightEdge,
    halfWidths,
    smearAmount,
    effectiveContrast,
  };
}

/**
 * Kubelka-Munk tone of the dry wax at one pixel (deepening under pressure and multi-pass
 * buildup, chalky graze on thin crest touches, burnished sheen along the striations).
 * Returned as straight RGB 0..255; alpha is the wax coverage itself.
 */
export function shadeWoodyWaxPixel(
  field: WoodyWaxField,
  idx: number,
  alpha: number,
  palette: WoodyWaxPalette,
  out: [number, number, number],
): void {
  const { base, deep, ultraDeep } = palette;
  const h = field.paperH[idx];
  const striationSignal = field.striation[idx];
  const revisitExposure = field.revisit[idx];
  const smearAmount = field.smearAmount;
  const multiPassPush = field.passCount[idx] > 1 ? Math.min(0.36, revisitExposure * 0.44) : 0;

  // Kubelka-Munk dense cobalt compression in heavy pressure / multi-pass wax buildup
  const compression = clamp01(
    Math.max(0, alpha - 0.5) * 1.3 +
      Math.max(0, field.pressure[idx] - 0.5) * 0.52 +
      multiPassPush,
  );
  let r: number;
  let g: number;
  let b: number;
  if (compression < 0.65) {
    const t = compression / 0.65;
    r = lerp(base[0], deep[0], t);
    g = lerp(base[1], deep[1], t);
    b = lerp(base[2], deep[2], t);
  } else {
    const t = (compression - 0.65) / 0.35;
    r = lerp(deep[0], ultraDeep[0], t);
    g = lerp(deep[1], ultraDeep[1], t);
    b = lerp(deep[2], ultraDeep[2], t);
  }

  // Chalky crest graze on thin high-tooth touches
  const crestGraze = clamp01(
    Math.max(0, 0.58 - alpha) * 1.05 +
      Math.max(0, h - 0.6) * 0.38 +
      Math.max(0, striationSignal) * 0.18,
  );
  const grazeAmt = crestGraze * (1 - 0.62 * compression);
  r += (234 - r) * 0.14 * grazeAmt;
  g += (240 - g) * 0.15 * grazeAmt;
  b += (255 - b) * 0.2 * grazeAmt;

  // Burnished waxy specular sheen ridge along tangent striations + smeared crest shoulders
  const burnishRidge = clamp01(
    smoothstep(0.18, 0.72, striationSignal) *
      smoothstep(0.42, 0.86, h) *
      smoothstep(0.35, 0.85, alpha) *
      (0.16 + 0.28 * Math.min(smearAmount, 2.5) + 0.22 * field.smearShear[idx]),
  );
  r += (242 - r) * burnishRidge * 0.28;
  g += (246 - g) * burnishRidge * 0.28;
  b += (255 - b) * burnishRidge * 0.32;

  out[0] = r;
  out[1] = g;
  out[2] = b;
}

export interface WoodyWaxPalette {
  base: [number, number, number];
  deep: [number, number, number];
  ultraDeep: [number, number, number];
}

export function makeWoodyWaxPalette(inkColor: string): WoodyWaxPalette {
  const base = parseInkColorRgb(inkColor);
  return {
    base,
    deep: deepenPigmentKM(base, 0.72),
    ultraDeep: deepenPigmentKM(base, 1.35),
  };
}

/**
 * Simulates dry STABILO woody 880/405 wax crayon on a fixed world-space paper height-field:
 * - Continuous `waxTiltRatio` (0.0 pointed ~3.4 mm <-> 1.0 flat beveled side ~9.6 mm)
 * - Arc-length separated multi-pass tracking (zero false blobs on curved/dense spines)
 * - Tactile windward paper-crest wax scraping + Rudolf, Mould & Neufeld directional wax smearing
 *   along local stroke tangent into leeward valleys
 * - `waxSoftness` (0 hard, on/off crest speckle <-> 1 soft core leaving a thin film on the tooth shoulders)
 * - Kubelka-Munk optical compression deepening + subtle waxy burnished crest sheen
 */
export function generateWoodyWaxStrategy(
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

  const field = computeWoodyWaxField(kinematics, params, seed, pxPerMm);
  const { boundsMm, widthPx, heightPx, waxAlpha } = field;
  const palette = makeWoodyWaxPalette(inkColor || params.defaultInkColor);
  const rgba = new Uint8ClampedArray(widthPx * heightPx * 4);
  const rgb: [number, number, number] = [0, 0, 0];

  for (let idx = 0; idx < waxAlpha.length; idx++) {
    const alpha = waxAlpha[idx];
    if (alpha <= 0.004) continue;
    shadeWoodyWaxPixel(field, idx, alpha, palette, rgb);
    const outIdx = idx * 4;
    rgba[outIdx] = clamp(Math.round(rgb[0]), 0, 255);
    rgba[outIdx + 1] = clamp(Math.round(rgb[1]), 0, 255);
    rgba[outIdx + 2] = clamp(Math.round(rgb[2]), 0, 255);
    rgba[outIdx + 3] = clamp(Math.round(alpha * 255), 0, 255);
  }

  return {
    rasterLayers: [
      {
        boundsMm,
        widthPx,
        heightPx,
        pxPerMm: field.pxPerMm,
        rgba,
        kind: 'woody-dry',
        blendMode: 'multiply',
      },
    ],
    contours: [],
    leftEdge: field.leftEdge,
    rightEdge: field.rightEdge,
    foldClamps: [],
  };
}
