/**
 * I gesti sul foglio, una volta sola e senza schermo.
 *
 * Ogni funzione prende una scena e ne restituisce una nuova. Le pagine
 * traducono il gesto (clic, dito, tasto) in una di queste chiamate e non
 * scrivono a mano `count`, posizioni o ritocchi: così ogni fiore tiene la sua
 * identità, e una cosa si toglie, si ferma o si copia allo stesso modo ovunque.
 *
 * Chi non è toccato dal gesto resta dov'è: per questo le funzioni ricevono la
 * scena risolta (`solved`) e la ricordano con `settleScene`.
 *
 * Nei trascinamenti si parte sempre dalla scena d'inizio gesto, non da quella
 * dell'ultimo movimento: tornare indietro col mouse riporta tutto com'era.
 */
import type { Vec2 } from './types';
import { addVec, distVec, subVec } from './geometry';
import {
  MAX_ZONE_COUNT,
  cloneScenePopulationSpec,
  getElementArchetype,
  isOrderedLaw,
  orderedPlacePositions,
  removeZoneFromSpec,
  resizeRoster,
  resolveZoneRoster,
  settleScene,
  solveScenePopulation,
  syncCustomArchetypes,
  worldMmToZoneNorm,
  zoneFirstIndices,
  zoneNormToWorldMm,
  type ElementManualOverride,
  type ScenePopulationSpec,
  type SolvedElementInstance,
  type SolvedScenePopulation,
  type SpawnZone,
  type SpatialFieldTarget,
} from './scenePopulation';

const RAD_TO_DEG = 180 / Math.PI;

// ---------------------------------------------------------------------------
// Piccoli aiuti
// ---------------------------------------------------------------------------

function splitInstanceId(instanceId: string): { zoneId: string; id: number } {
  const at = instanceId.lastIndexOf(':');
  return { zoneId: instanceId.slice(0, at), id: Number(instanceId.slice(at + 1)) };
}

function findSolved(
  solved: SolvedScenePopulation,
  instanceId: string,
): SolvedElementInstance | undefined {
  return solved.elements.find((e) => e.instanceId === instanceId);
}

function withZone(spec: ScenePopulationSpec, zone: SpawnZone): ScenePopulationSpec {
  return { ...spec, zones: spec.zones.map((z) => (z.id === zone.id ? zone : z)) };
}

/** Scrive i ritocchi di un oggetto; se non resta niente, toglie la voce. */
function withOverride(
  spec: ScenePopulationSpec,
  instanceId: string,
  patch: Partial<ElementManualOverride>,
): ScenePopulationSpec {
  const next: ElementManualOverride = { ...spec.manualOverrides[instanceId], ...patch, instanceId };
  for (const key of Object.keys(next) as (keyof ElementManualOverride)[]) {
    if (next[key] === undefined) delete next[key];
  }
  const manualOverrides = { ...spec.manualOverrides };
  if (Object.keys(next).length > 1) manualOverrides[instanceId] = next;
  else delete manualOverrides[instanceId];
  return { ...spec, manualOverrides };
}

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));

/** Punto di riposo della testa, senza lo spostamento dato a mano. */
function nominalHead(spec: ScenePopulationSpec, el: SolvedElementInstance): Vec2 {
  return subVec(el.restHeadPos, spec.manualOverrides[el.instanceId]?.headOffsetMm ?? { x: 0, y: 0 });
}

// ---------------------------------------------------------------------------
// Quanti fiori: aggiungere e togliere
// ---------------------------------------------------------------------------

/**
 * Assegna a ognuno il posto nuovo più vicino a dov'era. Prima le coppie più
 * vicine, poi si scambia finché qualcuno ci guadagna.
 */
function nearestPlaces(from: Vec2[], to: Vec2[]): number[] {
  const pairs: Array<{ i: number; j: number; d: number }> = [];
  from.forEach((a, i) => to.forEach((b, j) => pairs.push({ i, j, d: distVec(a, b) })));
  pairs.sort((p, q) => p.d - q.d || p.i - q.i || p.j - q.j);
  const place = new Array<number>(from.length).fill(-1);
  const taken = new Array<number>(to.length).fill(-1);
  for (const { i, j } of pairs) {
    if (place[i] < 0 && taken[j] < 0) {
      place[i] = j;
      taken[j] = i;
    }
  }
  const cost = (i: number, j: number): number => distVec(from[i], to[j]) ** 2;
  for (let pass = 0, moved = true; moved && pass < 40; pass++) {
    moved = false;
    for (let i = 0; i < from.length; i++) {
      for (let j = 0; j < to.length; j++) {
        const mine = place[i];
        const other = taken[j];
        if (j === mine) continue;
        const now = cost(i, mine) + (other >= 0 ? cost(other, j) : 0);
        const then = cost(i, j) + (other >= 0 ? cost(other, mine) : 0);
        if (then < now - 1e-6) {
          place[i] = j;
          taken[j] = i;
          taken[mine] = other;
          if (other >= 0) place[other] = mine;
          moved = true;
        }
      }
    }
  }
  return place;
}

/**
 * Porta un'area a `count` fiori. Chi c'è resta chi è, coi suoi ritocchi.
 * - Disposizione a caso: nessuno si muove, i nuovi trovano posto fra gli altri.
 * - Disposizione regolare: la fila si stringe, ognuno va al posto più vicino.
 * Abbassando il numero si mettono a dormire gli ultimi nati mai toccati a mano;
 * rialzandolo tornano loro, com'erano.
 */
export function setZoneCount(
  spec: ScenePopulationSpec,
  zoneId: string,
  count: number,
  solved?: SolvedScenePopulation,
): ScenePopulationSpec {
  // Alzare e riabbassare il numero deve tornare identico: si ricorda una volta sola.
  if (solved && !spec.settled) spec = settleScene(spec, solved);
  const zone = spec.zones.find((z) => z.id === zoneId);
  if (!zone || !Number.isFinite(count)) return spec;
  const target = Math.min(MAX_ZONE_COUNT, Math.max(0, Math.round(count)));
  const before = resolveZoneRoster(zone);
  if (before.items.length === target) return spec;

  const ordered = isOrderedLaw(zone.distribution);
  const roster = {
    ...before,
    items: before.items.map((it) => ({ ...it })),
    asleep: before.asleep.map((it) => ({ ...it })),
  };
  resizeRoster(roster, target, ordered, (id) => `${zoneId}:${id}` in spec.manualOverrides);

  if (ordered) {
    const oldPlace = new Map(before.items.map((it) => [it.id, it.place]));
    const occupied = new Set(before.items.map((it) => it.place));
    const holes = Array.from({ length: before.places }, (_, p) => p).filter((p) => !occupied.has(p));
    const staying = roster.items.filter((it) => oldPlace.has(it.id));

    roster.places = roster.items.length + holes.length;
    const oldPos = orderedPlacePositions(spec, zone, before.places);
    const newPos = orderedPlacePositions(spec, zone, roster.places);
    const assigned = nearestPlaces(
      [...staying.map((it) => oldPlace.get(it.id)!), ...holes].map((p) => oldPos[p]),
      newPos,
    );
    staying.forEach((it, i) => (it.place = assigned[i]));
    const taken = new Set(assigned);
    const free = newPos.map((_, p) => p).filter((p) => !taken.has(p));
    for (const it of roster.items) if (!oldPlace.has(it.id)) it.place = free.shift()!;
    spec = settleNewcomers(spec, zoneId, roster.items, oldPlace);
  }

  return withZone(spec, { ...zone, count: target, roster });
}

/** Chi nasce in una fila già assestata si scosta quanto i suoi due vicini, così non ci cade sopra. */
function settleNewcomers(
  spec: ScenePopulationSpec,
  zoneId: string,
  items: ReadonlyArray<{ id: number; place: number }>,
  before: ReadonlyMap<number, number>,
): ScenePopulationSpec {
  const memory = spec.settled?.[zoneId];
  if (!memory) return spec;
  const at = { ...memory.at };
  const settled = items.filter((it) => before.has(it.id) && memory.at[it.id]);
  for (const it of items) {
    if (before.has(it.id) || at[it.id]) continue;
    const left = settled.filter((s) => s.place < it.place).sort((a, b) => b.place - a.place)[0];
    const right = settled.filter((s) => s.place > it.place).sort((a, b) => a.place - b.place)[0];
    const sides = [left, right].filter(Boolean).map((s) => memory.at[s.id]);
    if (!sides.length) continue;
    at[it.id] = {
      x: sides.reduce((sum, d) => sum + d.x, 0) / sides.length,
      y: sides.reduce((sum, d) => sum + d.y, 0) / sides.length,
      turn: 0,
    };
  }
  return { ...spec, settled: { ...spec.settled, [zoneId]: { ...memory, at } } };
}

/** Toglie proprio questo oggetto. Il suo posto resta vuoto e gli altri restano chi sono. */
export function removeInstance(
  spec: ScenePopulationSpec,
  instanceId: string,
  solved?: SolvedScenePopulation,
): ScenePopulationSpec {
  if (solved) spec = settleScene(spec, solved);
  const { zoneId, id } = splitInstanceId(instanceId);
  const zone = spec.zones.find((z) => z.id === zoneId);
  if (!zone) return spec;
  const roster = resolveZoneRoster(zone);
  if (!roster.items.some((it) => it.id === id)) return spec;

  const hasGround = Boolean(zone.groundRibbon?.enabled && zone.groundRibbon.style !== 'none');
  if (roster.items.length === 1 && (zone.isSingleObject || !hasGround)) {
    return removeZoneFromSpec(spec, zoneId);
  }
  roster.items = roster.items.filter((it) => it.id !== id);
  const manualOverrides = { ...spec.manualOverrides };
  delete manualOverrides[instanceId];
  return withZone(
    { ...spec, manualOverrides },
    { ...zone, count: roster.items.length, roster },
  );
}

// ---------------------------------------------------------------------------
// Spostare con la mano
// ---------------------------------------------------------------------------

/**
 * Porta la testa (o il corpo) in `headMm`. Il piede resta dov'è e lo stelo si
 * allunga; un oggetto senza stelo si sposta intero. Da lì in poi l'oggetto è
 * "messo a mano": resta dov'è stato lasciato e si scansano gli altri.
 */
export function moveInstance(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  instanceId: string,
  headMm: Vec2,
): ScenePopulationSpec {
  const el = findSolved(solved, instanceId);
  if (!el) return spec;
  spec = settleScene(spec, solved);
  if (el.reachMm <= 1) return translateInstance(spec, el, subVec(headMm, el.finalHeadPos));
  const pinned = spec.manualOverrides[instanceId]?.pinned;
  if (el.locked && pinned) {
    const head = worldMmToZoneNorm(headMm, spec.sheet);
    return withOverride(spec, instanceId, { pinned: { ...pinned, head, restHead: head } });
  }
  return withOverride(spec, instanceId, {
    headOffsetMm: subVec(headMm, nominalHead(spec, el)),
    placed: true,
  });
}

/** Sposta l'oggetto intero prendendolo dal piede, che non esce dal foglio. */
export function moveInstanceRoot(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  instanceId: string,
  anchorMm: Vec2,
): ScenePopulationSpec {
  const el = findSolved(solved, instanceId);
  if (!el) return spec;
  const target = {
    x: Math.min(spec.sheet.widthMm, Math.max(0, anchorMm.x)),
    y: Math.min(spec.sheet.heightMm, Math.max(0, anchorMm.y)),
  };
  return translateInstance(settleScene(spec, solved), el, subVec(target, el.anchorPos));
}

function translateInstance(
  spec: ScenePopulationSpec,
  el: SolvedElementInstance,
  delta: Vec2,
): ScenePopulationSpec {
  const ov = spec.manualOverrides[el.instanceId];
  if (el.locked && ov?.pinned) {
    const shift = (p: Vec2): Vec2 =>
      addVec(p, worldMmToZoneNorm(delta, spec.sheet));
    return withOverride(spec, el.instanceId, {
      pinned: {
        ...ov.pinned,
        anchor: shift(ov.pinned.anchor),
        head: shift(ov.pinned.head),
        restHead: shift(ov.pinned.restHead),
      },
    });
  }
  return withOverride(spec, el.instanceId, {
    anchorOffsetMm: addVec(ov?.anchorOffsetMm ?? { x: 0, y: 0 }, delta),
    headOffsetMm: subVec(el.finalHeadPos, nominalHead(spec, el)),
    placed: true,
  });
}

/** Rimette l'oggetto dove lo metterebbe la scena. Grandezza, tipo e forma scelti a mano restano. */
export function resetInstancePose(
  spec: ScenePopulationSpec,
  instanceId: string,
): ScenePopulationSpec {
  if (!spec.manualOverrides[instanceId]) return spec;
  return withOverride(spec, instanceId, {
    anchorOffsetMm: undefined,
    headOffsetMm: undefined,
    rotationDeg: undefined,
    placed: undefined,
    locked: undefined,
    pinned: undefined,
    suspendRepulsion: undefined,
  });
}

// ---------------------------------------------------------------------------
// Bloccare
// ---------------------------------------------------------------------------

/** Ferma l'oggetto esattamente come si vede adesso: posto, giro, grandezza, disegno. */
export function lockInstance(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  instanceId: string,
): ScenePopulationSpec {
  const el = findSolved(solved, instanceId);
  if (!el) return spec;
  const norm = (p: Vec2): Vec2 => worldMmToZoneNorm(p, spec.sheet);
  return withOverride(settleScene(spec, solved), instanceId, {
    locked: true,
    pinned: {
      anchor: norm(el.anchorPos),
      head: norm(el.finalHeadPos),
      restHead: norm(el.restHeadPos),
      launchAngleRad: el.launchAngleRad,
      headAngleRad: el.finalHeadAngleRad,
      scale: el.scale,
      reachMm: el.reachMm,
      aspectRatio: el.aspectRatio,
      loopCount: el.loopCount,
      archetypeId: el.archetypeId,
      seedKey: el.seedKey,
      rotationDeg: spec.manualOverrides[instanceId]?.rotationDeg ?? 0,
    },
  });
}

/** Libera l'oggetto senza farlo saltare: se nel frattempo il suo posto è cambiato, resta messo a mano. */
export function unlockInstance(spec: ScenePopulationSpec, instanceId: string): ScenePopulationSpec {
  const pinned = spec.manualOverrides[instanceId]?.pinned;
  const turnedDeg =
    (spec.manualOverrides[instanceId]?.rotationDeg ?? 0) - (pinned?.rotationDeg ?? 0);
  const free = withOverride(spec, instanceId, { locked: undefined, pinned: undefined });
  if (!pinned) return free;
  return poseInstance(free, instanceId, {
    anchor: zoneNormToWorldMm(pinned.anchor, spec.sheet),
    head: zoneNormToWorldMm(pinned.head, spec.sheet),
    angleRad: pinned.headAngleRad + turnedDeg / RAD_TO_DEG,
  });
}

/**
 * Trova i ritocchi che riportano l'oggetto in una posa data. La scena può dare
 * a un posto nuovo stelo e inclinazione diversi, quindi si corregge guardando
 * il risultato, al massimo sei volte.
 */
function poseInstance(
  spec: ScenePopulationSpec,
  instanceId: string,
  pose: { anchor: Vec2; head: Vec2; angleRad: number },
): ScenePopulationSpec {
  let next = spec;
  for (let i = 0; i < 6; i++) {
    const el = findSolved(solveScenePopulation(next), instanceId);
    if (!el) return next;
    const turn = wrap(pose.angleRad - el.finalHeadAngleRad);
    const slip = subVec(pose.anchor, el.anchorPos);
    if (
      distVec(pose.head, el.finalHeadPos) < 0.05 &&
      Math.hypot(slip.x, slip.y) < 0.05 &&
      Math.abs(turn) < 1e-3
    ) {
      break;
    }
    const ov = next.manualOverrides[instanceId];
    next = withOverride(next, instanceId, {
      anchorOffsetMm: addVec(ov?.anchorOffsetMm ?? { x: 0, y: 0 }, slip),
      headOffsetMm: subVec(pose.head, addVec(nominalHead(next, el), slip)),
      rotationDeg: (ov?.rotationDeg ?? 0) + turn * RAD_TO_DEG,
      placed: true,
    });
  }
  return next;
}

// ---------------------------------------------------------------------------
// Copie
// ---------------------------------------------------------------------------

function freshId(spec: ScenePopulationSpec, prefix: string): string {
  const used = new Set(spec.zones.map((z) => z.id));
  let n = spec.zones.length + 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/**
 * Dove mettere la copia: accanto, dove ci sta intera. Se non c'è posto da
 * nessun lato si sovrappone, spostata il più possibile senza uscire dai margini.
 */
function copyOffset(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  el: SolvedElementInstance,
): Vec2 {
  const heads = el.parts.filter((p) => p.role !== 'connector' && p.role !== 'anchor-root');
  const { widthMm, heightMm } = spec.sheet;
  const m = spec.solver.respectMargins
    ? solved.marginRectMm
    : { minX: 0, minY: 0, maxX: widthMm, maxY: heightMm };
  const axis = (lo: number, hi: number, min: number, max: number, foot: number, end: number) => {
    // Più grande del foglio: in questa direzione i margini non lo fermano.
    const free = hi - lo > max - min;
    return {
      step: Math.max(6, hi - lo + 3),
      ahead: Math.max(0, Math.min(free ? Infinity : max - hi, end - foot)),
      back: Math.max(0, Math.min(free ? Infinity : lo - min, foot)),
    };
  };
  const box = (pick: 'minX' | 'minY' | 'maxX' | 'maxY', f: (...v: number[]) => number): number =>
    f(...heads.map((p) => p.bounds.aabb[pick]));
  const x = axis(box('minX', Math.min), box('maxX', Math.max), m.minX, m.maxX, el.anchorPos.x, widthMm);
  const y = axis(box('minY', Math.min), box('maxY', Math.max), m.minY, m.maxY, el.anchorPos.y, heightMm);
  const sides = [
    { room: x.ahead, step: x.step, at: (d: number): Vec2 => ({ x: d, y: 0 }) },
    { room: x.back, step: x.step, at: (d: number): Vec2 => ({ x: -d, y: 0 }) },
    { room: y.ahead, step: y.step, at: (d: number): Vec2 => ({ x: 0, y: d }) },
    { room: y.back, step: y.step, at: (d: number): Vec2 => ({ x: 0, y: -d }) },
  ];
  const fits = sides.find((s) => s.room >= s.step);
  if (fits) return fits.at(fits.step);
  const widest = sides.reduce((a, b) => (b.room > a.room ? b : a));
  return widest.at(Math.max(4, widest.room - 0.05));
}

/** Una copia vera: stesso disegno, grandezza, giro e forma, messa accanto all'originale. */
export function duplicateInstance(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  instanceId: string,
  offsetMm?: Vec2,
): { spec: ScenePopulationSpec; zoneId: string; instanceId: string } | null {
  const el = findSolved(solved, instanceId);
  const source = spec.zones.find((z) => z.id === el?.zoneId);
  if (!el || !source) return null;
  syncCustomArchetypes(spec.customObjects ?? []);
  const arch = getElementArchetype(el.archetypeId);

  const offset = offsetMm ?? copyOffset(spec, solved, el);

  const next = cloneScenePopulationSpec(settleScene(spec, solved));
  const zoneId = freshId(spec, 'obj');
  const copyId = `${zoneId}:0`;
  const anchor = addVec(el.anchorPos, offset);
  const norm = (p: Vec2): Vec2 => worldMmToZoneNorm(p, spec.sheet);
  const followsLibrary =
    source.reachLinkedMm !== undefined &&
    source.reachMm === source.reachLinkedMm &&
    el.reachMm === arch.defaultReachMm;
  const varied = (target: SpatialFieldTarget): boolean =>
    spec.spatialFields.some((f) => f.enabled && f.target === target);

  next.zones.push({
    id: zoneId,
    label: source.isSingleObject ? source.label : arch.shortLabel,
    enabled: true,
    shape: 'cluster',
    origin: norm(anchor),
    size: { x: 0.03, y: 0.03 },
    rotationDeg: 0,
    distribution: 'even',
    count: 1,
    minSpacingMm: source.minSpacingMm,
    jitter: 0,
    clusterSpread: 0.1,
    growthAngleDeg: el.launchAngleRad * RAD_TO_DEG,
    growthAngleMode: 'fixed',
    fanSpreadDeg: 0,
    angleJitterDeg: 0,
    reachMm: el.reachMm,
    ...(followsLibrary ? { reachLinkedMm: el.reachMm } : {}),
    respectSheetMargin: source.respectSheetMargin,
    isSingleObject: true,
    assignedArchetypes: [
      {
        archetypeId: el.archetypeId,
        weight: 1,
        ...(spec.monochromeBlack ? {} : { inkColor: el.inkColor }),
      },
    ],
  });

  const ov = next.manualOverrides[instanceId];
  next.manualOverrides[copyId] = {
    ...ov,
    instanceId: copyId,
    archetypeId: undefined,
    anchorOffsetMm: undefined,
    headOffsetMm: undefined,
    rotationDeg: undefined,
    locked: undefined,
    pinned: undefined,
    placed: true,
    seedKey: el.seedKey,
    // Ciò che è come nella libreria resta legato alla libreria; il resto si copia.
    ...(varied('scale') || el.scale !== 1 ? { scale: el.scale } : {}),
    ...(varied('reachMm') ? { reachMm: el.reachMm } : {}),
    ...(varied('aspectRatio') || el.aspectRatio !== arch.defaultAspectRatio
      ? { aspectRatio: el.aspectRatio }
      : {}),
    ...(varied('loopCount') || el.loopCount !== arch.defaultLoopCount
      ? { loopCount: el.loopCount }
      : {}),
    ...(ov?.spineControlPoints && el.ribbonSpine
      ? {
          spineControlPoints: el.ribbonSpine.controlPointsMm.map(norm),
          spineFrame: {
            head: norm(el.finalHeadPos),
            angleRad: el.finalHeadAngleRad,
            scale: el.scale,
          },
        }
      : {}),
  };

  return {
    spec: poseInstance(withOverride(next, copyId, {}), copyId, {
      anchor,
      head: addVec(el.finalHeadPos, offset),
      angleRad: el.finalHeadAngleRad,
    }),
    zoneId,
    instanceId: copyId,
  };
}

/** Copia un'area con tutto: chi c'è dentro, i ritocchi, i grafici e il terreno. */
export function duplicateZone(
  spec: ScenePopulationSpec,
  zoneId: string,
  offsetMm: Vec2 = { x: 12, y: 12 },
): { spec: ScenePopulationSpec; zoneId: string } | null {
  const at = spec.zones.findIndex((z) => z.id === zoneId);
  if (at < 0) return null;
  const next = cloneScenePopulationSpec(spec);
  const source = next.zones[at];
  const prefix = source.isSingleObject ? 'obj' : source.count === 0 && source.groundRibbon ? 'ribbon' : 'zone';
  const copyId = freshId(spec, prefix);
  const wanted = worldMmToZoneNorm(offsetMm, spec.sheet);
  const step = allowedShift(zonePoints(source), wanted);
  const copy: SpawnZone = {
    ...cloneScenePopulationSpec({ ...spec, zones: [source] }).zones[0],
    id: copyId,
    label: `${source.label} copia`,
    seedId: source.seedId ?? source.id,
    firstIndex: zoneFirstIndices(spec.zones).first[at],
  };
  next.zones.push(shiftZone(copy, step));

  const shift = (p: Vec2): Vec2 => addVec(p, step);
  for (const it of [...resolveZoneRoster(source).items, ...resolveZoneRoster(source).asleep]) {
    const ov = next.manualOverrides[`${zoneId}:${it.id}`];
    if (!ov) continue;
    const id = `${copyId}:${it.id}`;
    next.manualOverrides[id] = {
      ...ov,
      instanceId: id,
      ...(ov.pinned
        ? {
            pinned: {
              ...ov.pinned,
              anchor: shift(ov.pinned.anchor),
              head: shift(ov.pinned.head),
              restHead: shift(ov.pinned.restHead),
            },
          }
        : {}),
      ...(ov.spineControlPoints ? { spineControlPoints: ov.spineControlPoints.map(shift) } : {}),
      ...(ov.spineFrame
        ? { spineFrame: { ...ov.spineFrame, head: shift(ov.spineFrame.head) } }
        : {}),
    };
  }
  for (const f of next.spatialFields) {
    if (f.zoneIds?.includes(zoneId)) f.zoneIds.push(copyId);
  }
  return { spec: next, zoneId: copyId };
}

// ---------------------------------------------------------------------------
// Spostare aree e nastri interi
// ---------------------------------------------------------------------------

/** Quanto si può spostare una forma intera prima che un suo punto esca dal foglio [0..1]. */
function allowedShift(points: readonly Vec2[], wanted: Vec2): Vec2 {
  const limit = (vals: number[], d: number): number => {
    const room = d > 0 ? 1 - Math.max(...vals) : -Math.min(...vals);
    return d > 0 ? Math.min(d, Math.max(0, room)) : Math.max(d, Math.min(0, room));
  };
  return {
    x: limit(points.map((p) => p.x), wanted.x),
    y: limit(points.map((p) => p.y), wanted.y),
  };
}

/** Sposta dei punti tutti insieme: al bordo si ferma la forma intera, non un punto alla volta. */
export function translatePointsWithinSheet(points: readonly Vec2[], delta: Vec2): Vec2[] {
  if (points.length === 0) return [];
  const d = allowedShift(points, delta);
  return points.map((p) => addVec(p, d));
}

function zonePoints(zone: SpawnZone): Vec2[] {
  return [
    zone.origin,
    ...(zone.end ? [zone.end] : []),
    ...(zone.groundRibbon?.spineControlPoints ?? []),
  ];
}

function shiftZone(zone: SpawnZone, d: Vec2): SpawnZone {
  const move = (p: Vec2): Vec2 => addVec(p, d);
  return {
    ...zone,
    origin: move(zone.origin),
    ...(zone.end ? { end: move(zone.end) } : {}),
    ...(zone.groundRibbon?.spineControlPoints
      ? {
          groundRibbon: {
            ...zone.groundRibbon,
            spineControlPoints: zone.groundRibbon.spineControlPoints.map(move),
          },
        }
      : {}),
  };
}

/** Sposta un'area col suo terreno. `delta` è in frazioni di foglio. */
export function translateZone(zone: SpawnZone, delta: Vec2): SpawnZone {
  return shiftZone(zone, allowedShift(zonePoints(zone), delta));
}

// ---------------------------------------------------------------------------
// Spina propria di un oggetto
// ---------------------------------------------------------------------------

/**
 * Dà a un oggetto la sua spina, disegnata sul foglio in coordinate [0..1].
 * I punti restano legati alla posa di questo momento: poi l'oggetto si sposta,
 * gira e cresce tutto insieme.
 */
export function setInstanceSpine(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  instanceId: string,
  points: Vec2[],
  patch: Pick<
    ElementManualOverride,
    'spineContinuity' | 'ribbonFoldStyle' | 'ribbonThicknessScale' | 'showSpineGuide'
  > = {},
): ScenePopulationSpec {
  const el = findSolved(solved, instanceId);
  if (!el || points.length < 2) return spec;
  return withOverride(settleScene(spec, solved), instanceId, {
    ...(el.locked
      ? {}
      : { headOffsetMm: subVec(el.finalHeadPos, nominalHead(spec, el)), placed: true }),
    showSpineGuide: true,
    ...patch,
    spineControlPoints: points.map((p) => ({ ...p })),
    spineFrame: {
      head: worldMmToZoneNorm(el.finalHeadPos, spec.sheet),
      angleRad: el.finalHeadAngleRad,
      scale: el.scale,
    },
  });
}
