/**
 * La mappa a nodi: il centro della versione. Ogni nodo è una delle cinque
 * cose (sempre lo stesso colore e la stessa forma) e mostra la miniatura viva
 * di quello che fa; i fili sono i collegamenti, e sul filo che va da una
 * regola a ciò che attacca c'è il giunto, col suo segno (spigolo, liscio,
 * liscio in curvatura, stacco) e il segno della scelta (fisso, a turno, a caso).
 *
 * Un nodo scelto si apre sul posto con i suoi valori principali; la scheda
 * intera è a un clic. Da una porta si trascina un filo: nel vuoto apre il
 * menu di ciò che si può attaccare, su un nodo attacca quella cosa, sul nodo
 * stesso lo attacca a se stesso (1:1).
 */

import { grammatica as G } from '../../core';
import { h, num, s } from '../../prove/kit';
import { candidati, nomeCosa, nomeLibero, nuovaLinea, selezioneDa, valoreInParole, type Riga, type Selezione } from '../../prove/modello';
import { controllo, type Contesto as ContestoUi, type Editor } from '../../prove/valoreUi';
import { disegnoDi, miniaturaCopia, miniaturaCosa, miniaturaDentro, miniaturaGruppoQui, strisciaSpessore } from './miniature';
import { costruisciRete, firmaRete, percorsiDelNodo, percorsiDi, type FiloRete, type NodoRete, type Rete } from './rete';
import { guidaDi, righeDelNodo, scriviQui, scriviRiga, valoreDi, type RigaNodo } from './righe';

type Libreria = G.Libreria;

export const COLORI = {
  linea: '#111214',
  gruppo: '#0e8f83',
  giunto: '#d6336c',
  regola: '#e8590c',
  oggetto: '#3b5bdb',
  catena: '#5b616b',
} as const;

export interface VistaMappa {
  lib: Libreria;
  contesto: string;
  radice: boolean;
  /** Il disegno intero (dalla radice), con `spiega`. */
  ris: G.Risultato;
  seme: string;
  scelto: string | null;
  mostraChi: boolean;
}

export interface AzioniMappa {
  scegli: (key: string | null) => void;
  entra: (id: string) => void;
  scheda: (sel: Selezione) => void;
  modifica: (f: (lib: Libreria) => Libreria, gruppo?: string) => void;
  /** Un'anteprima: la libreria come sarebbe (null = togli). */
  fantasma: (lib: Libreria | null) => void;
  /** Accende sul disegno le copie di un nodo mentre il mouse ci passa sopra. */
  sopra: (key: string | null) => void;
  /** Il corpo dei nodi Scena, Tratto, Uscita (li costruisce chi ha il loro stato). */
  catena: (tipo: 'scena' | 'tratto' | 'uscita') => HTMLElement;
  /** Un oggetto nuovo diventa la radice e ci si entra. */
  nuovaRadice: (lib: Libreria, id: string) => void;
  ctxUi: ContestoUi;
}

interface NodoVivo {
  n: NodoRete;
  el: HTMLElement;
  nome: HTMLElement;
  sotto: HTMLElement;
  mini: HTMLElement;
  valori: HTMLElement;
  porte: Map<string, HTMLElement>;
  righe: Map<string, RigaViva>;
  firmaRighe: string;
  chiaveMini: string;
  x: number;
  y: number;
}

interface RigaViva {
  el: HTMLElement;
  aggiorna: (r: RigaNodo, lib: Libreria) => void;
}

const LARGHEZZA: Record<string, number> = { linea: 178, oggetto: 178, gruppo: 158, regola: 178, niente: 112, 'uscita-oggetto': 178, scena: 196, tratto: 196, uscita: 196 };
/** Un nodo scelto si allarga per i suoi valori. */
const IN_PIU = 84;
const GAP_X = 56;

/** I nomi corti delle variabili in prima fila (la scheda intera usa i suoi). */
const NOMI_CORTI: Array<[RegExp, string]> = [
  [/^forma\/famiglia$/, 'forma'],
  [/^passaggi\/allunga\/di$/, 'lunghezza'],
  [/^passaggi\/piega\/gradi$/, 'piega'],
  [/^lungo\/width\/scala$/, 'spessore'],
  [/^penna\/tremolio$/, 'tremolio'],
  [/\/quante$/, 'quante'],
  [/\/direzione$/, 'direzione'],
  [/^aperture\/[^/]+\/da$/, 'da'],
  [/^aperture\/[^/]+\/a$/, 'a'],
  [/\/dove\/quali$/, 'quali'],
  [/\/scelta$/, 'che cosa'],
  [/\/volte$/, 'volte'],
  [/^oggetto\/grandezza$/, 'grandezza'],
  [/^oggetto\/specchiato$/, 'specchiato'],
];
const nomeCorto = (indirizzo: string, nome: string): string => NOMI_CORTI.find(([r]) => r.test(indirizzo))?.[1] ?? nome;
const GAP_Y = 22;

const NOME_TIPO: Record<string, string> = {
  linea: 'linea',
  oggetto: 'oggetto',
  gruppo: 'gruppo di aperture',
  regola: 'regola',
  niente: 'niente',
  'uscita-oggetto': 'oggetto',
  scena: 'scena',
  tratto: 'penna e carta',
  uscita: 'uscita',
};

/** L'icona di ognuna delle cinque cose (e della catena): sempre la stessa forma. */
export function iconaCosa(tipo: string): SVGSVGElement {
  const svg = s('svg', { width: 18, height: 18, viewBox: '0 0 18 18', class: 'nodi-icona', 'aria-hidden': 'true' });
  const p = (d: string, a: Record<string, string | number> = {}) => svg.append(s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...a }));
  if (tipo === 'linea') p('M2 13C5 3 9 15 16 5');
  else if (tipo === 'gruppo') {
    p('M2 12C6 8 12 8 16 12', { stroke: '#9aa1ad', 'stroke-width': 1.2 });
    for (const [x, y] of [[4, 10.4], [9, 9], [14, 10.4]]) svg.append(s('circle', { cx: x, cy: y, r: 2.2, fill: 'currentColor' }));
  } else if (tipo === 'regola') {
    p('M2 9H7M7 9L12 4M7 9L12 14M7 9H12');
    for (const [x, y] of [[14, 4], [14, 9], [14, 14]]) svg.append(s('circle', { cx: x, cy: y, r: 1.6, fill: 'currentColor' }));
  } else if (tipo === 'giunto') p('M9 2L16 9L9 16L2 9Z');
  else if (tipo === 'oggetto' || tipo === 'uscita-oggetto') {
    p('M9 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0');
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      p(`M${9 + Math.cos(a) * 4} ${9 + Math.sin(a) * 4}L${9 + Math.cos(a) * 7.5} ${9 + Math.sin(a) * 7.5}`, { 'stroke-width': 1.4 });
    }
  } else if (tipo === 'scena') {
    p('M2 4H16V14H2Z', { 'stroke-width': 1.4 });
    p('M5 11C6 7 8 7 9 9C10 11 12 11 13 7', { 'stroke-width': 1.4 });
  } else if (tipo === 'tratto') {
    p('M4 14L12 6L14 8L6 16H4Z', { 'stroke-width': 1.4 });
    p('M12 6L14 4L16 6L14 8', { 'stroke-width': 1.4 });
  } else if (tipo === 'uscita') {
    p('M9 2V11M5 7L9 11L13 7M3 14H15', { 'stroke-width': 1.6 });
  } else if (tipo === 'niente') {
    p('M9 9m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M4 14L14 4', { 'stroke-width': 1.4 });
  }
  return svg;
}

/** Il segno della continuità del giunto, disegnato: si legge senza parole. */
export function segnoContinuita(c: string, stacco: boolean): SVGSVGElement {
  const svg = s('svg', { width: 20, height: 20, viewBox: '0 0 20 20', class: 'nodi-segno-cont', 'aria-hidden': 'true' });
  const d =
    c === 'spigolo' ? 'M3 15L10 5L17 15'
      : c === 'liscio-in-curvatura' ? 'M2 14C6 2 14 18 18 6'
        : 'M3 15C5 4 15 4 17 15';
  svg.append(s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-dasharray': stacco ? '3 3' : undefined }));
  if (c === 'liscio-pari-velocita') svg.append(s('circle', { cx: 10, cy: 7, r: 2, fill: 'currentColor' }));
  if (c === 'spigolo') svg.append(s('circle', { cx: 10, cy: 5, r: 1.8, fill: 'currentColor' }));
  return svg;
}

const SEGNO_GUIDA: Record<string, string> = { caso: '⚄', turno: '↻', ordine: '↗', passi: '⋰' };
const PAROLA_GUIDA: Record<string, string> = { caso: 'più o meno a caso', turno: 'a turno', ordine: 'per ordine, dalla prima copia all\'ultima', passi: 'a passi' };

export function creaMappa(az: AzioniMappa): {
  el: HTMLElement;
  aggiorna: (v: VistaMappa) => void;
  centra: (key: string) => void;
  tutta: () => void;
  zoomPer: (k: number) => void;
  chiudiPopup: () => void;
  rete: () => Rete | null;
  distruggi: () => void;
} {
  const fili = s('svg', { class: 'nodi-fili', width: 10, height: 10 });
  const strato = h('div', { class: 'nodi-strato' });
  const mondo = h('div', { class: 'nodi-mondo' }, fili, strato);
  const popup = h('div', { class: 'nodi-popup', hidden: true, role: 'dialog' });
  const filoVivo = s('path', { class: 'nodi-filo-vivo' });
  const sopraFili = s('svg', { class: 'nodi-sopra' }, filoVivo);
  const el = h('section', { class: 'nodi-mappa', 'aria-label': 'Mappa a nodi', 'data-testid': 'mappa' }, mondo, sopraFili, popup);

  let vista: VistaMappa | null = null;
  let rete: Rete | null = null;
  let firma = '';
  const vivi = new Map<string, NodoVivo>();
  const spostati = new Map<string, Map<string, { x: number; y: number }>>();
  let zoom = 1;
  let pan = { x: 30, y: 30 };
  let ancora: { key: string; sx: number; sy: number } | null = null;
  let adattata = '';
  let rafMini = 0;

  const applica = () => {
    mondo.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
    el.style.setProperty('--zoom', String(zoom));
  };
  applica();

  // ---------------------------------------------------------------------------
  // Popup: un piccolo riquadro vicino a quello che si è toccato
  // ---------------------------------------------------------------------------

  let popupChiudi: (() => void) | null = null;
  function apriPopup(vicino: Element | { x: number; y: number }, contenuto: HTMLElement, alChiudere?: () => void): void {
    chiudiPopup();
    popup.replaceChildren(contenuto);
    popup.hidden = false;
    const r = el.getBoundingClientRect();
    const p = vicino instanceof Element ? vicino.getBoundingClientRect() : { left: vicino.x, bottom: vicino.y, top: vicino.y, right: vicino.x };
    let x = p.left - r.left;
    let y = p.bottom - r.top + 6;
    popup.style.left = '0px';
    popup.style.top = '0px';
    const w = popup.offsetWidth;
    const hh = popup.offsetHeight;
    if (x + w > r.width - 8) x = Math.max(8, r.width - w - 8);
    if (y + hh > r.height - 8) y = Math.max(8, p.top - r.top - hh - 6);
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
    popupChiudi = alChiudere ?? null;
  }
  function chiudiPopup(): void {
    if (popup.hidden) return;
    popup.hidden = true;
    popup.replaceChildren();
    const f = popupChiudi;
    popupChiudi = null;
    az.fantasma(null);
    f?.();
  }
  const fuoriPopup = (e: Event) => {
    if (!popup.hidden && !popup.contains(e.target as Node) && !(e.target as Element).closest?.('[data-apre-popup]')) chiudiPopup();
  };
  document.addEventListener('pointerdown', fuoriPopup, true);
  // Esc dentro il riquadro (anche con il cursore in un campo) lo chiude.
  popup.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    chiudiPopup();
  });

  /** Un menu: voci con icona, anteprima al passaggio, azione al clic. */
  function menu(titolo: string, voci: Array<{ testo: string; icona?: Node; fai: () => void; anteprima?: () => Libreria | null; titolo?: string; classe?: string }>): HTMLElement {
    const box = h('div', { class: 'nodi-menu' }, h('div', { class: 'nodi-menu-titolo' }, titolo));
    for (const v of voci) {
      const b = h('button', { type: 'button', class: `nodi-menu-voce ${v.classe ?? ''}`, title: v.titolo });
      if (v.icona) b.append(v.icona);
      b.append(h('span', {}, v.testo));
      b.addEventListener('click', () => {
        chiudiPopup();
        v.fai();
      });
      if (v.anteprima) {
        b.addEventListener('pointerenter', () => az.fantasma(v.anteprima!()));
        b.addEventListener('pointerleave', () => az.fantasma(null));
      }
      box.append(b);
    }
    return box;
  }

  // ---------------------------------------------------------------------------
  // Le righe dei valori dentro i nodi
  // ---------------------------------------------------------------------------

  const unita = (r: Riga) => (r.unita && r.unita.length <= 3 ? r.unita : '');

  /** Il segno con quattro stati accanto al valore: partenza, scritto, ritoccato qui, guidato. */
  function segnoStato(rn: RigaNodo): { el: HTMLElement; aggiorna: (r: RigaNodo) => void } {
    const b = h('button', { type: 'button', class: 'nodi-stato', 'data-apre-popup': '1' });
    let r = rn;
    const aggiorna = (x: RigaNodo) => {
      r = x;
      b.dataset.stato = x.stato;
      b.textContent = x.guida ? SEGNO_GUIDA[x.guida] : x.stato === 'ritocco' ? '▍' : x.stato === 'scritto' ? '●' : '○';
      const dove = x.stato === 'ritocco' ? `ritoccato solo qui, in ${x.qui?.doveSta}` : x.stato === 'scritto' ? `scritto nella cosa: vale per tutte le sue copie` : 'valore di partenza: nessuno l\'ha scritto';
      b.title = `${dove}${x.guida ? ` · ${PAROLA_GUIDA[x.guida]}` : ''}\nClic: dove vale · tasto destro: torna alla partenza`;
    };
    aggiorna(rn);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!vista) return;
      const ctx = vista.contesto;
      const nomeCosaR = r.cosa ? nomeCosa(vista.lib, r.apri.id) : '';
      const voci: Parameters<typeof menu>[1] = [];
      const ora = valoreDi(vista.lib, r);
      if (r.stato === 'ritocco' && r.cosa) {
        voci.push({
          testo: `per tutte le copie: scrivilo nella cosa`,
          icona: h('span', { class: 'nodi-stato', 'data-stato': 'scritto' }, '●'),
          fai: () => az.modifica((l) => r.cosa!.scrivi(scriviQui(l, ctx, r, undefined), ora), r.chiave),
        });
      }
      if (r.stato !== 'ritocco' && r.qui) {
        voci.push({
          testo: `solo qui: ritocco in ${r.qui.doveSta}`,
          icona: h('span', { class: 'nodi-stato', 'data-stato': 'ritocco' }, '▍'),
          fai: () => az.modifica((l) => scriviQui(l, ctx, r, ora), r.chiave),
        });
      }
      if (r.stato !== 'partenza') {
        voci.push({
          testo: r.stato === 'ritocco' ? 'togli il ritocco: torna a valere la cosa' : 'torna alla partenza',
          icona: h('span', { class: 'nodi-stato', 'data-stato': 'partenza' }, '○'),
          fai: () => az.modifica((l) => (r.stato === 'ritocco' ? scriviQui(l, ctx, r, undefined) : r.usa.scrivi(l, undefined)), r.chiave),
          anteprima: () => (r.stato === 'ritocco' ? scriviQui(vista!.lib, ctx, r, undefined) : r.usa.scrivi(vista!.lib, undefined)),
        });
      }
      voci.push({ testo: 'apri la scheda intera', icona: h('span', { class: 'nodi-stato' }, '☰'), fai: () => az.scheda(r.apri) });
      apriPopup(b, menu(`${r.usa.nome}${nomeCosaR ? ` · ${nomeCosaR}` : ''}`, voci));
    });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!vista) return;
      const ctx = vista.contesto;
      az.modifica((l) => (r.stato === 'ritocco' ? scriviQui(l, ctx, r, undefined) : r.usa.scrivi(l, undefined)), r.chiave);
    });
    return { el: b, aggiorna };
  }

  /** Il Valore completo (lo stesso controllo della scheda), in un riquadro. */
  function apriValore(vicino: Element, r: RigaNodo): void {
    if (!vista) return;
    const ctx = vista.contesto;
    let ed: Editor<unknown> | null = null;
    ed = controllo(r.usa, (v) => az.modifica((l) => scriviRiga(l, ctx, r, v), r.chiave), az.ctxUi);
    ed.aggiorna(r.usa.leggi(vista.lib));
    const box = h('div', { class: 'nodi-valore-pieno' },
      h('div', { class: 'nodi-menu-titolo' }, r.usa.nome, r.stato === 'ritocco' ? h('span', { class: 'nodi-qui' }, ` · solo qui`) : null),
      ed.el,
      r.usa.nota ? h('p', { class: 'nodi-nota' }, r.usa.nota) : null);
    apriPopup(vicino, box);
    popupAggiorna = (lib) => ed?.aggiorna(r.usa.leggi(lib));
  }
  let popupAggiorna: ((lib: Libreria) => void) | null = null;

  /** Un grafico lungo la linea (lo stesso editor della scheda: continuità a ogni punto e tra i punti). */
  function apriGrafico(vicino: Element, id: string, indirizzo: string): void {
    if (!vista) return;
    const riga = righeDiTutto(vista.lib, id).find((r) => r.indirizzo === indirizzo);
    if (!riga) return;
    const ed = controllo(riga, (v) => az.modifica((l) => riga.scrivi(l, v), `${id}|${indirizzo}`), az.ctxUi);
    ed.aggiorna(riga.leggi(vista.lib));
    apriPopup(vicino, h('div', { class: 'nodi-valore-pieno' }, h('div', { class: 'nodi-menu-titolo' }, iconaCosa('linea'), ` ${riga.nome} · ${nomeCosa(vista.lib, id)}`), ed.el));
    popupAggiorna = (lib) => ed.aggiorna(riga.leggi(lib));
  }

  /** Un numero che si trascina (come in Blender): a destra cresce, a sinistra cala. Un clic apre il Valore intero. */
  function scrub(rn: RigaNodo): RigaViva {
    let r = rn;
    const testo = h('span', { class: 'nodi-scrub-testo' });
    const b = h('span', { class: 'nodi-scrub', tabindex: 0, role: 'slider', 'aria-label': rn.usa.nome, 'data-apre-popup': '1' }, testo);
    const fisso = (v: unknown): number | null => {
      if (typeof v === 'number') return v;
      if (v && typeof v === 'object' && typeof (v as G.ValoreNum).fisso === 'number') return (v as G.ValoreNum).fisso as number;
      return null;
    };
    const con = (v: unknown, n: number): unknown => (v && typeof v === 'object' ? { ...(v as object), fisso: n } : n);
    b.addEventListener('pointerdown', (e) => {
      if (!vista || e.button !== 0) return;
      e.stopPropagation();
      const v0 = valoreDi(vista.lib, r);
      const n0 = fisso(v0);
      const x0 = e.clientX;
      let mosso = false;
      b.setPointerCapture(e.pointerId);
      const c = r.usa.controllo;
      const min = c.t === 'valore' ? c.min : 0;
      const max = c.t === 'valore' ? c.max : 100;
      const intero = c.t === 'valore' && c.intero;
      const passo = intero ? 1 / 10 : (max - min) / 700;
      const ctx = vista.contesto;
      const muovi = (ev: PointerEvent) => {
        if (Math.abs(ev.clientX - x0) > 3) mosso = true;
        if (!mosso || n0 === null) return;
        document.body.dataset.nodiTrascina = '1';
        let n = n0 + (ev.clientX - x0) * passo * (ev.shiftKey ? 0.1 : 1);
        n = intero ? Math.round(n) : Math.round(n * 100) / 100;
        az.modifica((l) => scriviRiga(l, ctx, r, con(v0, n)), r.chiave);
      };
      const su = () => {
        b.removeEventListener('pointermove', muovi);
        b.removeEventListener('pointerup', su);
        delete document.body.dataset.nodiTrascina;
        if (!mosso) apriValore(b, r);
        else az.modifica((l) => l, r.chiave);
      };
      b.addEventListener('pointermove', muovi);
      b.addEventListener('pointerup', su);
    });
    b.addEventListener('keydown', (e) => {
      if (!vista || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      const v0 = valoreDi(vista.lib, r);
      const n0 = fisso(v0);
      if (n0 === null) return;
      const c = r.usa.controllo;
      const passo = c.t === 'valore' ? (c.intero ? 1 : (c.max - c.min) / 100) : 1;
      const ctx = vista.contesto;
      az.modifica((l) => scriviRiga(l, ctx, r, con(v0, Math.round((n0 + (e.key === 'ArrowRight' ? passo : -passo)) * 100) / 100)), r.chiave);
      e.preventDefault();
    });
    return {
      el: b,
      aggiorna(x, lib) {
        r = x;
        const v = valoreDi(lib, x);
        testo.textContent = valoreInParole(v, unita(x.usa)) || '—';
        b.classList.toggle('guidato', fisso(v) === null);
      },
    };
  }

  /** Bottoni-icona per una scelta piccola, con anteprima fantasma al passaggio. */
  function icone(rn: RigaNodo, voci: Array<{ v: unknown; icona: Node; titolo: string }>, conPiu = true): RigaViva {
    let r = rn;
    const box = h('span', { class: 'nodi-icone' });
    const bottoni = voci.map((x) => {
      const b = h('button', { type: 'button', class: 'nodi-icona-b', title: x.titolo, 'aria-label': x.titolo }, x.icona);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!vista) return;
        const ctx = vista.contesto;
        az.fantasma(null);
        az.modifica((l) => scriviRiga(l, ctx, r, x.v));
      });
      b.addEventListener('pointerenter', () => {
        if (vista) az.fantasma(scriviRiga(vista.lib, vista.contesto, r, x.v));
      });
      b.addEventListener('pointerleave', () => az.fantasma(null));
      box.append(b);
      return { b, v: x.v };
    });
    if (conPiu) {
      const piu = h('button', { type: 'button', class: 'nodi-icona-b piu', title: 'Il Valore intero: a turno, a caso coi pesi…', 'data-apre-popup': '1' }, '…');
      piu.addEventListener('click', (e) => {
        e.stopPropagation();
        apriValore(piu, r);
      });
      box.append(piu);
    }
    return {
      el: box,
      aggiorna(x, lib) {
        r = x;
        const v = valoreDi(lib, x);
        for (const { b, v: vv } of bottoni) b.classList.toggle('acceso', JSON.stringify(v ?? null) === JSON.stringify(vv ?? null) || (v === undefined && vv === x.usa.partenza));
      },
    };
  }

  const pallini = (quali: boolean[]) => {
    const svg = s('svg', { width: 30, height: 12, viewBox: '0 0 30 12', 'aria-hidden': 'true' });
    quali.forEach((on, i) => svg.append(s('circle', { cx: 4 + i * 7.3, cy: 6, r: 2.8, fill: on ? COLORI.gruppo : '#fff', stroke: COLORI.gruppo, 'stroke-width': 1.2 })));
    return svg;
  };

  /** La scelta di che cosa attacca una regola: chi, con che peso, e come si sceglie. */
  function sceltaRegola(rn: RigaNodo): RigaViva {
    let r = rn;
    const lista = h('span', { class: 'nodi-scelta-lista' });
    const modi = h('span', { class: 'nodi-icone' });
    const box = h('span', { class: 'nodi-scelta' }, modi, lista);
    const MODI: Array<{ m: string; icona: string; titolo: string }> = [
      { m: 'fisso', icona: '●', titolo: 'fisso: sempre la stessa cosa' },
      { m: 'turno', icona: '↻', titolo: 'a turno: una dopo l\'altra' },
      { m: 'caso', icona: '⚄', titolo: 'a caso, coi pesi (anche "niente")' },
      { m: 'ordine', icona: '↗', titolo: 'per ordine: dalla prima apertura all\'ultima' },
    ];
    const verso = (v: unknown, m: string): unknown => {
      const c = candidati(v as G.Scelta<string | null>);
      const primo = c[0] ?? null;
      const due = c.length >= 2 ? c : [primo, null];
      if (m === 'fisso') return primo;
      if (m === 'turno') return { turno: due };
      if (m === 'caso') return { caso: due.map((x) => [x, 1]) };
      return { ordine: due.map((x, i) => [Math.round(((i + 1) / due.length) * 100) / 100, x]) };
    };
    const bottoni = MODI.map((x) => {
      const b = h('button', { type: 'button', class: 'nodi-icona-b', title: x.titolo, 'aria-label': x.titolo, 'data-modo': x.m }, x.icona);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!vista) return;
        const ctx = vista.contesto;
        const v = valoreDi(vista.lib, r);
        az.fantasma(null);
        az.modifica((l) => scriviRiga(l, ctx, r, verso(v, x.m)));
      });
      b.addEventListener('pointerenter', () => {
        if (vista) az.fantasma(scriviRiga(vista.lib, vista.contesto, r, verso(valoreDi(vista.lib, r), x.m)));
      });
      b.addEventListener('pointerleave', () => az.fantasma(null));
      modi.append(b);
      return { b, m: x.m };
    });
    const piu = h('button', { type: 'button', class: 'nodi-icona-b piu', title: 'Cambia chi, i pesi, l\'ordine', 'data-apre-popup': '1' }, '…');
    piu.addEventListener('click', (e) => {
      e.stopPropagation();
      apriValore(piu, r);
    });
    modi.append(piu);
    return {
      el: box,
      aggiorna(x, lib) {
        r = x;
        const v = valoreDi(lib, x) as G.Scelta<string | null>;
        const m = v !== null && typeof v === 'object' ? ('turno' in v ? 'turno' : 'caso' in v ? 'caso' : 'ordine') : 'fisso';
        for (const { b, m: mm } of bottoni) b.classList.toggle('acceso', mm === m);
        const pesi = G.pesiInPercento(v);
        const cand = candidati(v);
        lista.replaceChildren(...cand.map((c, i) => h('span', { class: `nodi-scelta-voce${c === null ? ' niente' : ''}` }, nomeCosa(lib, c), pesi ? h('b', {}, ` ${Math.round(pesi[i][1])}%`) : m === 'turno' ? h('b', {}, ` ${i + 1}`) : null)));
      },
    };
  }

  function rigaViva(n: NodoRete, rn: RigaNodo): RigaViva {
    const c = rn.usa.controllo;
    let corpo: RigaViva;
    if (c.t === 'valore') corpo = scrub(rn);
    else if (c.t === 'quali') {
      corpo = icone(rn, [
        { v: undefined, icona: pallini([true, true, true, true]), titolo: 'tutte' },
        { v: 'pari', icona: pallini([false, true, false, true]), titolo: 'le pari' },
        { v: 'dispari', icona: pallini([true, false, true, false]), titolo: 'le dispari' },
        { v: 'prima', icona: pallini([true, false, false, false]), titolo: 'la prima' },
        { v: 'ultima', icona: pallini([false, false, false, true]), titolo: 'l\'ultima' },
      ]);
    } else if (c.t === 'scelta' && rn.indirizzo.endsWith('/scelta')) corpo = sceltaRegola(rn);
    else if (c.t === 'scelta' && c.opzioni.every((o) => typeof o.v === 'boolean')) {
      corpo = icone(rn, [
        { v: false, icona: h('span', {}, 'no'), titolo: 'no' },
        { v: true, icona: h('span', {}, 'sì'), titolo: 'sì' },
      ]);
    } else {
      // Gli altri controlli: quelli della scheda, uguali.
      const ctx = () => vista!.contesto;
      const ed = controllo(rn.usa, (v) => az.modifica((l) => scriviRiga(l, ctx(), rStato, v), rn.chiave), az.ctxUi);
      let rStato = rn;
      corpo = {
        el: ed.el,
        aggiorna(x, lib) {
          rStato = x;
          ed.aggiorna(x.usa.leggi(lib));
        },
      };
    }
    const segno = segnoStato(rn);
    const avviso = h('button', { type: 'button', class: 'nodi-sovrascritto', hidden: true });
    const nome = h('span', { class: 'nodi-riga-nome', title: `${rn.usa.nome}${rn.usa.nota ? `: ${rn.usa.nota}` : ''}` }, nomeCorto(rn.indirizzo, rn.usa.nome));
    const chi = h('span', { class: 'nodi-chi' });
    const larga = c.t === 'quali' || rn.indirizzo.endsWith('/scelta');
    const el = h('div', { class: `nodi-riga t-${c.t}${larga ? ' larga' : ''}`, 'data-indirizzo': rn.indirizzo }, segno.el, nome, h('span', { class: 'nodi-riga-val' }, corpo.el), avviso, chi);
    el.addEventListener('pointerenter', () => az.sopra(n.key));
    let daDove: Selezione | null = null;
    avviso.addEventListener('click', (e) => {
      e.stopPropagation();
      if (daDove) az.scheda(daDove);
    });
    return {
      el,
      aggiorna(x, lib) {
        segno.aggiorna(x);
        corpo.aggiorna(x, lib);
        el.dataset.stato = x.stato;
        const ch = x.usa.chi;
        chi.textContent = ch ? (ch.da === 'gio' ? `Gio ${ch.messaggi.map((m) => `#${m}`).join(' ')}` : ch.da === 'foto' ? 'foto' : 'agente') : '';
        chi.className = `nodi-chi chi-${ch?.da ?? ''}`;
        chi.title = ch ? G.chiInParole(ch) : '';
        // Se sul disegno vale altro perché un ritocco più in alto vince, lo si dice.
        const sp = vista ? sovrascritto(n, x) : null;
        avviso.hidden = !sp;
        if (sp) {
          avviso.textContent = `⤴ ${sp.valore}`;
          avviso.title = `Sul disegno vale ${sp.valore}: lo decide ${sp.da}. Clic per andarci.`;
          daDove = selezioneDa(lib, sp.da);
        }
      },
    };
  }

  /** Il valore che il motore ha usato sulla prima copia, se viene da un ritocco diverso da quello che la riga scrive. */
  function sovrascritto(n: NodoRete, r: RigaNodo): { valore: string; da: string } | null {
    if (!vista || n.tipo === 'regola') return null;
    const percorsi = percorsiDelNodo(vista.lib, vista.ris, vista.contesto, n);
    if (percorsi.length === 0) return null;
    const indirizzo = r.indirizzo.startsWith('oggetto/') ? r.indirizzo : r.indirizzo;
    const trovato = vista.ris.valori.find((v) => v.percorso === percorsi[0] && v.indirizzo === indirizzo);
    if (!trovato || !trovato.da.includes(' → ')) return null;
    const dopo = trovato.da.split(' → ').pop() ?? '';
    if (r.stato === 'ritocco' && r.qui && r.qui.indirizzo.endsWith(dopo) && trovato.da.includes(`«${vista.lib[vista.contesto]?.nome}»`)) return null;
    if (r.stato !== 'ritocco' && trovato.da.includes(`«${vista.lib[vista.contesto]?.nome}»`) && r.qui && r.qui.indirizzo.endsWith(dopo)) return null;
    const valore = typeof trovato.valore === 'number' ? `${num(trovato.valore)}${unita(r.usa) ? ` ${unita(r.usa)}` : ''}` : String(trovato.valore);
    return { valore, da: trovato.da };
  }

  // ---------------------------------------------------------------------------
  // I nodi
  // ---------------------------------------------------------------------------

  function costruisciNodo(n: NodoRete): NodoVivo {
    const tipoColore = n.tipo === 'uscita-oggetto' ? 'oggetto' : n.tipo;
    const nome = h('span', { class: 'nodi-nome', title: 'Doppio clic: cambia il nome' });
    const sotto = h('span', { class: 'nodi-sotto' });
    const bottoni = h('span', { class: 'nodi-bottoni' });
    const testa = h('div', { class: 'nodi-testa' }, iconaCosa(tipoColore), h('span', { class: 'nodi-titoli' }, nome, sotto), bottoni);
    const mini = h('div', { class: 'nodi-mini' });
    const valori = h('div', { class: 'nodi-valori' });
    const porteEl = h('div', { class: 'nodi-porte' });
    const el = h('div', { class: `nodi-nodo t-${n.tipo}`, 'data-key': n.key, 'data-tipo': n.tipo, style: `width:${LARGHEZZA[n.tipo] ?? 200}px` },
      h('span', { class: 'nodi-ingresso' }), testa, mini, valori, porteEl);
    if (n.tipo === 'scena' || n.tipo === 'tratto' || n.tipo === 'uscita') {
      valori.append(az.catena(n.tipo));
      el.classList.add('catena');
    }
    const vivo: NodoVivo = { n, el, nome, sotto, mini, valori, porte: new Map(), righe: new Map(), firmaRighe: '', chiaveMini: '', x: 0, y: 0 };

    // Bottoni della testa: la scheda intera; per un oggetto, entrarci.
    if (n.tipo !== 'niente' && n.tipo !== 'scena' && n.tipo !== 'tratto' && n.tipo !== 'uscita') {
      const bScheda = h('button', { type: 'button', class: 'nodi-b', title: 'La scheda intera', 'aria-label': 'Apri la scheda intera' }, '☰');
      bScheda.addEventListener('click', (e) => {
        e.stopPropagation();
        const sel = selezioneDelNodo(n);
        if (sel) az.scheda(sel);
      });
      bottoni.append(bScheda);
    }
    if (n.tipo === 'oggetto' && n.id) {
      const bEntra = h('button', { type: 'button', class: 'nodi-b entra', title: 'Entra: guarda dentro questo oggetto', 'aria-label': 'Entra nell\'oggetto' }, '⤵');
      bEntra.addEventListener('click', (e) => {
        e.stopPropagation();
        az.entra(n.id as string);
      });
      bottoni.append(bEntra);
    }

    // Le porte: da qui si trascina un filo.
    const usate = new Set((rete?.fili ?? []).filter((f) => f.da === n.key && f.porta).map((f) => f.porta as string));
    const libere = h('div', { class: 'nodi-porte-libere' });
    for (const p of n.porte) {
      const punto = h('span', { class: 'nodi-porta-punto', title: `Trascina da qui: attacca qualcosa alle aperture «${p.etichetta}»` });
      const riga = h('div', { class: `nodi-porta${p.nodo ? ' con-nodo' : ''}`, 'data-porta': p.etichetta }, h('span', { class: 'nodi-porta-nome' }, p.etichetta, h('b', { class: 'nodi-porta-n' })), punto);
      if (usate.has(p.etichetta) || p.nodo) porteEl.append(riga);
      else libere.append(riga);
      vivo.porte.set(p.etichetta, punto);
      punto.addEventListener('pointerdown', (e) => trascinaFilo(e, vivo, p.etichetta));
    }

    // Su una linea: un gruppo di aperture in più (tre punti lungo la linea), con anteprima.
    if (n.tipo === 'linea' && n.id) {
      const id = n.id;
      const conGruppo = (lib: Libreria): { lib: Libreria; etichetta: string } | null => {
        const d = lib[id];
        if (!d || d.tipo !== 'linea') return null;
        let etichetta = 'lungo';
        for (let k = 2; (d.aperture ?? []).some((g) => g.etichetta === etichetta); k++) etichetta = `lungo ${k}`;
        return { lib: { ...lib, [id]: { ...d, aperture: [...(d.aperture ?? []), { etichetta, quante: 3 }] } }, etichetta };
      };
      const piu = h('button', { type: 'button', class: 'nodi-piu-aperture', title: 'Un gruppo di aperture in più lungo la linea', 'aria-label': 'Aggiungi un gruppo di aperture' }, h('span', { class: 'nodi-pallini' }, '•••'), '+');
      piu.addEventListener('pointerenter', () => { if (vista) az.fantasma(conGruppo(vista.lib)?.lib ?? null); });
      piu.addEventListener('pointerleave', () => az.fantasma(null));
      piu.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!vista) return;
        const f = conGruppo(vista.lib);
        if (!f) return;
        az.fantasma(null);
        az.modifica(() => f.lib);
        if (vista.scelto !== n.key) az.scegli(n.key);
        const nuovo = vivi.get(n.key)?.porte.get(f.etichetta)?.parentElement;
        nuovo?.classList.add('lampo');
      });
      libere.prepend(piu);
    }
    if (libere.childElementCount > 0) porteEl.append(libere);
    // Scegliere, spostare, rinominare, entrare.
    el.addEventListener('pointerenter', () => az.sopra(n.key));
    el.addEventListener('pointerleave', () => az.sopra(null));
    testa.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button, input')) return;
      e.stopPropagation();
      const x0 = e.clientX;
      const y0 = e.clientY;
      const p0 = { x: vivo.x, y: vivo.y };
      let mosso = false;
      testa.setPointerCapture(e.pointerId);
      const muovi = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) mosso = true;
        if (!mosso) return;
        vivo.x = p0.x + (ev.clientX - x0) / zoom;
        vivo.y = p0.y + (ev.clientY - y0) / zoom;
        el.style.left = `${vivo.x}px`;
        el.style.top = `${vivo.y}px`;
        disegnaFili();
      };
      const su = () => {
        testa.removeEventListener('pointermove', muovi);
        testa.removeEventListener('pointerup', su);
        if (mosso && vista) {
          let m = spostati.get(vista.contesto);
          if (!m) spostati.set(vista.contesto, (m = new Map()));
          m.set(n.key, { x: vivo.x, y: vivo.y });
        } else if (vista?.scelto !== n.key) scegliFermo(vivo);
      };
      testa.addEventListener('pointermove', muovi);
      testa.addEventListener('pointerup', su);
    });
    el.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button, input, select, .nodi-scrub, .nodi-porta-punto')) return;
      if (vista?.scelto !== n.key) scegliFermo(vivo);
    });
    // Con la cattura del puntatore il doppio clic arriva alla testa, non al nome.
    testa.addEventListener('dblclick', (e) => {
      if ((e.target as Element).closest('button, input')) return;
      e.stopPropagation();
      rinomina(vivo);
    });
    mini.addEventListener('dblclick', () => {
      if (n.tipo === 'oggetto' && n.id) az.entra(n.id);
    });
    return vivo;
  }

  /** Sceglie un nodo cliccato tenendolo fermo sotto il puntatore, anche se la mappa si ridispone. */
  function scegliFermo(v: NodoVivo): void {
    ancora = { key: v.n.key, sx: pan.x + v.x * zoom, sy: pan.y + v.y * zoom };
    az.scegli(v.n.key);
    ancora = null;
  }

  function centra(key: string): void {
    const v = vivi.get(key);
    if (!v) return;
    const r = el.getBoundingClientRect();
    const cx = v.x + v.el.offsetWidth / 2;
    const cy = v.y + Math.min(v.el.offsetHeight, 200) / 2;
    const voluto = { x: r.width / 2 - cx * zoom, y: r.height / 2 - cy * zoom };
    // Un piccolo scivolo, così si vede da dove arriva.
    const da = { ...pan };
    const t0 = performance.now();
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / 280);
      const e = 1 - (1 - k) ** 3;
      pan = { x: da.x + (voluto.x - da.x) * e, y: da.y + (voluto.y - da.y) * e };
      applica();
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
    v.el.classList.remove('lampo');
    void v.el.offsetWidth;
    v.el.classList.add('lampo');
  }

  /** Sceglie una cosa appena nata e, se è fuori vista, la porta al centro. */
  function scegliNuovo(key: string): void {
    az.scegli(key);
    requestAnimationFrame(() => {
      const v = vivi.get(key);
      if (!v) return;
      const r = el.getBoundingClientRect();
      const x0 = pan.x + v.x * zoom;
      const y0 = pan.y + v.y * zoom;
      const dentro = x0 > 0 && y0 > 0 && x0 + v.el.offsetWidth * zoom < r.width && y0 + Math.min(v.el.offsetHeight, 240) * zoom < r.height;
      if (!dentro) centra(key);
    });
  }

  function selezioneDelNodo(n: NodoRete): Selezione | null {
    if (!vista) return null;
    if (n.tipo === 'linea' || n.tipo === 'oggetto') return n.id ? { tipo: 'cosa', id: n.id } : null;
    if (n.tipo === 'uscita-oggetto') return { tipo: 'cosa', id: vista.contesto };
    if (n.tipo === 'gruppo' && n.id && vista.lib[n.id]?.tipo === 'linea') return { tipo: 'gruppo', id: n.id, etichetta: n.etichetta as string };
    if (n.tipo === 'regola' && n.regola) return { tipo: 'regola', id: vista.contesto, nome: n.regola };
    return null;
  }

  function rinomina(v: NodoVivo): void {
    if (!vista) return;
    const n = v.n;
    const lib = vista.lib;
    const ctx = vista.contesto;
    const ora = n.tipo === 'regola' ? (n.regola as string) : n.tipo === 'uscita-oggetto' ? lib[ctx].nome : n.id ? lib[n.id]?.nome : '';
    if (!ora || n.tipo === 'gruppo' || n.tipo === 'niente') return;
    const input = h('input', { class: 'nodi-rinomina', type: 'text', value: ora, 'aria-label': 'Nome' });
    v.nome.replaceChildren(input);
    input.focus();
    input.select();
    let fatto = false;
    const fine = (tieni: boolean) => {
      if (fatto) return;
      fatto = true;
      const nuovo = input.value.trim();
      if (tieni && nuovo && nuovo !== ora) {
        if (n.tipo === 'regola') az.modifica((l) => rinominaRegola(l, ctx, ora, nuovo));
        else {
          const id = n.tipo === 'uscita-oggetto' ? ctx : (n.id as string);
          az.modifica((l) => ({ ...l, [id]: { ...l[id], nome: nuovo } }));
        }
      }
      v.nome.textContent = tieni && nuovo ? nuovo : ora;
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') fine(true);
      if (e.key === 'Escape') fine(false);
      e.stopPropagation();
    });
    input.addEventListener('blur', () => fine(true));
  }

  // ---------------------------------------------------------------------------
  // Trascinare un filo da una porta
  // ---------------------------------------------------------------------------

  function trascinaFilo(e: PointerEvent, da: NodoVivo, etichetta: string): void {
    e.stopPropagation();
    e.preventDefault();
    const punto = da.porte.get(etichetta) as HTMLElement;
    punto.setPointerCapture(e.pointerId);
    const r0 = el.getBoundingClientRect();
    const p = punto.getBoundingClientRect();
    const x1 = p.left + p.width / 2 - r0.left;
    const y1 = p.top + p.height / 2 - r0.top;
    sopraFili.classList.add('attivo');
    let bersaglio: HTMLElement | null = null;
    const muovi = (ev: PointerEvent) => {
      const x2 = ev.clientX - r0.left;
      const y2 = ev.clientY - r0.top;
      const dx = Math.max(40, Math.abs(x2 - x1) / 2);
      filoVivo.setAttribute('d', `M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`);
      const sotto = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.nodi-nodo') as HTMLElement | null;
      if (bersaglio !== sotto) {
        bersaglio?.classList.remove('bersaglio');
        bersaglio = sotto && (sotto.dataset.tipo === 'linea' || sotto.dataset.tipo === 'oggetto' || sotto.dataset.tipo === 'uscita-oggetto') ? sotto : null;
        bersaglio?.classList.add('bersaglio');
      }
    };
    const su = (ev: PointerEvent) => {
      punto.removeEventListener('pointermove', muovi);
      punto.removeEventListener('pointerup', su);
      sopraFili.classList.remove('attivo');
      filoVivo.setAttribute('d', '');
      bersaglio?.classList.remove('bersaglio');
      if (!vista) return;
      const lib = vista.lib;
      const ctx = vista.contesto;
      if (Math.hypot(ev.clientX - r0.left - x1, ev.clientY - r0.top - y1) < 8) return;
      if (bersaglio) {
        const key = bersaglio.dataset.key as string;
        const altro = vivi.get(key)?.n;
        if (!altro) return;
        if (altro.tipo === 'uscita-oggetto') {
          // L'oggetto su se stesso: B = A + A, un oggetto nuovo (mai A dentro A all'infinito).
          const f = oggettoSuSeStesso(lib, ctx, da.n, etichetta);
          if (f) az.nuovaRadice(f.lib, f.id);
          return;
        }
        if (!altro.id) return;
        const f = attacca(lib, ctx, da.n, etichetta, altro.id, altro.key === da.n.key);
        if (f) {
          az.modifica(() => f.lib);
          scegliNuovo(`r:${f.nome}`);
        }
        return;
      }
      // Nel vuoto: il menu di ciò che si può attaccare qui.
      const voci: Parameters<typeof menu>[1] = [];
      const nuova = () => {
        const fl = nuovaLinea(lib);
        const id = fl.selezione.id;
        // Una linea nuova piegata un po': dritta e liscia a 0° finirebbe sopra la sua apertura.
        const l2: Libreria = { ...fl.lib, [id]: { ...(fl.lib[id] as G.Linea), passaggi: [{ tipo: 'allunga', valori: { di: 3 } }, { tipo: 'piega', valori: { gradi: 90 } }] } };
        return { lib: l2, id };
      };
      voci.push({
        testo: 'una linea nuova',
        icona: iconaCosa('linea'),
        classe: 't-linea',
        fai: () => {
          const fl = nuova();
          const f = attacca(fl.lib, ctx, da.n, etichetta, fl.id, false, 30);
          if (f) {
            az.modifica(() => f.lib);
            scegliNuovo(`u:${f.nome}:${fl.id}`);
          }
        },
        anteprima: () => {
          const fl = nuova();
          return attacca(fl.lib, ctx, da.n, etichetta, fl.id, false, 30)?.lib ?? null;
        },
      });
      if (da.n.id) {
        voci.push({
          testo: `«${nomeCosa(lib, da.n.id)}» su se stesso, 1:1`,
          icona: h('span', { class: 'nodi-uno-a-uno' }, '1:1'),
          classe: `t-${lib[da.n.id]?.tipo}`,
          fai: () => {
            const f = attacca(lib, ctx, da.n, etichetta, da.n.id as string, true);
            if (f) {
              az.modifica(() => f.lib);
              scegliNuovo(`r:${f.nome}`);
            }
          },
          anteprima: () => attacca(lib, ctx, da.n, etichetta, da.n.id as string, true)?.lib ?? null,
        });
      }
      if (ctx && lib[ctx]?.tipo === 'oggetto') {
        voci.push({
          testo: `tutto «${nomeCosa(lib, ctx)}» su se stesso: un oggetto nuovo`,
          icona: iconaCosa('oggetto'),
          classe: 't-oggetto',
          titolo: 'B = A + A: un oggetto nuovo con A dentro e A attaccato alle sue aperture, 1:1',
          fai: () => {
            const f = oggettoSuSeStesso(lib, ctx, da.n, etichetta);
            if (f) az.nuovaRadice(f.lib, f.id);
          },
        });
      }
      for (const [id, d] of Object.entries(lib)) {
        if (id === ctx) continue;
        voci.push({
          testo: d.nome,
          icona: iconaCosa(d.tipo),
          classe: `t-${d.tipo}`,
          fai: () => {
            const f = attacca(lib, ctx, da.n, etichetta, id, false);
            if (f) {
              az.modifica(() => f.lib);
              scegliNuovo(`r:${f.nome}`);
            }
          },
          anteprima: () => attacca(lib, ctx, da.n, etichetta, id, false)?.lib ?? null,
        });
      }
      apriPopup({ x: ev.clientX, y: ev.clientY }, menu(`attacca alle aperture «${etichetta}»`, voci));
    };
    punto.addEventListener('pointermove', muovi);
    punto.addEventListener('pointerup', su);
  }

  // ---------------------------------------------------------------------------
  // Disporre i nodi e disegnare i fili
  // ---------------------------------------------------------------------------

  function disponi(): void {
    if (!rete || !vista) return;
    const CATENA = new Set(['uscita-oggetto', 'scena', 'tratto', 'uscita']);
    const perCol = new Map<number, NodoVivo[]>();
    const catena: NodoVivo[] = [];
    for (const n of rete.nodi) {
      const v = vivi.get(n.key);
      if (!v) continue;
      if (CATENA.has(n.tipo)) {
        catena.push(v);
        continue;
      }
      if (!perCol.has(n.col)) perCol.set(n.col, []);
      perCol.get(n.col)!.push(v);
    }
    const colonne = [...perCol.keys()].sort((a, b) => a - b);
    let x = 0;
    const libero = new Map<number, number>();
    const manuali = spostati.get(vista.contesto);
    const xDi = new Map<number, number>();
    for (const c of colonne) {
      const lista = perCol.get(c)!.sort((a, b) => a.n.ord - b.n.ord);
      const larga = Math.max(...lista.map((v) => v.el.offsetWidth || LARGHEZZA[v.n.tipo] || 180));
      xDi.set(c, x);
      for (const v of lista) {
        const alti = v.n.genitori.map((g) => vivi.get(g)).filter((g): g is NodoVivo => !!g);
        const voluto = alti.length > 0 ? Math.min(...alti.map((g) => g.y)) : 0;
        const y = Math.max(voluto, libero.get(c) ?? 0);
        const m = manuali?.get(v.n.key);
        v.x = m ? m.x : x;
        v.y = m ? m.y : y;
        libero.set(c, y + v.el.offsetHeight + GAP_Y);
        v.el.style.left = `${v.x}px`;
        v.el.style.top = `${v.y}px`;
      }
      x += larga + GAP_X;
    }
    // La catena (l'oggetto, la scena, la penna, l'uscita) scende sotto le parti: tutto resta in vista.
    let y = Math.max(libero.get(colonne[0]) ?? 0, 0) + 34;
    for (const v of catena) {
      const m = manuali?.get(v.n.key);
      v.x = m ? m.x : 0;
      v.y = m ? m.y : y;
      y += v.el.offsetHeight + 34;
      v.el.style.left = `${v.x}px`;
      v.el.style.top = `${v.y}px`;
    }
  }

  /** Dove sta un elemento nel mondo (coordinate della mappa a zoom 1). */
  function nelMondo(e: Element): { x: number; y: number; w: number; h: number } {
    const r = e.getBoundingClientRect();
    const m = mondo.getBoundingClientRect();
    return { x: (r.left - m.left) / zoom, y: (r.top - m.top) / zoom, w: r.width / zoom, h: r.height / zoom };
  }

  function disegnaFili(): void {
    if (!rete || !vista) return;
    const figli: SVGElement[] = [];
    const sopra: SVGElement[] = [];
    let maxX = 0;
    let maxY = 0;
    for (const v of vivi.values()) {
      maxX = Math.max(maxX, v.x + v.el.offsetWidth + 40);
      maxY = Math.max(maxY, v.y + v.el.offsetHeight + 40);
    }
    fili.setAttribute('width', String(maxX));
    fili.setAttribute('height', String(maxY));
    const ctxRis = vista.ris;
    const padri = percorsiDi(ctxRis, vista.contesto);
    const def = vista.lib[vista.contesto];
    for (const f of rete.fili) {
      const da = vivi.get(f.da);
      const a = vivi.get(f.a);
      if (!da || !a) continue;
      let p1: { x: number; y: number };
      if (f.porta && da.porte.get(f.porta)) {
        const q = nelMondo(da.porte.get(f.porta) as HTMLElement);
        p1 = { x: q.x + q.w / 2, y: q.y + q.h / 2 };
      } else if (f.tipo === 'catena' || f.tipo === 'compone') p1 = { x: da.x + Math.min(60, da.el.offsetWidth / 2), y: da.y + da.el.offsetHeight };
      else p1 = { x: da.x + da.el.offsetWidth, y: da.y + 20 };
      const p2 = f.tipo === 'catena' || f.tipo === 'compone' ? { x: a.x + Math.min(60, a.el.offsetWidth / 2), y: a.y } : { x: a.x, y: a.y + 20 };
      const indietro = f.tipo !== 'catena' && f.tipo !== 'compone' && p2.x < p1.x - 10;
      let d: string;
      if (f.tipo === 'catena' || f.tipo === 'compone') d = `M${p1.x} ${p1.y}C${p1.x} ${(p1.y + p2.y) / 2} ${p2.x} ${(p1.y + p2.y) / 2} ${p2.x} ${p2.y}`;
      else if (indietro) {
        const giu = Math.max(p1.y, p2.y) + 70;
        d = `M${p1.x} ${p1.y}C${p1.x + 80} ${p1.y} ${p1.x + 80} ${giu} ${(p1.x + p2.x) / 2} ${giu}S${p2.x - 80} ${p2.y} ${p2.x} ${p2.y}`;
      } else {
        const fine = f.tipo === 'giunto' ? p2.x - 40 : p2.x;
        const dx = Math.max(20, (fine - p1.x) / 2);
        d = `M${p1.x} ${p1.y}C${p1.x + dx} ${p1.y} ${fine - dx} ${p2.y} ${fine} ${p2.y}L${p2.x} ${p2.y}`;
      }
      const scelto = vista.scelto === f.a || vista.scelto === f.da || vista.scelto === `j:${f.regola}:${f.cosa ?? '∅'}`;
      const giunto = f.tipo === 'giunto' ? giuntoDelFilo(f, ctxRis, padri, def) : null;
      const filo = s('path', { d, class: `nodi-filo t-${f.tipo}${scelto ? ' scelto' : ''}${giunto?.stacco ? ' stacco' : ''}${f.cosa === null ? ' niente' : ''}` });
      figli.push(filo);
      if (f.tipo === 'catena' || f.tipo === 'compone') figli.push(s('path', { d: `M${p2.x - 5} ${p2.y - 8}L${p2.x} ${p2.y - 1}L${p2.x + 5} ${p2.y - 8}`, class: `nodi-filo t-${f.tipo}` }));
      if (f.tipo === 'giunto' && giunto) {
        // Il giunto sta sul filo, a metà strada: il rombo col segno della continuità.
        // Il rombo sta subito prima di ciò che attacca: così ogni giunto è vicino alla sua cosa.
        const mx = indietro ? (p1.x + p2.x) / 2 : p2.x - 24;
        const my = indietro ? Math.max(p1.y, p2.y) + 70 : p2.y;
        const g = s('g', { class: `nodi-giunto${vista.scelto === `j:${f.regola}:${f.cosa ?? '∅'}` ? ' scelto' : ''}`, transform: `translate(${mx} ${my})`, 'data-giunto': `${f.regola}:${f.cosa ?? '∅'}`, tabindex: 0, role: 'button', 'aria-label': `Giunto della regola ${f.regola}` });
        g.append(s('title', {}, `Giunto: come la regola «${f.regola}» attacca «${nomeCosa(vista.lib, f.cosa ?? null)}»: ${giunto.continuita}${giunto.stacco ? ', con stacco di penna' : ''}${giunto.distanza ? `, a ${num(giunto.distanza)} mm` : ''}. Clic per cambiarlo.`));
        g.append(s('path', { d: 'M0 -15L15 0L0 15L-15 0Z', class: 'nodi-giunto-rombo' }));
        const seg = segnoContinuita(giunto.continuita, giunto.stacco);
        seg.setAttribute('x', '-10');
        seg.setAttribute('y', '-10');
        g.append(seg);
        if (giunto.misto) g.append(s('text', { x: 12, y: -10, class: 'nodi-giunto-misto' }, '≈'));
        g.addEventListener('pointerdown', (e) => e.stopPropagation());
        g.addEventListener('click', (e) => {
          e.stopPropagation();
          apriGiunto(g, f);
        });
        sopra.push(g);
        // La scelta: vicino alla regola, il suo segno e il peso.
        if (f.modo && f.modo !== 'fisso') {
          const tx = indietro ? p2.x - 30 : p2.x - 44;
          const ty = indietro ? p2.y - 10 : p2.y - 20;
          const t = f.modo === 'caso' ? `⚄ ${Math.round(f.peso ?? 0)}%` : f.modo === 'turno' ? `↻ ${f.peso ?? 1}` : '↗';
          sopra.push(s('text', { x: tx, y: ty, class: 'nodi-peso', 'text-anchor': 'middle' }, t));
        }
      }
    }
    fili.replaceChildren(...figli, ...sopra);
  }

  /** Il giunto che il motore ha usato davvero sulle copie di questo filo. */
  function giuntoDelFilo(f: FiloRete, ris: G.Risultato, padri: string[], def: Libreria[string] | undefined): { continuita: string; stacco: boolean; distanza: number; misto: boolean } {
    const miei = ris.giunti.filter((g) => padri.includes(g.padre) && g.regola === f.regola && (g.cosa || null) === (f.cosa ?? null));
    if (miei.length > 0) {
      const cont = new Set(miei.map((g) => g.continuita));
      return { continuita: miei[0].continuita, stacco: miei[0].stacco, distanza: miei[0].distanza, misto: cont.size > 1 || new Set(miei.map((g) => g.stacco)).size > 1 };
    }
    const r = def?.tipo === 'oggetto' ? def.regole.find((x) => x.nome === f.regola) : undefined;
    const c = r?.come?.continuita;
    return { continuita: typeof c === 'string' ? c : 'liscio', stacco: r?.come?.stacco === true, distanza: typeof r?.come?.distanza === 'number' ? r.come.distanza : 0, misto: false };
  }

  /** Il giunto aperto sul posto: continuità (con anteprima), stacco, distanza, angolo. */
  function apriGiunto(vicino: Element, f: FiloRete): void {
    if (!vista || !f.regola) return;
    // Il posto si prende prima: scegliere il giunto ridisegna i fili.
    const rr = vicino.getBoundingClientRect();
    const punto = { x: rr.left, y: rr.bottom };
    az.scegli(`j:${f.regola}:${f.cosa ?? '∅'}`);
    const lib = vista.lib;
    const ctx = vista.contesto;
    const nodo: NodoRete = { key: `j:${f.regola}`, tipo: 'regola', regola: f.regola, porte: [], col: 0, ord: 0, genitori: [] };
    void nodo;
    const base = `regole/${f.regola}/come`;
    const righe = (['continuita', 'stacco', 'distanza', 'angolo', 'morbidezza'] as const)
      .map((k) => tutteDelContesto(lib, ctx).find((r) => r.indirizzo === `${base}/${k}`))
      .filter((r): r is Riga => !!r);
    const box = h('div', { class: 'nodi-giunto-box' }, h('div', { class: 'nodi-menu-titolo' }, iconaCosa('giunto'), ` giunto · regola «${f.regola}» → ${nomeCosa(lib, f.cosa ?? null)}`));
    const vive: Array<{ rv: RigaViva; rn: RigaNodo }> = [];
    for (const riga of righe) {
      const rn: RigaNodo = {
        chiave: `j|${riga.indirizzo}`,
        indirizzo: riga.indirizzo,
        cosa: riga,
        qui: null,
        usa: riga,
        stato: riga.leggi(lib) === undefined ? 'partenza' : 'scritto',
        guida: guidaDi(riga.leggi(lib)),
        apri: { tipo: 'regola', id: ctx, nome: f.regola },
      };
      let rv: RigaViva;
      if (riga.indirizzo.endsWith('/continuita')) {
        rv = icone(rn, ['spigolo', 'liscio', 'liscio-pari-velocita', 'liscio-in-curvatura'].map((c) => ({
          v: c,
          icona: segnoContinuita(c, false),
          titolo: { spigolo: 'spigolo', liscio: 'liscio (stessa direzione)', 'liscio-pari-velocita': 'liscio a pari velocità', 'liscio-in-curvatura': 'liscio in curvatura' }[c] as string,
        })));
      } else if (riga.indirizzo.endsWith('/stacco')) {
        rv = icone(rn, [
          { v: false, icona: segnoContinuita('liscio', false), titolo: 'senza staccare la penna' },
          { v: true, icona: segnoContinuita('liscio', true), titolo: 'con stacco di penna' },
        ]);
      } else rv = scrub(rn);
      rv.aggiorna(rn, lib);
      const segno = segnoStato(rn);
      box.append(h('div', { class: 'nodi-riga', 'data-indirizzo': riga.indirizzo }, segno.el, h('span', { class: 'nodi-riga-nome' }, riga.nome.replace('continuità della forma', 'continuità').replace('stacco di penna', 'stacco')), h('span', { class: 'nodi-riga-val' }, rv.el)));
      vive.push({ rv, rn });
    }
    const tutta = h('button', { type: 'button', class: 'nodi-link' }, '☰ tutto il giunto, i suoi tre gradini e i valori lungo la linea');
    tutta.addEventListener('click', () => {
      chiudiPopup();
      az.scheda({ tipo: 'regola', id: ctx, nome: f.regola as string });
    });
    box.append(tutta);
    apriPopup(punto, box);
    popupAggiorna = (l) => {
      for (const { rv, rn } of vive) {
        const v = rn.usa.leggi(l);
        rv.aggiorna({ ...rn, stato: v === undefined ? 'partenza' : 'scritto', guida: guidaDi(v) }, l);
      }
    };
  }

  const tutteDelContesto = (lib: Libreria, ctx: string): Riga[] => {
    // Le righe della regola si trovano nella sua scheda: le prende l'elenco unico.
    return righeDiTutto(lib, ctx);
  };

  // ---------------------------------------------------------------------------
  // Aggiornare
  // ---------------------------------------------------------------------------

  function aggiornaNodo(v: NodoVivo, lib: Libreria, scelto: boolean): void {
    const n = v.n;
    const ctx = vista!.contesto;
    // Nome e riga sotto.
    if (!v.nome.querySelector('input')) {
      v.nome.textContent =
        n.tipo === 'regola' ? `«${n.regola}»`
          : n.tipo === 'gruppo' ? `«${n.etichetta}»`
            : n.tipo === 'niente' ? 'niente'
              : n.tipo === 'uscita-oggetto' ? nomeCosa(lib, ctx)
                : n.tipo === 'scena' ? 'Scena' : n.tipo === 'tratto' ? 'Penna e carta' : n.tipo === 'uscita' ? 'Uscita'
                  : nomeCosa(lib, n.id ?? null);
    }
    const quante = n.tipo === 'linea' || n.tipo === 'oggetto' || n.tipo === 'regola' || n.tipo === 'gruppo' ? percorsiDelNodo(lib, vista!.ris, ctx, n).length : 0;
    v.sotto.textContent = [
      NOME_TIPO[n.tipo],
      n.parte !== undefined ? `parte «${n.parte}»` : '',
      n.tipo === 'regola' ? (() => {
        const def = lib[ctx];
        const r = def?.tipo === 'oggetto' ? def.regole.find((x) => x.nome === n.regola) : undefined;
        const volte = typeof r?.volte === 'number' && r.volte > 1 ? `${r.volte} volte` : '';
        return volte;
      })() : '',
      quante > 1 ? `× ${quante}` : quante === 0 && (n.tipo === 'linea' || n.tipo === 'oggetto') ? 'non esce' : '',
    ].filter(Boolean).join(' · ');
    v.el.classList.toggle('scelto', scelto);
    const larga = (LARGHEZZA[n.tipo] ?? 180) + (scelto && n.tipo !== 'niente' && !v.el.classList.contains('catena') ? IN_PIU : 0);
    v.el.style.width = `${larga}px`;
    v.el.classList.toggle('vuoto', quante === 0 && (n.tipo === 'linea' || n.tipo === 'oggetto'));
    // Le porte dicono quante aperture ci sono davvero sulla prima copia (anche se un ritocco le cambia).
    if (v.porte.size > 0) {
      const primo = percorsiDelNodo(lib, vista!.ris, ctx, n)[0];
      for (const [e, punto] of v.porte) {
        const conta = primo ? vista!.ris.aperture.filter((a) => a.etichetta === e && (a.percorso === primo || a.percorso.startsWith(`${primo}/`))).length : 0;
        const b = punto.parentElement?.querySelector('.nodi-porta-n');
        if (b) b.textContent = conta > 1 ? ` ${conta}` : '';
      }
    }
    // I valori in prima fila: sempre per chi è scelto; gli altri mostrano solo i primi due.
    if (n.tipo !== 'scena' && n.tipo !== 'tratto' && n.tipo !== 'uscita') {
      const righe = righeDelNodo(lib, ctx, n);
      const mostrate = scelto ? righe : righe.filter((r) => r.stato !== 'partenza' || r.indirizzo.endsWith('/scelta') || r.indirizzo.endsWith('/quali')).slice(0, 2);
      const firmaR = JSON.stringify(mostrate.map((r) => [r.chiave, r.usa.controllo.t, r.stato === 'ritocco', 'opzioni' in r.usa.controllo ? r.usa.controllo.opzioni.length : 0]));
      if (firmaR !== v.firmaRighe) {
        v.firmaRighe = firmaR;
        v.righe = new Map();
        v.valori.replaceChildren(...mostrate.map((r) => {
          const rv = rigaViva(n, r);
          v.righe.set(r.chiave, rv);
          return rv.el;
        }));
      }
      for (const r of mostrate) v.righe.get(r.chiave)?.aggiorna(r, lib);
    }
  }

  function aggiornaMiniature(): void {
    if (!vista || !rete) return;
    const lib = vista.lib;
    const ctx = vista.contesto;
    const risCtx = disegnoDi(lib, ctx, vista.seme);
    for (const v of vivi.values()) {
      const n = v.n;
      const larg = (v.el.offsetWidth || LARGHEZZA[n.tipo] || 180) - 20;
      const chiave = `${risCtxNumero(risCtx)}|${n.key}|${larg}`;
      if (chiave === v.chiaveMini) continue;
      v.chiaveMini = chiave;
      let mini: Node | null = null;
      const percorsi = n.tipo === 'linea' || n.tipo === 'oggetto' || n.tipo === 'regola' || n.tipo === 'gruppo' ? percorsiDelNodo(lib, risCtx, ctx, n) : [];
      if (n.tipo === 'linea' || n.tipo === 'oggetto') {
        mini = percorsi.length > 0 ? miniaturaCopia(risCtx, percorsi[0], larg, 64) : n.id ? miniaturaCosa(lib, n.id, vista.seme, larg, 64) : null;
        if (n.tipo === 'linea' && n.id) {
          const st = strisciaSpessore(lib, n.id, larg, 12);
          if (st) {
            const id = n.id;
            const presa = h('button', { type: 'button', class: 'nodi-striscia-b', title: 'Lo spessore lungo la linea: clic per il grafico, con la continuità a ogni punto', 'data-apre-popup': '1' }, st);
            presa.addEventListener('click', (e) => {
              e.stopPropagation();
              apriGrafico(presa, id, 'lungo/width/grafico');
            });
            mini = h('div', {}, mini, presa);
          }
        }
      } else if (n.tipo === 'gruppo') {
        mini = percorsi.length > 0 && n.etichetta ? miniaturaGruppoQui(risCtx, percorsi[0], n.etichetta, larg, 50) : null;
      } else if (n.tipo === 'regola') {
        mini = miniaturaDentro(risCtx, percorsi, larg, 56, COLORI.regola);
      } else if (n.tipo === 'uscita-oggetto') {
        mini = miniaturaCosa(lib, ctx, vista.seme, larg, 90);
      } else if (n.tipo === 'niente') {
        mini = h('span', { class: 'nodi-niente' }, '∅');
      }
      v.mini.replaceChildren(...(mini ? [mini] : []));
    }
    disponi();
    disegnaFili();
  }
  const numeriRis = new WeakMap<G.Risultato, number>();
  let contaRis = 0;
  const risCtxNumero = (r: G.Risultato) => {
    if (!numeriRis.has(r)) numeriRis.set(r, ++contaRis);
    return numeriRis.get(r);
  };

  // Pan e zoom della mappa.
  el.addEventListener('wheel', (e) => {
    if ((e.target as Element).closest('.nodi-popup')) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const nuovo = Math.max(0.35, Math.min(1.8, zoom * Math.exp(-e.deltaY * 0.0012)));
    pan.x = mx - ((mx - pan.x) * nuovo) / zoom;
    pan.y = my - ((my - pan.y) * nuovo) / zoom;
    zoom = nuovo;
    applica();
  }, { passive: false });
  let presa: { x: number; y: number; px: number; py: number; mosso: boolean } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('.nodi-nodo, .nodi-popup, .nodi-giunto')) return;
    presa = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, mosso: false };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!presa) return;
    if (Math.hypot(e.clientX - presa.x, e.clientY - presa.y) > 3) presa.mosso = true;
    pan.x = presa.px + e.clientX - presa.x;
    pan.y = presa.py + e.clientY - presa.y;
    applica();
  });
  el.addEventListener('pointerup', () => {
    if (presa && !presa.mosso) az.scegli(null);
    presa = null;
  });

  function tutta(): void {
    if (vivi.size === 0) return;
    let x1 = 0;
    let y1 = 0;
    for (const v of vivi.values()) {
      x1 = Math.max(x1, v.x + v.el.offsetWidth);
      y1 = Math.max(y1, v.y + v.el.offsetHeight);
    }
    const r = el.getBoundingClientRect();
    // Mai sotto 0,86: sotto, le scritte scendono sotto i 12 px. Per vedere tutto si scorre o si rimpicciolisce a mano.
    zoom = Math.max(0.86, Math.min(1.05, (r.width - 40) / Math.max(1, x1), (r.height - 40) / Math.max(1, y1)));
    pan = { x: 20, y: 20 };
    if (x1 * zoom < r.width - 40) pan.x = (r.width - x1 * zoom) / 2;
    applica();
  }

  return {
    distruggi: () => document.removeEventListener('pointerdown', fuoriPopup, true),
    el,
    rete: () => rete,
    chiudiPopup,
    tutta,
    zoomPer(k) {
      const r = el.getBoundingClientRect();
      const nuovo = Math.max(0.35, Math.min(1.8, zoom * k));
      pan.x = r.width / 2 - ((r.width / 2 - pan.x) * nuovo) / zoom;
      pan.y = r.height / 2 - ((r.height / 2 - pan.y) * nuovo) / zoom;
      zoom = nuovo;
      applica();
    },
    centra,
    aggiorna(v) {
      const cambioContesto = vista?.contesto !== v.contesto;
      vista = v;
      el.classList.toggle('mostra-chi', v.mostraChi);
      rete = costruisciRete(v.lib, v.contesto, v.radice);
      const f = `${firmaRete(rete)}|${v.radice}`;
      if (f !== firma) {
        firma = f;
        for (const x of vivi.values()) x.el.remove();
        vivi.clear();
        for (const n of rete.nodi) {
          const nv = costruisciNodo(n);
          vivi.set(n.key, nv);
          strato.append(nv.el);
        }
      }
      for (const nv of vivi.values()) aggiornaNodo(nv, v.lib, v.scelto === nv.n.key);
      popupAggiorna?.(v.lib);
      disponi();
      if (ancora) {
        const fermo = vivi.get(ancora.key);
        if (fermo) {
          pan = { x: pan.x + ancora.sx - (pan.x + fermo.x * zoom), y: pan.y + ancora.sy - (pan.y + fermo.y * zoom) };
          applica();
        }
      }
      // Il nodo scelto si allarga: se esce dalla mappa, la mappa scivola quel tanto che basta.
      const sv = v.scelto ? vivi.get(v.scelto) : undefined;
      if (sv && ancora) {
        const r = el.getBoundingClientRect();
        const destra = pan.x + (sv.x + sv.el.offsetWidth) * zoom;
        const sinistra = pan.x + sv.x * zoom;
        const fuori = destra - (r.width - 12);
        if (fuori > 0) pan = { ...pan, x: pan.x - Math.min(fuori, Math.max(0, sinistra - 12)) };
        const sotto = pan.y + (sv.y + sv.el.offsetHeight) * zoom - (r.height - 12);
        const sopra = pan.y + sv.y * zoom;
        if (sotto > 0) pan = { ...pan, y: pan.y - Math.min(sotto, Math.max(0, sopra - 12)) };
        applica();
      }
      disegnaFili();
      cancelAnimationFrame(rafMini);
      rafMini = requestAnimationFrame(() => aggiornaMiniature());
      if (cambioContesto || adattata !== v.contesto) {
        adattata = v.contesto;
        requestAnimationFrame(() => requestAnimationFrame(() => tutta()));
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Azioni sulla libreria (senza schermo)
// ---------------------------------------------------------------------------

import { tutteLeRighe } from '../../prove/modello';
const righeDiTutto = (lib: Libreria, id: string): Riga[] => tutteLeRighe(lib, id);

/** Un nome di regola libero dentro un oggetto. */
function nomeRegolaLibero(def: G.Oggetto, base: string): string {
  const presi = new Set([...def.regole.map((r) => r.nome), ...def.parti.map((p) => p.id)]);
  let n = base;
  for (let k = 2; presi.has(n); k++) n = `${base} ${k}`;
  return n;
}

/**
 * Attacca `cosa` alle aperture `etichetta` del nodo `da`, con una regola nuova nel contesto.
 * Su se stesso: la regola si ripete su ciò che ha appena attaccato (una catena A → A → A, 1:1).
 */
export function attacca(lib: Libreria, ctx: string, da: NodoRete, etichetta: string, cosa: string, suSeStesso: boolean, angolo?: number): { lib: Libreria; nome: string } | null {
  const def = lib[ctx];
  if (!def || def.tipo !== 'oggetto' || !lib[cosa]) return null;
  const parte = da.parte ?? (da.tipo === 'gruppo' && da.sorgente ? da.sorgente.split(':')[1] : da.regola);
  const nome = nomeRegolaLibero(def, suSeStesso ? `${(lib[cosa].nome || cosa).toLowerCase()} su se stesso` : (lib[cosa].nome || cosa).toLowerCase());
  // Su se stesso: la regola si ripete su ciò che ha appena attaccato (volte), sempre 1:1.
  const regola: G.Regola = { nome, dove: { parte, etichetta }, cosa, ...(suSeStesso ? { volte: 3 } : {}), ...(angolo !== undefined ? { come: { angolo } } : {}) };
  const pulite = [...def.regole, regola];
  return { lib: { ...lib, [ctx]: { ...def, regole: pulite } }, nome };
}

/** B = A + A: un oggetto nuovo con A come parte e A attaccato alle aperture `etichetta`, 1:1. */
export function oggettoSuSeStesso(lib: Libreria, ctx: string, _da: NodoRete, etichetta: string): { lib: Libreria; id: string } | null {
  if (!lib[ctx]) return null;
  const id = nomeLibero(lib, `${lib[ctx].nome} + ${lib[ctx].nome}`);
  const b: G.Oggetto = {
    tipo: 'oggetto',
    nome: id,
    parti: [{ id: 'a', oggetto: ctx }],
    regole: [{ nome: 'su se stesso', dove: { parte: 'a', etichetta }, cosa: ctx }],
  };
  return { lib: { ...lib, [id]: b }, id };
}

/** Cambia nome a una regola e a chi la chiama (le regole che partono da ciò che attacca). */
export function rinominaRegola(lib: Libreria, ctx: string, vecchio: string, nuovo: string): Libreria {
  const def = lib[ctx];
  if (!def || def.tipo !== 'oggetto' || def.regole.some((r) => r.nome === nuovo)) return lib;
  const regole = def.regole.map((r) => ({
    ...r,
    nome: r.nome === vecchio ? nuovo : r.nome,
    dove: r.dove.parte === vecchio ? { ...r.dove, parte: nuovo } : r.dove,
  }));
  return { ...lib, [ctx]: { ...def, regole } };
}
