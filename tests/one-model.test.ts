/**
 * S2 · Un solo modello per gli oggetti.
 *
 * Linee, famiglie di curve e comportamenti ai nodi si leggono da un solo
 * punto (`src/core`), e i comportamenti del registro aperto (#52) sono
 * passaggi sulla linea di un oggetto, dentro lo stesso motore che attacca,
 * annida e varia. Ripetere un oggetto non lo rimpicciolisce (#50, regola 7).
 */

import { describe, expect, it } from 'vitest';
import * as core from '../src/core';
import {
  addLine,
  attachToSelf,
  createCompositeObject,
  deserializeObjectLibrary,
  evaluateObject,
  lineBehaviorFields,
  lineBehaviorProblem,
  lineBehaviors,
  lineBehaviorsAvailable,
  moveLineBehavior,
  registerNodeBehavior,
  sampleSpineByArcLength,
  serializeObjectLibrary,
  spineArcLength,
  unregisterNodeBehavior,
  updateLine,
  withLineBehavior,
  withLineBehaviorChange,
  withoutLineBehavior,
  type BehaviorOpening,
  type CubicBezier,
  type ObjectLibrary,
  type OpeningMetadata,
  type PrimitiveObjectDef,
  type VariationParamSpec,
  type VariationSpec,
  type Vec2,
} from '../src/core';
import { nestedChainModuleSizes } from '../src/composition';
import { buildAnemoneLibrary } from '../src/prove/oggetti/anemone';

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const inizio = (s: CubicBezier[]) => s[0].p0;
const fine = (s: CubicBezier[]) => s[s.length - 1].p3;

function unaLinea(): { lib: ObjectLibrary; id: string } {
  const r = addLine({}, {
    name: 'Ramo',
    points: [{ x: 0, y: 0 }, { x: 10, y: 3 }, { x: 22, y: -2 }, { x: 34, y: 1 }],
    pointsAlongLine: 3,
  });
  return { lib: r.library, id: r.id };
}

function conTropismo(lib: ObjectLibrary, id: string, params: Record<string, unknown> = {}): ObjectLibrary {
  return updateLine(lib, id, (l) =>
    withLineBehaviorChange(withLineBehavior(l, 'tropism-vector'), 'tropism-vector-1', {
      params: { tx: 0, ty: -1, strength: 0.9, ...params },
    }));
}

describe('un solo punto da cui leggere il modello', () => {
  it('oggetti, pezzi base, famiglie di curve e comportamenti escono tutti da src/core', () => {
    for (const nome of [
      'evaluateObject',
      'createPrimitiveObject',
      'addLine',
      'attachToSelf',
      'listCurveGenerators',
      'registerCurveGenerator',
      'listNodeBehaviors',
      'registerNodeBehavior',
      'applyNodeBehaviorChain',
    ] as const) {
      expect(typeof core[nome], nome).toBe('function');
    }
  });

  it('i comportamenti usano le stesse descrizioni di aperture e variazione degli oggetti', () => {
    // Controllo a livello di tipi: se le due descrizioni si separano di nuovo, il typecheck si rompe.
    const variazione: VariationSpec = { base: 1, mode: 'random', range: 0.2 };
    const perComportamento: VariationParamSpec = variazione;
    const apertura = {} as BehaviorOpening;
    const comeOggetto: OpeningMetadata = apertura;
    expect(perComportamento).toBe(variazione);
    expect(comeOggetto).toBe(apertura);
  });
});

describe('comportamenti sulla linea di un oggetto (#52)', () => {
  it('l’elenco viene dal registro aperto: un comportamento nuovo che cambia la linea compare da solo e funziona', () => {
    expect(lineBehaviorsAvailable().map((b) => b.id)).toEqual(
      expect.arrayContaining(['tropism-vector', 'vector-field-warp', 'curve-transform']),
    );
    registerNodeBehavior({
      id: 'prova-alza',
      name: 'Alza la fine',
      category: 'custom',
      description: 'Sposta in su la fine della linea.',
      paramSchema: [{ key: 'mm', label: 'Quanto', type: 'number', default: 5 }],
      apply: (ctx, params) => {
        const spine = ctx.spine.map((seg) => ({ ...seg }));
        const last = spine[spine.length - 1];
        const mm = Number(params.mm);
        spine[spine.length - 1] = {
          ...last,
          p2: { x: last.p2.x, y: last.p2.y + mm },
          p3: { x: last.p3.x, y: last.p3.y + mm },
        };
        return { ...ctx, spine };
      },
    });
    try {
      expect(lineBehaviorsAvailable().some((b) => b.id === 'prova-alza')).toBe(true);
      const { lib, id } = unaLinea();
      const prima = evaluateObject(lib, id, { seed: 's' }).strokes[0].spine;
      const lib2 = updateLine(lib, id, (l) => withLineBehavior(l, 'prova-alza'));
      const dopo = evaluateObject(lib2, id, { seed: 's' });
      expect(dopo.warnings).toEqual([]);
      expect(fine(dopo.strokes[0].spine).y).toBeCloseTo(fine(prima).y + 5, 6);
      expect(inizio(dopo.strokes[0].spine)).toEqual(inizio(prima));
    } finally {
      unregisterNodeBehavior('prova-alza');
    }
    expect(lineBehaviorsAvailable().some((b) => b.id === 'prova-alza')).toBe(false);
  });

  it('limite di oggi: un comportamento nuovo per giunti o aperture si registra ma non viene proposto', () => {
    // Il modello oggi ha posto solo per i comportamenti sulla linea. Questo test descrive il limite:
    // quando S2b darà un posto anche a giunti e aperture, va cambiato insieme al codice.
    for (const category of ['attachment', 'continuity', 'filtering'] as const) {
      registerNodeBehavior({
        id: `prova-${category}`,
        name: 'Prova',
        category,
        description: '',
        paramSchema: [],
        apply: (ctx) => ctx,
      });
      try {
        expect(core.getNodeBehavior(`prova-${category}`)).toBeDefined();
        expect(lineBehaviorsAvailable().some((b) => b.id === `prova-${category}`)).toBe(false);
        const { lib, id } = unaLinea();
        const messo = updateLine(lib, id, (l) => withLineBehavior(l, `prova-${category}`));
        const passo = lineBehaviors(messo[id] as PrimitiveObjectDef)[0];
        expect(lineBehaviorProblem(messo[id] as PrimitiveObjectDef, passo)).toMatch(/non cambia la forma della linea/);
      } finally {
        unregisterNodeBehavior(`prova-${category}`);
      }
    }
  });

  it('senza comportamenti, o con tutti spenti, il disegno è identico a prima', () => {
    const base = buildAnemoneLibrary();
    const atteso = evaluateObject(base, 'anemone', { seed: 'a' });
    const spento = updateLine(conTropismo(base, 'viticcio'), 'viticcio', (l) =>
      withLineBehaviorChange(l, 'tropism-vector-1', { enabled: false }));
    expect(evaluateObject(spento, 'anemone', { seed: 'a' }).strokes).toEqual(atteso.strokes);
    const tolto = updateLine(spento, 'viticcio', (l) => withoutLineBehavior(l, 'tropism-vector-1'));
    expect('behaviors' in tolto['viticcio']).toBe(false);
    expect(evaluateObject(tolto, 'anemone', { seed: 'a' }).strokes).toEqual(atteso.strokes);
  });

  it('un comportamento piega ogni copia sul foglio ma non stacca nessun giunto, e resta 1:1', () => {
    const base = buildAnemoneLibrary();
    const prima = evaluateObject(base, 'anemone', { seed: 'a' });
    const dopo = evaluateObject(conTropismo(base, 'viticcio'), 'anemone', { seed: 'a' });
    expect(dopo.warnings).toEqual([]);
    expect(dopo.strokes.length).toBe(prima.strokes.length);
    let cambiati = 0;
    let piuInBasso = 0;
    for (let i = 0; i < prima.strokes.length; i++) {
      const a = prima.strokes[i];
      const b = dopo.strokes[i];
      // L'estremo attaccato resta esattamente dov'era.
      expect(dist(inizio(a.spine), inizio(b.spine))).toBeLessThan(1e-9);
      if (a.meta?.module !== 'viticcio') {
        expect(b.spine).toEqual(a.spine);
        continue;
      }
      if (dist(fine(a.spine), fine(b.spine)) > 0.5) cambiati++;
      if (fine(b.spine).y < fine(a.spine).y - 0.2) piuInBasso++;
      // "Tiene la lunghezza": piegare non accorcia e non allunga in modo visibile.
      expect(spineArcLength(b.spine) / spineArcLength(a.spine)).toBeGreaterThan(0.93);
      expect(spineArcLength(b.spine) / spineArcLength(a.spine)).toBeLessThan(1.07);
    }
    const viticci = prima.strokes.filter((s) => s.meta?.module === 'viticcio').length;
    expect(viticci).toBeGreaterThan(8);
    // La direzione è quella del foglio (giù), non quella di ogni viticcio: quasi tutti scendono.
    expect(cambiati).toBeGreaterThan(viticci * 0.7);
    expect(piuInBasso).toBeGreaterThan(viticci * 0.7);
    for (const inst of dopo.instances) expect(inst.cumulativeScale).toBe(1);
    // Stesso seme, stesso disegno.
    expect(evaluateObject(conTropismo(base, 'viticcio'), 'anemone', { seed: 'a' }).strokes).toEqual(dopo.strokes);
  });

  it('«piega verso un lato» piega riccioli e uncini senza schiacciarli in punte', () => {
    // La svolta più brusca lungo la linea, in gradi, misurata ogni 0,3 mm.
    const svoltaMassima = (spine: CubicBezier[]): number => {
      const pts = sampleSpineByArcLength(spine, 0.3).map((c) => c.pos);
      let max = 0;
      for (let i = 2; i < pts.length; i++) {
        const a = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
        const b = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
        let d = Math.abs(b - a);
        if (d > Math.PI) d = 2 * Math.PI - d;
        max = Math.max(max, (d * 180) / Math.PI);
      }
      return max;
    };
    const base = buildAnemoneLibrary();
    for (const id of ['viticcio', 'viticcio-ricciolo']) {
      const dritta = evaluateObject(base, id, { seed: 's' }).strokes[0].spine;
      const svoltaBase = svoltaMassima(dritta);
      // Tutte le direzioni attorno, anche quelle contrarie al verso della linea, con forza normale e forte.
      for (const forza of [0.65, 2, 6]) {
        for (let g = 0; g < 360; g += 30) {
          const lib = conTropismo(base, id, {
            tx: Math.cos((g * Math.PI) / 180),
            ty: Math.sin((g * Math.PI) / 180),
            strength: forza,
          });
          const piegata = evaluateObject(lib, id, { seed: 's' }).strokes[0].spine;
          const dove = `${id}, direzione ${g}°, forza ${forza}`;
          // Una punta è una svolta di quasi 180°: qui la linea non gira mai molto più di quanto girava già.
          expect(svoltaMassima(piegata), dove).toBeLessThan(svoltaBase + 12);
          expect(spineArcLength(piegata) / spineArcLength(dritta), dove).toBeGreaterThan(0.95);
          expect(spineArcLength(piegata) / spineArcLength(dritta), dove).toBeLessThan(1.05);
        }
      }
    }
  });

  it('una linea appesa per la sua fine resta appesa per la sua fine', () => {
    const { lib, id } = unaLinea();
    const conPiega = conTropismo(lib, id, { strength: 1.2 });
    const composto = (l: ObjectLibrary): ObjectLibrary => ({
      ...l,
      appeso: createCompositeObject({
        id: 'appeso',
        name: 'Appeso',
        nodes: [{ id: 'primo', objectId: id }],
        rules: [{
          id: 'r',
          label: 'r',
          targetNodeId: 'primo',
          childObjectId: id,
          selector: { mode: 'auto-populate', parity: 'even', onlyUnoccupied: true, sourceOpeningRole: 'exit' },
          continuity: 'G0',
          penUp: false,
          gapMm: 0,
        }],
      }),
    });
    const res = evaluateObject(composto(conPiega), 'appeso', { seed: 's' });
    expect(res.warnings).toEqual([]);
    expect(res.connections.length).toBeGreaterThan(0);
    for (const c of res.connections) {
      expect(c.sourceOpeningRole).toBe('exit');
      const figlio = res.strokes.find((s) => s.id === c.childStrokeId)!;
      expect(dist(fine(figlio.spine), c.pos)).toBeLessThan(1e-6);
      expect(c.posGapMm).toBeLessThan(1e-6);
    }
  });

  it('i passaggi hanno un ordine, e l’ordine conta', () => {
    const { lib, id } = unaLinea();
    const due = updateLine(conTropismo(lib, id), id, (l) =>
      withLineBehaviorChange(withLineBehavior(l, 'curve-transform'), 'curve-transform-1', { params: { uEnd: 0.5 } }));
    expect(lineBehaviors(due[id] as PrimitiveObjectDef).map((b) => b.id)).toEqual(['tropism-vector-1', 'curve-transform-1']);
    const girato = updateLine(due, id, (l) => moveLineBehavior(l, 'curve-transform-1', -1));
    expect(lineBehaviors(girato[id] as PrimitiveObjectDef).map((b) => b.id)).toEqual(['curve-transform-1', 'tropism-vector-1']);
    const a = evaluateObject(due, id, { seed: 's' }).strokes[0].spine;
    const b = evaluateObject(girato, id, { seed: 's' }).strokes[0].spine;
    // Piegare e poi tagliare a metà non è come tagliare a metà e poi piegare.
    expect(dist(fine(a), fine(b))).toBeGreaterThan(1);
    // Due volte lo stesso comportamento: due passaggi distinti, con nomi stabili.
    const doppio = updateLine(due, id, (l) => withLineBehavior(l, 'tropism-vector'));
    expect(lineBehaviors(doppio[id] as PrimitiveObjectDef).map((b) => b.id)).toEqual([
      'tropism-vector-1',
      'curve-transform-1',
      'tropism-vector-2',
    ]);
  });

  it('una scelta non valida resta col suo motivo e non rompe il disegno', () => {
    const { lib, id } = unaLinea();
    const prima = evaluateObject(lib, id, { seed: 's' }).strokes[0].spine;

    // Un comportamento che non è più nel registro.
    const sparito = updateLine(lib, id, (l) => withLineBehavior(l, 'non-esiste'));
    const passo = lineBehaviors(sparito[id] as PrimitiveObjectDef)[0];
    expect(lineBehaviorProblem(sparito[id] as PrimitiveObjectDef, passo)).toMatch(/non è nel registro/);
    const res = evaluateObject(sparito, id, { seed: 's' });
    expect(res.strokes[0].spine).toEqual(prima);
    expect(res.warnings.join(' ')).toMatch(/non-esiste/);
    // Resta nella libreria: non sparisce da solo.
    expect(lineBehaviors(sparito[id] as PrimitiveObjectDef)).toHaveLength(1);

    // Una formula sbagliata in un campo di vettori.
    const formula = updateLine(lib, id, (l) =>
      withLineBehaviorChange(withLineBehavior(l, 'vector-field-warp'), 'vector-field-warp-1', {
        params: { preset: 'custom-field', exprVx: 'sin(', exprVy: '1' },
      }));
    const passoFormula = lineBehaviors(formula[id] as PrimitiveObjectDef)[0];
    expect(lineBehaviorFields(passoFormula).map((f) => f.key)).toEqual(expect.arrayContaining(['exprVx', 'exprVy']));
    expect(lineBehaviorProblem(formula[id] as PrimitiveObjectDef, passoFormula)).toBeTruthy();
    expect(() => evaluateObject(formula, id, { seed: 's' })).not.toThrow();

    // Un comportamento che lavora sulle aperture, messo su una linea: lo si dice.
    const filtro = updateLine(lib, id, (l) => withLineBehavior(l, 'opening-filter'));
    expect(lineBehaviorsAvailable().some((b) => b.id === 'opening-filter')).toBe(false);
    expect(lineBehaviorProblem(filtro[id] as PrimitiveObjectDef, lineBehaviors(filtro[id] as PrimitiveObjectDef)[0]))
      .toMatch(/non cambia la forma della linea/);
    expect(evaluateObject(filtro, id, { seed: 's' }).strokes[0].spine).toEqual(prima);
  });

  it('un comportamento che restituisce una linea rotta viene scartato con un avviso', () => {
    registerNodeBehavior({
      id: 'prova-rompe',
      name: 'Rompe',
      category: 'custom',
      description: '',
      paramSchema: [],
      apply: (ctx) => ({ ...ctx, spine: ctx.spine.map((seg) => ({ ...seg, p3: { x: NaN, y: 0 } })) }),
    });
    try {
      const { lib, id } = unaLinea();
      const prima = evaluateObject(lib, id, { seed: 's' }).strokes[0].spine;
      const rotto = updateLine(lib, id, (l) => withLineBehavior(l, 'prova-rompe'));
      const res = evaluateObject(rotto, id, { seed: 's' });
      expect(res.strokes[0].spine).toEqual(prima);
      expect(res.warnings.join(' ')).toMatch(/keeps its shape/);
    } finally {
      unregisterNodeBehavior('prova-rompe');
    }
  });

  it('i comportamenti si salvano e si rileggono con la libreria', () => {
    const base = conTropismo(buildAnemoneLibrary(), 'viticcio');
    const riletta = deserializeObjectLibrary(serializeObjectLibrary(base));
    expect(lineBehaviors(riletta['viticcio'] as PrimitiveObjectDef)).toEqual(
      lineBehaviors(base['viticcio'] as PrimitiveObjectDef),
    );
    expect(evaluateObject(riletta, 'anemone', { seed: 'a' }).strokes).toEqual(
      evaluateObject(base, 'anemone', { seed: 'a' }).strokes,
    );
  });
});

describe('ripetere non rimpicciolisce (#50, regola 7)', () => {
  it('A dentro A dentro A: ogni copia è lunga quanto la prima', () => {
    const { lib, id } = unaLinea();
    const b = attachToSelf(lib, { objectId: id, name: 'B', parity: 'odd' });
    const c = attachToSelf(b.library, { objectId: b.id, name: 'C' });
    const res = evaluateObject(c.library, c.id, { seed: 's' });
    const lunga = spineArcLength((lib[id] as PrimitiveObjectDef).spine);
    expect(res.strokes.length).toBeGreaterThan(3);
    for (const s of res.strokes) expect(spineArcLength(s.spine)).toBeCloseTo(lunga, 1);
    for (const inst of res.instances) {
      expect(inst.scale).toBe(1);
      expect(inst.cumulativeScale).toBe(1);
    }
  });

  it('la catena annidata dello Studio: tutti i moduli uguali, finché non si chiede altro', () => {
    const uguali = nestedChainModuleSizes(4);
    expect(uguali.map((m) => m.lengthMm)).toEqual([42, 42, 42, 42]);
    expect(uguali.map((m) => m.swayMm)).toEqual([9.5, -9.5, 9.5, -9.5]);
    // Solo una scelta esplicita cambia la misura a ogni ripetizione.
    const scelti = nestedChainModuleSizes(3, 0.8);
    expect(scelti[0].lengthMm).toBe(42);
    expect(scelti[1].lengthMm).toBeCloseTo(33.6, 6);
    expect(scelti[2].lengthMm).toBeCloseTo(26.88, 6);
    // Un valore senza senso non rimpicciolisce di nascosto.
    expect(nestedChainModuleSizes(2, 0).map((m) => m.lengthMm)).toEqual([42, 42]);
    expect(nestedChainModuleSizes(2, NaN).map((m) => m.lengthMm)).toEqual([42, 42]);
  });
});
