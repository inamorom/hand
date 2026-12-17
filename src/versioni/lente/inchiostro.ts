/**
 * L'inchiostro vero: i tratti visibili passati per la penna scelta fra le 30
 * e per la carta, disegnati con il renderer vero (`src/pen/renderer.ts`) su una
 * tela grande quanto la finestra. Si ricalcolano solo i tratti cambiati; le
 * penne fisiche lente si ricalcolano quando la lente si ferma.
 */

import type { CompositionScene, EvaluatedStroke, PaperKind, PaperSheetTone, PenStrategyId, Stroke } from '../../core';
import { evaluateScene, renderSceneToCanvas } from '../../pen';
import type { Disposto } from './scena';

export interface Carta {
  kind: PaperKind;
  tono: PaperSheetTone;
}

interface Voce {
  src: Stroke;
  ev: EvaluatedStroke;
  stroke: Stroke;
}

const cache = new Map<string, Voce>();

function spostato(st: Stroke, dx: number, dy: number, id: string): Stroke {
  const sp = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
  return { ...st, id, spine: st.spine.map((b) => ({ p0: sp(b.p0), p1: sp(b.p1), p2: sp(b.p2), p3: sp(b.p3) })) };
}

function boxStroke(st: Stroke): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of st.spine)
    for (const p of [b.p0, b.p1, b.p2, b.p3]) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  return { x0, y0, x1, y1 };
}

export interface Rendita {
  ms: number;
  tratti: number;
}

/**
 * Disegna sulla tela i tratti che cadono nel rettangolo `vista` (mm, y in su).
 * `penna`: se c'è vince su tutte le linee che non hanno una penna loro.
 */
export function inchiostra(
  canvas: HTMLCanvasElement,
  disposti: Disposto[],
  vista: { x0: number; y0: number; x1: number; y1: number },
  wPx: number,
  hPx: number,
  carta: Carta,
  penna: PenStrategyId,
  pxPerMm: number,
  lineeConPenna: (stroke: Stroke) => boolean,
  bordo = 0,
): Rendita {
  const t0 = performance.now();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  // La tela sborda di un margine fuori dalla finestra: la cornice del renderer resta fuori vista.
  if (bordo > 0) {
    const mm = bordo / pxPerMm;
    vista = { x0: vista.x0 - mm, y0: vista.y0 - mm, x1: vista.x1 + mm, y1: vista.y1 + mm };
    wPx += 2 * bordo;
    hPx += 2 * bordo;
  }
  canvas.width = Math.round(wPx * dpr);
  canvas.height = Math.round(hPx * dpr);
  canvas.style.width = `${wPx}px`;
  canvas.style.height = `${hPx}px`;
  const px = Math.max(4, Math.min(48, Math.round(pxPerMm * dpr)));
  const margine = 3;
  const strokes: Stroke[] = [];
  const evs: EvaluatedStroke[] = [];
  for (const d of disposti) {
    for (const st of d.ris.strokes) {
      const id = `${d.posto.chiave}::${st.id}`;
      const pid = lineeConPenna(st) ? st.penId : penna;
      const chiave = `${id}|${d.ox.toFixed(3)}|${d.oy.toFixed(3)}|${pid}|${carta.kind}|${px}`;
      let v = cache.get(chiave);
      if (!v || v.src !== st) {
        const b = boxStroke(st);
        if (b.x1 + d.ox < vista.x0 - margine || b.x0 + d.ox > vista.x1 + margine || b.y1 + d.oy < vista.y0 - margine || b.y0 + d.oy > vista.y1 + margine) continue;
        const stroke = { ...spostato(st, d.ox, d.oy, id), penId: pid };
        const ev = evaluateScene({ id, title: id, subtitle: '', boundsMm: { x: 0, y: 0, width: 1, height: 1 }, strokes: [stroke] }, undefined, undefined, {
          rasterPxPerMm: px,
          paperConfig: { kind: carta.kind, sheetTone: carta.tono },
          monochromeBlack: carta.tono !== 'slate',
        })[0];
        v = { src: st, ev, stroke };
        cache.set(chiave, v);
      } else {
        const b = boxStroke(v.stroke);
        if (b.x1 < vista.x0 - margine || b.x0 > vista.x1 + margine || b.y1 < vista.y0 - margine || b.y0 > vista.y1 + margine) continue;
      }
      strokes.push(v.stroke);
      evs.push(v.ev);
    }
  }
  if (cache.size > 900) {
    const tolte = [...cache.keys()].slice(0, cache.size - 600);
    for (const k of tolte) cache.delete(k);
  }
  // Il renderer disegna cornice e griglia di 10 mm dentro `boundsMm`: gli diamo un rettangolo minuscolo
  // fuori dalla griglia (a metà fra due righe) e la vista vera con il margine e lo spostamento della camera.
  const k = wPx / Math.max(1e-6, vista.x1 - vista.x0);
  const cx = (vista.x0 + vista.x1) / 2;
  const cy = (vista.y0 + vista.y1) / 2;
  const c0 = { x: Math.round(cx / 10) * 10 + 5, y: Math.round(cy / 10) * 10 + 5 };
  const lato = 0.01;
  const pad = (Math.min(wPx, hPx) / k - lato) / 2;
  const scene: CompositionScene = {
    id: 'lente',
    title: 'lente',
    subtitle: '',
    boundsMm: { x: c0.x - lato / 2, y: c0.y - lato / 2, width: lato, height: lato },
    strokes,
  };
  const ctx = canvas.getContext('2d');
  if (ctx)
    renderSceneToCanvas(ctx, scene, evs, {
      widthPx: wPx,
      heightPx: hPx,
      dpr,
      sheetTone: carta.tono,
      paperConfig: { kind: carta.kind, sheetTone: carta.tono },
      paddingMm: pad,
      camera: { zoom: 1, panXMm: cx - c0.x, panYMm: cy - c0.y },
    });
  return { ms: performance.now() - t0, tratti: strokes.length };
}

/** Una tela piccola con un tratto di prova della penna (per scegliere la penna guardandola). */
export function provino(canvas: HTMLCanvasElement, penna: PenStrategyId, carta: Carta, wPx = 92, hPx = 40): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(wPx * dpr);
  canvas.height = Math.round(hPx * dpr);
  const w = 26;
  const spine = [
    { p0: { x: 0, y: 2 }, p1: { x: 6, y: 9 }, p2: { x: 10, y: -4 }, p3: { x: 15, y: 2 } },
    { p0: { x: 15, y: 2 }, p1: { x: 19, y: 7 }, p2: { x: 22, y: 6 }, p3: { x: w, y: 4 } },
  ];
  const stroke: Stroke = { id: 'p', spine, direction: 1, order: 0, seed: 7, penId: penna, inkColor: '#111214' };
  const ev = evaluateScene({ id: 'p', title: 'p', subtitle: '', boundsMm: { x: 0, y: 0, width: w, height: 8 }, strokes: [stroke] }, undefined, undefined, {
    rasterPxPerMm: 10,
    paperConfig: { kind: carta.kind, sheetTone: carta.tono },
    monochromeBlack: carta.tono !== 'slate',
  });
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  renderSceneToCanvas(ctx, { id: 'p', title: 'p', subtitle: '', boundsMm: { x: -2, y: -5, width: w + 4, height: 16 }, strokes: [stroke] }, ev, { widthPx: wPx, heightPx: hPx, dpr, sheetTone: carta.tono, paperConfig: { kind: carta.kind, sheetTone: carta.tono }, paddingMm: 0 });
}
