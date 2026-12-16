/**
 * Pezzi base (S1) — piccoli costruttori riusabili sopra `objects.ts`.
 *
 * Gio (`INTENTO.md` #1, #2, #4, #50): un disegno è fatto di linee e giunti,
 * con punti lungo la linea, aperture con metadati, oggetti annidabili con un
 * nome e sempre in scala 1:1. Qui non c'è nessun disegno pronto: solo i pezzi
 * che servono per costruirne uno, più le modifiche pure che un'interfaccia
 * (qualsiasi interfaccia) applica a una libreria di oggetti.
 *
 * Tutte le funzioni sono pure: ricevono una libreria e ne restituiscono una
 * nuova, senza toccare l'originale.
 */

import { fitHobbySpline } from './geometry';
import {
  createCompositeObject,
  createPrimitiveObject,
  wouldCreateCycle,
  type CompositeAttachmentRule,
  type CompositeObjectDef,
  type ObjectLibrary,
  type ParityFilter,
  type PrimitiveCustomOpening,
  type PrimitiveObjectDef,
} from './objects';
import type { Continuity, CubicBezier, PenStrategyId, Vec2 } from './types';

export const DEFAULT_PIECE_PEN: PenStrategyId = 's1-fineliner-308';
export const DEFAULT_PIECE_INK = '#111214';

// ---------------------------------------------------------------------------
// Linea
// ---------------------------------------------------------------------------

/** Una linea liscia che passa per i punti dati (spline di Hobby). */
export function lineThroughPoints(points: Vec2[]): CubicBezier[] {
  if (points.length < 2) {
    throw new Error('lineThroughPoints: servono almeno due punti');
  }
  return fitHobbySpline(points.map((p) => ({ x: p.x, y: p.y })));
}

/** I punti per cui passa una spina: l'inizio di ogni tratto più la fine dell'ultimo. */
export function spineThroughPoints(spine: CubicBezier[]): Vec2[] {
  if (spine.length === 0) return [];
  const pts = spine.map((c) => ({ x: c.p0.x, y: c.p0.y }));
  const last = spine[spine.length - 1].p3;
  pts.push({ x: last.x, y: last.y });
  return pts;
}

/** Una spina cortissima: il segno che lascia la penna quando tocca il foglio. */
export function dotSpine(lengthMm = 0.5): CubicBezier[] {
  const h = Math.max(0.05, lengthMm) / 2;
  return [
    {
      p0: { x: -h, y: 0 },
      p1: { x: -h / 3, y: h * 0.4 },
      p2: { x: h / 3, y: -h * 0.4 },
      p3: { x: h, y: 0 },
    },
  ];
}

// ---------------------------------------------------------------------------
// Aperture
// ---------------------------------------------------------------------------

export interface RingOpeningsInput {
  /** Quante aperture. */
  count: number;
  /** Etichetta comune: le regole scelgono le aperture con questa. */
  tag: string;
  /** Centro della corona in coordinate dell'oggetto (default: origine). */
  center?: Vec2;
  /** Direzione della prima apertura, in gradi (0 = verso destra, senso antiorario). */
  startDeg?: number;
  /** Ampiezza del ventaglio in gradi (360 = giro completo). */
  sweepDeg?: number;
  /** Distanza delle aperture dal centro, in mm (0 = tutte nel centro). */
  radiusMm?: number;
  continuity?: Continuity;
  penUp?: boolean;
}

/**
 * Una corona di aperture attorno a un punto: `count` aperture numerate, tutte
 * con la stessa etichetta, che guardano verso l'esterno.
 */
export function ringOpenings(input: RingOpeningsInput): PrimitiveCustomOpening[] {
  const count = Math.max(0, Math.floor(input.count));
  const center = input.center ?? { x: 0, y: 0 };
  const start = ((input.startDeg ?? 0) * Math.PI) / 180;
  const sweepDeg = input.sweepDeg ?? 360;
  const sweep = (sweepDeg * Math.PI) / 180;
  const full = Math.abs(sweepDeg) >= 360 - 1e-9;
  const radius = Math.max(0, input.radiusMm ?? 0);
  const out: PrimitiveCustomOpening[] = [];
  for (let i = 0; i < count; i++) {
    // Giro completo: l'ultima apertura non torna sulla prima.
    const t = full ? i / count : count === 1 ? 0.5 : i / (count - 1);
    const a = start + sweep * t;
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    out.push({
      id: `${input.tag}-${i + 1}`,
      label: `${input.tag} ${i + 1}`,
      role: 'custom',
      tags: [input.tag],
      pos: { x: center.x + dir.x * radius, y: center.y + dir.y * radius },
      tangent: dir,
      continuity: input.continuity ?? 'G1',
      penUp: input.penUp ?? false,
    });
  }
  return out;
}

export interface RingOpeningsInfo {
  count: number;
  startDeg: number;
  sweepDeg: number;
  radiusMm: number;
  center: Vec2;
}

/** Rilegge i parametri di una corona dalle aperture con quell'etichetta. */
export function describeRing(
  prim: PrimitiveObjectDef,
  tag: string,
): RingOpeningsInfo {
  const ops = (prim.customOpenings ?? []).filter((o) => o.tags?.includes(tag));
  if (ops.length === 0) {
    return { count: 0, startDeg: 0, sweepDeg: 360, radiusMm: 0, center: { x: 0, y: 0 } };
  }
  const deg = (o: PrimitiveCustomOpening) =>
    (Math.atan2(o.tangent?.y ?? 0, o.tangent?.x ?? 1) * 180) / Math.PI;
  const first = deg(ops[0]);
  const t0 = ops[0].tangent ?? { x: 1, y: 0 };
  const p0 = ops[0].pos ?? { x: 0, y: 0 };
  let radius = 0;
  let center = { x: p0.x, y: p0.y };
  let sweep = 360;
  if (ops.length >= 2) {
    const stepRaw = deg(ops[1]) - first;
    const step = ((stepRaw % 360) + 360) % 360;
    const fullStep = 360 / ops.length;
    sweep = Math.abs(step - fullStep) < 1e-6 ? 360 : step * (ops.length - 1);
    // centro = pos - tangente * raggio; il raggio si ricava da due aperture.
    const t1 = ops[1].tangent ?? { x: 1, y: 0 };
    const p1 = ops[1].pos ?? { x: 0, y: 0 };
    const dtx = t1.x - t0.x;
    const dty = t1.y - t0.y;
    const dd = dtx * dtx + dty * dty;
    if (dd > 1e-12) {
      radius = ((p1.x - p0.x) * dtx + (p1.y - p0.y) * dty) / dd;
    }
    center = { x: p0.x - t0.x * radius, y: p0.y - t0.y * radius };
  }
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  return {
    count: ops.length,
    startDeg: round(first),
    sweepDeg: round(sweep),
    radiusMm: round(Math.max(0, radius)),
    center: { x: round(center.x), y: round(center.y) },
  };
}

/** Sostituisce, in una linea, tutte le aperture con l'etichetta data. */
export function withRing(
  prim: PrimitiveObjectDef,
  input: RingOpeningsInput,
): PrimitiveObjectDef {
  const others = (prim.customOpenings ?? []).filter(
    (o) => !o.tags?.includes(input.tag),
  );
  return { ...prim, customOpenings: [...others, ...ringOpenings(input)] };
}

// ---------------------------------------------------------------------------
// Oggetti
// ---------------------------------------------------------------------------

/** Un identificatore libero nella libreria a partire da un nome leggibile. */
export function freeObjectId(library: ObjectLibrary, name: string): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'oggetto';
  if (!library[base]) return base;
  let n = 2;
  while (library[`${base}-${n}`]) n++;
  return `${base}-${n}`;
}

export interface NewLineInput {
  name: string;
  points: Vec2[];
  /** Punti lungo la linea (non cambiano la geometria): diventano aperture numerate. */
  pointsAlongLine?: number;
}

/** Aggiunge alla libreria una linea nuova con un nome. Restituisce libreria e id. */
export function addLine(
  library: ObjectLibrary,
  input: NewLineInput,
): { library: ObjectLibrary; id: string } {
  const id = freeObjectId(library, input.name);
  const line = createPrimitiveObject({
    id,
    name: input.name,
    spine: lineThroughPoints(input.points),
    penId: DEFAULT_PIECE_PEN,
    inkColor: DEFAULT_PIECE_INK,
    divisionCount: input.pointsAlongLine ?? 0,
    stationSidePattern: 'center',
  });
  return { library: { ...library, [id]: line }, id };
}

export interface AttachToSelfInput {
  /** L'oggetto da attaccare a se stesso (A). */
  objectId: string;
  /** Il nome del risultato (B), scelto da chi disegna. */
  name: string;
  /** Su quali aperture del primo A si attacca il secondo: tutte, pari o dispari. */
  parity?: ParityFilter;
  /** Solo le aperture con queste etichette (vuoto = qualsiasi). */
  requiredTags?: string[];
  continuity?: Continuity;
  penUp?: boolean;
  gapMm?: number;
}

/**
 * "An instance of A can be connected to another A and they can be called B"
 * (`INTENTO.md` #50): crea l'oggetto B = A con altri A attaccati alle sue
 * aperture. Scala sempre 1:1.
 */
export function attachToSelf(
  library: ObjectLibrary,
  input: AttachToSelfInput,
): { library: ObjectLibrary; id: string } {
  const source = library[input.objectId];
  if (!source) {
    throw new Error(`attachToSelf: oggetto "${input.objectId}" non trovato`);
  }
  const id = freeObjectId(library, input.name);
  const rule: CompositeAttachmentRule = {
    id: 'attacco',
    label: `${source.name} su ${source.name}`,
    targetNodeId: 'primo',
    childObjectId: input.objectId,
    selector: {
      mode: 'auto-populate',
      parity: input.parity ?? 'any',
      ...(input.requiredTags?.length ? { requiredTags: [...input.requiredTags] } : {}),
      onlyUnoccupied: true,
      sourceOpeningRole: 'entry',
    },
    continuity: input.continuity ?? 'G1',
    penUp: input.penUp ?? false,
    gapMm: input.gapMm ?? 0,
  };
  const composite = createCompositeObject({
    id,
    name: input.name,
    nodes: [{ id: 'primo', objectId: input.objectId }],
    rules: [rule],
  });
  return { library: { ...library, [id]: composite }, id };
}

/** Cambia il nome di un oggetto (l'identificatore resta, così i legami non si rompono). */
export function renameObject(
  library: ObjectLibrary,
  objectId: string,
  name: string,
): ObjectLibrary {
  const def = library[objectId];
  if (!def) return library;
  return { ...library, [objectId]: { ...def, name } };
}

/** Sostituisce una linea della libreria con una versione modificata. */
export function updateLine(
  library: ObjectLibrary,
  objectId: string,
  change: (line: PrimitiveObjectDef) => PrimitiveObjectDef,
): ObjectLibrary {
  const def = library[objectId];
  if (!def || def.kind !== 'primitive') return library;
  return { ...library, [objectId]: change(def) };
}

/** Sostituisce una regola di un oggetto composto con una versione modificata. */
export function updateRule(
  library: ObjectLibrary,
  objectId: string,
  ruleId: string,
  change: (rule: CompositeAttachmentRule) => CompositeAttachmentRule,
): ObjectLibrary {
  const def = library[objectId];
  if (!def || def.kind !== 'composite') return library;
  const next: CompositeObjectDef = {
    ...def,
    rules: def.rules.map((r) => (r.id === ruleId ? change(r) : r)),
  };
  return { ...library, [objectId]: next };
}

/**
 * Dice se `childId` si può mettere dentro `compositeId` senza creare un giro
 * infinito. Regola dei Tralicci: una scelta non valida non si corregge da
 * sola, si mostra col suo motivo.
 */
export function attachmentProblem(
  library: ObjectLibrary,
  compositeId: string,
  childId: string | null,
): string | null {
  if (childId === null) return null;
  if (!library[childId]) return `"${childId}" non esiste più nella libreria`;
  if (wouldCreateCycle(library, compositeId, childId)) {
    const c = library[compositeId]?.name ?? compositeId;
    const k = library[childId]?.name ?? childId;
    return `"${k}" contiene già "${c}": attaccarlo qui creerebbe un giro senza fine`;
  }
  return null;
}
