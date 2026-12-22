/**
 * L'inchiostro: la penna del Tratto passata sulle stesse linee.
 *
 * Mentre il dito si muove si vede la linea veloce, con lo spessore giusto; da
 * fermi arriva la penna vera, un tratto alla volta, cosi' la pagina resta viva.
 * Ogni tratto calcolato si tiene, e si rifanno solo quelli cambiati.
 */

import { evaluateKnotGraph } from '../core/envelopes';
import type { Punto, Tratto } from '../core/grammatica';
import type { EvaluatedStroke, PenStrategyId, Stroke } from '../core/types';
import { isDarkSheetTone, resolveVisibleInkColor } from '../pen/inkRules';
import { getPenParams } from '../pen/presets';
import { evaluateStrokeGeometry } from '../pen/renderer';
import type { Inchiostro } from './stato';

const cache = new Map<string, EvaluatedStroke>();

export const PX_PER_MM = 14;

/** La forma di un tratto in due numeri: si calcola una volta, il tratto non cambia mai. */
const forme = new WeakMap<Stroke, string>();
function formaDi(s: Stroke): string {
  let f = forme.get(s);
  if (f === undefined) {
    let h = 5381;
    let g = 52711;
    const t = JSON.stringify([s.spine, s.envelopes ?? 0, s.solvedEnvelopeSplines ?? 0, s.wobble ?? 0, s.penOverrides ?? 0]);
    for (let k = 0; k < t.length; k++) {
      const c = t.charCodeAt(k);
      h = Math.imul(h, 33) ^ c;
      g = Math.imul(g, 31) + c;
    }
    f = `${h}|${g}`;
    forme.set(s, f);
  }
  return f;
}
const firma = (s: Stroke, i: Inchiostro, finezza: number): string => `${s.penId}|${i.carta}|${i.tono}|${i.nero}|${finezza}|${s.id}|${s.seed}|${JSON.stringify(i.ritocchi[s.penId] ?? 0)}|${formaDi(s)}`;

/** Un tratto con la penna vera. */
export function inchiostra(s: Stroke, i: Inchiostro, finezza = PX_PER_MM): EvaluatedStroke {
  const k = firma(s, i, finezza);
  const gia = cache.get(k);
  if (gia) return gia;
  const colore = getPenParams(s.penId).defaultInkColor;
  // Le regole del colore sulla carta sono quelle comuni: sull'ardesia il gesso nero diventa chiaro (regola 2).
  const v = evaluateStrokeGeometry({ ...s, inkColor: resolveVisibleInkColor(s.penId, i.nero ? '#111214' : colore, i.tono, i.nero) }, i.ritocchi[s.penId], {
    rasterPxPerMm: finezza,
    paperConfig: { kind: i.carta, sheetTone: i.tono },
    monochromeBlack: i.nero && !isDarkSheetTone(i.tono),
  });
  if (cache.size > 5000) cache.clear();
  cache.set(k, v);
  return v;
}

export const giaInchiostrato = (s: Stroke, i: Inchiostro, finezza = PX_PER_MM): boolean => cache.has(firma(s, i, finezza));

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
