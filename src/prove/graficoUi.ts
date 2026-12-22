/**
 * Due editor disegnati: il GRAFICO (un valore lungo la linea o lungo l'ordine
 * delle copie) e i PUNTI DI FORMA di una linea.
 *
 * Il grafico è quello condiviso di `envelopes.ts`: a ogni punto la sua
 * continuità (a gradino, a spigolo, liscio, liscio in curvatura) e a ogni
 * tratto tra due punti il suo andamento (CLAUDE.md regola 3, INTENTO #30).
 */

import { grammatica as G, type EnvelopeKnot, type KnotContinuity, type SpanInterpMode } from '../core';
import { bottone, h, leggiNumero, num, puntoIn, s, trascina } from './kit';

export interface Editor<T> {
  el: HTMLElement;
  aggiorna: (v: T | undefined) => void;
}

const SEGNI: Record<KnotContinuity, string> = { step: '■', C0: '◆', C1: '●', C2: '◎' };
const NOMI_NODO: Array<{ v: KnotContinuity; t: string }> = [
  { v: 'step', t: '■ a gradino' },
  { v: 'C0', t: '◆ a spigolo' },
  { v: 'C1', t: '● liscio' },
  { v: 'C2', t: '◎ liscio in curvatura' },
];
const NOMI_TRATTO: Array<{ v: SpanInterpMode; t: string }> = [
  { v: 'auto', t: 'automatico' },
  { v: 'linear', t: 'dritto' },
  { v: 'smooth', t: 'morbido' },
  { v: 'step', t: 'a gradino' },
];

export interface OpzioniGrafico {
  asseX: [string, string];
  asseY: string;
  min: number;
  max: number;
  /** Moltiplica i numeri scritti sull'asse (lo spessore in mm = moltiplicatore × spessore della penna). */
  per?: () => number;
  unita?: string;
  /** Il valore quando il grafico non c'è. */
  piatto?: number;
  scrivi: (g: G.Grafico | undefined) => void;
}

export function editorGrafico(o: OpzioniGrafico): Editor<G.Grafico> {
  const W = 300;
  const H = 120;
  const SX = 34;
  const DX = 8;
  const SU = 8;
  const GIU = 18;
  const svg = s('svg', { class: 'grafico', viewBox: `0 0 ${W} ${H}` });
  const selNodo = h('select', { class: 'campo-sel', 'aria-label': 'Continuità in questo punto' }, ...NOMI_NODO.map((x) => h('option', { value: x.v }, x.t)));
  const selTratto = h('select', { class: 'campo-sel', 'aria-label': 'Andamento fino al punto dopo' }, ...NOMI_TRATTO.map((x) => h('option', { value: x.v }, x.t)));
  const inU = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'Posizione del punto in percentuale' });
  const inV = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'Valore del punto' });
  let knots: EnvelopeKnot[] = [];
  let scelto = 0;
  let lo = o.min;
  let hi = o.max;

  const per = () => o.per?.() ?? 1;
  const xDi = (u: number) => SX + u * (W - SX - DX);
  const yDi = (v: number) => H - GIU - ((v - lo) / (hi - lo || 1)) * (H - SU - GIU);
  const uDi = (x: number) => Math.max(0, Math.min(1, (x - SX) / (W - SX - DX)));
  const vDi = (y: number) => lo + ((H - GIU - y) / (H - SU - GIU)) * (hi - lo);
  const tondo = (v: number) => Math.round(v * 100) / 100;

  const scrivi = (nuovi: EnvelopeKnot[]) => {
    knots = [...nuovi].sort((a, b) => a.u - b.u);
    o.scrivi(knots.length === 0 ? undefined : knots);
    disegna();
  };

  const limiti = () => {
    lo = o.min;
    hi = o.max;
    for (const k of knots) {
      if (k.v < lo) lo = k.v - (hi - k.v) * 0.1;
      if (k.v > hi) hi = k.v + (k.v - lo) * 0.1;
    }
  };

  function disegna(): void {
    const piatto = o.piatto ?? 0;
    const figli: SVGElement[] = [s('rect', { x: SX, y: SU, width: W - SX - DX, height: H - SU - GIU, class: 'grafico-sfondo' })];
    const tacche = [lo, hi, ...(lo < 0 && hi > 0 ? [0] : []), ...(lo < 1 && hi > 1 ? [1] : [])];
    for (const t of tacche) {
      figli.push(s('line', { x1: SX, y1: yDi(t), x2: W - DX, y2: yDi(t), class: t === 0 ? 'grafico-zero' : 'grafico-tacca' }));
      figli.push(s('text', { x: SX - 4, y: yDi(t) + 3.5, class: 'grafico-testo', 'text-anchor': 'end' }, num(t * per())));
    }
    figli.push(s('text', { x: SX, y: H - 4, class: 'grafico-testo' }, o.asseX[0]));
    figli.push(s('text', { x: W - DX, y: H - 4, class: 'grafico-testo', 'text-anchor': 'end' }, o.asseX[1]));
    let d = '';
    const N = 150;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const v = G.leggiGrafico(knots.length > 0 ? knots : undefined, u, piatto);
      d += `${i === 0 ? 'M' : 'L'}${xDi(u).toFixed(2)} ${yDi(Math.max(lo, Math.min(hi, v))).toFixed(2)}`;
    }
    figli.push(s('path', { d, class: `grafico-curva${knots.length === 0 ? ' vuoto' : ''}` }));
    knots.forEach((k, i) => {
      figli.push(
        s(
          'g',
          { class: `grafico-nodo${i === scelto ? ' scelto' : ''}`, transform: `translate(${xDi(k.u)} ${yDi(k.v)})`, 'data-i': i },
          s('circle', { r: 9, class: 'grafico-presa' }),
          s('text', { class: 'grafico-segno', y: 4, 'text-anchor': 'middle' }, SEGNI[k.continuity ?? 'C1']),
          s('title', {}, `Punto ${i + 1}: al ${num(k.u * 100, 0)}% vale ${num(k.v * per())}${o.unita ? ` ${o.unita}` : ''}`),
        ),
      );
    });
    svg.replaceChildren(...figli);
    const k = knots[scelto];
    riga.hidden = knots.length === 0;
    if (!k) return;
    if (document.activeElement !== selNodo) selNodo.value = k.continuity ?? 'C1';
    if (document.activeElement !== selTratto) selTratto.value = k.spanMode ?? 'auto';
    if (document.activeElement !== inU) inU.value = num(k.u * 100, 1);
    if (document.activeElement !== inV) inV.value = num(k.v * per());
    selTratto.disabled = scelto >= knots.length - 1;
  }

  let presa = -1;
  trascina(
    svg,
    (ev) => {
      const g = (ev.target as Element).closest('.grafico-nodo');
      if (!g) return false;
      presa = Number(g.getAttribute('data-i'));
      scelto = presa;
      disegna();
      return true;
    },
    (ev) => {
      const p = puntoIn(svg, ev);
      const k = knots[presa];
      if (!k) return;
      const uMin = (knots[presa - 1]?.u ?? -0.01) + 0.01;
      const uMax = (knots[presa + 1]?.u ?? 1.01) - 0.01;
      const u = Math.max(uMin, Math.min(uMax, uDi(p.x)));
      const v = tondo(Math.max(lo, Math.min(hi, vDi(p.y))));
      scrivi(knots.map((x, j) => (j === presa ? { ...x, u: Math.round(u * 1000) / 1000, v } : x)));
    },
  );
  const aggiungi = (u: number, v: number) => {
    const nuovo: EnvelopeKnot = { u: Math.round(u * 1000) / 1000, v: tondo(v), continuity: 'C1' };
    const tutti = [...knots, nuovo].sort((a, b) => a.u - b.u);
    scelto = tutti.indexOf(nuovo);
    scrivi(tutti);
  };
  svg.addEventListener('dblclick', (ev) => {
    const g = (ev.target as Element).closest('.grafico-nodo');
    if (g) {
      const i = Number(g.getAttribute('data-i'));
      scelto = Math.max(0, i - 1);
      scrivi(knots.filter((_, j) => j !== i));
      return;
    }
    const p = puntoIn(svg, ev);
    aggiungi(uDi(p.x), vDi(p.y));
  });
  selNodo.addEventListener('change', () =>
    // Un tratto dritto vince sul nodo: scegliendo liscio (C1 o C2) i due tratti accanto tornano ad "auto", così il modo si vede.
    scrivi(G.continuitaAlNodo(knots, scelto, selNodo.value as KnotContinuity)));
  selTratto.addEventListener('change', () => scrivi(knots.map((k, i) => (i === scelto ? { ...k, spanMode: selTratto.value as SpanInterpMode } : k))));
  inU.addEventListener('change', () => {
    const n = leggiNumero(inU.value);
    if (n !== null) scrivi(knots.map((k, i) => (i === scelto ? { ...k, u: Math.max(0, Math.min(1, n / 100)) } : k)));
  });
  inV.addEventListener('change', () => {
    const n = leggiNumero(inV.value);
    if (n !== null) scrivi(knots.map((k, i) => (i === scelto ? { ...k, v: tondo(n / per()) } : k)));
  });

  const riga = h(
    'div',
    { class: 'grafico-riga' },
    h('label', { class: 'mini', title: 'Dove sta il punto scelto, in percentuale' }, 'al ', inU, ' %'),
    h('label', { class: 'mini', title: 'Quanto vale nel punto scelto' }, 'vale ', inV, o.unita ? ` ${o.unita}` : ''),
    h('label', { class: 'mini', title: 'Come passa il grafico per il punto scelto' }, 'nel punto ', selNodo),
    h('label', { class: 'mini', title: 'Come va il grafico dal punto scelto a quello dopo' }, 'fino al prossimo ', selTratto),
  );
  const el = h(
    'div',
    { class: 'grafico-box' },
    svg,
    riga,
    h(
      'div',
      { class: 'grafico-azioni' },
      bottone('+ punto', () => {
        if (knots.length === 0) {
          const v = o.piatto ?? 1;
          scelto = 0;
          scrivi([{ u: 0, v, continuity: 'C1' }, { u: 1, v, continuity: 'C1' }]);
          return;
        }
        // In mezzo al tratto più lungo.
        let meglio = 0;
        let dove = 0.5;
        const bordi = [0, ...knots.map((k) => k.u), 1];
        for (let i = 0; i < bordi.length - 1; i++) {
          if (bordi[i + 1] - bordi[i] > meglio) {
            meglio = bordi[i + 1] - bordi[i];
            dove = (bordi[i] + bordi[i + 1]) / 2;
          }
        }
        aggiungi(dove, G.leggiGrafico(knots, dove, o.piatto ?? 0));
      }, 'piccolo', 'Aggiunge un punto al grafico (anche: doppio clic sul grafico)'),
      bottone('− punto', () => {
        if (knots.length === 0) return;
        const i = scelto;
        scelto = Math.max(0, i - 1);
        scrivi(knots.filter((_, j) => j !== i));
      }, 'piccolo', 'Toglie il punto scelto (anche: doppio clic sul punto)'),
      h('span', { class: 'nota' }, `${o.asseY}. Trascina i punti.`),
    ),
  );

  return {
    el,
    aggiorna(v) {
      knots = [...(v ?? [])].sort((a, b) => a.u - b.u);
      scelto = Math.max(0, Math.min(knots.length - 1, scelto));
      limiti();
      disegna();
    },
  };
}

// ---------------------------------------------------------------------------
// Punti di forma
// ---------------------------------------------------------------------------

const NOMI_PUNTO: Array<{ v: G.ContinuitaPunto; t: string; segno: string }> = [
  { v: 'spigolo', t: '◆ a spigolo', segno: '◆' },
  { v: 'liscio', t: '● liscio', segno: '●' },
  { v: 'liscio-in-curvatura', t: '◎ liscio in curvatura', segno: '◎' },
];

export interface OpzioniPunti {
  /** La linea che passa per questi punti, in mm (la calcola il motore). */
  curva: (punti: G.PuntoForma[]) => G.Punto[];
  scrivi: (punti: G.PuntoForma[]) => void;
}

export function editorPunti(o: OpzioniPunti): Editor<G.PuntoForma[]> {
  const W = 300;
  const H = 170;
  const svg = s('svg', { class: 'grafico punti', viewBox: `0 0 ${W} ${H}` });
  const sel = h('select', { class: 'campo-sel', 'aria-label': 'Continuità in questo punto' }, ...NOMI_PUNTO.map((x) => h('option', { value: x.v }, x.t)));
  const inX = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'x in millimetri' });
  const inY = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'y in millimetri' });
  let punti: G.PuntoForma[] = [];
  let scelto = 0;
  // La vista: millimetri → pixel. Resta ferma mentre si trascina.
  let vista = { x0: 0, y0: 0, k: 1 };
  let trascinando = false;

  const inquadra = () => {
    const tutti = [...punti, ...o.curva(punti)];
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const minX = Math.min(0, ...xs);
    const maxX = Math.max(10, ...xs);
    const minY = Math.min(-2, ...ys);
    const maxY = Math.max(2, ...ys);
    const k = Math.min((W - 30) / (maxX - minX || 1), (H - 30) / (maxY - minY || 1));
    vista = { k, x0: (W - (maxX - minX) * k) / 2 - minX * k, y0: (H + (maxY - minY) * k) / 2 + minY * k };
  };
  const X = (x: number) => vista.x0 + x * vista.k;
  const Y = (y: number) => vista.y0 - y * vista.k;
  const tondo = (v: number) => Math.round(v * 10) / 10;

  const scrivi = (nuovi: G.PuntoForma[]) => {
    punti = nuovi;
    o.scrivi(nuovi);
    disegna();
  };

  function disegna(): void {
    if (!trascinando) inquadra();
    const figli: SVGElement[] = [s('rect', { x: 0, y: 0, width: W, height: H, class: 'grafico-sfondo' })];
    // Un righello: 10 mm.
    figli.push(s('line', { x1: 10, y1: H - 8, x2: 10 + 10 * vista.k, y2: H - 8, class: 'grafico-zero' }));
    figli.push(s('text', { x: 10, y: H - 12, class: 'grafico-testo' }, '10 mm'));
    const c = o.curva(punti);
    if (c.length > 1) figli.push(s('path', { d: c.map((p, i) => `${i === 0 ? 'M' : 'L'}${X(p.x).toFixed(2)} ${Y(p.y).toFixed(2)}`).join(''), class: 'grafico-curva' }));
    punti.forEach((p, i) => {
      const segno = NOMI_PUNTO.find((x) => x.v === (p.continuita ?? 'liscio-in-curvatura'))?.segno ?? '◎';
      figli.push(
        s(
          'g',
          { class: `grafico-nodo${i === scelto ? ' scelto' : ''}`, transform: `translate(${X(p.x)} ${Y(p.y)})`, 'data-i': i },
          s('circle', { r: 9, class: 'grafico-presa' }),
          s('text', { class: 'grafico-segno', y: 4, 'text-anchor': 'middle' }, segno),
          s('title', {}, `Punto ${i + 1}${i === 0 ? ' (inizio)' : i === punti.length - 1 ? ' (fine)' : ''}: x ${num(p.x)}, y ${num(p.y)} mm`),
        ),
      );
    });
    svg.replaceChildren(...figli);
    const p = punti[scelto];
    if (!p) return;
    if (document.activeElement !== sel) sel.value = p.continuita ?? 'liscio-in-curvatura';
    if (document.activeElement !== inX) inX.value = num(p.x);
    if (document.activeElement !== inY) inY.value = num(p.y);
  }

  let presa = -1;
  trascina(
    svg,
    (ev) => {
      const g = (ev.target as Element).closest('.grafico-nodo');
      if (!g) return false;
      presa = Number(g.getAttribute('data-i'));
      scelto = presa;
      trascinando = true;
      disegna();
      return true;
    },
    (ev) => {
      const q = puntoIn(svg, ev);
      const x = tondo((q.x - vista.x0) / vista.k);
      const y = tondo((vista.y0 - q.y) / vista.k);
      scrivi(punti.map((p, j) => (j === presa ? { ...p, x, y } : p)));
    },
    () => {
      trascinando = false;
      disegna();
    },
  );
  /** Aggiunge un punto dopo quello più vicino lungo la spezzata. */
  const aggiungi = (x: number, y: number) => {
    let dove = punti.length;
    let meglio = Infinity;
    for (let i = 0; i < punti.length - 1; i++) {
      const a = punti[i];
      const b = punti[i + 1];
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1)));
      const d = Math.hypot(a.x + t * (b.x - a.x) - x, a.y + t * (b.y - a.y) - y);
      if (d < meglio) {
        meglio = d;
        dove = i + 1;
      }
    }
    const ultimo = punti[punti.length - 1];
    if (ultimo && Math.hypot(ultimo.x - x, ultimo.y - y) < meglio) dove = punti.length;
    const nuovi = [...punti];
    nuovi.splice(dove, 0, { x: tondo(x), y: tondo(y) });
    scelto = dove;
    scrivi(nuovi);
  };
  const togli = (i: number) => {
    if (punti.length <= 2) return;
    scelto = Math.max(0, i - 1);
    scrivi(punti.filter((_, j) => j !== i));
  };
  svg.addEventListener('dblclick', (ev) => {
    const g = (ev.target as Element).closest('.grafico-nodo');
    if (g) return togli(Number(g.getAttribute('data-i')));
    const q = puntoIn(svg, ev);
    aggiungi((q.x - vista.x0) / vista.k, (vista.y0 - q.y) / vista.k);
  });
  sel.addEventListener('change', () => scrivi(punti.map((p, i) => (i === scelto ? { ...p, continuita: sel.value as G.ContinuitaPunto } : p))));
  inX.addEventListener('change', () => {
    const n = leggiNumero(inX.value);
    if (n !== null) scrivi(punti.map((p, i) => (i === scelto ? { ...p, x: n } : p)));
  });
  inY.addEventListener('change', () => {
    const n = leggiNumero(inY.value);
    if (n !== null) scrivi(punti.map((p, i) => (i === scelto ? { ...p, y: n } : p)));
  });

  const el = h(
    'div',
    { class: 'grafico-box' },
    svg,
    h(
      'div',
      { class: 'grafico-riga' },
      h('label', { class: 'mini' }, 'x ', inX, ' mm'),
      h('label', { class: 'mini' }, 'y ', inY, ' mm'),
      h('label', { class: 'mini', title: 'Come passa la linea per il punto scelto' }, 'nel punto ', sel),
    ),
    h(
      'div',
      { class: 'grafico-azioni' },
      bottone('+ punto', () => {
        const u = punti[punti.length - 1] ?? { x: 0, y: 0 };
        const p = punti[punti.length - 2] ?? { x: u.x - 10, y: u.y };
        const nuovi = [...punti, { x: tondo(u.x + (u.x - p.x)), y: tondo(u.y + (u.y - p.y)) }];
        scelto = nuovi.length - 1;
        scrivi(nuovi);
      }, 'piccolo', 'Aggiunge un punto in fondo (anche: doppio clic sul disegno)'),
      bottone('− punto', () => togli(scelto), 'piccolo', 'Toglie il punto scelto (anche: doppio clic sul punto)'),
    ),
  );

  return {
    el,
    aggiorna(v) {
      punti = v ?? [];
      scelto = Math.max(0, Math.min(punti.length - 1, scelto));
      disegna();
    },
  };
}
