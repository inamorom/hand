/**
 * La schedina: compare accanto alla cosa toccata sul disegno. Corta all'inizio
 * (le righe che contano di più per quel tipo di cosa), "tutto" la allarga alla
 * scheda intera di `modello.ts`, con tutte le sezioni nello stesso ordine.
 * Nessuna riga sparisce: quelle che non sono nella prima fila sono un clic più in là.
 *
 * Passando sopra una riga si accende sul disegno la parte che cambia; passando
 * sopra un'alternativa (spigolo, liscio, pari, dispari, una famiglia di curve)
 * il disegno la mostra in fantasma prima del clic.
 */

import { grammatica as G, listCurveGenerators } from '../../core';
import { bottone, h, num, s } from '../../prove/kit';
import {
  candidati,
  coloreDi,
  COSE,
  nomeCosa,
  quanteCopie,
  scheda as leggiScheda,
  selezioneDa,
  spiegaCopia,
  type Azione,
  type Cosa,
  type Riga,
  type Scheda,
  type Selezione,
} from '../../prove/modello';
import { controllo, type Editor } from '../../prove/valoreUi';
import type { App } from './app';
import { attaccaQui } from './attacca';
import { catena, guidato } from './fonti';

/** La prima fila di ogni tipo di cosa: quello che si tocca più spesso. */
const PRIMA_FILA: Record<Cosa, RegExp[]> = {
  linea: [/^oggetto\/nome$/, /^forma\/(?!punti$)/, /^passaggi\/allunga\/di$/, /^passaggi\/piega\/gradi$/, /^lungo\/width\/grafico$/],
  gruppo: [/\/etichetta$/, /\/quante$/, /\/da$/, /\/a$/, /\/direzione$/, /\/giunto\/continuita$/, /\/giunto\/stacco$/, /\/giunto\/distanza$/],
  giunto: [],
  regola: [/\/dove\/quali$/, /\/dove\/etichetta$/, /\/scelta$/, /\/come\/continuita$/, /\/come\/stacco$/, /\/come\/distanza$/, /\/come\/angolo$/, /\/volte$/],
  oggetto: [/^oggetto\/nome$/, /^oggetto\/grandezza$/, /^oggetto\/specchiato$/, /^oggetto\/seme$/],
};

export const FORME: Record<Cosa, string> = {
  linea: '<path d="M2 12 C6 2, 10 14, 14 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  gruppo: '<circle cx="4" cy="8" r="2.6" fill="currentColor"/><circle cx="12" cy="8" r="2.6" fill="currentColor"/>',
  giunto: '<path d="M8 2 L14 8 L8 14 L2 8 Z" fill="currentColor"/>',
  regola: '<path d="M2 8 H11 M8 4 L12 8 L8 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  oggetto: '<rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/>',
};

export function segnoCosa(cosa: Cosa): HTMLElement {
  const el = h('span', { class: 'foglio-segno-cosa', style: `color:${coloreDi(cosa)}` });
  el.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${FORME[cosa]}</svg>`;
  return el;
}

type Semplice = string | boolean | null;

// Miniature delle famiglie di curve (una volta sola).
let miniature: Map<string, string> | null = null;
function miniaturaDi(famiglia: string): string {
  if (!miniature) miniature = new Map();
  const gia = miniature.get(famiglia);
  if (gia !== undefined) return gia;
  let d = '';
  try {
    const forma: G.Forma = famiglia === 'punti' ? { punti: [{ x: 0, y: 0 }, { x: 4, y: 3 }, { x: 8, y: -1 }, { x: 12, y: 2 }] } : { famiglia, parametri: {} };
    const p = G.valuta({ m: { tipo: 'linea', nome: 'm', forma, inizio: false, fine: false } }, 'm', 'm').tratti[0]?.punti ?? [];
    if (p.length > 1) {
      const xs = p.map((q) => q.x);
      const ys = p.map((q) => q.y);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      const k = 40 / Math.max(1e-6, Math.max(...xs) - x0, Math.max(...ys) - y0);
      const ox = (48 - (Math.max(...xs) - x0) * k) / 2;
      const oy = (48 - (Math.max(...ys) - y0) * k) / 2;
      d = p.filter((_, i) => i % Math.max(1, Math.floor(p.length / 120)) === 0 || i === p.length - 1).map((q, i) => `${i === 0 ? 'M' : 'L'}${(ox + (q.x - x0) * k).toFixed(1)} ${(48 - oy - (q.y - y0) * k).toFixed(1)}`).join('');
    }
  } catch {
    d = '';
  }
  miniature.set(famiglia, d);
  return d;
}

/** Azione con scelta: una tendina che si richiude; senza scelta: un bottone. */
function tasto(a: Azione, esegui: (a: Azione, scelta?: string) => void): HTMLElement {
  if (!a.opzioni) return bottone(a.nome, () => esegui(a), 'foglio-btn piccolo', a.titolo ?? '');
  const sel = h('select', { class: 'campo-sel azione', 'aria-label': a.nome, title: a.titolo ?? '' }, h('option', { value: '' }, a.nome), ...a.opzioni.map((o) => h('option', { value: String(o.v) }, o.t)));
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
  editor: Editor<unknown> | null;
  el: HTMLElement;
  segno: HTMLElement;
  copia: HTMLElement;
  aggiorna?: (v: unknown) => void;
}

export interface Carta {
  el: HTMLElement;
  aggiorna(): void;
  posiziona(r: DOMRect | null, area: DOMRect, tutto?: DOMRect | null): void;
  accendi(indirizzo: string | null): void;
  /** Tutta la scheda o solo la prima fila. */
  tutto(si?: boolean): boolean;
}

export function creaCarta(app: App): Carta {
  const el = h('aside', { class: 'foglio-carta', 'aria-label': 'La cosa in mano' });
  el.hidden = true;
  let firma = '';
  let vive = new Map<string, RigaViva>();
  let estesa = false;
  let spostata: { x: number; y: number } | null = null;
  let selPrima = '';
  const ctx = { pennaMm: () => 0.5, curva: (punti: G.PuntoForma[]) => (punti.length < 2 ? punti : G.valuta({ f: { tipo: 'linea', nome: 'f', forma: { punti }, inizio: false, fine: false } }, 'f', 'f').tratti[0]?.punti ?? punti) };

  const st = () => app.store.get();
  const apri = (sel: Selezione | null, copia: string | null = st().copia) => app.store.set({ selezione: sel, copia });
  const esegui = (a: Azione, scelta?: string) => {
    const prima = st();
    const fatto = a.fai(prima.libreria, scelta);
    if (fatto.lib !== prima.libreria) app.store.modifica(() => fatto.lib);
    if (fatto.selezione) app.store.set({ selezione: fatto.selezione, copia: null });
    else if (prima.selezione && !fatto.lib[prima.selezione.id]) app.store.set({ selezione: null, copia: null });
  };
  const fantasma = (lib: G.Libreria | null) => {
    app.fantasma = lib;
    app.ridisegnaFoglio();
  };

  // --- Controlli che mostrano invece di spiegare --------------------------------------
  /** Bottoni in fila, con il fantasma passando sopra. */
  function segmenti(r: Riga, opzioni: Array<{ v: Semplice; t: string; icona?: string }>, scrivi: (v: Semplice) => void): { el: HTMLElement; aggiorna: (v: unknown) => void } {
    const box = h('div', { class: 'foglio-segmenti', role: 'radiogroup', 'aria-label': r.nome });
    const bottoni = opzioni.map((o) => {
      const b = h('button', { type: 'button', class: 'foglio-segmento', role: 'radio', title: o.t }, o.icona ? h('span', { class: 'icona' }, o.icona) : null, o.icona ? null : o.t);
      if (o.icona) b.append(h('span', { class: 'parola' }, o.t));
      b.addEventListener('mouseenter', () => fantasma(r.scrivi(st().libreria, o.v ?? undefined)));
      b.addEventListener('mouseleave', () => fantasma(null));
      b.addEventListener('click', () => {
        app.fantasma = null;
        scrivi(o.v);
      });
      box.append(b);
      return { b, v: o.v };
    });
    return {
      el: box,
      aggiorna(v) {
        const ora = (v === undefined ? r.partenza : v) as Semplice | undefined;
        for (const x of bottoni) x.b.setAttribute('aria-checked', String(x.v === (ora ?? null)));
      },
    };
  }

  /** La forma di una linea: miniature vive delle famiglie, con fantasma. */
  function famiglie(r: Riga, scrivi: (v: unknown) => void): { el: HTMLElement; aggiorna: (v: unknown) => void } {
    const griglia = h('div', { class: 'foglio-famiglie' });
    const nome = h('div', { class: 'foglio-famiglia-nome' });
    const box = h('div', {}, griglia, nome);
    let scelta = 'punti';
    const voci = [{ id: 'punti', name: 'punti messi a mano' }, ...listCurveGenerators().map((d) => ({ id: d.id, name: d.name }))];
    const bottoni = voci.map((f) => {
      const b = h('button', { type: 'button', class: 'foglio-famiglia', title: f.name, 'data-famiglia': f.id });
      b.innerHTML = `<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><path d="${miniaturaDi(f.id)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
      b.addEventListener('mouseenter', () => {
        nome.textContent = f.name;
        fantasma(r.scrivi(st().libreria, f.id));
      });
      b.addEventListener('mouseleave', () => {
        nome.textContent = voci.find((x) => x.id === scelta)?.name ?? '';
        fantasma(null);
      });
      b.addEventListener('click', () => {
        app.fantasma = null;
        scrivi(f.id);
      });
      griglia.append(b);
      return { b, id: f.id };
    });
    return {
      el: box,
      aggiorna(v) {
        const ora = (v as string | undefined) ?? 'punti';
        scelta = ora;
        nome.textContent = voci.find((x) => x.id === ora)?.name ?? ora;
        for (const x of bottoni) x.b.classList.toggle('scelta', x.id === ora);
      },
    };
  }

  /** Il controllo di una riga: quello di `valoreUi` (lo stesso ovunque), più le scorciatoie che si vedono. */
  function controlloDi(r: Riga, scrivi: (v: unknown) => void): { el: HTMLElement; editor: Editor<unknown> | null; aggiorna: (v: unknown) => void } {
    const c = r.controllo;
    if (r.indirizzo === 'forma/famiglia') {
      const f = famiglie(r, scrivi);
      return { el: f.el, editor: null, aggiorna: f.aggiorna };
    }
    if (c.t === 'quali') {
      const ed = controllo(r, scrivi, ctx);
      const QUALI: Array<{ v: Semplice; t: string; icona: string }> = [
        { v: 'tutte', t: 'tutte', icona: '●●●●' },
        { v: 'pari', t: 'pari', icona: '○●○●' },
        { v: 'dispari', t: 'dispari', icona: '●○●○' },
        { v: 'prima', t: 'la prima', icona: '●○○○' },
        { v: 'ultima', t: "l'ultima", icona: '○○○●' },
        { v: 'interne', t: 'in mezzo', icona: '○●●○' },
      ];
      const seg = segmenti(r, QUALI, (v) => scrivi(v === 'tutte' ? undefined : v));
      const altro = h('details', { class: 'foglio-altro' }, h('summary', {}, 'una ogni…, numeri'), ed.el);
      return { el: h('div', {}, seg.el, altro), editor: ed, aggiorna: (v) => { seg.aggiorna(v === undefined ? 'tutte' : typeof v === 'string' ? v : null); ed.aggiorna(v); } };
    }
    if ((c.t === 'uno-tra' || c.t === 'scelta') && c.opzioni.length <= 4 && c.opzioni.every((o) => o.t.length <= 28)) {
      const ICONE: Record<string, string> = { spigolo: '∠', liscio: '◡', 'liscio-pari-velocita': '≋', 'liscio-in-curvatura': '◎' };
      const seg = segmenti(r, c.opzioni.map((o) => ({ v: o.v, t: o.t.replace(/ \(.*\)$/, ''), icona: typeof o.v === 'string' ? ICONE[o.v] : undefined })), (v) => scrivi(v));
      if (c.t === 'scelta') {
        const ed = controllo(r, scrivi, ctx);
        const altro = h('details', { class: 'foglio-altro' }, h('summary', {}, 'a turno, a caso, per ordine'), ed.el);
        return {
          el: h('div', {}, seg.el, altro),
          editor: ed,
          aggiorna: (v) => {
            const semplice = v === undefined || v === null || typeof v !== 'object';
            seg.el.classList.toggle('guidato', !semplice);
            seg.aggiorna(semplice ? v : '__');
            if (!semplice) altro.open = true;
            ed.aggiorna(v);
          },
        };
      }
      return { el: seg.el, editor: null, aggiorna: seg.aggiorna };
    }
    const ed = controllo(r, scrivi, ctx);
    return { el: ed.el, editor: ed, aggiorna: (v) => ed.aggiorna(v) };
  }

  // --- La scheda --------------------------------------------------------------------
  /** Nella prima fila i passaggi si chiamano come le loro maniglie sul segno. */
  const NOMI_CORTI: Record<string, string> = {
    'passaggi/allunga/di': 'lunghezza ↔',
    'passaggi/piega/gradi': 'quanto gira ↻',
    'passaggi/di-lato/di': 'di lato ⇅',
  };
  function rigaEl(r: Riga, mostraChi: boolean): HTMLElement {
    const scrivi = (v: unknown) => app.store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, v), r.chiave);
    const c = controlloDi(r, scrivi);
    const segno = h('button', { type: 'button', class: 'foglio-provenienza' });
    segno.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (!r.obbligata) app.store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, undefined));
    });
    segno.addEventListener('click', () => {
      if (!r.obbligata && (vive.get(r.chiave)?.riga ?? r).leggi(st().libreria) !== undefined) app.store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, undefined));
    });
    const copia = h('div', { class: 'foglio-sulla-copia' });
    copia.hidden = true;
    const chi = r.chi && mostraChi ? h('span', { class: `foglio-chi chi-${r.chi.da}`, title: G.chiInParole(r.chi) }, r.chi.da === 'gio' ? `Gio ${r.chi.messaggi.map((n) => `#${n}`).join(' ')}` : r.chi.da === 'foto' ? 'foto' : 'agente') : null;
    const largo = ['grafico', 'punti', 'valore'].includes(r.controllo.t) || r.indirizzo === 'forma/famiglia' || r.controllo.t === 'quali';
    const riga = h('div', { class: `foglio-riga${largo ? ' larga' : ''}${r.ferma ? ' ferma' : ''}`, 'data-indirizzo': r.indirizzo },
      h('div', { class: 'foglio-riga-nome' }, segno, h('span', { title: r.nota ?? '' }, (!estesa && NOMI_CORTI[r.indirizzo]) || r.nome), chi, mostraChi ? h('code', {}, r.indirizzo) : null),
      h('div', { class: 'foglio-riga-controllo' }, c.el),
      r.ferma ? h('div', { class: 'foglio-ferma' }, r.ferma) : null,
      copia);
    riga.addEventListener('mouseenter', () => {
      app.luce = r.indirizzo.replace(/^regole\/[^/]+\//, '').replace(/^come\//, 'giunto/');
      if (r.indirizzo.includes('/come/')) app.luce = `giunto/${r.indirizzo.split('/come/')[1]}`;
      app.ridisegnaFoglio();
    });
    riga.addEventListener('mouseleave', () => {
      app.luce = null;
      app.ridisegnaFoglio();
    });
    vive.set(r.chiave, { riga: r, editor: c.editor, el: riga, segno, copia, aggiorna: c.aggiorna });
    return riga;
  }

  function costruisci(sc: Scheda): void {
    vive = new Map();
    const stato = st();
    const lib = stato.libreria;
    const sel = stato.selezione as Selezione;
    const ris = app.ris();
    const mostraChi = stato.mostraChi;

    // Testa: che cosa è, il nome, la catena delle cose che la contengono.
    const testa = h('header', { class: 'foglio-carta-testa', style: `--cosa:${coloreDi(sc.cosa)}` });
    const presa = h('div', { class: 'foglio-carta-presa', title: 'Trascina per spostare la schedina' }, segnoCosa(sc.cosa), h('span', { class: 'foglio-carta-tipo' }, sc.tipo));
    const chiudi = bottone('×', () => app.store.set({ selezione: null, copia: null }), 'foglio-btn tondo', 'Chiudi (Esc)');
    const tutto = bottone(estesa ? 'meno' : 'tutto', () => {
      estesa = !estesa;
      firma = '';
      aggiorna();
    }, 'foglio-btn piccolo', estesa ? 'Solo la prima fila' : 'Tutte le righe di questa cosa, nelle sezioni di sempre');
    tutto.setAttribute('data-azione', 'tutto');
    testa.append(h('div', { class: 'foglio-carta-riga1' }, presa, h('span', { class: 'spazio' }), tutto, chiudi), h('h2', {}, sc.titolo));
    if (stato.copia) {
      const anelli = catena(ris, stato.copia);
      const briciole = h('nav', { class: 'foglio-briciole', 'aria-label': 'Dentro che cosa sta' });
      anelli.forEach((c, i) => {
        const g = ris.giunti.find((x) => x.percorso === c.percorso);
        if (g) {
          const ogg = Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === g.oggetto);
          if (ogg) {
            const b = h('button', { type: 'button', class: 'foglio-briciola regola', title: `La regola «${g.regola}» che l'ha attaccato (apertura ${g.etichetta} n. ${g.apertura})` }, segnoCosa('regola'), g.regola);
            b.addEventListener('click', () => apri({ tipo: 'regola', id: ogg, nome: g.regola }, c.percorso));
            briciole.append(b);
          }
        }
        const tipo: Cosa = lib[c.id]?.tipo === 'oggetto' ? 'oggetto' : 'linea';
        const ora = i === anelli.length - 1 && sel.tipo === 'cosa' && sel.id === c.id;
        const b = h('button', { type: 'button', class: `foglio-briciola${ora ? ' ora' : ''}` }, segnoCosa(tipo), nomeCosa(lib, c.id));
        b.addEventListener('click', () => apri({ tipo: 'cosa', id: c.id }, c.percorso));
        briciole.append(b);
        if (i < anelli.length - 1) briciole.append(h('span', { class: 'foglio-sep' }, '›'));
      });
      testa.append(briciole);
    } else if (sel.tipo === 'regola' || sel.tipo === 'gruppo') {
      // Senza una copia toccata: almeno la cosa che la contiene, per andarci (e darle un nome).
      const briciole = h('nav', { class: 'foglio-briciole', 'aria-label': 'Dentro che cosa sta' });
      const tipo: Cosa = lib[sel.id]?.tipo === 'oggetto' ? 'oggetto' : 'linea';
      const b = h('button', { type: 'button', class: 'foglio-briciola' }, segnoCosa(tipo), nomeCosa(lib, sel.id));
      b.addEventListener('click', () => apri({ tipo: 'cosa', id: sel.id }, null));
      briciole.append(b, h('span', { class: 'foglio-sep' }, '›'), h('span', { class: `foglio-briciola ora${sel.tipo === 'regola' ? ' regola' : ''}` }, segnoCosa(sel.tipo === 'regola' ? 'regola' : 'gruppo'), sel.tipo === 'regola' ? sel.nome : `aperture «${sel.etichetta}»`));
      testa.append(briciole);
    }
    const quante = h('p', { class: 'foglio-quante' });
    testa.append(quante);
    const corpo = h('div', { class: 'foglio-carta-corpo' });

    const prima = PRIMA_FILA[sc.cosa];
    const tutteRighe = sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe));
    if (!estesa) {
      const scelte = tutteRighe.filter((r) => prima.some((re) => re.test(r.indirizzo)));
      for (const r of scelte) corpo.append(rigaEl(r, mostraChi));
      // L'oggetto: le sue parti e le sue regole come gettoni che si aprono.
      if (sc.cosa === 'oggetto') {
        const gettoni = sc.sezioni.filter((z) => z.nome === 'Parti' || z.nome === 'Regole').flatMap((z) => z.blocchi.filter((b) => b.apri));
        if (gettoni.length > 0) {
          corpo.append(h('div', { class: 'foglio-gettoni' }, ...gettoni.map((b) => {
            const g = h('button', { type: 'button', class: 'foglio-gettone', title: b.frase ?? '' }, segnoCosa(b.cosa ?? 'oggetto'), (b.titolo ?? '').replace(/^regola /, '').replace(/^parte /, ''));
            g.addEventListener('click', () => apri(b.apri as Selezione, null));
            return g;
          })));
        }
      }
      // Attaccare qualcosa qui: dall'apertura toccata.
      const copiaGruppo = sel.tipo === 'gruppo' ? (stato.copia ?? ris.aperture.find((a) => a.etichetta === sel.etichetta && a.tratto?.linea === lib[sel.id]?.nome)?.tratto?.percorso ?? null) : null;
      if (sc.cosa === 'gruppo' && copiaGruppo && sel.tipo === 'gruppo') {
        const percorso = copiaGruppo;
        const et = sel.etichetta;
        const opz = [{ v: '__nuova__', t: 'una linea nuova' }, ...Object.keys(lib).filter((k) => !(lib[k].tipo === 'linea' && (lib[k] as G.Linea).penna?.penna === 'nessuna')).map((k) => ({ v: k, t: nomeCosa(lib, k) }))];
        const a: Azione = {
          nome: '+ attacca qui…',
          titolo: 'Una regola nuova: a queste aperture attacca una cosa',
          opzioni: opz,
          fai: (l, cosa) => {
            const f = cosa ? attaccaQui(l, app.ris(), st().radice, percorso, et, cosa) : null;
            if (!f) return { lib: l };
            if (f.radice !== st().radice) app.store.set({ radice: f.radice });
            return { lib: f.lib, selezione: f.selezione };
          },
        };
        const sceglitore = tasto(a, esegui);
        sceglitore.classList.add('foglio-attacca');
        corpo.append(h('div', { class: 'foglio-attacca-riga' }, segnoCosa('regola'), sceglitore));
      }
      // Una linea: aggiungere un gruppo di aperture lungo la linea si fa anche da qui.
      if (sc.cosa === 'linea') {
        const tutteAzioni = [...sc.azioni, ...sc.sezioni.flatMap((z) => [...z.azioni, ...z.blocchi.flatMap((b) => b.azioni)])];
        const gruppo = tutteAzioni.find((a) => a.nome === '+ gruppo di aperture');
        if (gruppo) {
          const b = tasto(gruppo, esegui);
          b.setAttribute('data-azione', 'gruppo-aperture');
          corpo.append(h('div', { class: 'foglio-attacca-riga' }, segnoCosa('gruppo'), b));
        }
      }
      const resto = tutteRighe.length - scelte.length;
      if (resto > 0) {
        const altro = bottone(`altre ${resto} righe`, () => {
          estesa = true;
          firma = '';
          aggiorna();
        }, 'foglio-btn link', 'Le altre righe di questa cosa');
        corpo.append(altro);
      }
    } else {
      for (const z of sc.sezioni) {
        const sez = h('section', { class: 'foglio-sezione', style: `--cosa:${coloreDi(z.cosa)}` },
          h('div', { class: 'foglio-sezione-testa' }, segnoCosa(z.cosa), h('h3', {}, z.nome), h('span', { class: 'spazio' }), ...z.azioni.map((a) => tasto(a, esegui))));
        for (const b of z.blocchi) {
          const tit = b.titolo ? (b.apri ? bottone(b.titolo, () => apri(b.apri as Selezione, null), 'foglio-btn blocco', 'Apre la sua schedina') : h('span', { class: 'foglio-blocco-nome' }, b.titolo)) : null;
          sez.append(h('div', { class: 'foglio-blocco' },
            tit || b.azioni.length > 0 ? h('div', { class: 'foglio-blocco-testa' }, tit, h('span', { class: 'spazio' }), ...b.azioni.map((a) => tasto(a, esegui))) : null,
            ...b.righe.map((r) => rigaEl(r, mostraChi))));
        }
        corpo.append(sez);
      }
      if (sc.azioni.length > 0) corpo.append(h('div', { class: 'foglio-carta-azioni' }, ...sc.azioni.map((a) => tasto(a, esegui))));
    }
    el.replaceChildren(testa, corpo);
    (el as HTMLElement & { _quante?: HTMLElement })._quante = quante;

    // Trascinare la schedina dalla sua testa.
    presa.addEventListener('pointerdown', (ev) => {
      const r = el.getBoundingClientRect();
      const dx = ev.clientX - r.left;
      const dy = ev.clientY - r.top;
      presa.setPointerCapture(ev.pointerId);
      const muovi = (e: PointerEvent) => {
        const p = el.offsetParent?.getBoundingClientRect();
        spostata = { x: e.clientX - dx - (p?.left ?? 0), y: e.clientY - dy - (p?.top ?? 0) };
        el.style.left = `${spostata.x}px`;
        el.style.top = `${spostata.y}px`;
      };
      const su = () => {
        presa.removeEventListener('pointermove', muovi);
        presa.removeEventListener('pointerup', su);
      };
      presa.addEventListener('pointermove', muovi);
      presa.addEventListener('pointerup', su);
    });
  }

  function rinfresca(_sc: Scheda): void {
    const stato = st();
    const lib = stato.libreria;
    const sel = stato.selezione as Selezione;
    const ris = app.ris();
    const quante = (el as HTMLElement & { _quante?: HTMLElement })._quante;
    if (quante) {
      const n = sel.tipo === 'gruppo' ? quanteCopie(lib, ris, { tipo: 'cosa', id: sel.id }) : quanteCopie(lib, ris, sel);
      quante.textContent = n <= 1 ? '' : sel.tipo === 'regola' ? `cambia tutte le ${n} cose che attacca` : `cambia tutte le ${n} copie`;
    }
    const copiaCosa = stato.copia ? ris.copie.find((c) => c.percorso === stato.copia) : undefined;
    for (const viva of vive.values()) {
      const r = viva.riga;
      const v = r.leggi(lib);
      viva.aggiorna?.(v);
      const g = guidato(v);
      const stato4 = r.controllo.t === 'nota' ? '' : g ? 'guidato' : r.ritocco ? 'ritocco' : v === undefined ? 'partenza' : 'qui';
      viva.segno.className = `foglio-provenienza ${stato4}`;
      viva.segno.textContent = { partenza: '○', qui: '●', ritocco: '◐', guidato: '≈', '': '' }[stato4] ?? '';
      viva.segno.title =
        stato4 === 'partenza' ? 'Alla partenza: valore scelto dall\'agente, nessuno l\'ha scritto'
          : stato4 === 'qui' ? 'Scritto qui. Clic o tasto destro: torna alla partenza'
            : stato4 === 'ritocco' ? 'Ritocco: vale solo per questo uso. Clic: torna al valore ereditato'
              : `Guidato (${g === 'caso' ? '± a caso' : g === 'turno' ? 'a turno' : g === 'ordine' ? 'per ordine' : 'a passi'}): cambia da una copia all'altra`;
      viva.el.classList.toggle('scritta', v !== undefined);
      // Sulla copia toccata il valore può venire da un ritocco più in alto: si dice, con il posto.
      viva.copia.hidden = true;
      if (!stato.copia) continue;
      let indirizzo: string | null = r.indirizzo;
      if (sel.tipo === 'regola') {
        const m = /^regole\/[^/]+\/come\/(.+)$/.exec(r.indirizzo);
        indirizzo = m ? `giunto/${m[1]}` : null;
      } else if (copiaCosa?.id !== sel.id) indirizzo = null;
      if (!indirizzo) continue;
      const sp = ris.valori.find((x) => x.percorso === stato.copia && x.indirizzo === indirizzo);
      if (!sp || sp.da === 'partenza') continue;
      const proprio = sel.tipo !== 'regola' && /^(Linea|Oggetto) «[^»]+»$/.test(sp.da) && sp.da.endsWith(`«${lib[sel.id]?.nome}»`);
      const dellaRegola = sel.tipo === 'regola' && sp.da === `Oggetto «${lib[sel.id]?.nome}», regola «${sel.nome}»`;
      if (proprio || dellaRegola) continue;
      const quanto = typeof sp.valore === 'number' ? `${num(sp.valore)} ${r.unita}`.trim() : sp.valore === true ? 'sì' : sp.valore === false ? 'no' : String(sp.valore ?? '');
      const dove = selezioneDa(lib, sp.da);
      const testo = sp.da.replace(/^Oggetto /, '').replace(/^Linea /, '').replace(/ → .*$/, '');
      viva.copia.replaceChildren(
        h('span', {}, '↳ qui vale ', h('strong', {}, quanto), ', scritto in '),
        dove ? bottone(testo, () => apri(dove), 'foglio-btn link', 'Apre il posto dove è scritto: le maniglie scrivono lì') : h('span', {}, testo),
      );
      viva.copia.hidden = false;
    }
  }

  function aggiorna(): void {
    const stato = st();
    if (!stato.selezione) {
      el.hidden = true;
      firma = '';
      return;
    }
    const ris = app.ris();
    const ap = stato.copia && stato.selezione.tipo === 'regola' ? spiegaCopia(stato.libreria, ris, stato.copia)?.regola?.apertura : undefined;
    const sc = leggiScheda(stato.libreria, stato.selezione, ap);
    if (!sc) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const chiaveSel = JSON.stringify([stato.selezione, stato.copia]);
    if (chiaveSel !== selPrima) {
      selPrima = chiaveSel;
      spostata = null;
    }
    const f = JSON.stringify([
      chiaveSel, estesa, stato.mostraChi, sc.titolo,
      sc.sezioni.map((z) => [z.nome, z.azioni.map((a) => [a.nome, a.opzioni?.length]), z.blocchi.map((b) => [b.titolo, b.azioni.length, b.righe.map((r) => [r.chiave, r.controllo.t, 'opzioni' in r.controllo ? r.controllo.opzioni.length : 0, r.ferma ?? ''])])]),
      stato.selezione.tipo === 'gruppo' ? Object.keys(stato.libreria).length : 0,
    ]);
    if (f !== firma) {
      firma = f;
      costruisci(sc);
    }
    rinfresca(sc);
  }

  return {
    el,
    aggiorna,
    tutto(si) {
      if (si !== undefined && si !== estesa) {
        estesa = si;
        firma = '';
        aggiorna();
      }
      return estesa;
    },
    accendi(indirizzo) {
      for (const v of vive.values()) {
        const ind = v.riga.indirizzo;
        const giusta = indirizzo !== null && (ind === indirizzo || ind.endsWith(`/${indirizzo}`) || (indirizzo.startsWith('giunto/') && ind.endsWith(`/come/${indirizzo.slice(7)}`)) || (indirizzo.startsWith('aperture/') && ind === indirizzo));
        v.el.classList.toggle('accesa', giusta);
        if (giusta) v.el.scrollIntoView({ block: 'nearest' });
      }
    },
    posiziona(r, area, disegno) {
      if (el.hidden) return;
      const w = el.offsetWidth || 340;
      const hh = el.offsetHeight || 300;
      if (spostata) {
        el.style.left = `${spostata.x}px`;
        el.style.top = `${spostata.y}px`;
        return;
      }
      let x: number;
      let y: number;
      if (!r) {
        x = area.width - w - 24;
        y = 70;
      } else {
        // Prima scelta: subito a destra di tutto il disegno, all'altezza della cosa (non copre niente).
        const fuori = disegno ? disegno.right - area.left + 32 : Infinity;
        const destra = r.right - area.left + 28;
        const sinistra = r.left - area.left - w - 28;
        x = fuori + w < area.width - 12 ? Math.max(fuori, destra) : destra + w < area.width - 16 ? destra : sinistra > 60 ? sinistra : area.width - w - 16;
        if (x + w > area.width - 12) x = area.width - w - 12;
        y = r.top - area.top;
      }
      y = Math.max(64, Math.min(area.height - hh - 72, y));
      x = Math.max(64, Math.min(area.width - w - 12, x));
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    },
  };
}

export { COSE, candidati, s };
