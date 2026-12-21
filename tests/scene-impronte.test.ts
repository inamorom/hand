/**
 * Impronte dei disegni del foglio (`scenePopulation`).
 *
 * Registrate sul motore com'era PRIMA delle riparazioni del gruppo D: dicono
 * che i sette esempi e le aree mai toccate a mano restano identici.
 */
import { describe, expect, it } from 'vitest';
import {
  createBlankSceneSpec,
  createDefaultSpatialField,
  createDefaultSpawnZone,
  listScenePopulationPresets,
  solveScenePopulation,
  type ScenePopulationSpec,
  type SpawnDistributionLaw,
  type SpawnZoneShape,
} from '../src/core';
import { fingerprint } from './helpers/fingerprint';

const geometria = (spec: ScenePopulationSpec): unknown => {
  const s = solveScenePopulation(spec);
  return {
    elementi: s.elements.map((e) => [
      e.instanceId,
      e.archetypeId,
      e.anchorPos,
      e.finalHeadPos,
      e.finalHeadAngleRad,
      e.parts.map((p) => p.spines),
    ]),
    terreni: s.zones.map((z) => z.groundRibbonSpines),
  };
};

const FORME: SpawnZoneShape[] = ['line', 'band', 'rect', 'ellipse', 'arc-curve', 'cluster'];
const LEGGI: SpawnDistributionLaw[] = [
  'poisson',
  'even',
  'jittered',
  'cluster-burst',
  'gradient-density',
  'chain-walk',
];

describe('impronte del foglio', () => {
  for (const spec of listScenePopulationPresets()) {
    it(`esempio ${spec.id}`, () => {
      expect(fingerprint(geometria(spec), { decimals: 4 })).toMatchSnapshot();
    });
  }

  it('aree mai toccate a mano: 6 forme per 6 leggi', () => {
    for (const forma of FORME) {
      for (const legge of LEGGI) {
        const spec = createBlankSceneSpec({ format: 'a3' }, { seed: `${forma}-${legge}` });
        spec.zones = [{ ...createDefaultSpawnZone(forma, 0), distribution: legge, count: 9, jitter: 0.4 }];
        // Un grafico di densità lungo l'area, com'era già letto prima.
        spec.spatialFields = [createDefaultSpatialField('density', 'along-zone')];
        expect(fingerprint(geometria(spec), { decimals: 4 })).toMatchSnapshot(`${forma} ${legge}`);
      }
    }
  });
});
