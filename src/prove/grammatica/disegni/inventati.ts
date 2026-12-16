/**
 * Cinque fiori inventati (16/12, chiesti da Gio): non vengono da una foto.
 *
 * Servono a provare che con i pezzi dei suoi disegni se ne fanno altri senza
 * aggiungere niente alla grammatica: la linea con tre valori (quanto è lunga,
 * quanto gira, dove gira), il puntino con la corona, le aperture lungo una
 * linea, la catena, il Valore (a turno, per ordine, più o meno a caso).
 */

import type { Libreria } from '../tipi';
import { CORONE } from './corone';
import { FIORI } from './fiori';
import { fasce, lineaPiegata } from './pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };

export const INVENTATI: Libreria = {
  ...FIORI,
  ...CORONE,

  // Uno stelo che sale appena a S: lo usano tutti e cinque.
  'Stelo a S': lineaPiegata('Stelo a S', 7, 30, fasce([0.3, 0.9, 1, 0.6, 0.1, -0.4, -0.9, -1, -0.6, -0.2])),

  // --- 1 · Chiocciola: stelo, nodo, una linea che gira sempre più stretto, stacco, puntino.
  Spirale: lineaPiegata('Spirale', 9, 860, fasce([0.05, 0.25, 0.4, 0.5, 0.65, 0.85, 1.1, 1.5, 2.0, 2.8, 3.9])),
  Chiocciola: {
    tipo: 'oggetto',
    nome: 'Chiocciola',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a S',
        angolo: 90,
        ritocchi: {
          'passaggi/allunga/di': { fisso: 7, caso: 1.5 },
          'passaggi/piega/gradi': { fisso: 30, caso: 20 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    regole: [
      {
        nome: 'spirale',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Spirale',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 9, caso: 2 },
          'passaggi/piega/gradi': { fisso: 860, caso: 120 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'puntino',
        dove: { parte: 'spirale', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 1.6, angolo: 60 },
      },
    ],
  },

  // --- 2 · Margherita: il puntino dell'anemone, ma ogni apertura porta un petalo vuoto.
  // Il petalo è una linea che esce, gira stretto in punta e torna quasi dove è partita.
  Petalo: lineaPiegata('Petalo', 3.2, 232, fasce([-0.35, -0.2, 0.1, 0.45, 1.3, 3.6, 3.6, 1.3, 0.45, 0.1, -0.2, -0.35])),
  Margherita: {
    tipo: 'oggetto',
    nome: 'Margherita',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 11,
          // La prima apertura guarda in giù: è quella dello stelo.
          'aperture/corona/direzione': { posizione: [[0, 270], [1, 630]], anello: true, caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'stelo',
        dove: { parte: 'puntino', etichetta: 'corona', quali: 'prima' },
        cosa: 'Stelo a S',
        come: { stacco: true, distanza: 7 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 8, caso: 1.5 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'petali',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Petalo',
        come: { stacco: true, distanza: { fisso: 2.2, caso: 0.5 }, angolo: { fisso: -18, caso: 6 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3.2, caso: 0.7 },
          'passaggi/piega/gradi': { fisso: 232, caso: 12 },
        },
      },
    ],
  },

  // --- 3 · Mughetto: uno stelo ad arco con le aperture lungo la linea; a ognuna pende
  // una campanella, sempre più piccola verso la punta (per ordine).
  'Stelo ad arco': {
    ...lineaPiegata('Stelo ad arco', 11, -95, fasce([0.05, 0.1, 0.25, 0.5, 0.9, 1.3, 1.6, 1.7, 1.5])),
    aperture: [{ etichetta: 'gemma', quante: 5, da: 52, a: 97, irregolarita: 25 }],
  },
  Gambo: lineaPiegata('Gambo', 1.1, 30),
  Campanella: {
    tipo: 'oggetto',
    nome: 'Campanella',
    parti: [{ id: 'gambo', oggetto: 'Gambo', ritocchi: { 'passaggi/piega/gradi': { fisso: 25, caso: 20 } } }],
    regole: [
      {
        nome: 'campana',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: 'Giro',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2.6, caso: 0.4 },
          'passaggi/piega/gradi': { fisso: 330, caso: 20 },
        },
      },
    ],
  },
  Mughetto: {
    tipo: 'oggetto',
    nome: 'Mughetto',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo ad arco',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 11, caso: 1.5 }, 'passaggi/piega/gradi': { fisso: -95, caso: 15 } },
      },
    ],
    regole: [
      {
        nome: 'campanelle',
        dove: { parte: 'stelo', etichetta: 'gemma' },
        cosa: 'Campanella',
        // Pendono: la direzione è rispetto al foglio, non allo stelo.
        come: { continuita: 'spigolo', rispettoA: 'foglio', angolo: { fisso: -75, caso: 14 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 1.05], [1, 0.5]], caso: 0.06 },
        },
      },
    ],
  },

  // --- 4 · Ombrella: un oggetto dentro l'altro. In cima allo stelo un puntino con mezza
  // corona; a ogni apertura un raggio; in fondo a ogni raggio una stellina (puntino e corona).
  Stellina: {
    tipo: 'oggetto',
    nome: 'Stellina',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 7, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: { fisso: 1.3, caso: 0.3 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.42, caso: 0.16 }, 'passaggi/piega/gradi': { fisso: 0, caso: 14 } },
      },
    ],
  },
  Ombrella: {
    tipo: 'oggetto',
    nome: 'Ombrella',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a S',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 8, caso: 1.5 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'nodo',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 1.2 },
        ritocchi: {
          'aperture/corona/quante': 7,
          'aperture/corona/direzione': { posizione: [[0, 72], [1, -72]], caso: 5 },
        },
      },
      {
        nome: 'raggi',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: 1.4 },
        ritocchi: {
          // I raggi di mezzo più lunghi di quelli ai lati.
          'passaggi/allunga/di': { posizione: [[0, 2.1], [0.5, 2.9], [1, 2.1]], caso: 0.4 },
          'passaggi/piega/gradi': { posizione: [[0, -22], [0.5, 0], [1, 22]], caso: 8 },
        },
      },
      {
        nome: 'stelline',
        dove: { parte: 'raggi', etichetta: 'fine' },
        cosa: 'Stellina',
        come: { stacco: true, distanza: 2.2 },
      },
    ],
  },

  // --- 5 · Rosa: una linea sola. Lo stelo, poi cinque giri in catena, ognuno più
  // grande di quello prima e un po' più che un giro intero, così la rosa si apre girando.
  Rosa: {
    tipo: 'oggetto',
    nome: 'Rosa',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a S',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 7.5, caso: 1.5 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'giri',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Giro',
        volte: 5,
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 1.6], [1, 7.2]], caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 400, caso: 18 },
        },
      },
    ],
  },
};
