/**
 * Le righe "in prima fila" di ogni nodo: i pochi valori che contano di più,
 * presi dall'elenco unico (`prove/modello.ts`), mai inventati qui.
 *
 * Una riga sa dove vive davvero il suo valore: nella cosa (vale per tutte le
 * copie) oppure in un ritocco dell'oggetto che fa da contesto (vale solo qui).
 * Il segno accanto al valore lo dice: partenza, scritto, ritoccato qui,
 * guidato da un Valore (a caso, a turno, per ordine, a passi). E se sul
 * disegno vale altro, perché qualcuno più in alto lo sovrascrive, lo dice.
 */

import { grammatica as G } from '../../core';
import { mettiIn, tutteLeRighe, type Riga, type Selezione } from '../../prove/modello';
import type { NodoRete } from './rete';

type Libreria = G.Libreria;

export type StatoValore = 'partenza' | 'scritto' | 'ritocco';

export interface RigaNodo {
  /** Unica nel nodo. */
  chiave: string;
  /** L'indirizzo nella cosa (come lo chiama il motore sulla copia). */
  indirizzo: string;
  /** La riga della cosa (vale per tutte le copie). */
  cosa: Riga | null;
  /** Il ritocco nel contesto (vale solo qui), se si può scrivere. */
  qui: { riga: Riga | null; via: Array<string | number>; indirizzo: string; doveSta: string } | null;
  /** Quale delle due si usa adesso. */
  usa: Riga;
  stato: StatoValore;
  /** Il Valore non è fisso: è guidato (a caso, a turno…). */
  guida: '' | 'caso' | 'turno' | 'ordine' | 'passi';
  /** Dove si apre la scheda di questa variabile. */
  apri: Selezione;
}

const trova = (lib: Libreria, id: string, indirizzo: string): Riga | null => tutteLeRighe(lib, id).find((r) => r.indirizzo === indirizzo) ?? null;

export function guidaDi(v: unknown): RigaNodo['guida'] {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return '';
  const o = v as Record<string, unknown>;
  if ('turno' in o) return 'turno';
  if ('ordine' in o) return 'ordine';
  if ('passi' in o) return 'passi';
  if ('caso' in o && (typeof o.caso === 'number' ? o.caso > 0 : Array.isArray(o.caso))) return 'caso';
  return '';
}

/** Gli indirizzi in prima fila, per tipo di cosa. */
function indirizziDi(lib: Libreria, n: NodoRete): string[] {
  const def = n.id ? lib[n.id] : undefined;
  if (n.tipo === 'linea' && def?.tipo === 'linea') {
    if ('famiglia' in def.forma) {
      const scritti = Object.keys(def.forma.parametri ?? {});
      const righe = tutteLeRighe(lib, n.id as string).filter((r) => r.indirizzo.startsWith('forma/') && r.indirizzo !== 'forma/famiglia' && r.controllo.t === 'valore' && !r.ferma);
      righe.sort((a, b) => Number(scritti.includes(b.indirizzo.slice(6))) - Number(scritti.includes(a.indirizzo.slice(6))));
      return ['forma/famiglia', ...righe.slice(0, 4).map((r) => r.indirizzo), 'passaggi/piega/gradi', 'lungo/width/scala'];
    }
    return ['forma/famiglia', 'passaggi/allunga/di', 'passaggi/piega/gradi', 'lungo/width/scala', 'penna/tremolio'];
  }
  if ((n.tipo === 'oggetto' || n.tipo === 'uscita-oggetto') && def?.tipo === 'oggetto') {
    return ['oggetto/grandezza', 'oggetto/specchiato', ...Object.keys(def.valori ?? {}).map((k) => `valori/${k}`)];
  }
  if (n.tipo === 'gruppo' && n.etichetta) {
    const e = n.etichetta;
    return [`aperture/${e}/quante`, `aperture/${e}/direzione`, `aperture/${e}/da`, `aperture/${e}/a`];
  }
  if (n.tipo === 'regola' && n.regola) {
    const b = `regole/${n.regola}`;
    return [`${b}/dove/quali`, `${b}/scelta`, `${b}/volte`];
  }
  return [];
}

/** Il prefisso con cui il contesto ritocca questo nodo: una parte o ciò che attacca una regola. */
function prefissoQui(lib: Libreria, contesto: string, n: NodoRete): { prefisso: string; via: Array<string | number>; doveSta: string } | null {
  const ctx = lib[contesto];
  if (!ctx || ctx.tipo !== 'oggetto') return null;
  let parte = n.parte;
  let regola = n.tipo === 'regola' ? undefined : n.regola;
  if (n.tipo === 'gruppo' && n.sorgente) {
    const [t, a] = n.sorgente.split(':');
    parte = t === 'p' ? a : undefined;
    regola = t === 'u' ? a : undefined;
  }
  if (parte !== undefined) {
    const i = ctx.parti.findIndex((p) => p.id === parte);
    if (i < 0) return null;
    return { prefisso: `parte/${parte}/`, via: ['parti', i, 'ritocchi'], doveSta: `la parte «${parte}» di «${ctx.nome}»` };
  }
  if (regola !== undefined) {
    const i = ctx.regole.findIndex((r) => r.nome === regola);
    if (i < 0) return null;
    return { prefisso: `regole/${regola}/cosa/`, via: ['regole', i, 'ritocchi'], doveSta: `la regola «${regola}» di «${ctx.nome}»` };
  }
  return null;
}

export function righeDelNodo(lib: Libreria, contesto: string, n: NodoRete): RigaNodo[] {
  const fuori: RigaNodo[] = [];
  const quiP = n.tipo === 'uscita-oggetto' || n.tipo === 'regola' ? null : prefissoQui(lib, contesto, n);
  for (const indirizzo of indirizziDi(lib, n)) {
    const proprietario = n.tipo === 'regola' ? contesto : (n.id as string);
    const cosa = trova(lib, proprietario, indirizzo);
    if (!cosa) continue;
    let qui: RigaNodo['qui'] = null;
    if (quiP && cosa.ritoccabile) {
      const ind = `${quiP.prefisso}${indirizzo}`;
      qui = { riga: trova(lib, contesto, ind), via: [...quiP.via, indirizzo], indirizzo: ind, doveSta: quiP.doveSta };
    }
    const ritoccata = !!qui?.riga && qui.riga.leggi(lib) !== undefined;
    const usa = ritoccata ? (qui!.riga as Riga) : cosa;
    const v = usa.leggi(lib);
    let apri: Selezione;
    if (n.tipo === 'regola') apri = { tipo: 'regola', id: contesto, nome: n.regola as string };
    else if (ritoccata && qui!.via[0] === 'regole') apri = { tipo: 'regola', id: contesto, nome: qui!.indirizzo.split('/')[1] };
    else if (ritoccata) apri = { tipo: 'cosa', id: contesto };
    else if (n.tipo === 'gruppo') apri = { tipo: 'gruppo', id: n.id as string, etichetta: n.etichetta as string };
    else apri = { tipo: 'cosa', id: n.id as string };
    fuori.push({
      chiave: `${n.key}|${indirizzo}`,
      indirizzo,
      cosa,
      qui,
      usa,
      stato: ritoccata ? 'ritocco' : v === undefined ? 'partenza' : 'scritto',
      guida: guidaDi(v),
      apri,
    });
  }
  return fuori;
}

/** Scrive un valore nel posto che la riga usa adesso. */
export function scriviRiga(lib: Libreria, contesto: string, r: RigaNodo, v: unknown): Libreria {
  if (r.stato === 'ritocco' && r.qui) return scriviQui(lib, contesto, r, v);
  return r.cosa ? r.cosa.scrivi(lib, v) : lib;
}

/** Scrive il valore come ritocco del contesto: vale solo qui. */
export function scriviQui(lib: Libreria, contesto: string, r: RigaNodo, v: unknown): Libreria {
  if (!r.qui) return lib;
  return { ...lib, [contesto]: mettiIn(lib[contesto], r.qui.via, v) };
}

/** Il valore che la riga mostra: quello scritto, o la sua partenza. */
export function valoreDi(lib: Libreria, r: RigaNodo): unknown {
  const v = r.usa.leggi(lib);
  if (v !== undefined) return v;
  if (r.stato !== 'ritocco' && r.cosa) return r.cosa.partenza;
  return r.usa.partenza;
}
