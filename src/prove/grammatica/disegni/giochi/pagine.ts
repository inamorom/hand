/**
 * Pagine, giro 2 (17/12): composizioni a scala di foglio (circa 180–260 mm) dove i nastri,
 * i fiori di nastro e i gesti liberi degli altri tre artisti stanno insieme in una sola
 * composizione casuale. Gio: "try the ribbon out and then compose the flowers themselves,
 * have fun". Non fiori letterali: un mazzo, una ghirlanda, un gesto con le sue briciole.
 *
 * Regola di pagina: una massa dominante, un vuoto voluto, poche cose con aria tra loro.
 * Giro 2, dopo i giudici: le parti si toccavano tra loro (6–10 tentativi di pagina non
 * bastavano): ora 14–20 tentativi e margini 7–9 mm. Il prato con gli steli era botanica
 * letterale: diventa «Sopra il nastro», teste-gesto che galleggiano staccate sopra una terra
 * più piccola, una sola testa grande. Nel mazzo il grande è grande davvero (1,1) e i piccoli
 * piccoli (0,75). La ghirlanda gira a caso e ha una guida a tre lobi in più. Il gesto delle
 * briciole è a 0,85 e le briciole stanno più lontane.
 *
 * Grandezze: le pieghe della ghirlanda sono a 0,5/0,32 della foto (scelta voluta, regola 7:
 * a 1:1 il giro sarebbe largo mezzo metro); il gesto delle briciole è a 0,85.
 *
 * Nomi uguali nelle tre librerie: «Seme» e «Trattino» vengono dai fiori di nastro (servono
 * alle loro pieghe e al soffione: i semi che volano del Vento diventano invisibili, qui il
 * Vento non si usa); «Cascata» è quella dei nastri.
 */

import type { Libreria, Linea, Regola, Scelta } from '../../tipi';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';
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

/** La ghirlanda: il nastro di Gio attorno a una guida senza inchiostro (anello, cuore, lobi, tre lobi). */
const giroDiNastro = (nome: string, guida: string): Regola[] => [
  {
    nome: 'guida',
    dove: { parte: 'seme', etichetta: 'fine' },
    cosa: { caso: [['Guida anello', 1], ['Guida a cuore', 1], ['Guida a lobi', 1], ['Guida a tre lobi', 1]] },
    // Più tappe e più fitte: le pieghe piccole stanno nel giro senza ammucchiarsi.
    ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.2 }, 'aperture/tappa/quante': 34 },
  },
  {
    nome,
    dove: { parte: 'ingresso', etichetta: 'fine' },
    arrivaA: { parte: guida, etichetta: 'tappa', entroMm: 6 },
    cosa: PIEGHE_A_CASO,
    volte: 34,
    come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 20 } },
    ritocchi: { 'oggetto/grandezza': { turno: [0.5, 0.32], caso: 0.05 }, 'oggetto/specchiato': DI_RADO },
  },
  {
    nome: `${nome} coda`,
    dove: { parte: nome, etichetta: 'fine', quali: 'ultima' },
    cosa: 'Coda (ricalco)',
    // La coda gira verso fuori, poco caso: non torna dentro la ghirlanda.
    ritocchi: { 'passaggi/piega/gradi': { fisso: -30, caso: 15 }, 'oggetto/grandezza': 0.5, 'oggetto/specchiato': false },
  },
];

export const PAGINE: Libreria = {
  ...LIBERI,
  ...NASTRI,
  ...FIORI_DI_NASTRO,

  // ================================================================================
  // 1 · Sopra il nastro: un nastro piccolo (0,75) fa da terra, girato a caso. Sopra, staccate,
  // galleggiano le teste-gesto: una grande (corolla, petali e raggi o girandola, a 1,6) e 2–3
  // piccole (corolla, petali, stella, girandola, a 0,65). Niente steli, niente soffione: la terra è un gesto,
  // le teste sono gesti, quello che li lega è la distanza.
  'Sopra il nastro': {
    tipo: 'oggetto',
    nome: 'Sopra il nastro',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'terra',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: [['Respiro', 2], ['Nastro pulito', 1], ['Punte', 1]] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 8 } },
        ritocchi: { 'oggetto/grandezza': 0.75, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'testa grande',
        // Una sola, sul quinto nodo: il protagonista della pagina.
        dove: { parte: 'terra', etichetta: 'fine', quali: [5], soloLibere: false },
        cosa: { caso: [['Corolla di pieghe', 1], ['Petali e raggi', 1], ['Girandola a viticci', 1]] },
        come: { stacco: true, distanza: { fisso: 72, caso: 10 }, rispettoA: 'foglio', angolo: { fisso: 90, caso: 25 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 1.6, caso: 0.15 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'teste piccole',
        dove: { parte: 'terra', etichetta: 'fine', quali: { ogni: 5, da: 1 }, soloLibere: false },
        cosa: {
          caso: [
            ['Corolla di pieghe', 2],
            ['Petali e raggi', 2],
            ['Stella grande', 2],
            ['Vortice', 1],
            [null, 2],
          ],
        },
        come: { stacco: true, distanza: { fisso: 30, caso: 10 }, rispettoA: 'foglio', angolo: { fisso: 90, caso: 35 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.65, caso: 0.12 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 8, tentativi: 18 },
  },

  // ================================================================================
  // 2 · Ghirlanda: il nastro di Gio gira attorno a un vuoto grande (guida a caso: anello, cuore,
  // lobi o tre lobi profondi); dentro, dove la guida volta, 1–2 stelle grandi o una girandola che
  // guardano verso il centro. La massa è il bordo, il vuoto è il fiore. Tutto gira a caso, così
  // la bocca della ghirlanda cambia lato da un seme all'altro.
  // Tre lobi: la guida gira forte, poi si raddrizza e torna un poco indietro, tre volte.
  'Guida a tre lobi': {
    ...lineaPiegata('Guida a tre lobi', 34, 335, fasce([2.4, 2.6, 0.4, -0.9, 0.4, 2.6, 2.4, 0.4, -0.9, 0.4, 2.4, 2.6, 0.4, -0.9, 0.4])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 24, da: 4, a: 100, irregolarita: 15 }],
  },
  'Ghirlanda dritta': {
    tipo: 'oggetto',
    nome: 'Ghirlanda dritta',
    parti: [
      // L'ingresso di Gio, piccolo e piegato, entra nel giro; quanto è piegato cambia col seme.
      {
        id: 'ingresso',
        oggetto: 'Ingresso (ricalco)',
        angolo: -60,
        ritocchi: { 'oggetto/grandezza': 0.35, 'passaggi/piega/gradi': { fisso: 110, caso: 30 } },
      },
      { id: 'seme', oggetto: 'Seme', x: 15, y: -1 },
    ],
    regole: [
      ...giroDiNastro('giro', 'guida'),
      {
        nome: 'stelle',
        // Le tappe della guida girano in senso antiorario: a +90° si guarda verso il centro.
        dove: { parte: 'guida', etichetta: 'tappa', quali: [8, 22] },
        // Niente puntini (a questa scala sembravano polvere): una o due stelle grandi, o una girandola.
        cosa: { caso: [['Stella grande', 2], ['Vortice', 1], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 32, caso: 8 }, angolo: { fisso: 90, caso: 20 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 1.05, caso: 0.12 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 7, tentativi: 40 },
  },
  Ghirlanda: {
    tipo: 'oggetto',
    nome: 'Ghirlanda',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'ghirlanda',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: 'Ghirlanda dritta',
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
      },
    ],
  },

  // ================================================================================
  // 3 · Mazzo: su un arco stretto senza inchiostro, un fiore di nastro grande (Nastro in fiore o
  // Due giri, a 1,1) e 3–4 teste piccole (rosetta, corolla, petali e raggi, a 0,75) che gli si
  // stringono attorno tenendo le distanze. Un mazzo astratto: nessuno stelo, teste di nastro e aria.
  'Arco del mazzo': luogo('Arco del mazzo', 20, 150, 'posto', 4, 1.2, 30),
  Mazzo: {
    tipo: 'oggetto',
    nome: 'Mazzo',
    parti: [
      {
        id: 'arco',
        oggetto: 'Arco del mazzo',
        angolo: -30,
        ritocchi: { 'passaggi/piega/gradi': { fisso: 150, caso: 30 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [
      {
        nome: 'grande',
        dove: { parte: 'arco', etichetta: 'posto', quali: [2] },
        cosa: { caso: [['Nastro in fiore', 2], ['Due giri', 1]] },
        come: { stacco: true, distanza: { fisso: 6, caso: 6 }, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 1.1, caso: 0.06 } },
      },
      {
        nome: 'piccoli',
        dove: { parte: 'arco', etichetta: 'posto' },
        cosa: { caso: [['Rosetta', 1], ['Corolla di pieghe', 2], ['Petali e raggi', 2]] },
        come: { stacco: true, distanza: { fisso: 18, caso: 14 }, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.75, caso: 0.12 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 8, tentativi: 20 },
  },

  // ================================================================================
  // 4 · Gesto e briciole: un nastro grande (Arco, Cascata o Chiocciola, a 0,85 perché le sue
  // pieghe non si accavallino) domina il foglio; dai suoi nodi 1–3 cose piccole (stella grande,
  // girandola, petali e raggi) si staccano a 35–55 mm, da qualunque parte.
  'Gesto e briciole': {
    tipo: 'oggetto',
    nome: 'Gesto e briciole',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'gesto',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: [['Arco', 2], ['Cascata', 1], ['Chiocciola', 1]] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 12 } },
        ritocchi: { 'oggetto/grandezza': 0.85, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'briciole',
        dove: { parte: 'gesto', etichetta: 'fine', quali: [3, 7, 10], soloLibere: false },
        cosa: { caso: [['Stella grande', 3], ['Vortice', 2], ['Petali e raggi', 1], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 45, caso: 10 }, rispettoA: 'foglio', angolo: { fisso: 0, caso: 180 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.85, caso: 0.2 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 9, tentativi: 20 },
  },
};

// Le radici che questa pagina usa devono esistere dopo lo spread (nomi uguali: vince l'ultimo).
for (const n of ['Perno', 'Respiro', 'Nastro pulito', 'Punte', 'Arco', 'Cascata', 'Chiocciola', 'Stella grande', 'Vortice', 'Girandola a viticci', 'Corolla di pieghe', 'Petali e raggi', 'Rosetta', 'Nastro in fiore', 'Due giri', 'Guida anello', 'Guida a cuore', 'Guida a lobi', 'Seme'] as const) {
  if (!PAGINE[n]) throw new Error(`Pagine: manca «${n}»`);
}
