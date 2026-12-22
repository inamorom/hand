import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm } from '../dynamics';
import { getPaperField, getPaperPhysicalProps, samplePaperHeight } from '../paper';
import { deepenPigmentKM, parseInkColorRgb } from '../pigment';
import { resolvePaperTileScaleMm } from './woodyWax';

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
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

interface TurnInkGlob {
  x: number;
  y: number;
  tx: number;
  ty: number;
  radiusMm: number;
  strength: number;
}

function signedTurnAngle(ax: number, ay: number, bx: number, by: number): number {
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}

/**
 * Detects physically authentic Bic ballpoint ink-glob release sites:
 * excess viscous oil-paste accumulates on the brass ball-socket rim during tight
 * bends, direction reversals, and start/end dwell pauses, squeezing off as a tiny
 * glossy ink bead immediately exiting the turn.
 */
function detectBallpointTurnGlobs(
  kinematics: KinematicsSample[],
  globIntensity: number,
  seedNum: number,
): TurnInkGlob[] {
  if (globIntensity <= 0.01 || kinematics.length < 3) return [];
  const n = kinematics.length;
  const globs: TurnInkGlob[] = [];

  // 1. Entry dwell bead only on deliberate/firm touch-down pauses (not airy cross-hatch starts)
  const kStart = kinematics[0];
  if (kStart.dwellStart > 0.36 && kStart.pressure > 0.45) {
    const startNoise = 0.5 + 0.5 * fbm1D(1.37, seedNum + 41, 2);
    if (startNoise > 0.35) {
      globs.push({
        x: kStart.pos.x + kStart.tangent.x * 0.16,
        y: kStart.pos.y + kStart.tangent.y * 0.16,
        tx: kStart.tangent.x,
        ty: kStart.tangent.y,
        radiusMm: (0.24 + 0.15 * globIntensity) * (0.85 + 0.3 * startNoise),
        strength: clamp01((0.72 + 0.28 * kStart.dwellStart) * Math.sqrt(globIntensity)),
      });
    }
  }

  // 2. Turn-exit ink beads squeezed off the socket rim immediately exiting tight bends
  const rawTurn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prevT = kinematics[Math.max(0, i - 2)].tangent;
    const nextT = kinematics[Math.min(n - 1, i + 2)].tangent;
    const spanTurn = Math.abs(signedTurnAngle(prevT.x, prevT.y, nextT.x, nextT.y));
    rawTurn[i] = Math.abs(kinematics[i].curvature) + spanTurn * 0.45;
  }

  const smoothTurn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let w = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      s += rawTurn[idx] * wt;
      w += wt;
    }
    smoothTurn[i] = s / w;
  }

  let lastGlobArc = -1e9;
  const minGlobGapMm = lerp(6.2, 2.8, globIntensity);

  for (let i = 2; i < n - 2; i++) {
    const k = kinematics[i];
    if (k.s - lastGlobArc < minGlobGapMm) continue;

    const val = smoothTurn[i];
    const isPeak =
      val > 0.085 &&
      val >= smoothTurn[i - 1] &&
      val >= smoothTurn[i + 1] &&
      (val > smoothTurn[i - 2] || val > smoothTurn[i + 2]);

    if (!isPeak) continue;

    const gate = 0.5 + 0.5 * fbm1D(k.s * 0.73, seedNum + 193, 2);
    const turnStrength = clamp01((val - 0.07) * 2.2);
    if (turnStrength * globIntensity * (0.7 + 0.6 * gate) < 0.14) continue;

    // Excess paste shears off 2-3 samples AFTER the bend apex on the outer/exit socket edge
    const exitIdx = Math.min(n - 1, i + 3);
    const kExit = kinematics[exitIdx];
    const outerSign = k.curvature >= 0 ? -1 : 1;
    const latOffset = outerSign * (0.09 + 0.09 * gate);

    globs.push({
      x: kExit.pos.x + kExit.normal.x * latOffset,
      y: kExit.pos.y + kExit.normal.y * latOffset,
      tx: kExit.tangent.x,
      ty: kExit.tangent.y,
      radiusMm:
        (0.26 + 0.18 * globIntensity * (0.45 + 0.55 * turnStrength)) *
        (0.86 + 0.28 * gate),
      strength: clamp01((0.78 + 0.22 * turnStrength) * (0.65 + 0.35 * globIntensity)),
    });
    lastGlobArc = k.s;
  }

  // 3. Exit pause bead if stroke pauses cleanly rather than flicking off
  const kEnd = kinematics[n - 1];
  if (kEnd.dwellEnd > 0.35 && kEnd.s - lastGlobArc > 2.2) {
    globs.push({
      x: kEnd.pos.x,
      y: kEnd.pos.y,
      tx: kEnd.tangent.x,
      ty: kEnd.tangent.y,
      radiusMm: 0.24 + 0.15 * globIntensity * kEnd.dwellEnd,
      strength: clamp01(0.82 * Math.sqrt(globIntensity) * (0.55 + 0.45 * kEnd.dwellEnd)),
    });
  }

  return globs;
}

/**
 * `s-bic-ballpoint` — Bic Cristal Tungsten-Carbide Oil-Paste Ballpoint Engine:
 * - Fine crisp 0.34–0.44 mm track with pressure-sensitive oily paste translucency
 *   (light pressure lays a delicate silky veil ~0.28–0.48 opacity catching paper tooth;
 *   heavy downstrokes press rich deep glossy ballpoint ink).
 * - Microscopic double-rail ball socket groove + directional ball rotation streak.
 * - Authentic turn ink-globs (`globIntensity`) squeezed off immediately exiting tight bends.
 * - Authentic fast starvation skips (`skipProbability`) producing brief micro-voids on fast sweeps.
 */
export function generateBicBallpointStrategy(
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
  const baseRgb = parseInkColorRgb(inkColor || params.defaultInkColor);
  const [baseR, baseG, baseB] = baseRgb;
  const deepRgb = deepenPigmentKM(baseRgb, 0.85);
  const globDeepRgb = deepenPigmentKM(baseRgb, 1.35);

  const globIntensity = clamp(
    params.globIntensity !== undefined && Number.isFinite(params.globIntensity)
      ? params.globIntensity
      : 0.7,
    0,
    5.0,
  );
  const skipProbability = clamp(
    params.skipProbability !== undefined && Number.isFinite(params.skipProbability)
      ? params.skipProbability
      : 0.24,
    0,
    0.98,
  );

  const globs = detectBallpointTurnGlobs(kinematics, globIntensity, seedNum);

  const halfWidths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    // Respect calibrated preset (0.32-0.46 mm) while honoring Break-the-Pen width overrides up to 24 mm half-width
    const rawW = computeStrokeWidthMm(k, params);
    const hw = clamp(rawW * 0.5, 0.03, 24.0);
    halfWidths[i] = hw;

    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
    rightEdge[i] = addVec(k.pos, scaleVec(k.normal, -hw));

    const rPad = hw + 0.45;
    if (k.pos.x - rPad < minX) minX = k.pos.x - rPad;
    if (k.pos.y - rPad < minY) minY = k.pos.y - rPad;
    if (k.pos.x + rPad > maxX) maxX = k.pos.x + rPad;
    if (k.pos.y + rPad > maxY) maxY = k.pos.y + rPad;
  }

  for (let g = 0; g < globs.length; g++) {
    const gb = globs[g];
    const gr = gb.radiusMm * 1.4 + 0.2;
    if (gb.x - gr < minX) minX = gb.x - gr;
    if (gb.y - gr < minY) minY = gb.y - gr;
    if (gb.x + gr > maxX) maxX = gb.x + gr;
    if (gb.y + gr > maxY) maxY = gb.y + gr;
  }

  const padMm = 0.75;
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

  // Arc-length separated pass tracking so ballpoint cross-hatching builds darker cleanly on real crossings
  const minRNorm = new Float32Array(nPx);
  minRNorm.fill(10);
  const bestLatNorm = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);
  const bestSpeed = new Float32Array(nPx);
  const bestArc = new Float32Array(nPx);
  const bestTanX = new Float32Array(nPx);
  const bestTanY = new Float32Array(nPx);

  const curPassMax = new Float32Array(nPx);
  const curPassPeakArc = new Float32Array(nPx);
  curPassPeakArc.fill(-1e9);
  const curPassLastArc = new Float32Array(nPx);
  curPassLastArc.fill(-1e9);
  const priorPassSum = new Float32Array(nPx);

  const segCount = Math.max(1, n - 1);
  const aaMm = 0.85 * invPxPerMm;

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, n - 1)];
    const segMaxR = Math.max(r0, r1) + aaMm + 0.08;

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
        const r = Math.max(0.06, r0 + (r1 - r0) * t);
        const maxDist = r + aaMm;
        const distSq = ox * ox + oy * oy;
        if (distSq > maxDist * maxDist) continue;

        const dist = Math.sqrt(distSq);
        const rNorm = dist / r;
        const cov = 1 - smoothstep(Math.max(0, r - aaMm * 0.4), r + aaMm, dist);
        if (cov <= 0.002) continue;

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

        const sCurr = k0.s + (k1.s - k0.s) * t;
        const idx = rowOff + px;

        // Arc-length separated pass tracking for crisp self-crossings
        if (curPassPeakArc[idx] < -1e8) {
          curPassMax[idx] = cov;
          curPassPeakArc[idx] = sCurr;
          curPassLastArc[idx] = sCurr;
        } else {
          const arcFromPeak = Math.abs(sCurr - curPassPeakArc[idx]);
          const arcGap = Math.abs(sCurr - curPassLastArc[idx]);
          if (arcFromPeak > 2.2 && (arcGap > 0.7 || arcFromPeak > 3.5)) {
            priorPassSum[idx] += curPassMax[idx];
            curPassMax[idx] = cov;
            curPassPeakArc[idx] = sCurr;
          } else if (cov > curPassMax[idx]) {
            curPassMax[idx] = cov;
            curPassPeakArc[idx] = sCurr;
          }
          curPassLastArc[idx] = sCurr;
        }

        if (rNorm < minRNorm[idx]) {
          minRNorm[idx] = rNorm;
          bestLatNorm[idx] = clamp((ox * nx + oy * ny) / r, -1.3, 1.3);
          bestPressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
          bestSpeed[idx] = k0.speed + (k1.speed - k0.speed) * t;
          bestArc[idx] = sCurr;
          bestTanX[idx] = ny;
          bestTanY[idx] = -nx;
        }
      }
    }
  }

  // Stamp viscous turn ink-globs into dedicated glob overlay buffer
  const globAlphaBuf = new Float32Array(nPx);
  for (let g = 0; g < globs.length; g++) {
    const gb = globs[g];
    const r = gb.radiusMm;
    const reach = r * 1.45 + aaMm;
    const px0 = clamp(Math.floor((gb.x - reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const px1 = clamp(Math.ceil((gb.x + reach - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const py0 = clamp(Math.floor((topMm - (gb.y + reach)) * effPxPerMm), 0, heightPx - 1);
    const py1 = clamp(Math.ceil((topMm - (gb.y - reach)) * effPxPerMm), 0, heightPx - 1);

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const ox = xMm - gb.x;
        const oy = yMm - gb.y;
        // Slightly elongated teardrop bead smeared subtly forward along exit tangent
        const along = ox * gb.tx + oy * gb.ty;
        const across = -ox * gb.ty + oy * gb.tx;
        const stretchAlong = along > 0 ? along * 0.78 : along * 1.12;
        const d = Math.hypot(stretchAlong, across * 1.06);
        if (d >= r + aaMm) continue;
        const val = (1 - smoothstep(r * 0.48, r + aaMm, d)) * gb.strength;
        const idx = rowOff + px;
        if (val > globAlphaBuf[idx]) {
          globAlphaBuf[idx] = val;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const toothStrength = clamp(
    (params.grainContrast > 0 ? params.grainContrast : 0.42) *
      (0.45 + 0.65 * paperProps.roughness),
    0.16,
    0.92,
  );

  const rgba = new Uint8ClampedArray(nPx * 4);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const rNorm = minRNorm[idx];
      const globA = globAlphaBuf[idx];
      if (rNorm > 1.35 && globA <= 0.004) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);

      let trackAlpha = 0;
      let sheenBoost = 0;
      const pressure = bestPressure[idx];

      if (rNorm <= 1.35 && curPassMax[idx] > 0.002) {
        const cov = curPassMax[idx];
        const absLat = Math.abs(bestLatNorm[idx]);
        const speed = bestSpeed[idx];
        const sArc = bestArc[idx];
        const tx = bestTanX[idx];
        const ty = bestTanY[idx];
        const p = clamp01(pressure);

        // 1. Pressure-sensitive oily paste translucency (per jeyram.org value scales):
        // Feather-light touch (p ~ 0.14) lays a whisper-thin pale silky veil (~0.17..0.28);
        // normal sweeps (p ~ 0.50..0.68) carry rich authoritative Bic paste (~0.74..0.88);
        // heavy downstrokes press deep glossy saturated oil ink (~0.95..0.99).
        const transfer = smoothstep(0.06, 0.72, p) * 0.74 + Math.pow(p, 0.66) * 0.26;
        const baseTranslucency = lerp(0.16, 0.985, clamp01(transfer));

        // 2. Tungsten-carbide ball socket groove + directional rotation streak:
        // Light/fast grazing shows delicate double-rail skim; normal/firm bearing presses
        // a darker glossy center indentation groove down the core of the track.
        const centerZone = Math.exp(-Math.pow(absLat / 0.34, 2));
        const railPeak = Math.exp(-Math.pow((absLat - 0.68) / 0.24, 2));
        const firmEngage = smoothstep(0.26, 0.68, p);
        const lightGrooveDip =
          centerZone * (0.14 + 0.12 * clamp01((speed - 0.65) * 0.9)) * (1 - firmEngage);
        const firmCenterBoost = centerZone * (0.18 * firmEngage);
        const alongCoord = xMm * tx + yMm * ty;
        const acrossCoord = -xMm * ty + yMm * tx;
        const rollStreak =
          0.92 + 0.15 * (0.5 + 0.5 * fbm2D(acrossCoord * 18, alongCoord * 0.85, seedNum + 613, 2));
        const socketProfile = clamp(
          (1 + 0.12 * railPeak * (1 - 0.42 * firmEngage) + firmCenterBoost - lightGrooveDip) *
            rollStreak,
          0.6,
          1.24,
        );

        // 3. Paper tooth catch: light silky strokes reveal delicate grain valleys;
        // normal/firm sweeps press viscous paste cleanly into paper tooth on Pure White.
        const lightTooth = lerp(
          smoothstep(0.14, 0.72, h + p * 0.38),
          1.0,
          smoothstep(0.38, 0.78, p),
        );
        const toothMod = lerp(1.0, 0.54 + 0.56 * lightTooth, toothStrength);

        // 4. Authentic fast starvation skips: brief micro-voids where the rolling ball skids over oil
        let skipFactor = 1.0;
        if (skipProbability > 0.005) {
          const speedGate = smoothstep(0.78, 1.48, speed) * (1.15 - 0.68 * p);
          const skipWave = 0.5 + 0.5 * fbm1D(sArc * 0.92, seedNum + 971, 3);
          const microVoid = 0.5 + 0.5 * fbm1D(sArc * 2.85, seedNum + 1307, 2);
          const valleyAssist = (1 - h) * 0.18;
          const skipSignal = skipWave * 0.68 + microVoid * 0.32 + valleyAssist;
          const skipCutoff = 1.04 - skipProbability * (0.34 + 0.42 * speedGate);
          if (skipSignal > skipCutoff) {
            const voidDepth = smoothstep(skipCutoff, skipCutoff + 0.11, skipSignal);
            // Tiny broken rail residue often survives along one socket edge during a fast skip
            const railSurvive = 0.18 * railPeak;
            skipFactor = clamp01(1 - voidDepth * (0.94 - railSurvive));
          }
        }

        const singlePass = clamp01(cov * baseTranslucency * socketProfile * toothMod * skipFactor);
        // Real multi-pass crossing builds optical oily paste density cleanly
        const multiPass =
          priorPassSum[idx] > 0.01
            ? clamp01(
                1 - (1 - singlePass) * (1 - clamp01(priorPassSum[idx] * baseTranslucency * 0.84)),
              )
            : singlePass;
        trackAlpha = multiPass;
        sheenBoost =
          (smoothstep(0.52, 0.94, p) * 0.65 + centerZone * firmEngage * 0.35) *
          (1 - absLat * 0.45) *
          0.22;
      }

      const finalAlpha = clamp01(
        Math.max(trackAlpha, globA * 0.98) + globA * 0.24 * (1 - trackAlpha),
      );
      if (finalAlpha <= 0.004) continue;

      // Oily ballpoint optical tone: airy silk indigo/blue on light strokes -> deep glossy K-M paste
      // with a darker burnished center socket groove on normal/firm press & turn globs
      const absLatColor = Math.abs(bestLatNorm[idx]);
      const centerGrooveTint =
        rNorm <= 1.35
          ? Math.exp(-Math.pow(absLatColor / 0.36, 2)) * smoothstep(0.28, 0.72, pressure) * 0.42
          : 0;
      const heavyMix = clamp01(
        smoothstep(0.32, 0.84, pressure) * 0.76 +
          centerGrooveTint +
          (priorPassSum[idx] > 0.05 ? 0.28 : 0),
      );
      let r = lerp(baseR, deepRgb[0], heavyMix);
      let g = lerp(baseG, deepRgb[1], heavyMix);
      let b = lerp(baseB, deepRgb[2], heavyMix);

      // Subtle violet-blue metallic oil sheen along pressed center groove & heavy Bic ink
      r = clamp(r + (baseR < 60 && baseB > 70 ? 9 : 4) * sheenBoost, 0, 255);
      b = clamp(b + 16 * sheenBoost, 0, 255);

      if (globA > 0.05) {
        const gMix = smoothstep(0.08, 0.72, globA);
        r = lerp(r, globDeepRgb[0], gMix);
        g = lerp(g, globDeepRgb[1], gMix);
        b = lerp(b, globDeepRgb[2], gMix);
      }

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(r), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(g), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(b), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(finalAlpha * 255), 0, 255);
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
        kind: 'bic-ballpoint',
        blendMode: params.blendMode ?? 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
