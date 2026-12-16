/**
 * Due piccoli editor condivisi dalle tre interfacce di prova:
 *
 *  - la forma della linea: i punti per cui passa, da trascinare;
 *  - lo spessore lungo la linea: un grafico con la continuità scelta a ogni
 *    punto e tra un punto e il successivo (regola 3 di CLAUDE.md, #26, #30).
 */

import {
  createDefaultEnvelope,
  ENVELOPE_CHANNEL_META,
  evaluateObject,
  evaluateParamEnvelope,
  lineThroughPoints,
  spineArcLength,
  spineThroughPoints,
  updateLine,
  type EnvelopeKnot,
  type KnotContinuity,
  type ObjectLibrary,
  type ParamEnvelope,
  type PrimitiveObjectDef,
  type SpanInterpMode,
  type Vec2,
} from '../core';
import { h, marcaProv, s, type Controllo } from './controlli';
import { SENZA_VARIAZIONE } from './disegno';
import { DEFAULT_SIMPLE_PEN, simplePenPathD } from './penna';
import type { Store } from './stato';

function linea(lib: ObjectLibrary, id: string): PrimitiveObjectDef | null {
  const d = lib[id];
  return d && d.kind === 'primitive' ? d : null;
}

/**
 * Trascinamento gestito sull'SVG (che resta fermo) e non sul singolo punto:
 * i punti vengono ridisegnati a ogni movimento e perderebbero la presa.
 */
export function trascinaSu(
  svg: SVGSVGElement,
  onMove: (indice: number, ev: PointerEvent, presa: Element) => void,
  onEnd?: () => void,
  onStart?: (indice: number, presa: Element) => void,
): () => void {
  let attivo: number | null = null;
  let presaAttiva: Element | null = null;
  const giu = (ev: PointerEvent) => {
    const presa = (ev.target as Element).closest?.('[data-i]');
    if (!presa || !svg.contains(presa)) return;
    attivo = Number(presa.getAttribute('data-i'));
    presaAttiva = presa;
    ev.preventDefault();
    svg.setPointerCapture(ev.pointerId);
    onStart?.(attivo, presa);
  };
  const muovi = (ev: PointerEvent) => {
    if (attivo === null || !presaAttiva) return;
    onMove(attivo, ev, presaAttiva);
  };
  const fine = (ev: PointerEvent) => {
    if (attivo === null) return;
    attivo = null;
    presaAttiva = null;
    if (svg.hasPointerCapture(ev.pointerId)) svg.releasePointerCapture(ev.pointerId);
    onEnd?.();
  };
  svg.addEventListener('pointerdown', giu);
  svg.addEventListener('pointermove', muovi);
  svg.addEventListener('pointerup', fine);
  svg.addEventListener('pointercancel', fine);
  return () => {
    svg.removeEventListener('pointerdown', giu);
    svg.removeEventListener('pointermove', muovi);
    svg.removeEventListener('pointerup', fine);
    svg.removeEventListener('pointercancel', fine);
  };
}

// ---------------------------------------------------------------------------
// Forma della linea
// ---------------------------------------------------------------------------

export function formaLinea(store: Store, objectId: string, altezza = 150): Controllo {
  const svg = s('svg', { class: 'forma', height: altezza });
  const nota = h('div', { class: 'nota' }, 'Trascina i punti. Doppio clic sul foglio aggiunge un punto, doppio clic su un punto lo toglie.');
  const el = h('div', { class: 'forma-box', title: 'La forma della linea: i punti per cui passa.' }, svg, nota);
  marcaProv(el, 'user-explicit', '#1, #2: un disegno è fatto di linee; qui si disegna la linea base dell’oggetto.');
  let vista = { x: -5, y: -15, w: 50, h: 30 };
  let inTrascinamento = false;

  const aMm = (ev: { clientX: number; clientY: number }): Vec2 => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };

  const scriviPunti = (punti: Vec2[]) =>
    store.modifica(
      (lib) => updateLine(lib, objectId, (l) => ({ ...l, spine: lineThroughPoints(punti) })),
      `${objectId}/forma`,
    );

  const aggiorna = (lib: ObjectLibrary) => {
    const def = linea(lib, objectId);
    if (!def) return;
    const punti = spineThroughPoints(def.spine);
    const res = evaluateObject(lib, objectId, {
      seed: 'forma',
      rootVariationOverride: SENZA_VARIAZIONE,
      includeUnexposedOpenings: true,
    });
    if (!inTrascinamento) {
      const xs = punti.map((p) => p.x);
      const ys = punti.map((p) => p.y);
      const minX = Math.min(...xs, 0);
      const maxX = Math.max(...xs, 0);
      const minY = Math.min(...ys, 0);
      const maxY = Math.max(...ys, 0);
      const m = Math.max(4, (maxX - minX) * 0.12);
      const w = Math.max(16, maxX - minX + m * 2);
      const hh = Math.max(12, maxY - minY + m * 2);
      vista = { x: (minX + maxX) / 2 - w / 2, y: -((minY + maxY) / 2 + hh / 2), w, h: hh };
      svg.setAttribute('viewBox', `${vista.x} ${vista.y} ${vista.w} ${vista.h}`);
    }
    const r = vista.w / 60;
    // Un puntino è troppo piccolo per leggerci attorno i numeri: le frecce si allungano.
    const puntino = spineArcLength(def.spine) < 2;
    const freccia = puntino ? vista.w * 0.28 : r * 3.2;
    const figli: SVGElement[] = [
      s('rect', { x: vista.x, y: vista.y, width: vista.w, height: vista.h, class: 'forma-sfondo' }),
    ];
    for (const st of res.strokes) {
      figli.push(s('path', { d: simplePenPathD(st, { ...DEFAULT_SIMPLE_PEN, widthMm: Math.max(0.3, r * 0.5) }), fill: '#111214' }));
    }
    // Aperture numerate dell'oggetto: è la numerazione che leggono "pari" e "dispari".
    for (const o of res.openings) {
      const a = { x: o.pos.x + o.tangent.x * freccia, y: o.pos.y + o.tangent.y * freccia };
      figli.push(
        s('line', { x1: o.pos.x, y1: -o.pos.y, x2: a.x, y2: -a.y, class: 'forma-freccia' }),
        s('circle', { cx: a.x, cy: -a.y, r: r * 1.5, class: `forma-apertura ${o.index % 2 === 0 ? 'pari' : 'dispari'}` },
          s('title', {}, `Apertura ${o.index}: ${o.label}`)),
        s('text', { x: a.x, y: -a.y + r * 0.6, class: 'forma-num', 'font-size': r * 1.7 }, String(o.index)),
      );
    }
    punti.forEach((p, i) => {
      const c = s('circle', { cx: p.x, cy: -p.y, r: r * 1.3, class: 'forma-punto', 'data-i': i }, s('title', {}, `Punto ${i + 1}`));
      c.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        const cur = linea(store.get().libreria, objectId);
        if (!cur) return;
        const pts = spineThroughPoints(cur.spine);
        if (pts.length <= 2) return;
        pts.splice(i, 1);
        scriviPunti(pts);
      });
      figli.push(c);
    });
    svg.replaceChildren(...figli);
  };

  trascinaSu(
    svg,
    (i, ev) => {
      inTrascinamento = true;
      const q = aMm(ev);
      const cur = linea(store.get().libreria, objectId);
      if (!cur) return;
      const pts = spineThroughPoints(cur.spine);
      if (!pts[i]) return;
      pts[i] = { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 };
      scriviPunti(pts);
    },
    () => {
      inTrascinamento = false;
      aggiorna(store.get().libreria);
    },
  );

  svg.addEventListener('dblclick', (ev) => {
    const cur = linea(store.get().libreria, objectId);
    if (!cur) return;
    const q = aMm(ev);
    const pts = spineThroughPoints(cur.spine);
    // Il punto nuovo entra tra i due vicini più prossimi, così la linea non torna indietro.
    let migliore = pts.length;
    let dMin = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      const d = Math.hypot(mx - q.x, my - q.y);
      if (d < dMin) {
        dMin = d;
        migliore = i + 1;
      }
    }
    const dFine = Math.hypot(pts[pts.length - 1].x - q.x, pts[pts.length - 1].y - q.y);
    if (dFine < dMin) migliore = pts.length;
    pts.splice(migliore, 0, { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 });
    scriviPunti(pts);
  });

  aggiorna(store.get().libreria);
  return { el, aggiorna };
}

// ---------------------------------------------------------------------------
// Spessore lungo la linea
// ---------------------------------------------------------------------------

const SEGNI: Record<KnotContinuity, string> = { step: '■', C0: '◆', C1: '●', C2: '◎' };
const NOMI_NODO: Array<{ v: KnotContinuity; t: string }> = [
  { v: 'step', t: '■ a gradino' },
  { v: 'C0', t: '◆ a spigolo' },
  { v: 'C1', t: '● liscio' },
  { v: 'C2', t: '◎ liscio, curvatura continua' },
];
const NOMI_TRATTO: Array<{ v: SpanInterpMode; t: string }> = [
  { v: 'auto', t: 'automatico' },
  { v: 'linear', t: 'dritto' },
  { v: 'smooth', t: 'morbido' },
  { v: 'step', t: 'a gradino' },
];

function leggiSpessore(def: PrimitiveObjectDef): ParamEnvelope {
  const env = def.envelopes?.channels.width;
  if (env && env.mode === 'manual' && env.knots.length >= 2) return env;
  const base = createDefaultEnvelope('width', 'manual');
  return { ...base, knots: [{ u: 0, v: 1, continuity: 'C1' }, { u: 1, v: 1, continuity: 'C1' }] };
}

export function graficoSpessore(store: Store, objectId: string): Controllo {
  const W = 260;
  const H = 96;
  const P = 10;
  const meta = ENVELOPE_CHANNEL_META.width;
  const svg = s('svg', { class: 'grafico', viewBox: `0 0 ${W} ${H}` });
  const selNodo = h('select', { class: 'campo-sel', 'aria-label': 'Continuità in questo punto' },
    ...NOMI_NODO.map((o) => h('option', { value: o.v }, o.t)));
  const selTratto = h('select', { class: 'campo-sel', 'aria-label': 'Andamento fino al punto successivo' },
    ...NOMI_TRATTO.map((o) => h('option', { value: o.v }, o.t)));
  const rigaNodo = h('div', { class: 'grafico-riga' },
    h('label', { class: 'campo', title: 'Come passa il grafico per il punto scelto: a gradino, a spigolo (C0), liscio (C1), liscio con curvatura continua (C2).' },
      h('span', { class: 'campo-nome' }, 'Nel punto'), selNodo),
    h('label', { class: 'campo', title: 'Come va il grafico dal punto scelto a quello dopo.' },
      h('span', { class: 'campo-nome' }, 'fino al prossimo'), selTratto));
  const nota = h('div', { class: 'nota' }, 'Trascina i punti: in alto la linea è più spessa. Doppio clic aggiunge o toglie un punto.');
  const el = h('div', { class: 'grafico-box', title: 'Lo spessore lungo la linea, dall’inizio (sinistra) alla fine (destra).' }, svg, rigaNodo, nota);
  marcaProv(el, 'user-explicit', '#26: un grafico per "thickness of a line" lungo la linea; #30: scegliere sempre la continuità tra i punti.');
  let scelto = 0;

  const xDi = (u: number) => P + u * (W - 2 * P);
  const yDi = (v: number) => H - P - ((v - meta.min) / (meta.max - meta.min)) * (H - 2 * P);
  const uDi = (x: number) => Math.max(0, Math.min(1, (x - P) / (W - 2 * P)));
  const vDi = (y: number) =>
    Math.max(meta.min, Math.min(meta.max, meta.min + ((H - P - y) / (H - 2 * P)) * (meta.max - meta.min)));
  const locale = (ev: { clientX: number; clientY: number }) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const scrivi = (change: (knots: EnvelopeKnot[]) => EnvelopeKnot[]) =>
    store.modifica(
      (lib) =>
        updateLine(lib, objectId, (l) => {
          const env = leggiSpessore(l);
          const knots = change(env.knots.map((k) => ({ ...k })))
            .sort((a, b) => a.u - b.u);
          return {
            ...l,
            envelopes: {
              ...(l.envelopes ?? { channels: {} }),
              channels: { ...(l.envelopes?.channels ?? {}), width: { ...env, mode: 'manual', mix: 1, knots } },
            },
          };
        }),
      `${objectId}/spessore`,
    );

  selNodo.addEventListener('change', () =>
    scrivi((ks) => ks.map((k, i) => (i === scelto ? { ...k, continuity: selNodo.value as KnotContinuity, handleMode: 'auto' } : k))));
  selTratto.addEventListener('change', () =>
    scrivi((ks) => ks.map((k, i) => (i === scelto ? { ...k, spanMode: selTratto.value as SpanInterpMode } : k))));

  const aggiorna = (lib: ObjectLibrary) => {
    const def = linea(lib, objectId);
    if (!def) return;
    const env = leggiSpessore(def);
    const L = Math.max(1, spineArcLength(def.spine));
    scelto = Math.max(0, Math.min(env.knots.length - 1, scelto));
    const figli: SVGElement[] = [
      s('rect', { x: 0, y: 0, width: W, height: H, class: 'grafico-sfondo' }),
      s('line', { x1: P, y1: yDi(1), x2: W - P, y2: yDi(1), class: 'grafico-uno' }),
      s('text', { x: W - P, y: yDi(1) - 3, class: 'grafico-testo', 'text-anchor': 'end' }, 'spessore della penna'),
      s('text', { x: P, y: H - 1, class: 'grafico-testo' }, 'inizio'),
      s('text', { x: W - P, y: H - 1, class: 'grafico-testo', 'text-anchor': 'end' }, 'fine'),
    ];
    let d = '';
    const N = 120;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const v = evaluateParamEnvelope(env, u, L).value;
      d += `${i === 0 ? 'M' : 'L'}${xDi(u).toFixed(2)} ${yDi(v).toFixed(2)}`;
    }
    figli.push(s('path', { d, class: 'grafico-curva' }));
    env.knots.forEach((k, i) => {
      const g = s('g', { class: `grafico-nodo${i === scelto ? ' scelto' : ''}`, transform: `translate(${xDi(k.u)} ${yDi(k.v)})`, 'data-i': i },
        s('circle', { r: 9, class: 'grafico-presa' }),
        s('text', { class: 'grafico-segno', y: 4, 'text-anchor': 'middle' }, SEGNI[k.continuity ?? 'C1']),
        s('title', {}, `Punto ${i + 1}: spessore ×${k.v.toFixed(2)}`));
      g.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        if (env.knots.length <= 2 || i === 0 || i === env.knots.length - 1) return;
        scelto = Math.max(0, i - 1);
        scrivi((ks) => ks.filter((_, j) => j !== i));
      });
      figli.push(g);
    });
    svg.replaceChildren(...figli);
    const k = env.knots[scelto];
    if (document.activeElement !== selNodo) selNodo.value = k?.continuity ?? 'C1';
    if (document.activeElement !== selTratto) selTratto.value = k?.spanMode ?? 'auto';
  };

  trascinaSu(svg, (i, ev) => {
    const p = locale(ev);
    const def = linea(store.get().libreria, objectId);
    if (!def) return;
    const cur = leggiSpessore(def).knots;
    const n = cur.length;
    if (!cur[i]) return;
    const uMin = (cur[i - 1]?.u ?? 0) + 0.02;
    const uMax = (cur[i + 1]?.u ?? 1) - 0.02;
    const u = i === 0 ? 0 : i === n - 1 ? 1 : Math.max(uMin, Math.min(uMax, uDi(p.x)));
    const v = Math.round(vDi(p.y) * 100) / 100;
    scrivi((ks) => ks.map((kk, j) => (j === i ? { ...kk, u, v } : kk)));
  }, undefined, (i) => {
    scelto = i;
    aggiorna(store.get().libreria);
  });

  svg.addEventListener('dblclick', (ev) => {
    const p = locale(ev);
    const u = uDi(p.x);
    const v = Math.round(vDi(p.y) * 100) / 100;
    if (u <= 0.02 || u >= 0.98) return;
    scrivi((ks) => {
      const next = [...ks, { u, v, continuity: 'C1' as KnotContinuity }].sort((a, b) => a.u - b.u);
      scelto = next.findIndex((k) => k.u === u);
      return next;
    });
  });

  aggiorna(store.get().libreria);
  return { el, aggiorna };
}
