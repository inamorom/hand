/**
 * La pagina di prova come MAPPA del disegno (INTENTO #65).
 *
 * Tre pezzi che guardano la stessa libreria della grammatica:
 *  - la mappa a nodi (l'interfaccia principale): scatole, porte, fili;
 *  - il disegno, col clic diretto su linee, aperture e giunti;
 *  - la scheda della cosa scelta, uguale da qualunque parte ci si arrivi.
 *
 * Non è lo Studio: è il banco dove Gio prova la grammatica sui suoi disegni.
 */

import './prove.css';
import { grammatica as G } from '../core';
import { DISEGNI } from '../composition/disegni';
import { creaDisegno } from './disegno';
import { bottone, h } from './kit';
import { nomeCosa } from './modello';
import { creaMappa, legenda } from './nodi';
import { creaScheda } from './scheda';
import { creaStore, type Stato } from './stato';

const PAROLE = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'vento', 'sera', 'riva', 'brina', 'luglio', 'sasso', 'ombra', 'nido'];

function avvia(radice: HTMLElement): void {
  const store = creaStore();

  const curva = (punti: G.PuntoForma[]): G.Punto[] => {
    if (punti.length < 2) return punti;
    const nuda: G.Linea = { tipo: 'linea', nome: 'forma', forma: { punti }, inizio: false, fine: false };
    return G.valuta({ forma: nuda }, 'forma', 'forma').tratti[0]?.punti ?? punti;
  };

  const mappa = creaMappa(store);
  const disegno = creaDisegno(store);
  const scheda = creaScheda(store, { pennaMm: () => store.get().penna.widthMm, curva });

  // --- Testa -----------------------------------------------------------------
  const selDisegno = h('select', { class: 'campo-sel', 'aria-label': 'Quale disegno' }, ...DISEGNI.map((d) => h('option', { value: d.id }, `${d.nome} (foto ${d.foto})`)));
  selDisegno.addEventListener('change', () => store.apri(selDisegno.value));
  const selRadice = h('select', { class: 'campo-sel', 'aria-label': 'Che cosa si vede nel disegno' });
  selRadice.addEventListener('change', () => store.set({ radice: selRadice.value, selezione: { tipo: 'cosa', id: selRadice.value }, copia: null }, { storia: true }));
  const inSeme = h('input', { class: 'campo-testo seme', type: 'text', 'aria-label': 'Seme', title: 'Stesso seme, stesso disegno' });
  inSeme.addEventListener('change', () => store.set({ seme: inSeme.value.trim() || 'a' }));
  const altroSeme = bottone('altro seme', () => {
    const ora = store.get().seme;
    const i = PAROLE.indexOf(ora);
    store.set({ seme: i >= 0 && i < PAROLE.length - 1 ? PAROLE[i + 1] : `${PAROLE[Math.floor(Math.random() * PAROLE.length)]}${Math.floor(Math.random() * 90 + 10)}` });
  }, '', 'Rimescola il caso: le regole restano le stesse');
  const bAnnulla = bottone('↶ annulla', () => store.annulla(), '', 'Annulla (Ctrl+Z)');
  const bRipeti = bottone('↷ ripeti', () => store.ripeti(), '', 'Ripeti (Ctrl+Maiusc+Z)');
  const spunta = (testo: string, chiave: 'mostraAperture' | 'mostraCostruzione' | 'mostraChi', titolo: string) => {
    const box = h('input', { type: 'checkbox' });
    box.addEventListener('change', () => store.set({ [chiave]: box.checked } as Partial<Stato>));
    return { el: h('label', { class: 'spunta', title: titolo }, box, ` ${testo}`), box, chiave };
  };
  const spunte = [
    spunta('aperture e giunti', 'mostraAperture', 'Sul disegno: i pallini numerati delle aperture e i rombi dei giunti'),
    spunta('linee di costruzione', 'mostraCostruzione', 'Le linee che non lasciano inchiostro, tratteggiate'),
    spunta('chi l\'ha voluto', 'mostraChi', 'Accanto a ogni variabile: se l\'hai chiesta tu (e in quale messaggio), se viene dalle tue foto, o se è una proposta dell\'agente'),
  ];
  const numeri = h('p', { class: 'frase' });
  const testa = h('header', { class: 'testa' },
    h('div', { class: 'testa-riga' },
      h('h1', {}, 'hand ', h('span', {}, '· la mappa del disegno')),
      h('label', { class: 'mini' }, 'disegno ', selDisegno),
      h('label', { class: 'mini', title: 'Qualunque linea o oggetto della libreria si può guardare da solo' }, 'guardo ', selRadice),
      h('label', { class: 'mini' }, 'seme ', inSeme),
      altroSeme,
      h('span', { class: 'spazio' }),
      ...spunte.map((x) => x.el),
      bAnnulla,
      bRipeti),
    h('div', { class: 'testa-riga' }, legenda()),
    numeri);

  const corpo = h('main', { class: 'corpo' }, h('div', { class: 'sinistra' }, mappa.el, disegno.el), scheda.el);
  radice.replaceChildren(testa, corpo);

  // --- Dal modello allo schermo ------------------------------------------------
  let memo: { lib: G.Libreria; radice: string; seme: string; ris: G.Risultato } | null = null;
  const valuta = (st: Stato): G.Risultato => {
    if (memo && memo.lib === st.libreria && memo.radice === st.radice && memo.seme === st.seme) return memo.ris;
    let ris: G.Risultato;
    try {
      ris = G.valuta(st.libreria, st.radice, { seme: st.seme, spiega: true });
    } catch (errore) {
      ris = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], valori: [], copie: [], problemi: [{ dove: st.radice, testo: `Non riesco a disegnarlo: ${(errore as Error).message}` }] };
    }
    memo = { lib: st.libreria, radice: st.radice, seme: st.seme, ris };
    return ris;
  };

  const aggiorna = (st: Stato) => {
    const ris = valuta(st);
    selDisegno.value = st.esempio;
    if (document.activeElement !== selRadice) {
      selRadice.replaceChildren(...Object.keys(st.libreria).map((id) => h('option', { value: id }, `${nomeCosa(st.libreria, id)} (${st.libreria[id].tipo})`)));
      selRadice.value = st.radice;
    }
    if (document.activeElement !== inSeme) inSeme.value = st.seme;
    for (const x of spunte) x.box.checked = st[x.chiave];
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    const d = DISEGNI.find((x) => x.id === st.esempio);
    numeri.textContent = d ? `I numeri di «${d.nome}»: ${G.chiInParole(d.numeri)}` : '';
    document.body.classList.toggle('mostra-chi', st.mostraChi);
    mappa.aggiorna(st, ris);
    disegno.aggiorna(st, ris);
    scheda.aggiorna(st, ris);
  };
  store.ascolta(aggiorna);
  aggiorna(store.get());
  window.addEventListener('resize', () => aggiorna(store.get()));
  window.addEventListener('keydown', (ev) => {
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && (a as HTMLInputElement).type === 'text') return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
    }
  });

  // Per le prove automatiche.
  (window as unknown as { __HAND_PROVE__: unknown }).__HAND_PROVE__ = { store, valuta: () => valuta(store.get()) };
}

const app = document.getElementById('app');
if (app) avvia(app);
