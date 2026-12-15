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
 * - Broad 32° diagonal chisel (`~2.8 mm`) with slightly splintered organic wood-grain edges.
 * - Whenever projected stroke width exceeds `1.1 mm`, carves a crisp undulating continuous
 *   **split-nib dry white channel** (`~splitSlitRatio * w`) through the stroke body via
 *   `cleanDifferencePolygons`, creating authentic twin bamboo tines and interior split voids.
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
  const nibAngleRad = ((params.nibAngleDeg ?? 32) * Math.PI) / 180;
  const thicknessRatio = clamp(params.nibThicknessRatio || 0.15, 0.06, 0.42);
  const splitSlitRatio = clamp(params.splitSlitRatio ?? 0.16, 0.05, 0.34);
  const corrMm = Math.max(0.18, params.roughnessCorrMm || 0.52);
  const roughAmp = Math.max(0.025, params.edgeRoughnessMm || 0.068);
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
    const baseW = Math.max(0.4, computeStrokeWidthMm(k, params));

    // Organic woody splinter roughness: crisp high-frequency notches on each reed corner independently
    const grainA =
      fbm1D(k.s / corrMm, baseSeed ^ 0x29a7c311, 3) * 0.72 +
      fbm1D(k.s / (corrMm * 0.35), baseSeed ^ 0x61b2d409, 2) * 0.28;
    const grainB =
      fbm1D(k.s / corrMm, baseSeed ^ 0x73e19a55, 3) * 0.72 +
      fbm1D(k.s / (corrMm * 0.35), baseSeed ^ 0x99c4f217, 2) * 0.28;

    // Occasional micro wood-fiber chip inward on faster broad edges
    const speedStress = clamp((k.speed - 0.85) * 0.75, 0, 1);
    const chipA = grainA < -0.45 ? -roughAmp * (0.9 + 0.9 * speedStress) : 0;
    const chipB = grainB < -0.45 ? -roughAmp * (0.9 + 0.9 * speedStress) : 0;

    const halfBladePos = Math.max(0.15, baseW * 0.5 + grainA * roughAmp + chipA);
    const halfBladeNeg = Math.max(0.15, baseW * 0.5 + grainB * roughAmp + chipB);
    const halfThick = Math.max(
      0.06,
      baseW * thicknessRatio * 0.5 * (1 + 0.14 * grainA)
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

  // Build undulating split-nib negative channel wherever projected stroke width > 1.1 mm
  const slitChunks: Vec2[][] = [];
  const widthThresholdMm = 1.1;

  if (n >= 4) {
    let runStart = -1;

    const flushSlitRun = (a: number, b: number) => {
      // Inset slightly at start/end of wide runs so the carved dry white split forms
      // clean tapered interior channels strictly bounded by crisp bamboo chisel ends!
      const margin = Math.min(3, Math.floor((b - a) * 0.15));
      const innerA = a === 0 ? Math.min(b, a + Math.max(2, margin)) : a;
      const innerB = b === n - 1 ? Math.max(innerA, b - Math.max(2, margin)) : b;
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

        // Smooth taper in & out at the two ends of the split channel
        const rampIn = j === 0 ? 0.18 : j === 1 ? 0.68 : 1;
        const rampOut = j === len - 1 ? 0.18 : j === len - 2 ? 0.68 : 1;
        const ramp = Math.min(rampIn, rampOut);

        // Undulating organic reed-slit width and gentle lateral fiber drift
        const slitPulse =
          0.74 +
          0.46 * (0.5 + 0.5 * fbm1D(k.s * 0.42, baseSeed ^ 0x55aa33cc, 3));
        const rawHalfSlit = w * splitSlitRatio * 0.5 * slitPulse * ramp;

        // Guarantee strong ink walls on both sides of the carved reed channel
        const midProj = 0.5 * (leftProj[idx] + rightProj[idx]);
        const maxSafeHalf = Math.max(0.03, w * 0.24);
        const halfSlit = clamp(rawHalfSlit, 0.035, maxSafeHalf);

        const wobbleLimit = Math.max(0, w * 0.14 - halfSlit * 0.4);
        const lateralDrift =
          fbm1D(k.s * 0.25, baseSeed ^ 0x19d82f41, 2) * wobbleLimit;
        const centerPos = addVec(
          k.pos,
          scaleVec(k.normal, midProj + lateralDrift)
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

      // Crisp V-notch tapered entry and exit tips for the reed split channel
      const tipStart = subVec(
        sCenters[0],
        scaleVec(sTangents[0], lerp(0.08, 0.26, clamp(sLW[0] * 4, 0, 1)))
      );
      slitChunks.push(ensureWinding([sLeft[0], sRight[0], tipStart], true));

      const last = len - 1;
      const tipEnd = addVec(
        sCenters[last],
        scaleVec(sTangents[last], lerp(0.08, 0.26, clamp(sLW[last] * 4, 0, 1)))
      );
      slitChunks.push(ensureWinding([sRight[last], sLeft[last], tipEnd], true));
    };

    for (let i = 0; i <= n; i++) {
      const wideEnough = i < n && projWidths[i] > widthThresholdMm;
      if (wideEnough && runStart === -1) {
        runStart = i;
      } else if (!wideEnough && runStart !== -1) {
        flushSlitRun(runStart, i - 1);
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
