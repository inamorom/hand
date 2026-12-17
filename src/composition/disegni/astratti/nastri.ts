/**
 * Fiori fatti col nastro, e campi di fiori-nastro (composizioni astratte, giro 1).
 *
 * Il materiale è il nastro di Gio (foto 23.14_#2): le pieghe ricalcate pezzo per
 * pezzo in `nastro.ts` (occhielli e gomiti, coi loro grafici "dove gira"),
 * importate e mai cambiate. Qui le pieghe si scelgono a caso (la regola di Gio:
 * "l'ordine delle piegature in realtà è randomico") e si accorciano con
 * "allunga": il gesto resta quello di Gio, solo più piccolo o più grande. Nessuna
 * "grandezza" è scritta: tutto è 1:1, le misure cambiano solo con "allunga" e
 * "distanza".
 *
 * La regola di Gio sul nastro (#74): "non si intersecano le linee molto. C'è una
 * spazialità, una sorta di offset tra le linee ben ragionato". Per questo le
 * corone hanno poche aperture e i petali-nastro sono corti, e i campi usano
 * "non si toccano".
 */

import { grafico, type Libreria, type Linea, type Scelta } from '../../../core/grammatica';
import { NASTRO } from '../nastro';
import { PEZZI, lineaPiegata } from '../pezzi';

// Le pieghe ricalcate sulla foto, con un peso: gli occhielli tondi un po' più spesso.
const PIEGHE: Array<[string, number]> = [
  ['Occhiello 1 (ricalco)', 3],
  ['Occhiello 2 (ricalco)', 3],
  ['Occhiello 3 (ricalco)', 2],
  ['Occhiello 4 (ricalco)', 2],
  ['Gomito 5 (ricalco)', 2],
  ['Gomito 6 (ricalco)', 1],
  ['Gomito 7 (ricalco)', 2],
  ['Gomito 8 (ricalco)', 2],
  ['Occhiello 9 (ricalco)', 2],
];
// Per i petali le pieghe che girano meno di un giro e mezzo: restano aperte, non fanno groviglio.
const APERTE: Array<[string, number]> = [
  ['Occhiello 1 (ricalco)', 3],
  ['Gomito 5 (ricalco)', 2],
  ['Gomito 7 (ricalco)', 2],
  ['Gomito 8 (ricalco)', 2],
];
const piega = (vuote = 0): Scelta<string | null> => ({ caso: [...PIEGHE, ...(vuote ? ([[null, vuote]] as Array<[null, number]>) : [])] });
const petalo = (vuote = 0): Scelta<string | null> => ({ caso: [...APERTE, ...(vuote ? ([[null, vuote]] as Array<[null, number]>) : [])] });

// Il verso del giro: metà a sinistra, metà a destra.
const VERSO = { caso: [[true, 1], [false, 1]] };
// Un giro tutto intorno, come la corona del puntino.
const ATTORNO = (caso: number) => ({ ordine: grafico([[0, 0], [1, 360]]), anello: true, caso });

// Una piega del nastro con una gemma a metà: un'apertura in più da cui può nascere qualcosa.
const conGemma = (nome: string): Linea => ({
  ...(NASTRO[nome] as Linea),
  nome: `${nome} con gemma`,
  aperture: [{ etichetta: 'gemma', quante: 1, da: 45, a: 45, direzione: 90 }],
});
const GEMMATE: Array<[string, number]> = PIEGHE.map(([n, peso]) => [`${n} con gemma`, peso]);

export const NASTRI: Libreria = {
  ...PEZZI,
  ...NASTRO,
  ...Object.fromEntries(PIEGHE.map(([n]) => [`${n} con gemma`, conGemma(n)])),

  // --- Pezzi nuovi, piccoli ---------------------------------------------------
  // Collo: il tratto quasi dritto tra l'ultima piega e la corona.
  Collo: lineaPiegata('Collo', 1.2, 0),
  // Gambo nascosto: porta una corona lontano senza lasciare segno.
  'Gambo nascosto': { ...lineaPiegata('Gambo nascosto', 3, 0), penna: { penna: 'nessuna' } },
  // Braccio: un tratto che esce quasi dritto, con l'attacco del nastro (l'ingresso ricalcato).
  Braccio: lineaPiegata('Braccio', 1, 30, grafico([[0, 0.2], [0.5, 1], [1, 1.6]])),
  // Tratto: il pezzo quasi dritto tra due pieghe. È lui che fa avanzare il nastro e tiene
  // le pieghe a distanza l'una dall'altra (l'"offset ben ragionato" di Gio).
  Tratto: lineaPiegata('Tratto', 1.8, 0, grafico([[0, 1], [0.5, -0.4], [1, 1]])),
  // Passo di nastro: un tratto e, in fondo, una piega scelta a caso. Si ripete a catena.
  'Passo di nastro': {
    tipo: 'oggetto',
    nome: 'Passo di nastro',
    parti: [{ id: 'tratto', oggetto: 'Tratto', ritocchi: { 'passaggi/allunga/di': { fisso: 1.8, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'tratto', etichetta: 'fine' },
        cosa: piega(),
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 0.8 }, 'oggetto/specchiato': VERSO },
      },
    ],
  },
  // Lo stesso passo, con la piega che porta una gemma.
  'Passo con gemma': {
    tipo: 'oggetto',
    nome: 'Passo con gemma',
    parti: [{ id: 'tratto', oggetto: 'Tratto', ritocchi: { 'passaggi/allunga/di': { fisso: 1.5, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'tratto', etichetta: 'fine' },
        cosa: { caso: GEMMATE },
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.6, caso: 1 }, 'oggetto/specchiato': VERSO },
      },
    ],
  },
  // Puntolino: il puntino da solo, senza corona.
  Puntolino: {
    tipo: 'oggetto',
    nome: 'Puntolino',
    parti: [{ id: 'p', oggetto: 'Puntino', ritocchi: { 'aperture/corona/quante': 0 } }],
    regole: [],
  },

  // --- La corona di petali-nastro ------------------------------------------------
  // Un puntino, uno spazio vuoto, 4–6 petali: ogni petalo è una piega aperta del nastro,
  // accorciata; qualche apertura resta vuota.
  'Corona di petali': {
    tipo: 'oggetto',
    nome: 'Corona di petali',
    etichette: ['testa'],
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 5, caso: 1.4, intero: true },
          'aperture/corona/direzione': ATTORNO(10),
        },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: petalo(1),
        come: { stacco: true, distanza: { fisso: 3, caso: 0.6 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2.6, caso: 1, tendenza: -0.2 },
          'oggetto/specchiato': VERSO,
        },
      },
    ],
  },

  // --- 1 · Nastro che fiorisce ------------------------------------------------
  // Uno stelo che sale facendo 3–5 pieghe del nastro scelte a caso (ogni giuntura tira un
  // po' verso l'alto), poi un collo, un puntino e una corona di petali-nastro.
  'Nastro che fiorisce': {
    tipo: 'oggetto',
    nome: 'Nastro che fiorisce',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 80, ritocchi: { 'passaggi/allunga/di': { fisso: 2.4, caso: 0.8 } } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo di nastro',
        volte: { fisso: 3, caso: 1.4, intero: true },
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0.7 } }] },
        ritocchi: {
          // Le pieghe si fanno più piccole salendo.
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 6], [1, 3.4]]), caso: 0.8 },
        },
      },
      {
        nome: 'collo',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Collo',
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0.8 } }] },
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.4, caso: 0.8 }, 'passaggi/piega/gradi': { fisso: 0, caso: 25 } },
      },
      {
        nome: 'corona',
        dove: { parte: 'collo', etichetta: 'fine' },
        cosa: 'Corona di petali',
        come: { stacco: true, distanza: 2.6 },
      },
    ],
  },

  // --- 2 · Scoppio annidato ---------------------------------------------------
  // Puntino → bracci che escono dritti e finiscono con una piega del nastro → in fondo a ognuno
  // un puntino con un ventaglio di pieghe corte → in fondo a quelle, a volte, un puntino solo.
  // Tre livelli, tre misure scritte (non "grandezza"). I ventagli non si toccano.
  Scoppietto: {
    tipo: 'oggetto',
    nome: 'Scoppietto',
    etichette: ['testa'],
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 3, caso: 1.4, intero: true },
          // Un ventaglio che guarda avanti, non una corona intera.
          'aperture/corona/direzione': { ordine: grafico([[0, -60], [1, 60]]), caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'viticci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: petalo(),
        come: { stacco: true, distanza: 1.8 },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.5, caso: 0.4 },
          'oggetto/specchiato': VERSO,
        },
      },
      {
        nome: 'semi',
        dove: { parte: 'viticci', etichetta: 'fine' },
        cosa: { caso: [['Puntolino', 1], [null, 1]] },
        come: { stacco: true, distanza: 1.4 },
      },
    ],
  },
  'Braccio con scoppietto': {
    tipo: 'oggetto',
    nome: 'Braccio con scoppietto',
    parti: [
      {
        id: 'braccio',
        oggetto: 'Braccio',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.6, caso: 0.6 },
          'passaggi/piega/gradi': { fisso: 0, caso: 40 },
        },
      },
    ],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'braccio', etichetta: 'fine' },
        cosa: piega(1),
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.2, caso: 0.5 }, 'oggetto/specchiato': VERSO },
      },
      // Lo scoppietto guarda sempre in fuori, nella direzione del braccio.
      {
        nome: 'scoppietto',
        dove: { parte: 'piega', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 4], ['Puntolino', 1]] },
        come: { stacco: true, distanza: 2.2, rispettoA: 'oggetto', angolo: { fisso: 0, caso: 25 } },
      },
      {
        nome: 'scoppietto senza piega',
        dove: { parte: 'braccio', etichetta: 'fine' },
        cosa: 'Scoppietto',
        come: { stacco: true, distanza: 2.2 },
      },
    ],
  },
  'Scoppio annidato': {
    tipo: 'oggetto',
    nome: 'Scoppio annidato',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 7, caso: 1.5, intero: true },
          'aperture/corona/direzione': ATTORNO(14),
        },
      },
    ],
    regole: [
      {
        nome: 'bracci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Braccio con scoppietto',
        come: { stacco: true, distanza: { fisso: 3.4, caso: 0.8 } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1.5, tentativi: 30 } }],
  },

  // --- 3 · Campo di corone ------------------------------------------------------
  // Una linea che non lascia segno porta 10–14 gambi nascosti, lunghi a caso; in cima a
  // ognuno una corona diversa (petali-nastro, scoppietto intero, puntino solo). Le corone
  // non si toccano: è il campo che tiene le distanze.
  Campo: {
    tipo: 'linea',
    nome: 'Campo',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 90, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'qui', quante: { fisso: 15, caso: 3, intero: true }, irregolarita: 50, direzione: { fisso: 90, caso: 28 } }],
  },
  'Scoppietto tondo': {
    tipo: 'oggetto',
    nome: 'Scoppietto tondo',
    etichette: ['testa'],
    parti: [
      {
        id: 's',
        oggetto: 'Scoppietto',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 6, caso: 1.5, intero: true },
          'parte/puntino/aperture/corona/direzione': ATTORNO(15),
        },
      },
    ],
    regole: [],
  },
  'Corona lontana': {
    tipo: 'oggetto',
    nome: 'Corona lontana',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo nascosto',
        ritocchi: { 'passaggi/allunga/di': { fisso: 4.5, caso: 3.8 }, 'passaggi/piega/gradi': { fisso: 0, caso: 40 } },
      },
    ],
    regole: [
      {
        nome: 'corona',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: [['Corona di petali', 4], ['Scoppietto tondo', 3], ['Puntolino', 1]] },
      },
    ],
  },
  // Lo stesso fiore del n. 1, più corto: due o tre pieghe soltanto.
  'Nastrino che fiorisce': {
    tipo: 'oggetto',
    nome: 'Nastrino che fiorisce',
    parti: [
      {
        id: 'f',
        oggetto: 'Nastro che fiorisce',
        // L'ingresso del fiore è girato di 80°: qui lo raddrizzo, il fiore sale dal campo.
        angolo: -80,
        ritocchi: {
          'regole/pieghe/volte': { fisso: 1, caso: 1.4, intero: true },
          'regole/pieghe/cosa/regole/piega/cosa/passaggi/allunga/di': { fisso: 2.2, caso: 0.5 },
        },
      },
    ],
    regole: [],
  },
  'Campo di corone': {
    tipo: 'oggetto',
    nome: 'Campo di corone',
    parti: [{ id: 'campo', oggetto: 'Campo' }],
    regole: [
      {
        nome: 'corone',
        dove: { parte: 'campo', etichetta: 'qui' },
        // Quasi tutte su un gambo che non si vede; qualcuna sale su un nastro, legata a terra.
        cosa: { caso: [['Corona lontana', 5], ['Nastrino che fiorisce', 1]] },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2.5, tentativi: 40 } }],
  },

  // --- 4 · Ghirlanda --------------------------------------------------------------
  // Il nastro va da sinistra a destra (6–8 pieghe a caso, sempre più piccole, il verso a fasce
  // come nel nastro di Gio); a metà di qualche piega c'è una gemma: da lì, su un gambo che non
  // si vede, una corona. Corone legate dal nastro; non si toccano.
  'Gemma in alto': {
    tipo: 'oggetto',
    nome: 'Gemma in alto',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo nascosto',
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 1.4 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
      },
    ],
    regole: [
      {
        nome: 'corona',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: [['Corona di petali', 3], ['Scoppietto tondo', 2]] },
      },
    ],
  },
  Ghirlanda: {
    tipo: 'oggetto',
    nome: 'Ghirlanda',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 20, ritocchi: { 'passaggi/allunga/di': 3 } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo con gemma',
        volte: { fisso: 6, caso: 1.4, intero: true },
        // Ogni giuntura tira verso destra: il nastro avanza, come nella foto.
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 0, forza: 0.75 } }] },
        ritocchi: {
          // Le pieghe si fanno più piccole verso destra, come nel nastro di Gio.
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 6], [1, 3.6]]), caso: 0.8 },
        },
      },
      {
        nome: 'coda',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 1 } },
      },
      {
        nome: 'corone',
        dove: { parte: 'pieghe', etichetta: 'gemma' },
        cosa: { caso: [['Gemma in alto', 1], [null, 1]] },
        // Le corone salgono sopra il nastro, più o meno dritte.
        come: { rispettoA: 'foglio', angolo: { fisso: 90, caso: 35 } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2, tentativi: 30 } }],
  },
};
