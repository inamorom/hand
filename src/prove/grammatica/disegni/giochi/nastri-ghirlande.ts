/**
 * Nastri che portano fiori (17/12, gioco): il nastro di Gio fa da ramo, da
 * gambo, da ghirlanda, e porta piccoli fiori fatti anche loro di nastro.
 *
 * Il nastro è lo stesso di `nastro.ts`: una strada senza inchiostro dà la
 * direzione, le pieghe (le nove della foto) arrivano a caso da una tappa
 * all'altra, e le linee tengono le distanze (regola #74). In più ogni piega ha
 * una "gemma": un'apertura a metà, dove può attaccarsi qualcosa.
 *
 * Giro 2 (pareri del giudice): via le teste a stella e i puntini (sembravano
 * insetti e polvere). Il fiore è una ROSETTA DI NASTRO: 3 o 4 occhielli piccoli
 * attorno a un vuoto. Il nastro grande la porta su un gambetto lungo, così sta
 * lontana; tutto tiene almeno 4 mm dal nastro già disegnato.
 *
 * I fiori si attaccano dopo il nastro e "non si toccano" li fa provare più
 * volte. A caso alcune gemme restano vuote (intervalli irregolari); tra le
 * prove c'è anche "Niente", poco probabile: dove non c'è spazio il fiore non nasce.
 */

import type { Libreria, Num, Oggetto, Quali, Regola, Ritocchi, Scelta } from '../../tipi';
import { INVENTATI } from '../inventati';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
const OCCHIELLI = PIEGHE.filter((n) => n.startsWith('Occhiello'));
const gemma = (n: string): string => n.replace('(ricalco)', '(gemma)');
const GEMME = PIEGHE.map(gemma);
const A_CASO_TRA = (nomi: string[], pesi?: (n: string) => number): { caso: Array<[string, number]> } => ({
  caso: nomi.map((n): [string, number] => [n, pesi ? pesi(n) : 1]),
});
/** Più occhielli che gomiti: i gomiti piccoli fanno angoli quasi squadrati (sembra una greca). */
const MORBIDE = A_CASO_TRA(GEMME, (n) => (n.startsWith('Occhiello') ? 3 : 1));

// Le pieghe del nastro, uguali, con una gemma a metà (dove la piega gira di più).
const PIEGHE_CON_GEMMA: Libreria = Object.fromEntries(
  PIEGHE.map((n) => {
    const def = NASTRO[n];
    if (def.tipo !== 'linea') throw new Error(n);
    return [gemma(n), { ...def, nome: gemma(n), aperture: [{ etichetta: 'gemma', quante: 1, da: 50, a: 50 }] }];
  }),
);

/** Una testa staccata: il fiore sta un po' più in là della fine del gambetto. */
const testa = (nome: string, oggetto: string, oltre: number, ritocchi: Ritocchi = {}): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [{ id: 'fiore', oggetto, x: oltre, ritocchi }],
  regole: [],
});

/** Un germoglio: gambetto lungo (così il fiore sta lontano dal nastro) e in cima una testa. */
const germoglio = (nome: string, cima: Omit<Regola, 'dove'>[], gambo = 'Gambetto'): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [
    {
      id: 'stelo',
      oggetto: gambo,
      ritocchi: { 'passaggi/allunga/di': { fisso: 3.8, caso: 0.8 }, 'oggetto/specchiato': A_CASO },
    },
  ],
  regole: cima.map((r) => ({ ...r, dove: { parte: 'stelo', etichetta: 'fine' } }) as Regola),
  // La testa non torna sul suo gambetto.
  nonSiToccano: { linee: true, margineMm: 1.8, tentativi: 12 },
});

interface FormaNastro {
  strada: string;
  /** Gradi del primo pezzo (il capo) e della strada, rispetto al foglio. */
  verso: number;
  pieghe: number;
  grandezza: Num;
  entroMm: number;
  margineMm: number;
  /** Quali pieghe: tutte uguali, oppure più occhielli (più morbido). */
  quali?: Scelta<string | null>;
  /** Peso delle punte (giunto a spigolo che torna indietro) contro 8 giunti lisci. */
  punte?: number;
  coda?: boolean;
  /** Regole in più, dopo le pieghe: i fiori. */
  poi: Regola[];
  tentativi?: number;
}

/** Il nastro di Gio su una strada a scelta, con le gemme. */
const nastro = (nome: string, f: FormaNastro): Oggetto => {
  const r = (f.verso + 6) * (Math.PI / 180);
  return {
    tipo: 'oggetto',
    nome,
    parti: [
      { id: 'capo', oggetto: 'Capo', angolo: f.verso },
      { id: 'strada', oggetto: f.strada, x: 14.9 * Math.cos(r), y: 14.9 * Math.sin(r), angolo: f.verso },
    ],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'capo', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: f.entroMm },
        cosa: f.quali ?? A_CASO_TRA(GEMME),
        volte: f.pieghe,
        come: {
          continuita: { caso: [['liscio', 8], ['spigolo', f.punte ?? 1]] },
          angolo: { turno: [143, -143], caso: 25 },
        },
        ritocchi: { 'oggetto/grandezza': f.grandezza, 'oggetto/specchiato': A_CASO },
      },
      ...(f.coda === false
        ? []
        : [
            {
              nome: 'coda',
              dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
              cosa: 'Coda (ricalco)',
              ritocchi: {
                'passaggi/piega/gradi': { fisso: 27, caso: 50 },
                'oggetto/grandezza': f.grandezza,
                'oggetto/specchiato': A_CASO,
              },
            } as Regola,
          ]),
      ...f.poi,
    ],
    nonSiToccano: { linee: true, margineMm: f.margineMm, tentativi: f.tentativi ?? 24 },
  };
};

/**
 * `vuote`: peso delle gemme che restano vuote (deciso al primo tiro, non dalle prove).
 * "Niente" ha un peso piccolo: vince solo se tante prove di fila toccano il nastro.
 */
const conNiente = (scelte: Array<[string, number]>, vuote: number): Scelta<string | null> => ({
  caso: [...scelte, [null, vuote], ['Niente', 0.03 * scelte.reduce((s, [, p]) => s + p, 0)]],
});

/** I germogli tra cui sceglie il nastro: quasi sempre una rosetta. */
const GERMOGLI: Array<[string, number]> = [
  ['Germoglio a rosetta', 6],
  ['Germoglio a nodo', 1],
  ['Germoglio a ricciolo', 1],
];

/** La regola dei fiori sulle gemme del nastro grande. */
const fiori = (cosa: Scelta<string | null>, come: Regola['come'], quali?: Quali, ritocchi?: Ritocchi): Regola => ({
  nome: 'fiori',
  dove: { parte: 'continua', etichetta: 'gemma', quali },
  cosa,
  come,
  ritocchi,
});

export const GHIRLANDE: Libreria = {
  ...INVENTATI,
  ...PIEGHE_CON_GEMMA,

  Capo: lineaPiegata('Capo', 1.5, 12),
  // Niente: una linea senza inchiostro. Sta tra le scelte dei fiori: dove non c'è spazio vince lei.
  Niente: { tipo: 'linea', nome: 'Niente', punti: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }], penna: 'nessuna', inizio: false, fine: false },
  Gambetto: lineaPiegata('Gambetto', 1.4, 35, fasce([1, 0.4, -0.6, -1])),
  Collo: lineaPiegata('Collo', 1.6, 25, fasce([1, -1])),

  // --- La rosetta di nastro: un vuoto al centro e attorno 3 o 4 occhielli piccoli, staccati.
  // I lobi guardano in avanti (da −120° a +120°): dietro, verso il gambetto, resta vuoto.
  'Centro rosetta': {
    tipo: 'linea',
    nome: 'Centro rosetta',
    punti: [{ x: 0, y: 0 }, { x: 0.3, y: 0 }],
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [
      {
        etichetta: 'lobo',
        // Quasi sempre tre, a volte quattro.
        quante: { fisso: 3.25, caso: 0.5, intero: true },
        da: 50,
        a: 50,
        direzione: { posizione: [[0, -120], [1, 120]], caso: 10 },
      },
    ],
  },
  Rosetta: {
    tipo: 'oggetto',
    nome: 'Rosetta',
    parti: [{ id: 'centro', oggetto: 'Centro rosetta' }],
    regole: [
      {
        nome: 'lobi',
        dove: { parte: 'centro', etichetta: 'lobo' },
        // Solo gli occhielli che fanno un giro solo (il 3 fa più di un giro e si incrocia).
        cosa: A_CASO_TRA(OCCHIELLI.filter((n) => !n.includes(' 3 '))),
        come: { continuita: 'spigolo', stacco: true, distanza: { fisso: 2.1, caso: 0.3 }, angolo: { fisso: 0, caso: 14 } },
        // Tutti i lobi girano dallo stesso verso, come una girandola: così non si urtano.
        ritocchi: { 'oggetto/grandezza': { fisso: 0.15, caso: 0.025 }, 'oggetto/specchiato': false },
      },
    ],
    specchiato: A_CASO,
    nonSiToccano: { linee: true, margineMm: 1.2, tentativi: 16 },
  },
  'Testa rosetta': testa('Testa rosetta', 'Rosetta', 3),

  // --- I germogli: gambetto lungo + testa.
  'Germoglio a rosetta': germoglio('Germoglio a rosetta', [
    // Giro 3: la rosetta sta alla pari con i giri del nastro (prima era un grano).
    { nome: 'testa', cosa: 'Testa rosetta', come: { stacco: true, distanza: 0 }, ritocchi: { 'oggetto/grandezza': { fisso: 2.3, caso: 0.3 } } },
  ]),
  // In cima, un nodo fatto con le pieghe del nastro, piccolissime.
  'Germoglio a nodo': germoglio('Germoglio a nodo', [
    {
      nome: 'nodo',
      cosa: A_CASO_TRA(PIEGHE),
      volte: { fisso: 2, caso: 1.4, intero: true },
      ritocchi: { 'oggetto/grandezza': { fisso: 0.17, caso: 0.04 }, 'oggetto/specchiato': A_CASO },
    },
  ]),
  // Il gambetto continua e si arriccia.
  'Germoglio a ricciolo': germoglio('Germoglio a ricciolo', [
    {
      nome: 'ricciolo',
      cosa: 'Spirale',
      ritocchi: {
        'passaggi/allunga/di': { fisso: 2.6, caso: 0.8 },
        'passaggi/piega/gradi': { fisso: 820, caso: 160 },
        'oggetto/specchiato': A_CASO,
      },
    },
  ]),

  // --- Le strade (senza inchiostro): da che parte va il nastro.
  'Strada dritta': {
    ...lineaPiegata('Strada dritta', 18, 0, fasce([1, 0.4, -0.6, -1, 0.2, 1, 0.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 12, da: 7, a: 100, irregolarita: 40 }],
  },
  // Più lunga e con meno tappe: il nastro grande lascia posto ai piccoli.
  'Strada larga': {
    ...lineaPiegata('Strada larga', 20, 0, fasce([1, 0.4, -0.6, -1, 0.2, 1, 0.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 9, da: 8, a: 100, irregolarita: 30 }],
  },
  'Strada ad arco': {
    ...lineaPiegata('Strada ad arco', 18, 112),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 11, da: 9, a: 100, irregolarita: 35 }],
  },
  'Strada in salita': {
    ...lineaPiegata('Strada in salita', 9, 30, fasce([1, -1, 0.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 7, da: 12, a: 100, irregolarita: 30 }],
  },
  'Strada a giro': {
    ...lineaPiegata('Strada a giro', 32, 322),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 18, da: 5, a: 100, irregolarita: 30 }],
  },
  Stradina: {
    ...lineaPiegata('Stradina', 4.5, 40, fasce([1, -0.5, 1])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 3, da: 25, a: 100, irregolarita: 30 }],
  },

  // === 1 · Ghirlanda appesa: il nastro pende ad arco, le rosette pendono giù su gambetti lunghi.
  'Ghirlanda appesa': nastro('Ghirlanda appesa', {
    strada: 'Strada ad arco',
    verso: -58,
    pieghe: 10,
    grandezza: { fisso: 0.55, caso: 0.07 },
    quali: MORBIDE,
    entroMm: 8,
    margineMm: 4,
    poi: [
      // Il fiore principale: a metà arco, più grande, su un gambo più lungo.
      {
        nome: 'fiore grande',
        dove: { parte: 'continua', etichetta: 'gemma', quali: [5, 6] },
        cosa: { caso: [['Germoglio a rosetta', 1], [null, 1]] },
        come: { continuita: 'spigolo', rispettoA: 'foglio', angolo: { fisso: -90, caso: 20 } },
        ritocchi: { 'oggetto/grandezza': 1.35 },
      },
      // Altri due o tre, giù, rispetto al foglio, con un po' di gioco: pendono.
      fiori(conNiente(GERMOGLI, 1.5), { continuita: 'spigolo', rispettoA: 'foglio', angolo: { fisso: -90, caso: 30 } }, {
        ogni: 4,
        da: 2,
      }),
    ],
    tentativi: 30,
  }),

  // === 2 · Gambo che sboccia: il nastro sale come un gambo e in cima si apre in 3 o 4 giri
  // grandi del suo stesso nastro, staccati dal centro. Una o due rosette di lato.
  Cuore: {
    tipo: 'linea',
    nome: 'Cuore',
    punti: [{ x: 0, y: 0 }, { x: 1, y: 0 }],
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [
      {
        etichetta: 'petalo',
        quante: { fisso: 3.6, caso: 0.5, intero: true },
        da: 100,
        a: 100,
        direzione: { posizione: [[0, -110], [1, 110]], caso: 10 },
      },
    ],
  },
  'Gambo che sboccia': nastro('Gambo che sboccia', {
    strada: 'Strada in salita',
    verso: 90,
    pieghe: 7,
    grandezza: { fisso: 0.5, caso: 0.08 },
    quali: MORBIDE,
    entroMm: 7,
    margineMm: 3,
    coda: false,
    poi: [
      // Un collo quasi dritto stacca il fiore dal gambo, così le pieghe piccole non tornano sulle grandi.
      {
        nome: 'collo',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Collo',
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.4, caso: 0.4 }, 'oggetto/specchiato': A_CASO },
      },
      { nome: 'cuore', dove: { parte: 'collo', etichetta: 'fine' }, cosa: 'Cuore' },
      {
        nome: 'petali',
        dove: { parte: 'cuore', etichetta: 'petalo' },
        // Solo gli occhielli: giri che tornano vicino a dove sono partiti, come i giri di un fiocco.
        cosa: A_CASO_TRA(OCCHIELLI),
        come: { continuita: 'spigolo', stacco: true, distanza: { fisso: 3.4, caso: 0.6 }, angolo: { fisso: 0, caso: 16 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.6, caso: 0.08 }, 'oggetto/specchiato': A_CASO },
      },
      // La testa è il fiore: di lato al massimo una rosetta, e non sempre.
      {
        nome: 'fiori',
        dove: { parte: 'continua', etichetta: 'gemma', quali: [3] },
        cosa: conNiente([['Germoglio a rosetta', 1]], 1.5),
        come: { continuita: 'spigolo', angolo: { fisso: 0, caso: 120 } },
        ritocchi: { 'oggetto/grandezza': 0.85 },
      },
    ],
    tentativi: 30,
  }),

  // === 3 · Germogli: un nastro lungo protagonista; di lato, poche rosette su gambetti lunghi.
  Germogli: nastro('Germogli', {
    strada: 'Strada dritta',
    verso: 20,
    pieghe: 12,
    grandezza: { fisso: 0.62, caso: 0.08 },
    quali: MORBIDE,
    entroMm: 8,
    margineMm: 4,
    poi: [
      // Una gemma ogni quattro, e non sempre: al massimo tre o quattro fiori.
      fiori(conNiente(GERMOGLI, 1), { continuita: 'spigolo', angolo: { fisso: 90, caso: 150 } }, { ogni: 5, da: 3 }),
    ],
    tentativi: 30,
  }),

  // === 4 · Nastro di nastri: dalle gemme spuntano nastri piccoli e morbidi, ognuno con la sua rosetta.
  Nastrino: nastro('Nastrino', {
    strada: 'Stradina',
    verso: 0,
    pieghe: 3,
    grandezza: { fisso: 0.75, caso: 0.1 },
    // Il nastrino solo con occhielli e senza punte: piccolo, gli angoli sembrerebbero squadrati.
    quali: A_CASO_TRA(OCCHIELLI.map(gemma)),
    punte: 0,
    entroMm: 7,
    margineMm: 4,
    coda: false,
    poi: [
      {
        nome: 'testa',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: { caso: [['Testa rosetta', 2], [null, 1]] },
        come: { stacco: true, distanza: 2 },
        ritocchi: { 'oggetto/grandezza': { fisso: 1.4, caso: 0.2 } },
      },
    ],
  }),
  'Nastro di nastri': nastro('Nastro di nastri', {
    strada: 'Strada larga',
    verso: 10,
    pieghe: 9,
    grandezza: { fisso: 0.7, caso: 0.1 },
    quali: MORBIDE,
    entroMm: 8,
    margineMm: 4,
    poi: [
      {
        ...fiori(conNiente([['Nastrino', 1]], 2), { continuita: 'spigolo', angolo: { fisso: 90, caso: 150 } }),
        // Qui non 1:1: il nastro piccolo è due terzi del grande.
        ritocchi: { 'oggetto/grandezza': { fisso: 0.66, caso: 0.08 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    tentativi: 30,
  }),

  // === 5 · Corona di nastro: la strada è un giro quasi chiuso, largo; poche rosette verso fuori.
  'Corona di nastro': nastro('Corona di nastro', {
    strada: 'Strada a giro',
    verso: 0,
    pieghe: 18,
    grandezza: { fisso: 0.4, caso: 0.04 },
    quali: MORBIDE,
    entroMm: 6,
    margineMm: 3.6,
    poi: [
      // La gemma guarda di lato rispetto al nastro; sul giro che gira a sinistra, "fuori" è a destra.
      fiori(conNiente(GERMOGLI, 1), { continuita: 'spigolo', angolo: { fisso: -90, caso: 60 } }, { ogni: 6, da: 3 }, {
        'oggetto/grandezza': 0.9,
      }),
    ],
    tentativi: 30,
  }),

  // === 6 · Fiori sulle pieghe: niente gambetti, le rosette galleggiano staccate vicino alle pieghe.
  'Fiori sulle pieghe': nastro('Fiori sulle pieghe', {
    strada: 'Strada dritta',
    verso: 20,
    pieghe: 12,
    grandezza: { fisso: 0.68, caso: 0.08 },
    quali: MORBIDE,
    entroMm: 8,
    margineMm: 4,
    poi: [
      fiori(
        conNiente([['Testa rosetta', 1]], 1.3),
        { stacco: true, distanza: { fisso: 7, caso: 2 }, angolo: { fisso: 90, caso: 150 } },
        undefined,
        { 'oggetto/grandezza': { fisso: 1.6, caso: 0.35 } },
      ),
    ],
    tentativi: 30,
  }),
};
