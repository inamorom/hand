/** Conti sugli archi: una linea che gira sempre uguale si calcola senza passare dal motore. */

import type { Punto } from '../core/grammatica';

const RAD = Math.PI / 180;

export interface Posa {
  x: number;
  y: number;
  /** Radianti. */
  dir: number;
}

/** Dove arriva un arco lungo `l` che gira di `g` gradi, partendo da una posa. */
export function arco(da: Posa, l: number, g: number, u = 1): Posa {
  const a = g * RAD * u;
  const s = l * u;
  // Corda di un arco: s · sin(a/2)/(a/2), a meta' del giro.
  const corda = Math.abs(a) < 1e-6 ? s : (s * Math.sin(a / 2)) / (a / 2);
  return { x: da.x + corda * Math.cos(da.dir + a / 2), y: da.y + corda * Math.sin(da.dir + a / 2), dir: da.dir + a };
}

export const versoTra = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** L'arco che da questa posa arriva giusto in un punto: la fine della linea sta sotto il dito. */
export function arcoVerso(da: Posa, p: Punto, gPrima = 0): { l: number; g: number } {
  const c = Math.hypot(p.x - da.x, p.y - da.y);
  let a = versoTra(Math.atan2(p.y - da.y, p.x - da.x) - da.dir);
  // Dietro la partenza il giro giusto e' ambiguo: si tiene il verso che aveva.
  if (Math.abs(a) > 2.6 && Math.sign(a) !== Math.sign(gPrima) && gPrima !== 0) a = Math.sign(gPrima) * 2.6;
  a = Math.max(-2.7, Math.min(2.7, a));
  return { l: Math.abs(a) < 1e-4 ? c : (c * a) / Math.sin(a), g: (2 * a) / RAD };
}

/** Un pezzo di catena: una curva che si puo' piegare, oppure uno spostamento rigido. */
export type Anello =
  | { morbida: true; l: number; g: number; prima: number }
  /** Da un capo all'altro, misurato nella direzione di partenza. */
  | { morbida: false; dx: number; dy: number; giro: number };

export function percorri(da: Posa, catena: Anello[]): Posa {
  let p = da;
  for (const a of catena) {
    if (a.morbida) p = arco({ ...p, dir: p.dir + a.prima }, a.l, a.g);
    else {
      const c = Math.cos(p.dir);
      const s = Math.sin(p.dir);
      p = { x: p.x + a.dx * c - a.dy * s, y: p.y + a.dx * s + a.dy * c, dir: p.dir + a.giro };
    }
  }
  return p;
}

/**
 * Porta la fine della catena in un punto senza girare quello che c'e' dopo:
 * cambiano la lunghezza della prima e dell'ultima curva morbida e come si
 * dividono il giro (la somma resta). Con una curva sola bisogna passarla gia'
 * divisa in due. Tre numeri per due condizioni: si prende lo spostamento piu' piccolo.
 */
export function piegaVerso(da: Posa, catena: Anello[], meta: Punto, minimo = 3): { catena: Anello[]; resta: number } {
  const morbide = catena.map((a, i) => (a.morbida ? i : -1)).filter((i) => i >= 0);
  if (morbide.length < 2) return { catena, resta: Math.hypot(percorri(da, catena).x - meta.x, percorri(da, catena).y - meta.y) };
  const i0 = morbide[0];
  const i1 = morbide[morbide.length - 1];
  const A = catena[i0] as Extract<Anello, { morbida: true }>;
  const B = catena[i1] as Extract<Anello, { morbida: true }>;
  const somma = A.g + B.g;
  const pesi = [1, 1, 2.2];
  const metti = (v: number[]): Anello[] => catena.map((a, i) => (i === i0 ? { ...A, l: v[0], g: v[2] } : i === i1 ? { ...B, l: v[1], g: somma - v[2] } : a));
  const dove = (v: number[]): Posa => percorri(da, metti(v));
  let v = [A.l, B.l, A.g];
  let resta = Infinity;
  let meglio = v;
  for (let giro = 0; giro < 30; giro++) {
    const f = dove(v);
    const ex = meta.x - f.x;
    const ey = meta.y - f.y;
    const e = Math.hypot(ex, ey);
    if (e < resta) {
      resta = e;
      meglio = v;
    }
    if (e < 0.02) break;
    const J = [0, 1, 2].map((k) => {
      const w = [...v];
      w[k] += 0.5;
      const q = dove(w);
      return [((q.x - f.x) / 0.5) * pesi[k], ((q.y - f.y) / 0.5) * pesi[k]];
    });
    let a = 1e-3;
    let b = 0;
    let d = 1e-3;
    for (const [jx, jy] of J) {
      a += jx * jx;
      b += jx * jy;
      d += jy * jy;
    }
    const D = a * d - b * b;
    const U = (d * ex - b * ey) / D;
    const V = (a * ey - b * ex) / D;
    v = v.map((x, k) => x + Math.max(-20, Math.min(20, (J[k][0] * U + J[k][1] * V) * pesi[k])));
    v[0] = Math.max(minimo, v[0]);
    v[1] = Math.max(minimo, v[1]);
    v[2] = Math.max(-300, Math.min(300, v[2]));
  }
  return { catena: metti(meglio), resta };
}
