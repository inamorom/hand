/**
 * Scene di fiori di nastro (17/12): i fiori astratti fatti dagli altri artisti
 * (rotti, rose, ghirlande, intrecci, caleido) messi insieme su un foglio.
 *
 * Qui non si inventa nessun fiore: si importano e basta. Ogni libreria entra
 * con un prefisso ("rotti/", "rose/", ...) perché alcuni nomi esistono in più
 * file con disegni diversi (Cascata, Cuore, Stella di nastri, Strada corta):
 * col prefisso ogni fiore trova sempre i SUOI pezzi.
 *
 * Il trucco per comporre: ogni fiore ha un "portatore" che lo rimette in un
 * verso solo: lo stelo va lungo la direzione in cui la scena lo attacca, il
 * fiore in cima sta sempre dritto sul foglio. Così la stessa coppia stelo+fiore
 * va bene in fila (prato), a ventaglio (mazzo) o attorno a un vuoto.
 *
 * Regola #74 di Gio tra i fiori: si incrociano poco, distanze ragionate. Ogni
 * scena usa "non si toccano" sulle linee, margine 6–8 mm: ogni fiore prova
 * più volte (altezza dello stelo, inclinazione, verso) e resta quello che
 * disturba meno.
 *
 * Scala: 1:1 (regola 7 di Gio). Solo la scena "Grandi e piccoli" rimpicciolisce
 * di proposito i piccoli a 0,6: è la scelta della scena, scritta lì.
 */

import type { Libreria } from '../../tipi';
import { fasce, lineaPiegata } from '../pezzi';
import { ROTTI } from './nastri-rotti';
import { ROSE } from './nastri-rose';
import { GHIRLANDE } from './nastri-ghirlande';
import { INTRECCI } from './nastri-intrecci';
import { CALEIDO } from './nastri-caleido';

/**
 * Mette un prefisso a tutti i nomi di una libreria, e a ogni posto dove un
 * oggetto ne nomina un altro (parti, cosa, scelte). Etichette, id e nomi delle
 * regole non si toccano.
 */
const NON_NOMI = new Set(['nome', 'etichetta', 'etichette', 'id', 'parte', 'tipo', 'continuita', 'capo', 'rispettoA']);
function conPrefisso(lib: Libreria, p: string): Libreria {
  const chiavi = new Set(Object.keys(lib));
  const giro = (v: unknown, campo = ''): unknown => {
    if (typeof v === 'string') return chiavi.has(v) && !NON_NOMI.has(campo) ? p + v : v;
    if (Array.isArray(v)) return v.map((x) => giro(x, campo));
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = giro(x, NON_NOMI.has(k) ? k : campo);
      return o;
    }
    return v;
  };
  const fuori: Libreria = {};
  for (const [k, def] of Object.entries(lib)) fuori[p + k] = giro(def) as Libreria[string];
  return fuori;
}

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };

/**
 * Portatore: stelo lungo la direzione d'attacco, poi il fiore staccato in cima,
 * sempre dritto sul foglio (rispetto al foglio, 90°). `su` = mm dal capo dello
 * stelo al centro del fiore, misurati sui fiori (metà altezza + aria).
 * Il fiore prova più volte per non toccare il suo stelo (margine 4 mm).
 */
const suStelo = (nome: string, fiore: string, su: number, dx = 0) => ({
  tipo: 'oggetto' as const,
  nome,
  parti: [
    {
      id: 'stelo',
      oggetto: 'Stelo di nastro',
      ritocchi: { 'passaggi/allunga/di': { fisso: 7, caso: 2 }, 'oggetto/specchiato': A_CASO },
    },
  ],
  regole: [
    {
      nome: 'fiore',
      dove: { parte: 'stelo', etichetta: 'fine' },
      cosa: `${fiore} dritto`,
      come: { stacco: true, rispettoA: 'foglio' as const, angolo: { fisso: 90, caso: 6 }, distanza: { fisso: su, caso: 3 } },
      ritocchi: { 'parte/f/x': dx },
    },
  ],
  nonSiToccano: { linee: true, margineMm: 4, tentativi: 16 },
});

/** Il fiore girato di −90°: attaccato verso l'alto, torna dritto. */
const dritto = (fiore: string, angolo = -90, x = 0, y = 0) => ({
  tipo: 'oggetto' as const,
  nome: `${fiore} dritto`,
  parti: [{ id: 'f', oggetto: fiore, angolo, x, y }],
  regole: [],
});

export const SCENE: Libreria = {
  ...conPrefisso(ROTTI, 'rotti/'),
  ...conPrefisso(ROSE, 'rose/'),
  ...conPrefisso(GHIRLANDE, 'ghirlande/'),
  ...conPrefisso(INTRECCI, 'intrecci/'),
  ...conPrefisso(CALEIDO, 'caleido/'),

  // --- I pezzi della scena -------------------------------------------------------
  // Lo stelo: un nastro lungo che ondeggia appena (una S lenta), non un gambo dritto.
  'Stelo di nastro': lineaPiegata('Stelo di nastro', 7, 40, fasce([0.4, 1, 0.8, 0.1, -0.6, -1, -0.5, 0.2, 0.7])),
  // Terreno invisibile: dice solo dove stanno i piedi dei fiori.
  Terreno: {
    ...lineaPiegata('Terreno', 40, 0),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'piede', quante: 5, da: 4, a: 96, irregolarita: 30 }],
  },
  // Il punto del mazzo: un puntino senza inchiostro con cinque aperture a ventaglio.
  'Punto del mazzo': {
    tipo: 'linea',
    nome: 'Punto del mazzo',
    punti: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }],
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'ventaglio', quante: 5, da: 50, a: 50, direzione: { posizione: [[0, 152], [1, 28]], caso: 5 } }],
  },
  // L'anello vuoto: un giro intero senza inchiostro (raggio ~92 mm); i fiori stanno sul bordo.
  'Anello vuoto': {
    ...lineaPiegata('Anello vuoto', 58, 360),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'posto', quante: 6, da: 6, a: 90, irregolarita: 25 }],
  },

  // I fiori rimessi dritti. Quelli centrati (fiocco, rose, farfalla) stanno in cima a uno stelo;
  // quelli che hanno già il loro stelo (orecchie, gambo, nastro che cresce) partono da terra.
  'rotti/Fiocco dritto': dritto('rotti/Fiocco'),
  'rose/Corolla dritto': dritto('rose/Corolla'),
  'rose/Anello aperto dritto': dritto('rose/Anello aperto'),
  'caleido/Farfalla dritto': dritto('caleido/Farfalla'),
  // La cascata pende dal suo capo: in cima allo stelo scende giù di lato, come un nastro appeso.
  'rotti/Cascata dritto': dritto('rotti/Cascata'),

  'Fiocco su stelo': suStelo('Fiocco su stelo', 'rotti/Fiocco', 36),
  'Corolla su stelo': suStelo('Corolla su stelo', 'rose/Corolla', 30),
  'Anello su stelo': suStelo('Anello su stelo', 'rose/Anello aperto', 32),
  'Cascata su stelo': suStelo('Cascata su stelo', 'rotti/Cascata', 3),

  // Da terra, girati in modo che crescano lungo la direzione d'attacco.
  'Orecchie da terra': { tipo: 'oggetto', nome: 'Orecchie da terra', parti: [{ id: 'f', oggetto: 'rotti/Corolla di orecchie', x: 88, angolo: -90 }], regole: [] },
  'Gambo da terra': { tipo: 'oggetto', nome: 'Gambo da terra', parti: [{ id: 'f', oggetto: 'ghirlande/Gambo che sboccia', angolo: -90 }], regole: [] },
  'Nastro da terra': { tipo: 'oggetto', nome: 'Nastro da terra', parti: [{ id: 'f', oggetto: 'rotti/Nastro che cresce', angolo: -47 }], regole: [] },

  // --- 1 · Prato di nastri: cinque fiori diversi in fila, steli di altezze diverse.
  // Il terreno non si vede; ogni fiore cerca il suo posto lontano dagli altri (6 mm).
  'Prato di nastri': {
    tipo: 'oggetto',
    nome: 'Prato di nastri',
    parti: [{ id: 'terra', oggetto: 'Terreno' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'terra', etichetta: 'piede' },
        cosa: { turno: ['Orecchie da terra', 'Fiocco su stelo', 'Nastro da terra', 'Corolla su stelo', 'Anello su stelo'] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 90, caso: 10 } },
        ritocchi: {
          // Altezze: basso, alto, medio... a caso ma con un'onda lungo la fila.
          'parte/stelo/passaggi/allunga/di': { posizione: [[0, 4], [0.5, 10], [1, 6]], caso: 3 },
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 24 },
  },

  // --- 2 · Mazzo: cinque steli che partono da un punto in basso a ventaglio; ogni fiore
  // in cima resta dritto. Gli steli si aprono, i fiori tengono 7 mm tra loro.
  Mazzo: {
    tipo: 'oggetto',
    nome: 'Mazzo',
    parti: [{ id: 'punto', oggetto: 'Punto del mazzo' }],
    regole: [
      {
        nome: 'steli',
        dove: { parte: 'punto', etichetta: 'ventaglio' },
        cosa: { turno: ['Cascata su stelo', 'Corolla su stelo', 'Gambo da terra', 'Fiocco su stelo', 'Anello su stelo'] },
        come: { stacco: true, distanza: { fisso: 5, caso: 1.5 }, angolo: 0 },
        ritocchi: { 'parte/stelo/passaggi/allunga/di': { posizione: [[0, 7], [0.5, 12], [1, 8]], caso: 2.5 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 7, tentativi: 30 },
  },

  // --- 3 · Pagina: una riga di Righe fa da terreno; sopra, quattro fiori in fila.
  Pagina: {
    tipo: 'oggetto',
    nome: 'Pagina',
    parti: [
      // Due Righe una accanto all'altra: una riga lunga come terreno (sempre 1:1).
      { id: 'righe', oggetto: 'intrecci/Righe', x: 0, y: -30 },
      { id: 'righe2', oggetto: 'intrecci/Righe', x: 125, y: -30 },
      { id: 'terra', oggetto: 'Terreno', x: 10, y: 0, ritocchi: { 'aperture/piede/quante': 4, 'passaggi/allunga/di': 24 } },
    ],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'terra', etichetta: 'piede' },
        cosa: { caso: [['Fiocco su stelo', 1], ['Corolla su stelo', 1], ['Anello su stelo', 1], ['Nastro da terra', 1], ['Cascata su stelo', 1]] },
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 90, caso: 12 } },
        ritocchi: { 'parte/stelo/passaggi/allunga/di': { fisso: 6, caso: 3 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 6, tentativi: 30 },
  },

  // --- 4 · Grandi e piccoli: sei fiori attorno a un vuoto, uno grande e uno piccolo a turno.
  // SCELTA DI SCALA (esplicita): i piccoli sono a 0,6, i grandi a 1:1. Il vuoto in mezzo è il disegno.
  'Grandi e piccoli': {
    tipo: 'oggetto',
    nome: 'Grandi e piccoli',
    parti: [{ id: 'anello', oggetto: 'Anello vuoto' }],
    regole: [
      {
        nome: 'fiori',
        dove: { parte: 'anello', etichetta: 'posto' },
        // Giro 2: la farfalla (200 mm) a 1:1 schiacciava tutto: ora sta tra i piccoli.
        cosa: { turno: ['rotti/Fiocco', 'caleido/Farfalla', 'rose/Anello aperto', 'rose/Corolla', 'rotti/Fiocco', 'caleido/Farfalla'] },
        // Rispetto al foglio, angolo 0: ogni fiore resta dritto, comunque giri l'anello.
        come: { stacco: true, distanza: 0, rispettoA: 'foglio', angolo: { fisso: 0, caso: 14 } },
        ritocchi: { 'oggetto/grandezza': { turno: [1, 0.6], caso: 0.06 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 8, tentativi: 30 },
  },
};
