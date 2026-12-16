/**
 * I fiori della cascata (foto 23.15_#2 e 23.15_#3), scritti con le cinque cose.
 *
 * Lettura di Gio (16/12): ogni fiore è stelo → nodo → occhiello → nodo → giro
 * più grande; il fiore lungo usa regole sue (occhiello doppio, coda, stacco,
 * puntino, baffi).
 *
 * Un meccanismo solo fa steli, occhielli e giri: una linea dritta di 10 mm,
 * lunga quanto dice "allunga" e girata quanto dice "piega"; il grafico "lungo
 * la linea" dice dove gira stretto e dove largo. I grafici di Occhiello e Giro
 * sono la media dei due fiori misurati sulla foto (il sinistro è specchiato).
 * Misure in mm con una scala stimata (5 px per mm nella 23.15_#2): da
 * verificare con Gio.
 */

import { fasce, grafico, type Libreria } from '../../core/grammatica';
import { PEZZI, lineaPiegata } from './pezzi';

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

  // Regola A · Stelo, nodo, Occhiello, nodo, Giro: pezzi attaccati uno dopo l'altro (#69).
  // Al primo nodo la linea continua liscia; al secondo fa una rientranza, più o meno aperta.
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
        nome: 'occhiello',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Occhiello',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 6.4, caso: 0.7 },
          'passaggi/piega/gradi': { fisso: 460, caso: 22 },
        },
      },
      {
        nome: 'giro',
        dove: { parte: 'occhiello', etichetta: 'fine' },
        cosa: 'Giro',
        // Misurato sui tre fiori di Gio: la linea riparte girata di 83°, 167° e 201°.
        come: { continuita: 'spigolo', angolo: { fisso: -145, caso: 50 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 7.4, caso: 0.7 },
          'passaggi/piega/gradi': { fisso: 345, caso: 22 },
        },
      },
    ],
  },

  // Regola B · Stelo a S disegnato a mano, occhiello doppio, coda, stacco, puntino, tre baffi.
  'Stelo a S': {
    tipo: 'linea',
    nome: 'Stelo a S',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 4.2, y: 5 },
        { x: 10.2, y: 9 },
        { x: 18.2, y: 14.5 },
        { x: 26.2, y: 22 },
        { x: 31.2, y: 32 },
        { x: 33, y: 44 },
        { x: 32.2, y: 53 },
        { x: 28.2, y: 59 },
        { x: 22.2, y: 64 },
        { x: 18.2, y: 68 },
        { x: 14.2, y: 73.5 },
        { x: 11.7, y: 80 },
        { x: 11.4, y: 85 },
      ],
    },
  },
  'Occhiello doppio': lineaPiegata(
    'Occhiello doppio',
    5.52,
    -450.86,
    fasce([0.9, 0.93, 1.07, 0.87, 1.88, 1.91, 1.32, 0.21, 0.62, 0.71, 0.99, 1.54, 1.04, 0.95, 0.6, 0.46]),
  ),
  Coda: lineaPiegata(
    'Coda',
    2.07,
    25.19,
    fasce([-0.42, -0.42, -0.42, -0.42, -0.26, 0.31, 1.1, 1.59, 2.01, 1.82, 1.56, 1.5, 1.06, 1.03, 1.03, 1.03]),
  ),
  Baffo: {
    tipo: 'linea',
    nome: 'Baffo',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 3.3, y: 0.2 },
        { x: 7.8, y: -2.8 },
        { x: 11.8, y: -4.8 },
        { x: 17.3, y: -2.6 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: 1 } },
      { tipo: 'di-lato', valori: { di: 1 } },
      { tipo: 'piega', valori: { gradi: 0 } },
    ],
  },
  'Fiore a puntino': {
    tipo: 'oggetto',
    nome: 'Fiore a puntino',
    parti: [{ id: 'stelo', oggetto: 'Stelo a S' }],
    regole: [
      {
        nome: 'occhiello doppio',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Occhiello doppio',
      },
      // Stelo, occhiello doppio e coda sono una linea sola di Gio: i due nodi sono lisci, senza gomiti.
      { nome: 'coda', dove: { parte: 'occhiello doppio', etichetta: 'fine' }, cosa: 'Coda' },
      {
        nome: 'puntino',
        dove: { parte: 'coda', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 2.3, angolo: 18 },
        // Lo stesso puntino dell'anemone: qui la corona ha tre aperture, strette a ventaglio.
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { ordine: grafico([[0, 25], [0.5, -30], [1, -38]]) },
        },
      },
      {
        nome: 'baffi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Baffo',
        come: { stacco: true, distanza: 2 },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 0.55], [0.5, 0.7], [1, 1]]) },
          'passaggi/di-lato/di': { ordine: grafico([[0, 0.1], [0.5, 0.15], [1, 1]]) },
          'passaggi/piega/gradi': { ordine: grafico([[0, -45], [0.5, 30], [1, 0]]) },
        },
      },
    ],
  },

  // La cascata: una base che non lascia segno, tre aperture vicine, un fiore per apertura.
  Base: {
    tipo: 'linea',
    nome: 'Base',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 8.5, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [
      {
        etichetta: 'attacco',
        quante: 3,
        da: 0,
        a: 100,
        direzione: { ordine: grafico([[0, 88.9], [0.5, 82.6], [1, 58.5]]) },
        // Il fiore di mezzo parte a 3,2 mm dal primo, non a metà della base (ritocco della singola apertura).
        singole: { 2: { dove: 37.6 } },
      },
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
            'parte/stelo/passaggi/allunga/di': 1.82,
            'parte/stelo/passaggi/piega/gradi': 37,
            // Al primo nodo la linea ricalcata gira di poco: è uno spigolo, e lo dice.
            'regole/occhiello/come/continuita': 'spigolo',
            'regole/occhiello/come/angolo': 4,
            'regole/occhiello/cosa/passaggi/allunga/di': 5.69,
            'regole/occhiello/cosa/passaggi/piega/gradi': 445,
            'regole/giro/come/angolo': -167.5,
            'regole/giro/cosa/passaggi/allunga/di': 7.34,
            'regole/giro/cosa/passaggi/piega/gradi': 340.5,
          },
          2: {
            'parte/stelo/passaggi/allunga/di': 3.42,
            'parte/stelo/passaggi/piega/gradi': -45,
            // Qui Gio fa un gomito vero tra stelo e occhiello: uno spigolo di 40°.
            'regole/occhiello/come/continuita': 'spigolo',
            'regole/occhiello/come/angolo': 40,
            'regole/occhiello/cosa/passaggi/allunga/di': 7.5,
            'regole/occhiello/cosa/passaggi/piega/gradi': 488.5,
            'regole/giro/come/angolo': -200.75,
            'regole/giro/cosa/passaggi/allunga/di': 7.84,
            'regole/giro/cosa/passaggi/piega/gradi': 363,
          },
        },
      },
    ],
  },

  // Il fiore alto del prato (foto 23.15): la stessa regola A, con i suoi numeri.
  'Punto di terra': {
    tipo: 'linea',
    nome: 'Punto di terra',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 1, da: 0, a: 0, direzione: 67.3 }],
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
            'regole/occhiello/come/continuita': 'spigolo',
            'regole/occhiello/come/angolo': -1.5,
            'regole/occhiello/cosa/passaggi/allunga/di': 5.38,
            'regole/occhiello/cosa/passaggi/piega/gradi': 446,
            'regole/giro/come/angolo': -83.25,
            'regole/giro/cosa/passaggi/allunga/di': 3.1,
            'regole/giro/cosa/passaggi/piega/gradi': 228.5,
          },
        },
      },
    ],
  },

  // Altri fiori dalla stessa regola A: nessun numero messo a mano.
  Terra: {
    tipo: 'linea',
    nome: 'Terra',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
      ],
    },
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
          // Nel prato (23.15) la testa ha una rientranza aperta, non una punta che torna indietro.
          'regole/giro/come/angolo': { fisso: -100, caso: 35 },
        },
      },
    ],
  },
};
