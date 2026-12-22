/** The Valore: one way to say how a number or a choice changes from copy to copy. */

import { compileKnotGraph, evaluateKnotGraph } from '../envelopes';
import { HASH_SEED_START, hashSeedContinue, mulberry32 } from '../prng';
import type { Grafico, Num, Ordine, Scelta } from './tipi';

export interface Contesto {
  seme: string;
  /** Path of the copy: its name on the sheet, and, unless `dadi` says otherwise, what keeps its random numbers stable and independent. */
  percorso: string;
  /**
   * Path the random numbers are drawn from, when it is not the path of the copy: a part that
   * draws "as its parent" (`Parte.tiriDelPadre`) has its own name on the sheet but not in the
   * dice, so separating a piece into an object of its own does not reshuffle it.
   */
  dadi?: string;
  ord: Ordine;
  /** Attempt of the "non si toccano" search: reshuffles the randomness of this branch. */
  tentativo: number;
}

/** The path the random numbers of a copy are drawn from. */
export function dadiDi(ctx: Contesto): string {
  return ctx.dadi ?? ctx.percorso;
}

let semeLetto: string | undefined;
let dadiLetti: string | undefined;
let finQui = HASH_SEED_START;

/**
 * A number between 0 and 1, always the same for the same seed, copy and
 * variable address: touching one variable never reshuffles the others.
 */
export function caso01(ctx: Contesto, indirizzo: string): number {
  // The seed is the hash of `seme|dadi|indirizzo|tentativo`. A copy throws many numbers one
  // after the other, and the first two (long) pieces are the same for all of them: their part
  // of the hash is kept from one throw to the next. The number thrown is the same.
  const dadi = dadiDi(ctx);
  if (ctx.seme !== semeLetto || dadi !== dadiLetti) {
    semeLetto = ctx.seme;
    dadiLetti = dadi;
    finQui = hashSeedContinue(HASH_SEED_START, `${ctx.seme}|${dadi}|`);
  }
  const rng = mulberry32(hashSeedContinue(hashSeedContinue(finQui, indirizzo), `|${ctx.tentativo}`) >>> 0);
  rng();
  return rng();
}

/** A graph made of straight spans through (t, v) pairs, sharp at every knot. */
export function grafico(punti: Array<[number, number]>): Grafico {
  return punti.map(([u, v]) => ({ u, v, continuity: 'C0', spanMode: 'linear' }));
}

/**
 * Sets the continuity of one knot of a graph so that it shows (CLAUDE.md rule 3).
 * A span drawn as a straight ramp wins over its knots: asking a knot to be smooth
 * (`C1`) or smooth in curvature (`C2`) would change nothing. So the two spans beside
 * the knot go from `linear` to `auto`; a span set to `step` or `smooth` by hand stays.
 */
export function continuitaAlNodo(g: Grafico, i: number, modo: NonNullable<Grafico[number]['continuity']>): Grafico {
  const curva = modo === 'C1' || modo === 'C2';
  return g.map((k, j) => {
    let nodo = k;
    if (j === i) nodo = { ...nodo, continuity: modo, handleMode: 'auto' };
    // The span after knot j is written on knot j: the spans beside knot i are those of i − 1 and of i.
    if (curva && (j === i || j === i - 1) && nodo.spanMode === 'linear') nodo = { ...nodo, spanMode: 'auto' };
    return nodo;
  });
}

/** Equal bands along the line or along the order: one value per band, read at its middle. */
export function fasce(v: number[]): Grafico {
  return grafico(v.map((y, i) => [(i + 0.5) / v.length, y]));
}

export function leggiGrafico(g: Grafico | undefined, t: number, partenza = 0): number {
  if (!g || g.length === 0) return partenza;
  if (g.length === 1) return g[0].v;
  return evaluateKnotGraph(g, Math.max(0, Math.min(1, t)), partenza);
}

/** `leggiGrafico` for a graph that is read at every point of a line: prepared once, same numbers. */
export function lettoreDiGrafico(g: Grafico | undefined, partenza = 0): (t: number) => number {
  if (!g || g.length === 0) return () => partenza;
  if (g.length === 1) return () => g[0].v;
  const leggi = compileKnotGraph(g, partenza);
  return (t) => leggi(Math.max(0, Math.min(1, t)));
}

/** Where a copy sits between the first (0) and the last (1) of its repetition. */
export function tDi(ord: Ordine, anello = false): number {
  if (ord.n <= 1) return 0;
  return anello ? ord.k / ord.n : ord.k / (ord.n - 1);
}

/** Computes a numeric Valore for this copy. */
export function val(v: Num | undefined, ctx: Contesto, indirizzo: string, partenza = 0): number {
  if (v === undefined || v === null) return partenza;
  if (typeof v === 'number') return v;
  let base = partenza;
  if (v.fisso !== undefined) base = v.fisso;
  else if (v.turno && v.turno.length > 0) base = v.turno[ctx.ord.k % v.turno.length];
  else if (v.ordine) base = leggiGrafico(v.ordine, tDi(ctx.ord, v.anello ?? false), partenza);
  else if (v.passi) {
    base = v.passi.da + v.passi.passo * ctx.ord.k;
    if (v.passi.min !== undefined) base = Math.max(v.passi.min, base);
    if (v.passi.max !== undefined) base = Math.min(v.passi.max, base);
  }
  if (v.caso) {
    // Bias: the exponent pushes the randomness down (−1) or up (+1).
    const esponente = Math.pow(2, -2 * (v.tendenza ?? 0));
    const w = Math.pow(caso01(ctx, indirizzo), esponente);
    base += v.caso * (2 * w - 1);
  }
  return v.intero ? Math.round(base) : base;
}

function eValoreDiScelta<T>(
  s: Scelta<T>,
): s is { turno: T[] } | { caso: Array<[T, number]> } | { ordine: Array<[number, T]> } {
  return typeof s === 'object' && s !== null && !Array.isArray(s) && ('turno' in s || 'caso' in s || 'ordine' in s);
}

/** Computes a choice Valore for this copy. */
export function scegli<T>(s: Scelta<T> | undefined, ctx: Contesto, indirizzo: string, partenza: T): T {
  if (s === undefined) return partenza;
  if (!eValoreDiScelta(s)) return s as T;
  if ('turno' in s) return s.turno.length ? s.turno[ctx.ord.k % s.turno.length] : partenza;
  if ('ordine' in s) {
    const t = tDi(ctx.ord, false);
    for (const [fino, v] of s.ordine) if (t <= fino) return v;
    return s.ordine.length ? s.ordine[s.ordine.length - 1][1] : partenza;
  }
  const totale = s.caso.reduce((somma, [, peso]) => somma + Math.max(0, peso), 0);
  if (totale <= 0) return partenza;
  let r = caso01(ctx, indirizzo) * totale;
  for (const [v, peso] of s.caso) {
    r -= Math.max(0, peso);
    if (r <= 0) return v;
  }
  return s.caso[s.caso.length - 1][0];
}

/** The weights of a random choice as percentages, the way the page shows them. */
export function pesiInPercento<T>(s: Scelta<T>): Array<[T, number]> | null {
  if (!eValoreDiScelta(s) || !('caso' in s)) return null;
  const totale = s.caso.reduce((somma, [, peso]) => somma + Math.max(0, peso), 0);
  return s.caso.map(([v, peso]) => [v, totale > 0 ? (100 * Math.max(0, peso)) / totale : 0]);
}
