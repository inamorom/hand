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
      // Spento (forza 0): un ritocco lo accende per piegare tutto il ventaglio da una parte.
      passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0 } }],
    },
  ],
});

/** Legature: linee che partono con un tratto dritto verso +x (così si attaccano senza girare). */
const legatura = (giri: number, largo: number, alto: number, passo: number, coda = 1.5): PuntoForma[] => {
  const punti: PuntoForma[] = [
    { x: 0, y: 0 },
    { x: coda, y: 0, continuita: 'spigolo' },
  ];
  const n = Math.round(giri * 10);
  for (let i = 1; i <= n; i++) {
    const t = (i / 10) * Math.PI * 2;
    punti.push({ x: coda + largo - largo * Math.cos(t), y: -alto * Math.sin(t) + (passo * i) / 10 });
  }
  return punti;
};

/** I gesti in cima agli steli, con il loro peso nella scelta a caso. */
const TESTE: Array<[string, number]> = [
  ['Scoppio', 5],
  ['Ricciolo', 4],
  ['Goccia', 4],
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
  // La base sfalsata: una linea che non lascia segno, lunga 12 mm; gli steli partono a distanze irregolari.
  'Base sfalsata': {
    tipo: 'linea',
    nome: 'Base sfalsata',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 12, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [
      {
        etichetta: 'ventaglio',
        quante: { fisso: 9, caso: 2, intero: true },
        da: 0,
        a: 100,
        irregolarita: 70,
        direzione: { ordine: grafico([[0, 142], [1, 38]]), caso: 4 },
        passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0 } }],
      },
    ],
  },

  // 1 · Ventaglio: un nodo in basso, steli a ventaglio (più lunghi in mezzo, più piegati ai lati),
  // in cima a ognuno un gesto scelto a caso.
  Ventaglio: {
    tipo: 'oggetto',
    nome: 'Ventaglio',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Base sfalsata',
        x: -6,
        // Il seme piega tutto il ventaglio da una parte: verso da 0° (destra) a 180° (sinistra), forza a caso.
        ritocchi: {
          'aperture/ventaglio/passaggi/tira-verso-un-lato/verso': { fisso: 90, caso: 90 },
          'aperture/ventaglio/passaggi/tira-verso-un-lato/forza': { fisso: 0.3, caso: 0.22 },
        },
      },
    ],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 3.6], [0.5, 6.4], [1, 3.9]]), caso: 1.1 },
          'passaggi/piega/gradi': { ordine: grafico([[0, 38], [0.5, 0], [1, -38]]), caso: 12 },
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

  // 2 · Mazzo annidato: pochi steli lunghi; in cima a ognuno, a caso, un mazzolino, un ricciolo,
  // un viticcio o niente; il mazzolino in cima ai suoi steli può avere un mazzolino più piccolo,
  // e quello un puntino con raggi. La profondità (1–3 mazzi uno dentro l'altro) la sceglie il caso, ramo per ramo.
  'Nodo del mazzolino': nodo('Nodo del mazzolino', { fisso: 5, caso: 1.4, intero: true }, -42, 42, 7),
  'Nodo del mazzetto': nodo('Nodo del mazzetto', { fisso: 4, caso: 1, intero: true }, -36, 36, 8),
  'Stelo corto': lineaPiegata('Stelo corto', 1.3, 0, fasce([0.5, 1, 1.5])),
  'Stelo cortissimo': lineaPiegata('Stelo cortissimo', 0.7, 0, fasce([0.5, 1, 1.5])),
  'Ricciolo piccolo': lineaPiegata('Ricciolo piccolo', 1.2, 560, grafico([[0, 0.1], [0.35, 0.6], [1, 3.2]])),
  // Scoppi più piccoli, ognuno con i suoi numeri (così la scelta a caso non porta ritocchi che non servono).
  'Raggio cortissimo': lineaPiegata('Raggio cortissimo', 0.2, 0),
  'Scoppio piccolo': {
    tipo: 'oggetto',
    nome: 'Scoppio piccolo',
    parti: [
      {
        id: 'punto',
        oggetto: 'Puntino',
        x: 2.4,
        ritocchi: {
          'aperture/corona/quante': { fisso: 7, caso: 2, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'punto', etichetta: 'corona' },
        cosa: 'Raggio cortissimo',
        come: { stacco: true, distanza: { fisso: 1.2, caso: 0.3 } },
        ritocchi: { 'passaggi/allunga/di': { turno: [0.22, 0.14], caso: 0.05 } },
      },
    ],
  },
  Scoppietto: {
    tipo: 'oggetto',
    nome: 'Scoppietto',
    parti: [
      {
        id: 'punto',
        oggetto: 'Puntino',
        x: 2,
        ritocchi: {
          'aperture/corona/quante': { fisso: 5, caso: 1.5, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'punto', etichetta: 'corona' },
        cosa: 'Raggio cortissimo',
        come: { stacco: true, distanza: { fisso: 1, caso: 0.2 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.16, caso: 0.05 } },
      },
    ],
  },
  // Il mazzetto: il mazzo più piccolo, steli di 7 mm, in cima puntini con pochi raggi o niente.
  Mazzetto: {
    tipo: 'oggetto',
    nome: 'Mazzetto',
    parti: [{ id: 'nodo', oggetto: 'Nodo del mazzetto' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo cortissimo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.7, caso: 0.2 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -25], [1, 25]]), caso: 10 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 2], ['Bottone', 3], [null, 2]] },
      },
    ],
  },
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
          'passaggi/allunga/di': { ordine: grafico([[0, 1.0], [0.5, 1.5], [1, 1.0]]), caso: 0.3 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -30], [1, 30]]), caso: 12 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Mazzetto', 3], ['Ricciolo piccolo', 3], ['Bottone', 2], ['Scoppio piccolo', 1], [null, 2]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },
  'Nodo largo': nodo('Nodo largo', { fisso: 4.6, caso: 1, intero: true }, -42, 42, 8),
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
        cosa: { caso: [['Mazzolino', 9], ['Ricciolo', 2], ['Viticcio a tre onde', 1]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // 3 · Mazzo legato: tutto parte dalla vita, un punto vuoto. Sotto, gambi a ventaglio stretto
  // (lunghezza e curva a caso); sopra, steli a ventaglio largo; attorno alla vita una legatura
  // scelta a caso (molla, anello, otto), larga e un po' storta. L'altezza della vita è un Valore
  // con nome (`vita`): la lunghezza dei gambi sotto; legatura e steli stanno sempre alla vita.
  Vita: {
    tipo: 'linea',
    nome: 'Vita',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: -6, y: 0 },
        { x: 6, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [
      // La legatura parte dal capo sinistro della vita (6 mm prima del centro) e la circonda.
      { etichetta: 'legatura', quante: 1, da: 0, a: 0, direzione: 0, giunto: { stacco: true, distanza: 0 } },
      // I gambi sotto: un ventaglio stretto che guarda in giù, largo a caso.
      {
        etichetta: 'sotto',
        quante: { fisso: 7, caso: 2, intero: true },
        da: 50,
        a: 50,
        direzione: { ordine: grafico([[0, -68], [1, -112]]), caso: 6 },
      },
      {
        etichetta: 'sopra',
        quante: { fisso: 7, caso: 2, intero: true },
        da: 50,
        a: 50,
        direzione: { ordine: grafico([[0, 32], [1, 148]]), caso: 6 },
        passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0 } }],
      },
    ],
  },
  Gambo: {
    tipo: 'linea',
    nome: 'Gambo',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    },
    passaggi: [
      // «vita» (quanto è alta la vita, in 10 mm) e «varia» (± per ogni gambo) si moltiplicano.
      { tipo: 'allunga', valori: { di: 2.5 } },
      { tipo: 'allunga', nome: 'varia', valori: { di: 1 } },
      { tipo: 'piega', valori: { gradi: 0 }, grafici: { lungo: fasce([1, 1, 0.6, -0.4]) } },
      { tipo: 'tremolio', valori: { mm: 0.3, onda: 18 } },
    ],
  },
  // Ogni legatura è un po' più larga o più stretta, più alta o più bassa (i numeri sono suoi).
  Molla: { tipo: 'linea', nome: 'Molla', forma: { punti: legatura(1.6, 5.5, 3, 3, 0.5) }, passaggi: [
      { tipo: 'allunga', valori: { di: { fisso: 1, caso: 0.12 } } },
      { tipo: 'di-lato', valori: { di: { fisso: 1, caso: 0.3 } } },
    ], },
  Anello: { tipo: 'linea', nome: 'Anello', forma: { punti: legatura(1.1, 5.8, 3.4, 1.4, 0.3) }, passaggi: [
      { tipo: 'allunga', valori: { di: { fisso: 1, caso: 0.12 } } },
      { tipo: 'di-lato', valori: { di: { fisso: 1, caso: 0.3 } } },
    ], },
  Otto: {
    tipo: 'linea',
    nome: 'Otto',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 2, y: 0, continuita: 'spigolo' },
        { x: 5, y: 1.8 },
        { x: 8, y: 0 },
        { x: 11, y: -1.8 },
        { x: 14, y: 0 },
        { x: 11, y: 1.8 },
        { x: 8, y: 0 },
        { x: 5, y: -1.8 },
        { x: 2.5, y: -0.6 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: { fisso: 1, caso: 0.12 } } },
      { tipo: 'di-lato', valori: { di: { fisso: 1, caso: 0.3 } } },
    ],
  },
  // Ciò che sta dentro: il mazzo dritto. Fuori, "Mazzo legato" lo attacca a un punto di terra
  // con un'apertura girata a caso, così tutto il mazzo pende un po' da una parte.
  'Mazzo legato dritto': {
    tipo: 'oggetto',
    nome: 'Mazzo legato dritto',
    valori: {
      vita: { valore: { fisso: 2.6, caso: 1 }, a: ['regole/sotto/cosa/passaggi/allunga/di'] },
    },
    parti: [
      {
        id: 'vita',
        oggetto: 'Vita',
        // Il mazzo arriva girato verso l'alto: la vita torna orizzontale.
        angolo: -90,
        ritocchi: {
          'aperture/sopra/passaggi/tira-verso-un-lato/verso': { fisso: 90, caso: 90 },
          'aperture/sopra/passaggi/tira-verso-un-lato/forza': { fisso: 0.2, caso: 0.2 },
          'aperture/sotto/direzione': { ordine: grafico([[0, -75], [1, -105]]), caso: 9 },
        },
      },
    ],
    regole: [
      {
        nome: 'legatura',
        dove: { parte: 'vita', etichetta: 'legatura' },
        // Spesso niente: la vita resta un vuoto tra i gambi e gli steli.
        cosa: { caso: [[null, 4], ['Anello', 2], ['Otto', 1], ['Molla', 1]] },
        come: { rispettoA: 'apertura', angolo: { fisso: 0, caso: 6 }, distanza: 0 },
      },
      {
        nome: 'sotto',
        dove: { parte: 'vita', etichetta: 'sotto' },
        cosa: 'Gambo',
        // La vita vuota: gambi e steli partono a 2–4 mm dal centro.
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: {
          'passaggi/varia/di': { fisso: 1, caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 0, caso: 45 },
        },
      },
      {
        nome: 'steli',
        dove: { parte: 'vita', etichetta: 'sopra' },
        cosa: 'Stelo',
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 3.4], [0.5, 5.6], [1, 3.4]]), caso: 1 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -40], [1, 40]]), caso: 12 },
          'passaggi/tremolio/mm': { fisso: 0.4, caso: 0.2 },
          'passaggi/tremolio/onda': 22,
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Ricciolo', 4], ['Goccia', 3], ['Pastorale', 2], ['Bottone', 2], ['Scoppio', 1], [null, 2]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  'Terra storta': {
    tipo: 'linea',
    nome: 'Terra storta',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 1, da: 0, a: 0, direzione: { fisso: 90, caso: 16 } }],
  },
  'Mazzo legato': {
    tipo: 'oggetto',
    nome: 'Mazzo legato',
    parti: [{ id: 'terra', oggetto: 'Terra storta' }],
    regole: [
      {
        nome: 'mazzo',
        dove: { parte: 'terra', etichetta: 'attacco' },
        cosa: 'Mazzo legato dritto',
        come: { stacco: true, distanza: 0 },
      },
    ],
  },

  // 4 · Mazzo che pende: steli tutti da una parte, tirati giù dal peso sempre di più
  // dal primo all'ultimo; in cima gesti che pendono. Il seme sceglie il lato.
  'Nodo storto': nodo('Nodo storto', { fisso: 9, caso: 1.5, intero: true }, -25, 60, 5),
  // Il ricciolo grande: almeno uno per mazzo, sul gambo che pende di più.
  'Ricciolo grande': lineaPiegata('Ricciolo grande', 6, 900, grafico([[0, 0.15], [0.4, 0.5], [1, 3.4]])),
  // Il pendaglio: un filo che cade e una catena di gocce e riccioli piccoli appesi uno sotto l'altro.
  'Filo che pende': {
    tipo: 'linea',
    nome: 'Filo che pende',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    },
    passaggi: [
      { tipo: 'allunga', valori: { di: 0.9 } },
      { tipo: 'tira-verso-un-lato', valori: { verso: -90, forza: 1.2 } },
    ],
  },
  'Goccia piccola': lineaPiegata('Goccia piccola', 0.8, 330, fasce([0.05, 0.3, 1.2, 1.8, 1.8, 1.2, 0.3, 0.05])),
  Pendaglio: {
    tipo: 'oggetto',
    nome: 'Pendaglio',
    parti: [{ id: 'filo', oggetto: 'Filo che pende' }],
    regole: [
      {
        nome: 'perle',
        dove: { etichetta: 'fine' },
        // Gocce larghe (circa 7 mm), mai grappolini di puntini.
        cosa: 'Goccia',
        volte: { fisso: 1.6, caso: 0.6, intero: true },
        come: { stacco: true, rispettoA: 'foglio', angolo: { fisso: -90, caso: 15 }, distanza: { fisso: 1.4, caso: 0.4 } },
        ritocchi: {
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
          'passaggi/allunga/di': { fisso: 2.3, caso: 0.3 },
        },
      },
    ],
  },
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
        nome: 'grande',
        dove: { parte: 'steli', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Ricciolo grande',
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 2]] } },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Pendaglio', 2], ['Goccia', 2], ['Scoppio', 1], ['Pastorale', 2], ['Ricciolo', 3], [null, 1]] },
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
  'Nodo a due': nodo('Nodo a due', 2, -24, 24, 9),
  'Stelo del ramo': lineaPiegata('Stelo del ramo', 5, 0, fasce([0.3, 1, 1.4, 1, 0.3])),
  Ramo: {
    tipo: 'oggetto',
    nome: 'Ramo',
    parti: [{ id: 'stelo', oggetto: 'Stelo del ramo' }],
    regole: [{ nome: 'nodo', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Nodo a due' }],
  },
  'Nodo a tre': nodo('Nodo a tre', { fisso: 2.6, caso: 0.6, intero: true }, -35, 35, 6),
  'Mazzo che si divide': {
    tipo: 'oggetto',
    nome: 'Mazzo che si divide',
    parti: [{ id: 'nodo', oggetto: 'Nodo a tre', angolo: 90 }],
    regole: [
      {
        nome: 'rami',
        dove: { etichetta: 'ventaglio' },
        cosa: { caso: [['Ramo', 12], [null, 1]] },
        volte: { fisso: 3.4, caso: 0.5, intero: true },
        ritocchi: {
          'parte/stelo/passaggi/allunga/di': { ordine: grafico([[0, 3.2], [1, 1.2]]), caso: 0.35 },
          // Rami curvi: ognuno gira fino a 38° da una parte o dall'altra.
          'parte/stelo/passaggi/piega/gradi': { fisso: 0, caso: 38 },
          'parte/stelo/passaggi/tremolio/mm': { fisso: 0.3, caso: 0.2 },
          // Quanti rami in cima: 2–3 all'inizio della catena, 1 alla fine (dividersi diventa raro).
          'regole/nodo/cosa/aperture/ventaglio/quante': { ordine: grafico([[0, 2.2], [1, 1.0]]), caso: 0.5, intero: true },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'rami', etichetta: 'ventaglio' },
        cosa: { caso: [['Bottone', 3], ['Ricciolo', 3], ['Scoppio', 1], ['Goccia', 2], [null, 7]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // --- Giro 4 ------------------------------------------------------------------

  // 6 · Due che pendono: due mazzi che pendono uno verso l'altro, su una terra invisibile
  // lunga 150 mm; la distanza cambia a caso (±12%), così a volte si intrecciano appena, a volte si sfiorano.
  'Terra dei due': {
    tipo: 'linea',
    nome: 'Terra dei due',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 150, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 2, da: 0, a: 100, irregolarita: 24, direzione: { fisso: 90, caso: 8 } }],
  },
  'Due che pendono': {
    tipo: 'oggetto',
    nome: 'Due che pendono',
    parti: [{ id: 'terra', oggetto: 'Terra dei due' }],
    regole: [
      {
        nome: 'mazzi',
        dove: { parte: 'terra', etichetta: 'attacco' },
        cosa: 'Mazzo coricato',
        come: { stacco: true, distanza: 0, angolo: 0 },
        // Quello a sinistra è specchiato e pende a destra; quello a destra pende a sinistra.
        singoli: { 1: { 'oggetto/specchiato': true }, 2: { 'oggetto/specchiato': false } },
        ritocchi: {
          // Più pesanti del mazzo che pende: le punte ricadono più giù.
          'regole/steli/cosa/passaggi/tira-verso-un-lato/forza': { ordine: grafico([[0, 0.1], [1, 1.1]]), caso: 0.15 },
          // Gli steli verso il centro sono più corti: le code arrivano vicine senza incrociarsi.
          'regole/steli/cosa/passaggi/allunga/di': { ordine: grafico([[0, 3.5], [1, 5.6]]), caso: 0.6 },
        },
      },
    ],
  },

  // 7 · Mazzo esploso: dallo stesso punto steli in tutte le direzioni (360°). Solo quelli che
  // guardano in su portano una testa; quelli in giù sono fili nudi che ondeggiano e finiscono nel vuoto.
  'Nodo esploso': {
    tipo: 'linea',
    nome: 'Nodo esploso',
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
      { etichetta: 'su', quante: { fisso: 9, caso: 2, intero: true }, da: 0, a: 0, direzione: { ordine: grafico([[0, 15], [1, 165]]), caso: 7 } },
      { etichetta: 'giu', quante: { fisso: 6, caso: 2, intero: true }, da: 0, a: 0, direzione: { ordine: grafico([[0, 190], [1, 350]]), caso: 9 } },
    ],
  },
  'Filo nudo': lineaPiegata('Filo nudo', 3, 0, fasce([1, 0.4, -0.6, -1, 0.2, 1])),
  'Mazzo esploso': {
    tipo: 'oggetto',
    nome: 'Mazzo esploso',
    parti: [{ id: 'nodo', oggetto: 'Nodo esploso' }],
    regole: [
      {
        nome: 'alti',
        dove: { parte: 'nodo', etichetta: 'su' },
        cosa: 'Stelo',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 3], [0.5, 6], [1, 3]]), caso: 1.2 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -50], [1, 50]]), caso: 15 },
          'passaggi/tremolio/mm': { fisso: 0.4, caso: 0.2 },
        },
      },
      {
        nome: 'bassi',
        dove: { parte: 'nodo', etichetta: 'giu' },
        cosa: { caso: [['Filo nudo', 6], [null, 1]] },
        // Partono staccati dal centro: attorno al nodo resta un piccolo vuoto.
        come: { stacco: true, distanza: { fisso: 2.5, caso: 1 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2.2, caso: 1.2, tendenza: -0.3 },
          'passaggi/piega/gradi': { fisso: 0, caso: 70 },
          'passaggi/tremolio/mm': { fisso: 0.5, caso: 0.3 },
          'passaggi/tremolio/onda': 14,
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'alti', etichetta: 'fine' },
        // Gesti diversi, pochi scoppi, e qualche stelo che resta nudo.
        cosa: { caso: [['Ricciolo', 3], ['Goccia', 2], ['Pastorale', 2], ['Occhiolino', 2], ['Viticcio a tre onde', 1], ['Forcella', 1], ['Scoppio', 1], [null, 2]] },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // 8 · Mazzo che si avvita: steli a ventaglio che girano sempre di più, dal primo (quasi dritto)
  // all'ultimo (si arrotola una volta e mezza); tutti nello stesso verso, come un vortice. Il seme sceglie il verso.
  'Stelo che si avvita': lineaPiegata('Stelo che si avvita', 6, 0, grafico([[0, 0.2], [0.5, 0.6], [1, 2.6]])),
  // Almeno 10 steli, fino a 13: con pochi steli il vortice non si legge.
  'Nodo del vortice': nodo('Nodo del vortice', { fisso: 11.5, caso: 1.5, intero: true }, -55, 50, 5),
  'Vortice coricato': {
    tipo: 'oggetto',
    nome: 'Vortice coricato',
    parti: [{ id: 'nodo', oggetto: 'Nodo del vortice' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo che si avvita',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 7.5], [1, 4.5]]), caso: 0.8 },
          'passaggi/piega/gradi': { ordine: grafico([[0, 25], [0.6, 240], [1, 520]]), caso: 35 },
          'passaggi/tremolio/mm': { fisso: 0.3, caso: 0.2 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Bottone', 3], [null, 4]] },
      },
    ],
  },
  'Mazzo che si avvita': {
    tipo: 'oggetto',
    nome: 'Mazzo che si avvita',
    parti: [
      {
        id: 'vortice',
        oggetto: 'Vortice coricato',
        angolo: 90,
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
    regole: [],
  },

  // --- Giro 6 ------------------------------------------------------------------

  // 9 · Due vortici: due mazzi che si avvitano in versi opposti, come un loto. Giro 7: i due vortici
  // partono da due punti a 32 mm (prima dallo stesso punto), con 5–7 steli e riccioli che girano meno
  // (fino a ~240° invece di 520°), aperti di ±22° (a caso ±6°): i riccioli vanno ai lati come petali,
  // gli steli dritti salgono in mezzo e si incrociano appena. Il nodo al centro non c'è più.
  // 5–7 steli per vortice, a ventaglio da -20° a 55°.
  'Nodo del loto': nodo('Nodo del loto', { fisso: 6, caso: 0.6, intero: true }, -20, 55, 5),
  'Vortice del loto': {
    tipo: 'oggetto',
    nome: 'Vortice del loto',
    parti: [{ id: 'nodo', oggetto: 'Nodo del loto' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Stelo che si avvita',
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 7.5], [1, 4.8]]), caso: 0.6 },
          'passaggi/piega/gradi': { ordine: grafico([[0, 20], [0.6, 130], [1, 240]]), caso: 15 },
          'passaggi/tremolio/mm': { fisso: 0.3, caso: 0.2 },
        },
      },
      {
        nome: 'teste',
        dove: { parte: 'steli', etichetta: 'fine' },
        cosa: { caso: [['Bottone', 3], [null, 4]] },
      },
    ],
  },
  'Base dei vortici': {
    tipo: 'linea',
    nome: 'Base dei vortici',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: -16, y: 0 },
        { x: 16, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: 2, da: 0, a: 100, direzione: 90 }],
  },
  'Due vortici': {
    tipo: 'oggetto',
    nome: 'Due vortici',
    parti: [{ id: 'base', oggetto: 'Base dei vortici' }],
    regole: [
      {
        nome: 'vortici',
        dove: { parte: 'base', etichetta: 'attacco' },
        cosa: 'Vortice del loto',
        come: { stacco: true, distanza: 0 },
        singoli: {
          1: { 'oggetto/specchiato': false, 'giunto/angolo': { fisso: -22, caso: 6 } },
          2: { 'oggetto/specchiato': true, 'giunto/angolo': { fisso: 22, caso: 6 } },
        },
      },
    ],
  },

  // 10 · Mazzo che rimbalza: ogni stelo è una palla che rimbalza: un arco, poi a spigolo un arco
  // più corto, poi uno ancora più corto (3–4 rimbalzi), e in fondo un puntino. I rimbalzi a destra
  // del mazzo vanno a destra, quelli a sinistra a sinistra.
  Arco: lineaPiegata('Arco', 3, -160),
  'Nodo del rimbalzo': nodo('Nodo del rimbalzo', { fisso: 6, caso: 1.5, intero: true }, -50, 50, 5),
  Rimbalzo: {
    tipo: 'oggetto',
    nome: 'Rimbalzo',
    parti: [
      {
        id: 'primo',
        oggetto: 'Arco',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3.4, caso: 0.8 },
          'passaggi/piega/gradi': { fisso: -120, caso: 25 },
        },
      },
    ],
    regole: [
      {
        nome: 'salti',
        dove: { etichetta: 'fine' },
        cosa: 'Arco',
        volte: { fisso: 3.2, caso: 0.8, intero: true },
        // Al rimbalzo la linea riparte in su: uno spigolo di circa 150°.
        come: { continuita: 'spigolo', angolo: { fisso: 150, caso: 14 } },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 1.9], [1, 0.7]]), caso: 0.2 },
          'passaggi/piega/gradi': { fisso: -165, caso: 15 },
        },
      },
      {
        nome: 'punto',
        dove: { parte: 'salti', etichetta: 'fine' },
        cosa: { caso: [['Bottone', 3], ['Ricciolo piccolo', 1], [null, 1]] },
      },
    ],
  },
  'Mazzo che rimbalza': {
    tipo: 'oggetto',
    nome: 'Mazzo che rimbalza',
    parti: [{ id: 'nodo', oggetto: 'Nodo del rimbalzo', angolo: 90 }],
    regole: [
      {
        nome: 'rimbalzi',
        dove: { parte: 'nodo', etichetta: 'ventaglio' },
        cosa: 'Rimbalzo',
        ritocchi: { 'oggetto/specchiato': { ordine: [[0.5, false], [1, true]] } },
      },
    ],
  },
};

