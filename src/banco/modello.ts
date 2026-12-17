/**
 * Il banco dei pezzi: lo stato della pagina e come diventa una Libreria della
 * grammatica (src/core/grammatica). La pagina non disegna niente da sola:
 * ogni immagine viene da `valuta`.
 */

import { fasce, grafico, valuta, type Giunto, type Grafico, type Gruppo, type Libreria, type Linea, type Num, type Quali, type Regola, type Risultato, type Scelta } from '../core/grammatica';
import { CORONE, FIORI, NASTRO } from '../composition/disegni';

export type FormaPezzo = 'dritta' | 'arco' | 'occhiello' | 'onda' | 'ricciolo' | 'puntino';
export type TipoAperture = 'corona' | 'fila' | 'capo';
export type QualiPezzo = 'tutte' | 'pari' | 'dispari' | 'ogni3' | 'prima' | 'ultima';
export type GiuntoPezzo = 'stacco' | 'spigolo' | 'liscio';
/** 0 sempre uguale, 1 specchiato, 2 a turno, 3 a caso. */
export type Specchio = 0 | 1 | 2 | 3;

export interface PezzoLinea {
  k: 'linea';
  forma: FormaPezzo;
  /** Quanto è lunga: moltiplica i 10 mm della linea di partenza. */
  lung: number;
  /** Quanto gira in tutto, in gradi. */
  piega: number;
  /** Quanto cambia a caso da una copia all'altra: 0 niente … 3 molto. */
  caso: 0 | 1 | 2 | 3;
  specchio: Specchio;
  /** Adesivi: tremolio 0…3; cresce −1…1 (da una copia all'altra, in ordine). */
  tremolio?: number;
  cresce?: number;
}
export interface PezzoOggetto {
  k: 'oggetto';
  nome: string;
}
export type Cosa = PezzoLinea | PezzoOggetto;

export interface Presa {
  aperture: TipoAperture;
  quante: number;
  quali: QualiPezzo;
  giunto: GiuntoPezzo;
  /** mm (stacco) */
  distanza: number;
  /** gradi (spigolo) */
  angolo: number;
  cosa: Cosa | null;
  volte: number;
}

export interface Stato {
  base: PezzoLinea;
  prese: Presa[];
  seme: number;
}

export const FORME: Record<FormaPezzo, { lung: number; piega: number; lungo?: Grafico }> = {
  dritta: { lung: 2, piega: 0 },
  arco: { lung: 2.5, piega: 100 },
  occhiello: { lung: 3, piega: 360, lungo: fasce([0.05, 0.3, 1.2, 1.3, 1.3, 1.2, 1.1, 1.2, 1.3, 1.2, 0.3, 0.05]) },
  onda: { lung: 2.8, piega: 190, lungo: fasce([0.1, 0.6, 1.0, 0.7, -0.2, -0.9, -1.2, -0.8, 0.1, 0.9, 1.5, 1.7]) },
  ricciolo: { lung: 3.5, piega: 430, lungo: fasce([0.2, 0.5, 0.4, -0.2, -0.5, -0.3, 0.4, 1.4, 3, 4.6]) },
  puntino: { lung: 1, piega: 0 },
};

export const nuovaLinea = (forma: FormaPezzo): PezzoLinea => ({
  k: 'linea',
  forma,
  lung: FORME[forma].lung,
  piega: FORME[forma].piega,
  caso: 0,
  specchio: 0,
});

export const QUANTE_DI_PARTENZA: Record<TipoAperture, number> = { corona: 12, fila: 7, capo: 1 };

export const nuovaPresa = (aperture: TipoAperture): Presa => ({
  aperture,
  quante: QUANTE_DI_PARTENZA[aperture],
  quali: 'tutte',
  giunto: aperture === 'capo' ? 'liscio' : aperture === 'corona' ? 'stacco' : 'spigolo',
  distanza: 3,
  angolo: 0,
  cosa: null,
  volte: 1,
});

/** I disegni di Gio già fatti, da prendere come oggetti interi. */
export const OGGETTI_DI_GIO: Libreria = { ...CORONE, ...FIORI, ...NASTRO };
export const OGGETTI_NEL_CASSETTO = ['Anemone', 'Soffione', 'Fiore del prato', 'Fila di fiori', 'Nastro'];

const CASO_LUNG = [0, 0.1, 0.25, 0.45];
const CASO_PIEGA = [0, 12, 35, 70];

const specchiato = (s: Specchio): Scelta<boolean> =>
  s === 0 ? false : s === 1 ? true : s === 2 ? { turno: [false, true] } : { caso: [[true, 1], [false, 1]] };

/** Un pezzo di linea → una Linea della grammatica. */
export function lineaDi(nome: string, p: PezzoLinea, aperture: Gruppo[] = [], capi = true): Linea {
  if (p.forma === 'puntino') {
    return {
      tipo: 'linea',
      nome,
      forma: { punti: [{ x: 0, y: 0 }, { x: 0.3, y: 0 }] },
      inizio: false,
      fine: capi ? undefined : false,
      aperture,
    };
  }
  const c = p.cresce ?? 0;
  const casoL = p.lung * CASO_LUNG[p.caso];
  const lung: Num = c
    ? { ordine: grafico([[0, p.lung * (1 - 0.6 * c)], [1, p.lung * (1 + 0.6 * c)]]), caso: casoL }
    : p.caso
      ? { fisso: p.lung, caso: casoL }
      : p.lung;
  const piega: Num = p.caso ? { fisso: p.piega, caso: CASO_PIEGA[p.caso] } : p.piega;
  const lungo = FORME[p.forma].lungo;
  return {
    tipo: 'linea',
    nome,
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [
      { tipo: 'allunga', valori: { di: lung } },
      { tipo: 'piega', valori: { gradi: piega }, grafici: lungo ? { lungo } : undefined },
      ...(p.tremolio ? [{ tipo: 'tremolio', valori: { mm: [0, 0.35, 0.8, 1.5][p.tremolio], onda: 12 } }] : []),
    ],
    specchiato: specchiato(p.specchio),
    aperture,
  };
}

const QUALI: Record<QualiPezzo, Quali> = {
  tutte: 'tutte',
  pari: 'pari',
  dispari: 'dispari',
  ogni3: { ogni: 3, da: 1 },
  prima: 'prima',
  ultima: 'ultima',
};

function gruppoDi(p: Presa, etichetta: string): Gruppo | null {
  if (p.aperture === 'capo') return null;
  if (p.aperture === 'corona') {
    return {
      etichetta,
      quante: p.quante,
      da: 50,
      a: 50,
      direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true },
    };
  }
  return { etichetta, quante: p.quante, da: 12, a: 88, direzione: 90 };
}

function giuntoDi(p: Presa): Partial<Giunto> {
  if (p.giunto === 'stacco') return { stacco: true, distanza: p.distanza, continuita: 'spigolo', angolo: p.angolo };
  if (p.giunto === 'spigolo') return { stacco: false, distanza: 0, continuita: 'spigolo', angolo: p.angolo };
  return { stacco: false, distanza: 0, continuita: 'liscio', angolo: 0 };
}

/**
 * Lo stato del banco → una libreria con un oggetto `radice`. `prefisso` tiene
 * separati i nomi quando il banco si mette nel cassetto come oggetto nuovo.
 */
export function libreriaDi(s: Stato, radice: string, prefisso: string, salvati: Libreria): Libreria {
  const lib: Libreria = { ...OGGETTI_DI_GIO, ...salvati };
  const gruppi: Gruppo[] = [];
  const regole: Regola[] = [];
  s.prese.forEach((p, i) => {
    const etichetta = p.aperture === 'capo' ? 'fine' : `a${i}`;
    const g = gruppoDi(p, etichetta);
    if (g) gruppi.push(g);
    if (!p.cosa) return;
    let cosa: string;
    if (p.cosa.k === 'linea') {
      cosa = `${prefisso}cosa${i}`;
      lib[cosa] = lineaDi(cosa, p.cosa);
    } else cosa = p.cosa.nome;
    regole.push({
      nome: `presa${i}`,
      dove: { parte: 'base', etichetta, quali: QUALI[p.quali] },
      cosa,
      come: giuntoDi(p),
      volte: p.aperture === 'capo' ? p.volte : 1,
    });
  });
  const capo = s.prese.some((p) => p.aperture === 'capo');
  lib[`${prefisso}base`] = lineaDi(`${prefisso}base`, s.base, gruppi, capo || s.base.forma !== 'puntino');
  lib[radice] = { tipo: 'oggetto', nome: radice, parti: [{ id: 'base', oggetto: `${prefisso}base` }], regole };
  return lib;
}

export function valutaBanco(s: Stato, salvati: Libreria): Risultato {
  const lib = libreriaDi(s, '•banco', '•', salvati);
  return valuta(lib, '•banco', { seme: `banco-${s.seme}` });
}

/** Un pezzo da solo, per le anteprime del cassetto e delle caselle. */
export function valutaPezzo(c: Cosa, salvati: Libreria, seme = 1): Risultato {
  if (c.k === 'oggetto') return valuta({ ...OGGETTI_DI_GIO, ...salvati }, c.nome, { seme: `p${seme}` });
  return valuta({ p: lineaDi('p', c) }, 'p', { seme: `p${seme}` });
}
