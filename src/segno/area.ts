/**
 * Come varia, disegnato: l'area in cui puo' cadere ogni punto.
 *
 * L'idea e' di Gio: "un cerchio intorno ad ogni punto per dire a questo punto si
 * puo' spostare in quest'area", e i ventagli "questo e' l'angolo in cui varia".
 * Qui l'area ha la forma vera, non un cerchio per forza: nasce da quanto la linea
 * puo' essere lunga e da quanto puo' girare. Tirarla scrive i ± della mossa,
 * gli stessi numeri del pannello.
 */

import type { Punto } from '../core/grammatica';
import type { Posa } from './arco';
import type { SegnoCalcolato } from './calcolo';
import { casoVero, type CasoDellaMossa, type Mossa } from './modello';
import { X, Y, inMm, type Vista } from './vista';

const RAD = Math.PI / 180;

/** Una maniglia della variazione, in pixel. */
export interface Presa {
  cosa: 'l' | 'g' | 'k' | 'a';
  x: number;
  y: number;
  /** Verso in cui si tira. */
  dir: number;
  /** Il numero nuovo, col dito in un punto. */
  leggi: (p: Punto) => number;
}

export interface Area {
  mossa: Mossa;
  /** Contorni da riempire, mm. */
  forme: Punto[][];
  /** Il punto di cui parla l'area, mm. */
  centro: Punto;
  /** L'ha decisa Gio per questa mossa, o viene da "quanto varia" dell'oggetto. */
  mia: boolean;
  prese: (v: Vista) => Presa[];
}

/** La stessa linea piu' lunga o piu' corta e girata di piu' o di meno: dove arriva il suo punto. */
function arrivo(punti: Punto[], da: Posa, g: number, fino: number): (k: number, g2: number) => Punto {
  const passi: Array<{ s: number; a: number }> = [];
  const salto = Math.max(1, Math.floor(fino / 48));
  let giro = 0;
  let prima = da.dir;
  for (let i = 0; i < fino; i += salto) {
    const [a, b] = [punti[i], punti[Math.min(fino, i + salto)]];
    const h = Math.atan2(b.y - a.y, b.x - a.x);
    giro += Math.atan2(Math.sin(h - prima), Math.cos(h - prima));
    prima = h;
    passi.push({ s: Math.hypot(b.x - a.x, b.y - a.y), a: giro });
  }
  const n = passi.length;
  return (k, g2) => {
    let { x, y } = da;
    passi.forEach((q, i) => {
      // Una linea dritta non dice dove girerebbe: gira uguale dappertutto.
      const a = da.dir + (Math.abs(g) > 1 ? (q.a * g2) / g : g2 * RAD * ((i + 0.5) / n));
      x += q.s * k * Math.cos(a);
      y += q.s * k * Math.sin(a);
    });
    return { x, y };
  };
}

/** Le maniglie stanno un po' fuori dall'area, cosi' si prendono anche quando non varia niente. */
const FUORI = 26;

export function area(s: SegnoCalcolato, m: Mossa, quanto: number, conAttacco: boolean): Area | null {
  const capi = s.capi.get(m.id);
  if (!capi) return null;
  const c = casoVero(m, quanto);
  const da = capi.inizio;
  const forme: Punto[][] = [];
  let centro: Punto = capi.fine;
  let mia = m.caso.l !== null || m.caso.g !== null || m.caso.k !== null;
  const prese: Array<(v: Vista) => Presa> = [];
  const suoi = s.tratti.filter((t) => t.mossa === m.id && (m.tipo === 'corona' || !t.ramo));

  if ((m.tipo === 'curva' || m.tipo === 'occhiello') && m.volte === 1 && suoi[0]) {
    const p = suoi[0].punti;
    let fino = p.length - 1;
    // Un occhiello torna quasi da dove e' partito: parla il suo punto piu' lontano.
    if (m.tipo === 'occhiello') p.forEach((q, i) => (Math.hypot(q.x - da.x, q.y - da.y) > Math.hypot(p[fino].x - da.x, p[fino].y - da.y) ? (fino = i) : 0));
    const E = arrivo(p, da, m.g, fino);
    centro = E(1, m.g);
    const kl = c.l / Math.max(0.1, m.l);
    const N = 10;
    if (c.l > 0 || c.g > 0) {
      const lato = (fn: (t: number) => Punto): Punto[] => Array.from({ length: N }, (_, i) => fn(i / N));
      forme.push([
        ...lato((t) => E(1 - kl + 2 * kl * t, m.g - c.g)),
        ...lato((t) => E(1 + kl, m.g - c.g + 2 * c.g * t)),
        ...lato((t) => E(1 + kl - 2 * kl * t, m.g + c.g)),
        ...lato((t) => E(1 - kl, m.g + c.g - 2 * c.g * t)),
      ]);
    }
    const verso = (a: Punto, b: Punto): number => Math.atan2(b.y - a.y, b.x - a.x);
    const lungo = verso(da, centro);
    const e = 4;
    const [piu, meno] = [E(1, m.g + e), E(1, m.g - e)];
    const lati = verso(meno, piu);
    /** Quanto si sposta il punto per ogni grado e per ogni mm. */
    const mmPerGrado = Math.hypot(piu.x - meno.x, piu.y - meno.y) / (2 * e);
    const mmPerMm = Math.hypot(centro.x - da.x, centro.y - da.y) / Math.max(0.1, m.l);
    const tira = (cosa: 'l' | 'g', dir: number, valore: number, perUno: number, max: number) => (v: Vista): Presa => {
      const d = valore * perUno * v.k + FUORI;
      const [cx, cy] = [X(v, centro.x), Y(v, centro.y)];
      return { cosa, dir, x: cx + Math.cos(dir) * d, y: cy - Math.sin(dir) * d, leggi: (q) => Math.min(max, Math.max(0, ((q.x - cx) * Math.cos(dir) - (q.y - cy) * Math.sin(dir) - FUORI) / Math.max(1e-3, perUno * v.k))) };
    };
    if (mmPerMm > 0.05) prese.push(tira('l', lungo, c.l, mmPerMm, m.l * 0.95));
    if (mmPerGrado > 0.005) prese.push(tira('g', lati, c.g, mmPerGrado, 180));
  } else if (m.tipo !== 'salto' && m.tipo !== 'curva' && m.tipo !== 'occhiello' && suoi.length) {
    // Un oggetto intero varia di grandezza: fra il cerchio piccolo e quello grande.
    let r = 1;
    centro = m.tipo === 'corona' ? capi.inizio : { x: 0, y: 0 };
    if (m.tipo !== 'corona') {
      const [xs, ys] = [suoi.flatMap((t) => t.punti.map((q) => q.x)), suoi.flatMap((t) => t.punti.map((q) => q.y))];
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      centro = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    }
    for (const t of suoi) for (const q of t.punti) r = Math.max(r, Math.hypot(q.x - centro.x, q.y - centro.y));
    const k = c.k / Math.max(0.05, m.grandezza);
    const cerchio = (f: number): Punto[] => Array.from({ length: 40 }, (_, i) => ({ x: da.x + (centro.x - da.x + r * Math.cos((i / 20) * Math.PI)) * f, y: da.y + (centro.y - da.y + r * Math.sin((i / 20) * Math.PI)) * f }));
    if (c.k > 0) forme.push(cerchio(1 + k), cerchio(Math.max(0, 1 - k)).reverse());
    const dir = 0.62;
    prese.push((v) => {
      const via = { x: centro.x - da.x + r * Math.cos(dir), y: centro.y - da.y + r * Math.sin(dir) };
      const L = Math.hypot(via.x, via.y);
      const [ux, uy] = [via.x / L, via.y / L];
      const d = L * (1 + k) + FUORI / v.k;
      return { cosa: 'k', dir: Math.atan2(uy, ux), x: X(v, da.x + ux * d), y: Y(v, da.y + uy * d), leggi: (q) => {
        const z = inMm(v, q.x, q.y);
        return Math.min(3, Math.max(0, (((z.x - da.x) * ux + (z.y - da.y) * uy - FUORI / v.k) / L - 1) * m.grandezza));
      } };
    });
  }

  if (conAttacco && m.sede === 'regola') {
    mia = mia || m.caso.a !== null;
    prese.push((v) => {
      const [cx, cy] = [X(v, da.x), Y(v, da.y)];
      const dir = da.dir + (c.a + 28) * RAD;
      return { cosa: 'a', dir: dir + Math.PI / 2, x: cx + Math.cos(dir) * RAGGIO, y: cy - Math.sin(dir) * RAGGIO, leggi: (q) => {
        const a = Math.atan2(cy - q.y, q.x - cx) - da.dir;
        return Math.max(0, Math.min(180, Math.atan2(Math.sin(a), Math.cos(a)) / RAD - 28));
      } };
    });
  }
  return { mossa: m, forme, centro, mia, prese: (v) => prese.map((f) => f(v)) };
}

/** Raggio in pixel del ventaglio disegnato sugli attacchi. */
export const RAGGIO = 58;
export const casoDa = (cosa: Presa['cosa'], n: number): Partial<CasoDellaMossa> => ({ [cosa]: n });
