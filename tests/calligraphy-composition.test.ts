import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  composeModuleChain,
  createSocket,
  distVec,
  dotVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  normVec,
} from '../src/core/index';
import {
  CALLIGRAPHY_SCALES,
  DESC_LOOP_LETTERS,
  HIGH_EXIT_LETTERS,
  OVAL_ENTRY_LETTERS,
  SEGNO_B1_METRICS,
  MISSING_GLYPH_NAME,
  buildGlyphRecipe,
  getTestFontGlyphSpines,
  isGlyphAvailable,
  synthesizeCalligraphy,
} from '../src/calligraphy/index';
import {
  PRESET_SCENE_CATALOG,
  PRESET_SCENE_IDS,
  buildFioreCampana,
  buildFioreRadiale,
  buildFoglia,
  buildGamboS,
  buildInfiorescenza,
  buildPresetScene,
  composeMeadow,
  createGamboSModule,
} from '../src/composition/index';
import { evaluatedGlyphsToFontJson } from '../src/pen/exportSvg';
import { PEN_STRATEGY_ORDER } from '../src/pen/presets';
import { evaluateScene, evaluateStrokeGeometry } from '../src/pen/renderer';

/**
 * Il test del font ha bisogno di Python 3 con i pacchetti di
 * `tools/requirements.txt` (ufo2ft, ufoLib2). Si può indicare un interprete
 * preciso con la variabile d'ambiente FONT_PYTHON; altrimenti si usa `python3`.
 */
function resolveFontPython(): string {
  if (process.env.FONT_PYTHON && existsSync(process.env.FONT_PYTHON)) {
    return process.env.FONT_PYTHON;
  }
  return 'python3';
}

function probeFontToolchain(): { ok: boolean; reason: string } {
  const python = resolveFontPython();
  try {
    execFileSync(python, ['-c', 'import ufo2ft, ufoLib2, fontTools'], { stdio: 'pipe' });
    return { ok: true, reason: '' };
  } catch {
    return {
      ok: false,
      reason:
        `il test del font è stato saltato: "${python}" non trova ufo2ft/ufoLib2. ` +
        'Per attivarlo: python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt ' +
        '&& FONT_PYTHON=.venv/bin/python npm test',
    };
  }
}

const FONT_TOOLCHAIN = probeFontToolchain();
if (!FONT_TOOLCHAIN.ok) {
  if (process.env.REQUIRE_FONT_TOOLCHAIN === '1') {
    throw new Error(`REQUIRE_FONT_TOOLCHAIN=1 ma ${FONT_TOOLCHAIN.reason}`);
  }
  console.warn(`\n[hand] ATTENZIONE: ${FONT_TOOLCHAIN.reason}\n`);
}

describe('Calligraphy Metrics & Glyphs (Segno B1)', () => {
  it('defines exact Segno B1 constants, scales, and letter classes', () => {
    expect(SEGNO_B1_METRICS.UPM).toBe(1000);
    expect(SEGNO_B1_METRICS.xHeight).toBe(400);
    expect(SEGNO_B1_METRICS.ascender).toBe(700);
    expect(SEGNO_B1_METRICS.capHeight).toBe(620);
    expect(SEGNO_B1_METRICS.descender).toBe(-300);
    expect(SEGNO_B1_METRICS.lowJoin).toBe(100);
    expect(SEGNO_B1_METRICS.highJoin).toBe(400);
    expect(SEGNO_B1_METRICS.overshoot).toBe(12);

    expect(CALLIGRAPHY_SCALES.S).toMatchObject({ xMm: 8, unitsPerMm: 50 });
    expect(CALLIGRAPHY_SCALES.M.xMm).toBe(12);
    expect(CALLIGRAPHY_SCALES.M.unitsPerMm).toBeCloseTo(33.3333, 4);
    expect(CALLIGRAPHY_SCALES.L.xMm).toBe(22);
    expect(CALLIGRAPHY_SCALES.L.unitsPerMm).toBeCloseTo(18.1818, 4);

    expect([...HIGH_EXIT_LETTERS].sort()).toEqual(['b', 'o', 'r', 'v', 'w']);
    expect([...DESC_LOOP_LETTERS].sort()).toEqual(['g', 'j', 'q', 'y']);
    expect([...OVAL_ENTRY_LETTERS].sort()).toEqual(['a', 'c', 'd', 'g', 'o', 'q']);
  });

  it('builds readable recipes for all a-z, accented vowels, capitals A/F/G/L/P/S, and punctuation', () => {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzàèéìòùAFGLPS·,.-'.split('');
    for (const ch of alphabet) {
      const recipe = buildGlyphRecipe(ch, { variantIndex: 0, seed: 'alpha-test' });
      expect(recipe.strokes.length).toBeGreaterThan(0);
      expect(recipe.advanceWidth).toBeGreaterThan(100);
      for (const st of recipe.strokes) {
        expect(st.spine.length).toBeGreaterThan(0);
        for (const seg of st.spine) {
          expect(Number.isFinite(seg.p0.x)).toBe(true);
          expect(Number.isFinite(seg.p0.y)).toBe(true);
          expect(Number.isFinite(seg.p3.x)).toBe(true);
          expect(Number.isFinite(seg.p3.y)).toBe(true);
        }
      }
      if (HIGH_EXIT_LETTERS.has(recipe.baseChar)) {
        expect(recipe.exit.heightClass).toBe('high');
        expect(Math.abs(recipe.exit.pos.y - 400)).toBeLessThanOrEqual(8);
      } else if (ch >= 'a' && ch <= 'z') {
        expect(recipe.exit.heightClass).toBe('low');
        expect(Math.abs(recipe.exit.pos.y - 100)).toBeLessThanOrEqual(8);
      }
    }
  });

  it('triggers .alta high-entry after b, o, v, w, r across full target letter set', () => {
    const highExits = ['b', 'o', 'v', 'w', 'r'];
    const targets = ['a', 'c', 'd', 'e', 'f', 'i', 'l', 'm', 'n', 'o', 'p', 'r', 's', 't', 'u'];

    for (const prev of highExits) {
      for (const next of targets) {
        const word = `${prev}${next}`;
        const scene = synthesizeCalligraphy(word, { scale: 'S', slantDeg: 9, seed: 'alta-test' });
        const tokens = scene.metadata?.tokens as Array<{
          char: string;
          glyphName: string;
          highEntry: boolean;
          highExit: boolean;
        }>;
        expect(tokens).toHaveLength(2);
        expect(tokens[0].highExit).toBe(true);
        expect(tokens[1].highEntry).toBe(true);
        expect(tokens[1].glyphName.endsWith('.alta')).toBe(true);

        const secondBody = scene.strokes.find(
          (s) => s.meta?.module === tokens[1].glyphName && s.meta?.role === 'body'
        );
        expect(secondBody).toBeDefined();
        // At scale S (50 u/mm), high join y=400u => 8.0 mm! Low join y=100u => 2.0 mm.
        const startYmm = secondBody!.spine[0].p0.y;
        expect(startYmm).toBeCloseTo(8.0, 1);
      }
    }

    // Standard low-exit letter 'a' before 'n' must stay low entry
    const normal = synthesizeCalligraphy('an', { scale: 'S', seed: 'low-test' });
    const normalTokens = normal.metadata?.tokens as Array<{ highEntry: boolean }>;
    expect(normalTokens[1].highEntry).toBe(false);
    const nBody = normal.strokes.find((s) => s.meta?.glyph === 'n' && s.meta?.role === 'body');
    expect(nBody!.spine[0].p0.y).toBeCloseTo(2.0, 1);
  });

  it('applies deterministic 4-slot variant rotation on repeated letters', () => {
    const sceneA = synthesizeCalligraphy('aaaa', {
      variantRotation: true,
      scale: 'S',
      seed: 'rot-seed',
    });
    const sceneB = synthesizeCalligraphy('aaaa', {
      variantRotation: true,
      scale: 'S',
      seed: 'rot-seed',
    });

    const aStrokesA = sceneA.strokes.filter((s) => s.meta?.glyph === 'a' && s.meta?.role === 'body');
    const aStrokesB = sceneB.strokes.filter((s) => s.meta?.glyph === 'a' && s.meta?.role === 'body');
    expect(aStrokesA).toHaveLength(4);

    // Identical seed => identical spine coordinates
    expect(aStrokesA[1].spine[0].p3).toEqual(aStrokesB[1].spine[0].p3);

    // Distinct local geometry across slots 0..3
    const localOffsets = aStrokesA.map((st) => ({
      dx: st.spine[2].p3.x - st.spine[0].p0.x,
      dy: st.spine[2].p3.y - st.spine[0].p0.y,
    }));
    const uniqueShapes = new Set(localOffsets.map((o) => `${o.dx.toFixed(3)},${o.dy.toFixed(3)}`));
    expect(uniqueShapes.size).toBeGreaterThanOrEqual(3);
  });

  it('marks i/j dots and t/f crossbars with penUpBefore: true', () => {
    const scene = synthesizeCalligraphy('itfj', { scale: 'M', seed: 'penup-test' });
    const dotAndBarStrokes = scene.strokes.filter(
      (s) => s.meta?.role === 'dot' || s.meta?.role === 'crossbar'
    );
    expect(dotAndBarStrokes.length).toBe(4);
    for (const st of dotAndBarStrokes) {
      expect(st.penUpBefore).toBe(true);
    }
  });

  it('supports multi-line text with distinct baselines and B1 metric guidelines', () => {
    const scene = synthesizeCalligraphy('primo\nsecondo', {
      scale: 'M',
      continuity: 'G2',
      seed: 'multiline',
    });
    expect(scene.metricLinesMm?.length).toBe(12); // 6 guidelines * 2 lines
    const baseLines = scene.metricLinesMm!.filter((m) => m.kind === 'base');
    expect(baseLines).toHaveLength(2);
    expect(baseLines[0].y).toBeGreaterThan(baseLines[1].y);
    expect(scene.sockets?.length).toBeGreaterThan(10);
  });
});

describe('letters that do not exist yet (lista 144, E36)', () => {
  const shapeOf = (ch: string): string =>
    JSON.stringify(buildGlyphRecipe(ch, { seed: 'manca' }).strokes.map((st) => st.spine));

  it('digits and symbols are drawn as the missing-letter sign, not as a wave that looks like a letter', () => {
    for (const ch of ['1', '8', '@', '#', '€', '!', '?', ':', ';', 'ß']) {
      expect(isGlyphAvailable(ch)).toBe(false);
      const recipe = buildGlyphRecipe(ch, { seed: 'manca' });
      expect(recipe.missing).toBe(true);
      expect(recipe.glyphName).toBe(MISSING_GLYPH_NAME);
      expect(recipe.exit.heightClass).toBe('free');
      expect(recipe.strokes.every((st) => st.role === 'missing' && st.penUpBefore)).toBe(true);
    }
    // The sign is a box with straight sides, taller than the x-height: nothing like a letter
    const sign = buildGlyphRecipe('7', { seed: 'manca' });
    const ys = sign.strokes.flatMap((st) => st.spine.flatMap((seg) => [seg.p0.y, seg.p3.y]));
    expect(Math.max(...ys)).toBeGreaterThan(SEGNO_B1_METRICS.xHeight + 100);
    expect(shapeOf('7')).not.toBe(shapeOf('n'));
    expect(shapeOf('7')).toBe(shapeOf('@'));
  });

  it('every real letter keeps its own shape', () => {
    for (const ch of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZàèéìòù·.,-') {
      expect(isGlyphAvailable(ch)).toBe(true);
      expect(buildGlyphRecipe(ch, { seed: 'manca' }).missing).toBeUndefined();
    }
  });

  it('accented capitals are the capital with the accent above it', () => {
    for (const [accented, base] of [['À', 'A'], ['È', 'E'], ['É', 'E'], ['Ì', 'I'], ['Ò', 'O'], ['Ù', 'U']]) {
      const withAccent = buildGlyphRecipe(accented, { seed: 'manca' });
      const plain = buildGlyphRecipe(base, { seed: 'manca' });
      expect(withAccent.missing).toBeUndefined();
      const accents = withAccent.strokes.filter((st) => st.role === 'accent');
      expect(accents).toHaveLength(1);
      // The letter under the accent is the capital itself
      expect(JSON.stringify(withAccent.strokes[0].spine)).toBe(JSON.stringify(plain.strokes[0].spine));
      // The accent sits above the top of the capital, not through it
      const capTop = Math.max(
        ...withAccent.strokes
          .filter((st) => st.role !== 'accent')
          .flatMap((st) => st.spine.flatMap((seg) => [seg.p0.y, seg.p3.y])),
      );
      const accentBottom = Math.min(...accents[0].spine.flatMap((seg) => [seg.p0.y, seg.p3.y]));
      expect(accentBottom).toBeGreaterThan(capTop);
      expect(withAccent.strokes.some((st) => st.role === 'dot')).toBe(false);
    }
    expect(shapeOf('È')).not.toBe(shapeOf('É'));
    expect(shapeOf('À')).not.toBe(shapeOf('Ò'));
  });

  it('the text says which characters are missing, and the sign never joins a word', () => {
    const scene = synthesizeCalligraphy('ÀÈÉ 12 @#€ ora 1829', { seed: 'manca' });
    expect(scene.metadata?.missingChars).toEqual(['1', '2', '@', '#', '€', '8', '9']);
    const joins = scene.strokes.filter((st) => st.meta?.role === 'connector');
    for (const join of joins) {
      expect(String(join.meta?.glyph)).not.toContain(MISSING_GLYPH_NAME);
    }
    const signs = scene.strokes.filter((st) => st.meta?.role === 'missing');
    expect(signs.length).toBe(2 * 9); // box and slash for each of the 9 missing characters
    // A text with every letter present carries no list at all
    const whole = synthesizeCalligraphy('fiore · gambo', { seed: 'manca' });
    expect(whole.metadata?.missingChars).toBeUndefined();
  });

  it('a letter after a missing one starts on its own, without a connector from the sign', () => {
    const scene = synthesizeCalligraphy('a1a', { seed: 'manca' });
    expect(scene.strokes.filter((st) => st.meta?.role === 'connector')).toHaveLength(0);
  });
});

describe('Botanical Composition & Non-Overlapping Meadow Solver', () => {
  it('dividePureSpine preserves Gambo_S stem geometry exactly', () => {
    const origin = createSocket({ x: 0, y: 0 }, { x: 0.1, y: 0.99 }, 'free', 'G2');
    const withoutLeaves = buildGamboS(
      origin,
      { lengthMm: 48, swayMm: 8, divisionCount: 0, includeLeaves: false },
      'pure-spine'
    );
    const withEightLeaves = buildGamboS(
      origin,
      { lengthMm: 48, swayMm: 8, divisionCount: 8, includeLeaves: true },
      'pure-spine'
    );

    expect(withEightLeaves.divisionDots).toHaveLength(8);
    expect(withEightLeaves.spine).toEqual(withoutLeaves.spine);
  });

  it('preserves socket position, tangent, and G2 curvature across nested Gambo_S -> Gambo_S -> Fiore chains', () => {
    const origin = createSocket({ x: 10, y: 5 }, { x: 0, y: 1 }, 'free', 'G2', 0);
    const mod1 = createGamboSModule('Stem1', {
      lengthMm: 36,
      swayMm: 6.5,
      divisionCount: 4,
      continuity: 'G2',
    });
    const mod2 = createGamboSModule('Stem2', {
      lengthMm: 28,
      swayMm: -5.2,
      divisionCount: 3,
      continuity: 'G2',
    });

    const chain = composeModuleChain(origin, [mod1, mod2], 'G2', 'nested-chain');
    const flower = buildFioreRadiale(chain.finalExit, { petalCount: 9, radiusMm: 11 }, 'nested-fiore');

    const stemStrokes = chain.strokes.filter((s) => s.meta?.role === 'stem');
    expect(stemStrokes).toHaveLength(2);

    const s1End = stemStrokes[0].spine[stemStrokes[0].spine.length - 1];
    const s2Start = stemStrokes[1].spine[0];

    expect(distVec(s1End.p3, s2Start.p0)).toBeLessThan(1e-5);
    const tOut = normVec(evalCubicDeriv1(s1End, 1));
    const tIn = normVec(evalCubicDeriv1(s2Start, 0));
    expect(dotVec(tOut, tIn)).toBeGreaterThan(0.9999);

    const kOut = evalCubicCurvature(s1End, 1);
    const kIn = evalCubicCurvature(s2Start, 0);
    expect(Math.abs(kOut - kIn)).toBeLessThan(1e-3);

    expect(flower.strokes.length).toBeGreaterThan(5);
    expect(flower.radiusMm).toBeGreaterThan(8);
    // Calyx receptacle and pollen anthers are generated on elevated blossoms
    expect(flower.strokes.some((s) => s.meta?.role === 'calyx-sepal')).toBe(true);
    expect(flower.strokes.some((s) => s.meta?.role === 'anther')).toBe(true);
    expect(flower.strokes.some((s) => s.meta?.role === 'petal-vein')).toBe(true);
  });

  it('builds Foglia, FioreCampana, and Infiorescenza with finite geometry', () => {
    const origin = createSocket({ x: 0, y: 0 }, { x: 0, y: 1 }, 'free', 'G2');
    const spray = buildInfiorescenza(origin, { branchCount: 2, mainLengthMm: 50 }, 'spray-seed');
    expect(spray.strokes.length).toBeGreaterThan(12);
    expect(spray.headBounds.length).toBe(3);

    const bell = buildFioreCampana(origin, { radiusMm: 12, droopDeg: 25 }, 'bell-seed');
    expect(bell.strokes.length).toBeGreaterThan(10);
    expect(bell.radiusMm).toBeGreaterThan(5);
    expect(bell.strokes.some((s) => s.meta?.role === 'calyx-sepal')).toBe(true);
    expect(bell.strokes.some((s) => s.meta?.role === 'anther')).toBe(true);

    const leaf = buildFoglia(
      {
        s: 10,
        u: 0.5,
        pos: { x: 0, y: 10 },
        tangent: { x: 0, y: 1 },
        normal: { x: -1, y: 0 },
        curvature: 0.02,
      },
      1,
      { lengthMm: 14, widthMm: 5 },
      'leaf-seed'
    );
    expect(leaf.strokes.length).toBe(3); // upper, lower, midrib vein
  });

  it('composeMeadow({ enforceNonOverlap: true }) yields 0 overlapping head pairs across 6 seeds', () => {
    const seeds = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
    const minGapMm = 4.5;

    for (const seed of seeds) {
      const scene = composeMeadow({
        plantCount: 7,
        widthMm: 150,
        minGapMm,
        enforceNonOverlap: true,
        seed,
      });
      const heads = scene.headBounds ?? [];
      expect(heads).toHaveLength(7);

      for (let i = 0; i < heads.length; i++) {
        expect(heads[i].collided).toBe(false);
        for (let j = i + 1; j < heads.length; j++) {
          const d = distVec(heads[i].center, heads[j].center);
          expect(d).toBeGreaterThanOrEqual(heads[i].radiusMm + heads[j].radiusMm + minGapMm - 1e-2);
        }
      }
    }
  });

  it('composeMeadow({ enforceNonOverlap: false }) marks collided: true ONLY when heads actually overlap', () => {
    const crowded = composeMeadow({
      plantCount: 8,
      widthMm: 52,
      minGapMm: 4,
      enforceNonOverlap: false,
      seed: 'crowded-overlap',
    });
    const heads = crowded.headBounds ?? [];
    let actualOverlapCount = 0;

    for (let i = 0; i < heads.length; i++) {
      let overlapsAny = false;
      for (let j = 0; j < heads.length; j++) {
        if (i === j) continue;
        if (distVec(heads[i].center, heads[j].center) < heads[i].radiusMm + heads[j].radiusMm) {
          overlapsAny = true;
          break;
        }
      }
      if (overlapsAny) actualOverlapCount++;
      expect(heads[i].collided).toBe(overlapsAny);
    }
    expect(actualOverlapCount).toBeGreaterThan(0);
  });
});

describe('Showcase Presets (10 Scenes, 30 Engines) & B1 §5 8-Glyph OTF Pipeline', () => {
  it('builds and evaluates all 10 showcase scenes cleanly', () => {
    expect(PRESET_SCENE_IDS).toEqual([
      'tratto-matrix',
      'all-engines-showcase',
      'tratto-macro-sheet',
      'continuity-stress',
      'calligraphy-flow',
      'cursive-grows-flower',
      'meadow-composed',
      'herbarium-plate',
      'gessi-on-slate',
      'abstract-bw-study',
    ]);
    expect(Object.keys(PRESET_SCENE_CATALOG)).toHaveLength(10);

    for (const id of PRESET_SCENE_IDS) {
      const scene = buildPresetScene(id);
      expect(scene.strokes.length).toBeGreaterThan(0);
      expect(Number.isFinite(scene.boundsMm.width)).toBe(true);
      expect(scene.boundsMm.width).toBeGreaterThan(10);

      const evaluated = evaluateScene(scene, undefined, undefined, { rasterPxPerMm: 6 });
      expect(evaluated.length).toBe(scene.strokes.length);
      for (const ev of evaluated) {
        expect(ev.contours.length + ev.rasterLayers.length).toBeGreaterThan(0);
      }
    }

    const plate = buildPresetScene('herbarium-plate');
    expect(plate.metadata?.specimen).toBe('Papaver · studio del tratto');
    expect(plate.strokes.some((s) => s.inkColor === '#1533A8')).toBe(true);

    const gessi = buildPresetScene('gessi-on-slate');
    expect(gessi.metadata?.sheetTone).toBe('slate');
    expect(gessi.strokes.some((s) => s.penId === 's-gesso-pastel')).toBe(true);
    expect(gessi.strokes.some((s) => s.penId === 's-gesso-conte')).toBe(true);

    const bw = buildPresetScene('abstract-bw-study');
    expect(bw.metadata?.sheetTone).toBe('white');
    expect(bw.strokes.every((s) => s.inkColor === '#111214')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's-pentel-hyperreal')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's1-fineliner-308')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's-gesso-pastel')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's-sailor-fude')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's-bic-ballpoint')).toBe(true);
    expect(bw.strokes.some((s) => s.penId === 's3-woody-dry')).toBe(true);
  });

  it('tratto-matrix renders all 30 physical pen strategies in a 5x6 grid', () => {
    expect(PEN_STRATEGY_ORDER).toHaveLength(30);
    const matrix = buildPresetScene('tratto-matrix');
    const usedPenIds = new Set(matrix.strokes.map((s) => s.penId));
    expect(usedPenIds.size).toBe(30);
    for (const penId of PEN_STRATEGY_ORDER) {
      expect(usedPenIds.has(penId)).toBe(true);
    }
    expect(matrix.metadata?.strategyCount).toBe(30);
    expect(matrix.metadata?.grid).toEqual({ rows: 5, cols: 6 });
  });

  it('tratto-macro-sheet isolates all 12 flagship physical diagnostic engines', () => {
    const macro = buildPresetScene('tratto-macro-sheet');
    const used = new Set(macro.strokes.map((s) => s.penId));
    for (const expectedPen of [
      's1-lumocolor-halo',
      's1-fineliner-308',
      's-pentel-hyperreal',
      's3-woody-dry',
      's3-woody-wet',
      's-bic-ballpoint',
      's-sailor-fude',
      's-kakimori-brass',
      's-pilot-parallel',
      's4-quilted-exemplar',
      's-sumi-wick',
      's-ruling-pen',
    ] as const) {
      expect(used.has(expectedPen)).toBe(true);
    }
    expect(macro.metadata?.panelCount).toBe(12);
  });

  it('cursive-grows-flower preserves seamless G2 socket continuity and unbroken order from "fiore" into Gambo_S -> Poppy', () => {
    const scene = buildPresetScene('cursive-grows-flower');
    const meta = scene.metadata as {
      fioreExitPos: { x: number; y: number };
      stemOriginPos: { x: number; y: number };
      seamDistanceMm: number;
      fioreExitOrder: number;
      stemOriginOrder: number;
      unbrokenSeam: boolean;
    };

    expect(meta.unbrokenSeam).toBe(true);
    expect(distVec(meta.fioreExitPos, meta.stemOriginPos)).toBeLessThan(0.05);
    expect(meta.seamDistanceMm).toBeLessThan(0.05);
    expect(meta.stemOriginOrder).toBe(meta.fioreExitOrder + 1);

    const lastWordStroke = scene.strokes[meta.fioreExitOrder];
    const firstStemStroke = scene.strokes[meta.stemOriginOrder];
    expect(lastWordStroke.meta?.role).toBe('body');
    expect(lastWordStroke.meta?.glyph).toBe('e');
    expect(firstStemStroke.meta?.role).toBe('stem');
    expect(firstStemStroke.penUpBefore).toBe(false);

    // Exact tangent & position continuity across the cursive -> botanical seam
    const eLastSeg = lastWordStroke.spine[lastWordStroke.spine.length - 1];
    const stemFirstSeg = firstStemStroke.spine[0];
    expect(distVec(eLastSeg.p3, stemFirstSeg.p0)).toBeLessThan(0.05);
    const tWordOut = normVec(evalCubicDeriv1(eLastSeg, 1));
    const tStemIn = normVec(evalCubicDeriv1(stemFirstSeg, 0));
    expect(dotVec(tWordOut, tStemIn)).toBeGreaterThan(0.999);

    // Rich overlays metadata: division dots, sockets highlighting shared seam, and metric guidelines
    expect((scene.divisionDots ?? []).length).toBeGreaterThanOrEqual(5);
    expect((scene.sockets ?? []).some((s) => s.label?.includes('G2 seam'))).toBe(true);
    expect((scene.metricLinesMm ?? []).length).toBe(6);
    expect((scene.headBounds ?? []).length).toBe(1);
  });

  it.skipIf(!FONT_TOOLCHAIN.ok)('compiles the 8-glyph B1 §5 proof-of-concept .otf with calt rules via build_test_font.py', () => {
    const fontSpines = getTestFontGlyphSpines('s5-broad-nib', 'S');
    const keys = Object.keys(fontSpines.glyphs);
    expect(keys).toEqual(['.notdef', 'space', 'a', 'a.v2', 'a.v3', 'o', 'n', 'n.alta']);

    // Verify clean high-entry geometry on n.alta vs low-entry on n
    const nStartY = fontSpines.glyphs.n.strokes[0].spine[0].p0.y;
    const nAltaStartY = fontSpines.glyphs['n.alta'].strokes[0].spine[0].p0.y;
    expect(nStartY).toBeCloseTo(2.0, 1);
    expect(nAltaStartY).toBeCloseTo(8.0, 1);

    const evaluatedMap: Record<
      string,
      {
        advanceWidth: number;
        unicode?: number;
        contours: ReturnType<typeof evaluateStrokeGeometry>['contours'];
      }
    > = {};

    for (const [name, entry] of Object.entries(fontSpines.glyphs)) {
      const contours = entry.strokes.flatMap((st) => evaluateStrokeGeometry(st).contours);
      evaluatedMap[name] = {
        advanceWidth: entry.advanceWidthU,
        unicode: entry.unicode,
        contours,
      };
    }

    const jsonStr = evaluatedGlyphsToFontJson(evaluatedMap, fontSpines.mmToUnits);
    const tmpDir = mkdtempSync(join(tmpdir(), 'segno-otf-'));
    const fontPython = resolveFontPython();
    try {
      const jsonPath = join(tmpDir, 'contours.json');
      const otfPath = join(tmpDir, 'segno-b1-test.otf');
      writeFileSync(jsonPath, jsonStr, 'utf-8');

      execFileSync(fontPython, [
        'tools/font/build_test_font.py',
        '--input',
        jsonPath,
        '--output',
        otfPath,
      ]);

      const otfBytes = readFileSync(otfPath);
      expect(otfBytes.subarray(0, 4).toString('ascii')).toBe('OTTO'); // OpenType CFF header!
      expect(otfBytes.length).toBeGreaterThan(800);

      // Verify GSUB `calt` feature, OS/2 win metrics, and glyph table inside compiled .otf using fontTools
      const probe = execFileSync(
        fontPython,
        [
          '-c',
          [
            'from fontTools.ttLib import TTFont',
            `f = TTFont(${JSON.stringify(otfPath)})`,
            'assert "CFF " in f and "GSUB" in f and "cmap" in f and "OS/2" in f',
            'assert f["OS/2"].usWinAscent >= 820 and f["OS/2"].usWinDescent >= 420',
            'feats = [r.FeatureTag for r in f["GSUB"].table.FeatureList.FeatureRecord]',
            'assert "calt" in feats, feats',
            'gorder = f.getGlyphOrder()',
            'expected = [".notdef", "space", "a", "a.v2", "a.v3", "o", "n", "n.alta"]',
            'assert all(g in gorder for g in expected), gorder',
            'assert len(f["GSUB"].table.LookupList.Lookup) >= 2',
            'print("OK:" + str(len(gorder)))',
          ].join('\n'),
        ],
        { encoding: 'utf-8' }
      );
      expect(probe.trim()).toBe('OK:8');
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
