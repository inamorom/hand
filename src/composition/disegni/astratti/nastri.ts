/**
 * Fiori fatti col nastro, e campi di fiori-nastro (composizioni astratte, giro 2).
 *
 * Il materiale è il nastro di Gio (foto 23.14_#2): le pieghe ricalcate pezzo per
 * pezzo in `nastro.ts` (occhielli e gomiti, coi loro grafici "dove gira"),
 * importate e mai cambiate. Qui le pieghe si scelgono a caso (la regola di Gio:
 * "l'ordine delle piegature in realtà è randomico") e si accorciano con
 * "allunga": il gesto resta quello di Gio, solo più piccolo o più grande. Nessuna
 * "grandezza" è scritta: tutto è 1:1, le misure cambiano solo con "allunga" e
 * "distanza".
 *
 * La regola di Gio sul nastro (#74): "non si intersecano le linee molto. C'è una
 * spazialità, una sorta di offset tra le linee ben ragionato". Giro 2, dopo i
 * giudici: ogni piega del nastro porta l'etichetta «piega» e gli oggetti che fanno
 * nastri hanno "non si toccano" sulle pieghe (ogni piega nuova è provata più
 * volte e resta a qualche mm da quelle già fatte), non solo sulle teste.
 */

import { grafico, type Libreria, type Linea, type Scelta } from '../../../core/grammatica';
import { NASTRO } from '../nastro';
import { PEZZI, lineaPiegata } from '../pezzi';

// Le pieghe ricalcate sulla foto, con un peso: gli occhielli tondi un po' più spesso.
const PIEGHE: Array<[string, number]> = [
  ['Occhiello 1 (ricalco)', 3],
  ['Occhiello 2 (ricalco)', 3],
  ['Occhiello 3 (ricalco)', 2],
  ['Occhiello 4 (ricalco)', 2],
  ['Gomito 5 (ricalco)', 2],
  ['Gomito 6 (ricalco)', 1],
  ['Gomito 7 (ricalco)', 2],
  ['Gomito 8 (ricalco)', 2],
  ['Occhiello 9 (ricalco)', 2],
];
// Per i petali le pieghe che girano meno di un giro e mezzo: restano aperte, non fanno groviglio.
const APERTE: Array<[string, number]> = [
  ['Occhiello 1 (ricalco)', 3],
  ['Gomito 5 (ricalco)', 2],
  ['Gomito 7 (ricalco)', 2],
  ['Gomito 8 (ricalco)', 2],
];
// Per la testa di nastro: gli occhielli che girano di più, quelli che fanno il tondo.
// (L'occhiello tondo della regola del nastro: entra ed esce dritto, e così gli occhielli
// di fila si mettono in tondo; l'occhiello lungo e quelli ricalcati facevano un nodo.)
const OCCHIELLI_TONDI: Array<[string, number]> = [['Occhiello tondo', 1]];
const petalo = (vuote = 0): Scelta<string | null> => ({ caso: [...APERTE, ...(vuote ? ([[null, vuote]] as Array<[null, number]>) : [])] });

// Il verso del giro: metà a sinistra, metà a destra.
const VERSO = { caso: [[true, 1], [false, 1]] };
// Un giro tutto intorno, come la corona del puntino.
const ATTORNO = (caso: number) => ({ ordine: grafico([[0, 0], [1, 360]]), anello: true, caso });

// Una piega del nastro con l'etichetta «piega»: così "non si toccano" la vede.
const etichettata = (nome: string): Linea => ({ ...(NASTRO[nome] as Linea), nome: `${nome} · nastro`, etichette: ['piega'] });
const NASTRATE: Array<[string, number]> = PIEGHE.map(([n, peso]) => [`${n} · nastro`, peso]);
// La stessa piega con una gemma a metà: un'apertura in più da cui può nascere un fiore.
const conGemma = (nome: string): Linea => ({
  ...etichettata(nome),
  nome: `${nome} con gemma`,
  aperture: [{ etichetta: 'gemma', quante: 1, da: 45, a: 45, direzione: 90 }],
});
const GEMMATE: Array<[string, number]> = PIEGHE.map(([n, peso]) => [`${n} con gemma`, peso]);
// "Non si toccano" sulle pieghe e sulle teste.
const DISTANZA = (margine: number, testa = 3) => [
  { tipo: 'non-si-toccano', nome: 'pieghe distanti', valori: { etichetta: 'piega', margine, tentativi: 48 } },
  { tipo: 'non-si-toccano', nome: 'teste distanti', valori: { etichetta: 'testa', margine: testa, tentativi: 48 } },
];

export const NASTRI: Libreria = {
  ...PEZZI,
  ...NASTRO,
  ...Object.fromEntries(PIEGHE.map(([n]) => [`${n} · nastro`, etichettata(n)])),
  ...Object.fromEntries(PIEGHE.map(([n]) => [`${n} con gemma`, conGemma(n)])),

  // --- Pezzi nuovi ----------------------------------------------------------------
  // Gambo nascosto: porta un fiore lontano senza lasciare segno.
  'Gambo nascosto': { ...lineaPiegata('Gambo nascosto', 3, 0), penna: { penna: 'nessuna' } },
  // Braccio: un tratto che esce quasi dritto e piega appena in punta.
  Braccio: lineaPiegata('Braccio', 1, 30, grafico([[0, 0.2], [0.5, 1], [1, 1.6]])),
  // Tratto: il pezzo quasi dritto tra due pieghe. È lui che fa avanzare il nastro e tiene
  // le pieghe a distanza l'una dall'altra.
  Tratto: lineaPiegata('Tratto', 1.8, 0, grafico([[0, 1], [0.5, -0.4], [1, 1]])),
  // Passo di nastro: un tratto e, in fondo, una piega del nastro scelta a caso.
  'Passo di nastro': {
    tipo: 'oggetto',
    nome: 'Passo di nastro',
    parti: [{ id: 'tratto', oggetto: 'Tratto', ritocchi: { 'passaggi/allunga/di': { fisso: 1.8, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'tratto', etichetta: 'fine' },
        cosa: { caso: NASTRATE },
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 0.8 } },
      },
    ],
  },
  // Lo stesso passo, con la piega che porta una gemma.
  'Passo con gemma': {
    tipo: 'oggetto',
    nome: 'Passo con gemma',
    parti: [{ id: 'tratto', oggetto: 'Tratto', ritocchi: { 'passaggi/allunga/di': { fisso: 1.5, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } } }],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'tratto', etichetta: 'fine' },
        cosa: { caso: GEMMATE },
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.6, caso: 1 } },
      },
    ],
  },
  Puntolino: {
    tipo: 'oggetto',
    nome: 'Puntolino',
    parti: [{ id: 'p', oggetto: 'Puntino', ritocchi: { 'aperture/corona/quante': 0 } }],
    regole: [],
  },

  // --- La testa di nastro -------------------------------------------------------------
  // Niente puntino: la testa è il nastro stesso che fa 4–6 occhielli di fila, senza staccare
  // la penna. Ogni occhiello gira un giro e un quinto circa, così il successivo parte girato
  // e gli occhielli si dispongono in tondo: una corona fatta da una linea sola.
  'Testa di nastro': {
    tipo: 'oggetto',
    nome: 'Testa di nastro',
    etichette: ['testa'],
    valori: {
      // Quanto gira ogni occhiello: un numero per ogni testa, uguale per tutti i suoi occhielli.
      giro: { valore: { fisso: 432, caso: 8 }, a: ['parte/primo/passaggi/piega/gradi', 'regole/occhielli/cosa/passaggi/piega/gradi'] },
      misura: { valore: { fisso: 6, caso: 0.8 }, a: ['parte/primo/passaggi/allunga/di', 'regole/occhielli/cosa/passaggi/allunga/di'] },
    },
    parti: [{ id: 'primo', oggetto: 'Occhiello tondo' }],
    regole: [
      {
        nome: 'occhielli',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: { caso: OCCHIELLI_TONDI },
        volte: { fisso: 3.5, caso: 1.4, intero: true },
      },
    ],
  },

  // --- 1 · Nastro che fiorisce ------------------------------------------------
  // Lo stelo sale facendo 2–4 passi di nastro, con la piega una volta a sinistra e una a
  // destra; le pieghe si fanno più piccole salendo e restano lontane tra loro. In cima la testa
  // fatta di nastro, più grande delle pieghe dello stelo.
  'Nastro che fiorisce': {
    tipo: 'oggetto',
    nome: 'Nastro che fiorisce',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 80, ritocchi: { 'passaggi/allunga/di': { fisso: 2.4, caso: 0.8 } } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo di nastro',
        volte: { fisso: 3, caso: 1.4, intero: true },
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0.85 } }] },
        ritocchi: {
          'oggetto/specchiato': { turno: [false, true] },
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 3.2], [1, 2]]), caso: 0.4 },
        },
      },
      {
        nome: 'testa',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Testa di nastro',
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 0.9 } }] },
      },
    ],
    passaggi: DISTANZA(3.5),
  },

  // --- 2 · Scoppio annidato ---------------------------------------------------
  // Puntino → bracci che escono dritti e finiscono con una piega aperta → in fondo a ognuno un
  // ventaglio di pieghe aperte e corte, con sempre meno petali girando attorno (4 → 2) →
  // a volte un puntino solo. I ventagli e le pieghe dei bracci non si toccano.
  Scoppietto: {
    tipo: 'oggetto',
    nome: 'Scoppietto',
    etichette: ['testa'],
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 3, caso: 1.4, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -55], [1, 55]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'viticci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: petalo(),
        come: { stacco: true, distanza: 1.8 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.5, caso: 0.3 }, 'oggetto/specchiato': VERSO },
      },
      {
        nome: 'semi',
        dove: { parte: 'viticci', etichetta: 'fine' },
        cosa: { caso: [['Puntolino', 1], [null, 1]] },
        come: { stacco: true, distanza: 1.4 },
      },
    ],
  },
  'Braccio con scoppietto': {
    tipo: 'oggetto',
    nome: 'Braccio con scoppietto',
    parti: [
      {
        id: 'braccio',
        oggetto: 'Braccio',
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.9, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 40 } },
      },
    ],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'braccio', etichetta: 'fine' },
        cosa: { caso: [...APERTE.map(([n, p]) => [`${n} · nastro`, p] as [string, number]), [null, 2]] },
        ritocchi: { 'passaggi/allunga/di': { fisso: 2, caso: 0.4 }, 'oggetto/specchiato': VERSO },
      },
      {
        nome: 'scoppietto',
        dove: { parte: 'piega', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 4], ['Puntolino', 1]] },
        come: { stacco: true, distanza: 2.2, rispettoA: 'oggetto', angolo: { fisso: 0, caso: 25 } },
      },
      {
        nome: 'scoppietto senza piega',
        dove: { parte: 'braccio', etichetta: 'fine' },
        cosa: 'Scoppietto',
        come: { stacco: true, distanza: 2.2 },
      },
    ],
  },
  'Scoppio annidato': {
    tipo: 'oggetto',
    nome: 'Scoppio annidato',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 7, caso: 1.5, intero: true },
          'aperture/corona/direzione': ATTORNO(14),
        },
      },
    ],
    regole: [
      {
        nome: 'bracci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Braccio con scoppietto',
        come: { stacco: true, distanza: { fisso: 3.4, caso: 0.8 } },
        ritocchi: {
          // Girando attorno, i ventagli hanno sempre meno petali.
          'regole/scoppietto/cosa/parte/puntino/aperture/corona/quante': { ordine: grafico([[0, 4], [1, 2]]), intero: true },
        },
      },
    ],
    passaggi: DISTANZA(2, 2),
  },

  // --- 3 · Campo di nastri --------------------------------------------------------------
  // Rifatto: 4–6 fiori soltanto, ognuno con lo stelo fatto di nastro visibile e la testa di
  // nastro. Lungo il campo, da sinistra a destra, la testa cambia: da pochi occhielli larghi
  // a molti occhielli stretti, e lo stelo si accorcia. Pieghe e teste non si toccano.
  Campo: {
    tipo: 'linea',
    nome: 'Campo',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 210, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'qui', quante: { fisso: 5, caso: 1.4, intero: true }, irregolarita: 30, direzione: { fisso: 90, caso: 12 } }],
  },
  'Fiore del campo': {
    tipo: 'oggetto',
    nome: 'Fiore del campo',
    parti: [
      {
        id: 'f',
        oggetto: 'Nastro che fiorisce',
        // L'ingresso del fiore è girato di 80°: qui lo raddrizzo, il fiore sale dal campo.
        angolo: -80,
      },
    ],
    regole: [],
  },
  'Campo di nastri': {
    tipo: 'oggetto',
    nome: 'Campo di nastri',
    parti: [{ id: 'campo', oggetto: 'Campo' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'campo', etichetta: 'qui' },
        cosa: 'Fiore del campo',
        ritocchi: {
          'parte/f/regole/pieghe/volte': { ordine: grafico([[0, 4], [1, 1]]), caso: 0.6, intero: true },
          'parte/f/regole/testa/cosa/regole/occhielli/volte': { ordine: grafico([[0, 2], [1, 6]]), intero: true },
          'parte/f/regole/testa/cosa/valori/giro': { ordine: grafico([[0, 470], [1, 420]]), caso: 5 },
          'parte/f/regole/testa/cosa/valori/misura': { ordine: grafico([[0, 7], [1, 4.5]]), caso: 0.4 },
          'oggetto/specchiato': VERSO,
        },
      },
    ],
    passaggi: DISTANZA(4, 5),
  },

  // --- 4 · Ghirlanda --------------------------------------------------------------
  // Il nastro va da sinistra a destra con passi sempre più piccoli; a metà di qualche piega
  // una gemma: da lì, su un gambo che non si vede, un fiore, a turno sopra e sotto il nastro,
  // tenuto fuori dal tracciato (i fiori contano come pieghe per "non si toccano").
  'Fiore sfalsato': {
    tipo: 'oggetto',
    nome: 'Fiore sfalsato',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo nascosto',
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 1.2 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
      },
    ],
    regole: [
      {
        nome: 'fiore',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: [['Testa sfalsata', 3], ['Scoppietto tondo', 2]] },
      },
    ],
  },
  'Testa sfalsata': {
    tipo: 'oggetto',
    nome: 'Testa sfalsata',
    etichette: ['piega'],
    parti: [{ id: 't', oggetto: 'Testa di nastro', ritocchi: { 'valori/misura': { fisso: 4, caso: 0.6 } } }],
    regole: [],
  },
  'Scoppietto tondo': {
    tipo: 'oggetto',
    nome: 'Scoppietto tondo',
    etichette: ['piega'],
    parti: [
      {
        id: 's',
        oggetto: 'Scoppietto',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 6, caso: 1.5, intero: true },
          'parte/puntino/aperture/corona/direzione': ATTORNO(15),
        },
      },
    ],
    regole: [],
  },
  Ghirlanda: {
    tipo: 'oggetto',
    nome: 'Ghirlanda',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 20, ritocchi: { 'passaggi/allunga/di': 3 } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo con gemma',
        volte: { fisso: 6, caso: 1.4, intero: true },
        // Ogni giuntura tira verso destra (più del giro 1): il nastro avanza.
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 0, forza: 0.75 } }] },
        ritocchi: {
          // Pieghe sempre più piccole verso destra, come nel nastro di Gio.
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 6], [1, 2.4]]), caso: 0.4 },
          'parte/tratto/passaggi/allunga/di': { ordine: grafico([[0, 2], [1, 1.2]]), caso: 0.3 },
        },
      },
      {
        nome: 'coda',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 1 } },
      },
      {
        nome: 'fiori',
        dove: { parte: 'pieghe', etichetta: 'gemma' },
        cosa: { caso: [['Fiore sfalsato', 1], [null, 1]] },
        // A turno sopra e sotto il nastro.
        come: { rispettoA: 'foglio', angolo: { turno: [90, -90], caso: 30 } },
      },
    ],
    passaggi: DISTANZA(3.5),
  },
};
