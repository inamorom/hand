/** Dai tratti a un SVG, con una penna semplice a punta fine (come `src/prove/penna.ts`). */

import { leggiGrafico } from './valore';
import { lunghezze } from './forma';
import type { Punto, Risultato, Tratto } from './tipi';

export interface PennaSemplice {
  spessoreMm: number;
  attaccoMm: number;
  staccoMm: number;
  punta: number;
}

export const PENNA_FINE: PennaSemplice = { spessoreMm: 0.5, attaccoMm: 0.35, staccoMm: 5, punta: 0.22 };

const morbido = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function contorno(t: Tratto, penna: PennaSemplice): Punto[] {
  const p = t.punti;
  const s = lunghezze(p);
  const L = s[s.length - 1];
  const meta = penna.spessoreMm / 2;
  if (L < penna.spessoreMm * 2.5) {
    const c = p[Math.floor(p.length / 2)];
    const r = meta * 1.25;
    return Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
    });
  }
  const dentro = t.legatoInizio ? 0 : Math.min(penna.attaccoMm, L * 0.45);
  const fuori = t.legatoFine ? 0 : Math.min(penna.staccoMm, L * 0.45);
  const sx: Punto[] = [];
  const dx: Punto[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const lung = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / lung;
    const ny = (b.x - a.x) / lung;
    const ta = dentro > 1e-6 ? morbido(s[i] / dentro) : 1;
    const tb = fuori > 1e-6 ? morbido((L - s[i]) / fuori) : 1;
    const assottiglia = penna.punta + (1 - penna.punta) * Math.min(ta, tb);
    const lungo = t.spessore ? leggiGrafico(t.spessore, L > 0 ? s[i] / L : 0) : 1;
    const w = meta * assottiglia * lungo;
    sx.push({ x: p[i].x + nx * w, y: p[i].y + ny * w });
    dx.push({ x: p[i].x - nx * w, y: p[i].y - ny * w });
  }
  return [...sx, ...dx.reverse()];
}

export interface Riquadro {
  x: number;
  y: number;
  larghezza: number;
  altezza: number;
}

export function riquadroDi(r: Risultato, margineMm = 6): Riquadro {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const t of r.tratti) {
    for (const p of t.punti) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, larghezza: 10, altezza: 10 };
  return { x: x0 - margineMm, y: y0 - margineMm, larghezza: x1 - x0 + margineMm * 2, altezza: y1 - y0 + margineMm * 2 };
}

export interface OpzioniSvg {
  penna?: PennaSemplice;
  riquadro?: Riquadro;
  /** Mostra aperture (arancione) e giunti (rosa) sopra il disegno. */
  grammatica?: boolean;
  pxPerMm?: number;
  sfondo?: string;
}

/** L'SVG del disegno, in millimetri (y del foglio verso l'alto, y dell'SVG verso il basso). */
export function svgDi(r: Risultato, opzioni: OpzioniSvg = {}): string {
  const penna = opzioni.penna ?? PENNA_FINE;
  const q = opzioni.riquadro ?? riquadroDi(r);
  const k = opzioni.pxPerMm ?? 8;
  let corpo = '';
  for (const t of r.tratti) {
    const anello = contorno(t, penna);
    let d = '';
    anello.forEach((p, i) => {
      d += `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`;
    });
    corpo += `<path d="${d}Z" fill="#111214"/>`;
  }
  if (opzioni.grammatica) {
    for (const a of r.aperture) {
      const fx = a.pos.x + Math.cos(a.dir) * 1.6;
      const fy = a.pos.y + Math.sin(a.dir) * 1.6;
      corpo += `<line x1="${a.pos.x.toFixed(2)}" y1="${(-a.pos.y).toFixed(2)}" x2="${fx.toFixed(2)}" y2="${(-fy).toFixed(2)}" stroke="#D97706" stroke-width="0.25" opacity="${a.usate > 0 ? 0.9 : 0.45}"/>`;
      corpo += `<circle cx="${a.pos.x.toFixed(2)}" cy="${(-a.pos.y).toFixed(2)}" r="0.45" fill="${a.usate > 0 ? '#D97706' : '#fff'}" stroke="#D97706" stroke-width="0.18"/>`;
    }
    for (const g of r.giunti) {
      const lato = 0.7;
      corpo += `<rect x="${(g.pos.x - lato / 2).toFixed(2)}" y="${(-g.pos.y - lato / 2).toFixed(2)}" width="${lato}" height="${lato}" fill="${g.stacco ? '#fff' : '#DB2777'}" stroke="#DB2777" stroke-width="0.18" transform="rotate(45 ${g.pos.x.toFixed(2)} ${(-g.pos.y).toFixed(2)})"/>`;
    }
  }
  const vb = `${q.x.toFixed(2)} ${(-(q.y + q.altezza)).toFixed(2)} ${q.larghezza.toFixed(2)} ${q.altezza.toFixed(2)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(q.larghezza * k)}" height="${Math.round(q.altezza * k)}" viewBox="${vb}"><rect x="${q.x}" y="${-(q.y + q.altezza)}" width="${q.larghezza}" height="${q.altezza}" fill="${opzioni.sfondo ?? '#FFFFFF'}"/>${corpo}</svg>`;
}
