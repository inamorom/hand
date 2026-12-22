import { ensureWinding, polygonSignedArea } from '../core/geometry';
import type {
  CompositionScene,
  EvaluatedStroke,
  PaperSheetTone,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../core/types';
import { adjustInkForDarkMode, isDarkSheetTone, liftRasterRgbaForDarkGround } from './inkRules';
import { DEFAULT_OUTLINE_CORNER_DEG, ringToCurveSegments } from './outlineCurves';
import { PAPER_SHEET_TONES } from './pigment';
import { encodeRgbaPng, encodeRgbaPngCompressed, pngBytesToDataUrl } from './png';
import { cleanUnionContours } from './strategies/ribbon';

function fmtNum(v: number, precision = 3): string {
  const fixed = v.toFixed(precision);
  if (fixed.indexOf('.') === -1) return fixed === '-0' ? '0' : fixed;
  const trimmed = fixed.replace(/\.?0+$/, '');
  return trimmed === '-0' || trimmed === '' ? '0' : trimmed;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface SvgPathOptions {
  /**
   * `true` (default): outlines become cubic curves through the same points, with real
   * corners kept sharp (lista unica 143). `false`: the plain polygon, point by point.
   */
  curves?: boolean;
  /** A vertex that turns more than this many degrees stays a sharp corner. */
  cornerAngleDeg?: number;
}

/**
 * Serializes closed polygon rings (`Vec2[][]`) to an SVG path `d` string.
 * When `yFlipTopMm` is provided, maps math y-up `y` to SVG y-down `yFlipTopMm - y`.
 * By default the outline is written as true curves (`C`), not as straight pieces.
 */
export function contoursToSvgPath(
  rings: Vec2[][],
  precision = 3,
  yFlipTopMm?: number,
  options?: SvgPathOptions,
): string {
  if (!rings || rings.length === 0) return '';
  const parts: string[] = [];
  const curves = options?.curves !== false;
  const fx = (x: number) => fmtNum(x, precision);
  const fy = (y: number) => fmtNum(yFlipTopMm !== undefined ? yFlipTopMm - y : y, precision);

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    if (!ring || ring.length < 3) continue;

    if (curves) {
      const chain = ringToCurveSegments(ring, options?.cornerAngleDeg ?? DEFAULT_OUTLINE_CORNER_DEG);
      if (!chain) continue;
      const segs: string[] = [`M ${fx(chain.startX)} ${fy(chain.startY)}`];
      // The last segment returns to the start: `Z` closes a straight one by itself.
      const count = chain.segments.length;
      for (let i = 0; i < count; i++) {
        const seg = chain.segments[i];
        if (seg.c1x !== undefined && seg.c1y !== undefined && seg.c2x !== undefined && seg.c2y !== undefined) {
          segs.push(
            `C ${fx(seg.c1x)} ${fy(seg.c1y)} ${fx(seg.c2x)} ${fy(seg.c2y)} ${fx(seg.x)} ${fy(seg.y)}`,
          );
        } else if (i < count - 1) {
          segs.push(`L ${fx(seg.x)} ${fy(seg.y)}`);
        }
      }
      parts.push(`${segs.join(' ')} Z`);
      continue;
    }

    const segs: string[] = [];
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i];
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      segs.push(`${segs.length === 0 ? 'M' : 'L'} ${fx(pt.x)} ${fy(pt.y)}`);
    }
    if (segs.length >= 3) {
      parts.push(`${segs.join(' ')} Z`);
    }
  }

  return parts.join(' ');
}

/**
 * Smallest rectangle (mm, y-up) that holds all the ink of the evaluated strokes:
 * vector outlines and raster layers. Returns null when there is no ink.
 */
export function computeInkBoundsMm(
  evaluated: EvaluatedStroke[],
): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let s = 0; s < evaluated.length; s++) {
    const st = evaluated[s];
    for (let c = 0; c < st.contours.length; c++) {
      const rings = st.contours[c].rings;
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r];
        for (let k = 0; k < ring.length; k++) {
          const p = ring[k];
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
      }
    }
    for (let l = 0; l < st.rasterLayers.length; l++) {
      const b = st.rasterLayers[l].boundsMm;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.width > maxX) maxX = b.x + b.width;
      if (b.y + b.height > maxY) maxY = b.y + b.height;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return null;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * What decides the size of a file. `'ink'` (default): the sheet, grown so that no ink is
 * cut. `'sheet'`: exactly the sheet of the scene, as a real A4 that has to be printed at
 * its size; a stroke that runs over the edge ends at the edge, as on paper.
 */
export type ExportFrame = 'ink' | 'sheet';

/**
 * The rectangle a file must show so that no ink is cut: the sheet of the scene
 * grown to hold all the ink (lista unica 56 / E30: a 129 mm line lost 33 mm in the
 * fixed 84 mm box). Screen-independent, shared by the SVG and the PNG export.
 */
export function computeSceneExportBoundsMm(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  frame: ExportFrame = 'ink',
): { x: number; y: number; width: number; height: number } {
  const sb = scene.boundsMm;
  const sceneOk =
    Number.isFinite(sb.x) &&
    Number.isFinite(sb.y) &&
    Number.isFinite(sb.width) &&
    Number.isFinite(sb.height);
  let minX = sceneOk ? sb.x : Infinity;
  let minY = sceneOk ? sb.y : Infinity;
  let maxX = sceneOk ? sb.x + sb.width : -Infinity;
  let maxY = sceneOk ? sb.y + sb.height : -Infinity;

  if (sceneOk && frame === 'sheet') return { ...sb };

  const ink = computeInkBoundsMm(evaluated);
  if (ink) {
    minX = Math.min(minX, ink.x);
    minY = Math.min(minY, ink.y);
    maxX = Math.max(maxX, ink.x + ink.width);
    maxY = Math.max(maxY, ink.y + ink.height);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { x: 0, y: 0, width: 100, height: 100 };
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export interface SceneSvgOptions {
  /**
   * Explicit paper colour. Wins over `sheetTone`. `'none'` / `'transparent'` leaves
   * the paper out. Without `background` and `sheetTone` the historical ivory is used.
   */
  background?: string;
  paddingMm?: number;
  /**
   * The sheet on screen. Gives the paper colour and, on a dark sheet, switches on the
   * same ink rules the screen uses: light chalk instead of near-black vector ink,
   * lifted raster ink composited with `screen` (lista unica 56 / E31).
   */
  sheetTone?: PaperSheetTone;
  /** What decides the size of the file. Default `'ink'`: nothing is cut. */
  frame?: ExportFrame;
  /**
   * Ready-made `href` for a raster layer (for example a compressed PNG prepared by
   * `sceneToSvgCompressed`). Layers without an entry are encoded on the spot,
   * uncompressed.
   */
  imageHrefs?: Map<RasterStampLayer, string>;
}

/** How a raster layer sits on the sheet: the rule `drawRasterLayers` applies on screen. */
function rasterLayerBlend(
  layer: RasterStampLayer,
  dark: boolean,
): { lift: boolean; blend: 'normal' | 'multiply' | 'screen' } {
  const opaque = layer.blendMode === 'normal';
  if (opaque) return { lift: false, blend: 'normal' };
  return dark ? { lift: true, blend: 'screen' } : { lift: false, blend: 'multiply' };
}

/** The pixels of a raster layer as the file shows them (lifted on a dark sheet). */
export function rasterLayerPixelsForSheet(
  layer: RasterStampLayer,
  dark: boolean,
): Uint8ClampedArray {
  return rasterLayerBlend(layer, dark).lift
    ? liftRasterRgbaForDarkGround(layer.rgba)
    : layer.rgba;
}

function resolveSvgSheet(options?: SceneSvgOptions): { background: string; dark: boolean } {
  const tone = options?.sheetTone;
  const dark = tone ? isDarkSheetTone(tone) : false;
  const toneHex = tone ? PAPER_SHEET_TONES[tone]?.hex : undefined;
  return { background: options?.background ?? toneHex ?? '#FAF7F0', dark };
}

/**
 * Exports a complete Segno `CompositionScene` and its evaluated strokes into a
 * valid SVG document in physical millimeter coordinates (y-up -> SVG y-down).
 *
 * The file follows the screen: same paper colour, same ink colour on dark paper,
 * same way of laying translucent ink on the sheet, and a frame grown to hold all
 * the ink. It never contains guides, grid or labels.
 */
export function sceneToSvg(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  options?: SceneSvgOptions,
): string {
  const paddingMm = options?.paddingMm ?? 4;
  const { background, dark } = resolveSvgSheet(options);
  const bounds = computeSceneExportBoundsMm(scene, evaluated, options?.frame);

  const vbX = bounds.x - paddingMm;
  const vbW = bounds.width + paddingMm * 2;
  const vbH = bounds.height + paddingMm * 2;
  const topY = bounds.y + bounds.height + paddingMm;

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmtNum(vbW)}mm" height="${fmtNum(vbH)}mm" viewBox="${fmtNum(vbX)} 0 ${fmtNum(vbW)} ${fmtNum(vbH)}">`
  );
  lines.push(`  <title>${escapeXml(scene.title || 'Segno Composition')}</title>`);

  // Paper and ink live in one isolated group: blend modes mix with the paper of this
  // file only, never with what lies under the SVG once it is placed in another document.
  lines.push('  <g id="foglio" style="isolation: isolate">');
  if (background && background !== 'none' && background !== 'transparent') {
    lines.push(
      `    <rect x="${fmtNum(vbX)}" y="0" width="${fmtNum(vbW)}" height="${fmtNum(vbH)}" fill="${escapeXml(background)}" />`
    );
  }

  for (let i = 0; i < evaluated.length; i++) {
    const st = evaluated[i];
    lines.push(
      `    <g id="${escapeXml(st.strokeId)}" data-pen-id="${escapeXml(st.penId)}" data-output-kind="${escapeXml(st.outputKind)}">`
    );

    for (let l = 0; l < st.rasterLayers.length; l++) {
      const layer = st.rasterLayers[l];
      const svgTop = topY - (layer.boundsMm.y + layer.boundsMm.height);
      const { blend } = rasterLayerBlend(layer, dark);
      const dataUrl =
        options?.imageHrefs?.get(layer) ??
        pngBytesToDataUrl(
          encodeRgbaPng(rasterLayerPixelsForSheet(layer, dark), layer.widthPx, layer.heightPx),
        );
      const rasterBlendAttr =
        blend === 'normal' ? '' : ` style="mix-blend-mode: ${blend}"`;
      lines.push(
        `      <image x="${fmtNum(layer.boundsMm.x)}" y="${fmtNum(svgTop)}" width="${fmtNum(layer.boundsMm.width)}" height="${fmtNum(layer.boundsMm.height)}" href="${dataUrl}" preserveAspectRatio="none" data-kind="${escapeXml(layer.kind)}"${rasterBlendAttr} />`
      );
    }

    for (let c = 0; c < st.contours.length; c++) {
      const contour = st.contours[c];
      const d = contoursToSvgPath(contour.rings, 3, topY);
      if (!d) continue;
      const opacityAttr =
        contour.opacity < 0.999
          ? ` fill-opacity="${fmtNum(contour.opacity, 3)}"`
          : '';
      const blendAttr =
        !dark && contour.blendMode === 'multiply'
          ? ' style="mix-blend-mode: multiply"'
          : '';
      const roleAttr = contour.role
        ? ` data-role="${escapeXml(contour.role)}"`
        : '';
      const fill = adjustInkForDarkMode(contour.fill, dark);
      lines.push(
        `      <path d="${d}" fill="${escapeXml(fill)}"${opacityAttr} fill-rule="nonzero"${blendAttr}${roleAttr} />`
      );
    }

    lines.push('    </g>');
  }

  lines.push('  </g>');
  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Same document as `sceneToSvg`, with the raster layers stored as compressed PNG.
 * Meant to be called only when Gio presses "download": a grainy pen that weighed
 * tens of megabytes now weighs a few (lista unica 142 / E34).
 */
export async function sceneToSvgCompressed(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  options?: SceneSvgOptions,
): Promise<string> {
  const { dark } = resolveSvgSheet(options);
  const imageHrefs = new Map<RasterStampLayer, string>(options?.imageHrefs ?? []);
  for (const st of evaluated) {
    for (const layer of st.rasterLayers) {
      if (imageHrefs.has(layer)) continue;
      const png = await encodeRgbaPngCompressed(
        rasterLayerPixelsForSheet(layer, dark),
        layer.widthPx,
        layer.heightPx,
      );
      imageHrefs.set(layer, pngBytesToDataUrl(png));
    }
  }
  return sceneToSvg(scene, evaluated, { ...options, imageHrefs });
}

/**
 * Serializes evaluated glyph contours (mm, y-up) into OpenType design-unit JSON
 * ready for `tools/font/build_test_font.py` (`ufoLib2` + `ufo2ft`).
 *
 * Unions overlapping contours within each glyph, preserves CFF outer CCW (+area)
 * and interior hole CW (-area) winding in y-up design units, and emits integer
 * coordinates.
 */
export function evaluatedGlyphsToFontJson(
  glyphs: Record<
    string,
    { advanceWidth: number; unicode?: number; contours: VectorContour[] }
  >,
  mmToUnits: number
): string {
  const scale = Number.isFinite(mmToUnits) && mmToUnits > 0 ? mmToUnits : 50;
  const outGlyphs: Record<
    string,
    {
      name: string;
      unicode?: number;
      advanceWidth: number;
      contours: Array<Array<[number, number]>>;
    }
  > = {};

  const auxOverlayRoles = new Set(['halo-outer', 'halo', 'shading']);

  for (const [name, glyph] of Object.entries(glyphs)) {
    const bodyContours = glyph.contours.filter(
      (c) => !c.role || !auxOverlayRoles.has(c.role)
    );
    const sourceContours =
      bodyContours.length > 0 ? bodyContours : glyph.contours;
    const cleanMm = cleanUnionContours(sourceContours);
    const unitContours: Array<Array<[number, number]>> = [];

    for (let r = 0; r < cleanMm.length; r++) {
      const mmRing = cleanMm[r];
      const wasCCW = polygonSignedArea(mmRing) >= 0;
      const scaledPts: Vec2[] = [];
      for (let i = 0; i < mmRing.length; i++) {
        const ux = Math.round(mmRing[i].x * scale);
        const uy = Math.round(mmRing[i].y * scale);
        if (
          scaledPts.length === 0 ||
          scaledPts[scaledPts.length - 1].x !== ux ||
          scaledPts[scaledPts.length - 1].y !== uy
        ) {
          scaledPts.push({ x: ux, y: uy });
        }
      }
      if (
        scaledPts.length > 1 &&
        scaledPts[0].x === scaledPts[scaledPts.length - 1].x &&
        scaledPts[0].y === scaledPts[scaledPts.length - 1].y
      ) {
        scaledPts.pop();
      }
      if (scaledPts.length < 3 || Math.abs(polygonSignedArea(scaledPts)) < 1) {
        continue;
      }
      const wound = ensureWinding(scaledPts, wasCCW);
      unitContours.push(wound.map((p) => [p.x, p.y]));
    }

    // If caller passed advanceWidth in mm (< 100), convert to units; if already in units (>= 100), keep intact
    const rawAdv = Number.isFinite(glyph.advanceWidth) ? glyph.advanceWidth : 500;
    const advUnits =
      rawAdv > 0 && rawAdv < 100 && scale >= 10
        ? Math.round(rawAdv * scale)
        : Math.round(rawAdv);

    outGlyphs[name] = {
      name,
      ...(glyph.unicode !== undefined ? { unicode: glyph.unicode } : {}),
      advanceWidth: advUnits,
      contours: unitContours,
    };
  }

  return JSON.stringify(
    {
      unitsPerEm: 1000,
      ascender: 700,
      descender: -300,
      xHeight: 400,
      capHeight: 620,
      mmToUnits: scale,
      glyphs: outGlyphs,
    },
    null,
    2
  );
}
