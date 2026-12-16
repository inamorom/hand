/**
 * I fiori della cascata (foto 23.15_#2 e 23.15_#3), scritti con le cinque cose.
 *
 * Lettura di Gio (16/12): ogni fiore è stelo → nodo → occhiello → nodo → giro
 * più grande; il fiore lungo usa regole sue (una linea lunga sola, stacco,
 * puntino, baffi).
 *
 * Un meccanismo solo fa steli, occhielli e giri: una linea dritta di 10 mm,
 * lunga quanto dice "allunga" e girata quanto dice "piega"; il grafico "lungo
 * la linea" dice dove gira stretto e dove largo. I grafici di Occhiello e Giro
 * sono la media dei due fiori misurati sulla foto (il sinistro è specchiato).
 * Misure in mm con una scala stimata (5 px per mm nella 23.15_#2): da
 * verificare con Gio.
 */

import type { Libreria } from '../tipi';
import { PEZZI, fasce, lineaPiegata } from './pezzi';

export const FIORI: Libreria = {
  ...PEZZI,

  // 1 · Stelo: una linea appena piegata.
  Stelo: lineaPiegata('Stelo', 2.6, -30),
  // 2 · Occhiello: parte dritto, gira stretto, si distende, poi gira largo.
  Occhiello: lineaPiegata(
    'Occhiello',
    6.6,
    467,
    fasce([0.21, 0.55, 2.47, 1.69, 1.54, 1.16, 0.68, 0.59, 0.71, 0.74, 0.77, 0.8, 1.04, 1.59, 1.14, 0.21]),
  ),
  // 3 · Giro: un giro solo, largo, che in punta stringe.
  Giro: lineaPiegata(
    'Giro',
    7.6,
    352,
    fasce([0.76, 0.97, 0.73, 0.88, 1.17, 1.55, 1.03, 0.91, 0.72, 0.53, 0.54, 0.73, 0.99, 1.18, 2.0, 1.31]),
  ),

  // Regola A · Stelo, poi in catena Occhiello e Giro; al secondo nodo la linea torna indietro.
  'Fiore a occhielli': {
    tipo: 'oggetto',
    nome: 'Fiore a occhielli',
    // I numeri della regola: ogni fiore nuovo li prende da qui, più o meno a caso.
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3.2, caso: 1.4 },
          'passaggi/piega/gradi': { fisso: 0, caso: 45 },
        },
      },
    ],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: { turno: ['Occhiello', 'Giro'] },
        volte: 2,
        come: {
          // Primo nodo liscio (un giunto liscio non ha angolo); al secondo la linea torna indietro.
          continuita: { turno: ['liscio', 'spigolo'] },
          angolo: { turno: [0, -180], caso: 10 },
        },
        ritocchi: {
          'passaggi/allunga/di': { turno: [6.4, 7.4], caso: 0.7 },
          'passaggi/piega/gradi': { turno: [460, 345], caso: 22 },
        },
      },
    ],
  },

  // Regola B · Una linea lunga, senza nodi: sale a S, fa due giri e finisce con una coda.
  // È un pezzo solo, come lo legge Gio: lunghezza, gradi e grafico misurati sulla foto.
  'Linea lunga': lineaPiegata(
    'Linea lunga',
    18.82,
    -711,
    fasce([
      0.99, 0.53, 0.03, -0.44, -0.26, -0.24, -0.19, -0.36, -0.75, -0.28, -0.33, -0.49, -0.64, -1.23,
      0.42, -0.62, 0.57, 0.45, 0.72, 1.05, 1.18, 1.76, 2.31, 4.16, 2.44, 0.95, 1.2, 2.21, 2.63, 1.88,
      1.12, 0.97, 0.22, -0.95, -0.6, -0.83
    ]),
  ),
  Baffo: {
    tipo: 'linea',
    nome: 'Baffo',
    punti: [
      { x: 0, y: 0 },
      { x: 3.3, y: 0.2 },
      { x: 7.8, y: -2.8 },
      { x: 11.8, y: -4.8 },
      { x: 17.3, y: -2.6 },
    ],
    passaggi: [
      { tipo: 'allunga', di: 1 },
      { tipo: 'di-lato', di: 1 },
      { tipo: 'piega', gradi: 0 },
    ],
  },
  'Fiore a puntino': {
    tipo: 'oggetto',
    nome: 'Fiore a puntino',
    parti: [{ id: 'linea', oggetto: 'Linea lunga' }],
    regole: [
      {
        nome: 'puntino',
        dove: { parte: 'linea', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 2.8, angolo: 27 },
        // Lo stesso puntino dell'anemone: qui la corona ha tre aperture, strette a ventaglio.
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { posizione: [[0, 15], [0.5, -30], [1, -38]] },
        },
      },
      {
        nome: 'baffi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Baffo',
        come: { stacco: true, distanza: 2 },
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 0.55], [0.5, 0.7], [1, 1]] },
          'passaggi/di-lato/di': { posizione: [[0, 0.1], [0.5, 0.15], [1, 1]] },
          'passaggi/piega/gradi': { posizione: [[0, -45], [0.5, 30], [1, 0]] },
        },
      },
    ],
  },

  // La cascata: una base che non lascia segno, tre aperture vicine, un fiore per apertura.
  Base: {
    tipo: 'linea',
    nome: 'Base',
    penna: 'nessuna',
    punti: [
      { x: 0, y: 0 },
      { x: 8.5, y: 0 },
    ],
    inizio: false,
    fine: false,
    aperture: [
      { etichetta: 'attacco', quante: 3, da: 0, a: 100, direzione: { posizione: [[0, 87.75], [0.5, 85.5], [1, 60.6]] } },
    ],
  },
  Cascata: {
    tipo: 'oggetto',
    nome: 'Cascata',
    parti: [{ id: 'base', oggetto: 'Base' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'base', etichetta: 'attacco' },
        cosa: { turno: ['Fiore a occhielli', 'Fiore a occhielli', 'Fiore a puntino'] },
        // I numeri di questo disegno, fiore per fiore (ritocchi della singola apertura).
        singoli: {
          1: {
            'oggetto/specchiato': true,
            'parte/stelo/passaggi/allunga/di': 1.81,
            'parte/stelo/passaggi/piega/gradi': 37,
            // In questo fiore anche il primo nodo fa un piccolo spigolo, di 5°.
            'regole/testa/come/continuita': 'spigolo',
            'regole/testa/come/angolo': { turno: [5, -166] },
            'regole/testa/cosa/passaggi/allunga/di': { turno: [5.69, 7.33] },
            'regole/testa/cosa/passaggi/piega/gradi': { turno: [445, 340] },
          },
          2: {
            'parte/stelo/passaggi/allunga/di': 3.38,
            'parte/stelo/passaggi/piega/gradi': -49,
            // Qui il primo nodo è uno spigolo vero, di 40°.
            'regole/testa/come/continuita': 'spigolo',
            'regole/testa/come/angolo': { turno: [40, -200] },
            'regole/testa/cosa/passaggi/allunga/di': { turno: [7.52, 7.83] },
            'regole/testa/cosa/passaggi/piega/gradi': { turno: [489, 363] },
          },
        },
      },
    ],
  },

  // Il fiore alto del prato (foto 23.15): la stessa regola A, con i suoi numeri.
  'Punto di terra': {
    tipo: 'linea',
    nome: 'Punto di terra',
    penna: 'nessuna',
    punti: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 1, da: 0, a: 0, direzione: 67.4 }],
  },
  'Fiore del prato': {
    tipo: 'oggetto',
    nome: 'Fiore del prato',
    parti: [{ id: 'terra', oggetto: 'Punto di terra' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'terra', etichetta: 'attacco' },
        cosa: 'Fiore a occhielli',
        singoli: {
          1: {
            'parte/stelo/passaggi/allunga/di': 8.52,
            'parte/stelo/passaggi/piega/gradi': 14,
            'regole/testa/come/angolo': { turno: [0, -86] },
            'regole/testa/cosa/passaggi/allunga/di': { turno: [5.31, 3.14] },
            'regole/testa/cosa/passaggi/piega/gradi': { turno: [446, 235] },
          },
        },
      },
    ],
  },

  // Altri fiori dalla stessa regola A: nessun numero messo a mano.
  Terra: {
    tipo: 'linea',
    nome: 'Terra',
    penna: 'nessuna',
    punti: [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ],
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 7, da: 0, a: 100, direzione: { fisso: 90, caso: 10 } }],
  },
  'Fila di fiori': {
    tipo: 'oggetto',
    nome: 'Fila di fiori',
    parti: [{ id: 'terra', oggetto: 'Terra' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'terra', etichetta: 'attacco' },
        cosa: 'Fiore a occhielli',
        ritocchi: {
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
          'oggetto/grandezza': { fisso: 0.95, caso: 0.15 },
        },
      },
    ],
  },
};
