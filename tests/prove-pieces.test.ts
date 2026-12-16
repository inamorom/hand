/**
 * S1 · I pezzi base, l'anemone costruito con i pezzi base, e i controlli che
 * le tre interfacce di prova condividono. Qui non c'è interfaccia: si prova
 * che i pezzi fanno quello che Gio ha chiesto (aperture numerate, scelta pari
 * o dispari, annidamento con un nome, scala 1:1, scelta casuale, spessore
 * lungo la linea).
 */

import { describe, expect, it } from 'vitest';
import {
  addLine,
  attachToSelf,
  attachmentProblem,
  describeRing,
  evaluateObject,
  ringOpenings,
  spineArcLength,
  spineThroughPoints,
  type CompositeObjectDef,
  type ObjectLibrary,
  type PrimitiveObjectDef,
  type Vec2,
} from '../src/core';
import {
  aggiungiCandidato,
  campiCorona,
  campiGiunto,
  campiRegolaDove,
  campiVariazione,
  campoNome,
  leggiScelta,
  togliCandidato,
} from '../src/prove/campi';
import { ANEMONE_RING_TAG, ANEMONE_ROOT_ID, buildAnemoneLibrary } from '../src/prove/oggetti/anemone';
import { DEFAULT_SIMPLE_PEN, simplePenOutline } from '../src/prove/penna';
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
      expect(viticci.length).toBeGreaterThanOrEqual(16);
      expect(viticci.length).toBeLessThanOrEqual(24);
      expect(viticci.every((s) => s.penUpBefore === true)).toBe(true);
      for (const c of res.connections) expect(c.posGapMm).toBeCloseTo(2.2, 6);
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

describe('controlli condivisi dalle tre interfacce', () => {
  const scrivi = (lib: ObjectLibrary, campo: { scrivi: (l: ObjectLibrary, v: number | string | boolean) => ObjectLibrary }, v: number | string | boolean) =>
    campo.scrivi(lib, v);

  it('ogni controllo dichiara chi l\'ha voluto e perché (color-code)', () => {
    const tutti = [
      campoNome('anemone'),
      ...campiCorona('puntino', ANEMONE_RING_TAG),
      ...campiRegolaDove('anemone', 'viticci'),
      ...campiGiunto('anemone', 'viticci'),
      ...campiVariazione({ tipo: 'oggetto', objectId: 'viticcio' }).flatMap((v) => v.campi),
    ];
    for (const c of tutti) {
      expect(c.prov, c.id).toBeTruthy();
      expect(c.perche.length, c.id).toBeGreaterThan(10);
      expect(c.aiuto.length, c.id).toBeGreaterThan(10);
    }
    expect(new Set(tutti.map((c) => c.id)).size).toBe(tutti.length);
  });

  it('cambiare il numero di aperture cambia il numero di viticci', () => {
    const [quante] = campiCorona('puntino', ANEMONE_RING_TAG);
    let lib = buildAnemoneLibrary();
    lib = scrivi(lib, quante, 7);
    expect(quante.leggi(lib)).toBe(7);
    const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    expect(res.strokes.length).toBeLessThanOrEqual(8);
    expect(res.connections.every((c) => c.targetOpeningIndex <= 7)).toBe(true);
  });

  it('"solo le pari" attacca solo alle aperture pari', () => {
    const quali = campiRegolaDove('anemone', 'viticci')[1];
    const lib = scrivi(buildAnemoneLibrary(), quali, 'even');
    const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    expect(res.connections.length).toBeGreaterThan(0);
    expect(res.connections.every((c) => c.targetOpeningIndex % 2 === 0)).toBe(true);
  });

  it('lo spazio vuoto e lo stacco di penna del giunto arrivano nel disegno', () => {
    const [, stacco, distanza] = campiGiunto('anemone', 'viticci');
    let lib = scrivi(buildAnemoneLibrary(), distanza, 6);
    lib = scrivi(lib, stacco, false);
    const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    for (const c of res.connections) expect(c.posGapMm).toBeCloseTo(6, 6);
    expect(res.connections.every((c) => c.penUp === false)).toBe(true);
  });

  it('le scelte si aggiungono e si tolgono; "niente" lascia l\'apertura vuota', () => {
    let lib = buildAnemoneLibrary();
    expect(leggiScelta(lib, 'anemone', 'viticci').candidates).toHaveLength(3);
    lib = togliCandidato(lib, 'anemone', 'viticci', 0);
    lib = togliCandidato(lib, 'anemone', 'viticci', 0);
    // Resta solo "niente": nessun viticcio.
    expect(evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' }).strokes).toHaveLength(1);
    lib = aggiungiCandidato(lib, 'anemone', 'viticci', { objectId: 'viticcio', weight: 1000 });
    expect(evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' }).strokes.length).toBeGreaterThan(15);
  });

  it('la variazione scritta su una regola vale per ciò che la regola attacca', () => {
    const voce = campiVariazione({ tipo: 'regola', objectId: 'anemone', ruleId: 'viticci' })
      .find((v) => v.voce.chiave === 'lengthScale')!;
    let lib = scrivi(buildAnemoneLibrary(), voce.campi[0], 'fixed');
    lib = scrivi(lib, voce.campi[1], 0.5);
    const base = spineArcLength((lib.viticcio as PrimitiveObjectDef).spine);
    const res = evaluateObject(lib, ANEMONE_ROOT_ID, { seed: 'a' });
    const corti = res.strokes.filter((s) => s.meta?.module === 'viticcio');
    expect(corti.length).toBeGreaterThan(5);
    for (const s of corti) expect(spineArcLength(s.spine)).toBeLessThan(base * 0.8);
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
