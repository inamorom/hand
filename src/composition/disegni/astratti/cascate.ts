/**
 * Cascate astratte: cose che pendono e cadono, da una linea in alto o da un punto.
 *
 * Nessun fiore vero: catene di gesti che si attaccano uno alla fine dell'altro
 * (regole con `volte`), grappoli di anelli che ricadono da un arco, una scala
 * d'acqua con giunti a spigolo alternati, fili lunghi che in fondo si aprono in
 * piccole corone. y va verso l'alto: cadere = −90°.
 *
 * Tutto 1:1 (nessuna grandezza scritta). Ogni composizione è una regola: con
 * semi diversi fa disegni diversi della stessa famiglia. Numeri scelti a occhio
 * dall'agente (giro 1 delle composizioni astratte, 17/12).
 */

import { fasce, grafico, type Libreria } from '../../../core/grammatica';
import { PEZZI, lineaPiegata } from '../pezzi';

/** Un giunto che lascia cadere: la direzione è quella del foglio, verso il basso, più o meno. */
const GIU = (caso: number) => ({ rispettoA: 'foglio' as const, angolo: { fisso: -90, caso } });

export const CASCATE: Libreria = {
  ...PEZZI,

  // --- Gesti -----------------------------------------------------------------

  // Maglia: entra dritta, gira tutta in mezzo, esce dritta. A 360° è un anello pendente, a 60° una curva.
  Maglia: lineaPiegata('Maglia', 4, 360, fasce([0.1, 0.8, 1.3, 1.5, 1.5, 1.3, 0.8, 0.1])),
  // Serpe: una S simmetrica, gira da una parte e poi dall'altra quanto prima: esce nel verso in cui è entrata.
  Serpe: lineaPiegata('Serpe', 4, 0, fasce([0.6, 1.2, 0.6, -0.6, -1.2, -0.6])),
  // Onda: una S, gira da una parte e poi dall'altra.
  Onda: lineaPiegata('Onda', 6, 70, fasce([0.2, 1, 1.2, 0.4, -0.6, -1.3, -1.1, -0.3, 0.4, 0.8])),
  // Ricciolo: quasi dritto, poi si avvolge in punta, sempre più stretto.
  Ricciolo: lineaPiegata('Ricciolo', 4, 520, fasce([0.05, 0.1, 0.2, 0.4, 0.7, 1.1, 1.7, 2.5, 3.4, 4.4])),
  // Bacca: un anello chiuso, piccolo.
  Bacca: lineaPiegata('Bacca', 1.1, 330, fasce([0.7, 1, 1.1, 1.1, 1, 0.9])),
  // Ciglio: un tratto corto appena piegato, per le corone in fondo ai fili.
  Ciglio: lineaPiegata('Ciglio', 0.25, 25),

  // Architrave: la linea in alto da cui pende tutto. Non lascia segno.
  Architrave: {
    tipo: 'linea',
    nome: 'Architrave',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 120, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'ganci', quante: { fisso: 9, caso: 3, intero: true }, da: 0, a: 100, irregolarita: 45, direzione: -90 }],
  },

  // --- 1 · Pioggia di maglie ----------------------------------------------------
  // Un filo: maglie attaccate una alla fine dell'altra, sempre più corte e più arricciate,
  // a destra e a sinistra a turno. Quante maglie lo decide il filo, più o meno a caso.
  Filo: {
    tipo: 'oggetto',
    nome: 'Filo',
    parti: [
      {
        id: 'testa',
        oggetto: 'Onda',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2, caso: 1.6 },
          'passaggi/piega/gradi': { fisso: 0, caso: 20 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    regole: [
      {
        nome: 'maglie',
        dove: { parte: 'testa', etichetta: 'fine' },
        // Prima onde, poi anelli: il filo si arriccia scendendo (per ordine).
        cosa: { ordine: [[0.26, 'Serpe'], [1, 'Maglia']] },
        volte: { fisso: 7, caso: 3, intero: true },
        ritocchi: {
          // Sempre più corte (a passi) …
          'passaggi/allunga/di': { passi: { da: 4.2, passo: -0.35, min: 1.6 }, caso: 0.3 },
          // … e sempre più piegate (per ordine): la S si gonfia, l'anello resta un giro intero.
          'passaggi/piega/gradi': { ordine: grafico([[0, 30], [0.26, 90], [0.27, 360], [1, 360]]), caso: 8 },
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
    ],
  },
  'Pioggia di maglie': {
    tipo: 'oggetto',
    nome: 'Pioggia di maglie',
    parti: [{ id: 'trave', oggetto: 'Architrave' }],
    regole: [
      {
        nome: 'fili',
        dove: { parte: 'trave', etichetta: 'ganci' },
        cosa: { caso: [['Filo', 6], [null, 1]] },
        come: { stacco: true, ...GIU(8) },
      },
    ],
  },

  // --- 2 · Scala d'acqua ---------------------------------------------------------
  // Una linea sola a terrazze: mensola, salto che si piega giù (liscio), spigolo, mensola
  // dall'altra parte, salto all'incontrario… Dal bordo di ogni salto pende un velo di fili.
  Mensola: lineaPiegata('Mensola', 2, 0, fasce([1])),
  Salto: {
    // Gira tutto all'inizio (il bordo), poi cade quasi dritto.
    ...lineaPiegata('Salto', 2.4, -90, fasce([1.4, 1.8, 1.6, 0.9, 0.2, 0.05, 0.05, 0.05])),
    aperture: [
      {
        etichetta: 'velo',
        quante: { fisso: 5, caso: 2, intero: true },
        da: 2,
        a: 22,
        irregolarita: 30,
        direzione: -90,
      },
    ],
  },
  Velo: lineaPiegata('Velo', 1, 0, fasce([0.3, -0.5, 0.6, -0.4, 0.2])),
  "Scala d'acqua": {
    tipo: 'oggetto',
    nome: "Scala d'acqua",
    parti: [{ id: 'cima', oggetto: 'Mensola', ritocchi: { 'passaggi/allunga/di': { fisso: 3.6, caso: 0.8 } } }],
    regole: [
      {
        nome: 'terrazze',
        dove: { parte: 'cima', etichetta: 'fine' },
        cosa: { turno: ['Salto', 'Mensola'] },
        volte: { fisso: 10, caso: 2.4, intero: true },
        come: {
          continuita: { turno: ['liscio', 'spigolo'] },
          // In fondo al salto la linea riparte di spigolo, una volta a sinistra e una a destra.
          angolo: { turno: [0, -90, 0, 90], caso: 2.5 },
        },
        ritocchi: {
          // Salti sempre più lunghi, mensole più o meno lunghe.
          'passaggi/allunga/di': { turno: [2.6, 3.6], caso: 0.9 },
          'passaggi/piega/gradi': { turno: [-90, 0, -90, 0], caso: 3 },
          'oggetto/specchiato': { turno: [false, false, true, false] },
        },
      },
      {
        nome: 'velo',
        dove: { parte: 'terrazze', etichetta: 'velo' },
        cosa: { caso: [['Velo', 6], [null, 1]] },
        come: { stacco: true, distanza: 1.4, ...GIU(3) },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.6, caso: 0.8, tendenza: -0.2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 6 },
        },
      },
    ],
  },

  // --- 3 · Grappoli dall'arco -------------------------------------------------------
  Arco: {
    ...lineaPiegata('Arco', 11, -150, fasce([0.6, 1, 1.2, 1.2, 1, 0.6])),
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'pendenti', quante: { fisso: 9, caso: 2, intero: true }, da: 8, a: 92, irregolarita: 35, direzione: -90 }],
  },
  Peduncolo: lineaPiegata('Peduncolo', 2, 0, fasce([0.4, 1, 0.4])),
  // Un grappolo: un peduncolo che cade, un nodo, e tre-cinque anelli piccoli a ventaglio.
  Grappolo: {
    tipo: 'oggetto',
    nome: 'Grappolo',
    parti: [
      {
        id: 'peduncolo',
        oggetto: 'Peduncolo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2, caso: 1.4, tendenza: 0.3 },
          'passaggi/piega/gradi': { fisso: 0, caso: 14 },
        },
      },
    ],
    regole: [
      {
        nome: 'nodo',
        dove: { parte: 'peduncolo', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 1.2 },
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -60], [1, 60]]), caso: 6 },
        },
      },
      {
        nome: 'bacche',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: { caso: [['Bacca', 4], [null, 1]] },
        come: { stacco: true, distanza: 1.5 },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.8, caso: 0.25 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },
  // Un filo corto che finisce in due-tre maglie strette.
  Pendaglio: {
    tipo: 'oggetto',
    nome: 'Pendaglio',
    parti: [{ id: 'peduncolo', oggetto: 'Peduncolo', ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 1.5 } } }],
    regole: [
      {
        nome: 'maglie',
        dove: { parte: 'peduncolo', etichetta: 'fine' },
        cosa: 'Maglia',
        volte: { fisso: 3, caso: 1.4, intero: true },
        ritocchi: {
          'passaggi/allunga/di': { passi: { da: 1.8, passo: -0.35, min: 0.9 } },
          'passaggi/piega/gradi': { fisso: 360, caso: 30 },
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
    ],
  },
  "Grappoli dall'arco": {
    tipo: 'oggetto',
    nome: "Grappoli dall'arco",
    parti: [{ id: 'arco', oggetto: 'Arco', angolo: 75 }],
    regole: [
      {
        nome: 'grappoli',
        dove: { parte: 'arco', etichetta: 'pendenti' },
        cosa: { caso: [['Grappolo', 5], ['Pendaglio', 3], [null, 1]] },
        come: { stacco: true, distanza: 1.5, ...GIU(5) },
        // Al centro dell'arco pendono più lunghi: l'orlo fa una U.
        ritocchi: {
          'parte/peduncolo/passaggi/allunga/di': { ordine: grafico([[0, 1.3], [0.5, 4.6], [1, 1.3]]), caso: 0.7 },
        },
      },
    ],
  },

  // --- 4 · Fili con corone ----------------------------------------------------------
  // Da un punto in alto un ventaglio di fili lunghi che cadono; in fondo ognuno si apre in una corona.
  'Filo lungo': {
    ...lineaPiegata('Filo lungo', 6, 20, fasce([0.6, 1, 0.5, -0.4, -1, -0.6, 0.3, 0.9])),
    passaggi: [
      { tipo: 'allunga', valori: { di: 6 } },
      { tipo: 'piega', valori: { gradi: 20 }, grafici: { lungo: fasce([0.6, 1, 0.5, -0.4, -1, -0.6, 0.3, 0.9]) } },
      // Il peso: escono di lato e poi ricadono, come un salice.
      { tipo: 'tira-verso-un-lato', valori: { verso: -90, forza: 0.5 } },
    ],
  },
  'Fili con corone': {
    tipo: 'oggetto',
    nome: 'Fili con corone',
    parti: [
      {
        id: 'sorgente',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 13, caso: 3, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, 175], [1, 365]]), caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'fili',
        dove: { parte: 'sorgente', etichetta: 'corona' },
        cosa: 'Filo lungo',
        come: { stacco: true, distanza: 3 },
        ritocchi: {
          // I fili di mezzo sono i più lunghi.
          'passaggi/allunga/di': { ordine: grafico([[0, 5], [0.5, 10], [1, 5]]), caso: 2.2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 30 },
          'passaggi/tira-verso-un-lato/forza': { fisso: 0.5, caso: 0.25 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'nodi',
        dove: { parte: 'fili', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 1.6 },
        ritocchi: {
          'aperture/corona/quante': { fisso: 6, caso: 1.5, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -80], [1, 80]]), caso: 6 },
        },
      },
      {
        nome: 'corone',
        dove: { parte: 'nodi', etichetta: 'corona' },
        cosa: { caso: [['Ciglio', 5], ['Bacca', 1], [null, 1]] },
        come: { stacco: true, distanza: 1.3 },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.45, caso: 0.15 },
          'passaggi/piega/gradi': { fisso: 0, caso: 40 },
        },
      },
    ],
  },

  // --- 5 · Goccia che si sdoppia ------------------------------------------------------
  // Una forcella: una linea appena curva che in fondo ha due aperture, una a sinistra e una a destra.
  Forcella: {
    ...lineaPiegata('Forcella', 2, 0, fasce([0.5, 1, 0.5])),
    fine: false,
    aperture: [{ etichetta: 'rami', quante: 2, da: 100, a: 100, direzione: { turno: [26, -26] } }],
  },
  'Goccia che si sdoppia': {
    tipo: 'oggetto',
    nome: 'Goccia che si sdoppia',
    parti: [
      {
        id: 'radice',
        oggetto: 'Forcella',
        angolo: -90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 20 } },
      },
    ],
    regole: [
      {
        nome: 'rami',
        dove: { parte: 'radice', etichetta: 'rami' },
        // Ogni tanto un ramo si ferma prima.
        cosa: { caso: [['Forcella', 9], [null, 1]] },
        volte: { fisso: 4, caso: 0.6, intero: true },
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: -90, forza: { fisso: 0.22, caso: 0.1 } } }] },
        ritocchi: {
          // Ogni generazione è più corta e si piega di più.
          'passaggi/allunga/di': { passi: { da: 2.8, passo: -0.45, min: 1 }, caso: 0.5 },
          'passaggi/piega/gradi': { passi: { da: 5, passo: 18, max: 80 }, caso: 15 },
          'aperture/rami/direzione': { turno: [30, -30], caso: 10 },
        },
        // Il ramo di sinistra (aperture dispari) gira a sinistra, quello di destra a destra.
        singoli: Object.fromEntries(Array.from({ length: 32 }, (_, i) => [i + 1, { 'oggetto/specchiato': i % 2 === 1 }])),
      },
      {
        nome: 'gocce',
        dove: { parte: 'rami', etichetta: 'rami' },
        cosa: { caso: [['Ricciolo', 3], ['Bacca', 2], [null, 2]] },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.6, caso: 0.25 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },
};
