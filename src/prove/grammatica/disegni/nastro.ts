/**
 * Il nastro (foto 23.14_#2), scritto con le cinque cose.
 *
 * Una linea sola, senza mai staccare la penna: una catena di pezzi, ognuno
 * attaccato alla fine di quello prima. Ogni pezzo è la solita linea con tre
 * valori (quanto è lunga, quanto gira, dove gira). Tra un pezzo e l'altro il
 * giunto è liscio; alla punta del triangolo è uno spigolo.
 *
 * "Nastro ricalcato" porta i numeri misurati sulla foto, pezzo per pezzo
 * (scala stimata: 4,5 px per mm, da verificare con Gio). I nodi li ho messi
 * io, nei tratti più dritti tra un giro e il prossimo: Gio non li ha ancora
 * visti. Lunghezze e gradi sono ritoccati da `strumenti/aggiusta-nastro.ts`
 * perché la catena resti sul tratto della foto.
 *
 * "Nastro" è la regola come l'ha detta Gio (16/12): l'ordine delle pieghe è a
 * caso, quello che conta è che le linee si incrociano poco e tengono una
 * distanza tra loro. Le pieghe sono le sue nove, misurate sulla foto; il verso
 * è "specchiato", a caso. "Non si toccano", misurato sulle linee, tiene le
 * distanze. Una strada senza inchiostro dà la direzione: ogni piega finisce
 * vicino alla prossima tappa ("arriva a", entro 10 mm).
 */

import type { Libreria } from '../tipi';
import { fasce, lineaPiegata } from './pezzi';

const RICALCO = [
  'Occhiello 1',
  'Occhiello 2',
  'Occhiello 3',
  'Occhiello 4',
  'Gomito 5',
  'Gomito 6',
  'Gomito 7',
  'Gomito 8',
  'Occhiello 9',
  'Coda',
].map((n) => `${n} (ricalco)`);

export const NASTRO: Libreria = {
  // --- Ricalco: i pezzi misurati sulla foto, nell'ordine in cui la penna li fa.
  'Ingresso (ricalco)': lineaPiegata(
    'Ingresso (ricalco)',
    5,
    46,
    fasce([0.25, 0.46, 0.52, 0.52, -0.11, 1.28, 0.99, 0.81, 1.28, 1.07, -0.02, 0.99, 0.84, 0.78, 1.24, 0.9, 1.9, 0.59, 2.16, 3.54, 1.9, -0.41, 1.3, 0.13]),
  ),
  'Occhiello 1 (ricalco)': lineaPiegata(
    'Occhiello 1 (ricalco)',
    8.49,
    301,
    fasce([0.2, 0.51, 0.75, 0.49, 0.19, 0.75, 1.33, 2.54, 2.09, 1.75, 1.8, 1.32, 0.93, 0.8, 0.56, 1.38, 1.81, 1.41, 0.9, 0.62, 0.75, 0.37, 0.59, -0.17]),
  ),
  'Occhiello 2 (ricalco)': lineaPiegata(
    'Occhiello 2 (ricalco)',
    10.97,
    -322,
    fasce([0.28, 0.2, 0.65, 1.41, 3.07, 2.26, 1.43, 1.08, 0.41, 0.33, 0.25, 0.42, 0.28, 0.44, 0.61, 0.98, 1.17, 4.66, 2.04, 0.83, 0.58, 0.22, 0.12, 0.3]),
  ),
  'Occhiello 3 (ricalco)': lineaPiegata(
    'Occhiello 3 (ricalco)',
    14.54,
    -417,
    fasce([-0.4, 0.1, 0.4, 0.81, 2.04, 2.2, 1.11, 0.02, 0.93, 0.02, 0.57, 0.53, 1.18, 1.24, 1.63, 1.98, 1.54, 0.5, 1.48, 2.37, 1.4, 1.06, 0.48, 0]),
  ),
  'Occhiello 4 (ricalco)': lineaPiegata(
    'Occhiello 4 (ricalco)',
    8.3,
    -329,
    fasce([0.41, 0.09, 0.33, 0.35, -0.1, 0.84, 2.83, 2.53, 0.92, 0.36, 1.05, 1.36, 3.22, 1.22, -0.16, -0.4, -0.05, 0.93, 2.72, 2.57, 0.61, 0.32, -0.3, 0.33]),
  ),
  'Gomito 5 (ricalco)': lineaPiegata(
    'Gomito 5 (ricalco)',
    5.24,
    -204,
    fasce([0.02, 0.33, -0.08, 0.5, 0.24, 0.48, 1.16, 2.52, 1.99, 0.79, 0.22, -0.03, -0.02, 0.58, 1.97, 5.49, 2.9, 1.83, 1.49, 0.65, 0.34, 0.09, -0.13, -0.14]),
  ),
  'Gomito 6 (ricalco)': lineaPiegata(
    'Gomito 6 (ricalco)',
    8.66,
    425,
    fasce([0.13, 0.52, 1.11, 3.19, 0.78, 0.09, 0.2, 0.36, 0.37, 1.54, 2.44, 1.02, 0.27, 0.37, 0.13, 0.7, 1.3, 2.51, 3.22, 2.76, 0.64, -0.21, -0.11, 0.01]),
  ),
  'Gomito 7 (ricalco)': lineaPiegata(
    'Gomito 7 (ricalco)',
    7.22,
    224,
    fasce([0.24, 0, 0.05, 0.62, 1.39, 4.72, 2.78, 0.9, 0.43, -0.12, -0.09, 0.54, 4.55, 3.26, 1.28, 0.35, -0.25, -0.12, -0.19, 0.17, -0.42, -0.21, 1.19, 0.1]),
  ),
  'Gomito 8 (ricalco)': lineaPiegata(
    'Gomito 8 (ricalco)',
    6.04,
    198,
    fasce([-0.01, 0.03, 0.66, 0.43, 0.32, -0.48, -0.37, 0.93, 4.84, 3.99, 1.13, 0.76, -0.42, -0.21, 0.1, 0.55, 0.57, 1.01, 3.46, 2.15, 0.81, 0.44, -0.24, 0.08]),
  ),
  'Occhiello 9 (ricalco)': lineaPiegata(
    'Occhiello 9 (ricalco)',
    9.86,
    -522,
    fasce([0.12, 0.47, 0.62, 1.29, 1.79, 1.13, 0.54, 0.31, 0.62, 0.99, 0.68, 1.11, 1.6, 1.58, 1.61, 1.23, 1.87, 1.58, 0.56, 0.36, 0.74, 1.03, 1.47, 0.69]),
  ),
  'Coda (ricalco)': lineaPiegata(
    'Coda (ricalco)',
    3.89,
    27,
    fasce([-2.13, -2.48, -0.29, -0.67, -1.13, -0.43, 0.08, -0.81, -0.49, 0.28, 0.67, 0.14, 1.29, 0.95, 0.43, -0.06, 0.99, 1.17, 1.19, 0.8, 0.74, 0.85, 1.44, 4.47]),
  ),

  'Nastro ricalcato': {
    tipo: 'oggetto',
    nome: 'Nastro ricalcato',
    parti: [{ id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 27.1 }],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        cosa: { turno: RICALCO },
        volte: RICALCO.length,
        come: {
          // Tutti lisci; all'ottavo nodo la linea fa la punta e torna indietro.
          continuita: {
            turno: ['liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'liscio', 'spigolo', 'liscio', 'liscio'],
          },
          angolo: { turno: [0, 0, 0, 0, 0, 0, 0, 143, 0, 0] },
        },
      },
    ],
  },

  // --- Regola, come l'ha detta Gio: l'ordine delle pieghe è a caso; quello che conta è
  // che le linee si incrociano poco e tengono una distanza tra loro.
  // La strada: una linea di costruzione, senza inchiostro. Dice da che parte va il
  // nastro; le sue aperture sono le tappe verso cui va una piega dopo l'altra.
  Strada: {
    ...lineaPiegata('Strada', 12.5, 0, fasce([1, 0.4, -0.6, -1, 0.2, 1, 0.6])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 9, da: 11, a: 100, irregolarita: 40 }],
  },

  Nastro: {
    tipo: 'oggetto',
    nome: 'Nastro',
    parti: [
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 27.1 },
      { id: 'strada', oggetto: 'Strada', x: 33.6, y: 34.8, angolo: -8 },
    ],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        // Ogni piega finisce vicino alla prossima tappa della strada: così il nastro avanza.
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 10 },
        // L'ordine delle pieghe è a caso: le pieghe sono le sue, misurate sulla foto.
        cosa: { caso: RICALCO.slice(0, 9).map((n): [string, number] => [n, 1]) },
        volte: 9,
        // Quasi sempre la linea passa liscia; ogni tanto fa la punta e torna indietro, come
        // al triangolo della foto (143°). L'angolo vale solo quando il giunto è a spigolo.
        come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
        ritocchi: {
          'oggetto/grandezza': { fisso: 1, caso: 0.15 },
          // Il verso del giro è a caso.
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'coda',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        // Anche la coda cerca il suo spazio: gira un po' di più o di meno, da una parte o dall'altra.
        ritocchi: {
          'passaggi/piega/gradi': { fisso: 27, caso: 50 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    // Le linee tengono le distanze: ogni giro prova più volte e resta quello che passa meno vicino agli altri.
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 12 },
  },
};
