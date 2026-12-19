/**
 * Rete di impronte del modello degli oggetti (`src/core/objects.ts`).
 *
 * Serve a un lavoro preciso: riordinare il modello (un solo modo di scrivere
 * un valore, un solo giunto, un solo gruppo di aperture) dimostrando che i
 * disegni di oggi restano identici. Ogni caso qui sotto usa una capacità del
 * motore (punti lungo la linea e lati, scelta delle aperture, scelta
 * dell'oggetto, variazione tra le copie, giunti, annidamento, comportamenti)
 * e ne registra l'impronta su più semi.
 *
 * Se un'impronta cambia, il disegno è cambiato: o è un errore, o è voluto e
 * allora si rigenera con `npm run test:update` e si spiega nella PR.
 */
import { describe, expect, it } from 'vitest';
import {
  createCompositeObject,
  createDefaultObjectLibrary,
  createPrimitiveObject,
  evaluateObject,
  type CompositeAttachmentRule,
  type CubicBezier,
  type EvaluatedConnection,
  type EvaluatedOpening,
  type InstanceVariationParams,
  type ObjectLibrary,
  type Stroke,
} from '../src/core';
import { createDefaultEnvelope } from '../src/core/envelopes';
import { fingerprint } from './helpers/fingerprint';

const SEMI = ['a', 'b', 'c'];

/** Una linea a S lunga circa 40 mm, che sale. */
const SPINA_STELO: CubicBezier[] = [
  { p0: { x: 0, y: 0 }, p1: { x: -3, y: 7 }, p2: { x: -1.5, y: 14 }, p3: { x: 0, y: 20 } },
  { p0: { x: 0, y: 20 }, p1: { x: 1.5, y: 26 }, p2: { x: 3, y: 33 }, p3: { x: 0, y: 40 } },
];
/** Una linea corta e curva, circa 14 mm. */
const SPINA_RAMO: CubicBezier[] = [
  { p0: { x: 0, y: 0 }, p1: { x: 2, y: 4 }, p2: { x: 5, y: 8 }, p3: { x: 4, y: 13 } },
];
/** Un uncino, circa 9 mm. */
const SPINA_UNCINO: CubicBezier[] = [
  { p0: { x: 0, y: 0 }, p1: { x: 0, y: 4 }, p2: { x: 4, y: 6 }, p3: { x: 5, y: 2 } },
];

function libreriaBase(): ObjectLibrary {
  const lib: ObjectLibrary = {};
  const stelo = createPrimitiveObject({
    id: 'stelo',
    name: 'Stelo',
    spine: SPINA_STELO,
    divisionCount: 5,
    divisionMarginStart: 0.1,
    divisionMarginEnd: 0.2,
    stationSidePattern: 'alternate-lr',
    stationAngleOffsetDeg: 35,
    stationTags: ['ramo'],
    exitTags: ['cima'],
  });
  const ramo = createPrimitiveObject({ id: 'ramo', name: 'Ramo', spine: SPINA_RAMO, divisionCount: 2 });
  const uncino = createPrimitiveObject({ id: 'uncino', name: 'Uncino', spine: SPINA_UNCINO, divisionCount: 0 });
  lib[stelo.id] = stelo;
  lib[ramo.id] = ramo;
  lib[uncino.id] = uncino;
  return lib;
}

type Regola = Omit<CompositeAttachmentRule, 'id' | 'targetNodeId'> & { id?: string; targetNodeId?: string };

/** Un oggetto "Stelo + regole" dentro la libreria di base. */
function conRegole(id: string, regole: Regola[], cambia?: (lib: ObjectLibrary) => void): ObjectLibrary {
  const lib = libreriaBase();
  cambia?.(lib);
  const ogg = createCompositeObject({
    id,
    name: id,
    nodes: [{ id: 'base', objectId: 'stelo' }],
    rules: regole.map((r, i) => ({ id: `r${i + 1}`, targetNodeId: 'base', ...r })),
  });
  lib[ogg.id] = ogg;
  return lib;
}

function variazione(parziale: Partial<InstanceVariationParams>): Partial<InstanceVariationParams> {
  return parziale;
}

const AUTO = { mode: 'auto-populate' as const };

/** I casi: nome, libreria, oggetto da valutare. */
const CASI: Array<{ nome: string; lib: () => ObjectLibrary; radice: string }> = [
  ...['obj-A', 'obj-B', 'obj-C', 'obj-D'].map((radice) => ({
    nome: `libreria di partenza · ${radice}`,
    lib: createDefaultObjectLibrary,
    radice,
  })),
  {
    nome: 'aperture · punti lungo la linea a lati alterni, tutte le etichette "ramo"',
    lib: () => conRegole('o', [{ childObjectId: 'ramo', selector: { ...AUTO, requiredTags: ['ramo'] } }]),
    radice: 'o',
  },
  {
    nome: 'regola · solo le dispari',
    lib: () => conRegole('o', [{ childObjectId: 'ramo', selector: { ...AUTO, parity: 'odd' } }]),
    radice: 'o',
  },
  {
    nome: 'regola · solo le pari, attaccate per la fine',
    lib: () =>
      conRegole('o', [
        { childObjectId: 'ramo', selector: { ...AUTO, parity: 'even', sourceOpeningRole: 'exit' }, sourceOpeningRole: 'exit' },
      ]),
    radice: 'o',
  },
  {
    nome: 'regola · elenco di numeri 1, 3, 6',
    lib: () => conRegole('o', [{ childObjectId: 'ramo', selector: { ...AUTO, indexList: [1, 3, 6] } }]),
    radice: 'o',
  },
  {
    nome: 'regola · solo le interne, solo a sinistra',
    lib: () =>
      conRegole('o', [{ childObjectId: 'ramo', selector: { ...AUTO, positionFilter: 'interior', sideFilter: 'left' } }]),
    radice: 'o',
  },
  {
    nome: 'regola · solo la fine (ruolo), poi le libere rimaste',
    lib: () =>
      conRegole('o', [
        { childObjectId: 'uncino', selector: { ...AUTO, roleFilter: 'exit' } },
        { childObjectId: 'ramo', selector: { ...AUTO, requiredTags: ['ramo'], onlyUnoccupied: true } },
      ]),
    radice: 'o',
  },
  {
    nome: 'scelta · a caso con pesi, anche "niente"',
    lib: () =>
      conRegole('o', [
        {
          selector: { ...AUTO, requiredTags: ['ramo'] },
          choice: {
            mode: 'weighted-random',
            candidates: [
              { objectId: 'ramo', weight: 5 },
              { objectId: 'uncino', weight: 2 },
              { objectId: null, weight: 2 },
            ],
          },
        },
      ]),
    radice: 'o',
  },
  {
    nome: 'scelta · a turno',
    lib: () =>
      conRegole('o', [
        {
          selector: { ...AUTO, requiredTags: ['ramo'] },
          choice: {
            mode: 'cycle',
            candidates: [
              { objectId: 'ramo', weight: 1 },
              { objectId: 'uncino', weight: 1 },
            ],
          },
        },
      ]),
    radice: 'o',
  },
  {
    nome: 'scelta · per posizione lungo la linea',
    lib: () =>
      conRegole('o', [
        {
          selector: { ...AUTO, requiredTags: ['ramo'] },
          choice: {
            mode: 'by-progress',
            candidates: [
              { objectId: 'ramo', weight: 1, minU: 0, maxU: 0.5 },
              { objectId: 'uncino', weight: 1, minU: 0.5, maxU: 1 },
            ],
          },
        },
      ]),
    radice: 'o',
  },
  {
    nome: 'variazione · a caso su lunghezza, piega, lato, tremolio, spessore (sulla regola)',
    lib: () =>
      conRegole('o', [
        {
          childObjectId: 'ramo',
          selector: { ...AUTO, requiredTags: ['ramo'] },
          variation: variazione({
            lengthScale: { base: 1, mode: 'random', range: 0.4 },
            bendDeg: { base: 0, mode: 'random', range: 30 },
            sideScale: { base: 1, mode: 'random', range: 1.2 },
            controlPointWobbleMm: { base: 0.6, mode: 'random', range: 0.4 },
            wobbleNormalMm: { base: 0.1, mode: 'random', range: 0.05 },
            widthScale: { base: 1, mode: 'random', range: 0.3 },
          }),
        },
      ]),
    radice: 'o',
  },
  {
    nome: 'variazione · un po’ di più a ogni copia, e grandezza scelta a mano',
    lib: () =>
      conRegole('o', [
        {
          childObjectId: 'ramo',
          selector: { ...AUTO, requiredTags: ['ramo'] },
          variation: variazione({
            lengthScale: { base: 0.6, mode: 'progression', step: 0.15 },
            bendDeg: { base: -20, mode: 'progression', step: 10 },
            scale: { base: 0.8, mode: 'fixed' },
          }),
        },
      ]),
    radice: 'o',
  },
  {
    nome: 'variazione · sull’oggetto stesso, la regola ne sostituisce una voce',
    lib: () =>
      conRegole(
        'o',
        [
          {
            childObjectId: 'ramo',
            selector: { ...AUTO, requiredTags: ['ramo'] },
            variation: variazione({ bendDeg: { base: 15, mode: 'fixed' } }),
          },
        ],
        (lib) => {
          const ramo = lib.ramo;
          lib.ramo = {
            ...ramo,
            variation: {
              ...ramo.variation,
              lengthScale: { base: 1, mode: 'random', range: 0.5 },
              bendDeg: { base: 0, mode: 'random', range: 40 },
            },
          };
        },
      ),
    radice: 'o',
  },
  ...(['G0', 'G1', 'C1', 'G2'] as const).map((continuity) => ({
    nome: `giunto · ${continuity}, con un angolo di 25°`,
    lib: () =>
      conRegole('o', [
        { childObjectId: 'ramo', selector: { ...AUTO, requiredTags: ['ramo'] }, continuity, angleOffsetDeg: 25 },
        { childObjectId: 'uncino', selector: { ...AUTO, roleFilter: 'exit' as const }, continuity },
      ]),
    radice: 'o',
  })),
  {
    nome: 'giunto · stacco di penna con 3 mm di spazio vuoto',
    lib: () =>
      conRegole('o', [
        { childObjectId: 'ramo', selector: { ...AUTO, requiredTags: ['ramo'] }, penUp: true, gapMm: 3 },
      ]),
    radice: 'o',
  },
  {
    nome: 'giunto · spazio di 4 mm con il raccordo disegnato',
    lib: () =>
      conRegole('o', [
        { childObjectId: 'uncino', selector: { ...AUTO, roleFilter: 'exit' }, gapMm: 4, useFairBridge: true },
      ]),
    radice: 'o',
  },
  {
    nome: 'giunto · continuità dei valori (spessore) attraverso il giunto',
    lib: () =>
      conRegole(
        'o',
        [
          {
            childObjectId: 'uncino',
            selector: { ...AUTO, roleFilter: 'exit' },
            continuity: 'G1',
            channelContinuity: { width: 'C1' },
          },
        ],
        (lib) => {
          const nodi: Record<string, Array<{ u: number; v: number }>> = {
            stelo: [{ u: 0, v: 0.7 }, { u: 0.5, v: 1.5 }, { u: 1, v: 1.2 }],
            uncino: [{ u: 0, v: 0.5 }, { u: 0.5, v: 1.1 }, { u: 1, v: 0.8 }],
          };
          for (const id of Object.keys(nodi)) {
            const def = lib[id];
            if (def.kind !== 'primitive') continue;
            lib[id] = {
              ...def,
              envelopes: { channels: { width: { ...createDefaultEnvelope('width', 'manual'), knots: nodi[id] } } },
            };
          }
        },
      ),
    radice: 'o',
  },
  {
    nome: 'annidamento · un oggetto fatto di oggetti, tre livelli, 1:1',
    lib: () => {
      const lib = conRegole('ramoso', [{ childObjectId: 'ramo', selector: { ...AUTO, parity: 'even' } }]);
      const doppio = createCompositeObject({
        id: 'doppio',
        name: 'Doppio',
        nodes: [
          { id: 'A1', objectId: 'ramoso' },
          {
            id: 'A2',
            objectId: 'ramoso',
            attachTo: { targetNodeId: 'A1', targetOpeningRole: 'exit', sourceOpeningRole: 'entry', continuity: 'G1' },
          },
        ],
      });
      lib[doppio.id] = doppio;
      const triplo = createCompositeObject({
        id: 'triplo',
        name: 'Triplo',
        nodes: [{ id: 'base', objectId: 'doppio' }],
        rules: [{ id: 'r1', targetNodeId: '*', childObjectId: 'uncino', selector: { ...AUTO, onlyUnoccupied: true, parity: 'odd' } }],
      });
      lib[triplo.id] = triplo;
      return lib;
    },
    radice: 'triplo',
  },
  {
    nome: 'comportamenti · piega verso un lato e taglio a metà sui rami',
    lib: () =>
      conRegole('o', [{ childObjectId: 'ramo', selector: { ...AUTO, requiredTags: ['ramo'] } }], (lib) => {
        const ramo = lib.ramo;
        if (ramo.kind !== 'primitive') return;
        lib.ramo = {
          ...ramo,
          behaviors: [
            { id: 't1', behaviorId: 'tropism-vector', enabled: true, params: { angleDeg: 90, strength: 0.65 } },
            { id: 'c1', behaviorId: 'curve-transform', enabled: true, params: { uEnd: 0.7 } },
          ],
        };
      }),
    radice: 'o',
  },
];

function riassuntoTratto(s: Stroke) {
  return {
    spina: s.spine,
    verso: s.direction,
    penna: s.penId,
    colore: s.inkColor,
    stacco: s.penUpBefore ?? false,
    tremolio: s.wobble ?? null,
    spessore: s.widthProfile ?? null,
    grafici: s.envelopes ?? null,
    raccordi: s.solvedEnvelopeSplines ?? null,
  };
}
function riassuntoGiunto(c: EvaluatedConnection) {
  return {
    apertura: c.targetOpeningIndex,
    capo: c.sourceOpeningRole,
    continuita: c.continuity,
    valori: c.channelContinuity ?? null,
    stacco: c.penUp,
    angolo: c.angleOffsetDeg,
    pos: c.pos,
    spazio: c.posGapMm,
    piega: c.tangentAngleDeg,
  };
}
function riassuntoApertura(o: EvaluatedOpening) {
  return {
    n: o.index,
    ruolo: o.role,
    lato: o.side,
    etichette: o.tags,
    pos: o.pos,
    tangente: o.tangent,
    occupata: o.occupied,
  };
}

describe('Rete di impronte del modello degli oggetti', () => {
  for (const caso of CASI) {
    it(caso.nome, () => {
      const impronte = SEMI.map((seme) => {
        const res = evaluateObject(caso.lib(), caso.radice, { seed: seme });
        expect(res.warnings).toEqual([]);
        expect(res.strokes.length).toBeGreaterThan(0);
        return {
          seme,
          tratti: res.strokes.length,
          giunti: res.connections.length,
          aperture: res.openings.length,
          disegno: fingerprint(res.strokes.map(riassuntoTratto)),
          attacchi: fingerprint(res.connections.map(riassuntoGiunto)),
          libere: fingerprint(res.openings.map(riassuntoApertura)),
        };
      });
      expect(impronte).toMatchSnapshot();
    });
  }

  it('i casi coprono davvero cose diverse: nessuna impronta è doppia per sbaglio', () => {
    const viste = new Map<string, string>();
    const uguali: string[] = [];
    for (const caso of CASI) {
      const res = evaluateObject(caso.lib(), caso.radice, { seed: 'a' });
      const f = fingerprint(res.strokes.map(riassuntoTratto));
      const prima = viste.get(f);
      if (prima) uguali.push(`${prima} = ${caso.nome}`);
      viste.set(f, caso.nome);
    }
    expect(uguali).toEqual([]);
  });
});
