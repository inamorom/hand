/** Il Valore: un solo modo di dire come cambia un numero o una scelta. */

import { hashSeed, mulberry32 } from '../../core';
import type { Grafico, Num, Scelta } from './tipi';

/** Dove si trova la cosa dentro la ripetizione più vicina che la crea. */
export interface Posizione {
  k: number;
  n: number;
}

export interface Contesto {
  seme: string;
  /** Percorso della copia: rende i numeri a caso stabili e indipendenti. */
  percorso: string;
  pos: Posizione;
  /** Tentativo della ricerca "non si toccano": rimescola il caso di questo ramo. */
  tentativo: number;
}

/** Un numero tra 0 e 1, sempre lo stesso per lo stesso seme, percorso e indirizzo. */
export function caso01(ctx: Contesto, indirizzo: string): number {
  const chiave = `${ctx.seme}|${ctx.percorso}|${indirizzo}|${ctx.tentativo}`;
  const rng = mulberry32(hashSeed(chiave));
  rng();
  return rng();
}

export function leggiGrafico(g: Grafico, t: number): number {
  if (g.length === 0) return 0;
  if (t <= g[0][0]) return g[0][1];
  for (let i = 1; i < g.length; i++) {
    if (t <= g[i][0]) {
      const [t0, v0] = g[i - 1];
      const [t1, v1] = g[i];
      const f = (t - t0) / Math.max(1e-9, t1 - t0);
      return v0 + (v1 - v0) * f;
    }
  }
  return g[g.length - 1][1];
}

function tDi(pos: Posizione, anello: boolean): number {
  if (pos.n <= 1) return 0;
  return anello ? pos.k / pos.n : pos.k / (pos.n - 1);
}

/** Calcola un Valore numerico per questa copia. */
export function val(v: Num | undefined, ctx: Contesto, indirizzo: string, partenza = 0): number {
  if (v === undefined) return partenza;
  if (typeof v === 'number') return v;
  let base = partenza;
  if (v.fisso !== undefined) base = v.fisso;
  else if (v.turno && v.turno.length > 0) base = v.turno[ctx.pos.k % v.turno.length];
  else if (v.posizione) base = leggiGrafico(v.posizione, tDi(ctx.pos, v.anello ?? false));
  if (v.caso) {
    // Tendenza: l'esponente sposta il caso verso il basso (−1) o verso l'alto (+1).
    const esponente = Math.pow(2, -2 * (v.tendenza ?? 0));
    const w = Math.pow(caso01(ctx, indirizzo), esponente);
    base += v.caso * (2 * w - 1);
  }
  return v.intero ? Math.round(base) : base;
}

function eValoreDiScelta<T>(s: Scelta<T>): s is { turno: T[] } | { caso: Array<[T, number]> } | { posizione: Array<[number, T]> } {
  return typeof s === 'object' && s !== null && ('turno' in s || 'caso' in s || 'posizione' in s);
}

/** Calcola un Valore di scelta per questa copia. */
export function scegli<T>(s: Scelta<T> | undefined, ctx: Contesto, indirizzo: string, partenza: T): T {
  if (s === undefined) return partenza;
  if (!eValoreDiScelta(s)) return s as T;
  if ('turno' in s) return s.turno.length ? s.turno[ctx.pos.k % s.turno.length] : partenza;
  if ('posizione' in s) {
    const t = tDi(ctx.pos, false);
    for (const [fino, v] of s.posizione) if (t <= fino) return v;
    return s.posizione.length ? s.posizione[s.posizione.length - 1][1] : partenza;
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
