/**
 * Riparazioni della lista unica dei problemi (gruppi J e N):
 * 55 file puliti · 56 file uguale allo schermo · 57 un solo "Esporta" con il nome
 * del lavoro · 102 pressione nel punto giusto della linea · 103 file del tratto con
 * pressione e inclinazione · 142 immagini compresse · 164 il nero che torna dopo la
 * carta scura.
 */
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseStrokesJson, serializeStrokesJson } from '../src/core/stroke';
import type { CompositionScene, EvaluatedStroke, Stroke } from '../src/core/types';
import {
  DEFAULT_PNG_DPI,
  buildSceneSvgFile,
  buildStrokesWorkFile,
  planScenePng,
  rasterPxPerMmForDpi,
  renderSceneForExport,
  workFileNames,
  workFileStem,
} from '../src/pen/exportScene';
import {
  computeInkBoundsMm,
  computeSceneExportBoundsMm,
  contoursToSvgPath,
  sceneToSvg,
  sceneToSvgCompressed,
} from '../src/pen/exportSvg';
import {
  MONOCHROME_INK,
  adjustInkForDarkMode,
  inkModeAfterManualChoice,
  inkModeAfterToneChange,
  liftRasterRgbaForDarkGround,
  resolveVisibleInkColor,
} from '../src/pen/inkRules';
import {
  encodeRgbaPng,
  encodeRgbaPngCompressed,
  readPngInfo,
  setPngDpi,
} from '../src/pen/png';
import { evaluateScene, evaluateStrokeGeometry, renderSceneToCanvas } from '../src/pen/renderer';
import { ringToCurveSegments } from '../src/pen/outlineCurves';
import { drawnLengthAtSamples, resampleAlongDrawnLength } from '../src/pen/stylus';
import { makeTestStroke } from './helpers/penTestStrokes';

function line(x0: number, y0: number, x1: number, y1: number) {
  return {
    p0: { x: x0, y: y0 },
    p1: { x: x0 + (x1 - x0) / 3, y: y0 + (y1 - y0) / 3 },
    p2: { x: x0 + ((x1 - x0) * 2) / 3, y: y0 + ((y1 - y0) * 2) / 3 },
    p3: { x: x1, y: y1 },
  };
}

function sceneOf(strokes: Stroke[], boundsMm = { x: 0, y: -20, width: 84, height: 50 }): CompositionScene {
  return { id: 'prova', title: 'Prova di esportazione', subtitle: '', boundsMm, strokes };
}

/** Canvas 2D finto che conta ciò che viene disegnato. */
function makeCountingCtx() {
  const calls = { strokeRect: 0, stroke: 0, fillText: [] as string[], fillRect: 0, drawImage: 0, fill: 0 };
  const ctx = {
    save: () => {},
    restore: () => {},
    setTransform: () => {},
    fillRect: () => {
      calls.fillRect++;
    },
    strokeRect: () => {
      calls.strokeRect++;
    },
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    bezierCurveTo: () => {},
    closePath: () => {},
    fill: () => {
      calls.fill++;
    },
    stroke: () => {
      calls.stroke++;
    },
    clip: () => {},
    setLineDash: () => {},
    roundRect: () => {},
    rect: () => {},
    arc: () => {},
    drawImage: () => {
      calls.drawImage++;
    },
    createPattern: () => null,
    measureText: (txt: string) => ({ width: txt.length * 7 }),
    fillText: (txt: string) => {
      calls.fillText.push(txt);
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

/** Pixel RGBA di un PNG scritto da `png.ts` (filtri None, Sub, Up). */
function decodePngRgba(bytes: Uint8Array): { w: number; h: number; rgba: Uint8Array } {
  const info = readPngInfo(bytes);
  const idat: Uint8Array[] = [];
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const len = new DataView(bytes.buffer, bytes.byteOffset + pos, 4).getUint32(0);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    if (type === 'IDAT') idat.push(bytes.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = info.widthPx * 4;
  const rgba = new Uint8Array(info.heightPx * stride);
  for (let y = 0; y < info.heightPx; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const v = raw[y * (stride + 1) + 1 + i];
      const left = i >= 4 ? rgba[y * stride + i - 4] : 0;
      const up = y > 0 ? rgba[(y - 1) * stride + i] : 0;
      rgba[y * stride + i] = (filter === 1 ? v + left : filter === 2 ? v + up : v) & 0xff;
    }
  }
  return { w: info.widthPx, h: info.heightPx, rgba };
}

describe('regole del colore sulla carta (inkRules)', () => {
  it('dà al gesso nero su carta scura lo stesso avorio dello schermo, e il nero su carta chiara', () => {
    expect(resolveVisibleInkColor('s-gesso-pastel', '#141416', 'slate', false)).toBe('#F4F0E6');
    expect(resolveVisibleInkColor('s-gesso-conte', '#141416', 'slate', true)).toBe('#F4F0E6');
    expect(resolveVisibleInkColor('s3-woody-dry', '#1533A8', 'white', true)).toBe(MONOCHROME_INK);
    expect(resolveVisibleInkColor('s3-woody-dry', '#1533A8', 'white', false)).toBe('#1533A8');
    // inchiostro bianco su carta chiara: torna il colore dello strumento
    expect(resolveVisibleInkColor('s-gesso-conte', '#F4F0E6', 'white', false)).toBe('#C95A3A');
  });

  it('lista 164: Bianco > Slate > Bianco restituisce il nero', () => {
    let state = { monochromeBlack: true, suspendedByDarkPaper: false };
    state = inkModeAfterToneChange(state, 'slate');
    expect(state).toEqual({ monochromeBlack: false, suspendedByDarkPaper: true });
    state = inkModeAfterToneChange(state, 'kraft');
    expect(state).toEqual({ monochromeBlack: true, suspendedByDarkPaper: false });
    state = inkModeAfterToneChange(state, 'white');
    expect(state.monochromeBlack).toBe(true);
  });

  it('non riaccende il nero se i colori li aveva scelti Gio', () => {
    // colori scelti prima della carta scura
    let state = inkModeAfterManualChoice(false);
    state = inkModeAfterToneChange(state, 'slate');
    state = inkModeAfterToneChange(state, 'white');
    expect(state.monochromeBlack).toBe(false);

    // nero sospeso dalla carta scura, poi Gio tocca l'interruttore: vale la sua scelta
    state = inkModeAfterToneChange({ monochromeBlack: true, suspendedByDarkPaper: false }, 'slate');
    state = inkModeAfterManualChoice(false);
    state = inkModeAfterToneChange(state, 'white');
    expect(state.monochromeBlack).toBe(false);
  });
});

describe('scrittore PNG condiviso (png.ts)', () => {
  // Una velatura: fondo trasparente, fascia morbida, un po' di grana.
  const w = 220;
  const h = 90;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const band = Math.max(0, 1 - Math.abs(y - 45) / 22);
      const grain = ((x * 7 + y * 13) % 5) / 5;
      rgba[i] = 17;
      rgba[i + 1] = 18;
      rgba[i + 2] = 20;
      rgba[i + 3] = Math.round(255 * band * (0.7 + 0.3 * grain));
    }
  }

  it('scrive un PNG valido, con i punti per pollice quando sono chiesti', () => {
    const png = encodeRgbaPng(rgba, w, h, { dpi: 300 });
    const info = readPngInfo(png);
    expect(info.widthPx).toBe(w);
    expect(info.heightPx).toBe(h);
    expect(info.dpi).toBeCloseTo(300, 0);
    expect(info.chunkTypes).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(Array.from(decodePngRgba(png).rgba)).toEqual(Array.from(rgba));
  });

  it('lista 142: la versione compressa ha gli stessi pixel e pesa molto meno', async () => {
    const stored = encodeRgbaPng(rgba, w, h);
    const packed = await encodeRgbaPngCompressed(rgba, w, h);
    expect(Array.from(decodePngRgba(packed).rgba)).toEqual(Array.from(rgba));
    expect(packed.length).toBeLessThan(stored.length / 4);
  });

  it('setPngDpi aggiunge o sostituisce la risoluzione senza toccare i pixel', () => {
    const plain = encodeRgbaPng(rgba, w, h);
    expect(readPngInfo(plain).dpi).toBeUndefined();
    const at300 = setPngDpi(plain, 300);
    expect(readPngInfo(at300).dpi).toBeCloseTo(300, 0);
    const at600 = setPngDpi(at300, 600);
    const info = readPngInfo(at600);
    expect(info.dpi).toBeCloseTo(600, 0);
    expect(info.chunkTypes.filter((t) => t === 'pHYs')).toHaveLength(1);
    expect(Array.from(decodePngRgba(at600).rgba)).toEqual(Array.from(rgba));
  });
});

describe('lista 55: i file escono puliti', () => {
  const stroke = makeTestStroke('s1-fineliner-308', 'esse');
  const scene: CompositionScene = {
    ...sceneOf([stroke]),
    metricLinesMm: [{ y: 0, kind: 'base', label: 'base' }],
  };
  const evaluated = evaluateScene(scene);

  it('lo schermo disegna cornice e griglia, e si possono spegnere', () => {
    const on = makeCountingCtx();
    renderSceneToCanvas(on.ctx, scene, evaluated, { widthPx: 800, heightPx: 500, dpr: 1, sheetTone: 'white' });
    expect(on.calls.strokeRect).toBe(1);
    expect(on.calls.stroke).toBeGreaterThan(5);

    const off = makeCountingCtx();
    renderSceneToCanvas(off.ctx, scene, evaluated, {
      widthPx: 800,
      heightPx: 500,
      dpr: 1,
      sheetTone: 'white',
      guides: { frame: false, grid: false },
    });
    expect(off.calls.strokeRect).toBe(0);
    expect(off.calls.stroke).toBe(0);
    // l'inchiostro c'è in tutti e due i casi
    expect(off.calls.fill).toBe(on.calls.fill);
    expect(off.calls.fill).toBeGreaterThan(0);
  });

  it('il PNG esportato non ha cornice, griglia né etichette, anche se la pagina le mostra', () => {
    const plan = planScenePng(scene, evaluated, { dpi: 300 });
    const clean = makeCountingCtx();
    renderSceneForExport(clean.ctx, scene, evaluated, plan, {
      sheetTone: 'white',
      overlays: { metricLines: true, pureSpine: true },
    });
    expect(clean.calls.strokeRect).toBe(0);
    expect(clean.calls.stroke).toBe(0);
    expect(clean.calls.fillText).toEqual([]);
    expect(clean.calls.fill).toBeGreaterThan(0);

    const withGuides = makeCountingCtx();
    renderSceneForExport(withGuides.ctx, scene, evaluated, plan, {
      sheetTone: 'white',
      guides: true,
      overlays: { metricLines: true },
    });
    expect(withGuides.calls.strokeRect).toBe(1);
    expect(withGuides.calls.fillText).toContain('base');
  });

  it("l'SVG non contiene guide: solo carta, segni e titolo", () => {
    const svg = sceneToSvg(scene, evaluated, { sheetTone: 'white' });
    expect(svg).not.toContain('stroke-dasharray');
    expect(svg).not.toContain('<line');
    expect(svg).not.toContain('<text');
    expect(svg.match(/<rect /g)).toHaveLength(1);
  });
});

describe('lista 56: il file è quello che si vede a schermo', () => {
  it('su carta scura il nero vettoriale diventa chiaro anche nel file', () => {
    const stroke = makeTestStroke('s1-fineliner-308', 'retta');
    const scene = sceneOf([stroke]);
    const evaluated = evaluateScene(scene);
    const fill = evaluated[0].contours[0].fill;
    const onScreen = adjustInkForDarkMode(fill, true);
    expect(onScreen).toBe('#EAE6DC');

    const dark = sceneToSvg(scene, evaluated, { sheetTone: 'slate' });
    expect(dark).toContain('fill="#1F242E"'); // la carta
    expect(dark).toContain(`fill="${onScreen}"`);
    expect(dark).not.toContain(`fill="${fill}"`);

    const light = sceneToSvg(scene, evaluated, { sheetTone: 'white' });
    expect(light).toContain('fill="#FFFFFF"');
    expect(light).toContain(`fill="${fill}"`);
  });

  it('le penne a grana si posano sul foglio come a schermo: moltiplica su chiaro, schiarite su scuro, gessi coprenti', () => {
    const wax = evaluateStrokeGeometry(makeTestStroke('s3-woody-dry', 'retta'), undefined, {
      rasterPxPerMm: 6,
    });
    const chalk = evaluateStrokeGeometry(
      { ...makeTestStroke('s-gesso-pastel', 'retta'), id: 'gesso' },
      { defaultInkColor: '#F4F0E6' },
      { rasterPxPerMm: 6 },
    );
    const scene = sceneOf([]);
    expect(wax.rasterLayers.length).toBeGreaterThan(0);
    expect(chalk.rasterLayers.some((l) => l.blendMode === 'normal')).toBe(true);

    const light = sceneToSvg(scene, [wax, chalk], { sheetTone: 'cotton' });
    const dark = sceneToSvg(scene, [wax, chalk], { sheetTone: 'slate' });
    const imagesOf = (svg: string, id: string) =>
      svg.slice(svg.indexOf(`<g id="${id}"`)).split('</g>')[0].match(/<image [^>]+>/g) ?? [];

    for (const img of imagesOf(light, wax.strokeId)) expect(img).toContain('mix-blend-mode: multiply');
    for (const img of imagesOf(dark, wax.strokeId)) expect(img).toContain('mix-blend-mode: screen');
    // gesso: coprente su ogni carta, mai schiarito né moltiplicato
    for (const svg of [light, dark]) {
      const opaque = imagesOf(svg, 'gesso');
      expect(opaque.length).toBeGreaterThan(0);
      expect(opaque.some((img) => !img.includes('mix-blend-mode'))).toBe(true);
    }
    // i pixel della cera nel file scuro sono quelli schiariti dello schermo
    expect(dark).not.toBe(light.replace('#F7F3EA', '#1F242E'));
    const lifted = liftRasterRgbaForDarkGround(wax.rasterLayers[0].rgba);
    let brighter = 0;
    for (let i = 0; i < lifted.length; i += 4) {
      if (lifted[i + 3] > 0 && lifted[i] > wax.rasterLayers[0].rgba[i]) brighter++;
    }
    expect(brighter).toBeGreaterThan(100);
  });

  it('nessun inchiostro tagliato: una linea di 129 mm entra intera nel file anche se il foglio della pagina è di 84 mm', () => {
    const long: Stroke = {
      ...makeTestStroke('s3-woody-dry-side', 'retta'),
      spine: [line(-20, 0, 109, 0)],
    };
    const scene = sceneOf([long]);
    const evaluated = evaluateScene(scene, undefined, undefined, { rasterPxPerMm: 6 });
    const ink = computeInkBoundsMm(evaluated)!;
    expect(ink.width).toBeGreaterThan(129);

    const bounds = computeSceneExportBoundsMm(scene, evaluated);
    expect(bounds.x).toBeLessThanOrEqual(ink.x);
    expect(bounds.x + bounds.width).toBeGreaterThanOrEqual(ink.x + ink.width);
    expect(bounds.y).toBeLessThanOrEqual(scene.boundsMm.y);

    const plan = planScenePng(scene, evaluated, { dpi: 300, paddingMm: 6 });
    expect(plan.widthPx).toBeGreaterThanOrEqual(Math.floor((ink.width + 12) * (300 / 25.4)));

    const svg = sceneToSvg(scene, evaluated, { sheetTone: 'white', paddingMm: 6 });
    const widthMm = parseFloat(/width="([\d.]+)mm"/.exec(svg)![1]);
    expect(widthMm).toBeGreaterThanOrEqual(ink.width + 12 - 0.01);
  });
});

describe('un foglio che esce grande com\'è, con la carta o senza', () => {
  const lunga: Stroke = { ...makeTestStroke('s1-fineliner-308', 'retta'), spine: [line(-10, 5, 100, 5)] };
  const richiesta = {
    name: 'Foglio',
    scene: sceneOf([lunga], { x: 0, y: 0, width: 84, height: 50 }),
    evaluate: () => [evaluateStrokeGeometry(lunga)],
    sheetTone: 'kraft' as const,
    paddingMm: 0,
  };

  it("con frame 'sheet' il file ha la misura del foglio anche se una linea va oltre il bordo", async () => {
    const svg = await buildSceneSvgFile({ ...richiesta, frame: 'sheet' });
    expect(svg.text).toContain('width="84mm" height="50mm"');
    const plan = planScenePng(richiesta.scene, richiesta.evaluate(), { dpi: 254, paddingMm: 0, frame: 'sheet' });
    expect([plan.widthPx, plan.heightPx]).toEqual([840, 500]);
    expect((await buildSceneSvgFile(richiesta)).text).not.toContain('width="84mm"');
  });

  it("con frame 'sheet' e nessun margine chiesto il foglio esce alla sua misura; chi chiede un margine lo ottiene", async () => {
    const { paddingMm: _nessuno, ...senzaMargine } = richiesta;
    expect((await buildSceneSvgFile({ ...senzaMargine, frame: 'sheet' })).text).toContain('width="84mm" height="50mm"');
    const plan = planScenePng(richiesta.scene, richiesta.evaluate(), { dpi: 254, frame: 'sheet' });
    expect([plan.widthPx, plan.heightPx]).toEqual([840, 500]);
    expect((await buildSceneSvgFile({ ...senzaMargine, frame: 'sheet', paddingMm: 5 })).text).toContain('width="94mm" height="60mm"');
    // Senza frame resta il margine di sempre, 6 mm
    expect(planScenePng(richiesta.scene, richiesta.evaluate(), { dpi: 254 }).paddingMm).toBe(6);
  });

  it('con paper: false nel file resta solo l\'inchiostro', async () => {
    expect((await buildSceneSvgFile(richiesta)).text).toContain('<rect');
    expect((await buildSceneSvgFile({ ...richiesta, paper: false })).text).not.toContain('<rect');
  });
});

describe('lista 57: un solo "Esporta" con il nome del lavoro', () => {
  it('i tre file prendono il nome del lavoro', () => {
    expect(workFileNames('Anemone di Gio')).toEqual({
      svg: 'Anemone-di-Gio.svg',
      png: 'Anemone-di-Gio.png',
      work: 'Anemone-di-Gio.segno.json',
    });
    expect(workFileStem('prato: prova 2/3?')).toBe('prato-prova-2-3');
    expect(workFileStem('   ')).toBe('disegno');
    expect(workFileStem('città – fiori')).toBe('città-–-fiori');
  });

  it('il PNG ha la grandezza chiesta in punti per pollice, e se il foglio è troppo grande lo dice invece di tagliare', () => {
    // Un A4 con il segno ben dentro il foglio: è il foglio a decidere la grandezza.
    const scene = sceneOf([makeTestStroke('s1-fineliner-308', 'retta')], {
      x: -75,
      y: -148.5,
      width: 210,
      height: 297,
    });
    const evaluated = evaluateScene(scene);
    const a4 = planScenePng(scene, evaluated, { dpi: 300, paddingMm: 0 });
    expect(a4.widthPx).toBe(2480);
    expect(a4.heightPx).toBe(3508);
    expect(a4.dpi).toBeCloseTo(300, 5);
    expect(a4.reducedFromDpi).toBeUndefined();
    expect(planScenePng(scene, evaluated, { paddingMm: 0 }).dpi).toBeCloseTo(DEFAULT_PNG_DPI, 5);

    const big = planScenePng(scene, evaluated, { dpi: 1200, paddingMm: 0 });
    expect(Math.max(big.widthPx, big.heightPx)).toBe(8192);
    expect(big.reducedFromDpi).toBe(1200);
    expect(big.dpi).toBeLessThan(1200);
    // le proporzioni del foglio restano
    expect(big.widthPx / big.heightPx).toBeCloseTo(210 / 297, 2);

    expect(rasterPxPerMmForDpi(300)).toBe(12);
    expect(rasterPxPerMmForDpi(72)).toBe(8);
    expect(rasterPxPerMmForDpi(1200)).toBe(24);
  });

  it("l'SVG si costruisce con la stessa funzione che disegna lo schermo, e con le immagini compresse", async () => {
    const stroke = makeTestStroke('s3-woody-dry', 'esse');
    const scene = sceneOf([stroke]);
    const asked: number[] = [];
    const evaluate = (px: number): EvaluatedStroke[] => {
      asked.push(px);
      return evaluateScene(scene, undefined, undefined, { rasterPxPerMm: px, monochromeBlack: true });
    };
    const file = await buildSceneSvgFile({ name: 'cera su bianco', scene, evaluate, sheetTone: 'white' });
    expect(file.filename).toBe('cera-su-bianco.svg');
    expect(asked).toEqual([12]);
    expect(file.text).toContain('width="');
    expect(file.text).toContain('data:image/png;base64,');

    const plain = sceneToSvg(scene, evaluate(12), { sheetTone: 'white', paddingMm: 6 });
    const packed = await sceneToSvgCompressed(scene, evaluate(12), { sheetTone: 'white', paddingMm: 6 });
    expect(packed.length).toBeLessThan(plain.length / 2);
    // stessa struttura, cambia solo il peso delle immagini
    const strip = (svg: string) => svg.replace(/href="[^"]+"/g, 'href=""');
    expect(strip(packed)).toBe(strip(plain));
  });
});

describe('lista 102: la pressione cade nel punto della linea in cui è avvenuta', () => {
  // Una linea dritta di 60 mm. La mano va piano nei primi 12 mm (un campione ogni
  // 1,2 mm) e veloce nei 48 mm che restano (un campione ogni 6 mm).
  // La pressione sale a 1 solo tra 42 e 54 mm: nel tratto veloce.
  const points: Array<{ x: number; y: number }> = [];
  for (let x = 0; x <= 12 + 1e-9; x += 1.2) points.push({ x, y: 0 });
  for (let x = 18; x <= 60 + 1e-9; x += 6) points.push({ x, y: 0 });
  const pressureAt = (x: number) => (x >= 42 && x <= 54 ? 1.0 : 0.15);
  const readings = points.map((p) => pressureAt(p.x));

  it('ogni lettura tiene il suo punto della linea', () => {
    const lengths = drawnLengthAtSamples(points);
    expect(lengths[0]).toBe(0);
    expect(lengths[lengths.length - 1]).toBeCloseTo(60, 6);

    const resampled = resampleAlongDrawnLength(points, readings);
    expect(resampled).toHaveLength(121); // un valore ogni 0,5 mm
    const at = (mm: number) => resampled[Math.round((mm / 60) * (resampled.length - 1))];
    expect(at(6)).toBeCloseTo(0.15, 6);
    expect(at(30)).toBeCloseTo(0.15, 6);
    expect(at(48)).toBeCloseTo(1.0, 6);
    expect(at(60)).toBeCloseTo(0.15, 6);
  });

  it('il tratto si ingrossa dove la mano ha premuto, non prima', () => {
    const stroke: Stroke = { ...makeTestStroke('s2-pocket-brush', 'retta') };
    const widthAround = (recorded: number[], fromMm: number, toMm: number): number => {
      const ev = evaluateStrokeGeometry({ ...stroke, recordedPressures: recorded });
      let sum = 0;
      let count = 0;
      for (const k of ev.kinematics) {
        if (k.s >= fromMm && k.s <= toMm) {
          sum += k.pressure;
          count++;
        }
      }
      return sum / Math.max(1, count);
    };

    // Com'era: le letture distribuite in parti uguali sulla lunghezza. Delle 19
    // letture, 11 vengono dai 12 mm lenti: occupavano il 58% della linea invece del
    // 20%, e tutto il resto scivolava in avanti. A 42 mm la mano premeva già, ma la
    // lettura che finiva lì era ancora una di quelle leggere.
    const evenIndex = (mm: number) => readings[Math.round((mm / 60) * (readings.length - 1))];
    expect(pressureAt(42)).toBe(1.0);
    expect(evenIndex(42)).toBe(0.15);

    const repaired = resampleAlongDrawnLength(points, readings);
    const pressed = widthAround(repaired, 44, 52);
    const lightBefore = widthAround(repaired, 20, 36);
    expect(pressed).toBeGreaterThan(0.85);
    expect(lightBefore).toBeLessThan(0.3);

    // con le letture non riparate la pressione arriva in ritardo: a 42–45 mm manca
    const broken = widthAround(readings, 42, 45);
    const fixed = widthAround(repaired, 42, 45);
    expect(fixed - broken).toBeGreaterThan(0.3);
  });

  it('casi limite: una sola lettura, penna ferma, numero di valori scelto', () => {
    expect(resampleAlongDrawnLength([{ x: 0, y: 0 }], [0.4])).toEqual([0.4, 0.4]);
    expect(resampleAlongDrawnLength([], [])).toEqual([]);
    const still = resampleAlongDrawnLength(
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ],
      [0.2, 0.6, 0.9],
    );
    expect(still[0]).toBe(0.2);
    expect(still[still.length - 1]).toBe(0.9);
    expect(resampleAlongDrawnLength(points, readings, 7)).toHaveLength(7);
  });
});

describe('lista 103: il file del tratto conserva la mano', () => {
  it('pressione, inclinazione e curve risolte tornano identiche dopo salva e riapri', () => {
    const base = makeTestStroke('s2-pocket-brush', 'esse');
    const strokes: Stroke[] = [
      {
        ...base,
        recordedPressures: [0.1, 0.35, 0.9, 0.62, 0.2],
        recordedTilts: [0.4, 0.75, 1.2, 1.1, 0.9],
        solvedEnvelopeSplines: {
          width: {
            id: base.id,
            channel: 'width',
            lengthMm: 60,
            sStartMm: 0,
            sEndMm: 60,
            entryContinuity: 'C1',
            pieces: [],
            knots: [],
            sourceEnvelope: { channel: 'width', mode: 'manual', mix: 1, knots: [] },
          },
        } as Stroke['solvedEnvelopeSplines'],
      },
    ];

    const reopened = parseStrokesJson(serializeStrokesJson(strokes));
    expect(reopened).toEqual(strokes);
    // copia vera, non lo stesso oggetto
    expect(reopened[0].recordedPressures).not.toBe(strokes[0].recordedPressures);

    // e il tratto riaperto si disegna uguale a quello salvato
    const a = evaluateStrokeGeometry(strokes[0]);
    const b = evaluateStrokeGeometry(reopened[0]);
    expect(b.kinematics.map((k) => k.pressure)).toEqual(a.kinematics.map((k) => k.pressure));
    expect(b.kinematics.map((k) => k.tilt)).toEqual(a.kinematics.map((k) => k.tilt));

    const file = buildStrokesWorkFile('prova mano', strokes);
    expect(file.filename).toBe('prova-mano.segno.json');
    expect(parseStrokesJson(file.text)).toEqual(strokes);
  });

  it('rifiuta una pressione che non è una lista di numeri', () => {
    const base = makeTestStroke('s1-fineliner-308', 'retta');
    expect(() =>
      parseStrokesJson(JSON.stringify([{ ...base, recordedPressures: 'forte' }])),
    ).toThrow();
    expect(() =>
      parseStrokesJson(JSON.stringify([{ ...base, recordedTilts: [0.2, null] }])),
    ).toThrow();
  });
});

describe('lista 163: "Verso: indietro" gira la linea una volta sola, prima di ogni penna', () => {
  const forward: Stroke = {
    ...makeTestStroke('s2-pocket-brush', 'retta'),
    wobble: { normalAmpMm: 0.6, normalFreq: 0.2 },
  };
  const backward: Stroke = { ...forward, direction: -1 };

  it('il percorso non si sposta: stessi punti, percorsi al contrario', () => {
    const a = evaluateStrokeGeometry(forward);
    const b = evaluateStrokeGeometry(backward);
    expect(b.samples).toHaveLength(a.samples.length);
    const n = a.samples.length;
    for (const i of [0, 1, Math.floor(n / 3), n - 2, n - 1]) {
      expect(b.samples[i].pos.x).toBeCloseTo(a.samples[n - 1 - i].pos.x, 9);
      expect(b.samples[i].pos.y).toBeCloseTo(a.samples[n - 1 - i].pos.y, 9);
      expect(b.samples[i].tangent.x).toBeCloseTo(-a.samples[n - 1 - i].tangent.x, 9);
      expect(b.samples[i].curvature).toBeCloseTo(-a.samples[n - 1 - i].curvature, 9);
    }
    expect(b.samples[0].s).toBe(0);
    expect(b.samples[0].u).toBe(0);
    expect(b.samples[n - 1].u).toBe(1);
    expect(b.samples[n - 1].s).toBeCloseTo(a.samples[n - 1].s, 9);
    for (let i = 1; i < n; i++) expect(b.samples[i].s).toBeGreaterThan(b.samples[i - 1].s);
  });

  it('attacco e coda seguono la mano: la coda sottile passa dalla fine della linea al suo inizio', () => {
    // Pentel Pocket Brush: parte piena e finisce in una coda che si assottiglia.
    const plain = makeTestStroke('s2-pocket-brush', 'retta');
    const pressureNear = (st: Stroke, xMm: number): number => {
      const ev = evaluateStrokeGeometry(st);
      let best = ev.kinematics[0];
      for (const k of ev.kinematics) {
        if (Math.abs(k.pos.x - xMm) < Math.abs(best.pos.x - xMm)) best = k;
      }
      return best.pressure;
    };
    const fwdStart = pressureNear(plain, 6);
    const fwdEnd = pressureNear(plain, 58.5);
    const bwdStart = pressureNear({ ...plain, direction: -1 }, 1.5);
    const bwdEnd = pressureNear({ ...plain, direction: -1 }, 54);
    expect(fwdEnd).toBeLessThan(fwdStart * 0.6); // avanti: coda a 60 mm
    expect(bwdStart).toBeLessThan(bwdEnd * 0.6); // indietro: coda a 0 mm

    // e il disegno cambia davvero (prima della riparazione era identico per 30 penne su 30)
    const a = evaluateStrokeGeometry(plain);
    const b = evaluateStrokeGeometry({ ...plain, direction: -1 });
    expect(JSON.stringify(b.contours)).not.toBe(JSON.stringify(a.contours));
  });

  it('i grafici lungo la linea restano dove Gio li ha messi', () => {
    // Larghezza massima a un quarto della linea (x = 15 mm), minima alla fine.
    const profiled: Stroke = {
      ...makeTestStroke('s1-fineliner-308', 'retta'),
      widthProfile: [
        { u: 0, widthMm: 0.2 },
        { u: 0.25, widthMm: 1.4 },
        { u: 1, widthMm: 0.2 },
      ],
    };
    const widestX = (st: Stroke): number => {
      const ev = evaluateStrokeGeometry(st);
      let bestX = 0;
      let bestW = -1;
      const n = Math.min(ev.leftEdge.length, ev.rightEdge.length);
      for (let i = 0; i < n; i++) {
        const w = Math.hypot(
          ev.leftEdge[i].x - ev.rightEdge[i].x,
          ev.leftEdge[i].y - ev.rightEdge[i].y,
        );
        if (w > bestW) {
          bestW = w;
          bestX = (ev.leftEdge[i].x + ev.rightEdge[i].x) / 2;
        }
      }
      expect(bestW).toBeGreaterThan(1.0);
      return bestX;
    };
    expect(widestX(profiled)).toBeCloseTo(15, 0);
    expect(widestX({ ...profiled, direction: -1 })).toBeCloseTo(15, 0);
  });
});

describe('lista 143: curve vere al posto dei segmenti dritti', () => {
  it("l'SVG del 308 è fatto di curve che passano per gli stessi punti del contorno", () => {
    const stroke = makeTestStroke('s1-fineliner-308', 'esse');
    const scene = sceneOf([stroke]);
    const evaluated = evaluateScene(scene);
    const svg = sceneToSvg(scene, evaluated, { sheetTone: 'white' });
    const d = /<path d="([^"]+)"/.exec(svg)![1];
    const curves = (d.match(/C /g) ?? []).length;
    const lines = (d.match(/L /g) ?? []).length;
    expect(curves).toBeGreaterThan(200);
    expect(curves).toBeGreaterThan(lines * 10);

    // ogni punto del contorno è un punto di passaggio della curva
    const ring = evaluated[0].contours[0].rings[0];
    const chain = ringToCurveSegments(ring)!;
    expect(chain.segments.length).toBeGreaterThanOrEqual(ring.length - 1);
    const ends = new Set(chain.segments.map((s) => `${s.x.toFixed(6)},${s.y.toFixed(6)}`));
    for (const p of ring) expect(ends.has(`${p.x.toFixed(6)},${p.y.toFixed(6)}`)).toBe(true);
  });

  it('una curva liscia resta liscia e vicina al poligono; uno spigolo vero resta spigolo', () => {
    // Cerchio di raggio 10 mm con 24 lati: il poligono si scosta dal cerchio di
    // 0,086 mm a metà lato; la curva deve stare molto più vicina al cerchio vero.
    const circle = Array.from({ length: 24 }, (_, i) => ({
      x: 10 * Math.cos((i / 24) * Math.PI * 2),
      y: 10 * Math.sin((i / 24) * Math.PI * 2),
    }));
    const chain = ringToCurveSegments(circle)!;
    expect(chain.segments.every((s) => s.c1x !== undefined)).toBe(true);
    let worst = 0;
    let prev = { x: chain.startX, y: chain.startY };
    for (const s of chain.segments) {
      // punto a metà della cubica
      const mx = (prev.x + 3 * s.c1x! + 3 * s.c2x! + s.x) / 8;
      const my = (prev.y + 3 * s.c1y! + 3 * s.c2y! + s.y) / 8;
      worst = Math.max(worst, Math.abs(Math.hypot(mx, my) - 10));
      prev = { x: s.x, y: s.y };
    }
    expect(worst).toBeLessThan(0.005);

    // Quadrato: quattro spigoli a 90°, quattro lati dritti, nessuna curva.
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(ringToCurveSegments(square)!.segments.every((s) => s.c1x === undefined)).toBe(true);
    expect(contoursToSvgPath([square])).toBe('M 0 0 L 10 0 L 10 10 L 0 10 Z');
    // il poligono com'era resta disponibile
    expect(contoursToSvgPath([circle], 3, undefined, { curves: false })).not.toContain('C ');
    expect(ringToCurveSegments([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBeNull();
  });
});
