/**
 * Modifiche alla libreria che il Banco fa con un gesto solo. Pure: prendono
 * una libreria e ne danno una nuova (così si provano, si annullano e si
 * mostrano come fantasma prima del clic).
 */

import type { grammatica as G } from '../../core';

type Libreria = G.Libreria;

export function nomeLibero(lib: Libreria, base: string): string {
  let n = base;
  for (let k = 2; lib[n]; k++) n = `${base} ${k}`;
  return n;
}

export interface SuSeStesso {
  /** L'oggetto (o la linea) da attaccare a se stesso. */
  cosa: string;
  /** Le aperture dove attaccarlo. */
  etichetta: string;
  quali: G.Quali;
  /** Che cosa attaccare a ogni apertura: fisso, oppure a caso coi pesi (`null` = niente). */
  scelta: Array<[string | null, number]>;
  /** Quante volte, una dentro l'altra. */
  volte: number;
  nome: string;
}

/**
 * Attacca una cosa a se stessa, 1:1: un oggetto nuovo B fatto di A (la base)
 * e di una regola che alle aperture scelte di A attacca A (o un'altra cosa,
 * a caso), ripetuta `volte` volte su ciò che ha appena attaccato.
 * Niente rimpicciolisce (CLAUDE.md regola 7). Non scrive la regola dentro A
 * stesso: A che attacca A dentro A non finirebbe mai.
 */
export function attaccaASeStesso(lib: Libreria, o: SuSeStesso): { lib: Libreria; id: string } {
  const id = nomeLibero(lib, o.nome.trim() || `${lib[o.cosa]?.nome ?? o.cosa} su se stesso`);
  const vere = o.scelta.filter(([, p]) => p > 0);
  const cosa: G.Scelta<string | null> = vere.length === 1 ? vere[0][0] : { caso: vere };
  const regola: G.Regola = {
    nome: 'su se stesso',
    dove: { parte: 'base', etichetta: o.etichetta, quali: o.quali },
    cosa,
    ...(o.volte > 1 ? { volte: o.volte } : {}),
  };
  const nuovo: G.Oggetto = { tipo: 'oggetto', nome: id, parti: [{ id: 'base', oggetto: o.cosa }], regole: [regola] };
  return { lib: { ...lib, [id]: nuovo }, id };
}

/** Le etichette di aperture che una cosa mostra (cercate nelle sue linee, anche dentro). */
export function etichetteDi(lib: Libreria, id: string, visti = new Set<string>()): string[] {
  if (visti.has(id) || !lib[id]) return [];
  visti.add(id);
  const d = lib[id];
  if (d.tipo === 'linea') {
    return [...(d.inizio === false ? [] : ['inizio']), ...(d.aperture ?? []).map((g) => g.etichetta), ...(d.fine === false ? [] : ['fine'])];
  }
  const tutte = new Set<string>();
  for (const p of d.parti) for (const e of etichetteDi(lib, p.oggetto, visti)) tutte.add(e);
  return [...tutte];
}

/** Una base che non lascia segno, con aperture in fila: la scena cresce lungo una linea. */
export function crescitaInFila(lib: Libreria, oggetto: string, scena: string, quante: number, lunghezza: number): Libreria {
  const base = nomeLibero(lib, 'Terra');
  const terra: G.Linea = {
    tipo: 'linea',
    nome: base,
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: lunghezza, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante, da: 0, a: 100, direzione: { fisso: 90, caso: 8 } }],
  };
  return aggiungiCrescita(lib, scena, base, terra, oggetto);
}

/** Un punto con una corona di aperture: la scena cresce da un punto, in tutte le direzioni. */
export function crescitaDaUnPunto(lib: Libreria, oggetto: string, scena: string, quante: number): Libreria {
  const base = nomeLibero(lib, 'Centro');
  const centro: G.Linea = {
    tipo: 'linea',
    nome: base,
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 0.3, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'raggi', quante, da: 50, a: 50, direzione: { ordine: [{ u: 0, v: 0, continuity: 'C0', spanMode: 'linear' }, { u: 1, v: 360, continuity: 'C0', spanMode: 'linear' }], anello: true } }],
  };
  return aggiungiCrescita(lib, scena, base, centro, oggetto, 'raggi');
}

function aggiungiCrescita(lib: Libreria, scena: string, base: string, linea: G.Linea, oggetto: string, etichetta = 'attacco'): Libreria {
  const s = lib[scena];
  if (!s || s.tipo !== 'oggetto') return lib;
  const parte = nomeLibero(Object.fromEntries(s.parti.map((p) => [p.id, 1])) as unknown as Libreria, base.toLowerCase());
  const nomeRegola = nomeLibero(Object.fromEntries(s.regole.map((r) => [r.nome, 1])) as unknown as Libreria, `cresce da ${base.toLowerCase()}`);
  const dx = s.parti.length > 0 ? 60 : 0;
  return {
    ...lib,
    [base]: linea,
    [scena]: {
      ...s,
      parti: [...s.parti, { id: parte, oggetto: base, x: dx, y: 0 }],
      regole: [...s.regole, { nome: nomeRegola, dove: { parte, etichetta }, cosa: oggetto }],
    },
  };
}

/** Una scena nuova che contiene la cosa scelta: il primo oggetto messo sul foglio. */
export function scenaNuova(lib: Libreria, cosa: string): { lib: Libreria; id: string } {
  const id = nomeLibero(lib, 'Scena');
  return { lib: { ...lib, [id]: { tipo: 'oggetto', nome: id, parti: [{ id: 'primo', oggetto: cosa }], regole: [] } }, id };
}

/** "Non si toccano" sulla scena: acceso o spento, con l'etichetta delle cose da tenere lontane. */
export function nonSiToccano(lib: Libreria, scena: string, acceso: boolean, margine = 1): Libreria {
  const s = lib[scena];
  if (!s || s.tipo !== 'oggetto') return lib;
  const altri = (s.passaggi ?? []).filter((p) => p.tipo !== 'non-si-toccano');
  // Il passaggio guarda le cose con l'etichetta "testa": la diamo a ciò che la scena attacca.
  let fuori: Libreria = { ...lib };
  if (acceso) {
    for (const r of s.regole) {
      const c = r.cosa;
      const lista: Array<string | null> = typeof c === 'string' || c === null ? [c] : 'turno' in c ? c.turno : 'caso' in c ? c.caso.map(([x]) => x) : c.ordine.map(([, x]) => x);
      for (const x of lista) {
        if (!x || !fuori[x]) continue;
        const d = fuori[x];
        if (!(d.etichette ?? []).includes('testa')) fuori = { ...fuori, [x]: { ...d, etichette: [...(d.etichette ?? []), 'testa'] } as typeof d };
      }
    }
  }
  return {
    ...fuori,
    [scena]: { ...s, passaggi: acceso ? [...altri, { tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine } }] : altri },
  };
}
