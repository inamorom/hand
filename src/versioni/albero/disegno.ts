/**
 * Albero · il centro: il disegno grande, con la cosa scelta accesa e il resto
 * più chiaro (non nascosto), e le maniglie sulla linea su cui si lavora:
 *   ● punti di forma (clic: la continuità nel punto, con l'anteprima)
 *   ■ lunghezza in fondo alla linea   ⟳ quanto gira   ◆ spessore lungo la linea
 *   ◦ aperture (le due estreme si trascinano lungo la linea)
 *   ◆ giunto della regola scelta, col braccio dell'angolo e i quattro modi di attaccare
 * Rotella = zoom attorno al mouse; trascinare il foglio vuoto = spostarsi;
 * doppio clic su un segno = l'oggetto che lo contiene.
 */

import { grammatica as G, type KnotContinuity } from '../../core';
import { h, num, s } from '../../prove/kit';
import { coloreDi, type Selezione } from '../../prove/modello';
import { simplePenPathD } from '../../prove/penna';
import type { Ctx } from './contesto';
import { cambiaRegola } from './albero';
import { curvatura, lunghezzaDi, numeroDi, puntoA, scriviAllaFonte, spiegato, trasformazione, uVicino, valutaSicuro } from './motore';
import { calcolaInchiostro, disegnaInchiostro, type Inchiostro } from './penne';

type P = G.Punto;

const PASSAGGI_DI_FORMA = new Set(['allunga', 'piega', 'di-lato', 'tremolio', 'tira-verso-un-lato', 'tropism-vector', 'vector-field-warp', 'curve-transform']);

const CONTINUITA_PUNTO: Array<{ v: G.ContinuitaPunto; segno: string; t: string }> = [
  { v: 'spigolo', segno: '◆', t: 'a spigolo' },
  { v: 'liscio', segno: '●', t: 'liscio' },
  { v: 'liscio-in-curvatura', segno: '◎', t: 'liscio in curvatura' },
];
const MODI_GIUNTO: Array<{ segno: string; t: string; f: (r: G.Regola) => G.Regola; scelto: (g: G.GiuntoPosato) => boolean }> = [
  { segno: '◆', t: 'a spigolo', f: (r) => ({ ...r, come: { ...r.come, continuita: 'spigolo', stacco: false } }), scelto: (g) => !g.stacco && g.continuita === 'spigolo' },
  { segno: '●', t: 'liscio: stessa direzione', f: (r) => ({ ...r, come: { ...r.come, continuita: 'liscio', stacco: false } }), scelto: (g) => !g.stacco && (g.continuita === 'liscio' || g.continuita === 'liscio-pari-velocita') },
  { segno: '◎', t: 'liscio in curvatura', f: (r) => ({ ...r, come: { ...r.come, continuita: 'liscio-in-curvatura', stacco: false } }), scelto: (g) => !g.stacco && g.continuita === 'liscio-in-curvatura' },
  { segno: '✂', t: 'stacco di penna', f: (r) => ({ ...r, come: { ...r.come, stacco: true } }), scelto: (g) => g.stacco },
];

export function creaDisegno(ctx: Ctx): { el: HTMLElement; aggiorna: () => void; adatta: () => void; vista: () => { x: number; y: number; w: number; h: number }; svgVettore: () => string; pngInchiostro: () => Promise<Blob | null> } {
  const tela = h('canvas', { 'aria-hidden': 'true' });
  const svg = s('svg', { class: 'albero-svg', role: 'img', 'aria-label': 'Il disegno' });
  const zoomMeno = h('button', { class: 'albero-bt icona', type: 'button', title: 'Più piccolo (rotella)' }, '−');
  const zoomPiu = h('button', { class: 'albero-bt icona', type: 'button', title: 'Più grande (rotella)' }, '+');
  const tutto = h('button', { class: 'albero-bt', type: 'button', title: 'Tutto il disegno nella finestra' }, '⤢ tutto');
  const misura = h('span', { class: 'albero-misura' });
  const attrezzi = h('div', { class: 'albero-attrezzi' }, zoomMeno, zoomPiu, tutto, misura);
  const bSegno = h('button', { class: 'albero-bt', type: 'button', title: 'Il segno veloce: si aggiorna mentre trascini' }, 'segno');
  const bInchiostro = h('button', { class: 'albero-bt', type: 'button', title: 'La penna vera e la carta (si calcola quando lasci il mouse)' }, 'inchiostro');
  const bPettine = h('button', { class: 'albero-bt', type: 'button', title: 'Il pettine della curvatura sulla linea scelta: peli lunghi = curva stretta' }, '⫶ pettine');
  const vistaEl = h('div', { class: 'albero-vista' }, bPettine, h('span', { class: 'albero-gruppo-bt' }, bSegno, bInchiostro));
  const problemi = h('div', { class: 'albero-problemi', role: 'status' });
  const attesa = h('div', { class: 'albero-attesa' });
  const sola = h('div', { class: 'albero-sola' });
  const anello = h('div', { class: 'albero-anello' });
  anello.hidden = true;
  const el = h('div', { class: 'albero-tela' }, tela, svg, vistaEl, attrezzi, problemi, attesa, anello, sola);

  // --- la camera ---------------------------------------------------------------
  let cam = { cx: 0, cy: 0, k: 4 };
  let dimensione = { w: 800, h: 600 };
  let ultimoClicLinea = { t: -1e9, x: 0, y: 0 };
  /** Nuove misure della tela: l'angolo in alto a sinistra resta fermo (la striscia che compare sotto non fa saltare il disegno). */
  function rimisura(): void {
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return;
    if (r.width !== dimensione.w || r.height !== dimensione.h) {
      cam.cx += (r.width - dimensione.w) / (2 * cam.k);
      cam.cy -= (r.height - dimensione.h) / (2 * cam.k);
      dimensione = { w: r.width, h: r.height };
    }
  }
  let chiaveAdatta = '';
  const X = (x: number) => dimensione.w / 2 + (x - cam.cx) * cam.k;
  const Y = (y: number) => dimensione.h / 2 - (y - cam.cy) * cam.k;
  const mm = (px: number, py: number): P => ({ x: cam.cx + (px - dimensione.w / 2) / cam.k, y: cam.cy - (py - dimensione.h / 2) / cam.k });
  const locale = (ev: { clientX: number; clientY: number }) => {
    const r = svg.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  // Finché Gio non sposta o ingrandisce la vista a mano, il disegno resta tutto dentro anche quando cresce.
  let camAMano = false;
  function adatta(): void {
    camAMano = false;
    const ris = ctx.ris();
    const tutti = ris.tratti.flatMap((t) => t.punti);
    const r = el.getBoundingClientRect();
    dimensione = { w: r.width || 800, h: r.height || 600 };
    if (tutti.length === 0) {
      cam = { cx: 0, cy: 0, k: 4 };
      return;
    }
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const k = Math.min((dimensione.w - 140) / Math.max(x1 - x0, 5), (dimensione.h - 120) / Math.max(y1 - y0, 5));
    cam = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: Math.max(0.5, Math.min(60, k)) };
  }
  const zoomA = (f: number, px = dimensione.w / 2, py = dimensione.h / 2) => {
    const prima = mm(px, py);
    camAMano = true;
    cam.k = Math.max(0.3, Math.min(200, cam.k * f));
    const dopo = mm(px, py);
    cam.cx += prima.x - dopo.x;
    cam.cy += prima.y - dopo.y;
    disegna();
  };
  zoomMeno.addEventListener('click', () => zoomA(1 / 1.3));
  zoomPiu.addEventListener('click', () => zoomA(1.3));
  tutto.addEventListener('click', () => {
    adatta();
    disegna();
  });
  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const p = locale(ev);
    zoomA(Math.exp(-ev.deltaY * 0.0015), p.x, p.y);
  }, { passive: false });

  bSegno.addEventListener('click', () => ctx.cambiaVista({ inchiostro: false }));
  bInchiostro.addEventListener('click', () => ctx.cambiaVista({ inchiostro: true }));
  bPettine.addEventListener('click', () => ctx.cambiaVista({ pettine: !ctx.vista.pettine }));

  // Spostarsi trascinando il foglio vuoto; un clic sul vuoto sceglie la scena.
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.button !== 1) return;
    const t = ev.target as Element;
    if (t !== svg && !t.classList.contains('albero-vuoto')) return;
    const p0 = locale(ev);
    const c0 = { ...cam };
    let mosso = false;
    svg.setPointerCapture(ev.pointerId);
    el.classList.add('mano', 'tiro');
    const muovi = (e: PointerEvent) => {
      const p = locale(e);
      if (!mosso && Math.hypot(p.x - p0.x, p.y - p0.y) < 4) return;
      mosso = true;
      camAMano = true;
      cam.cx = c0.cx - (p.x - p0.x) / cam.k;
      cam.cy = c0.cy + (p.y - p0.y) / cam.k;
      disegna();
    };
    const su = () => {
      svg.removeEventListener('pointermove', muovi);
      svg.removeEventListener('pointerup', su);
      el.classList.remove('mano', 'tiro');
      // Il secondo clic di un doppio clic su una linea (che nel frattempo si è spostata) non svuota la scelta.
      if (!mosso && !(performance.now() - ultimoClicLinea.t < 500 && Math.hypot(p0.x - ultimoClicLinea.x, p0.y - ultimoClicLinea.y) < 10)) ctx.scegli(null);
    };
    svg.addEventListener('pointermove', muovi);
    svg.addEventListener('pointerup', su);
  });

  // Doppio clic: si sale all'oggetto che contiene la copia appena scelta (anche se, fra i due clic, il disegno si è rifatto).
  svg.addEventListener('dblclick', (ev) => {
    if ((ev.target as Element).closest('.albero-maniglia')) return;
    const c = ctx.copia();
    if (!c) return;
    const ris = ctx.ris();
    let p = c;
    while (p.includes('/')) {
      p = p.slice(0, p.lastIndexOf('/'));
      const su = ris.copie.find((x) => x.percorso === p);
      if (su && su.tipo === 'oggetto') {
        ctx.scegli({ tipo: 'cosa', id: su.id }, p);
        return;
      }
    }
  });

  /** Una maniglia trascinabile: `muovi` riceve il punto in mm. */
  function maniglia(g: SVGGElement, inizia: () => void, muovi: (p: P, e: PointerEvent) => void, clic?: () => void): void {
    g.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      ev.preventDefault();
      const p0 = locale(ev);
      let mosso = false;
      (g as unknown as Element).setPointerCapture(ev.pointerId);
      inizia();
      const m = (e: PointerEvent) => {
        const p = locale(e);
        if (!mosso && Math.hypot(p.x - p0.x, p.y - p0.y) < 3) return;
        mosso = true;
        trascinando = true;
        muovi(mm(p.x, p.y), e);
      };
      const su = () => {
        g.removeEventListener('pointermove', m);
        g.removeEventListener('pointerup', su);
        trascinando = false;
        if (!mosso) clic?.();
        else programmaInchiostro();
      };
      g.addEventListener('pointermove', m);
      g.addEventListener('pointerup', su);
    });
  }
  let trascinando = false;

  // --- l'anello delle scelte (continuità di un punto o di un giunto) ---------
  function apriAnello(px: number, py: number, voci: Array<{ segno: string; t: string; scelto: boolean; sopra: () => void; fai: () => void }>): void {
    anello.replaceChildren(...voci.map((v) => {
      const b = h('button', { type: 'button', title: v.t, class: v.scelto ? 'scelto' : '' }, v.segno);
      b.addEventListener('pointerenter', v.sopra);
      b.addEventListener('pointerleave', () => ctx.mostraFantasma(null));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.mostraFantasma(null);
        v.fai();
      });
      return b;
    }));
    anello.style.left = `${px}px`;
    anello.style.top = `${py + 22}px`;
    anello.hidden = false;
  }
  let anelloPer = '';

  // --- l'inchiostro vero ---------------------------------------------------------
  let ink: Inchiostro | null = null;
  let inkK = 0;
  let timer = 0;
  const chiaveInk = () => {
    const st = ctx.store.get();
    return `${JSON.stringify(ctx.vista.carta)}|${ctx.vista.penna}|${st.radice}|${st.seme}`;
  };
  let ultimaLib: G.Libreria | null = null;
  function programmaInchiostro(): void {
    if (!ctx.vista.inchiostro) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (trascinando) return programmaInchiostro();
      const st = ctx.store.get();
      const k = chiaveInk();
      if (ink && ink.chiave === k && ultimaLib === st.libreria && inkK > 0 && cam.k / inkK < 1.7 && inkK / cam.k < 2.5) return disegna();
      attesa.textContent = 'inchiostro…';
      attesa.hidden = false;
      setTimeout(() => {
        try {
          ink = calcolaInchiostro(ctx.ris().strokes, ctx.vista.carta, ctx.vista.penna, Math.max(14, Math.min(48, cam.k * (window.devicePixelRatio || 1))), k);
          inkK = cam.k;
          ultimaLib = st.libreria;
          attesa.textContent = `inchiostro in ${Math.round(ink.ms)} ms`;
        } catch (e) {
          attesa.textContent = `inchiostro non riuscito: ${(e as Error).message}`;
        }
        disegna();
        setTimeout(() => {
          if (attesa.textContent?.startsWith('inchiostro in')) attesa.hidden = true;
        }, 1800);
      }, 20);
    }, 260);
  }

  // --- disegnare -------------------------------------------------------------
  const fantasmi = new WeakMap<G.Libreria, G.Risultato>();
  function pathMm(punti: P[]): string {
    return punti.map((p, i) => `${i === 0 ? 'M' : 'L'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  }

  function disegna(): void {
    rimisura();
    svg.setAttribute('viewBox', `0 0 ${dimensione.w} ${dimensione.h}`);
    const st = ctx.store.get();
    const lib = st.libreria;
    const ris = ctx.ris();
    const sel = st.selezione;
    const copia = ctx.copia();
    const acc = ctx.accento;
    const v = ctx.vista;

    const vistaMm = vistaInMm();
    misura.textContent = `${num(vistaMm.w, 0)} × ${num(vistaMm.h, 0)} mm`;
    bSegno.classList.toggle('acceso', !v.inchiostro);
    bInchiostro.classList.toggle('acceso', v.inchiostro);
    bPettine.classList.toggle('acceso', v.pettine);

    // Inchiostro vero: disegnato sotto, il segno veloce sparisce (resta per i clic).
    const inkPronto = v.inchiostro && ink && ink.chiave === chiaveInk() && ultimaLib === st.libreria;
    tela.hidden = !v.inchiostro || !ink;
    if (v.inchiostro && ink) {
      disegnaInchiostro(tela, ink, vistaMm, v.carta);
      tela.style.opacity = inkPronto ? '1' : '0.35';
    }
    if (v.inchiostro && !inkPronto) programmaInchiostro();
    el.style.background = v.inchiostro ? 'transparent' : '#fff';

    // Che cosa è scelto: le copie della cosa, o quello che la regola ha attaccato.
    const scelte = new Set<string>();
    if (sel?.tipo === 'cosa' || sel?.tipo === 'gruppo') for (const c of ris.copie) if (c.id === sel.id) scelte.add(c.percorso);
    if (sel?.tipo === 'regola') for (const g of ris.giunti) if (g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome) scelte.add(g.percorso);
    const accese = new Set<string>();
    if (acc?.cosa && !acc.indirizzo) for (const c of ris.copie) if (c.id === acc.cosa) accese.add(c.percorso);
    if (acc?.regola) for (const g of ris.giunti) if (g.regola === acc.regola.nome && g.oggetto === lib[acc.regola.oggetto]?.nome) accese.add(g.percorso);
    const dentro = (percorso: string, insieme: Set<string>): boolean => {
      for (const c of insieme) if (percorso === c || percorso.startsWith(`${c}/`)) return true;
      return false;
    };
    const tuttoScelto = sel === null || (sel.tipo === 'cosa' && sel.id === ctx.radiceVista());
    const colore = sel ? coloreDi(sel.tipo === 'cosa' ? (lib[sel.id]?.tipo ?? 'linea') : sel.tipo) : '#888';

    const figli: SVGElement[] = [s('rect', { x: 0, y: 0, width: dimensione.w, height: dimensione.h, class: 'albero-vuoto', fill: 'transparent' })];
    const aloni: SVGElement[] = [];
    const inchiostro = s('g', { transform: `matrix(${cam.k} 0 0 ${cam.k} ${dimensione.w / 2 - cam.cx * cam.k} ${dimensione.h / 2 + cam.cy * cam.k})` });
    const prese: SVGElement[] = [];
    const sopra: SVGElement[] = [];
    for (const t of ris.tratti) {
      const d = pathMm(t.punti);
      const inSel = dentro(t.percorso, scelte);
      const inCopia = copia !== null && dentro(t.percorso, new Set([copia]));
      if (inCopia && !tuttoScelto) aloni.push(s('path', { d, class: 'albero-alone', stroke: colore, 'stroke-width': 11, opacity: 0.32 }));
      else if (inSel && !tuttoScelto) aloni.push(s('path', { d, class: 'albero-alone', stroke: colore, 'stroke-width': 7, opacity: 0.18 }));
      if (dentro(t.percorso, accese)) aloni.push(s('path', { d, class: 'albero-alone', stroke: '#1d4ed8', 'stroke-width': 9, opacity: 0.22 }));
      if (t.costruzione) {
        sopra.push(s('path', { d, fill: 'none', stroke: '#9aa1ad', 'stroke-width': 1, 'stroke-dasharray': '4 3', opacity: tuttoScelto || inSel ? 0.9 : 0.4 }));
      } else if (t.stroke && !inkPronto) {
        inchiostro.append(s('path', { d: simplePenPathD(t.stroke, st.penna), fill: t.stroke.inkColor || '#111214', class: `albero-ink${!tuttoScelto && !inSel ? ' dietro' : ''}` }));
      }
      const c = ris.copie.find((x) => x.percorso === t.percorso);
      if (!c) continue;
      const presa = s('path', { d, class: 'albero-presa-linea', 'stroke-width': 12, 'data-percorso': t.percorso, 'data-linea': c.id },
        s('title', {}, `${lib[c.id]?.nome ?? c.id} — clic: questa linea · doppio clic: l'oggetto che la contiene`));
      presa.addEventListener('click', (e) => {
        if (e.detail > 1) return;
        const l = locale(e);
        ultimoClicLinea = { t: performance.now(), x: l.x, y: l.y };
        ctx.scegli({ tipo: 'cosa', id: c.id }, t.percorso);
      });
      presa.addEventListener('pointerenter', () => {
        if (!trascinando) ctx.accendi({ cosa: c.id });
      });
      presa.addEventListener('pointerleave', () => {
        if (!trascinando) ctx.accendi(null);
      });
      prese.push(presa);
    }
    figli.push(...aloni, inchiostro, ...sopra);

    // Anteprima fantasma.
    if (ctx.fantasma) {
      let f = fantasmi.get(ctx.fantasma);
      if (!f) {
        const fl = ctx.fantasma;
        const nuova = Object.keys(fl).find((k) => !lib[k] && fl[k].tipo === 'oggetto');
        f = valutaSicuro(fl, nuova ?? ctx.radiceVista(), st.seme, false);
        fantasmi.set(ctx.fantasma, f);
      }
      const g = s('g', { 'pointer-events': 'none' });
      for (const t of f.tratti) if (!t.costruzione) g.append(s('path', { d: pathMm(t.punti), class: 'albero-fantasma', 'stroke-width': 1.6 }));
      figli.push(g);
    }
    figli.push(...prese);

    // La linea su cui si lavora.
    const tratto = copia ? ris.tratti.find((t) => t.percorso === copia) : undefined;
    const lineaId = sel && sel.tipo !== 'regola' && lib[sel.id]?.tipo === 'linea' ? sel.id : null;
    if (tratto && lineaId && v.pettine) figli.push(pettine(tratto.punti));
    if (tratto && lineaId) figli.push(...manigliaLinea(lineaId, tratto, sel as Selezione, ris));
    if (tratto && acc?.u !== undefined) {
      const q = puntoA(tratto.punti, acc.u).p;
      figli.push(s('circle', { cx: X(q.x), cy: Y(q.y), r: 6, fill: '#1d4ed8', opacity: 0.85, 'pointer-events': 'none' }));
    }

    // Aperture: del gruppo scelto o della linea scelta, o quelle accese da una riga.
    const etichettaRegola = sel?.tipo === 'regola' ? (lib[sel.id] as G.Oggetto | undefined)?.regole?.find((x) => x.nome === sel.nome)?.dove.etichetta : undefined;
    const accAperture = acc?.indirizzo?.startsWith('aperture/') ? acc.indirizzo.split('/')[1] : undefined;
    for (const a of ris.aperture) {
      const suLinea = a.tratto && lineaId && a.tratto.percorso === copia;
      const delGruppo = sel?.tipo === 'gruppo' && a.tratto && a.tratto.linea === lib[sel.id]?.nome && a.etichetta === sel.etichetta;
      const dellaRegola = sel?.tipo === 'regola' && a.etichetta === etichettaRegola;
      const accesa = accAperture !== undefined && a.etichetta === accAperture && (!acc?.cosa || a.tratto?.linea === lib[acc.cosa]?.nome);
      if (!suLinea && !delGruppo && !accesa && !(dellaRegola && a.usate < a.capienza)) continue;
      const forte = delGruppo || accesa;
      const rr = forte ? 7.5 : 5;
      const q = { x: X(a.pos.x), y: Y(a.pos.y) };
      const g = s('g', { class: 'albero-maniglia', 'data-apertura': `${a.etichetta}#${a.numero}`, style: 'cursor:pointer' },
        s('line', { x1: q.x, y1: q.y, x2: q.x + Math.cos(a.dir) * (rr + 7), y2: q.y - Math.sin(a.dir) * (rr + 7), stroke: '#0e8f83', 'stroke-width': 1.4 }),
        s('circle', { cx: q.x, cy: q.y, r: rr, fill: a.usate >= a.capienza ? '#0e8f83' : '#fff', stroke: '#0e8f83' }),
        s('title', {}, `aperture «${a.etichetta}» numero ${a.numero}: ${a.usate >= a.capienza ? 'occupata' : 'libera'}`));
      if (forte) g.append(s('text', { x: q.x, y: q.y + 4, 'text-anchor': 'middle', style: `fill:${a.usate >= a.capienza ? '#fff' : '#0e8f83'}` }, String(a.numero)));
      const idLinea = a.tratto ? Object.keys(lib).find((k) => lib[k].tipo === 'linea' && lib[k].nome === a.tratto?.linea) : undefined;
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (idLinea) ctx.scegli({ tipo: 'gruppo', id: idLinea, etichetta: a.etichetta }, a.tratto?.percorso ?? null);
      });
      figli.push(g);
    }
    // Le maniglie "da" e "a" del gruppo scelto.
    if (sel?.tipo === 'gruppo' && tratto && sel.etichetta !== 'inizio' && sel.etichetta !== 'fine') figli.push(...maniglieGruppo(sel, tratto));

    // Giunti: quelli della regola scelta (con braccio e anello), o tutti quelli dell'oggetto scelto, piccoli.
    const oggScelto = sel?.tipo === 'cosa' && lib[sel.id]?.tipo === 'oggetto' ? lib[sel.id].nome : null;
    let giuntoAnello: G.GiuntoPosato | null = null;
    for (const g of ris.giunti) {
      const dellaRegola = sel?.tipo === 'regola' && g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome;
      const accesoG = acc?.regola && g.regola === acc.regola.nome && g.oggetto === lib[acc.regola.oggetto]?.nome;
      // Anche il giunto dove attacca la copia su cui si lavora: si sceglie col clic.
      const suoGiunto = copia !== null && g.percorso === copia && sel?.tipo !== 'regola';
      if (!dellaRegola && !accesoG && !suoGiunto && g.oggetto !== oggScelto) continue;
      const q = { x: X(g.pos.x), y: Y(g.pos.y) };
      const mio = dellaRegola && (copia === g.percorso || (!ris.giunti.some((x) => x.percorso === copia) && !giuntoAnello));
      const rr = dellaRegola ? 6.5 : 4.5;
      const rombo = s('g', { class: `albero-maniglia${accesoG ? ' accesa' : ''}`, 'data-giunto': g.percorso, style: 'cursor:pointer' },
        s('path', { class: 'corpo', d: `M${q.x - rr} ${q.y}L${q.x} ${q.y - rr}L${q.x + rr} ${q.y}L${q.x} ${q.y + rr}Z`, fill: mio ? '#d6336c' : '#fff', stroke: '#d6336c' }),
        s('title', {}, `giunto della regola «${g.regola}» (${g.oggetto}), apertura «${g.etichetta}» n. ${g.apertura}`));
      const idOgg = Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === g.oggetto);
      rombo.addEventListener('click', (e) => {
        e.stopPropagation();
        if (idOgg) ctx.scegli({ tipo: 'regola', id: idOgg, nome: g.regola }, g.percorso);
      });
      figli.push(rombo);
      if (mio && idOgg) {
        giuntoAnello = g;
        figli.push(...manigliaGiunto(g, idOgg, ris));
      }
    }
    svg.replaceChildren(...figli);

    // L'anello dei modi di attaccare, sotto il giunto scelto.
    if (giuntoAnello && sel?.tipo === 'regola') {
      const g = giuntoAnello;
      const id = sel.id;
      const nome = sel.nome;
      const chiave = `${g.percorso}|${g.continuita}|${g.stacco}`;
      if (anelloPer !== chiave || anello.hidden) {
        anelloPer = chiave;
        apriAnello(X(g.pos.x), Y(g.pos.y), MODI_GIUNTO.map((m) => ({
          segno: m.segno,
          t: m.t,
          scelto: m.scelto(g),
          sopra: () => ctx.mostraFantasma(cambiaRegola(ctx.store.get().libreria, id, nome, m.f)),
          fai: () => ctx.store.modifica((l) => cambiaRegola(l, id, nome, m.f)),
        })));
      } else {
        anello.style.left = `${X(g.pos.x)}px`;
        anello.style.top = `${Y(g.pos.y) + 22}px`;
      }
    } else if (!anelloPer.startsWith('punto')) {
      anello.hidden = true;
      anelloPer = '';
    }

    // La cosa scelta non è sul foglio: la si guarda da sola, e lo si dice.
    const rv = ctx.radiceVista();
    sola.hidden = rv === st.radice;
    if (rv !== st.radice) {
      const metti = h('button', { class: 'albero-bt', type: 'button' }, '⌂ mettila sul foglio');
      metti.addEventListener('click', () => ctx.store.set({ radice: rv, copia: null }, { storia: true }));
      const torna = h('button', { class: 'albero-bt', type: 'button' }, `torna a «${lib[st.radice]?.nome ?? st.radice}»`);
      torna.addEventListener('click', () => ctx.scegli({ tipo: 'cosa', id: st.radice }));
      sola.replaceChildren(h('span', {}, `«${lib[rv]?.nome ?? rv}» da sola: non è sul foglio`), metti, torna);
    }
    problemi.hidden = ris.problemi.length === 0;
    problemi.replaceChildren(
      h('b', {}, ris.problemi.length === 1 ? 'Una cosa non si è potuta fare come scritto' : `${ris.problemi.length} cose non si sono potute fare come scritto`),
      h('div', {}, ...ris.problemi.slice(0, 4).map((p) => h('div', {}, `${p.dove}: ${p.testo}`))),
    );
  }

  // --- le maniglie di una linea ------------------------------------------------
  function manigliaLinea(id: string, tratto: G.Tratto, sel: Selezione, ris: G.Risultato): SVGElement[] {
    const lib = ctx.store.get().libreria;
    const def = lib[id] as G.Linea;
    const out: SVGElement[] = [];
    const percorso = tratto.percorso;
    const acc = ctx.accento?.indirizzo ?? '';
    const passi = (def.passaggi ?? []).filter((p) => !p.spento);
    const formaCambia = passi.some((p) => PASSAGGI_DI_FORMA.has(p.tipo));

    // 1 · Punti di forma (quando la forma è fatta a mano e nessun passaggio la piega).
    if ('punti' in def.forma && !formaCambia) {
      const punti = def.forma.punti;
      const sola = valutaSicuro({ [id]: { ...def, inizio: false, fine: false, aperture: [] } }, id, 'a', false).tratti[0]?.punti ?? [];
      const T = trasformazione(sola, tratto.punti);
      if (T) {
        punti.forEach((p, i) => {
          const q = T.a(p);
          const segno = CONTINUITA_PUNTO.find((c) => c.v === (p.continuita ?? 'liscio-in-curvatura'))?.segno ?? '◎';
          const g = s('g', { class: `albero-maniglia${acc.startsWith('forma') ? ' accesa' : ''}`, 'data-maniglia': `punto-${i}` },
            s('circle', { cx: X(q.x), cy: Y(q.y), r: 7, fill: '#111214', stroke: '#fff' }),
            s('text', { x: X(q.x), y: Y(q.y) + 4, 'text-anchor': 'middle' }, segno),
            s('title', {}, `punto ${i + 1} — trascina; clic: la continuità qui`));
          let base: G.PuntoForma[] = punti;
          maniglia(g, () => {
            base = ((ctx.store.get().libreria[id] as G.Linea).forma as { punti: G.PuntoForma[] }).punti;
          }, (m) => {
            const l = T.da(m);
            const nuovi = base.map((x, j) => (j === i ? { ...x, x: Math.round(l.x * 10) / 10, y: Math.round(l.y * 10) / 10 } : x));
            ctx.store.modifica((lb) => ({ ...lb, [id]: { ...(lb[id] as G.Linea), forma: { punti: nuovi } } }), `punto-${id}-${i}`);
          }, () => {
            anelloPer = `punto-${i}`;
            const ora = ((ctx.store.get().libreria[id] as G.Linea).forma as { punti: G.PuntoForma[] }).punti;
            const con = (c: G.ContinuitaPunto) => (lb: G.Libreria) => ({ ...lb, [id]: { ...(lb[id] as G.Linea), forma: { punti: ora.map((x, j) => (j === i ? { ...x, continuita: c } : x)) } } });
            apriAnello(X(q.x), Y(q.y), CONTINUITA_PUNTO.map((c) => ({
              segno: c.segno,
              t: c.t,
              scelto: (ora[i].continuita ?? 'liscio-in-curvatura') === c.v,
              sopra: () => ctx.mostraFantasma(con(c.v)(ctx.store.get().libreria)),
              fai: () => {
                anelloPer = '';
                anello.hidden = true;
                ctx.store.modifica(con(c.v));
              },
            })));
          });
          out.push(g);
        });
      }
    }

    // 2 · Lunghezza: un quadratino in fondo alla linea.
    const allunga = passi.find((p) => p.tipo === 'allunga');
    if (allunga && tratto.punti.length > 1) {
      const fine = tratto.punti[tratto.punti.length - 1];
      const inizio = tratto.punti[0];
      const ora = Number(spiegato(ris, percorso, `passaggi/${allunga.nome ?? 'allunga'}/di`)?.valore ?? numeroDi(allunga.valori?.di, 1));
      const g = s('g', { class: `albero-maniglia${acc.includes('allunga') ? ' accesa' : ''}`, 'data-maniglia': 'lunghezza' },
        s('rect', { x: X(fine.x) - 6, y: Y(fine.y) - 6, width: 12, height: 12, fill: '#fff', stroke: '#111214', rx: 2 }),
        s('title', {}, `lunghezza: ${num(lunghezzaDi(tratto.punti), 1)} mm — trascina`));
      const corda0 = Math.hypot(fine.x - inizio.x, fine.y - inizio.y) || 1;
      maniglia(g, () => undefined, (m) => {
        const d = Math.hypot(m.x - inizio.x, m.y - inizio.y);
        const n = Math.max(0.05, Math.round(ora * (d / corda0) * 100) / 100);
        ctx.store.modifica((lb) => scriviAllaFonte(lb, ris, id, percorso, `passaggi/${allunga.nome ?? 'allunga'}/di`, n), `allunga-${percorso}`);
      });
      out.push(g);
      out.push(s('text', { x: X(fine.x) + 10, y: Y(fine.y) - 9, class: 'albero-etichetta-tela' }, `${num(lunghezzaDi(tratto.punti), 1)} mm`));
    }

    // 3 · Quanto gira: un cerchietto ⟳ accanto a metà linea; si gira attorno all'inizio.
    const piega = passi.find((p) => p.tipo === 'piega');
    if (piega && tratto.punti.length > 1) {
      const m = puntoA(tratto.punti, 0.55);
      const off = { x: -Math.sin(m.dir), y: Math.cos(m.dir) };
      const qx = X(m.p.x) + off.x * 22;
      const qy = Y(m.p.y) - off.y * 22;
      const ora = Number(spiegato(ris, percorso, `passaggi/${piega.nome ?? 'piega'}/gradi`)?.valore ?? numeroDi(piega.valori?.gradi, 0));
      const g = s('g', { class: `albero-maniglia${acc.includes('piega') ? ' accesa' : ''}`, 'data-maniglia': 'piega' },
        s('circle', { cx: qx, cy: qy, r: 9, fill: '#fff', stroke: '#111214' }),
        s('text', { x: qx, y: qy + 4.5, 'text-anchor': 'middle', style: 'fill:#111214;font-size:13px' }, '⟳'),
        s('title', {}, `quanto gira: ${num(ora, 0)}° — trascina attorno all'inizio`));
      const c = tratto.punti[0];
      let a0 = 0;
      let accum = 0;
      let prec = 0;
      maniglia(g, () => {
        accum = 0;
        a0 = NaN;
      }, (p) => {
        const a = Math.atan2(p.y - c.y, p.x - c.x);
        if (Number.isNaN(a0)) {
          a0 = a;
          prec = a;
          return;
        }
        let d = a - prec;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        accum += d;
        prec = a;
        const n = Math.round(ora + (accum * 180) / Math.PI * 2);
        ctx.store.modifica((lb) => scriviAllaFonte(lb, ris, id, percorso, `passaggi/${piega.nome ?? 'piega'}/gradi`, n), `piega-${percorso}`);
      });
      out.push(g);
    }

    // 4 · Spessore lungo la linea: un rombo per ogni punto del grafico, più lontano = più spesso.
    const grafico = def.lungo?.width?.grafico;
    if (grafico && tratto.punti.length > 1) {
      grafico.forEach((k, i) => {
        const m = puntoA(tratto.punti, k.u);
        const nx = -Math.sin(m.dir);
        const ny = Math.cos(m.dir);
        const off = 10 + k.v * 14;
        const qx = X(m.p.x) + nx * off;
        const qy = Y(m.p.y) - ny * off;
        const g = s('g', { class: `albero-maniglia${acc.startsWith('lungo/width') ? ' accesa' : ''}`, 'data-maniglia': `spessore-${i}` },
          s('line', { x1: X(m.p.x), y1: Y(m.p.y), x2: qx, y2: qy, stroke: '#111214', 'stroke-width': 1, 'stroke-dasharray': '2 2' }),
          s('path', { class: 'corpo', d: `M${qx - 5} ${qy}L${qx} ${qy - 5}L${qx + 5} ${qy}L${qx} ${qy + 5}Z`, fill: '#ffe08a', stroke: '#111214' }),
          s('title', {}, `spessore al ${num(k.u * 100, 0)}%: ×${num(k.v)} — trascina lontano dalla linea per ingrossare`));
        maniglia(g, () => undefined, (p) => {
          const dx = (p.x - m.p.x) * cam.k;
          const dy = (p.y - m.p.y) * cam.k;
          const d = dx * nx + dy * ny;
          const v = Math.max(0, Math.round(((d - 10) / 14) * 100) / 100);
          ctx.store.modifica((lb) => {
            const l = lb[id] as G.Linea;
            const gr = (l.lungo?.width?.grafico ?? []).map((x, j) => (j === i ? { ...x, v } : x));
            return { ...lb, [id]: { ...l, lungo: { ...l.lungo, width: { ...l.lungo?.width, grafico: gr } } } };
          }, `spessore-${id}-${i}`);
        });
        out.push(g);
      });
    }
    void sel;
    return out;
  }

  function maniglieGruppo(sel: Extract<Selezione, { tipo: 'gruppo' }>, tratto: G.Tratto): SVGElement[] {
    const lib = ctx.store.get().libreria;
    const def = lib[sel.id] as G.Linea;
    const i = (def.aperture ?? []).findIndex((g) => g.etichetta === sel.etichetta);
    if (i < 0) return [];
    const gr = def.aperture?.[i] as G.Gruppo;
    const out: SVGElement[] = [];
    for (const capo of ['da', 'a'] as const) {
      const u = (gr[capo] ?? (capo === 'da' ? 0 : 100)) / 100;
      const m = puntoA(tratto.punti, u);
      const nx = -Math.sin(m.dir);
      const ny = Math.cos(m.dir);
      const qx = X(m.p.x) - nx * 16;
      const qy = Y(m.p.y) + ny * 16;
      const g = s('g', { class: 'albero-maniglia', 'data-maniglia': `gruppo-${capo}` },
        s('line', { x1: X(m.p.x), y1: Y(m.p.y), x2: qx, y2: qy, stroke: '#0e8f83', 'stroke-width': 1.5 }),
        s('rect', { x: qx - 7, y: qy - 7, width: 14, height: 14, rx: 3, fill: '#0e8f83', stroke: '#fff' }),
        s('text', { x: qx, y: qy + 4, 'text-anchor': 'middle' }, capo === 'da' ? '[' : ']'),
        s('title', {}, `${capo === 'da' ? 'da' : 'fino a'} ${num(u * 100, 0)}% della linea — trascina lungo la linea`));
      maniglia(g, () => undefined, (p) => {
        const nu = Math.round(uVicino(tratto.punti, p).u * 1000) / 10;
        ctx.store.modifica((lb) => {
          const l = lb[sel.id] as G.Linea;
          return { ...lb, [sel.id]: { ...l, aperture: (l.aperture ?? []).map((x, j) => (j === i ? { ...x, [capo]: nu } : x)) } };
        }, `gruppo-${sel.id}-${capo}`);
      });
      out.push(g);
    }
    return out;
  }

  function manigliaGiunto(g: G.GiuntoPosato, idOgg: string, ris: G.Risultato): SVGElement[] {
    const q = { x: X(g.pos.x), y: Y(g.pos.y) };
    const L = 42;
    const fx = q.x + Math.cos(g.dir) * L;
    const fy = q.y - Math.sin(g.dir) * L;
    const ora = Number(spiegato(ris, g.percorso, 'giunto/angolo')?.valore ?? 0);
    const acc = ctx.accento?.indirizzo ?? '';
    const braccio = s('g', { class: `albero-maniglia${acc.includes('angolo') ? ' accesa' : ''}`, 'data-maniglia': 'giunto-angolo' },
      s('line', { x1: q.x, y1: q.y, x2: fx, y2: fy, stroke: '#d6336c', 'stroke-width': 1.5 }),
      s('circle', { cx: fx, cy: fy, r: 7, fill: '#fff', stroke: '#d6336c' }),
      s('text', { x: fx, y: fy + 4, 'text-anchor': 'middle', style: 'fill:#d6336c;font-size:11px' }, '∠'),
      s('title', {}, `angolo del giunto: ${num(ora, 0)}° — trascina attorno al giunto`));
    let prec = NaN;
    let accum = 0;
    maniglia(braccio, () => {
      prec = NaN;
      accum = 0;
    }, (p) => {
      const a = Math.atan2(p.y - g.pos.y, p.x - g.pos.x);
      if (Number.isNaN(prec)) {
        prec = a;
        return;
      }
      let d = a - prec;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      accum += d;
      prec = a;
      const n = Math.round(ora + (accum * 180) / Math.PI);
      ctx.store.modifica((lb) => scriviAllaFonte(lb, ris, '', g.percorso, 'giunto/angolo', n, { oggetto: idOgg, nome: g.regola }), `giunto-${g.percorso}`);
    });
    return [braccio, s('text', { x: fx + 10, y: fy - 8, class: 'albero-etichetta-tela' }, `${num(ora, 0)}°`)];
  }

  /** Il pettine della curvatura: peli perpendicolari, lunghi dove la linea gira stretta. */
  function pettine(punti: P[]): SVGElement {
    const n = 90;
    const k = curvatura(punti, n);
    const g = s('g', { 'pointer-events': 'none' });
    let d = '';
    let bordo = '';
    for (let i = 0; i < n; i++) {
      const m = puntoA(punti, i / (n - 1));
      const nx = -Math.sin(m.dir);
      const ny = Math.cos(m.dir);
      const l = Math.max(-60, Math.min(60, -k[i] * 60));
      const a = { x: X(m.p.x), y: Y(m.p.y) };
      const b = { x: a.x + nx * l, y: a.y - ny * l };
      d += `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      bordo += `${i === 0 ? 'M' : 'L'}${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    g.append(s('path', { d, stroke: '#7c3aed', 'stroke-width': 0.8, opacity: 0.55 }), s('path', { d: bordo, fill: 'none', stroke: '#7c3aed', 'stroke-width': 1.2 }));
    return g;
  }

  function vistaInMm(): { x: number; y: number; w: number; h: number } {
    const a = mm(0, dimensione.h);
    return { x: a.x, y: a.y, w: dimensione.w / cam.k, h: dimensione.h / cam.k };
  }

  // --- uscite ------------------------------------------------------------------
  function svgVettore(): string {
    const st = ctx.store.get();
    const ris = ctx.ris();
    const tutti = ris.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti);
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const M = 6;
    const x0 = Math.min(...xs) - M;
    const y1 = Math.max(...ys) + M;
    const w = Math.max(...xs) + M - x0;
    const hh = y1 - (Math.min(...ys) - M);
    const paths = ris.tratti.filter((t) => t.stroke && !t.costruzione).map((t) => `<path d="${simplePenPathD(t.stroke as never, st.penna)}" fill="${t.stroke?.inkColor ?? '#111214'}"/>`);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${hh.toFixed(2)}mm" viewBox="${x0.toFixed(3)} ${(-y1).toFixed(3)} ${w.toFixed(3)} ${hh.toFixed(3)}">\n<rect x="${x0.toFixed(3)}" y="${(-y1).toFixed(3)}" width="${w.toFixed(3)}" height="${hh.toFixed(3)}" fill="#ffffff"/>\n${paths.join('\n')}\n</svg>\n`;
  }

  async function pngInchiostro(): Promise<Blob | null> {
    const ris = ctx.ris();
    const tutti = ris.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti);
    if (tutti.length === 0) return null;
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const M = 6;
    const box = { x: Math.min(...xs) - M, y: Math.min(...ys) - M, w: Math.max(...xs) - Math.min(...xs) + 2 * M, h: Math.max(...ys) - Math.min(...ys) + 2 * M };
    const pxmm = 12; // circa 300 dpi
    const c = document.createElement('canvas');
    c.style.width = `${box.w * pxmm}px`;
    c.style.height = `${box.h * pxmm}px`;
    const ink2 = calcolaInchiostro(ris.strokes, ctx.vista.carta, ctx.vista.penna, 24, 'png');
    // La tela fuori dal documento non ha clientWidth: la si mette per un attimo.
    c.style.position = 'fixed';
    c.style.left = '-99999px';
    document.body.append(c);
    disegnaInchiostro(c, ink2, box, ctx.vista.carta);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    c.remove();
    return blob;
  }

  let ultimaCopia: string | null = null;
  let risVisto: unknown = null;
  function aggiorna(): void {
    const st = ctx.store.get();
    const k = `${st.esempio}|${ctx.radiceVista()}`;
    if (k !== chiaveAdatta) {
      chiaveAdatta = k;
      adatta();
    } else if (!camAMano && !trascinando && ctx.ris() !== risVisto) {
      // Solo quando il disegno cambia (non quando la tela si stringe per la striscia).
      rimisura();
      const tutti = ctx.ris().tratti.flatMap((t) => t.punti);
      if (tutti.length > 0) {
        const xs = tutti.map((p) => X(p.x));
        const ys = tutti.map((p) => Y(p.y));
        const fuori = Math.min(...xs) < 30 || Math.max(...xs) > dimensione.w - 30 || Math.min(...ys) < 30 || Math.max(...ys) > dimensione.h - 30;
        const storto = Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - dimensione.w / 2) > dimensione.w * 0.18 || Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - dimensione.h / 2) > dimensione.h * 0.18;
        if (fuori || (storto && ctx.copia() === null)) adatta();
      }
    }
    risVisto = ctx.ris();
    // Se la copia su cui si lavora è fuori dalla vista (o la tocca appena), la si porta dentro.
    const c = ctx.copia();
    if (c !== ultimaCopia) {
      ultimaCopia = c;
      rimisura();
      const ris = ctx.ris();
      const pts = c ? ris.tratti.filter((t) => t.percorso === c || t.percorso.startsWith(`${c}/`)).flatMap((t) => t.punti) : [];
      if (pts.length > 0) {
        const xs = pts.map((p) => X(p.x));
        const ys = pts.map((p) => Y(p.y));
        const M = 24;
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        if (x1 - x0 > dimensione.w - 2 * M || y1 - y0 > dimensione.h - 2 * M) {
          // Non ci sta: si allontana e la si mette al centro.
          const mx = pts.map((p) => p.x);
          const my = pts.map((p) => p.y);
          cam.k *= Math.min((dimensione.w - 2 * M) / (x1 - x0), (dimensione.h - 2 * M) / (y1 - y0));
          cam.cx = (Math.min(...mx) + Math.max(...mx)) / 2;
          cam.cy = (Math.min(...my) + Math.max(...my)) / 2;
        } else {
          // Ci sta: la si sposta solo quel tanto che basta (il resto del disegno non salta).
          const dx = x0 < M ? M - x0 : x1 > dimensione.w - M ? dimensione.w - M - x1 : 0;
          const dy = y0 < M ? M - y0 : y1 > dimensione.h - M ? dimensione.h - M - y1 : 0;
          cam.cx -= dx / cam.k;
          cam.cy += dy / cam.k;
        }
      }
    }
    disegna();
  }

  // Le prove automatiche guardano qui dove sono le cose sullo schermo.
  (window as unknown as { __ALBERO_CAMERA__: unknown }).__ALBERO_CAMERA__ = { schermo: (p: P) => ({ x: X(p.x), y: Y(p.y) }), get: () => ({ ...cam, camAMano, trascinando, dimensione }) };
  void (null as unknown as KnotContinuity);

  return { el, aggiorna, adatta: () => { adatta(); disegna(); }, vista: vistaInMm, svgVettore, pngInchiostro };
}
