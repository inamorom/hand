/**
 * Pagina di prova S1: lo stesso oggetto (l'anemone della foto 23.14, costruito
 * dai pezzi base) guardato e modificato in tre interfacce diverse.
 * Non è lo Studio: serve a Gio per dire quale modo di lavorare è chiaro.
 */

import './prove.css';
import { PROVENANCE_SPECTRUM } from '../studio/provenance';
import { bottone, h, marcaProv } from './controlli';
import { DEFAULT_SIMPLE_PEN, type SimplePenParams } from './penna';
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

  // La penna di prova: quattro numeri, tutti modificabili (regola 1: niente aspetto fisso).
  const vociPenna: Array<{ k: keyof SimplePenParams; nome: string; aiuto: string; min: number; max: number; passo: number }> = [
    { k: 'widthMm', nome: 'spessore (mm)', aiuto: 'Spessore della linea piena.', min: 0.05, max: 6, passo: 0.05 },
    { k: 'taperInMm', nome: 'attacco (mm)', aiuto: 'Su quanti millimetri la linea si ingrossa quando la penna tocca il foglio.', min: 0, max: 30, passo: 0.1 },
    { k: 'taperOutMm', nome: 'stacco (mm)', aiuto: 'Su quanti millimetri la linea si assottiglia quando la penna si alza.', min: 0, max: 60, passo: 0.5 },
    { k: 'tipRatio', nome: 'punta (0–1)', aiuto: 'Spessore della punta rispetto alla linea piena: 0 finisce a zero, 1 non si assottiglia.', min: 0, max: 1, passo: 0.02 },
  ];
  const campiPenna = vociPenna.map((v) => {
    const inp = h('input', { type: 'number', class: 'campo-testo campo-numero', min: v.min, max: v.max, step: v.passo, 'aria-label': v.nome });
    inp.addEventListener('input', () => {
      const n = Number(inp.value);
      if (inp.value === '' || !Number.isFinite(n)) return;
      store.set({ penna: { ...store.get().penna, [v.k]: Math.min(v.max, Math.max(v.min, n)) } });
    });
    return { v, inp, riga: h('label', { class: 'campo', title: v.aiuto }, h('span', { class: 'campo-nome' }, v.nome), inp) };
  });
  const pennaBox = h('div', { class: 'menu-corpo' },
    ...campiPenna.map((c) => c.riga),
    bottone('Torna alla penna di partenza', () => store.set({ penna: { ...DEFAULT_SIMPLE_PEN } }), 'btn-mini'),
    h('div', { class: 'nota' }, 'È solo un contorno nero: inchiostro, carta e penne vere sono nel filone Tratto.'));
  marcaProv(pennaBox, 'parametric-hypothesis', 'Ipotesi: una penna fine tipo 308 stimata dalla foto 23.14, senza scansioni. I numeri restano tutti modificabili (#23: "questioni del genere parametrizzale sempre!").');
  const pennaMenu = h('details', { class: 'menu' }, h('summary', { class: 'btn', title: 'La penna con cui si vede il disegno in questa prova' }, 'Penna'), pennaBox);
  const mancaMenu = h('details', { class: 'menu' },
    h('summary', { class: 'btn', title: 'Cosa questa prova non fa ancora' }, 'Cosa manca'),
    h('div', { class: 'menu-corpo' },
      h('div', { class: 'nota' }, 'I comportamenti (#52) per ora hanno posto solo sulla linea di un oggetto: ce ne sono tre di esempio, e uno nuovo che cambia la linea compare da solo. Un comportamento nuovo per un giunto o per le aperture non ha ancora un posto: lì oggi si usano solo le regole dell’oggetto. È il prossimo pezzo di lavoro.'),
      h('div', { class: 'nota' }, 'I parametri delle famiglie di curve hanno ancora i nomi inglesi del registro.'),
      h('div', { class: 'nota' }, 'Il tremolio dei punti su una linea nata da equazione viene seghettato, perché quella linea ha molti punti: si sistema con il modello unico degli oggetti.'),
      h('div', { class: 'nota' }, 'L’altro anemone della foto, con le anse che tornano al centro, arriva con gli altri disegni.'),
      h('div', { class: 'nota' }, 'I numeri delle aperture di una linea contano prima i punti lungo la linea, poi inizio e fine.')));
  // Un menu aperto si chiude quando si clicca altrove.
  document.addEventListener('pointerdown', (ev) => {
    for (const m of [pennaMenu, mancaMenu]) if (m.open && !m.contains(ev.target as Node)) m.open = false;
  });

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
      pennaMenu,
      mancaMenu,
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
    for (const c of campiPenna) {
      if (document.activeElement !== c.inp) c.inp.value = String(stato.penna[c.v.k]);
    }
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
