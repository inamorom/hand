/**
 * Gruppi di controlli già composti (variazione, elenco delle scelte, miniature)
 * che le tre interfacce dispongono ognuna a modo suo.
 */

import { evaluateObject, type ObjectLibrary } from '../core';
import { attachmentProblem } from '../core';
import {
  aggiungiCandidato,
  cambiaCandidato,
  campiVariazione,
  campoPeso,
  leggiScelta,
  togliCandidato,
  type DoveVariazione,
} from './campi';
import { bottone, controllo, h, marcaProv, s, type Rinfresco } from './controlli';
import { DEFAULT_SIMPLE_PEN, simplePenPathD } from './penna';
import type { Store } from './stato';
import { ordineOggetti } from './azioni';

/**
 * La stessa libreria e lo stesso oggetto danno la stessa miniatura: si calcola
 * una volta sola per ridisegno, anche se compare in più punti della pagina.
 * La libreria non viene mai modificata sul posto (ogni cambio ne crea una
 * nuova), quindi il ricordo non può restare indietro.
 */
const miniCalcolate = new WeakMap<ObjectLibrary, Map<string, ReturnType<typeof evaluateObject>>>();
function valutaMini(lib: ObjectLibrary, objectId: string): ReturnType<typeof evaluateObject> {
  let perLibreria = miniCalcolate.get(lib);
  if (!perLibreria) {
    perLibreria = new Map();
    miniCalcolate.set(lib, perLibreria);
  }
  let res = perLibreria.get(objectId);
  if (!res) {
    res = evaluateObject(lib, objectId, { seed: 'mini', maxStrokes: 200 });
    perLibreria.set(objectId, res);
  }
  return res;
}

/** Un piccolo disegno di un oggetto, per riconoscerlo a colpo d'occhio. */
export function miniatura(lib: ObjectLibrary, objectId: string, lato = 44): SVGSVGElement {
  const svg = s('svg', { class: 'mini', width: lato, height: lato });
  if (!lib[objectId]) return svg;
  const res = valutaMini(lib, objectId);
  const b = res.boundsMm;
  const m = Math.max(1.5, Math.max(b.width, b.height) * 0.08);
  const lato2 = Math.max(4, Math.max(b.width, b.height) + m * 2);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  svg.setAttribute('viewBox', `${cx - lato2 / 2} ${-(cy + lato2 / 2)} ${lato2} ${lato2}`);
  const penna = { ...DEFAULT_SIMPLE_PEN, widthMm: Math.max(0.35, lato2 / lato * 1.2), taperOutMm: lato2 * 0.15 };
  for (const st of res.strokes) {
    svg.append(s('path', { d: simplePenPathD(st, penna), fill: '#111214' }));
  }
  return svg;
}

/** Le righe "ogni copia cambia": lunghezza, piega, tremolio, spessore, grandezza. */
export function tabellaVariazione(store: Store, dove: DoveVariazione, rin: Rinfresco, compatto = false): HTMLElement {
  const box = h('div', { class: 'variazione' });
  for (const { campi } of campiVariazione(dove)) {
    const [modo, base, quanto] = campi.map((c, i) =>
      controllo(c, store, { compatto: compatto || i > 0, senzaEtichetta: false }),
    );
    rin.aggiungi(modo);
    rin.aggiungi(base);
    rin.aggiungi(quanto);
    box.append(h('div', { class: 'variazione-riga' }, modo.el, base.el, quanto.el));
  }
  return box;
}

export interface OpzioniCandidati {
  /** Chiamata dopo un cambio di struttura (aggiunta o rimozione). */
  dopo?: () => void;
}

/**
 * L'elenco "cosa si può attaccare": per ogni voce l'oggetto (o "niente") e il
 * suo peso. Una scelta che creerebbe un giro senza fine resta in rosso con il
 * suo motivo: non viene corretta di nascosto.
 */
export function elencoCandidati(
  store: Store,
  objectId: string,
  ruleId: string,
  rin: Rinfresco,
  opts: OpzioniCandidati = {},
): HTMLElement {
  const box = h('div', { class: 'candidati' });
  marcaProv(box, 'user-explicit', '#57: "i also want the choiche at the connection to be parametric i can be able to choose randomly what object".');
  const lib0 = store.get().libreria;
  const scelta = leggiScelta(lib0, objectId, ruleId);
  scelta.candidates.forEach((cand, i) => {
    const sel = h('select', { class: 'campo-sel', 'aria-label': 'Oggetto da attaccare' });
    const riempi = (lib: ObjectLibrary) => {
      sel.replaceChildren(
        h('option', { value: '' }, 'niente (lascia vuota)'),
        ...ordineOggetti(lib).map((id) => h('option', { value: id }, lib[id].name)),
      );
      const cur = leggiScelta(lib, objectId, ruleId).candidates[i];
      sel.value = cur?.objectId ?? '';
    };
    sel.addEventListener('change', () => {
      store.modifica((lib) => cambiaCandidato(lib, objectId, ruleId, i, sel.value || null));
    });
    const peso = controllo(campoPeso(objectId, ruleId, i), store, { compatto: true });
    const errore = h('div', { class: 'errore' });
    const riga = h('div', { class: 'candidato' },
      h('span', { class: 'candidato-mini' }),
      sel,
      peso.el,
      bottone('✕', () => {
        store.modifica((lib) => togliCandidato(lib, objectId, ruleId, i));
        opts.dopo?.();
      }, 'btn-mini', 'Togli questa voce'),
      errore);
    rin.aggiungi((lib) => {
      if (document.activeElement !== sel) riempi(lib);
      const cur = leggiScelta(lib, objectId, ruleId).candidates[i];
      const problema = attachmentProblem(lib, objectId, cur?.objectId ?? null);
      errore.textContent = problema ?? '';
      riga.classList.toggle('non-valido', !!problema);
      const mini = riga.querySelector('.candidato-mini') as HTMLElement;
      mini.replaceChildren(cur?.objectId && lib[cur.objectId] ? miniatura(lib, cur.objectId, 26) : h('span', { class: 'niente' }, '∅'));
    });
    rin.aggiungi(peso);
    // Il peso conta solo quando la scelta è a caso: altrimenti non si mostra.
    rin.aggiungi((lib) => {
      if (leggiScelta(lib, objectId, ruleId).mode !== 'weighted-random') peso.el.hidden = true;
    });
    void cand;
    box.append(riga);
  });
  const niente = bottone('＋ niente', () => {
    store.modifica((l) => aggiungiCandidato(l, objectId, ruleId, { objectId: null, weight: 1 }));
    opts.dopo?.();
  }, 'btn-mini', 'Ogni tanto l’apertura resta vuota');
  // Gio ha chiesto la scelta a caso dell'oggetto (#57); lasciare vuota un'apertura è una proposta.
  marcaProv(niente, 'agent-sota-expansion', 'Proposta dell’agente: tra le scelte può esserci anche nessun oggetto, così ogni tanto un’apertura resta vuota. Gio non l’ha chiesto.');
  box.append(
    h('div', { class: 'candidati-azioni' },
      bottone('＋ un altro oggetto', () => {
        const lib = store.get().libreria;
        const primo = ordineOggetti(lib).find((id) => !attachmentProblem(lib, objectId, id)) ?? null;
        store.modifica((l) => aggiungiCandidato(l, objectId, ruleId, { objectId: primo, weight: 1 }));
        opts.dopo?.();
      }, 'btn-mini'),
      niente,
    ),
  );
  rin.esegui(store.get().libreria);
  return box;
}

/** Chiave della struttura della libreria: cambia solo quando serve ricostruire i pannelli. */
export function chiaveStruttura(lib: ObjectLibrary): string {
  return Object.values(lib)
    .map((d) =>
      d.kind === 'primitive'
        ? `${d.id}:l:${[...new Set((d.customOpenings ?? []).flatMap((o) => o.tags ?? []))].join(',')}`
        : `${d.id}:c:${d.nodes.map((n) => n.objectId).join(',')}:${d.rules
            .map((r) => `${r.id}#${r.choice?.candidates.length ?? 1}`)
            .join(',')}`,
    )
    .join('|');
}
