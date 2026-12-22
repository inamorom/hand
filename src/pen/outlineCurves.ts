/**
 * True curves for the outlines of the vector pens.
 *
 * The pens produce their outlines as closed polygons with a point every fraction of
 * a millimetre. At natural size that is invisible; at 8× in the Studio, in
 * Illustrator or in a large print the curves break into straight pieces (lista unica
 * 143 / B12). Here a polygon becomes a chain of cubic Bézier curves that pass through
 * the same points: smooth where the outline is smooth, sharp where it has a real
 * corner (a nib edge, a cusp). The screen and the SVG use the same chain.
 */
import type { Vec2 } from '../core/types';

/** A vertex that turns more than this is kept as a sharp corner. */
export const DEFAULT_OUTLINE_CORNER_DEG = 32;

export interface OutlineCurveSegment {
  /** End point of the segment. */
  x: number;
  y: number;
  /** Control points; absent for a straight segment. */
  c1x?: number;
  c1y?: number;
  c2x?: number;
  c2y?: number;
}

export interface OutlineCurveRing {
  startX: number;
  startY: number;
  segments: OutlineCurveSegment[];
}

const STRAIGHT_EPS = 0.004; // ~0.23°: below this a curve is drawn as a line

/**
 * Converts a closed polygon ring into curve segments through the same points.
 * Returns null for degenerate rings (fewer than 3 distinct points).
 */
export function ringToCurveSegments(
  ring: ReadonlyArray<Vec2>,
  cornerAngleDeg: number = DEFAULT_OUTLINE_CORNER_DEG,
): OutlineCurveRing | null {
  // Distinct, finite points; the closing duplicate (last == first) is dropped.
  const pts: Vec2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const prev = pts[pts.length - 1];
    if (prev && Math.abs(prev.x - p.x) < 1e-9 && Math.abs(prev.y - p.y) < 1e-9) continue;
    pts.push(p);
  }
  if (pts.length > 1) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9) pts.pop();
  }
  const n = pts.length;
  if (n < 3) return null;

  // Unit direction and length of each edge i: pts[i] -> pts[i + 1]
  const dirX = new Float64Array(n);
  const dirY = new Float64Array(n);
  const len = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy);
    len[i] = l;
    dirX[i] = l > 0 ? dx / l : 0;
    dirY[i] = l > 0 ? dy / l : 0;
  }

  // Tangent at each vertex: the bisector of the two edges, or none at a corner.
  const cosCorner = Math.cos((Math.max(0, Math.min(180, cornerAngleDeg)) * Math.PI) / 180);
  const corner = new Uint8Array(n);
  const tanX = new Float64Array(n);
  const tanY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n;
    const dot = dirX[p] * dirX[i] + dirY[p] * dirY[i];
    const bx = dirX[p] + dirX[i];
    const by = dirY[p] + dirY[i];
    const bl = Math.hypot(bx, by);
    if (dot < cosCorner || bl < 1e-9) {
      corner[i] = 1;
    } else {
      tanX[i] = bx / bl;
      tanY[i] = by / bl;
    }
  }

  const segments: OutlineCurveSegment[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = pts[i];
    const b = pts[j];
    const t0x = corner[i] ? dirX[i] : tanX[i];
    const t0y = corner[i] ? dirY[i] : tanY[i];
    const t1x = corner[j] ? dirX[i] : tanX[j];
    const t1y = corner[j] ? dirY[i] : tanY[j];
    // How far each end tangent leans away from the chord (sine of the angle)
    const lean0 = Math.abs(t0x * dirY[i] - t0y * dirX[i]);
    const lean1 = Math.abs(t1x * dirY[i] - t1y * dirX[i]);
    if (lean0 < STRAIGHT_EPS && lean1 < STRAIGHT_EPS) {
      segments[i] = { x: b.x, y: b.y };
      continue;
    }
    const h = len[i] / 3;
    segments[i] = {
      c1x: a.x + t0x * h,
      c1y: a.y + t0y * h,
      c2x: b.x - t1x * h,
      c2y: b.y - t1y * h,
      x: b.x,
      y: b.y,
    };
  }

  return { startX: pts[0].x, startY: pts[0].y, segments };
}

const RING_CACHE = new WeakMap<object, OutlineCurveRing | null>();

/** Cached `ringToCurveSegments` with the default corner angle (for the screen). */
export function getRingCurveSegments(ring: Vec2[]): OutlineCurveRing | null {
  if (RING_CACHE.has(ring)) return RING_CACHE.get(ring) ?? null;
  const curves = ringToCurveSegments(ring);
  RING_CACHE.set(ring, curves);
  return curves;
}
