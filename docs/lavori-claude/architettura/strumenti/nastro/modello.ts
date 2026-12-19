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
/*RIGHE*/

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
          angolo: { turno: [0, 0, 0, 0, 0, 0, 0, /*ANG*/, 0, 0] },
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
