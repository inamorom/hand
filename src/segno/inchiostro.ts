/**
 * L'inchiostro: la penna del Tratto passata sulle stesse linee.
 *
 * Mentre il dito si muove si vede la linea veloce, con lo spessore giusto; da
 * fermi arriva la penna vera, un tratto alla volta, cosi' la pagina resta viva.
 * Ogni tratto calcolato si tiene, e si rifanno solo quelli cambiati.
 */

import { evaluateKnotGraph } from '../core/envelopes';
import type { Punto, Tratto } from '../core/grammatica';
import type { EvaluatedStroke, PenStrategyId, RasterStampLayer, Stroke } from '../core/types';
import { PAPER_SHEET_TONES } from '../pen/pigment';
import { getPenParams } from '../pen/presets';
import { evaluateStrokeGeometry } from '../pen/renderer';
import type { Inchiostro } from './stato';

const cache = new Map<string, EvaluatedStroke>();
const tele = new WeakMap<RasterStampLayer, HTMLCanvasElement>();

export const PX_PER_MM = 14;

function firma(s: Stroke, i: Inchiostro, finezza: number): string {
  let h = 5381;
  const t = JSON.stringify([s.spine, s.envelopes ?? 0, s.solvedEnvelopeSplines ?? 0, s.wobble ?? 0, s.penOverrides ?? 0, i.ritocchi[s.penId] ?? 0]);
  let g = 52711;
  for (let k = 0; k < t.length; k++) {
    const c = t.charCodeAt(k);
    h = Math.imul(h, 33) ^ c;
    g = Math.imul(g, 31) + c;
  }
  return `${s.penId}|${i.carta}|${i.tono}|${i.nero}|${finezza}|${s.id}|${s.seed}|${h}|${g}`;
}

/** Un tratto con la penna vera. */
export function inchiostra(s: Stroke, i: Inchiostro, finezza = PX_PER_MM): EvaluatedStroke {
  const k = firma(s, i, finezza);
  const gia = cache.get(k);
  if (gia) return gia;
  const colore = getPenParams(s.penId).defaultInkColor;
  const v = evaluateStrokeGeometry({ ...s, inkColor: i.nero ? '#111214' : colore }, i.ritocchi[s.penId], {
    rasterPxPerMm: finezza,
    paperConfig: { kind: i.carta, sheetTone: i.tono },
    // Sulla carta scura il nero non si vedrebbe (regola 2): li' il gesso tiene il suo colore.
    monochromeBlack: i.nero && !PAPER_SHEET_TONES[i.tono].isDark,
  });
  if (cache.size > 5000) cache.clear();
  cache.set(k, v);
  return v;
}

export const giaInchiostrato = (s: Stroke, i: Inchiostro, finezza = PX_PER_MM): boolean => cache.has(firma(s, i, finezza));

function telaDi(l: RasterStampLayer): HTMLCanvasElement | null {
  const gia = tele.get(l);
  if (gia) return gia;
  if (l.widthPx <= 0 || l.heightPx <= 0) return null;
  const c = document.createElement('canvas');
  c.width = l.widthPx;
  c.height = l.heightPx;
  c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(l.rgba), l.widthPx, l.heightPx), 0, 0);
  tele.set(l, c);
  return c;
}

/** Disegna tratti gia' calcolati: `x`, `y` portano i mm in pixel. */
export function stendi(ctx: CanvasRenderingContext2D, ev: EvaluatedStroke[], x: (mm: number) => number, y: (mm: number) => number, scala: number): void {
  for (const e of ev) {
    for (const l of e.rasterLayers) {
      const tela = telaDi(l);
      if (!tela) continue;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = l.blendMode === 'normal' ? 'source-over' : 'multiply';
      ctx.drawImage(tela, x(l.boundsMm.x), y(l.boundsMm.y + l.boundsMm.height), l.boundsMm.width * scala, l.boundsMm.height * scala);
    }
    for (const c of e.contours) {
      ctx.globalAlpha = Math.max(0, Math.min(1, c.opacity));
      ctx.globalCompositeOperation = c.blendMode === 'multiply' ? 'multiply' : 'source-over';
      ctx.fillStyle = c.fill;
      ctx.beginPath();
      for (const r of c.rings) {
        if (r.length < 3) continue;
        ctx.moveTo(x(r[0].x), y(r[0].y));
        for (let i = 1; i < r.length; i++) ctx.lineTo(x(r[i].x), y(r[i].y));
        ctx.closePath();
      }
      ctx.fill('nonzero');
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// --- La linea veloce --------------------------------------------------------------

/** Quanto e' larga la penna, in mm, con lo spessore a 1. */
export function larghezzaPenna(i: Inchiostro, penna: PenStrategyId = i.penna): number {
  return getPenParams(penna, i.ritocchi[penna]).baseWidthMm;
}

/** Contorno di una linea che si allarga e si stringe: due lati e due capi tondi, in mm. */
export function contorno(t: Pick<Tratto, 'punti' | 'stroke'>, mm: number): Punto[] {
  const p = t.punti;
  if (p.length < 2) return [];
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  const L = s[s.length - 1] || 1;
  const env = t.stroke?.envelopes?.channels.width;
  const w = (i: number): number => (Math.max(0.06, env ? evaluateKnotGraph(env.knots, s[i] / L, 1) : 1) * mm) / 2;
  const su: Punto[] = [];
  const giu: Punto[] = [];
  let ultimo = -1;
  for (let i = 0; i < p.length; i++) {
    // Un punto ogni 0,8 mm basta: la linea resta morbida e il disegno leggero.
    if (i > 0 && i < p.length - 1 && s[i] - s[ultimo] < 0.8) continue;
    ultimo = i;
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / d;
    const ny = (b.x - a.x) / d;
    const r = w(i);
    su.push({ x: p[i].x + nx * r, y: p[i].y + ny * r });
    giu.push({ x: p[i].x - nx * r, y: p[i].y - ny * r });
  }
  const capo = (c: Punto, da: Punto, verso: number): Punto[] => {
    const a0 = Math.atan2(da.y - c.y, da.x - c.x);
    const r = Math.hypot(da.x - c.x, da.y - c.y);
    return [1, 2, 3].map((k) => ({ x: c.x + r * Math.cos(a0 + (verso * k * Math.PI) / 4), y: c.y + r * Math.sin(a0 + (verso * k * Math.PI) / 4) }));
  };
  return [...su, ...capo(p[p.length - 1], su[su.length - 1], -1), ...giu.reverse(), ...capo(p[0], giu[giu.length - 1], -1)];
}
