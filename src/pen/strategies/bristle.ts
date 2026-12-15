import {
  addVec,
  dotVec,
  ensureWinding,
  normVec,
  perpLeft,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed, mulberry32 } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { computeStrokeWidthMm } from '../dynamics';
import { buildDiscPolygon, cleanUnionPolygons } from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Solves 2D trailing brush-tip inertia ODE along arc length s:
 *   dc/ds = (p(s) - c(s)) / bristleLagMm,  c(0) = p(0)
 * using an unconditionally stable piecewise-linear exponential integrator.
 */
function solveInertialTipCenters(
  kinematics: KinematicsSample[],
  bristleLagMm: number
): Vec2[] {
  const n = kinematics.length;
  const centers: Vec2[] = new Array(n);
  if (n === 0) return centers;
  centers[0] = { x: kinematics[0].pos.x, y: kinematics[0].pos.y };
  if (bristleLagMm <= 1e-4) {
    for (let i = 1; i < n; i++) {
      centers[i] = { x: kinematics[i].pos.x, y: kinematics[i].pos.y };
    }
    return centers;
  }

  for (let i = 1; i < n; i++) {
    const prevP = kinematics[i - 1].pos;
    const currP = kinematics[i].pos;
    const ds = Math.max(0, kinematics[i].s - kinematics[i - 1].s);
    if (ds <= 1e-6) {
      centers[i] = { x: centers[i - 1].x, y: centers[i - 1].y };
      continue;
    }
    const x = ds / bristleLagMm;
    const expNeg = Math.exp(-x);
    const phi1 = x > 1e-4 ? (1 - expNeg) / x : 1 - 0.5 * x + (x * x) / 6;
    const dpx = currP.x - prevP.x;
    const dpy = currP.y - prevP.y;
    const errX = centers[i - 1].x - prevP.x;
    const errY = centers[i - 1].y - prevP.y;
    centers[i] = {
      x: currP.x - phi1 * dpx + expNeg * errX,
      y: currP.y - phi1 * dpy + expNeg * errY,
    };
  }

  return centers;
}

function buildWispyStripChunks(
  samples: KinematicsSample[],
  indices: number[],
  centers: Vec2[],
  leftOffsets: number[],
  rightOffsets: number[],
  startTipLen: number,
  endTipLen: number,
  isFilament: boolean
): Vec2[][] {
  const m = indices.length;
  if (m < 2) return [];

  const leftPts: Vec2[] = new Array(m);
  const rightPts: Vec2[] = new Array(m);
  const rampLen = isFilament
    ? Math.min(5, Math.max(1, Math.floor(m * 0.35)))
    : Math.min(3, Math.max(1, Math.floor(m * 0.25)));

  for (let idx = 0; idx < m; idx++) {
    const prevC = centers[Math.max(0, idx - 1)];
    const nextC = centers[Math.min(m - 1, idx + 1)];
    const chord = subVec(nextC, prevC);
    const k = samples[indices[idx]];
    const localTangent =
      Math.hypot(chord.x, chord.y) > 1e-5 ? normVec(chord) : k.tangent;
    const localNormal = perpLeft(localTangent);

    const tStart =
      idx < rampLen
        ? 0.14 + 0.86 * Math.pow(smoothstep(0, rampLen, idx), 1.15)
        : 1;
    const distFromEnd = m - 1 - idx;
    const tEnd =
      distFromEnd < rampLen
        ? 0.1 + 0.9 * Math.pow(smoothstep(0, rampLen, distFromEnd), 1.2)
        : 1;
    const taper = Math.min(tStart, tEnd);

    const lw = Math.max(0.007, leftOffsets[idx] * taper);
    const rw = Math.max(0.007, rightOffsets[idx] * taper);
    leftPts[idx] = addVec(centers[idx], scaleVec(localNormal, lw));
    rightPts[idx] = subVec(centers[idx], scaleVec(localNormal, rw));
  }

  const polys: Vec2[][] = [];
  let start = 0;
  while (start < m - 1) {
    const end = Math.min(m - 1, start + 6);
    const ring: Vec2[] = [];
    for (let i = start; i <= end; i++) ring.push(leftPts[i]);
    for (let i = end; i >= start; i--) ring.push(rightPts[i]);
    polys.push(ensureWinding(ring, true));
    if (end >= m - 1) break;
    start = Math.max(start + 1, end - 1);
  }

  if (startTipLen > 0.02) {
    const startChord = subVec(centers[1], centers[0]);
    const dir0 =
      Math.hypot(startChord.x, startChord.y) > 1e-5
        ? normVec(startChord)
        : samples[indices[0]].tangent;
    const tip = subVec(centers[0], scaleVec(dir0, startTipLen));
    polys.push(ensureWinding([leftPts[0], rightPts[0], tip], true));
  }
  if (endTipLen > 0.02) {
    const endChord = subVec(centers[m - 1], centers[m - 2]);
    const dirEnd =
      Math.hypot(endChord.x, endChord.y) > 1e-5
        ? normVec(endChord)
        : samples[indices[m - 1]].tangent;
    const tip = addVec(centers[m - 1], scaleVec(dirEnd, endTipLen));
    polys.push(ensureWinding([rightPts[m - 1], leftPts[m - 1], tip], true));
  }

  return polys;
}

/**
 * S2-Pocket Brush Strassmann Vector Bristle Strategy (Pentel Pocket Brush GFKP):
 * - Solves 2D brush-tip trailing inertia `dc/ds = (p(s) - c(s)) / bristleLagMm`
 *   so the bristle bundle lags and fans asymmetrically toward the outside of tight turns.
 * - Bridges into a full-bodied calligraphic ink core under high pressure / slow speed.
 * - Modulates individual filament skip & dry-brush breakaway via BOTH per-bristle
 *   ink reservoir depletion AND fixed world-coordinate paper tooth `fbm2D(worldX, worldY)`
 *   so dry-brush white streaks break naturally across paper crests into silky wispy tips.
 */
export function generateBristleStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string
): {
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  const n = kinematics.length;
  if (n === 0) {
    return { contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }
  if (n === 1) {
    const r = Math.max(0.03, computeStrokeWidthMm(kinematics[0], params) * 0.5);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r)],
          fill: inkColor,
          opacity: 1,
          blendMode: params.blendMode,
          role: 'bristle',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const dryThresh = clamp(params.dryBrushThreshold ?? 0.42, 0, 2.2);
  const depletion = clamp(params.inkDepletion ?? 0.55, 0, 3.0);
  const spreadFactor = clamp(params.bristleSpreadFactor ?? 0.38, 0, 5.0);
  const bristleCount = clamp(Math.round(params.bristleCount || 14), 2, 64);
  const bristleLagMm = clamp(Math.max(0, params.bristleLagMm ?? 0.9), 0, 12.0);
  const paperScaleMm = Math.max(0.25, params.paperScaleMm || 1.35);
  const paperFreq = 1.15 / paperScaleMm;
  // Deterministic world-space paper seed (coherent across overlapping strokes when paperKind matches)
  const paperSeed = hashSeed(`paper-tooth-${params.paperKind || 'cold-press'}`);

  // Solve 2D inertial trailing contact center along arc length
  const tipCenters = solveInertialTipCenters(kinematics, bristleLagMm);
  const latLag = new Float64Array(n);
  const coreLatShift = new Float64Array(n);

  const halfW = new Float64Array(n);
  const wetness = new Float64Array(n);
  const coreHalfW = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const w = computeStrokeWidthMm(k, params);
    const hw = Math.max(0.02, w * 0.5);
    halfW[i] = hw;

    // Outward lateral deflection from lagging brush tip:
    // Trailing tip c(s) cuts inside the arc (dot(c - p, n) > 0 for kappa > 0), so
    // trailVec = p(s) - c(s) points laterally toward the OUTSIDE of the turn!
    const trailVec = subVec(k.pos, tipCenters[i]);
    const rawLatLag = dotVec(trailVec, k.normal);
    latLag[i] = rawLatLag;

    const entryRamp = smoothstep(0, 0.06, k.u);
    let shift = clamp(rawLatLag * 0.58 * entryRamp, -hw * 0.9, hw * 0.9);
    // Keep shifted core center inside evolute safety bound on inner curve
    if (k.curvature > 1e-5 && shift > 0) {
      shift = Math.min(shift, Math.max(0.008, 0.72 / k.curvature));
    } else if (k.curvature < -1e-5 && shift < 0) {
      shift = -Math.min(-shift, Math.max(0.008, 0.72 / Math.abs(k.curvature)));
    }
    coreLatShift[i] = shift;

    const reservoir = clamp(1 - depletion * Math.pow(k.u, 1.15), 0.08, 1.0);
    const speedFactor = 1 - clamp((k.speed - 0.5) / 1.4, 0, 1);
    const baseWet = clamp(
      k.pressure * 0.62 + speedFactor * 0.24 + reservoir * 0.22 + 0.04,
      0,
      1
    );
    const wet =
      k.wetness !== undefined && Number.isFinite(k.wetness)
        ? clamp(k.wetness, 0, 1)
        : baseWet;
    wetness[i] = wet;

    const bridge = smoothstep(dryThresh * 0.95, dryThresh + 0.36, wet);
    coreHalfW[i] =
      bridge > 0.08 ? Math.max(0.025, hw * (0.2 + 0.78 * bridge)) : 0;

    // Asymmetric outer-bend envelope edges reflecting inertial lag fan
    const lagRatio =
      bristleLagMm > 1e-4
        ? clamp(Math.abs(rawLatLag) / Math.max(0.25, bristleLagMm), 0, 1.6)
        : 0;
    const outerFanBonus = lagRatio * hw * (0.34 + 0.3 * spreadFactor);
    let lEnv = hw + shift + (rawLatLag > 0 ? outerFanBonus : 0);
    let rEnv = hw - shift + (rawLatLag < 0 ? outerFanBonus : 0);
    lEnv = Math.max(0.012, lEnv);
    rEnv = Math.max(0.012, rEnv);

    if (k.curvature > 1e-5) {
      const maxIn = 0.92 / k.curvature;
      if (lEnv > maxIn) {
        lEnv = Math.max(0.01, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.92 / Math.abs(k.curvature);
      if (rEnv > maxIn) {
        rEnv = Math.max(0.01, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, lEnv));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rEnv));
  }

  const allPolys: Vec2[][] = [];

  // 1. Juicy bridged calligraphic core runs (offset gently by inertial lag)
  let runStart = -1;
  for (let i = 0; i <= n; i++) {
    const active = i < n && coreHalfW[i] > 0;
    if (active && runStart === -1) {
      runStart = i;
    } else if (!active && runStart !== -1) {
      const runEnd = i - 1;
      if (runEnd - runStart >= 1) {
        const indices: number[] = [];
        const centers: Vec2[] = [];
        const lWidths: number[] = [];
        const rWidths: number[] = [];
        for (let idx = runStart; idx <= runEnd; idx++) {
          const k = kinematics[idx];
          const corr = Math.max(0.2, params.roughnessCorrMm);
          const edgeJag =
            fbm1D(k.s / corr, baseSeed ^ 0x10293847, 2) *
            params.edgeRoughnessMm *
            0.7;
          const shift = coreLatShift[idx];
          const center = addVec(k.pos, scaleVec(k.normal, shift));

          let lw = Math.max(0.015, coreHalfW[idx] + edgeJag);
          let rw = Math.max(0.015, coreHalfW[idx] - edgeJag * 0.8);
          if (k.curvature > 1e-5) {
            const availIn = Math.max(0.01, 0.92 / k.curvature - Math.max(0, shift));
            lw = Math.min(lw, availIn);
          }
          if (k.curvature < -1e-5) {
            const availIn = Math.max(
              0.01,
              0.92 / Math.abs(k.curvature) - Math.max(0, -shift)
            );
            rw = Math.min(rw, availIn);
          }
          indices.push(idx);
          centers.push(center);
          lWidths.push(lw);
          rWidths.push(rw);
        }
        const tipStart = Math.min(0.45, lWidths[0] * 1.4);
        const tipEnd = Math.min(0.95, lWidths[lWidths.length - 1] * 2.4);
        allPolys.push(
          ...buildWispyStripChunks(
            kinematics,
            indices,
            centers,
            lWidths,
            rWidths,
            tipStart,
            tipEnd,
            false
          )
        );
      }
      runStart = -1;
    }
  }

  // 2. Strassmann lateral bristle filaments with 2D inertial outer-bend fan & world paper-crest dry skip
  const totalLenMm = Math.max(1e-3, kinematics[n - 1].s);
  for (let b = 0; b < bristleCount; b++) {
    const rng = mulberry32(baseSeed ^ ((b + 1) * 0x9e3779b1));
    const normLat = -0.5 + (b + 0.22 + rng() * 0.56) / bristleCount;
    const thickWeight = 0.56 + rng() * 0.72;
    const isCenterCore = Math.abs(normLat) < 0.14;
    const capacity =
      0.84 +
      rng() * 0.34 -
      Math.abs(normLat) * 0.26 +
      (isCenterCore ? 0.16 : 0);
    const wSeed = baseSeed ^ ((b + 17) * 0x85ebca6b);
    const toothBias = (rng() - 0.5) * 0.08 + (isCenterCore ? 0.04 : 0);

    let bristleReservoir = capacity;
    let bStart = -1;
    const bIndices: number[] = [];
    const bCenters: Vec2[] = [];
    const bLeft: number[] = [];
    const bRight: number[] = [];

    const flushBristle = () => {
      if (bIndices.length >= 2) {
        const firstW = bLeft[0];
        const lastW = bLeft[bLeft.length - 1];
        allPolys.push(
          ...buildWispyStripChunks(
            kinematics,
            bIndices,
            bCenters,
            bLeft,
            bRight,
            Math.min(0.32, firstW * 2.4),
            Math.min(0.72, lastW * 4.2),
            true
          )
        );
      }
      bIndices.length = 0;
      bCenters.length = 0;
      bLeft.length = 0;
      bRight.length = 0;
      bStart = -1;
    };

    for (let i = 0; i < n; i++) {
      const k = kinematics[i];
      const hw = halfW[i];
      const wet = wetness[i];
      const ds = i > 0 ? Math.max(0, k.s - kinematics[i - 1].s) : 0;

      // Inertial outer-bend asymmetric fan driven by solved 2D tip lag
      const lagVal = latLag[i];
      const lagDir =
        Math.abs(lagVal) > 1e-4
          ? Math.sign(lagVal)
          : Math.abs(k.curvature) > 1e-4
            ? -Math.sign(k.curvature)
            : 0;
      const isOuterSide = lagDir !== 0 && Math.sign(normLat) === lagDir;
      const lagNorm =
        bristleLagMm > 1e-4
          ? clamp(Math.abs(lagVal) / Math.max(0.25, bristleLagMm), 0, 1.6)
          : 0;

      const outerFan = isOuterSide
        ? lagNorm * (0.48 + 0.52 * spreadFactor) * (0.45 + Math.abs(normLat))
        : 0;
      const innerTuck = !isOuterSide && lagDir !== 0 ? 1 - 0.16 * Math.min(1, lagNorm) : 1;
      const curvSpeedFlare =
        isOuterSide ? clamp(Math.abs(k.curvature) * k.speed * 0.55, 0, 0.75) : 0;

      const spread =
        innerTuck +
        spreadFactor * ((1 - wet) * 0.68 + curvSpeedFlare * 0.75) +
        outerFan;

      const wander =
        fbm1D(k.s * 0.24, wSeed, 2) * hw * 0.2 * (1.25 - 0.55 * wet);

      // Shift filament bundle toward lagging outer contact center
      const inertialShift =
        coreLatShift[i] +
        (isOuterSide ? lagVal * 0.34 * (0.4 + Math.abs(normLat)) : 0);

      let latDist = inertialShift + normLat * 2 * hw * spread + wander;

      // Clamp inner-bend excursion to evolute limit
      if (k.curvature > 1e-5 && latDist > 0) {
        latDist = Math.min(latDist, Math.max(0.008, 0.9 / k.curvature));
      } else if (k.curvature < -1e-5 && latDist < 0) {
        latDist = -Math.min(
          -latDist,
          Math.max(0.008, 0.9 / Math.abs(k.curvature))
        );
      }

      const worldPos = addVec(k.pos, scaleVec(k.normal, latDist));

      // World-coordinate paper tooth (fbm2D) modulates dry-brush crest capture
      const macroTooth = fbm2D(
        worldPos.x * paperFreq,
        worldPos.y * paperFreq,
        paperSeed,
        3
      );
      const microTooth = fbm2D(
        worldPos.x * paperFreq * 2.35,
        worldPos.y * paperFreq * 2.35,
        paperSeed ^ 0x27d4eb2d,
        2
      );
      const paperCrest = clamp(macroTooth * 0.66 + microTooth * 0.34, -1, 1);

      // Outer bristles and rapid stretches deplete ink faster
      const drainRate =
        depletion *
        (ds / Math.max(12, totalLenMm * 0.85)) *
        (0.55 + Math.abs(normLat) * 0.95) *
        (0.75 + 0.35 * k.speed);
      bristleReservoir = clamp(bristleReservoir - drainRate, 0.14, 1.2);

      // Dry-brush breakaway: high paper crests catch ink while valleys skip cleanly
      const toothMod = (paperCrest * 0.27 + toothBias) * (1.18 - 0.55 * wet);
      const dryCost =
        dryThresh * (0.46 + Math.abs(normLat) * 1.06) +
        depletion * Math.pow(k.u, 1.05) * 0.2;
      // Central brush tip carries a fine capillary thread cleanly through flick lift
      const tipCapillaryBoost =
        isCenterCore && params.capStyle === 'taper-flick'
          ? 0.14 * smoothstep(0.68, 0.94, k.u) * (1 - smoothstep(0.95, 1.0, k.u))
          : 0;
      const avail = wet * bristleReservoir + toothMod + tipCapillaryBoost - dryCost;

      const wispyScale = clamp(smoothstep(-0.02, 0.36, avail), 0.18, 1.15);
      const bHalfW = Math.max(
        0.015,
        (hw / Math.max(3.8, bristleCount * 0.54)) *
          thickWeight *
          wispyScale *
          clamp(0.48 + avail * 1.35, 0.22, 1.28)
      );

      const coreW = coreHalfW[i];
      const distFromCore = Math.abs(latDist - coreLatShift[i]);
      const buriedInCore =
        coreW > 0.05 && distFromCore + bHalfW < coreW * 0.82;

      const shouldEmit =
        avail > -0.015 && (!buriedInCore || wet < dryThresh + 0.16);

      if (shouldEmit) {
        if (bStart === -1) bStart = i;
        bIndices.push(i);
        bCenters.push(worldPos);
        bLeft.push(bHalfW);
        bRight.push(bHalfW);
      } else if (bStart !== -1) {
        flushBristle();
      }
    }
    flushBristle();
  }

  const mergedRings = cleanUnionPolygons(allPolys);
  const contours: VectorContour[] = [];
  if (mergedRings.length > 0) {
    contours.push({
      rings: mergedRings,
      fill: inkColor,
      opacity: 1,
      blendMode: params.blendMode,
      role: 'bristle',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
