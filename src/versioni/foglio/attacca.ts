/**
 * "Attacca qui": dall'apertura toccata sul disegno, una regola nuova
 * nell'oggetto che contiene quella linea (apertura → giunto → oggetto).
 *
 * Attaccare un oggetto a se stesso si fa come B = A + A: un oggetto nuovo che
 * contiene A e attacca A alle aperture di A (dentro lo stesso oggetto la
 * regola girerebbe all'infinito). Tutto a 1:1: niente rimpicciolisce da solo.
 */

import { grammatica as G } from '../../core';
import { lineaPiegata } from '../../composition/disegni';
import { nomeLibero, type Selezione } from '../../prove/modello';

type Libreria = G.Libreria;

export interface Fatto {
  lib: Libreria;
  radice: string;
  selezione: Selezione;
  copia: string | null;
}

const liberoIn = (base: string, presi: string[]): string => {
  let n = base;
  for (let k = 2; presi.includes(n); k++) n = `${base} ${k}`;
  return n;
};

/** Il nome della parte o della regola che ha messo lì questa copia (ultimo pezzo del percorso). */
function nomeDelPezzo(seg: string): string {
  const m = /^(.*)\.\d+\.\d+$/.exec(seg);
  return m ? m[1] : seg;
}

/** Una linea nuova da attaccare: si vede subito (piegata, non sovrapposta). */
export function lineaNuova(lib: Libreria): { lib: Libreria; id: string } {
  const id = nomeLibero(lib, 'Linea nuova');
  return { lib: { ...lib, [id]: { ...lineaPiegata(id, 1.6, 120), nome: id } }, id };
}

export function attaccaQui(lib0: Libreria, ris: G.Risultato, radice0: string, percorsoTratto: string, etichetta: string, cosa0: string): Fatto | null {
  let lib = lib0;
  let radice = radice0;
  let cosa = cosa0;
  if (cosa === '__nuova__') {
    const n = lineaNuova(lib);
    lib = n.lib;
    cosa = n.id;
  }
  // Chi possiede la linea: l'oggetto della copia che la contiene.
  const pezzi = percorsoTratto.split('/');
  let proprietario: string | null = null;
  let parte: string;
  let copiaProprietario = '';
  if (pezzi.length === 1) {
    // La radice è una linea sola: diventa la parte di un oggetto nuovo.
    const lineaId = ris.copie.find((c) => c.percorso === percorsoTratto)?.id ?? radice;
    const nome = nomeLibero(lib, 'Disegno');
    parte = (lib[lineaId]?.nome ?? 'linea').toLowerCase();
    lib = { ...lib, [nome]: { tipo: 'oggetto', nome, parti: [{ id: parte, oggetto: lineaId }], regole: [] } };
    radice = nome;
    proprietario = nome;
    copiaProprietario = nome;
  } else {
    copiaProprietario = pezzi.slice(0, -1).join('/');
    proprietario = ris.copie.find((c) => c.percorso === copiaProprietario)?.id ?? null;
    parte = nomeDelPezzo(pezzi[pezzi.length - 1]);
  }
  if (!proprietario || lib[proprietario]?.tipo !== 'oggetto') return null;
  const capo = etichetta === 'inizio' || etichetta === 'fine';
  const come: Partial<G.Giunto> = capo ? (etichetta === 'fine' ? { continuita: 'liscio' } : { continuita: 'spigolo', angolo: 150 }) : { continuita: 'spigolo', angolo: 55 };

  // A su se stesso: B = A + A.
  if (cosa === proprietario) {
    const A = lib[proprietario] as G.Oggetto;
    const nome = nomeLibero(lib, `${A.nome} su ${A.nome}`);
    const B: G.Oggetto = {
      tipo: 'oggetto',
      nome,
      parti: [{ id: 'base', oggetto: proprietario }],
      regole: [{ nome: 'su se stesso', dove: { parte: 'base', etichetta }, cosa: proprietario, come }],
    };
    lib = { ...lib, [nome]: B };
    // Dove c'era A (come radice o come parte/scelta di altri), ora c'è B.
    if (radice === proprietario) radice = nome;
    return { lib, radice, selezione: { tipo: 'regola', id: nome, nome: 'su se stesso' }, copia: null };
  }

  const def = lib[proprietario] as G.Oggetto;
  const nome = liberoIn((lib[cosa]?.nome ?? cosa).toLowerCase(), def.regole.map((r) => r.nome));
  const regola: G.Regola = { nome, dove: { parte, etichetta }, cosa, come };
  lib = { ...lib, [proprietario]: { ...def, regole: [...def.regole, regola] } };
  return { lib, radice, selezione: { tipo: 'regola', id: proprietario, nome }, copia: null };
}

/** Un foglio nuovo: una linea sola dentro un oggetto, pronta per attaccarci le cose. */
export function foglioNuovo(base: Libreria): { lib: Libreria; radice: string } {
  const lib: Libreria = {
    ...base,
    Linea: { ...lineaPiegata('Linea', 3, -20) },
    'Disegno nuovo': { tipo: 'oggetto', nome: 'Disegno nuovo', parti: [{ id: 'linea', oggetto: 'Linea', angolo: 90 }], regole: [] },
  };
  return { lib, radice: 'Disegno nuovo' };
}
