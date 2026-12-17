/**
 * ROMPERE IL NASTRO (giochi, 17/12, secondo giro).
 *
 * La regola del nastro di Gio (#74) resta: le linee si incrociano poco, tengono
 * una distanza ben ragionata ("non si toccano", misurato sulle linee), l'ordine
 * delle pieghe è a caso. Si rompe tutto il resto, ma sempre con le pieghe
 * stesse (il giudice, giro 1: niente figurine appiccicate sul filo):
 * - le pieghe di Gio rifatte a spigoli (la stessa piega, ma tratti dritti);
 * - strade nuove: ad anello (corona), a cascata, che si allargano;
 * - pieghe che crescono invece di calare;
 * - un nastro che stacca la penna e riprende, con un vuoto di 5–8 mm;
 * - un fiocco e una stella fatti di nastri corti.
 *
 * Le strade sono linee senza inchiostro: dicono solo dove va il nastro. Le loro
 * aperture "tappa" sono i punti verso cui va una piega dopo l'altra.
 */

import type { Libreria, Linea, Punto } from '../../tipi';
import { valuta } from '../../valuta';
import { lunghezze, puntoIn } from '../../forma';
import { INVENTATI } from '../inventati';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };

/** Una strada: linea di costruzione, senza inchiostro, con le tappe. */
const strada = (base: Linea, quante: number, da = 10, a = 100, irregolarita = 30): Linea => ({
  ...base,
  penna: 'nessuna',
  inizio: false,
  fine: false,
  aperture: [{ etichetta: 'tappa', quante, da, a, irregolarita }],
});

/**
 * La piega di Gio rifatta a spigoli: si prende la sua linea misurata sulla
 * foto, si mettono `lati` punti a passo uguale lungo la linea e li si unisce
 * con tratti dritti. Stessa piega, stesso giro, ma tutta angoli.
 */
const aSpigoli = (pezzo: string, lati: number): Linea => {
  const p = valuta(NASTRO, pezzo, 'a').tratti[0].punti;
  const s = lunghezze(p);
  const L = s[s.length - 1];
  const punti: Punto[] = [];
  for (let i = 0; i <= lati; i++) punti.push(puntoIn(p, s, (L * i) / lati));
  const nome = pezzo.replace('(ricalco)', 'a spigoli');
  return { tipo: 'linea', nome, punti: punti.map((q, i) => ({ ...q, spigolo: i > 0 && i < lati })) };
};

// Quanti lati per ogni piega: pochi, così lo spigolo si vede; abbastanza perché resti la piega.
const SPIGOLI: Array<[string, number]> = [
  ['Occhiello 1 (ricalco)', 6],
  ['Occhiello 2 (ricalco)', 7],
  ['Occhiello 3 (ricalco)', 8],
  ['Occhiello 4 (ricalco)', 6],
  ['Gomito 5 (ricalco)', 4],
  ['Gomito 6 (ricalco)', 5],
  ['Gomito 7 (ricalco)', 5],
  ['Gomito 8 (ricalco)', 4],
  ['Occhiello 9 (ricalco)', 7],
];
const PIEGHE_A_SPIGOLI: Libreria = Object.fromEntries(
  SPIGOLI.map(([pezzo, lati]) => {
    const l = aSpigoli(pezzo, lati);
    return [l.nome, l];
  }),
);

// Le pieghe tonde di Gio: gli occhielli incrociano se stessi una volta, i gomiti mai.
const OCCHIELLI = ['Occhiello 1 (ricalco)', 'Occhiello 2 (ricalco)', 'Occhiello 3 (ricalco)', 'Occhiello 4 (ricalco)', 'Occhiello 9 (ricalco)'];
const GOMITI = ['Gomito 5 (ricalco)', 'Gomito 6 (ricalco)', 'Gomito 7 (ricalco)', 'Gomito 8 (ricalco)'];
const pesi = (nomi: string[], peso: number): Array<[string, number]> => nomi.map((n): [string, number] => [n, peso]);
const TUTTE = [...pesi(OCCHIELLI, 1), ...pesi(GOMITI, 1)];

export const ROTTI: Libreria = {
  ...INVENTATI,
  ...PIEGHE_A_SPIGOLI,

  // Occhiello enorme: lo stesso occhiello della foto (il 3), lungo il doppio.
  'Occhiello enorme': lineaPiegata(
    'Occhiello enorme',
    26,
    -400,
    fasce([-0.4, 0.1, 0.4, 0.81, 2.04, 2.2, 1.11, 0.02, 0.93, 0.02, 0.57, 0.53, 1.18, 1.24, 1.63, 1.98, 1.54, 0.5, 1.48, 2.37, 1.4, 1.06, 0.48, 0]),
  ),

  // Un anello chiuso: la strada della corona. L'ultima tappa è dove si parte, così la corona si chiude.
  // Un tratto corto che gira appena: la partenza dei raggi, al posto di un'asta dritta.
  Arco: lineaPiegata('Arco', 1, 20),
  // Scende ondeggiando: la cascata.
  'Strada a cascata': strada(lineaPiegata('Strada a cascata', 15, 105, fasce([1, -1, -1, 1, 1, -1, -1, 1])), 6, 12, 100, 20),
  // Sale, e le tappe si allargano: ogni passo è lungo quanto la piega che ci sta, che cresce.
  'Strada che si allarga': {
    ...lineaPiegata('Strada che si allarga', 13, 40, fasce([1, 0.6, -0.4, -1, -0.2, 0.8])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [7.3, 15.4, 24.4, 34.6, 46.3, 60.2, 76.7, 96.2].map((u) => ({ etichetta: 'tappa', quante: 1, da: u, a: u })),
  },
  // Curva: i raggi della stella girano tutti dalla stessa parte, come una girandola.
  'Strada corta': strada(lineaPiegata('Strada corta', 5, 45), 3, 25, 100, 20),

  // --- 1 · Nastro a spigoli: il nastro di Gio con le sue pieghe rifatte a tratti dritti.
  // Più gomiti che occhielli (i gomiti non si incrociano mai) e distanze larghe, 6 mm.
  'Nastro a spigoli': {
    tipo: 'oggetto',
    nome: 'Nastro a spigoli',
    parti: [
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 27.1 },
      { id: 'strada', oggetto: 'Strada', x: 33.6, y: 34.8, angolo: -8 },
    ],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 9 },
        cosa: {
          caso: SPIGOLI.map(([pezzo]): [string, number] => [pezzo.replace('(ricalco)', 'a spigoli'), pezzo.startsWith('Gomito') ? 3 : 1]),
        },
        volte: 9,
        // Ogni tanto la linea fa la punta e torna indietro, come al triangolo della foto.
        come: { continuita: { caso: [['liscio', 5], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 20 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.9, caso: 0.15 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'coda',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 27, caso: 50 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 40 },
  },

  // --- 3 · Cascata: il nastro cade, ondeggia, le pieghe si fanno piccole e in fondo si
  // arrotola in un bocciolo a spirale.
  Cascata: {
    tipo: 'oggetto',
    nome: 'Cascata',
    parti: [
      { id: 'ingresso', oggetto: 'Tratto', angolo: -70, ritocchi: { 'passaggi/allunga/di': 1.8 } },
      { id: 'strada', oggetto: 'Strada a cascata', x: 6, y: -17, angolo: -90 },
    ],
    regole: [
      {
        nome: 'cade',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 8 },
        cosa: { caso: TUTTE },
        volte: 6,
        come: { continuita: { caso: [['liscio', 6], ['spigolo', 1]] }, angolo: { turno: [140, -140], caso: 20 } },
        ritocchi: {
          // Le pieghe calano mentre il nastro cade.
          'oggetto/grandezza': { posizione: [[0, 0.6], [1, 0.3]], caso: 0.06 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'bocciolo',
        dove: { parte: 'cade', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Spirale',
        ritocchi: { 'oggetto/grandezza': { fisso: 1.1, caso: 0.15 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 40 },
  },

  // --- 4 · Nastro che cresce: al contrario della foto, le pieghe partono minuscole e
  // crescono (circa 6 → 9 → 13 → 25 mm; più piccole di così si aggrovigliano); le tappe si allargano con loro; in cima un
  // occhiello enorme che fa l'uncino.
  'Nastro che cresce': {
    tipo: 'oggetto',
    nome: 'Nastro che cresce',
    parti: [
      { id: 'ingresso', oggetto: 'Tratto', angolo: 60, ritocchi: { 'passaggi/allunga/di': 1.2 } },
      { id: 'strada', oggetto: 'Strada che si allarga', x: 6, y: 10.4, angolo: 50 },
    ],
    regole: [
      {
        nome: 'cresce',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 4 },
        cosa: { caso: TUTTE },
        volte: 8,
        come: { continuita: { caso: [['liscio', 5], ['spigolo', 1]] }, angolo: { turno: [140, -140], caso: 20 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.22], [0.43, 0.33], [0.71, 0.5], [1, 0.85]], caso: 0.03 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'cima',
        dove: { parte: 'cresce', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Occhiello enorme',
        ritocchi: { 'oggetto/grandezza': { fisso: 0.55, caso: 0.1 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 30 },
  },

  // --- 5 · Nastro spezzato: il nastro di Gio, ma due volte la penna si stacca e il nastro
  // riprende dopo un vuoto di 12–15 mm. Il resto è la sua regola, uguale.
  'Nastro spezzato': {
    tipo: 'oggetto',
    nome: 'Nastro spezzato',
    parti: [
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 27.1 },
      { id: 'strada', oggetto: 'Strada', x: 33.6, y: 34.8, angolo: -8 },
    ],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 10 },
        cosa: { caso: TUTTE },
        volte: 9,
        come: {
          continuita: 'liscio',
          // Lo stacco: al quarto e al settimo pezzo la penna salta.
          stacco: { posizione: [[0.3, false], [0.45, true], [0.7, false], [0.8, true], [1, false]] },
          distanza: { posizione: [[0.3, 0], [0.31, 13.5], [0.45, 13.5], [0.46, 0], [0.7, 0], [0.71, 13.5], [0.8, 13.5], [0.81, 0]], caso: 1.5 },
          angolo: { fisso: 0, caso: 12 },
        },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.8, caso: 0.1 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'coda',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 27, caso: 50 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4.5, tentativi: 40 },
  },

  // --- 6 · Stella di nastri: un puntino e attorno cinque raggi; ogni raggio è un nastro
  // corto con tre pieghe di Gio (10–15 mm), a caso, che girano come una girandola.
  'Raggio di nastro': {
    tipo: 'oggetto',
    nome: 'Raggio di nastro',
    parti: [
      { id: 'ingresso', oggetto: 'Arco', angolo: 0, ritocchi: { 'passaggi/allunga/di': 0.4 } },
      { id: 'strada', oggetto: 'Strada corta', x: 4, y: 0.7, angolo: 8 },
    ],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 5 },
        cosa: { caso: TUTTE },
        volte: 3,
        come: { continuita: 'liscio' },
        ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.26], [1, 0.38]], caso: 0.04 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'coda',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'oggetto/grandezza': 0.4, 'passaggi/piega/gradi': { fisso: 0, caso: 40 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 2.5, tentativi: 16 },
  },
  'Stella di nastri': {
    tipo: 'oggetto',
    nome: 'Stella di nastri',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 5,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio di nastro',
        come: { stacco: true, distanza: { fisso: 3, caso: 1 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.15 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 16 },
  },

  // --- 7 · Fiocco: un nodo (il puntino), due orecchie grandi che tornano verso il nodo e
  // due code di nastro che cadono, ognuna con le sue pieghe a caso.
  Fiocco: {
    tipo: 'oggetto',
    nome: 'Fiocco',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 4,
          'aperture/corona/direzione': { turno: [160, 20, 250, 295], caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona', quali: [1, 2] },
        cosa: 'Ansa',
        come: { stacco: true, distanza: 2.5, angolo: { turno: [-25, 25] } },
        ritocchi: {
          'oggetto/grandezza': { fisso: 1.5, caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          // Le due orecchie girano una per parte, verso l'alto.
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
      {
        nome: 'code',
        dove: { parte: 'nodo', etichetta: 'corona', quali: [3, 4] },
        cosa: 'Raggio di nastro',
        come: { stacco: true, distanza: 3 },
        // Le code hanno una strada più lunga: le pieghe stanno larghe, non si accartocciano.
        ritocchi: { 'oggetto/grandezza': { fisso: 1.05, caso: 0.2 }, 'oggetto/specchiato': A_CASO, 'parte/strada/passaggi/allunga/di': 7.5,
          'regole/pieghe/cosa/oggetto/grandezza': { posizione: [[0, 0.42], [1, 0.55]], caso: 0.05 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 16 },
  },

  // --- 8 · Girandola che cresce: cinque raggi staccati dal centro; ogni raggio è un
  // "nastro che cresce" corto (quattro pieghe da piccole a medie) con l'occhiello enorme
  // in punta, che fa da petalo. Tutti girano dalla stessa parte: una girandola.
  'Strada che cresce corta': {
    ...lineaPiegata('Strada che cresce corta', 6.5, 12),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [15.5, 37, 64, 97].map((u) => ({ etichetta: 'tappa', quante: 1, da: u, a: u })),
  },
  'Raggio che cresce': {
    tipo: 'oggetto',
    nome: 'Raggio che cresce',
    parti: [
      { id: 'ingresso', oggetto: 'Arco', ritocchi: { 'passaggi/allunga/di': 0.4 } },
      { id: 'strada', oggetto: 'Strada che cresce corta', x: 4, y: 0.7, angolo: 8 },
    ],
    regole: [
      {
        nome: 'cresce',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 4 },
        cosa: { caso: TUTTE },
        volte: 4,
        come: { continuita: 'liscio' },
        ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.15], [1, 0.35]], caso: 0.03 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'petalo',
        dove: { parte: 'cresce', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Occhiello enorme',
        ritocchi: { 'oggetto/grandezza': { fisso: 0.24, caso: 0.04 }, 'oggetto/specchiato': false },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 20 },
  },
  'Girandola che cresce': {
    tipo: 'oggetto',
    nome: 'Girandola che cresce',
    parti: [
      {
        id: 'centro',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 5,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: 'Raggio che cresce',
        come: { stacco: true, distanza: 6 },
        ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.12 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 30 },
  },

  // --- 9 · Corolla di orecchie: sei orecchie (Ansa) attorno al nodo, con un vuoto al
  // centro; sotto, come stelo, un nastro spezzato (vuoti da 12 mm) che finisce nella
  // spirale della cascata.
  'Strada dello stelo': strada(lineaPiegata('Strada dello stelo', 9, 60, fasce([1, -1, -1, 1])), 5, 14, 100, 15),
  'Stelo spezzato': {
    tipo: 'oggetto',
    nome: 'Stelo spezzato',
    parti: [
      { id: 'ingresso', oggetto: 'Arco', ritocchi: { 'passaggi/allunga/di': 0.4 } },
      { id: 'strada', oggetto: 'Strada dello stelo', x: 4, y: 0.7, angolo: 8 },
    ],
    regole: [
      {
        nome: 'scende',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 6 },
        cosa: { caso: TUTTE },
        volte: 5,
        come: {
          continuita: 'liscio',
          // Al secondo e al quarto pezzo la penna salta di 12 mm.
          stacco: { posizione: [[0.1, false], [0.3, true], [0.6, false], [0.8, true], [1, false]] },
          distanza: { posizione: [[0, 0], [0.2, 0], [0.25, 12], [0.3, 0], [0.7, 0], [0.75, 12], [0.8, 0]] },
          angolo: { fisso: 0, caso: 10 },
        },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.45, caso: 0.08 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'spirale',
        dove: { parte: 'scende', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Spirale',
        ritocchi: { 'oggetto/grandezza': { fisso: 0.9, caso: 0.15 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 24 },
  },
  'Corolla di orecchie': {
    tipo: 'oggetto',
    nome: 'Corolla di orecchie',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 6,
          // Sei orecchie attorno, lasciando libero il basso per lo stelo. Le orecchie girano
          // verso sinistra: quella in basso a sinistra sta più in alto, se no cade sullo stelo.
          'aperture/corona/direzione': { posizione: [[0, -30], [1, 178]], caso: 5 },
        },
      },
      // Lo stelo parte un po' più giù del nodo: il vuoto sotto la corolla.
      { id: 'stelo', oggetto: 'Stelo spezzato', x: 0, y: -13, angolo: -90 },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ansa',
        // Ogni tentativo può girare un po' l'orecchio: così trova il posto lontano dallo stelo.
        come: { stacco: true, distanza: { fisso: 4, caso: 1 }, angolo: { fisso: -20, caso: 14 } },
        ritocchi: {
          'oggetto/grandezza': { fisso: 1.3, caso: 0.3 },
          'passaggi/piega/gradi': { fisso: 230, caso: 30 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 40 },
  },

  // --- 10 · Corolla che cresce: otto orecchie in giro, dalla più piccola alla più grande
  // e sempre più staccate dal nodo, come il nastro che cresce: una spirale di anse.
  'Corolla che cresce': {
    tipo: 'oggetto',
    nome: 'Corolla che cresce',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 8,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 320]], caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ansa',
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [1, 9]], caso: 0.5 }, angolo: { fisso: -20, caso: 10 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.45], [1, 1.8]], caso: 0.06 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 40 },
  },

  // --- 12 · Varianti della Corolla che cresce.

  // a · Cinque orecchie sole, e crescono molto di più: dalla minuscola alla gigante.
  'Corolla a cinque': {
    tipo: 'oggetto',
    nome: 'Corolla a cinque',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 5,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 288]], caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ansa',
        come: { stacco: true, distanza: { posizione: [[0, 1], [1, 10]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.3], [1, 2.3]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 40 },
  },

  // b · Quattordici orecchie su due giri: la spirale continua oltre il primo giro. Quelle del
  // secondo giro partono più lontano dal nodo, così stanno fuori dalle prime senza toccarle.
  'Corolla a due giri': {
    tipo: 'oggetto',
    nome: 'Corolla a due giri',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 14,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 680]], caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ansa',
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [0.5, 12], [1, 30]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.3], [0.5, 0.75], [1, 1.1]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },

  // c · La crescita al contrario: le orecchie grandi stanno vicine al nodo, poi si fanno
  // minuscole e si allontanano, come satelliti.
  'Corolla al contrario': {
    tipo: 'oggetto',
    nome: 'Corolla al contrario',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 8,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 320]], caso: 5 },
        },
      },
    ],
    regole: [
      {
        nome: 'orecchie',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ansa',
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [1, 24]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 1.8], [1, 0.25]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 40 },
  },

  // --- 14 · Petali di nastro (giro 6). Il giudice: le orecchie a goccia non sono più nastro.
  // Ogni petalo diventa un tratto corto di nastro che va e torna: segue una strada a goccia
  // (la stessa forma dell'Ansa, senza inchiostro) e lungo la strada fa da una a tre pieghe
  // di Gio, a caso. Il resto (crescita delle misure, base aperta, sbilanciamento) resta.
  'Strada a goccia': {
    ...lineaPiegata('Strada a goccia', 5, 230, fasce([-0.3, 0.1, 0.5, 1.0, 2.2, 2.4, 1.1, 0.5, 0.3, 0.1])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [22, 45, 70, 100].map((u) => ({ etichetta: 'tappa', quante: 1, da: u, a: u })),
  },
  // Un passo senza piega: quando la catena lo sceglie, il petalo ha una piega in meno.
  Passo: lineaPiegata('Passo', 6, 35),
  'Petalo di nastro': {
    tipo: 'oggetto',
    nome: 'Petalo di nastro',
    parti: [
      { id: 'ingresso', oggetto: 'Arco', ritocchi: { 'passaggi/allunga/di': 0.3 } },
      { id: 'strada', oggetto: 'Strada a goccia', x: 3, y: 0.3 },
    ],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 3 },
        // Più gomiti che occhielli: i gomiti non incrociano se stessi (al massimo un incrocio per petalo).
        cosa: { caso: [...pesi(OCCHIELLI, 0.5), ...pesi(GOMITI, 2), ['Passo', 2]] },
        volte: 4,
        come: { continuita: 'liscio' },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.26, caso: 0.04 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 2, tentativi: 30 },
  },
  // Il nodo senza inchiostro: niente puntino al centro, solo le aperture.
  'Nodo vuoto': { ...(INVENTATI.Puntino as Linea), nome: 'Nodo vuoto', penna: 'nessuna' },

  // Al contrario, di nastro: i petali grandi, vicini al nodo, sono nastro; gli ultimi tre,
  // minuscoli e lontani, restano gocce (fanno scala).
  'Corolla al contrario di nastro': {
    tipo: 'oggetto',
    nome: 'Corolla al contrario di nastro',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 8, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 320]], caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: { posizione: [[0.6, 'Petalo di nastro'], [1, 'Ansa']] },
        come: { stacco: true, distanza: { posizione: [[0, 2], [1, 24]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 1.8], [1, 0.25]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },
  // Quattro petali di nastro, dal piccolo al grande (1:3).
  'Corolla a quattro di nastro': {
    tipo: 'oggetto',
    nome: 'Corolla a quattro di nastro',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 4, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 270]], caso: 6 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Petalo di nastro',
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [1, 8]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.75], [1, 2.25]], caso: 0.05 }, 'oggetto/specchiato': false },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },
  // Variante: petali alternati, uno goccia e uno nastro, che crescono in giro.
  'Corolla alternata': {
    tipo: 'oggetto',
    nome: 'Corolla alternata',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 6, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 300]], caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: { turno: ['Ansa', 'Petalo di nastro'] },
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [1, 8]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.6], [1, 1.8]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },

  // --- 15 · Giro 7. Il petalo con due pieghe fisse: tre regole in fila, ognuna con la sua
  // tappa (t1, t2, t3) sulla strada a goccia: una piega di Gio a caso, un passo, un'altra
  // piega a caso. Sempre due pieghe, così il petalo si legge. Resta aperto: è un gesto.
  'Strada a goccia (tre tappe)': {
    ...lineaPiegata('Strada a goccia (tre tappe)', 5, 230, fasce([-0.3, 0.1, 0.5, 1.0, 2.2, 2.4, 1.1, 0.5, 0.3, 0.1])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [
      { etichetta: 't1', quante: 1, da: 30, a: 30 },
      { etichetta: 't2', quante: 1, da: 60, a: 60 },
      { etichetta: 't3', quante: 1, da: 92, a: 92 },
    ],
  },
  'Petalo a due pieghe': {
    tipo: 'oggetto',
    nome: 'Petalo a due pieghe',
    parti: [
      { id: 'ingresso', oggetto: 'Arco', ritocchi: { 'passaggi/allunga/di': 0.3 } },
      { id: 'strada', oggetto: 'Strada a goccia (tre tappe)', x: 3, y: 0.3 },
    ],
    regole: [
      {
        nome: 'prima',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 't1', entroMm: 3 },
        cosa: { caso: [...pesi(OCCHIELLI, 1), ...pesi(GOMITI, 2)] },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.27, caso: 0.04 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'passo',
        dove: { parte: 'prima', etichetta: 'fine', quali: 'ultima' },
        arrivaA: { parte: 'strada', etichetta: 't2', entroMm: 3 },
        cosa: 'Passo',
        ritocchi: { 'oggetto/grandezza': { fisso: 0.27, caso: 0.06 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'seconda',
        dove: { parte: 'passo', etichetta: 'fine', quali: 'ultima' },
        arrivaA: { parte: 'strada', etichetta: 't3', entroMm: 3 },
        cosa: { caso: [...pesi(OCCHIELLI, 1), ...pesi(GOMITI, 2)] },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.27, caso: 0.04 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 2, tentativi: 30 },
  },

  // Alternata a cinque: goccia e nastro a turno, la misura cresce 1:4.
  'Corolla alternata a cinque': {
    tipo: 'oggetto',
    nome: 'Corolla alternata a cinque',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 5, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 288]], caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: { turno: ['Ansa', 'Petalo a due pieghe'] },
        come: { stacco: true, distanza: { posizione: [[0, 1.5], [1, 8]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.5], [1, 2]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },

  // Alternata a sette: lo stesso, con sette petali.
  'Corolla alternata a sette': {
    tipo: 'oggetto',
    nome: 'Corolla alternata a sette',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 7, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 309]], caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: { turno: ['Ansa', 'Petalo a due pieghe'] },
        come: { stacco: true, distanza: { posizione: [[0, 2], [1, 12]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.45], [1, 1.8]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 40 },
  },

  // Corolla aperta: sei petali di nastro aperti, come bracci piegati in punta, che crescono in giro
  // e si allontanano dal nodo (così i bracci grandi non coprono i piccoli).
  'Corolla aperta': {
    tipo: 'oggetto',
    nome: 'Corolla aperta',
    parti: [
      {
        id: 'nodo',
        oggetto: 'Nodo vuoto',
        ritocchi: { 'aperture/corona/quante': 6, 'aperture/corona/direzione': { posizione: [[0, 0], [1, 300]], caso: 5 } },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Petalo a due pieghe',
        come: { stacco: true, distanza: { posizione: [[0, 2], [1, 13]], caso: 0.5 }, angolo: { fisso: -20, caso: 12 } },
        ritocchi: {
          'oggetto/grandezza': { posizione: [[0, 0.5], [1, 1.7]], caso: 0.05 },
          'passaggi/piega/gradi': { fisso: 230, caso: 25 },
          'oggetto/specchiato': false,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 50 },
  },
};
