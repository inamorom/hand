/**
 * Le azioni che creano o tolgono oggetti. Come i controlli, sono le stesse per
 * le tre interfacce: cambia solo il gesto con cui si chiamano.
 */

import {
  addLine,
  attachToSelf,
  createCompositeObject,
  freeObjectId,
  type CompositeAttachmentRule,
  type ObjectLibrary,
  type ParityFilter,
  type Vec2,
} from '../core';
import type { Store } from './stato';

export const PUNTI_LINEA_NUOVA: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 4 },
  { x: 20, y: -4 },
  { x: 30, y: 0 },
];

/** Un nome libero tipo "Linea 2", "Oggetto 3". */
export function nomeLibero(lib: ObjectLibrary, base: string): string {
  const nomi = new Set(Object.values(lib).map((d) => d.name));
  let n = 1;
  while (nomi.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function nuovaLinea(store: Store, punti: Vec2[] = PUNTI_LINEA_NUOVA, nome?: string): string {
  let id = '';
  store.modifica((lib) => {
    const r = addLine(lib, { name: nome ?? nomeLibero(lib, 'Linea'), points: punti, pointsAlongLine: 4 });
    id = r.id;
    return r.library;
  });
  store.set({ radice: id, selezione: { tipo: 'oggetto', objectId: id }, mostraAperture: true });
  return id;
}

export function attaccaASeStesso(
  store: Store,
  objectId: string,
  nome?: string,
  parita: ParityFilter = 'any',
): string {
  let id = '';
  store.modifica((lib) => {
    const src = lib[objectId];
    const r = attachToSelf(lib, {
      objectId,
      name: nome ?? nomeLibero(lib, 'Oggetto'),
      parity: parita,
      continuity: 'G1',
    });
    id = r.id;
    void src;
    return r.library;
  });
  store.set({ radice: id, selezione: { tipo: 'regola', objectId: id, ruleId: 'attacco' }, mostraAperture: true });
  return id;
}

/** Un oggetto composto nuovo che parte da un oggetto esistente, senza regole. */
export function nuovoComposto(store: Store, baseId: string, nome?: string): string {
  let id = '';
  store.modifica((lib) => {
    const name = nome ?? nomeLibero(lib, 'Oggetto');
    id = freeObjectId(lib, name);
    return {
      ...lib,
      [id]: createCompositeObject({ id, name, nodes: [{ id: 'primo', objectId: baseId }], rules: [] }),
    };
  });
  store.set({ radice: id, selezione: { tipo: 'oggetto', objectId: id } });
  return id;
}

/** Aggiunge una regola a un oggetto composto: "alle aperture di ... attacca ...". */
export function aggiungiRegola(store: Store, objectId: string, figlioId: string): string {
  let ruleId = '';
  store.modifica((lib) => {
    const def = lib[objectId];
    if (!def || def.kind !== 'composite') return lib;
    let n = def.rules.length + 1;
    while (def.rules.some((r) => r.id === `regola-${n}`)) n++;
    ruleId = `regola-${n}`;
    const rule: CompositeAttachmentRule = {
      id: ruleId,
      label: `Regola ${n}`,
      targetNodeId: def.nodes[0]?.id ?? 'primo',
      childObjectId: figlioId,
      selector: { mode: 'auto-populate', parity: 'any', onlyUnoccupied: true, sourceOpeningRole: 'entry' },
      choice: { mode: 'single', candidates: [{ objectId: figlioId, weight: 1 }] },
      continuity: 'G1',
      penUp: false,
      gapMm: 0,
    };
    return { ...lib, [objectId]: { ...def, rules: [...def.rules, rule] } };
  });
  if (ruleId) store.set({ selezione: { tipo: 'regola', objectId, ruleId } });
  return ruleId;
}

export function togliRegola(store: Store, objectId: string, ruleId: string): void {
  store.modifica((lib) => {
    const def = lib[objectId];
    if (!def || def.kind !== 'composite') return lib;
    return { ...lib, [objectId]: { ...def, rules: def.rules.filter((r) => r.id !== ruleId) } };
  });
  store.set({ selezione: { tipo: 'oggetto', objectId } });
}

/** Cambia l'oggetto da cui parte un composto. */
export function cambiaBase(store: Store, objectId: string, baseId: string): void {
  store.modifica((lib) => {
    const def = lib[objectId];
    if (!def || def.kind !== 'composite' || def.nodes.length === 0) return lib;
    const nodes = def.nodes.map((n, i) => (i === 0 ? { ...n, objectId: baseId } : n));
    return { ...lib, [objectId]: { ...def, nodes } };
  });
}

/** Gli oggetti composti che usano `objectId` (come base o in una regola). */
export function usatoDa(lib: ObjectLibrary, objectId: string): string[] {
  const out: string[] = [];
  for (const def of Object.values(lib)) {
    if (def.kind !== 'composite') continue;
    const inNodi = def.nodes.some((n) => n.objectId === objectId);
    const inRegole = def.rules.some(
      (r) => r.childObjectId === objectId || r.choice?.candidates.some((c) => c.objectId === objectId),
    );
    if (inNodi || inRegole) out.push(def.id);
  }
  return out;
}

/** Toglie un oggetto, solo se nessun altro lo usa. Restituisce il motivo se non si può. */
export function eliminaOggetto(store: Store, objectId: string): string | null {
  const lib = store.get().libreria;
  const usi = usatoDa(lib, objectId).filter((id) => id !== objectId);
  if (usi.length > 0) {
    return `Non si può togliere: lo usa ${usi.map((id) => `"${lib[id].name}"`).join(', ')}.`;
  }
  if (Object.keys(lib).length <= 1) return 'È l’ultimo oggetto rimasto.';
  store.modifica((l) => {
    const { [objectId]: _via, ...resto } = l;
    void _via;
    return resto;
  });
  const s = store.get();
  if (s.radice === objectId || !s.libreria[s.radice]) {
    store.set({ radice: Object.keys(s.libreria)[0], selezione: null });
  } else {
    store.set({ selezione: null });
  }
  return null;
}

/** Gli oggetti che si possono attaccare dentro `compositeId` senza creare un giro. */
export function ordineOggetti(lib: ObjectLibrary): string[] {
  const ids = Object.keys(lib);
  return [...ids.filter((id) => lib[id].kind === 'composite'), ...ids.filter((id) => lib[id].kind === 'primitive')];
}
