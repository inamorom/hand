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

import {
  generateCurve,
  getCurveGenerator,
  getCurveGeneratorDefaults,
  getCurveGeneratorPresetDefaults,
  listCurveGenerators,
  safeCompileMathExpr,
  type CurveGeneratorDescriptor,
  type CurveParamSchemaField,
} from './curveGenerators';
import { fitHobbySpline } from './geometry';
import {
  applyNodeBehaviorChain,
  createNodeBehaviorContext,
  getNodeBehavior,
  getNodeBehaviorDefaults,
  listNodeBehaviors,
  type NodeBehaviorCategory,
  type NodeBehaviorDefinition,
  type NodeBehaviorInstance,
} from './nodeBehaviors';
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
  type PrimitiveSpineSource,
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

// ---------------------------------------------------------------------------
// Come nasce una linea: punti messi a mano, oppure una famiglia di curve
// ---------------------------------------------------------------------------
//
// Gio (#52): "voglio anche avere diversi modi per generare curve, non soltanto
// curve bezier o le altre ozpioni ma anche equazioni matematiche con vettori".
// Le famiglie non sono un elenco chiuso scritto qui: sono quelle del registro
// aperto di `curveGenerators.ts`. Una famiglia registrata domani compare da sola.

/** Le famiglie di curve con cui può nascere una linea (registro aperto). */
export function lineFamilies(): CurveGeneratorDescriptor[] {
  return listCurveGenerators();
}

/** La ricetta da cui nasce la linea, oppure `null` se i punti sono messi a mano. */
export function lineSource(line: PrimitiveObjectDef): PrimitiveSpineSource | null {
  return line.spineSource ?? null;
}

function familyOf(source: PrimitiveSpineSource | null): CurveGeneratorDescriptor | undefined {
  return source ? getCurveGenerator(source.generatorId) : undefined;
}

/** I parametri di una famiglia che hanno senso adesso (alcuni compaiono solo con certe scelte). */
export function lineFamilyFields(line: PrimitiveObjectDef): CurveParamSchemaField[] {
  const source = lineSource(line);
  const family = familyOf(source);
  if (!source || !family) return [];
  return family.paramSchema.filter(
    (f) => !f.showWhen || source.params[f.showWhen.key] === f.showWhen.equals,
  );
}

function spineIsUsable(spine: CubicBezier[]): boolean {
  if (spine.length === 0) return false;
  let length = 0;
  for (const c of spine) {
    for (const q of [c.p0, c.p1, c.p2, c.p3]) {
      if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return false;
    }
    length += Math.hypot(c.p3.x - c.p0.x, c.p3.y - c.p0.y);
  }
  return length > 0.05;
}

/**
 * Perché la ricetta di una linea non si può disegnare, oppure `null` se va bene.
 * Regola dei Tralicci: un valore non valido si mostra col suo motivo, non si
 * corregge di nascosto. La linea tiene l'ultima forma buona finché non torna valido.
 */
export function lineFamilyProblem(line: PrimitiveObjectDef): string | null {
  const source = lineSource(line);
  if (!source) return null;
  const family = familyOf(source);
  if (!family) return `La famiglia di curve «${source.generatorId}» non è nel registro.`;
  for (const f of lineFamilyFields(line)) {
    if (f.type !== 'expr') continue;
    const esito = safeCompileMathExpr(String(source.params[f.key] ?? ''));
    if (!esito.ok) return `${f.label}: ${esito.error}`;
  }
  try {
    const spine = generateCurve(source.generatorId, source.params, {
      normalizeOrigin: !family.supportsWaypoints,
    }).spine;
    return spineIsUsable(spine) ? null : 'Con questi valori la curva non ha lunghezza.';
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function regenerate(line: PrimitiveObjectDef, source: PrimitiveSpineSource): PrimitiveObjectDef {
  const next: PrimitiveObjectDef = { ...line, spineSource: source };
  if (lineFamilyProblem(next)) return next; // resta l'ultima forma buona
  const family = familyOf(source);
  const spine = generateCurve(source.generatorId, source.params, {
    normalizeOrigin: !family?.supportsWaypoints,
  }).spine;
  return { ...next, spine };
}

/**
 * Fa nascere la linea da una famiglia di curve del registro. Con `null` torna
 * ai punti messi a mano e tiene la forma che ha in quel momento.
 * Le famiglie "per punti" (Bézier, Hobby, Catmull-Rom, B-spline) partono dai
 * punti che la linea ha già, così cambiare famiglia non butta via il disegno.
 */
export function withLineFamily(
  line: PrimitiveObjectDef,
  generatorId: string | null,
): PrimitiveObjectDef {
  if (generatorId === null) {
    const { spineSource: _tolta, ...rest } = line;
    void _tolta;
    return rest;
  }
  const family = getCurveGenerator(generatorId);
  if (!family) return line;
  const defaults = getCurveGeneratorDefaults(generatorId);
  const params: Record<string, unknown> =
    typeof defaults.preset === 'string'
      ? getCurveGeneratorPresetDefaults(generatorId, defaults.preset)
      : { ...defaults };
  if (family.supportsWaypoints) params.waypoints = linePoints(line);
  return regenerate(line, { generatorId, params });
}

/** Cambia un parametro della famiglia e ridisegna la linea. */
export function withLineFamilyParam(
  line: PrimitiveObjectDef,
  key: string,
  value: unknown,
): PrimitiveObjectDef {
  const source = lineSource(line);
  if (!source) return line;
  const family = familyOf(source);
  let params: Record<string, unknown> = { ...source.params, [key]: value };
  // Scegliere una variante della famiglia porta con sé i suoi valori di partenza.
  if (key === 'preset' && typeof value === 'string' && family?.presetDefaults?.[value]) {
    params = { ...params, ...family.presetDefaults[value], preset: value };
  }
  return regenerate(line, { generatorId: source.generatorId, params });
}

/** I punti che si possono trascinare: quelli messi a mano, o quelli da cui parte la famiglia. */
export function linePoints(line: PrimitiveObjectDef): Vec2[] {
  const source = lineSource(line);
  const raw = source?.params.waypoints;
  if (source && Array.isArray(raw) && raw.length >= 2) {
    return (raw as Vec2[]).map((q) => ({ x: q.x, y: q.y }));
  }
  return spineThroughPoints(line.spine);
}

/** Vero se la forma si cambia trascinando punti (a mano, o famiglia "per punti"). */
export function lineHasEditablePoints(line: PrimitiveObjectDef): boolean {
  const source = lineSource(line);
  return !source || !!familyOf(source)?.supportsWaypoints;
}

/** Sposta, aggiunge o toglie punti: la linea si ridisegna con il suo modo di nascere. */
export function withLinePoints(line: PrimitiveObjectDef, points: Vec2[]): PrimitiveObjectDef {
  if (points.length < 2) return line;
  const source = lineSource(line);
  if (!source) return { ...line, spine: lineThroughPoints(points) };
  if (!lineHasEditablePoints(line)) return line;
  return regenerate(line, {
    generatorId: source.generatorId,
    params: { ...source.params, waypoints: points.map((q) => ({ x: q.x, y: q.y })) },
  });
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
// Comportamenti della linea (registro aperto)
// ---------------------------------------------------------------------------
//
// Gio (#52): "sviluppa un architettura flessibile ti farò aggiungere feature
// del comportamento nei nodi durante lo svliluppo". I comportamenti non sono un
// elenco chiuso scritto qui: sono quelli del registro aperto di
// `nodeBehaviors.ts`. Qui un comportamento è un passaggio sulla linea di un
// oggetto: la piega, la deforma, la trasforma. Il motore degli oggetti lo
// applica a ogni copia, sul foglio, e l'estremo attaccato non si sposta mai.
//
// LIMITE DI OGGI, detto chiaro: il modello ha un posto solo per i
// comportamenti che cambiano la forma della linea (categorie `geometry`,
// `field`, `custom`). Un comportamento nuovo che lavora su un giunto, su un
// attacco o sulle aperture (categorie `continuity`, `attachment`,
// `filtering`, `variation`) si può registrare, ma non ha ancora un punto del
// modello in cui agire: quelle cose oggi si fanno solo con regole, giunti e
// variazione degli oggetti. Dare un posto anche a giunti e aperture è il
// lavoro di S2b (`PIANO.md`). Se uno di questi finisce comunque su una linea,
// resta lì col suo motivo (regola dei Tralicci), non sparisce da solo.

const LINE_BEHAVIOR_CATEGORIES: NodeBehaviorCategory[] = ['geometry', 'field', 'custom'];

/**
 * I comportamenti del registro che agiscono sulla forma di una linea: gli
 * unici per cui il modello ha un posto oggi (vedi il limite scritto sopra).
 */
export function lineBehaviorsAvailable(): NodeBehaviorDefinition[] {
  return listNodeBehaviors().filter((b) => LINE_BEHAVIOR_CATEGORIES.includes(b.category));
}

/** I comportamenti messi su una linea, nell'ordine in cui si applicano. */
export function lineBehaviors(line: PrimitiveObjectDef): NodeBehaviorInstance[] {
  return line.behaviors ?? [];
}

/** I parametri di un comportamento che hanno senso adesso. */
export function lineBehaviorFields(step: NodeBehaviorInstance): CurveParamSchemaField[] {
  const def = getNodeBehavior(step.behaviorId);
  if (!def) return [];
  const params = { ...getNodeBehaviorDefaults(step.behaviorId), ...step.params };
  return def.paramSchema.filter(
    (f) => !f.showWhen || params[f.showWhen.key] === f.showWhen.equals,
  );
}

function sameSpine(a: CubicBezier[], b: CubicBezier[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    for (const k of ['p0', 'p1', 'p2', 'p3'] as const) {
      if (Math.abs(a[i][k].x - b[i][k].x) > 1e-9 || Math.abs(a[i][k].y - b[i][k].y) > 1e-9) return false;
    }
  }
  return true;
}

/**
 * Perché un comportamento non funziona su questa linea, oppure `null` se va
 * bene. Una scelta non valida non si corregge da sola: resta col suo motivo.
 */
export function lineBehaviorProblem(
  line: PrimitiveObjectDef,
  step: NodeBehaviorInstance,
): string | null {
  const def = getNodeBehavior(step.behaviorId);
  if (!def) return `Il comportamento «${step.behaviorId}» non è nel registro.`;
  // Stesso passaggio, stessa linea, stessa definizione: stessa risposta, senza rifare la prova.
  const saved = problemMemo.get(step);
  if (saved && saved.spine === line.spine && saved.def === def) return saved.problem;
  const problem = findLineBehaviorProblem(line, step, def);
  problemMemo.set(step, { spine: line.spine, def, problem });
  return problem;
}

const problemMemo = new WeakMap<
  NodeBehaviorInstance,
  { spine: CubicBezier[]; def: NodeBehaviorDefinition; problem: string | null }
>();

function findLineBehaviorProblem(
  line: PrimitiveObjectDef,
  step: NodeBehaviorInstance,
  def: NodeBehaviorDefinition,
): string | null {
  const params = { ...getNodeBehaviorDefaults(step.behaviorId), ...step.params };
  for (const f of lineBehaviorFields(step)) {
    if (f.type !== 'expr') continue;
    const esito = safeCompileMathExpr(String(params[f.key] ?? ''));
    if (!esito.ok) return `${f.label}: ${esito.error}`;
  }
  if (line.spine.length === 0) return null;
  try {
    const out = applyNodeBehaviorChain(
      createNodeBehaviorContext({ nodeId: line.id, seed: 'prova', spine: line.spine }),
      [{ ...step, enabled: true }],
    );
    if (out.warnings.length > 0) return out.warnings[0];
    if (!spineIsUsable(out.spine)) return 'Con questi valori la linea non ha più lunghezza.';
    if (!LINE_BEHAVIOR_CATEGORIES.includes(def.category) && sameSpine(out.spine, line.spine)) {
      return 'Questo comportamento non cambia la forma della linea. Oggi i comportamenti hanno posto solo sulla linea: per giunti, attacchi e aperture si usano le regole dell\'oggetto.';
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function withBehaviors(line: PrimitiveObjectDef, steps: NodeBehaviorInstance[]): PrimitiveObjectDef {
  const { behaviors: _old, ...rest } = line;
  void _old;
  return steps.length > 0 ? { ...rest, behaviors: steps } : rest;
}

/** Aggiunge in fondo un comportamento del registro, con i suoi valori di partenza. */
export function withLineBehavior(line: PrimitiveObjectDef, behaviorId: string): PrimitiveObjectDef {
  const steps = lineBehaviors(line);
  let n = 1;
  while (steps.some((b) => b.id === `${behaviorId}-${n}`)) n++;
  return withBehaviors(line, [
    ...steps,
    {
      id: `${behaviorId}-${n}`,
      behaviorId,
      enabled: true,
      params: { ...getNodeBehaviorDefaults(behaviorId) },
    },
  ]);
}

/** Toglie un comportamento dalla linea. */
export function withoutLineBehavior(line: PrimitiveObjectDef, stepId: string): PrimitiveObjectDef {
  return withBehaviors(line, lineBehaviors(line).filter((b) => b.id !== stepId));
}

/** Cambia un passaggio (un valore, acceso o spento). */
export function withLineBehaviorChange(
  line: PrimitiveObjectDef,
  stepId: string,
  change: { enabled?: boolean; params?: Record<string, unknown> },
): PrimitiveObjectDef {
  return withBehaviors(
    line,
    lineBehaviors(line).map((b) =>
      b.id !== stepId
        ? b
        : {
            ...b,
            ...(change.enabled !== undefined ? { enabled: change.enabled } : {}),
            params: { ...b.params, ...(change.params ?? {}) },
          },
    ),
  );
}

/** Sposta un passaggio prima (-1) o dopo (+1): l'ordine conta. */
export function moveLineBehavior(line: PrimitiveObjectDef, stepId: string, delta: -1 | 1): PrimitiveObjectDef {
  const steps = [...lineBehaviors(line)];
  const i = steps.findIndex((b) => b.id === stepId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= steps.length) return line;
  [steps[i], steps[j]] = [steps[j], steps[i]];
  return withBehaviors(line, steps);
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
