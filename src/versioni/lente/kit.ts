/**
 * Attrezzi comuni della Lente: elementi SVG in coordinate di schermo, simboli
 * della continuità (gli stessi della scheda), colori delle cinque cose.
 */

import type { KnotContinuity, SpanInterpMode } from '../../core';
import type { grammatica as G } from '../../core';
import { s } from '../../prove/kit';

export { h, s, bottone, num } from '../../prove/kit';

export const COLORE = {
  linea: '#111214',
  gruppo: '#0e8f83',
  giunto: '#d6336c',
  regola: '#e8590c',
  oggetto: '#3b5bdb',
  luce: '#ffc61a',
  guida: '#9aa3b2',
  rosso: '#d92d20',
};

/** Continuità di un nodo di un grafico: ■ a gradino, ◆ spigolo, ● liscio, ◎ liscio in curvatura. */
export const NODO: Array<{ v: KnotContinuity; segno: string; nome: string }> = [
  { v: 'step', segno: '■', nome: 'a gradino' },
  { v: 'C0', segno: '◆', nome: 'a spigolo' },
  { v: 'C1', segno: '●', nome: 'liscio' },
  { v: 'C2', segno: '◎', nome: 'liscio in curvatura' },
];
/** Andamento di un tratto di grafico tra due nodi. */
export const TRATTO: Array<{ v: SpanInterpMode; segno: string; nome: string }> = [
  { v: 'auto', segno: '∼', nome: 'automatico' },
  { v: 'linear', segno: '╱', nome: 'dritto' },
  { v: 'smooth', segno: '∿', nome: 'morbido' },
  { v: 'step', segno: '⌐', nome: 'a gradino' },
];
/** Continuità della forma a un giunto. */
export const GIUNTO: Array<{ v: G.Continuita; segno: string; nome: string }> = [
  { v: 'spigolo', segno: '◆', nome: 'spigolo' },
  { v: 'liscio', segno: '●', nome: 'liscio' },
  { v: 'liscio-pari-velocita', segno: '◉', nome: 'liscio a pari velocità' },
  { v: 'liscio-in-curvatura', segno: '◎', nome: 'liscio in curvatura' },
];
/** Continuità a un punto di forma. */
export const PUNTO: Array<{ v: G.ContinuitaPunto; segno: string; nome: string }> = [
  { v: 'spigolo', segno: '◆', nome: 'spigolo' },
  { v: 'liscio', segno: '●', nome: 'liscio' },
  { v: 'liscio-in-curvatura', segno: '◎', nome: 'liscio in curvatura' },
];

export function dopo<T extends { v: unknown }>(lista: T[], ora: unknown): T {
  const i = lista.findIndex((x) => x.v === ora);
  return lista[(i + 1) % lista.length];
}

export type Pt = { x: number; y: number };

export const dPoli = (p: Pt[], chiudi = false): string =>
  p.length === 0 ? '' : p.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('') + (chiudi ? 'Z' : '');

export function testo(x: number, y: number, t: string, classe: string, attrs: Record<string, string | number> = {}): SVGTextElement {
  return s('text', { x, y, class: classe, ...attrs }, t);
}

export function titolo(el: SVGElement, t: string): SVGElement {
  el.append(s('title', {}, t));
  return el;
}

/** Un rettangolo occupato da un'etichetta, per non sovrapporne due. */
export interface Rett {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const siToccano = (a: Rett, b: Rett) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Larghezza stimata di un testo a 12–13 px. */
export const largTesto = (t: string, px = 12.5) => t.length * px * 0.56 + 10;
