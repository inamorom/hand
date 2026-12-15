import {
  addVec,
  dotVec,
  ensureWinding,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { fbm1D, hashSeed } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { computeStrokeWidthMm, getEnvelopeAzimuthDeltaRad } from '../dynamics';
import {
  buildRibbonPolygonsFromEdges,
  cleanDifferencePolygons,
  cleanUnionPolygons,
  convexHullCCW,
} from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Split Bamboo / Qalam Reed Pen Strategy (`s-bamboo-reed`):
 * Stress-tests multi-part negative interior split-tine geometry.
 *
 * - Broad 32° diagonal chisel (`~2.8 mm`) with splintered organic wood-grain jaggedness.
 * - Normal real-nib regime (`splitSlitRatio <= 0.24`): freshly dipped start lays solid ink,
 *   then carves 2–3 intermittent tapered dry split/rail channels inside wide (`> 1.1 mm`)
 *   stretches via `cleanDifferencePolygons`.
 * - Break-the-Pen regime (`splitSlitRatio > 0.25`): carves a full continuous wide split
 *   through the entire wide stretch.
 */
export function generateBambooReedStrategy(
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

  const baseSeed = hashSeed(seed);
  const nibAngleRad =
    ((Number.isFinite(params.nibAngleDeg) ? params.nibAngleDeg : 32) * Math.PI) / 180;
  const thicknessRatio = clamp(
    Number.isFinite(params.nibThicknessRatio) && params.nibThicknessRatio > 0
      ? params.nibThicknessRatio
      : 0.15,
    0.04,
    1.5
  );
  const splitSlitRatio = clamp(
    Number.isFinite(params.splitSlitRatio) ? params.splitSlitRatio! : 0.16,
    0,
    0.85
  );
  const isBreakFullSplit = splitSlitRatio > 0.24;
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.52,
    0.08,
    20
  );
  const roughAmp = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.068,
    0,
    4.0
  );
  const blendMode = params.blendMode ?? 'normal';

  const stamps: Vec2[][] = new Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const projWidths = new Float64Array(n);
  const leftProj = new Float64Array(n);
  const rightProj = new Float64Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const bladeDir = rotVec(
      { x: 1, y: 0 },
      nibAngleRad + getEnvelopeAzimuthDeltaRad(k)
    );
    const thickDir = perpLeft(bladeDir);
    const baseW = clamp(computeStrokeWidthMm(k, params), 0.16, 48);

    // Organic woody splinter jaggedness: multi-octave fiber grain + sharp occasional fiber notches
    const grainA =
      fbm1D(k.s / corrMm, baseSeed ^ 0x29a7c311, 3) * 0.62 +
      fbm1D(k.s / (corrMm * 0.32), baseSeed ^ 0x61b2d409, 2) * 0.38;
    const grainB =
      fbm1D(k.s / corrMm, baseSeed ^ 0x73e19a55, 3) * 0.62 +
      fbm1D(k.s / (corrMm * 0.32), baseSeed ^ 0x99c4f217, 2) * 0.38;

    // Sharp micro wood-fiber chip inward on drier/faster broad stretches
    const speedStress = clamp((k.speed - 0.8) * 0.8 + k.u * 0.25, 0, 1.2);
    const chipA = grainA < -0.38 ? -roughAmp * (0.95 + 0.95 * speedStress) : 0;
    const chipB = grainB < -0.38 ? -roughAmp * (0.95 + 0.95 * speedStress) : 0;
    const toothA = grainA > 0.44 ? roughAmp * 0.55 : 0;
    const toothB = grainB > 0.44 ? roughAmp * 0.55 : 0;

    const halfBladePos = Math.max(0.12, baseW * 0.5 + grainA * roughAmp + chipA + toothA);
    const halfBladeNeg = Math.max(0.12, baseW * 0.5 + grainB * roughAmp + chipB + toothB);
    const halfThick = Math.max(
      0.05,
      baseW * thicknessRatio * 0.5 * (1 + 0.16 * grainA)
    );

    const bPos = scaleVec(bladeDir, halfBladePos);
    const bNeg = scaleVec(bladeDir, -halfBladeNeg);
    const tPos = scaleVec(thickDir, halfThick);
    const tNeg = scaleVec(thickDir, -halfThick);

    const c0 = addVec(k.pos, addVec(bPos, tPos));
    const c1 = addVec(k.pos, addVec(bNeg, tPos));
    const c2 = addVec(k.pos, addVec(bNeg, tNeg));
    const c3 = addVec(k.pos, addVec(bPos, tNeg));
    const corners = [c0, c1, c2, c3];
    stamps[i] = corners;

    let minP = Infinity;
    let maxP = -Infinity;
    let minPt = c0;
    let maxPt = c0;
    for (let j = 0; j < 4; j++) {
      const p = dotVec(subVec(corners[j], k.pos), k.normal);
      if (p > maxP) {
        maxP = p;
        maxPt = corners[j];
      }
      if (p < minP) {
        minP = p;
        minPt = corners[j];
      }
    }
    leftEdge[i] = maxPt;
    rightEdge[i] = minPt;
    leftProj[i] = maxP;
    rightProj[i] = minP;
    projWidths[i] = Math.max(0, maxP - minP);

    if (Math.abs(k.curvature) > 1e-5) {
      const innerLimit = 0.92 / Math.abs(k.curvature);
      const innerExtent = k.curvature > 0 ? maxP : -minP;
      if (innerExtent > innerLimit) {
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }
  }

  // Sweep solid bamboo chisel body via consecutive convex hulls
  const bodyHulls: Vec2[][] = [];
  if (n === 1) {
    bodyHulls.push(ensureWinding(stamps[0], true));
  } else {
    for (let i = 0; i < n - 1; i++) {
      const hull = convexHullCCW([...stamps[i], ...stamps[i + 1]]);
      if (hull.length >= 3) {
        bodyHulls.push(hull);
      }
    }
  }

  // Helper to carve one strictly interior tapered split/rail channel between sample indices [innerA..innerB]
  const slitChunks: Vec2[][] = [];
  const widthThresholdMm = 1.1;

  const carveChannel = (
    innerA: number,
    innerB: number,
    laneFracOffset: number,
    widthMul: number,
    channelSeed: number
  ) => {
    const len = innerB - innerA + 1;
    if (len < 3) return;

    const sCenters: Vec2[] = new Array(len);
    const sTangents: Vec2[] = new Array(len);
    const sNormals: Vec2[] = new Array(len);
    const sLeft: Vec2[] = new Array(len);
    const sRight: Vec2[] = new Array(len);
    const sLW = new Float64Array(len);
    const sRW = new Float64Array(len);

    for (let j = 0; j < len; j++) {
      const idx = innerA + j;
      const k = kinematics[idx];
      const w = projWidths[idx];

      // Smooth taper in & out at both ends of the carved dry split channel
      const rampIn = j === 0 ? 0.16 : j === 1 ? 0.66 : 1;
      const rampOut = j === len - 1 ? 0.16 : j === len - 2 ? 0.66 : 1;
      const ramp = Math.min(rampIn, rampOut);

      // Undulating organic reed-slit width and gentle lateral fiber drift
      const slitPulse =
        0.72 +
        0.48 * (0.5 + 0.5 * fbm1D(k.s * 0.44, channelSeed ^ 0x55aa33cc, 3));
      const rawHalfSlit = w * splitSlitRatio * widthMul * 0.5 * slitPulse * ramp;

      const midProj = 0.5 * (leftProj[idx] + rightProj[idx]);
      const baseLaneOff = laneFracOffset * w;
      const maxSafeHalf = isBreakFullSplit
        ? Math.max(0.04, w * Math.min(0.42, splitSlitRatio * 0.64))
        : Math.max(0.025, Math.min(w * 0.2, w * 0.36 - Math.abs(baseLaneOff)));
      const minHalf = Math.min(maxSafeHalf, isBreakFullSplit ? 0.04 : 0.028);
      const halfSlit = clamp(rawHalfSlit, minHalf, maxSafeHalf);

      const wobbleLimit = Math.max(0, w * 0.11 - halfSlit * 0.35);
      const lateralDrift =
        fbm1D(k.s * 0.28, channelSeed ^ 0x19d82f41, 2) * wobbleLimit;
      const clampedOff = clamp(
        baseLaneOff + lateralDrift,
        -(w * 0.38 - halfSlit),
        w * 0.38 - halfSlit
      );
      const centerPos = addVec(
        k.pos,
        scaleVec(k.normal, midProj + clampedOff)
      );

      sCenters[j] = centerPos;
      sTangents[j] = k.tangent;
      sNormals[j] = k.normal;
      sLW[j] = halfSlit;
      sRW[j] = halfSlit;
      sLeft[j] = addVec(centerPos, scaleVec(k.normal, halfSlit));
      sRight[j] = subVec(centerPos, scaleVec(k.normal, halfSlit));
    }

    const chunks = buildRibbonPolygonsFromEdges(
      sCenters,
      sTangents,
      sNormals,
      sLeft,
      sRight,
      sLW,
      sRW
    );
    for (let c = 0; c < chunks.length; c++) {
      slitChunks.push(chunks[c]);
    }

    // Crisp V-notch tapered entry and exit tips for the dry reed channel
    const tipStart = subVec(
      sCenters[0],
      scaleVec(sTangents[0], lerp(0.07, 0.24, clamp(sLW[0] * 4, 0, 1)))
    );
    slitChunks.push(ensureWinding([sLeft[0], sRight[0], tipStart], true));

    const last = len - 1;
    const tipEnd = addVec(
      sCenters[last],
      scaleVec(sTangents[last], lerp(0.07, 0.24, clamp(sLW[last] * 4, 0, 1)))
    );
    slitChunks.push(ensureWinding([sRight[last], sLeft[last], tipEnd], true));
  };

  if (n >= 4 && splitSlitRatio > 0.005) {
    let runStart = -1;

    const flushWideRun = (a: number, b: number) => {
      const margin = Math.min(3, Math.floor((b - a) * 0.12));
      const safeA = a === 0 ? Math.min(b, a + Math.max(2, margin)) : a;
      const safeB = b === n - 1 ? Math.max(safeA, b - Math.max(2, margin)) : b;
      const runLen = safeB - safeA + 1;
      if (runLen < 3) return;

      if (isBreakFullSplit) {
        // Break mode (splitSlitRatio > 0.25): continuous full/wide split across entire wide stretch
        carveChannel(safeA, safeB, 0, 1.15, baseSeed);
        return;
      }

      // Normal real bamboo reed (splitSlitRatio <= 0.24):
      // Freshly dipped entry lays solid opaque ink, then breaks into 2–3 intermittent
      // dry split/rail channels inside wide stretches!
      const totalStrokeMm = Math.max(1, kinematics[n - 1].s);
      const runArcMm = kinematics[safeB].s - kinematics[safeA].s;

      // Freshly dipped solid lead-in zone (~first 14% or up to 5.5 mm on long strokes)
      let dryStart = safeA;
      if (runArcMm > 10) {
        const solidDipMm = Math.min(5.5, totalStrokeMm * 0.14);
        while (dryStart < safeB - 4 && kinematics[dryStart].s < solidDipMm) {
          dryStart++;
        }
      }

      const drySpan = safeB - dryStart + 1;
      if (drySpan < 4) {
        carveChannel(safeA, safeB, 0, 0.9, baseSeed);
        return;
      }

      // Schedule 2–3 intermittent primary & secondary dry rail windows inside the dry stretch
      const primaryWindows: Array<[number, number, number, number]> = [];
      if (runArcMm >= 14 && drySpan >= 16) {
        // 3 intermittent dry split/rail channels (main central slit breaks into 2-3 segments +
        // offset dry fiber rail on wide mid/late bamboo stretches)
        const jitterA = 0.04 * fbm1D(1.3, baseSeed ^ 0x11223344, 2);
        const jitterB = 0.04 * fbm1D(3.7, baseSeed ^ 0x55667788, 2);
        // Channel 1: early-mid primary reed slit
        const w1a = dryStart + Math.floor(drySpan * clamp(0.03 + jitterA, 0.0, 0.1));
        const w1b = dryStart + Math.floor(drySpan * clamp(0.36 + jitterB, 0.28, 0.44));
        // Channel 2: late primary reed slit (re-opens after solid ink bridge)
        const w2a = dryStart + Math.floor(drySpan * clamp(0.52 - jitterA, 0.46, 0.58));
        const w2b = dryStart + Math.floor(drySpan * clamp(0.92 + jitterB * 0.5, 0.84, 0.98));
        primaryWindows.push([w1a, w1b, -0.02, 0.96]);
        primaryWindows.push([w2a, w2b, 0.03, 1.0]);

        // Channel 3: finer parallel dry fiber scratch rail on wide (> 1.65 mm) back half
        const w3a = dryStart + Math.floor(drySpan * clamp(0.28 + jitterB, 0.22, 0.36));
        const w3b = dryStart + Math.floor(drySpan * clamp(0.74 + jitterA, 0.64, 0.82));
        let minRailW = Infinity;
        for (let idx = w3a; idx <= w3b; idx++) {
          if (projWidths[idx] < minRailW) minRailW = projWidths[idx];
        }
        if (minRailW > 1.65 && w3b - w3a >= 4) {
          const railSide = (baseSeed & 1) === 0 ? 0.24 : -0.24;
          primaryWindows.push([w3a, w3b, railSide, 0.58]);
        }
      } else if (drySpan >= 8) {
        // Medium wide stretch: 2 crisp intermittent dry split windows
        const w1a = dryStart;
        const w1b = dryStart + Math.floor(drySpan * 0.42);
        const w2a = dryStart + Math.floor(drySpan * 0.56);
        const w2b = safeB;
        primaryWindows.push([w1a, w1b, -0.02, 0.92]);
        primaryWindows.push([w2a, w2b, 0.04, 0.96]);
      } else {
        primaryWindows.push([dryStart, safeB, 0, 0.92]);
      }

      for (let wIdx = 0; wIdx < primaryWindows.length; wIdx++) {
        const [wa, wb, laneOff, wMul] = primaryWindows[wIdx];
        const ca = clamp(wa, safeA, safeB);
        const cb = clamp(wb, safeA, safeB);
        if (cb - ca >= 2) {
          carveChannel(ca, cb, laneOff, wMul, baseSeed ^ ((wIdx + 1) * 0x2c1b3c6d));
        }
      }
    };

    for (let i = 0; i <= n; i++) {
      const wideEnough = i < n && projWidths[i] > widthThresholdMm;
      if (wideEnough && runStart === -1) {
        runStart = i;
      } else if (!wideEnough && runStart !== -1) {
        flushWideRun(runStart, i - 1);
        runStart = -1;
      }
    }
  }

  const finalRings =
    slitChunks.length > 0
      ? cleanDifferencePolygons(bodyHulls, slitChunks)
      : cleanUnionPolygons(bodyHulls);

  const contours: VectorContour[] = [];
  if (finalRings.length > 0) {
    contours.push({
      rings: finalRings,
      fill: inkColor,
      opacity: 0.96,
      blendMode,
      role: 'bamboo-reed',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
