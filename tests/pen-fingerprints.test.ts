/**
 * Rete di sicurezza del filone "Tratto".
 *
 * Per ognuna delle 30 penne si disegnano 4 tratti di prova fissi (retta, esse,
 * occhiello, gomiti) con seed fisso e si calcola l'impronta di tutto ciò che il
 * motore produce: contorni vettoriali, bordi, cinematica e i pixel dei layer raster.
 *
 * Se un refactor del motore cambia anche un solo pixel di una penna, questo test
 * fallisce e dice quale penna e quale tratto. Se il cambiamento è voluto (per
 * esempio la correzione di un difetto visibile): `npm run test:update`, e nella PR
 * si allegano i PNG prima/dopo fatti con `node tools/render/render.mjs`.
 *
 * Gli stessi tratti si possono guardare a 1× e 4× con tools/render (regola 5:
 * i numeri da soli non bastano per i tratti).
 */
import { describe, expect, it } from 'vitest';

import type { EvaluatedStroke } from '../src/core/types';
import { PEN_STRATEGY_ORDER, evaluateStrokeGeometry } from '../src/pen';
import { fingerprint } from './helpers/fingerprint';
import { TEST_SPINE_NAMES, makeTestStroke } from './helpers/penTestStrokes';

/** Risoluzione raster fissa della rete di sicurezza (px per mm). */
const RASTER_PX_PER_MM = 10;

/** `stats.computeMs` è un tempo misurato: cambia a ogni esecuzione e resta fuori. */
function withoutTiming(ev: EvaluatedStroke) {
  const { computeMs, ...stats } = ev.stats;
  void computeMs;
  return { ...ev, stats };
}

function summarize(ev: EvaluatedStroke) {
  return {
    uscita: ev.outputKind,
    contorni: ev.contours.length,
    layerRaster: ev.rasterLayers.map((l) => `${l.kind} ${l.widthPx}×${l.heightPx}`),
    improntaVettore: fingerprint({
      contours: ev.contours,
      leftEdge: ev.leftEdge,
      rightEdge: ev.rightEdge,
      foldClamps: ev.foldClamps,
    }),
    improntaRaster: fingerprint(ev.rasterLayers),
    improntaTutto: fingerprint(withoutTiming(ev)),
  };
}

describe('Impronte delle 30 penne (uscita dei motori del tratto)', () => {
  it('copre tutte le penne del registro', () => {
    expect(PEN_STRATEGY_ORDER.length).toBe(30);
  });

  for (const penId of PEN_STRATEGY_ORDER) {
    for (const spineName of TEST_SPINE_NAMES) {
      it(`${penId} · ${spineName}: il tratto non è cambiato`, () => {
        const ev = evaluateStrokeGeometry(makeTestStroke(penId, spineName), undefined, {
          rasterPxPerMm: RASTER_PX_PER_MM,
        });
        expect(ev.contours.length + ev.rasterLayers.length).toBeGreaterThan(0);
        expect(summarize(ev)).toMatchSnapshot();
      });
    }

    it(`${penId}: stesso seed, stesso tratto`, () => {
      const run = () =>
        fingerprint(
          withoutTiming(
            evaluateStrokeGeometry(makeTestStroke(penId, 'esse'), undefined, {
              rasterPxPerMm: RASTER_PX_PER_MM,
            }),
          ),
        );
      expect(run()).toBe(run());
    });
  }
});
