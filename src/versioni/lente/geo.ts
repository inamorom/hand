/**
 * Piccola geometria sulle polilinee del motore (mm, y in su): lunghezze,
 * punto e direzione a una frazione della lunghezza, curvatura, ingombri.
 */

export interface P {
  x: number;
  y: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function cumul(p: P[]): number[] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  return s;
}

/** Punto, direzione (radianti) e indice alla frazione `u` della lunghezza. */
export function aU(p: P[], s: number[], u: number): { pos: P; dir: number; i: number } {
  const L = s[s.length - 1] || 1;
  const d = Math.max(0, Math.min(1, u)) * L;
  let i = 1;
  while (i < s.length - 1 && s[i] < d) i++;
  const a = p[i - 1] ?? p[0];
  const b = p[i] ?? a;
  const f = (d - (s[i - 1] ?? 0)) / Math.max(1e-9, (s[i] ?? 0) - (s[i - 1] ?? 0));
  const dir = Math.atan2(b.y - a.y, b.x - a.x);
  return { pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, dir, i };
}

/** Curvatura con segno (1/mm) in ogni punto, su una finestra di circa `fin` mm. */
export function curvature(p: P[], s: number[], fin = 0.8): number[] {
  const n = p.length;
  const k = new Array<number>(n).fill(0);
  if (n < 3) return k;
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    while (a < i && s[i] - s[a + 1] >= fin) a++;
    if (b < i) b = i;
    while (b < n - 1 && s[b] - s[i] < fin) b++;
    const i0 = a === i ? Math.max(0, i - 1) : a;
    const i1 = b === i ? Math.min(n - 1, i + 1) : b;
    if (i0 === i || i1 === i) continue;
    const d1 = Math.atan2(p[i].y - p[i0].y, p[i].x - p[i0].x);
    const d2 = Math.atan2(p[i1].y - p[i].y, p[i1].x - p[i].x);
    let dd = d2 - d1;
    while (dd > Math.PI) dd -= 2 * Math.PI;
    while (dd < -Math.PI) dd += 2 * Math.PI;
    const ds = (s[i1] - s[i0]) / 2;
    k[i] = ds > 1e-9 ? dd / ds : 0;
  }
  return k;
}

export function boxDi(punti: P[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const q of punti) {
    if (q.x < x0) x0 = q.x;
    if (q.x > x1) x1 = q.x;
    if (q.y < y0) y0 = q.y;
    if (q.y > y1) y1 = q.y;
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, x1: 10, y1: 10 };
  return { x0, y0, x1, y1 };
}

export const unisci = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export const larg = (b: Box) => b.x1 - b.x0;
export const alt = (b: Box) => b.y1 - b.y0;
export const sposta = (b: Box, dx: number, dy: number): Box => ({ x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy });
export const tocca = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Distanza di un punto da una polilinea. */
export function distanza(p: P[], q: P): number {
  let best = Infinity;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    const d = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y);
    if (d < best) best = d;
  }
  if (p.length === 1) best = Math.hypot(p[0].x - q.x, p[0].y - q.y);
  return best;
}

/** La frazione di lunghezza del punto della polilinea più vicino a `q`. */
export function uVicino(p: P[], s: number[], q: P): number {
  let best = Infinity;
  let bu = 0;
  const L = s[s.length - 1] || 1;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    const d = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y);
    if (d < best) {
      best = d;
      bu = (s[i - 1] + (s[i] - s[i - 1]) * t) / L;
    }
  }
  return bu;
}

export const liscia = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
