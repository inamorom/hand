/**
 * Le maniglie sul segno scrivono un valore DOVE QUEL VALORE È SCRITTO.
 *
 * Il motore dice, per ogni variabile di ogni copia, da dove viene il suo valore
 * (`ValoreSpiegato.da`): la linea stessa, il ritocco di una regola, il ritocco
 * di una sola apertura… Trascinare una maniglia cambia proprio quel posto, così
 * il disegno si muove davvero (il valore più vicino alla copia vince) e la
 * scheda mostra lo stesso numero.
 */

import { grammatica as G } from '../../core';
import { leggiIn, mettiIn, tutteLeRighe, type Via } from '../../prove/modello';

export interface Scrittura {
  lib: G.Libreria;
  /** In parole: dove è stato scritto. */
  dove: string;
}

function idPerNome(lib: G.Libreria, tipo: string, nome: string): string | undefined {
  return Object.keys(lib).find((k) => lib[k].nome === nome && (tipo === 'Linea') === (lib[k].tipo === 'linea'));
}

/** Sposta un Valore di `delta` mantenendo il suo modo (fisso, a turno, a passi, per ordine) e il suo "± a caso". */
export function sposta(v: unknown, delta: number, ora: number): unknown {
  if (v === undefined || v === null) return tondo(ora + delta);
  if (typeof v === 'number') return tondo(v + delta);
  if (typeof v !== 'object') return v;
  const o = { ...(v as G.ValoreNum) };
  if (o.fisso !== undefined) o.fisso = tondo(o.fisso + delta);
  else if (o.turno) o.turno = o.turno.map((x) => tondo(x + delta));
  else if (o.passi) o.passi = { ...o.passi, da: tondo(o.passi.da + delta) };
  else if (o.ordine) o.ordine = o.ordine.map((k) => ({ ...k, v: tondo(k.v + delta) }));
  else o.fisso = tondo(ora + delta);
  return o;
}

const tondo = (n: number) => Math.round(n * 1000) / 1000;

interface Posto {
  id: string;
  via?: Via;
  /** Quando non c'è una via: la riga della scheda con questo indirizzo. */
  indirizzo?: string;
  dove: string;
}

/** Dove sta scritto il valore che la copia `percorso` usa per `indirizzo`. */
export function postoDi(lib: G.Libreria, ris: G.Risultato, percorso: string, indirizzo: string): Posto | null {
  const v = ris.valori.find((x) => x.percorso === percorso && x.indirizzo === indirizzo);
  const copia = ris.copie.find((c) => c.percorso === percorso);
  const giunto = /^giunto\/(.+)$/.exec(indirizzo);
  if (!v || v.da === 'partenza') {
    if (giunto) {
      const g = ris.giunti.find((x) => x.percorso === percorso);
      const o = g ? idPerNome(lib, 'Oggetto', g.oggetto) : undefined;
      const def = o ? lib[o] : undefined;
      if (!g || !o || def?.tipo !== 'oggetto') return null;
      const ri = def.regole.findIndex((r) => r.nome === g.regola);
      if (ri < 0) return null;
      return { id: o, via: ['regole', ri, 'come', giunto[1]], dove: `regola «${g.regola}» di «${def.nome}»` };
    }
    if (!copia) return null;
    return { id: copia.id, indirizzo, dove: `${lib[copia.id]?.tipo === 'linea' ? 'linea' : 'oggetto'} «${lib[copia.id]?.nome ?? copia.id}»` };
  }
  const m = /^(Linea|Oggetto) «([^»]+)»(?:, (regola|aperture|parte) «([^»]+)»)?(?:, apertura (\d+))?(?: → (.+))?$/.exec(v.da);
  if (!m) return null;
  const id = idPerNome(lib, m[1], m[2]);
  if (!id) return null;
  const def = lib[id];
  const [, , nome, sotto, chi, apertura, freccia] = m;
  if (freccia) {
    if (sotto === 'regola' && def.tipo === 'oggetto') {
      const ri = def.regole.findIndex((r) => r.nome === chi);
      if (ri < 0) return null;
      if (apertura) return { id, via: ['regole', ri, 'singoli', Number(apertura), freccia], dove: `regola «${chi}» di «${nome}», solo l'apertura ${apertura}` };
      return { id, via: ['regole', ri, 'ritocchi', freccia], dove: `regola «${chi}» di «${nome}»` };
    }
    if (sotto === 'parte' && def.tipo === 'oggetto') {
      const pi = def.parti.findIndex((p) => p.id === chi);
      if (pi < 0) return null;
      return { id, via: ['parti', pi, 'ritocchi', freccia], dove: `parte «${chi}» di «${nome}»` };
    }
    return { id, indirizzo: freccia, dove: `«${nome}»` };
  }
  if (sotto === 'regola' && giunto && def.tipo === 'oggetto') {
    const ri = def.regole.findIndex((r) => r.nome === chi);
    if (ri < 0) return null;
    return { id, via: ['regole', ri, 'come', giunto[1]], dove: `regola «${chi}» di «${nome}»` };
  }
  if (sotto === 'aperture' && giunto && def.tipo === 'linea') {
    if (chi === 'inizio' || chi === 'fine') return { id, via: [chi, 'giunto', giunto[1]], dove: `aperture «${chi}» di «${nome}»` };
    const gi = (def.aperture ?? []).findIndex((g) => g.etichetta === chi);
    if (gi < 0) return null;
    return { id, via: ['aperture', gi, 'giunto', giunto[1]], dove: `aperture «${chi}» di «${nome}»` };
  }
  return { id, indirizzo, dove: `${def.tipo === 'linea' ? 'linea' : 'oggetto'} «${nome}»` };
}

function leggiPosto(lib: G.Libreria, p: Posto): unknown {
  if (p.via) return leggiIn(lib[p.id], p.via);
  return tutteLeRighe(lib, p.id).find((r) => r.indirizzo === p.indirizzo)?.leggi(lib);
}

function scriviPosto(lib: G.Libreria, p: Posto, val: unknown): G.Libreria | null {
  if (p.via) return { ...lib, [p.id]: mettiIn(lib[p.id], p.via, val) };
  const r = tutteLeRighe(lib, p.id).find((x) => x.indirizzo === p.indirizzo);
  return r ? r.scrivi(lib, val) : null;
}

/** Il valore che la copia usa adesso. */
export function valoreSullaCopia(ris: G.Risultato, percorso: string, indirizzo: string): G.ValoreSpiegato['valore'] | undefined {
  return ris.valori.find((x) => x.percorso === percorso && x.indirizzo === indirizzo)?.valore;
}

/**
 * Porta il numero della copia a `nuovo`, spostando il valore dove è scritto (fisso + delta, a turno tutti + delta…).
 * `base` è la libreria all'inizio del trascinamento, così il gesto non si accumula.
 */
export function scriviNumero(base: G.Libreria, ris: G.Risultato, percorso: string, indirizzo: string, nuovo: number): Scrittura | null {
  const p = postoDi(base, ris, percorso, indirizzo);
  if (!p) return null;
  const ora = Number(valoreSullaCopia(ris, percorso, indirizzo) ?? 0);
  const lib = scriviPosto(base, p, sposta(leggiPosto(base, p), nuovo - ora, ora));
  return lib ? { lib, dove: p.dove } : null;
}

/** Scrive una scelta (continuità, stacco…) dove è scritta per questa copia. */
export function scriviScelta(base: G.Libreria, ris: G.Risultato, percorso: string, indirizzo: string, nuovo: unknown): Scrittura | null {
  const p = postoDi(base, ris, percorso, indirizzo);
  if (!p) return null;
  const lib = scriviPosto(base, p, nuovo);
  return lib ? { lib, dove: p.dove } : null;
}
