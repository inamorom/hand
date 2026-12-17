/**
 * Mazzi astratti (composizioni del 17/12, giro 1).
 *
 * Tanti steli che partono da un nodo (o da una base) e in cima portano un
 * gesto: scoppi di raggi, riccioli, gocce, zig-zag, forcelle, piccoli mazzi
 * dentro il mazzo. Nessun fiore vero: solo gesti che ricordano i fiori.
 *
 * Ogni composizione è una REGOLA: numero di steli, lunghezze, pieghe e gesti
 * in cima cambiano con il seme. Tutto 1:1 (nessuna grandezza scritta): i
 * pezzi piccoli sono piccoli perché le loro linee sono corte, non perché
 * rimpiccioliti. Numeri scelti a occhio dall'agente.
 */

import { fasce, grafico, type Libreria, type Linea, type PuntoForma } from '../../../core/grammatica';
import { CORONE } from '../corone';
import { FIORI } from '../fiori';
import { lineaPiegata } from '../pezzi';

/** Un nodo che non lascia segno: tutte le aperture nello stesso punto, a ventaglio. */
const nodo = (nome: string, quante: number | { fisso: number; caso: number; intero: true }, daGradi: number, aGradi: number, caso = 4): Linea => ({
  tipo: 'linea',
  nome,
  penna: { penna: 'nessuna' },
  forma: {
    punti: [
      { x: 0, y: 0 },
      { x: 0.2, y: 0 },
    ],
  },
  inizio: false,
  fine: false,
  aperture: [
    {
      etichetta: 'ventaglio',
      quante,
      da: 0,
      a: 0,
      direzione: { ordine: grafico([[0, daGradi], [1, aGradi]]), caso },
    },
  ],
});

/** Il legaccio: una molla di giri ellittici attorno alla vita del mazzo legato. */
const molla = (giri: number, largo: number, alto: number, passo: number): PuntoForma[] => {
  const punti: PuntoForma[] = [];
  const n = Math.round(giri * 8);
  for (let i = 0; i <= n; i++) {
    const t = (i / 8) * Math.PI * 2;
    punti.push({ x: largo * Math.cos(t + Math.PI), y: alto * Math.sin(t + Math.PI) + (passo * i) / 8 });
  }
  return punti;
};

/** I gesti in cima agli steli, con il loro peso nella scelta a caso. */
const TESTE: Array<[string, number]> = [
  ['Scoppio', 5],
  ['Ricciolo', 4],
  ['Goccia', 4],
  ['Lampo', 3],
  ['Forcella', 3],
  ['Pastorale', 3],
  ['Occhiolino', 2],
  ['Bottone', 2],
  ['Viticcio a tre onde', 2],
];

export const MAZZI: Libreria = {
  ...CORONE,
  ...FIORI,

  // --- Gesti in cima -------------------------------------------------------

  // Ricciolo: esce quasi dritto e si chiude su se stesso, sempre più stretto.
  Ricciolo: lineaPiegata('Ricciolo', 2.4, 620, grafico([[0, 0.1], [0.35, 0.6], [1, 3.2]])),
  // Goccia: un anello che gira tutto nel mezzo e torna vicino alla partenza.
  Goccia: lineaPiegata('Goccia', 1.25, 330, fasce([0.05, 0.3, 1.2, 1.8, 1.8, 1.2, 0.3, 0.05])),
  // Pastorale: va su dritto e in fondo si arrotola di colpo.
  Pastorale: lineaPiegata('Pastorale', 1.6, 300, fasce([0, 0, 0, 0.1, 0.6, 2.2, 3.2, 3.6])),
  // Lampo: tre spigoli secchi, alternati.
  Lampo: {
    tipo: 'linea',
    nome: 'Lampo',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: 1.3 } },
      { tipo: 'piega', valori: { gradi: 0 }, grafici: { spigoli: grafico([[0.3, 125], [0.55, -130], [0.8, 120]]) } },
    ],
  },
  // Occhiolino: l'occhiello dei fiori di Gio, ma corto (una linea sua, non rimpicciolita).
  Occhiolino: lineaPiegata('Occhiolino', 2.6, 470, fasce([0.21, 0.55, 2.47, 1.69, 1.54, 1.16, 0.68, 0.59, 0.71, 0.74, 0.77, 0.8, 1.04, 1.59, 1.14, 0.21])),
  // Bottone: solo un puntino, staccato dalla punta.
  Bottone: {
    tipo: 'oggetto',
    nome: 'Bottone',
    parti: [{ id: 'punto', oggetto: 'Puntino', ritocchi: { 'aperture/corona/quante': 0 } }],
    regole: [],
  },
  // Scoppio: un puntino staccato e una corona di raggi corti, di lunghezze a turno.
  'Raggio corto': lineaPiegata('Raggio corto', 0.35, 0),
  Scoppio: {
    tipo: 'oggetto',
    nome: 'Scoppio',
    parti: [
      {
        id: 'punto',
        oggetto: 'Puntino',
        x: 3.2,
        ritocchi: {
          'aperture/corona/quante': { fisso: 9, caso: 3, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 6 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'punto', etichetta: 'corona' },
        cosa: { caso: [['Raggio corto', 9], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 1.6, caso: 0.4 } },
        ritocchi: { 'passaggi/allunga/di': { turno: [0.35, 0.22, 0.3], caso: 0.08 } },
      },
    ],
  },
  // Forcella: la punta si divide in tre rametti corti, quello di mezzo più lungo.
  'Nodo di forcella': nodo('Nodo di forcella', 3, -38, 38, 6),
  Rametto: lineaPiegata('Rametto', 0.6, 0),
  Forcella: {
    tipo: 'oggetto',
    nome: 'Forcella',
    parti: [{ id: 'nodo', oggetto: 'Nodo di forcella' }],
    regole: [
      {
        nome: 'rametti',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Rametto',
        ritocchi: {
          'passaggi/allunga/di': { turno: [0.55, 0.85, 0.5], caso: 0.12 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -25], [1, 25]]), caso: 10 },
        },
      },
    ],
  },

  // --- Steli -----------------------------------------------------------------

  Stelo: lineaPiegata('Stelo', 5, 0, fasce([0.4, 0.8, 1, 1.2, 1.4])),
  'Nodo del mazzo': nodo('Nodo del mazzo', { fisso: 9, caso: 2, intero: true }, -48, 48, 3),

  // 1 · Ventaglio: un nodo in basso, steli a ventaglio (più lunghi in mezzo, più piegati ai lati),
  // in cima a ognuno un gesto scelto a caso.
  Ventaglio: {
    tipo: 'oggetto',
    nome: 'Ventaglio',
    parti: [{ id: 'nodo', oggetto: 'Nodo del mazzo', angolo: 90 }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 3.6], [0.5, 6.4], [1, 3.9]]), caso: 0.9 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -38], [0.5, 0], [1, 38]]), caso: 10 },
          'passaggi/tremolio/mm': { fisso: 0.5, caso: 0.3 },
          'passaggi/tremolio/onda': 22,
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: TESTE },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // 2 · Mazzo annidato: pochi steli lunghi; in cima a ognuno un mazzolino; in cima ai suoi
  // steli corti uno scoppio di raggi. Lo stesso nodo a ventaglio a due livelli.
  'Nodo del mazzolino': nodo('Nodo del mazzolino', { fisso: 5, caso: 1, intero: true }, -42, 42, 6),
  'Stelo corto': lineaPiegata('Stelo corto', 1.3, 0, fasce([0.5, 1, 1.5])),
  Mazzolino: {
    tipo: 'oggetto',
    nome: 'Mazzolino',
    parti: [{ id: 'nodo', oggetto: 'Nodo del mazzolino' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo corto',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 1.0], [0.5, 1.5], [1, 1.0]]), caso: 0.25 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -30], [1, 30]]), caso: 8 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Scoppio', 6], ['Bottone', 2], ['Ricciolo', 1]] },
        ritocchi: {
          'parte/punto/aperture/corona/quante': { fisso: 7, caso: 2, intero: true },
          'regole/raggi/come/distanza': { fisso: 1.2, caso: 0.3 },
          'regole/raggi/cosa/passaggi/allunga/di': { turno: [0.22, 0.14], caso: 0.05 },
          'passaggi/allunga/di': 1.4,
        },
      },
    ],
  },
  'Nodo largo': nodo('Nodo largo', { fisso: 4, caso: 1, intero: true }, -40, 40, 8),
  'Mazzo annidato': {
    tipo: 'oggetto',
    nome: 'Mazzo annidato',
    parti: [{ id: 'nodo', oggetto: 'Nodo largo', angolo: 90 }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 4.6], [0.5, 7.2], [1, 4.8]]), caso: 1.2 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -30], [1, 30]]), caso: 12 },
          'passaggi/tremolio/mm': { fisso: 0.6, caso: 0.3 },
          'passaggi/tremolio/onda': 25,
        },
      },
      {
        nome: 'mazzolini',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: 'Mazzolino',
      },
    ],
  },

  // 3 · Mazzo legato: gli steli partono larghi da una base, si stringono alla vita e si
  // riaprono più larghi in alto; un legaccio a molla tiene la vita.
  'Base del mazzo': {
    tipo: 'linea',
    nome: 'Base del mazzo',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 16, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'piedi', quante: { fisso: 9, caso: 2, intero: true }, da: 0, a: 100, irregolarita: 30, direzione: 90 }],
  },
  // Lo stelo legato: parte dritto, gira verso il centro, va dritto fino alla vita (a circa 25 mm),
  // poi gira dall'altra parte più del doppio e si riapre in fuori. Quanto gira lo dice l'ordine.
  'Stelo legato': lineaPiegata('Stelo legato', 7, 0, fasce([0.6, 0.6, 0, -0.7, -1.4, -0.9, -0.2, 0, 0, 0])),
  Legaccio: {
    tipo: 'linea',
    nome: 'Legaccio',
    forma: { punti: molla(3.2, 2.6, 0.9, 1.1) },
  },
  'Mazzo legato': {
    tipo: 'oggetto',
    nome: 'Mazzo legato',
    parti: [
      { id: 'base', oggetto: 'Base del mazzo' },
      // La molla parte dal suo primo punto (a sinistra): 2,6 mm prima del centro, attorno alla vita.
      { id: 'legaccio', oggetto: 'Legaccio', x: 5.4, y: 25.5 },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'base', etichetta: 'piedi' },
        cosa: 'Stelo legato',
        ritocchi: {
          // Gli steli ai lati girano di più, quelli in mezzo quasi niente; i due lati girano opposti.
          'passaggi/piega/gradi': { ordine: grafico([[0, -95], [1, 95]]), caso: 6 },
          'passaggi/allunga/di': { fisso: 7, caso: 0.6 },
          'passaggi/tremolio/mm': { fisso: 0.35, caso: 0.15 },
          'passaggi/tremolio/onda': 20,
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Scoppio', 5], ['Ricciolo', 4], ['Lampo', 2], ['Forcella', 3], ['Bottone', 3], ['Goccia', 1]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // 4 · Mazzo che pende: steli tutti da una parte, tirati giù dal peso sempre di più
  // dal primo all'ultimo; in cima gesti che pendono. Il seme sceglie il lato.
  'Nodo storto': nodo('Nodo storto', { fisso: 8, caso: 2, intero: true }, -25, 60, 5),
  'Stelo che pende': {
    tipo: 'linea',
    nome: 'Stelo che pende',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: 5 } },
      { tipo: 'piega', valori: { gradi: 0 }, grafici: { lungo: fasce([0.3, 0.7, 1, 1.4, 1.8]) } },
      { tipo: 'tira-verso-un-lato', valori: { verso: -90, forza: 0 } },
      { tipo: 'tremolio', valori: { mm: 0.4, onda: 20 } },
    ],
  },
  // Dentro: il mazzo coricato (il suo "su" è il suo asse x), così lo specchio lo gira a destra o a sinistra.
  'Mazzo coricato': {
    tipo: 'oggetto',
    nome: 'Mazzo coricato',
    parti: [{ id: 'nodo', oggetto: 'Nodo storto' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo che pende',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 4], [1, 7.5]]), caso: 0.8 },
          'passaggi/piega/gradi': { ordine: grafico([[0, 5], [1, 40]]), caso: 8 },
          'passaggi/tira-verso-un-lato/forza': { ordine: grafico([[0, 0.05], [1, 0.7]]), caso: 0.1 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Goccia', 4], ['Scoppio', 3], ['Pastorale', 3], ['Ricciolo', 2], ['Bottone', 2]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 2]] } },
      },
    ],
  },

  'Mazzo che pende': {
    tipo: 'oggetto',
    nome: 'Mazzo che pende',
    parti: [
      {
        id: 'mazzo',
        oggetto: 'Mazzo coricato',
        angolo: 90,
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
    regole: [],
  },

  // 5 · Mazzo che si divide: tre steli; ognuno in cima si apre in due, e ognuno di quei due
  // ancora in due, sempre più corti (una catena: la stessa regola rifatta su ciò che ha appena attaccato).
  'Nodo a due': nodo('Nodo a due', 2, -30, 30, 9),
  Ramo: {
    tipo: 'oggetto',
    nome: 'Ramo',
    parti: [{ id: 'stelo', oggetto: 'Stelo' }],
    regole: [{ nome: 'nodo', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Nodo a due' }],
  },
  'Nodo a tre': nodo('Nodo a tre', { fisso: 3, caso: 1, intero: true }, -35, 35, 6),
  'Mazzo che si divide': {
    tipo: 'oggetto',
    nome: 'Mazzo che si divide',
    parti: [{ id: 'nodo', oggetto: 'Nodo a tre', angolo: 90 }],
    regole: [
      {
        nome: 'rami',
        dove: { etichetta: 'ventaglio' },
        cosa: { caso: [['Ramo', 12], [null, 1]] },
        volte: { fisso: 3.6, caso: 0.5, intero: true },
        ritocchi: {
          'parte/stelo/passaggi/allunga/di': { ordine: grafico([[0, 3.2], [1, 1.2]]), caso: 0.35 },
          'parte/stelo/passaggi/piega/gradi': { fisso: 0, caso: 30 },
          'parte/stelo/passaggi/tremolio/mm': { fisso: 0.3, caso: 0.2 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'rami', etichetta: 'ventaglio' },
        cosa: { caso: [['Bottone', 4], ['Ricciolo', 3], ['Scoppio', 2], ['Goccia', 2], [null, 2]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },
};
