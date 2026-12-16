/**
 * L'anemone della foto `23.14`, costruito solo con i pezzi base.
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
 * Le misure sono un'ipotesi: nella foto non c'è un righello, e sono stimate
 * supponendo un foglio A4 (viticci da 2 a 7 cm, anello vuoto di circa 3 mm).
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
} from '../../core';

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
      count: 18,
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
      { x: 13, y: 2.2 },
      { x: 29, y: -2.0 },
      { x: 45, y: 2.4 },
    ]),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: 0,
    stationSidePattern: 'center',
    variation: {
      lengthScale: { base: 1, mode: 'random', range: 0.5, min: 0.2, max: 3 },
      bendDeg: { base: 0, mode: 'random', range: 55, min: -180, max: 180 },
      controlPointWobbleMm: { base: 2.2, mode: 'random', range: 1.8, min: 0, max: 25 },
    },
  });

  const ricciolo = createPrimitiveObject({
    id: 'viticcio-ricciolo',
    name: 'Viticcio con ricciolo',
    description: 'Come il viticcio, ma la punta si arrotola.',
    spine: lineThroughPoints([
      { x: 0, y: 0 },
      { x: 14, y: 2.4 },
      { x: 30, y: -1.6 },
      { x: 42, y: 0.8 },
      { x: 48, y: -3 },
      { x: 45.2, y: -7.4 },
      { x: 41.2, y: -4.6 },
      { x: 44, y: -2.6 },
    ]),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: 0,
    stationSidePattern: 'center',
    variation: {
      lengthScale: { base: 1, mode: 'random', range: 0.25, min: 0.2, max: 3 },
      bendDeg: { base: 0, mode: 'random', range: 35, min: -180, max: 180 },
      controlPointWobbleMm: { base: 1.0, mode: 'random', range: 0.8, min: 0, max: 25 },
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
            { objectId: 'viticcio-ricciolo', weight: 1.2 },
            { objectId: null, weight: 0.8 },
          ],
        },
        continuity: 'G1',
        penUp: true,
        gapMm: 3,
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
