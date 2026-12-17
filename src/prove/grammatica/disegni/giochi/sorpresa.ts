/**
 * Sorpresa (17/12, giro 4): tre giochi simili a fiori, astratti, con il nastro di Gio.
 * Sempre le sue nove pieghe misurate sulla foto 23.14_#2, a caso, specchiate di rado,
 * più Occhielli che Gomiti, con le linee che tengono le distanze (`nonSiToccano`).
 */

import type { Libreria, Linea, Regola } from '../../tipi';
import { NASTRO } from '../nastro';
import { fasce, lineaPiegata } from '../pezzi';
import { FIORI_DI_NASTRO } from './fiorinastro';

/** Specchiato raro, 1 volta su 5. */
const DI_RADO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 4]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
/** Gli occhielli tre volte più spesso dei gomiti: ovali a catena, la "mano di Gio". */
const PIU_OCCHIELLI = { caso: PIEGHE.map((n): [string, number] => [n, n.startsWith('Occhiello') ? 3 : 1]) };

/** Una guida senza inchiostro con le tappe per `arrivaA`. */
const guida = (nome: string, allunga: number, gradi: number, f: number[], tappe: number): Linea => ({
  ...lineaPiegata(nome, allunga, gradi, fasce(f)),
  penna: 'nessuna' as const,
  inizio: false,
  fine: false,
  aperture: [{ etichetta: 'tappa', quante: tappe, da: 4, a: 100, irregolarita: 10 }],
});

/** Un petalo del Trifoglio: il nastro va lungo la guida e torna al centro, poi gira a spigolo. */
const petalo = (i: number): Regola => ({
  nome: `petalo ${i}`,
  dove: i === 1 ? { parte: 'centro', etichetta: 'fine' } : { parte: `petalo ${i - 1}`, etichetta: 'fine', quali: 'ultima' },
  arrivaA: { parte: `guida ${i}`, etichetta: 'tappa', entroMm: 5 },
  cosa: PIU_OCCHIELLI,
  volte: 9,
  // Al centro la punta, come al triangolo della foto; lungo il petalo il nastro passa liscio.
  come: { continuita: { turno: ['spigolo', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio'] }, angolo: { fisso: 140, caso: 10 } },
  ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.25], [0.5, 0.45], [1, 0.25]], caso: 0.04 }, 'oggetto/specchiato': DI_RADO },
});

export const SORPRESA: Libreria = {
  ...NASTRO,
  ...FIORI_DI_NASTRO,

  // --- 1 · Chiocciola: il nastro si avvolge in una spirale aperta, pieghe sempre più piccole
  // verso il centro; dal centro esce un solo gesto dritto, lungo, a spigolo.
  'Guida chiocciola': guida('Guida chiocciola', 30, 720, [0.4, 0.6, 0.9, 1.3, 1.8], 20),
  'Gesto dritto': lineaPiegata('Gesto dritto', 9, 4),
  Chiocciola: {
    tipo: 'oggetto',
    nome: 'Chiocciola',
    parti: [
      { id: 'avvio', oggetto: 'Seme' },
      { id: 'guida', oggetto: 'Guida chiocciola' },
    ],
    regole: [
      {
        nome: 'giro',
        dove: { parte: 'avvio', etichetta: 'fine' },
        arrivaA: { parte: 'guida', etichetta: 'tappa', entroMm: 4 },
        cosa: PIU_OCCHIELLI,
        volte: 20,
        ritocchi: { 'oggetto/grandezza': { posizione: [[0, 0.55], [1, 0.2]], caso: 0.04 }, 'oggetto/specchiato': DI_RADO },
      },
      {
        nome: 'gesto',
        dove: { parte: 'giro', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Gesto dritto',
        come: { continuita: 'spigolo', angolo: { fisso: -100, caso: 20 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 80 },
  },

  // --- 2 · Trifoglio: un nastro solo fa tre petali grandi, tornando ogni volta allo stesso
  // punto con un giunto a spigolo, come la punta del triangolo della foto.
  'Guida petalo 1': guida('Guida petalo 1', 13, 300, [0.1, 0.3, 1.2, 2.6, 1.2, 0.3, 0.1], 9),
  Trifoglio: {
    tipo: 'oggetto',
    nome: 'Trifoglio',
    parti: [
      { id: 'centro', oggetto: 'Seme', angolo: -35 },
      { id: 'guida 1', oggetto: 'Guida petalo 1', angolo: -35 },
      { id: 'guida 2', oggetto: 'Guida petalo 1', angolo: 85 },
      { id: 'guida 3', oggetto: 'Guida petalo 1', angolo: 205 },
    ],
    regole: [petalo(1), petalo(2), petalo(3)],
    nonSiToccano: { linee: true, margineMm: 3.5, tentativi: 80 },
  },

  // --- 3 · Pioggia: pieghe singole sparse lungo una traccia che non si vede, tutte inclinate
  // dalla stessa parte, che tengono le distanze tra loro.
  'Traccia pioggia': {
    ...lineaPiegata('Traccia pioggia', 24, 260, fasce([1.6, 1.6, 1, -0.6, -0.8])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'goccia', quante: 15, da: 0, a: 100, irregolarita: 45 }],
  },
  Pioggia: {
    tipo: 'oggetto',
    nome: 'Pioggia',
    parti: [{ id: 'traccia', oggetto: 'Traccia pioggia' }],
    regole: [
      {
        nome: 'gocce',
        dove: { parte: 'traccia', etichetta: 'goccia' },
        cosa: PIU_OCCHIELLI,
        come: { stacco: true, distanza: { fisso: 0, caso: 22 }, angolo: { fisso: -35, caso: 15 } },
        ritocchi: { 'oggetto/grandezza': { turno: [0.45, 0.7, 0.35, 0.9, 0.5], caso: 0.05 }, 'oggetto/specchiato': DI_RADO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 80 },
  },
};
