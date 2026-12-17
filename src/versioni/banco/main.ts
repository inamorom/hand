/**
 * BANCO: tutta la catena di hand come cinque banchi in fila, in alto:
 * Linea → Oggetto → Scena → Tratto → Uscita. Ogni banco ha per etichetta la
 * miniatura viva del suo risultato, così la fila mostra il passaggio dal
 * vettore al raster. Si lavora su un banco alla volta: fuori ci sono solo i
 * suoi attrezzi, il disegno grande in mezzo. La cosa in mano viaggia da un
 * banco all'altro; nessun banco nasconde le variabili di un altro, che sono
 * sempre a un clic ("tutte le variabili ↗" apre la scheda completa).
 */

import './prove-scoped.css';
import './banco.css';
import { bottone, h } from '../../prove/kit';
import { coloreDi, nomeCosa, type Selezione } from '../../prove/modello';
import { creaScheda } from '../../prove/scheda';
import type { Store as StoreProve } from '../../prove/stato';
import type { Monta } from '../tipi';
import { bancoLinea } from './banchi/linea';
import { bancoOggetto } from './banchi/oggetto';
import { bancoScena } from './banchi/scena';
import { bancoTratto } from './banchi/tratto';
import { bancoUscita } from './banchi/uscita';
import type { Banco as PannelloBanco, Contesto } from './banchi/tipi';
import { accendi, fantasma, valuta } from './comune';
import { APRIBILI, BANCHI, creaStore, primaLinea, type Banco, type Stato } from './stato';
import { creaStriscia } from './striscia';

const PAROLE = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'vento', 'sera', 'riva', 'brina', 'luglio', 'sasso', 'ombra', 'nido'];

export const monta: Monta = (radice) => {
  const store = creaStore();
  const pulizie: Array<() => void> = [];

  // --------------------------------------------------------------- testa
  const selApri = h('select', { class: 'campo-sel', 'aria-label': 'Apri un disegno' },
    h('optgroup', { label: 'disegni di Gio' }, ...APRIBILI.filter((d) => d.da !== 'fatto col Banco').map((d) => h('option', { value: d.id }, `${d.nome}`))),
    h('optgroup', { label: 'fatti col Banco' }, ...APRIBILI.filter((d) => d.da === 'fatto col Banco').map((d) => h('option', { value: d.id }, d.nome))));
  selApri.addEventListener('change', () => store.apri(selApri.value));
  const bAnnulla = bottone('↶', () => store.annulla(), 'banco-icona-tasto', 'Annulla (Ctrl+Z)');
  const bRipeti = bottone('↷', () => store.ripeti(), 'banco-icona-tasto', 'Ripeti (Ctrl+Maiusc+Z)');
  const inMano = h('div', { class: 'banco-inmano', 'aria-live': 'polite' });
  const inSeme = h('input', { class: 'campo-testo banco-seme', type: 'text', 'aria-label': 'Seme', title: 'Stesso seme, stesso disegno' });
  inSeme.addEventListener('change', () => store.set({ seme: inSeme.value.trim() || 'a' }, { storia: true }));
  const altroSeme = bottone('⟳', () => {
    const ora = store.get().seme;
    const i = PAROLE.indexOf(ora);
    store.set({ seme: i >= 0 && i < PAROLE.length - 1 ? PAROLE[i + 1] : PAROLE[0] }, { storia: true });
  }, 'banco-icona-tasto', 'Un altro seme: le regole restano, il caso cambia');
  const spunta = (testo: string, chiave: 'mostraAperture' | 'mostraCostruzione' | 'mostraChi', titolo: string) => {
    const b = bottone(testo, () => store.set({ [chiave]: !store.get()[chiave] } as Partial<Stato>), 'banco-interruttore', titolo);
    return { b, chiave };
  };
  const spunte = [
    spunta('● aperture', 'mostraAperture', 'Pallini delle aperture e rombi dei giunti sul disegno'),
    spunta('┄ costruzione', 'mostraCostruzione', 'Le linee che non lasciano inchiostro'),
    spunta('chi l\'ha voluto', 'mostraChi', 'Accanto a ogni variabile: chiesta da Gio, dalle foto o proposta dall\'agente'),
  ];
  const zoomMeno = bottone('−', () => attivo().vista?.zoom(1 / 1.3), 'banco-icona-tasto', 'Più lontano (anche: rotella)');
  const zoomPiu = bottone('+', () => attivo().vista?.zoom(1.3), 'banco-icona-tasto', 'Più vicino (anche: rotella)');
  const zoomTutto = bottone('⤢', () => attivo().vista?.tutto(), 'banco-icona-tasto', 'Tutto il disegno');
  const testa = h('header', { class: 'banco-testa' },
    h('label', { class: 'banco-apri' }, 'apri ', selApri),
    bAnnulla, bRipeti,
    inMano,
    h('span', { class: 'spazio' }),
    h('label', { class: 'mini' }, 'seme ', inSeme), altroSeme,
    ...spunte.map((x) => x.b),
    h('span', { class: 'banco-zoom' }, zoomMeno, zoomPiu, zoomTutto));

  // --------------------------------------------------------------- banchi
  let premuto = false;
  const vai = (b: Banco) => {
    if (store.get().banco !== b) store.set({ banco: b });
  };
  const ctx: Contesto = {
    store,
    apri(sel: Selezione) {
      const st = store.get();
      const def = st.libreria[sel.id];
      if (!def) return;
      if (sel.tipo === 'regola') store.set({ selezione: sel, oggetto: sel.id, banco: 'oggetto', copia: null });
      else if (sel.tipo === 'gruppo') store.set({ selezione: sel, linea: sel.id, banco: st.banco === 'linea' ? 'linea' : 'oggetto', copia: null });
      else if (def.tipo === 'linea') store.set({ selezione: sel, linea: sel.id, banco: 'linea', copia: null });
      else store.set({ selezione: sel, oggetto: sel.id, banco: 'oggetto', copia: null });
    },
    scheda(sel: Selezione) {
      cassettoAperto = true;
      store.set({ selezione: sel });
    },
    vai,
    rilasciato() {
      premuto = false;
      striscia.aggiorna(store.get(), true);
    },
    ridisegnaAttrezzi() {
      attivo().ridisegna();
      attivo().aggiorna(store.get());
    },
  };
  const banchi: Record<Banco, PannelloBanco> = {
    linea: bancoLinea(ctx),
    oggetto: bancoOggetto(ctx),
    scena: bancoScena(ctx),
    tratto: bancoTratto(ctx),
    uscita: bancoUscita(ctx),
  };
  const attivo = () => banchi[store.get().banco];
  const striscia = creaStriscia(vai);

  // --------------------------------------------------------------- corpo
  const sinistra = h('aside', { class: 'banco-sinistra', 'aria-label': 'Attrezzi del banco' });
  const centro = h('div', { class: 'banco-centro' });
  const problemi = h('div', { class: 'banco-problemi', role: 'status' });
  const schedaCompleta = creaScheda(store as unknown as StoreProve, {
    pennaMm: () => store.get().penna.widthMm,
    curva: (p) => p,
  });
  let cassettoAperto = false;
  const cassetto = h('aside', { class: 'banco-cassetto', 'aria-label': 'Tutte le variabili' },
    h('div', { class: 'banco-cassetto-testa' }, h('strong', {}, 'tutte le variabili'), h('span', { class: 'spazio' }), bottone('×', () => {
      cassettoAperto = false;
      aggiorna(store.get());
    }, 'banco-icona-tasto', 'Chiudi (Esc)')),
    schedaCompleta.el);
  for (const b of BANCHI) {
    banchi[b].centro.classList.add('banco-centro-pezzo');
    centro.append(banchi[b].centro);
  }
  centro.append(problemi);
  const corpo = h('main', { class: 'banco-corpo' }, sinistra, centro, cassetto);
  const pagina = h('div', { class: 'banco' }, testa, striscia.el, corpo);
  radice.replaceChildren(pagina);

  // --------------------------------------------------------------- dallo stato alla pagina
  let bancoMostrato: Banco | null = null;
  function aggiorna(st: Stato): void {
    if (selApri.value !== st.esempio && document.activeElement !== selApri) selApri.value = st.esempio;
    if (document.activeElement !== inSeme) inSeme.value = st.seme;
    for (const x of spunte) {
      x.b.classList.toggle('acceso', st[x.chiave]);
      x.b.setAttribute('aria-pressed', String(st[x.chiave]));
    }
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    pagina.classList.toggle('mostra-chi', st.mostraChi);
    pagina.dataset.banco = st.banco;
    inMano.replaceChildren(...manoInParole(st));

    const b = banchi[st.banco];
    if (bancoMostrato !== st.banco) {
      bancoMostrato = st.banco;
      accendi(null);
      for (const k of BANCHI) banchi[k].centro.hidden = k !== st.banco;
      sinistra.replaceChildren(b.attrezzi);
      sinistra.scrollTop = 0;
    }
    b.aggiorna(st);
    striscia.aggiorna(st, !premuto);

    // Problemi del disegno davanti: in rosso, col motivo, mai corretti di nascosto.
    const rad = st.banco === 'linea' ? st.linea : st.banco === 'oggetto' ? st.oggetto : st.radice;
    const ris = rad ? valuta(st.libreria, rad, st.seme) : null;
    const pr = ris?.problemi ?? [];
    problemi.replaceChildren(...(pr.length ? [h('strong', {}, pr.length === 1 ? 'Una cosa non si è potuta fare: ' : `${pr.length} cose non si sono potute fare: `), ...pr.slice(0, 3).map((p) => h('span', {}, `${p.dove.split('/').pop()}: ${p.testo} `))] : []));
    problemi.hidden = pr.length === 0;

    corpo.classList.toggle('con-cassetto', cassettoAperto);
    cassetto.hidden = !cassettoAperto;
    if (cassettoAperto) schedaCompleta.aggiorna(st as never, valuta(st.libreria, st.oggetto, st.seme));
  }

  /** Che cosa ho in mano, in una riga: il nome grande, la strada piccola. */
  function manoInParole(st: Stato): HTMLElement[] {
    const lib = st.libreria;
    const sel = st.selezione;
    const fuori: HTMLElement[] = [];
    const chip = (cosa: 'linea' | 'gruppo' | 'regola' | 'oggetto' | 'giunto', tipo: string, nome: string) =>
      h('span', { class: 'banco-mano', style: `--cosa:${coloreDi(cosa)}` }, h('small', {}, tipo), h('b', {}, nome));
    const strada = (testo: string, quando: () => void) => bottone(testo, quando, 'banco-strada');
    if (st.banco === 'linea' && st.linea) return [h('span', { class: 'banco-mano-in' }, 'in mano'), chip('linea', 'linea', nomeCosa(lib, st.linea)), ...(sel?.tipo === 'gruppo' && sel.id === st.linea ? [h('span', { class: 'banco-sep' }, '›'), chip('gruppo', 'aperture', sel.etichetta)] : [])];
    if (st.banco === 'tratto' || st.banco === 'uscita') return [h('span', { class: 'banco-mano-in' }, 'in mano'), chip('oggetto', 'scena', nomeCosa(lib, st.radice))];
    if (st.banco === 'scena') return [h('span', { class: 'banco-mano-in' }, 'in mano'), chip('oggetto', 'scena', nomeCosa(lib, st.radice))];
    fuori.push(h('span', { class: 'banco-mano-in' }, 'in mano'));
    if (st.oggetto !== st.radice) fuori.push(strada(nomeCosa(lib, st.radice), () => store.set({ banco: 'scena' })), h('span', { class: 'banco-sep' }, '›'));
    if (!sel || (sel.tipo === 'cosa' && sel.id === st.oggetto)) fuori.push(chip('oggetto', 'oggetto', nomeCosa(lib, st.oggetto)));
    else {
      fuori.push(strada(nomeCosa(lib, st.oggetto), () => store.set({ selezione: { tipo: 'cosa', id: st.oggetto } })), h('span', { class: 'banco-sep' }, '›'));
      if (sel.tipo === 'regola') fuori.push(chip('regola', 'regola', sel.nome));
      else if (sel.tipo === 'gruppo') fuori.push(chip('gruppo', `aperture di ${nomeCosa(lib, sel.id)}`, sel.etichetta));
      else fuori.push(chip(lib[sel.id]?.tipo === 'linea' ? 'linea' : 'oggetto', lib[sel.id]?.tipo === 'linea' ? 'linea' : 'oggetto', nomeCosa(lib, sel.id)));
    }
    return fuori;
  }

  // Un fantasma vale solo per il disegno su cui è nato: quando il disegno cambia, sparisce.
  let libPrima = store.get().libreria;
  pulizie.push(store.ascolta((st) => {
    if (st.libreria !== libPrima) {
      libPrima = st.libreria;
      fantasma(null);
    }
  }));
  pulizie.push(store.ascolta(aggiorna));
  aggiorna(store.get());

  // --------------------------------------------------------------- tasti e puntatore
  const tasti = (ev: KeyboardEvent) => {
    const a = document.activeElement;
    const scrive = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && (a as HTMLInputElement).type !== 'range' && (a as HTMLInputElement).type !== 'checkbox';
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !scrive) {
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y' && !scrive) {
      ev.preventDefault();
      store.ripeti();
      return;
    }
    if (scrive || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const i = ['1', '2', '3', '4', '5'].indexOf(ev.key);
    if (i >= 0) {
      vai(BANCHI[i]);
      return;
    }
    if (ev.key === 'Escape') {
      if (cassettoAperto) {
        cassettoAperto = false;
        aggiorna(store.get());
      } else {
        const st = store.get();
        store.set({ selezione: { tipo: 'cosa', id: st.banco === 'linea' && st.linea ? st.linea : st.oggetto }, copia: null });
      }
    }
  };
  const giu = () => (premuto = true);
  const su = () => {
    if (!premuto) return;
    premuto = false;
    window.setTimeout(() => striscia.aggiorna(store.get(), true), 0);
  };
  window.addEventListener('keydown', tasti);
  window.addEventListener('pointerdown', giu, true);
  window.addEventListener('pointerup', su, true);
  pulizie.push(() => {
    for (const b of Object.values(banchi)) b.vista?.chiudi();
    window.removeEventListener('keydown', tasti);
    window.removeEventListener('pointerdown', giu, true);
    window.removeEventListener('pointerup', su, true);
  });

  (window as unknown as { __BANCO__: unknown }).__BANCO__ = { store, primaLinea, valuta };
  return () => {
    for (const f of pulizie) f();
    delete (window as unknown as { __BANCO__?: unknown }).__BANCO__;
  };
};
