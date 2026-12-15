import {
  addVec,
  crossVec,
  dotVec,
  ensureWinding,
  perpLeft,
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
import { cleanUnionPolygons, convexHullCCW } from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildChiselCorners(
  pos: Vec2,
  bladeDir: Vec2,
  thickDir: Vec2,
  bladeLen: number,
  thickness: number
): Vec2[] {
  const halfBlade = scaleVec(bladeDir, bladeLen * 0.5);
  const halfThick = scaleVec(thickDir, thickness * 0.5);
  return [
    addVec(pos, addVec(halfBlade, halfThick)),
    addVec(pos, subVec(halfThick, halfBlade)),
    subVec(pos, addVec(halfBlade, halfThick)),
    addVec(pos, subVec(halfBlade, halfThick)),
  ];
}

/**
 * S5-Architect / Hebrew Reverse-Contrast Fountain-Pen Nib Strategy:
 * - Sweeps an oriented near-vertical architectural chisel grind (`nibAngleDeg` off vertical,
 *   default ~18 deg) producing broad flat horizontal/diagonal strokes (~maxWidthMm) and
 *   razor-thin vertical downstrokes (~minWidthMm) via consecutive convex hulls + clean union.
 * - Emits a translucent fountain-pen ink body (`opacity: 0.78`) layered with capillary dye
 *   shading pools (`blendMode: 'multiply'`, `opacity ~ 0.34`, `role: 'shading'`) concentrated
 *   at end-of-stroke deceleration menisci, tight turn pauses, and entry dwells.
 */
export function generateArchitectNibStrategy(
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
  const minW = Math.max(0.06, params.minWidthMm || 0.26);
  const maxW = Math.max(minW * 1.8, params.maxWidthMm || 2.25);
  const cantRad = ((params.nibAngleDeg ?? 18) * Math.PI) / 180;
  // Architect grind: long flat foot aligned near vertical (90 deg - nibAngleDeg)
  // so horizontal sweeps draw full broad blade while steep downstrokes slice razor-thin!
  const baseBladeAngleRad = Math.PI * 0.5 - cantRad;
  const thicknessRatio = clamp(params.nibThicknessRatio || 0.13, 0.05, 0.45);
  const shadingIntensity = clamp(params.shadingIntensity ?? 0.85, 0, 1.5);
  const blendMode = params.blendMode ?? 'multiply';

  const stamps: Vec2[][] = new Array(n);
  const bladeDirs: Vec2[] = new Array(n);
  const thickDirs: Vec2[] = new Array(n);
  const bladeLens = new Float64Array(n);
  const thicknesses = new Float64Array(n);
  const poolScores = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const localAngleRad = baseBladeAngleRad + getEnvelopeAzimuthDeltaRad(k);
    const bladeDir: Vec2 = {
      x: Math.cos(localAngleRad),
      y: Math.sin(localAngleRad),
    };
    const thickDir = perpLeft(bladeDir);
    bladeDirs[i] = bladeDir;
    thickDirs[i] = thickDir;

    const dynW = computeStrokeWidthMm(k, params);
    const hasWidthEnv = k.widthScale !== undefined && Number.isFinite(k.widthScale);
    const dynScale = clamp(
      dynW / Math.max(0.2, params.baseWidthMm || 1.65),
      hasWidthEnv ? 0.22 : 0.72,
      hasWidthEnv ? 2.6 : 1.24
    );

    // Curved-keel architect tipping contact: narrow keel when gliding near vertical/blade axis,
    // full broad flat foot when sweeping horizontally/diagonally across the blade.
    const crossAlign = Math.abs(crossVec(bladeDir, k.tangent));
    const contactEngage = smoothstep(0.06, 0.86, crossAlign);
    const ler =
      params.edgeRoughnessMm > 0
        ? fbm1D(
            k.s / Math.max(0.2, params.roughnessCorrMm),
            baseSeed ^ 0x7711aa33,
            2
          ) * params.edgeRoughnessMm
        : 0;

    const bladeLen = Math.max(
      minW * (hasWidthEnv ? 0.35 : 1),
      lerp(minW * 1.15, maxW, contactEngage) * dynScale + ler
    );
    const thickness = Math.max(
      0.05,
      Math.min(minW * 0.96, Math.max(minW * 0.72, maxW * thicknessRatio))
    );

    bladeLens[i] = bladeLen;
    thicknesses[i] = thickness;

    const corners = buildChiselCorners(
      k.pos,
      bladeDir,
      thickDir,
      bladeLen,
      thickness
    );
    stamps[i] = corners;

    // Project stamp onto spine normal for metrology & microscope edges
    let minProj = Infinity;
    let maxProj = -Infinity;
    let minPt = corners[0];
    let maxPt = corners[0];
    for (let j = 0; j < 4; j++) {
      const proj = dotVec(subVec(corners[j], k.pos), k.normal);
      if (proj > maxProj) {
        maxProj = proj;
        maxPt = corners[j];
      }
      if (proj < minProj) {
        minProj = proj;
        minPt = corners[j];
      }
    }
    leftEdge[i] = maxPt;
    rightEdge[i] = minPt;

    if (Math.abs(k.curvature) > 1e-5) {
      const innerLimit = 0.92 / Math.abs(k.curvature);
      const innerExtent = k.curvature > 0 ? maxProj : -minProj;
      if (innerExtent > innerLimit) {
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }

    // Capillary fountain-pen ink pooling score:
    // 1. Terminal lift/deceleration meniscus at end of stroke
    const endMeniscus =
      smoothstep(0.68, 0.97, k.u) *
      (0.58 + 0.42 * clamp(1 - k.speed * 0.5 + k.dwellEnd * 0.55, 0, 1));
    // 2. Tight bend / slow corner pause pooling
    const bendPause =
      smoothstep(0.84, 0.36, k.speed) *
      (0.42 + 0.58 * smoothstep(0.16, 0.78, Math.abs(k.curvature)));
    // 3. Pronounced touchdown dwell bead
    const startBead =
      smoothstep(0.11, 0.0, k.u) * smoothstep(0.32, 0.8, k.dwellStart) * 0.72;

    const meniscusNoise =
      0.08 * fbm1D(k.s * 0.45, baseSeed ^ 0x2a4c6e81, 2);
    poolScores[i] = clamp(
      (Math.max(endMeniscus, bendPause, startBead) + meniscusNoise) *
        shadingIntensity,
      0,
      1
    );
  }

  // Sweep base translucent ink body via consecutive 2D convex hulls
  const bodyHulls: Vec2[][] = [];
  if (n === 1) {
    bodyHulls.push(ensureWinding(stamps[0], true));
  } else {
    for (let i = 0; i < n - 1; i++) {
      const hull = convexHullCCW([...stamps[i], ...stamps[i + 1]]);
      if (hull.length >= 3) bodyHulls.push(hull);
    }
  }
  const bodyRings = cleanUnionPolygons(bodyHulls);

  // Build capillary ink shading pools strictly nested inside the nib footprint
  const shadingHulls: Vec2[][] = [];
  if (shadingIntensity > 0.05) {
    let runStart = -1;
    const poolThresh = 0.28;

    const flushPoolRun = (a: number, b: number) => {
      const len = b - a + 1;
      if (len < 1) return;
      const runStamps: Vec2[][] = [];
      for (let idx = a; idx <= b; idx++) {
        const k = kinematics[idx];
        const score = poolScores[idx];
        const rampIn = idx === a ? 0.62 : 1;
        const rampOut = idx === b && b < n - 1 ? 0.68 : 1;
        const insetScale =
          lerp(0.64, 0.92, clamp((score - poolThresh) / (1 - poolThresh), 0, 1)) *
          Math.min(rampIn, rampOut);
        runStamps.push(
          buildChiselCorners(
            k.pos,
            bladeDirs[idx],
            thickDirs[idx],
            Math.max(0.05, bladeLens[idx] * insetScale),
            Math.max(0.04, thicknesses[idx] * insetScale)
          )
        );
      }
      if (runStamps.length === 1) {
        shadingHulls.push(ensureWinding(runStamps[0], true));
      } else {
        for (let j = 0; j < runStamps.length - 1; j++) {
          const hull = convexHullCCW([...runStamps[j], ...runStamps[j + 1]]);
          if (hull.length >= 3) shadingHulls.push(hull);
        }
      }
    };

    for (let i = 0; i <= n; i++) {
      const active = i < n && poolScores[i] > poolThresh;
      if (active && runStart === -1) {
        runStart = i;
      } else if (!active && runStart !== -1) {
        flushPoolRun(runStart, i - 1);
        runStart = -1;
      }
    }
  }

  const shadingRings = cleanUnionPolygons(shadingHulls);
  const contours: VectorContour[] = [];

  if (bodyRings.length > 0) {
    contours.push({
      rings: bodyRings,
      fill: inkColor,
      opacity: 0.78,
      blendMode,
      role: 'architect-base',
    });
  }

  if (shadingRings.length > 0) {
    contours.push({
      rings: shadingRings,
      fill: inkColor,
      opacity: clamp(0.34 * clamp(shadingIntensity, 0.45, 1.3), 0.16, 0.5),
      blendMode: 'multiply',
      role: 'shading',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
