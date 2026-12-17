/**
 * Nastri, giro 2 (17/12): la regola del nastro di Gio, spinta in direzioni diverse.
 *
 * La regola (#74 in INTENTO.md) resta la stessa in tutti: le pieghe sono le sue
 * nove misurate sulla foto, in ordine casuale; le linee si incrociano poco e
 * tengono una distanza ("non si toccano"); una strada senza inchiostro dà la
 * direzione e ogni piega finisce vicino alla prossima tappa.
 * Giro 2, dopo i giudici: la mano di Gio. Nel ricalco gli occhielli sono ovali,
 * inclinati dalla stessa parte, a catena come un corsivo: quindi gli occhielli
 * pesano tre volte i gomiti, lo specchiato è raro (1 su 5: Gio non l'ha chiesto)
 * e la punta ha poco caso. Le strade sono larghe rispetto alle pieghe e il passo
 * tra le tappe è quanto una piega avanza davvero (circa 20 mm a grandezza 1).
 */

import type { Libreria, Linea, Num, Oggetto, Regola, Scelta } from '../../tipi';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';

/** Specchiato raro: quattro volte su cinque la piega gira come nella foto. */
const DI_RADO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 4]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
/** Ordine a caso, ma gli occhielli ovali (la mano di Gio) pesano tre volte i gomiti squadrati. */
const PIEGHE_A_CASO: Scelta<string | null> = {
  caso: PIEGHE.map((n): [string, number] => [n, n.startsWith('Occhiello') ? 3 : 1]),
};

/** Una strada: linea di costruzione senza inchiostro, con le tappe dove arriva ogni piega. */
const strada = (nome: string, allunga: number, gradi: number, lungo: number[] | undefined, tappe: Linea['aperture']): Linea => ({
  ...lineaPiegata(nome, allunga, gradi, lungo ? fasce(lungo) : undefined),
  penna: 'nessuna',
  inizio: false,
  fine: false,
  aperture: tappe,
});
const tappe = (quante: number, da = 8, a = 100, irregolarita = 30): Linea['aperture'] => [
  { etichetta: 'tappa', quante, da, a, irregolarita },
];

/**
 * Dove finisce l'ingresso di Gio (misurato: 33,6 · 34,8 mm, verso 72,7°, posato a 27,1°)
 * quando lo si posa con un'altra grandezza e un altro angolo: lì parte la strada.
 */
const fineIngresso = (x: number, y: number, angolo: number, g = 1): { x: number; y: number } => {
  const a = ((angolo - 27.1) * Math.PI) / 180;
  const fx = 33.633 * g;
  const fy = 34.811 * g;
  return { x: x + fx * Math.cos(a) - fy * Math.sin(a), y: y + fx * Math.sin(a) + fy * Math.cos(a) };
};

interface Gioco {
  nome: string;
  strada: string;
  /** Angolo della strada sul foglio. */
  versoStrada: number;
  /** Angolo e grandezza dell'ingresso. */
  angoloIngresso?: number;
  grandezzaIngresso?: number;
  volte: number;
  grandezza: Num;
  /** Pesi: liscio, spigolo. */
  spigoli?: [number, number];
  entroMm?: number;
  margineMm?: number;
  tentativi?: number;
  /** Grandezza della coda (di solito quella delle ultime pieghe). */
  coda?: number;
  /** Gradi della punta, quando il giunto è a spigolo (la foto: 143). */
  punta?: number;
}

/** Il nastro di Gio su una strada: ingresso, catena di pieghe a caso, coda. */
const nastroSu = (g: Gioco): Oggetto => {
  const ang = g.angoloIngresso ?? 27.1;
  const gi = g.grandezzaIngresso ?? 1;
  const s = fineIngresso(0, 0, ang, gi);
  return {
    tipo: 'oggetto',
    nome: g.nome,
    parti: [
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: ang, ritocchi: { 'oggetto/grandezza': gi } },
      { id: 'strada', oggetto: g.strada, x: s.x, y: s.y, angolo: g.versoStrada },
    ],
    regole: catena('continua', 'ingresso', 'strada', g),
    nonSiToccano: { linee: true, margineMm: g.margineMm ?? 4, tentativi: g.tentativi ?? 14 },
  };
};

/** Le due regole del nastro: la catena di pieghe verso le tappe, poi la coda. */
const catena = (nome: string, da: string, sullaStrada: string, g: Gioco): Regola[] => {
  const [liscio, spigolo] = g.spigoli ?? [8, 1];
  return [
    {
      nome,
      dove: { parte: da, etichetta: 'fine' },
      arrivaA: { parte: sullaStrada, etichetta: 'tappa', entroMm: g.entroMm ?? 10 },
      cosa: PIEGHE_A_CASO,
      volte: g.volte,
      come: {
        continuita: { caso: [['liscio', liscio], ['spigolo', spigolo]] },
        angolo: { turno: [g.punta ?? 143, -(g.punta ?? 143)], caso: 8 },
      },
      ritocchi: { 'oggetto/grandezza': g.grandezza, 'oggetto/specchiato': DI_RADO },
    },
    {
      nome: `${nome} coda`,
      dove: { parte: nome, etichetta: 'fine', quali: 'ultima' },
      cosa: 'Coda (ricalco)',
      ritocchi: {
        'passaggi/piega/gradi': { fisso: 27, caso: 50 },
        'oggetto/specchiato': DI_RADO,
        'oggetto/grandezza': g.coda ?? (typeof g.grandezza === 'number' ? g.grandezza : (g.grandezza.fisso ?? 0.8)),
      },
    },
  ];
};

/** Onda: la strada gira avanti e indietro attorno al suo verso, due onde intere. */
const ONDA = [1, -1, -1, 1, 1, -1, -1, 1];

export const NASTRI: Libreria = {
  ...NASTRO,

  // --- Le strade (senza inchiostro). Il passo tra le tappe ≈ 20 mm × grandezza delle pieghe.
  // Un arco grande (circa 180 × 75 mm), che gira in senso orario: sale, passa in cima, scende.
  'Strada ad arco': strada('Strada ad arco', 26, -160, undefined, tappe(13, 6, 100, 15)),
  'Strada a chiocciola': strada('Strada a chiocciola', 28, 470, [0.55, 0.65, 0.8, 0.95, 1.1, 1.25, 1.4, 1.55], tappe(24, 3, 100, 15)),
  'Strada ad anello': strada('Strada ad anello', 33, 330, undefined, tappe(24, 4, 100, 15)),
  'Strada dritta': strada('Strada dritta', 18, 18, [1, 0.5, -0.5, -1], tappe(12)),
  'Strada dritta fitta': strada('Strada dritta fitta', 18, 18, [1, 0.5, -0.5, -1], tappe(17)),
  'Strada curva': strada('Strada curva', 17, 60, undefined, tappe(12)),
  // Tappe fitte, poi larghe, poi di nuovo fitte: il passo segue il respiro del nastro.
  'Strada del respiro': strada('Strada del respiro', 24, 20, [1, -1], [
    { etichetta: 'tappa', quante: 3, da: 3, a: 10, irregolarita: 10 },
    { etichetta: 'tappa', quante: 6, da: 21, a: 79, irregolarita: 10 },
    { etichetta: 'tappa', quante: 3, da: 90, a: 100, irregolarita: 10 },
  ]),
  'Strada a cascata': strada('Strada a cascata', 36, 560, ONDA, tappe(24, 4, 100, 20)),
  'Strada corta': strada('Strada corta', 8, 40, [1, -0.4, 1], tappe(10, 8, 100, 20)),

  // --- 1 · Arco, a 1:1: le pieghe grandi come nel ricalco salgono, passano in cima e
  // scendono lungo un arco largo il doppio delle pieghe.
  Arco: nastroSu({
    nome: 'Arco',
    strada: 'Strada ad arco',
    versoStrada: 80,
    volte: 13,
    grandezza: { fisso: 1, caso: 0.1 },
    coda: 1,
    margineMm: 5,
    entroMm: 12,
    tentativi: 24,
  }),

  // --- 2 · Chiocciola: la strada fa un giro e un quarto verso il centro; le pieghe sono piccole
  // rispetto al passo della spirale e rimpiccioliscono man mano che la strada stringe.
  Chiocciola: nastroSu({
    nome: 'Chiocciola',
    strada: 'Strada a chiocciola',
    versoStrada: -20,
    grandezzaIngresso: 0.6,
    volte: 24,
    grandezza: { posizione: [[0, 0.45], [1, 0.28]], caso: 0.03 },
    coda: 0.3,
    margineMm: 4,
    entroMm: 5,
    tentativi: 28,
  }),

  // --- 3 · Attorno al vuoto: le tappe stanno su un cerchio di circa 57 mm di raggio; l'ingresso
  // arriva da fuori e il nastro gira attorno a un vuoto che nessuna linea attraversa.
  'Attorno al vuoto': nastroSu({
    nome: 'Attorno al vuoto',
    strada: 'Strada ad anello',
    versoStrada: -5,
    grandezzaIngresso: 0.6,
    volte: 24,
    grandezza: { fisso: 0.55, caso: 0.05 },
    margineMm: 4,
    entroMm: 7,
    tentativi: 24,
  }),

  // --- 4 · Due nastri: due ingressi, due strade parallele a 55 mm, due grandezze (sopra
  // 0,45, sotto 0,6). Il secondo nastro tiene la distanza dal primo come da se stesso.
  'Due nastri': {
    tipo: 'oggetto',
    nome: 'Due nastri',
    parti: [
      { id: 'ingresso alto', oggetto: 'Ingresso (ricalco)', angolo: 27.1, ritocchi: { 'oggetto/grandezza': 0.45 } },
      { id: 'strada alta', oggetto: 'Strada dritta fitta', ...fineIngresso(0, 0, 27.1, 0.45), angolo: -4 },
      { id: 'ingresso basso', oggetto: 'Ingresso (ricalco)', y: -55, angolo: 27.1, ritocchi: { 'oggetto/grandezza': 0.6 } },
      { id: 'strada bassa', oggetto: 'Strada dritta', ...fineIngresso(0, -55, 27.1, 0.6), angolo: -4 },
    ],
    regole: [
      ...catena('alto', 'ingresso alto', 'strada alta', { nome: '', strada: '', versoStrada: 0, volte: 17, grandezza: { fisso: 0.45, caso: 0.05 }, entroMm: 7 }),
      ...catena('basso', 'ingresso basso', 'strada bassa', { nome: '', strada: '', versoStrada: 0, volte: 12, grandezza: { fisso: 0.6, caso: 0.06 } }),
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 24 },
  },

  // --- 5 · Respiro: il nastro parte piccolo, si allarga a metà e torna piccolo
  // (grandezza per ordine); le tappe sono fitte dove è piccolo e larghe dove è grande.
  Respiro: nastroSu({
    nome: 'Respiro',
    strada: 'Strada del respiro',
    versoStrada: -6,
    grandezzaIngresso: 0.6,
    volte: 12,
    grandezza: { posizione: [[0, 0.5], [0.5, 1.3], [1, 0.5]], caso: 0.05 },
    coda: 0.5,
    margineMm: 3.5,
    entroMm: 8,
    tentativi: 20,
  }),

  // --- 6 · Cascata: la strada scende a onde larghe (gira di ±70° attorno al basso); il nastro cade, e una piega su cinque
  // finisce a punta e torna indietro, come il triangolo della foto.
  Cascata: nastroSu({
    nome: 'Cascata',
    strada: 'Strada a cascata',
    versoStrada: -95,
    angoloIngresso: -40,
    volte: 24,
    grandezza: { fisso: 0.55, caso: 0.05 },
    spigoli: [4, 1],
    margineMm: 4,
    tentativi: 24,
  }),

  // --- 7 · Punte: tre giunti su quattro sono a spigolo, a 110° (più aperti dei 143° della
  // foto): il nastro torna indietro di continuo e avanza lo stesso, su una strada che curva.
  Punte: nastroSu({
    nome: 'Punte',
    strada: 'Strada curva',
    versoStrada: -30,
    volte: 12,
    grandezza: { fisso: 0.7, caso: 0.08 },
    spigoli: [1, 3],
    punta: 110,
    coda: 0.5,
    tentativi: 20,
  }),

  // --- 8 · Ricamo: un nastro corto, nove pieghe a 0,4 con 3 mm di distanza: un punto di ricamo.
  Ricamo: nastroSu({
    nome: 'Ricamo',
    strada: 'Strada corta',
    versoStrada: -10,
    grandezzaIngresso: 0.4,
    volte: 9,
    grandezza: { fisso: 0.4, caso: 0.04 },
    margineMm: 3,
    entroMm: 4,
    tentativi: 32,
  }),
};
