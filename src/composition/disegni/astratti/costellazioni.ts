/**
 * CAMPI E COSTELLAZIONI: composizioni senza terra e senza stelo. Ricordano i
 * fiori solo per il gesto (corone, scoppi, riccioli, ventagli), sparsi su un
 * campo, attorno a un vuoto o in costellazione.
 *
 * Ogni composizione è una regola: semi diversi = composizioni diverse della
 * stessa famiglia. Tutto 1:1 (nessuna grandezza): le cose piccole sono fatte
 * con linee corte, le grandi con linee lunghe.
 */

import { fasce, grafico, type Libreria, type Linea, type Oggetto } from '../../../core/grammatica';
import { PEZZI, lineaPiegata } from '../pezzi';

/** Una linea che non lascia segno: serve solo a portare aperture. */
const vuota = (nome: string, punti: Array<[number, number]>, aperture: Linea['aperture']): Linea => ({
  tipo: 'linea',
  nome,
  penna: { penna: 'nessuna' },
  forma: { punti: punti.map(([x, y]) => ({ x, y })) },
  inizio: false,
  fine: false,
  aperture,
});

const con = <T extends object>(x: T, etichetta: string): T & { etichette: string[] } => ({ ...x, etichette: [etichetta] });

/** Una corona fatta di `gesto` staccati attorno a un puntino. */
const corona = (nome: string, gesto: string, quante: number, casoQuante: number, distanza: number, lunga: number, casoLunga: number, gradi: number): Oggetto =>
  con(
    {
      tipo: 'oggetto',
      nome,
      parti: [
        {
          id: 'puntino',
          oggetto: 'Puntino',
          ritocchi: {
            'aperture/corona/quante': { fisso: quante, caso: casoQuante, intero: true },
            'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 8 },
          },
        },
      ],
      regole: [
        {
          nome: 'raggi',
          dove: { parte: 'puntino', etichetta: 'corona' },
          cosa: { caso: [[gesto, 8], [null, 1]] },
          come: { stacco: true, distanza: { fisso: distanza, caso: distanza * 0.3 } },
          ritocchi: {
            'passaggi/allunga/di': { fisso: lunga, caso: casoLunga },
            'passaggi/piega/gradi': { fisso: gradi, caso: 25 },
          },
        },
      ],
    } as Oggetto,
    'stella',
  );

/** Una riga del campo: poche celle sparse su tutta la riga e una macchia fitta tra `da` e `a` (%). */
const rigaConMacchia = (nome: string, da: number, a: number): Libreria => ({
  [`${nome} (linea)`]: vuota(`${nome} (linea)`, [[0, 0], [130, 0]], [
    { etichetta: 'cella', quante: { fisso: 3, caso: 2, intero: true }, da: 0, a: 100, irregolarita: 80, direzione: { fisso: 90, caso: 40 } },
    { etichetta: 'cella', quante: { fisso: Math.max(1, Math.round((a - da) / 8)), caso: 1, intero: true }, da, a, irregolarita: 70, direzione: { fisso: 90, caso: 40 } },
  ]),
  [nome]: {
    tipo: 'oggetto',
    nome,
    parti: [{ id: 'riga', oggetto: `${nome} (linea)` }],
    regole: [
      {
        nome: 'celle',
        dove: { parte: 'riga', etichetta: 'cella' },
        cosa: { ordine: [[0, 'Cella sinistra'], [0.34, 'Cella centro'], [0.67, 'Cella destra']] },
      },
    ],
  },
});

export const COSTELLAZIONI: Libreria = {
  ...PEZZI,

  // --- Gesti (linee corte) ---------------------------------------------------
  Tacca: lineaPiegata('Tacca', 0.5, 0),
  Arco: lineaPiegata('Arco', 0.6, 70),
  Virgola: lineaPiegata('Virgola', 0.7, 160, fasce([0.2, 0.5, 1.2, 2.2])),
  Occhiello: lineaPiegata('Occhiello', 1.2, 330, fasce([0.2, 0.6, 1.2, 1.3, 1.2, 1.4, 1.8])),
  Ricciolo: lineaPiegata('Ricciolo', 1.4, 520, fasce([0.1, 0.25, 0.5, 0.8, 1.2, 1.8, 2.6])),
  Onda: lineaPiegata('Onda', 1, 60, fasce([1, -1, 1, -1])),

  // Corone diverse in tre taglie (linee corte, medie, lunghe; nessuna grandezza):
  // raggi dritti, archi, virgole, occhielli.
  'Corona di tacche': corona('Corona di tacche', 'Tacca', 9, 4, 1.2, 0.5, 0.25, 0),
  'Corona di archi': corona('Corona di archi', 'Arco', 6, 2, 1.5, 0.5, 0.2, 60),
  'Corona di virgole': corona('Corona di virgole', 'Virgola', 5, 2, 1.4, 0.5, 0.2, 150),
  'Corona di occhielli': corona('Corona di occhielli', 'Occhiello', 4, 2, 1.6, 0.7, 0.25, 320),
  'Corona media di tacche': corona('Corona media di tacche', 'Tacca', 11, 4, 2.5, 1.4, 0.4, 0),
  'Corona media di archi': corona('Corona media di archi', 'Arco', 7, 2, 3, 1.3, 0.3, 50),
  'Corona media di occhielli': corona('Corona media di occhielli', 'Occhiello', 5, 1, 3, 1.4, 0.3, 320),
  'Corona grande di tacche': corona('Corona grande di tacche', 'Tacca', 13, 4, 4, 2.8, 0.8, 0),
  'Corona grande di archi': corona('Corona grande di archi', 'Arco', 8, 2, 5, 2.6, 0.6, 40),
  'Corona grande di virgole': corona('Corona grande di virgole', 'Virgola', 6, 2, 4.5, 2.2, 0.5, 120),
  'Puntino solo': con({ ...(PEZZI.Puntino as Linea), nome: 'Puntino solo', aperture: [] }, 'stella'),

  // Una stella: una corona scelta a caso pesato.
  Stella: {
    tipo: 'oggetto',
    nome: 'Stella',
    parti: [{ id: 'qui', oggetto: 'Punto vuoto' }],
    regole: [
      {
        nome: 'corona',
        dove: { parte: 'qui', etichetta: 'qui' },
        cosa: {
          caso: [
            ['Corona di tacche', 3],
            ['Corona di archi', 2],
            ['Corona di virgole', 2],
            ['Corona di occhielli', 2],
            ['Corona media di tacche', 3],
            ['Corona media di archi', 2],
            ['Corona media di occhielli', 2],
            ['Corona grande di tacche', 2],
            ['Corona grande di archi', 1],
            ['Corona grande di virgole', 1],
            ['Puntino solo', 1],
          ],
        },
      },
    ],
  },
  'Punto vuoto': vuota('Punto vuoto', [[0, 0], [0.3, 0]], [{ etichetta: 'qui', quante: 1, da: 50, a: 50, direzione: 0 }]),

  // Salto: un tratto invisibile che porta una stella lontano dall'asse.
  Salto: {
    ...lineaPiegata('Salto', 2.5, 0),
    penna: { penna: 'nessuna' },
  },
  // Filo: un tratto visibile, lungo e appena curvo, che lega una stella all'altra.
  Filo: lineaPiegata('Filo', 2.2, 0),
  // Coppia: due stelle legate da un filo che non le tocca (staccato ai due capi).
  Coppia: {
    tipo: 'oggetto',
    nome: 'Coppia',
    parti: [{ id: 'filo', oggetto: 'Filo', ritocchi: { 'passaggi/allunga/di': { fisso: 2.2, caso: 0.8 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } } }],
    regole: [
      { nome: 'prima', dove: { parte: 'filo', etichetta: 'inizio' }, cosa: 'Stella', come: { stacco: true, distanza: 1.5 } },
      { nome: 'seconda', dove: { parte: 'filo', etichetta: 'fine' }, cosa: 'Stella', come: { stacco: true, distanza: 1.5 } },
    ],
  },

  'Asse della costellazione': vuota('Asse della costellazione', [[0, 0], [130, 0]], [
    {
      etichetta: 'astro',
      quante: { fisso: 18, caso: 3, intero: true },
      da: 0,
      a: 100,
      irregolarita: 70,
      direzione: { turno: [90, -90], caso: 50 },
    },
  ]),

  // 1 · Costellazione: stelle con corone tutte diverse, lanciate a distanza a caso da un asse
  // invisibile, tengono le distanze (non si toccano); una su quattro è legata da un filo.
  Costellazione: {
    tipo: 'oggetto',
    nome: 'Costellazione',
    parti: [{ id: 'asse', oggetto: 'Asse della costellazione' }],
    regole: [
      {
        nome: 'lancio',
        dove: { parte: 'asse', etichetta: 'astro' },
        cosa: 'Salto',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2.6, caso: 2.4 },
        },
      },
      {
        nome: 'stelle',
        dove: { parte: 'lancio', etichetta: 'fine' },
        cosa: { caso: [['Stella', 4], ['Coppia', 1]] },
        come: { stacco: true, distanza: 0, angolo: { fisso: 0, caso: 180 } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'stella', margine: 2, tentativi: 40 } }],
  },

  // --- 2 · Campo a griglia ---------------------------------------------------
  // Una riga invisibile di celle irregolari; il gesto è scelto a caso pesato, ma i pesi
  // cambiano per ordine da sinistra a destra (bande), e la lunghezza segue un grafico.
  'Cella sinistra': con(
    {
      tipo: 'oggetto',
      nome: 'Cella sinistra',
      parti: [{ id: 'qui', oggetto: 'Punto vuoto' }],
      regole: [{ nome: 'g', dove: { parte: 'qui', etichetta: 'qui' }, cosa: { caso: [['Corona di tacche', 4], ['Tacca', 3], ['Arco', 1], [null, 1]] } }],
    } as Oggetto,
    'cella',
  ),
  'Cella centro': con(
    {
      tipo: 'oggetto',
      nome: 'Cella centro',
      parti: [{ id: 'qui', oggetto: 'Punto vuoto' }],
      regole: [{ nome: 'g', dove: { parte: 'qui', etichetta: 'qui' }, cosa: { caso: [['Corona di archi', 3], ['Virgola', 3], ['Onda', 2], [null, 1]] } }],
    } as Oggetto,
    'cella',
  ),
  'Cella destra': con(
    {
      tipo: 'oggetto',
      nome: 'Cella destra',
      parti: [{ id: 'qui', oggetto: 'Punto vuoto' }],
      regole: [{ nome: 'g', dove: { parte: 'qui', etichetta: 'qui' }, cosa: { caso: [['Ricciolo', 3], ['Corona di occhielli', 3], ['Occhiello', 2], ['Virgola', 1], [null, 1]] } }],
    } as Oggetto,
    'cella',
  ),
  // Righe con la densità a macchie: le celle si ammassano in un tratto della riga e lasciano vuoto il resto.
  // Tre righe, ognuna con una macchia fitta in un tratto diverso (e poche celle sparse altrove).
  ...rigaConMacchia('Riga fitta a sinistra', 0, 40),
  ...rigaConMacchia('Riga fitta al centro', 35, 70),
  ...rigaConMacchia('Riga fitta a destra', 60, 100),
  ...rigaConMacchia('Riga quasi vuota', 45, 50),
  'Colonna del campo': vuota('Colonna del campo', [[0, 0], [0, -100]], [
    { etichetta: 'riga', quante: { fisso: 8, caso: 1, intero: true }, da: 0, a: 100, irregolarita: 60, direzione: { fisso: 90, caso: 4 } },
  ]),
  // 2 · Campo: righe irregolari una sotto l'altra; da sinistra a destra i gesti passano
  // da tacche a archi e onde a riccioli e occhielli. Ogni riga scivola un po' di lato.
  Campo: {
    tipo: 'oggetto',
    nome: 'Campo',
    parti: [{ id: 'colonna', oggetto: 'Colonna del campo' }],
    regole: [
      {
        nome: 'righe',
        dove: { parte: 'colonna', etichetta: 'riga' },
        cosa: {
          caso: [
            ['Riga fitta a sinistra', 2],
            ['Riga fitta al centro', 2],
            ['Riga fitta a destra', 2],
            ['Riga quasi vuota', 1],
          ],
        },
        come: { rispettoA: 'foglio', angolo: { fisso: 0, caso: 4 }, distanza: { fisso: 0, caso: 6 }, stacco: true },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'cella', margine: 0.8, tentativi: 12 } }],
  },

  // --- 3 · Vortice -----------------------------------------------------------
  // Una spirale invisibile che parte lontano dal centro (il centro resta vuoto) e si apre;
  // lungo la spirale gesti che guardano in fuori, sempre più lunghi verso l'esterno.
  'Spirale vuota': {
    ...lineaPiegata('Spirale vuota', 32, 900, fasce([2.6, 2, 1.5, 1.2, 1, 0.85, 0.75, 0.65])),
    penna: { penna: 'nessuna' },
    inizio: false,
    fine: false,
    aperture: [
      { etichetta: 'gesto', quante: { fisso: 44, caso: 8, intero: true }, da: 18, a: 100, irregolarita: 45, direzione: { fisso: -22, caso: 10 } },
    ],
  },
  Vortice: {
    tipo: 'oggetto',
    nome: 'Vortice',
    parti: [{ id: 'spirale', oggetto: 'Spirale vuota', ritocchi: { 'passaggi/piega/gradi': { fisso: 820, caso: 160 } } }],
    regole: [
      {
        nome: 'gesti',
        dove: { parte: 'spirale', etichetta: 'gesto' },
        cosa: { caso: [['Arco', 3], ['Virgola', 3], ['Ricciolo', 2], ['Onda', 2], ['Tacca', 2], ['Occhiello', 1]] },
        come: { stacco: true, distanza: { fisso: 1.5, caso: 0.8 } },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 0.6], [1, 2.1]]), caso: 0.2 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 2]] },
        },
      },
    ],
  },

  // --- 4 · Seme che esplode --------------------------------------------------
  // Un nodo da cui partono raggi di lunghezza a caso; in punta a ogni raggio un secondo
  // scoppio, staccato, di trattini più corti a ventaglio (esplode una volta sola).
  'Nodo di scoppio': vuota('Nodo di scoppio', [[0, 0], [0.3, 0]], [
    { etichetta: 'scoppio', quante: { fisso: 4, caso: 1.4, intero: true }, da: 50, a: 50, direzione: { ordine: grafico([[0, -60], [1, 60]]), caso: 12 } },
  ]),
  Scoppietto: con(
    {
      tipo: 'oggetto',
      nome: 'Scoppietto',
      parti: [{ id: 'nodo', oggetto: 'Nodo di scoppio' }],
      regole: [
        {
          nome: 'schegge',
          dove: { parte: 'nodo', etichetta: 'scoppio' },
          cosa: { caso: [['Tacca', 4], ['Arco', 2], ['Virgola', 1]] },
          come: { stacco: true, distanza: { fisso: 1.8, caso: 0.6 } },
          ritocchi: { 'passaggi/allunga/di': { fisso: 0.55, caso: 0.25 }, 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
        },
      ],
    } as Oggetto,
    'scoppio',
  ),
  Raggio: lineaPiegata('Raggio', 2, 0, fasce([0.3, 1, 1.4])),
  'Cuore del seme': {
    ...(PEZZI.Puntino as Linea),
    nome: 'Cuore del seme',
    aperture: [
      {
        etichetta: 'corona',
        quante: { fisso: 11, caso: 4, intero: true },
        da: 50,
        a: 50,
        direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 10 },
      },
    ],
  },
  'Seme che esplode': {
    tipo: 'oggetto',
    nome: 'Seme che esplode',
    parti: [{ id: 'cuore', oggetto: 'Cuore del seme' }],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'cuore', etichetta: 'corona' },
        cosa: { caso: [['Raggio', 6], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 2.5, caso: 1 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2.8, caso: 2.2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 50 },
        },
      },
      {
        nome: 'scoppi',
        dove: { parte: 'raggi', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 5], ['Corona di tacche', 2], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 1.2, caso: 0.4 } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'scoppio', margine: 0.8, tentativi: 20 } }],
  },

  // --- 5 · Vortice a bracci ----------------------------------------------------
  // Da un centro vuoto partono 2–4 bracci (numero a caso): ogni braccio è UNA linea lunga
  // disegnata che gira tutta dalla stessa parte (più stretta vicino al centro, più aperta
  // fuori); sopra ha pochi gesti attaccati che guardano in fuori, più lunghi verso la punta.
  'Centro dei bracci': vuota('Centro dei bracci', [[0, 0], [0.3, 0]], [
    {
      etichetta: 'braccio',
      quante: { fisso: 3, caso: 1.4, intero: true },
      da: 50,
      a: 50,
      direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 15 },
    },
  ]),
  'Spirale del braccio': {
    ...lineaPiegata('Spirale del braccio', 20, 300, fasce([2.4, 1.5, 0.95, 0.6, 0.4, 0.3])),
    inizio: false,
    fine: false,
    aperture: [
      { etichetta: 'gesto', quante: { fisso: 6, caso: 1.5, intero: true }, da: 28, a: 96, irregolarita: 35, direzione: { fisso: -55, caso: 15 } },
    ],
  },
  Braccio: {
    tipo: 'oggetto',
    nome: 'Braccio',
    parti: [{ id: 'spirale', oggetto: 'Spirale del braccio', ritocchi: { 'passaggi/allunga/di': { fisso: 17, caso: 3 }, 'passaggi/piega/gradi': { fisso: 260, caso: 50 } } }],
    regole: [
      {
        nome: 'gesti',
        dove: { parte: 'spirale', etichetta: 'gesto' },
        cosa: { caso: [['Ricciolo', 3], ['Virgola', 3], ['Arco', 2], ['Occhiello', 1], [null, 1]] },
        come: { distanza: 0 },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 1.1], [1, 2.4]]), caso: 0.3 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 3]] },
        },
      },
    ],
  },
  'Vortice a bracci': {
    tipo: 'oggetto',
    nome: 'Vortice a bracci',
    parti: [{ id: 'centro', oggetto: 'Centro dei bracci' }],
    regole: [
      {
        nome: 'bracci',
        dove: { parte: 'centro', etichetta: 'braccio' },
        cosa: 'Braccio',
        come: { stacco: true, distanza: { fisso: 7, caso: 2 } },
      },
    ],
  },

  // --- 6 · Pioggia di semi -------------------------------------------------------
  // Da un punto in alto partono traiettorie invisibili a ventaglio verso il basso, di
  // lunghezza a caso; lungo ognuna cadono gesti: fitti e corti vicino al punto, radi e
  // lunghi lontano (tre gruppi di aperture sempre più radi, lunghezza per ordine).
  Traiettoria: {
    ...lineaPiegata('Traiettoria', 9, 0),
    penna: { penna: 'nessuna' },
    inizio: false,
    fine: false,
    aperture: [
      { etichetta: 'seme', quante: { fisso: 3, caso: 1, intero: true }, da: 10, a: 32, irregolarita: 60, direzione: { fisso: 0, caso: 60 } },
      { etichetta: 'seme', quante: { fisso: 2, caso: 1, intero: true }, da: 38, a: 66, irregolarita: 60, direzione: { fisso: 0, caso: 70 } },
      { etichetta: 'seme', quante: 1, da: 75, a: 100, irregolarita: 60, direzione: { fisso: 0, caso: 80 } },
    ],
  },
  Scia: {
    tipo: 'oggetto',
    nome: 'Scia',
    parti: [{ id: 'via', oggetto: 'Traiettoria', ritocchi: { 'passaggi/allunga/di': { fisso: 8, caso: 3.5 }, 'passaggi/piega/gradi': { fisso: 0, caso: 45 } } }],
    regole: [
      {
        nome: 'semi',
        dove: { parte: 'via', etichetta: 'seme' },
        cosa: { caso: [['Tacca', 3], ['Virgola', 3], ['Arco', 2], ['Occhiello', 2], ['Ricciolo', 1], [null, 1]] },
        come: { stacco: true, distanza: 0 },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 0.3], [1, 1.9]]), caso: 0.15 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },
  'Bocca della pioggia': vuota('Bocca della pioggia', [[0, 0], [0.3, 0]], [
    {
      etichetta: 'scia',
      quante: { fisso: 8, caso: 2, intero: true },
      da: 50,
      a: 50,
      direzione: { ordine: grafico([[0, -150], [1, -30]]), caso: 8 },
    },
  ]),
  'Pioggia di semi': {
    tipo: 'oggetto',
    nome: 'Pioggia di semi',
    parti: [{ id: 'bocca', oggetto: 'Bocca della pioggia' }],
    regole: [
      {
        nome: 'scie',
        dove: { parte: 'bocca', etichetta: 'scia' },
        cosa: 'Scia',
        come: { stacco: true, distanza: 6 },
      },
    ],
  },
};
