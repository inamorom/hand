/**
 * Pagina minima per rendere tratti di prova fuori dallo Studio.
 * La usa tools/render/render.mjs (Playwright) per salvare PNG a 1× e 4×.
 */
import type {
  CompositionScene,
  PaperKind,
  PaperSheetTone,
  PenParams,
  PenStrategyId,
  Stroke,
} from '../../src/core/types';
import { PEN_PRESETS, PEN_STRATEGY_ORDER, evaluateScene, renderSceneToCanvas } from '../../src/pen';
import { TEST_SPINES, TEST_SPINE_NAMES, makeTestStroke, type TestSpineName } from '../../tests/helpers/penTestStrokes';

export interface HarnessRequest {
  penId: PenStrategyId;
  /** Nomi delle spine di prova, impilate in verticale. Default: tutte. */
  spines?: TestSpineName[];
  /** Pixel per mm sullo schermo (1× = 8 px/mm, 4× = 32 px/mm). */
  pxPerMm?: number;
  /** Finestra in mm da inquadrare; default tutta la scena. */
  cropMm?: { x: number; y: number; width: number; height: number };
  sheetTone?: PaperSheetTone;
  paperKind?: PaperKind;
  monochromeBlack?: boolean;
  inkColor?: string;
  seed?: number | string;
  params?: Partial<PenParams>;
  /** Tratti arbitrari al posto delle spine di prova. */
  strokes?: Stroke[];
}

const ROW_MM = 34;

function buildScene(req: HarnessRequest): CompositionScene {
  const names = req.spines ?? TEST_SPINE_NAMES;
  const strokes: Stroke[] =
    req.strokes ??
    names.map((name, row) => {
      const st = makeTestStroke(req.penId, name, req.seed ?? 'impronta-1');
      const dy = -row * ROW_MM;
      return {
        ...st,
        inkColor: req.inkColor ?? st.inkColor,
        spine: TEST_SPINES[name].map((b) => ({
          p0: { x: b.p0.x, y: b.p0.y + dy },
          p1: { x: b.p1.x, y: b.p1.y + dy },
          p2: { x: b.p2.x, y: b.p2.y + dy },
          p3: { x: b.p3.x, y: b.p3.y + dy },
        })),
      };
    });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    for (const b of s.spine) {
      for (const p of [b.p0, b.p1, b.p2, b.p3]) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
    }
  }
  const bounds = req.cropMm ?? {
    x: minX - 8,
    y: minY - 8,
    width: maxX - minX + 16,
    height: maxY - minY + 16,
  };
  return {
    id: 'harness',
    title: req.penId,
    subtitle: '',
    boundsMm: bounds,
    strokes,
  };
}

async function render(req: HarnessRequest): Promise<{ widthPx: number; heightPx: number; computeMs: number }> {
  const pxPerMm = req.pxPerMm ?? 8;
  const scene = buildScene(req);
  const widthPx = Math.round(scene.boundsMm.width * pxPerMm);
  const heightPx = Math.round(scene.boundsMm.height * pxPerMm);
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  canvas.width = widthPx;
  canvas.height = heightPx;
  canvas.style.width = `${widthPx}px`;
  canvas.style.height = `${heightPx}px`;
  const ctx = canvas.getContext('2d')!;
  const paperConfig = req.paperKind ? { kind: req.paperKind } : undefined;
  const t0 = performance.now();
  const evaluated = evaluateScene(scene, undefined, req.params, {
    rasterPxPerMm: Math.min(48, Math.max(14, pxPerMm)),
    paperConfig,
    monochromeBlack: req.monochromeBlack ?? false,
  });
  const computeMs = performance.now() - t0;
  renderSceneToCanvas(ctx, scene, evaluated, {
    widthPx,
    heightPx,
    dpr: 1,
    sheetTone: req.sheetTone ?? 'white',
    paperConfig,
    paddingMm: 0,
  });
  return { widthPx, heightPx, computeMs };
}

declare global {
  interface Window {
    __HAND_HARNESS__?: {
      render: typeof render;
      pens: PenStrategyId[];
      labels: Record<string, string>;
      ready: true;
    };
  }
}

window.__HAND_HARNESS__ = {
  render,
  pens: [...PEN_STRATEGY_ORDER],
  labels: Object.fromEntries(
    PEN_STRATEGY_ORDER.map((id) => [id, PEN_PRESETS[id]?.label ?? id]),
  ),
  ready: true,
};
