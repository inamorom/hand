import {
  addVec,
  crossVec,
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
  buildDiscPolygon,
  buildRibbonPolygonsFromEdges,
  cleanDifferencePolygons,
  cleanUnionPolygons,
} from './ribbon';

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

/**
 * Andrew's monotone chain 2D convex hull (returns CCW ring in y-up space).
 */
function convexHullCCW(points: Vec2[]): Vec2[] {
  if (points.length <= 3) return ensureWinding(points, true);
  const sorted = [...points].sort((a, b) =>
    Math.abs(a.x - b.x) > 1e-6 ? a.x - b.x : a.y - b.y
  );

  const lower: Vec2[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    while (lower.length >= 2) {
      const a = lower[lower.length - 2];
      const b = lower[lower.length - 1];
      if (crossVec(subVec(b, a), subVec(p, a)) <= 1e-7) {
        lower.pop();
      } else {
        break;
      }
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2) {
      const a = upper[upper.length - 2];
      const b = upper[upper.length - 1];
      if (crossVec(subVec(b, a), subVec(p, a)) <= 1e-7) {
        upper.pop();
      } else {
        break;
      }
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/**
 * S5-Broad Italic Chisel Nib Strategy:
 * Sweeps an oriented rectangular chisel blade (`nibAngleDeg`, thickness `W * nibThicknessRatio`)
 * step-by-step via consecutive 2D convex hulls + clean polygon union, yielding authentic
 * directional thick/thin modulation and crisp angled chisel terminals.
 */
export function generateBroadNibStrategy(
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
  const nibAngleRad = ((params.nibAngleDeg ?? 35) * Math.PI) / 180;
  const thicknessRatio = clamp(params.nibThicknessRatio || 0.14, 0.04, 0.6);

  const stamps: Vec2[][] = new Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const localAngleRad = nibAngleRad + getEnvelopeAzimuthDeltaRad(k);
    const bladeDir = rotVec({ x: 1, y: 0 }, localAngleRad);
    const thickDir = perpLeft(bladeDir);

    const baseW = computeStrokeWidthMm(k, params);
    const ler =
      params.edgeRoughnessMm > 0
        ? fbm1D(k.s / Math.max(0.2, params.roughnessCorrMm), baseSeed ^ 0x7711aa33, 2) *
          params.edgeRoughnessMm
        : 0;
    const w = Math.max(0.08, baseW + ler);
    const t = Math.max(0.04, w * thicknessRatio);

    const halfBlade = scaleVec(bladeDir, w * 0.5);
    const halfThick = scaleVec(thickDir, t * 0.5);

    const c0 = addVec(k.pos, addVec(halfBlade, halfThick));
    const c1 = addVec(k.pos, subVec(halfThick, halfBlade));
    const c2 = subVec(k.pos, addVec(halfBlade, halfThick));
    const c3 = addVec(k.pos, subVec(halfBlade, halfThick));
    const corners = [c0, c1, c2, c3];
    stamps[i] = corners;

    // Project onto normal for microscope envelope edges
    let minProj = Infinity;
    let maxProj = -Infinity;
    let minPt = c0;
    let maxPt = c0;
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
  }

  const hulls: Vec2[][] = [];
  if (n === 1) {
    hulls.push(ensureWinding(stamps[0], true));
  } else {
    for (let i = 0; i < n - 1; i++) {
      const hull = convexHullCCW([...stamps[i], ...stamps[i + 1]]);
      if (hull.length >= 3) {
        hulls.push(hull);
      }
    }
  }

  const rings = cleanUnionPolygons(hulls);
  const contours: VectorContour[] = [];
  if (rings.length > 0) {
    contours.push({
      rings,
      fill: inkColor,
      opacity: 1,
      blendMode: params.blendMode,
      role: 'broad-nib',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}

/**
 * S5-Pointed Copperplate Flex Nib Strategy:
 * - Hair-thin upstrokes (`minWidthMm`)
 * - Smooth downstroke tine spread (`maxWidthMm` when tangent points `-y`)
 * - Twin-tine nib railroading (clean white split gap between parallel tines) when
 *   high downward flex meets fast velocity (`speed > railroadThreshold`).
 */
export function generatePointedFlexStrategy(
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
    const r = Math.max(0.03, params.minWidthMm * 0.5);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r)],
          fill: inkColor,
          opacity: 1,
          blendMode: params.blendMode,
          role: 'pointed-flex',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const minW = Math.max(0.05, params.minWidthMm || 0.14);
  const maxW = Math.max(minW * 1.5, params.maxWidthMm || 2.6);
  const flexSpread = clamp(params.flexSpread ?? 1.0, 0, 1.5);
  const rrThresh = params.railroadThreshold > 0 ? params.railroadThreshold : 1.38;

  // Smooth directional downstroke factor across neighbors for silky transitions
  const rawDown = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const downness = clamp(-kinematics[i].tangent.y, 0, 1);
    rawDown[i] = Math.pow(downness, 1.15);
  }
  const smoothDown = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let wSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      sum += rawDown[idx] * wt;
      wSum += wt;
    }
    smoothDown[i] = sum / wSum;
  }

  const leftWidths = new Float64Array(n);
  const rightWidths = new Float64Array(n);
  const halfWidths = new Float64Array(n);
  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    centers[i] = k.pos;
    tangents[i] = k.tangent;
    normals[i] = k.normal;

    const pressureTerm = clamp(0.28 + 0.82 * k.pressure, 0.2, 1.08);
    const swell = clamp(smoothDown[i] * flexSpread * pressureTerm, 0, 1.15);

    let w = lerp(minW, maxW, Math.pow(Math.min(1, swell), 1.15));
    if (swell > 1) {
      w *= 1 + (swell - 1) * 0.25;
    }

    // Subtle release taper at flick end
    if (params.capStyle === 'taper-flick' && k.u > 0.84) {
      w = lerp(w, minW * 0.7, smoothstep(0.84, 1.0, k.u));
    }

    if (k.widthScale !== undefined && Number.isFinite(k.widthScale)) {
      w *= clamp(k.widthScale, 0.2, 2.6);
    }

    const ler =
      params.edgeRoughnessMm > 0
        ? fbm1D(k.s / Math.max(0.2, params.roughnessCorrMm), baseSeed ^ 0x336699cc, 2) *
          params.edgeRoughnessMm
        : 0;
    let leftW = Math.max(0.03, w * 0.5 + ler * 0.5);
    let rightW = Math.max(0.03, w * 0.5 - ler * 0.5);

    if (k.curvature > 1e-5) {
      const maxIn = 0.92 / k.curvature;
      if (leftW > maxIn) {
        leftW = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.92 / Math.abs(k.curvature);
      if (rightW > maxIn) {
        rightW = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }

    leftWidths[i] = leftW;
    rightWidths[i] = rightW;
    halfWidths[i] = 0.5 * (leftW + rightW);
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, leftW));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rightW));
  }

  // Build bow-tie-free overlapping solid ribbon chunks
  const solidChunks = buildRibbonPolygonsFromEdges(
    centers,
    tangents,
    normals,
    leftEdge,
    rightEdge,
    leftWidths,
    rightWidths
  );

  // Pointed nib start & end tips
  const k0 = kinematics[0];
  const kEnd = kinematics[n - 1];
  solidChunks.push(
    ensureWinding(
      [
        leftEdge[0],
        rightEdge[0],
        subVec(k0.pos, scaleVec(k0.tangent, Math.min(0.45, halfWidths[0] * 1.5))),
      ],
      true
    )
  );
  solidChunks.push(
    ensureWinding(
      [
        rightEdge[n - 1],
        leftEdge[n - 1],
        addVec(kEnd.pos, scaleVec(kEnd.tangent, Math.min(0.75, halfWidths[n - 1] * 2.2))),
      ],
      true
    )
  );

  // Detect twin-tine nib railroading runs (downstroke flex + fast velocity)
  const voidClips: Vec2[][] = [];
  const tineHalfW = Math.max(0.048, minW * 0.45);

  let rrStart = -1;
  for (let i = 0; i <= n; i++) {
    const isRR =
      i < n &&
      smoothDown[i] > 0.34 &&
      kinematics[i].speed > rrThresh &&
      halfWidths[i] > tineHalfW * 2.4;

    if (isRR && rrStart === -1) {
      rrStart = i;
    } else if (!isRR && rrStart !== -1) {
      const rrEnd = i - 1;
      if (rrEnd - rrStart >= 2) {
        const lenRun = rrEnd - rrStart + 1;
        const gapLeft: Vec2[] = [];
        const gapRight: Vec2[] = [];
        for (let idx = rrStart; idx <= rrEnd; idx++) {
          const k = kinematics[idx];
          const posInRun = idx - rrStart;
          const rampIn = posInRun === 0 ? 0.15 : posInRun === 1 ? 0.65 : 1;
          const rampOut =
            posInRun === lenRun - 1 ? 0.15 : posInRun === lenRun - 2 ? 0.65 : 1;
          const taper = Math.min(rampIn, rampOut);

          const maxGap = Math.max(0.03, halfWidths[idx] - tineHalfW * 1.85);
          const gapHW = Math.max(0.015, maxGap * taper);
          gapLeft.push(addVec(k.pos, scaleVec(k.normal, gapHW)));
          gapRight.push(subVec(k.pos, scaleVec(k.normal, gapHW)));
        }

        // Sharp V-notch entry and exit for the split gap
        const kA = kinematics[rrStart];
        const kB = kinematics[rrEnd];
        const tipA = subVec(kA.pos, scaleVec(kA.tangent, 0.25));
        const tipB = addVec(kB.pos, scaleVec(kB.tangent, 0.25));
        const voidRing = [tipA, ...gapLeft, tipB, ...gapRight.reverse()];
        voidClips.push(voidRing);
      }
      rrStart = -1;
    }
  }

  const rings =
    voidClips.length > 0
      ? cleanDifferencePolygons(solidChunks, voidClips)
      : cleanUnionPolygons(solidChunks);

  const contours: VectorContour[] = [];
  if (rings.length > 0) {
    contours.push({
      rings,
      fill: inkColor,
      opacity: 1,
      blendMode: params.blendMode,
      role: 'pointed-flex',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
