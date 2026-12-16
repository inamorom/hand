/**
 * I controlli delle interfacce di prova, descritti una volta sola.
 *
 * Le tre interfacce (clic diretto, blocchi, nodi) non hanno controlli propri:
 * leggono tutte questo elenco e lo dispongono a modo loro. Così "in tutte e
 * tre si arriva agli stessi controlli" è vero per costruzione, e il color-code
 * (chi ha voluto ogni controllo, e perché) è lo stesso ovunque.
 *
 * Etichette in italiano semplice; il termine tecnico sta nell'aiuto.
 */

import {
  createDefaultVariationParams,
  DEFAULT_SIDE_SCALE_VARIATION,
  describeRing,
  renameObject,
  updateLine,
  updateRule,
  withRing,
  type CompositeAttachmentRule,
  type ConnectionObjectCandidate,
  type ConnectionObjectChoice,
  type Continuity,
  type FeatureProvenanceId,
  type InstanceVariationParams,
  type ObjectLibrary,
  type ParityFilter,
  type VariationMode,
  type VariationSpec,
} from '../core';

export type ValoreCampo = number | string | boolean;

export interface Campo {
  id: string;
  etichetta: string;
  /** Spiegazione in una riga, con il termine tecnico tra parentesi. */
  aiuto: string;
  prov: FeatureProvenanceId;
  /** Perché esiste questo controllo (messaggio di Gio o proposta dell'agente). */
  perche: string;
  tipo: 'numero' | 'scelta' | 'si-no' | 'testo';
  min?: number;
  max?: number;
  passo?: number;
  unita?: string;
  opzioni?: Array<{ v: string; t: string }>;
  leggi(lib: ObjectLibrary): ValoreCampo;
  scrivi(lib: ObjectLibrary, v: ValoreCampo): ObjectLibrary;
  visibile?(lib: ObjectLibrary): boolean;
}

const num = (v: ValoreCampo, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// ---------------------------------------------------------------------------
// Oggetto
// ---------------------------------------------------------------------------

export function campoNome(objectId: string): Campo {
  return {
    id: `${objectId}/nome`,
    etichetta: 'Nome',
    aiuto: 'Il nome che dai tu a questo oggetto.',
    prov: 'user-explicit',
    perche: '#50: "an instance of A can be connected to another A and they can be called B".',
    tipo: 'testo',
    leggi: (lib) => lib[objectId]?.name ?? '',
    scrivi: (lib, v) => renameObject(lib, objectId, String(v)),
  };
}

// ---------------------------------------------------------------------------
// Linea
// ---------------------------------------------------------------------------

export function campiLinea(objectId: string): Campo[] {
  return [
    {
      id: `${objectId}/punti-lungo`,
      etichetta: 'Punti lungo la linea',
      aiuto: 'Punti numerati messi lungo la linea senza cambiarne la forma: diventano aperture a cui attaccare altro.',
      prov: 'user-explicit',
      perche: '#4: "I will divide the line in 10 points without changing the geometry".',
      tipo: 'numero',
      min: 0,
      max: 24,
      passo: 1,
      leggi: (lib) => {
        const d = lib[objectId];
        return d?.kind === 'primitive' ? d.divisionCount : 0;
      },
      scrivi: (lib, v) =>
        updateLine(lib, objectId, (l) => ({
          ...l,
          divisionCount: Math.max(0, Math.min(24, Math.round(num(v)))),
          stationSidePattern: 'center',
        })),
    },
  ];
}

interface VoceVariazione {
  chiave: keyof InstanceVariationParams;
  etichetta: string;
  aiuto: string;
  unita: string;
  maxBase: number;
  minBase: number;
  maxRange: number;
  passo: number;
  prov: FeatureProvenanceId;
  perche: string;
}

export const VOCI_VARIAZIONE: VoceVariazione[] = [
  {
    chiave: 'lengthScale',
    etichetta: 'Lunghezza',
    aiuto: 'Quanto è lunga ogni copia rispetto alla linea disegnata (1 = uguale).',
    unita: '×',
    minBase: 0.2,
    maxBase: 3,
    maxRange: 1,
    passo: 0.05,
    prov: 'user-explicit',
    perche: '#50: "other general parameters that can change" tra un\'istanza e l\'altra.',
  },
  {
    chiave: 'bendDeg',
    etichetta: 'Piega',
    aiuto: 'Quanto si incurva ogni copia, in gradi.',
    unita: '°',
    minBase: -180,
    maxBase: 180,
    maxRange: 180,
    passo: 1,
    prov: 'user-explicit',
    perche: '#50: "other general parameters that can change" tra un\'istanza e l\'altra.',
  },
  {
    chiave: 'sideScale',
    etichetta: 'Di lato',
    aiuto: 'Quanto si allarga la curva di lato rispetto alla linea disegnata: 1 = uguale, 0 = dritta, sotto zero = specchiata dall’altra parte. La partenza non cambia direzione.',
    unita: '×',
    minBase: -3,
    maxBase: 3,
    maxRange: 3,
    passo: 0.05,
    prov: 'parametric-hypothesis',
    perche: 'Proposta dopo il confronto con la foto 23.14, dove i viticci piegano da tutte e due le parti. È uno dei parametri che cambiano tra un’istanza e l’altra (#50), ma questo l’ha scelto l’agente.',
  },
  {
    chiave: 'controlPointWobbleMm',
    etichetta: 'Tremolio dei punti',
    aiuto: 'Di quanto si spostano i punti di controllo in ogni copia; gli attacchi restano fermi.',
    unita: 'mm',
    minBase: 0,
    maxBase: 12,
    maxRange: 12,
    passo: 0.1,
    prov: 'user-explicit',
    perche: '#50: "a wobble of the points that define the curve".',
  },
  {
    chiave: 'widthScale',
    etichetta: 'Spessore',
    aiuto: 'Quanto è spessa ogni copia rispetto alla linea disegnata (1 = uguale).',
    unita: '×',
    minBase: 0.25,
    maxBase: 2.4,
    maxRange: 1,
    passo: 0.05,
    prov: 'user-explicit',
    perche: '#50: "other general parameters that can change" tra un\'istanza e l\'altra; #26: lo spessore lungo la linea.',
  },
  {
    chiave: 'scale',
    etichetta: 'Grandezza',
    aiuto: 'Scala di ogni copia. Di partenza è sempre 1:1: ripetere un oggetto non lo rimpicciolisce.',
    unita: '×',
    minBase: 0.2,
    maxBase: 3,
    maxRange: 1,
    passo: 0.05,
    prov: 'user-explicit',
    perche: '#50: "why after repetitions the same object gets smaller?". Si cambia solo se lo decidi tu.',
  },
];

const MODI_VARIAZIONE: Array<{ v: VariationMode; t: string }> = [
  { v: 'fixed', t: 'uguale per tutte' },
  { v: 'random', t: 'a caso' },
  { v: 'progression', t: 'un po’ di più a ogni copia' },
];

/** Dove sta la variazione: sulla linea stessa oppure su una regola (vale per ciò che la regola attacca). */
export type DoveVariazione =
  | { tipo: 'oggetto'; objectId: string }
  | { tipo: 'regola'; objectId: string; ruleId: string };

function leggiVariazione(
  lib: ObjectLibrary,
  dove: DoveVariazione,
  chiave: keyof InstanceVariationParams,
): VariationSpec {
  const def = lib[dove.objectId];
  // "Di lato" è facoltativa nel motore: se manca, vale 1 (nessun cambiamento).
  const base: Required<InstanceVariationParams> = {
    ...createDefaultVariationParams(),
    sideScale: { ...DEFAULT_SIDE_SCALE_VARIATION },
  };
  if (!def) return base[chiave];
  if (dove.tipo === 'oggetto') return def.variation?.[chiave] ?? base[chiave];
  if (def.kind !== 'composite') return base[chiave];
  const rule = def.rules.find((r) => r.id === dove.ruleId);
  return rule?.variation?.[chiave] ?? base[chiave];
}

function scriviVariazione(
  lib: ObjectLibrary,
  dove: DoveVariazione,
  chiave: keyof InstanceVariationParams,
  change: (v: VariationSpec) => VariationSpec,
): ObjectLibrary {
  const def = lib[dove.objectId];
  if (!def) return lib;
  const next = change({ ...leggiVariazione(lib, dove, chiave) });
  if (dove.tipo === 'oggetto') {
    return { ...lib, [dove.objectId]: { ...def, variation: { ...def.variation, [chiave]: next } } };
  }
  return updateRule(lib, dove.objectId, dove.ruleId, (r) => ({
    ...r,
    variation: { ...(r.variation ?? {}), [chiave]: next },
  }));
}

/** Tre controlli per ogni voce: come cambia, valore, di quanto cambia. */
export function campiVariazione(dove: DoveVariazione): Array<{ voce: VoceVariazione; campi: Campo[] }> {
  const pid = dove.tipo === 'oggetto' ? dove.objectId : `${dove.objectId}/${dove.ruleId}`;
  return VOCI_VARIAZIONE.map((voce) => {
    const modo = (lib: ObjectLibrary) => leggiVariazione(lib, dove, voce.chiave).mode;
    const campi: Campo[] = [
      {
        id: `${pid}/var/${voce.chiave}/modo`,
        etichetta: voce.etichetta,
        aiuto: `${voce.aiuto} Scegli se è uguale per tutte le copie, a caso, o se cresce a ogni copia.`,
        prov: voce.prov,
        perche: voce.perche,
        tipo: 'scelta',
        opzioni: MODI_VARIAZIONE,
        leggi: modo,
        scrivi: (lib, v) =>
          scriviVariazione(lib, dove, voce.chiave, (s) => ({
            ...s,
            mode: v as VariationMode,
            range: s.range ?? voce.maxRange / 4,
            step: s.step ?? voce.passo * 2,
          })),
      },
      {
        id: `${pid}/var/${voce.chiave}/base`,
        etichetta: 'valore',
        aiuto: `Il valore di partenza (${voce.unita}).`,
        prov: voce.prov,
        perche: voce.perche,
        tipo: 'numero',
        min: voce.minBase,
        max: voce.maxBase,
        passo: voce.passo,
        unita: voce.unita,
        leggi: (lib) => leggiVariazione(lib, dove, voce.chiave).base,
        scrivi: (lib, v) => scriviVariazione(lib, dove, voce.chiave, (s) => ({ ...s, base: num(v, s.base) })),
      },
      {
        id: `${pid}/var/${voce.chiave}/quanto`,
        etichetta: '±',
        aiuto: 'Di quanto può cambiare da una copia all’altra.',
        prov: voce.prov,
        perche: voce.perche,
        tipo: 'numero',
        min: 0,
        max: voce.maxRange,
        passo: voce.passo,
        unita: voce.unita,
        visibile: (lib) => modo(lib) !== 'fixed',
        leggi: (lib) => {
          const s = leggiVariazione(lib, dove, voce.chiave);
          return s.mode === 'progression' ? (s.step ?? 0) : (s.range ?? 0);
        },
        scrivi: (lib, v) =>
          scriviVariazione(lib, dove, voce.chiave, (s) =>
            s.mode === 'progression' ? { ...s, step: num(v) } : { ...s, range: Math.max(0, num(v)) },
          ),
      },
    ];
    return { voce, campi };
  });
}

// ---------------------------------------------------------------------------
// Corona di aperture
// ---------------------------------------------------------------------------

/** Le etichette delle aperture "a corona" presenti su una linea. */
export function etichetteCorona(lib: ObjectLibrary, objectId: string): string[] {
  const def = lib[objectId];
  if (!def || def.kind !== 'primitive') return [];
  const tags = new Set<string>();
  for (const o of def.customOpenings ?? []) for (const t of o.tags ?? []) tags.add(t);
  return [...tags];
}

export function campiCorona(objectId: string, tag: string): Campo[] {
  const info = (lib: ObjectLibrary) => {
    const d = lib[objectId];
    return d?.kind === 'primitive' ? describeRing(d, tag) : null;
  };
  const scrivi = (lib: ObjectLibrary, patch: Partial<ReturnType<typeof describeRing>>) =>
    updateLine(lib, objectId, (l) => {
      const cur = describeRing(l, tag);
      const prima = (l.customOpenings ?? []).find((o) => o.tags?.includes(tag));
      const next = { ...cur, ...patch };
      return withRing(l, {
        tag,
        count: next.count,
        startDeg: next.startDeg,
        sweepDeg: next.sweepDeg,
        radiusMm: next.radiusMm,
        center: next.center,
        continuity: prima?.continuity ?? 'G1',
        penUp: prima?.penUp ?? false,
      });
    });
  return [
    {
      id: `${objectId}/corona/${tag}/quante`,
      etichetta: 'Quante aperture',
      aiuto: 'Quante aperture numerate ci sono attorno al punto.',
      prov: 'user-explicit',
      perche: '#50: "object A has 5 openings" con metadati.',
      tipo: 'numero',
      min: 0,
      max: 60,
      passo: 1,
      leggi: (lib) => info(lib)?.count ?? 0,
      scrivi: (lib, v) => scrivi(lib, { count: Math.max(0, Math.min(60, Math.round(num(v)))) }),
    },
    {
      id: `${objectId}/corona/${tag}/ventaglio`,
      etichetta: 'Ventaglio',
      aiuto: 'Quanta parte del giro occupano le aperture (360° = tutto il giro).',
      prov: 'parametric-hypothesis',
      perche: 'Ipotesi: nelle foto ci sono sia corone complete (anemone) sia ventagli (i tre baffi di 23.15).',
      tipo: 'numero',
      min: 10,
      max: 360,
      passo: 5,
      unita: '°',
      leggi: (lib) => info(lib)?.sweepDeg ?? 360,
      scrivi: (lib, v) => scrivi(lib, { sweepDeg: Math.max(1, Math.min(360, num(v, 360))) }),
    },
    {
      id: `${objectId}/corona/${tag}/inizio`,
      etichetta: 'Direzione della prima',
      aiuto: 'Verso dove guarda l’apertura numero 1 (0° = a destra, in senso antiorario).',
      prov: 'parametric-hypothesis',
      perche: 'Ipotesi: serve per orientare un ventaglio; decide anche quali aperture sono pari e dispari.',
      tipo: 'numero',
      min: -180,
      max: 180,
      passo: 1,
      unita: '°',
      leggi: (lib) => info(lib)?.startDeg ?? 0,
      scrivi: (lib, v) => scrivi(lib, { startDeg: num(v) }),
    },
    {
      id: `${objectId}/corona/${tag}/raggio`,
      etichetta: 'Distanza dal centro',
      aiuto: 'Quanto stanno lontane le aperture dal punto (0 = tutte nel punto).',
      prov: 'parametric-hypothesis',
      perche: 'Ipotesi: alternativa allo stacco di penna per lasciare un anello vuoto attorno al puntino.',
      tipo: 'numero',
      min: 0,
      max: 20,
      passo: 0.1,
      unita: 'mm',
      leggi: (lib) => info(lib)?.radiusMm ?? 0,
      scrivi: (lib, v) => scrivi(lib, { radiusMm: Math.max(0, num(v)) }),
    },
  ];
}

// ---------------------------------------------------------------------------
// Regola e giunto
// ---------------------------------------------------------------------------

export function leggiRegola(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
): CompositeAttachmentRule | null {
  const def = lib[objectId];
  if (!def || def.kind !== 'composite') return null;
  return def.rules.find((r) => r.id === ruleId) ?? null;
}

/** L'oggetto su cui la regola cerca le aperture. */
export function bersaglioRegola(lib: ObjectLibrary, objectId: string, ruleId: string): string | null {
  const def = lib[objectId];
  const rule = leggiRegola(lib, objectId, ruleId);
  if (!def || def.kind !== 'composite' || !rule) return null;
  const node = def.nodes.find((n) => n.id === rule.targetNodeId) ?? def.nodes[0];
  return node?.objectId ?? null;
}

/** Le etichette che esistono sulle aperture di un oggetto (per scegliere "solo quelle con..."). */
export function etichetteAperture(lib: ObjectLibrary, objectId: string | null): string[] {
  const def = objectId ? lib[objectId] : undefined;
  if (!def || def.kind !== 'primitive') return [];
  const tags = new Set<string>();
  if (def.divisionCount > 0) def.stationTags.forEach((t) => tags.add(t));
  if (def.includeEntryOpening) def.entryTags.forEach((t) => tags.add(t));
  if (def.includeExitOpening) def.exitTags.forEach((t) => tags.add(t));
  for (const o of def.customOpenings ?? []) for (const t of o.tags ?? []) tags.add(t);
  return [...tags];
}

const NOMI_ETICHETTE: Record<string, string> = {
  station: 'punti lungo la linea',
  entry: 'inizio della linea',
  exit: 'fine della linea',
  endpoint: 'i due estremi',
};

export function nomeEtichetta(tag: string): string {
  return NOMI_ETICHETTE[tag] ?? tag;
}

const CONTINUITA: Array<{ v: Continuity; t: string }> = [
  { v: 'G0', t: 'a spigolo' },
  { v: 'G1', t: 'liscio' },
  { v: 'C1', t: 'liscio, stessa velocità' },
  { v: 'G2', t: 'liscio, stessa curvatura' },
];

export function campiRegolaDove(objectId: string, ruleId: string): Campo[] {
  const rule = (lib: ObjectLibrary) => leggiRegola(lib, objectId, ruleId);
  const cambia = (lib: ObjectLibrary, fn: (r: CompositeAttachmentRule) => CompositeAttachmentRule) =>
    updateRule(lib, objectId, ruleId, fn);
  return [
    {
      id: `${objectId}/${ruleId}/etichetta`,
      etichetta: 'Aperture',
      aiuto: 'A quali aperture si attacca: tutte, oppure solo quelle con una certa etichetta.',
      prov: 'user-explicit',
      perche: '#50: le aperture hanno metadati e le regole li leggono.',
      tipo: 'scelta',
      // Le opzioni dipendono dalla libreria: le riempie chi disegna il controllo (opzioniEtichetta).
      opzioni: [],
      leggi: (lib) => rule(lib)?.selector.requiredTags?.[0] ?? '',
      scrivi: (lib, v) =>
        cambia(lib, (r) => ({
          ...r,
          selector: { ...r.selector, requiredTags: v ? [String(v)] : [] },
        })),
    },
    {
      id: `${objectId}/${ruleId}/parita`,
      etichetta: 'Quali',
      aiuto: 'Tutte le aperture, solo quelle con numero pari o solo quelle con numero dispari.',
      prov: 'user-explicit',
      perche: '#50: "must connect only to even numbered openings".',
      tipo: 'scelta',
      opzioni: [
        { v: 'any', t: 'tutte' },
        { v: 'even', t: 'solo le pari' },
        { v: 'odd', t: 'solo le dispari' },
      ],
      leggi: (lib) => rule(lib)?.selector.parity ?? 'any',
      scrivi: (lib, v) => cambia(lib, (r) => ({ ...r, selector: { ...r.selector, parity: v as ParityFilter } })),
    },
    {
      id: `${objectId}/${ruleId}/verso`,
      etichetta: 'Attacca per',
      aiuto: 'Quale estremo dell’oggetto attaccato tocca l’apertura: il suo inizio o la sua fine.',
      prov: 'user-explicit',
      perche: '#50: "object C has a rule that at the end he must connect only to even numbered openings": conta quale estremo si collega.',
      tipo: 'scelta',
      opzioni: [
        { v: 'entry', t: 'il suo inizio' },
        { v: 'exit', t: 'la sua fine' },
      ],
      leggi: (lib) => rule(lib)?.sourceOpeningRole ?? rule(lib)?.selector.sourceOpeningRole ?? 'entry',
      scrivi: (lib, v) =>
        cambia(lib, (r) => ({
          ...r,
          sourceOpeningRole: v as 'entry' | 'exit',
          selector: { ...r.selector, sourceOpeningRole: v as 'entry' | 'exit' },
        })),
    },
  ];
}

/** Le opzioni del controllo "Aperture" di una regola, lette dalla libreria. */
export function opzioniEtichetta(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
): Array<{ v: string; t: string }> {
  const tags = etichetteAperture(lib, bersaglioRegola(lib, objectId, ruleId));
  const cur = leggiRegola(lib, objectId, ruleId)?.selector.requiredTags?.[0];
  if (cur && !tags.includes(cur)) tags.push(cur);
  return [{ v: '', t: 'tutte le aperture' }, ...tags.map((t) => ({ v: t, t: nomeEtichetta(t) }))];
}

export function campiGiunto(objectId: string, ruleId: string): Campo[] {
  const rule = (lib: ObjectLibrary) => leggiRegola(lib, objectId, ruleId);
  const cambia = (lib: ObjectLibrary, fn: (r: CompositeAttachmentRule) => CompositeAttachmentRule) =>
    updateRule(lib, objectId, ruleId, fn);
  return [
    {
      id: `${objectId}/${ruleId}/continuita`,
      etichetta: 'Giunto',
      aiuto: 'Come si incontrano le due linee: a spigolo (G0), liscio (G1), liscio con la stessa velocità (C1) o con la stessa curvatura (G2).',
      prov: 'user-explicit',
      perche: '#2, #4: regole per il giunto e controllo della continuità "between what\'s happening behind and after".',
      tipo: 'scelta',
      opzioni: CONTINUITA,
      leggi: (lib) => rule(lib)?.continuity ?? 'G1',
      scrivi: (lib, v) => cambia(lib, (r) => ({ ...r, continuity: v as Continuity })),
    },
    {
      id: `${objectId}/${ruleId}/stacco`,
      etichetta: 'Stacco di penna',
      aiuto: 'La penna si alza dal foglio prima di cominciare la linea attaccata.',
      prov: 'user-inherited',
      perche: 'Dalle tue foto (23.14): puntino, penna alzata, poi i viticci.',
      tipo: 'si-no',
      leggi: (lib) => rule(lib)?.penUp ?? false,
      scrivi: (lib, v) => cambia(lib, (r) => ({ ...r, penUp: Boolean(v) })),
    },
    {
      id: `${objectId}/${ruleId}/distanza`,
      etichetta: 'Spazio vuoto',
      aiuto: 'Quanto foglio bianco resta tra l’apertura e l’inizio della linea attaccata.',
      prov: 'user-inherited',
      perche: 'Dalle tue foto (23.14): l’anello vuoto di 2–3 mm attorno al puntino.',
      tipo: 'numero',
      min: 0,
      max: 15,
      passo: 0.1,
      unita: 'mm',
      leggi: (lib) => rule(lib)?.gapMm ?? 0,
      scrivi: (lib, v) => cambia(lib, (r) => ({ ...r, gapMm: Math.max(0, num(v)) })),
    },
    {
      id: `${objectId}/${ruleId}/angolo`,
      etichetta: 'Angolo',
      aiuto: 'Di quanto ruota la linea attaccata rispetto alla direzione dell’apertura.',
      prov: 'parametric-hypothesis',
      perche: 'Ipotesi: utile per ventagli e rami che partono di lato.',
      tipo: 'numero',
      min: -180,
      max: 180,
      passo: 1,
      unita: '°',
      leggi: (lib) => rule(lib)?.angleOffsetDeg ?? 0,
      scrivi: (lib, v) => cambia(lib, (r) => ({ ...r, angleOffsetDeg: num(v) })),
    },
  ];
}

// ---------------------------------------------------------------------------
// Scelta dell'oggetto a ogni connessione
// ---------------------------------------------------------------------------

export function leggiScelta(lib: ObjectLibrary, objectId: string, ruleId: string): ConnectionObjectChoice {
  const rule = leggiRegola(lib, objectId, ruleId);
  if (rule?.choice && rule.choice.candidates.length > 0) return rule.choice;
  return {
    mode: 'single',
    candidates: rule?.childObjectId ? [{ objectId: rule.childObjectId, weight: 1 }] : [],
  };
}

export function scriviScelta(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
  change: (c: ConnectionObjectChoice) => ConnectionObjectChoice,
): ObjectLibrary {
  const cur = leggiScelta(lib, objectId, ruleId);
  const next = change({ ...cur, candidates: cur.candidates.map((c) => ({ ...c })) });
  const primo = next.candidates.find((c) => c.objectId !== null)?.objectId ?? undefined;
  return updateRule(lib, objectId, ruleId, (r) => ({
    ...r,
    choice: next,
    ...(primo ? { childObjectId: primo } : {}),
  }));
}

export function campoModoScelta(objectId: string, ruleId: string): Campo {
  return {
    id: `${objectId}/${ruleId}/modo-scelta`,
    etichetta: 'Cosa attaccare',
    aiuto: 'Come si sceglie l’oggetto a ogni apertura: sempre lo stesso, a caso con dei pesi, a turno, oppure secondo la posizione.',
    prov: 'user-explicit',
    perche: '#57: alla connessione la scelta dell’oggetto è parametrica o casuale.',
    tipo: 'scelta',
    opzioni: [
      { v: 'single', t: 'sempre il primo' },
      { v: 'weighted-random', t: 'a caso, con dei pesi' },
      { v: 'cycle', t: 'a turno' },
      { v: 'by-progress', t: 'secondo la posizione' },
    ],
    leggi: (lib) => leggiScelta(lib, objectId, ruleId).mode,
    scrivi: (lib, v) =>
      scriviScelta(lib, objectId, ruleId, (c) => ({ ...c, mode: v as ConnectionObjectChoice['mode'] })),
  };
}

export function campoPeso(objectId: string, ruleId: string, indice: number): Campo {
  return {
    id: `${objectId}/${ruleId}/peso/${indice}`,
    etichetta: 'peso',
    aiuto: 'Quanto spesso viene scelto rispetto agli altri (un peso doppio = scelto il doppio delle volte).',
    prov: 'user-explicit',
    perche: '#57: scelta casuale dell’oggetto alla connessione.',
    tipo: 'numero',
    min: 0,
    max: 20,
    passo: 0.1,
    leggi: (lib) => leggiScelta(lib, objectId, ruleId).candidates[indice]?.weight ?? 0,
    scrivi: (lib, v) =>
      scriviScelta(lib, objectId, ruleId, (c) => ({
        ...c,
        candidates: c.candidates.map((k, i) => (i === indice ? { ...k, weight: Math.max(0, num(v)) } : k)),
      })),
  };
}

export function aggiungiCandidato(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
  candidato: ConnectionObjectCandidate,
): ObjectLibrary {
  return scriviScelta(lib, objectId, ruleId, (c) => ({
    ...c,
    mode: c.candidates.length >= 1 && c.mode === 'single' ? 'weighted-random' : c.mode,
    candidates: [...c.candidates, candidato],
  }));
}

export function togliCandidato(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
  indice: number,
): ObjectLibrary {
  return scriviScelta(lib, objectId, ruleId, (c) => ({
    ...c,
    candidates: c.candidates.filter((_, i) => i !== indice),
  }));
}

export function cambiaCandidato(
  lib: ObjectLibrary,
  objectId: string,
  ruleId: string,
  indice: number,
  nuovoId: string | null,
): ObjectLibrary {
  return scriviScelta(lib, objectId, ruleId, (c) => ({
    ...c,
    candidates: c.candidates.map((k, i) => (i === indice ? { ...k, objectId: nuovoId } : k)),
  }));
}
