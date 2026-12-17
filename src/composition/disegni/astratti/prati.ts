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

import { fasce, grafico, type Libreria, type Linea } from '../../../core/grammatica';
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

  // Puntini staccati: due o quattro puntini in fila, ognuno un po' più lontano.
  'Puntini staccati': testa({
    tipo: 'oggetto',
    nome: 'Puntini staccati',
    parti: [{ id: 'primo', oggetto: 'Puntino', ritocchi: { 'aperture/corona/quante': 1, 'aperture/corona/direzione': { fisso: 0, caso: 25 } } }],
    regole: [
      {
        nome: 'su',
        dove: { parte: 'primo', etichetta: 'corona' },
        cosa: 'Puntino',
        volte: { fisso: 2, caso: 1.4, intero: true },
        come: { stacco: true, distanza: { passi: { da: 2.4, passo: 1.4 }, caso: 0.5 } },
        ritocchi: { 'aperture/corona/quante': 1, 'aperture/corona/direzione': { fisso: 0, caso: 30 } },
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
            ['Puntini staccati', 3],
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
  'Terra di gesti': terra('Terra di gesti', 140, 20, 5),
  // 1 · Prato di gesti: una terra invisibile, steli da quasi niente a molto alti, sei gesti in cima.
  'Prato di gesti': {
    tipo: 'oggetto',
    nome: 'Prato di gesti',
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
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1, tentativi: 20 } }],
  },

  // 2 · Prato a file: tre terre sfalsate una dietro l'altra; davanti steli alti e radi, dietro bassi e fitti.
  'Terra di fila': terra('Terra di fila', 130, 13, 4),
  'Prato a file': {
    tipo: 'oggetto',
    nome: 'Prato a file',
    parti: [
      { id: 'davanti', oggetto: 'Terra di fila', ritocchi: { 'aperture/cespo/quante': { fisso: 6, caso: 2, intero: true } } },
      { id: 'mezzo', oggetto: 'Terra di fila', x: 9, y: 22, ritocchi: { 'aperture/cespo/quante': { fisso: 9, caso: 2, intero: true } } },
      { id: 'dietro', oggetto: 'Terra di fila', x: 3, y: 44, ritocchi: { 'aperture/cespo/quante': { fisso: 15, caso: 3, intero: true } } },
    ],
    regole: [
      {
        nome: 'dietro',
        dove: { parte: 'dietro', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 1.6, caso: 0.9 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 18 },
          'regole/testa/scelta': { caso: [['Puntini staccati', 3], ['Ciuffo', 3], ['Spirale a spigolo', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'mezzo',
        dove: { parte: 'mezzo', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 5], [null, 1]] },
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 4, caso: 1.8 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 25 },
          'regole/testa/scelta': { caso: [['Coroncina', 3], ['Occhietto', 2], ['Spirale a spigolo', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'davanti',
        dove: { parte: 'davanti', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 6.5, caso: 3, tendenza: 0.3 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 30 },
          'regole/testa/scelta': { caso: [['Riccio', 3], ['Occhietto', 3], ['Coroncina', 2]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1.5, tentativi: 20 } }],
  },

  // 3 · Prato al vento: gli steli escono sempre più inclinati e si piegano tutti a destra,
  // un grafico per ordine dice quanto: a sinistra appena, a destra molto.
  'Terra al vento': terra('Terra al vento', 140, 22, 4, 60),
  'Prato al vento': {
    tipo: 'oggetto',
    nome: 'Prato al vento',
    parti: [
      {
        id: 'terra',
        oggetto: 'Terra al vento',
        ritocchi: { 'aperture/cespo/direzione': { ordine: grafico([[0, 86], [1, 62]]), caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: 'Gambo',
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { fisso: 4.5, caso: 2.8, tendenza: -0.3 },
          'parte/fusto/passaggi/piega/gradi': { ordine: grafico([[0, -15], [0.5, -40], [1, -80]]), caso: 10 },
          'regole/testa/scelta': { caso: [['Riccio', 3], ['Occhietto', 3], ['Ciuffo', 2], ['Puntini staccati', 2]] },
          // Tutte le teste girano dalla parte del vento.
          'regole/testa/cosa/oggetto/specchiato': true,
          'regole/testa/come/angolo': { fisso: -20, caso: 10 },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1, tentativi: 16 } }],
  },

  // 4 · Prato rado: poche cose grandi ogni tanto, e tra loro tante cose minuscole.
  // Le minuscole sono gli stessi gambi a grandezza 0,3 ± 0,1 (scritta qui apposta, come Valore).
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
    parti: [{ id: 'fusto', oggetto: 'Fusto', ritocchi: { 'passaggi/allunga/di': { fisso: 7, caso: 2 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'fusto', etichetta: 'fine' },
        cosa: { caso: [['Corona larga', 3], ['Occhio largo', 2], ['Spirale larga', 2]] },
        come: { stacco: { caso: [[false, 2], [true, 1]] }, distanza: 1.8 },
        ritocchi: {
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },
  'Prato rado': {
    tipo: 'oggetto',
    nome: 'Prato rado',
    parti: [{ id: 'terra', oggetto: 'Terra rada' }],
    regole: [
      {
        nome: 'grandi',
        dove: { parte: 'terra', etichetta: 'cespo', quali: { ogni: 11, da: 4 } },
        cosa: 'Gambo grande',
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
      {
        nome: 'minuscole',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 6], ['Puntini staccati', 2], [null, 2]] },
        ritocchi: {
          'oggetto/grandezza': { fisso: 0.3, caso: 0.1 },
          'parte/fusto/passaggi/allunga/di': { fisso: 2.5, caso: 2, tendenza: -0.3 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 40 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 0.6, tentativi: 16 } }],
  },

  // 5 · Prato in collina: la terra (sempre senza inchiostro) è un arco; gli steli escono
  // perpendicolari, così il prato si apre a ventaglio. Più alti in cima, più bassi ai piedi.
  'Collina': {
    ...terra('Collina', 10, 26, 5, 70),
    passaggi: [
      { tipo: 'allunga', valori: { di: 17 } },
      { tipo: 'piega', valori: { gradi: -110 }, grafici: { lungo: fasce([0.4, 0.8, 1.3, 1.5, 1.3, 0.8, 0.4]) } },
    ],
  },
  'Prato in collina': {
    tipo: 'oggetto',
    nome: 'Prato in collina',
    parti: [{ id: 'terra', oggetto: 'Collina', angolo: 55 }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'cespo' },
        cosa: { caso: [['Gambo', 8], [null, 1]] },
        ritocchi: {
          'parte/fusto/passaggi/allunga/di': { ordine: grafico([[0, 0.7], [0.5, 5.5], [1, 0.7]]), caso: 0.6 },
          'parte/fusto/passaggi/piega/gradi': { fisso: 0, caso: 20 },
          'regole/testa/scelta': { caso: [['Coroncina', 3], ['Occhietto', 2], ['Puntini staccati', 2], ['Spirale a spigolo', 2], ['Riccio', 1]] },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1, tentativi: 16 } }],
  },
};
