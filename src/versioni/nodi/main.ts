/**
 * Versione «Nodi»: la mappa a nodi al centro (l'ideale di Gio), il disegno
 * grande e vivo accanto, collegati nei due sensi. Si entra negli oggetti come
 * nelle sottoreti di Houdini (con le briciole in alto); in fondo alla rete
 * della radice la catena continua: Scena → Penna e carta → Uscita.
 */

import './nodi.css';
import '../../core/spineRules';
import '../../core/spineChains';
import { grammatica as G, type PaperKind, type PaperSheetTone, type PenStrategyId } from '../../core';
import { DISEGNI } from '../../composition/disegni';
import { PEN_PRESETS, PEN_STRATEGY_ORDER } from '../../pen/presets';
import { h } from '../../prove/kit';
import { COSE, candidati, nomeCosa, nomeLibero, type Selezione } from '../../prove/modello';
import { creaScheda } from '../../prove/scheda';
import { creaStore, statoIniziale, type Stato } from '../../prove/stato';
import type { Monta } from '../tipi';
import { creaFoglio, type Evidenza, type Maniglia } from './foglio';
import { INVENTATI } from './inventati';
import { COLORI, creaMappa, iconaCosa } from './mappa';
import { nodoDelPercorso, percorsiDelNodo, percorsiDi, type NodoRete } from './rete';
import { righeDelNodo, scriviRiga, valoreDi } from './righe';

type Libreria = G.Libreria;

const PAROLE = ['a', 'vento', 'sera', 'riva', 'brina', 'luglio', 'sasso', 'ombra', 'nido', 'fiume', 'grano', 'neve', 'luce', 'foglia', 'eco', 'seta'];
const CARTE: Array<{ v: PaperKind; t: string }> = [
  { v: 'smooth', t: 'liscia' },
  { v: 'cold-press', t: 'grana fine (cold press)' },
  { v: 'laid', t: 'vergata' },
  { v: 'sketch', t: 'da schizzo' },
  { v: 'raw-rice', t: 'di riso grezza' },
];
const TONI: Array<{ v: PaperSheetTone; t: string }> = [
  { v: 'white', t: 'bianca' },
  { v: 'cotton', t: 'cotone' },
  { v: 'bristol', t: 'bristol' },
  { v: 'kraft', t: 'kraft' },
  { v: 'slate', t: 'lavagna' },
];

const TUTTI = [
  ...DISEGNI.map((d) => ({ id: d.id, nome: d.nome, radice: d.radice, libreria: d.libreria, gruppo: 'I disegni di Gio' })),
  ...INVENTATI.map((d) => ({ id: d.id, nome: d.nome, radice: d.radice, libreria: d.libreria, gruppo: 'Fatti con i nodi', seme: d.seme })),
];

export const monta: Monta = (radiceEl) => {
  const store = creaStore(statoIniziale('anemone'));
  let contesti: string[] = [store.get().radice];
  let scelto: string | null = null;
  let sopra: string | null = null;
  let pennaVera: PenStrategyId | null = null;
  let carta = { kind: 'cold-press' as PaperKind, tone: 'white' as PaperSheetTone };
  let copie = 1;
  let schedaAperta = false;

  const contesto = () => contesti[contesti.length - 1];

  // --- Il disegno -------------------------------------------------------------
  const foglio = creaFoglio({
    scegli: (percorso) => {
      if (percorso === null) return scegli(null);
      vaiAlPercorso(percorso, false);
    },
    entra: (percorso) => vaiAlPercorso(percorso, true),
    adottaSeme: (seme) => {
      copie = 1;
      store.set({ seme }, { storia: true });
    },
  });

  // --- La scheda intera (la stessa della pagina di prova) ----------------------
  const curva = (punti: G.PuntoForma[]): G.Punto[] => {
    if (punti.length < 2) return punti;
    const nuda: G.Linea = { tipo: 'linea', nome: 'forma', forma: { punti }, inizio: false, fine: false };
    return G.valuta({ forma: nuda }, 'forma', 'forma').tratti[0]?.punti ?? punti;
  };
  const ctxUi = { pennaMm: () => store.get().penna.widthMm, curva };
  const scheda = creaScheda(store, ctxUi);
  const chiudiScheda = h('button', { type: 'button', class: 'nodi-b nodi-scheda-chiudi', title: 'Chiudi la scheda (Esc)', 'aria-label': 'Chiudi la scheda' }, '×');
  const cassetto = h('aside', { class: 'nodi-scheda', hidden: true, 'aria-label': 'Scheda intera' }, chiudiScheda, scheda.el);
  chiudiScheda.addEventListener('click', () => {
    schedaAperta = false;
    aggiorna(store.get());
  });

  // --- I corpi dei nodi della catena -------------------------------------------
  const inSeme = h('input', { class: 'nodi-campo', type: 'text', 'aria-label': 'Seme', title: 'Stesso seme, stesso disegno' });
  inSeme.addEventListener('change', () => store.set({ seme: inSeme.value.trim() || 'a' }, { storia: true }));
  const bSeme = h('button', { type: 'button', class: 'nodi-b', title: 'Un altro seme: le regole restano, il caso cambia', 'aria-label': 'Altro seme' }, '⚄');
  bSeme.addEventListener('click', () => {
    const i = PAROLE.indexOf(store.get().seme);
    store.set({ seme: i >= 0 && i < PAROLE.length - 1 ? PAROLE[i + 1] : `${PAROLE[Math.floor(Math.random() * PAROLE.length)]}${Math.floor(Math.random() * 90 + 10)}` }, { storia: true });
  });
  const copieBox = h('span', { class: 'nodi-icone', role: 'group', 'aria-label': 'Copie affiancate' });
  const bottoniCopie = [1, 2, 3, 4].map((k) => {
    const b = h('button', { type: 'button', class: 'nodi-icona-b', title: k === 1 ? 'una copia sola' : `${k} copie affiancate, ognuna col suo seme: si vede quanto cambiano` }, k === 1 ? '▢' : `${'▢'.repeat(Math.min(k, 3))}${k > 3 ? '+' : ''}`);
    b.addEventListener('click', () => {
      copie = k;
      aggiorna(store.get());
    });
    copieBox.append(b);
    return b;
  });
  const corpoScena = h('div', { class: 'nodi-catena-corpo' },
    h('div', { class: 'nodi-riga' }, h('span', { class: 'nodi-riga-nome' }, 'seme'), h('span', { class: 'nodi-riga-val' }, inSeme, bSeme)),
    h('div', { class: 'nodi-riga' }, h('span', { class: 'nodi-riga-nome' }, 'copie'), h('span', { class: 'nodi-riga-val' }, copieBox)));

  const selPenna = h('select', { class: 'nodi-campo', 'aria-label': 'Penna' },
    h('option', { value: '' }, 'penna di prova (vettore)'),
    ...PEN_STRATEGY_ORDER.map((p) => h('option', { value: p }, PEN_PRESETS[p]?.label ?? p)));
  selPenna.addEventListener('change', () => {
    pennaVera = (selPenna.value || null) as PenStrategyId | null;
    memo = null;
    aggiorna(store.get());
  });
  const selCarta = h('select', { class: 'nodi-campo', 'aria-label': 'Carta' }, ...CARTE.map((c) => h('option', { value: c.v }, c.t)));
  selCarta.addEventListener('change', () => {
    carta = { ...carta, kind: selCarta.value as PaperKind };
    aggiorna(store.get());
  });
  const selTono = h('select', { class: 'nodi-campo', 'aria-label': 'Tono del foglio' }, ...TONI.map((c) => h('option', { value: c.v }, c.t)));
  selTono.addEventListener('change', () => {
    carta = { ...carta, tone: selTono.value as PaperSheetTone };
    aggiorna(store.get());
  });
  const corpoTratto = h('div', { class: 'nodi-catena-corpo' },
    h('div', { class: 'nodi-riga' }, h('span', { class: 'nodi-riga-nome' }, 'penna'), h('span', { class: 'nodi-riga-val' }, selPenna)),
    h('div', { class: 'nodi-riga' }, h('span', { class: 'nodi-riga-nome' }, 'carta'), h('span', { class: 'nodi-riga-val' }, selCarta)),
    h('div', { class: 'nodi-riga' }, h('span', { class: 'nodi-riga-nome' }, 'tono'), h('span', { class: 'nodi-riga-val' }, selTono)));

  const scarica = (nome: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const nomeFile = () => (nomeCosa(store.get().libreria, store.get().radice) || 'disegno').replace(/[^\w\-àèéìòù ]+/g, '').replace(/\s+/g, '-');
  const bSvg = h('button', { type: 'button', class: 'nodi-b largo', 'data-testid': 'esporta-svg', title: 'SVG vettoriale, in millimetri' }, '↓ SVG');
  bSvg.addEventListener('click', () => scarica(`${nomeFile()}.svg`, new Blob([foglio.esportaSvg()], { type: 'image/svg+xml' })));
  const bPng = h('button', { type: 'button', class: 'nodi-b largo', 'data-testid': 'esporta-png', title: 'PNG con la penna e la carta scelte, 14 px per mm' }, '↓ PNG');
  bPng.addEventListener('click', async () => {
    const b = await foglio.esportaPng();
    if (b) scarica(`${nomeFile()}.png`, b);
  });
  const bJson = h('button', { type: 'button', class: 'nodi-b largo', title: 'I dati del disegno (la libreria della grammatica)' }, '↓ dati');
  bJson.addEventListener('click', () => scarica(`${nomeFile()}.json`, new Blob([JSON.stringify({ radice: store.get().radice, libreria: store.get().libreria }, null, 2)], { type: 'application/json' })));
  const corpoUscita = h('div', { class: 'nodi-catena-corpo uscita' }, bSvg, bPng, bJson);

  // --- La mappa -----------------------------------------------------------------
  const mappa = creaMappa({
    scegli: (k) => scegli(k),
    entra: (id) => {
      contesti = [...contesti, id];
      scelto = null;
      aggiorna(store.get());
    },
    scheda: (sel) => {
      schedaAperta = true;
      store.set({ selezione: sel, copia: null });
    },
    modifica: (f, gruppo) => store.modifica(f, gruppo),
    fantasma: (lib) => {
      if (!lib) return foglio.fantasma(null);
      try {
        foglio.fantasma(G.valuta(lib, store.get().radice, { seme: store.get().seme }));
      } catch {
        foglio.fantasma(null);
      }
    },
    sopra: (k) => {
      if (sopra === k) return;
      sopra = k;
      disegnaFoglio(store.get(), valuta(store.get()));
    },
    catena: (tipo) => (tipo === 'scena' ? corpoScena : tipo === 'tratto' ? corpoTratto : corpoUscita),
    nuovaRadice: (lib, id) => {
      store.modifica(() => lib);
      store.set({ radice: id, selezione: { tipo: 'cosa', id }, copia: null });
      contesti = [id];
      scelto = null;
      aggiorna(store.get());
    },
    ctxUi,
  });

  // --- La barra in alto -----------------------------------------------------------
  const selApri = h('select', { class: 'nodi-campo apri', 'aria-label': 'Apri un disegno', 'data-testid': 'apri' });
  const gruppi = new Map<string, HTMLOptGroupElement>();
  for (const d of TUTTI) {
    if (!gruppi.has(d.gruppo)) gruppi.set(d.gruppo, h('optgroup', { label: d.gruppo }) as HTMLOptGroupElement);
    gruppi.get(d.gruppo)!.append(h('option', { value: d.id }, d.nome));
  }
  selApri.append(...gruppi.values(), h('optgroup', { label: 'Nuovo' }, h('option', { value: '__nuovo' }, '＋ un foglio nuovo')));
  selApri.addEventListener('change', () => apri(selApri.value));
  const briciole = h('nav', { class: 'nodi-briciole', 'aria-label': 'Dove sei' });
  const bAnnulla = h('button', { type: 'button', class: 'nodi-b', title: 'Annulla (Ctrl+Z)', 'aria-label': 'Annulla' }, '↶');
  const bRipeti = h('button', { type: 'button', class: 'nodi-b', title: 'Ripeti (Ctrl+Maiusc+Z)', 'aria-label': 'Ripeti' }, '↷');
  bAnnulla.addEventListener('click', () => store.annulla());
  bRipeti.addEventListener('click', () => store.ripeti());
  const chi = h('input', { type: 'checkbox', 'aria-label': 'Chi l\'ha voluto' });
  chi.addEventListener('change', () => store.set({ mostraChi: chi.checked }));
  const legenda = h('span', { class: 'nodi-legenda' }, ...COSE.map((c) => h('span', { class: `nodi-legenda-voce t-${c.id}`, title: c.frase }, iconaCosa(c.id), c.nome.replace('Gruppo di aperture', 'Aperture'))));
  const zoomMappa = h('span', { class: 'nodi-zoom' },
    bottone('−', 'Mappa più piccola', () => mappa.zoomPer(1 / 1.2)),
    bottone('⊡', 'Tutta la mappa (F)', () => mappa.tutta()),
    bottone('+', 'Mappa più grande', () => mappa.zoomPer(1.2)));
  const zoomFoglio = h('span', { class: 'nodi-zoom foglio' },
    bottone('−', 'Disegno più piccolo', () => foglio.zoomPer(1 / 1.3)),
    bottone('⊡', 'Tutto il disegno', () => foglio.zoomTutto()),
    bottone('+', 'Disegno più grande', () => foglio.zoomPer(1.3)));
  const barra = h('header', { class: 'nodi-barra' },
    selApri, briciole, h('span', { class: 'nodi-spazio' }), legenda,
    h('label', { class: 'nodi-chi-spunta', title: 'Accanto a ogni variabile: chi l\'ha voluta (Gio e in quale messaggio, le foto, o l\'agente)' }, chi, ' chi l\'ha voluto'),
    bAnnulla, bRipeti);

  const divisore = h('div', { class: 'nodi-divisore', role: 'separator', 'aria-orientation': 'vertical', title: 'Trascina: più mappa o più disegno' });
  const lato = h('div', { class: 'nodi-lato' }, foglio.el, zoomFoglio);
  const sinistra = h('div', { class: 'nodi-sinistra' }, mappa.el, zoomMappa, cassetto);
  const corpo = h('div', { class: 'nodi-corpo' }, sinistra, divisore, lato);
  const tutto = h('div', { class: 'nodi' }, barra, corpo);
  radiceEl.replaceChildren(tutto);
  let quotaDisegno = 0.385;
  const applicaQuota = () => {
    lato.style.width = `${Math.round(quotaDisegno * 100)}%`;
  };
  applicaQuota();
  divisore.addEventListener('pointerdown', (e) => {
    divisore.setPointerCapture(e.pointerId);
    const r = corpo.getBoundingClientRect();
    const muovi = (ev: PointerEvent) => {
      quotaDisegno = Math.max(0.25, Math.min(0.7, 1 - (ev.clientX - r.left) / r.width));
      applicaQuota();
    };
    const su = () => {
      divisore.removeEventListener('pointermove', muovi);
      divisore.removeEventListener('pointerup', su);
    };
    divisore.addEventListener('pointermove', muovi);
    divisore.addEventListener('pointerup', su);
  });

  function bottone(t: string, titolo: string, fai: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'nodi-b', title: titolo, 'aria-label': titolo }, t);
    b.addEventListener('click', fai);
    return b;
  }

  // --- Azioni ---------------------------------------------------------------------
  function apri(id: string): void {
    if (id === '__nuovo') {
      const lib0 = store.get().libreria;
      const linea = nomeLibero(lib0, 'Linea');
      const ogg = nomeLibero(lib0, 'Fiore nuovo');
      const lib: Libreria = {
        ...lib0,
        [linea]: { tipo: 'linea', nome: linea, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 3 } }, { tipo: 'piega', valori: { gradi: 40 } }] },
        [ogg]: { tipo: 'oggetto', nome: ogg, parti: [{ id: 'stelo', oggetto: linea, angolo: 90 }], regole: [] },
      };
      store.modifica(() => lib);
      store.set({ radice: ogg, selezione: { tipo: 'cosa', id: ogg }, copia: null, esempio: '__nuovo' });
      contesti = [ogg];
      scelto = 'p:stelo';
      aggiorna(store.get());
      return;
    }
    const d = TUTTI.find((x) => x.id === id);
    if (!d) return;
    const semeDi = (d as { seme?: string }).seme;
    const seme = semeDi ? { seme: semeDi } : {};
    store.set({ libreria: d.libreria, radice: d.radice, esempio: d.id, selezione: { tipo: 'cosa', id: d.radice }, copia: null, ...seme }, { storia: true });
    contesti = [d.radice];
    scelto = null;
    copie = 1;
    aggiorna(store.get());
  }

  function scegli(k: string | null): void {
    scelto = k;
    mappa.chiudiPopup();
    const st = store.get();
    const n = k ? mappa.rete()?.nodi.find((x) => x.key === k) : null;
    let sel: Selezione | null = null;
    const ctx = contesto();
    if (n) {
      if ((n.tipo === 'linea' || n.tipo === 'oggetto') && n.id) sel = { tipo: 'cosa', id: n.id };
      else if (n.tipo === 'gruppo' && n.id && st.libreria[n.id]?.tipo === 'linea') sel = { tipo: 'gruppo', id: n.id, etichetta: n.etichetta as string };
      else if (n.tipo === 'regola' && n.regola) sel = { tipo: 'regola', id: ctx, nome: n.regola };
      else if (n.tipo === 'uscita-oggetto') sel = { tipo: 'cosa', id: ctx };
    } else if (k?.startsWith('j:')) sel = { tipo: 'regola', id: ctx, nome: k.split(':')[1] };
    if (sel) store.set({ selezione: sel, copia: null });
    else aggiorna(st);
  }

  /** Dal disegno alla mappa: il nodo che ha fatto questo tratto (salendo o scendendo di oggetto se serve). */
  function vaiAlPercorso(percorso: string, entra: boolean): void {
    const st = store.get();
    const ris = valuta(st);
    if (entra) {
      // Gli oggetti che contengono il tratto, dal più esterno: diventano le briciole.
      const catena = ris.copie
        .filter((c) => c.tipo === 'oggetto' && (percorso === c.percorso || percorso.startsWith(`${c.percorso}/`)))
        .sort((a, b) => a.percorso.length - b.percorso.length)
        .map((c) => c.id);
      if (catena.length > 0) contesti = catena.filter((id, i) => i === 0 || id !== catena[i - 1]);
    }
    let k = nodoDelPercorso(st.libreria, ris, contesto(), percorso);
    while (!k && contesti.length > 1) {
      contesti = contesti.slice(0, -1);
      k = nodoDelPercorso(st.libreria, ris, contesto(), percorso);
    }
    scelto = k;
    aggiorna(st);
    if (k) {
      scegli(k);
      requestAnimationFrame(() => mappa.centra(k as string));
    }
    foglio.lampeggia([percorso]);
  }

  function togliScelto(): void {
    const k = scelto;
    const ctx = contesto();
    if (!k) return;
    store.modifica((lib) => {
      const def = lib[ctx];
      if (!def || def.tipo !== 'oggetto') return lib;
      if (k.startsWith('r:')) {
        const nome = k.slice(2);
        return { ...lib, [ctx]: { ...def, regole: def.regole.filter((r) => r.nome !== nome && r.dove.parte !== nome) } };
      }
      if (k.startsWith('u:')) {
        const [, nome, cosa] = k.split(':');
        const c = cosa === '∅' ? null : cosa;
        const regole = def.regole.flatMap((r) => {
          if (r.nome !== nome) return [r];
          const resto = candidati(r.cosa).filter((x) => x !== c);
          if (resto.length === 0) return [];
          const s = r.cosa as G.Scelta<string | null>;
          let cosa2: G.Scelta<string | null> = resto[0];
          if (s !== null && typeof s === 'object') {
            if ('turno' in s) cosa2 = { turno: s.turno.filter((x) => x !== c) };
            else if ('caso' in s) cosa2 = { caso: s.caso.filter(([x]) => x !== c) };
            else cosa2 = { ordine: s.ordine.filter(([, x]) => x !== c) };
          }
          return [{ ...r, cosa: cosa2 }];
        });
        return { ...lib, [ctx]: { ...def, regole } };
      }
      if (k.startsWith('p:')) {
        const pid = k.slice(2);
        if (def.parti.length <= 1) return lib;
        return { ...lib, [ctx]: { ...def, parti: def.parti.filter((p) => p.id !== pid), regole: def.regole.filter((r) => r.dove.parte !== pid) } };
      }
      return lib;
    });
    scelto = null;
  }

  // --- Dal modello allo schermo --------------------------------------------------------
  let memo: { lib: Libreria; radice: string; seme: string; penna: string | null; ris: G.Risultato } | null = null;
  function valuta(st: Stato): G.Risultato {
    if (memo && memo.lib === st.libreria && memo.radice === st.radice && memo.seme === st.seme && memo.penna === pennaVera) return memo.ris;
    let ris: G.Risultato;
    try {
      ris = G.valuta(st.libreria, st.radice, { seme: st.seme, spiega: true, penna: pennaVera ?? undefined });
    } catch (errore) {
      ris = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], valori: [], copie: [], problemi: [{ dove: st.radice, testo: `Non riesco a disegnarlo: ${(errore as Error).message}` }] };
    }
    memo = { lib: st.libreria, radice: st.radice, seme: st.seme, penna: pennaVera, ris };
    return ris;
  }
  const memoVarianti = new Map<string, { lib: Libreria; ris: G.Risultato }>();
  function varianti(st: Stato): Array<{ seme: string; ris: G.Risultato }> {
    const fuori: Array<{ seme: string; ris: G.Risultato }> = [];
    for (let k = 1; k < copie; k++) {
      const seme = `${st.seme}·${k + 1}`;
      const chiave = `${st.radice}|${seme}`;
      let m = memoVarianti.get(chiave);
      if (!m || m.lib !== st.libreria) {
        m = { lib: st.libreria, ris: G.valuta(st.libreria, st.radice, { seme, penna: pennaVera ?? undefined }) };
        memoVarianti.set(chiave, m);
      }
      fuori.push({ seme, ris: m.ris });
    }
    return fuori;
  }

  function evidenzaDi(st: Stato, ris: G.Risultato, k: string | null): Evidenza | null {
    if (!k) return null;
    const ctx = contesto();
    const padri = percorsiDi(ris, ctx);
    if (k.startsWith('j:')) {
      const [, regola, cosa] = k.split(':');
      const c = cosa === '∅' ? null : cosa;
      const percorsi = ris.giunti.filter((g) => padri.includes(g.padre) && g.regola === regola && (g.cosa || null) === c).map((g) => g.percorso);
      return { percorsi, colore: COLORI.giunto, giunti: { regola, padri, cosa: c } };
    }
    const n = mappa.rete()?.nodi.find((x) => x.key === k);
    if (!n) return null;
    const percorsi = percorsiDelNodo(st.libreria, ris, ctx, n);
    const colore = n.tipo === 'gruppo' ? COLORI.gruppo : n.tipo === 'regola' ? COLORI.regola : n.tipo === 'oggetto' || n.tipo === 'uscita-oggetto' ? COLORI.oggetto : '#f0b400';
    const ev: Evidenza = { percorsi, colore };
    if (n.tipo === 'gruppo' && n.etichetta) ev.aperture = { etichetta: n.etichetta, dentro: percorsi };
    if (n.tipo === 'regola' && n.regola) ev.giunti = { regola: n.regola, padri };
    if (n.tipo === 'scena' || n.tipo === 'tratto' || n.tipo === 'uscita' || n.tipo === 'uscita-oggetto') return null;
    return ev;
  }

  /** Le maniglie sul segno della linea scelta: lunghezza e piega, tirate col mouse. */
  function maniglieDi(st: Stato, ris: G.Risultato): Maniglia[] {
    if (!scelto) return [];
    const n = mappa.rete()?.nodi.find((x) => x.key === scelto);
    if (!n || n.tipo !== 'linea') return [];
    const ctx = contesto();
    const percorsi = percorsiDelNodo(st.libreria, ris, ctx, n);
    // La copia la cui fine sta più dentro il disegno: le maniglie non finiscono fuori dal foglio.
    const tutti = ris.tratti.flatMap((x) => x.punti);
    const cx = tutti.reduce((a, p) => a + p.x, 0) / Math.max(1, tutti.length);
    const cy = tutti.reduce((a, p) => a + p.y, 0) / Math.max(1, tutti.length);
    const candidate = ris.tratti.filter((x) => percorsi.includes(x.percorso) && x.punti.length >= 3);
    const t = candidate.sort((a, b) => {
      const fa = a.punti[a.punti.length - 1];
      const fb = b.punti[b.punti.length - 1];
      return Math.hypot(fa.x - cx, fa.y - cy) - Math.hypot(fb.x - cx, fb.y - cy);
    })[0];
    if (!t) return [];
    const righe = righeDelNodo(st.libreria, ctx, n);
    const fine = t.punti[t.punti.length - 1];
    const prima = t.punti[Math.max(0, t.punti.length - 4)];
    const dir = Math.atan2(fine.y - prima.y, fine.x - prima.x);
    let lungo = 0;
    for (let i = 1; i < t.punti.length; i++) lungo += Math.hypot(t.punti[i].x - t.punti[i - 1].x, t.punti[i].y - t.punti[i - 1].y);
    const fuori: Maniglia[] = [];
    const numero = (v: unknown): number | null => (typeof v === 'number' ? v : v && typeof v === 'object' && typeof (v as G.ValoreNum).fisso === 'number' ? ((v as G.ValoreNum).fisso as number) : null);
    const con = (v: unknown, x: number): unknown => (v && typeof v === 'object' ? { ...(v as object), fisso: x } : x);
    const fai = (indirizzo: string, nome: string, d: number, perMm: number, min: number) => {
      const r = righe.find((x) => x.indirizzo === indirizzo);
      if (!r) return;
      const v0 = valoreDi(st.libreria, r);
      const n0 = numero(v0);
      if (n0 === null) return;
      fuori.push({
        pos: fine,
        dir: d,
        nome,
        colore: COLORI.linea,
        perMm,
        leggi: () => n0,
        scrivi: (x, finito) => {
          document.body.dataset.nodiTrascina = finito ? '' : '1';
          if (finito) delete document.body.dataset.nodiTrascina;
          store.modifica((l) => scriviRiga(l, ctx, r, con(v0, Math.round(Math.max(min, x) * 100) / 100)), `maniglia|${indirizzo}`);
        },
      });
    };
    const allunga = righe.find((x) => x.indirizzo === 'passaggi/allunga/di');
    const a0 = allunga ? numero(valoreDi(st.libreria, allunga)) : null;
    if (a0 !== null && lungo > 0.5) fai('passaggi/allunga/di', 'lunghezza', dir, a0 / lungo, 0.05);
    fai('passaggi/piega/gradi', 'piega', dir + Math.PI / 2, 360 / Math.max(10, lungo * 1.5), -100000);
    return fuori;
  }

  function disegnaFoglio(st: Stato, ris: G.Risultato): void {
    foglio.aggiorna({
      ris,
      varianti: varianti(st),
      penna: st.penna,
      pennaVera,
      carta,
      evidenza: evidenzaDi(st, ris, sopra ?? scelto),
      maniglie: maniglieDi(st, ris),
    });
  }

  function aggiornaBriciole(st: Stato): void {
    const lib = st.libreria;
    const pezzi: Node[] = [];
    contesti.forEach((id, i) => {
      if (i > 0) pezzi.push(h('span', { class: 'nodi-briciola-sep' }, '›'));
      const b = h('button', { type: 'button', class: `nodi-briciola${i === contesti.length - 1 ? ' qui' : ''}`, title: i === contesti.length - 1 ? 'Sei qui' : 'Torna qui' }, iconaCosa(lib[id]?.tipo === 'linea' ? 'linea' : 'oggetto'), nomeCosa(lib, id));
      b.addEventListener('click', () => {
        contesti = contesti.slice(0, i + 1);
        scelto = null;
        aggiorna(store.get());
      });
      pezzi.push(b);
    });
    briciole.replaceChildren(...pezzi);
  }

  function aggiorna(st: Stato): void {
    // Le briciole valgono finché le cose esistono (dopo annulla, o se la radice cambia).
    if (contesti[0] !== st.radice) contesti = [st.radice];
    contesti = contesti.filter((id) => !!st.libreria[id]);
    if (contesti.length === 0) contesti = [st.radice];
    const ris = valuta(st);
    if (document.activeElement !== selApri) selApri.value = TUTTI.some((d) => d.id === st.esempio) ? st.esempio : '__nuovo';
    if (document.activeElement !== inSeme) inSeme.value = st.seme;
    bottoniCopie.forEach((b, i) => b.classList.toggle('acceso', i + 1 === copie));
    selPenna.value = pennaVera ?? '';
    selCarta.value = carta.kind;
    selTono.value = carta.tone;
    chi.checked = st.mostraChi;
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    aggiornaBriciole(st);
    mappa.aggiorna({ lib: st.libreria, contesto: contesto(), radice: contesti.length === 1, ris, seme: st.seme, scelto, mostraChi: st.mostraChi });
    if (scelto && !mappa.rete()?.nodi.some((n) => n.key === scelto) && !scelto.startsWith('j:')) scelto = null;
    disegnaFoglio(st, ris);
    cassetto.hidden = !schedaAperta;
    tutto.classList.toggle('nodi-chi-on', st.mostraChi);
    if (schedaAperta) scheda.aggiorna(st, ris);
  }

  const via = store.ascolta(aggiorna);
  aggiorna(store.get());

  const tasti = (ev: KeyboardEvent) => {
    if (!tutto.isConnected) return;
    const a = document.activeElement as HTMLElement | null;
    const scrive = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (scrive && (a as HTMLInputElement).type === 'text') return;
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
      return;
    }
    if (scrive) return;
    if (ev.key === 'Escape') {
      mappa.chiudiPopup();
      if (schedaAperta) {
        schedaAperta = false;
        aggiorna(store.get());
      } else scegli(null);
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (scelto) {
        ev.preventDefault();
        togliScelto();
      }
    } else if (ev.key === 'f' || ev.key === 'F') mappa.tutta();
  };
  window.addEventListener('keydown', tasti);

  // Per le prove automatiche (Playwright).
  (window as unknown as { __NODI__: unknown }).__NODI__ = {
    store,
    contesti: () => contesti,
    scelto: () => scelto,
    rete: () => mappa.rete(),
    valuta: () => valuta(store.get()),
    nodo: (k: string): NodoRete | undefined => mappa.rete()?.nodi.find((n) => n.key === k),
  };

  return () => {
    via();
    window.removeEventListener('keydown', tasti);
    mappa.distruggi();
    mappa.chiudiPopup();
    delete (window as unknown as { __NODI__?: unknown }).__NODI__;
  };
};
