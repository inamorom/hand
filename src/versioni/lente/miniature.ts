/**
 * Miniature vive: ogni cosa della libreria e ogni famiglia di forma si
 * riconosce dal suo disegno, non da una frase.
 */

import { generateCurve, grammatica as G, listCurveGenerators } from '../../core';
import '../../core/spineRules';
import '../../core/spineChains';
import { boxDi } from './geo';
import { s } from './kit';

/** Un svg piccolo con delle polilinee (mm, y in su) adattate alla scatola. */
export function svgDi(linee: Array<Array<{ x: number; y: number }>>, w: number, h: number, classe = 'lente-mini'): SVGSVGElement {
  const svg = s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, class: classe });
  const tutti = linee.flat();
  if (tutti.length === 0) return svg;
  const b = boxDi(tutti);
  const bw = Math.max(1e-3, b.x1 - b.x0);
  const bh = Math.max(1e-3, b.y1 - b.y0);
  const k = Math.min((w - 8) / bw, (h - 8) / bh);
  const ox = (w - bw * k) / 2;
  const oy = (h - bh * k) / 2;
  for (const l of linee) {
    if (l.length === 0) continue;
    const d = l.map((p, i) => `${i === 0 ? 'M' : 'L'}${(ox + (p.x - b.x0) * k).toFixed(1)} ${(h - oy - (p.y - b.y0) * k).toFixed(1)}`).join('');
    if (l.length === 1 || bw * k < 2) svg.append(s('circle', { cx: ox + (l[0].x - b.x0) * k, cy: h - oy - (l[0].y - b.y0) * k, r: 1.6 }));
    else svg.append(s('path', { d }));
  }
  return svg;
}

const cacheCose = new WeakMap<object, Array<Array<{ x: number; y: number }>>>();

/** Le linee di una cosa della libreria disegnata da sola. */
export function lineeDi(lib: G.Libreria, id: string): Array<Array<{ x: number; y: number }>> {
  const def = lib[id];
  if (!def) return [];
  const c = cacheCose.get(def);
  if (c) return c;
  let out: Array<Array<{ x: number; y: number }>> = [];
  try {
    out = G.valuta(lib, id, { seme: 'a' })
      .tratti.filter((t) => !t.costruzione)
      .map((t) => t.punti.filter((_, i) => i % 3 === 0 || i === t.punti.length - 1));
  } catch {
    out = [];
  }
  cacheCose.set(def, out);
  return out;
}

export interface Famiglia {
  id: string;
  nome: string;
  gruppo: string;
  linee: Array<Array<{ x: number; y: number }>>;
}

/** Le famiglie del registro delle curve, coi nomi detti per intenzione, e i punti a mano. */
const NOMI: Record<string, [string, string]> = {
  punti: ['a punti', 'a mano'],
  'start-jet': ['il lancio', 'parto e vado'],
  'derivative-graph-chain': ['quanto curva, a pezzi', 'parto e vado'],
  'aesthetic-law': ['spirale', 'parto e vado'],
  'heavy-elastica': ['stelo vero', 'parto e vado'],
  'homing-steering': ['va verso un punto', 'verso o tra punti'],
  'two-end-bridge': ['da qui a là', 'verso o tra punti'],
  'shape-traits': ['la descrivo a occhio', 'la descrivo'],
  'corridor-glide': ['dentro un canale', 'la descrivo'],
  'bezier-control': ['Bézier', 'curve classiche'],
  'hobby-spline': ['Hobby', 'curve classiche'],
  'catmull-rom': ['Catmull-Rom', 'curve classiche'],
  'bspline-nurbs': ['B-spline', 'curve classiche'],
  'cesaro-curvature': ['dalla curvatura', 'curve classiche'],
  'parametric-equation': ['equazione', 'curve classiche'],
  'vector-field-streamline': ['nel vento', 'curve classiche'],
  'pythagorean-hodograph': ['PH', 'curve classiche'],
};

let famiglie: Famiglia[] | null = null;
export function elencoFamiglie(): Famiglia[] {
  if (famiglie) return famiglie;
  const out: Famiglia[] = [{ id: 'punti', nome: 'a punti', gruppo: 'a mano', linee: [[{ x: 0, y: 0 }, { x: 4, y: 3 }, { x: 8, y: 1 }, { x: 12, y: 5 }]] }];
  for (const d of listCurveGenerators()) {
    let linee: Array<Array<{ x: number; y: number }>> = [];
    try {
      const r = generateCurve(d.id, {});
      linee = [r.samples.map((x) => x.pos)];
    } catch {
      linee = [];
    }
    const [nome, gruppo] = NOMI[d.id] ?? [d.name, 'altre'];
    out.push({ id: d.id, nome, gruppo, linee });
  }
  const ordine = ['a mano', 'parto e vado', 'verso o tra punti', 'la descrivo', 'curve classiche', 'altre'];
  out.sort((a, b) => ordine.indexOf(a.gruppo) - ordine.indexOf(b.gruppo));
  famiglie = out;
  return out;
}
