/**
 * Fiori di nastro (17/12, giro 1): composizioni che ricordano un fiore, fatte
 * con il nastro di Gio. Non fiori veri: gesti.
 *
 * Il materiale è sempre lo stesso: le sue nove pieghe misurate sulla foto
 * 23.14_#2 (Occhiello 1…4, Gomito 5…8, Occhiello 9), scelte a caso,
 * specchiate a caso, più piccole, con le linee che tengono le distanze
 * (`nonSiToccano`). Attorno: il puntino con la corona dell'anemone, i raggi
 * del soffione, uno stelo che ondeggia, e linee di costruzione senza
 * inchiostro (anelli, gocce) che danno solo la direzione al nastro.
 * Ogni seme dà un fiore diverso.
 */

import type { Libreria, Linea, Regola } from '../../tipi';
import { CORONE } from '../corone';
import { NASTRO } from '../nastro';
import { PEZZI, fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
/** Specchiato raro, 1 volta su 5: Gio (#74) dice che è a caso l'ordine delle pieghe, non il verso. */
const DI_RADO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 4]] };
/** Le nove pieghe di Gio, tutte con lo stesso peso. */
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
const UNA_PIEGA = { caso: PIEGHE.map((n): [string, number] => [n, 1]) };
/** Le stesse pieghe, ma gli occhielli più spesso dei gomiti: più giri, meno greca. */
const PIU_OCCHIELLI = { caso: PIEGHE.map((n): [string, number] => [n, n.startsWith('Occhiello') ? 3 : 1]) };

/** Un getto della Fontana: il primo pezzo si stacca a spigolo dallo stelo, poi il nastro corre liscio. */
const getto = (lato: number): Regola => ({
  nome: `getto ${lato + 2}`,
  dove: { parte: 'stelo', etichetta: 'fine' },
  cosa: UNA_PIEGA,
  volte: { fisso: 2, caso: 0.6, intero: true },
  come: { continuita: { turno: ['spigolo', 'liscio', 'liscio'] }, angolo: { fisso: lato * 70, caso: 12 } },
  ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.42], [1, 0.32]], caso: 0.05 }, 'oggetto/specchiato': A_CASO },
});
/** In fondo a un getto, quasi sempre, un puntino staccato. */
const gocciaInCima = (g: number): Regola => ({
  nome: `goccia ${g}`,
  dove: { parte: `getto ${g}`, etichetta: 'fine', quali: 'ultima' },
  cosa: { caso: [['Puntino', 3], [null, 1]] },
  come: { stacco: true, distanza: { fisso: 1.5, caso: 0.4 } },
  ritocchi: { 'aperture/corona/quante': 0 },
});

export const FIORI_DI_NASTRO: Libreria = {
  ...NASTRO,
  ...CORONE,

  // --- Pezzi di servizio -----------------------------------------------------------
  // Un centro senza inchiostro: la corona del puntino, ma il puntino non si vede.
  'Centro vuoto': { ...(PEZZI.Puntino as Linea), nome: 'Centro vuoto', penna: 'nessuna' },
  // Un seme senza inchiostro, lungo un decimo di mm: serve solo a far partire una piega.
  Seme: { ...lineaPiegata('Seme', 0.01, 0), penna: 'nessuna', inizio: false },
  // Una piega del nastro a caso, specchiata a caso.
  'Piega a caso': {
    tipo: 'oggetto',
    nome: 'Piega a caso',
    parti: [{ id: 'seme', oggetto: 'Seme' }],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'seme', etichetta: 'fine' },
        cosa: UNA_PIEGA,
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  'Stelo mosso': lineaPiegata('Stelo mosso', 7, 30, fasce([0.3, 0.9, 1, 0.6, 0.1, -0.4, -0.9, -1, -0.6, -0.2])),
  'Raggio di fiore': lineaPiegata('Raggio di fiore', 1.2, 0),
  Trattino: lineaPiegata('Trattino', 0.25, 0),
  // Anello di costruzione: quasi un giro intero (r ≈ 32 mm), con le tappe per il nastro.
  Anello: {
    ...lineaPiegata('Anello', 19, 345),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 14, da: 7, a: 100, irregolarita: 20 }],
  },

  Anellino: {
    ...lineaPiegata('Anellino', 6, 320),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 25, a: 100, irregolarita: 15 }],
  },

  // --- 1 · Corolla di pieghe: il puntino dell'anemone, e dalla sua corona catene corte di
  // pieghe del nastro, come petali che si tengono a distanza tra loro.
  'Corolla di pieghe': {
    tipo: 'oggetto',
    nome: 'Corolla di pieghe',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 5, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: UNA_PIEGA,
        come: { stacco: true, distanza: { fisso: 9, caso: 1.5 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.55, caso: 0.1 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'punte',
        dove: { parte: 'petali', etichetta: 'fine' },
        cosa: { caso: [...UNA_PIEGA.caso, [null, 20]] },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.36, caso: 0.06 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4.5, tentativi: 80 },
  },

  // --- 2 · Rosetta: un vuoto, e un nastro solo che gli gira attorno, pieghe grandi e piccole a
  // turno. L'anello che lo guida non ha inchiostro: si vedono solo le pieghe.
  'Rosetta dritta': {
    tipo: 'oggetto',
    nome: 'Rosetta dritta',
    parti: [
      { id: 'avvio', oggetto: 'Piega a caso', x: 0, y: -32, ritocchi: { 'regole/piega/cosa/oggetto/grandezza': 0.36 } },
      { id: 'anello', oggetto: 'Anello', x: 0, y: -32 },
    ],
    regole: [
      {
        nome: 'giro',
        dove: { parte: 'avvio', etichetta: 'fine' },
        arrivaA: { parte: 'anello', etichetta: 'tappa', entroMm: 9 },
        cosa: PIU_OCCHIELLI,
        volte: 14,
        come: { continuita: { caso: [['liscio', 7], ['spigolo', 1]] }, angolo: { turno: [140, -140], caso: 40 } },
        // Grande e piccolo a turno, come nel ricalco; il verso si gira di rado.
        ritocchi: { 'oggetto/grandezza': { turno: [0.42, 0.22], caso: 0.03 }, 'oggetto/specchiato': DI_RADO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 7, tentativi: 60 },
  },
  // La stessa rosetta, girata a caso: un centro che non si vede, con una sola apertura che
  // guarda da una parte qualunque. Così ogni seme parte da un punto diverso del giro.
  Rosetta: {
    tipo: 'oggetto',
    nome: 'Rosetta',
    parti: [
      {
        id: 'verso',
        oggetto: 'Centro vuoto',
        ritocchi: { 'aperture/corona/quante': 1, 'aperture/corona/direzione': { fisso: 0, caso: 180 } },
      },
    ],
    regole: [{ nome: 'rosetta', dove: { parte: 'verso', etichetta: 'corona' }, cosa: 'Rosetta dritta', come: { stacco: true, distanza: 0, angolo: 0 } }],
  },

  // --- 3 · Fontana: uno stelo che ondeggia; in cima si apre in tre nastri corti, uno a
  // sinistra, uno dritto, uno a destra, ognuno con un puntino in fondo.
  'Stelo a tre': { ...lineaPiegata('Stelo a tre', 7, 30, fasce([0.3, 0.9, 1, 0.6, 0.1, -0.4, -0.9, -1, -0.6, -0.2])), fine: { attacchi: 3 } },
  Fontana: {
    tipo: 'oggetto',
    nome: 'Fontana',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo a tre',
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 4.5, caso: 1 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    regole: [...[-1, 0, 1].map(getto), ...[1, 2, 3].map(gocciaInCima)],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 80 },
  },

  // --- 4 · Petali e raggi: la corona del puntino, a turno una piega del nastro e due raggi
  // dritto del soffione. Il nastro fa da petalo, il raggio da respiro.
  'Petalo di nastro': {
    tipo: 'oggetto',
    nome: 'Petalo di nastro',
    parti: [{ id: 'piega', oggetto: 'Piega a caso', ritocchi: { 'regole/piega/cosa/oggetto/grandezza': { fisso: 0.56, caso: 0.06 } } }],
    regole: [],
  },
  // Un raggio che, se non trova posto tra i petali, non c'è.
  'Raggio o niente': {
    tipo: 'oggetto',
    nome: 'Raggio o niente',
    parti: [{ id: 'seme', oggetto: 'Seme' }],
    regole: [
      {
        nome: 'raggio',
        dove: { parte: 'seme', etichetta: 'fine' },
        cosa: { caso: [['Raggio di fiore', 3], [null, 1]] },
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.1, caso: 0.45 } },
      },
    ],
  },
  'Petali e raggi': {
    tipo: 'oggetto',
    nome: 'Petali e raggi',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 9, caso: 1.5, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 6 },
        },
      },
    ],
    regole: [
      {
        nome: 'giro',
        dove: { parte: 'puntino', etichetta: 'corona' },
        // Un petalo e due raggi a turno; un raggio sparisce piuttosto che infilzare un petalo.
        cosa: { turno: ['Petalo di nastro', 'Raggio o niente', 'Raggio o niente'] },
        come: { stacco: true, distanza: { fisso: 6, caso: 1 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 80 },
  },

  // --- 5 · Soffione di nastro: lo stelo sale e in cima si annoda in un nastro corto;
  // attorno, un alone di trattini che si apre dove il nodo si allarga.
  'Soffione di nastro': {
    tipo: 'oggetto',
    nome: 'Soffione di nastro',
    parti: [
      {
        id: 'stelo',
        oggetto: 'Stelo mosso',
        x: 0,
        y: -58,
        angolo: 90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 5.2, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 20, caso: 12 }, 'oggetto/specchiato': A_CASO },
      },
      // Un anellino senza inchiostro attorno al centro dell'alone: il nodo gli gira attorno.
      { id: 'anellino', oggetto: 'Anellino', x: 0, y: -11 },
      {
        id: 'centro',
        oggetto: 'Centro vuoto',
        ritocchi: {
          'aperture/corona/quante': 40,
          // L'alone lascia un varco in basso, da dove entra lo stelo.
          'aperture/corona/direzione': { posizione: [[0, -62], [1, 242]], caso: 3 },
        },
      },
    ],
    regole: [
      {
        nome: 'nodo',
        dove: { parte: 'stelo', etichetta: 'fine' },
        arrivaA: { parte: 'anellino', etichetta: 'tappa', entroMm: 6 },
        cosa: UNA_PIEGA,
        volte: 4,
        ritocchi: { 'oggetto/grandezza': { fisso: 0.5, caso: 0.06 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        nome: 'alone',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: { caso: [['Trattino', 6], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 34, caso: 5 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.3, caso: 0.12 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 30 },
  },

  // --- Guide senza inchiostro per il nastro lungo. Una piega a grandezza g avanza circa
  // 20 mm × g; qui le pieghe vanno a turno 0,8 e 0,45 (in media ~12,5 mm a piega), quindi
  // 24 tappe su un perimetro di ~330 mm: un giro di ~57 mm di raggio, largo il doppio delle pieghe.
  'Guida anello': {
    ...lineaPiegata('Guida anello', 33, 330),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 24, da: 4, a: 100, irregolarita: 15 }],
  },
  'Guida a cuore': {
    ...lineaPiegata('Guida a cuore', 33, 310, fasce([1.6, 1.2, 0.6, 1.4, 2.2, 1.4, 0.6, 1.2, 1.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 24, da: 4, a: 100, irregolarita: 15 }],
  },
  'Guida a lobi': {
    ...lineaPiegata('Guida a lobi', 34, 335, fasce([2, 1.4, 0.5, 1.6, 2.2, 0.8, 0.4, 1.8, 2, 0.7])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 24, da: 4, a: 100, irregolarita: 15 }],
  },
  // La guida è scelta a caso, e anche la sua grandezza e il suo verso: il seme cambia la sagoma.
  'Guida a caso': {
    tipo: 'oggetto',
    nome: 'Guida a caso',
    parti: [{ id: 'seme', oggetto: 'Seme' }],
    regole: [
      {
        nome: 'forma',
        dove: { parte: 'seme', etichetta: 'fine' },
        cosa: { caso: [['Guida anello', 1], ['Guida a cuore', 1], ['Guida a lobi', 1]] },
        ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.1 }, 'oggetto/specchiato': A_CASO },
      },
    ],
  },

  // --- 6 · Nastro in fiore: il nastro lungo di Gio, pieghe grandi e piccole a turno, girate di
  // rado, gira attorno a un vuoto largo il doppio delle pieghe, senza stelo né puntino. La guida
  // che non si vede (anello, cuore o lobi, a caso) dà la sagoma, che cambia da un seme all'altro.
  'Nastro in fiore': {
    tipo: 'oggetto',
    nome: 'Nastro in fiore',
    parti: [
      // L'ingresso di Gio, piccolo e più piegato: entra nel giro invece di fare da stelo.
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: -60, ritocchi: { 'oggetto/grandezza': 0.35, 'passaggi/piega/gradi': 110 } },
      { id: 'guida', oggetto: 'Guida a caso', x: 15, y: -1 },
    ],
    regole: [
      {
        nome: 'giro',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'guida', etichetta: 'tappa', entroMm: 6 },
        cosa: UNA_PIEGA,
        volte: 24,
        come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
        ritocchi: { 'oggetto/grandezza': { turno: [0.8, 0.45], caso: 0.06 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        nome: 'coda',
        dove: { parte: 'giro', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 27, caso: 60 }, 'oggetto/grandezza': 0.5, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 8, tentativi: 60 },
  },

  // --- 7 · Due giri: due nastri uno di fronte all'altro attorno a un vuoto comune (r ≈ 40 mm).
  // Uno parte a sinistra e passa sopra, l'altro parte a destra e passa sotto.
  'Guida arco': {
    ...lineaPiegata('Guida arco', 10.5, -150),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 8, da: 12, a: 100, irregolarita: 15 }],
  },
  'Due giri': {
    tipo: 'oggetto',
    nome: 'Due giri',
    parti: [
      { id: 'avvio sopra', oggetto: 'Seme', x: -40, angolo: 90 },
      { id: 'guida sopra', oggetto: 'Guida arco', x: -40, angolo: 90 },
      { id: 'avvio sotto', oggetto: 'Seme', x: 40, angolo: -90 },
      { id: 'guida sotto', oggetto: 'Guida arco', x: 40, angolo: -90 },
    ],
    regole: (['sopra', 'sotto'] as const).map(
      (lato): Regola => ({
        nome: `nastro ${lato}`,
        dove: { parte: `avvio ${lato}`, etichetta: 'fine' },
        arrivaA: { parte: `guida ${lato}`, etichetta: 'tappa', entroMm: 7 },
        cosa: UNA_PIEGA,
        volte: 8,
        ritocchi: { 'oggetto/grandezza': { turno: [0.75, 0.45], caso: 0.05 }, 'oggetto/specchiato': DI_RADO },
      }),
    ),
    nonSiToccano: { linee: true, margineMm: 8, tentativi: 60 },
  },

  // --- Guide provate al giro 4 (lobi profondi, goccia, spirale aperta): restano qui per altri
  // giochi, ma Nastro in fiore usa quelle del giro 3, che si leggono meglio sotto il nastro.
  // `gradi` è quanto gira la linea in tutto: dove il grafico va sotto lo zero gira all'indietro.
  'Guida a tre lobi': {
    ...lineaPiegata('Guida a tre lobi', 36, 715, fasce([3, 3, 3, -1.6, -1.6, 3, 3, 3, -1.6, -1.6, 3, 3, 3, -1.6, -1.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 30, da: 3, a: 100, irregolarita: 12 }],
  },
  'Guida a cinque lobi': {
    ...lineaPiegata('Guida a cinque lobi', 36, 1300, fasce([3, 3, -1.8, -1.8, 3, 3, -1.8, -1.8, 3, 3, -1.8, -1.8, 3, 3, -1.8, -1.8, 3, 3, -1.8, -1.8])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 30, da: 3, a: 100, irregolarita: 12 }],
  },
  'Guida a goccia': {
    ...lineaPiegata('Guida a goccia', 34, 340, fasce([2.5, 1, 0.5, 0.5, 0.6, 0.7, 0.6, 0.5, 0.5, 1, 2.5])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 30, da: 3, a: 100, irregolarita: 12 }],
  },
  'Guida a spirale aperta': {
    ...lineaPiegata('Guida a spirale aperta', 34, 520, fasce([2.2, 1.6, 1.2, 0.9, 0.7, 0.55, 0.45])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 30, da: 3, a: 100, irregolarita: 12 }],
  },

  // --- 8 · Fontana sciolta: la Fontana senza stelo. Da un punto che non si vede partono tre
  // nastri corti a ventaglio, ognuno di tre pieghe che rimpiccioliscono, e finiscono con la coda
  // di Gio. Si tengono a distanza tra loro.
  'Fontana sciolta': {
    tipo: 'oggetto',
    nome: 'Fontana sciolta',
    parti: [
      {
        id: 'centro',
        oggetto: 'Centro vuoto',
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { posizione: [[0, 15], [1, 165]], caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'getti',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: UNA_PIEGA,
        // I tre nastri partono poco lontano dal centro, a ventaglio.
        come: { stacco: true, distanza: { fisso: 5, caso: 1 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.5, caso: 0.05 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        nome: 'seguiti',
        dove: { parte: 'getti', etichetta: 'fine' },
        cosa: UNA_PIEGA,
        volte: { fisso: 2, caso: 0.6, intero: true },
        ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.48], [1, 0.36]], caso: 0.05 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        // Le aperture di fine ancora libere sono quelle in fondo a ogni nastro.
        nome: 'code',
        dove: { parte: 'seguiti', etichetta: 'fine' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 27, caso: 60 }, 'oggetto/grandezza': 0.45, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 160 },
  },

  // --- 9 · Alone: un nodo di nastro grande (quattro pieghe a 0,8) che gira attorno a un centro, e
  // attorno, staccate, pieghe piccole di misura varia al posto dei trattini del soffione. L'alone non è un
  // cerchio: distanze e direzioni a caso, e dove una piega toccherebbe il nodo non c'è.
  'Anello del nodo': {
    ...lineaPiegata('Anello del nodo', 12, 330),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 20, a: 100, irregolarita: 15 }],
  },
  'Piega piccola': {
    tipo: 'oggetto',
    nome: 'Piega piccola',
    parti: [{ id: 'piega', oggetto: 'Piega a caso', ritocchi: { 'regole/piega/cosa/oggetto/grandezza': { fisso: 0.3, caso: 0.12 } } }],
    regole: [],
  },
  Alone: {
    tipo: 'oggetto',
    nome: 'Alone',
    parti: [
      { id: 'avvio', oggetto: 'Seme', y: -21 },
      { id: 'anello', oggetto: 'Anello del nodo', y: -21 },
      {
        id: 'centro',
        oggetto: 'Centro vuoto',
        ritocchi: {
          'aperture/corona/quante': { fisso: 13, caso: 3, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'nodo',
        dove: { parte: 'avvio', etichetta: 'fine' },
        arrivaA: { parte: 'anello', etichetta: 'tappa', entroMm: 8 },
        cosa: UNA_PIEGA,
        volte: 4,
        ritocchi: { 'oggetto/grandezza': { fisso: 0.8, caso: 0.08 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        nome: 'alone',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: { caso: [['Piega piccola', 3], [null, 1]] },
        come: { stacco: true, distanza: { fisso: 50, caso: 10 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 60 },
  },
};
