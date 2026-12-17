/**
 * Fiori fatti col nastro, e campi di fiori-nastro (composizioni astratte, giro 3).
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
const petalo = (vuote = 0): Scelta<string | null> => ({ caso: [...APERTE, ...(vuote ? ([[null, vuote]] as Array<[null, number]>) : [])] });

// Il verso del giro: metà a sinistra, metà a destra.
const VERSO: Scelta<boolean> = { caso: [[true, 1], [false, 1]] };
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
const DISTANZA = (margine: number, testa = 3, tentativi = 48) => [
  { tipo: 'non-si-toccano', nome: 'pieghe distanti', valori: { etichetta: 'piega', margine, tentativi } },
  { tipo: 'non-si-toccano', nome: 'teste distanti', valori: { etichetta: 'testa', margine: testa, tentativi } },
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
  // Niente puntino: la testa è il nastro stesso che fa 3–5 occhielli di fila, senza staccare la
  // penna. Giro 3: ogni occhiello è una delle 9 pieghe ricalcate di Gio, scelta a caso, che gira
  // 430° ± 60° e, una volta su cinque, dall'altra parte. Così la testa viene ora rosetta, ora
  // spirale, ora corona aperta: non si chiude per forza.
  Collo: lineaPiegata('Collo', 0.8, 0),
  'Testa di nastro': {
    tipo: 'oggetto',
    nome: 'Testa di nastro',
    etichette: ['testa'],
    specchiato: VERSO,
    valori: {
      // Quanto sono grandi gli occhielli: un numero per ogni testa.
      misura: { valore: { fisso: 5, caso: 1 }, a: ['regole/occhielli/cosa/passaggi/allunga/di'] },
    },
    parti: [{ id: 'collo', oggetto: 'Collo' }],
    regole: [
      {
        nome: 'occhielli',
        dove: { parte: 'collo', etichetta: 'fine' },
        cosa: { caso: PIEGHE },
        volte: { fisso: 3, caso: 1.4, intero: true },
        ritocchi: {
          'passaggi/piega/gradi': { fisso: 430, caso: 60 },
          'oggetto/specchiato': { caso: [[false, 4], [true, 1]] },
        },
      },
    ],
  },
  // Ciuffo: un ventaglio di pieghe aperte in cima allo stelo.
  Ciuffo: {
    tipo: 'oggetto',
    nome: 'Ciuffo',
    etichette: ['testa'],
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -75], [1, 75]]), caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: petalo(1),
        come: { stacco: true, distanza: 2 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 0.8 }, 'oggetto/specchiato': VERSO },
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
          'aperture/corona/direzione': { ordine: grafico([[0, -70], [1, 70]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'viticci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: petalo(),
        come: { stacco: true, distanza: 2.4 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.6, caso: 0.5 }, 'oggetto/specchiato': VERSO },
      },
      {
        nome: 'semi',
        dove: { parte: 'viticci', etichetta: 'fine' },
        cosa: { caso: [['Puntolino', 1], [null, 2]] },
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
        ritocchi: { 'passaggi/allunga/di': { fisso: 4.6, caso: 1.2 }, 'passaggi/piega/gradi': { fisso: 0, caso: 50 } },
      },
    ],
    regole: [
      {
        nome: 'piega',
        dove: { parte: 'braccio', etichetta: 'fine' },
        cosa: { caso: [...APERTE.map(([n, p]) => [`${n} · nastro`, p] as [string, number]), [null, 2]] },
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 0.6 }, 'oggetto/specchiato': VERSO },
      },
      {
        nome: 'scoppietto',
        dove: { parte: 'piega', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 4], ['Puntolino', 1]] },
        come: { stacco: true, distanza: 3, rispettoA: 'oggetto', angolo: { fisso: 0, caso: 25 } },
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
          // (giro 3: bracci più lunghi, tutto lo scoppio supera i 120 mm)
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
    passaggi: DISTANZA(3, 4),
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
    aperture: [{ etichetta: 'qui', quante: { fisso: 6, caso: 1.4, intero: true }, irregolarita: 70, direzione: { fisso: 90, caso: 15 } }],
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
          // Altezza a caso (quanti passi di nastro), teste miste e grandi a caso.
          'parte/f/regole/pieghe/volte': { fisso: 2.5, caso: 2, intero: true },
          'parte/f/regole/testa/scelta': { caso: [['Testa di nastro', 3], ['Ciuffo', 2], ['Scoppietto tondo', 2], [null, 1]] },
          'parte/f/regole/testa/cosa/valori/misura': { fisso: 5, caso: 1.8 },
          'oggetto/specchiato': VERSO,
        },
      },
    ],
    passaggi: [
      { tipo: 'non-si-toccano', nome: 'pieghe distanti', valori: { etichetta: 'piega', margine: 3, tentativi: 16 } },
      { tipo: 'non-si-toccano', nome: 'teste distanti', valori: { etichetta: 'testa', margine: 4, tentativi: 16 } },
    ],
  },

  // --- 4 · Ghirlanda --------------------------------------------------------------
  // Il nastro va da sinistra a destra con passi sempre più piccoli; a metà di qualche piega
  // una gemma: da lì, su un gambo che non si vede, un fiore, a turno sopra e sotto il nastro,
  // sfalsato rispetto al tracciato; i fiori sono «teste» e non si toccano tra loro.
  'Fiore sfalsato': {
    tipo: 'oggetto',
    nome: 'Fiore sfalsato',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo nascosto',
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.6, caso: 1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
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
    // Giro 3: «testa», non «piega»: resta vicina al nastro invece di essere spinta via.
    etichette: ['testa'],
    parti: [{ id: 't', oggetto: 'Testa di nastro', ritocchi: { 'valori/misura': { fisso: 4, caso: 0.6 } } }],
    regole: [],
  },
  'Scoppietto tondo': {
    tipo: 'oggetto',
    nome: 'Scoppietto tondo',
    etichette: ['testa'],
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

  // =====================================================================================
  // Giro 4: tre modi nuovi di comporre fiori col nastro.
  // =====================================================================================

  // Raggio: una linea che non lascia segno; porta il nastro lontano dal centro.
  Raggio: { ...lineaPiegata('Raggio', 3, 0), penna: { penna: 'nessuna' } },

  // --- 5 · Terra di nastro ------------------------------------------------------------
  // Un nastro lungo va da sinistra a destra e fa da terra; dalle gemme delle sue pieghe
  // crescono, verso l'alto, fiori fatti di nastro (stelo di 1–2 passi e testa di nastro).
  // Fiori e pieghe non si toccano.
  'Fiore in piedi': {
    tipo: 'oggetto',
    nome: 'Fiore in piedi',
    parti: [
      {
        id: 'f',
        oggetto: 'Nastro che fiorisce',
        angolo: -80,
        ritocchi: {
          'regole/pieghe/volte': 1,
          'regole/pieghe/cosa/regole/piega/cosa/passaggi/allunga/di': { fisso: 2.4, caso: 0.5 },
          // Giro 5: in cima solo pieghe aperte, niente gomitoli.
          'regole/testa/scelta': { caso: [['Testa aperta', 2], ['Ciuffo', 1]] },
        },
      },
    ],
    regole: [],
  },
  // La testa di nastro fatta solo con le pieghe aperte, che girano meno: 2–3 anse di fila.
  'Testa aperta': {
    tipo: 'oggetto',
    nome: 'Testa aperta',
    parti: [
      {
        id: 't',
        oggetto: 'Testa di nastro',
        ritocchi: {
          'regole/occhielli/scelta': { caso: APERTE },
          'regole/occhielli/volte': { fisso: 2.5, caso: 1, intero: true },
          'regole/occhielli/cosa/passaggi/piega/gradi': { fisso: 270, caso: 40 },
          'valori/misura': { fisso: 3.6, caso: 0.8 },
        },
      },
    ],
    regole: [],
  },
  'Terra di nastro': {
    tipo: 'oggetto',
    nome: 'Terra di nastro',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 10, ritocchi: { 'passaggi/allunga/di': 3 } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo con gemma',
        volte: { fisso: 7, caso: 1.4, intero: true },
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 0, forza: 0.8 } }] },
        ritocchi: {
          'regole/piega/cosa/passaggi/allunga/di': { fisso: 4, caso: 1 },
          'parte/tratto/passaggi/allunga/di': { fisso: 2, caso: 0.5 },
        },
      },
      {
        nome: 'fiori',
        dove: { parte: 'pieghe', etichetta: 'gemma' },
        cosa: { caso: [['Fiore in piedi', 2], [null, 3]] },
        // I fiori crescono in su, qualunque sia il verso della piega.
        come: { stacco: true, distanza: 3, rispettoA: 'foglio', angolo: { fisso: 90, caso: 18 } },
      },
    ],
    passaggi: DISTANZA(3, 5, 14),
  },

  // --- 6 · Corona di nastro -----------------------------------------------------------
  // Un fiore enorme: il nastro gira in tondo attorno a un cuore. Ogni passo di nastro parte
  // girato di 36° rispetto al precedente (angolo "a passi", misurato sul fiore), così dieci
  // passi fanno il giro; le pieghe, scelte a caso, rendono il tondo irregolare. Nel mezzo uno
  // scoppietto; sotto, uno stelo di nastro.
  // Giro 5: il nastro non è più una catena con gli spigoli; segue un cerchio che non lascia
  // segno (40 mm di raggio): 9–11 passi di nastro partono lungo il cerchio, ognuno nella
  // direzione del cerchio, così la corona si chiude e le giunture sono anse, non gomiti.
  Cerchio: {
    tipo: 'linea',
    nome: 'Cerchio',
    penna: { penna: 'nessuna' },
    forma: {
      punti: [
        { x: 40.00, y: 0.00 },
        { x: 36.96, y: 15.31 },
        { x: 28.28, y: 28.28 },
        { x: 15.31, y: 36.96 },
        { x: 0.00, y: 40.00 },
        { x: -15.31, y: 36.96 },
        { x: -28.28, y: 28.28 },
        { x: -36.96, y: 15.31 },
        { x: -40.00, y: 0.00 },
        { x: -36.96, y: -15.31 },
        { x: -28.28, y: -28.28 },
        { x: -15.31, y: -36.96 },
        { x: -0.00, y: -40.00 },
        { x: 15.31, y: -36.96 },
        { x: 28.28, y: -28.28 },
        { x: 36.96, y: -15.31 },
        { x: 40.00, y: -0.00 },
      ],
    },
    inizio: false,
    fine: false,
    // Giro 7: in basso (attorno al 75%, dove nasce il gambo) il cerchio resta libero, così i passi
    // di nastro non vanno addosso al gambo.
    aperture: [
      { etichetta: 'giro', quante: { fisso: 12, caso: 1, intero: true }, da: 0, a: 62, irregolarita: 8, direzione: { fisso: 0, caso: 5 } },
      { etichetta: 'giro', quante: { fisso: 3, caso: 0.6, intero: true }, da: 80, a: 96, irregolarita: 8, direzione: { fisso: 0, caso: 5 } },
    ],
  },
  // Giro 7: il gambo è una linea sola, morbida (nessuna giuntura, nessuna piega del nastro):
  // una S lenta che si piega a caso a destra o a sinistra. Gli spigoli restano solo nella corona.
  'Gambo a destra': lineaPiegata('Gambo a destra', 5.5, 34, grafico([[0, 0.2], [0.45, 1], [1, -0.6]])),
  'Gambo a sinistra': lineaPiegata('Gambo a sinistra', 5.5, -34, grafico([[0, 0.2], [0.45, 1], [1, -0.6]])),
  'Corona di nastro': {
    tipo: 'oggetto',
    nome: 'Corona di nastro',
    parti: [
      { id: 'cerchio', oggetto: 'Cerchio' },
      // La forma del cerchio parte dal suo punto a destra: il centro è 40 mm a sinistra.
      { id: 'giu', oggetto: 'Raggio', x: -40, angolo: -90, ritocchi: { 'passaggi/allunga/di': 3.9 } },
      { id: 'cuore', oggetto: 'Puntino', x: -40, ritocchi: { 'aperture/corona/quante': { fisso: 6, caso: 1, intero: true }, 'aperture/corona/direzione': ATTORNO(12) } },
    ],
    regole: [
      {
        nome: 'nastro',
        dove: { parte: 'cerchio', etichetta: 'giro' },
        cosa: 'Passo di nastro',
        ritocchi: {
          // Giro 6: 14–16 passi fitti, solo pieghe aperte, quasi si toccano: la corona si legge.
          'regole/piega/scelta': { caso: APERTE.map(([n, p]) => [`${n} · nastro`, p]) },
          'regole/piega/cosa/passaggi/allunga/di': { fisso: 2.4, caso: 0.4 },
          'parte/tratto/passaggi/allunga/di': { fisso: 0.9, caso: 0.15 },
          'parte/tratto/passaggi/piega/gradi': { fisso: 12, caso: 6 },
          // Le pieghe girano verso l'esterno della corona.
          'oggetto/specchiato': true,
        },
      },
      {
        nome: 'petali del cuore',
        dove: { parte: 'cuore', etichetta: 'corona' },
        cosa: petalo(2),
        come: { stacco: true, distanza: 3.5 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 2, caso: 0.4 }, 'oggetto/specchiato': false },
      },
      {
        nome: 'stelo',
        dove: { parte: 'giu', etichetta: 'fine' },
        cosa: { caso: [['Gambo a destra', 1], ['Gambo a sinistra', 1]] },
        come: { stacco: true, distanza: 3 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 5.5, caso: 0.8 } },
      },
    ],
    // Solo le teste: le pieghe della corona devono stare vicine.
    passaggi: [{ tipo: 'non-si-toccano', nome: 'teste distanti', valori: { etichetta: 'testa', margine: 3, tentativi: 14 } }],
  },

  // --- 7 · Mazzo di nastri ------------------------------------------------------------
  // Da un punto escono a ventaglio 5–7 nastri; ognuno fa 2–4 passi (pieghe a caso, sempre più
  // piccole) e finisce con una testa di nastro, un ciuffo o niente. I nastri non si toccano.
  'Nastro del mazzo': {
    tipo: 'oggetto',
    nome: 'Nastro del mazzo',
    parti: [{ id: 'tratto', oggetto: 'Tratto', ritocchi: { 'passaggi/allunga/di': { fisso: 2.5, caso: 0.8 }, 'passaggi/piega/gradi': { fisso: 0, caso: 20 } } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'tratto', etichetta: 'fine' },
        cosa: 'Passo di nastro',
        volte: { fisso: 2, caso: 1, intero: true },
        // Ogni nastro tiene la sua direzione (quella del ventaglio).
        come: { rispettoA: 'oggetto', angolo: { fisso: 0, caso: 12 } },
        ritocchi: {
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 3.6], [1, 2.2]]), caso: 0.4 },
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
      {
        nome: 'testa',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: { caso: [['Testa aperta', 2], ['Ciuffo', 2], [null, 3]] },
        ritocchi: { 'valori/misura': { fisso: 4.4, caso: 1 } },
      },
    ],
  },
  'Mazzo di nastri': {
    tipo: 'oggetto',
    nome: 'Mazzo di nastri',
    parti: [
      {
        id: 'punto',
        oggetto: 'Puntino',
        angolo: 90,
        ritocchi: {
          'aperture/corona/quante': { fisso: 4.5, caso: 0.6, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -60], [1, 60]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'nastri',
        dove: { parte: 'punto', etichetta: 'corona' },
        cosa: 'Nastro del mazzo',
        come: { stacco: true, distanza: 2 },
      },
    ],
    passaggi: DISTANZA(3, 4, 14),
  },

  // --- 8 · Nastro che sboccia (giro 6) ------------------------------------------------
  // Un nastro solo, una linea sola senza staccare la penna: sale in diagonale facendo 4–6
  // passi di nastro (pieghe di Gio a caso, sempre più piccole, lato a turno), poi nelle
  // ultime pieghe sboccia: 2–4 pieghe aperte di fila che invece si fanno sempre più grandi.
  Sboccio: {
    tipo: 'oggetto',
    nome: 'Sboccio',
    etichette: ['testa'],
    specchiato: VERSO,
    parti: [{ id: 'collo', oggetto: 'Collo' }],
    regole: [
      {
        nome: 'petali',
        dove: { parte: 'collo', etichetta: 'fine' },
        cosa: { caso: APERTE },
        volte: { fisso: 3, caso: 1.2, intero: true },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 2.4], [1, 4]]), caso: 0.3 },
          'passaggi/piega/gradi': { fisso: 250, caso: 30 },
          'oggetto/specchiato': { caso: [[false, 5], [true, 1]] },
        },
      },
    ],
  },
  'Nastro che sboccia': {
    tipo: 'oggetto',
    nome: 'Nastro che sboccia',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 20, ritocchi: { 'passaggi/allunga/di': { fisso: 3, caso: 0.6 } } }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: 'Passo di nastro',
        volte: { fisso: 5, caso: 1.4, intero: true },
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 50, forza: 0.75 } }] },
        ritocchi: {
          'regole/piega/cosa/passaggi/allunga/di': { ordine: grafico([[0, 5], [1, 2.4]]), caso: 0.5 },
          'parte/tratto/passaggi/allunga/di': { ordine: grafico([[0, 2.2], [1, 1.2]]), caso: 0.3 },
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
      {
        nome: 'sboccio',
        dove: { parte: 'pieghe', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Sboccio',
        come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: 70, forza: 0.6 } }] },
      },
    ],
    passaggi: DISTANZA(3, 3, 20),
  },
};
