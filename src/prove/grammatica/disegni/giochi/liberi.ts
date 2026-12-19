/**
 * Composizioni libere, giro 1 (17/12, artista libero nel ciclo artista ↔ giudice).
 *
 * Gio: "less interested in flowers and more flower similar compositions ...
 * have fun". Qui niente fiori veri: tante cose insieme, sempre con i pezzi
 * della grammatica (linea con tre valori, puntino con la corona, aperture,
 * giunto, catena, stacco, un oggetto dentro l'altro, linee che tengono le
 * distanze). Ogni seme cambia quante teste, quale gesto, lunghezze,
 * direzioni e verso.
 *
 * Scala 1:1: le teste sono piccole perché sono scritte piccole, non perché
 * si rimpiccioliscono. Unica eccezione motivata: la "Testa nodo" usa le pieghe
 * del nastro di Gio, che nella foto fanno un disegno grande, ridotte a un
 * terzo per stare in cima a uno stelo.
 */

import type { Libreria, Linea, Oggetto } from '../../tipi';
import { INVENTATI } from '../inventati';
import { fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };

// Il nastro di Gio con le distanze più larghe e più tentativi; lo specchio diventa raro,
// perché "specchiato a caso" non è nelle sue parole (#74): sono le sue pieghe, girate come le ha girate lui.
const NASTRO_DI_GIO = INVENTATI.Nastro as Oggetto;
// Meno pieghe (6 invece di 9) e una strada che a ogni seme si incurva in un altro modo (sale, scende, torna).
const nastroPulito = (nome: string, pieghe: number, tentativi = 60): Oggetto => ({
  ...NASTRO_DI_GIO,
  nome,
  parti: NASTRO_DI_GIO.parti.map((p) =>
    p.id === 'strada'
      ? {
          ...p,
          ritocchi: {
            'aperture/tappa/quante': pieghe,
            'passaggi/allunga/di': { fisso: 11, caso: 2 },
            'passaggi/piega/gradi': { fisso: 0, caso: 70 },
          },
        }
      : p,
  ),
  regole: NASTRO_DI_GIO.regole.map((r) =>
    r.nome === 'continua'
      ? { ...r, volte: pieghe, ritocchi: { ...r.ritocchi, 'oggetto/specchiato': { caso: [[true, 1], [false, 6]] } } }
      : r,
  ),
  nonSiToccano: { linee: true, margineMm: 5, tentativi },
});
const NASTRO_PULITO = nastroPulito('Nastro pulito', 6);
const PIEGHE = Object.keys(INVENTATI).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));

/** Le teste: i gesti degli inventati senza il loro stelo, da mettere in cima a qualunque linea. */
const TESTE: Array<[string, number]> = [
  ['Testa scintilla', 1],
  ['Testa ventaglio', 1],
  ['Testa ricci', 1],
  // Il nodo pesa più degli altri gesti: esce di rado (giudici, giro 1).
  ['Testa nodo', 0.3],
  ['Testa morse', 1],
  ['Testa scatto', 1],
];

/** Un capo invisibile e cortissimo che regge due attacchi: da qui partono le teste fatte di linee. */
const PERNO: Linea = {
  tipo: 'linea',
  nome: 'Perno',
  penna: 'nessuna',
  punti: [
    { x: 0, y: 0 },
    { x: 0.1, y: 0 },
  ],
  inizio: false,
  fine: { attacchi: 2 },
};

/** Una terra senza inchiostro: le sue aperture sono i posti dove nasce qualcosa. */
const terra = (nome: string, allunga: number, etichetta: string, quante: { fisso: number; caso: number }, da = 0, a = 100, irregolarita = 55): Linea => ({
  ...lineaPiegata(nome, allunga, 0),
  penna: 'nessuna',
  inizio: false,
  fine: false,
  aperture: [{ etichetta, quante: { ...quante, intero: true }, da, a, irregolarita }],
});

export const LIBERI: Libreria = {
  ...INVENTATI,

  // --- Pezzi piccoli ------------------------------------------------------------------
  Perno: PERNO,
  Ricciolo: lineaPiegata('Ricciolo', 2.4, 600, fasce([0.1, 0.25, 0.45, 0.7, 1, 1.4, 2, 2.8, 3.8])),
  Scatto: lineaPiegata('Scatto', 0.45, 0),
  // Il filo della costellazione: una S lunga; al posto della fine ha un "nodo" da cui riparte la catena.
  Filo: {
    ...lineaPiegata('Filo', 1.6, 30, fasce([1, 0.5, -0.5, -1])),
    fine: false,
    aperture: [{ etichetta: 'nodo', quante: 1, da: 100, a: 100, direzione: 0 }],
  },
  Gambo: lineaPiegata('Gambo', 4, 30, fasce([0.2, 0.8, 1, 0.7, 0.2, -0.3, -0.8, -1, -0.7, -0.2])),
  // Il filo d'erba gira sempre di più verso la punta: il vento lo piega in cima.
  "Filo d'erba": lineaPiegata("Filo d'erba", 2, -50, fasce([0.05, 0.15, 0.3, 0.6, 1, 1.5, 2])),
  // L'asta del ramo: in fondo regge due attacchi, così si biforca.
  Asta: { ...lineaPiegata('Asta', 2, 15, fasce([1, 0.4, -0.4, -1])), fine: { attacchi: 2 } },

  // --- Le teste (gesti senza stelo) ------------------------------------------------------
  // Scintilla: un puntino poco staccato, viticci a ventaglio in avanti.
  'Testa scintilla': {
    tipo: 'oggetto',
    nome: 'Testa scintilla',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        x: 3,
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, -85], [1, 85]], caso: 20 },
        },
      },
    ],
    regole: [
      {
        nome: 'viticci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Viticcio',
        come: { stacco: true, distanza: { fisso: 1.6, caso: 0.5 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.4, caso: 0.6 },
          'passaggi/piega/gradi': { fisso: 80, caso: 50 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
  },
  // Ventaglio: il puntino della Saetta con tre-cinque raggi dritti, lunghi a turno.
  'Testa ventaglio': {
    tipo: 'oggetto',
    nome: 'Testa ventaglio',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        x: 3.5,
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, -55], [1, 55]], caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: { fisso: 1.8, caso: 0.4 } },
        ritocchi: { 'passaggi/allunga/di': { turno: [0.5, 1.5, 0.9, 2.1, 0.7], caso: 0.25 }, 'passaggi/piega/gradi': 0 },
      },
    ],
  },
  // Ricci: la linea si apre in due ricci che girano in versi opposti, mai uguali.
  'Testa ricci': {
    tipo: 'oggetto',
    nome: 'Testa ricci',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'grande',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: 'Ricciolo',
        come: { continuita: 'spigolo', angolo: { fisso: 32, caso: 12 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 2.4, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: -620, caso: 110 } },
      },
      {
        nome: 'piccolo',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: 'Ricciolo',
        come: { continuita: 'spigolo', angolo: { fisso: -32, caso: 12 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.3, caso: 0.4 }, 'passaggi/piega/gradi': { fisso: 560, caso: 110 } },
      },
    ],
  },
  // Nodo: due o tre pieghe del nastro di Gio, a caso, ridotte a un terzo (il nastro della foto è grande).
  'Testa nodo': {
    tipo: 'oggetto',
    nome: 'Testa nodo',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'pieghe',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: PIEGHE.map((n): [string, number] => [n, 1]) },
        volte: { fisso: 2, caso: 1, intero: true },
        ritocchi: { 'oggetto/grandezza': { fisso: 0.2, caso: 0.03 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 1, tentativi: 12 },
  },
  // Morse: puntino, e da ogni apertura due-tre trattini staccati che girano dalla stessa parte.
  'Testa morse': {
    tipo: 'oggetto',
    nome: 'Testa morse',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        x: 2.5,
        ritocchi: {
          'aperture/corona/quante': { fisso: 4, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, -75], [1, 75]], caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'trattini',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: { caso: [['Trattino', 5], [null, 1]] },
        volte: { fisso: 2.5, caso: 1, intero: true },
        come: { stacco: true, distanza: { fisso: 1.8, caso: 0.4 } },
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 1.2], [1, 0.6]], caso: 0.15 },
          'passaggi/piega/gradi': { fisso: 28, caso: 10 },
        },
      },
    ],
  },
  // Scatto: tre-quattro trattini a zig-zag, a spigolo, e in punta un puntino staccato.
  'Testa scatto': {
    tipo: 'oggetto',
    nome: 'Testa scatto',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'scatti',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: 'Scatto',
        volte: { fisso: 3.5, caso: 1, intero: true },
        come: { continuita: 'spigolo', angolo: { turno: [55, -110, 110, -110, 110], caso: 15 } },
        ritocchi: { 'passaggi/allunga/di': { posizione: [[0, 0.9], [1, 0.55]], caso: 0.1 } },
      },
      {
        nome: 'punto',
        dove: { parte: 'scatti', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: { fisso: 2.6, caso: 0.6 } },
        ritocchi: { 'aperture/corona/quante': 0 },
      },
    ],
  },

  // ====================================================================================
  // 1 · Costellazione: puntini con corone diverse, legati da fili. Ogni stella lancia un
  // filo in avanti (a volte due: la costellazione si biforca); sul filo dopo, staccata, la
  // prossima stella. Corone: raggi, trattini, a volte viticci. Le linee tengono le distanze.
  Stella: {
    tipo: 'oggetto',
    nome: 'Stella',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 5, caso: 2.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 18 },
        },
      },
    ],
    regole: [
      {
        nome: 'filo',
        dove: { parte: 'puntino', etichetta: 'corona', quali: [1] },
        cosa: 'Filo',
        come: { stacco: true, distanza: { fisso: 2.4, caso: 0.5 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2, caso: 0.9 },
          'passaggi/piega/gradi': { fisso: 0, caso: 85 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'biforca',
        dove: { parte: 'puntino', etichetta: 'corona', quali: [2] },
        cosa: { caso: [['Filo', 2], [null, 2]] },
        come: { stacco: true, distanza: { fisso: 2.4, caso: 0.5 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.6, caso: 0.6 },
          'passaggi/piega/gradi': { fisso: 0, caso: 55 },
          'oggetto/specchiato': A_CASO,
        },
      },
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: { caso: [['Raggio', 4], ['Trattino', 2], ['Viticcio', 1], [null, 2]] },
        come: { stacco: true, distanza: { fisso: 1.6, caso: 0.4 } },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.75, caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 0, caso: 30 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
  },
  // La stella grande: la stessa stella, con una corona fitta di viticci e raggi più lunghi.
  'Stella grande': {
    tipo: 'oggetto',
    nome: 'Stella grande',
    parti: [
      {
        id: 'stella',
        oggetto: 'Stella',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 10, caso: 2, intero: true },
          'regole/raggi/scelta': { caso: [['Viticcio', 3], ['Raggio', 2], [null, 1]] },
          'regole/raggi/cosa/passaggi/allunga/di': { fisso: 1.1, caso: 0.4 },
          'regole/raggi/cosa/passaggi/piega/gradi': { fisso: 60, caso: 40 },
          'regole/raggi/come/distanza': { fisso: 2.2, caso: 0.5 },
        },
      },
    ],
    regole: [],
  },
  Costellazione: {
    tipo: 'oggetto',
    nome: 'Costellazione',
    parti: [{ id: 'prima', oggetto: 'Stella grande', angolo: 15 }],
    regole: [
      {
        nome: 'stelle',
        dove: { parte: 'prima', etichetta: 'nodo' },
        // A turno, non a caso: con "non si toccano" la stella grande perderebbe sempre contro la piccola.
        cosa: { turno: ['Stella', 'Stella', 'Stella grande'] },
        volte: { fisso: 5, caso: 1, intero: true },
        come: { stacco: true, distanza: { fisso: 2.6, caso: 0.8 }, angolo: { fisso: 0, caso: 30 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4.5, tentativi: 60 },
  },

  // ====================================================================================
  // 2 · Ramo: un'asta che si dirama tre volte (2, 4, 8 punte); ogni punta finisce con un
  // gesto diverso scelto a caso tra le teste. A volte un ramo si ferma prima, con la sua testa.
  'Ramo 1': {
    tipo: 'oggetto',
    nome: 'Ramo 1',
    parti: [
      {
        id: 'asta',
        oggetto: 'Asta',
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.3, caso: 0.5 }, 'passaggi/piega/gradi': { fisso: 0, caso: 35 } },
      },
    ],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'asta', etichetta: 'fine' },
        cosa: { caso: TESTE },
        come: { stacco: true, distanza: 0 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  'Ramo 1 curvo': {
    tipo: 'oggetto',
    nome: 'Ramo 1 curvo',
    parti: [{ id: 'r', oggetto: 'Ramo 1', ritocchi: { 'regole/testa/scelta': { caso: [['Testa ricci', 1], ['Testa scintilla', 1], ['Testa ventaglio', 1]] } } }],
    regole: [],
  },
  'Ramo 2': {
    tipo: 'oggetto',
    nome: 'Ramo 2',
    parti: [
      {
        id: 'asta',
        oggetto: 'Asta',
        ritocchi: { 'passaggi/allunga/di': { fisso: 1.8, caso: 0.6 }, 'passaggi/piega/gradi': { fisso: 0, caso: 30 } },
      },
    ],
    regole: [
      {
        nome: 'sinistra',
        dove: { parte: 'asta', etichetta: 'fine' },
        cosa: 'Ramo 1',
        come: { continuita: 'spigolo', angolo: { fisso: 34, caso: 22 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'destra',
        dove: { parte: 'asta', etichetta: 'fine' },
        // Ogni tanto questo ramo non c'è: l'altro resta solo.
        cosa: { caso: [['Ramo 1', 6], [null, 1]] },
        come: { continuita: 'spigolo', angolo: { fisso: -34, caso: 22 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 16 },
  },
  // Il tronco è il gesto grande della cella: un gambo a S lungo da 20 a 60 mm, piegato a caso;
  // regge fino a tre rami, e il punto dove si apre cambia con la sua lunghezza.
  // Lungo il tronco due "nodi" in posti a caso: da lì possono uscire rami di lato, anche in basso.
  Tronco: {
    ...lineaPiegata('Tronco', 4, 30, fasce([0.2, 0.8, 1, 0.7, 0.2, -0.3, -0.8, -1, -0.7, -0.2])),
    fine: { attacchi: 3 },
    aperture: [{ etichetta: 'nodo', quante: 2, da: 22, a: 80, irregolarita: 90 }],
  },
  'Ramo 3': {
    tipo: 'oggetto',
    nome: 'Ramo 3',
    parti: [
      {
        id: 'asta',
        oggetto: 'Tronco',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4, caso: 2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 80 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    regole: [
      {
        nome: 'sinistra',
        dove: { parte: 'asta', etichetta: 'fine' },
        cosa: { caso: [['Ramo 2', 1], ['Ramo 1', 1]] },
        come: { continuita: 'spigolo', angolo: { fisso: 22, caso: 22 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'destra',
        dove: { parte: 'asta', etichetta: 'fine' },
        // Il secondo ramo a volte è solo una testa: la pianta si sbilancia.
        cosa: { caso: [['Ramo 2', 1], ['Ramo 1', 1], [null, 1]] },
        come: { continuita: 'spigolo', angolo: { fisso: -30, caso: 20 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'terzo',
        dove: { parte: 'asta', etichetta: 'fine' },
        // Un ramo su due ne ha un terzo, lungo e quasi dritto in mezzo agli altri.
        cosa: { caso: [['Ramo 1', 1], [null, 1]] },
        come: { continuita: 'spigolo', angolo: { fisso: 0, caso: 8 } },
        ritocchi: { 'parte/asta/passaggi/allunga/di': { fisso: 3.4, caso: 1 } },
      },
      {
        nome: 'di lato',
        dove: { parte: 'asta', etichetta: 'nodo' },
        // Rami laterali, un lato e l'altro a turno, larghi e a volte pendenti in giù.
        // Sui nodi bassi solo rami corti con teste curve: lo zig-zag lì sembrava uno scalino.
        cosa: { caso: [['Ramo 1 curvo', 2], [null, 1]] },
        come: { continuita: 'spigolo', angolo: { turno: [62, -62], caso: 30 } },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 30 },
  },
  Ramo: {
    tipo: 'oggetto',
    nome: 'Ramo',
    // Specchiato attorno all'asta (non al foglio): il ramo pende a sinistra o a destra, mai a testa in giù.
    parti: [{ id: 'ramo', oggetto: 'Ramo 3', angolo: 90, ritocchi: { 'oggetto/specchiato': A_CASO } }],
    regole: [],
  },

  // ====================================================================================
  // 3 · Prato astratto: una terra senza inchiostro, cinque-nove steli a S di altezze diverse;
  // ognuno porta una testa scelta a caso tra i gesti. Le teste cercano il loro spazio.
  'Stelo con testa': {
    tipo: 'oggetto',
    nome: 'Stelo con testa',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4, caso: 2.2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 50 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: TESTE },
        come: { stacco: true, distanza: 0 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  // Il gigante: uno stelo lungo il doppio con in cima una girandola di viticci. È la massa
  // che regge la cella e fa da scala alle teste piccole.
  Gigante: {
    tipo: 'oggetto',
    nome: 'Gigante',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 9, caso: 2 },
          'passaggi/piega/gradi': { fisso: 0, caso: 45 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: [['Girandola a viticci', 1], ['Scoppio grande', 1], ['Testa ricci', 1], ['Testa scintilla', 1]] },
        come: { stacco: true, distanza: 5 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  'Terra del prato': terra('Terra del prato', 8, 'piede', { fisso: 7, caso: 1.4 }, 0, 100, 30),
  // Come la zolla del vento: scritto di lato e posato a 90°, così lo specchio lo ribalta
  // attorno alla verticale e il gigante sta a sinistra o a destra.
  'Prato astratto': {
    tipo: 'oggetto',
    nome: 'Prato astratto',
    parti: [{ id: 'prato', oggetto: 'Prato dentro', angolo: 90, ritocchi: { 'oggetto/specchiato': A_CASO } }],
    regole: [],
  },
  'Prato dentro': {
    tipo: 'oggetto',
    nome: 'Prato dentro',
    parti: [{ id: 'terra', oggetto: 'Terra del prato', angolo: -90 }],
    regole: [
      {
        nome: 'gigante',
        // Uno solo, sul terzo piede: un po' a sinistra o, specchiato, un po' a destra.
        dove: { parte: 'terra', etichetta: 'piede', quali: [3] },
        cosa: 'Gigante',
        come: { stacco: true, distanza: 0, angolo: { fisso: 90, caso: 10 } },
      },
      {
        nome: 'steli',
        dove: { parte: 'terra', etichetta: 'piede' },
        cosa: 'Stelo con testa',
        come: { stacco: true, distanza: 0, angolo: { fisso: 90, caso: 12 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 60 },
  },

  // ====================================================================================
  // 4 · Vortice: un puntino; la corona fa un giro e mezzo, e a ogni apertura il raggio parte
  // più lontano ed è più lungo. Tutti piegano dalla stessa parte: una girandola. In fondo,
  // qualche seme vola via.
  Girandola: {
    tipo: 'oggetto',
    nome: 'Girandola',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          // Un giro solo, con un vuoto dove il più lungo incontra il più corto.
          'aperture/corona/quante': { fisso: 18, caso: 6, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 320]], caso: 4 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: { caso: [['Raggio', 6], ['Trattino', 1], [null, 1]] },
        come: { stacco: true, distanza: { posizione: [[0, 1.8], [1, 13]], caso: 0.5 } },
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 0.3], [0.5, 0.6], [1, 2.4]], caso: 0.25 },
          'passaggi/piega/gradi': { posizione: [[0, 10], [1, 70]], caso: 12 },
        },
      },
      {
        nome: 'semi',
        dove: { parte: 'raggi', etichetta: 'fine', quali: { ogni: 3, da: 14 } },
        cosa: { caso: [['Puntino', 1], [null, 3]] },
        come: { stacco: true, distanza: { fisso: 4, caso: 2.5 }, angolo: { fisso: 20, caso: 20 } },
        ritocchi: { 'aperture/corona/quante': 0 },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 1.2, tentativi: 10 },
  },
  // Tre girandole diverse, la stessa con altri numeri: più giri e raggi corti; pochi giri e
  // viticci lunghi; trattini che girano al contrario.
  'Girandola fitta': {
    tipo: 'oggetto',
    nome: 'Girandola fitta',
    parti: [
      {
        id: 'g',
        oggetto: 'Girandola',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 40, caso: 6, intero: true },
          'parte/puntino/aperture/corona/direzione': { posizione: [[0, 0], [1, 900]], caso: 3 },
          'regole/raggi/cosa/passaggi/allunga/di': { posizione: [[0, 0.1], [0.6, 0.45], [1, 1.2]], caso: 0.1 },
          'regole/raggi/come/distanza': { posizione: [[0, 1.6], [1, 15]], caso: 0.4 },
        },
      },
    ],
    regole: [],
  },
  'Girandola a viticci': {
    tipo: 'oggetto',
    nome: 'Girandola a viticci',
    parti: [
      {
        id: 'g',
        oggetto: 'Girandola',
        ritocchi: {
          'parte/puntino/aperture/corona/quante': { fisso: 14, caso: 3, intero: true },
          'parte/puntino/aperture/corona/direzione': { posizione: [[0, 0], [1, 400]], caso: 6 },
          'regole/raggi/scelta': { caso: [['Viticcio', 3], ['Raggio', 1]] },
          'regole/raggi/cosa/passaggi/allunga/di': { posizione: [[0, 0.4], [1, 2.6]], caso: 0.3 },
          'regole/raggi/cosa/passaggi/piega/gradi': { fisso: 90, caso: 30 },
        },
      },
    ],
    regole: [],
  },
  // Pochi bracci lunghi che girano tutti insieme, e dentro una corona di trattini corti.
  'Girandola a bracci': {
    tipo: 'oggetto',
    nome: 'Girandola a bracci',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 6, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 12 },
        },
      },
    ],
    regole: [
      {
        nome: 'bracci',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Viticcio',
        come: { stacco: true, distanza: { fisso: 3, caso: 0.6 } },
        ritocchi: {
          'passaggi/allunga/di': { turno: [3.6, 2.2, 4.4, 2.8], caso: 0.5 },
          'passaggi/piega/gradi': { fisso: 150, caso: 30 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 2, tentativi: 10 },
  },
  'Girandola a trattini': {
    tipo: 'oggetto',
    nome: 'Girandola a trattini',
    parti: [
      {
        id: 'g',
        oggetto: 'Girandola',
        ritocchi: {
          // Più rada e meno di un giro: una mezzaluna di trattini, non un'altra spirale fitta.
          'parte/puntino/aperture/corona/quante': { fisso: 12, caso: 3, intero: true },
          'parte/puntino/aperture/corona/direzione': { posizione: [[0, 0], [1, 300]], caso: 5 },
          'regole/raggi/scelta': { caso: [['Trattino', 4], ['Raggio', 1]] },
          'regole/raggi/cosa/passaggi/allunga/di': { posizione: [[0, 0.6], [1, 2.6]], caso: 0.3 },
          'regole/raggi/come/distanza': { posizione: [[0, 3], [1, 9]], caso: 0.6 },
          'regole/raggi/cosa/passaggi/piega/gradi': { posizione: [[0, -10], [1, -60]], caso: 12 },
        },
      },
    ],
    regole: [],
  },
  Vortice: {
    tipo: 'oggetto',
    nome: 'Vortice',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'girandola',
        dove: { parte: 'perno', etichetta: 'fine' },
        // Il motore non sa fare "a turno per seme": i pesi sono scelti perché i semi a, b, c, d del
        // foglio di prova cadano su quattro sagome diverse (c giro, d trattini, a bracci, b viticci).
        cosa: { caso: [['Girandola', 1], ['Girandola a trattini', 0.6], ['Girandola a bracci', 0.8], ['Girandola a viticci', 1.6]] },
        come: { stacco: true, distanza: 0 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },

  // ====================================================================================
  // 5 · Vento: un'erba di fili e di trattini che si piegano tutti dalla stessa parte;
  // qualche seme si è già staccato. Il vento cambia lato da un seme all'altro.
  'Erba a trattini': {
    tipo: 'oggetto',
    nome: 'Erba a trattini',
    parti: [{ id: 'primo', oggetto: 'Scatto', ritocchi: { 'passaggi/allunga/di': { fisso: 0.7, caso: 0.2 } } }],
    regole: [
      {
        nome: 'trattini',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: 'Trattino',
        volte: { fisso: 4, caso: 1.5, intero: true },
        come: { stacco: true, distanza: { fisso: 1.5, caso: 0.3 }, angolo: { fisso: -12, caso: 6 } },
        ritocchi: {
          'passaggi/allunga/di': { posizione: [[0, 0.75], [1, 0.35]], caso: 0.1 },
          'passaggi/piega/gradi': { fisso: -18, caso: 8 },
        },
      },
    ],
  },
  Seme: {
    tipo: 'oggetto',
    nome: 'Seme',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': 3,
          'aperture/corona/direzione': { posizione: [[0, 150], [1, 210]], caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'pappo',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: 1.2 },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.35, caso: 0.1 }, 'passaggi/piega/gradi': 0 },
      },
    ],
  },
  'Erba col seme': {
    tipo: 'oggetto',
    nome: 'Erba col seme',
    parti: [{ id: 'filo', oggetto: "Filo d'erba", ritocchi: { 'passaggi/allunga/di': { fisso: 2.6, caso: 0.6 } } }],
    regole: [
      {
        nome: 'seme',
        dove: { parte: 'filo', etichetta: 'fine' },
        cosa: 'Seme',
        come: { stacco: true, distanza: { fisso: 10, caso: 3 }, angolo: { fisso: 25, caso: 20 } },
      },
    ],
  },
  'Terra del vento': terra('Terra del vento', 8, 'radice', { fisso: 15, caso: 4 }),
  // La zolla è scritta "di lato" (la terra a -90°) e posata a +90°: così il suo specchio
  // la ribalta attorno alla verticale e il vento cambia lato senza capovolgere l'erba.
  // Tre zolle, la stessa con un'altra sagoma: colmo alto e spostato, due onde, bassa con
  // pochi fili altissimi. Il vento cambia anche forza.
  'Zolla alta': {
    tipo: 'oggetto',
    nome: 'Zolla alta',
    parti: [
      {
        id: 'z',
        oggetto: 'Zolla',
        ritocchi: {
          'regole/erba/cosa/passaggi/allunga/di': { posizione: [[0, 1.4], [0.3, 5.5], [1, 1.2]], caso: 0.8 },
          'regole/erba/cosa/passaggi/piega/gradi': { fisso: -85, caso: 25 },
        },
      },
    ],
    regole: [],
  },
  'Zolla a onde': {
    tipo: 'oggetto',
    nome: 'Zolla a onde',
    parti: [
      {
        id: 'z',
        oggetto: 'Zolla',
        ritocchi: {
          'regole/erba/cosa/passaggi/allunga/di': { posizione: [[0, 1], [0.25, 4.2], [0.5, 1.2], [0.75, 3.2], [1, 0.8]], caso: 0.5 },
          'regole/erba/cosa/passaggi/piega/gradi': { fisso: -45, caso: 15 },
        },
      },
    ],
    regole: [],
  },
  'Zolla rasa': {
    tipo: 'oggetto',
    nome: 'Zolla rasa',
    parti: [
      {
        id: 'z',
        oggetto: 'Zolla',
        ritocchi: {
          'regole/erba/cosa/passaggi/allunga/di': { fisso: 1.3, caso: 0.5 },
          'regole/erba/cosa/passaggi/piega/gradi': { fisso: -40, caso: 20 },
          // Rasa, ma ogni tanto un filo altissimo con una testa.
          'regole/erba/scelta': { caso: [["Filo d'erba", 8], ['Erba col seme', 1]] },
        },
      },
    ],
    regole: [],
  },
  'Erba alta con testa': {
    tipo: 'oggetto',
    nome: 'Erba alta con testa',
    parti: [{ id: 'filo', oggetto: "Filo d'erba", ritocchi: { 'passaggi/allunga/di': { fisso: 6, caso: 1.5 } } }],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'filo', etichetta: 'fine' },
        // Solo teste curve: in cima a un filo che si piega, uno zig-zag sembrava un fulmine.
        cosa: { caso: [['Testa ricci', 1], ['Testa scintilla', 1]] },
        come: { stacco: true, distanza: 0 },
      },
    ],
  },
  Vento: {
    tipo: 'oggetto',
    nome: 'Vento',
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'zolla',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: { caso: [['Zolla alta', 1], ['Zolla a onde', 1], ['Zolla rasa', 1]] },
        come: { stacco: true, distanza: 0, angolo: 90 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  Zolla: {
    tipo: 'oggetto',
    nome: 'Zolla',
    parti: [{ id: 'terra', oggetto: 'Terra del vento', angolo: -90 }],
    regole: [
      {
        nome: 'gigante',
        // Quasi sempre uno o due fili altissimi (sul quarto e sull'undicesimo piede, se ci sono).
        dove: { parte: 'terra', etichetta: 'radice', quali: { ogni: 7, da: 4 } },
        cosa: { caso: [['Erba alta con testa', 3], [null, 1]] },
        come: { stacco: true, distanza: 0, angolo: { fisso: 95, caso: 5 } },
      },
      {
        nome: 'erba',
        dove: { parte: 'terra', etichetta: 'radice' },
        cosa: { caso: [["Filo d'erba", 6], ['Erba a trattini', 0.4], ['Erba alta con testa', 0.3], ['Erba col seme', 1]] },
        come: { stacco: true, distanza: 0, angolo: { fisso: 98, caso: 6 } },
        ritocchi: {
          // Più alta nel mezzo, come una zolla.
          'passaggi/allunga/di': { posizione: [[0, 1.2], [0.45, 3.2], [1, 1.5]], caso: 0.7 },
          'passaggi/piega/gradi': { fisso: -60, caso: 22 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 1.4, tentativi: 14 },
  },

  // ====================================================================================
  // 6 · Fuochi: da terra partono due-quattro scie di trattini; in cima ognuna scoppia, e
  // gli scoppi fanno altri scoppi più piccoli (scritti piccoli, non rimpiccioliti).
  Scoppietto: {
    tipo: 'oggetto',
    nome: 'Scoppietto',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 5, caso: 1.4, intero: true },
          'aperture/corona/direzione': { posizione: [[0, -70], [1, 70]], caso: 14 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: 'Raggio',
        come: { stacco: true, distanza: { fisso: 1.2, caso: 0.3 } },
        ritocchi: { 'passaggi/allunga/di': { fisso: 0.4, caso: 0.15 }, 'passaggi/piega/gradi': 0 },
      },
      {
        nome: 'scintille',
        dove: { parte: 'raggi', etichetta: 'fine' },
        cosa: { caso: [['Puntino', 1], [null, 3]] },
        come: { stacco: true, distanza: { fisso: 1.4, caso: 0.4 } },
        ritocchi: { 'aperture/corona/quante': 0 },
      },
    ],
  },
  'Scoppio grande': {
    tipo: 'oggetto',
    nome: 'Scoppio grande',
    parti: [
      {
        id: 'puntino',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 10, caso: 3, intero: true },
          'aperture/corona/direzione': { posizione: [[0, 0], [1, 360]], anello: true, caso: 10 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'puntino', etichetta: 'corona' },
        cosa: { caso: [['Raggio', 3], ['Viticcio', 2]] },
        come: { stacco: true, distanza: { fisso: 2.6, caso: 0.8 } },
        ritocchi: {
          // Lunghi e corti a turno, e tutti un po' piegati dalla stessa parte: uno scoppio che gira, non un allium.
          'passaggi/allunga/di': { turno: [1.2, 0.5, 1.7, 0.8], caso: 0.35 },
          'passaggi/piega/gradi': { fisso: 35, caso: 25 },
        },
      },
      {
        nome: 'scoppietti',
        dove: { parte: 'raggi', etichetta: 'fine' },
        cosa: { caso: [['Scoppietto', 1], ['Puntino', 1], [null, 4]] },
        come: { stacco: true, distanza: { fisso: 2.2, caso: 0.6 } },
        ritocchi: { 'aperture/corona/quante': 0 },
      },
    ],
  },
  Fuoco: {
    tipo: 'oggetto',
    nome: 'Fuoco',
    parti: [{ id: 'primo', oggetto: 'Scatto', ritocchi: { 'passaggi/allunga/di': 0.3 } }],
    regole: [
      {
        nome: 'scia',
        dove: { parte: 'primo', etichetta: 'fine' },
        cosa: 'Scatto',
        volte: { fisso: 7, caso: 4, intero: true },
        come: { stacco: true, distanza: { fisso: 1.8, caso: 0.3 }, angolo: { fisso: 0, caso: 7 } },
        // La scia si allunga salendo.
        ritocchi: { 'passaggi/allunga/di': { posizione: [[0, 0.3], [1, 0.9]], caso: 0.1 } },
      },
      {
        nome: 'scoppio',
        dove: { parte: 'scia', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Scoppio grande',
        come: { stacco: true, distanza: { fisso: 5, caso: 1 } },
      },
    ],
  },
  // Il fuoco grande: scia più lunga e raggi lunghi il doppio. Uno per foglio, in mezzo.
  'Fuoco grande': {
    tipo: 'oggetto',
    nome: 'Fuoco grande',
    parti: [
      {
        id: 'f',
        oggetto: 'Fuoco',
        ritocchi: {
          'regole/scia/volte': { fisso: 12, caso: 2, intero: true },
          'regole/scoppio/cosa/parte/puntino/aperture/corona/quante': { fisso: 14, caso: 3, intero: true },
          'regole/scoppio/cosa/regole/raggi/cosa/passaggi/allunga/di': { turno: [2.6, 1.1, 3.2, 1.6], caso: 0.5 },
        },
      },
    ],
    regole: [],
  },
  'Terra dei fuochi': terra('Terra dei fuochi', 7, 'lancio', { fisso: 3.5, caso: 1 }, 0, 100),
  Fuochi: {
    tipo: 'oggetto',
    nome: 'Fuochi',
    parti: [{ id: 'terra', oggetto: 'Terra dei fuochi' }],
    regole: [
      {
        nome: 'fuochi',
        dove: { parte: 'terra', etichetta: 'lancio' },
        // Il fuoco grande sta in mezzo: gli altri sono la sua scala.
        cosa: { posizione: [[0.3, 'Fuoco'], [0.7, 'Fuoco grande'], [1, 'Fuoco']] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { posizione: [[0, 115], [1, 65]], caso: 12 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 60 },
  },

  // ====================================================================================
  // 7 · Nastro fiorito: il nastro di Gio reso pulito (distanze 4 mm, specchio raro) e una
  // testa a ciascun capo: all'inizio un gesto piccolo, in coda uno stelo con la sua testa.
  // (Giro 1 le metteva sui nodi: finivano dentro le anse e il nastro diventava un groviglio.)
  'Stelo corto': {
    tipo: 'oggetto',
    nome: 'Stelo corto',
    parti: [
      {
        id: 'gambo',
        oggetto: 'Gambo',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4, caso: 0.8 },
          'passaggi/piega/gradi': { fisso: 0, caso: 30 },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    regole: [
      {
        nome: 'testa',
        dove: { parte: 'gambo', etichetta: 'fine' },
        cosa: { caso: TESTE },
        come: { stacco: true, distanza: 0 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
    ],
  },
  'Nastro pulito': NASTRO_PULITO,
  'Nastro fiorito': {
    tipo: 'oggetto',
    nome: 'Nastro fiorito',
    parti: [{ id: 'nastro', oggetto: 'Nastro pulito' }],
    regole: [
      {
        nome: 'in coda',
        // Le teste stanno solo ai capi, dove c'è vuoto: il nastro resta il gesto grande e pulito.
        dove: { parte: 'nastro', etichetta: 'fine' },
        cosa: 'Stelo corto',
        come: { stacco: true, distanza: 1.5 },
        ritocchi: { 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'in testa',
        dove: { parte: 'nastro', etichetta: 'inizio', quali: 'prima' },
        cosa: { caso: [['Testa scintilla', 1], ['Testa ventaglio', 1], ['Testa ricci', 1]] },
        come: { stacco: true, distanza: 1.5 },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 120 },
  },

  // ====================================================================================
  // 8 · Prato sul nastro: il nastro di Gio (pulito, 5 pieghe, linee a 5 mm) è la terra. Dai
  // nodi tra una piega e l'altra, dove la linea è più dritta e fuori dalle anse, salgono gli
  // steli con le teste; su un nodo cresce il Gigante. Il nastro regge, i fiori lo abitano.
  'Nastro di terra': nastroPulito('Nastro di terra', 5, 120),
  // Gli steli del nastro portano solo teste curve; "niente" pesa tanto, così dove non c'è
  // posto fuori dalle anse la ricerca preferisce non far nascere lo stelo.
  'Gigante del nastro': {
    tipo: 'oggetto',
    nome: 'Gigante del nastro',
    parti: [{ id: 'g', oggetto: 'Gigante', ritocchi: { 'regole/testa/scelta': { caso: [['Girandola a viticci', 1], ['Testa ricci', 1], ['Testa scintilla', 1]] } } }],
    regole: [],
  },
  'Stelo del nastro': {
    tipo: 'oggetto',
    nome: 'Stelo del nastro',
    parti: [{ id: 's', oggetto: 'Stelo con testa', ritocchi: { 'regole/testa/scelta': { caso: [['Testa ricci', 1], ['Testa scintilla', 1], ['Testa ventaglio', 1]] } } }],
    regole: [],
  },
  'Prato sul nastro': {
    tipo: 'oggetto',
    nome: 'Prato sul nastro',
    parti: [{ id: 'nastro', oggetto: 'Nastro di terra' }],
    regole: [
      {
        nome: 'gigante',
        dove: { parte: 'nastro', etichetta: 'fine', quali: [3], soloLibere: false },
        cosa: 'Gigante del nastro',
        // Lo stelo parte oltre la distanza da tenere (4 mm) e può inclinarsi molto: tra i tentativi
        // resta quello che esce dalle anse senza ripassarci dentro.
        come: { stacco: true, distanza: 4.5, rispettoA: 'foglio', angolo: { fisso: 90, caso: 40 } },
      },
      {
        nome: 'steli',
        dove: { parte: 'nastro', etichetta: 'fine', quali: { ogni: 2, da: 1 }, soloLibere: false },
        cosa: { caso: [['Stelo del nastro', 3], [null, 2]] },
        come: { stacco: true, distanza: 4.5, rispettoA: 'foglio', angolo: { fisso: 90, caso: 40 } },
      },
      {
        // Teste curve ai due capi: il nastro non finisce con una retta o uno scatto.
        nome: 'in coda',
        dove: { parte: 'nastro', etichetta: 'fine' },
        cosa: { caso: [['Testa ricci', 1], ['Testa scintilla', 1]] },
        come: { stacco: true, distanza: 1.5 },
      },
      {
        nome: 'in testa',
        dove: { parte: 'nastro', etichetta: 'inizio', quali: 'prima' },
        cosa: { caso: [['Testa ricci', 1], ['Testa scintilla', 1]] },
        come: { stacco: true, distanza: 1.5 },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 150 },
  },
};
