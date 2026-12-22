/**
 * La partitura: il segno letto come una fila di mosse.
 *
 * Ogni barra e' una mossa: larga quanto e' lunga la linea, alta quanto gira (in
 * su a sinistra, in giu' a destra). Con una corsia aperta, sotto la stessa fila
 * c'e' il grafico di quel valore lungo la linea. Qui si disegna e basta: i
 * numeri cambiano con le stesse funzioni che usa la mano sul disegno.
 */

import { ENVELOPE_CHANNEL_META, evaluateKnotGraph, resolveKnotContinuity, type EnvelopeKnot } from '../core/envelopes';
import type { Grafico } from '../core/grammatica';
import { casoVero, type Corsia, type Mossa } from './modello';

export interface CasellaMossa {
  m: Mossa;
  x0: number;
  x1: number;
}

export interface Pentagramma {
  caselle: CasellaMossa[];
  larghezza: number;
  altezza: number;
}

export const CORSIE: Array<{ id: Corsia; nome: string; min: number; max: number; base: number; unita: string }> = [
  { id: 'width', nome: 'spessore', ...lim('width'), unita: '×' },
  { id: 'piega', nome: 'dove gira', min: -2, max: 4, base: 1, unita: '×' },
  { id: 'pressure', nome: 'pressione', ...lim('pressure'), unita: '' },
  { id: 'tilt', nome: 'inclinazione', ...lim('tilt'), unita: '°' },
  { id: 'azimuth', nome: 'rotazione', ...lim('azimuth'), unita: '°' },
  { id: 'speed', nome: 'velocità', ...lim('speed'), unita: '×' },
  { id: 'wetness', nome: 'bagnato', ...lim('wetness'), unita: '' },
];

function lim(c: Exclude<Corsia, 'piega'>): { min: number; max: number; base: number } {
  const m = ENVELOPE_CHANNEL_META[c];
  return { min: c === 'width' ? 0.05 : m.min, max: c === 'width' ? 3 : m.max, base: m.defaultVal };
}

export const corsia = (c: Corsia) => CORSIE.find((q) => q.id === c) ?? CORSIE[0];

const FISSA = 34;

/** Dove sta ogni mossa nella fila. Quella scelta, se si lavora su un grafico, prende piu' posto. */
export function pentagramma(mosse: Mossa[], larghezza: number, altezza: number, scelta: string | null, grande: boolean): Pentagramma {
  const bordo = 14;
  const conLinea = (m: Mossa): boolean => m.tipo === 'curva' || m.tipo === 'occhiello';
  const fisse = mosse.filter((m) => !conLinea(m)).length * FISSA;
  const spazio = Math.max(60, larghezza - 2 * bordo - fisse);
  // La radice tiene leggibili le mosse corte accanto a quelle lunghe.
  const pesi = mosse.map((m) => (conLinea(m) ? Math.sqrt(m.l * m.volte) : 0));
  const attiva = mosse.findIndex((m) => m.id === scelta && conLinea(m));
  const somma = pesi.reduce((a, b) => a + b, 0) || 1;
  if (grande && attiva >= 0 && mosse.length > 1) {
    const altre = somma - pesi[attiva];
    pesi[attiva] = Math.max(pesi[attiva], altre * 1.6);
  }
  const tot = pesi.reduce((a, b) => a + b, 0) || 1;
  const k = Math.min(spazio / tot, grande ? 110 : 34);
  let x = bordo;
  const caselle = mosse.map((m, i) => {
    const w = conLinea(m) ? pesi[i] * k : FISSA;
    const c = { m, x0: x, x1: x + w };
    x += w;
    return c;
  });
  return { caselle, larghezza, altezza };
}

/** Quanti pixel vale un grado, in altezza. */
export const PX_PER_GRADO = (altezza: number): number => (altezza / 2 - 14) / 380;

const glifo = (m: Mossa, x: number, y: number): string => {
  const p = (d: string): string => `<path d="${d}" transform="translate(${x} ${y})" class="glifo"/>`;
  if (m.tipo === 'punto') return `<circle cx="${x}" cy="${y}" r="4" class="glifo-pieno"/>`;
  if (m.tipo === 'corona') return `<g transform="translate(${x} ${y})" class="glifo">${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cy="-8.500" rx="3.200" ry="5" transform="rotate(${a})"/>`).join('')}</g>`;
  if (m.tipo === 'baffi') return p('M-8 0L10-14M-8 0H12M-8 0L10 14');
  if (m.tipo === 'salto') return p('M-9 6l4-4M9-6l-4 4M-1 1l2-2');
  return p('M0-3c-5-10 5-10 0 0c10-5 10 5 0 0M0 3c5 10-5 10 0 0c-10 5-10-5 0 0');
};

export function disegnaCurve(p: Pentagramma, scelta: string | null, giunto: string | null, quanto: number): string {
  const m = p.altezza / 2;
  const g = PX_PER_GRADO(p.altezza);
  let s = `<line x1="0" x2="${p.larghezza}" y1="${m}" y2="${m}" class="zero"/>`;
  for (const c of p.caselle) {
    const su = c.m.id === scelta;
    const cx = (c.x0 + c.x1) / 2;
    if (c.m.tipo === 'curva' || c.m.tipo === 'occhiello') {
      const h = Math.max(-m + 10, Math.min(m - 10, c.m.g * g));
      const alto = Math.max(5, Math.abs(h));
      const y = h >= 0 ? m - alto : m;
      const parti = c.m.volte;
      for (let i = 0; i < parti; i++) {
        const w = (c.x1 - c.x0) / parti;
        s += `<rect x="${(c.x0 + i * w + 1).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2, w - 2).toFixed(1)}" height="${alto.toFixed(1)}" rx="3" class="barra${su ? ' scelta' : ''}"/>`;
      }
      // Di quanto puo' girare di piu' o di meno: lo stesso ± dell'area arancione sul disegno.
      const dg = casoVero(c.m, quanto).g * g;
      const fine = m - h;
      if (dg > 1) s += `<path d="M${cx - 5} ${(fine - dg).toFixed(1)}h10M${cx} ${(fine - dg).toFixed(1)}V${(fine + dg).toFixed(1)}M${cx - 5} ${(fine + dg).toFixed(1)}h10" class="baffo-varia"/>`;
      if (su) s += `<circle cx="${cx}" cy="${h >= 0 ? y : y + alto}" r="7" class="presa"/>`;
    } else {
      if (su) s += `<rect x="${c.x0 + 1}" y="${m - 22}" width="${c.x1 - c.x0 - 2}" height="44" rx="8" class="barra scelta fondo"/>`;
      s += `<g class="${su ? 'su' : ''}">${glifo(c.m, cx, m)}</g>`;
    }
    if (c.m.rami) s += `<path class="rametti" d="M${cx - 8} ${p.altezza - 6}l4-7M${cx} ${p.altezza - 6}v-8M${cx + 8} ${p.altezza - 6}l-4-7"/>`;
  }
  p.caselle.forEach((c, i) => {
    if (i === 0) return;
    const aperto = c.m.passaggio === 'stacco';
    s += `<circle cx="${c.x0}" cy="${m}" r="${c.m.id === giunto ? 7 : 5}" class="giunto${c.m.id === giunto ? ' scelto' : ''}${aperto ? ' aperto' : ''}"/>`;
  });
  return s;
}

/** La giunzione toccata, se c'e'. */
export function giuntoIn(p: Pentagramma, x: number, y: number): string | null {
  let meglio: string | null = null;
  let d = 13;
  p.caselle.forEach((c, i) => {
    const e = Math.hypot(c.x0 - x, p.altezza / 2 - y);
    if (i > 0 && e < d) {
      d = e;
      meglio = c.m.id;
    }
  });
  return meglio;
}

export const casellaIn = (p: Pentagramma, x: number): CasellaMossa | undefined => p.caselle.find((c) => x >= c.x0 && x <= c.x1) ?? (x > 0 ? p.caselle[p.caselle.length - 1] : p.caselle[0]);

// --- Il grafico di una corsia ------------------------------------------------------

const SU = 16;
export const yDi = (c: Corsia, v: number, altezza: number): number => {
  const l = corsia(c);
  return altezza - SU - ((v - l.min) / (l.max - l.min)) * (altezza - 2 * SU);
};
export const vDi = (c: Corsia, y: number, altezza: number): number => {
  const l = corsia(c);
  return Math.max(l.min, Math.min(l.max, l.min + ((altezza - SU - y) / (altezza - 2 * SU)) * (l.max - l.min)));
};

export const nodiDi = (c: Corsia, g: Grafico | undefined): Grafico => (g?.length ? g : [{ u: 0, v: corsia(c).base }, { u: 1, v: corsia(c).base }]);

/** Pendenza a un nodo, da una parte o dall'altra: quella scritta, o quella che esce dalla curva. */
export function pendenza(g: Grafico, i: number, dopo: boolean): number {
  const n = g[i];
  if (n.handleMode === 'manual' && n.slope !== undefined) return dopo ? (n.outSlope ?? n.slope) : n.slope;
  const e = 0.004;
  const u = n.u;
  const [a, b] = dopo ? [Math.min(1, u), Math.min(1, u + e)] : [Math.max(0, u - e), Math.max(0, u)];
  return b > a ? (evaluateKnotGraph(g, b - (dopo ? 0 : 1e-6), n.v) - evaluateKnotGraph(g, a, n.v)) / (b - a) : 0;
}

export const BRACCIO = 0.14;

export interface Maniglia {
  nodo: number;
  dopo: boolean;
  x: number;
  y: number;
}

export function maniglie(c: Corsia, g: Grafico, nodo: number | null, q: CasellaMossa, altezza: number): Maniglia[] {
  if (nodo === null || !g[nodo]) return [];
  const n = g[nodo];
  // Solo dove c'e' una pendenza da tirare: a scalino e in curvatura la decide la continuita'.
  const cont = resolveKnotContinuity(n);
  if (cont !== 'C1' && cont !== 'C0') return [];
  const w = q.x1 - q.x0;
  const fuori: Maniglia[] = [];
  for (const dopo of [false, true]) {
    const u = n.u + (dopo ? BRACCIO : -BRACCIO);
    if (u < -0.001 || u > 1.001) continue;
    const v = n.v + pendenza(g, nodo, dopo) * (dopo ? BRACCIO : -BRACCIO);
    fuori.push({ nodo, dopo, x: q.x0 + u * w, y: Math.max(4, Math.min(altezza - 4, yDi(c, v, altezza))) });
  }
  return fuori;
}

export function disegnaGrafici(p: Pentagramma, c: Corsia, scelta: string | null, nodo: number | null, giunto: string | null, grafico: (m: Mossa) => Grafico | undefined): string {
  const a = p.altezza;
  const base = yDi(c, corsia(c).base, a);
  let s = `<line x1="0" x2="${p.larghezza}" y1="${base}" y2="${base}" class="zero"/>`;
  for (const q of p.caselle) {
    if (q.m.tipo !== 'curva' && q.m.tipo !== 'occhiello') {
      s += `<g class="spento">${glifo(q.m, (q.x0 + q.x1) / 2, a / 2)}</g>`;
      continue;
    }
    const g = nodiDi(c, grafico(q.m));
    const su = q.m.id === scelta;
    const w = q.x1 - q.x0;
    let d = '';
    const passi = Math.max(12, Math.round(w / 3));
    for (let i = 0; i <= passi; i++) {
      const u = i / passi;
      d += `${i ? 'L' : 'M'}${(q.x0 + u * w).toFixed(1)} ${yDi(c, evaluateKnotGraph(g, u, corsia(c).base), a).toFixed(1)}`;
    }
    if (su) s += `<rect x="${q.x0}" y="2" width="${w}" height="${a - 4}" rx="6" class="campo"/>`;
    s += `<path d="${d}L${q.x1} ${base}L${q.x0} ${base}Z" class="area${su ? ' su' : ''}"/><path d="${d}" class="onda${su ? ' su' : ''}${grafico(q.m) ? '' : ' piatta'}"/>`;
    if (su) {
      for (const h of maniglie(c, g, nodo, q, a)) s += `<line x1="${q.x0 + g[h.nodo].u * w}" y1="${yDi(c, g[h.nodo].v, a)}" x2="${h.x}" y2="${h.y}" class="braccio"/><circle cx="${h.x}" cy="${h.y}" r="5" class="mano"/>`;
      g.forEach((n, i) => {
        s += segnoNodo(n, q.x0 + n.u * w, yDi(c, n.v, a), i === nodo);
      });
    }
  }
  if (c !== 'piega')
    p.caselle.forEach((q, i) => {
      if (i) s += `<circle cx="${q.x0}" cy="${a - 6}" r="${q.m.id === giunto ? 6 : 4}" class="giunto${q.m.id === giunto ? ' scelto' : ''}"/>`;
    });
  return s;
}

/** Ogni nodo mostra la sua continuita' con la forma: quadrato, rombo, pallino, pallino con anello. */
function segnoNodo(n: EnvelopeKnot, x: number, y: number, scelto: boolean): string {
  const k = resolveKnotContinuity(n);
  const cl = `class="nodo${scelto ? ' scelto' : ''}"`;
  if (k === 'step') return `<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" ${cl}/>`;
  if (k === 'C0') return `<path d="M${x} ${y - 7.5}L${x + 7.5} ${y}L${x} ${y + 7.5}L${x - 7.5} ${y}Z" ${cl}/>`;
  return `<circle cx="${x}" cy="${y}" r="6" ${cl}/>${k === 'C2' ? `<circle cx="${x}" cy="${y}" r="10" class="anello"/>` : ''}`;
}
