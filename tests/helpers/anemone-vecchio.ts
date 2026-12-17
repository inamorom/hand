/**
 * L'anemone della foto `23.14`, costruito solo con i pezzi base del MOTORE VECCHIO
 * (`objects.ts` + `pieces.ts`). La pagina di prova non lo usa più: disegna con la
 * grammatica unica (`src/composition/disegni`). Resta qui come caso di prova finché
 * il motore vecchio non viene tolto, insieme alle prove che lo usano.
 *
 * Non è un disegno pronto: è una libreria di oggetti (`ObjectLibrary`) fatta
 * con gli stessi pezzi che usa chiunque costruisca un oggetto in hand.
 *
 *   Puntino            una linea cortissima + una corona di aperture
 *   Viticcio           una linea sinuosa, diversa a ogni istanza
 *   Viticcio riccio    una linea che finisce con un ricciolo
 *   Anemone            Puntino + regola: "a ogni apertura della corona attacca
 *                      un viticcio scelto a caso (ogni tanto un ricciolo, ogni
 *                      tanto niente), dopo uno stacco di penna"
 *
 * Ogni numero qui sotto è un valore di partenza che le interfacce di prova
 * lasciano cambiare. Nessuno è nascosto nel motore.
 *
 * Le misure sono un'ipotesi: nella foto non c'è un righello. Sono stimate
 * dalla larghezza delle dita che tengono il foglio, che fa pensare a un foglio
 * A5 (circa 4 pixel per millimetro nella foto): viticci da 1,5 a 5 cm, anello
 * vuoto largo circa 9 mm (i viticci partono a 3,5–5,5 mm dal puntino, misurato
 * sull'ingrandimento del centro). Se il foglio è un A4, tutto va moltiplicato per 1,41.
 */

import {
  createCompositeObject,
  createPrimitiveObject,
  DEFAULT_PIECE_INK,
  DEFAULT_PIECE_PEN,
  dotSpine,
  lineThroughPoints,
  ringOpenings,
  type ObjectLibrary,
} from '../../src/core';

export const ANEMONE_ROOT_ID = 'anemone';
export const ANEMONE_RING_TAG = 'corona';

export function buildAnemoneLibrary(): ObjectLibrary {
  const puntino = createPrimitiveObject({
    id: 'puntino',
    name: 'Puntino',
    description: 'Il segno che lascia la penna quando tocca il foglio, con una corona di aperture attorno.',
    spine: dotSpine(0.5),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: 0,
    includeEntryOpening: false,
    includeExitOpening: false,
    customOpenings: ringOpenings({
      count: 20,
      tag: ANEMONE_RING_TAG,
      startDeg: 8,
      sweepDeg: 360,
      radiusMm: 0,
      continuity: 'G1',
      penUp: true,
    }),
  });

  const viticcio = createPrimitiveObject({
    id: 'viticcio',
    name: 'Viticcio',
    description: 'Una linea sinuosa che parte dal centro e si assottiglia in punta.',
    spine: lineThroughPoints([
      { x: 0, y: 0 },
      { x: 9.2, y: 1.6 },
      { x: 20.6, y: -1.4 },
      { x: 32, y: 1.7 },
    ]),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: 0,
    stationSidePattern: 'center',
    variation: {
      lengthScale: { base: 1, mode: 'random', range: 0.5, min: 0.2, max: 3 },
      bendDeg: { base: 0, mode: 'random', range: 42, min: -180, max: 180 },
      // Nella foto i viticci escono dritti e piegano da tutte e due le parti: l'onda
      // disegnata qui sopra va sempre dallo stesso lato, questa variazione la allarga,
      // la appiattisce o la specchia a ogni copia.
      sideScale: { base: 0, mode: 'random', range: 1.3, min: -5, max: 5 },
      controlPointWobbleMm: { base: 1.2, mode: 'random', range: 1.0, min: 0, max: 25 },
    },
  });

  const ricciolo = createPrimitiveObject({
    id: 'viticcio-ricciolo',
    name: 'Viticcio con ricciolo',
    description: 'Come il viticcio, ma la punta gira in un uncino aperto.',
    spine: lineThroughPoints([
      { x: 0, y: 0 },
      { x: 10, y: 1.7 },
      { x: 21, y: -1.2 },
      { x: 31, y: 0.8 },
      { x: 36.5, y: -1.8 },
      { x: 36.5, y: -7 },
      { x: 32, y: -8.4 },
      { x: 29.8, y: -5.4 },
    ]),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: 0,
    stationSidePattern: 'center',
    variation: {
      lengthScale: { base: 1, mode: 'random', range: 0.25, min: 0.2, max: 3 },
      bendDeg: { base: 0, mode: 'random', range: 20, min: -180, max: 180 },
      controlPointWobbleMm: { base: 0.7, mode: 'random', range: 0.6, min: 0, max: 25 },
    },
  });

  const anemone = createCompositeObject({
    id: ANEMONE_ROOT_ID,
    name: 'Anemone',
    description: 'Un puntino, uno stacco di penna e una corona di viticci tutti diversi.',
    nodes: [{ id: 'centro', objectId: 'puntino', label: 'Centro' }],
    rules: [
      {
        id: 'viticci',
        label: 'Viticci attorno al centro',
        targetNodeId: 'centro',
        selector: {
          mode: 'auto-populate',
          requiredTags: [ANEMONE_RING_TAG],
          parity: 'any',
          onlyUnoccupied: true,
          sourceOpeningRole: 'entry',
        },
        choice: {
          mode: 'weighted-random',
          candidates: [
            { objectId: 'viticcio', weight: 8 },
            { objectId: 'viticcio-ricciolo', weight: 0.6 },
            { objectId: null, weight: 1 },
          ],
        },
        continuity: 'G1',
        penUp: true,
        gapMm: 4.5,
      },
    ],
  });

  return {
    puntino,
    viticcio,
    'viticcio-ricciolo': ricciolo,
    [ANEMONE_ROOT_ID]: anemone,
  };
}
