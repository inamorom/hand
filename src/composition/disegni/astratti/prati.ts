/**
 * PRATI ASTRATTI: una linea di terra che non lascia segno, tante aperture
 * irregolari, steli di altezze molto diverse che finiscono in gesti scelti a
 * caso pesato (corone piccole, occhielli, puntini staccati, spirali a spigolo,
 * riccioli, ciuffi). Niente fiori veri: solo il ritmo di un prato.
 *
 * Ogni composizione è una regola: semi diversi = prati diversi della stessa
 * famiglia. Tutto 1:1; dove una grandezza cambia è scritta come Valore e detta
 * nel commento.
 */

import { fasce, grafico, type Libreria, type Linea, type Oggetto } from '../../../core/grammatica';
import { PEZZI, lineaPiegata } from '../pezzi';

/** Una linea di terra senza inchiostro, lunga `mm`, con `quante` aperture irregolari che guardano in su. */
const terra = (nome: string, mm: number, quante: number, casoQuante: number, irregolarita = 80): Linea => ({
  tipo: 'linea',
  nome,
  penna: { penna: 'nessuna' },
  forma: {
    punti: [
      { x: 0, y: 0 },
      { x: mm, y: 0 },
    ],
  },
  inizio: false,
  fine: false,
  aperture: [
    {
      etichetta: 'cespo',
      quante: { fisso: quante, caso: casoQuante, intero: true },
      da: 0,
      a: 100,
      irregolarita,
      direzione: { fisso: 90, caso: 9 },
    },
  ],
});

/** Il prato di gesti con l'altezza degli steli presa da un grafico per ordine (il crinale). */
const crinale = (nome: string, punti: Array<[number, number]>): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [
    {
      id: 'prato',
      oggetto: 'Prato di gesti (base)',
      ritocchi: { 'regole/steli/cosa/parte/fusto/passaggi/allunga/di': { ordine: grafico(punti), caso: 1.2 } },
    },
  ],
  regole: [],
});

/** Uno stelo fatto di trattini legati a spigolo, sempre più corti; in cima un gesto a spigolo. */
function catenaASpigoli(nome: string, angolo: { turno: number[] }, casoAngolo: number): Oggetto {
  return {
    tipo: 'oggetto',
    nome,
    parti: [{ id: 'primo', oggetto: 'Tacca' }],
    regole: [
      {
        nome: 'su',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: 'Tacca',
        volte: 5,
        come: { continuita: 'spigolo', angolo: { ...angolo, caso: casoAngolo } },
        ritocchi: { 'passaggi/allunga/di': { ordine: grafico([[0, 1.3], [1, 0.45]]), caso: 0.2 } },
      },
      {
        nome: 'testa',
        dove: { parte: 'su', etichetta: 'fine', quali: 'ultima' },
        cosa: { caso: [['Spirale a spigolo', 3], ['Ciuffo', 2], ['Scintille', 2], [null, 1]] },
        come: { continuita: 'spigolo', angolo: { fisso: 0, caso: 50 } },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  };
}

const testa = <T extends object>(x: T): T & { etichette: string[] } => ({ ...x, etichette: ['testa'] });

export const PRATI: Libreria = {
  ...PEZZI,

  // --- Pezzi ---------------------------------------------------------------
  // Fusto: 10 mm che si allungano molto; piega piano, più in alto che in basso.
  Fusto: lineaPiegata('Fusto', 3, 0, fasce([0.2, 0.5, 0.9, 1.2, 1.5, 1.7])),
  // Tacca: un trattino dritto, il mattone delle spirali a spigolo.
  Tacca: lineaPiegata('Tacca', 1, 0),
  // Petalino: un raggio corto che gira appena.
  Petalino: lineaPiegata('Petalino', 0.8, 25, fasce([0, 0.4, 1.4, 2.2])),
  // Occhietto: lo stelo continua e si chiude in un giro piccolo, che stringe in punta.
  Occhietto: testa(lineaPiegata('Occhietto', 2.6, 340, fasce([0.15, 0.5, 1.1, 1.3, 1.2, 1.1, 1.3, 1.6, 1.9, 1.2]))),
  // Riccio: un giro e mezzo che si avvolge sempre più stretto.
  Riccio: testa(lineaPiegata('Riccio', 2.8, 560, fasce([0.1, 0.2, 0.35, 0.5, 0.7, 0.9, 1.2, 1.6, 2.1, 2.8]))),

  // Corona piccola: un puntino e un ventaglio di petalini staccati.
  Coroncina: testa({
    tipo: 'oggetto',
    nome: 'Coroncina',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 6, caso: 2, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -85], [1, 85]]), caso: 7 },
        },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Petalino',
        come: { stacco: true, distanza: { fisso: 1.4, caso: 0.4 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.75, caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 0, caso: 40 },
        },
      },
    ],
  }),

  // Scintille: dalla punta dello stelo, staccati e di lato, due–quattro trattini di 4–6 mm.
  // Il punto da cui escono non lascia segno; nessuno continua lo stelo (non sembrano uno stelo rotto).
  'Punto vuoto': {
    tipo: 'linea',
    nome: 'Punto vuoto',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 0.3, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'scintille', quante: 4, da: 50, a: 50, direzione: { turno: [-75, 75, -125, 125], caso: 12 } }],
  },
  Scintille: testa({
    tipo: 'oggetto',
    nome: 'Scintille',
    parti: [{ id: 'punto', oggetto: 'Punto vuoto', ritocchi: { 'aperture/scintille/quante': { fisso: 3, caso: 1.4, intero: true } } }],
    regole: [
      {
        nome: 'scintille',
        dove: { parte: 'punto', etichetta: 'scintille' },
        cosa: 'Tacca',
        come: { stacco: true, distanza: { fisso: 2.6, caso: 0.6 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.5, caso: 0.1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 25 } },
      },
    ],
  }),

  // Spirale a spigolo: trattini sempre più corti, ognuno girato di un angolo quasi retto.
  'Spirale a spigolo': testa({
    tipo: 'oggetto',
    nome: 'Spirale a spigolo',
    parti: [{ id: 'primo', oggetto: 'Tacca', ritocchi: { 'passaggi/allunga/di': { fisso: 0.7, caso: 0.15 } } }],
    regole: [
      {
        nome: 'giri',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: 'Tacca',
        volte: { fisso: 7, caso: 2, intero: true },
        come: { continuita: 'spigolo', angolo: { fisso: 100, caso: 12 } },
        ritocchi: { 'passaggi/allunga/di': { ordine: grafico([[0, 0.62], [1, 0.1]]), caso: 0.04 } },
      },
    ],
  }),

  // Ciuffo: tre trattini a ventaglio che partono insieme, staccati dallo stelo.
  Ciuffo: testa({
    tipo: 'oggetto',
    nome: 'Ciuffo',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 3, caso: 1, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -35], [1, 35]]), caso: 6 },
        },
      },
    ],
    regole: [
      {
        nome: 'fili',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Tacca',
        come: { stacco: true, distanza: 0.6 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.9, caso: 0.4 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
      },
    ],
  }),

  // Gambo: un fusto e, in cima, un gesto scelto a caso pesato.
  Gambo: {
    tipo: 'oggetto',
    nome: 'Gambo',
    parti: [{ id: 'fusto', oggetto: 'Fusto' }],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'fusto', etichetta: 'fine' },
        cosa: {
          caso: [
            ['Coroncina', 4],
            ['Occhietto', 4],
            ['Scintille', 3],
            ['Spirale a spigolo', 3],
            ['Riccio', 2],
            ['Ciuffo', 2],
          ],
        },
        come: { stacco: { caso: [[false, 3], [true, 1]] }, distanza: { fisso: 1.2, caso: 0.5 } },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // --- Composizioni ----------------------------------------------------------

  // --- Composizioni ----------------------------------------------------------
  'Terra di gesti': terra('Terra di gesti', 140, 20, 5),
  // 1 · Prato di gesti: una terra invisibile, steli da quasi niente a molto alti, sei gesti in cima.
  'Prato di gesti (base)': {
    tipo: 'oggetto',
    nome: 'Prato di gesti (base)',
    parti: [{ id: 'terra', oggetto: 'Terra di gesti' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 9], [null, 1]] },
        ritocchi: {
          // Molti bassi, pochi altissimi.
          'parte/fusto/passaggi/allunga/di': { fisso: 4.2, caso: 3.6, tendenza: -0.55 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 28 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1.5, tentativi: 20 } }],
  },

  // Il crinale: l'altezza degli steli segue un grafico per ordine, estratto a caso tra cinque.
  'Crinale a valle': crinale('Crinale a valle', [[0, 6], [0.5, 1.5], [1, 7]]),
  'Crinale a cupola': crinale('Crinale a cupola', [[0, 1.5], [0.5, 7], [1, 1.5]]),
  'Crinale in salita': crinale('Crinale in salita', [[0, 1], [1, 8]]),
  'Crinale in discesa': crinale('Crinale in discesa', [[0, 8], [1, 1]]),
  'Crinale a due picchi': crinale('Crinale a due picchi', [[0, 1.5], [0.25, 6.5], [0.5, 2], [0.75, 7.5], [1, 1.5]]),
  'Prato di gesti': {
    tipo: 'oggetto',
    nome: 'Prato di gesti',
    parti: [{ id: 'punto', oggetto: 'Punto del vento' }],
    regole: [
      {
        nome: 'crinale',
        dove: { parte: 'punto', etichetta: 'qui' },
        cosa: {
          caso: [
            ['Crinale a valle', 1],
            ['Crinale a cupola', 1],
            ['Crinale in salita', 1],
            ['Crinale in discesa', 1],
            ['Crinale a due picchi', 1],
          ],
        },
      },
    ],
  },

  // 2 · Prato a file: tre terre una dietro l'altra, ognuna ondeggia a caso (tremolio della terra
  // senza inchiostro), con la sua piega; davanti pochi steli alti, dietro di più e bassi.
  'Terra di fila': {
    ...terra('Terra di fila', 130, 9, 2),
    passaggi: [{ tipo: 'tremolio', valori: { mm: 0, onda: 45 } }],
  },
  'Prato a file': {
    tipo: 'oggetto',
    nome: 'Prato a file',
    parti: [
      {
        id: 'davanti',
        oggetto: 'Terra di fila',
        ritocchi: { 'aperture/cespo/quante': { fisso: 6, caso: 2, intero: true }, 'passaggi/tremolio/mm': { fisso: 4, caso: 2 } },
      },
      {
        id: 'mezzo',
        oggetto: 'Terra di fila',
        x: 14,
        y: 24,
        ritocchi: { 'aperture/cespo/quante': { fisso: 8, caso: 2, intero: true }, 'passaggi/tremolio/mm': { fisso: 6, caso: 3 } },
      },
      {
        id: 'dietro',
        oggetto: 'Terra di fila',
        x: -6,
        y: 46,
        ritocchi: { 'aperture/cespo/quante': { fisso: 10, caso: 2, intero: true }, 'passaggi/tremolio/mm': { fisso: 5, caso: 3 } },
      },
    ],
    regole: [
      {
        nome: 'dietro',
        dove: { parte: 'dietro', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 1.8, caso: 1.2, tendenza: -0.3 },
          // La fila dietro pende a sinistra.
          'parte/fusto/passaggi/piega/gradi': { fisso: 22, caso: 14 },
          'regole/testa/scelta': { caso: [['Scintille', 3], ['Ciuffo', 3], ['Spirale a spigolo', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'mezzo',
        dove: { parte: 'mezzo', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 5], [null, 1]] },
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 3.6, caso: 2.6, tendenza: -0.4 },
          // La fila di mezzo pende a destra.
          'parte/fusto/passaggi/piega/gradi': { fisso: -20, caso: 18 },
          'regole/testa/scelta': { caso: [['Coroncina', 3], ['Occhietto', 2], ['Spirale a spigolo', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'davanti',
        dove: { parte: 'davanti', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 6, caso: 3.8, tendenza: 0.3 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 40 },
          'regole/testa/scelta': { caso: [['Riccio', 3], ['Occhietto', 3], ['Coroncina', 2]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2.5, tentativi: 24 } }],
  },

  // 3 · Prato al vento: tutti gli steli si piegano dalla stessa parte; una raffica (grafico per
  // ordine che sale, cala e risale) li piega di più in un punto. Il verso del vento è a caso
  // (tutto il prato specchiato o no) e la terra invisibile si incurva a caso.
  'Terra al vento': {
    ...terra('Terra al vento', 10, 15, 3, 60),
    passaggi: [
      { tipo: 'allunga', valori: { di: 14 } },
      { tipo: 'piega', valori: { gradi: 0 }, grafici: { lungo: fasce([1, 0.4, -0.6, -1, 0.3, 1]) } },
    ],
  },
  'Vento a destra': {
    tipo: 'oggetto',
    nome: 'Vento a destra',
    parti: [
      {
        id: 'terra',
        oggetto: 'Terra al vento',
        ritocchi: {
          'aperture/cespo/direzione': { ordine: grafico([[0, 86], [1, 64]]), caso: 5 },
          'passaggi/piega/gradi': { fisso: 0, caso: 30 },
        },
      },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          // Più alti verso il centro.
          'parte/fusto/passaggi/allunga/di': { ordine: grafico([[0, 3], [0.5, 6.5], [1, 3.5]]), caso: 2, tendenza: -0.2 },
          // La raffica: piano, forte, piano, di nuovo forte.
          'parte/fusto/passaggi/piega/gradi': {
            ordine: grafico([[0, -12], [0.3, -30], [0.5, -85], [0.7, -30], [1, -60]]),
            caso: 10,
          },
          'regole/testa/scelta': { caso: [['Riccio', 3], ['Occhietto', 3], ['Ciuffo', 2], ['Scintille', 2]] },
          // Tutte le teste girano dalla parte del vento.
          'regole/testa/cosa/oggetto/specchiato': true,
          'regole/testa/come/angolo': { fisso: -20, caso: 10 },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 3.5, tentativi: 24 } }],
  },
  // Lo stesso prato girato di mezzo giro e specchiato: il vento soffia a sinistra.
  'Vento a sinistra': {
    tipo: 'oggetto',
    nome: 'Vento a sinistra',
    specchiato: true,
    parti: [{ id: 'vento', oggetto: 'Vento a destra', angolo: 180 }],
    regole: [],
  },
  'Punto del vento': {
    tipo: 'linea',
    nome: 'Punto del vento',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'qui', quante: 1, da: 0, a: 0, direzione: 0 }],
  },
  // Il verso del vento è scelto a caso, una volta per tutto il prato.
  'Prato al vento': {
    tipo: 'oggetto',
    nome: 'Prato al vento',
    parti: [{ id: 'punto', oggetto: 'Punto del vento' }],
    regole: [{ nome: 'vento', dove: { parte: 'punto', etichetta: 'qui' }, cosa: { caso: [['Vento a destra', 1], ['Vento a sinistra', 1]] } }],
  },

  // 4 · Prato rado: tanta erba corta e, scelti a caso pesato, pochi steli grandi.
  // Tutto 1:1: l'erba è corta perché è fatta di linee corte (allunga), non rimpicciolita.
  'Terra rada': terra('Terra rada', 150, 34, 6, 90),
  'Corona larga': testa({
    tipo: 'oggetto',
    nome: 'Corona larga',
    parti: [
      {
        id: 'corona',
        oggetto: 'Coroncina',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 11, caso: 3, intero: true },
          'parte/puntino/aperture/corona/direzione': { ordine: grafico([[0, -120], [1, 120]]), caso: 5 },
          'regole/petali/cosa/passaggi/allunga/di': { fisso: 1.5, caso: 0.6 },
          'regole/petali/come/distanza': { fisso: 2.6, caso: 0.6 },
        },
      },
    ],
    regole: [],
  }),
  'Spirale larga': testa({
    tipo: 'oggetto',
    nome: 'Spirale larga',
    parti: [
      {
        id: 'spirale',
        oggetto: 'Spirale a spigolo',
        ritocchi: {
          'parte/primo/passaggi/allunga/di': 1.8,
          'regole/giri/volte': { fisso: 10, caso: 2, intero: true },
          'regole/giri/cosa/passaggi/allunga/di': { ordine: grafico([[0, 1.7], [1, 0.2]]), caso: 0.05 },
          'regole/giri/come/angolo': { fisso: 93, caso: 4 },
        },
      },
    ],
    regole: [],
  }),
  'Occhio largo': testa(lineaPiegata('Occhio largo', 6, 345, fasce([0.1, 0.4, 1.0, 1.2, 1.2, 1.1, 1.0, 1.1, 1.4, 1.8, 1.2]))),
  'Gambo grande': {
    tipo: 'oggetto',
    nome: 'Gambo grande',
    parti: [{ id: 'fusto', oggetto: 'Fusto', ritocchi: { 'passaggi/allunga/di': { fisso: 7, caso: 2.5 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'fusto', etichetta: 'fine' },
        cosa: { caso: [['Corona larga', 3], ['Occhio largo', 2], ['Spirale larga', 2]] },
        come: { stacco: { caso: [[false, 2], [true, 1]] }, distanza: 1.8 },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },
  // L'erba: tre fili corti, 1:1.
  'Filo d\'erba': lineaPiegata('Filo d\'erba', 1.2, 0, fasce([0.2, 0.6, 1, 1.6])),
  'Erba a ricciolo': lineaPiegata('Erba a ricciolo', 1.6, 330, fasce([0.05, 0.1, 0.2, 0.6, 1.6, 2.6, 2.8])),
  'Erba a forcella': {
    tipo: 'oggetto',
    nome: 'Erba a forcella',
    parti: [{ id: 'filo', oggetto: 'Filo d\'erba', ritocchi: { 'passaggi/allunga/di': { fisso: 0.9, caso: 0.3 } } }],
    regole: [
      {
        nome: 'punte',
        dove: { parte: 'filo', etichetta: 'fine' },
        cosa: 'Tacca',
        come: { continuita: 'spigolo', angolo: { fisso: 30, caso: 10 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.6, caso: 0.2 }, 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },
  'Prato rado': {
    tipo: 'oggetto',
    nome: 'Prato rado',
    parti: [{ id: 'terra', oggetto: 'Terra rada' }],
    regole: [
      {
        nome: 'prato',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: { caso: [['Gambo grande', 1.1], ['Filo d\'erba', 4], ['Erba a ricciolo', 3], ['Erba a forcella', 2], [null, 1.2]] },
        ritocchi: {
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
          'passaggi/allunga/di': { fisso: 1.3, caso: 0.6 },
          'passaggi/piega/gradi': { fisso: 0, caso: 50 },
        },
      },
    ],
    // I grandi non si toccano: se due grandi si avvicinano, il secondo torna erba.
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 8, tentativi: 16 } }],
  },

  // 5 · Prato in colline: una catena di 1–3 gobbe senza inchiostro, ognuna con la sua curva;
  // da ogni gobba gli steli escono a ventaglio, più lunghi in cima e più corti ai piedi.
  Gobba: {
    ...terra('Gobba', 10, 11, 3, 70),
    fine: { etichetta: 'valle' },
    passaggi: [
      { tipo: 'allunga', valori: { di: 8 } },
      { tipo: 'piega', valori: { gradi: -100 }, grafici: { lungo: fasce([0.4, 0.9, 1.4, 1.4, 0.9, 0.4]) } },
    ],
  },
  Collinetta: {
    tipo: 'oggetto',
    nome: 'Collinetta',
    fuori: ['valle'],
    // Un numero solo per la lunghezza della gobba (×10 mm) e per quanti steli ha: uno ogni ~10 mm.
    valori: {
      gobba: { valore: { fisso: 9.5, caso: 2 }, a: ['parte/gobba/passaggi/allunga/di', 'parte/gobba/aperture/cespo/quante'] },
    },
    parti: [
      {
        id: 'gobba',
        oggetto: 'Gobba',
        ritocchi: { 'passaggi/piega/gradi': { fisso: -80, caso: 20 } },
      },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'gobba', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 8], [null, 1]] },
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { ordine: grafico([[0, 0.8], [0.5, 4.2], [1, 0.8]]), caso: 0.8 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 55 },
          'regole/testa/scelta': {
            caso: [['Coroncina', 3], ['Occhietto', 2], ['Scintille', 1], ['Spirale a spigolo', 2], ['Riccio', 2]],
          },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2, tentativi: 8 } }],
  },
  'Prato in collina': {
    tipo: 'oggetto',
    nome: 'Prato in collina',
    parti: [{ id: 'prima', oggetto: 'Collinetta', angolo: 40 }],
    regole: [
      {
        nome: 'altre',
        dove: { parte: 'prima', etichetta: 'valle' },
        cosa: 'Collinetta',
        // Sempre due gobbe in tutto: la larghezza resta attorno ai 200 mm.
        volte: 1,
        // La valle è un angolo della terra: non lascia segno.
        come: { continuita: 'spigolo', angolo: { fisso: 80, caso: 10 } },
      },
    ],
  },

  // 6 · Prato appeso (strano): lo stesso prato di gesti girato sottosopra, come radici o
  // frange che pendono da un soffitto invisibile; le teste girano tutte dallo stesso lato.
  'Prato appeso': {
    tipo: 'oggetto',
    nome: 'Prato appeso',
    parti: [
      {
        id: 'prato',
        oggetto: 'Prato di gesti (base)',
        angolo: 180,
        ritocchi: {
          'regole/steli/cosa/parte/fusto/passaggi/allunga/di': { ordine: grafico([[0, 1.5], [0.25, 6], [0.5, 2], [0.75, 7.5], [1, 1.5]]), caso: 1.5 },
          'regole/steli/cosa/regole/testa/cosa/oggetto/specchiato': { caso: [[true, 5], [false, 1]] },
        },
      },
    ],
    regole: [],
  },

  // --- Giro 4 ------------------------------------------------------------------

  // 7 · Prato in tempesta: il vento cambia verso a metà prato (grafico per ordine che passa da
  // −80° a +75°, con raffiche); le teste si staccano e volano via lontano dallo stelo; sopra,
  // nell'aria (una linea ondulata senza inchiostro), girano teste strappate, orientate a caso.
  'Terra in tempesta': {
    ...terra('Terra in tempesta', 10, 11, 2, 70),
    passaggi: [{ tipo: 'allunga', valori: { di: 15 } }],
  },
  Aria: {
    ...terra('Aria', 10, 7, 2, 90),
    aperture: [{ etichetta: 'aria', quante: { fisso: 7, caso: 2, intero: true }, da: 0, a: 100, irregolarita: 90, direzione: { fisso: 0, caso: 180 } }],
    passaggi: [
      { tipo: 'allunga', valori: { di: 15 } },
      { tipo: 'tremolio', valori: { mm: 14, onda: 50 } },
    ],
  },
  'Prato in tempesta': {
    tipo: 'oggetto',
    nome: 'Prato in tempesta',
    parti: [
      { id: 'terra', oggetto: 'Terra in tempesta' },
      { id: 'aria', oggetto: 'Aria', x: 0, y: 85 },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { ordine: grafico([[0, 4.5], [0.5, 3], [1, 5]]), caso: 1.5 },
          // Il vento: a sinistra spinge a destra, a metà si ferma e gira, a destra spinge a sinistra.
          'parte/fusto/passaggi/piega/gradi': {
            ordine: grafico([[0, -30], [0.3, -50], [0.48, -5], [0.55, 15], [0.75, 50], [1, 30]]),
            caso: 8,
          },
          'regole/testa/scelta': { caso: [['Riccio', 3], ['Occhietto', 3], ['Spirale a spigolo', 2], ['Scintille', 2], ['Ciuffo', 1]] },
          // Le teste si staccano: volano via lungo la direzione dello stelo, alcune molto lontano.
          'regole/testa/come/stacco': { caso: [[true, 3], [false, 1]] },
          'regole/testa/come/distanza': { fisso: 5, caso: 4.5, tendenza: -0.2 },
          'regole/testa/come/angolo': { fisso: 0, caso: 40 },
        },
      },
      {
        nome: 'volanti',
        dove: { parte: 'aria', etichetta: 'aria' },
        cosa: { caso: [['Riccio', 3], ['Occhietto', 2], ['Spirale a spigolo', 2], ['Scintille', 1], [null, 1]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 3, tentativi: 20 } }],
  },

  // 8 · Prato ad anello: la terra senza inchiostro si chiude in un cerchio che trema; fuori
  // escono steli lunghi a raggiera (più lunghi a ondate, grafico ad anello), dentro steli corti
  // verso il centro vuoto (giro 5: tolti, perché dall'altra parte della terra invisibile
// sembravano lo stesso stelo interrotto).
  'Terra ad anello': {
    tipo: 'linea',
    nome: 'Terra ad anello',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    passaggi: [
      { tipo: 'allunga', valori: { di: 19 } },
      { tipo: 'piega', valori: { gradi: 360 } },
      { tipo: 'tremolio', valori: { mm: 3, onda: 40 } },
    ],
    aperture: [
      { etichetta: 'fuori', quante: { fisso: 22, caso: 4, intero: true }, da: 0, a: 97, irregolarita: 60, direzione: { fisso: -90, caso: 10 } },
    ],
  },
  'Prato ad anello': {
    tipo: 'oggetto',
    nome: 'Prato ad anello',
    parti: [{ id: 'terra', oggetto: 'Terra ad anello' }],
    regole: [
      {
        nome: 'fuori',
        dove: { parte: 'terra', etichetta: 'fuori' },
        cosa: { caso: [['Gambo', 8], [null, 1]] },
        ritocchi: {
          // Tre ondate di lunghezza attorno all'anello.
          'parte/fusto/passaggi/allunga/di': {
            ordine: grafico([[0, 1.8], [0.17, 4.5], [0.33, 1.8], [0.5, 4], [0.67, 1.8], [0.83, 5], [1, 1.8]]),
            anello: true,
            caso: 0.6,
          },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 40 },
          'regole/testa/scelta': { caso: [['Coroncina', 3], ['Riccio', 2], ['Occhietto', 2], ['Spirale a spigolo', 2], ['Scintille', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2.5, tentativi: 16 } }],
  },

  // 9 · Prato allo specchio: uno stelo sì e uno no ha sotto il suo riflesso, come nell'acqua:
  // lo stesso fusto (stessa lunghezza e stessa piega, passate con un valore con nome) capovolto,
  // lungo poco più di metà (linea base da 5,5 mm invece di 10) e tremante, senza testa.
  'Fusto riflesso': {
    ...lineaPiegata('Fusto riflesso', 1, 0),
    // 5,5 mm invece dei 10 del Fusto: con lo stesso «allunga» il riflesso è lungo poco più di metà.
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 5.5, y: 0 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: 1 } },
      { tipo: 'piega', valori: { gradi: 0 }, grafici: { lungo: fasce([0.2, 0.5, 0.9, 1.2, 1.5, 1.7]) } },
      { tipo: 'tremolio', valori: { mm: 0.9, onda: 14 } },
    ],
  },
  'Stelo e riflesso': {
    tipo: 'oggetto',
    nome: 'Stelo e riflesso',
    valori: {
      alto: { valore: { fisso: 4.2, caso: 2.8, tendenza: -0.3 }, a: ['parte/su/parte/fusto/passaggi/allunga/di', 'parte/giu/passaggi/allunga/di'] },
      piega: { valore: { fisso: 0, caso: 35 }, a: ['parte/su/parte/fusto/passaggi/piega/gradi', 'parte/giu/passaggi/piega/gradi'] },
    },
    parti: [
      { id: 'su', oggetto: 'Gambo' },
      // Mezzo giro e specchiato: lo stesso stelo, a testa in giù, 4 mm sotto la riva.
      { id: 'giu', oggetto: 'Fusto riflesso', x: -4, angolo: 180, ritocchi: { 'oggetto/specchiato': true } },
    ],
    regole: [],
  },
  'Terra allo specchio': terra('Terra allo specchio', 140, 18, 3, 60),
  'Prato allo specchio': {
    tipo: 'oggetto',
    nome: 'Prato allo specchio',
    parti: [{ id: 'terra', oggetto: 'Terra allo specchio' }],
    regole: [
      {
        nome: 'con riflesso',
        dove: { parte: 'terra', etichetta: 'cespo', quali: 'pari' },
        cosa: 'Stelo e riflesso',
      },
      {
        nome: 'senza',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 4.2, caso: 2.8, tendenza: -0.3 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 35 },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2, tentativi: 16 } }],
  },

  // --- Giro 6 ------------------------------------------------------------------

  // 10 · Anelli: due o tre prati ad anello di misure diverse, sparsi su un campo senza inchiostro,
  // che non si toccano. Ogni anello ha un giro a caso (12–24 × 10 mm di terra), lo stesso numero
  // dice quanti steli ha; "di lato" lo schiaccia a caso in un'ellisse.
  Anello: {
    tipo: 'oggetto',
    nome: 'Anello',
    etichette: ['anello'],
    valori: {
      giro: { valore: { fisso: 14, caso: 7 }, a: ['parte/terra/passaggi/allunga/di', 'parte/terra/aperture/fuori/quante'] },
    },
    parti: [{ id: 'terra', oggetto: 'Terra ad anello', ritocchi: { 'passaggi/di-lato/di': { fisso: 0.78, caso: 0.2 } } }],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'terra', etichetta: 'fuori' },
        cosa: { caso: [['Gambo', 8], [null, 1]] },
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': {
            ordine: grafico([[0, 1.4], [0.17, 3.2], [0.33, 1.4], [0.5, 2.8], [0.67, 1.4], [0.83, 3.4], [1, 1.4]]),
            anello: true,
            caso: 0.6,
          },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 40 },
          'regole/testa/scelta': { caso: [['Coroncina', 3], ['Riccio', 2], ['Occhietto', 2], ['Spirale a spigolo', 2], ['Scintille', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2.5, tentativi: 6 } }],
  },
  Campo: {
    ...terra('Campo', 330, 3, 0.6, 30),
    aperture: [{ etichetta: 'centri', quante: { fisso: 2.6, caso: 0.55, intero: true }, da: 0, a: 100, irregolarita: 50, direzione: 90 }],
  },
  Anelli: {
    tipo: 'oggetto',
    nome: 'Anelli',
    parti: [{ id: 'campo', oggetto: 'Campo' }],
    regole: [
      {
        nome: 'anelli',
        dove: { parte: 'campo', etichetta: 'centri' },
        cosa: 'Anello',
        // Ogni anello parte un po' sopra o sotto il campo, girato a caso.
        come: { stacco: true, distanza: { fisso: 0, caso: 25 }, angolo: { fisso: 0, caso: 180 } },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'anello', margine: 0, tentativi: 4 } }],
  },

  // 11 · Prato a spigoli: niente curve negli steli. Ogni stelo è una catena di trattini legati a
  // spigolo, sempre più corti verso l'alto: a zig-zag, a scala (angoli retti) o a fulmine (torna
  // quasi indietro). In cima, gesti a spigolo anche loro: spirali quadre, ciuffi, scintille.
  'Stelo a zig': catenaASpigoli('Stelo a zig', { turno: [38, -38] }, 14),
  'Stelo a scala': catenaASpigoli('Stelo a scala', { turno: [90, -90] }, 4),
  'Stelo a fulmine': catenaASpigoli('Stelo a fulmine', { turno: [130, -130] }, 8),
  'Terra a spigoli': terra('Terra a spigoli', 150, 15, 3, 70),
  'Prato a spigoli': {
    tipo: 'oggetto',
    nome: 'Prato a spigoli',
    parti: [{ id: 'terra', oggetto: 'Terra a spigoli' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: { caso: [['Stelo a zig', 3], ['Stelo a scala', 3], ['Stelo a fulmine', 1], [null, 1]] },
        ritocchi: {
          'parte/primo/passaggi/allunga/di': { fisso: 1.6, caso: 1.2, tendenza: -0.3 },
          'regole/su/volte': { fisso: 5, caso: 2, intero: true },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 2, tentativi: 16 } }],
  },
};
