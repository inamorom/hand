/** Le prove di penna nella fila delle penne: tratti veri, fatti quando il browser ha un momento. */

import type { PenStrategyId, Stroke } from '../core/types';
import { isDarkSheetTone } from '../pen/inkRules';
import { paintInk, paintSheet } from '../pen/renderer';
import { inchiostra } from './inchiostro';
import { doc, ui } from './ui';

const campioni = new Map<string, string>();
let coda: PenStrategyId[] = [];
let inAttesa = 0;
export function campione(id: PenStrategyId): string {
  const i = doc().inchiostro;
  const k = `${id}|${i.carta}|${i.tono}|${i.nero}`;
  const gia = campioni.get(k);
  if (gia) return `<img src="${gia}" alt="">`;
  if (!coda.includes(id)) coda.push(id);
  clearTimeout(inAttesa);
  inAttesa = window.setTimeout(prossimoCampione, 350);
  return '';
}
const posto = (id: PenStrategyId): Element | null => document.querySelector(`[data-penna="${id}"]`);
const siVede = (id: PenStrategyId): boolean => {
  const r = posto(id)?.getBoundingClientRect();
  return !!r && r.right > -20 && r.left < window.innerWidth + 20;
};
/** Solo le penne che si vedono; il foglio ha la precedenza. Scorrendo la fila arrivano le altre. */
function prossimoCampione(): void {
  clearTimeout(inAttesa);
  if (ui.fase !== 'inchiostro') {
    coda = [];
    return;
  }
  if (document.querySelector('.inchiostra')) {
    inAttesa = window.setTimeout(prossimoCampione, 200);
    return;
  }
  const id = coda.find(siVede);
  if (!id) return;
  const i = { ...doc().inchiostro, penna: id, ritocchi: {} };
  const k = `${id}|${i.carta}|${i.tono}|${i.nero}`;
  const s: Stroke = {
    id: `campione-${id}`, penId: id, inkColor: '#111214', seed: 7, direction: 'forward', samples: [], envelopes: undefined,
    spine: [{ p0: { x: 3, y: 5 }, p1: { x: 7, y: 15 }, p2: { x: 13, y: 14 }, p3: { x: 13, y: 9 } }, { p0: { x: 13, y: 9 }, p1: { x: 13, y: 4 }, p2: { x: 19, y: 3 }, p3: { x: 25, y: 12 } }],
  } as unknown as Stroke;
  try {
    const c = document.createElement('canvas');
    c.width = 28 * 7;
    c.height = 18 * 7;
    const ctx = c.getContext('2d');
    if (ctx) {
      paintSheet(ctx, { x: 0, y: 0, width: c.width, height: c.height }, i.tono, i.carta);
      paintInk(ctx, [inchiostra(s, i, 9)], (x) => x * 7, (y) => (18 - y) * 7, 7, isDarkSheetTone(i.tono));
    }
    campioni.set(k, c.toDataURL());
  } catch {
    campioni.set(k, 'data:,');
  }
  coda = coda.filter((x) => x !== id);
  const dove = posto(id);
  if (dove) dove.innerHTML = `<img src="${campioni.get(k)}" alt="">`;
  if (coda.length) inAttesa = window.setTimeout(prossimoCampione, 40);
}
document.addEventListener('scroll', () => {
  if (!coda.length) return;
  clearTimeout(inAttesa);
  inAttesa = window.setTimeout(prossimoCampione, 120);
}, true);

