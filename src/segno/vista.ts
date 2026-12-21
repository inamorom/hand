/** Dai millimetri ai pixel, e i pezzetti di SVG che servono dappertutto. */

import type { Punto } from '../core/grammatica';

export interface Vista {
  /** Pixel per millimetro. */
  k: number;
  ox: number;
  oy: number;
}

export const X = (v: Vista, x: number): number => v.ox + x * v.k;
export const Y = (v: Vista, y: number): number => v.oy - y * v.k;
export const inMm = (v: Vista, px: number, py: number): Punto => ({ x: (px - v.ox) / v.k, y: (v.oy - py) / v.k });

export interface Riquadro {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function riquadro(gruppi: Punto[][]): Riquadro | null {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const g of gruppi)
    for (const p of g) {
      if (p.x < r.x0) r.x0 = p.x;
      if (p.x > r.x1) r.x1 = p.x;
      if (p.y < r.y0) r.y0 = p.y;
      if (p.y > r.y1) r.y1 = p.y;
    }
  return Number.isFinite(r.x0) ? r : null;
}

/** La vista che fa stare un riquadro in un'area, con un margine in pixel. */
export function inquadra(r: Riquadro, l: number, a: number, margine: number, kMax = 12): Vista {
  const w = Math.max(1, r.x1 - r.x0);
  const h = Math.max(1, r.y1 - r.y0);
  const k = Math.max(0.05, Math.min(kMax, (l - 2 * margine) / w, (a - 2 * margine) / h));
  return { k, ox: (l - w * k) / 2 - r.x0 * k, oy: (a + h * k) / 2 + r.y0 * k };
}

const n = (x: number): string => (Math.round(x * 10) / 10).toString();

export function strada(p: Punto[], v: Vista, chiusa = false): string {
  if (p.length === 0) return '';
  let d = `M${n(X(v, p[0].x))} ${n(Y(v, p[0].y))}`;
  for (let i = 1; i < p.length; i++) d += `L${n(X(v, p[i].x))} ${n(Y(v, p[i].y))}`;
  return chiusa ? `${d}Z` : d;
}

export const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Il punto piu' vicino di una linea: distanza e posto (0…1). */
export function vicino(p: Punto[], q: Punto): { d: number; u: number } {
  let d = Infinity;
  let dove = 0;
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    const t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (L * L))) : 0;
    const e = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y);
    if (e < d) {
      d = e;
      dove = s + L * t;
    }
    s += L;
  }
  return { d, u: s ? dove / s : 0 };
}

const icona = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export const IC = {
  annulla: icona('M8 5L4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3'),
  ripeti: icona('M16 5l4 4-4 4M20 9h-9a6 6 0 0 0 0 12h3'),
  lavori: icona('M4 7h16M4 12h16M4 17h16'),
  togli: icona('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'),
  specchia: icona('M12 3v18M9 7c-5 0-6 10 0 10M15 7c5 0 6 10 0 10'),
  ferma: icona('M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z'),
  sciolta: icona('M7 11V8a5 5 0 0 1 9.500-2M5 11h14v10H5z'),
  dado: icona('M4 4h16v16H4zM8.500 8.500v.01M15.500 8.500v.01M12 12v.01M8.500 15.500v.01M15.500 15.500v.01'),
  su: icona('M6 15l6-6 6 6'),
  giu: icona('M6 9l6 6 6-6'),
  piu: icona('M12 5v14M5 12h14'),
  chiudi: icona('M6 6l12 12M18 6L6 18'),
  tutto: icona('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'),
  copia: icona('M8 8h12v12H8zM4 16V4h12'),
  // Le fasi.
  segno: icona('M5 20c1-7 9-6 9-11 0-4-6-3-5 1 1 5 7 1 9-6'),
  oggetto: icona('M12 21v-9M12 12c-5 0-6-6-3-7 2-1 3 2 3 7 0-5 1-8 3-7 3 1 2 7-3 7M12 17c2 0 4-1 5-3'),
  foglio: icona('M6 3h12v18H6zM9 17v-5M12 17V9M15 17v-4'),
  inchiostro: icona('M4 20l3-8L16 3l5 5-9 9zM7 12l5 5'),
  esporta: icona('M12 15V3M8 7l4-4 4 4M5 13v8h14v-8'),
  // I quattro passaggi tra una mossa e l'altra.
  stacco: icona('M3 16c3 0 5-2 6-4M15 12c1-2 3-4 6-4'),
  spigolo: icona('M3 18L12 6l9 12'),
  liscio: icona('M3 17c6 0 5-10 9-10s3 10 9 10'),
  'molto-liscio': icona('M2 16c7 0 6-8 10-8s3 8 10 8M12 4v.01'),
  // Continuita' ai nodi e tra i nodi dei grafici.
  step: icona('M3 17h9V7h9'),
  C0: icona('M3 18L12 6l9 12'),
  C1: icona('M3 17c6 0 5-10 9-10s3 10 9 10'),
  C2: icona('M2 16c7 0 6-8 10-8s3 8 10 8M12 4v.01'),
  auto: icona('M4 17c6 0 10-10 16-10M4 17v.01M20 7v.01'),
  linear: icona('M4 17L20 7'),
  smooth: icona('M4 17c9 0 7-10 16-10'),
} as const;
