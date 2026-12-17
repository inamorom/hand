/**
 * LENTE · un solo foglio infinito; lo zoom è il modo di scendere di livello.
 *
 * Da lontano la scena (i disegni di Gio uno accanto all'altro, col nome e la
 * regola dello spazio tra loro). Più vicino a un fiore la sua mappa a nodi
 * compare disegnata sul fiore stesso. Più vicino a una linea compaiono i suoi
 * grafici sulla linea (spessore come fascia, curvatura come pettine) e le
 * maniglie. Vicinissimo, l'inchiostro vero della penna scelta sulla carta.
 *
 * La scheda di destra è quella di `src/prove/scheda.ts` (la lista unica delle
 * variabili di `modello.ts`): compare solo quando qualcosa è scelto.
 */

import './scheda.css';
import './lente.css';
import type { Stroke } from '../../core';
import { grammatica as G } from '../../core';
import { mettiIn, nomeCosa, nomeLibero, puntiDellaForma, type Selezione } from '../../prove/modello';
import { creaScheda } from '../../prove/scheda';
import { simplePenPathD } from '../../prove/penna';
import type { Store } from '../../prove/stato';
import type { Monta } from '../tipi';
import { creaCamera } from './camera';
import { alt, boxDi, cumul, distanza, larg, liscia, sposta as spostaBox, type Box } from './geo';
import { inchiostra } from './inchiostro';
import { bottone, COLORE, h, num, s } from './kit';
import { filaForme, nomePenna, pannelloAttacca, pannelloTratto, stessaCosa, CARTE } from './pannelli';
import { boxScena, conChiave, creaCalcolo, dipendenze, divisa, risultatoUnito, valutaUna, type Disposto } from './scena';
import { aggiungiPuntoForma, disegnaAloni, disegnaSopra, type Ctx, type Gesto, type Livello, type Luce } from './sopra';
import { creaStore, type StatoLente } from './stato';

const LARG_SCHEDA = 430;
const BORDO = 40;
const PAROLE = ['a', 'b', 'c', 'd', 'e', 'vento', 'sera', 'riva', 'brina', 'luglio', 'sasso', 'ombra', 'nido', 'mare', 'neve', 'fumo'];

export const monta: Monta = (radice) => {
  const store = creaStore();
  const calcolo = creaCalcolo();
  const fine: Array<() => void> = [];
  const suFinestra = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
    window.addEventListener(t, f, o);
    fine.push(() => window.removeEventListener(t, f, o));
  };

  // --- Il foglio --------------------------------------------------------------
  const tela = s('svg', { class: 'lente-tela', 'aria-label': 'Il foglio' });
  const mondo = s('g', { class: 'lente-mondo' });
  const fondo = s('g', {});
  mondo.append(fondo);
  const strato = { aloni: s('g', { class: 'lente-strato-aloni' }), maniglie: s('g', {}) };
  // Gli aloni stanno sotto l'inchiostro: illuminano la linea senza coprirla.
  tela.append(strato.aloni, mondo);
  const raster = h('canvas', { class: 'lente-raster' });
  const sopra = s('svg', { class: 'lente-sopra' });
  sopra.append(strato.maniglie);
  const foglio = h('div', { class: 'lente-foglio' }, tela, raster, sopra);
  const briciole = h('nav', { class: 'lente-briciole', 'aria-label': 'Dove sei' });
  const barra = h('div', { class: 'lente-barra' });
  const zoom = h('div', { class: 'lente-zoom' });
  const trattoChip = h('button', { type: 'button', class: 'lente-tratto-chip', title: 'Penna e carta' });
  const forme = h('div', { class: 'lente-forme-posto' });
  const problemi = h('div', { class: 'lente-problemi', role: 'status' });
  const avvisoEl = h('div', { class: 'lente-avviso', role: 'status' });
  const scheda = creaScheda(store as unknown as Store, {
    pennaMm: () => store.get().penna.widthMm,
    curva: (punti) => (punti.length < 2 ? punti : G.valuta({ f: { tipo: 'linea', nome: 'f', forma: { punti }, inizio: false, fine: false } }, 'f', 'f').tratti[0]?.punti ?? punti),
  });
  const chiudiScheda = bottone('×', () => seleziona(null, null), 'lente-x lente-chiudi', 'Chiudi (Esc)');
  const schedaScena = h('div', { class: 'scheda lente-scheda-scena' });
  const aside = h('aside', { class: 'lente-scheda', 'aria-label': 'Scheda della cosa in mano' }, chiudiScheda, scheda.el, schedaScena);
  const pop = h('div', { class: 'lente-pop' });
  const root = h('div', { class: 'lente' }, foglio, briciole, barra, zoom, trattoChip, forme, problemi, avvisoEl, aside, pop);
  radice.replaceChildren(root);

  let destra = 0;
  const cam = creaCamera(() => ({ w: foglio.clientWidth || 1440, h: foglio.clientHeight || 870, destra }));

  // --- Stato derivato --------------------------------------------------------
  let disposti: Disposto[] = [];
  let unito: G.Risultato | null = null;
  let firma: unknown[] = [];
  let luce: Luce = {};
  let fantasma: Ctx['fantasma'] = null;
  let ovunque = false;
  /** La linea in cui sei sceso col doppio clic: lì il livello Linea vale anche se il fiore ci sta tutto. */
  let tuffata: string | null = null;
  let liv: Livello = { n: 0, fFiore: 0, fLinea: 0, fInk: 0, d: null, t: null };
  const statoInk: { vista: { cx: number; cy: number; k: number } | null; firma: string; timer: number; pronto: boolean } = { vista: null, firma: '', timer: 0, pronto: false };

  const idDellaLinea = (nome: string) => {
    const lib = store.get().libreria;
    return Object.keys(lib).find((k) => lib[k].tipo === 'linea' && lib[k].nome === nome);
  };

  function ricalcola(st: StatoLente): void {
    const f = [st.libreria, st.scena, st.seme];
    if (f.every((x, i) => x === firma[i])) return;
    firma = f;
    disposti = calcolo.disponi(st.libreria, st.scena, st.seme);
    unito = null;
  }
  const risUnito = () => (unito ??= risultatoUnito(disposti));

  // --- Il disegno vettoriale (veloce) -------------------------------------------
  const gruppi = new Map<string, { ris: G.Risultato; ox: number; oy: number; g: SVGGElement; prese: SVGGElement; costr: SVGGElement }>();
  function disegnaMondo(): void {
    const st = store.get();
    const vivi = new Set<string>();
    for (const d of disposti) {
      vivi.add(d.posto.chiave);
      let x = gruppi.get(d.posto.chiave);
      if (!x || x.ris !== d.ris) {
        x?.g.remove();
        const g = s('g', { class: 'lente-d', 'data-chiave': d.posto.chiave });
        const ink = s('g', { class: 'lente-ink' });
        const costr = s('g', { class: 'lente-costr' });
        const prese = s('g', { class: 'lente-prese' });
        const sfondo = s('rect', { x: d.box.x0 - 3, y: -d.box.y1 - 3, width: larg(d.box) + 6, height: alt(d.box) + 6, class: 'lente-d-fondo', 'data-chiave': d.posto.chiave });
        for (const t of d.ris.tratti) {
          const dd = t.punti.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('');
          if (t.costruzione) costr.append(s('path', { d: dd, class: 'lente-costruzione' }));
          else if (t.stroke) ink.append(s('path', { d: simplePenPathD(t.stroke, st.penna), fill: t.stroke.inkColor || '#111214', stroke: t.stroke.inkColor || '#111214', 'data-p': conChiave(d.posto.chiave, t.percorso) }));
          prese.append(s('path', { d: dd, class: 'lente-presa-linea', 'data-p': conChiave(d.posto.chiave, t.percorso), 'data-chiave': d.posto.chiave }));
        }
        g.append(sfondo, costr, ink, prese);
        fondo.append(g);
        x = { ris: d.ris, ox: d.ox, oy: d.oy, g, prese, costr };
        gruppi.set(d.posto.chiave, x);
      }
      x.ox = d.ox;
      x.oy = d.oy;
      x.g.setAttribute('transform', `translate(${d.ox.toFixed(3)} ${(-d.oy).toFixed(3)})`);
    }
    for (const [k, x] of gruppi) if (!vivi.has(k)) {
      x.g.remove();
      gruppi.delete(k);
    }
    // L'ordine dei gruppi segue la scena.
    for (const d of disposti) {
      const x = gruppi.get(d.posto.chiave);
      if (x) fondo.append(x.g);
    }
  }

  // --- Il livello: quanto sei vicino e a che cosa ------------------------------
  function calcolaLivello(): Livello {
    const st = store.get();
    const v = cam.get();
    const { w, h: hh } = cam.area();
    const vmin = Math.min(w, hh);
    const centro = cam.aFoglio(w / 2, hh / 2);
    let d: Disposto | null = null;
    const toccata = st.copia ? divisa(st.copia) : null;
    if (toccata) {
      const x = disposti.find((q) => q.posto.chiave === toccata.chiave);
      if (x && inVista(x.boxFoglio)) d = x;
    }
    if (!d) {
      let best = Infinity;
      for (const x of disposti) {
        const b = x.boxFoglio;
        const dx = Math.max(b.x0 - centro.x, 0, centro.x - b.x1);
        const dy = Math.max(b.y0 - centro.y, 0, centro.y - b.y1);
        const dd = Math.hypot(dx, dy);
        if (dd < best) {
          best = dd;
          d = x;
        }
      }
    }
    if (!d) return { n: 0, fFiore: 0, fLinea: 0, fInk: 0, d: null, t: null };
    const r = (v.k * Math.max(larg(d.box), alt(d.box))) / vmin;
    const fFiore = liscia((r - 0.4) / 0.3);
    if (fFiore < 0.3) tuffata = null;
    // La linea in mano: quella toccata, se si vede; se no la più vicina al centro.
    let t: G.Tratto | null = null;
    if (toccata && toccata.chiave === d.posto.chiave) {
      const x = d.ris.tratti.find((q) => q.percorso === toccata.percorso && !q.costruzione);
      if (x && inVista(spostaBox(boxDi(x.punti), d.ox, d.oy))) t = x;
    }
    if (!t) {
      let best = Infinity;
      const c = { x: centro.x - d.ox, y: centro.y - d.oy };
      for (const q of d.ris.tratti) {
        if (q.costruzione || q.punti.length < 2) continue;
        const dd = distanza(q.punti, c);
        if (dd < best) {
          best = dd;
          t = q;
        }
      }
      if (t && best * v.k > vmin * 0.4) t = null;
    }
    let fLinea = 0;
    let fInk = liscia((v.k - 50) / 30);
    if (t) {
      const b = boxDi(t.punti);
      const rl = (v.k * Math.max(larg(b), alt(b), 1.2)) / vmin;
      fLinea = liscia((rl - 0.3) / 0.25) * fFiore;
      // Si scende alla linea quando il fiore non ci sta più nella finestra, o quando ci sei entrato apposta (doppio clic).
      if (tuffata !== conChiave(d.posto.chiave, t.percorso)) fLinea *= liscia((r - 1.1) / 0.4);
      // Oltre la linea intera (quando non ci sta più nella finestra) si arriva all'inchiostro.
      fInk = Math.max(fInk, liscia((rl - 1.4) / 0.7) * fLinea);
    }
    if (ovunque) fInk = 1;
    const n = fInk > 0.5 && fFiore > 0.5 ? 3 : fLinea > 0.5 ? 2 : fFiore > 0.5 ? 1 : 0;
    return { n: n as Livello['n'], fFiore, fLinea, fInk, d, t: fLinea > 0.02 ? t : null };
  }

  function inVista(b: Box): boolean {
    const { w, h: hh } = cam.area();
    const a = cam.aSchermo(b.x0, b.y1);
    const c = cam.aSchermo(b.x1, b.y0);
    return c.x > 0 && a.x < w && c.y > 0 && a.y < hh;
  }

  // --- Aggiornare la vista ---------------------------------------------------------
  let livPrima = -1;
  function vista(): void {
    const v = cam.get();
    const { sx } = cam.area();
    const hh = foglio.clientHeight || 870;
    mondo.setAttribute('transform', `matrix(${v.k} 0 0 ${v.k} ${(sx - v.cx * v.k).toFixed(2)} ${(hh / 2 + v.cy * v.k).toFixed(2)})`);
    liv = calcolaLivello();
    root.dataset.livello = String(liv.n);
    // Chi non è in mano si fa da parte: più chiaro, non nascosto.
    const st = store.get();
    for (const [k, x] of gruppi) {
      const fuoco = liv.d?.posto.chiave === k;
      x.g.style.opacity = fuoco ? '1' : String(1 - 0.78 * liv.fFiore);
      x.costr.style.opacity = st.mostraCostruzione ? String(liv.fFiore * (fuoco ? 1 : 0.3)) : '0';
    }
    const tPerc = liv.t && liv.d ? conChiave(liv.d.posto.chiave, liv.t.percorso) : null;
    const inkG = liv.d ? gruppi.get(liv.d.posto.chiave) : undefined;
    if (inkG) for (const p of inkG.g.querySelectorAll<SVGPathElement>('.lente-ink path')) p.style.opacity = tPerc && p.dataset.p !== tPerc ? String(1 - 0.6 * liv.fLinea) : '1';
    // L'inchiostro vero: la tela segue la lente finché non si ridisegna.
    aggiornaRaster();
    sopraOra();
    if (liv.n !== livPrima) {
      livPrima = liv.n;
      briciolePronte();
      formePronte();
    } else briciolePronte();
  }

  function sopraOra(soloAloni = false): void {
    const ctx: Ctx = {
      st: store.get(),
      store,
      cam,
      disposti,
      liv,
      luce,
      fantasma,
      seleziona,
      accendi: (l) => {
        luce = { ...(l ?? {}), indirizzo: luce.indirizzo };
        sopraOra(true);
      },
      trascina,
      attacca: apriAttacca,
      avviso,
      tuffa,
      spazio: (x) => store.scena((sc) => ({ ...sc, spazio: x }), 'spazio'),
      idDellaLinea,
      pennaMm: () => store.get().penna.widthMm,
    };
    strato.aloni.replaceChildren(...disegnaAloni(ctx));
    if (!soloAloni) strato.maniglie.replaceChildren(...disegnaSopra(ctx));
  }

  // --- L'inchiostro vero ----------------------------------------------------------
  function aggiornaRaster(): void {
    const st = store.get();
    const v = cam.get();
    const vuole = liv.fInk > 0.02;
    raster.style.opacity = vuole && statoInk.pronto ? String(liv.fInk) : '0';
    // La parte vettoriale lascia il posto al raster quando c'è.
    fondo.style.opacity = vuole && statoInk.pronto ? String(1 - liv.fInk * 0.92) : '1';
    if (!vuole) return;
    if (statoInk.vista) {
      const r = statoInk.vista;
      const sc = v.k / r.k;
      const a0 = cam.aSchermo(r.cx, r.cy);
      const { sx } = cam.area();
      const hh = foglio.clientHeight || 870;
      raster.style.transform = `translate(${(a0.x - (sx + BORDO) * sc).toFixed(1)}px, ${(a0.y - (hh / 2 + BORDO) * sc).toFixed(1)}px) scale(${sc.toFixed(4)})`;
    }
    const f = JSON.stringify([v.cx.toFixed(3), v.cy.toFixed(3), v.k.toFixed(3), st.pennaVera, st.carta, st.tono, destra]) + String(firma.length) + disposti.map((d) => d.ris.strokes.length).join(',');
    if (f === statoInk.firma && statoInk.vista) return;
    window.clearTimeout(statoInk.timer);
    statoInk.timer = window.setTimeout(() => rendiRaster(f), cam.inMoto() || trascinando ? 260 : 90);
  }

  let ultimaRendita = { ms: 0, tratti: 0 };
  function rendiRaster(f: string): void {
    if (cam.inMoto() || trascinando) {
      statoInk.timer = window.setTimeout(() => rendiRaster(f), 160);
      return;
    }
    const st = store.get();
    const v = cam.get();
    const { w } = cam.area();
    const hh = foglio.clientHeight || 870;
    const a = cam.aFoglio(0, hh);
    const b = cam.aFoglio(w, 0);
    const conPenna = new Set<Stroke>();
    for (const d of disposti)
      for (const t of d.ris.tratti) {
        const id = idDellaLinea(t.linea);
        const def = id ? st.libreria[id] : undefined;
        if (t.stroke && def?.tipo === 'linea' && def.penna?.penna && def.penna.penna !== 'nessuna') conPenna.add(t.stroke);
      }
    ultimaRendita = inchiostra(raster, disposti, { x0: a.x, y0: a.y, x1: b.x, y1: b.y }, w, hh, { kind: st.carta, tono: st.tono }, st.pennaVera, v.k, (x) => conPenna.has(x), BORDO);
    raster.style.transform = `translate(${-BORDO}px, ${-BORDO}px)`;
    statoInk.vista = { ...v };
    statoInk.firma = f;
    statoInk.pronto = true;
    aggiornaRaster();
  }

  // --- Gesti: trascinare, cliccare, tuffarsi --------------------------------------
  let trascinando = false;
  let ultimoClic = { t: 0, x: 0, y: 0 };
  function trascina(ev: PointerEvent, g: Gesto): void {
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const r = foglio.getBoundingClientRect();
    let mosso = false;
    trascinando = true;
    const muovi = (e: PointerEvent) => {
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (!mosso && Math.hypot(dx, dy) < 3) return;
      mosso = true;
      g.muovi?.(e.clientX - r.left, e.clientY - r.top, dx, dy);
    };
    const su = () => {
      window.removeEventListener('pointermove', muovi);
      window.removeEventListener('pointerup', su);
      window.removeEventListener('pointercancel', su);
      trascinando = false;
      if (!mosso) {
        const ora = performance.now();
        const doppio = ora - ultimoClic.t < 400 && Math.hypot(x0 - ultimoClic.x, y0 - ultimoClic.y) < 8;
        ultimoClic = doppio ? { t: 0, x: 0, y: 0 } : { t: ora, x: x0, y: y0 };
        if (doppio && g.doppio) g.doppio();
        else g.clic?.();
      }
      g.fine?.();
      vista();
    };
    window.addEventListener('pointermove', muovi);
    window.addEventListener('pointerup', su);
    window.addEventListener('pointercancel', su);
  }

  const dispostoDi = (chiave: string | undefined) => disposti.find((d) => d.posto.chiave === chiave);
  const trattoDi = (p: string) => {
    const { chiave, percorso } = divisa(p);
    const d = dispostoDi(chiave);
    const t = d?.ris.tratti.find((x) => x.percorso === percorso);
    return d && t ? { d, t } : null;
  };

  function seleziona(sel: Selezione | null, copia: string | null): void {
    const prima = destra;
    if (sel === null) store.set({ selezione: null, copia: null, scenaScelta: false });
    else store.set({ selezione: sel, copia, scenaScelta: false });
    schedaAperta(prima);
  }

  function schedaAperta(prima: number): void {
    const st = store.get();
    const aperta = st.selezione !== null || st.scenaScelta;
    destra = aperta ? LARG_SCHEDA : 0;
    root.style.setProperty('--destra', `${destra}px`);
    aside.classList.toggle('aperta', aperta);
    if (destra !== prima) {
      // Il foglio resta fermo quando la scheda entra o esce.
      const v = cam.get();
      cam.imposta({ ...v, cx: v.cx + (prima - destra) / 2 / v.k });
    }
  }

  /** Scende dentro una cosa: un disegno (Fiore) o una linea (Linea). */
  function tuffa(cosa: { d: Disposto; t?: G.Tratto }): void {
    chiudiPop();
    const { d, t } = cosa;
    tuffata = t ? conChiave(d.posto.chiave, t.percorso) : null;
    if (t) {
      const id = idDellaLinea(t.linea);
      if (id) seleziona({ tipo: 'cosa', id }, conChiave(d.posto.chiave, t.percorso));
      void cam.inquadra(spostaBox(boxDi(t.punti), d.ox, d.oy), 0.2, 560, 45);
    } else {
      void cam.inquadra(d.boxFoglio, 0.1, 560);
    }
  }
  const tuttaLaScena = () => {
    chiudiPop();
    tuffata = null;
    void cam.inquadra(boxScena(disposti), 0.06, 560);
  };

  // Il foglio: trascinare sposta la lente, un clic sceglie, il doppio clic scende.
  tela.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.button !== 1) return;
    chiudiPop();
    const bersaglio = ev.target as Element;
    const v0 = cam.get();
    trascina(ev, {
      muovi: (_x, _y, dx, dy) => cam.imposta({ ...v0, cx: v0.cx - dx / v0.k, cy: v0.cy + dy / v0.k }),
      clic: () => clicSu(bersaglio, ev),
      doppio: () => {
        const r = foglio.getBoundingClientRect();
        doppioSu(bersaglio, ev.clientX - r.left, ev.clientY - r.top);
      },
    });
  });
  function clicSu(el: Element, _ev: PointerEvent): void {
    const p = el.getAttribute('data-p');
    const chiave = el.getAttribute('data-chiave') ?? undefined;
    if (liv.n === 0) {
      const d = dispostoDi(chiave);
      if (d) return seleziona({ tipo: 'cosa', id: d.posto.radice }, null);
      return seleziona(null, null);
    }
    if (p) {
      const x = trattoDi(p);
      const c = x?.d.ris.copie.find((q) => q.percorso === x.t.percorso);
      if (c) return seleziona({ tipo: 'cosa', id: c.id }, p);
    }
    seleziona(null, null);
  }
  function doppioSu(el: Element, px: number, py: number): void {
    const p = el.getAttribute('data-p');
    const d = dispostoDi(el.getAttribute('data-chiave') ?? undefined);
    if (liv.n === 0 && d) return tuffa({ d });
    if (p && liv.n === 1) {
      const x = trattoDi(p);
      if (x) return tuffa(x);
    }
    if (p && liv.n >= 2) {
      const x = trattoDi(p);
      if (x && liv.t && x.t.percorso === liv.t.percorso && ctxOra() && aggiungiPuntoForma(ctxOra() as Ctx, x.d, x.t, px, py)) return;
      const q = cam.aFoglio(px, py);
      void cam.vai({ cx: q.x, cy: q.y, k: Math.max(cam.get().k * 2.2, 36) }, 520);
      return;
    }
    if (!p && !d) sali();
  }
  const ctxOra = (): Ctx => ({
    st: store.get(), store, cam, disposti, liv, luce, fantasma, seleziona,
    accendi: () => undefined, trascina, attacca: apriAttacca, avviso, tuffa,
    spazio: () => undefined, idDellaLinea, pennaMm: () => store.get().penna.widthMm,
  });

  /** Torna su di un livello. */
  function sali(): void {
    if (liv.n >= 2 && liv.d) tuffa({ d: liv.d });
    else tuttaLaScena();
  }

  foglio.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      chiudiPop();
      const r = foglio.getBoundingClientRect();
      // Pizzico del trackpad (ctrl) o rotella: sempre verso il cursore.
      const f = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.012 : 0.0016) * (ev.deltaMode === 1 ? 30 : 1));
      if (!ev.ctrlKey && Math.abs(ev.deltaX) > Math.abs(ev.deltaY) * 1.5) cam.sposta(-ev.deltaX, 0);
      else cam.zoomVerso(ev.clientX - r.left, ev.clientY - r.top, f);
    },
    { passive: false },
  );

  // --- Briciole: dove sei, e un clic per tornare --------------------------------
  function briciolePronte(): void {
    const st = store.get();
    const lib = st.libreria;
    const voce = (nome: string, cosa: string, livello: number, vai: () => void, raggiunta: boolean) => {
      const b = h('button', { type: 'button', class: `lente-briciola${liv.n === livello ? ' qui' : ''}${raggiunta ? '' : ' poi'}`, 'data-livello': livello, title: cosa }, h('span', { class: 'lente-briciola-tipo' }, cosa), h('span', { class: 'lente-briciola-nome' }, nome));
      b.addEventListener('click', vai);
      return b;
    };
    const figli: HTMLElement[] = [];
    figli.push(voce('tutti i disegni', 'Scena', 0, () => (liv.n === 0 ? apriScena() : tuttaLaScena()), true));
    const d = liv.d;
    figli.push(voce(d && liv.fFiore > 0.5 ? d.posto.nome : 'un disegno', 'Fiore', 1, () => d && tuffa({ d }), !!d && liv.fFiore > 0.5));
    const t = liv.t;
    figli.push(voce(t && liv.fLinea > 0.5 ? nomeCosa(lib, idDellaLinea(t.linea) ?? t.linea) : 'una linea', 'Linea', 2, () => d && t && tuffa({ d, t }), !!t && liv.fLinea > 0.5));
    figli.push(
      voce(liv.n === 3 ? `${nomePenna(st.pennaVera)} · ${CARTE.find((c) => c.v === st.carta)?.t ?? st.carta}` : 'penna e carta', 'Inchiostro', 3, () => {
        const c = t && d ? cumul(t.punti) : null;
        const m = t && d && c ? t.punti[Math.floor(t.punti.length / 2)] : null;
        const q = m && d ? { x: m.x + d.ox, y: m.y + d.oy } : cam.aFoglio(cam.area().w / 2, cam.area().h / 2);
        void cam.vai({ cx: q.x, cy: q.y, k: Math.max(36, cam.get().k) }, 560);
      }, liv.n === 3),
    );
    const pallini = h('span', { class: 'lente-pallini', 'aria-hidden': 'true' }, ...[0, 1, 2, 3].map((i) => h('i', { class: i <= liv.n ? 'si' : '' })));
    briciole.replaceChildren(pallini, ...figli.flatMap((f, i) => (i === 0 ? [f] : [h('span', { class: 'lente-sep' }, '›'), f])));
  }

  // --- La fila delle forme (solo a livello Linea) ---------------------------------
  let formeFirma = '';
  function formePronte(): void {
    const st = store.get();
    const t = liv.n === 2 ? liv.t : null;
    const id = t ? idDellaLinea(t.linea) : undefined;
    const def = id ? st.libreria[id] : undefined;
    const ora = def?.tipo === 'linea' ? ('famiglia' in def.forma ? def.forma.famiglia : 'punti') : '';
    const f = `${id}|${ora}|${liv.n}`;
    if (f === formeFirma) return;
    formeFirma = f;
    if (!id || def?.tipo !== 'linea' || !liv.d) {
      forme.replaceChildren();
      forme.classList.remove('vista');
      return;
    }
    const d = liv.d;
    const conForma = (lib: G.Libreria, fam: string): G.Libreria => {
      const dd = lib[id];
      if (dd?.tipo !== 'linea') return lib;
      if (fam === 'punti') return 'punti' in dd.forma ? lib : { ...lib, [id]: { ...dd, forma: { punti: puntiDellaForma(lib, id) } } };
      return { ...lib, [id]: { ...dd, forma: { famiglia: fam, parametri: {} } } };
    };
    forme.replaceChildren(
      h('span', { class: 'lente-forme-titolo' }, 'forma'),
      filaForme({
        ora,
        prova: (fam) => {
          if (!fam || fam === ora) {
            fantasma = null;
          } else {
            const lib2 = conForma(store.get().libreria, fam);
            fantasma = { d, ris: valutaUna(lib2, d.posto.radice, store.get().seme) };
          }
          sopraOra();
        },
        scegli: (fam) => {
          fantasma = null;
          store.modifica((l) => conForma(l, fam));
          avviso(`forma di «${def.nome}»: ${fam === 'punti' ? 'a punti' : fam}`);
        },
      }),
    );
    forme.classList.add('vista');
  }

  // --- Attaccare qualcosa a un'apertura ----------------------------------------------
  function chiudiPop(): void {
    if (pop.childElementCount === 0) return;
    pop.replaceChildren();
    pop.classList.remove('vista');
    if (fantasma) {
      fantasma = null;
      sopraOra();
    }
  }

  /** La regola nuova, scritta nell'oggetto che possiede la linea dell'apertura. */
  function regolaPer(lib: G.Libreria, d: Disposto, a: G.AperturaPosata, cosa: string): { lib: G.Libreria; oggetto: string; nome: string } | null {
    const taglio = a.percorso.lastIndexOf('/');
    if (taglio < 0) return null;
    const padre = d.ris.copie.find((c) => c.percorso === a.percorso.slice(0, taglio));
    const o = padre ? lib[padre.id] : undefined;
    if (!padre || o?.tipo !== 'oggetto') return null;
    const seg = a.percorso.slice(taglio + 1);
    const m = /^(.+)\.\d+\.\d+$/.exec(seg);
    const parte = m ? m[1] : seg;
    let nome = (lib[cosa]?.nome ?? cosa).toLowerCase();
    for (let k = 2; o.regole.some((r) => r.nome === nome); k++) nome = `${(lib[cosa]?.nome ?? cosa).toLowerCase()} ${k}`;
    const regola: G.Regola = { nome, dove: { parte, etichetta: a.etichetta }, cosa };
    return { lib: { ...lib, [padre.id]: { ...o, regole: [...o.regole, regola] } }, oggetto: padre.id, nome };
  }

  function apriAttacca(d: Disposto, a: G.AperturaPosata, px: number, py: number): void {
    const st = store.get();
    const prova = (id: string | null) => {
      if (!id) fantasma = null;
      else {
        const r = regolaPer(store.get().libreria, d, a, id);
        fantasma = r ? { d, ris: valutaUna(r.lib, d.posto.radice, store.get().seme) } : null;
      }
      sopraOra();
    };
    const fatto = (r: { lib: G.Libreria; oggetto: string; nome: string } | null, altrimenti: string) => {
      chiudiPop();
      if (!r) return avviso(altrimenti);
      store.modifica(() => r.lib);
      seleziona({ tipo: 'regola', id: r.oggetto, nome: r.nome }, null);
      seguiIlDisegno(d.posto.chiave);
    };
    const p = pannelloAttacca({
      lib: st.libreria,
      radiceDelDisegno: d.posto.radice,
      prova,
      scegli: (id) => fatto(regolaPer(store.get().libreria, d, a, id), 'Qui non c\'è un oggetto che possa avere la regola.'),
      nuovaLinea: () => {
        const lib = store.get().libreria;
        const nome = nomeLibero(lib, 'Linea nuova');
        const linea: G.Linea = { tipo: 'linea', nome, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 1.5 } }, { tipo: 'piega', valori: { gradi: 40 } }] };
        fatto(regolaPer({ ...lib, [nome]: linea }, d, a, nome), 'Qui non c\'è un oggetto che possa avere la regola.');
      },
      stessa: () => {
        chiudiPop();
        const r = stessaCosa(store.get().libreria, d.posto.radice, a.etichetta);
        store.tutto((lib, sc) => ({
          lib: { ...lib, ...r.lib },
          scena: { ...sc, disegni: sc.disegni.map((x) => (x.chiave === d.posto.chiave ? { ...x, radice: r.id, nome: r.id } : x)) },
        }));
        seleziona({ tipo: 'regola', id: r.id, nome: 'secondo' }, null);
        seguiIlDisegno(d.posto.chiave);
        avviso(`«${r.id}»: una cosa nuova, grande uguale (1:1). Il nome si cambia nella sua scheda.`);
      },
      chiudi: chiudiPop,
    });
    pop.replaceChildren(p);
    pop.classList.add('vista');
    const r = foglio.getBoundingClientRect();
    const w = 380;
    // Il pannello va dalla parte opposta all'apertura: il fantasma di ciò che attacchi resta in vista.
    const meta = (r.width - destra) / 2;
    pop.style.left = `${px < meta ? Math.min(r.width - destra - w - 16, Math.max(meta + 40, px + 120)) : Math.max(16, Math.min(meta - w - 40, px - w - 120))}px`;
    pop.style.top = `${Math.max(100, Math.min(r.height - 440, py - 200))}px`;
    pop.style.bottom = 'auto';
  }

  /** Se il disegno è cresciuto fuori dalla finestra, la lente si allarga per vederlo tutto. */
  function seguiIlDisegno(chiave: string): void {
    const d = disposti.find((x) => x.posto.chiave === chiave);
    if (!d) return;
    const { w, h: hh } = cam.area();
    const a = cam.aSchermo(d.boxFoglio.x0, d.boxFoglio.y1);
    const c = cam.aSchermo(d.boxFoglio.x1, d.boxFoglio.y0);
    if (a.x < 20 || a.y < 100 || c.x > w - 20 || c.y > hh - 20) tuffa({ d });
  }

  // --- Penna e carta ------------------------------------------------------------------
  function trattoPronto(): void {
    const st = store.get();
    trattoChip.replaceChildren(
      h('span', { class: 'lente-tratto-icona' }, '✒'),
      h('span', {}, h('strong', {}, nomePenna(st.pennaVera)), ` · carta ${CARTE.find((c) => c.v === st.carta)?.t ?? st.carta}`),
    );
  }
  trattoChip.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (pop.querySelector('.lente-pannello-tratto')) return chiudiPop();
    const st = store.get();
    const p = pannelloTratto({
      penna: st.pennaVera,
      carta: { kind: st.carta, tono: st.tono },
      ovunque,
      scegliPenna: (x) => {
        store.set({ pennaVera: x });
        pop.querySelectorAll('.lente-penna').forEach((b) => b.classList.toggle('scelta', (b as HTMLElement).dataset.penna === x));
        avviso(`penna: ${nomePenna(x)}`);
      },
      scegliCarta: (c) => {
        store.set({ ...(c.kind ? { carta: c.kind } : {}), ...(c.tono ? { tono: c.tono } : {}) });
        chiudiPop();
      },
      ovunqueCambia: (x) => {
        ovunque = x;
        vista();
      },
    });
    pop.replaceChildren(p);
    pop.classList.add('vista');
    pop.style.left = '12px';
    pop.style.top = 'auto';
    pop.style.bottom = '58px';
  });

  // --- Barra: annulla, ripeti, seme, chi l'ha voluto, uscite --------------------------
  const bAnnulla = bottone('↶', () => store.annulla(), 'lente-tasto', 'Annulla (Ctrl+Z)');
  const bRipeti = bottone('↷', () => store.ripeti(), 'lente-tasto', 'Ripeti (Ctrl+Maiusc+Z)');
  const inSeme = h('input', { class: 'lente-seme', type: 'text', 'aria-label': 'Seme', title: 'seme: stesso seme, stesso disegno' });
  inSeme.addEventListener('change', () => store.set({ seme: inSeme.value.trim() || 'a' }));
  const prossimoSeme = () => {
    const ora = store.get().seme;
    const i = PAROLE.indexOf(ora);
    return i >= 0 && i < PAROLE.length - 1 ? PAROLE[i + 1] : `${PAROLE[(ora.length * 7) % PAROLE.length]}${(ora.charCodeAt(0) * 13) % 90 + 10}`;
  };
  const bSeme = bottone('⟳', () => store.set({ seme: prossimoSeme() }), 'lente-tasto', 'altro seme');
  bSeme.addEventListener('pointerenter', () => {
    if (!liv.d || liv.fFiore < 0.5) return;
    fantasma = { d: liv.d, ris: valutaUna(store.get().libreria, liv.d.posto.radice, prossimoSeme()) };
    sopraOra();
  });
  bSeme.addEventListener('pointerleave', () => {
    fantasma = null;
    sopraOra();
  });
  const chi = h('input', { type: 'checkbox', 'data-testid': 'toggle-provenance-xray' });
  chi.addEventListener('change', () => store.set({ mostraChi: chi.checked }));
  const bSvg = bottone('SVG', () => esportaSvg(), 'lente-tasto testo', 'Scarica il disegno in mano (o tutta la scena) come SVG');
  const bPng = bottone('PNG', () => esportaPng(), 'lente-tasto testo', 'Scarica il disegno in mano con la penna vera, come PNG');
  const bDati = bottone('{ }', () => esportaDati(), 'lente-tasto testo', 'Scarica i dati della grammatica del disegno in mano');
  barra.append(
    bAnnulla,
    bRipeti,
    h('span', { class: 'lente-barra-sep' }),
    h('label', { class: 'lente-barra-seme', title: 'seme' }, h('span', { class: 'lente-barra-icona' }, '⚄'), inSeme),
    bSeme,
    h('span', { class: 'lente-barra-sep' }),
    h('label', { class: 'lente-chi', title: "chi l'ha voluto: accanto a ogni variabile, se l'hai chiesta tu, se viene dalle foto o se è una proposta dell'agente" }, chi, h('span', {}, 'chi')),
    h('span', { class: 'lente-barra-sep' }),
    bSvg,
    bPng,
    bDati,
  );

  const inMano = (): Disposto[] => (liv.n >= 1 && liv.d ? [liv.d] : disposti);
  const scarica = (nome: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const nomeFile = () => (liv.n >= 1 && liv.d ? liv.d.posto.nome : 'scena').replace(/[^\w\-àèéìòù ]+/gi, '').replace(/\s+/g, '-').toLowerCase();
  function esportaSvg(): void {
    const ds = inMano();
    const b = boxScena(ds);
    const M = 6;
    const st = store.get();
    const paths = ds.flatMap((d) => d.ris.tratti.filter((t) => t.stroke && !t.costruzione).map((t) => `<path transform="translate(${d.ox.toFixed(3)} ${(-d.oy).toFixed(3)})" fill="${t.stroke?.inkColor || '#111214'}" d="${simplePenPathD(t.stroke as Stroke, st.penna)}"/>`));
    const w = larg(b) + 2 * M;
    const hh = alt(b) + 2 * M;
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${hh.toFixed(2)}mm" viewBox="${(b.x0 - M).toFixed(2)} ${(-b.y1 - M).toFixed(2)} ${w.toFixed(2)} ${hh.toFixed(2)}"><rect x="${(b.x0 - M).toFixed(2)}" y="${(-b.y1 - M).toFixed(2)}" width="${w.toFixed(2)}" height="${hh.toFixed(2)}" fill="#ffffff"/>${paths.join('')}</svg>`;
    scarica(`${nomeFile()}.svg`, new Blob([svg], { type: 'image/svg+xml' }));
    avviso('SVG scaricato');
  }
  function esportaPng(): void {
    const ds = inMano();
    const b = boxScena(ds);
    const M = 6;
    const st = store.get();
    const px = Math.min(12, 4000 / Math.max(larg(b) + 2 * M, alt(b) + 2 * M));
    const w = Math.round((larg(b) + 2 * M) * px);
    const hh = Math.round((alt(b) + 2 * M) * px);
    const c = document.createElement('canvas');
    inchiostra(c, ds, { x0: b.x0 - M, y0: b.y0 - M, x1: b.x1 + M, y1: b.y1 + M }, w, hh, { kind: st.carta, tono: st.tono }, st.pennaVera, px, () => false);
    c.toBlob((blob) => blob && scarica(`${nomeFile()}.png`, blob), 'image/png');
    avviso(`PNG con ${nomePenna(st.pennaVera)}`);
  }
  function esportaDati(): void {
    const st = store.get();
    const ds = inMano();
    const lib: G.Libreria = {};
    for (const d of ds) for (const k of dipendenze(st.libreria, d.posto.radice)) lib[k] = st.libreria[k];
    scarica(`${nomeFile()}.json`, new Blob([JSON.stringify({ radici: ds.map((d) => d.posto.radice), seme: st.seme, libreria: lib }, null, 2)], { type: 'application/json' }));
    avviso('dati scaricati');
  }

  // --- Zoom a mano -------------------------------------------------------------------
  const zoomA = (f: number) => {
    const { w, h: hh } = cam.area();
    const v = cam.get();
    const c = cam.aFoglio(w / 2, hh / 2);
    void cam.vai({ cx: c.x, cy: c.y, k: v.k * f }, 260);
  };
  zoom.append(bottone('+', () => zoomA(1.6), 'lente-tasto', 'Più vicino (+)'), bottone('−', () => zoomA(1 / 1.6), 'lente-tasto', 'Più lontano (−)'), bottone('⤢', tuttaLaScena, 'lente-tasto', 'Tutta la scena (0)'));

  // --- Avviso -------------------------------------------------------------------------
  let avvisoTimer = 0;
  function avviso(t: string): void {
    avvisoEl.textContent = t;
    avvisoEl.classList.add('vista');
    window.clearTimeout(avvisoTimer);
    avvisoTimer = window.setTimeout(() => avvisoEl.classList.remove('vista'), 1800);
  }

  // --- La scheda della scena -------------------------------------------------------------
  function schedaDellaScena(st: StatoLente): void {
    const lib = st.libreria;
    const righe = st.scena.disegni.map((p, i) => {
      const su = bottone('↑', () => store.scena((sc) => { const a = [...sc.disegni]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return { ...sc, disegni: a }; }), 'piccolo', 'prima');
      su.disabled = i === 0;
      const giu = bottone('↓', () => store.scena((sc) => { const a = [...sc.disegni]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return { ...sc, disegni: a }; }), 'piccolo', 'dopo');
      giu.disabled = i === st.scena.disegni.length - 1;
      const nome = bottone(p.nome, () => { const d = dispostoDi(p.chiave); if (d) tuffa({ d }); }, 'blocco-apri', 'entra');
      nome.setAttribute('style', `--cosa:${COLORE.oggetto}`);
      return h('div', { class: 'blocco-testa' }, nome, h('span', { class: 'spazio' }), su, giu,
        bottone('togli', () => store.scena((sc) => ({ ...sc, disegni: sc.disegni.filter((x) => x.chiave !== p.chiave) })), 'piccolo', 'Toglie il disegno dal foglio (resta nella libreria)'));
    });
    const aggiungi = h('select', { class: 'campo-sel azione', 'aria-label': '+ disegno' }, h('option', { value: '' }, '+ disegno'),
      ...Object.keys(lib).filter((k) => lib[k].tipo === 'oggetto').map((k) => h('option', { value: k }, nomeCosa(lib, k))));
    aggiungi.addEventListener('change', () => {
      const id = aggiungi.value;
      if (!id) return;
      store.scena((sc) => ({ ...sc, disegni: [...sc.disegni, { chiave: nomeLibero(Object.fromEntries(sc.disegni.map((x) => [x.chiave, 1])) as never, id), radice: id, nome: nomeCosa(lib, id) }] }));
    });
    const nuovo = bottone('+ fiore nuovo', () => fioreNuovo(), 'piccolo', 'Un oggetto nuovo con uno stelo, da far crescere attaccando pezzi');
    const spazio = h('input', { class: 'campo-n', type: 'text', value: num(st.scena.spazio) });
    spazio.addEventListener('change', () => store.scena((sc) => ({ ...sc, spazio: Math.max(0, Number(spazio.value.replace(',', '.')) || 0) })));
    const toccano = disposti.filter((d) => d.tocca).map((d) => d.posto.nome);
    schedaScena.replaceChildren(
      h('header', { class: 'scheda-testa', style: '--cosa:#5b616b' }, h('div', { class: 'scheda-tipo' }, 'Scena'), h('h2', {}, 'Il foglio'), h('p', { class: 'scheda-copie' }, `${st.scena.disegni.length} disegni in fila`)),
      h('section', { class: 'sezione', style: '--cosa:#5b616b' }, h('div', { class: 'sezione-testa' }, h('h3', {}, 'Disegni'), h('span', { class: 'spazio' }), aggiungi, nuovo), h('div', { class: 'sezione-corpo' }, ...righe)),
      h('section', { class: 'sezione', style: '--cosa:#5b616b' }, h('div', { class: 'sezione-testa' }, h('h3', {}, 'Regole della scena')),
        h('div', { class: 'riga' }, h('div', { class: 'riga-nome' }, 'spazio tra i disegni'), h('div', { class: 'riga-controllo' }, h('div', { class: 'valore-riga' }, spazio, h('span', { class: 'unita' }, 'mm')))),
        h('div', { class: 'riga' }, h('div', { class: 'riga-nome' }, 'non si toccano'), h('div', { class: 'riga-controllo' }, h('span', { class: toccano.length ? 'ferma-motivo' : 'nota' }, toccano.length ? `si toccano: ${toccano.join(', ')}` : 'nessuno si tocca')))),
    );
  }

  function fioreNuovo(): void {
    store.tutto((lib, sc) => {
      const stelo = nomeLibero(lib, 'Stelo nuovo');
      const fiore = nomeLibero(lib, 'Fiore nuovo');
      const lib2: G.Libreria = {
        ...lib,
        [stelo]: { tipo: 'linea', nome: stelo, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 3 } }, { tipo: 'piega', valori: { gradi: 20 } }], inizio: false },
        [fiore]: { tipo: 'oggetto', nome: fiore, parti: [{ id: 'stelo', oggetto: stelo, angolo: 80 }], regole: [] },
      };
      return { lib: lib2, scena: { ...sc, disegni: [...sc.disegni, { chiave: fiore, radice: fiore, nome: fiore }] } };
    });
    const d = disposti[disposti.length - 1];
    if (d) {
      seleziona({ tipo: 'cosa', id: d.posto.radice }, null);
      tuffa({ d });
    }
  }

  // --- Tastiera ------------------------------------------------------------------------
  suFinestra('keydown', (ev) => {
    const a = document.activeElement;
    const scrive = a && ((a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes((a as HTMLInputElement).type)) || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (scrive && (a as HTMLInputElement).type === 'text') return;
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      store.ripeti();
      return;
    }
    if (scrive) return;
    if (ev.key === 'Escape') {
      if (pop.childElementCount) chiudiPop();
      else if (store.get().selezione || store.get().scenaScelta) seleziona(null, null);
      else sali();
    } else if (ev.key === '+' || ev.key === '=') zoomA(1.6);
    else if (ev.key === '-') zoomA(1 / 1.6);
    else if (ev.key === '0') tuttaLaScena();
  });
  suFinestra('resize', () => vista());

  // --- Dalla scheda al disegno: passare su una riga accende il suo posto sul disegno -------------
  aside.addEventListener('pointerover', (ev) => {
    const r = (ev.target as Element).closest('[data-indirizzo]');
    const ind = r?.getAttribute('data-indirizzo') ?? undefined;
    if (ind !== luce.indirizzo) {
      luce = ind ? { indirizzo: ind } : {};
      sopraOra();
    }
  });
  aside.addEventListener('pointerleave', () => {
    luce = {};
    sopraOra();
  });

  // --- Tutto insieme ---------------------------------------------------------------------
  function aggiorna(st: StatoLente): void {
    ricalcola(st);
    disegnaMondo();
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    if (document.activeElement !== inSeme) inSeme.value = st.seme;
    chi.checked = st.mostraChi;
    root.classList.toggle('mostra-chi', st.mostraChi);
    if (st.selezione) {
      schedaScena.hidden = true;
      scheda.el.hidden = false;
      scheda.aggiorna(st, risUnito());
    } else if (st.scenaScelta) {
      scheda.el.hidden = true;
      schedaScena.hidden = false;
      schedaDellaScena(st);
    }
    trattoPronto();
    formeFirma = '';
    formePronte();
    const pr = liv.d && liv.fFiore > 0.5 ? liv.d.ris.problemi : [];
    problemi.replaceChildren(...pr.slice(0, 4).map((p) => h('div', {}, h('strong', {}, p.dove), ` ${p.testo}`)));
    vista();
  }
  store.ascolta(aggiorna);
  cam.ascolta(vista);
  // La scena come cosa in mano: un clic sulla prima briciola quando sei già lì.
  function apriScena(): void {
    const prima = destra;
    store.set({ scenaScelta: true, selezione: null, copia: null });
    schedaAperta(prima);
  }

  ricalcola(store.get());
  disegnaMondo();
  requestAnimationFrame(() => {
    cam.imposta({ cx: 0, cy: 0, k: 1 });
    void cam.inquadra(boxScena(disposti), 0.06, 0);
    aggiorna(store.get());
  });

  // Per le prove automatiche.
  (window as unknown as { __HAND_LENTE__: unknown }).__HAND_LENTE__ = {
    store,
    cam,
    livello: () => ({ n: liv.n, fFiore: liv.fFiore, fLinea: liv.fLinea, fInk: liv.fInk, disegno: liv.d?.posto.chiave, linea: liv.t?.percorso }),
    disposti: () => disposti.map((d) => ({ chiave: d.posto.chiave, radice: d.posto.radice, box: d.boxFoglio, ms: d.ms, problemi: d.ris.problemi.length })),
    tuffa: (chiave: string, linea?: string) => {
      const d = dispostoDi(chiave);
      const t = linea ? d?.ris.tratti.find((x) => x.percorso === linea || x.linea === linea) : undefined;
      if (d) tuffa({ d, t });
    },
    giunti: (chiave: string) => dispostoDi(chiave)?.ris.giunti.map((g) => ({ regola: g.regola, oggetto: g.oggetto, continuita: g.continuita, percorso: g.percorso })) ?? [],
    rendita: () => ultimaRendita,
    schermo: (chiave: string, x: number, y: number) => {
      const d = dispostoDi(chiave);
      return d ? cam.aSchermo(x + d.ox, y + d.oy) : null;
    },
  };

  return () => {
    fine.forEach((f) => f());
    window.clearTimeout(statoInk.timer);
    window.clearTimeout(avvisoTimer);
    delete (window as unknown as { __HAND_LENTE__?: unknown }).__HAND_LENTE__;
  };
};

void mettiIn;
