/**
 * I 25 casi della rete di impronte del modello vecchio (`object-fingerprints`),
 * riscritti nella grammatica unica: la stessa libreria (uno Stelo a S con
 * cinque aperture "ramo" a lati alterni, un Ramo corto, un Uncino) e, per
 * ogni caso, la stessa capacità. Le forme non sono identiche al millimetro
 * (il motore è un altro): è identico quello che si può chiedere.
 */
import { grafico, type Giunto, type Libreria, type Linea, type Oggetto, type Regola } from '../../src/core/grammatica';

/** Una linea a S lunga circa 40 mm, che sale; cinque aperture "ramo" dal 10% all'80%, a 35° a lati alterni. */
export const STELO: Linea = {
  tipo: 'linea',
  nome: 'Stelo',
  forma: { punti: [{ x: 0, y: 0 }, { x: -1.7, y: 10 }, { x: 0, y: 20 }, { x: 1.7, y: 30 }, { x: 0, y: 40 }] },
  aperture: [{ etichetta: 'ramo', quante: 5, da: 10, a: 80, direzione: { turno: [35, -35] } }],
};
/** Una linea corta e curva, circa 14 mm, con due aperture sue. */
export const RAMO: Linea = {
  tipo: 'linea',
  nome: 'Ramo',
  forma: { punti: [{ x: 0, y: 0 }, { x: 3, y: 6 }, { x: 4, y: 13 }] },
  aperture: [{ etichetta: 'gemma', quante: 2, da: 33, a: 66 }],
};
/** Un uncino, circa 9 mm. */
export const UNCINO: Linea = {
  tipo: 'linea',
  nome: 'Uncino',
  forma: { punti: [{ x: 0, y: 0 }, { x: 2, y: 4.5 }, { x: 5, y: 2 }] },
};

export const base = (): Libreria => ({ Stelo: structuredClone(STELO), Ramo: structuredClone(RAMO), Uncino: structuredClone(UNCINO) });

export const oggetto = (nome: string, o: Partial<Oggetto>): Oggetto => ({ tipo: 'oggetto', nome, parti: [], regole: [], ...o });

/** Un oggetto "Stelo + regole" dentro la libreria di base. */
export function conRegole(regole: Array<Omit<Regola, 'nome'> & { nome?: string }>, cambia?: (lib: Libreria) => void): Libreria {
  const lib = base();
  cambia?.(lib);
  lib.O = oggetto('O', {
    parti: [{ id: 'base', oggetto: 'Stelo' }],
    regole: regole.map((r, i) => ({ nome: `r${i + 1}`, ...r })),
  });
  return lib;
}

const AI_RAMI = { parte: 'base', etichetta: 'ramo' };
const ALLA_FINE = { parte: 'base', etichetta: 'fine' };
const CONTINUITA: Giunto['continuita'][] = ['spigolo', 'liscio', 'liscio-pari-velocita', 'liscio-in-curvatura'];

export interface Caso {
  nome: string;
  lib: () => Libreria;
  radice: string;
}

/** La libreria di partenza del modello vecchio (A, B, C, D), nella grammatica. */
export function libreriaDiPartenza(): Libreria {
  const lib = base();
  // A: lo stelo. B: A attaccato ad A, 1:1. C: un rametto che cambia a ogni copia. D: B con C alle aperture pari, attaccato per la fine.
  lib.A = oggetto('A', { parti: [{ id: 'stelo', oggetto: 'Stelo' }] });
  lib.B = oggetto('B', {
    parti: [{ id: 'A1', oggetto: 'A' }],
    regole: [{ nome: 'A2', dove: { parte: 'A1', etichetta: 'fine' }, cosa: 'A', come: { continuita: 'liscio-in-curvatura' } }],
  });
  lib.C = oggetto('C', {
    parti: [
      {
        id: 'ramo',
        oggetto: 'Ramo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1, caso: 0.25 },
          'passaggi/piega/gradi': { fisso: 0, caso: 25 },
          'passaggi/tremolio/mm': { fisso: 0.4, caso: 0.2 },
        },
      },
    ],
  });
  lib.D = oggetto('D', {
    parti: [{ id: 'B1', oggetto: 'B' }],
    regole: [{ nome: 'pari', dove: { etichetta: 'ramo', quali: 'pari' }, cosa: 'C', come: { continuita: 'liscio-in-curvatura', capo: 'fine' } }],
  });
  return lib;
}

export const CASI: Caso[] = [
  ...['A', 'B', 'C', 'D'].map((radice) => ({ nome: `libreria di partenza · ${radice}`, lib: libreriaDiPartenza, radice })),
  {
    nome: 'aperture · punti lungo la linea a lati alterni, tutte le etichette "ramo"',
    lib: () => conRegole([{ dove: AI_RAMI, cosa: 'Ramo' }]),
    radice: 'O',
  },
  { nome: 'regola · solo le dispari', lib: () => conRegole([{ dove: { ...AI_RAMI, quali: 'dispari' }, cosa: 'Ramo' }]), radice: 'O' },
  {
    nome: 'regola · solo le pari, attaccate per la fine',
    lib: () => conRegole([{ dove: { ...AI_RAMI, quali: 'pari' }, cosa: 'Ramo', come: { capo: 'fine' } }]),
    radice: 'O',
  },
  { nome: 'regola · elenco di numeri 1, 3, 6', lib: () => conRegole([{ dove: { ...AI_RAMI, quali: [1, 3, 6] }, cosa: 'Ramo' }]), radice: 'O' },
  {
    nome: 'regola · solo le interne, solo a sinistra',
    lib: () => conRegole([{ dove: { ...AI_RAMI, quali: 'interne', lato: 'sinistra' }, cosa: 'Ramo' }]),
    radice: 'O',
  },
  {
    nome: 'regola · solo la fine (ruolo), poi le libere rimaste',
    lib: () =>
      conRegole([
        { dove: ALLA_FINE, cosa: 'Uncino' },
        { dove: { parte: 'base', soloLibere: true }, cosa: 'Ramo' },
      ]),
    radice: 'O',
  },
  {
    nome: 'scelta · a caso con pesi, anche "niente"',
    lib: () => conRegole([{ dove: AI_RAMI, cosa: { caso: [['Ramo', 5], ['Uncino', 2], [null, 2]] } }]),
    radice: 'O',
  },
  { nome: 'scelta · a turno', lib: () => conRegole([{ dove: AI_RAMI, cosa: { turno: ['Ramo', 'Uncino'] } }]), radice: 'O' },
  {
    nome: 'scelta · per posizione lungo la linea',
    lib: () => conRegole([{ dove: AI_RAMI, cosa: { ordine: [[0.5, 'Ramo'], [1, 'Uncino']] } }]),
    radice: 'O',
  },
  {
    nome: 'variazione · a caso su lunghezza, piega, lato, tremolio, spessore (sulla regola)',
    lib: () =>
      conRegole([
        {
          dove: AI_RAMI,
          cosa: 'Ramo',
          ritocchi: {
            'passaggi/allunga/di': { fisso: 1, caso: 0.4 },
            'passaggi/piega/gradi': { fisso: 0, caso: 30 },
            'passaggi/di-lato/di': { fisso: 1, caso: 1.2 },
            'passaggi/tremolio/mm': { fisso: 0.6, caso: 0.4 },
            'penna/tremolio': { fisso: 0.1, caso: 0.05 },
            'lungo/width/scala': { fisso: 1, caso: 0.3 },
          },
        },
      ]),
    radice: 'O',
  },
  {
    nome: 'variazione · un po’ di più a ogni copia, e grandezza scelta a mano',
    lib: () =>
      conRegole([
        {
          dove: AI_RAMI,
          cosa: 'Ramo',
          ritocchi: {
            'passaggi/allunga/di': { passi: { da: 0.6, passo: 0.15 } },
            'passaggi/piega/gradi': { passi: { da: -20, passo: 10 } },
            'oggetto/grandezza': 0.8,
          },
        },
      ]),
    radice: 'O',
  },
  {
    nome: 'variazione · sull’oggetto stesso, la regola ne sostituisce una voce',
    lib: () =>
      conRegole([{ dove: AI_RAMI, cosa: 'Ramo', ritocchi: { 'passaggi/piega/gradi': 15 } }], (lib) => {
        (lib.Ramo as Linea).passaggi = [
          { tipo: 'allunga', valori: { di: { fisso: 1, caso: 0.5 } } },
          { tipo: 'piega', valori: { gradi: { fisso: 0, caso: 40 } } },
        ];
      }),
    radice: 'O',
  },
  ...CONTINUITA.map((continuita) => ({
    nome: `giunto · ${continuita}, con un angolo di 25°`,
    lib: () =>
      conRegole([
        { dove: AI_RAMI, cosa: 'Ramo', come: { continuita, angolo: 25 } },
        { dove: ALLA_FINE, cosa: 'Uncino', come: { continuita } },
      ]),
    radice: 'O',
  })),
  {
    nome: 'giunto · stacco di penna con 3 mm di spazio vuoto',
    lib: () => conRegole([{ dove: AI_RAMI, cosa: 'Ramo', come: { stacco: true, distanza: 3 } }]),
    radice: 'O',
  },
  {
    nome: 'giunto · spazio di 4 mm con il raccordo disegnato',
    lib: () => conRegole([{ dove: ALLA_FINE, cosa: 'Uncino', come: { distanza: 4 } }]),
    radice: 'O',
  },
  {
    nome: 'giunto · continuità dei valori (spessore) attraverso il giunto',
    lib: () =>
      conRegole([{ dove: ALLA_FINE, cosa: 'Uncino', come: { continuita: 'liscio', valori: { width: 'liscio' } } }], (lib) => {
        (lib.Stelo as Linea).lungo = { width: { grafico: grafico([[0, 0.7], [0.5, 1.5], [1, 1.2]]) } };
        (lib.Uncino as Linea).lungo = { width: { grafico: grafico([[0, 0.5], [0.5, 1.1], [1, 0.8]]) } };
      }),
    radice: 'O',
  },
  {
    nome: 'annidamento · un oggetto fatto di oggetti, tre livelli, 1:1',
    lib: () => {
      const lib = base();
      lib.Ramoso = oggetto('Ramoso', {
        parti: [{ id: 'base', oggetto: 'Stelo' }],
        regole: [{ nome: 'rami', dove: { ...AI_RAMI, quali: 'pari' }, cosa: 'Ramo' }],
      });
      lib.Doppio = oggetto('Doppio', {
        parti: [{ id: 'A1', oggetto: 'Ramoso' }],
        regole: [{ nome: 'A2', dove: { parte: 'A1', etichetta: 'fine' }, cosa: 'Ramoso' }],
      });
      lib.Triplo = oggetto('Triplo', {
        parti: [{ id: 'base', oggetto: 'Doppio' }],
        regole: [{ nome: 'uncini', dove: { etichetta: 'ramo', quali: 'dispari', soloLibere: true }, cosa: 'Uncino' }],
      });
      return lib;
    },
    radice: 'Triplo',
  },
  {
    nome: 'comportamenti · piega verso un lato e taglio a metà sui rami',
    lib: () =>
      conRegole([{ dove: AI_RAMI, cosa: 'Ramo' }], (lib) => {
        (lib.Ramo as Linea).passaggi = [
          { tipo: 'tropism-vector', valori: { angleDeg: 90, strength: 0.65 } },
          { tipo: 'curve-transform', valori: { uEnd: 0.7 } },
        ];
      }),
    radice: 'O',
  },
];
