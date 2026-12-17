/**
 * Il banco dei pezzi: lo stato della pagina e come diventa una Libreria della
 * grammatica (src/core/grammatica). La pagina non disegna niente da sola:
 * ogni immagine viene da `valuta`.
 */

import { fasce, grafico, valuta, type PuntoForma, type Giunto, type Grafico, type Gruppo, type Libreria, type Linea, type Num, type Quali, type Regola, type Risultato, type Scelta } from '../core/grammatica';
import { CORONE, FIORI, NASTRO } from '../composition/disegni';

export type FormaPezzo = 'dritta' | 'arco' | 'tondo' | 'occhiello' | 'gomito' | 'onda' | 'ricciolo' | 'puntino';
export type TipoAperture = 'corona' | 'fila' | 'capo';
export type QualiPezzo = 'tutte' | 'pari' | 'dispari' | 'ogni3' | 'prima' | 'ultima';
export type GiuntoPezzo = 'stacco' | 'spigolo' | 'liscio' | 'curvatura';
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
  /** Spessore lungo la linea: va a punta, o si gonfia nel mezzo. */
  spessore?: 'punta' | 'pancia';
  /** "Dove gira" e "spessore" disegnati a mano (grafici con continuità per punto). */
  gira?: Grafico;
  larg?: Grafico;
  /** Punti di forma messi a mano (mm, prima di "allunga" e "piega"), con la continuità a ogni punto. */
  punti?: PuntoForma[];
  /** "Tiene le distanze": le copie di questo pezzo non si toccano (4 mm, 30 tentativi: tavola 7b). */
  distanze?: boolean;
  /** Le prese di questa linea: un pezzo può avere i suoi pezzi attaccati (annidamento). */
  prese?: Presa[];
}
export interface PezzoOggetto {
  k: 'oggetto';
  nome: string;
}
/** Il pezzo vuoto: in quella copia non si attacca niente. */
export interface PezzoNiente {
  k: 'niente';
}
export type Cosa = PezzoLinea | PezzoOggetto | PezzoNiente;
/** Come la presa sceglie tra più pezzi: a turno, a caso, o in ordine dal primo all'ultimo. */
export type ModoScelta = 'turno' | 'caso' | 'ordine';

export interface Presa {
  aperture: TipoAperture;
  quante: number;
  quali: QualiPezzo;
  giunto: GiuntoPezzo;
  /** mm (stacco) */
  distanza: number;
  /** gradi (spigolo) */
  angolo: number;
  /** Dove stanno le aperture, da … a, in % (sulla linea) o del giro (corona). */
  da?: number;
  a?: number;
  /** Fila: verso dove guardano, in gradi dalla linea. Corona: di quanto ruota. */
  dir?: number;
  cosa: Cosa | null;
  /** Altri pezzi tra cui scegliere, oltre a `cosa`. */
  altre?: Cosa[];
  modo?: ModoScelta;
  volte: number;
}

export interface Stato {
  /** Il pezzo di partenza: una linea, o un oggetto già fatto (si attacca alle fini delle sue linee). */
  base: PezzoLinea | PezzoOggetto;
  prese: Presa[];
  seme: number;
  /** Indice in PENNE. */
  penna?: number;
  /** Ritocchi della penna (tutti i numeri di PenParams), e "rompi la penna": i limiti si allargano. */
  ritocchiPenna?: Record<string, number>;
  rompi?: boolean;
}

export const FORME: Record<FormaPezzo, { lung: number; piega: number; lungo?: Grafico }> = {
  dritta: { lung: 2, piega: 0 },
  arco: { lung: 2.5, piega: 100 },
  // Occhielli e gomiti partono da 90 mm come nel nastro di Gio (tavola 7b: 83–145 mm).
  // Il giro tondo, uguale da capo a fondo.
  tondo: { lung: 9, piega: 360, lungo: fasce([0.05, 0.3, 1.2, 1.3, 1.3, 1.2, 1.1, 1.2, 1.3, 1.2, 0.3, 0.05]) },
  // L'occhiello di Gio non è un cerchio: gira stretto, poi largo, poi di nuovo stretto e torna (tavola 7b, "Occhiello lungo").
  occhiello: { lung: 9, piega: 360, lungo: fasce([0.05, 0.2, 2.0, 2.2, 0.6, 0.2, 0.3, 1.2, 2.6, 1.4, 0.2, 0.05]) },
  onda: { lung: 2.8, piega: 190, lungo: fasce([0.1, 0.6, 1.0, 0.7, -0.2, -0.9, -1.2, -0.8, 0.1, 0.9, 1.5, 1.7]) },
  // Il gomito del nastro di Gio (tavola 7b): tre giri stretti, quasi spigoli.
  gomito: { lung: 9, piega: 360, lungo: fasce([0.05, 0.2, 2.6, 0.5, 0.2, 2.4, 0.6, 0.1, 0.3, 2.9, 0.2, 0.05]) },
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
  const lungo = p.gira ?? FORME[p.forma].lungo;
  return {
    tipo: 'linea',
    nome,
    forma: { punti: p.punti?.length ? p.punti : [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [
      { tipo: 'allunga', valori: { di: lung } },
      { tipo: 'piega', valori: { gradi: piega }, grafici: lungo ? { lungo } : undefined },
      ...(p.tremolio ? [{ tipo: 'tremolio', valori: { mm: [0, 0.35, 0.8, 1.5][p.tremolio], onda: 12 } }] : []),
    ],
    specchiato: specchiato(p.specchio),
    etichette: p.distanze ? ['spazio'] : undefined,
    lungo: p.larg ? { width: { grafico: p.larg } } : p.spessore ? { width: { grafico: SPESSORI[p.spessore] } } : undefined,
    aperture,
  };
}

export const SPESSORI: Record<'punta' | 'pancia', Grafico> = {
  punta: grafico([[0, 1.5], [0.4, 1.1], [1, 0.2]]),
  pancia: grafico([[0, 0.3], [0.5, 1.9], [1, 0.3]]),
};

/** Le quattro penne vere di Gio, come spessore di partenza del tratto in mm. */
export const PENNE = [
  { id: 's1-fineliner-308', mm: 0.3 },
  { id: 's1-lumocolor-halo', mm: 0.6 },
  { id: 's2-pocket-brush', mm: 1.0 },
  { id: 's3-woody-dry', mm: 2.0 },
] as const;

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
    // Un giro intero, o un ventaglio da … a.
    const da = (p.da ?? 0) * 3.6 + (p.dir ?? 0);
    const a = (p.a ?? 100) * 3.6 + (p.dir ?? 0);
    const giro = (p.a ?? 100) - (p.da ?? 0) >= 100;
    return {
      etichetta,
      quante: p.quante,
      da: 50,
      a: 50,
      direzione: { ordine: grafico([[0, da], [1, a]]), anello: giro },
    };
  }
  return { etichetta, quante: p.quante, da: p.da ?? 12, a: p.a ?? 88, direzione: p.dir ?? 90 };
}

function giuntoDi(p: Presa): Partial<Giunto> {
  if (p.giunto === 'stacco') return { stacco: true, distanza: p.distanza, continuita: 'spigolo', angolo: p.angolo };
  if (p.giunto === 'spigolo') return { stacco: false, distanza: 0, continuita: 'spigolo', angolo: p.angolo };
  if (p.giunto === 'curvatura') return { stacco: false, distanza: 0, continuita: 'liscio-in-curvatura', angolo: 0 };
  return { stacco: false, distanza: 0, continuita: 'liscio', angolo: 0 };
}

/** Il nome della regola di una presa, dal suo indirizzo nel banco ("0", "0.c.1", "2.a0.0"). */
export const nomeRegola = (via: string): string => `presa${via.replace(/\./g, '_')}`;

function montaPrese(lib: Libreria, prese: Presa[], via: string, parte: string, prefisso: string): { gruppi: Gruppo[]; regole: Regola[] } {
  const gruppi: Gruppo[] = [];
  const regole: Regola[] = [];
  prese.forEach((p, i) => {
    const qui = via ? `${via}.${i}` : `${i}`;
    const etichetta = p.aperture === 'capo' ? 'fine' : `a${i}`;
    const g = gruppoDi(p, etichetta);
    if (g) gruppi.push(g);
    if (!p.cosa) return;
    const nomi = [p.cosa, ...(p.altre ?? [])].map((c, j): string | null => {
      if (c.k === 'niente') return null;
      if (c.k === 'oggetto') return c.nome;
      return montaLinea(lib, c, `${qui}.${j === 0 ? 'c' : `a${j - 1}`}`, prefisso);
    });
    const modo = p.modo ?? 'turno';
    const cosa: Scelta<string | null> =
      nomi.length === 1
        ? nomi[0]
        : modo === 'turno'
          ? { turno: nomi }
          : modo === 'caso'
            ? { caso: nomi.map((n): [string | null, number] => [n, 1]) }
            : { ordine: nomi.map((n, j): [number, string | null] => [(j + 1) / nomi.length, n]) };
    regole.push({
      nome: nomeRegola(qui),
      dove: { parte, etichetta, quali: QUALI[p.quali] },
      cosa,
      come: giuntoDi(p),
      volte: p.aperture === 'capo' ? p.volte : 1,
    });
  });
  return { gruppi, regole };
}

/** Una linea del banco; se ha prese sue diventa un oggetto (la linea più le sue regole). */
function montaLinea(lib: Libreria, c: PezzoLinea, via: string, prefisso: string): string {
  const nome = `${prefisso}${via}`;
  if (!c.prese?.length) {
    lib[nome] = lineaDi(nome, c);
    return nome;
  }
  const { gruppi, regole } = montaPrese(lib, c.prese, via, 'l', prefisso);
  lib[`${nome}~l`] = lineaDi(`${nome}~l`, c, gruppi, true);
  lib[nome] = { tipo: 'oggetto', nome, parti: [{ id: 'l', oggetto: `${nome}~l` }], regole };
  return nome;
}

/**
 * Lo stato del banco → una libreria con un oggetto `radice`. `prefisso` tiene
 * separati i nomi quando il banco si mette nel cassetto come oggetto nuovo.
 */
export function libreriaDi(s: Stato, radice: string, prefisso: string, salvati: Libreria): Libreria {
  const lib: Libreria = { ...OGGETTI_DI_GIO, ...salvati };
  const { gruppi, regole } = montaPrese(lib, s.prese, '', 'base', prefisso);
  if (s.base.k === 'oggetto') {
    lib[radice] = { tipo: 'oggetto', nome: radice, parti: [{ id: 'base', oggetto: s.base.nome }], regole };
    return lib;
  }
  const capo = s.prese.some((p) => p.aperture === 'capo');
  lib[`${prefisso}base`] = lineaDi(`${prefisso}base`, s.base, gruppi, capo || s.base.forma !== 'puntino');
  lib[radice] = { tipo: 'oggetto', nome: radice, parti: [{ id: 'base', oggetto: `${prefisso}base` }], regole, passaggi: distanze(lib) };
  return lib;
}

/** Se un pezzo tiene le distanze, l'oggetto intero rimescola le copie che si toccano (regola del nastro di Gio, #74). */
const distanze = (lib: Libreria) =>
  Object.values(lib).some((d) => d.tipo === 'linea' && d.etichette?.includes('spazio'))
    ? [{ tipo: 'non-si-toccano', valori: { etichetta: 'spazio', margine: 4, tentativi: 30 } }]
    : undefined;

export function valutaBanco(s: Stato, salvati: Libreria): Risultato {
  const lib = libreriaDi(s, '•banco', '•', salvati);
  return valuta(lib, '•banco', { seme: `banco-${s.seme}`, penna: PENNE[s.penna ?? 0].id });
}

/** Un pezzo da solo, per le anteprime del cassetto e delle caselle. */
/** Solo la forma dei punti, senza allunga e piega: per la lavagnetta. */
export function valutaForma(punti: PuntoForma[]): Risultato {
  return valuta({ f: { tipo: 'linea', nome: 'f', forma: { punti } } }, 'f');
}

export function valutaPezzo(c: Cosa, salvati: Libreria, seme = 1): Risultato {
  if (c.k === 'niente') return valuta({ p: { tipo: 'oggetto', nome: 'p', parti: [], regole: [] } }, 'p');
  if (c.k === 'oggetto') return valuta({ ...OGGETTI_DI_GIO, ...salvati }, c.nome, { seme: `p${seme}` });
  return valuta({ p: lineaDi('p', c) }, 'p', { seme: `p${seme}` });
}
