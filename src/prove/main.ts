/**
 * Pagina di prova S1: lo stesso oggetto (l'anemone della foto 23.14, costruito
 * dai pezzi base) guardato e modificato in tre interfacce diverse.
 * Non è lo Studio: serve a Gio per dire quale modo di lavorare è chiaro.
 */

import './prove.css';
import { PROVENANCE_SPECTRUM } from '../studio/provenance';
import { bottone, h } from './controlli';
import { creaDisegno, type Disegno } from './disegno';
import { creaStore, type Stato, type Store } from './stato';
import { interfacciaDiretta } from './uiDiretta';
import { interfacciaBlocchi } from './uiBlocchi';
import { interfacciaNodi } from './uiNodi';

export interface InterfacciaMontata {
  aggiorna(stato: Stato): void;
  smonta(): void;
}
export type Interfaccia = (palco: HTMLElement, store: Store, disegno: Disegno) => InterfacciaMontata;

const INTERFACCE: Array<{ id: string; nome: string; frase: string; monta: Interfaccia }> = [
  { id: 'diretta', nome: 'Clic sul disegno', frase: 'Tocchi il disegno e i controlli compaiono lì accanto.', monta: interfacciaDiretta },
  { id: 'blocchi', nome: 'Blocchi', frase: 'Ogni oggetto è un blocco che si legge come una frase.', monta: interfacciaBlocchi },
  { id: 'nodi', nome: 'Nodi', frase: 'Ogni oggetto è una scatola, i fili dicono cosa si attacca a cosa.', monta: interfacciaNodi },
];

function stileColorCode(): HTMLStyleElement {
  // I colori vengono dallo stesso elenco dello Studio: un solo posto dove cambiarli.
  const css = PROVENANCE_SPECTRUM.map(
    (p) =>
      `body[data-color-code='on'] [data-prov='${p.id}']{--prov:${p.color};}` +
      `.legenda-voce[data-prov-id='${p.id}']{--prov:${p.color};}`,
  ).join('\n');
  const el = document.createElement('style');
  el.textContent = css;
  return el;
}

function avvia(): void {
  const radiceEl = document.getElementById('app');
  if (!radiceEl) return;
  document.head.append(stileColorCode());
  const store = creaStore();
  const disegno = creaDisegno();

  let attiva = INTERFACCE[0];
  // L'interfaccia di partenza si può scegliere dal link: prove.html#nodi (o ?ui=nodi).
  const daUrl = location.hash.replace('#', '') || new URLSearchParams(location.search).get('ui');
  attiva = INTERFACCE.find((i) => i.id === daUrl) ?? attiva;
  let montata: InterfacciaMontata | null = null;

  const palco = h('main', { class: 'palco' });
  const frase = h('span', { class: 'frase' });
  const schede = h('nav', { class: 'schede', 'aria-label': 'Interfacce di prova' });
  const semeBox = h('input', { type: 'text', class: 'campo-testo seme', 'aria-label': 'Seme', spellcheck: 'false', title: 'Il seme: con lo stesso seme esce sempre lo stesso disegno.' });
  semeBox.addEventListener('input', () => store.set({ seme: semeBox.value || 'a' }));
  let contatore = 1;
  const altra = bottone('Un’altra variante', () => {
    contatore += 1;
    store.set({ seme: `v${contatore}-${Math.floor(Math.random() * 1e4)}` });
  }, 'btn-forte', 'Stesse regole, un altro tiro di dadi.');
  const aperture = h('input', { type: 'checkbox' });
  aperture.addEventListener('change', () => store.set({ mostraAperture: aperture.checked }));
  const colori = h('input', { type: 'checkbox', 'data-testid': 'toggle-color-code' });
  colori.addEventListener('change', () => store.set({ colorCode: colori.checked }));
  const annulla = bottone('↶ Annulla', () => store.annulla(), '', 'Annulla l’ultima modifica');
  const ripeti = bottone('↷ Ripeti', () => store.ripeti());
  const ricomincia = bottone('Ricomincia', () => store.ricomincia(), '', 'Torna all’anemone di partenza (si può annullare)');

  const legenda = h('div', { class: 'legenda' },
    ...PROVENANCE_SPECTRUM.map((p) =>
      h('span', { class: 'legenda-voce', 'data-prov-id': p.id, title: p.description }, h('b', {}, p.badge), ` ${p.label}`)),
  );
  const motivo = h('div', { class: 'motivo' }, 'Passa sopra un controllo colorato per leggere chi l’ha voluto e perché.');
  const barraColori = h('footer', { class: 'barra-colori' }, legenda, motivo);

  const testa = h('header', { class: 'testa' },
    h('div', { class: 'testa-riga' },
      h('h1', {}, 'hand', h('span', {}, ' · prova: costruire un oggetto dai pezzi base')),
      schede,
    ),
    h('div', { class: 'testa-riga testa-strumenti' },
      frase,
      h('span', { class: 'spazio' }),
      altra,
      h('label', { class: 'campo', title: 'Il seme: con lo stesso seme esce sempre lo stesso disegno.' }, h('span', { class: 'campo-nome' }, 'seme'), semeBox),
      h('label', { class: 'campo interruttore', title: 'Mostra le aperture e i loro numeri sul disegno.' }, aperture, h('span', {}, 'Aperture')),
      h('label', { class: 'campo interruttore', title: 'Colora ogni controllo secondo chi l’ha voluto: tu, i tuoi progetti, o una proposta dell’agente.' }, colori, h('span', {}, 'Color-code')),
      annulla,
      ripeti,
      ricomincia,
    ),
  );
  radiceEl.replaceChildren(testa, palco, barraColori);

  const monta = () => {
    montata?.smonta();
    palco.replaceChildren();
    palco.dataset.ui = attiva.id;
    disegno.suColpo(null);
    disegno.sopra.replaceChildren();
    montata = attiva.monta(palco, store, disegno);
    frase.textContent = attiva.frase;
    schede.replaceChildren(
      ...INTERFACCE.map((i) => {
        const b = bottone(i.nome, () => {
          attiva = i;
          try {
            history.replaceState(null, '', `#${i.id}`);
          } catch {
            // Dove il link non si può cambiare (pagina incorniciata) si va avanti lo stesso.
          }
          monta();
          rinfresca(store.get());
        }, `linguetta${i === attiva ? ' attiva' : ''}`, i.frase);
        b.dataset.ui = i.id;
        return b;
      }),
    );
  };

  const rinfresca = (stato: Stato) => {
    document.body.dataset.colorCode = stato.colorCode ? 'on' : 'off';
    if (document.activeElement !== semeBox) semeBox.value = stato.seme;
    aperture.checked = stato.mostraAperture;
    colori.checked = stato.colorCode;
    annulla.disabled = !store.puoAnnullare();
    ripeti.disabled = !store.puoRipetere();
    disegno.aggiorna(stato);
    montata?.aggiorna(stato);
  };

  document.addEventListener('mouseover', (ev) => {
    if (!store.get().colorCode) return;
    const el = (ev.target as Element).closest?.('[data-prov]');
    if (el) motivo.textContent = `${el.getAttribute('data-prov-badge')} · ${el.getAttribute('data-prov-reason')}`;
  });
  document.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    const scrive = t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA';
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !scrive) {
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
    }
  });

  monta();
  // Se cambia il link (#blocchi, #nodi…) cambia anche l'interfaccia, senza ricaricare.
  window.addEventListener('hashchange', () => {
    const voluta = INTERFACCE.find((i) => i.id === location.hash.replace('#', ''));
    if (!voluta || voluta === attiva) return;
    attiva = voluta;
    monta();
    rinfresca(store.get());
  });
  store.ascolta(rinfresca);
  rinfresca(store.get());
  window.addEventListener('resize', () => rinfresca(store.get()));
  (window as unknown as { __HAND_PROVA__: unknown }).__HAND_PROVA__ = { store, disegno };
}

avvia();
