/**
 * Dal segno ai tratti: tutto passa da `valuta`, il motore unico della
 * grammatica. Qui si decide solo che cosa chiedergli per un oggetto solo; la tela
 * con tante copie sta in `tela.ts`.
 */

import { valuta, type Libreria, type Oggetto, type Tratto } from '../core/grammatica';
import type { PenStrategyId, Stroke } from '../core/types';
import { versoTra, type Posa } from './arco';
import { mosse, numero, type Mossa } from './modello';

const RAD = Math.PI / 180;

export interface TrattoDelSegno extends Tratto {
  /** Id della mossa che l'ha disegnato. */
  mossa: string;
  /** Cresciuto lungo un'altra mossa (un ramo). */
  ramo: boolean;
  /** Il numero del punto da cui cresce, da 1: resta lo stesso anche se altri punti sono vuoti. */
  punto?: number;
}

export interface SegnoCalcolato {
  mosse: Mossa[];
  tratti: TrattoDelSegno[];
  strokes: Stroke[];
  /** Da che posa parte ogni mossa e dove finisce (dove si attacca la prossima). */
  capi: Map<string, { inizio: Posa; fine: Posa }>;
  problemi: string[];
}

/** `…/m3.0.0/…` → `m3`; `…/stelo/…` → `stelo`. */
export function chiE(percorso: string, dopo: string): { mossa: string; ramo: boolean } {
  const resto = percorso.slice(dopo.length).split('/')[0];
  const nudo = resto.replace(/\.\d+\.\d+$/, '');
  return nudo.endsWith(' rami') ? { mossa: nudo.slice(0, -5), ramo: true } : { mossa: nudo, ramo: false };
}

/** Direzione del segno sul tavolo: 90° = verso l'alto. */
export const IN_SU = 90;

export function calcolaSegno(lib: Libreria, segno: Oggetto, penna?: PenStrategyId, seme = 'segno'): SegnoCalcolato {
  const elenco = mosse(lib, segno);
  const tavolo: Oggetto = { tipo: 'oggetto', nome: 'Tavolo', parti: [{ id: 'segno', oggetto: '§segno', angolo: IN_SU }], regole: [] };
  const r = valuta({ ...lib, '§segno': segno, '§tavolo': tavolo }, '§tavolo', { seme, penna });
  const prefisso = '§tavolo/segno/';
  const punti = new Map(r.giunti.filter((g) => g.padre === '§tavolo/segno' && g.regola.endsWith(' rami')).map((g) => [g.percorso, g.apertura]));
  const puntoDi = (percorso: string): number | undefined => punti.get(percorso.split('/').slice(0, 3).join('/'));
  const tratti = r.tratti.map((t) => ({ ...t, ...chiE(t.percorso, prefisso), punto: puntoDi(t.percorso) })).filter((t) => !t.costruzione);
  const capi: SegnoCalcolato['capi'] = new Map();
  const parte = r.tratti.find((t) => t.percorso.startsWith(prefisso));
  let ultima: Posa = { x: parte?.punti[0]?.x ?? 0, y: parte?.punti[0]?.y ?? 0, dir: IN_SU * RAD + numero(segno.parti[0]?.angolo) * RAD };
  for (const m of elenco) {
    // I giunti della catena dicono da dove parte la mossa (dopo lo stacco); con piu' volte conta la prima.
    const g = r.giunti.find((q) => q.padre === '§tavolo/segno' && q.regola === m.id);
    const inizio: Posa = g ? { x: g.pos.x + Math.cos(g.dir) * g.distanza, y: g.pos.y + Math.sin(g.dir) * g.distanza, dir: g.dir } : ultima;
    const fini = r.aperture.filter((a) => a.etichetta === 'fine' && chiE(a.percorso, prefisso).mossa === m.id && !chiE(a.percorso, prefisso).ramo);
    const f = fini[fini.length - 1];
    ultima = f ? { x: f.pos.x, y: f.pos.y, dir: f.dir } : inizio;
    capi.set(m.id, { inizio, fine: ultima });
  }
  return { mosse: elenco, tratti, strokes: r.strokes, capi, problemi: r.problemi.map((p) => p.testo) };
}

export { numero, versoTra };
