/**
 * Fiori fatti di nastri (17/12, Gio: "the ribbon one, I really want you to try
 * it out and then compose the flowers themselves").
 *
 * Il pezzo di base è il "Petalo di nastro": il Nastro di nastro.ts a metà
 * grandezza. Una partenza corta, poi qualche piega del nastro (le sue, misurate
 * sulla foto, in ordine a caso) che va verso fuori lungo una strada senza
 * inchiostro. La strada è dritta: messa su un'apertura di un puntino diventa un raggio.
 *
 * Giro 2 (pareri del giudice): pieghe da 1/3 a 1/2 della foto, perché più piccole
 * diventavano nodi e scarabocchi; petali di lunghezza, grandezza e repertorio
 * diversi (tondo, a gomiti, misto), perché tutti uguali facevano un asterisco o un
 * fiocco di neve; più distanza tra i petali (#74). Tolti "Due piani" e "Girasole"
 * (fiocco di neve e corona di raggi troppo botanica). Dalla Corolla, la migliore,
 * due idee nuove: un nastro solo attorno a un vuoto.
 *
 * La regola #74 vale anche tra i petali: ogni fiore ha il suo "non si toccano"
 * sulle linee, così un petalo nuovo prova più volte e resta quello che passa
 * meno vicino ai petali già fatti. Dentro un petalo vale lo stesso, più stretto.
 */

import type { Libreria, Linea, Num, Oggetto, Scelta } from '../../tipi';
import { CORONE } from '../corone';
import { NASTRO } from '../nastro';
import { PEZZI, fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
const pari = (nomi: string[]): { caso: Array<[string, number]> } => ({ caso: nomi.map((n): [string, number] => [n, 1]) });
/** Le nove pieghe del nastro di Gio, misurate sulla foto. */
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
/** Tre repertori: tutte le pieghe, solo gli occhielli (tondi), solo i gomiti (a scatti). */
const MISTE = pari(PIEGHE);
const TONDE = pari(PIEGHE.filter((n) => n.startsWith('Occhiello')));
const A_GOMITI = pari(PIEGHE.filter((n) => n.startsWith('Gomito')));

/** Grandezza delle pieghe in un petalo: metà del nastro della foto. */
const PIEGA_PETALO = 0.5;

/**
 * Il petalo di nastro: partenza, strada dritta (o ad arco), pieghe che vanno di
 * tappa in tappa, a volte una coda. Cambia solo il repertorio delle pieghe.
 */
const petaloDi = (nome: string, pieghe: Scelta<string | null>, strada = 'Raggio di strada'): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [
    { id: 'partenza', oggetto: 'Partenza del petalo', ritocchi: { 'oggetto/specchiato': A_CASO } },
    // La strada parte poco dopo la partenza e va verso fuori.
    { id: 'strada', oggetto: strada, x: 8, y: 0, angolo: 0 },
  ],
  regole: [
    {
      nome: 'pieghe',
      dove: { parte: 'partenza', etichetta: 'fine' },
      arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 5 },
      cosa: pieghe,
      volte: 4,
      // Come nel nastro: quasi sempre liscio, ogni tanto la punta che torna indietro.
      come: { continuita: { caso: [['liscio', 7], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
      ritocchi: { 'oggetto/grandezza': { fisso: PIEGA_PETALO, caso: 0.06 }, 'oggetto/specchiato': A_CASO },
    },
    {
      nome: 'coda',
      dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
      cosa: { caso: [['Coda corta', 3], [null, 1]] },
      ritocchi: { 'passaggi/piega/gradi': { fisso: 0, caso: 120 }, 'oggetto/specchiato': A_CASO },
    },
  ],
  nonSiToccano: { linee: true, margineMm: 2.6, tentativi: 16 },
});

/** Qualunque dei tre petali, a caso. */
const UN_PETALO = { caso: [['Petalo misto', 2], ['Petalo tondo', 1], ['Petalo a gomiti', 1]] } as { caso: Array<[string, number]> };

/** Un nastro che gira su una strada ad anello: ingresso, pieghe di tappa in tappa, coda. */
const giroAttorno = (nome: string, ingresso: string, strada: string, volte: number, grandezza: Num, pieghe: Scelta<string | null> = MISTE) => [
  {
    nome,
    dove: { parte: ingresso, etichetta: 'fine' },
    arrivaA: { parte: strada, etichetta: 'tappa', entroMm: 5 },
    cosa: pieghe,
    volte,
    come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
    ritocchi: { 'oggetto/grandezza': grandezza, 'oggetto/specchiato': A_CASO },
  },
  {
    nome: `${nome} coda`,
    dove: { parte: nome, etichetta: 'fine', quali: 'ultima' },
    cosa: 'Coda corta',
    ritocchi: { 'passaggi/piega/gradi': { fisso: 60, caso: 70 }, 'oggetto/specchiato': A_CASO },
  },
] as Oggetto['regole'];

/**
 * Un nastro che parte dall'inizio stesso della sua strada (niente ingresso, niente
 * gambo) e va di tappa in tappa; in fondo una coda corta. Parte dalla fine di un
 * "Avvio" invisibile lungo un decimo di millimetro: una catena continua sempre
 * sull'apertura con lo stesso nome, quindi deve essere "fine", non "inizio".
 */
const giroSu = (nome: string, avvio: string, strada: string, volte: number, grandezza: Num, pieghe: Scelta<string | null>) =>
  [
    {
      nome,
      dove: { parte: avvio, etichetta: 'fine' },
      arrivaA: { parte: strada, etichetta: 'tappa', entroMm: 4 },
      cosa: pieghe,
      volte,
      come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
      ritocchi: { 'oggetto/grandezza': grandezza, 'oggetto/specchiato': A_CASO },
    },
    {
      nome: `${nome} coda`,
      dove: { parte: nome, etichetta: 'fine', quali: 'ultima' },
      cosa: { caso: [['Coda corta', 2], [null, 1]] },
      ritocchi: { 'passaggi/piega/gradi': { fisso: 60, caso: 70 }, 'oggetto/grandezza': 0.7, 'oggetto/specchiato': A_CASO },
    },
  ] as Oggetto['regole'];

/** Una strada ad arco senza inchiostro. */
const arco = (nome: string, allunga: number, gradi: number, tappe: number, da: number): Linea => ({
  ...lineaPiegata(nome, allunga, gradi),
  penna: 'nessuna',
  inizio: false,
  fine: false,
  aperture: [{ etichetta: 'tappa', quante: tappe, da, a: 100, irregolarita: 20 }],
});

export const ROSE: Libreria = {
  ...CORONE,
  ...NASTRO,

  // --- I pezzi ---------------------------------------------------------------

  // La partenza del petalo: corta, appena piegata, come l'ingresso del nastro.
  'Partenza del petalo': {
    ...lineaPiegata('Partenza del petalo', 0.9, 18, fasce([0.2, 1, 1, 0.4])),
    spessore: [[0, 1.1], [0.3, 1], [1, 1]],
  },
  // Strada dritta, senza inchiostro: le tappe sono i punti verso cui va ogni piega.
  'Raggio di strada': {
    ...lineaPiegata('Raggio di strada', 3, 0),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 22, a: 100, irregolarita: 30 }],
  },
  // Strada ad arco: la stessa, ma gira un po'. Serve alla girandola.
  'Arco di strada': {
    ...lineaPiegata('Arco di strada', 3, 70, fasce([0.4, 0.8, 1, 1.2])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 22, a: 100, irregolarita: 30 }],
  },
  // Strada ad anello: un cerchio quasi chiuso (300°), raggio ≈ 26 mm. Il nastro ci gira
  // sopra; lo spicchio che manca lascia posto all'ingresso e alla coda.
  'Anello di strada': {
    ...lineaPiegata('Anello di strada', 13.6, 300),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 10, da: 6, a: 100, irregolarita: 25 }],
  },
  // Code del petalo: un ricciolo che si chiude oppure un colpo dritto.
  'Coda corta': lineaPiegata('Coda corta', 1.2, 60, fasce([0.2, 0.5, 1, 1.6])),

  // Strada ad anello aperto: due terzi di cerchio (240°), raggio ≈ 30 mm. Il vuoto resta in mezzo e da una parte.
  'Anello aperto di strada': {
    ...lineaPiegata('Anello aperto di strada', 12.6, 240),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 8, da: 8, a: 100, irregolarita: 25 }],
  },
  // Strada ad anello largo (raggio ≈ 34 mm) e piccolo (≈ 13 mm), per i due giri:
  // tra i due resta una fascia vuota di una ventina di millimetri.
  'Anello largo di strada': {
    ...lineaPiegata('Anello largo di strada', 17.8, 300),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 12, da: 6, a: 100, irregolarita: 25 }],
  },
  'Anello piccolo di strada': {
    ...lineaPiegata('Anello piccolo di strada', 6.8, 300),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 15, a: 100, irregolarita: 15 }],
  },

  // --- I petali di nastro: lo stesso petalo con tre repertori di pieghe.
  'Petalo misto': petaloDi('Petalo misto', MISTE),
  'Petalo tondo': petaloDi('Petalo tondo', TONDE),
  'Petalo a gomiti': petaloDi('Petalo a gomiti', A_GOMITI),

  // --- 1 · Rosa di nastri: un puntino, uno spazio vuoto, cinque petali tutti diversi:
  // lunghezza ±40%, grandezza ±25%, repertorio a caso. Tra i petali almeno 3,5 mm.
  'Rosa di nastri': {
    tipo: 'oggetto',
    nome: 'Rosa di nastri',
    parti: [
      {
        id: 'centro',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 5,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 14 },
        },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: UN_PETALO,
        come: { stacco: true, distanza: { fisso: 5, caso: 1.5 } },
        ritocchi: {
          'oggetto/grandezza': { fisso: 1, caso: 0.25 },
          'parte/strada/passaggi/allunga/di': { fisso: 3.4, caso: 1.36 },
          'parte/strada/aperture/tappa/quante': { fisso: 3.5, caso: 1.4, intero: true },
          'regole/pieghe/volte': 4,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 14 },
  },

  // --- 2 · Stella di nastri: petali lunghi e corti a turno, con le partenze lunghe e
  // dritte che lasciano aria attorno al centro.
  'Stella di nastri': {
    tipo: 'oggetto',
    nome: 'Stella di nastri',
    parti: [
      {
        id: 'centro',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 5.5, caso: 1, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: UN_PETALO,
        come: { stacco: true, distanza: { fisso: 4, caso: 1 } },
        ritocchi: {
          // Lunghezza della strada e numero di pieghe vanno insieme: lunghi, corti, medi.
          'parte/strada/passaggi/allunga/di': { turno: [6, 1.8, 4, 1.4, 5, 2.4], caso: 0.4 },
          'parte/strada/aperture/tappa/quante': { turno: [5, 1, 3, 1, 4, 2] },
          'regole/pieghe/volte': { turno: [5, 1, 3, 1, 4, 2] },
          'regole/pieghe/cosa/oggetto/grandezza': { fisso: 0.44, caso: 0.06 },
          // La partenza lunga e dritta: il pieno e il vuoto.
          'parte/partenza/passaggi/allunga/di': { fisso: 1.6, caso: 0.6 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 14 },
  },

  // --- 3 · Corolla: un nastro solo che gira attorno a un vuoto e quasi si chiude. Niente
  // puntino: il centro è il vuoto stesso.
  Corolla: {
    tipo: 'oggetto',
    nome: 'Corolla',
    parti: [
      // Entra da fuori, in tangente all'anello.
      { id: 'ingresso', oggetto: 'Partenza del petalo', x: -14, y: -30, angolo: 8, ritocchi: { 'passaggi/allunga/di': 1.4 } },
      { id: 'strada', oggetto: 'Anello di strada', x: 0, y: -26, angolo: 0 },
    ],
    regole: giroAttorno('giro', 'ingresso', 'strada', 10, { fisso: 0.44, caso: 0.07 }),
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 18 },
  },

  // --- 4 · Anello aperto: la corolla con un terzo di cerchio vuoto. Le pieghe crescono
  // lungo il giro: piccole all'inizio, larghe alla fine, e il nastro esce largo.
  'Anello aperto': {
    tipo: 'oggetto',
    nome: 'Anello aperto',
    parti: [
      { id: 'ingresso', oggetto: 'Partenza del petalo', x: -12, y: -33, angolo: 5, ritocchi: { 'passaggi/allunga/di': 1.2 } },
      { id: 'strada', oggetto: 'Anello aperto di strada', x: 0, y: -30, angolo: 0 },
    ],
    // Giro 3: le pieghe cambiano grandezza ±40% una dall'altra, così gli occhielli non sono tutti uguali.
    regole: giroAttorno('giro', 'ingresso', 'strada', 8, { posizione: [[0, 0.34], [1, 0.58]], caso: 0.18 }),
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 18 },
  },

  // --- 5 · Due giri: un nastro grande fuori e uno piccolo dentro, con le aperture
  // dell'anello da due parti diverse; il vuoto tra i due giri è il disegno.
  'Due giri': {
    tipo: 'oggetto',
    nome: 'Due giri',
    parti: [
      { id: 'ingresso', oggetto: 'Partenza del petalo', x: -16, y: -38, angolo: 8, ritocchi: { 'passaggi/allunga/di': 1.4 } },
      { id: 'strada', oggetto: 'Anello largo di strada', x: 0, y: -34, angolo: 0 },
      // Il giro di dentro parte in alto e va dall'altra parte (specchiato): apertura in alto a destra.
      {
        id: 'ingresso piccolo',
        oggetto: 'Partenza del petalo',
        x: 9,
        y: 15,
        angolo: 180,
        ritocchi: { 'passaggi/allunga/di': 0.8 },
      },
      { id: 'strada piccola', oggetto: 'Anello piccolo di strada', x: 0, y: 13, angolo: 180 },
    ],
    regole: [
      ...giroAttorno('giro', 'ingresso', 'strada', 12, { fisso: 0.42, caso: 0.06 }),
      // Dentro poche pieghe tonde, più piccole: un ricciolo che gira, non un nodo.
      ...giroAttorno('giro piccolo', 'ingresso piccolo', 'strada piccola', 4, { fisso: 0.3, caso: 0.03 }, TONDE),
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 18 },
  },

  // --- 6 · Girandola: tre o quattro bracci di nastro su strade ad arco, tutti girati
  // dallo stesso verso. Le pieghe sono schiacciate a metà (giri meno tondi) e tengono 4,5 mm.
  'Petalo ad arco': petaloDi('Petalo ad arco', MISTE, 'Arco di strada'),
  'Girandola di nastri': {
    tipo: 'oggetto',
    nome: 'Girandola di nastri',
    parti: [
      {
        id: 'centro',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 3.5, caso: 1, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'bracci',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: 'Petalo ad arco',
        come: { stacco: true, distanza: { fisso: 4, caso: 1 } },
        ritocchi: {
          'parte/partenza/oggetto/specchiato': false,
          'parte/strada/passaggi/allunga/di': { fisso: 5, caso: 0.6 },
          'parte/strada/passaggi/piega/gradi': { fisso: 120, caso: 20 },
          'parte/strada/aperture/tappa/quante': 5,
          'regole/pieghe/volte': 5,
          'regole/pieghe/cosa/oggetto/grandezza': { posizione: [[0, 0.34], [1, 0.52]], caso: 0.04 },
          // Pieghe schiacciate: metà curvatura di traverso, giri meno tondi.
          'regole/pieghe/cosa/passaggi/di-lato/di': { fisso: 0.55, caso: 0.1 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4.5, tentativi: 14 },
  },

  // --- Giro 3 ----------------------------------------------------------------------

  // Il centro senza inchiostro: la corona del puntino dà solo le direzioni, il puntino non si vede.
  'Centro vuoto': { ...(PEZZI.Puntino as Linea), nome: 'Centro vuoto', penna: 'nessuna' },
  // L'avvio: un decimo di millimetro senza inchiostro, da cui parte il nastro.
  Avvio: { ...lineaPiegata('Avvio', 0.01, 0), penna: 'nessuna' },

  // Strada dell'anellino: raggio ≈ 13 mm, arco di 230° (ritoccabile). Parte a 65° dal
  // lato che guarda fuori e gira passando dalla parte del centro: l'apertura resta verso fuori.
  'Arco di anellino': arco('Arco di anellino', 5.2, 230, 6, 18),
  'Anellino di nastro': {
    tipo: 'oggetto',
    nome: 'Anellino di nastro',
    // Il centro dell'anellino è a 36 mm dal centro del fiore: il vuoto in mezzo resta di 18 mm e più.
    parti: [
      { id: 'avvio', oggetto: 'Avvio', x: 36 + 13 * Math.cos((65 * Math.PI) / 180), y: 13 * Math.sin((65 * Math.PI) / 180), angolo: 155 },
      { id: 'strada', oggetto: 'Arco di anellino', x: 36 + 13 * Math.cos((65 * Math.PI) / 180), y: 13 * Math.sin((65 * Math.PI) / 180), angolo: 155 },
    ],
    // Sei pieghe piccole e diverse (±40%): il nastro disegna l'anello invece di annodarsi.
    regole: giroSu('giro', 'avvio', 'strada', 6, { fisso: 0.25, caso: 0.1 }, MISTE),
    nonSiToccano: { linee: true, margineMm: 2.5, tentativi: 16 },
  },

  // --- 7 · Petali-anello (idea del giudice): cinque anellini aperti di nastro attorno a un
  // vuoto, ognuno con l'apertura verso fuori. Niente gambi, niente puntino. 5 mm tra gli anelli.
  'Petali-anello': {
    tipo: 'oggetto',
    nome: 'Petali-anello',
    parti: [
      {
        id: 'centro',
        oggetto: 'Centro vuoto',
        ritocchi: {
          'aperture/corona/quante': 5,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'anelli',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: 'Anellino di nastro',
        come: { stacco: true, distanza: 0 },
        ritocchi: {
          // Raggio da 10 a 16 mm, arco da 200° a 260°.
          'oggetto/grandezza': { fisso: 1, caso: 0.2 },
          'parte/strada/passaggi/piega/gradi': { fisso: 230, caso: 30 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 14 },
  },

  // --- 8 · Trifoglio aperto (mia): tre anellini soli, grandi, medi e piccoli, attorno allo
  // stesso vuoto. Poche cose, tanta aria.
  'Trifoglio aperto': {
    tipo: 'oggetto',
    nome: 'Trifoglio aperto',
    parti: [
      {
        id: 'centro',
        oggetto: 'Centro vuoto',
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 18 },
        },
      },
    ],
    regole: [
      {
        nome: 'anelli',
        dove: { parte: 'centro', etichetta: 'corona' },
        cosa: 'Anellino di nastro',
        come: { stacco: true, distanza: 0 },
        ritocchi: {
          'oggetto/grandezza': { turno: [1.35, 0.75, 1.05], caso: 0.08 },
          'parte/strada/passaggi/piega/gradi': { fisso: 235, caso: 25 },
          'regole/giro/volte': { turno: [7, 4, 6] },
          'parte/strada/aperture/tappa/quante': { turno: [7, 4, 6] },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 14 },
  },

  // --- 9 · Spirale aperta a due mani (idea del giudice): due anelli aperti, uno largo
  // (raggio 33 mm, solo gomiti) e uno stretto dentro (16 mm, solo occhielli), con le
  // aperture girate di 150° una dall'altra. Tra i due giri una fascia vuota.
  'Arco largo': arco('Arco largo', 13.8, 240, 10, 8),
  'Arco stretto': arco('Arco stretto', 6.4, 230, 6, 14),
  'Spirale a due mani': {
    tipo: 'oggetto',
    nome: 'Spirale a due mani',
    parti: [
      // Fuori: parte a 60° e gira in senso antiorario per 240°.
      { id: 'avvio fuori', oggetto: 'Avvio', x: 33 * Math.cos(Math.PI / 3), y: 33 * Math.sin(Math.PI / 3), angolo: 150 },
      { id: 'avvio dentro', oggetto: 'Avvio', x: 16 * Math.cos((210 * Math.PI) / 180), y: 16 * Math.sin((210 * Math.PI) / 180), angolo: 300 },
      { id: 'fuori', oggetto: 'Arco largo', x: 33 * Math.cos(Math.PI / 3), y: 33 * Math.sin(Math.PI / 3), angolo: 150 },
      // Dentro: parte 150° più in là (a 210°).
      { id: 'dentro', oggetto: 'Arco stretto', x: 16 * Math.cos((210 * Math.PI) / 180), y: 16 * Math.sin((210 * Math.PI) / 180), angolo: 300 },
    ],
    regole: [
      ...giroSu('giro fuori', 'avvio fuori', 'fuori', 10, { fisso: 0.36, caso: 0.07 }, A_GOMITI),
      ...giroSu('giro dentro', 'avvio dentro', 'dentro', 6, { fisso: 0.2, caso: 0.06 }, TONDE),
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 20 },
  },
};
