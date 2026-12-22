/**
 * One export for every page (Studio, compositore, segno, trial pages).
 *
 * A page describes its work once (`SceneExportRequest`) and gets the three files
 * Gio asks for (lista unica 57 / W31): an SVG in millimetres, a PNG at the chosen
 * resolution and the work file, all named after the work.
 *
 * What the module guarantees, whatever page calls it:
 * - the drawing is clean and whole: no frame, grid, labels or half-played strokes
 *   unless `guides` is asked for (lista unica 55 / W30, E14, E29, B4);
 * - the file is what the screen shows: the page passes the very function it uses to
 *   evaluate its own screen, and paper and ink rules come from `inkRules.ts`
 *   (lista unica 56 / E30, E31);
 * - no ink is cut: the frame of the file grows to hold all the ink;
 * - the PNG says how many dots per inch it has, so it opens at its real size.
 *
 * Nothing here touches the DOM except `canvasToPngBytes` and `downloadBytes`, which a
 * page calls when Gio presses the button.
 */
import { serializeStrokesJson } from '../core/stroke';
import type {
  CompositionScene,
  EvaluatedStroke,
  PaperConfig,
  PaperSheetTone,
  Stroke,
  StrokeRenderOverlays,
} from '../core/types';
import { computeSceneExportBoundsMm, sceneToSvgCompressed, type ExportFrame } from './exportSvg';
import { isDarkSheetTone } from './inkRules';
import { dpiToPxPerMm, pxPerMmToDpi, setPngDpi } from './png';
import { renderSceneToCanvas } from './renderer';

/** Resolutions offered for the PNG. 300 dpi is the print default. */
export const PNG_DPI_CHOICES = [150, 300, 600] as const;
export const DEFAULT_PNG_DPI = 300;
/** Largest side of the exported bitmap: beyond this browsers refuse the canvas. */
export const MAX_PNG_SIDE_PX = 8192;
/** Raster pens are evaluated between these densities, whatever the file resolution. */
const MIN_RASTER_PX_PER_MM = 8;
const MAX_RASTER_PX_PER_MM = 24;

export interface SceneExportRequest {
  /** Name of the work as Gio sees it. It becomes the name of the three files. */
  name: string;
  scene: CompositionScene;
  /**
   * The function the page uses to evaluate its own screen, asked here for the raster
   * density of the file. Same pens, same parameters, same paper, same pressure.
   */
  evaluate: (rasterPxPerMm: number) => EvaluatedStroke[];
  sheetTone: PaperSheetTone;
  paperConfig?: Partial<PaperConfig>;
  /** Frame and 10 mm grid in the PNG. Off unless Gio asks. */
  guides?: boolean;
  /** Study overlays (metric lines, spines, labels). Drawn only together with `guides`. */
  overlays?: StrokeRenderOverlays;
  /** Resolution of the PNG. Default 300 dpi. */
  dpi?: number;
  /** White margin around the drawing, in mm. Default 6, or 0 with `frame: 'sheet'` (the sheet at its exact size). */
  paddingMm?: number;
  /** `false` leaves the paper out of the file (transparent ground). Default `true`. */
  paper?: boolean;
  /** `'ink'` (default) grows the frame to hold all the ink, `'sheet'` keeps the sheet's exact size. */
  frame?: ExportFrame;
}

const ILLEGAL_FILE_CHARS = /[\\/:*?"<>|\u0000-\u001f]+/g;

/**
 * Turns the name of a work into a safe file name stem, keeping it recognisable:
 * "Anemone di Gio" -> "Anemone-di-Gio". Falls back to "disegno".
 */
export function workFileStem(name: string): string {
  const cleaned = (name || '')
    .replace(ILLEGAL_FILE_CHARS, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'disegno';
}

export interface WorkFileNames {
  svg: string;
  png: string;
  work: string;
}

export function workFileNames(name: string): WorkFileNames {
  const stem = workFileStem(name);
  return { svg: `${stem}.svg`, png: `${stem}.png`, work: `${stem}.segno.json` };
}

export interface ScenePngPlan {
  /** Sheet grown to hold all the ink, without margin (mm, y-up). */
  boundsMm: { x: number; y: number; width: number; height: number };
  paddingMm: number;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  /** Resolution really written in the file. */
  dpi: number;
  /** Resolution that was asked for, when the bitmap had to be made smaller. */
  reducedFromDpi?: number;
  /** Density at which raster pens are evaluated for this file. */
  rasterPxPerMm: number;
}

/** Density at which a page should evaluate its raster pens for a file at `dpi`. */
export function rasterPxPerMmForDpi(dpi: number): number {
  const px = dpiToPxPerMm(Number.isFinite(dpi) && dpi > 0 ? dpi : DEFAULT_PNG_DPI);
  return Math.min(MAX_RASTER_PX_PER_MM, Math.max(MIN_RASTER_PX_PER_MM, Math.round(px)));
}

/** Margin when the caller gives none: 6 mm around the ink, none around an exact sheet. */
export const DEFAULT_EXPORT_PADDING_MM = 6;

/** The margin of a file in mm: what was asked, or the default for that kind of frame. */
export function exportPaddingMm(askedMm: number | undefined, frame?: ExportFrame): number {
  if (askedMm !== undefined && Number.isFinite(askedMm)) return Math.max(0, askedMm);
  return frame === 'sheet' ? 0 : DEFAULT_EXPORT_PADDING_MM;
}

/**
 * Size of the PNG for a scene: the real ink decides the frame, the resolution decides
 * the pixels. If the bitmap would be larger than `MAX_PNG_SIDE_PX` the resolution is
 * lowered and the plan says so, instead of cutting the drawing.
 */
export function planScenePng(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  options?: { dpi?: number; paddingMm?: number; maxSidePx?: number; frame?: ExportFrame },
): ScenePngPlan {
  const askedDpi =
    options?.dpi !== undefined && Number.isFinite(options.dpi) && options.dpi > 0
      ? options.dpi
      : DEFAULT_PNG_DPI;
  const paddingMm = exportPaddingMm(options?.paddingMm, options?.frame);
  const maxSide = Math.max(64, options?.maxSidePx ?? MAX_PNG_SIDE_PX);
  const boundsMm = computeSceneExportBoundsMm(scene, evaluated, options?.frame);
  const worldW = boundsMm.width + paddingMm * 2;
  const worldH = boundsMm.height + paddingMm * 2;

  let pxPerMm = dpiToPxPerMm(askedDpi);
  let reducedFromDpi: number | undefined;
  const longest = Math.max(worldW, worldH) * pxPerMm;
  if (longest > maxSide) {
    pxPerMm = maxSide / Math.max(worldW, worldH);
    reducedFromDpi = askedDpi;
  }
  const dpi = pxPerMmToDpi(pxPerMm);

  return {
    boundsMm,
    paddingMm,
    widthPx: Math.max(1, Math.round(worldW * pxPerMm)),
    heightPx: Math.max(1, Math.round(worldH * pxPerMm)),
    pxPerMm,
    dpi,
    ...(reducedFromDpi !== undefined ? { reducedFromDpi } : {}),
    rasterPxPerMm: rasterPxPerMmForDpi(dpi),
  };
}

/**
 * Paints the scene for a file on a canvas context of `plan.widthPx × plan.heightPx`
 * real pixels. Always the whole drawing; guides only when asked.
 */
export function renderSceneForExport(
  ctx: CanvasRenderingContext2D,
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  plan: ScenePngPlan,
  look: {
    sheetTone: PaperSheetTone;
    paperConfig?: Partial<PaperConfig>;
    guides?: boolean;
    overlays?: StrokeRenderOverlays;
    paper?: boolean;
  },
): void {
  const guides = look.guides === true;
  renderSceneToCanvas(ctx, { ...scene, boundsMm: plan.boundsMm }, evaluated, {
    widthPx: plan.widthPx,
    heightPx: plan.heightPx,
    dpr: 1,
    dark: isDarkSheetTone(look.sheetTone),
    sheetTone: look.sheetTone,
    paperConfig: look.paperConfig,
    progress: 1,
    overlays: guides ? look.overlays : undefined,
    paddingMm: plan.paddingMm,
    guides: { frame: guides, grid: guides, scaleBar: false },
    paper: look.paper,
  });
}

/** PNG bytes of a canvas, with the resolution written inside. Browser only. */
export async function canvasToPngBytes(
  canvas: HTMLCanvasElement,
  dpi: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } else {
      resolve(null);
    }
  });
  let bytes: Uint8Array;
  if (blob) {
    bytes = new Uint8Array(await blob.arrayBuffer());
  } else {
    const dataUrl = canvas.toDataURL('image/png');
    const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  }
  return setPngDpi(bytes, dpi);
}

export interface ScenePngFile {
  filename: string;
  bytes: Uint8Array;
  plan: ScenePngPlan;
}

/** The PNG of a work: clean, whole, as on screen, with its resolution inside. */
export async function buildScenePngFile(
  request: SceneExportRequest,
  createCanvas: (widthPx: number, heightPx: number) => HTMLCanvasElement = (w, h) => {
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    return el;
  },
): Promise<ScenePngFile> {
  // The frame depends on the ink, the ink on the density: evaluate once at the density
  // of the asked resolution, plan, and evaluate again only if the plan lowered it.
  let rasterPxPerMm = rasterPxPerMmForDpi(request.dpi ?? DEFAULT_PNG_DPI);
  let evaluated = request.evaluate(rasterPxPerMm);
  const plan = planScenePng(request.scene, evaluated, {
    dpi: request.dpi,
    paddingMm: request.paddingMm,
    frame: request.frame,
  });
  if (plan.rasterPxPerMm !== rasterPxPerMm) {
    rasterPxPerMm = plan.rasterPxPerMm;
    evaluated = request.evaluate(rasterPxPerMm);
  }

  const canvas = createCanvas(plan.widthPx, plan.heightPx);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize PNG export canvas');
  renderSceneForExport(ctx, request.scene, evaluated, plan, request);

  return {
    filename: workFileNames(request.name).png,
    bytes: await canvasToPngBytes(canvas, plan.dpi),
    plan,
  };
}

export interface SceneTextFile {
  filename: string;
  text: string;
}

/** The SVG of a work, in millimetres, with compressed pictures for the grainy pens. */
export async function buildSceneSvgFile(request: SceneExportRequest): Promise<SceneTextFile> {
  const evaluated = request.evaluate(rasterPxPerMmForDpi(request.dpi ?? DEFAULT_PNG_DPI));
  const text = await sceneToSvgCompressed(request.scene, evaluated, {
    sheetTone: request.sheetTone,
    paddingMm: exportPaddingMm(request.paddingMm, request.frame),
    frame: request.frame,
    ...(request.paper === false ? { background: 'none' } : {}),
  });
  return { filename: workFileNames(request.name).svg, text };
}

/**
 * The work file of a list of strokes: the Segno JSON, complete with the recorded
 * pressure and tilt of the hand (lista unica 103).
 */
export function buildStrokesWorkFile(name: string, strokes: Stroke[]): SceneTextFile {
  return { filename: workFileNames(name).work, text: serializeStrokesJson(strokes) };
}

/** Hands a file to the browser's download. Browser only. */
export function downloadBytes(
  content: Uint8Array | string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}
