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
  const nibAngleRad =
    ((Number.isFinite(params.nibAngleDeg) ? params.nibAngleDeg : 35) * Math.PI) / 180;
  const thicknessRatio = clamp(
    Number.isFinite(params.nibThicknessRatio) && params.nibThicknessRatio > 0
      ? params.nibThicknessRatio
      : 0.14,
    0.03,
    1.5
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.014,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.6,
    0.08,
    20
  );
  const dwellPoolFactor = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.14,
    0,
    4.0
  );

  const stamps: Vec2[][] = new Array(n);
  const bladeDirs: Vec2[] = new Array(n);
  const thickDirs: Vec2[] = new Array(n);
  const bladeWs = new Float64Array(n);
  const bladeTs = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const localAngleRad = nibAngleRad + getEnvelopeAzimuthDeltaRad(k);
    const bladeDir = rotVec({ x: 1, y: 0 }, localAngleRad);
    const thickDir = perpLeft(bladeDir);
    bladeDirs[i] = bladeDir;
    thickDirs[i] = thickDir;

    const baseW = computeStrokeWidthMm(k, params);
    const ler =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x7711aa33, 2) * edgeRoughMm
        : 0;
    const w = clamp(baseW + ler, 0.06, 56);
    const t = clamp(w * thicknessRatio, 0.04, 24);
    bladeWs[i] = w;
    bladeTs[i] = t;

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
      opacity: 0.92,
      blendMode: params.blendMode,
      role: 'broad-nib',
    });
  }

  // Subtle fountain-pen lift-off terminal ink pooling at stroke end
  if (n >= 4 && dwellPoolFactor > 0.03) {
    const poolStart = Math.max(0, Math.floor((n - 1) * 0.8));
    const poolStamps: Vec2[][] = [];
    for (let i = poolStart; i < n; i++) {
      const k = kinematics[i];
      const endFrac = smoothstep(0.8, 0.99, k.u);
      const scale = lerp(0.58, 0.92, endFrac);
      const hb = scaleVec(bladeDirs[i], Math.max(0.04, bladeWs[i] * scale * 0.5));
      const ht = scaleVec(thickDirs[i], Math.max(0.03, bladeTs[i] * scale * 0.5));
      poolStamps.push([
        addVec(k.pos, addVec(hb, ht)),
        addVec(k.pos, subVec(ht, hb)),
        subVec(k.pos, addVec(hb, ht)),
        addVec(k.pos, subVec(hb, ht)),
      ]);
    }
    const poolHulls: Vec2[][] = [];
    for (let j = 0; j < poolStamps.length - 1; j++) {
      const h = convexHullCCW([...poolStamps[j], ...poolStamps[j + 1]]);
      if (h.length >= 3) poolHulls.push(h);
    }
    const poolRings = cleanUnionPolygons(poolHulls);
    if (poolRings.length > 0) {
      contours.push({
        rings: poolRings,
        fill: inkColor,
        opacity: clamp(0.16 + dwellPoolFactor * 0.22, 0.12, 0.36),
        blendMode: 'multiply',
        role: 'shading',
      });
    }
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
 * - Subtle capillary lift-off terminal ink pooling.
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
    const r = Math.max(0.03, (params.minWidthMm || 0.14) * 0.5);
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
  const minW = clamp(
    Number.isFinite(params.minWidthMm) && params.minWidthMm > 0 ? params.minWidthMm : 0.14,
    0.04,
    24
  );
  const maxW = clamp(
    Math.max(minW * 1.4, Number.isFinite(params.maxWidthMm) && params.maxWidthMm > 0 ? params.maxWidthMm : 2.6),
    minW * 1.4,
    48
  );
  const flexSpread = clamp(
    Number.isFinite(params.flexSpread) ? params.flexSpread : 1.0,
    0,
    6.0
  );
  const rrThresh =
    Number.isFinite(params.railroadThreshold) && params.railroadThreshold > 0
      ? params.railroadThreshold
      : 1.38;
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.012,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.6,
    0.08,
    20
  );
  const dwellPoolFactor = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.24,
    0,
    4.0
  );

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
    const rawSwell = smoothDown[i] * flexSpread * pressureTerm;
    const swell = flexSpread <= 1.5 ? clamp(rawSwell, 0, 1.15) : clamp(rawSwell, 0, 5.5);

    let w = lerp(minW, maxW, Math.pow(Math.min(1, swell), 1.15));
    if (swell > 1) {
      w *= 1 + (swell - 1) * (flexSpread <= 1.5 ? 0.25 : 0.48);
    }

    // Subtle release taper at flick end
    if (params.capStyle === 'taper-flick' && k.u > 0.84) {
      w = lerp(w, minW * 0.7, smoothstep(0.84, 1.0, k.u));
    }

    if (k.widthScale !== undefined && Number.isFinite(k.widthScale)) {
      w *= clamp(k.widthScale, 0.05, 8.0);
    }
    w = clamp(w, 0.04, 56);

    const ler =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x336699cc, 2) * edgeRoughMm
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
      opacity: 0.93,
      blendMode: params.blendMode,
      role: 'pointed-flex',
    });
  }

  // Subtle terminal capillary ink pooling at the bottom of wide flex swells / stroke end
  if (n >= 6 && dwellPoolFactor > 0.04) {
    const endStart = Math.max(1, Math.floor((n - 1) * 0.78));
    const subLen = n - endStart;
    if (subLen >= 3) {
      const pC: Vec2[] = new Array(subLen);
      const pT: Vec2[] = new Array(subLen);
      const pN: Vec2[] = new Array(subLen);
      const pL: Vec2[] = new Array(subLen);
      const pR: Vec2[] = new Array(subLen);
      const pLW = new Float64Array(subLen);
      const pRW = new Float64Array(subLen);
      for (let j = 0; j < subLen; j++) {
        const idx = endStart + j;
        const ramp = smoothstep(0, Math.max(1, subLen * 0.45), j) *
          lerp(0.5, 1.0, smoothstep(subLen - 1, Math.max(0, subLen - 3), j));
        const lw = Math.max(0.015, leftWidths[idx] * 0.72 * ramp);
        const rw = Math.max(0.015, rightWidths[idx] * 0.72 * ramp);
        pC[j] = centers[idx];
        pT[j] = tangents[idx];
        pN[j] = normals[idx];
        pLW[j] = lw;
        pRW[j] = rw;
        pL[j] = addVec(centers[idx], scaleVec(normals[idx], lw));
        pR[j] = subVec(centers[idx], scaleVec(normals[idx], rw));
      }
      const pChunks = buildRibbonPolygonsFromEdges(pC, pT, pN, pL, pR, pLW, pRW);
      const pRings = cleanUnionPolygons(pChunks);
      if (pRings.length > 0) {
        contours.push({
          rings: pRings,
          fill: inkColor,
          opacity: clamp(0.16 + dwellPoolFactor * 0.18, 0.12, 0.34),
          blendMode: 'multiply',
          role: 'shading',
        });
      }
    }
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
