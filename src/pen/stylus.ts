/**
 * What the hand did, placed where on the line it did it.
 *
 * A tablet reports pressure and tilt at moments in time. A slow passage produces many
 * readings in a few millimetres, a fast one few readings over many millimetres. The
 * pens read a recording as "values spread evenly along the length of the line"
 * (`Stroke.recordedPressures`, `Stroke.recordedTilts`), so a recording kept as a
 * plain list of readings lands in the wrong place as soon as the speed changes
 * (lista unica 102 / E27).
 *
 * `resampleAlongDrawnLength` keeps, for every reading, the point of the drawn line
 * where it happened, and returns the values at equal steps of drawn length: exactly
 * what the pens expect. Shared by every page that captures a stylus.
 */

export interface DrawnPoint {
  x: number;
  y: number;
}

/** One value every this many millimetres of drawn line (before the count limits). */
export const STYLUS_RESAMPLE_STEP_MM = 0.5;
const MIN_RESAMPLED = 2;
const MAX_RESAMPLED = 1024;

/**
 * Distance travelled along the drawn polyline at each reading, in the unit of the
 * points (mm in the Studio). `lengths[0]` is 0, the last entry is the whole length.
 */
export function drawnLengthAtSamples(points: ReadonlyArray<DrawnPoint>): number[] {
  const out: number[] = new Array(points.length);
  let acc = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      if (Number.isFinite(d)) acc += d;
    }
    out[i] = acc;
  }
  return out;
}

/**
 * Values recorded at `points` (one value per point), returned at equal steps of drawn
 * length from the first point to the last. `count` defaults to one value every
 * `STYLUS_RESAMPLE_STEP_MM`, between 2 and 1024 values.
 */
export function resampleAlongDrawnLength(
  points: ReadonlyArray<DrawnPoint>,
  values: ReadonlyArray<number>,
  count?: number,
): number[] {
  const n = Math.min(points.length, values.length);
  if (n === 0) return [];
  if (n === 1) return [values[0], values[0]];

  const lengths = drawnLengthAtSamples(points.slice(0, n));
  const total = lengths[n - 1];
  const wanted =
    count !== undefined && Number.isFinite(count)
      ? Math.round(count)
      : Math.ceil(total / STYLUS_RESAMPLE_STEP_MM) + 1;
  const m = Math.min(MAX_RESAMPLED, Math.max(MIN_RESAMPLED, wanted));

  if (!(total > 0)) {
    // The pen never moved: every reading happened at the same point.
    const out: number[] = new Array(m);
    for (let k = 0; k < m; k++) {
      out[k] = values[Math.round((k / (m - 1)) * (n - 1))];
    }
    return out;
  }

  const out: number[] = new Array(m);
  let seg = 0;
  for (let k = 0; k < m; k++) {
    const target = (k / (m - 1)) * total;
    while (seg < n - 2 && lengths[seg + 1] < target) seg++;
    const l0 = lengths[seg];
    const l1 = lengths[seg + 1];
    const span = l1 - l0;
    const f = span > 1e-9 ? Math.min(1, Math.max(0, (target - l0) / span)) : 0;
    out[k] = values[seg] + (values[seg + 1] - values[seg]) * f;
  }
  return out;
}
