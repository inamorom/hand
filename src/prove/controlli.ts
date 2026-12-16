/**
 * Dal descrittore `Campo` all'elemento sullo schermo. Le tre interfacce usano
 * tutte questa fabbrica: cambiano dove mettono i controlli, non cosa sono.
 */

import { PROVENANCE_MAP } from '../studio/provenance';
import type { FeatureProvenanceId, ObjectLibrary } from '../core';
import type { Campo, ValoreCampo } from './campi';
import type { Store } from './stato';

type Figlio = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | undefined> | null = null,
  ...figli: Figlio[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === false) continue;
      if (k === 'class') el.className = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const f of figli) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f);
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | undefined> = {},
  ...figli: Array<Node | string | null>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined) el.setAttribute(k, String(v));
  }
  for (const f of figli) if (f !== null) el.append(f);
  return el;
}

/** Marca un elemento per il color-code (stessi colori e sigle dello Studio). */
export function marcaProv(el: Element, prov: FeatureProvenanceId, perche: string): void {
  const spec = PROVENANCE_MAP[prov];
  el.setAttribute('data-prov', prov);
  el.setAttribute('data-prov-badge', spec.badge);
  el.setAttribute('data-prov-reason', `${spec.label}. ${perche}`);
}

export interface Controllo {
  el: HTMLElement;
  /** Rilegge il valore dalla libreria (non tocca il campo che si sta scrivendo). */
  aggiorna(lib: ObjectLibrary): void;
}

export interface OpzioniControllo {
  /** Senza cursore: solo la casella. */
  compatto?: boolean;
  /** Nasconde l'etichetta (resta come tooltip). */
  senzaEtichetta?: boolean;
  /** Opzioni calcolate dalla libreria per le scelte che dipendono da essa. */
  opzioni?: (lib: ObjectLibrary) => Array<{ v: string; t: string }>;
}

function fmt(v: number, passo = 0.1): string {
  const dec = passo >= 1 ? 0 : passo >= 0.1 ? 1 : 2;
  return String(Number(v.toFixed(dec)));
}

export function controllo(campo: Campo, store: Store, opts: OpzioniControllo = {}): Controllo {
  const scrivi = (v: ValoreCampo) => store.modifica((lib) => campo.scrivi(lib, v), campo.id);
  const etichetta = h('span', { class: 'campo-nome' }, campo.etichetta);
  const el = h('label', { class: `campo tipo-${campo.tipo}`, title: campo.aiuto });
  marcaProv(el, campo.prov, campo.perche);
  if (!opts.senzaEtichetta) el.append(etichetta);
  let aggiorna: (lib: ObjectLibrary) => void;

  if (campo.tipo === 'numero') {
    const passo = campo.passo ?? 0.1;
    const box = h('input', {
      type: 'number',
      class: 'campo-num',
      min: campo.min,
      max: campo.max,
      step: passo,
      'aria-label': campo.etichetta,
    });
    const cursore = opts.compatto
      ? null
      : h('input', {
          type: 'range',
          class: 'campo-range',
          min: campo.min,
          max: campo.max,
          step: passo,
          'aria-label': campo.etichetta,
        });
    box.addEventListener('input', () => {
      if (box.value === '' || !Number.isFinite(Number(box.value))) return;
      scrivi(Number(box.value));
    });
    cursore?.addEventListener('input', () => scrivi(Number(cursore.value)));
    if (cursore) el.append(cursore);
    el.append(box);
    if (campo.unita) el.append(h('span', { class: 'campo-unita' }, campo.unita));
    aggiorna = (lib) => {
      const v = Number(campo.leggi(lib));
      if (document.activeElement !== box) box.value = fmt(v, passo);
      if (cursore && document.activeElement !== cursore) cursore.value = String(v);
    };
  } else if (campo.tipo === 'scelta') {
    const sel = h('select', { class: 'campo-sel', 'aria-label': campo.etichetta });
    let chiaveOpzioni = '';
    const riempi = (lib: ObjectLibrary) => {
      const opzioni = opts.opzioni ? opts.opzioni(lib) : (campo.opzioni ?? []);
      const chiave = JSON.stringify(opzioni);
      if (chiave === chiaveOpzioni) return;
      chiaveOpzioni = chiave;
      sel.replaceChildren(...opzioni.map((o) => h('option', { value: o.v }, o.t)));
    };
    sel.addEventListener('change', () => scrivi(sel.value));
    el.append(sel);
    aggiorna = (lib) => {
      riempi(lib);
      sel.value = String(campo.leggi(lib));
    };
  } else if (campo.tipo === 'si-no') {
    const box = h('input', { type: 'checkbox', class: 'campo-check', 'aria-label': campo.etichetta });
    box.addEventListener('change', () => scrivi(box.checked));
    el.prepend(box);
    aggiorna = (lib) => {
      box.checked = Boolean(campo.leggi(lib));
    };
  } else {
    const box = h('input', { type: 'text', class: 'campo-testo', 'aria-label': campo.etichetta, spellcheck: 'false' });
    box.addEventListener('input', () => scrivi(box.value));
    el.append(box);
    aggiorna = (lib) => {
      if (document.activeElement !== box) box.value = String(campo.leggi(lib));
    };
  }

  const tutto = (lib: ObjectLibrary) => {
    const vis = campo.visibile ? campo.visibile(lib) : true;
    el.hidden = !vis;
    aggiorna(lib);
  };
  tutto(store.get().libreria);
  return { el, aggiorna: tutto };
}

/** Raccoglie le funzioni di aggiornamento di un pannello. */
export class Rinfresco {
  private fns: Array<(lib: ObjectLibrary) => void> = [];
  aggiungi(c: Controllo | ((lib: ObjectLibrary) => void)): void {
    this.fns.push(typeof c === 'function' ? c : c.aggiorna);
  }
  esegui(lib: ObjectLibrary): void {
    for (const fn of this.fns) fn(lib);
  }
  svuota(): void {
    this.fns = [];
  }
}

/** Vero se chi usa la pagina sta scrivendo o trascinando dentro `contenitore`. */
export function staModificando(contenitore: Element): boolean {
  const a = document.activeElement;
  if (!a || !contenitore.contains(a)) return false;
  return a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA';
}

export function bottone(testo: string, onClick: () => void, classe = '', titolo = ''): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `btn ${classe}`.trim(), title: titolo || undefined }, testo);
  b.addEventListener('click', onClick);
  return b;
}
