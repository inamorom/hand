import { ensureWinding, polygonSignedArea } from '../core/geometry';
import type {
  CompositionScene,
  EvaluatedStroke,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../core/types';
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

/**
 * Serializes closed polygon rings (`Vec2[][]`) to an SVG path `d` string.
 * When `yFlipTopMm` is provided, maps math y-up `y` to SVG y-down `yFlipTopMm - y`.
 */
export function contoursToSvgPath(
  rings: Vec2[][],
  precision = 3,
  yFlipTopMm?: number
): string {
  if (!rings || rings.length === 0) return '';
  const parts: string[] = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    if (!ring || ring.length < 3) continue;

    const segs: string[] = [];
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i];
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const sx = fmtNum(pt.x, precision);
      const syVal = yFlipTopMm !== undefined ? yFlipTopMm - pt.y : pt.y;
      const sy = fmtNum(syVal, precision);
      segs.push(`${segs.length === 0 ? 'M' : 'L'} ${sx} ${sy}`);
    }
    if (segs.length >= 3) {
      parts.push(`${segs.join(' ')} Z`);
    }
  }

  return parts.join(' ');
}

// --- Pure-TS uncompressed-DEFLATE PNG encoder (Node + Browser portable) ---

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeU32BE(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  writeU32BE(out, 8 + data.length, crc);
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function encodeRasterLayerToPngDataUrl(layer: RasterStampLayer): string {
  const w = Math.max(1, layer.widthPx | 0);
  const h = Math.max(1, layer.heightPx | 0);
  const rowBytes = 1 + w * 4;
  const raw = new Uint8Array(h * rowBytes);

  for (let y = 0; y < h; y++) {
    const dstRow = y * rowBytes;
    raw[dstRow] = 0; // PNG filter type 0 (None)
    const srcStart = y * w * 4;
    const srcEnd = Math.min(layer.rgba.length, srcStart + w * 4);
    if (srcEnd > srcStart) {
      raw.set(layer.rgba.subarray(srcStart, srcEnd), dstRow + 1);
    }
  }

  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const zlibLen = 2 + raw.length + blockCount * 5 + 4;
  const zlib = new Uint8Array(zlibLen);
  zlib[0] = 0x78;
  zlib[1] = 0x01;

  let zPos = 2;
  let rPos = 0;
  while (rPos < raw.length || (raw.length === 0 && zPos === 2)) {
    const chunkLen = Math.min(maxBlock, raw.length - rPos);
    const isFinal = rPos + chunkLen >= raw.length ? 1 : 0;
    zlib[zPos++] = isFinal;
    zlib[zPos++] = chunkLen & 0xff;
    zlib[zPos++] = (chunkLen >>> 8) & 0xff;
    const nlen = ~chunkLen & 0xffff;
    zlib[zPos++] = nlen & 0xff;
    zlib[zPos++] = (nlen >>> 8) & 0xff;
    if (chunkLen > 0) {
      zlib.set(raw.subarray(rPos, rPos + chunkLen), zPos);
      zPos += chunkLen;
      rPos += chunkLen;
    } else {
      break;
    }
  }
  writeU32BE(zlib, zPos, adler32(raw));

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, w);
  writeU32BE(ihdr, 4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = makePngChunk('IHDR', ihdr);
  const cIdat = makePngChunk('IDAT', zlib);
  const cIend = makePngChunk('IEND', new Uint8Array(0));

  const total = new Uint8Array(
    sig.length + cIhdr.length + cIdat.length + cIend.length
  );
  let off = 0;
  total.set(sig, off);
  off += sig.length;
  total.set(cIhdr, off);
  off += cIhdr.length;
  total.set(cIdat, off);
  off += cIdat.length;
  total.set(cIend, off);

  return `data:image/png;base64,${uint8ToBase64(total)}`;
}

function computeCombinedBounds(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[]
): { x: number; y: number; width: number; height: number } {
  let minX = Number.isFinite(scene.boundsMm.x) ? scene.boundsMm.x : Infinity;
  let minY = Number.isFinite(scene.boundsMm.y) ? scene.boundsMm.y : Infinity;
  let maxX =
    Number.isFinite(scene.boundsMm.x) && Number.isFinite(scene.boundsMm.width)
      ? scene.boundsMm.x + scene.boundsMm.width
      : -Infinity;
  let maxY =
    Number.isFinite(scene.boundsMm.y) && Number.isFinite(scene.boundsMm.height)
      ? scene.boundsMm.y + scene.boundsMm.height
      : -Infinity;

  for (let s = 0; s < evaluated.length; s++) {
    const st = evaluated[s];
    for (let c = 0; c < st.contours.length; c++) {
      const rings = st.contours[c].rings;
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r];
        for (let k = 0; k < ring.length; k++) {
          const p = ring[k];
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

/**
 * Exports a complete Segno `CompositionScene` and its evaluated strokes into a
 * valid SVG document in physical millimeter coordinates (y-up -> SVG y-down).
 * Supports `mix-blend-mode: multiply` vector contours and embedded PNG data URLs
 * for textured raster layers.
 */
export function sceneToSvg(
  scene: CompositionScene,
  evaluated: EvaluatedStroke[],
  options?: { background?: string; paddingMm?: number }
): string {
  const paddingMm = options?.paddingMm ?? 4;
  const background = options?.background ?? '#FAF7F0';
  const bounds = computeCombinedBounds(scene, evaluated);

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

  if (background && background !== 'none' && background !== 'transparent') {
    lines.push(
      `  <rect x="${fmtNum(vbX)}" y="0" width="${fmtNum(vbW)}" height="${fmtNum(vbH)}" fill="${escapeXml(background)}" />`
    );
  }

  for (let i = 0; i < evaluated.length; i++) {
    const st = evaluated[i];
    lines.push(
      `  <g id="${escapeXml(st.strokeId)}" data-pen-id="${escapeXml(st.penId)}" data-output-kind="${escapeXml(st.outputKind)}">`
    );

    for (let l = 0; l < st.rasterLayers.length; l++) {
      const layer = st.rasterLayers[l];
      const svgTop = topY - (layer.boundsMm.y + layer.boundsMm.height);
      const dataUrl = encodeRasterLayerToPngDataUrl(layer);
      const rasterBlendAttr =
        layer.kind === 'woody-wet' || layer.kind === 'sumi-wick'
          ? ' style="mix-blend-mode: multiply"'
          : '';
      lines.push(
        `    <image x="${fmtNum(layer.boundsMm.x)}" y="${fmtNum(svgTop)}" width="${fmtNum(layer.boundsMm.width)}" height="${fmtNum(layer.boundsMm.height)}" href="${dataUrl}" preserveAspectRatio="none" data-kind="${escapeXml(layer.kind)}"${rasterBlendAttr} />`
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
        contour.blendMode === 'multiply'
          ? ' style="mix-blend-mode: multiply"'
          : '';
      const roleAttr = contour.role
        ? ` data-role="${escapeXml(contour.role)}"`
        : '';
      lines.push(
        `    <path d="${d}" fill="${escapeXml(contour.fill)}"${opacityAttr} fill-rule="nonzero"${blendAttr}${roleAttr} />`
      );
    }

    lines.push('  </g>');
  }

  lines.push('</svg>');
  return lines.join('\n');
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
