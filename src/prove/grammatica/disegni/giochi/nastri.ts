/**
 * Nastri, giro 3 (17/12): la regola del nastro di Gio, spinta in direzioni diverse.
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
 * Giro 3: misura nella densità. Poche pieghe, vicino al ricalco (circa 13 incroci
 * ogni 175 mm); la distanza tra le linee cresce con la grandezza delle pieghe
 * (5 mm × grandezza media, almeno 3); ogni seme gira o specchia la sua strada,
 * così ogni seme ha una sagoma sua; la coda gira poco e non torna dentro.
 */

import type { Libreria, Linea, Num, Oggetto, Regola, Ritocchi, Scelta } from '../../tipi';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';

/** Specchiato raro: quattro volte su cinque la piega gira come nella foto. */
const DI_RADO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 4]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
/** Ordine a caso, ma gli occhielli ovali (la mano di Gio) pesano tre volte i gomiti squadrati. */
const pesate = (occhiello: number, gomito: number): Scelta<string | null> => ({
  caso: PIEGHE.map((n): [string, number] => [n, n.startsWith('Occhiello') ? occhiello : gomito]),
});
const PIEGHE_A_CASO = pesate(3, 1);
const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };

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
  /** Ritocchi della strada, diversi a ogni seme: la sagoma cambia da un seme all'altro. */
  stradaRitocchi?: Ritocchi;
  /** Angolo e grandezza dell'ingresso. */
  angoloIngresso?: number;
  grandezzaIngresso?: number;
  volte: number;
  grandezza: Num;
  /** Quali pieghe e con che peso (di solito occhielli 3, gomiti 1). */
  pieghe?: Scelta<string | null>;
  /** Pesi: liscio, spigolo. */
  spigoli?: [number, number];
  entroMm?: number;
  /** Senza: 5 mm × grandezza media delle pieghe, almeno 3. */
  margineMm?: number;
  tentativi?: number;
  /** Grandezza della coda (di solito quella delle ultime pieghe). */
  coda?: number;
  /** Quanto gira la coda: poco caso, così non torna dentro il disegno. */
  codaGradi?: Num;
  /** Gradi della punta, quando il giunto è a spigolo (la foto: 143). */
  punta?: number;
}

/** La grandezza media delle pieghe: il numero fisso, o la media del grafico. */
const media = (g: Num): number =>
  typeof g === 'number' ? g : g.fisso ?? (g.posizione ? g.posizione.reduce((a, [, v]) => a + v, 0) / g.posizione.length : 1);
/** La distanza tra le linee cresce con la piega: 5 mm a grandezza 1, almeno 3 mm. */
const margineDi = (g: Gioco): number => g.margineMm ?? Math.max(3, Math.round(5 * media(g.grandezza) * 10) / 10);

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
      { id: 'strada', oggetto: g.strada, x: s.x, y: s.y, angolo: g.versoStrada, ritocchi: g.stradaRitocchi },
    ],
    regole: catena('continua', 'ingresso', 'strada', g),
    nonSiToccano: { linee: true, margineMm: margineDi(g), tentativi: g.tentativi ?? 24 },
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
      cosa: g.pieghe ?? PIEGHE_A_CASO,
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
        'passaggi/piega/gradi': g.codaGradi ?? { fisso: 27, caso: 15 },
        'oggetto/specchiato': false,
        'oggetto/grandezza': g.coda ?? media(g.grandezza),
      },
    },
  ];
};

/** Una S sola, larga. */
const ESSE = [1, -1, -1, 1];

export const NASTRI: Libreria = {
  ...NASTRO,

  // --- Le strade (senza inchiostro). Il passo tra le tappe ≈ 20 mm × grandezza delle pieghe.
  // Un arco grande (circa 180 × 75 mm), che gira in senso orario: sale, passa in cima, scende.
  'Strada ad arco': strada('Strada ad arco', 26, -160, undefined, tappe(13, 6, 100, 15)),
  'Strada a chiocciola': strada('Strada a chiocciola', 28, 470, [0.55, 0.65, 0.8, 0.95, 1.1, 1.25, 1.4, 1.55], tappe(21, 3, 88, 15)),
  'Strada ad anello': strada('Strada ad anello', 33, 330, undefined, tappe(20, 4, 100, 12)),
  'Strada dritta': strada('Strada dritta', 18, 18, [1, 0.5, -0.5, -1], tappe(13)),
  'Strada dritta fitta': strada('Strada dritta fitta', 18, 18, [1, 0.5, -0.5, -1], tappe(14)),
  'Strada curva': strada('Strada curva', 15, 60, undefined, tappe(13)),
  // Tappe fitte, poi larghe, poi di nuovo fitte: il passo segue il respiro del nastro.
  'Strada del respiro': strada('Strada del respiro', 22, 20, [1, -1], [
    { etichetta: 'tappa', quante: 3, da: 3, a: 11, irregolarita: 10 },
    { etichetta: 'tappa', quante: 4, da: 26, a: 74, irregolarita: 10 },
    { etichetta: 'tappa', quante: 3, da: 89, a: 100, irregolarita: 10 },
  ]),
  // Una S larga che scende: circa 70 mm da una sponda all'altra.
  'Strada a cascata': strada('Strada a cascata', 24, 300, ESSE, tappe(15, 6, 100, 15)),
  // Va e torna: dritta, una curva a U stretta a metà, e di nuovo dritta all'indietro (circa 25 mm sotto).
  'Strada va e torna': strada('Strada va e torna', 16, -180, [0, 0, 0, 1, 1, 0, 0, 0], tappe(22, 4, 100, 12)),

  // --- 1 · Arco, a 1:1: le pieghe grandi come nel ricalco salgono, passano in cima e
  // scendono lungo un arco largo il doppio delle pieghe: una catena di ovali, come nella foto.
  Arco: nastroSu({
    nome: 'Arco',
    strada: 'Strada ad arco',
    versoStrada: 80,
    volte: 13,
    grandezza: { fisso: 1, caso: 0.1 },
    coda: 1,
    entroMm: 12,
    tentativi: 40,
  }),

  // --- 2 · Chiocciola: la strada del giro 2, un giro e un quarto verso il centro; le pieghe
  // rimpiccioliscono man mano che la strada stringe; le tappe si fermano prima del centro,
  // che resta vuoto. Ogni seme gira la spirale a modo suo.
  Chiocciola: nastroSu({
    nome: 'Chiocciola',
    strada: 'Strada a chiocciola',
    versoStrada: -20,
    stradaRitocchi: { 'passaggi/piega/gradi': { fisso: 470, caso: 50 }, 'oggetto/specchiato': A_CASO },
    grandezzaIngresso: 0.6,
    volte: 21,
    grandezza: { posizione: [[0, 0.45], [1, 0.3]], caso: 0.03 },
    coda: 0.3,
    margineMm: 4.5,
    entroMm: 5,
    tentativi: 40,
  }),

  // --- 3 · Attorno al vuoto: le tappe stanno su un cerchio di circa 57 mm di raggio; l'ingresso
  // arriva da fuori e il nastro gira attorno a un vuoto; la coda gira verso fuori.
  'Attorno al vuoto': nastroSu({
    nome: 'Attorno al vuoto',
    strada: 'Strada ad anello',
    versoStrada: -5,
    stradaRitocchi: { 'passaggi/piega/gradi': { fisso: 330, caso: 25 } },
    grandezzaIngresso: 0.6,
    volte: 20,
    grandezza: { fisso: 0.6, caso: 0.05 },
    codaGradi: { fisso: -40, caso: 10 },
    entroMm: 7,
    tentativi: 32,
  }),

  // --- 4 · Due nastri: due ingressi, due strade parallele a 65 mm, due grandezze (sopra
  // 0,45, sotto 0,6), lunghi uguali. Il secondo tiene la distanza dal primo come da se stesso.
  'Due nastri': {
    tipo: 'oggetto',
    nome: 'Due nastri',
    parti: [
      { id: 'ingresso alto', oggetto: 'Ingresso (ricalco)', angolo: 27.1, ritocchi: { 'oggetto/grandezza': 0.45 } },
      { id: 'strada alta', oggetto: 'Strada dritta fitta', ...fineIngresso(0, 0, 27.1, 0.45), angolo: -4 },
      { id: 'ingresso basso', oggetto: 'Ingresso (ricalco)', y: -65, angolo: 27.1, ritocchi: { 'oggetto/grandezza': 0.6 } },
      { id: 'strada bassa', oggetto: 'Strada dritta', ...fineIngresso(0, -65, 27.1, 0.6), angolo: -4 },
    ],
    regole: [
      ...catena('alto', 'ingresso alto', 'strada alta', { nome: '', strada: '', versoStrada: 0, volte: 14, grandezza: { fisso: 0.45, caso: 0.05 }, entroMm: 7 }),
      ...catena('basso', 'ingresso basso', 'strada bassa', { nome: '', strada: '', versoStrada: 0, volte: 13, grandezza: { fisso: 0.6, caso: 0.05 }, entroMm: 7 }),
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 40 },
  },

  // --- 5 · Respiro: il nastro parte piccolo, si allarga a metà e torna piccolo
  // (grandezza per ordine); le tappe sono fitte dove è piccolo e larghe dove è grande.
  Respiro: nastroSu({
    nome: 'Respiro',
    strada: 'Strada del respiro',
    versoStrada: -6,
    stradaRitocchi: { 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
    grandezzaIngresso: 0.6,
    volte: 10,
    grandezza: { posizione: [[0, 0.5], [0.5, 1.1], [1, 0.5]], caso: 0.04 },
    coda: 0.5,
    margineMm: 5,
    entroMm: 8,
    tentativi: 32,
  }),

  // --- 6 · Cascata: una S larga che scende; il nastro cade a gradini, e una piega su tre
  // finisce a punta e torna indietro, come il triangolo della foto. Ogni seme specchia la S.
  Cascata: nastroSu({
    nome: 'Cascata',
    strada: 'Strada a cascata',
    versoStrada: -95,
    stradaRitocchi: { 'oggetto/specchiato': A_CASO, 'passaggi/piega/gradi': { fisso: 300, caso: 60 } },
    angoloIngresso: -40,
    volte: 15,
    grandezza: { fisso: 0.7, caso: 0.06 },
    spigoli: [2, 1],
    tentativi: 32,
  }),

  // --- 7 · Punte: qui pesano di più i gomiti (le pieghe a U della foto) e tre giunti su
  // quattro sono a spigolo, a 100°: il nastro fa la punta, torna indietro e avanza lo stesso.
  Punte: nastroSu({
    nome: 'Punte',
    strada: 'Strada curva',
    versoStrada: -30,
    stradaRitocchi: { 'passaggi/piega/gradi': { fisso: 60, caso: 40 } },
    volte: 12,
    pieghe: pesate(1, 2),
    grandezza: { fisso: 0.6, caso: 0.06 },
    spigoli: [1, 3],
    punta: 100,
    coda: 0.5,
    tentativi: 32,
  }),

  // --- 8 · Ricamo: una fila di punti di ricamo che va e torna. Ventidue pieghe a 0,3 con
  // 3 mm di distanza: la fila di ritorno corre sotto quella di andata senza toccarla.
  Ricamo: nastroSu({
    nome: 'Ricamo',
    strada: 'Strada va e torna',
    versoStrada: 0,
    grandezzaIngresso: 0.3,
    volte: 22,
    grandezza: { fisso: 0.3, caso: 0.03 },
    coda: 0.25,
    codaGradi: { fisso: 27, caso: 8 },
    margineMm: 3,
    entroMm: 3,
    tentativi: 40,
  }),
};
