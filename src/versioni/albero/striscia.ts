/**
 * Albero · la striscia sotto il disegno: i grafici della linea scelta lungo la
 * sua lunghezza, uno sotto l'altro, allineati (sinistra = inizio della linea,
 * destra = fine). Spessore, dove gira (piega), gli altri valori lungo la linea,
 * e la curvatura (solo da leggere). Passando sopra si accende il punto sulla
 * linea. A ogni punto la sua continuità (■ ◆ ● ◎) e a ogni tratto fra due punti
 * il suo andamento: passando sopra una scelta si vede il fantasma della curva.
 */

import { ENVELOPE_CHANNEL_META, grammatica as G, type EnvelopeKnot, type KnotContinuity, type SpanInterpMode } from '../../core';
import { h, num, s } from '../../prove/kit';
import { CANALI, mettiIn, type Selezione } from '../../prove/modello';
import type { Ctx } from './contesto';
import { apriMenu } from './menu';
import { curvatura, lunghezzaDi, uVicino } from './motore';

const NODI: Array<{ v: KnotContinuity; segno: string; t: string }> = [
  { v: 'step', segno: '■', t: 'a gradino' },
  { v: 'C0', segno: '◆', t: 'a spigolo' },
  { v: 'C1', segno: '●', t: 'liscio' },
  { v: 'C2', segno: '◎', t: 'liscio in curvatura' },
];
const TRATTI: Array<{ v: SpanInterpMode; t: string }> = [
  { v: 'auto', t: 'auto' },
  { v: 'linear', t: 'dritto' },
  { v: 'smooth', t: 'morbido' },
  { v: 'step', t: 'gradino' },
];

interface Pista {
  chiave: string;
  nome: string;
  unita: string;
  via: Array<string | number> | null;
  knots: EnvelopeKnot[] | null;
  piatto: number;
  min: number;
  max: number;
  per: number;
  sola?: number[];
  indirizzo: string;
}

export function creaStriscia(ctx: Ctx): { el: HTMLElement; aggiorna: () => void } {
  const titolo = h('span', {});
  const scelte = h('span', { class: 'albero-scelte-grafico', style: 'flex-wrap:wrap' });
  const piu = h('button', { class: 'albero-bt', type: 'button', title: 'Un altro valore lungo la linea' }, '+ grafico');
  const testa = h('div', { class: 'albero-striscia-testa' }, titolo, h('span', { class: 'albero-spazio', style: 'flex:1' }), piu);
  const piste = h('div', { class: 'albero-piste' });
  const rigaScelte = h('div', { class: 'albero-striscia-scelte' }, scelte);
  const el = h('section', { class: 'albero-striscia', 'aria-label': 'Grafici lungo la linea' }, testa, rigaScelte, piste);
  let scelto: { pista: string; i: number; tratto: boolean } | null = null;
  let fantasma: { pista: string; knots: EnvelopeKnot[] } | null = null;
  let firma = '';
  const svgs = new Map<string, { svg: SVGSVGElement; disegna: () => void; p: Pista }>();
  let linea: string | null = null;

  const SX = 6;
  const DX = 6;

  function pisteDi(id: string): Pista[] {
    const lib = ctx.store.get().libreria;
    const def = lib[id] as G.Linea;
    const out: Pista[] = [];
    const canali: G.Canale[] = ['width', ...(Object.keys(def.lungo ?? {}) as G.Canale[]).filter((c) => c !== 'width')];
    for (const c of canali) {
      const k = def.lungo?.[c]?.grafico ?? null;
      const meta = ENVELOPE_CHANNEL_META[c];
      const per = c === 'width' ? ctx.store.get().penna.widthMm : 1;
      const mx = Math.max(c === 'width' ? 3 : meta.max, ...(k ?? []).map((x) => x.v * 1.15));
      out.push({ chiave: `lungo/${c}`, nome: CANALI[c], unita: c === 'width' ? 'mm' : meta.unit ?? '', via: ['lungo', c, 'grafico'], knots: k, piatto: c === 'width' ? 1 : meta.defaultVal ?? 0, min: Math.min(0, ...(k ?? []).map((x) => x.v)), max: mx, per, indirizzo: `lungo/${c}/grafico` });
    }
    (def.passaggi ?? []).forEach((p, i) => {
      if (p.tipo !== 'piega') return;
      const k = p.grafici?.lungo ?? null;
      const vs = (k ?? []).map((x) => x.v);
      out.push({ chiave: `piega-${i}`, nome: 'dove gira', unita: '', via: ['passaggi', i, 'grafici', 'lungo'], knots: k, piatto: 1, min: Math.min(-0.5, ...vs.map((v) => v * 1.1)), max: Math.max(2, ...vs.map((v) => v * 1.1)), per: 1, indirizzo: `passaggi/${p.nome ?? 'piega'}/lungo` });
    });
    return out;
  }

  function scrivi(id: string, p: Pista, k: EnvelopeKnot[] | undefined, gruppo?: string): void {
    if (!p.via) return;
    const via = p.via;
    ctx.store.modifica((lib) => ({ ...lib, [id]: mettiIn(lib[id], via, k && k.length > 0 ? [...k].sort((a, b) => a.u - b.u) : undefined) }), gruppo);
  }

  function pista(id: string, p: Pista, tratto: G.Tratto | undefined): HTMLElement {
    const svg = s('svg', { 'data-pista': p.chiave });
    const sola = p.via === null;
    const box = h('div', { class: `albero-pista${sola ? ' sola-lettura' : ''}` },
      h('div', { class: 'albero-pista-nome' }, h('b', {}, p.nome), h('span', {}, sola ? 'si legge' : p.knots ? `${p.knots.length} punti` : 'piatto: doppio clic')),
      h('div', {}, svg));
    let presa = -1;
    const disegna = () => {
      const W = svg.getBoundingClientRect().width || 600;
      const H = sola ? 40 : 64;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const xDi = (u: number) => SX + u * (W - SX - DX);
      const yDi = (v: number) => H - 6 - ((v - p.min) / (p.max - p.min || 1)) * (H - 12);
      const figli: SVGElement[] = [s('rect', { x: 0, y: 0, width: W, height: H, class: 'sfondo' })];
      for (const t of [0.25, 0.5, 0.75]) figli.push(s('line', { x1: xDi(t), y1: 0, x2: xDi(t), y2: H, class: 'tacca' }));
      if (p.min < 0 && p.max > 0) figli.push(s('line', { x1: SX, y1: yDi(0), x2: W - DX, y2: yDi(0), class: 'tacca' }));
      // Le aperture della linea, come tacche verdi in alto.
      if (tratto) for (const a of ctx.ris().aperture) if (a.tratto?.percorso === tratto.percorso) figli.push(s('rect', { x: xDi(a.u) - 1.5, y: 0, width: 3, height: 5, class: 'apertura-u' }));
      if (sola && p.sola) {
        const n = p.sola.length;
        let d = '';
        p.sola.forEach((v, i) => {
          d += `${i === 0 ? 'M' : 'L'}${xDi(i / (n - 1)).toFixed(1)} ${yDi(Math.max(p.min, Math.min(p.max, v))).toFixed(1)}`;
        });
        figli.push(s('path', { d: `${d}L${xDi(1)} ${yDi(0)}L${xDi(0)} ${yDi(0)}Z`, class: 'area' }), s('path', { d, class: 'curva', 'stroke-width': 1.2 }));
      } else {
        const curva = (k: EnvelopeKnot[] | null) => {
          let d = '';
          for (let i = 0; i <= 160; i++) {
            const u = i / 160;
            const v = G.leggiGrafico(k && k.length > 0 ? k : undefined, u, p.piatto);
            d += `${i === 0 ? 'M' : 'L'}${xDi(u).toFixed(1)} ${yDi(Math.max(p.min, Math.min(p.max, v))).toFixed(1)}`;
          }
          return d;
        };
        const k = p.knots ?? [];
        // I tratti fra due punti: si sceglie il loro andamento.
        for (let i = 0; i < k.length - 1; i++) {
          const r = s('rect', { x: xDi(k[i].u), y: 0, width: Math.max(1, xDi(k[i + 1].u) - xDi(k[i].u)), height: H, class: `campata${scelto && scelto.pista === p.chiave && scelto.tratto && scelto.i === i ? ' scelta' : ''}` });
          r.addEventListener('click', () => {
            scelto = { pista: p.chiave, i, tratto: true };
            ridisegnaTutto();
          });
          figli.push(r);
        }
        figli.push(s('path', { d: curva(p.knots), class: `curva${p.knots ? '' : ' vuota'}` }));
        if (fantasma && fantasma.pista === p.chiave) figli.push(s('path', { d: curva(fantasma.knots), class: 'fantasma' }));
        k.forEach((n, i) => {
          const segno = NODI.find((x) => x.v === (n.continuity ?? 'C1'))?.segno ?? '●';
          const g = s('g', { class: `nodo${scelto && scelto.pista === p.chiave && !scelto.tratto && scelto.i === i ? ' scelto' : ''}`, transform: `translate(${xDi(n.u)} ${yDi(n.v)})`, 'data-i': i },
            s('circle', { r: 8 }), s('text', { y: 4, 'text-anchor': 'middle' }, segno),
            s('title', {}, `al ${num(n.u * 100, 0)}%: ${num(n.v * p.per)} ${p.unita}`));
          figli.push(g);
        });
      }
      const cursore = s('line', { x1: -10, y1: 0, x2: -10, y2: H, class: 'cursore-u' });
      figli.push(cursore);
      svg.replaceChildren(...figli);
      svg.onpointermove = (ev) => {
        const r = svg.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (ev.clientX - r.left - SX) / (r.width - SX - DX)));
        cursore.setAttribute('x1', String(xDi(u)));
        cursore.setAttribute('x2', String(xDi(u)));
        if (presa < 0) ctx.accendi({ u, indirizzo: p.indirizzo, cosa: id });
        else trascina(ev, u, W, H);
      };
      svg.onpointerleave = () => {
        if (presa < 0) ctx.accendi(null);
      };
      function trascina(ev: PointerEvent, u: number, _W: number, Hh: number): void {
        const r = svg.getBoundingClientRect();
        const y = ((ev.clientY - r.top) / r.height) * Hh;
        const v = Math.round((p.min + ((Hh - 6 - y) / (Hh - 12)) * (p.max - p.min)) * 100) / 100;
        const k = [...(p.knots ?? [])];
        const lo = (k[presa - 1]?.u ?? -0.01) + 0.01;
        const hi = (k[presa + 1]?.u ?? 1.01) - 0.01;
        k[presa] = { ...k[presa], u: Math.round(Math.max(lo, Math.min(hi, u)) * 1000) / 1000, v };
        p.knots = k;
        ctx.accendi({ u: k[presa].u, indirizzo: p.indirizzo, cosa: id });
        scrivi(id, p, k, `striscia-${id}-${p.chiave}-${presa}`);
      }
    };
    if (!sola) {
      svg.addEventListener('pointerdown', (ev) => {
        const g = (ev.target as Element).closest('.nodo');
        if (!g) return;
        presa = Number(g.getAttribute('data-i'));
        scelto = { pista: p.chiave, i: presa, tratto: false };
        svg.setPointerCapture(ev.pointerId);
        mostraScelte();
        const su = () => {
          presa = -1;
          svg.removeEventListener('pointerup', su);
          ridisegnaTutto();
        };
        svg.addEventListener('pointerup', su);
      });
      svg.addEventListener('dblclick', (ev) => {
        const g = (ev.target as Element).closest('.nodo');
        const k = [...(p.knots ?? [])];
        if (g) {
          const i = Number(g.getAttribute('data-i'));
          scelto = null;
          scrivi(id, p, k.filter((_, j) => j !== i));
          return;
        }
        const r = svg.getBoundingClientRect();
        const u = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left - SX) / (r.width - SX - DX))) * 1000) / 1000;
        const H = sola ? 40 : 64;
        const y = ((ev.clientY - r.top) / r.height) * H;
        const v = Math.round((p.min + ((H - 6 - y) / (H - 12)) * (p.max - p.min)) * 100) / 100;
        const base = k.length > 0 ? k : [{ u: 0, v: p.piatto, continuity: 'C1' as KnotContinuity }, { u: 1, v: p.piatto, continuity: 'C1' as KnotContinuity }];
        const nuovi = [...base, { u, v, continuity: 'C1' as KnotContinuity }].sort((a, b) => a.u - b.u);
        scelto = { pista: p.chiave, i: nuovi.findIndex((x) => x.u === u && x.v === v), tratto: false };
        scrivi(id, p, nuovi);
      });
    }
    svgs.set(p.chiave, { svg, disegna, p });
    return box;
  }

  /** Le scelte di continuità del punto (o del tratto) scelto, con il fantasma al passaggio. */
  function mostraScelte(): void {
    scelte.replaceChildren();
    if (!scelto || !linea) return;
    const id = linea;
    const p = pisteDi(id).find((x) => x.chiave === scelto?.pista);
    const k = p?.knots;
    if (!p || !k || !k[scelto.i]) return;
    const i = scelto.i;
    const prova = (nuovi: EnvelopeKnot[]) => ({
      sopra: () => {
        fantasma = { pista: p.chiave, knots: nuovi };
        svgs.get(p.chiave)?.disegna();
      },
      via: () => {
        fantasma = null;
        svgs.get(p.chiave)?.disegna();
      },
    });
    const bottone = (testo: string, titolo: string, attivo: boolean, nuovi: EnvelopeKnot[]) => {
      const b = h('button', { type: 'button', class: attivo ? 'scelto' : '', title: titolo }, testo);
      const pr = prova(nuovi);
      b.addEventListener('pointerenter', pr.sopra);
      b.addEventListener('pointerleave', pr.via);
      b.addEventListener('click', () => {
        fantasma = null;
        scrivi(id, p, nuovi);
      });
      return b;
    };
    if (!scelto.tratto) {
      scelte.append(h('span', { class: 'nota' }, `${p.nome}, punto ${i + 1}: `),
        ...NODI.map((n) => bottone(`${n.segno} ${n.t}`, `nel punto: ${n.t}`, (k[i].continuity ?? 'C1') === n.v, k.map((x, j) => (j === i ? { ...x, continuity: n.v, handleMode: 'auto' as const } : x)))));
    }
    if (i < k.length - 1) {
      scelte.append(h('span', { class: 'nota' }, scelto.tratto ? `${p.nome}, fra il punto ${i + 1} e il ${i + 2}: ` : ' · fino al prossimo: '),
        ...TRATTI.map((t) => bottone(t.t, `fino al punto dopo: ${t.t}`, (k[i].spanMode ?? 'auto') === t.v, k.map((x, j) => (j === i ? { ...x, spanMode: t.v } : x)))));
    }
  }

  function ridisegnaTutto(): void {
    for (const v of svgs.values()) v.disegna();
    mostraScelte();
  }

  piu.addEventListener('click', () => {
    if (!linea) return;
    const id = linea;
    const def = ctx.store.get().libreria[id] as G.Linea;
    const mancano = (Object.keys(CANALI) as G.Canale[]).filter((c) => !def.lungo?.[c]?.grafico);
    apriMenu(piu, mancano.map((c) => ({
      testo: CANALI[c],
      fai: () => ctx.store.modifica((l) => ({ ...l, [id]: mettiIn(l[id], ['lungo', c, 'grafico'], [{ u: 0, v: c === 'width' ? 1 : ENVELOPE_CHANNEL_META[c].defaultVal ?? 0.5, continuity: 'C1' }, { u: 1, v: c === 'width' ? 1 : ENVELOPE_CHANNEL_META[c].defaultVal ?? 0.5, continuity: 'C1' }]) })),
    })));
  });

  function aggiorna(): void {
    const st = ctx.store.get();
    const sel: Selezione | null = st.selezione;
    const id = sel && sel.tipo !== 'regola' && st.libreria[sel.id]?.tipo === 'linea' ? sel.id : null;
    el.hidden = id === null;
    if (!id) {
      linea = null;
      return;
    }
    if (linea !== id) scelto = null;
    linea = id;
    const copia = ctx.copia();
    const tratto = ctx.ris().tratti.find((t) => t.percorso === copia);
    const L = tratto ? lunghezzaDi(tratto.punti) : 0;
    titolo.replaceChildren('lungo la linea ', h('b', {}, st.libreria[id].nome), tratto ? ` · ${num(L, 1)} mm` : '');
    const lista = pisteDi(id);
    if (tratto) lista.push({ chiave: 'curvatura', nome: 'curvatura', unita: '1/mm', via: null, knots: null, piatto: 0, min: 0, max: 1, per: 1, indirizzo: 'forma', sola: [] });
    const curv = tratto ? curvatura(tratto.punti, 140) : [];
    const kmax = Math.max(0.05, ...curv.map(Math.abs));
    for (const p of lista) if (p.chiave === 'curvatura') {
      p.sola = curv;
      p.min = -kmax;
      p.max = kmax;
    }
    const f = `${id}|${copia}|${lista.map((p) => p.chiave).join(',')}`;
    if (f !== firma) {
      firma = f;
      svgs.clear();
      piste.replaceChildren(...lista.map((p) => pista(id, p, tratto)));
      requestAnimationFrame(ridisegnaTutto);
    } else {
      // Stesse piste: si aggiornano i dati sul posto (chi trascina un punto non lo perde).
      for (const p of lista) {
        const vecchia = svgs.get(p.chiave);
        if (vecchia) Object.assign(vecchia.p, p);
      }
      requestAnimationFrame(ridisegnaTutto);
    }
    void uVicino;
  }

  return { el, aggiorna };
}
