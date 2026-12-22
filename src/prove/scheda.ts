/**
 * La scheda: tutto quello che si regola della cosa scelta, in sezioni sempre
 * nello stesso ordine, una riga per variabile. Ogni riga dice nome, valore,
 * unità, indirizzo, se è alla partenza o scritta qui, e chi l'ha voluta.
 *
 * Niente cassetti: tutte le sezioni sono aperte (INTENTO #43, #46).
 */

import { grammatica as G } from '../core';
import { bottone, h, num } from './kit';
import {
  coloreDi,
  nomeCosa,
  quanteCopie,
  scheda as leggiScheda,
  selezioneDa,
  sceltaInParole,
  spiegaCopia,
  toccate,
  valoreInParole,
  type Azione,
  type Riga,
  type Scheda,
  type Selezione,
} from './modello';
import type { Stato, Store } from './stato';
import { controllo, type Contesto, type Editor } from './valoreUi';

export interface Pannello {
  el: HTMLElement;
  aggiorna: (stato: Stato, ris: G.Risultato) => void;
}

/** Chi ha voluto una variabile: una sigla sempre, la frase intera quando Gio la chiede. */
function chiHaVoluto(riga: Riga): { sigla: string; classe: string; frase: string } | null {
  const chi = riga.chi;
  if (!chi) return null;
  const frase = G.chiInParole(chi);
  if (chi.da === 'gio') return { sigla: `Gio ${chi.messaggi.map((n) => `#${n}`).join(' ')}`, classe: 'chi-gio', frase };
  if (chi.da === 'foto') return { sigla: 'foto', classe: 'chi-foto', frase };
  return { sigla: 'agente', classe: 'chi-agente', frase };
}

function partenzaInParole(riga: Riga): string {
  const p = riga.partenza;
  const c = riga.controllo;
  if (c.t === 'scelta' || c.t === 'uno-tra') return c.opzioni.find((o) => o.v === (p ?? null))?.t ?? (p === undefined ? '' : String(p));
  if (c.t === 'piu-tra' || c.t === 'elenco' || c.t === 'testo' || c.t === 'numero') {
    if (p !== undefined) return typeof p === 'number' ? `${num(p)} ${riga.unita}`.trim() : String(p);
    return c.vuoto ?? '';
  }
  if (c.t === 'si-no') return p === true ? 'sì' : 'no';
  if (c.t === 'quali') return 'tutte';
  if (c.t === 'grafico') return 'piatto';
  if (typeof p === 'number') return `${num(p)} ${riga.unita}`.trim();
  return p === undefined ? '' : String(p);
}

/** Azione con scelta: una tendina che si richiude; senza scelta: un bottone. */
function tasto(a: Azione, esegui: (a: Azione, scelta?: string) => void): HTMLElement {
  if (!a.opzioni) return bottone(a.nome, () => esegui(a), 'piccolo', a.titolo ?? '');
  const sel = h('select', { class: 'campo-sel azione', 'aria-label': a.nome, title: a.titolo ?? '' }, h('option', { value: '' }, a.nome),
    ...a.opzioni.map((o) => h('option', { value: String(o.v) }, o.t)));
  sel.disabled = a.opzioni.length === 0;
  sel.addEventListener('change', () => {
    const v = sel.value;
    sel.value = '';
    if (v !== '') esegui(a, v);
  });
  return sel;
}

interface RigaViva {
  riga: Riga;
  editor: Editor<unknown>;
  stato: HTMLElement;
  copia: HTMLElement;
  el: HTMLElement;
}

export function creaScheda(store: Store, ctx: Contesto): Pannello {
  const el = h('section', { class: 'scheda', 'aria-label': 'Scheda della cosa scelta' });
  let chiave = '';
  let vive = new Map<string, RigaViva>();
  let testa: { frase: HTMLElement; copie: HTMLElement; sezioni: HTMLElement[] } | null = null;
  let ultimoRis: G.Risultato | null = null;

  const apri = (sel: Selezione, copia: string | null = null) => store.set({ selezione: sel, copia });
  const esegui = (a: Azione, scelta?: string) => {
    const prima = store.get();
    const fatto = a.fai(prima.libreria, scelta);
    if (fatto.lib !== prima.libreria) store.modifica(() => fatto.lib);
    if (fatto.selezione) store.set({ selezione: fatto.selezione, copia: null });
    else if (prima.selezione && !fatto.lib[prima.selezione.id]) store.set({ selezione: { tipo: 'cosa', id: prima.radice }, copia: null });
  };

  /** L'apertura toccata sul disegno, quando la scheda aperta è la regola che l'ha attaccata. */
  const aperturaToccata = (stato: Stato, ris: G.Risultato): number | undefined => {
    if (!stato.copia || stato.selezione?.tipo !== 'regola') return undefined;
    const c = spiegaCopia(stato.libreria, ris, stato.copia);
    return c?.regola && c.regola.nome === stato.selezione.nome && c.regola.oggetto === stato.selezione.id ? c.regola.apertura : undefined;
  };

  /** Il valore che una riga ha preso sulla copia toccata, e dove è scritto. */
  const sullaCopia = (stato: Stato, ris: G.Risultato, riga: Riga): G.ValoreSpiegato | undefined => {
    if (!stato.copia || !stato.selezione) return undefined;
    const come = /^regole\/[^/]+\/come\/(.+)$/.exec(riga.indirizzo);
    const indirizzo = come && stato.selezione.tipo === 'regola' ? `giunto/${come[1]}` : stato.selezione.tipo === 'regola' ? null : riga.indirizzo;
    if (indirizzo === null) return undefined;
    if (stato.selezione.tipo !== 'regola') {
      const copia = ris.copie.find((c) => c.percorso === stato.copia);
      if (copia?.id !== stato.selezione.id) return undefined;
    }
    const trovato = ris.valori.find((v) => v.percorso === stato.copia && v.indirizzo === indirizzo);
    // La riga dice "acceso", il motore dice "spento": è lo stesso valore, girato.
    return trovato && indirizzo.endsWith('/spento') && typeof trovato.valore === 'boolean' ? { ...trovato, valore: !trovato.valore } : trovato;
  };

  function costruisci(stato: Stato, s: Scheda, ris: G.Risultato): void {
    vive = new Map();
    const lib = stato.libreria;
    const sel = stato.selezione as Selezione;
    const frase = h('p', { class: 'scheda-frase' });
    const copie = h('p', { class: 'scheda-copie' });
    const figli: HTMLElement[] = [
      h('header', { class: 'scheda-testa', style: `--cosa:${coloreDi(s.cosa)}` },
        h('div', { class: 'scheda-tipo' }, s.tipo),
        h('h2', {}, s.titolo),
        frase,
        copie,
        s.azioni.length > 0 ? h('div', { class: 'scheda-azioni' }, ...s.azioni.map((a) => tasto(a, esegui))) : null),
    ];

    // La copia toccata sul disegno: di che cosa è copia, chi l'ha attaccata, e le strade per cambiarla.
    if (stato.copia) {
      const c = spiegaCopia(lib, ris, stato.copia);
      if (c) {
        const quante = ris.copie.filter((x) => x.id === c.id).length;
        const strade: HTMLElement[] = [
          bottone(`${lib[c.id]?.tipo === 'oggetto' ? 'l\'oggetto' : 'la linea'} «${nomeCosa(lib, c.id)}»: ${quante === 1 ? 'nel disegno c\'è solo questa copia' : `cambia tutte le ${quante} copie`}`, () => apri({ tipo: 'cosa', id: c.id }, stato.copia), 'strada',
            'Apre la cosa di cui questa è una copia'),
        ];
        let chi = '';
        if (c.regola) {
          const r = c.regola;
          const attaccate = ris.giunti.filter((g) => g.regola === r.nome && g.oggetto === lib[r.oggetto]?.nome).length;
          chi = `, attaccata dalla regola «${r.nome}» di «${nomeCosa(lib, r.oggetto)}» all'apertura «${r.etichetta}» numero ${r.apertura}`;
          strade.push(bottone(`la regola «${r.nome}»: cambia tutte le ${attaccate} cose che attacca, oppure solo questa`, () => apri({ tipo: 'regola', id: r.oggetto, nome: r.nome }, stato.copia), 'strada',
            'Apre la regola: lì si ritocca anche questa sola apertura'));
        }
        if (c.parte) {
          const pt = c.parte;
          chi = `: è la parte «${pt.id}» di «${nomeCosa(lib, pt.oggetto)}»`;
          strade.push(bottone(`l'oggetto «${nomeCosa(lib, pt.oggetto)}»: lì si ritocca solo questa parte`, () => apri({ tipo: 'cosa', id: pt.oggetto }, stato.copia), 'strada', 'Apre l\'oggetto che ha questa parte'));
        }
        figli.push(h('div', { class: 'copia-toccata' },
          h('p', {}, h('strong', {}, 'Hai toccato una copia'), ` di «${nomeCosa(lib, c.id)}»${chi}.`),
          h('div', { class: 'strade' }, ...strade),
          bottone('non guardare più questa copia', () => store.set({ copia: null }), 'piccolo')));
      }
    }

    const sezioni: HTMLElement[] = [];
    for (const z of s.sezioni) {
      const conta = h('span', { class: 'sezione-conta' });
      sezioni.push(conta);
      const corpo = h('div', { class: 'sezione-corpo' });
      for (const b of z.blocchi) {
        const righe = b.righe.map((r) => {
          const editor = controllo(
            r,
            (v) => store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, v), r.chiave),
            ctx,
          );
          const statoEl = h('span', { class: 'riga-stato-testo' });
          const copiaEl = h('div', { class: 'riga-copia' });
          const chi = chiHaVoluto(r);
          const elRiga = h('div', { class: `riga${r.ritocco ? ' ritocco' : ''}${r.ferma ? ' ferma' : ''}`, 'data-indirizzo': r.indirizzo },
            h('div', { class: 'riga-nome' }, h('span', {}, r.nome), chi ? h('span', { class: `chi ${chi.classe}`, title: chi.frase }, chi.sigla) : null),
            h('div', { class: 'riga-controllo' }, editor.el),
            h('div', { class: 'riga-stato' }, statoEl, h('code', { class: 'indirizzo', title: 'L\'indirizzo di questa variabile: così la chiama un ritocco' }, r.indirizzo)),
            r.nota || chi || r.ferma ? h('div', { class: 'riga-sotto' },
              r.ferma ? h('span', { class: 'ferma-motivo' }, r.ferma) : null,
              r.nota ? h('span', { class: 'nota' }, r.nota) : null,
              chi ? h('span', { class: `chi-frase ${chi.classe}` }, chi.frase) : null) : null,
            copiaEl);
          vive.set(r.chiave, { riga: r, editor, stato: statoEl, copia: copiaEl, el: elRiga });
          return elRiga;
        });
        const titolo = b.titolo
          ? b.apri
            ? bottone(b.titolo, () => apri(b.apri as Selezione), 'blocco-apri', 'Apre la sua scheda')
            : h('span', { class: 'blocco-nome' }, b.titolo)
          : null;
        if (titolo && b.cosa) titolo.setAttribute('style', `--cosa:${coloreDi(b.cosa)}`);
        corpo.append(
          h('div', { class: `blocco${b.titolo ? ' con-titolo' : ''}` },
            titolo || b.azioni.length > 0 ? h('div', { class: 'blocco-testa' }, titolo, h('span', { class: 'spazio' }), ...b.azioni.map((a) => tasto(a, esegui))) : null,
            b.frase ? h('p', { class: 'nota' }, b.frase) : null,
            ...righe),
        );
      }
      if (z.blocchi.length === 0) corpo.append(h('p', { class: 'nota vuoto' }, 'Ancora niente.'));
      figli.push(
        h('section', { class: 'sezione', style: `--cosa:${coloreDi(z.cosa)}` },
          h('div', { class: 'sezione-testa' }, h('h3', {}, z.nome), conta, h('span', { class: 'spazio' }), ...z.azioni.map((a) => tasto(a, esegui))),
          z.frase ? h('p', { class: 'nota' }, z.frase) : null,
          corpo),
      );
    }
    el.replaceChildren(...figli);
    el.scrollTop = 0;
    testa = { frase, copie, sezioni };
    void sel;
  }

  function rinfresca(stato: Stato, s: Scheda, ris: G.Risultato): void {
    const lib = stato.libreria;
    const sel = stato.selezione as Selezione;
    if (testa) {
      testa.frase.textContent = s.frase;
      const n = quanteCopie(lib, ris, sel);
      const diChe = sel.tipo === 'regola' ? 'Questa regola attacca' : sel.tipo === 'gruppo' ? '' : 'Nel disegno ce ne sono';
      testa.copie.textContent =
        sel.tipo === 'gruppo'
          ? `Cambiare questo gruppo cambia tutte le copie di «${nomeCosa(lib, sel.id)}» (${quanteCopie(lib, ris, { tipo: 'cosa', id: sel.id })} nel disegno).`
          : n === 0
            ? 'Nel disegno che stai guardando non compare.'
            : n === 1
              ? sel.tipo === 'regola' ? 'Questa regola attacca una cosa sola nel disegno.' : 'Nel disegno ce n\'è una copia sola.'
              : `${diChe} ${n} ${sel.tipo === 'regola' ? 'cose' : 'copie'}: quello che cambi qui le cambia tutte e ${n}.`;
      testa.copie.classList.toggle('avviso', n > 1 || sel.tipo === 'gruppo');
      s.sezioni.forEach((z, i) => {
        const t = toccate(lib, z);
        testa!.sezioni[i].textContent = t === 0 ? 'tutto alla partenza' : t === 1 ? '1 scritto' : `${t} scritti`;
      });
    }
    for (const z of s.sezioni) {
      for (const b of z.blocchi) {
        for (const r of b.righe) {
          const viva = vive.get(r.chiave);
          if (!viva) continue;
          viva.riga = r;
          const v = r.leggi(lib);
          viva.editor.aggiorna(v);
          viva.el.classList.toggle('scritta', v !== undefined);
          // Da dove viene il valore: scritto qui, oppure alla partenza.
          const figli: Array<Node | string> = [];
          if (r.controllo.t === 'nota') {
            // Solo una nota: niente da scrivere.
          } else if (v === undefined) {
            const p = partenzaInParole(r);
            figli.push(h('span', { class: 'stato-partenza', title: 'Nessuno l\'ha scritta: vale il valore di partenza' }, p ? `alla partenza: ${p}` : 'alla partenza'));
          } else if (r.ritocco) {
            figli.push(h('span', { class: 'stato-qui' }, 'ritoccato qui'),
              bottone('torna al valore ereditato', () => store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, undefined)), 'piccolo', 'Toglie il ritocco: torna a valere quello che c\'era sotto'));
          } else {
            figli.push(h('span', { class: 'stato-qui' }, 'scritto qui'));
            if (!r.obbligata) figli.push(bottone('torna alla partenza', () => store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, undefined)), 'piccolo', `Partenza: ${partenzaInParole(r) || 'niente'}`));
          }
          viva.stato.replaceChildren(...figli);
          // Sulla copia toccata: quanto vale lì, e dove è scritto.
          const sp = sullaCopia(stato, ris, r);
          if (sp) {
            const quanto = typeof sp.valore === 'number' ? `${num(sp.valore)} ${r.unita}`.trim() : sp.valore === true ? 'sì' : sp.valore === false ? 'no' : String(sp.valore ?? '');
            const dove = sp.da === 'partenza' ? null : selezioneDa(lib, sp.da);
            const gradino = sp.gradino ? { apertura: 'primo gradino, le aperture', regola: 'secondo gradino, la regola', copia: 'terzo gradino, questa sola apertura' }[sp.gradino] : '';
            viva.copia.replaceChildren(
              h('span', {}, 'Sulla copia toccata vale ', h('strong', {}, quanto), sp.da === 'partenza' ? ': è il valore di partenza.' : ', ereditato da '),
              dove ? bottone(sp.da, () => apri(dove, stato.copia), 'link', 'Apre il posto dove è scritto') : sp.da === 'partenza' ? '' : h('span', {}, sp.da),
              gradino ? h('span', { class: 'nota' }, ` (${gradino})`) : '',
            );
            viva.copia.hidden = false;
          } else {
            viva.copia.hidden = true;
          }
        }
      }
    }
  }

  const firma = (stato: Stato, s: Scheda, apertura: number | undefined): string =>
    JSON.stringify([
      stato.selezione,
      stato.copia,
      apertura,
      s.azioni.map((a) => [a.nome, a.opzioni?.length]),
      s.sezioni.map((z) => [
        z.nome,
        z.azioni.map((a) => [a.nome, a.opzioni?.map((o) => o.v)]),
        z.blocchi.map((b) => [b.titolo, b.frase, b.azioni.map((a) => [a.nome, a.opzioni?.length]), b.righe.map((r) => [r.chiave, r.controllo.t, r.nome, 'opzioni' in r.controllo ? r.controllo.opzioni.map((o) => o.t) : 0])]),
      ]),
    ]);

  return {
    el,
    aggiorna(stato, ris) {
      ultimoRis = ris;
      if (!stato.selezione) return;
      const apertura = aperturaToccata(stato, ris);
      const s = leggiScheda(stato.libreria, stato.selezione, apertura);
      if (!s) {
        el.replaceChildren(h('p', { class: 'nota' }, 'Questa cosa non c\'è più.'));
        chiave = '';
        return;
      }
      const f = firma(stato, s, apertura);
      if (f !== chiave) {
        chiave = f;
        costruisci(stato, s, ris);
      }
      rinfresca(stato, s, ris);
      el.classList.toggle('mostra-chi', stato.mostraChi);
      void ultimoRis;
    },
  };
}

/** Per i riassunti fuori dalla scheda. */
export { sceltaInParole, valoreInParole };
