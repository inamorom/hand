/**
 * I fiori fatti con la versione «Nodi»: uno di Gio ricostruito come lui lo
 * descrive e uno nuovo, astratto. Sono dati della grammatica, come i disegni
 * in `src/composition/disegni/`: si aprono dal menu «Apri», sotto «Fatti con i nodi».
 *
 * Tutti e due sono stati costruiti dall'interfaccia (prove Playwright, contando i
 * passi) e poi copiati qui con nomi puliti.
 */

import type { grammatica as G } from '../../core';

export interface Inventato {
  id: string;
  nome: string;
  radice: string;
  libreria: G.Libreria;
  /** Il seme con cui si apre (il caso cambia col seme, le regole restano). */
  seme?: string;
  /** Da dove viene, in una riga. */
  nota: string;
}

const dritta = { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };

/**
 * Regola A di Gio (#69): Stelo, nodo, Occhiello, nodo, Giro.
 * Al primo nodo la linea continua liscia; al secondo fa uno spigolo, girata indietro.
 * Rifatta coi nodi in 42 passi; i numeri sono quelli di «Fiore a occhielli».
 */
const FIORE_A: G.Libreria = {
  'Stelo A': {
    tipo: 'linea',
    nome: 'Stelo',
    forma: dritta,
    passaggi: [
      { tipo: 'allunga', valori: { di: 3.2 } },
      { tipo: 'piega', valori: { gradi: -20 } },
    ],
  },
  'Occhiello A': {
    tipo: 'linea',
    nome: 'Occhiello',
    forma: dritta,
    passaggi: [
      { tipo: 'allunga', valori: { di: 6.4 } },
      { tipo: 'piega', valori: { gradi: { fisso: 460, caso: 22 } } },
    ],
  },
  'Giro A': {
    tipo: 'linea',
    nome: 'Giro',
    forma: dritta,
    passaggi: [
      { tipo: 'allunga', valori: { di: 7.4 } },
      { tipo: 'piega', valori: { gradi: 345 } },
    ],
  },
  'Fiore A': {
    tipo: 'oggetto',
    nome: 'Fiore A (regola A)',
    parti: [{ id: 'stelo', oggetto: 'Stelo A', angolo: 90 }],
    regole: [
      { nome: 'occhiello', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Occhiello A', come: { angolo: 0 } },
      { nome: 'giro', dove: { parte: 'occhiello', etichetta: 'fine' }, cosa: 'Giro A', come: { continuita: 'spigolo', angolo: -145 } },
    ],
  },
};

/**
 * «Girandola»: un fiore astratto nuovo. Un raggio che nasce dalla curvatura (Cesàro),
 * tre aperture lungo il raggio, il raggio attaccato su se stesso 1:1 per due volte
 * (a caso: raggio o niente), giunti a spigolo di 55°, e un ricciolo in punta a ogni raggio.
 * Fatta coi nodi in 34 passi (poi: ricciolo in punta ai rami, pesi 3:2, tre aperture e due volte, per non farne un groviglio).
 */
const GIRANDOLA: G.Libreria = {
  Raggio: {
    tipo: 'linea',
    nome: 'Raggio',
    forma: { famiglia: 'cesaro-curvature', parametri: {} },
    passaggi: [
      { tipo: 'allunga', valori: { di: 3 } },
      { tipo: 'piega', valori: { gradi: 40 } },
    ],
    aperture: [{ etichetta: 'lungo', quante: 3 }],
  },
  Ricciolo: {
    tipo: 'linea',
    nome: 'Ricciolo',
    forma: dritta,
    passaggi: [
      { tipo: 'allunga', valori: { di: 1.6 } },
      { tipo: 'piega', valori: { gradi: 520 } },
    ],
  },
  Girandola: {
    tipo: 'oggetto',
    nome: 'Girandola',
    parti: [{ id: 'stelo', oggetto: 'Raggio', angolo: 90 }],
    regole: [
      {
        nome: 'rami',
        dove: { parte: 'stelo', etichetta: 'lungo' },
        cosa: { caso: [['Raggio', 3], [null, 2]] },
        volte: 2,
        come: { continuita: 'spigolo', angolo: 55 },
      },
      { nome: 'ricciolo', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Ricciolo', come: { angolo: 30 } },
      { nome: 'riccioli', dove: { parte: 'rami', etichetta: 'fine' }, cosa: 'Ricciolo', come: { angolo: 30 } },
    ],
  },
};

export const INVENTATI: Inventato[] = [
  { id: 'nodi-fiore-a', nome: 'Fiore A, rifatto coi nodi', radice: 'Fiore A', libreria: FIORE_A, nota: 'Regola A di Gio (#69), rifatta dall\'interfaccia a nodi' },
  { id: 'nodi-girandola', nome: 'Girandola (fiore nuovo)', radice: 'Girandola', libreria: GIRANDOLA, seme: 'a', nota: 'Un fiore astratto nuovo, inventato con la versione Nodi' },
];
