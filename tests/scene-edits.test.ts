import { describe, expect, it } from 'vitest';
import {
  createBlankSceneSpec,
  createDefaultCustomObjectDef,
  createDefaultSpatialField,
  createDefaultSpawnZone,
  createRibbonZoneSpec,
  addCustomObjectToSpec,
  addSingleObjectToSpec,
  cloneScenePopulationSpec,
  distVec,
  duplicateInstance,
  duplicateZone,
  hitTestSolvedScene,
  listScenePopulationPresets,
  lockInstance,
  moveInstance,
  moveInstanceRoot,
  removeInstance,
  removeZoneFromSpec,
  resetInstancePose,
  setInstanceSpine,
  setZoneCount,
  solveScenePopulation,
  subVec,
  translatePointsWithinSheet,
  translateZone,
  unlockInstance,
  type ScenePopulationSpec,
  type SolvedScenePopulation,
  type SpawnDistributionLaw,
  type SpawnZoneShape,
} from '../src/core';

const LAWS: SpawnDistributionLaw[] = [
  'poisson',
  'even',
  'jittered',
  'cluster-burst',
  'gradient-density',
  'chain-walk',
];

function preset(id: string): ScenePopulationSpec {
  return cloneScenePopulationSpec(listScenePopulationPresets().find((p) => p.id === id)!);
}

function area(law: SpawnDistributionLaw, count: number, shape: SpawnZoneShape = 'rect') {
  const spec = createBlankSceneSpec({ format: 'a3' }, { seed: 'prova' });
  spec.zones = [{ ...createDefaultSpawnZone(shape, 0), distribution: law, count }];
  return spec;
}

const el = (s: SolvedScenePopulation, id: string) => s.elements.find((e) => e.instanceId === id)!;

/** Quanto si è mosso chi c'è in tutte e due le scene, e se qualcuno ha cambiato tipo. */
function others(a: SolvedScenePopulation, b: SolvedScenePopulation, skip?: string) {
  let shift = 0;
  let retyped = 0;
  for (const e of a.elements) {
    const f = el(b, e.instanceId);
    if (!f || e.instanceId === skip) continue;
    shift = Math.max(
      shift,
      distVec(e.finalHeadPos, f.finalHeadPos),
      distVec(e.anchorPos, f.anchorPos),
    );
    if (e.archetypeId !== f.archetypeId) retyped++;
  }
  return { shift, retyped };
}

describe('chi è chi: i gesti toccano solo quell’oggetto (38, 40, 42)', () => {
  for (const p of listScenePopulationPresets()) {
    const solved = solveScenePopulation(p);
    // Tre oggetti per scena: il primo, uno in mezzo, l'ultimo.
    const n = solved.elements.length;
    const picks = [...new Set([0, Math.floor(n / 2), n - 1])].map((i) => solved.elements[i]);

    it(`${p.id}: eliminare toglie proprio quello`, () => {
      for (const e of picks) {
        const after = solveScenePopulation(removeInstance(p, e.instanceId, solved));
        expect(el(after, e.instanceId)).toBeUndefined();
        expect(after.elements.length).toBe(n - 1);
        const rest = others(solved, after);
        expect(rest.retyped).toBe(0);
        expect(rest.shift).toBeLessThan(0.01);
      }
    });

    it(`${p.id}: bloccare e sbloccare non spostano niente`, () => {
      for (const e of picks) {
        const locked = lockInstance(p, solved, e.instanceId);
        const a = solveScenePopulation(locked);
        expect(el(a, e.instanceId).locked).toBe(true);
        expect(others(solved, a).shift).toBeLessThan(0.01);
        expect(el(a, e.instanceId).finalHeadAngleRad).toBeCloseTo(e.finalHeadAngleRad, 4);
        const b = solveScenePopulation(unlockInstance(locked, e.instanceId));
        expect(el(b, e.instanceId).locked).toBe(false);
        expect(others(solved, b).shift).toBeLessThan(0.1);
      }
    });

    it(`${p.id}: tirare di 1 mm sposta di 1 mm, o si ferma al margine e lo dice`, () => {
      for (const e of picks) {
        const to = { x: e.finalHeadPos.x + 0.7, y: e.finalHeadPos.y + 0.7 };
        const m = el(solveScenePopulation(moveInstance(p, solved, e.instanceId, to)), e.instanceId);
        if (!m.stoppedBy) expect(distVec(m.finalHeadPos, to)).toBeLessThan(0.05);
        if (e.reachMm > 1) expect(distVec(m.anchorPos, e.anchorPos)).toBeLessThan(0.01);
      }
    });
  }

  it('bloccato resta fermo anche con il dado e con un altro numero di fiori', () => {
    const p = preset('gradiente-anelli-corallo');
    const solved = solveScenePopulation(p);
    const e = solved.elements[5];
    let locked = lockInstance(p, solved, e.instanceId);
    locked = setZoneCount({ ...locked, seed: 'un altro' }, e.zoneId, 9);
    const after = el(solveScenePopulation(locked), e.instanceId);
    expect(distVec(after.finalHeadPos, e.finalHeadPos)).toBeLessThan(0.01);
    expect(after.archetypeId).toBe(e.archetypeId);
  });

  it('un oggetto bloccato si può ancora girare a mano', () => {
    const p = preset('variazione-tre-specie');
    const solved = solveScenePopulation(p);
    const id = solved.elements[0].instanceId;
    const locked = lockInstance(p, solved, id);
    locked.manualOverrides[id] = { ...locked.manualOverrides[id], rotationDeg: 30 };
    const turned = el(solveScenePopulation(locked), id);
    expect(turned.finalHeadAngleRad - solved.elements[0].finalHeadAngleRad).toBeCloseTo(
      Math.PI / 6,
      4,
    );
  });

  it('dopo aver tolto un fiore, i ritocchi degli altri restano ai loro padroni', () => {
    const p = area('poisson', 6);
    const solved = solveScenePopulation(p);
    const target = solved.elements[4];
    let next = moveInstance(p, solved, target.instanceId, {
      x: target.finalHeadPos.x + 12,
      y: target.finalHeadPos.y,
    });
    const moved = solveScenePopulation(next);
    next = removeInstance(next, solved.elements[1].instanceId, moved);
    const after = solveScenePopulation(next);
    expect(distVec(el(after, target.instanceId).finalHeadPos, el(moved, target.instanceId).finalHeadPos)).toBeLessThan(0.01);
  });
});

describe('quanti fiori (42)', () => {
  for (const law of LAWS) {
    it(`${law}: aggiungere, togliere e tornare indietro`, () => {
      const p = area(law, 12);
      const id = p.zones[0].id;
      const solved = solveScenePopulation(p);
      const more = setZoneCount(p, id, 13, solved);
      expect(solveScenePopulation(more).elements.length).toBe(13);
      expect(others(solved, solveScenePopulation(more)).retyped).toBe(0);
      const back = solveScenePopulation(setZoneCount(more, id, 12));
      expect(back.elements.map((e) => e.instanceId).sort()).toEqual(
        solved.elements.map((e) => e.instanceId).sort(),
      );
      // Mezzo millimetro è il resto dell'assestamento fra vicini, non un cambio di posto.
      expect(others(solved, back).shift).toBeLessThan(0.5);
    });
  }

  it('abbassando il numero, chi è stato toccato a mano resta', () => {
    const p = area('poisson', 10);
    const solved = solveScenePopulation(p);
    const last = solved.elements[9].instanceId;
    const touched = lockInstance(p, solved, last);
    const few = solveScenePopulation(setZoneCount(touched, p.zones[0].id, 3));
    expect(few.elements.length).toBe(3);
    expect(el(few, last)).toBeDefined();
  });
});

describe('spostare (39, 40, 41, 134)', () => {
  it('il piede porta con sé la testa', () => {
    const p = area('poisson', 5);
    const solved = solveScenePopulation(p);
    const e = solved.elements[2];
    const m = el(
      solveScenePopulation(
        moveInstanceRoot(p, solved, e.instanceId, { x: e.anchorPos.x + 9, y: e.anchorPos.y - 4 }),
      ),
      e.instanceId,
    );
    expect(m.anchorPos.x - e.anchorPos.x).toBeCloseTo(9, 2);
    if (!m.stoppedBy) expect(m.finalHeadPos.x - e.finalHeadPos.x).toBeCloseTo(9, 1);
  });

  it('un oggetto singolo si prende dal suo disegno, senza maniglie di area', () => {
    const blank = createBlankSceneSpec({ format: 'a4' }, { seed: 1 });
    const r = addSingleObjectToSpec(blank, 'rosetta-stelo', { x: 0.5, y: 0.3 });
    const solved = solveScenePopulation(r.spec);
    const e = el(solved, r.instanceId);
    expect(solved.zones[0].isSingleObject).toBe(true);
    for (const pt of [e.anchorPos, e.finalHeadPos, Object.values(solved.zones[0].handles)[0]]) {
      const hit = pt && hitTestSolvedScene(solved, pt, 3);
      expect(hit?.kind ?? 'niente').not.toMatch(/^zone/);
    }
  });

  it('un’area si sposta col suo terreno e al bordo si ferma intera', () => {
    const zone = {
      ...createDefaultSpawnZone('line', 0),
      groundRibbon: {
        enabled: true,
        style: 'open-loops' as const,
        amplitudeMm: 8,
        density: 1,
        spineControlPoints: [
          { x: 0.1, y: 0.5 },
          { x: 0.5, y: 0.6 },
          { x: 0.9, y: 0.5 },
        ],
      },
    };
    const moved = translateZone(zone, { x: 0.5, y: 0.1 });
    const pts = moved.groundRibbon!.spineControlPoints!;
    expect(Math.max(...pts.map((q) => q.x))).toBeLessThanOrEqual(1);
    expect(pts[1].x - pts[0].x).toBeCloseTo(0.4, 6);
    expect(moved.origin.x - zone.origin.x).toBeCloseTo(pts[0].x - 0.1, 6);
    expect(moved.origin.y - zone.origin.y).toBeCloseTo(0.1, 6);
  });
});

describe('copie (50)', () => {
  it('la copia di un oggetto è uguale all’originale, accanto', () => {
    const p = preset('gradiente-anelli-corallo');
    const solved = solveScenePopulation(p);
    for (const e of [solved.elements[0], solved.elements[10], solved.elements[25]]) {
      const copy = duplicateInstance(p, solved, e.instanceId)!;
      const after = solveScenePopulation(copy.spec);
      const c = el(after, copy.instanceId);
      expect(c.archetypeId).toBe(e.archetypeId);
      expect(c.scale).toBeCloseTo(e.scale, 6);
      expect(c.reachMm).toBeCloseTo(e.reachMm, 6);
      expect(c.finalHeadAngleRad).toBeCloseTo(e.finalHeadAngleRad, 2);
      expect(distVec(c.finalHeadPos, e.finalHeadPos)).toBeGreaterThan(3);
      const stem = subVec(c.finalHeadPos, c.anchorPos);
      expect(distVec(stem, subVec(e.finalHeadPos, e.anchorPos))).toBeLessThan(2);
    }
  });

  it('la copia di un’area porta i ritocchi e gli stessi fiori', () => {
    const p = area('poisson', 6);
    p.zones[0].size = { x: 0.3, y: 0.3 };
    const solved = solveScenePopulation(p);
    const target = solved.elements[3].instanceId;
    p.manualOverrides[target] = { instanceId: target, scale: 1.7 };
    const copy = duplicateZone(p, p.zones[0].id)!;
    const after = solveScenePopulation(copy.spec);
    const mine = after.elements.filter((e) => e.zoneId === copy.zoneId);
    expect(mine.map((e) => e.archetypeId)).toEqual(solved.elements.map((e) => e.archetypeId));
    expect(el(after, `${copy.zoneId}:3`).scale).toBeCloseTo(1.7, 6);
  });
});

describe('oggetti di Gio e regole dell’area (7, 49, 73, 132)', () => {
  it('un’area assegnata al fiore di Gio disegna quello, non rosette', () => {
    const def = { ...createDefaultCustomObjectDef(), id: 'custom-mio', name: 'Mio' };
    const spec = addCustomObjectToSpec(area('poisson', 6), def);
    spec.typeMix = { ...spec.typeMix, mode: 'single', singleArchetypeId: 'rosetta-stelo' };
    spec.zones[0].assignedArchetypes = [{ archetypeId: def.id, weight: 1 }];
    const solved = solveScenePopulation(spec);
    expect(new Set(solved.elements.map((e) => e.archetypeId))).toEqual(new Set([def.id]));
  });

  it('un grafico rimasto senza la sua area si spegne, non passa a tutto il foglio', () => {
    const spec = area('poisson', 5);
    spec.zones.push({ ...createDefaultSpawnZone('rect', 1), id: 'altra', count: 5 });
    spec.spatialFields = [
      { ...createDefaultSpatialField('scale'), id: 'f', enabled: true, zoneIds: ['altra'] },
    ];
    const next = removeZoneFromSpec(spec, 'altra');
    expect(next.spatialFields.some((f) => f.enabled)).toBe(false);
  });
});

describe('spine (74, 131)', () => {
  it('la spina di un oggetto si sposta con lui', () => {
    const p = area('poisson', 3);
    p.zones[0].assignedArchetypes = [{ archetypeId: 'nastro-aperto', weight: 1 }];
    const solved = solveScenePopulation(p);
    const e = solved.elements.find((x) => x.ribbonSpine) ?? solved.elements[0];
    const spec = setInstanceSpine(p, solved, e.instanceId, [
      { x: 0.4, y: 0.4 },
      { x: 0.5, y: 0.5 },
      { x: 0.6, y: 0.4 },
    ]);
    const before = solveScenePopulation(spec);
    const b = el(before, e.instanceId);
    const after = el(
      solveScenePopulation(
        moveInstanceRoot(spec, before, e.instanceId, {
          x: b.anchorPos.x + 10,
          y: b.anchorPos.y + 5,
        }),
      ),
      e.instanceId,
    );
    b.ribbonSpine!.controlPointsMm.forEach((q, i) => {
      expect(after.ribbonSpine!.controlPointsMm[i].x - q.x).toBeCloseTo(10, 1);
      expect(after.ribbonSpine!.controlPointsMm[i].y - q.y).toBeCloseTo(5, 1);
    });
  });

  it('un nastro tirato contro il bordo non si schiaccia', () => {
    const pts = [
      { x: 0.2, y: 0.5 },
      { x: 0.5, y: 0.7 },
      { x: 0.8, y: 0.5 },
    ];
    const moved = translatePointsWithinSheet(pts, { x: 0.6, y: 0 });
    expect(moved.map((q, i) => +(q.x - pts[i].x).toFixed(6))).toEqual([0.2, 0.2, 0.2]);
    expect(createRibbonZoneSpec(moved).groundRibbon!.spineControlPoints!.length).toBe(3);
  });
});

it('rimettere a posto toglie lo spostamento e tiene la grandezza', () => {
  const p = area('poisson', 5);
  const solved = solveScenePopulation(p);
  const id = solved.elements[1].instanceId;
  let next = moveInstance(p, solved, id, { x: 60, y: 60 });
  next.manualOverrides[id] = { ...next.manualOverrides[id], scale: 1.4 };
  next = resetInstancePose(next, id);
  expect(next.manualOverrides[id]).toEqual({ instanceId: id, scale: 1.4 });
});
