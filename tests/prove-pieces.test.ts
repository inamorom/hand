/**
 * S1 · I pezzi base del motore vecchio (`pieces.ts`), l'anemone costruito con
 * quei pezzi e la penna semplice della pagina di prova. Restano finché il
 * motore vecchio non viene tolto: ogni capacità provata qui è provata anche
 * sul motore nuovo, nella pagina (`prove-mappa.test.ts`) o nella grammatica.
 */

import { describe, expect, it } from 'vitest';
import {
  addLine,
  attachToSelf,
  attachmentProblem,
  describeRing,
  evaluateObject,
  lineFamilies,
  lineFamilyFields,
  lineFamilyProblem,
  lineHasEditablePoints,
  linePoints,
  lineSource,
  ringOpenings,
  spineArcLength,
  spineThroughPoints,
  withLineFamily,
  withLineFamilyParam,
  withLinePoints,
  type CompositeObjectDef,
  type PrimitiveObjectDef,
  type Vec2,
} from '../src/core';
import { ANEMONE_RING_TAG, ANEMONE_ROOT_ID, buildAnemoneLibrary } from './helpers/anemone-vecchio';
import { DEFAULT_SIMPLE_PEN, simplePenOutline } from '../src/prove/penna';
import { registerCurveGenerator, unregisterCurveGenerator } from '../src/core/curveGenerators';
import { fingerprint } from './helpers/fingerprint';

const ONDA: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 4 },
  { x: 20, y: -4 },
  { x: 30, y: 0 },
];

function larghezza(ring: Vec2[], a: number, b: number): number {
  return Math.hypot(ring[a].x - ring[b].x, ring[a].y - ring[b].y);
}

describe('pezzi base', () => {
  it('una corona completa ha aperture numerate, con la stessa etichetta, che guardano fuori', () => {
    const ring = ringOpenings({ count: 5, tag: 'corona', startDeg: 90 });
    expect(ring.map((o) => o.id)).toEqual(['corona-1', 'corona-2', 'corona-3', 'corona-4', 'corona-5']);
    expect(ring.every((o) => o.tags?.includes('corona'))).toBe(true);
    expect(ring[0].tangent!.x).toBeCloseTo(0, 9);
    expect(ring[0].tangent!.y).toBeCloseTo(1, 9);
    // Giro completo: l'ultima non torna sulla prima (72° di passo).
    const a = Math.atan2(ring[1].tangent!.y, ring[1].tangent!.x) * (180 / Math.PI);
    expect(a).toBeCloseTo(162, 6);
  });

  it('un ventaglio parziale comprende i due estremi', () => {
    const fan = ringOpenings({ count: 3, tag: 'baffi', startDeg: -30, sweepDeg: 60 });
    const deg = fan.map((o) => Math.atan2(o.tangent!.y, o.tangent!.x) * (180 / Math.PI));
    expect(deg[0]).toBeCloseTo(-30, 6);
    expect(deg[1]).toBeCloseTo(0, 6);
    expect(deg[2]).toBeCloseTo(30, 6);
  });

  it('i parametri di una corona si rileggono dalle sue aperture', () => {
    for (const input of [
      { count: 18, startDeg: 8, sweepDeg: 360, radiusMm: 0 },
      { count: 7, startDeg: -40, sweepDeg: 120, radiusMm: 2.5 },
      { count: 12, startDeg: 15, sweepDeg: 360, radiusMm: 1.2 },
    ]) {
      const lib = buildAnemoneLibrary();
      const dot = lib.puntino as PrimitiveObjectDef;
      const next = { ...dot, customOpenings: ringOpenings({ ...input, tag: 'corona' }) };
      const info = describeRing(next, 'corona');
      expect(info.count).toBe(input.count);
      expect(info.startDeg).toBeCloseTo(input.startDeg, 5);
      expect(info.sweepDeg).toBeCloseTo(input.sweepDeg, 5);
      expect(info.radiusMm).toBeCloseTo(input.radiusMm, 5);
    }
  });

  it('una linea nuova ha un nome, passa per i suoi punti e non cambia forma se le si aggiungono punti lungo la linea', () => {
    const a = addLine({}, { name: 'Onda', points: ONDA, pointsAlongLine: 0 });
    const b = addLine({}, { name: 'Onda', points: ONDA, pointsAlongLine: 4 });
    const la = a.library[a.id] as PrimitiveObjectDef;
    const lb = b.library[b.id] as PrimitiveObjectDef;
    expect(la.name).toBe('Onda');
    expect(spineThroughPoints(la.spine)).toEqual(ONDA);
    expect(fingerprint(lb.spine)).toBe(fingerprint(la.spine));
    expect(lb.divisionCount).toBe(4);
  });

  it('A attaccato a se stesso diventa B, solo alle aperture pari, in scala 1:1 (#50)', () => {
    const a = addLine({}, { name: 'A', points: ONDA, pointsAlongLine: 4 });
    const b = attachToSelf(a.library, { objectId: a.id, name: 'B', parity: 'even' });
    expect(b.library[b.id].name).toBe('B');
    const res = evaluateObject(b.library, b.id, { seed: 1 });
    expect(res.warnings).toEqual([]);
    expect(res.connections.map((c) => c.targetOpeningIndex)).toEqual([2, 4, 6]);
    expect(res.connections.every((c) => c.targetOpeningIndex % 2 === 0)).toBe(true);
    expect(res.instances.every((i) => i.cumulativeScale === 1)).toBe(true);
    // Ogni copia è lunga quanto l'originale: ripetere non rimpicciolisce.
    const L = spineArcLength((a.library[a.id] as PrimitiveObjectDef).spine);
    for (const s of res.strokes) expect(spineArcLength(s.spine)).toBeCloseTo(L, 6);

    const dispari = attachToSelf(a.library, { objectId: a.id, name: 'B', parity: 'odd' });
    const rd = evaluateObject(dispari.library, dispari.id, { seed: 1 });
    expect(rd.connections.map((c) => c.targetOpeningIndex)).toEqual([1, 3, 5]);
  });

  it('l\'annidamento continua quanto si vuole, sempre 1:1', () => {
    const a = addLine({}, { name: 'A', points: ONDA, pointsAlongLine: 2 });
    const b = attachToSelf(a.library, { objectId: a.id, name: 'B', parity: 'even' });
    const c = attachToSelf(b.library, { objectId: b.id, name: 'C', parity: 'odd' });
    const res = evaluateObject(c.library, c.id, { seed: 3 });
    expect(res.instances.some((i) => i.depth >= 2)).toBe(true);
    expect(new Set(res.instances.map((i) => i.cumulativeScale))).toEqual(new Set([1]));
  });

  it('una scelta che creerebbe un giro senza fine viene detta, non corretta di nascosto', () => {
    const lib = buildAnemoneLibrary();
    expect(attachmentProblem(lib, ANEMONE_ROOT_ID, 'viticcio')).toBeNull();
    expect(attachmentProblem(lib, ANEMONE_ROOT_ID, null)).toBeNull();
    expect(attachmentProblem(lib, ANEMONE_ROOT_ID, ANEMONE_ROOT_ID)).toMatch(/giro senza fine/);
    const due = attachToSelf(lib, { objectId: ANEMONE_ROOT_ID, name: 'Due anemoni' });
    expect(attachmentProblem(due.library, ANEMONE_ROOT_ID, due.id)).toMatch(/giro senza fine/);
  });
});

describe('anemone dai pezzi base (foto 23.14)', () => {
  const lib = buildAnemoneLibrary();

  it('è fatto solo di oggetti della libreria: un puntino, due linee, una regola', () => {
    expect(Object.keys(lib).sort()).toEqual(['anemone', 'puntino', 'viticcio', 'viticcio-ricciolo']);
    const an = lib[ANEMONE_ROOT_ID] as CompositeObjectDef;
    expect(an.nodes.map((n) => n.objectId)).toEqual(['puntino']);
    expect(an.rules).toHaveLength(1);
    expect(an.rules[0].selector.requiredTags).toEqual([ANEMONE_RING_TAG]);
    expect(an.rules[0].choice?.mode).toBe('weighted-random');
    expect(an.rules[0].choice?.candidates.some((c) => c.objectId === null)).toBe(true);
  });

  it('stesso seme, stesso disegno; seme diverso, disegno diverso', () => {
    const a1 = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    const a2 = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    const b = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'b' });
    expect(fingerprint(a1.strokes)).toBe(fingerprint(a2.strokes));
    expect(fingerprint(a1.strokes)).not.toBe(fingerprint(b.strokes));
  });

  it('puntino, stacco di penna, anello vuoto, viticci tutti diversi, scala 1:1', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed });
      expect(res.warnings).toEqual([]);
      const viticci = res.strokes.filter((s) => s.meta?.module !== 'puntino');
      expect(res.strokes.length - viticci.length).toBe(1);
      expect(viticci.length).toBeGreaterThanOrEqual(13);
      expect(viticci.length).toBeLessThanOrEqual(20);
      expect(viticci.every((s) => s.penUpBefore === true)).toBe(true);
      for (const c of res.connections) expect(c.posGapMm).toBeCloseTo(4.5, 6);
      expect(res.instances.every((i) => i.cumulativeScale === 1)).toBe(true);
      const lunghezze = viticci.map((s) => Math.round(spineArcLength(s.spine) * 10));
      expect(new Set(lunghezze).size).toBeGreaterThan(viticci.length / 2);
    }
  });

  it('impronta della geometria (cambia solo se cambia il disegno)', () => {
    const impronte = Object.fromEntries(
      ['a', 'b', 'c'].map((seed) => {
        const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed });
        return [seed, { tratti: res.strokes.length, impronta: fingerprint(res.strokes.map((s) => s.spine)) }];
      }),
    );
    expect(impronte).toMatchSnapshot();
  });
});

describe('penna semplice di prova', () => {
  const a = addLine({}, { name: 'Dritta', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }] });
  const tratto = evaluateObject(a.library, a.id, { seed: 1 }).strokes[0];

  it('linea fine e costante al centro, punte che si assottigliano', () => {
    const ring = simplePenOutline(tratto, DEFAULT_SIMPLE_PEN);
    const n = ring.length / 2;
    const meta = Math.floor(n / 2);
    expect(larghezza(ring, meta, ring.length - 1 - meta)).toBeCloseTo(DEFAULT_SIMPLE_PEN.widthMm, 2);
    expect(larghezza(ring, 0, ring.length - 1)).toBeLessThan(DEFAULT_SIMPLE_PEN.widthMm * 0.3);
    expect(larghezza(ring, n - 1, n)).toBeLessThan(DEFAULT_SIMPLE_PEN.widthMm * 0.3);
  });

  it('lo spessore lungo la linea (canale width) si vede nel segno', () => {
    const spesso = {
      ...tratto,
      envelopes: {
        channels: {
          width: {
            channel: 'width' as const,
            mode: 'manual' as const,
            mix: 1,
            knots: [
              { u: 0, v: 1, continuity: 'C1' as const },
              { u: 0.5, v: 2, continuity: 'C1' as const },
              { u: 1, v: 1, continuity: 'C1' as const },
            ],
          },
        },
      },
    };
    const ring = simplePenOutline(spesso, DEFAULT_SIMPLE_PEN);
    const meta = Math.floor(ring.length / 4);
    expect(larghezza(ring, meta, ring.length - 1 - meta)).toBeCloseTo(DEFAULT_SIMPLE_PEN.widthMm * 2, 1);
  });

  it('un tratto cortissimo diventa un puntino', () => {
    const lib = buildAnemoneLibrary();
    const dot = evaluateObject(lib, 'puntino', { seed: 1 }).strokes[0];
    const ring = simplePenOutline(dot, DEFAULT_SIMPLE_PEN);
    expect(ring).toHaveLength(20);
  });
});

describe('come nasce una linea: punti a mano oppure una famiglia di curve (#52)', () => {
  const base = addLine({}, { name: 'Onda', points: ONDA });
  const onda = base.library[base.id] as PrimitiveObjectDef;

  it('le famiglie vengono dal registro aperto, compresa quella da equazione', () => {
    const ids = lineFamilies().map((f) => f.id);
    expect(ids).toContain('parametric-equation');
    expect(ids).toContain('vector-field-streamline');
    expect(ids.length).toBeGreaterThanOrEqual(8);
    // Una famiglia registrata dopo compare da sola, senza toccare l'interfaccia.
    registerCurveGenerator({
      id: 'prova-dritta',
      name: 'Prova: linea dritta',
      family: 'custom',
      description: 'Solo per il test.',
      paramSchema: [{ key: 'lunga', label: 'Lunga', type: 'number', default: 10 }],
      generate: (params) => {
        const L = Number(params.lunga) || 10;
        const spine = [{ p0: { x: 0, y: 0 }, p1: { x: L / 3, y: 0 }, p2: { x: (2 * L) / 3, y: 0 }, p3: { x: L, y: 0 } }];
        return {
          generatorId: 'prova-dritta',
          spine,
          samples: [],
          entry: undefined as never,
          exit: undefined as never,
          arcLengthMm: L,
          metadata: {},
        };
      },
    });
    try {
      expect(lineFamilies().map((f) => f.id)).toContain('prova-dritta');
      const dritta = withLineFamily(onda, 'prova-dritta');
      expect(spineArcLength(dritta.spine)).toBeCloseTo(10, 6);
      expect(spineArcLength(withLineFamilyParam(dritta, 'lunga', 25).spine)).toBeCloseTo(25, 6);
    } finally {
      unregisterCurveGenerator('prova-dritta');
    }
  });

  it('una linea nasce da un’equazione x(t), y(t) scritta da Gio e resta un oggetto come gli altri', () => {
    let linea = withLineFamily(onda, 'parametric-equation');
    linea = withLineFamilyParam(linea, 'preset', 'custom-vector');
    linea = withLineFamilyParam(linea, 'exprX', '30 * u');
    linea = withLineFamilyParam(linea, 'exprY', '5 * sin(u * tau)');
    expect(lineFamilyProblem(linea)).toBeNull();
    expect(lineSource(linea)?.generatorId).toBe('parametric-equation');
    expect(lineFamilyFields(linea).map((f) => f.key)).toContain('exprX');
    expect(lineHasEditablePoints(linea)).toBe(false);
    const fine = linea.spine[linea.spine.length - 1].p3;
    expect(Math.hypot(fine.x, fine.y)).toBeCloseTo(30, 0);
    // Si attacca a se stessa in 1:1 come una linea disegnata a mano.
    const lib = { ...base.library, [base.id]: { ...linea, divisionCount: 4 } };
    const b = attachToSelf(lib, { objectId: base.id, name: 'B', parity: 'even' });
    const res = evaluateObject(b.library, b.id, { seed: 1 });
    expect(res.connections.map((c) => c.targetOpeningIndex)).toEqual([2, 4, 6]);
    expect(res.instances.every((i) => i.cumulativeScale === 1)).toBe(true);
  });

  it('una formula sbagliata si mostra col suo motivo e la linea tiene l’ultima forma buona', () => {
    let linea = withLineFamilyParam(withLineFamily(onda, 'parametric-equation'), 'preset', 'custom-vector');
    const buona = JSON.stringify(linea.spine);
    linea = withLineFamilyParam(linea, 'exprY', '5 * sin(u * ');
    expect(lineFamilyProblem(linea)).toMatch(/y\(t/);
    expect(JSON.stringify(linea.spine)).toBe(buona);
    expect(lineSource(linea)?.params.exprY).toBe('5 * sin(u * ');
  });

  it('tornare ai punti a mano tiene la forma; le famiglie per punti restano trascinabili', () => {
    const spirale = withLineFamily(onda, 'parametric-equation');
    const aMano = withLineFamily(spirale, null);
    expect(lineSource(aMano)).toBeNull();
    expect(aMano.spine).toEqual(spirale.spine);
    expect(lineHasEditablePoints(aMano)).toBe(true);

    const catmull = withLineFamily(onda, 'catmull-rom');
    expect(lineHasEditablePoints(catmull)).toBe(true);
    expect(linePoints(catmull)).toEqual(ONDA);
    const mossa = withLinePoints(catmull, [...ONDA.slice(0, 3), { x: 30, y: 9 }]);
    expect(lineSource(mossa)?.generatorId).toBe('catmull-rom');
    const fine = mossa.spine[mossa.spine.length - 1].p3;
    expect(fine.x).toBeCloseTo(30, 6);
    expect(fine.y).toBeCloseTo(9, 6);
  });
});

describe('variazione di lato: i viticci piegano da tutte e due le parti', () => {
  const lato = (valore: number) => {
    const a = addLine({}, { name: 'Onda', points: ONDA });
    const def = a.library[a.id] as PrimitiveObjectDef;
    const lib = {
      ...a.library,
      [a.id]: { ...def, variation: { ...def.variation, sideScale: { base: valore, mode: 'fixed' as const, range: 0, min: -5, max: 5 } } },
    };
    return evaluateObject(lib, a.id, { seed: 1 }).strokes[0].spine;
  };

  it('1 non cambia niente, -1 specchia, 0 raddrizza; la partenza non cambia direzione', () => {
    const uguale = lato(1);
    const specchio = lato(-1);
    const dritta = lato(0);
    const senza = evaluateObject(addLine({}, { name: 'Onda', points: ONDA }).library, 'onda', { seed: 1 }).strokes[0].spine;
    expect(uguale).toEqual(senza);
    // La direzione di partenza è la stessa nelle tre.
    const dir = (sp: typeof uguale) => Math.atan2(sp[0].p1.y - sp[0].p0.y, sp[0].p1.x - sp[0].p0.x);
    expect(dir(specchio)).toBeCloseTo(dir(uguale), 9);
    expect(dir(dritta)).toBeCloseTo(dir(uguale), 9);
    // Specchiata due volte torna uguale: stessa lunghezza, lato opposto.
    expect(spineArcLength(specchio)).toBeCloseTo(spineArcLength(uguale), 6);
    const t = { x: Math.cos(dir(uguale)), y: Math.sin(dir(uguale)) };
    const diLato = (q: Vec2) => -q.x * t.y + q.y * t.x;
    for (let i = 0; i < uguale.length; i++) {
      expect(diLato(specchio[i].p3)).toBeCloseTo(-diLato(uguale[i].p3), 6);
      expect(Math.abs(diLato(dritta[i].p3))).toBeLessThan(1e-6);
    }
  });

  it('nell’anemone i viticci non girano tutti dallo stesso lato', () => {
    const lib = buildAnemoneLibrary();
    for (const seed of ['a', 'c', 'e']) {
      const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed });
      let sinistra = 0;
      let destra = 0;
      for (const st of res.strokes.filter((x) => x.meta?.module === 'viticcio')) {
        const p0 = st.spine[0].p0;
        const p1 = st.spine[0].p1;
        const t = { x: p1.x - p0.x, y: p1.y - p0.y };
        // Da che parte sta il primo terzo della linea rispetto alla direzione di partenza.
        const q = st.spine[Math.floor(st.spine.length / 3)].p3;
        const lato = t.x * (q.y - p0.y) - t.y * (q.x - p0.x);
        if (lato > 0) sinistra++;
        else destra++;
      }
      expect(sinistra).toBeGreaterThanOrEqual(4);
      expect(destra).toBeGreaterThanOrEqual(4);
    }
  });
});
