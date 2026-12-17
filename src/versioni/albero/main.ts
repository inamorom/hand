/**
 * Albero: tre colonne calme.
 *   sinistra — le cose con un nome, una dentro l'altra (Foglio ⊃ Fiore ⊃ Stelo, Occhiello, Giro; le regole come rami);
 *   centro   — il disegno, con la cosa scelta accesa e le maniglie sopra; sotto, i grafici lungo la linea;
 *   destra   — la scheda della cosa scelta, in sezioni fisse, coi valori di partenza, scritti, ereditati, guidati.
 * Modelli: l'outliner e le proprietà di Blender, Glyphs, il pannello dei parametri di Houdini.
 */

import './albero.css';
import '../../core/spineRules';
import '../../core/spineChains';
import { grammatica as G } from '../../core';
import { DISEGNI } from '../../composition/disegni';
import { h } from '../../prove/kit';
import { coloreDi, type Selezione } from '../../prove/modello';
import { creaStore, statoIniziale } from './stato';
import type { Monta } from '../tipi';
import { creaAlbero } from './albero';
import { stessaSelezione, type Accento, type Ctx, type Vista } from './contesto';
import { creaDisegno } from './disegno';
import { DISEGNI_INVENTATI } from './inventati';
import { chiudiMenu } from './menu';
import { valutaSicuro } from './motore';
import { CARTA_DI_PARTENZA } from './ponte';
import { creaScheda } from './scheda';
import { creaStriscia } from './striscia';

export const monta: Monta = (radice) => {
  const store = creaStore(statoIniziale('cascata'));
  const vista: Vista = { penna: null, inchiostro: false, carta: { ...CARTA_DI_PARTENZA }, mostraChi: false, soloCambiati: false, cerca: '', pettine: false };

  // --- valutazione con memoria ----------------------------------------------
  const memo = new Map<string, { lib: G.Libreria; seme: string; ris: G.Risultato }>();
  const valutaDi = (radice: string): G.Risultato => {
    const st = store.get();
    const m = memo.get(radice);
    if (m && m.lib === st.libreria && m.seme === st.seme) return m.ris;
    const r = valutaSicuro(st.libreria, radice, st.seme);
    if (memo.size > 6) memo.clear();
    memo.set(radice, { lib: st.libreria, seme: st.seme, ris: r });
    return r;
  };
  /** Che cosa si vede: il foglio, oppure la cosa scelta da sola quando sul foglio non c'è. */
  const radiceVista = (): string => {
    const st = store.get();
    const sel = st.selezione;
    if (!sel || !st.libreria[sel.id] || sel.id === st.radice) return st.radice;
    const r = valutaDi(st.radice);
    return r.copie.some((c) => c.id === sel.id) ? st.radice : sel.id;
  };
  const ris = (): G.Risultato => valutaDi(radiceVista());

  /** La copia su cui si lavora: quella toccata (se è della cosa scelta), o la prima. */
  const copia = (): string | null => {
    const st = store.get();
    const sel = st.selezione;
    if (!sel) return null;
    const r = ris();
    if (sel.tipo === 'regola') {
      const nome = st.libreria[sel.id]?.nome;
      const giunti = r.giunti.filter((g) => g.regola === sel.nome && g.oggetto === nome);
      return giunti.find((g) => g.percorso === st.copia)?.percorso ?? giunti[0]?.percorso ?? null;
    }
    const copie = r.copie.filter((c) => c.id === sel.id);
    return copie.find((c) => c.percorso === st.copia)?.percorso ?? copie[0]?.percorso ?? null;
  };

  const ctx: Ctx = {
    store,
    vista,
    cambiaVista(p) {
      Object.assign(vista, p);
      aggiorna();
    },
    ris,
    copia,
    scegli(sel: Selezione | null, c?: string | null) {
      const st = store.get();
      if (stessaSelezione(st.selezione, sel) && (c === undefined || c === st.copia)) return;
      store.set({ selezione: sel, copia: c ?? null });
      albero.rivela(sel);
    },
    accento: null,
    accendi(a: Accento | null) {
      if (JSON.stringify(a) === JSON.stringify(ctx.accento)) return;
      ctx.accento = a;
      disegno.aggiorna();
    },
    fantasma: null,
    mostraFantasma(lib) {
      if (ctx.fantasma === lib) return;
      ctx.fantasma = lib;
      disegno.aggiorna();
    },
    multi: new Set<string>(),
    aggiornaTutto: () => aggiorna(),
    radiceVista,
  };

  // --- i disegni che si possono aprire ----------------------------------------
  const disegni = [
    ...DISEGNI.map((d) => ({ id: d.id, nome: `${d.nome} (foto ${d.foto})`, gruppo: 'i disegni di Gio' })),
    ...DISEGNI_INVENTATI.map((d) => ({ id: d.id, nome: d.nome, gruppo: 'fatti con Albero' })),
  ];
  const apri = (id: string) => {
    const inv = DISEGNI_INVENTATI.find((d) => d.id === id);
    if (inv) {
      store.set({ libreria: inv.libreria, radice: inv.radice, esempio: inv.id, selezione: { tipo: 'cosa', id: inv.radice }, copia: null }, { storia: true });
    } else store.apri(id);
    ctx.multi.clear();
  };
  const scarica = (nome: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const nomeFile = () => (store.get().libreria[store.get().radice]?.nome ?? 'disegno').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const esporta = async (tipo: 'svg' | 'png') => {
    if (tipo === 'svg') scarica(`${nomeFile()}.svg`, new Blob([disegno.svgVettore()], { type: 'image/svg+xml' }));
    else {
      const b = await disegno.pngInchiostro();
      if (b) scarica(`${nomeFile()}.png`, b);
    }
  };
  const salva = () => {
    const testo = JSON.stringify({ radice: store.get().radice, libreria: store.get().libreria }, null, 1);
    void navigator.clipboard?.writeText(testo).catch(() => undefined);
    (window as unknown as { __ALBERO_DATI__: string }).__ALBERO_DATI__ = testo;
  };

  // --- le parti della pagina ----------------------------------------------------
  const albero = creaAlbero(ctx);
  const disegno = creaDisegno(ctx);
  const striscia = creaStriscia(ctx);
  const curva = (punti: G.PuntoForma[]): G.Punto[] => {
    if (punti.length < 2) return punti;
    const nuda: G.Linea = { tipo: 'linea', nome: 'forma', forma: { punti }, inizio: false, fine: false };
    return G.valuta({ forma: nuda }, 'forma', 'forma').tratti[0]?.punti ?? punti;
  };
  const scheda = creaScheda(ctx, { disegni, apri, esporta: (t) => void esporta(t), salva }, { pennaMm: () => store.get().penna.widthMm, curva });

  // --- la barra in alto -----------------------------------------------------------
  const bAnnulla = h('button', { class: 'albero-bt icona', type: 'button', title: 'Annulla (Ctrl+Z)', 'aria-label': 'Annulla' }, '↶');
  const bRipeti = h('button', { class: 'albero-bt icona', type: 'button', title: 'Ripeti (Ctrl+Maiusc+Z)', 'aria-label': 'Ripeti' }, '↷');
  bAnnulla.addEventListener('click', () => store.annulla());
  bRipeti.addEventListener('click', () => store.ripeti());
  const dove = h('div', { class: 'albero-dove', 'aria-label': 'Su cosa lavori' });
  const bChi = h('button', { class: 'albero-bt', type: 'button', title: 'Accanto a ogni valore: chi l\'ha voluto (Gio, le foto, l\'agente)', 'data-testid': 'toggle-provenance-xray' }, 'chi l\'ha voluto');
  bChi.addEventListener('click', () => ctx.cambiaVista({ mostraChi: !vista.mostraChi }));
  const bSvg = h('button', { class: 'albero-bt', type: 'button', title: 'Scarica il disegno come vettore' }, '↓ SVG');
  bSvg.addEventListener('click', () => void esporta('svg'));
  const bPng = h('button', { class: 'albero-bt', type: 'button', title: 'Scarica il disegno con la penna vera, circa 300 dpi' }, '↓ PNG');
  bPng.addEventListener('click', () => void esporta('png'));
  const barra = h('div', { class: 'albero-barra' }, bAnnulla, bRipeti, h('span', { style: 'width:8px' }), dove, h('span', { class: 'albero-spazio' }), bChi, bSvg, bPng);

  const centro = h('div', { class: 'albero-centro' }, disegno.el, striscia.el);
  const pagina = h('div', { class: 'albero' }, barra, albero.el, centro, scheda.el);
  radice.replaceChildren(pagina);

  /** Il cammino di ciò che è scelto, dal foglio alla cosa: ogni pezzo si clicca. */
  function aggiornaDove(): void {
    const st = store.get();
    const lib = st.libreria;
    const sel = st.selezione;
    const pezzi: Node[] = [];
    const pezzo = (t: string, s: Selezione | null, colore: string, ultimo: boolean) => {
      const e = h('span', { class: ultimo ? '' : 'albero-briciola', style: ultimo ? `color:${colore}` : '' }, t);
      if (!ultimo) e.addEventListener('click', () => ctx.scegli(s));
      return e;
    };
    pezzi.push(pezzo('Foglio', null, '#5b616b', sel === null));
    const c = copia();
    if (sel && c) {
      // Dal percorso della copia: le cose che la contengono.
      const parti = c.split('/');
      for (let i = 1; i <= parti.length; i++) {
        const p = parti.slice(0, i).join('/');
        const cp = ris().copie.find((x) => x.percorso === p);
        if (!cp) continue;
        const ultimo = i === parti.length && sel.tipo === 'cosa';
        pezzi.push(h('span', { class: 'albero-sep' }, '›'), pezzo(lib[cp.id]?.nome ?? cp.id, { tipo: 'cosa', id: cp.id }, coloreDi(lib[cp.id]?.tipo === 'oggetto' ? 'oggetto' : 'linea'), ultimo));
      }
    } else if (sel) pezzi.push(h('span', { class: 'albero-sep' }, '›'), pezzo(lib[sel.id]?.nome ?? sel.id, sel, coloreDi('oggetto'), true));
    if (sel?.tipo === 'gruppo') pezzi.push(h('span', { class: 'albero-sep' }, '›'), pezzo(`aperture «${sel.etichetta}»`, sel, coloreDi('gruppo'), true));
    if (sel?.tipo === 'regola') pezzi.push(h('span', { class: 'albero-sep' }, '›'), pezzo(`regola «${sel.nome}» di ${lib[sel.id]?.nome}`, sel, coloreDi('regola'), true));
    dove.replaceChildren(...pezzi);
  }

  function aggiorna(): void {
    pagina.classList.toggle('mostra-chi', vista.mostraChi);
    bChi.classList.toggle('acceso', vista.mostraChi);
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    aggiornaDove();
    albero.aggiorna();
    striscia.aggiorna();
    disegno.aggiorna();
    scheda.aggiorna();
  }
  const via = store.ascolta(() => {
    ctx.fantasma = null;
    aggiorna();
  });
  aggiorna();
  requestAnimationFrame(() => {
    disegno.adatta();
    aggiorna();
  });

  const tasti = (ev: KeyboardEvent) => {
    const a = document.activeElement as HTMLElement | null;
    const scrive = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && ['text', 'search'].includes((a as HTMLInputElement).type)));
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !scrive) {
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y' && !scrive) {
      ev.preventDefault();
      store.ripeti();
    } else if (ev.key === 'Escape' && !scrive) {
      chiudiMenu();
      ctx.scegli(null);
    }
  };
  const ridimensiona = () => disegno.aggiorna();
  window.addEventListener('keydown', tasti);
  window.addEventListener('resize', ridimensiona);
  (window as unknown as { __ALBERO__: unknown }).__ALBERO__ = { store, ctx, ris, apri };

  return () => {
    via();
    chiudiMenu();
    window.removeEventListener('keydown', tasti);
    window.removeEventListener('resize', ridimensiona);
  };
};
