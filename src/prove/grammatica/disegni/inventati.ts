/**
 * Fiori inventati (16/12, chiesti da Gio): non vengono da una foto.
 *
 * Il primo giro (chiocciola, margherita, mughetto, ombrella, rosa) non gli è
 * piaciuto: troppo fiori veri. Questi sono gesti: nodi, scatti, scoppi, linee
 * tratteggiate. Servono a provare che con i pezzi dei suoi disegni se ne fanno
 * altri senza aggiungere niente alla grammatica: la linea con tre valori, il
 * puntino con la corona, le aperture lungo una linea, la catena, lo stacco,
 * un oggetto dentro l'altro, le linee che tengono le distanze.
 */

import type { Libreria } from '../tipi';
import { CORONE } from './corone';
import { FIORI } from './fiori';
import { NASTRO } from './nastro';
import { fasce, lineaPiegata } from './pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));

export const INVENTATI: Libreria = {
  ...FIORI,
  ...CORONE,
  ...NASTRO,

  'Stelo a S': lineaPiegata('Stelo a S', 7, 30, fasce([0.3, 0.9, 1, 0.6, 0.1, -0.4, -0.9, -1, -0.6, -0.2])),
  Tratto: lineaPiegata('Tratto', 2, 0),
  Spirale: lineaPiegata('Spirale', 9, 860, fasce([0.05, 0.25, 0.4, 0.5, 0.65, 0.85, 1.1, 1.5, 2.0, 2.8, 3.9])),

  // --- 1 · Nodo: uno stelo che in cima si annoda. Le pieghe sono quelle del nastro,
  // in ordine casuale, più piccole; le linee tengono le distanze.
  Nodo: {
    tipo: 'oggetto',
    nome: 'Nodo',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a S',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 8, caso: 2 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: { caso: PIEGHE.map((n): [string, number] => [n, 1]) },
        volte: { fisso: 4, caso: 1.4, intero: true },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.5, caso: 0.14 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'coda',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 0, caso: 90 }, 'oggetto/grandezza': { fisso: 0.7, caso: 0.3 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 2.5, tentativi: 30 },
  },

  // --- 2 · Saetta: lo stelo sale a scatti, tutti giunti a spigolo, uno a sinistra e
  // uno a destra, sempre più corti. In cima uno stacco lungo, un puntino e tre raggi diversi.
  Saetta: {
    tipo: 'oggetto',
    nome: 'Saetta',
    parti: [{ id: 'base', oggetto: 'Tratto', angolo: 90, ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 0.8 } } }],
    regole: [
      {
        nome: 'scatti',
        dove: { parte: 'base', etichetta: 'fine' },
        cosa: 'Tratto',
        volte: { fisso: 6, caso: 1.4, intero: true },
        // La direzione di ogni scatto è rispetto al foglio: su a sinistra, su a destra.
        come: { continuita: 'spigolo', rispettoA: 'foglio', angolo: { turno: [138, 48], caso: 24 } },
        ritocchi: { 'passaggi/allunga/di': { posizione: [[0, 2.7], [1, 0.7]], caso: 0.5 } },
      },
      {
        nome: 'puntino',
        dove: { parte: 'scatti', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: { fisso: 6, caso: 2 }, angolo: { fisso: 0, caso: 30 } },
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { posizione: [[0, -55], [1, 55]], caso: 18 },
        },
      },
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: { fisso: 2, caso: 0.6 } },
        ritocchi: { 'passaggi/allunga/di': { turno: [0.6, 2.6, 1.2], caso: 0.4 } },
      },
    ],
  },

  // --- 3 · Scoppio: un oggetto dentro l'altro. Un puntino con i viticci attorno; in
  // fondo a quasi ogni viticcio, staccata, una scintilla: di nuovo puntino e viticci, più piccoli.
  Scintilla: {
    tipo: 'oggetto',
    nome: 'Scintilla',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, -80], [1, 80]], caso: 22 },
        },
      },
    ],
    regole: [
      {
        nome: 'viticci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Viticcio',
        come: { stacco: true, distanza: { fisso: 1.6, caso: 0.5 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.5, caso: 0.8 },
          'passaggi/piega/gradi': { fisso: 70, caso: 60 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
  },
  Scoppio: {
    tipo: 'oggetto',
    nome: 'Scoppio',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 8,
          'aperture/corona/direzione': { posizione: [[0, 270], [1, 630]], anello: true, caso: 14 },
        },
      },
    ],
    regole: [
      {
        nome: 'stelo',
        dove: { parte: 'puntino', etichetta: 'corona', quali: 'prima' },
        cosa: 'Stelo a S',
        come: { stacco: true, distanza: 5 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 7, caso: 2 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'bracci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: { caso: [['Viticcio', 6], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3, caso: 1.6 },
          'passaggi/piega/gradi': { fisso: 70, caso: 60 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'scintille',
        dove: { parte: 'bracci', etichetta: 'fine' },
        cosa: { caso: [['Scintilla', 4], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 2.6, caso: 0.8 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.75, caso: 0.25 } },
      },
    ],
  },

  // --- 4 · Morse: niente stelo. Un puntino; da ogni apertura della corona parte una fila di
  // trattini staccati che girano tutti dalla stessa parte, sempre più corti (catena con lo
  // stacco); in fondo a quasi ogni fila un puntino.
  Trattino: lineaPiegata('Trattino', 1, 25),
  Morse: {
    tipo: 'oggetto',
    nome: 'Morse',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 8, caso: 2, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'primi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Trattino',
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.5, caso: 0.5 }, 'passaggi/piega/gradi': { fisso: 30, caso: 12 } },
      },
      {
        nome: 'trattini',
        dove: { parte: 'primi', etichetta: 'fine' },
        // Ogni tanto la fila si ferma prima.
        cosa: { caso: [['Trattino', 6], [null, 1]] },
        volte: 4,
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 1.3], [1, 0.3]], caso: 0.25 },
          'passaggi/piega/gradi': { fisso: 30, caso: 12 },
        },
      },
      {
        nome: 'punti',
        dove: { parte: 'trattini', etichetta: 'fine' },
        cosa: { caso: [['Puntino', 3], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 3, caso: 0.8 } },
        ritocchi: { 'aperture/corona/quante': 0 },
      },
    ],
  },

  // --- 5 · Due ricci: in cima allo stelo un nodo con due attacchi. Due spirali, una per
  // parte, mai grandi uguali.
  'Stelo a due': { ...lineaPiegata('Stelo a due', 7, 20, fasce([1, 0.6, -0.4, -1])), fine: { attacchi: 2 } },
  'Due ricci': {
    tipo: 'oggetto',
    nome: 'Due ricci',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a due',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 7, caso: 2 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'riccio grande',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Spirale',
        come: { continuita: 'spigolo', angolo: { fisso: 28, caso: 12 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 8.5, caso: 2 },
          'passaggi/piega/gradi': { fisso: -800, caso: 150 },
        },
      },
      {
        nome: 'riccio piccolo',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Spirale',
        come: { continuita: 'spigolo', angolo: { fisso: -28, caso: 12 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4.5, caso: 1.5 },
          'passaggi/piega/gradi': { fisso: 700, caso: 150 },
        },
      },
    ],
  },
};
