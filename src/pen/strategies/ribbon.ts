import polygonClipping from 'polygon-clipping';
import {
  addVec,
  crossVec,
  dotVec,
  ensureWinding,
  lerpVec,
  normVec,
  polygonSignedArea,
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
import { computeStrokeWidthMm } from '../dynamics';

type PcPair = [number, number];
type PcRing = PcPair[];
type PcPolygon = PcRing[];
type PcMultiPolygon = PcPolygon[];
type PcGeom = PcPolygon | PcMultiPolygon;

interface PolygonClippingApi {
  union: (geom: PcGeom, ...geoms: PcGeom[]) => PcMultiPolygon;
  intersection: (geom: PcGeom, ...geoms: PcGeom[]) => PcMultiPolygon;
  xor: (geom: PcGeom, ...geoms: PcGeom[]) => PcMultiPolygon;
  difference: (subjectGeom: PcGeom, ...clipGeoms: PcGeom[]) => PcMultiPolygon;
}

const pcApi: PolygonClippingApi =
  (polygonClipping as unknown as { default?: PolygonClippingApi }).default ??
  (polygonClipping as unknown as PolygonClippingApi);

const SNAP_SCALE = 10000; // 1e-4 mm precision

function snapCoord(v: number): number {
  return Math.round(v * SNAP_SCALE) / SNAP_SCALE;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeSignedAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function sanitizeOpenRing(ring: Vec2[]): Vec2[] {
  const cleaned: Vec2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const sx = snapCoord(pt.x);
    const sy = snapCoord(pt.y);
    if (cleaned.length > 0) {
      const prev = cleaned[cleaned.length - 1];
      if (Math.abs(sx - prev.x) < 1e-5 && Math.abs(sy - prev.y) < 1e-5) {
        continue;
      }
    }
    cleaned.push({ x: sx, y: sy });
  }
  if (cleaned.length > 1) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.abs(first.x - last.x) < 1e-5 && Math.abs(first.y - last.y) < 1e-5) {
      cleaned.pop();
    }
  }
  return cleaned;
}

function toPcPolygon(ring: Vec2[]): PcPolygon | null {
  const open = sanitizeOpenRing(ring);
  if (open.length < 3) return null;
  if (open.length === 3 && Math.abs(polygonSignedArea(open)) < 1e-5) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < open.length; i++) {
    const p = open[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (maxX - minX < 1e-4 && maxY - minY < 1e-4) return null;
  const pcRing: PcRing = open.map((p) => [p.x, p.y]);
  pcRing.push([open[0].x, open[0].y]);
  return [pcRing];
}

function extractRingsFromMultiPolygon(mp: PcMultiPolygon): Vec2[][] {
  const result: Vec2[][] = [];
  for (let p = 0; p < mp.length; p++) {
    const poly = mp[p];
    if (!poly || poly.length === 0) continue;
    for (let r = 0; r < poly.length; r++) {
      const rawRing = poly[r];
      if (!rawRing || rawRing.length < 3) continue;
      const pts: Vec2[] = [];
      for (let k = 0; k < rawRing.length; k++) {
        pts.push({ x: rawRing[k][0], y: rawRing[k][1] });
      }
      const clean = sanitizeOpenRing(pts);
      if (clean.length < 3) continue;
      if (Math.abs(polygonSignedArea(clean)) < 1e-5) continue;
      // r === 0 is outer ring (CCW in y-up); r > 0 are holes (CW in y-up)
      result.push(ensureWinding(clean, r === 0));
    }
  }
  return result;
}

function safeUnionBatch(polys: PcPolygon[]): PcMultiPolygon {
  if (polys.length === 0) return [];
  if (polys.length === 1) {
    try {
      return pcApi.union(polys[0]);
    } catch {
      return [polys[0]];
    }
  }

  // Balanced divide-and-conquer batching prevents sweepline stalls on dense multi-chunk strokes
  if (polys.length > 12) {
    const mid = Math.floor(polys.length / 2);
    const left = safeUnionBatch(polys.slice(0, mid));
    const right = safeUnionBatch(polys.slice(mid));
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    try {
      return pcApi.union(left, right);
    } catch {
      return [...left, ...right];
    }
  }

  try {
    return pcApi.union(polys[0], ...polys.slice(1));
  } catch {
    let acc: PcMultiPolygon = [polys[0]];
    for (let i = 1; i < polys.length; i++) {
      try {
        acc = pcApi.union(acc, polys[i]);
      } catch {
        // Ignore a numerically degenerate sliver rather than crashing
      }
    }
    return acc;
  }
}

/**
 * Andrew's monotone chain 2D convex hull (returns CCW ring in y-up space).
 */
export function convexHullCCW(points: Vec2[]): Vec2[] {
  const valid: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      valid.push(p);
    }
  }
  if (valid.length <= 3) return ensureWinding(valid, true);
  valid.sort((a, b) =>
    Math.abs(a.x - b.x) > 1e-6 ? a.x - b.x : a.y - b.y
  );

  const lower: Vec2[] = [];
  for (let i = 0; i < valid.length; i++) {
    const p = valid[i];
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
  for (let i = valid.length - 1; i >= 0; i--) {
    const p = valid[i];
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

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const ab = subVec(b, a);
  const cd = subVec(d, c);
  const c1 = crossVec(ab, subVec(c, a));
  const c2 = crossVec(ab, subVec(d, a));
  const c3 = crossVec(cd, subVec(a, c));
  const c4 = crossVec(cd, subVec(b, c));
  return c1 * c2 < -1e-9 && c3 * c4 < -1e-9;
}

function stepQuadIsSimple(
  l0: Vec2,
  l1: Vec2,
  r1: Vec2,
  r0: Vec2,
  chord: Vec2
): boolean {
  // Reject bow-tie crossings between opposite quad sides
  if (segmentsCross(l0, l1, r0, r1)) return false;
  if (segmentsCross(l0, r0, l1, r1)) return false;

  // Reject inner-edge backward folding relative to spine chord direction
  const chordLen = Math.hypot(chord.x, chord.y);
  if (chordLen > 1e-5) {
    const dL = dotVec(subVec(l1, l0), chord);
    const dR = dotVec(subVec(r1, r0), chord);
    if (dL < -1e-5 * chordLen || dR < -1e-5 * chordLen) {
      return false;
    }
  }

  // Must have non-degenerate positive area (note: [l0, l1, r1, r0] in y-up has CW or CCW depending on left/right)
  const area = Math.abs(polygonSignedArea([l0, l1, r1, r0]));
  return area >= 1e-5;
}

/**
 * Safely snaps, filters, unions, and enforces y-up winding on closed polygon rings:
 * outer rings CCW (+area) and interior hole rings CW (-area). Never throws.
 */
export function cleanUnionPolygons(rings: Vec2[][]): Vec2[][] {
  if (!rings || rings.length === 0) return [];
  const polys: PcPolygon[] = [];
  for (let i = 0; i < rings.length; i++) {
    const poly = toPcPolygon(rings[i]);
    if (poly) polys.push(poly);
  }
  if (polys.length === 0) return [];
  const merged = safeUnionBatch(polys);
  const extracted = extractRingsFromMultiPolygon(merged);
  if (extracted.length > 0) return extracted;

  // Fallback: return sanitized CCW rings if union collapsed
  const fallback: Vec2[][] = [];
  for (let i = 0; i < rings.length; i++) {
    const open = sanitizeOpenRing(rings[i]);
    if (open.length >= 3 && Math.abs(polygonSignedArea(open)) >= 1e-5) {
      fallback.push(ensureWinding(open, true));
    }
  }
  return fallback;
}

/**
 * Safely subtracts clipRings from subjectRings and returns CCW outer + CW hole rings.
 */
export function cleanDifferencePolygons(
  subjectRings: Vec2[][],
  clipRings: Vec2[][]
): Vec2[][] {
  const subjects: PcPolygon[] = [];
  for (let i = 0; i < subjectRings.length; i++) {
    const poly = toPcPolygon(subjectRings[i]);
    if (poly) subjects.push(poly);
  }
  if (subjects.length === 0) return [];

  const clips: PcPolygon[] = [];
  for (let i = 0; i < clipRings.length; i++) {
    const poly = toPcPolygon(clipRings[i]);
    if (poly) clips.push(poly);
  }
  if (clips.length === 0) return cleanUnionPolygons(subjectRings);

  try {
    const subjectUnion = safeUnionBatch(subjects);
    if (subjectUnion.length === 0) return [];
    const clipUnion = safeUnionBatch(clips);
    if (clipUnion.length === 0) return extractRingsFromMultiPolygon(subjectUnion);
    const diff = pcApi.difference(subjectUnion, clipUnion);
    return extractRingsFromMultiPolygon(diff);
  } catch {
    return cleanUnionPolygons(subjectRings);
  }
}

function pointInRing(pt: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Unions an array of `VectorContour`s while preserving each contour's interior CW holes.
 */
export function cleanUnionContours(contours: VectorContour[]): Vec2[][] {
  if (!contours || contours.length === 0) return [];
  const polys: PcPolygon[] = [];

  for (let c = 0; c < contours.length; c++) {
    const rings = contours[c].rings;
    const outers: { pts: Vec2[]; pc: PcRing }[] = [];
    const holes: { pts: Vec2[]; pc: PcRing }[] = [];

    for (let r = 0; r < rings.length; r++) {
      const clean = sanitizeOpenRing(rings[r]);
      if (clean.length < 3) continue;
      const area = polygonSignedArea(clean);
      if (Math.abs(area) < 1e-5) continue;
      const pcRing: PcRing = clean.map((p) => [p.x, p.y]);
      pcRing.push([clean[0].x, clean[0].y]);
      if (area > 0) {
        outers.push({ pts: clean, pc: pcRing });
      } else {
        holes.push({ pts: clean, pc: pcRing });
      }
    }

    if (outers.length === 0) continue;
    const grouped: PcPolygon[] = outers.map((o) => [o.pc]);
    for (let h = 0; h < holes.length; h++) {
      let hostIdx = 0;
      if (outers.length > 1) {
        const probe = holes[h].pts[0];
        for (let o = 0; o < outers.length; o++) {
          if (pointInRing(probe, outers[o].pts)) {
            hostIdx = o;
            break;
          }
        }
      }
      grouped[hostIdx].push(holes[h].pc);
    }
    polys.push(...grouped);
  }

  if (polys.length === 0) return [];
  const merged = safeUnionBatch(polys);
  return extractRingsFromMultiPolygon(merged);
}

export function buildDiscPolygon(
  center: Vec2,
  radius: number,
  segments = 14
): Vec2[] {
  const r = Math.max(0.015, radius);
  const pts: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({
      x: center.x + Math.cos(a) * r,
      y: center.y + Math.sin(a) * r,
    });
  }
  return ensureWinding(pts, true);
}

function buildCapArc(
  center: Vec2,
  fromPt: Vec2,
  toPt: Vec2,
  outDir: Vec2,
  steps = 8
): Vec2[] {
  const radius = Math.max(
    0.015,
    0.5 *
      (Math.hypot(fromPt.x - center.x, fromPt.y - center.y) +
        Math.hypot(toPt.x - center.x, toPt.y - center.y))
  );
  const a0 = Math.atan2(fromPt.y - center.y, fromPt.x - center.x);
  const a1 = Math.atan2(toPt.y - center.y, toPt.x - center.x);
  const midTestAngle = a0 + normalizeSignedAngle(a1 - a0) * 0.5;
  const midVec = { x: Math.cos(midTestAngle), y: Math.sin(midTestAngle) };
  const dotOut = midVec.x * outDir.x + midVec.y * outDir.y;

  let delta = normalizeSignedAngle(a1 - a0);
  if (dotOut < 0) {
    delta = delta > 0 ? delta - Math.PI * 2 : delta + Math.PI * 2;
  }

  const arc: Vec2[] = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const ang = a0 + delta * t;
    arc.push({
      x: center.x + Math.cos(ang) * radius,
      y: center.y + Math.sin(ang) * radius,
    });
  }
  return arc;
}

function buildOuterTurnFan(
  center: Vec2,
  fromDir: Vec2,
  toDir: Vec2,
  radius: number
): Vec2[] | null {
  if (radius < 0.015) return null;
  const a0 = Math.atan2(fromDir.y, fromDir.x);
  const a1 = Math.atan2(toDir.y, toDir.x);
  const delta = normalizeSignedAngle(a1 - a0);
  if (Math.abs(delta) < 0.14) return null;
  const steps = Math.max(3, Math.min(10, Math.ceil(Math.abs(delta) / 0.28)));
  const fan: Vec2[] = [center];
  for (let s = 0; s <= steps; s++) {
    const ang = a0 + (delta * s) / steps;
    fan.push({
      x: center.x + Math.cos(ang) * radius,
      y: center.y + Math.sin(ang) * radius,
    });
  }
  return ensureWinding(fan, true);
}

/**
 * Converts paired left/right ribbon offset edges into bow-tie-free simple polygons
 * ready for `cleanUnionPolygons`, inserting convex hull bridges on extreme hairpins
 * and round outer miter fans at sharp bends.
 */
export function buildRibbonPolygonsFromEdges(
  centers: Vec2[],
  tangents: Vec2[],
  normals: Vec2[],
  leftEdge: Vec2[],
  rightEdge: Vec2[],
  leftWidths: ArrayLike<number>,
  rightWidths: ArrayLike<number>
): Vec2[][] {
  const n = centers.length;
  if (n < 2) return [];

  const chunkPolys: Vec2[][] = [];
  let start = 0;

  while (start < n - 1) {
    const chord0 = subVec(centers[start + 1], centers[start]);
    if (
      !stepQuadIsSimple(
        leftEdge[start],
        leftEdge[start + 1],
        rightEdge[start + 1],
        rightEdge[start],
        chord0
      )
    ) {
      // Hairpin reversal or severe inner fold: emit a guaranteed-simple 4-point convex hull
      const hull = convexHullCCW([
        leftEdge[start],
        rightEdge[start],
        leftEdge[start + 1],
        rightEdge[start + 1],
      ]);
      if (hull.length >= 3) {
        chunkPolys.push(hull);
      }
      start++;
      continue;
    }

    let end = start + 1;
    let accumTurn = 0;

    while (end < n - 1 && end - start < 7) {
      const tPrev = tangents[end - 1];
      const tCurr = tangents[end];
      const dAngle = Math.abs(
        normalizeSignedAngle(
          Math.atan2(tCurr.y, tCurr.x) - Math.atan2(tPrev.y, tPrev.x)
        )
      );
      if (accumTurn + dAngle > 0.68 && end > start + 1) {
        break;
      }
      const nextChord = subVec(centers[end + 1], centers[end]);
      if (
        !stepQuadIsSimple(
          leftEdge[end],
          leftEdge[end + 1],
          rightEdge[end + 1],
          rightEdge[end],
          nextChord
        )
      ) {
        break;
      }
      accumTurn += dAngle;
      end++;
    }

    const ring: Vec2[] = [];
    for (let i = start; i <= end; i++) {
      ring.push(leftEdge[i]);
    }
    for (let i = end; i >= start; i--) {
      ring.push(rightEdge[i]);
    }
    chunkPolys.push(ensureWinding(ring, true));

    if (end >= n - 1) break;
    // Overlap by 1 segment when next step is simple to eliminate snapping pinholes
    const nextIsSimple =
      end + 1 < n &&
      stepQuadIsSimple(
        leftEdge[end],
        leftEdge[end + 1],
        rightEdge[end + 1],
        rightEdge[end],
        subVec(centers[end + 1], centers[end])
      );
    start = nextIsSimple ? Math.max(start + 1, end - 1) : end;
  }

  // Round outer miter fans and inner safety discs at sharp bends
  for (let i = 1; i < n - 1; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const nextT = tangents[i + 1];
    const d1 = normalizeSignedAngle(
      Math.atan2(currT.y, currT.x) - Math.atan2(prevT.y, prevT.x)
    );
    const d2 = normalizeSignedAngle(
      Math.atan2(nextT.y, nextT.x) - Math.atan2(currT.y, currT.x)
    );
    const totalTurn = normalizeSignedAngle(d1 + d2);
    if (Math.abs(totalTurn) > 0.16) {
      // Turn left (totalTurn > 0) -> right side (-normal) is outside; turn right -> left side (+normal) is outside
      const outerSign = totalTurn > 0 ? -1 : 1;
      const outerR = totalTurn > 0 ? rightWidths[i] : leftWidths[i];
      const fromDir = scaleVec(normals[i - 1], outerSign);
      const toDir = scaleVec(normals[i + 1], outerSign);
      const fan = buildOuterTurnFan(centers[i], fromDir, toDir, outerR);
      if (fan) chunkPolys.push(fan);

      if (Math.abs(totalTurn) > 0.32) {
        const innerSafeR = Math.min(leftWidths[i], rightWidths[i]) * 0.96;
        if (innerSafeR > 0.02) {
          chunkPolys.push(buildDiscPolygon(centers[i], innerSafeR, 10));
        }
      }
    }
  }

  return chunkPolys;
}

/**
 * Generates clean, self-intersection-free vector ribbons along a kinematic spine:
 * - Analytical + discrete-turn inner evolute curvature clamping (recording `foldClamps`)
 * - Spatially correlated Line-Edge Roughness (`edgeRoughnessMm`)
 * - Zero bow-tie self-intersections on hairpin turns & tight loops
 * - Expressive start/end caps (`round`, `flat`, `taper-flick`, `dwell-pool`)
 * - Balanced divide-and-conquer polygon-clipping union
 */
export function generateRibbonStrategy(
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
    const r = Math.max(0.02, computeStrokeWidthMm(kinematics[0], params) * 0.5);
    const disc = buildDiscPolygon(kinematics[0].pos, r);
    return {
      contours: [
        {
          rings: [disc],
          fill: inkColor,
          opacity: 1,
          blendMode: params.blendMode,
          role: 'ribbon',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.6,
    0.05,
    20
  );
  const safeEdgeRough = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0,
    0,
    4.0
  );
  const safeDwellPool = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.15,
    0,
    4.0
  );
  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const leftWidths = new Float64Array(n);
  const rightWidths = new Float64Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const sample = kinematics[i];
    centers[i] = sample.pos;
    tangents[i] = sample.tangent;
    normals[i] = sample.normal;

    const width = computeStrokeWidthMm(sample, params);
    const halfW = clamp(width * 0.5, 0.015, 32);

    // Preserve exact calibrated scaling <= 0.5mm; allow dramatic Break-mode roughness > 0.5mm
    const roughnessScale =
      safeEdgeRough <= 0.5
        ? Math.min(1, halfW / Math.max(0.06, params.baseWidthMm * 0.25))
        : clamp(halfW / Math.max(0.06, params.baseWidthMm * 0.2), 0.35, 1.35);
    const lerL =
      safeEdgeRough > 0
        ? fbm1D(sample.s / corrMm, baseSeed ^ 0x13579bdf, 3) *
          safeEdgeRough *
          roughnessScale
        : 0;
    const lerR =
      safeEdgeRough > 0
        ? fbm1D(sample.s / corrMm, baseSeed ^ 0x2468ace1, 3) *
          safeEdgeRough *
          roughnessScale
        : 0;

    let leftW = clamp(halfW + lerL, 0.01, 36);
    let rightW = clamp(halfW + lerR, 0.01, 36);

    // Inner evolute curvature clamp combining analytical kappa and discrete local turn rate
    let kappaEff = sample.curvature;
    if (i > 0 && i < n - 1) {
      const tPrev = kinematics[i - 1].tangent;
      const tNext = kinematics[i + 1].tangent;
      const dAng = normalizeSignedAngle(
        Math.atan2(tNext.y, tNext.x) - Math.atan2(tPrev.y, tPrev.x)
      );
      const ds = Math.max(1e-4, kinematics[i + 1].s - kinematics[i - 1].s);
      const kDisc = dAng / ds;
      if (Math.abs(kDisc) > Math.abs(kappaEff)) {
        kappaEff = kDisc;
      }
    }

    if (kappaEff > 1e-5) {
      const maxInner = 0.92 / kappaEff;
      if (leftW > maxInner) {
        leftW = Math.max(0.008, maxInner);
        foldClamps.push({ x: sample.pos.x, y: sample.pos.y });
      }
    } else if (kappaEff < -1e-5) {
      const maxInner = 0.92 / Math.abs(kappaEff);
      if (rightW > maxInner) {
        rightW = Math.max(0.008, maxInner);
        foldClamps.push({ x: sample.pos.x, y: sample.pos.y });
      }
    }

    leftWidths[i] = leftW;
    rightWidths[i] = rightW;
    leftEdge[i] = addVec(sample.pos, scaleVec(sample.normal, leftW));
    rightEdge[i] = subVec(sample.pos, scaleVec(sample.normal, rightW));
  }

  const chunkPolys = buildRibbonPolygonsFromEdges(
    centers,
    tangents,
    normals,
    leftEdge,
    rightEdge,
    leftWidths,
    rightWidths
  );

  // Start & end caps
  const k0 = kinematics[0];
  const kLast = kinematics[n - 1];
  const startCenter = lerpVec(leftEdge[0], rightEdge[0], 0.5);
  const endCenter = lerpVec(leftEdge[n - 1], rightEdge[n - 1], 0.5);
  const startAvgR = 0.5 * (leftWidths[0] + rightWidths[0]);
  const endAvgR = 0.5 * (leftWidths[n - 1] + rightWidths[n - 1]);

  if (params.capStyle === 'round') {
    const startArc = buildCapArc(
      startCenter,
      rightEdge[0],
      leftEdge[0],
      scaleVec(k0.tangent, -1),
      8
    );
    chunkPolys.push(ensureWinding([leftEdge[0], rightEdge[0], ...startArc], true));

    const endArc = buildCapArc(
      endCenter,
      leftEdge[n - 1],
      rightEdge[n - 1],
      kLast.tangent,
      8
    );
    chunkPolys.push(
      ensureWinding([rightEdge[n - 1], leftEdge[n - 1], ...endArc], true)
    );
  } else if (params.capStyle === 'taper-flick') {
    const startBack = subVec(
      k0.pos,
      scaleVec(k0.tangent, Math.min(0.45, Math.max(0.04, startAvgR * 0.85)))
    );
    chunkPolys.push(ensureWinding([leftEdge[0], rightEdge[0], startBack], true));

    const flickLen = Math.min(1.15, Math.max(0.24, endAvgR * 3.2));
    const endTip = addVec(kLast.pos, scaleVec(kLast.tangent, flickLen));
    chunkPolys.push(
      ensureWinding([rightEdge[n - 1], leftEdge[n - 1], endTip], true)
    );
  } else if (params.capStyle === 'dwell-pool') {
    const dwellStartR = Math.min(
      26,
      startAvgR *
        (1 +
          0.42 *
            Math.max(0.2, k0.dwellStart) *
            Math.max(0.35, safeDwellPool))
    );
    chunkPolys.push(buildDiscPolygon(k0.pos, dwellStartR, 14));

    const dwellEndR = Math.min(
      26,
      endAvgR *
        (1 +
          0.48 *
            Math.max(0.2, kLast.dwellEnd) *
            Math.max(0.35, safeDwellPool))
    );
    chunkPolys.push(buildDiscPolygon(kLast.pos, dwellEndR, 14));
  } else {
    // 'flat': clean flush square cuts already formed by chunk boundaries; seal degenerate zero-len edge only
    const chord = subVec(kinematics[1].pos, k0.pos);
    if (Math.hypot(chord.x, chord.y) < 1e-4) {
      const tangent0 = normVec(k0.tangent);
      chunkPolys.push(
        ensureWinding(
          [
            leftEdge[0],
            rightEdge[0],
            subVec(rightEdge[0], scaleVec(tangent0, 0.02)),
            subVec(leftEdge[0], scaleVec(tangent0, 0.02)),
          ],
          true
        )
      );
    }
  }

  let rings = cleanUnionPolygons(chunkPolys);
  if (rings.length === 0) {
    rings = [buildDiscPolygon(k0.pos, Math.max(0.05, startAvgR))];
  }

  return {
    contours: [
      {
        rings,
        fill: inkColor,
        opacity: 1,
        blendMode: params.blendMode,
        role: 'ribbon',
      },
    ],
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
