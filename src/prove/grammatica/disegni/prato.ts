/**
 * Il prato intero (foto 23.15), scritto con le cinque cose.
 *
 * In basso un festone: archi appesi uno dopo l'altro, e sotto ogni arco un
 * altro più fondo. Dove due archi si incontrano c'è una cuspide, e la cuspide
 * è un'apertura: da lì parte uno stelo, con un piccolo stacco, verso l'alto.
 * In cima allo stelo la testa è quella dei fiori a occhielli, come la legge
 * Gio: occhiello, nodo dove la linea torna indietro, giro; qui i giri dopo il
 * nodo sono da uno a tre (le teste della foto hanno da due a quattro lobi).
 * Le teste non si toccano.
 *
 * Non è ricalcato linea per linea: i numeri sono "più o meno a caso" dentro
 * quello che si misura sulla foto (scala stimata 3,6 px per mm). Occhiello e
 * Giro sono gli stessi gesti dei fiori della cascata.
 */

import type { Libreria, Linea, PuntoForma } from '../tipi';
import { FIORI } from './fiori';
import { fasce, lineaPiegata } from './pezzi';

// Un arco appeso: parte e arriva alla stessa altezza, largo 10 mm e fondo 8.
const APPESO: PuntoForma[] = [
  { x: 0, y: 0 },
  { x: 1.6, y: -5.6 },
  { x: 5, y: -8 },
  { x: 8.4, y: -5.6 },
  { x: 10, y: 0 },
];

export const PRATO: Libreria = {
  // --- Il festone -----------------------------------------------------------
  // L'arco di sopra: alla fine ha la cuspide, che regge il prossimo arco e gli steli.
  Arco: {
    tipo: 'linea',
    nome: 'Arco',
    punti: APPESO,
    passaggi: [
      { tipo: 'allunga', di: 1 },
      { tipo: 'di-lato', di: 1 },
    ],
    inizio: false,
    aperture: [{ etichetta: 'cuspide', quante: 1, da: 100, a: 100, attacchi: 2 }],
  },
  // L'arco di sotto: la stessa linea, più fonda. Non porta aperture.
  'Arco fondo': {
    tipo: 'linea',
    nome: 'Arco fondo',
    punti: APPESO,
    passaggi: [
      { tipo: 'allunga', di: 1 },
      { tipo: 'di-lato', di: 2.4 },
    ],
    inizio: false,
    fine: false,
  },
  'Arco doppio': {
    tipo: 'oggetto',
    nome: 'Arco doppio',
    parti: [
      { id: 'sopra', oggetto: 'Arco' },
      { id: 'sotto', oggetto: 'Arco fondo' },
    ],
    regole: [],
  },
  Festone: {
    tipo: 'oggetto',
    nome: 'Festone',
    parti: [
      {
        id: 'primo',
        oggetto: 'Arco doppio',
        ritocchi: { 'parte/sopra/passaggi/allunga/di': 1.1, 'parte/sotto/passaggi/allunga/di': 1.1 },
      },
    ],
    regole: [
      {
        nome: 'archi',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: 'Arco doppio',
        volte: 6,
        // Alla cuspide la linea fa la punta e il nuovo arco riparte in piano.
        // LIMITE SEGNATO: "in piano" oggi è rispetto al foglio; dovrebbe essere rispetto al
        // festone (logica.md, capitolo 6, punto 20). Vale anche per gli steli del prato.
        come: { continuita: 'spigolo', rispettoA: 'foglio', angolo: { fisso: 0, caso: 4 } },
        ritocchi: {
          // Larghezza dell'arco: stretti a sinistra, sempre più larghi verso destra.
          // LIMITE SEGNATO: sopra e sotto devono avere la stessa larghezza, e oggi due parti non
          // possono leggere lo stesso numero a caso. Per questo qui non c'è "più o meno a caso".
          // Serve un valore dell'oggetto con un nome (logica.md, capitolo 6, punto 19).
          'parte/sopra/passaggi/allunga/di': { posizione: [[0, 0.5], [0.3, 0.7], [1, 3.2]] },
          'parte/sotto/passaggi/allunga/di': { posizione: [[0, 0.5], [0.3, 0.7], [1, 3.2]] },
          'parte/sopra/passaggi/di-lato/di': { fisso: 1, caso: 0.25 },
          'parte/sotto/passaggi/di-lato/di': { fisso: 2.4, caso: 0.6 },
        },
      },
    ],
  },

  // --- Il fiore -------------------------------------------------------------
  // Lo stelo fa una S: piega da una parte e poi torna.
  'Stelo di prato': lineaPiegata('Stelo di prato', 6, 55, fasce([0.2, 0.8, 1, 0.7, 0.2, -0.3, -0.8, -1, -0.7, -0.2])),
  'Occhiello di prato': { ...(FIORI.Occhiello as Linea), nome: 'Occhiello di prato', etichette: ['testa'] },
  'Giro di prato': { ...(FIORI.Giro as Linea), nome: 'Giro di prato', etichette: ['testa'] },
  'Fiore di prato': {
    tipo: 'oggetto',
    nome: 'Fiore di prato',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo di prato',
        ritocchi: {
          // Steli lunghi, uno più dell'altro: le teste trovano posto a quote diverse.
          'passaggi/allunga/di': { fisso: 7, caso: 3.6 },
          'passaggi/piega/gradi': { fisso: 34, caso: 20 },
        },
      },
    ],
    regole: [
      {
        nome: 'occhiello',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Occhiello di prato',
        come: { angolo: { fisso: 5, caso: 12 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 5.2, caso: 1 },
          'passaggi/piega/gradi': { fisso: 445, caso: 30 },
        },
      },
      {
        nome: 'giri',
        dove: { parte: 'occhiello', etichetta: 'fine' },
        cosa: 'Giro di prato',
        // Da uno a tre giri dopo l'occhiello: teste a due, tre o quattro lobi.
        volte: { fisso: 1.7, caso: 1.2, intero: true },
        // A ogni nodo la linea torna indietro.
        come: { continuita: 'spigolo', angolo: { fisso: -170, caso: 20 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4.2, caso: 1.4 },
          'passaggi/piega/gradi': { fisso: 270, caso: 60 },
        },
      },
    ],
  },

  // --- Il prato -------------------------------------------------------------
  Prato: {
    tipo: 'oggetto',
    nome: 'Prato',
    parti: [{ id: 'festone', oggetto: 'Festone' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'festone', etichetta: 'cuspide' },
        // A ogni cuspide uno stelo, oppure niente.
        cosa: { caso: [['Fiore di prato', 7], [null, 1]] },
        // Piccolo stacco, e lo stelo va in su qualunque sia la direzione dell'arco.
        // Quasi dritti e quasi paralleli: non si aprono a ventaglio.
        come: { stacco: true, distanza: 1.5, rispettoA: 'foglio', angolo: { fisso: 86, caso: 5 } },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
      {
        nome: 'fiore in punta',
        // L'ultima cuspide, a destra, regge un secondo stelo che si apre verso fuori.
        dove: { parte: 'festone', etichetta: 'cuspide', quali: 'ultima' },
        cosa: 'Fiore di prato',
        come: { stacco: true, distanza: 1.5, rispettoA: 'foglio', angolo: { fisso: 62, caso: 8 } },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
    nonSiToccano: { etichetta: 'testa', margineMm: 1.5, tentativi: 120 },
  },
};
