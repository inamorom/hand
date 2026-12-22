import * as pcNs from 'polygon-clipping';
import type { MultiPolygon, Pair, Polygon, Ring } from 'polygon-clipping';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { ensureWinding, polygonSignedArea } from '../../core/geometry';
import { fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm } from '../dynamics';
import { getPaperField, samplePaperHeight } from '../paper';
import { generateRibbonStrategy } from './ribbon';
import { resolvePaperTileScaleMm } from './woodyWax';

const pc = (pcNs as unknown as { default?: typeof pcNs }).default ?? pcNs;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function snapCoord(v: number): number {
  return Math.round(v * 1e4) * 1e-4;
}

function perpDistSq(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return (pt.x - a.x) * (pt.x - a.x) + (pt.y - a.y) * (pt.y - a.y);
  }
  const t = clamp01(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq);
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (pt.x - px) * (pt.x - px) + (pt.y - py) * (pt.y - py);
}

function rdpOpen(pts: Vec2[], epsSq: number): Vec2[] {
  if (pts.length <= 2) return pts.slice();
  let maxDistSq = -1;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const dSq = perpDistSq(pts[i], first, last);
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      maxIdx = i;
    }
  }

  if (maxDistSq > epsSq) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), epsSq);
    const right = rdpOpen(pts.slice(maxIdx), epsSq);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function simplifyClosedRing(ring: Vec2[], epsilon: number): Vec2[] {
  if (ring.length <= 4) return ring.slice();
  const epsSq = epsilon * epsilon;

  // Split at anchor 0 and farthest vertex for seam-balanced simplification
  const p0 = ring[0];
  let farIdx = 1;
  let farDistSq = -1;
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i].x - p0.x;
    const dy = ring[i].y - p0.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > farDistSq) {
      farDistSq = dSq;
      farIdx = i;
    }
  }

  const chain1 = ring.slice(0, farIdx + 1);
  const chain2 = ring.slice(farIdx).concat([ring[0]]);

  const s1 = rdpOpen(chain1, epsSq);
  const s2 = rdpOpen(chain2, epsSq);
  const combined = s1.slice(0, -1).concat(s2.slice(0, -1));
  return combined.length >= 3 ? combined : ring.slice();
}

/**
 * Extracts closed iso=0 contours using topological edge-keyed Marching Squares
 * with bilinear interpolation and center-average saddle disambiguation.
 */
function extractMarchingSquaresLoops(
  field: Float32Array,
  nx: number,
  ny: number,
  originX: number,
  originY: number,
  dx: number,
  dy: number,
): Vec2[][] {
  // Nudge exact zeros so every crossed grid edge is unambiguous
  const val = (gx: number, gy: number): number => {
    const v = field[gy * nx + gx];
    return v === 0 ? 1e-7 : v;
  };

  interface EdgeVertex {
    pt: Vec2;
    neighbors: string[];
  }

  const vertices = new Map<string, EdgeVertex>();

  const getOrCreateEdgePoint = (
    gx: number,
    gy: number,
    orient: 'H' | 'V',
  ): string => {
    const key = `${orient}:${gx}:${gy}`;
    if (!vertices.has(key)) {
      let pt: Vec2;
      if (orient === 'H') {
        const va = val(gx, gy);
        const vb = val(gx + 1, gy);
        const denom = vb - va;
        const t = Math.abs(denom) > 1e-12 ? clamp01(-va / denom) : 0.5;
        pt = { x: originX + (gx + t) * dx, y: originY + gy * dy };
      } else {
        const va = val(gx, gy);
        const vb = val(gx, gy + 1);
        const denom = vb - va;
        const t = Math.abs(denom) > 1e-12 ? clamp01(-va / denom) : 0.5;
        pt = { x: originX + gx * dx, y: originY + (gy + t) * dy };
      }
      vertices.set(key, { pt, neighbors: [] });
    }
    return key;
  };

  const addSegment = (kA: string, kB: string) => {
    if (kA === kB) return;
    vertices.get(kA)!.neighbors.push(kB);
    vertices.get(kB)!.neighbors.push(kA);
  };

  for (let gy = 0; gy < ny - 1; gy++) {
    for (let gx = 0; gx < nx - 1; gx++) {
      const v0 = val(gx, gy); // bl
      const v1 = val(gx + 1, gy); // br
      const v2 = val(gx + 1, gy + 1); // tr
      const v3 = val(gx, gy + 1); // tl

      const mask =
        (v0 > 0 ? 1 : 0) |
        (v1 > 0 ? 2 : 0) |
        (v2 > 0 ? 4 : 0) |
        (v3 > 0 ? 8 : 0);

      if (mask === 0 || mask === 15) continue;

      const bot = () => getOrCreateEdgePoint(gx, gy, 'H');
      const right = () => getOrCreateEdgePoint(gx + 1, gy, 'V');
      const top = () => getOrCreateEdgePoint(gx, gy + 1, 'H');
      const left = () => getOrCreateEdgePoint(gx, gy, 'V');

      switch (mask) {
        case 1:
        case 14:
          addSegment(left(), bot());
          break;
        case 2:
        case 13:
          addSegment(bot(), right());
          break;
        case 3:
        case 12:
          addSegment(left(), right());
          break;
        case 4:
        case 11:
          addSegment(right(), top());
          break;
        case 5: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            addSegment(left(), top());
            addSegment(bot(), right());
          } else {
            addSegment(left(), bot());
            addSegment(top(), right());
          }
          break;
        }
        case 6:
        case 9:
          addSegment(bot(), top());
          break;
        case 7:
        case 8:
          addSegment(left(), top());
          break;
        case 10: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            addSegment(left(), bot());
            addSegment(top(), right());
          } else {
            addSegment(left(), top());
            addSegment(bot(), right());
          }
          break;
        }
      }
    }
  }

  // Chain segments into closed loops
  const visitedEdges = new Set<string>();
  const edgePairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const loops: Vec2[][] = [];

  for (const [startKey, startNode] of vertices) {
    for (const firstNext of startNode.neighbors) {
      const firstEdge = edgePairKey(startKey, firstNext);
      if (visitedEdges.has(firstEdge)) continue;

      const loop: Vec2[] = [startNode.pt];
      visitedEdges.add(firstEdge);

      let prev = startKey;
      let curr = firstNext;
      let guard = vertices.size + 4;

      while (curr !== startKey && guard-- > 0) {
        const node = vertices.get(curr);
        if (!node) break;
        loop.push(node.pt);

        let nextKey: string | null = null;
        for (const cand of node.neighbors) {
          if (cand === prev && node.neighbors.length > 1) continue;
          const ek = edgePairKey(curr, cand);
          if (!visitedEdges.has(ek)) {
            nextKey = cand;
            visitedEdges.add(ek);
            break;
          }
        }
        if (!nextKey) break;
        prev = curr;
        curr = nextKey;
      }

      if (curr === startKey && loop.length >= 3) {
        loops.push(loop);
      }
    }
  }

  return loops;
}

function toPcRing(ring: Vec2[]): Ring {
  const out: Pair[] = [];
  for (let i = 0; i < ring.length; i++) {
    const x = snapCoord(ring[i].x);
    const y = snapCoord(ring[i].y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== x || prev[1] !== y) {
      out.push([x, y]);
    }
  }
  if (out.length < 3) return [];
  const first = out[0];
  const last = out[out.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    out.push([first[0], first[1]]);
  }
  return out.length >= 4 ? out : [];
}

function fromPcRing(ring: Ring): Vec2[] {
  if (ring.length < 4) return [];
  const last = ring[ring.length - 1];
  const first = ring[0];
  const limit =
    last[0] === first[0] && last[1] === first[1] ? ring.length - 1 : ring.length;
  const pts: Vec2[] = [];
  for (let i = 0; i < limit; i++) {
    const x = ring[i][0];
    const y = ring[i][1];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ x, y });
    }
  }
  return pts.length >= 3 ? pts : [];
}

/**
 * Pure-vector dry-paper grain strategy: computes an organically tooth-roughened ribbon,
 * extracts fine multi-scale dry-grain tooth pores and ragged margin bites via high-res
 * Marching Squares, spatially interleaves compact interior speckles + edge fragmentation
 * within `params.nodeBudget`, and applies clean boolean subtraction (CCW outers + CW holes).
 */
export function generateHybridGrainStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
): {
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  if (kinematics.length === 0) {
    return { contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const safeEdgeRough = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.14,
    0,
    4.0
  );
  const safeBaseW = clamp(
    Number.isFinite(params.baseWidthMm) && params.baseWidthMm > 0 ? params.baseWidthMm : 3.2,
    0.2,
    48
  );

  // Give the base ribbon crisp paper-tooth margin irregularity so edges feel dry & tactile
  const grainRibbonParams: PenParams = {
    ...params,
    edgeRoughnessMm: clamp(
      Math.max(safeEdgeRough * 1.55, Math.min(safeBaseW, 12) * 0.062),
      0,
      4.0
    ),
    roughnessCorrMm: clamp(
      (Number.isFinite(params.roughnessCorrMm) ? params.roughnessCorrMm : 0.65) * 0.6,
      0.18,
      0.44
    ),
  };
  const ribbon = generateRibbonStrategy(kinematics, grainRibbonParams, inkColor, seed);
  if (ribbon.contours.length === 0) {
    return ribbon;
  }

  const budget = clamp(
    Math.round(Number.isFinite(params.nodeBudget) ? params.nodeBudget : 1200),
    60,
    8000
  );
  const seedNum = hashSeed(seed);
  const fill = inkColor || params.defaultInkColor;

  // Compute bounding box from outer silhouette
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const contour of ribbon.contours) {
    for (const ring of contour.rings) {
      for (const pt of ring) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return ribbon;
  }

  const padMm = 0.75;
  const originX = minX - padMm;
  const originY = minY - padMm;
  const spanX = Math.max(0.5, maxX + padMm - originX);
  const spanY = Math.max(0.5, maxY + padMm - originY);

  // Finer Marching-Squares grid captures crisp, delicate dry-media grain pores instead of giant blobs
  const targetCellMm = clamp(safeBaseW / 14.0, 0.13, 0.34);
  const maxGridSide = budget > 2400 ? 236 : 210;
  const nx = clamp(Math.ceil(spanX / targetCellMm) + 2, 14, maxGridSide);
  const ny = clamp(Math.ceil(spanY / targetCellMm) + 2, 14, maxGridSide);
  const dx = spanX / (nx - 1);
  const dy = spanY / (ny - 1);
  const cellSizeMm = Math.max(dx, dy);

  const gridCount = nx * ny;
  const minRNorm = new Float32Array(gridCount);
  minRNorm.fill(10);
  const bestPressure = new Float32Array(gridCount);
  const bestArc = new Float32Array(gridCount);

  const halfWidths = new Float64Array(kinematics.length);
  for (let i = 0; i < kinematics.length; i++) {
    halfWidths[i] = Math.max(0.15, 0.5 * computeStrokeWidthMm(kinematics[i], params));
  }

  const segCount = Math.max(1, kinematics.length - 1);
  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, kinematics.length - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, kinematics.length - 1)];
    const maxR = Math.max(r0, r1) * 1.2;

    const gx0 = clamp(Math.floor((Math.min(k0.pos.x, k1.pos.x) - maxR - originX) / dx), 1, nx - 2);
    const gx1 = clamp(Math.ceil((Math.max(k0.pos.x, k1.pos.x) + maxR - originX) / dx), 1, nx - 2);
    const gy0 = clamp(Math.floor((Math.min(k0.pos.y, k1.pos.y) - maxR - originY) / dy), 1, ny - 2);
    const gy1 = clamp(Math.ceil((Math.max(k0.pos.y, k1.pos.y) + maxR - originY) / dy), 1, ny - 2);

    const sx = k1.pos.x - k0.pos.x;
    const sy = k1.pos.y - k0.pos.y;
    const segLenSq = sx * sx + sy * sy;

    for (let gy = gy0; gy <= gy1; gy++) {
      const yMm = originY + gy * dy;
      const rowOff = gy * nx;
      for (let gx = gx0; gx <= gx1; gx++) {
        const xMm = originX + gx * dx;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * sx + (yMm - k0.pos.y) * sy) / segLenSq)
            : 0;
        const cx = k0.pos.x + t * sx;
        const cy = k0.pos.y + t * sy;
        const r = r0 + (r1 - r0) * t;
        const dist = Math.hypot(xMm - cx, yMm - cy);
        const rNorm = dist / Math.max(0.05, r);
        if (rNorm >= 1.18) continue;

        const idx = rowOff + gx;
        if (rNorm < minRNorm[idx]) {
          minRNorm[idx] = rNorm;
          bestPressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
          bestArc[idx] = k0.s + (k1.s - k0.s) * t;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const safeGrainContrast = clamp(
    Number.isFinite(params.grainContrast) ? params.grainContrast : 0.74,
    0,
    3.5
  );
  const safePressureFill = clamp(
    Number.isFinite(params.pressureFill) ? params.pressureFill : 0.62,
    0.05,
    2.5
  );
  const effectiveContrast =
    params.paperKind === 'smooth' ? safeGrainContrast * 0.48 : safeGrainContrast;

  const voidField = new Float32Array(gridCount);
  voidField.fill(-1);

  for (let gy = 1; gy < ny - 1; gy++) {
    const yMm = originY + gy * dy;
    const rowOff = gy * nx;
    for (let gx = 1; gx < nx - 1; gx++) {
      const idx = rowOff + gx;
      const rNorm = minRNorm[idx];
      if (rNorm >= 1.14) {
        voidField[idx] = -1;
        continue;
      }

      const xMm = originX + gx * dx;
      // Multi-scale higher-frequency paper tooth sampling yields crisp fine dry-grain pores
      const hFine = samplePaperHeight(paper, xMm, yMm, tileScaleMm * 0.44);
      const hMed = samplePaperHeight(paper, xMm, yMm, tileScaleMm * 0.82);
      const h = 0.7 * hFine + 0.3 * hMed;
      const microGrit = fbm2D(xMm * 5.2, yMm * 5.2, seedNum + 419, 2);
      const fineBreak = fbm2D(xMm * 2.8, yMm * 2.8, seedNum + 631, 2);

      // Dry-media transfer: center carries richer pigment speckled with compact grain pores,
      // while outer margins break open organically into ragged tooth bites
      const pressure = bestPressure[idx];
      const marginDryBias = Math.max(0, rNorm - 0.5) * 0.62;
      const inkCover =
        (0.3 + 0.44 * pressure) *
        (0.48 + 0.52 * safePressureFill) *
        (1 - 0.38 * rNorm * rNorm);
      const valleySignal =
        (1 - h) * (0.47 + 0.7 * effectiveContrast) +
        microGrit * 0.16 +
        fineBreak * 0.08 +
        marginDryBias;
      let score = valleySignal - inkCover;

      // Close void loops cleanly outside the ragged margin zone
      if (rNorm > 1.03) {
        score -= ((rNorm - 1.03) / 0.11) * 1.15;
      }

      voidField[idx] = score;
    }
  }

  const rawLoops = extractMarchingSquaresLoops(
    voidField,
    nx,
    ny,
    originX,
    originY,
    dx,
    dy,
  );

  const simplifyEps = clamp(cellSizeMm * 0.3, 0.045, 0.14);
  const minAreaMm2 = cellSizeMm * cellSizeMm * 0.42;
  const cappedWForArea = Math.min(safeBaseW, 8.0);
  const maxInteriorAreaMm2 = Math.max(0.28, cappedWForArea * cappedWForArea * 0.055);
  const maxEdgeAreaMm2 = Math.max(0.48, cappedWForArea * cappedWForArea * 0.095);

  interface GrainVoidCandidate {
    ring: Vec2[];
    areaAbs: number;
    isEdge: boolean;
    arcPos: number;
  }

  const interiorCandidates: GrainVoidCandidate[] = [];
  const edgeCandidates: GrainVoidCandidate[] = [];

  for (const loop of rawLoops) {
    const simplified = simplifyClosedRing(loop, simplifyEps);
    if (simplified.length < 3) continue;
    const areaAbs = Math.abs(polygonSignedArea(simplified));
    if (!Number.isFinite(areaAbs) || areaAbs < minAreaMm2) continue;

    // Locate loop centroid on grid to classify interior speckle vs ragged margin bite
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < simplified.length; i++) {
      cx += simplified[i].x;
      cy += simplified[i].y;
    }
    cx /= simplified.length;
    cy /= simplified.length;
    const gx = clamp(Math.round((cx - originX) / dx), 0, nx - 1);
    const gy = clamp(Math.round((cy - originY) / dy), 0, ny - 1);
    const gIdx = gy * nx + gx;
    const rAtCenter = minRNorm[gIdx];
    const arcPos = bestArc[gIdx];

    // Check whether any vertex reaches out into the stroke margin (rNorm >= 0.78)
    let maxVertexR = rAtCenter;
    for (let i = 0; i < simplified.length; i++) {
      const vx = clamp(Math.round((simplified[i].x - originX) / dx), 0, nx - 1);
      const vy = clamp(Math.round((simplified[i].y - originY) / dy), 0, ny - 1);
      const vr = minRNorm[vy * nx + vx];
      if (vr > maxVertexR) maxVertexR = vr;
    }
    const isEdge = maxVertexR >= 0.8;

    // Reject giant cow-spot voids so stroke stays finely speckled & cohesive
    if (isEdge) {
      if (areaAbs > maxEdgeAreaMm2) continue;
      edgeCandidates.push({ ring: ensureWinding(simplified, false), areaAbs, isEdge: true, arcPos });
    } else {
      if (areaAbs > maxInteriorAreaMm2) continue;
      interiorCandidates.push({
        ring: ensureWinding(simplified, false),
        areaAbs,
        isEdge: false,
        arcPos,
      });
    }
  }

  // Spatially distribute fine grain holes & ragged margin bites evenly along the stroke
  const totalLen = Math.max(1, kinematics[kinematics.length - 1].s);
  const bucketCount = clamp(Math.round(totalLen / 3.2), 6, 36);
  const distributeByArc = (list: GrainVoidCandidate[], idealArea: number): GrainVoidCandidate[] => {
    const buckets: GrainVoidCandidate[][] = Array.from({ length: bucketCount }, () => []);
    for (const c of list) {
      const b = clamp(Math.floor((c.arcPos / totalLen) * bucketCount), 0, bucketCount - 1);
      buckets[b].push(c);
    }
    for (const b of buckets) {
      b.sort(
        (a, bb) =>
          Math.abs(a.areaAbs - idealArea) - Math.abs(bb.areaAbs - idealArea),
      );
    }
    const ordered: GrainVoidCandidate[] = [];
    let added = true;
    let round = 0;
    while (added) {
      added = false;
      for (let b = 0; b < bucketCount; b++) {
        if (round < buckets[b].length) {
          ordered.push(buckets[b][round]);
          added = true;
        }
      }
      round++;
    }
    return ordered;
  };

  const orderedInterior = distributeByArc(interiorCandidates, minAreaMm2 * 3.6);
  const orderedEdge = distributeByArc(edgeCandidates, minAreaMm2 * 5.0);

  // Interleave ~50% delicate interior grain pores with ~50% ragged margin bites
  const candidateHoles: GrainVoidCandidate[] = [];
  let ii = 0;
  let ei = 0;
  while (ii < orderedInterior.length || ei < orderedEdge.length) {
    if (ii < orderedInterior.length) candidateHoles.push(orderedInterior[ii++]);
    if (ei < orderedEdge.length) candidateHoles.push(orderedEdge[ei++]);
  }

  // Prepare subject MultiPolygon from ribbon contours, keeping outer node budget lean so fine grain thrives
  const subjectMultiPoly: MultiPolygon = [];
  const simplifiedBaseContours: VectorContour[] = [];
  let outerNodes = 0;
  const maxOuterPerContour = Math.max(
    14,
    Math.floor((budget * 0.42) / Math.max(1, ribbon.contours.length)),
  );

  const forceFitRingToMaxNodes = (ring: Vec2[], maxNodes: number, startEps: number): Vec2[] => {
    let cur = ring;
    let eps = Math.max(0.02, startEps);
    for (let step = 0; step < 16 && cur.length > maxNodes; step++) {
      cur = simplifyClosedRing(cur, eps);
      eps *= 1.65;
    }
    if (cur.length > maxNodes && maxNodes >= 3) {
      const stride = cur.length / maxNodes;
      const sub: Vec2[] = [];
      for (let i = 0; i < maxNodes; i++) {
        sub.push(cur[Math.min(cur.length - 1, Math.floor(i * stride))]);
      }
      cur = sub;
    }
    return cur;
  };

  for (const contour of ribbon.contours) {
    if (contour.rings.length === 0) continue;
    const remBudget = Math.max(3, budget - outerNodes);
    if (subjectMultiPoly.length > 0 && remBudget < 6) break;
    const targetOuter = Math.min(maxOuterPerContour, remBudget);
    const outerSimp = ensureWinding(
      forceFitRingToMaxNodes(contour.rings[0], Math.max(3, targetOuter), simplifyEps * 0.55),
      true,
    );

    const poly: Polygon = [];
    const baseRings: Vec2[][] = [];
    const outerPc = toPcRing(outerSimp);
    if (outerPc.length < 4) continue;
    poly.push(outerPc);
    baseRings.push(outerSimp);
    outerNodes += outerSimp.length;

    for (let hIdx = 1; hIdx < contour.rings.length; hIdx++) {
      let holeSimp = ensureWinding(contour.rings[hIdx], false);
      if (holeSimp.length > 36) {
        holeSimp = ensureWinding(simplifyClosedRing(holeSimp, simplifyEps * 0.7), false);
      }
      const holePc = toPcRing(holeSimp);
      if (holePc.length >= 4 && outerNodes + holeSimp.length <= budget) {
        poly.push(holePc);
        baseRings.push(holeSimp);
        outerNodes += holeSimp.length;
      }
    }

    subjectMultiPoly.push(poly);
    simplifiedBaseContours.push({
      ...contour,
      rings: baseRings,
      fill,
      role: 'hybrid-grain',
    });
  }

  if (subjectMultiPoly.length === 0) {
    return ribbon;
  }
  if (candidateHoles.length === 0) {
    return {
      contours: simplifiedBaseContours,
      leftEdge: ribbon.leftEdge,
      rightEdge: ribbon.rightEdge,
      foldClamps: ribbon.foldClamps,
    };
  }

  // Reserve node budget for boolean difference intersection overhead (cap max clip count for OOM/speed safety)
  const holeBudget = Math.max(0, Math.floor((budget - outerNodes) * 0.76));
  const MAX_ACCEPTED_HOLES = 320;
  const acceptedHoles: Polygon[] = [];
  let usedHoleNodes = 0;

  for (const cand of candidateHoles) {
    if (acceptedHoles.length >= MAX_ACCEPTED_HOLES) break;
    const estCost = cand.isEdge ? cand.ring.length + 3 : cand.ring.length;
    if (usedHoleNodes + estCost > holeBudget) continue;
    const clipRing = toPcRing(ensureWinding(cand.ring, true));
    if (clipRing.length < 4) continue;
    acceptedHoles.push([clipRing]);
    usedHoleNodes += estCost;
  }

  if (acceptedHoles.length === 0) {
    return {
      contours: simplifiedBaseContours,
      leftEdge: ribbon.leftEdge,
      rightEdge: ribbon.rightEdge,
      foldClamps: ribbon.foldClamps,
    };
  }

  try {
    let diffResult = pc.difference(subjectMultiPoly, ...acceptedHoles);

    const buildContours = (
      mp: MultiPolygon,
    ): { contours: VectorContour[]; totalNodes: number; holeCount: number } => {
      const contours: VectorContour[] = [];
      let totalNodes = 0;
      let holeCount = 0;
      for (const poly of mp) {
        if (poly.length === 0) continue;
        const rings: Vec2[][] = [];
        for (let rIdx = 0; rIdx < poly.length; rIdx++) {
          const pts = fromPcRing(poly[rIdx]);
          if (pts.length < 3) continue;
          const area = Math.abs(polygonSignedArea(pts));
          if (area < 1e-4) continue;
          const wound = ensureWinding(pts, rIdx === 0);
          rings.push(wound);
          totalNodes += wound.length;
          if (rIdx > 0) holeCount++;
        }
        if (rings.length > 0) {
          contours.push({
            rings,
            fill,
            opacity: 0.94,
            blendMode: params.blendMode,
            role: 'hybrid-grain',
          });
        }
      }
      return { contours, totalNodes, holeCount };
    };

    let built = buildContours(diffResult);

    // If boolean clipping split extra vertices above budget, trim excess voids and re-run
    if (built.totalNodes > budget && acceptedHoles.length > 1) {
      let trimmedCount = Math.max(1, Math.floor(acceptedHoles.length * 0.68));
      while (trimmedCount >= 1 && built.totalNodes > budget) {
        diffResult = pc.difference(subjectMultiPoly, ...acceptedHoles.slice(0, trimmedCount));
        built = buildContours(diffResult);
        if (trimmedCount === 1) break;
        trimmedCount = Math.max(1, Math.floor(trimmedCount * 0.65));
      }
    }

    // Final simplification / priority cull pass strictly guaranteeing totalNodes <= budget
    if (built.totalNodes > budget) {
      // Keep largest pigment bodies first so tiny splinter specks don't exhaust node budget
      const ranked = [...built.contours].sort(
        (a, b) =>
          Math.abs(polygonSignedArea(b.rings[0])) - Math.abs(polygonSignedArea(a.rings[0])),
      );
      const tightened: VectorContour[] = [];
      let runningNodes = 0;
      for (const c of ranked) {
        let outerSimp = ensureWinding(
          simplifyClosedRing(c.rings[0], simplifyEps * 1.25),
          true,
        );
        // On ultra-tight Break budgets (e.g. 60 nodes), simplify outer ring aggressively to stay <= budget
        let extraEps = simplifyEps * 2.0;
        for (let step = 0; step < 8 && tightened.length === 0 && outerSimp.length > budget; step++) {
          outerSimp = ensureWinding(simplifyClosedRing(outerSimp, extraEps), true);
          extraEps *= 1.6;
        }
        if (tightened.length > 0 && runningNodes + outerSimp.length > budget) {
          continue;
        }
        const newRings: Vec2[][] = [outerSimp];
        runningNodes += outerSimp.length;
        for (let rIdx = 1; rIdx < c.rings.length; rIdx++) {
          const simp = ensureWinding(
            simplifyClosedRing(c.rings[rIdx], simplifyEps * 1.25),
            false,
          );
          if (runningNodes + simp.length <= budget) {
            newRings.push(simp);
            runningNodes += simp.length;
          }
        }
        tightened.push({ ...c, rings: newRings });
      }
      built = { contours: tightened, totalNodes: runningNodes, holeCount: 0 };
    }

    if (built.contours.length === 0) {
      return ribbon;
    }

    return {
      contours: built.contours,
      leftEdge: ribbon.leftEdge,
      rightEdge: ribbon.rightEdge,
      foldClamps: ribbon.foldClamps,
    };
  } catch {
    return ribbon;
  }
}

