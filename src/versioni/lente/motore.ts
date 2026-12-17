/**
 * Adattatore minimo dei motori di hand per una versione dell'interfaccia (copiabile in
 * src/versioni/<nome>/motore.ts sostituendo '../../' con '../../').
 * Verificato con tsc (strict) e nel browser (bench-web.mjs).
 */
import { grammatica as G, generateCurve, getCurveGenerator, listCurveGenerators } from '../../core';
import type { CompositionScene, EvaluatedStroke, PaperConfig, PenParams, PenStrategyId, Stroke } from '../../core';
import '../../core/spineRules'; // registra 7 spine pure di PR 8 nel registro delle curve
import '../../core/spineChains'; // registra 'derivative-graph-chain'
import { DISEGNI } from '../../composition/disegni';
import { mappa, scheda, type Selezione } from '../../prove/modello';
import { PEN_PRESETS, PEN_STRATEGY_ORDER, evaluateScene, renderSceneToCanvas, sceneToSvg } from '../../pen';

export { G, DISEGNI, scheda, mappa, listCurveGenerators, getCurveGenerator, generateCurve, PEN_STRATEGY_ORDER, PEN_PRESETS };
export type { Selezione };

/** Libreria + radice + seme → Risultato (strokes, tratti, aperture, giunti, problemi, valori). */
export function valuta(lib: G.Libreria, radice: string, seme: string, penna?: PenStrategyId): G.Risultato {
  return G.valuta(lib, radice, { seme, penna, spiega: true });
}

/** Il ponte che oggi manca: Stroke[] → CompositionScene (boundsMm in mm, y in su). */
export function scenaDa(strokes: Stroke[], id = 'hand'): CompositionScene {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const b of s.spine) for (const p of [b.p0, b.p1, b.p2, b.p3]) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 10; }
  return { id, title: id, subtitle: '', boundsMm: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, strokes };
}

export interface Carta { paper: Partial<PaperConfig>; sheetTone: 'white' | 'cotton' | 'bristol' | 'kraft' | 'slate'; monocromo: boolean }
export const CARTA_DI_PARTENZA: Carta = { paper: { kind: 'cold-press' }, sheetTone: 'white', monocromo: true };

/** Penna su tutti i tratti (undefined = la penna di ogni linea) → EvaluatedStroke[]. Senza DOM: va anche in un Worker. */
export function inchiostra(scene: CompositionScene, carta = CARTA_DI_PARTENZA, penna?: PenStrategyId, ritocchi?: Partial<PenParams>, pxPerMm = 8): EvaluatedStroke[] {
  return evaluateScene(scene, penna, ritocchi, {
    rasterPxPerMm: Math.min(48, Math.max(14, pxPerMm)),
    paperConfig: carta.paper,
    monochromeBlack: carta.monocromo,
  });
}

/** Disegna su una tela (zoom/pan in mm). Disegna sempre anche cornice e griglia di 10 mm. */
export function disegna(canvas: HTMLCanvasElement, scene: CompositionScene, ev: EvaluatedStroke[], carta = CARTA_DI_PARTENZA, camera?: { zoom: number; panXMm: number; panYMm: number }): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  renderSceneToCanvas(ctx, scene, ev, { widthPx: canvas.clientWidth || canvas.width, heightPx: canvas.clientHeight || canvas.height, sheetTone: carta.sheetTone, paperConfig: carta.paper, camera });
}

export function svg(scene: CompositionScene, ev: EvaluatedStroke[]): string {
  return sceneToSvg(scene, ev, { background: '#FFFFFF', paddingMm: 6 });
}
