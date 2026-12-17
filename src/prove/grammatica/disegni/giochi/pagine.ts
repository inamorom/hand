/**
 * Pagine, giro 1 (17/12): composizioni a scala di foglio (circa 180–260 mm) dove i nastri,
 * i fiori di nastro e i gesti liberi degli altri tre artisti stanno insieme in una sola
 * composizione casuale. Gio: "try the ribbon out and then compose the flowers themselves,
 * have fun". Non fiori letterali: un prato, un mazzo, una ghirlanda astratti.
 *
 * Regola di pagina: una massa dominante, un vuoto voluto, poche cose con aria tra loro.
 * Le parti tengono le distanze (`nonSiToccano`) con pochi tentativi a livello di pagina,
 * perché ogni tentativo ricalcola un intero nastro (che ha già i suoi tentativi dentro).
 * Il caso cambia la sagoma: quale nastro fa da terra, quale guida fa la ghirlanda, quanti
 * fiori e dove.
 *
 * Nomi uguali nelle tre librerie: «Seme» e «Trattino» vengono dai fiori di nastro (servono
 * alle loro pieghe e al soffione: i semi che volano del Vento diventano invisibili, qui il
 * Vento non si usa); «Cascata» è quella dei nastri.
 */

import type { Libreria, Linea, Oggetto, Regola, Scelta } from '../../tipi';
import { NASTRO } from '../nastro';
import { lineaPiegata } from '../pezzi';
import { FIORI_DI_NASTRO } from './fiorinastro';
import { LIBERI } from './liberi';
import { NASTRI } from './nastri';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
/** Specchiato raro (1 su 5): tiene la mano di Gio, occhielli inclinati dalla stessa parte. */
const DI_RADO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 4]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
/** Gli occhielli ovali pesano tre volte i gomiti squadrati (giudici, giro 2 dei nastri). */
const PIEGHE_A_CASO: Scelta<string | null> = {
  caso: PIEGHE.map((n): [string, number] => [n, n.startsWith('Occhiello') ? 3 : 1]),
};

/** Un luogo senza inchiostro, con le aperture dove si posano le cose della pagina. */
const luogo = (nome: string, allunga: number, gradi: number, etichetta: string, quante: number, caso: number, irregolarita = 35): Linea => ({
  ...lineaPiegata(nome, allunga, gradi),
  penna: 'nessuna',
  inizio: false,
  fine: false,
  aperture: [{ etichetta, quante: { fisso: quante, caso, intero: true }, da: 0, a: 100, irregolarita }],
});

/**
 * Un fiore di nastro in cima a uno stelo che ondeggia. Lo stelo è scritto lungo x: attaccato
 * a 90° sul foglio sale. La testa sta in fondo allo stelo, lontana quanto il suo raggio.
 */
const suStelo = (nome: string, testa: string, distanza: number, grandezzaTesta: number): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [
    {
      id: 'stelo',
      oggetto: 'Stelo mosso',
      ritocchi: {
        'passaggi/allunga/di': { fisso: 5.5, caso: 2 },
        'passaggi/piega/gradi': { fisso: 25, caso: 20 },
        'oggetto/specchiato': A_CASO,
      },
    },
  ],
  regole: [
    {
      nome: 'testa',
      dove: { parte: 'stelo', etichetta: 'fine' },
      cosa: testa,
      come: { stacco: true, distanza: distanza * grandezzaTesta, angolo: { fisso: 0, caso: 10 } },
      ritocchi: { 'oggetto/grandezza': { fisso: grandezzaTesta, caso: 0.08 } },
    },
  ],
});

/** La ghirlanda: il nastro di Gio attorno a una guida senza inchiostro (anello, cuore o lobi). */
const giroDiNastro = (nome: string, guida: string): Regola[] => [
  {
    nome: 'guida',
    dove: { parte: 'seme', etichetta: 'fine' },
    cosa: { caso: [['Guida anello', 1], ['Guida a cuore', 1], ['Guida a lobi', 1]] },
    ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.1 } },
  },
  {
    nome,
    dove: { parte: 'ingresso', etichetta: 'fine' },
    arrivaA: { parte: guida, etichetta: 'tappa', entroMm: 6 },
    cosa: PIEGHE_A_CASO,
    volte: 24,
    come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 20 } },
    ritocchi: { 'oggetto/grandezza': { turno: [0.8, 0.45], caso: 0.06 }, 'oggetto/specchiato': DI_RADO },
  },
  {
    nome: `${nome} coda`,
    dove: { parte: nome, etichetta: 'fine', quali: 'ultima' },
    cosa: 'Coda (ricalco)',
    // La coda gira verso fuori, poco caso: non torna dentro la ghirlanda.
    ritocchi: { 'passaggi/piega/gradi': { fisso: -30, caso: 15 }, 'oggetto/grandezza': 0.55, 'oggetto/specchiato': false },
  },
];

export const PAGINE: Libreria = {
  ...LIBERI,
  ...NASTRI,
  ...FIORI_DI_NASTRO,

  // --- Fiori in piedi: i fiori di nastro girati in modo che, attaccati a 90° sul foglio, salgano.
  // La fontana è scritta in piedi: la si gira indietro di 90°.
  'Fontana in piedi': { tipo: 'oggetto', nome: 'Fontana in piedi', parti: [{ id: 'f', oggetto: 'Fontana', angolo: -90 }], regole: [] },
  // Il soffione ha il centro dell'alone nell'origine e il piede dello stelo 58 mm sotto: lo si alza.
  'Soffione in piedi': {
    tipo: 'oggetto',
    nome: 'Soffione in piedi',
    parti: [{ id: 's', oggetto: 'Soffione di nastro', x: 58, y: 0, angolo: -90 }],
    regole: [],
  },
  'Corolla su stelo': suStelo('Corolla su stelo', 'Corolla di pieghe', 24, 0.9),
  'Petali su stelo': suStelo('Petali su stelo', 'Petali e raggi', 22, 1),
  'Rosetta su stelo': suStelo('Rosetta su stelo', 'Rosetta', 36, 0.65),

  // ================================================================================
  // 1 · Prato di nastro: un nastro lungo fa da terra (a caso: Respiro, Nastro pulito o Punte,
  // girato a caso); dai nodi tra una piega e l'altra salgono 2–5 fiori di nastro di grandezze
  // diverse (fontana, soffione, corolla, petali e raggi, rosetta), che non toccano il nastro.
  'Prato di nastro': {
    tipo: 'oggetto',
    nome: 'Prato di nastro',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'terra',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: [['Respiro', 2], ['Nastro pulito', 1], ['Punte', 1]] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 8 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'fiori',
        dove: { parte: 'terra', etichetta: 'fine', quali: { ogni: 3, da: 2 }, soloLibere: false },
        cosa: {
          caso: [
            ['Fontana in piedi', 2],
            ['Soffione in piedi', 1],
            ['Corolla su stelo', 2],
            ['Petali su stelo', 2],
            ['Rosetta su stelo', 1],
            [null, 2],
          ],
        },
        come: { stacco: true, distanza: 4, rispettoA: 'foglio', angolo: { fisso: 90, caso: 18 } },
        // Grandezze diverse: un fiore grande e gli altri più piccoli, a caso.
        ritocchi: { 'oggetto/grandezza': { fisso: 0.95, caso: 0.4, tendenza: -0.3 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 6 },
  },

  // ================================================================================
  // 2 · Ghirlanda: il nastro di Gio gira attorno a un vuoto grande (guida a caso: anello, cuore,
  // lobi); dentro, dove la guida volta, una costellazione rada di stelle e puntini che guardano
  // verso il centro. La massa è il bordo, il vuoto è il fiore.
  Ghirlanda: {
    tipo: 'oggetto',
    nome: 'Ghirlanda',
    parti: [
      // L'ingresso di Gio, piccolo e piegato, entra nel giro.
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: -60, ritocchi: { 'oggetto/grandezza': 0.35, 'passaggi/piega/gradi': 110 } },
      { id: 'seme', oggetto: 'Seme', x: 15, y: -1 },
    ],
    regole: [
      ...giroDiNastro('giro', 'guida'),
      {
        nome: 'stelle',
        // Le tappe della guida girano in senso antiorario: a +90° si guarda verso il centro.
        dove: { parte: 'guida', etichetta: 'tappa', quali: [3, 8, 12, 17, 21] },
        cosa: { caso: [['Stella', 3], ['Stella grande', 2], ['Puntino', 2], ['Petali e raggi', 1], [null, 2]] },
        come: { stacco: true, distanza: { fisso: 30, caso: 12 }, angolo: { fisso: 90, caso: 25 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 40 },
  },

  // ================================================================================
  // 3 · Mazzo: su un arco senza inchiostro, un fiore di nastro grande (Nastro in fiore o Due
  // giri) e 3–4 più piccoli (rosetta, corolla, petali e raggi), a grandezze diverse, che tengono
  // le distanze tra loro. Un mazzo astratto: nessuno stelo, solo teste di nastro e aria.
  'Arco del mazzo': luogo('Arco del mazzo', 24, 60, 'posto', 4, 1.2, 30),
  Mazzo: {
    tipo: 'oggetto',
    nome: 'Mazzo',
    parti: [
      {
        id: 'arco',
        oggetto: 'Arco del mazzo',
        angolo: -30,
        ritocchi: { 'passaggi/piega/gradi': { fisso: 50, caso: 70 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'grande',
        dove: { parte: 'arco', etichetta: 'posto', quali: [2] },
        cosa: { caso: [['Nastro in fiore', 1], ['Due giri', 1]] },
        come: { stacco: true, distanza: { fisso: 6, caso: 6 }, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.85, caso: 0.08 } },
      },
      {
        nome: 'piccoli',
        dove: { parte: 'arco', etichetta: 'posto' },
        cosa: { caso: [['Rosetta', 2], ['Corolla di pieghe', 2], ['Petali e raggi', 2]] },
        come: { stacco: true, distanza: { fisso: 10, caso: 10 }, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.8, caso: 0.3 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 7, tentativi: 6 },
  },

  // ================================================================================
  // 4 · Gesto e briciole: un nastro grande a 1:1 (Arco, Cascata o Chiocciola) domina il foglio;
  // lontano, 2–4 cose piccole (petali e raggi, stella, corolla, girandola, puntino) a distanza.
  'Centro delle briciole': {
    ...(FIORI_DI_NASTRO['Centro vuoto'] as Linea),
    nome: 'Centro delle briciole',
    aperture: [
      {
        etichetta: 'briciola',
        quante: { fisso: 3, caso: 1.4, intero: true },
        da: 50,
        a: 50,
        direzione: { posizione: [[0, 0], [1, 360]], anello: true, caso: 40 },
      },
    ],
  },
  'Gesto e briciole': {
    tipo: 'oggetto',
    nome: 'Gesto e briciole',
    parti: [
      { id: 'perno', oggetto: 'Perno' },
      { id: 'centro', oggetto: 'Centro delle briciole', x: 90, y: 50 },
    ],
    regole: [
      {
        nome: 'gesto',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: [['Arco', 2], ['Cascata', 1], ['Chiocciola', 1]] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 12 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'briciole',
        dove: { parte: 'centro', etichetta: 'briciola' },
        cosa: { caso: [['Petali e raggi', 2], ['Stella', 2], ['Corolla di pieghe', 1], ['Vortice', 1], ['Puntino', 1]] },
        come: { stacco: true, distanza: { fisso: 120, caso: 25 }, angolo: { fisso: 0, caso: 50 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.7, caso: 0.2 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 8 },
  },
};

// Le radici che questa pagina usa devono esistere dopo lo spread (nomi uguali: vince l'ultimo).
for (const n of ['Perno', 'Respiro', 'Nastro pulito', 'Punte', 'Arco', 'Cascata', 'Chiocciola', 'Stella', 'Stella grande', 'Vortice', 'Fontana', 'Soffione di nastro', 'Corolla di pieghe', 'Petali e raggi', 'Rosetta', 'Nastro in fiore', 'Due giri', 'Stelo mosso', 'Guida anello', 'Seme', 'Puntino'] as const) {
  if (!PAGINE[n]) throw new Error(`Pagine: manca «${n}»`);
}
