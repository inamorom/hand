/**
 * La penna vera sul disegno: i tratti della grammatica (`Stroke`) passano per
 * le 30 penne del Tratto (`src/pen/renderer.ts`) e finiscono su un canvas,
 * con la carta scelta. Qui c'è anche il campione di ogni penna (lo stesso
 * gesto di prova per tutte) e i nomi delle famiglie in italiano.
 */

import type { CompositionScene, EvaluatedStroke, PenParams, PenStrategyId, Stroke } from '../../core/types';
import { PEN_PRESETS, PEN_STRATEGY_ORDER, getPenParams } from '../../pen/presets';
import { evaluateScene } from '../../pen/renderer';
import { PAPER_SHEET_TONES } from '../../pen/pigment';
import { sceneToSvg } from '../../pen/exportSvg';
import { grammatica as G } from '../../core';
import type { SceltaTratto } from './stato';

export interface Riquadro {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function scena(strokes: Stroke[], b: Riquadro): CompositionScene {
  return { id: 'banco', title: 'Banco', subtitle: '', boundsMm: b, strokes, metadata: { sheetTone: 'white' } };
}

export function riquadroDi(punti: Array<{ x: number; y: number }>, margine = 0): Riquadro {
  if (punti.length === 0) return { x: -10, y: -10, width: 20, height: 20 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of punti) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x: x0 - margine, y: y0 - margine, width: Math.max(1, x1 - x0 + 2 * margine), height: Math.max(1, y1 - y0 + 2 * margine) };
}

/** I tratti con la penna scelta: quella di ogni linea vince, se la linea ne ha una sua. */
export function valutaInchiostro(strokes: Stroke[], t: SceltaTratto, pxPerMm: number): EvaluatedStroke[] {
  const sc = scena(strokes, { x: 0, y: 0, width: 1, height: 1 });
  return evaluateScene(sc, undefined, Object.keys(t.ritocchi).length ? t.ritocchi : undefined, {
    rasterPxPerMm: pxPerMm,
    paperConfig: { kind: t.carta, sheetTone: t.tono },
    monochromeBlack: !PAPER_SHEET_TONES[t.tono]?.isDark,
  });
}

/** Mette la penna del Tratto su ogni tratto che non ne ha scelta una sua. */
export function conPenna(strokes: Stroke[], lib: G.Libreria, t: SceltaTratto): Stroke[] {
  // La grammatica scrive già la penna di ogni linea: quella del foglio è la partenza, e la passiamo da `valuta`.
  void lib;
  return strokes.map((s) => (s.penId ? s : { ...s, penId: t.penna }));
}

/**
 * Disegna i tratti col vero inchiostro su un canvas che mostra esattamente il riquadro `b` (in mm).
 * Il foglio resta pulito: `renderSceneToCanvas` aggiunge sempre cornice e griglia di 10 mm,
 * quindi qui si posano solo i contorni e gli strati raster che le penne hanno fatto.
 */
export function disegnaInchiostro(
  canvas: HTMLCanvasElement,
  strokes: Stroke[],
  b: Riquadro,
  t: SceltaTratto,
  wPx: number,
  hPx: number,
  dpr = window.devicePixelRatio || 1,
): { ms: number; valutati: EvaluatedStroke[] } {
  const t0 = performance.now();
  canvas.width = Math.round(wPx * dpr);
  canvas.height = Math.round(hPx * dpr);
  canvas.style.width = `${wPx}px`;
  canvas.style.height = `${hPx}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ms: 0, valutati: [] };
  const scala = Math.min(wPx / b.width, hPx / b.height);
  const valutati = valutaInchiostro(strokes, t, Math.min(40, Math.max(8, scala * dpr)));
  posaInchiostro(ctx, valutati, b, t, wPx, hPx, dpr);
  return { ms: performance.now() - t0, valutati };
}

const scuro = (t: SceltaTratto) => !!PAPER_SHEET_TONES[t.tono]?.isDark;

export function posaInchiostro(ctx: CanvasRenderingContext2D, valutati: EvaluatedStroke[], b: Riquadro, t: SceltaTratto, wPx: number, hPx: number, dpr: number): void {
  const k = Math.min(wPx / b.width, hPx / b.height);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const X = (x: number) => wPx / 2 + (x - cx) * k;
  const Y = (y: number) => hPx / 2 - (y - cy) * k;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER_SHEET_TONES[t.tono]?.hex ?? '#ffffff';
  ctx.fillRect(0, 0, wPx, hPx);
  const buio = scuro(t);
  for (const e of valutati) {
    for (const c of e.contours) {
      if (c.rings.length === 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, c.opacity));
      ctx.globalCompositeOperation = !buio && c.blendMode === 'multiply' ? 'multiply' : 'source-over';
      ctx.fillStyle = c.fill;
      ctx.beginPath();
      for (const r of c.rings) {
        if (r.length < 3) continue;
        ctx.moveTo(X(r[0].x), Y(r[0].y));
        for (let i = 1; i < r.length; i++) ctx.lineTo(X(r[i].x), Y(r[i].y));
        ctx.closePath();
      }
      ctx.fill('nonzero');
      ctx.restore();
    }
    for (const l of e.rasterLayers) {
      if (l.widthPx < 1 || l.heightPx < 1) continue;
      const off = document.createElement('canvas');
      off.width = l.widthPx;
      off.height = l.heightPx;
      const o = off.getContext('2d');
      if (!o) continue;
      o.putImageData(new ImageData(new Uint8ClampedArray(l.rgba), l.widthPx, l.heightPx), 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = l.blendMode === 'normal' ? 'source-over' : buio ? 'screen' : 'multiply';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, X(l.boundsMm.x), Y(l.boundsMm.y + l.boundsMm.height), l.boundsMm.width * k, l.boundsMm.height * k);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Il file SVG col contorno vero delle penne (i pezzi raster restano immagini dentro l'SVG). */
export function svgInchiostro(strokes: Stroke[], t: SceltaTratto, sfondo: string, margine: number): string {
  const valutati = valutaInchiostro(strokes, t, 24);
  const b = riquadroDi(strokes.flatMap((s) => s.spine.flatMap((c) => [c.p0, c.p3])));
  return sceneToSvg(scena(strokes, b), valutati, { background: sfondo, paddingMm: margine });
}

// ---------------------------------------------------------------------------
// Famiglie e campioni
// ---------------------------------------------------------------------------

export const FAMIGLIE: Array<{ id: PenParams['category'] | 'altro'; nome: string }> = [
  { id: 'fineliner', nome: 'Fineliner' },
  { id: 'marker', nome: 'Pennarelli' },
  { id: 'ballpoint', nome: 'Biro' },
  { id: 'brush', nome: 'Pennelli' },
  { id: 'nib', nome: 'Pennini' },
  { id: 'wax', nome: 'Cere e matite colorate' },
  { id: 'wash', nome: 'Acqua' },
  { id: 'chalk', nome: 'Gessi' },
  { id: 'dry', nome: 'Secchi: grafite, carbone' },
  { id: 'experimental', nome: 'Esperimenti grafici' },
];

export function penneDellaFamiglia(f: string): PenStrategyId[] {
  return PEN_STRATEGY_ORDER.filter((p) => (PEN_PRESETS[p]?.category ?? 'experimental') === f);
}

export const nomePenna = (p: PenStrategyId): string => PEN_PRESETS[p]?.shortLabel ?? p;
export const nomeLungo = (p: PenStrategyId): string => PEN_PRESETS[p]?.label ?? p;

/** Il gesto di prova uguale per tutte le penne: una S che si allarga e si stringe. */
let gestoProva: Stroke | null = null;
function gesto(): Stroke {
  if (gestoProva) return gestoProva;
  const lib: G.Libreria = {
    Prova: {
      tipo: 'linea',
      nome: 'Prova',
      forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 6 }, { x: 22, y: -3 }, { x: 34, y: 5 }, { x: 44, y: 1 }] },
      lungo: { width: { grafico: G.grafico([[0, 0.7], [0.4, 1.4], [1, 0.6]]) } },
    },
  };
  gestoProva = G.valuta(lib, 'Prova').strokes[0];
  return gestoProva;
}

const campioniFatti = new Map<string, string>();

/** Il campione di una penna su una carta, come immagine (fatto una volta sola e poi ricordato). */
export function campione(p: PenStrategyId, t: SceltaTratto, w = 132, h = 44): string {
  const chiave = `${p}|${t.carta}|${t.tono}|${t.rompi ? JSON.stringify(t.ritocchi) : ''}|${w}x${h}`;
  const fatto = campioniFatti.get(chiave);
  if (fatto) return fatto;
  const c = document.createElement('canvas');
  const s = { ...gesto(), penId: p };
  try {
    disegnaInchiostro(c, [s], { x: -3, y: -9, width: 50, height: 18 }, { ...t, ritocchi: {} }, w, h, 2);
  } catch {
    // Una penna che non riesce a disegnare il campione resta vuota: si vede, non si nasconde.
  }
  const url = c.toDataURL('image/png');
  campioniFatti.set(chiave, url);
  return url;
}

export { getPenParams, PEN_STRATEGY_ORDER };
