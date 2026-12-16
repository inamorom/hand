/**
 * Rete di sicurezza del filone "editor dei segni / compositore".
 *
 * Per ognuna delle scene preset si calcola l'impronta della sua GEOMETRIA
 * (le spine, la continuità, gli envelope, i seed: cioè gli `Stroke` che il
 * compositore consegna alle penne). Non dipende da come le penne disegnano:
 * quello lo coprono le impronte dei motori nel filone del tratto.
 *
 * Se un refactor del compositore cambia anche di poco una scena, questo test
 * fallisce e dice quale. Se il cambiamento è voluto: `npm run test:update`
 * e il perché nella PR.
 */
import { describe, expect, it } from 'vitest';

import { buildPresetScene, PRESET_SCENE_IDS } from '../src/composition/presets';
import type { CompositionScene } from '../src/core/types';
import { fingerprint } from './helpers/fingerprint';

function summarizeScene(scene: CompositionScene) {
  const segments = scene.strokes.reduce((sum, s) => sum + s.spine.length, 0);
  const pens = [...new Set(scene.strokes.map((s) => s.penId))].sort();
  return {
    tratti: scene.strokes.length,
    segmenti: segments,
    stacchiDiPenna: scene.strokes.filter((s) => s.penUpBefore).length,
    penne: pens.length,
    teste: scene.headBounds?.length ?? 0,
    // Solo le curve: dove passa la linea.
    improntaSpine: fingerprint(scene.strokes.map((s) => s.spine)),
    // Tutto ciò che il compositore consegna alle penne (contratto `Stroke`).
    improntaTratti: fingerprint(scene.strokes),
    // La scena intera: tratti, socket, punti di divisione, teste, metadati.
    improntaScena: fingerprint(scene),
  };
}

describe('Impronte delle scene preset (geometria del compositore)', () => {
  it('copre tutte le scene del catalogo', () => {
    expect(PRESET_SCENE_IDS.length).toBe(10);
  });

  for (const id of PRESET_SCENE_IDS) {
    it(`${id}: la geometria non è cambiata`, () => {
      const scene = buildPresetScene(id);
      expect(scene.strokes.length).toBeGreaterThan(0);
      expect(summarizeScene(scene)).toMatchSnapshot();
    });

    it(`${id}: due costruzioni con lo stesso seed sono identiche`, () => {
      const a = fingerprint(buildPresetScene(id));
      const b = fingerprint(buildPresetScene(id));
      expect(a).toBe(b);
    });
  }
});

describe('fingerprint (helper condiviso)', () => {
  it('non dipende dall’ordine delle chiavi e ignora i campi undefined', () => {
    expect(fingerprint({ a: 1, b: [1, 2] })).toBe(fingerprint({ b: [1, 2], a: 1, c: undefined }));
  });

  it('assorbe il rumore numerico sotto la soglia e vede le differenze vere', () => {
    expect(fingerprint({ x: 0.1 + 0.2 })).toBe(fingerprint({ x: 0.3 }));
    expect(fingerprint({ x: 0.3 })).not.toBe(fingerprint({ x: 0.3001 }));
    expect(fingerprint(-0)).toBe(fingerprint(0));
  });

  it('distingue i typed array per tipo e contenuto', () => {
    const a = new Uint8Array([1, 2, 3]);
    expect(fingerprint(a)).toBe(fingerprint(new Uint8Array([1, 2, 3])));
    expect(fingerprint(a)).not.toBe(fingerprint(new Uint8Array([1, 2, 4])));
    expect(fingerprint(a)).not.toBe(fingerprint([1, 2, 3]));
    expect(fingerprint(new Float32Array([0.5]))).not.toBe(fingerprint(new Float64Array([0.5])));
  });

  it('distingue array, stringhe e numeri che si scrivono uguale', () => {
    expect(fingerprint('1')).not.toBe(fingerprint(1));
    expect(fingerprint(['ab', 'c'])).not.toBe(fingerprint(['a', 'bc']));
    expect(fingerprint([])).not.toBe(fingerprint({}));
  });
});
