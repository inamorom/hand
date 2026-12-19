import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ARCHETYPES,
  CANVAS_FORMATS,
  SCENE_POPULATION_PRESETS,
  addCustomObjectToSpec,
  addSingleObjectToSpec,
  buildCustomArchetype,
  buildElasticConnector,
  buildRibbonSpineCurve,
  cloneScenePopulationSpec,
  computeBoundsOverlap,
  computePartBounds,
  createBlankSceneSpec,
  createDefaultCustomObjectDef,
  createDefaultSpawnZone,
  createDefaultSpatialField,
  createRibbonZoneSpec,
  createSocket,
  cubicArcLength,
  deformCubicChainsAlongSpine,
  deformRibbonAlongSpine,
  distVec,
  dotVec,
  evalCubic,
  evalCubicDeriv1,
  getElementArchetype,
  hitTestSolvedScene,
  lenVec,
  listCustomArchetypes,
  listElementArchetypes,
  listScenePopulationPresets,
  normVec,
  orientSheetSpec,
  registerElementArchetype,
  removeCustomObjectFromSpec,
  removeZoneFromSpec,
  solveScenePopulation,
  syncCustomArchetypes,
  toCompositionScene,
  worldMmToZoneNorm,
  zoneNormToWorldMm,
  type BuiltinArchetypeId,
  type ComputedPartBounds,
  type Continuity,
  type CubicBezier,
  type CustomObjectBodyKind,
  type ElasticConnectorStyle,
  type RibbonFoldStyle,
  type ScenePopulationSpec,
  type ScenePresetId,
  type SpawnDistributionLaw,
  type SpawnZoneShape,
  type SpatialFieldTarget,
} from '../src/core';
import type { Libreria } from '../src/core/grammatica';
import { renderCompositionSvg } from '../src/compositore/canvasView';

function assertFiniteSpines(spines: CubicBezier[][]): number {
  let segCount = 0;
  for (const chain of spines) {
    for (const seg of chain) {
      segCount++;
      for (const p of [seg.p0, seg.p1, seg.p2, seg.p3]) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
  }
  return segCount;
}

function tangentErrorRad(actual: { x: number; y: number }, expected: { x: number; y: number }): number {
  const a = normVec(actual);
  const b = normVec(expected);
  const c = Math.max(-1, Math.min(1, dotVec(a, b)));
  return Math.acos(c);
}

describe('scenePopulation — generic population, rigidity, elastic connectors & bounding-box engine', () => {
  it('exposes exact CANVAS_FORMATS and round-trips zoneNormToWorldMm / worldMmToZoneNorm', () => {
    expect(CANVAS_FORMATS.a4).toEqual({ label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 });
    expect(CANVAS_FORMATS.a3).toEqual({ label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 });
    expect(CANVAS_FORMATS.quadrato.widthMm).toBe(260);
    expect(CANVAS_FORMATS.panoramico.widthMm).toBe(340);

    const sheet = SCENE_POPULATION_PRESETS['tre-specie-terreno'].sheet;
    const pt = { x: 0.37, y: 0.64 };
    const world = zoneNormToWorldMm(pt, sheet);
    expect(world.x).toBeCloseTo(0.37 * 210, 8);
    expect(world.y).toBeCloseTo(0.64 * 297, 8);
    const back = worldMmToZoneNorm(world, sheet);
    expect(back.x).toBeCloseTo(pt.x, 8);
    expect(back.y).toBeCloseTo(pt.y, 8);
  });

  it('produces bit-identical geometry and telemetry for identical spec + seed', () => {
    const spec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    const run1 = solveScenePopulation(spec);
    const run2 = solveScenePopulation(spec);

    expect(run1.elements.length).toBe(run2.elements.length);
    expect(run1.telemetry.rigidPairOverlaps).toBe(run2.telemetry.rigidPairOverlaps);
    expect(run1.telemetry.budgetExceededPairs).toBe(run2.telemetry.budgetExceededPairs);
    expect(run1.telemetry.softCrossingCount).toBe(run2.telemetry.softCrossingCount);
    expect(run1.telemetry.maxDisplacementMm).toBe(run2.telemetry.maxDisplacementMm);

    for (let i = 0; i < run1.elements.length; i++) {
      const a = run1.elements[i];
      const b = run2.elements[i];
      expect(a.instanceId).toBe(b.instanceId);
      expect(a.archetypeId).toBe(b.archetypeId);
      expect(a.anchorPos).toEqual(b.anchorPos);
      expect(a.finalHeadPos).toEqual(b.finalHeadPos);
      expect(a.finalHeadAngleRad).toBe(b.finalHeadAngleRad);
      expect(a.parts.length).toBe(b.parts.length);
      for (let p = 0; p < a.parts.length; p++) {
        expect(a.parts[p].spines).toEqual(b.parts[p].spines);
      }
    }

    // Changing seed produces distinct deterministic layout
    const specAlt = cloneScenePopulationSpec(spec);
    specAlt.seed = 'different-seed-999';
    const runAlt = solveScenePopulation(specAlt);
    expect(runAlt.elements[0].finalHeadPos).not.toEqual(run1.elements[0].finalHeadPos);
  });

  it('preserves 0.000mm rigid-body geometry invariance on headOffsetMm drag while elastic connector adapts with G1 smoothness', () => {
    const baseSpec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    // Isolate a single element so no other element nudges it
    baseSpec.zones[0].count = 1;
    baseSpec.solver.iterations = 0;
    const before = solveScenePopulation(baseSpec);
    const elBefore = before.elements[0];
    const headBefore = elBefore.parts.find((p) => p.role === 'body' || p.role === 'crown')!;
    const stemBefore = elBefore.parts.find((p) => p.role === 'connector')!;

    const segLengthsBefore = headBefore.spines.flat().map((seg) => cubicArcLength(seg));
    const chordBefore = headBefore.spines.flat().map((seg) => distVec(seg.p0, seg.p3));

    // Drag rigid body by (+30, +20) mm
    const draggedSpec = cloneScenePopulationSpec(baseSpec);
    draggedSpec.manualOverrides[elBefore.instanceId] = {
      instanceId: elBefore.instanceId,
      headOffsetMm: { x: 30, y: 20 },
    };
    const after = solveScenePopulation(draggedSpec);
    const elAfter = after.elements[0];
    const headAfter = elAfter.parts.find((p) => p.role === 'body' || p.role === 'crown')!;
    const stemAfter = elAfter.parts.find((p) => p.role === 'connector')!;

    // Anchor stayed strictly fixed
    expect(distVec(elAfter.anchorPos, elBefore.anchorPos)).toBeLessThan(1e-9);
    // Rigid body shifted by exact (+30, +20) mm
    expect(elAfter.finalHeadPos.x - elBefore.finalHeadPos.x).toBeCloseTo(30, 8);
    expect(elAfter.finalHeadPos.y - elBefore.finalHeadPos.y).toBeCloseTo(20, 8);
    expect(elAfter.hasManualOverride).toBe(true);

    // Rigid body segment arc lengths & chords are 100% undistorted (0.000mm error)
    const segLengthsAfter = headAfter.spines.flat().map((seg) => cubicArcLength(seg));
    const chordAfter = headAfter.spines.flat().map((seg) => distVec(seg.p0, seg.p3));
    expect(segLengthsAfter.length).toBe(segLengthsBefore.length);
    for (let i = 0; i < segLengthsBefore.length; i++) {
      expect(Math.abs(segLengthsAfter[i] - segLengthsBefore[i])).toBeLessThan(1e-7);
      expect(Math.abs(chordAfter[i] - chordBefore[i])).toBeLessThan(1e-7);
    }

    // Soft connector smoothly re-routed from fixed anchor to dragged head with exact G1 tangents (< 1e-3 rad)
    const stemChain = stemAfter.spines[0];
    expect(stemChain.length).toBeGreaterThan(0);
    expect(distVec(stemChain[0].p0, elAfter.anchorPos)).toBeLessThan(1e-6);
    expect(distVec(stemChain[stemChain.length - 1].p3, elAfter.finalHeadPos)).toBeLessThan(1e-6);
    expect(stemChain).not.toEqual(stemBefore.spines[0]);

    const startErr = tangentErrorRad(evalCubicDeriv1(stemChain[0], 0), stemAfter.entrySocket.tangent);
    const endErr = tangentErrorRad(
      evalCubicDeriv1(stemChain[stemChain.length - 1], 1),
      stemAfter.exitSocket.tangent,
    );
    expect(startErr).toBeLessThan(1e-3);
    expect(endErr).toBeLessThan(1e-3);
  });

  it('synthesizes all 6 elastic connector styles with exact G1 endpoint & interior continuity', () => {
    const styles: ElasticConnectorStyle[] = [
      's-arc',
      'looping-stem',
      'helical-coil',
      'elastic-arch',
      'taut-bridge',
      'ribbon-flow',
    ];
    const start = createSocket({ x: 40, y: 30 }, { x: 0.2, y: 1 }, 'free', 'G1');
    const end = createSocket({ x: 115, y: 155 }, { x: -0.15, y: 1 }, 'free', 'G1');

    for (const style of styles) {
      const chains = buildElasticConnector(start, end, style, {
        restReachMm: 110,
        loopCount: 3,
        aspectRatio: 1.1,
        flexibility: 0.9,
        slackFactor: 1.35,
        seed: 12345,
      });
      expect(chains.length).toBe(1);
      const chain = chains[0];
      expect(chain.length).toBeGreaterThanOrEqual(1);
      assertFiniteSpines(chains);

      // Exact endpoint positions
      expect(distVec(chain[0].p0, start.pos)).toBeLessThan(1e-6);
      expect(distVec(chain[chain.length - 1].p3, end.pos)).toBeLessThan(1e-6);

      // Exact G1 endpoint tangents (< 1e-3 rad)
      expect(tangentErrorRad(evalCubicDeriv1(chain[0], 0), start.tangent)).toBeLessThan(1e-3);
      expect(
        tangentErrorRad(evalCubicDeriv1(chain[chain.length - 1], 1), end.tangent),
      ).toBeLessThan(1e-3);

      // Interior G1 continuity across every cubic junction
      for (let i = 0; i < chain.length - 1; i++) {
        expect(distVec(chain[i].p3, chain[i + 1].p0)).toBeLessThan(1e-6);
        const outTan = evalCubicDeriv1(chain[i], 1);
        const inTan = evalCubicDeriv1(chain[i + 1], 0);
        if (lenVec(outTan) > 1e-4 && lenVec(inTan) > 1e-4) {
          expect(tangentErrorRad(outTan, inTan)).toBeLessThan(0.05);
        }
      }
    }
  });

  it('computes exact pairwise overlaps across all 6 combinations of circle, capsule, and obb', () => {
    const mkCircle = (id: string, x: number, y: number, r: number): ComputedPartBounds => ({
      partId: id,
      role: 'body',
      rigidity: 'rigid',
      overlapRule: 'forbid',
      boundsKind: 'circle',
      paddingMm: 0,
      center: { x, y },
      radiusMm: r,
      aabb: { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r },
      collided: false,
      overlapCount: 0,
      exceedsBudget: false,
    });
    const mkCapsule = (
      id: string,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      r: number,
    ): ComputedPartBounds => ({
      partId: id,
      role: 'body',
      rigidity: 'rigid',
      overlapRule: 'forbid',
      boundsKind: 'capsule',
      paddingMm: 0,
      center: { x: 0.5 * (ax + bx), y: 0.5 * (ay + by) },
      segmentA: { x: ax, y: ay },
      segmentB: { x: bx, y: by },
      radiusMm: r,
      aabb: {
        minX: Math.min(ax, bx) - r,
        minY: Math.min(ay, by) - r,
        maxX: Math.max(ax, bx) + r,
        maxY: Math.max(ay, by) + r,
      },
      collided: false,
      overlapCount: 0,
      exceedsBudget: false,
    });
    const mkObb = (
      id: string,
      x: number,
      y: number,
      hx: number,
      hy: number,
      angleRad = 0,
    ): ComputedPartBounds => {
      const ca = Math.abs(Math.cos(angleRad));
      const sa = Math.abs(Math.sin(angleRad));
      const ex = ca * hx + sa * hy;
      const ey = sa * hx + ca * hy;
      return {
        partId: id,
        role: 'body',
        rigidity: 'rigid',
        overlapRule: 'forbid',
        boundsKind: 'obb',
        paddingMm: 0,
        center: { x, y },
        halfExtents: { x: hx, y: hy },
        angleRad,
        aabb: { minX: x - ex, minY: y - ey, maxX: x + ex, maxY: y + ey },
        collided: false,
        overlapCount: 0,
        exceedsBudget: false,
      };
    };

    // 1. circle–circle
    const ccHit = computeBoundsOverlap(mkCircle('a', 0, 0, 10), mkCircle('b', 14, 0, 10));
    expect(ccHit.overlapping).toBe(true);
    expect(ccHit.depthMm).toBeCloseTo(6, 5);
    expect(ccHit.normalAB.x).toBeCloseTo(1, 5);
    expect(computeBoundsOverlap(mkCircle('a', 0, 0, 10), mkCircle('b', 25, 0, 10)).overlapping).toBe(false);

    // 2. circle–capsule & symmetry
    const cCapHit = computeBoundsOverlap(mkCircle('c', 5, 6, 4), mkCapsule('k', 0, 0, 10, 0, 4));
    expect(cCapHit.overlapping).toBe(true);
    expect(cCapHit.depthMm).toBeCloseTo(2, 5);
    const capCHit = computeBoundsOverlap(mkCapsule('k', 0, 0, 10, 0, 4), mkCircle('c', 5, 6, 4));
    expect(capCHit.overlapping).toBe(true);
    expect(capCHit.normalAB.y).toBeCloseTo(-cCapHit.normalAB.y, 5);

    // 3. capsule–capsule
    const capCapHit = computeBoundsOverlap(
      mkCapsule('k1', 0, 0, 0, 20, 4),
      mkCapsule('k2', 5, 5, 5, 25, 4),
    );
    expect(capCapHit.overlapping).toBe(true);
    expect(capCapHit.depthMm).toBeCloseTo(3, 5);

    // 4. obb–obb (rotated 45°)
    const obbHit = computeBoundsOverlap(
      mkObb('o1', 0, 0, 10, 5, Math.PI / 4),
      mkObb('o2', 10, 0, 10, 5, 0),
    );
    expect(obbHit.overlapping).toBe(true);
    expect(obbHit.depthMm).toBeGreaterThan(0);
    expect(computeBoundsOverlap(mkObb('o1', 0, 0, 5, 5), mkObb('o2', 20, 0, 5, 5)).overlapping).toBe(false);

    // 5. circle–obb (both exterior grazing and deep interior containment)
    const cObbOut = computeBoundsOverlap(mkCircle('c', 12, 0, 5), mkObb('o', 0, 0, 10, 6));
    expect(cObbOut.overlapping).toBe(true);
    expect(cObbOut.depthMm).toBeCloseTo(3, 5);
    const cObbIn = computeBoundsOverlap(mkCircle('c', 2, 0, 3), mkObb('o', 0, 0, 10, 6));
    expect(cObbIn.overlapping).toBe(true);
    expect(cObbIn.depthMm).toBeGreaterThan(5);

    // 6. capsule–obb (exterior & intersecting)
    const capObbOut = computeBoundsOverlap(
      mkCapsule('k', 13, -4, 13, 4, 5),
      mkObb('o', 0, 0, 10, 6),
    );
    expect(capObbOut.overlapping).toBe(true);
    expect(capObbOut.depthMm).toBeCloseTo(2, 5);
    const capObbCross = computeBoundsOverlap(
      mkCapsule('k', -12, 0, 12, 0, 3),
      mkObb('o', 0, 0, 5, 5),
    );
    expect(capObbCross.overlapping).toBe(true);
    expect(capObbCross.depthMm).toBeGreaterThan(5);
  });

  it('converges crowded rigid spawns to 0 budget-exceeded overlaps while keeping locked instances at 0.000mm movement', () => {
    const spec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    spec.zones[0].shape = 'cluster';
    spec.zones[0].origin = { x: 0.5, y: 0.25 };
    spec.zones[0].size = { x: 0.12, y: 0.08 };
    spec.zones[0].count = 6;
    spec.zones[0].reachMm = 70;
    spec.zones[0].fanSpreadDeg = 6;
    spec.typeMix.mode = 'single';
    spec.typeMix.singleArchetypeId = 'rosetta-stelo';

    // First verify raw unrelaxed spawn IS crowded (> 0 overlaps)
    const unrelaxedSpec = cloneScenePopulationSpec(spec);
    unrelaxedSpec.solver.iterations = 0;
    const unrelaxed = solveScenePopulation(unrelaxedSpec);
    expect(unrelaxed.telemetry.iterationsRun).toBe(0);
    expect(unrelaxed.telemetry.maxDisplacementMm).toBe(0);
    expect(unrelaxed.telemetry.budgetExceededPairs).toBeGreaterThan(0);

    // Lock instance #2 and solve with strict maxAllowedRigidOverlaps: 0
    const lockedId = unrelaxed.elements[2].instanceId;
    const relaxedSpec = cloneScenePopulationSpec(spec);
    relaxedSpec.solver.iterations = 40;
    relaxedSpec.solver.repulsionStrength = 1.0;
    relaxedSpec.solver.stemElasticity = 0.9;
    relaxedSpec.solver.maxAllowedRigidOverlaps = 0;
    relaxedSpec.manualOverrides[lockedId] = { instanceId: lockedId, locked: true };

    const relaxed = solveScenePopulation(relaxedSpec);
    expect(relaxed.telemetry.budgetExceededPairs).toBe(0);
    expect(relaxed.telemetry.rigidPairOverlaps).toBe(0);
    expect(relaxed.telemetry.converged).toBe(true);
    expect(relaxed.telemetry.outOfMarginCount).toBe(0);

    // Locked element moved literally 0.000mm
    const lockedEl = relaxed.elements.find((e) => e.instanceId === lockedId)!;
    expect(lockedEl.locked).toBe(true);
    expect(lockedEl.displacement.lengthMm).toBe(0);
    expect(distVec(lockedEl.finalHeadPos, lockedEl.restHeadPos)).toBe(0);
    // Unlocked neighbors moved out of its way
    expect(relaxed.telemetry.maxDisplacementMm).toBeGreaterThan(5);
  });

  it('permits soft connector crossings when allowSoftOverlap is true and honors overlap budgets + suspendRepulsion', () => {
    // Crossing stems: left anchor points right, right anchor points left
    const spec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    spec.zones = [
      {
        ...createDefaultSpawnZone('line', 0),
        id: 'z-cross',
        origin: { x: 0.25, y: 0.2 },
        end: { x: 0.75, y: 0.2 },
        count: 2,
        fanSpreadDeg: -70, // fans inward so stems deliberately cross!
        angleJitterDeg: 0,
        reachMm: 130,
        growthAngleDeg: 90,
      },
    ];
    spec.typeMix.mode = 'single';
    spec.typeMix.singleArchetypeId = 'rosetta-stelo';
    spec.solver.allowSoftOverlap = true;
    spec.solver.iterations = 25;
    spec.solver.maxAllowedRigidOverlaps = 0;

    const solved = solveScenePopulation(spec);
    expect(solved.telemetry.budgetExceededPairs).toBe(0);
    expect(solved.telemetry.softCrossingCount).toBeGreaterThanOrEqual(1);
    expect(solved.telemetry.softCrossingPoints.length).toBe(solved.telemetry.softCrossingCount);

    // Test limit budget: overlapRule 'limit' + maxOverlaps: 1 tolerates 1 overlap without exceeding budget
    const budgetSpec = cloneScenePopulationSpec(spec);
    budgetSpec.zones[0].origin = { x: 0.48, y: 0.3 };
    budgetSpec.zones[0].end = { x: 0.52, y: 0.3 };
    budgetSpec.zones[0].fanSpreadDeg = 0;
    budgetSpec.zones[0].reachMm = 60;
    budgetSpec.rigidityPolicy.rigidOverlapRule = 'limit';
    budgetSpec.solver.maxAllowedRigidOverlaps = 1;
    budgetSpec.solver.iterations = 0;
    budgetSpec.manualOverrides['z-cross:0'] = {
      instanceId: 'z-cross:0',
      bodyRigidity: { overlapRule: 'limit', maxOverlaps: 1 },
    };
    budgetSpec.manualOverrides['z-cross:1'] = {
      instanceId: 'z-cross:1',
      bodyRigidity: { overlapRule: 'limit', maxOverlaps: 1 },
    };
    const budgeted = solveScenePopulation(budgetSpec);
    expect(budgeted.telemetry.rigidPairOverlaps).toBeGreaterThan(0);
    expect(budgeted.telemetry.budgetExceededPairs).toBe(0);

    // Test suspendRepulsion (#84 Alt+drag): element stays overlapping without repulsion push
    const altSpec = cloneScenePopulationSpec(budgetSpec);
    altSpec.rigidityPolicy.rigidOverlapRule = 'forbid';
    altSpec.solver.maxAllowedRigidOverlaps = 0;
    altSpec.solver.iterations = 25;
    altSpec.manualOverrides = {
      'z-cross:0': { instanceId: 'z-cross:0', suspendRepulsion: true },
      'z-cross:1': { instanceId: 'z-cross:1', suspendRepulsion: true },
    };
    const altSolved = solveScenePopulation(altSpec);
    expect(altSolved.elements[0].displacement.lengthMm).toBeLessThan(1e-6);
  });

  it('evaluates Rule-3 spatial fields (step/C0/C1/C2) modulating scale, aspectRatio, and density monotonically', () => {
    // 1. Verify gradiente-anelli-corallo (094452905): big circles (u=0) -> slim vertical ovals (u=1) + branching shoot & touching links
    const coralSpec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['gradiente-anelli-corallo']);
    const coral = solveScenePopulation(coralSpec);
    const mainChain = coral.elements.filter((e) => e.zoneId === 'zone-diagonale');
    const sideBranch = coral.elements.filter((e) => e.zoneId === 'zone-ramo-corallo');
    expect(mainChain.length).toBe(22);
    expect(sideBranch.length).toBe(5);
    expect(coral.elements.length).toBe(27);
    expect(coral.telemetry.rigidPairOverlaps).toBeGreaterThanOrEqual(4);
    expect(coral.telemetry.budgetExceededPairs).toBe(0);

    const first = mainChain[0];
    const last = mainChain[mainChain.length - 1];
    expect(first.scale).toBeGreaterThan(last.scale * 2.0);
    expect(last.aspectRatio).toBeGreaterThan(first.aspectRatio * 2.0);
    // Monotonic scale decrease & monotonic aspectRatio increase along main chain zoneU
    for (let i = 1; i < mainChain.length; i++) {
      expect(mainChain[i].scale).toBeLessThanOrEqual(mainChain[i - 1].scale + 1e-6);
      expect(mainChain[i].aspectRatio).toBeGreaterThanOrEqual(mainChain[i - 1].aspectRatio - 1e-6);
    }
    expect(coral.fieldSamples.length).toBe(3 * 70); // 3 enabled fields × 10×7 grid

    // 2. Verify step / C0 / C1 / C2 knots and density field warp
    const stepSpec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    stepSpec.zones[0].shape = 'line';
    stepSpec.zones[0].origin = { x: 0.1, y: 0.25 };
    stepSpec.zones[0].end = { x: 0.9, y: 0.25 };
    stepSpec.zones[0].count = 12;
    stepSpec.zones[0].distribution = 'even';
    stepSpec.spatialFields = [
      {
        id: 'step-scale',
        label: 'Scala a gradino',
        enabled: true,
        axis: 'along-zone',
        target: 'scale',
        combineMode: 'replace',
        valueMin: 0.3,
        valueMax: 2.5,
        unit: '×',
        knots: [
          { u: 0, v: 0.6, continuity: 'step', spanMode: 'step' },
          { u: 0.5, v: 1.6, continuity: 'C0', spanMode: 'linear' },
          { u: 1, v: 1.6, continuity: 'C2', spanMode: 'auto' },
        ],
      },
      {
        id: 'density-right',
        label: 'Densità destra',
        enabled: true,
        axis: 'along-zone',
        target: 'density',
        combineMode: 'replace',
        valueMin: 0.1,
        valueMax: 4.0,
        unit: '×',
        knots: [
          { u: 0, v: 0.2, continuity: 'C1', spanMode: 'auto' },
          { u: 0.5, v: 0.5, continuity: 'C1', spanMode: 'auto' },
          { u: 1, v: 3.0, continuity: 'C2', spanMode: 'auto' },
        ],
      },
    ];
    const stepSolved = solveScenePopulation(stepSpec);
    const leftHalf = stepSolved.elements.filter((e) => e.zoneU < 0.5);
    const rightHalf = stepSolved.elements.filter((e) => e.zoneU >= 0.5);
    // Density field concentrates significantly more anchors on the right half (u >= 0.5)
    expect(rightHalf.length).toBeGreaterThan(leftHalf.length);
    // Step discontinuity cleanly jumps scale from 0.6 on left to 1.6 on right
    for (const el of leftHalf) expect(el.scale).toBeCloseTo(0.6, 5);
    for (const el of rightHalf) expect(el.scale).toBeCloseTo(1.6, 5);
  });

  it('validates all 8 built-in archetypes, open registry & grammatica bridge', () => {
    const ids: BuiltinArchetypeId[] = [
      'rosetta-stelo',
      'gomitolo-spirale',
      'stelo-baffi',
      'lobi-impilati',
      'colonna-elica',
      'anello-gradiente',
      'anemone-viticci',
      'nastro-continuo',
    ];
    expect(listElementArchetypes().length).toBeGreaterThanOrEqual(8);

    for (const id of ids) {
      const arch = BUILTIN_ARCHETYPES[id];
      expect(getElementArchetype(id).id).toBe(id);
      expect(arch.iconSvgPath.length).toBeGreaterThan(10);
      const localParts = arch.buildLocalParts({
        instanceId: `test:${id}`,
        seed: 777,
        scale: 1.0,
        reachMm: Math.max(50, arch.defaultReachMm),
        aspectRatio: arch.defaultAspectRatio,
        loopCount: arch.defaultLoopCount,
        flexibility: 0.5,
      });
      expect(localParts.length).toBeGreaterThanOrEqual(1);
      let totalSegs = 0;
      for (const lp of localParts) {
        totalSegs += assertFiniteSpines(lp.spines);
        const b = computePartBounds(lp.spines, 'obb', 1.5, lp.obbAlign ?? 'local-frame');
        expect(b.aabb.maxX - b.aabb.minX).toBeGreaterThan(0);
      }
      expect(totalSegs).toBeGreaterThan(0);
    }

    // Register a custom archetype backed by src/core/grammatica!
    const customLib: Libreria = {
      ArcoTest: {
        tipo: 'linea',
        nome: 'ArcoTest',
        forma: {
          punti: [
            { x: 0, y: 0 },
            { x: 8, y: 5 },
            { x: 16, y: 0 },
          ],
        },
      },
    };
    registerElementArchetype({
      id: 'custom-grammatica-arco',
      label: 'Arco Grammatica',
      shortLabel: 'Arco',
      description: 'Test adapter per src/core/grammatica',
      iconSvgPath: 'M2 18 Q12 4 22 18',
      defaultReachMm: 40,
      defaultLoopCount: 1,
      defaultAspectRatio: 1,
      parts: BUILTIN_ARCHETYPES['rosetta-stelo'].parts,
      grammarSource: { libreria: customLib, radice: 'ArcoTest', scaleMm: 1.2 },
      buildLocalParts: undefined as unknown as (
        input: import('../src/core').ArchetypeBuildInput,
      ) => import('../src/core').LocalPartGeometry[],
    });
    const custom = getElementArchetype('custom-grammatica-arco');
    expect(custom.id).toBe('custom-grammatica-arco');
    const built = custom.buildLocalParts({
      instanceId: 'custom:0',
      seed: 1,
      scale: 1,
      reachMm: 40,
      aspectRatio: 1,
      loopCount: 1,
      flexibility: 0.5,
    });
    expect(assertFiniteSpines(built[0].spines)).toBeGreaterThan(0);
  });

  it('solves all 7 curated Gio presets cleanly (including Copia Esatta & Variazione Libera) and exports via toCompositionScene', () => {
    const presetIds: ScenePresetId[] = [
      'tre-specie-terreno',
      'variazione-tre-specie',
      'gomitolo-elicoidale',
      'cespuglio-diagonale-baffi',
      'gradiente-anelli-corallo',
      'due-fasce-radici',
      'nastro-arioso-foglio',
    ];
    const listed = listScenePopulationPresets();
    expect(listed.map((p) => p.id)).toEqual(presetIds);

    for (const id of presetIds) {
      const preset = SCENE_POPULATION_PRESETS[id];
      expect(preset.monochromeBlack).toBe(true);
      const solved = solveScenePopulation(preset);
      expect(solved.elements.length).toBeGreaterThan(0);
      expect(solved.telemetry.elementCount).toBe(solved.elements.length);
      expect(solved.telemetry.budgetExceededPairs).toBe(0);
      expect(solved.telemetry.outOfMarginCount).toBe(0);
      expect(solved.telemetry.solverMs).toBeGreaterThanOrEqual(0);

      for (const el of solved.elements) {
        expect(el.inkColor).toBe('#111214');
        for (const part of el.parts) {
          assertFiniteSpines(part.spines);
        }
      }

      const scene = toCompositionScene(solved, {
        penId: preset.penId,
        monochromeBlack: true,
      });
      expect(scene.id).toBe(id);
      expect(scene.strokes.length).toBeGreaterThan(0);
      expect(scene.boundsMm.width).toBe(preset.sheet.widthMm);
      expect(scene.boundsMm.height).toBe(preset.sheet.heightMm);
      expect(scene.strokes.every((s) => s.inkColor === '#111214')).toBe(true);
    }

    // Tentativo 1 — Copia Esatta (094415976): 1 convergent root -> 3 distinct species + cursive ground ribbon
    const copia = solveScenePopulation(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    expect(copia.elements.map((e) => e.archetypeId)).toEqual([
      'rosetta-stelo',
      'lobi-impilati',
      'colonna-elica',
    ]);
    expect(copia.elements[0].loopCount).toBe(1);
    expect(copia.zones.some((z) => z.groundRibbonSpines.length > 0)).toBe(true);
    expect(copia.telemetry.rigidPairOverlaps).toBe(0);
    expect(copia.telemetry.budgetExceededPairs).toBe(0);

    // Tentativo 2 — Variazione Libera: 2 asymmetric root clusters, soft crossing stems, 0 rigid conflicts
    const variazione = solveScenePopulation(SCENE_POPULATION_PRESETS['variazione-tre-specie']);
    expect(variazione.elements.length).toBe(5);
    expect(new Set(variazione.elements.map((e) => e.archetypeId)).size).toBe(5);
    expect(variazione.zones.some((z) => z.groundRibbonSpines.length > 0)).toBe(true);
    expect(variazione.telemetry.softCrossingCount).toBeGreaterThanOrEqual(1);
    expect(variazione.telemetry.rigidPairOverlaps).toBe(0);
    expect(variazione.telemetry.budgetExceededPairs).toBe(0);
  });

  it('covers all 6 zone shapes, 6 distribution laws, default factories, and hitTestSolvedScene', () => {
    const shapes: SpawnZoneShape[] = ['line', 'band', 'rect', 'ellipse', 'arc-curve', 'cluster'];
    const laws: SpawnDistributionLaw[] = [
      'poisson',
      'even',
      'jittered',
      'cluster-burst',
      'gradient-density',
      'chain-walk',
    ];
    const targets: SpatialFieldTarget[] = [
      'scale',
      'reachMm',
      'leanDeg',
      'aspectRatio',
      'loopCount',
      'rigidity',
      'density',
    ];

    for (const target of targets) {
      const f = createDefaultSpatialField(target, 'x');
      expect(f.target).toBe(target);
      expect(f.knots.length).toBeGreaterThanOrEqual(2);
    }

    for (let i = 0; i < shapes.length; i++) {
      const zone = createDefaultSpawnZone(shapes[i], i);
      zone.distribution = laws[i];
      zone.count = 5;
      zone.groundRibbon = {
        enabled: true,
        style: i % 3 === 0 ? 'scribble-soil' : i % 3 === 1 ? 'root-tangle' : 'wave-line',
        amplitudeMm: 6,
        density: 1.0,
      };
      const spec: ScenePopulationSpec = {
        ...cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['tre-specie-terreno']),
        zones: [zone],
        spatialFields: [],
      };
      const solved = solveScenePopulation(spec);
      expect(solved.elements.length).toBe(5);
      expect(solved.zones[0].groundRibbonSpines.length).toBeGreaterThan(0);
      expect(assertFiniteSpines(solved.zones[0].groundRibbonSpines)).toBeGreaterThan(0);
    }

    // Hit-testing verification
    const solved = solveScenePopulation(SCENE_POPULATION_PRESETS['tre-specie-terreno']);
    const el0 = solved.elements[0];
    const bodyPart = el0.parts.find((p) => p.role === 'body' || p.role === 'crown')!;
    const hitBody = hitTestSolvedScene(solved, bodyPart.bounds.center, 4);
    expect(hitBody).toEqual({
      kind: 'instance-body',
      instanceId: el0.instanceId,
      partId: bodyPart.partId,
    });

    const hitAnchor = hitTestSolvedScene(solved, el0.anchorPos, 4);
    expect(hitAnchor).toEqual({ kind: 'instance-anchor', instanceId: el0.instanceId });

    const z0 = solved.zones[0];
    const hitDensity = hitTestSolvedScene(solved, z0.handles.densityHandle, 4);
    expect(hitDensity).toEqual({
      kind: 'zone-handle',
      zoneId: z0.zoneId,
      handle: 'densityHandle',
    });

    // Empty top-left margin corner returns null
    expect(hitTestSolvedScene(solved, { x: 2, y: 295 }, 2)).toBeNull();
  });

  it('solves 40 mixed elements interactively fast (CI-safe performance gate)', () => {
    const spec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['due-fasce-radici']);
    spec.zones[0].count = 18;
    spec.zones[1].count = 22;
    spec.solver.iterations = 30;

    // Warm up JIT once, then measure BOTH cold-seed and warm-drag solves
    solveScenePopulation(spec);

    const coldSpec = cloneScenePopulationSpec(spec);
    coldSpec.seed = 'perf-cold-40';
    const tCold0 = performance.now();
    const solvedCold = solveScenePopulation(coldSpec);
    const coldMs = performance.now() - tCold0;

    expect(solvedCold.telemetry.elementCount).toBe(40);
    expect(coldMs).toBeLessThan(120);
    expect(solvedCold.telemetry.solverMs).toBeLessThan(120);

    // Drag frame (LRU cache hit on all 40 prototypes!)
    const dragSpec = cloneScenePopulationSpec(coldSpec);
    const targetId = solvedCold.elements[20].instanceId;
    dragSpec.manualOverrides[targetId] = {
      instanceId: targetId,
      headOffsetMm: { x: 24, y: -15 },
    };
    const tDrag0 = performance.now();
    const solvedDrag = solveScenePopulation(dragSpec);
    const dragMs = performance.now() - tDrag0;

    expect(solvedDrag.telemetry.elementCount).toBe(40);
    expect(dragMs).toBeLessThan(60);
  });

  it('creates blank canvas specs with A5 format and orientSheetSpec (0 elements, converged, valid SVG/CompositionScene, 0 NaNs)', () => {
    expect(CANVAS_FORMATS.a5).toEqual({
      label: 'A5 (148 × 210 mm)',
      widthMm: 148,
      heightMm: 210,
    });

    // Default A4 blank sheet
    const defaultBlank = createBlankSceneSpec();
    expect(defaultBlank.id).toBe('foglio-bianco');
    expect(defaultBlank.sheet).toEqual({
      format: 'a4',
      widthMm: 210,
      heightMm: 297,
      marginMm: 10,
    });
    expect(defaultBlank.zones).toEqual([]);
    expect(defaultBlank.customObjects).toEqual([]);

    // Named A5 sheet + Portrait <-> Landscape flip
    const a5Blank = createBlankSceneSpec({ format: 'a5' }, { title: 'Schizzo A5' });
    expect(a5Blank.sheet.widthMm).toBe(148);
    expect(a5Blank.sheet.heightMm).toBe(210);
    expect(a5Blank.title).toBe('Schizzo A5');

    const landscape = orientSheetSpec(a5Blank.sheet, 'landscape');
    expect(landscape.widthMm).toBe(210);
    expect(landscape.heightMm).toBe(148);
    const portrait = orientSheetSpec(landscape, 'portrait');
    expect(portrait.widthMm).toBe(148);
    expect(portrait.heightMm).toBe(210);

    // Custom sheet dimension clamping [40, 1200]
    const clamped = createBlankSceneSpec({ format: 'custom', widthMm: 10, heightMm: 5000 });
    expect(clamped.sheet.widthMm).toBe(40);
    expect(clamped.sheet.heightMm).toBe(1200);

    // Solve empty sheet cleanly with 0 NaNs
    const solved = solveScenePopulation(a5Blank);
    expect(solved.elements).toEqual([]);
    expect(solved.zones).toEqual([]);
    expect(solved.telemetry.elementCount).toBe(0);
    expect(solved.telemetry.converged).toBe(true);
    expect(solved.telemetry.avgDisplacementMm).toBe(0);
    expect(solved.telemetry.maxDisplacementMm).toBe(0);
    expect(solved.telemetry.rigidPairOverlaps).toBe(0);
    expect(solved.telemetry.budgetExceededPairs).toBe(0);
    expect(solved.telemetry.outOfMarginCount).toBe(0);
    expect(Number.isFinite(solved.telemetry.solverMs)).toBe(true);

    // CompositionScene & SVG export & hit-testing on empty sheet
    const comp = toCompositionScene(solved);
    expect(comp.strokes).toEqual([]);
    expect(comp.boundsMm).toEqual({ x: 0, y: 0, width: 148, height: 210 });

    const svg = renderCompositionSvg(solved, { includeMargins: true });
    expect(svg).toContain('<svg ');
    expect(svg).toContain('width="148mm"');
    expect(svg).toContain('height="210mm"');
    expect(svg).not.toContain('NaN');
    expect(hitTestSolvedScene(solved, { x: 74, y: 105 }, 4)).toBeNull();
  });

  it('bends ribbons cleanly along G0/G1/C1/G2 spines without hairpin caustic blowups and exposes hit-testable SolvedRibbonSpine', () => {
    const continuities: Continuity[] = ['G0', 'G1', 'C1', 'G2'];
    const styles: RibbonFoldStyle[] = ['scribble-soil', 'root-tangle', 'wave-line', 'open-loops'];

    const straightPts = [
      { x: 20, y: 100 },
      { x: 100, y: 100 },
      { x: 180, y: 100 },
    ];
    const bentPts = [
      { x: 20, y: 100 },
      { x: 100, y: 165 },
      { x: 180, y: 100 },
    ];

    for (const cont of continuities) {
      const guide = buildRibbonSpineCurve(bentPts, cont);
      expect(guide.length).toBe(2);
      assertFiniteSpines([guide]);
      expect(distVec(guide[0].p0, bentPts[0])).toBeLessThan(1e-6);
      expect(distVec(guide[guide.length - 1].p3, bentPts[2])).toBeLessThan(1e-6);

      for (const style of styles) {
        const straight = deformRibbonAlongSpine(straightPts, {
          style,
          amplitudeMm: 12,
          density: 1.0,
          seed: 'ribbon-bend-test',
          continuity: cont,
        });
        const bent = deformRibbonAlongSpine(bentPts, {
          style,
          amplitudeMm: 12,
          density: 1.0,
          seed: 'ribbon-bend-test',
          continuity: cont,
        });
        expect(assertFiniteSpines(straight)).toBeGreaterThan(0);
        expect(assertFiniteSpines(bent)).toBeGreaterThan(0);
        // Bending middle vertex upward by +65mm must shift ribbon center significantly upward
        const bStraight = computePartBounds(straight, 'obb', 0, 'local-frame');
        const bBent = computePartBounds(bent, 'obb', 0, 'local-frame');
        expect(bBent.center.y - bStraight.center.y).toBeGreaterThan(15);
      }
    }

    // Tight ~180° hairpin non-blowup stress test across G0, G1, G2
    const hairpinPts = [
      { x: 30, y: 120 },
      { x: 170, y: 120 },
      { x: 32, y: 123 },
    ];
    for (const cont of ['G0', 'G1', 'G2'] as Continuity[]) {
      const guide = buildRibbonSpineCurve(hairpinPts, cont);
      const guideAabb = computePartBounds([guide], 'obb', 0, 'local-frame').aabb;
      const deformed = deformRibbonAlongSpine(hairpinPts, {
        style: 'open-loops',
        amplitudeMm: 18,
        density: 1.2,
        seed: 'hairpin-stress',
        continuity: cont,
        thicknessScale: 1.5,
        foldDamping: 0.9,
      });
      expect(assertFiniteSpines(deformed)).toBeGreaterThan(0);
      // Every Bézier control point stays strictly bounded around the spine curve (zero caustic spikes)
      const maxAllow = 18 * 1.5 * 3.0;
      for (const chain of deformed) {
        for (const seg of chain) {
          for (const pt of [seg.p0, seg.p1, seg.p2, seg.p3]) {
            expect(pt.x).toBeGreaterThan(guideAabb.minX - maxAllow);
            expect(pt.x).toBeLessThan(guideAabb.maxX + maxAllow);
            expect(pt.y).toBeGreaterThan(guideAabb.minY - maxAllow);
            expect(pt.y).toBeLessThan(guideAabb.maxY + maxAllow);
          }
        }
      }
    }

    // deformCubicChainsAlongSpine on nastro-continuo local geometry
    const localNastro = BUILTIN_ARCHETYPES['nastro-continuo'].buildLocalParts({
      instanceId: 'nastro:0',
      seed: 42,
      scale: 1,
      reachMm: 46,
      aspectRatio: 1.1,
      loopCount: 3,
      flexibility: 0.45,
    });
    const sCurvePts = [
      { x: 30, y: 60 },
      { x: 90, y: 150 },
      { x: 150, y: 80 },
      { x: 190, y: 190 },
    ];
    const deformedNastro = deformCubicChainsAlongSpine(localNastro[0].spines, sCurvePts, {
      continuity: 'G2',
      thicknessScale: 1.1,
      foldDamping: 0.85,
    });
    expect(assertFiniteSpines(deformedNastro)).toBeGreaterThan(0);

    // Standalone ribbon zone via createRibbonZoneSpec + SolvedRibbonSpine + hit-testing
    const blank = createBlankSceneSpec({ format: 'a4' });
    const ribbonZone = createRibbonZoneSpec(
      [
        { x: 0.15, y: 0.3 },
        { x: 0.5, y: 0.65 },
        { x: 0.85, y: 0.35 },
      ],
      {
        id: 'zone-custom-ribbon',
        ribbonFoldStyle: 'open-loops',
        spineContinuity: 'G2',
        amplitudeMm: 14,
      },
    );
    blank.zones.push(ribbonZone);
    const solvedRibbon = solveScenePopulation(blank);
    expect(solvedRibbon.elements.length).toBe(0);
    expect(solvedRibbon.zones[0].groundRibbonSpines.length).toBeGreaterThan(0);
    const rs = solvedRibbon.zones[0].ribbonSpine;
    expect(rs).toBeDefined();
    expect(rs!.isCustomSpine).toBe(true);
    expect(rs!.showGuide).toBe(true);
    expect(rs!.foldStyle).toBe('open-loops');
    expect(rs!.controlPointsMm.length).toBe(3);
    expect(rs!.insertMidpointsMm.length).toBe(2);
    expect(rs!.arcLengthMm).toBeGreaterThan(150);

    // Hit-test vertex handle, insert midpoint, and ribbon body
    expect(hitTestSolvedScene(solvedRibbon, rs!.controlPointsMm[1], 4)).toEqual({
      kind: 'ribbon-spine-handle',
      ownerKind: 'zone',
      ownerId: 'zone-custom-ribbon',
      pointIndex: 1,
    });
    expect(hitTestSolvedScene(solvedRibbon, rs!.insertMidpointsMm[0], 4)).toEqual({
      kind: 'ribbon-spine-insert',
      ownerKind: 'zone',
      ownerId: 'zone-custom-ribbon',
      insertAfterIndex: 0,
    });
    // Point on guideCurve at t=0.25 (away from vertex & insert handles) hits ribbon-spine-body
    const onCurve = evalCubic(rs!.guideCurve[0], 0.25);
    const bodyProbe = { x: onCurve.x + 2, y: onCurve.y - 2 };
    const hitBody = hitTestSolvedScene(solvedRibbon, bodyProbe, 4);
    expect(hitBody).toEqual({
      kind: 'ribbon-spine-body',
      ownerKind: 'zone',
      ownerId: 'zone-custom-ribbon',
    });

    // SolvedElementInstance.ribbonSpine on nastro-continuo (default + custom override spine)
    const nastroSpec = cloneScenePopulationSpec(SCENE_POPULATION_PRESETS['nastro-arioso-foglio']);
    const nastroSolved = solveScenePopulation(nastroSpec);
    const inst0 = nastroSolved.elements[0];
    expect(inst0.ribbonSpine).toBeDefined();
    expect(inst0.ribbonSpine!.isCustomSpine).toBe(false);
    expect(inst0.ribbonSpine!.controlPointsMm.length).toBe(3);

    nastroSpec.manualOverrides[inst0.instanceId] = {
      instanceId: inst0.instanceId,
      spineControlPoints: [
        { x: 0.15, y: 0.2 },
        { x: 0.5, y: 0.55 },
        { x: 0.85, y: 0.25 },
      ],
      spineContinuity: 'G1',
      ribbonThicknessScale: 1.2,
    };
    const nastroBent = solveScenePopulation(nastroSpec);
    const bentInst = nastroBent.elements.find((e) => e.instanceId === inst0.instanceId)!;
    expect(bentInst.hasManualOverride).toBe(true);
    expect(bentInst.ribbonSpine?.isCustomSpine).toBe(true);
    expect(bentInst.ribbonSpine?.continuity).toBe('G1');
    expect(assertFiniteSpines(bentInst.parts.find((p) => p.role === 'body')!.spines)).toBeGreaterThan(0);
    expect(hitTestSolvedScene(nastroBent, bentInst.ribbonSpine!.controlPointsMm[1], 4)).toEqual({
      kind: 'ribbon-spine-handle',
      ownerKind: 'instance',
      ownerId: inst0.instanceId,
      pointIndex: 1,
    });
  });

  it('creates custom parametric objects, invalidates prototype cache on parameter edits, preserves built-ins/external defs, and round-trips via JSON', () => {
    const bodyKinds: CustomObjectBodyKind[] = [
      'rosetta',
      'gomitolo',
      'baffi',
      'lobi',
      'nuvola',
      'anello',
      'anemone',
      'nastro',
    ];

    // All 8 body kinds build finite non-empty geometry with whiskers & accentDot support
    for (let i = 0; i < bodyKinds.length; i++) {
      const def = createDefaultCustomObjectDef(bodyKinds[i], i);
      def.whiskerCount = 4;
      def.accentDot = true;
      const arch = buildCustomArchetype(def);
      expect(arch.paramSignature).toBeTruthy();
      const parts = arch.buildLocalParts({
        instanceId: `custom:${bodyKinds[i]}`,
        seed: 101 + i,
        scale: 1,
        reachMm: Math.max(50, arch.defaultReachMm),
        aspectRatio: arch.defaultAspectRatio,
        loopCount: arch.defaultLoopCount,
        flexibility: 0.2,
      });
      expect(parts.length).toBe(1);
      expect(parts[0].partId).toBe('head');
      expect(assertFiniteSpines(parts[0].spines)).toBeGreaterThan(0);
    }

    // Verify connectorStyle: 'none' omits stem part & accentDot/whiskerCount add strokes on rosetta
    const plainRosetta = createDefaultCustomObjectDef('rosetta', 10);
    plainRosetta.connectorStyle = 'none';
    plainRosetta.whiskerCount = 0;
    plainRosetta.accentDot = false;
    const decoratedRosetta = { ...plainRosetta, whiskerCount: 5, accentDot: true };
    const plainArch = buildCustomArchetype(plainRosetta);
    const decArch = buildCustomArchetype(decoratedRosetta);
    expect(plainArch.parts.length).toBe(1);
    expect(plainArch.parts[0].role).toBe('body');
    const plainBuilt = plainArch.buildLocalParts({
      instanceId: 'p:0',
      seed: 7,
      scale: 1,
      reachMm: 60,
      aspectRatio: 1,
      loopCount: 2,
      flexibility: 0.15,
    });
    const decBuilt = decArch.buildLocalParts({
      instanceId: 'p:0',
      seed: 7,
      scale: 1,
      reachMm: 60,
      aspectRatio: 1,
      loopCount: 2,
      flexibility: 0.15,
    });
    expect(decBuilt[0].spines.length).toBeGreaterThan(plainBuilt[0].spines.length);

    // Register external archetype and ensure syncCustomArchetypes never deletes it or clobbers built-ins
    registerElementArchetype({
      ...BUILTIN_ARCHETYPES['anello-gradiente'],
      id: 'external-test-keep',
      label: 'External Keep',
    });
    const defA = createDefaultCustomObjectDef('rosetta', 0);
    defA.id = 'custom-cache-test';
    defA.lobeCount = 4;
    defA.scale = 0.8;
    const illegalOverride = { ...defA, id: 'rosetta-stelo' };
    syncCustomArchetypes([defA, illegalOverride]);
    expect(listCustomArchetypes().map((a) => a.id)).toEqual(['custom-cache-test']);
    expect(getElementArchetype('rosetta-stelo')).toBe(BUILTIN_ARCHETYPES['rosetta-stelo']);
    expect(getElementArchetype('external-test-keep').id).toBe('external-test-keep');

    // Cache invalidation test: edit custom object parameter -> immediately refreshed geometry with identical seed!
    let spec = createBlankSceneSpec({ format: 'a4' }, { seed: 'custom-cache-seed' });
    spec = addCustomObjectToSpec(spec, defA);
    const placed = addSingleObjectToSpec(spec, defA.id, { x: 0.5, y: 0.35 });
    spec = placed.spec;

    const solvedBefore = solveScenePopulation(spec);
    const bodyBefore = solvedBefore.elements[0].parts.find((p) => p.role === 'body')!;

    const defEdited = { ...defA, lobeCount: 8, scale: 1.55, whiskerCount: 4, accentDot: true };
    const specEdited = addCustomObjectToSpec(spec, defEdited);
    const solvedAfter = solveScenePopulation(specEdited);
    const bodyAfter = solvedAfter.elements[0].parts.find((p) => p.role === 'body')!;
    expect(bodyAfter.spines).not.toEqual(bodyBefore.spines);
    expect(bodyAfter.bounds.aabb.maxX - bodyAfter.bounds.aabb.minX).toBeGreaterThan(
      (bodyBefore.bounds.aabb.maxX - bodyBefore.bounds.aabb.minX) * 1.3,
    );

    // JSON round-trip after clearing registry via syncCustomArchetypes([])
    const json = JSON.stringify(specEdited);
    syncCustomArchetypes([]);
    expect(listCustomArchetypes().length).toBe(0);
    expect(getElementArchetype('external-test-keep').id).toBe('external-test-keep');

    const restored: ScenePopulationSpec = JSON.parse(json);
    const solvedRestored = solveScenePopulation(restored);
    expect(listCustomArchetypes().map((a) => a.id)).toEqual(['custom-cache-test']);
    expect(solvedRestored.elements[0].parts.find((p) => p.role === 'body')!.spines).toEqual(
      bodyAfter.spines,
    );

    // Immutable spec helpers: clone isolation, removeCustomObjectFromSpec, removeZoneFromSpec
    const cloned = cloneScenePopulationSpec(specEdited);
    cloned.customObjects![0].lobeCount = 2;
    expect(specEdited.customObjects![0].lobeCount).toBe(8);

    const withoutCustom = removeCustomObjectFromSpec(specEdited, defA.id);
    expect(withoutCustom.customObjects).toEqual([]);
    expect(specEdited.customObjects!.length).toBe(1);

    const specWithField = cloneScenePopulationSpec(specEdited);
    specWithField.spatialFields.push({
      ...createDefaultSpatialField('scale', 'x'),
      zoneIds: [placed.zoneId],
    });
    specWithField.manualOverrides[placed.instanceId] = {
      instanceId: placed.instanceId,
      scale: 1.2,
    };
    const withoutZone = removeZoneFromSpec(specWithField, placed.zoneId);
    expect(withoutZone.zones.length).toBe(0);
    expect(withoutZone.manualOverrides[placed.instanceId]).toBeUndefined();
    expect(withoutZone.spatialFields[0].zoneIds).toEqual([]);

    // Clean up synced custom registry state
    syncCustomArchetypes([]);
  });

  it('places single objects at exact anchor/head coordinates and enforces rigid bounding-box avoidance between placed objects', () => {
    // 1. Exact anchor & head placement via addSingleObjectToSpec on a blank canvas
    let blank = createBlankSceneSpec({ format: 'a4' }, { seed: 'single-place-exact' });
    blank.solver.iterations = 0; // check unrelaxed rest pose first
    const anchorNorm = { x: 0.35, y: 0.25 };
    const headNorm = { x: 0.55, y: 0.55 };
    const added1 = addSingleObjectToSpec(blank, 'lobi-impilati', anchorNorm, headNorm);
    // Even though blank.typeMix.mode is 'single' with 'rosetta-stelo', single object picks 'lobi-impilati'!
    expect(blank.zones.length).toBe(0); // original spec untouched (immutable)
    const solvedExact = solveScenePopulation(added1.spec);
    expect(solvedExact.elements.length).toBe(1);
    const el1 = solvedExact.elements[0];
    expect(el1.archetypeId).toBe('lobi-impilati');

    const expectedAnchor = zoneNormToWorldMm(anchorNorm, blank.sheet);
    const expectedHead = zoneNormToWorldMm(headNorm, blank.sheet);
    expect(distVec(el1.anchorPos, expectedAnchor)).toBeLessThan(1e-9);
    expect(distVec(el1.restHeadPos, expectedHead)).toBeLessThan(1e-6);

    // 2. Rigid bounding-box avoidance between 2 single objects placed right on top of each other
    let pairSpec = createBlankSceneSpec({ format: 'a4' }, { seed: 'pair-avoidance' });
    pairSpec.solver.iterations = 36;
    pairSpec.solver.repulsionStrength = 1.0;
    pairSpec.solver.maxAllowedRigidOverlaps = 0;

    const objA = addSingleObjectToSpec(pairSpec, 'rosetta-stelo', { x: 0.48, y: 0.25 }, undefined, {
      reachMm: 75,
      growthAngleDeg: 90,
    });
    const objB = addSingleObjectToSpec(objA.spec, 'rosetta-stelo', { x: 0.5, y: 0.25 }, undefined, {
      reachMm: 75,
      growthAngleDeg: 90,
    });
    pairSpec = objB.spec;

    // Verify they DO collide before relaxation
    const unrelaxedPair = cloneScenePopulationSpec(pairSpec);
    unrelaxedPair.solver.iterations = 0;
    const rawSolved = solveScenePopulation(unrelaxedPair);
    expect(rawSolved.telemetry.budgetExceededPairs).toBeGreaterThan(0);

    // After relaxation, rigid heads separate cleanly to 0 overlaps while anchors remain exact!
    const relaxedPair = solveScenePopulation(pairSpec);
    expect(relaxedPair.elements.length).toBe(2);
    expect(relaxedPair.telemetry.rigidPairOverlaps).toBe(0);
    expect(relaxedPair.telemetry.budgetExceededPairs).toBe(0);
    expect(relaxedPair.telemetry.converged).toBe(true);
    expect(distVec(relaxedPair.elements[0].anchorPos, zoneNormToWorldMm({ x: 0.48, y: 0.25 }, pairSpec.sheet))).toBeLessThan(1e-9);
    expect(distVec(relaxedPair.elements[1].anchorPos, zoneNormToWorldMm({ x: 0.5, y: 0.25 }, pairSpec.sheet))).toBeLessThan(1e-9);
    expect(relaxedPair.telemetry.maxDisplacementMm).toBeGreaterThan(5);
  });
});
