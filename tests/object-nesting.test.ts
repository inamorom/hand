import { describe, expect, it } from 'vitest';
import {
  createCompositeObject,
  createDefaultObjectLibrary,
  createPrimitiveObject,
  deserializeObjectLibrary,
  evaluateObject,
  matchOpenings,
  negotiateContinuity,
  objectToCompositionScene,
  resolveConnectionChoice,
  serializeObjectLibrary,
  wouldCreateCycle,
  type ConnectionObjectChoice,
  type ObjectLibrary,
  type OpeningMetadata,
} from '../src/core/objects';
import { measureJoinDelta } from '../src/core/continuity';
import { createDefaultEnvelope, evaluateSolvedSegment } from '../src/core/envelopes';
import {
  distVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  lenVec,
  normVec,
  spineArcLength,
  subVec,
} from '../src/core/geometry';

describe('Object & Nesting Engine (src/core/objects.ts)', () => {
  describe('1:1 Default Scale (Zero Automatic Shrinking)', () => {
    it('keeps exact 1:1 scale across A -> A -> A without any automatic shrinking', () => {
      const lib = createDefaultObjectLibrary();

      // Zero-wobble stem to verify exact geometric 1:1 length parity
      const stemExact = createPrimitiveObject({
        id: 'stem-exact',
        name: 'Exact Stem',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: -2.5, y: 6 },
            p2: { x: -1.25, y: 12 },
            p3: { x: 0, y: 18 },
          },
          {
            p0: { x: 0, y: 18 },
            p1: { x: 1.25, y: 24 },
            p2: { x: 2.5, y: 30 },
            p3: { x: 0, y: 36 },
          },
        ],
        divisionCount: 4,
        entryContinuity: 'G1',
        exitContinuity: 'G1',
      });

      const tripleChain = createCompositeObject({
        id: 'triple-A',
        name: 'A -> A -> A (1:1)',
        nodes: [
          { id: 'A1', objectId: 'stem-exact' },
          {
            id: 'A2',
            objectId: 'stem-exact',
            attachTo: {
              targetNodeId: 'A1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G1',
            },
          },
          {
            id: 'A3',
            objectId: 'stem-exact',
            attachTo: {
              targetNodeId: 'A2',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G1',
            },
          },
        ],
      });

      lib[stemExact.id] = stemExact;
      lib[tripleChain.id] = tripleChain;

      const res = evaluateObject(lib, 'triple-A', { seed: 'scale-check' });
      expect(res.warnings).toEqual([]);
      expect(res.strokes).toHaveLength(3);

      const primInstances = res.instances.filter((i) => i.kind === 'primitive');
      expect(primInstances).toHaveLength(3);
      for (const inst of primInstances) {
        expect(inst.scale).toBe(1.0);
        expect(inst.cumulativeScale).toBe(1.0);
      }

      const lengths = res.strokes.map((s) => spineArcLength(s.spine));
      const chords = res.strokes.map((s) =>
        distVec(s.spine[0].p0, s.spine[s.spine.length - 1].p3),
      );
      expect(chords[0]).toBeCloseTo(36, 8);
      expect(chords[1]).toBeCloseTo(36, 8);
      expect(chords[2]).toBeCloseTo(36, 8);
      expect(lengths[1]).toBeCloseTo(lengths[0], 6);
      expect(lengths[2]).toBeCloseTo(lengths[0], 6);
    });

    it('preserves 1:1 scale on starter obj-B (A1 -> A2) and allows explicit user scaling override', () => {
      const lib = createDefaultObjectLibrary();
      const resB = evaluateObject(lib, 'obj-B', { seed: 'b-default' });

      expect(resB.warnings).toEqual([]);
      expect(resB.strokes).toHaveLength(2);
      const aInsts = resB.instances.filter((i) => i.objectId === 'obj-A');
      expect(aInsts).toHaveLength(2);
      expect(aInsts[0].scale).toBe(1.0);
      expect(aInsts[0].cumulativeScale).toBe(1.0);
      expect(aInsts[1].scale).toBe(1.0);
      expect(aInsts[1].cumulativeScale).toBe(1.0);

      // Exact chord distance stays 38mm for both A1 and A2 even with default controlPointWobbleMm
      for (const s of resB.strokes) {
        const chord = distVec(s.spine[0].p0, s.spine[s.spine.length - 1].p3);
        expect(chord).toBeCloseTo(38, 6);
      }

      // Now explicitly configure a 0.6x scaling override on A2
      const scaledPair = createCompositeObject({
        id: 'scaled-pair',
        name: 'Explicitly Scaled A1 -> 0.6*A2',
        nodes: [
          { id: 'A1', objectId: 'obj-A' },
          {
            id: 'A2',
            objectId: 'obj-A',
            attachTo: {
              targetNodeId: 'A1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G2',
            },
            variation: {
              scale: { base: 0.6, mode: 'fixed', range: 0, step: 0 },
            },
          },
        ],
      });
      lib[scaledPair.id] = scaledPair;

      const resScaled = evaluateObject(lib, 'scaled-pair', { seed: 'scaled' });
      const chord0 = distVec(
        resScaled.strokes[0].spine[0].p0,
        resScaled.strokes[0].spine[resScaled.strokes[0].spine.length - 1].p3,
      );
      const chord1 = distVec(
        resScaled.strokes[1].spine[0].p0,
        resScaled.strokes[1].spine[resScaled.strokes[1].spine.length - 1].p3,
      );
      expect(chord0).toBeCloseTo(38, 6);
      expect(chord1).toBeCloseTo(38 * 0.6, 6);
    });
  });

  describe('4-Level Arbitrary Nesting (A -> B -> D -> E) & Opening Promotion', () => {
    it('evaluates 4-level hierarchy E -> D -> B -> A with exact G2 trunk continuity and zero warnings', () => {
      const lib = createDefaultObjectLibrary();

      // Verify starter obj-A has 5 stations #1..#5 + entry + exit
      const resA = evaluateObject(lib, 'obj-A', { seed: 'nest-4' });
      const stationsA = resA.openings.filter((o) => o.role === 'station');
      expect(stationsA.map((s) => s.index)).toEqual([1, 2, 3, 4, 5]);
      expect(resA.openings.some((o) => o.role === 'entry')).toBe(true);
      expect(resA.openings.some((o) => o.role === 'exit')).toBe(true);

      // Verify starter obj-B auto-promotes 10 free stations #1..#10 + entry + exit
      const resB = evaluateObject(lib, 'obj-B', { seed: 'nest-4' });
      const stationsB = resB.openings.filter((o) => o.role === 'station');
      expect(stationsB.map((s) => s.index)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      // Promoted station u should increase monotonically from A1 into A2
      for (let i = 1; i < stationsB.length; i++) {
        expect(stationsB[i].u!).toBeGreaterThan(stationsB[i - 1].u!);
      }

      // Verify starter obj-D attaches C strictly to even stations (#2, #4, #6, #8, #10)
      const resD = evaluateObject(lib, 'obj-D', { seed: 'nest-4' });
      expect(resD.warnings).toEqual([]);
      expect(resD.strokes).toHaveLength(7); // A1 + A2 + 5x C
      const ruleCConns = resD.connections.filter(
        (c) => c.viaRuleId === 'rule-even-C',
      );
      expect(ruleCConns).toHaveLength(5);
      expect(ruleCConns.map((c) => c.targetOpeningIndex)).toEqual([
        2, 4, 6, 8, 10,
      ]);
      expect(resD.headBounds).toHaveLength(5);

      // Level 4: obj-E nests D1 -> D2 (E -> D -> B -> A)
      const objE = createCompositeObject({
        id: 'obj-E',
        name: 'E · Double Nested D + D (4 Levels)',
        nodes: [
          { id: 'D1', objectId: 'obj-D' },
          {
            id: 'D2',
            objectId: 'obj-D',
            attachTo: {
              targetNodeId: 'D1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G2',
            },
          },
        ],
      });
      lib[objE.id] = objE;

      const resE = evaluateObject(lib, 'obj-E', { seed: 'nest-4' });
      expect(resE.warnings).toEqual([]);
      expect(resE.strokes).toHaveLength(14); // 2 * (2 stems + 5 branches)

      // Verify 4 distinct nesting depths: E (0) -> D (1) -> B (2) -> A (3)
      const depths = new Set(resE.instances.map((i) => i.depth));
      expect(depths.has(0)).toBe(true);
      expect(depths.has(1)).toBe(true);
      expect(depths.has(2)).toBe(true);
      expect(depths.has(3)).toBe(true);

      // Every trunk A instance remains strictly 1:1 scale
      const aInstsE = resE.instances.filter((i) => i.objectId === 'obj-A');
      expect(aInstsE).toHaveLength(4);
      for (const a of aInstsE) {
        expect(a.scale).toBe(1.0);
        expect(a.cumulativeScale).toBe(1.0);
      }

      // Verify G2 continuity across ALL 13 connections (A1->A2, D1->D2, and all 10 C joins)
      expect(resE.connections).toHaveLength(13);
      for (const conn of resE.connections) {
        expect(conn.posGapMm).toBeLessThan(1e-6);
        expect(conn.tangentAngleDeg).toBeLessThan(1e-4);
        expect(Math.abs(conn.deltaKappa)).toBeLessThan(1e-4);
      }

      // Independently verify D1's final trunk stroke -> D2's first trunk stroke via measureJoinDelta
      const strokeById = new Map(resE.strokes.map((s) => [s.id, s]));
      const d1ToD2 = resE.connections.find(
        (c) =>
          c.childInstancePath === 'root/D2' && c.sourceOpeningRole === 'entry',
      );
      expect(d1ToD2).toBeDefined();
      const sPrev = strokeById.get(d1ToD2!.parentStrokeId!)!;
      const sNext = strokeById.get(d1ToD2!.childStrokeId!)!;
      const delta = measureJoinDelta(
        sPrev.spine[sPrev.spine.length - 1],
        sNext.spine[0],
      );
      expect(delta.posGapMm).toBeLessThan(1e-8);
      expect(delta.tangentAngleDeg).toBeLessThan(1e-5);
      expect(Math.abs(delta.deltaKappa)).toBeLessThan(1e-5);
    });

    it('supports manual opening promotion and per-opening overrides (rename, hide, retag, continuity)', () => {
      const lib = createDefaultObjectLibrary();

      // Auto-unoccupied with overrides hiding #1, renaming/retagging #2, overriding #3 continuity
      const compOverride = createCompositeObject({
        id: 'comp-override',
        name: 'Override Test',
        nodes: [{ id: 'A1', objectId: 'obj-A' }],
        openingPromotion: 'auto-unoccupied',
        openingOverrides: {
          '1': { exposed: false },
          '2': { label: 'Hero Port', addTags: ['hero', 'flower'], continuity: 'G1' },
          '3': { tags: ['custom-only'], continuity: 'G0' },
        },
      });
      lib[compOverride.id] = compOverride;

      const resOv = evaluateObject(lib, 'comp-override', { seed: 'ov-1' });
      // 7 openings on A minus 1 hidden => 6 exposed, re-indexed contiguously 1..6
      expect(resOv.openings).toHaveLength(6);
      expect(resOv.openings.map((o) => o.index)).toEqual([1, 2, 3, 4, 5, 6]);
      const hero = resOv.openings.find((o) => o.label === 'Hero Port');
      expect(hero).toBeDefined();
      expect(hero!.tags).toContain('hero');
      expect(hero!.tags).toContain('flower');
      expect(hero!.continuity).toBe('G1');

      const customOnly = resOv.openings.find((o) =>
        o.tags.includes('custom-only'),
      );
      expect(customOnly).toBeDefined();
      expect(customOnly!.continuity).toBe('G0');

      // Manual promotion exposing ONLY A1's #2 and A2's exit
      const compManual = createCompositeObject({
        id: 'comp-manual',
        name: 'Manual Promotion',
        nodes: [
          { id: 'A1', objectId: 'obj-A' },
          {
            id: 'A2',
            objectId: 'obj-A',
            attachTo: {
              targetNodeId: 'A1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
            },
          },
        ],
        openingPromotion: 'manual',
        promotedOpenings: [
          {
            id: 'bud-port',
            sourceNodeId: 'A1',
            sourceOpeningIndex: 2,
            label: 'Bud Anchor',
            tags: ['bud-anchor'],
            continuity: 'G2',
          },
          {
            id: 'top-exit',
            sourceNodeId: 'A2',
            sourceOpeningRole: 'exit',
            label: 'Top Exit',
          },
        ],
      });
      lib[compManual.id] = compManual;

      const resMan = evaluateObject(lib, 'comp-manual', { seed: 'man-1' });
      expect(resMan.openings).toHaveLength(2);
      expect(resMan.openings.map((o) => o.id)).toEqual(['bud-port', 'top-exit']);
      expect(resMan.openings.map((o) => o.index)).toEqual([1, 2]);
      expect(resMan.openings[0].tags).toEqual(['bud-anchor']);
    });
  });

  describe('Declarative Port Selector Rules (matchOpenings)', () => {
    const sampleOpenings: Array<OpeningMetadata & { connectionCount: number; occupied: boolean }> = [
      {
        id: 's1',
        index: 1,
        label: '#1',
        role: 'station',
        tags: ['station', 'stem', 'lower'],
        side: 'left',
        u: 0.15,
        continuity: 'G2',
        allowedContinuities: ['G1', 'G2'],
        penUp: false,
        angleOffsetDeg: 30,
        maxConnections: 1,
        exposed: true,
        connectionCount: 0,
        occupied: false,
      },
      {
        id: 's2',
        index: 2,
        label: '#2',
        role: 'station',
        tags: ['station', 'stem', 'leaf-ok'],
        side: 'right',
        u: 0.35,
        continuity: 'G1',
        allowedContinuities: ['G0', 'G1'],
        penUp: false,
        angleOffsetDeg: -30,
        maxConnections: 1,
        exposed: true,
        connectionCount: 1,
        occupied: true,
      },
      {
        id: 's3',
        index: 3,
        label: '#3',
        role: 'station',
        tags: ['station', 'stem', 'leaf-ok'],
        side: 'left',
        u: 0.55,
        continuity: 'G2',
        penUp: false,
        angleOffsetDeg: 30,
        maxConnections: 1,
        exposed: true,
        connectionCount: 0,
        occupied: false,
      },
      {
        id: 's4',
        index: 4,
        label: '#4',
        role: 'station',
        tags: ['station', 'stem', 'leaf-ok'],
        side: 'right',
        u: 0.75,
        continuity: 'C1',
        penUp: false,
        angleOffsetDeg: -30,
        maxConnections: 2,
        exposed: true,
        connectionCount: 1,
        occupied: false,
      },
      {
        id: 's5',
        index: 5,
        label: '#5',
        role: 'station',
        tags: ['station', 'stem', 'upper'],
        side: 'left',
        u: 0.9,
        continuity: 'G2',
        penUp: false,
        angleOffsetDeg: 30,
        maxConnections: 1,
        exposed: false, // hidden!
        connectionCount: 0,
        occupied: false,
      },
      {
        id: 'exit',
        index: 6,
        label: 'Exit',
        role: 'exit',
        tags: ['exit', 'endpoint'],
        side: 'center',
        u: 1.0,
        continuity: 'G2',
        penUp: false,
        angleOffsetDeg: 0,
        maxConnections: 1,
        exposed: true,
        connectionCount: 0,
        occupied: false,
      },
    ];

    it('filters by parity even/odd, tags, occupancy, role, side, continuity, position, and indexList', () => {
      // Exposed only excludes s5
      expect(matchOpenings(sampleOpenings).map((o) => o.id)).toEqual([
        's1',
        's2',
        's3',
        's4',
        'exit',
      ]);

      // Even stations
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          parity: 'even',
        }).map((o) => o.index),
      ).toEqual([2, 4]);

      // Odd stations
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          parity: 'odd',
        }).map((o) => o.index),
      ).toEqual([1, 3]);

      // Only unoccupied + even stations -> excludes s2 (occupied), keeps s4 (1 < 2 maxConnections)
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          parity: 'even',
          onlyUnoccupied: true,
        }).map((o) => o.id),
      ).toEqual(['s4']);

      // Required tags + unoccupied
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          requiredTags: ['stem', 'leaf-ok'],
          onlyUnoccupied: true,
        }).map((o) => o.id),
      ).toEqual(['s3', 's4']);

      // Side filters
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          sideFilter: 'left',
        }).map((o) => o.id),
      ).toEqual(['s1', 's3']);
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          sideFilter: 'center',
        }).map((o) => o.id),
      ).toEqual(['exit']);

      // Continuity filter (matches primary continuity OR allowedContinuities)
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          requiredContinuity: 'G1',
        }).map((o) => o.id),
      ).toEqual(['s1', 's2']);

      // Position filter (first / last / interior among stations)
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          positionFilter: 'first',
        }).map((o) => o.id),
      ).toEqual(['s1']);
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          positionFilter: 'last',
        }).map((o) => o.id),
      ).toEqual(['s4']);
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          roleFilter: 'station',
          positionFilter: 'interior',
        }).map((o) => o.id),
      ).toEqual(['s2', 's3']);

      // indexList filter
      expect(
        matchOpenings(sampleOpenings, {
          mode: 'manual-filter',
          indexList: [1, 4, 6],
        }).map((o) => o.id),
      ).toEqual(['s1', 's4', 'exit']);
    });

    it('manual-filter rules do not auto-spawn children while auto-populate rules do', () => {
      const lib = createDefaultObjectLibrary();
      const manualComp = createCompositeObject({
        id: 'manual-rule-comp',
        name: 'Manual Filter Only',
        nodes: [{ id: 'B1', objectId: 'obj-B' }],
        rules: [
          {
            id: 'r-manual',
            targetNodeId: 'B1',
            childObjectId: 'obj-C',
            selector: {
              mode: 'manual-filter',
              parity: 'even',
              roleFilter: 'station',
            },
          },
        ],
      });
      lib[manualComp.id] = manualComp;

      const res = evaluateObject(lib, 'manual-rule-comp', { seed: 'man-rule' });
      // Only B1's 2 strokes exist — zero C spawned in manual-filter mode
      expect(res.strokes).toHaveLength(2);
      expect(res.connections).toHaveLength(1); // only A1->A2 inside B1
    });
  });

  describe('sourceOpeningRole: "exit" ("at the end of C connect only to even openings")', () => {
    it('pins child exit endpoint p3 with exact G0/G1/G2 continuity on even openings', () => {
      const lib = createDefaultObjectLibrary();
      const resD = evaluateObject(lib, 'obj-D', { seed: 'exit-attach-seed' });

      const strokeById = new Map(resD.strokes.map((s) => [s.id, s]));
      const cConnections = resD.connections.filter(
        (c) => c.viaRuleId === 'rule-even-C',
      );
      expect(cConnections).toHaveLength(5);

      for (const conn of cConnections) {
        expect(conn.sourceOpeningRole).toBe('exit');
        expect(conn.targetOpeningIndex % 2).toBe(0);
        expect(conn.continuity).toBe('G2');

        const childStroke = strokeById.get(conn.childStrokeId!)!;
        expect(childStroke).toBeDefined();
        const lastSeg = childStroke.spine[childStroke.spine.length - 1];

        // Child's EXIT (p3) must sit strictly on the parent opening position
        expect(distVec(lastSeg.p3, conn.pos)).toBeLessThan(1e-8);
        // Outgoing tangent at t=1 must match parent station tangent
        const outTan = normVec(subVec(lastSeg.p3, lastSeg.p2));
        expect(
          outTan.x * conn.parentTangent.x + outTan.y * conn.parentTangent.y,
        ).toBeCloseTo(1.0, 6);
        // Exact G2 curvature at t=1
        expect(Math.abs(conn.deltaKappa)).toBeLessThan(1e-5);
      }
    });

    it('also supports attaching a composite object by its exit opening', () => {
      const lib = createDefaultObjectLibrary();
      const compExitAttach = createCompositeObject({
        id: 'comp-exit-attach',
        name: 'Composite Exit Attach',
        nodes: [
          { id: 'A0', objectId: 'obj-A' },
          {
            id: 'B_tail',
            objectId: 'obj-B',
            attachTo: {
              targetNodeId: 'A0',
              targetOpeningIndex: 2,
              sourceOpeningRole: 'exit',
              continuity: 'G2',
            },
          },
        ],
      });
      lib[compExitAttach.id] = compExitAttach;

      const res = evaluateObject(lib, 'comp-exit-attach', { seed: 'comp-exit' });
      expect(res.warnings).toEqual([]);
      expect(res.strokes).toHaveLength(3); // A0 + B_tail (A1 + A2)
      const join = res.connections.find(
        (c) => c.childInstancePath === 'root/B_tail',
      )!;
      expect(join).toBeDefined();
      expect(join.sourceOpeningRole).toBe('exit');
      expect(join.posGapMm).toBeLessThan(1e-6);
      expect(join.tangentAngleDeg).toBeLessThan(1e-4);
      expect(Math.abs(join.deltaKappa)).toBeLessThan(1e-4);
    });
  });

  describe('Locked-Socket controlPointWobbleMm & Continuity Modes (G0/G1/C1/G2 + penUp)', () => {
    it('perturbs interior control points per instance while preserving exact G1, C1, and G2 continuity', () => {
      const makeWobblyLibrary = (
        continuity: 'G0' | 'G1' | 'C1' | 'G2',
        penUp = false,
      ): ObjectLibrary => {
        const stem = createPrimitiveObject({
          id: 'wobbly-stem',
          name: 'Wobbly Stem',
          spine: [
            {
              p0: { x: 0, y: 0 },
              p1: { x: -3.5, y: 7 },
              p2: { x: -1.8, y: 14 },
              p3: { x: 0, y: 21 },
            },
            {
              p0: { x: 0, y: 21 },
              p1: { x: 1.8, y: 28 },
              p2: { x: 3.5, y: 35 },
              p3: { x: 0, y: 42 },
            },
          ],
          divisionCount: 3,
          entryContinuity: continuity,
          exitContinuity: continuity,
          variation: {
            controlPointWobbleMm: {
              base: 3.5,
              mode: 'fixed',
              range: 0,
              step: 0,
              min: 0,
              max: 12,
            },
          },
        });
        const chain = createCompositeObject({
          id: 'wobbly-chain',
          name: 'Wobbly Chain',
          nodes: [
            { id: 'S1', objectId: 'wobbly-stem' },
            {
              id: 'S2',
              objectId: 'wobbly-stem',
              attachTo: {
                targetNodeId: 'S1',
                targetOpeningRole: 'exit',
                sourceOpeningRole: 'entry',
                continuity,
                penUp,
              },
            },
            {
              id: 'S3',
              objectId: 'wobbly-stem',
              attachTo: {
                targetNodeId: 'S2',
                targetOpeningRole: 'exit',
                sourceOpeningRole: 'entry',
                continuity,
                penUp,
              },
            },
          ],
        });
        return { [stem.id]: stem, [chain.id]: chain };
      };

      // G2 with heavy controlPointWobbleMm = 3.5mm
      const resG2 = evaluateObject(makeWobblyLibrary('G2'), 'wobbly-chain', {
        seed: 'wobble-g2',
      });
      expect(resG2.strokes).toHaveLength(3);
      // Verify interior knots actually wobbled differently per instance
      const mid0 = subVec(resG2.strokes[0].spine[0].p3, resG2.strokes[0].spine[0].p0);
      const mid1 = subVec(resG2.strokes[1].spine[0].p3, resG2.strokes[1].spine[0].p0);
      const mid2 = subVec(resG2.strokes[2].spine[0].p3, resG2.strokes[2].spine[0].p0);
      expect(distVec(mid0, mid1)).toBeGreaterThan(0.1);
      expect(distVec(mid1, mid2)).toBeGreaterThan(0.1);

      // Verify exact G2 across S1->S2 and S2->S3 using measureJoinDelta
      for (let i = 0; i < 2; i++) {
        const prev = resG2.strokes[i].spine[resG2.strokes[i].spine.length - 1];
        const next = resG2.strokes[i + 1].spine[0];
        const delta = measureJoinDelta(prev, next);
        expect(delta.posGapMm).toBeLessThan(1e-9);
        expect(delta.tangentAngleDeg).toBeLessThan(1e-6);
        expect(Math.abs(delta.deltaKappa)).toBeLessThan(1e-6);
      }

      // G1 with heavy controlPointWobbleMm = 3.5mm
      const resG1 = evaluateObject(makeWobblyLibrary('G1'), 'wobbly-chain', {
        seed: 'wobble-g1',
      });
      for (let i = 0; i < 2; i++) {
        const prev = resG1.strokes[i].spine[resG1.strokes[i].spine.length - 1];
        const next = resG1.strokes[i + 1].spine[0];
        const delta = measureJoinDelta(prev, next);
        expect(delta.posGapMm).toBeLessThan(1e-9);
        expect(delta.tangentAngleDeg).toBeLessThan(1e-6);
      }

      // C1 with heavy controlPointWobbleMm = 3.5mm: exact derivative velocity vector match!
      const resC1 = evaluateObject(makeWobblyLibrary('C1'), 'wobbly-chain', {
        seed: 'wobble-c1',
      });
      for (let i = 0; i < 2; i++) {
        const prev = resC1.strokes[i].spine[resC1.strokes[i].spine.length - 1];
        const next = resC1.strokes[i + 1].spine[0];
        const delta = measureJoinDelta(prev, next);
        expect(delta.posGapMm).toBeLessThan(1e-9);
        expect(delta.tangentAngleDeg).toBeLessThan(1e-6);
        const vPrev = evalCubicDeriv1(prev, 1);
        const vNext = evalCubicDeriv1(next, 0);
        expect(lenVec(subVec(vPrev, vNext))).toBeLessThan(1e-6);
      }

      // penUp: true sets penUpBefore and lifts continuity lock
      const resPenUp = evaluateObject(
        makeWobblyLibrary('G2', true),
        'wobbly-chain',
        { seed: 'wobble-penup' },
      );
      expect(resPenUp.strokes[1].penUpBefore).toBe(true);
      expect(resPenUp.strokes[2].penUpBefore).toBe(true);
      expect(resPenUp.connections[0].penUp).toBe(true);
      // Because penUp lifted G2 lock, controlPointWobbleMm perturbs tangent freely (> 0.01 deg)
      const penUpDelta = measureJoinDelta(
        resPenUp.strokes[0].spine[1],
        resPenUp.strokes[1].spine[0],
      );
      expect(penUpDelta.tangentAngleDeg).toBeGreaterThan(0.01);
    });

    it('preserves exact G2 on a 1-segment cubic under controlPointWobbleMm', () => {
      const oneSeg = createPrimitiveObject({
        id: 'one-seg',
        name: 'Single Cubic',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: -3, y: 8 },
            p2: { x: 4, y: 16 },
            p3: { x: 0, y: 24 },
          },
        ],
        divisionCount: 2,
        entryContinuity: 'G2',
        exitContinuity: 'G2',
        variation: {
          controlPointWobbleMm: { base: 2.5, mode: 'fixed', range: 0, step: 0 },
        },
      });
      const pair = createCompositeObject({
        id: 'one-seg-pair',
        name: 'Single Cubic Pair',
        nodes: [
          { id: 'P1', objectId: 'one-seg' },
          {
            id: 'P2',
            objectId: 'one-seg',
            attachTo: {
              targetNodeId: 'P1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G2',
            },
          },
        ],
      });

      const res = evaluateObject(
        { [oneSeg.id]: oneSeg, [pair.id]: pair },
        'one-seg-pair',
        { seed: 'one-seg-g2' },
      );
      const delta = measureJoinDelta(
        res.strokes[0].spine[0],
        res.strokes[1].spine[0],
      );
      expect(delta.posGapMm).toBeLessThan(1e-9);
      expect(delta.tangentAngleDeg).toBeLessThan(1e-6);
      expect(Math.abs(delta.deltaKappa)).toBeLessThan(1e-6);
      // Curvature is genuinely non-zero and matched exactly
      expect(Math.abs(evalCubicCurvature(res.strokes[0].spine[0], 1))).toBeGreaterThan(
        1e-4,
      );
    });
  });

  describe('Seeded Per-Instance Variation & Cross-Stroke Envelope Continuity', () => {
    it('is deterministic for the same seed, varies across seeds, and supports progression mode', () => {
      const lib = createDefaultObjectLibrary();

      const run1 = evaluateObject(lib, 'obj-D', { seed: 'seed-alpha' });
      const run2 = evaluateObject(lib, 'obj-D', { seed: 'seed-alpha' });
      const run3 = evaluateObject(lib, 'obj-D', { seed: 'seed-beta' });

      expect(run1.strokes).toEqual(run2.strokes);
      expect(run1.openings).toEqual(run2.openings);
      expect(run1.strokes).not.toEqual(run3.strokes);

      // Progression variation across matched openings
      const progComp = createCompositeObject({
        id: 'prog-comp',
        name: 'Progression Demo',
        nodes: [{ id: 'A1', objectId: 'obj-A' }],
        rules: [
          {
            id: 'r-prog',
            targetNodeId: 'A1',
            childObjectId: 'obj-C',
            selector: {
              mode: 'auto-populate',
              roleFilter: 'station',
              onlyUnoccupied: true,
            },
            sourceOpeningRole: 'entry',
            variation: {
              lengthScale: {
                base: 0.7,
                mode: 'progression',
                step: 0.15,
                min: 0.4,
                max: 2.0,
              },
              widthScale: {
                base: 0.6,
                mode: 'progression',
                step: 0.2,
                min: 0.3,
                max: 2.0,
              },
              bendDeg: {
                base: 0,
                mode: 'progression',
                step: 10,
                min: -90,
                max: 90,
              },
            },
          },
        ],
      });
      lib[progComp.id] = progComp;

      const resProg = evaluateObject(lib, 'prog-comp', { seed: 'prog-seed' });
      const cInsts = resProg.instances.filter((i) => i.objectId === 'obj-C');
      expect(cInsts).toHaveLength(5);
      expect(cInsts.map((i) => Number(i.resolvedVariation.lengthScale.toFixed(4)))).toEqual(
        [0.7, 0.85, 1.0, 1.15, 1.3],
      );
      expect(cInsts.map((i) => Number(i.resolvedVariation.widthScale.toFixed(4)))).toEqual(
        [0.6, 0.8, 1.0, 1.2, 1.4],
      );
      expect(cInsts.map((i) => i.resolvedVariation.bendDeg)).toEqual([
        0, 10, 20, 30, 40,
      ]);

      // Verify widthScale propagates into stroke width envelope
      const firstCStroke = resProg.strokes.find(
        (s) => s.id === cInsts[0].strokeIds[0],
      )!;
      expect(firstCStroke.envelopes?.channels.width?.knots[0].v).toBeCloseTo(
        0.6,
        5,
      );
    });

    it('solves cross-stroke C2 parameter envelope continuity when channelContinuity is configured', () => {
      const segA = createPrimitiveObject({
        id: 'env-A',
        name: 'Envelope A',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: 0, y: 10 },
            p2: { x: 0, y: 20 },
            p3: { x: 0, y: 30 },
          },
        ],
        envelopes: {
          channels: {
            width: {
              ...createDefaultEnvelope('width', 'manual'),
              knots: [
                { u: 0, v: 0.7 },
                { u: 0.5, v: 1.5 },
                { u: 1, v: 1.2 },
              ],
            },
          },
        },
        exitChannelContinuity: { width: 'C2' },
        entryChannelContinuity: { width: 'C2' },
      });

      const segB = createPrimitiveObject({
        id: 'env-B',
        name: 'Envelope B',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: 0, y: 7 },
            p2: { x: 0, y: 14 },
            p3: { x: 0, y: 21 },
          },
        ],
        envelopes: {
          channels: {
            width: {
              ...createDefaultEnvelope('width', 'manual'),
              knots: [
                { u: 0, v: 0.5 },
                { u: 0.5, v: 1.1 },
                { u: 1, v: 0.8 },
              ],
            },
          },
        },
        entryChannelContinuity: { width: 'C2' },
      });

      const pair = createCompositeObject({
        id: 'env-pair',
        name: 'Envelope Pair',
        nodes: [
          { id: 'E1', objectId: 'env-A' },
          {
            id: 'E2',
            objectId: 'env-B',
            attachTo: {
              targetNodeId: 'E1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G2',
              channelContinuity: { width: 'C2' },
            },
          },
        ],
      });

      const res = evaluateObject(
        { [segA.id]: segA, [segB.id]: segB, [pair.id]: pair },
        'env-pair',
        { seed: 'env-c2' },
      );

      const s0 = res.strokes[0].solvedEnvelopeSplines?.width;
      const s1 = res.strokes[1].solvedEnvelopeSplines?.width;
      expect(s0).toBeDefined();
      expect(s1).toBeDefined();

      const end0 = evaluateSolvedSegment(s0!, 1);
      const start1 = evaluateSolvedSegment(s1!, 0);
      expect(Math.abs(start1.value - end0.value)).toBeLessThan(1e-6);
      expect(Math.abs(start1.slopePerMm - end0.slopePerMm)).toBeLessThan(1e-4);
      expect(
        Math.abs(start1.curvaturePerMm2 - end0.curvaturePerMm2),
      ).toBeLessThan(1e-3);
    });
  });

  describe('Cycle Detection, maxDepth, and maxStrokes Guards', () => {
    it('detects direct, indirect, and choice-candidate cycles via wouldCreateCycle', () => {
      const lib = createDefaultObjectLibrary();

      // Direct self-cycle
      expect(wouldCreateCycle(lib, 'obj-B', 'obj-B')).toBe(true);
      // Indirect cycle: B -> A, D -> B, so adding D inside B creates B -> D -> B
      expect(wouldCreateCycle(lib, 'obj-B', 'obj-D')).toBe(true);
      // Valid acyclic addition: adding C inside B is fine
      expect(wouldCreateCycle(lib, 'obj-B', 'obj-C')).toBe(false);

      // Cycle hidden inside ConnectionObjectChoice candidates
      const compX = createCompositeObject({
        id: 'comp-X',
        name: 'X',
        nodes: [{ id: 'A1', objectId: 'obj-A' }],
        rules: [
          {
            id: 'r-choice',
            targetNodeId: 'A1',
            selector: { mode: 'auto-populate', roleFilter: 'station' },
            choice: {
              mode: 'cycle',
              candidates: [
                { objectId: 'obj-C', weight: 1 },
                { objectId: 'comp-Y', weight: 1 },
              ],
            },
          },
        ],
      });
      const compY = createCompositeObject({
        id: 'comp-Y',
        name: 'Y',
        nodes: [{ id: 'A1', objectId: 'obj-A' }],
      });
      lib[compX.id] = compX;
      lib[compY.id] = compY;

      expect(wouldCreateCycle(lib, 'comp-Y', 'comp-X')).toBe(true);
    });

    it('safely bounds self-recursive graphs by maxDepth and maxStrokes without throwing', () => {
      const lib = createDefaultObjectLibrary();

      // Deliberately construct circular self-recursion: R -> A + R
      const recursive = createCompositeObject({
        id: 'obj-recursive',
        name: 'Self-Recursive Object',
        nodes: [
          { id: 'stem', objectId: 'obj-A' },
          {
            id: 'self',
            objectId: 'obj-recursive',
            attachTo: {
              targetNodeId: 'stem',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G1',
            },
          },
        ],
      });
      lib[recursive.id] = recursive;

      const resDepth = evaluateObject(lib, 'obj-recursive', {
        seed: 'cycle-guard',
        maxDepth: 3,
        maxStrokes: 100,
      });
      expect(resDepth.strokes.length).toBeGreaterThan(0);
      expect(resDepth.strokes.length).toBeLessThanOrEqual(4);
      expect(
        resDepth.warnings.some((w) => w.toLowerCase().includes('circular')),
      ).toBe(true);
      expect(
        resDepth.warnings.some((w) => w.toLowerCase().includes('max nesting depth')),
      ).toBe(true);
      for (const inst of resDepth.instances) {
        expect(inst.depth).toBeLessThanOrEqual(3);
      }

      // Hard stroke cap guard
      const resCap = evaluateObject(lib, 'obj-recursive', {
        seed: 'stroke-cap',
        maxDepth: 20,
        maxStrokes: 5,
      });
      expect(resCap.strokes.length).toBeLessThanOrEqual(5);
      expect(
        resCap.warnings.some((w) => w.toLowerCase().includes('max stroke budget')),
      ).toBe(true);
    });
  });

  describe('Parametric / Random Object Choice at Connections (ConnectionObjectChoice)', () => {
    it('evaluates resolveConnectionChoice deterministically for single, weighted-random, cycle, by-progress, and null skipping', () => {
      // 1. single
      const singleChoice: ConnectionObjectChoice = {
        mode: 'single',
        candidates: [{ objectId: 'obj-C', weight: 1, minU: 0.2, maxU: 0.8 }],
      };
      expect(
        resolveConnectionChoice(singleChoice, { u: 0.5, matchIndex: 0, seed: 's' }),
      ).toBe('obj-C');
      expect(
        resolveConnectionChoice(singleChoice, { u: 0.1, matchIndex: 0, seed: 's' }),
      ).toBeNull();

      // 2. cycle (with null skip!)
      const cycleChoice: ConnectionObjectChoice = {
        mode: 'cycle',
        candidates: [
          { objectId: 'leaf', weight: 1 },
          { objectId: 'bud', weight: 1 },
          { objectId: null, weight: 1 },
        ],
      };
      const cycled = [0, 1, 2, 3, 4, 5].map((m) =>
        resolveConnectionChoice(cycleChoice, { matchIndex: m, seed: 'cyc' }),
      );
      expect(cycled).toEqual(['leaf', 'bud', null, 'leaf', 'bud', null]);

      // 3. by-progress with explicit [minU, maxU] windows + empty gap returning null
      const progressWindows: ConnectionObjectChoice = {
        mode: 'by-progress',
        candidates: [
          { objectId: 'leaf-low', weight: 1, minU: 0, maxU: 0.35 },
          // Gap [0.35, 0.55) -> returns null!
          { objectId: 'bud-mid', weight: 1, minU: 0.55, maxU: 0.8 },
          { objectId: 'flower-top', weight: 1, minU: 0.8, maxU: 1.0 },
        ],
      };
      expect(
        resolveConnectionChoice(progressWindows, { u: 0.2, matchIndex: 0, seed: 'p' }),
      ).toBe('leaf-low');
      expect(
        resolveConnectionChoice(progressWindows, { u: 0.45, matchIndex: 1, seed: 'p' }),
      ).toBeNull();
      expect(
        resolveConnectionChoice(progressWindows, { u: 0.65, matchIndex: 2, seed: 'p' }),
      ).toBe('bud-mid');
      expect(
        resolveConnectionChoice(progressWindows, { u: 0.9, matchIndex: 3, seed: 'p' }),
      ).toBe('flower-top');

      // 4. by-progress with implicit weight-proportional bands across [0, 1]
      const progressBands: ConnectionObjectChoice = {
        mode: 'by-progress',
        candidates: [
          { objectId: 'base', weight: 1 }, // [0, 0.25)
          { objectId: 'mid', weight: 2 }, // [0.25, 0.75)
          { objectId: 'tip', weight: 1 }, // [0.75, 1.0]
        ],
      };
      expect(
        resolveConnectionChoice(progressBands, { u: 0.1, matchIndex: 0, seed: 'p' }),
      ).toBe('base');
      expect(
        resolveConnectionChoice(progressBands, { u: 0.5, matchIndex: 1, seed: 'p' }),
      ).toBe('mid');
      expect(
        resolveConnectionChoice(progressBands, { u: 0.9, matchIndex: 2, seed: 'p' }),
      ).toBe('tip');

      // 5. weighted-random: deterministic & matches target distribution (including null skips)
      const weightedChoice: ConnectionObjectChoice = {
        mode: 'weighted-random',
        seedOffset: 17,
        candidates: [
          { objectId: 'heavy', weight: 6 },
          { objectId: 'light', weight: 2 },
          { objectId: null, weight: 2 },
        ],
      };
      const drawA = Array.from({ length: 400 }, (_, m) =>
        resolveConnectionChoice(weightedChoice, {
          matchIndex: m,
          seed: 'dist-seed',
          instancePath: 'root/rule',
        }),
      );
      const drawB = Array.from({ length: 400 }, (_, m) =>
        resolveConnectionChoice(weightedChoice, {
          matchIndex: m,
          seed: 'dist-seed',
          instancePath: 'root/rule',
        }),
      );
      expect(drawA).toEqual(drawB);

      const heavyCount = drawA.filter((x) => x === 'heavy').length;
      const lightCount = drawA.filter((x) => x === 'light').length;
      const nullCount = drawA.filter((x) => x === null).length;
      // Expected ~240 heavy (60%), ~80 light (20%), ~80 null (20%)
      expect(heavyCount).toBeGreaterThan(200);
      expect(heavyCount).toBeLessThan(280);
      expect(lightCount).toBeGreaterThan(45);
      expect(nullCount).toBeGreaterThan(45);

      // seedOffset changes stream deterministically
      const drawOffset = Array.from({ length: 40 }, (_, m) =>
        resolveConnectionChoice(
          { ...weightedChoice, seedOffset: 99 },
          { matchIndex: m, seed: 'dist-seed', instancePath: 'root/rule' },
        ),
      );
      expect(drawOffset).not.toEqual(drawA.slice(0, 40));
    });

    it('leaves null-skipped openings unoccupied inside evaluateObject (available to later rules & promotion)', () => {
      const lib = createDefaultObjectLibrary();

      // Add a distinct leaf primitive so we can distinguish chosen objects cleanly
      const objLeaf = createPrimitiveObject({
        id: 'obj-Leaf',
        name: 'Leaf',
        spine: [
          {
            p0: { x: 0, y: 0 },
            p1: { x: 2, y: 4 },
            p2: { x: 3, y: 8 },
            p3: { x: 1, y: 12 },
          },
        ],
        divisionCount: 0,
        entryContinuity: 'G1',
        exitContinuity: 'G1',
      });
      lib[objLeaf.id] = objLeaf;

      // Cycle across B1's 10 stations: [obj-C, obj-Leaf, null]
      // Matches 0..9 => indices 1..10:
      // #1->C, #2->Leaf, #3->SKIP, #4->C, #5->Leaf, #6->SKIP, #7->C, #8->Leaf, #9->SKIP, #10->C
      const compCycle = createCompositeObject({
        id: 'comp-cycle-skip',
        name: 'Cycle + Null Skip',
        nodes: [{ id: 'B1', objectId: 'obj-B' }],
        rules: [
          {
            id: 'r-cycle',
            targetNodeId: 'B1',
            selector: {
              mode: 'auto-populate',
              roleFilter: 'station',
              onlyUnoccupied: true,
            },
            sourceOpeningRole: 'entry',
            choice: {
              mode: 'cycle',
              candidates: [
                { objectId: 'obj-C', weight: 1 },
                { objectId: 'obj-Leaf', weight: 1 },
                { objectId: null, weight: 1 },
              ],
            },
          },
        ],
      });
      lib[compCycle.id] = compCycle;

      const res = evaluateObject(lib, 'comp-cycle-skip', { seed: 'cycle-eval' });
      expect(res.warnings).toEqual([]);

      const ruleConns = res.connections.filter((c) => c.viaRuleId === 'r-cycle');
      // 10 stations minus 3 skipped (#3, #6, #9) => exactly 7 connections!
      expect(ruleConns).toHaveLength(7);
      expect(ruleConns.map((c) => c.targetOpeningIndex)).toEqual([
        1, 2, 4, 5, 7, 8, 10,
      ]);

      // Verify the 3 skipped stem stations (#3, #6, #9) stayed unoccupied and bubbled up onto compCycle!
      const promotedStemStations = res.openings.filter(
        (o) => o.role === 'station' && o.tags.includes('stem'),
      );
      expect(promotedStemStations).toHaveLength(3);
      expect(promotedStemStations.map((o) => o.sourceOpeningId)).toEqual([
        'B1.A1.station-3',
        'B1.A2.station-1',
        'B1.A2.station-4',
      ]);

      // Now add a second rule targeting ONLY remaining unoccupied stem stations -> should fill #3, #6, #9!
      const compTwoPass = createCompositeObject({
        id: 'comp-two-pass',
        name: 'Null Skip Hand-Off',
        nodes: [{ id: 'B1', objectId: 'obj-B' }],
        rules: [
          {
            id: 'r-pass1',
            targetNodeId: 'B1',
            selector: {
              mode: 'auto-populate',
              roleFilter: 'station',
              onlyUnoccupied: true,
            },
            sourceOpeningRole: 'entry',
            choice: {
              mode: 'by-progress',
              candidates: [
                { objectId: 'obj-Leaf', weight: 1, minU: 0, maxU: 0.45 },
                // Upper half skipped by pass 1
              ],
            },
          },
          {
            id: 'r-pass2',
            targetNodeId: 'B1',
            selector: {
              mode: 'auto-populate',
              roleFilter: 'station',
              onlyUnoccupied: true,
            },
            sourceOpeningRole: 'exit',
            childObjectId: 'obj-C',
          },
        ],
      });
      lib[compTwoPass.id] = compTwoPass;

      const resTwo = evaluateObject(lib, 'comp-two-pass', { seed: 'two-pass' });
      const pass1Conns = resTwo.connections.filter(
        (c) => c.viaRuleId === 'r-pass1',
      );
      const pass2Conns = resTwo.connections.filter(
        (c) => c.viaRuleId === 'r-pass2',
      );
      // Lower 5 stations (A1, u in 0.07..0.43) get obj-Leaf; upper 5 stations (A2, u in 0.57..0.93) stay free and get obj-C!
      expect(pass1Conns.map((c) => c.targetOpeningIndex)).toEqual([1, 2, 3, 4, 5]);
      expect(pass2Conns.map((c) => c.targetOpeningIndex)).toEqual([6, 7, 8, 9, 10]);
    });
  });

  describe('Scene Conversion & JSON Serialization Round-Trip', () => {
    it('converts evaluated objects to CompositionScene cleanly via both overloads', () => {
      const lib = createDefaultObjectLibrary();
      const sceneFromLib = objectToCompositionScene(lib, 'obj-D', {
        seed: 'scene-1',
        paddingMm: 10,
      });
      expect(sceneFromLib.strokes).toHaveLength(7);
      expect(sceneFromLib.boundsMm.width).toBeGreaterThan(20);
      expect(sceneFromLib.boundsMm.height).toBeGreaterThan(60);
      expect(sceneFromLib.sockets!.length).toBeGreaterThan(0);
      expect(sceneFromLib.divisionDots!.length).toBeGreaterThan(0);
      expect(sceneFromLib.headBounds).toHaveLength(5);

      const evaluated = evaluateObject(lib, 'obj-D', { seed: 'scene-1' });
      const sceneFromEval = objectToCompositionScene(evaluated, {
        title: 'Custom Scene Title',
        paddingMm: 10,
      });
      expect(sceneFromEval.title).toBe('Custom Scene Title');
      expect(sceneFromEval.strokes).toEqual(sceneFromLib.strokes);
      expect(sceneFromEval.boundsMm).toEqual(sceneFromLib.boundsMm);
    });

    it('round-trips starter library and choice composites cleanly via serialize/deserialize', () => {
      const lib = createDefaultObjectLibrary();
      lib['comp-choice'] = createCompositeObject({
        id: 'comp-choice',
        name: 'Choice Composite',
        nodes: [{ id: 'B1', objectId: 'obj-B' }],
        rules: [
          {
            id: 'r-weighted',
            targetNodeId: 'B1',
            selector: { mode: 'auto-populate', roleFilter: 'station' },
            choice: {
              mode: 'weighted-random',
              seedOffset: 42,
              candidates: [
                { objectId: 'obj-C', weight: 3, minU: 0.1, maxU: 0.9 },
                { objectId: null, weight: 1 },
              ],
            },
          },
        ],
      });

      const json = serializeObjectLibrary(lib);
      const restored = deserializeObjectLibrary(json);

      expect(Object.keys(restored).sort()).toEqual(Object.keys(lib).sort());

      const evalOrig = evaluateObject(lib, 'comp-choice', { seed: 'rt-1' });
      const evalRestored = evaluateObject(restored, 'comp-choice', {
        seed: 'rt-1',
      });
      expect(evalRestored.strokes).toEqual(evalOrig.strokes);
      expect(evalRestored.openings).toEqual(evalOrig.openings);
      expect(evalRestored.connections).toEqual(evalOrig.connections);

      // Rejects invalid JSON and invalid definitions
      expect(() => deserializeObjectLibrary('{invalid')).toThrow();
      expect(() =>
        deserializeObjectLibrary(
          JSON.stringify({ bad: { id: 'bad', name: 'Bad', kind: 'unknown' } }),
        ),
      ).toThrow();
    });

    it('supports attachTo.choice on CompositeNodeDef, negotiateContinuity allowedContinuities, and fair-bridge gap joins', () => {
      // 1. negotiateContinuity honors allowedContinuities intersection
      expect(
        negotiateContinuity(
          { continuity: 'G2', allowedContinuities: ['G0', 'G1'] },
          { continuity: 'G2', allowedContinuities: ['G1', 'G2'] },
          'G2',
        ),
      ).toBe('G1');
      expect(
        negotiateContinuity(
          { continuity: 'G1', allowedContinuities: ['G0'] },
          { continuity: 'G2', allowedContinuities: ['G2'] },
          'G2',
        ),
      ).toBe('G0');

      // 2. node.attachTo.choice with weighted-random + null skip
      const lib = createDefaultObjectLibrary();
      const nodeChoiceComp = createCompositeObject({
        id: 'node-choice-comp',
        name: 'Node AttachTo Choice',
        nodes: [
          { id: 'B1', objectId: 'obj-B' },
          {
            id: 'branches',
            objectId: 'obj-C',
            attachTo: {
              targetNodeId: 'B1',
              selector: {
                mode: 'auto-populate',
                roleFilter: 'station',
                onlyUnoccupied: true,
              },
              sourceOpeningRole: 'entry',
              choice: {
                mode: 'weighted-random',
                seedOffset: 7,
                candidates: [
                  { objectId: 'obj-C', weight: 1 },
                  { objectId: null, weight: 1 },
                ],
              },
            },
          },
        ],
      });
      lib[nodeChoiceComp.id] = nodeChoiceComp;
      const resNodeChoice = evaluateObject(lib, 'node-choice-comp', {
        seed: 'node-choice-seed',
      });
      // Deterministic, some openings populated and some skipped (leaving openings free)
      const spawnedC = resNodeChoice.instances.filter(
        (i) => i.objectId === 'obj-C',
      );
      const freeStemStations = resNodeChoice.openings.filter(
        (o) => o.role === 'station' && o.tags.includes('stem'),
      );
      expect(spawnedC.length + freeStemStations.length).toBe(10);
      expect(spawnedC.length).toBeGreaterThan(0);
      expect(freeStemStations.length).toBeGreaterThan(0);

      // 3. gapMm + useFairBridge inserts a smooth bridge connector stroke
      const bridgeComp = createCompositeObject({
        id: 'bridge-comp',
        name: 'Fair Bridge Pair',
        nodes: [
          { id: 'A1', objectId: 'obj-A' },
          {
            id: 'A2',
            objectId: 'obj-A',
            attachTo: {
              targetNodeId: 'A1',
              targetOpeningRole: 'exit',
              sourceOpeningRole: 'entry',
              continuity: 'G2',
              gapMm: 8,
              useFairBridge: true,
            },
          },
        ],
      });
      lib[bridgeComp.id] = bridgeComp;
      const resBridge = evaluateObject(lib, 'bridge-comp', { seed: 'bridge-1' });
      expect(resBridge.strokes).toHaveLength(3); // A1 + bridge + A2
      expect(
        resBridge.strokes.some((s) => s.meta?.role === 'connector'),
      ).toBe(true);
    });
  });
});

