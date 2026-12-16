/**
 * I disegni fatti con il puntino e la corona: i due anemoni (foto 23.14) e il
 * soffione (foto 23.14_#2). Un oggetto solo, l'Anemone; il rado è lo stesso
 * con altri numeri e un'altra scelta; il soffione usa lo stesso puntino con
 * raggi dritti su due file e uno stelo.
 *
 * Qui i numeri sono "più o meno a caso": la regola non ricalca le linee una a
 * una, fa un disegno della stessa famiglia. Scale stimate: 3,9 px per mm nella
 * 23.14, 4,5 nella 23.14_#2.
 */

import { fasce, grafico, type Libreria } from '../../core/grammatica';
import { PEZZI, lineaPiegata } from './pezzi';

export const CORONE: Libreria = {
  ...PEZZI,

  // Viticcio: esce dritto, piega da una parte e poi dall'altra. Più scuro alla partenza.
  Viticcio: {
    ...lineaPiegata('Viticcio', 2.4, 120, fasce([0.1, 0.5, 1.1, 1.2, 0.7, -0.1, -0.8, -1.2, -1.0, -0.5])),
    lungo: { width: { grafico: grafico([[0, 1.15], [0.25, 1], [1, 0.8]]) } },
  },
  // Il viticcio più frequente nella foto: ondeggia tre volte, e l'ultima onda è la più stretta.
  'Viticcio a tre onde': {
    ...lineaPiegata('Viticcio a tre onde', 2.8, 190, fasce([0.1, 0.6, 1.0, 0.7, -0.2, -0.9, -1.2, -0.8, 0.1, 0.9, 1.5, 1.7])),
    lungo: { width: { grafico: grafico([[0, 1.15], [0.25, 1], [1, 0.8]]) } },
  },
  // Lo stesso gesto, ma in punta gira su se stesso.
  'Viticcio con ricciolo': {
    ...lineaPiegata('Viticcio con ricciolo', 4, 430, fasce([0.2, 0.5, 0.4, -0.2, -0.5, -0.3, 0.4, 1.4, 3, 4.6])),
    lungo: { width: { grafico: grafico([[0, 1.15], [0.25, 1], [1, 0.8]]) } },
  },
  // Ansa: esce, gira in punta e torna verso il centro, come un petalo vuoto.
  Ansa: {
    ...lineaPiegata('Ansa', 5, 215, fasce([-0.3, 0.1, 0.5, 1.0, 2.2, 2.4, 1.1, 0.5, 0.3, 0.1])),
    lungo: { width: { grafico: grafico([[0, 1.15], [0.25, 1], [1, 0.8]]) } },
  },
  // Lo stesso viticcio, allungato molto.
  'Viticcio lungo': {
    tipo: 'oggetto',
    nome: 'Viticcio lungo',
    parti: [
      {
        id: 'linea',
        oggetto: 'Viticcio',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4.2, caso: 2.4, tendenza: -0.4 },
          'passaggi/piega/gradi': { fisso: 80, caso: 35 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    regole: [],
  },

  // L'anemone: un puntino, uno spazio vuoto, tante linee attorno.
  Anemone: {
    tipo: 'oggetto',
    nome: 'Anemone',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 25,
          'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'corona',
        dove: { parte: 'puntino', etichetta: 'corona' },
        // Nella foto quasi tutti ondeggiano due o tre volte; qualcuno finisce con un ricciolo.
        cosa: { caso: [['Viticcio a tre onde', 13], ['Viticcio', 8], ['Viticcio con ricciolo', 2], [null, 2]] },
        come: { stacco: true, distanza: { fisso: 3.6, caso: 0.7 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3.3, caso: 1.5, tendenza: -0.2 },
          'passaggi/piega/gradi': { fisso: 150, caso: 60 },
          // Ogni viticcio ondeggia un po' a modo suo.
          'passaggi/tremolio/mm': { fisso: 1.1, caso: 0.6 },
          'passaggi/tremolio/onda': { fisso: 16, caso: 5 },
          // Quasi tutti girano dallo stesso verso, come nel disegno.
          'oggetto/specchiato': { caso: [[true, 1], [false, 4]] },
        },
      },
    ],
  },

  // L'anemone rado: lo stesso oggetto. Meno aperture, e la regola sceglie tra anse e viticci lunghi.
  'Anemone rado': {
    tipo: 'oggetto',
    nome: 'Anemone rado',
    parti: [
      {
        id: 'anemone',
        oggetto: 'Anemone',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': 12,
          'parte/puntino/aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 9 },
          'regole/corona/scelta': { caso: [['Ansa', 5], ['Viticcio lungo', 7]] },
          'regole/corona/come/distanza': { fisso: 2.6, caso: 0.6 },
          'regole/corona/cosa/passaggi/allunga/di': { fisso: 5, caso: 1.6 },
          'regole/corona/cosa/passaggi/piega/gradi': { fisso: 215, caso: 22 },
        },
      },
    ],
    regole: [],
  },

  // Il soffione: lo stesso puntino, raggi dritti su due file, uno stelo.
  Raggio: lineaPiegata('Raggio', 1.7, 0),
  'Stelo lungo': lineaPiegata('Stelo lungo', 12, -10, fasce([1, 1, 0.5, -0.2, -0.6, -1])),
  Soffione: {
    tipo: 'oggetto',
    nome: 'Soffione',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 36,
          'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 2.5 },
        },
      },
    ],
    regole: [
      // Lo stelo prende l'apertura che guarda in giù; i raggi le altre.
      {
        nome: 'stelo',
        dove: { parte: 'puntino', etichetta: 'corona', quali: [28] },
        cosa: 'Stelo lungo',
        come: { stacco: true, distanza: 3 },
      },
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        // Due file: due raggi partono vicino al puntino, il terzo più in fuori.
        come: { stacco: true, distanza: { turno: [4, 4.5, 11], caso: 1.2 } },
        ritocchi: {
          'passaggi/allunga/di': { turno: [1.9, 1.7, 1.2], caso: 0.7, tendenza: -0.3 },
          'passaggi/piega/gradi': { fisso: 0, caso: 9 },
        },
      },
    ],
  },
};
