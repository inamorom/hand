/**
 * Small PNG writer shared by every export (Node + browser, no dependencies).
 *
 * - `encodeRgbaPng` is synchronous and stores the pixels uncompressed: always
 *   available, used by tests and as a fallback.
 * - `encodeRgbaPngCompressed` compresses the pixels with the platform's own
 *   `CompressionStream` (browsers and Node 18+): the same picture in a fraction of
 *   the bytes (lista unica 142 / E34). It falls back to the stored writer where the
 *   platform has no `CompressionStream`.
 * - `setPngDpi` writes the physical size of a pixel into any PNG (`pHYs` chunk), so a
 *   print program opens the drawing at its real millimetres (lista unica 55 / E29).
 */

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

function readU32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>>
    0
  );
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

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const INCH_MM = 25.4;

export function dpiToPxPerMm(dpi: number): number {
  return dpi / INCH_MM;
}

export function pxPerMmToDpi(pxPerMm: number): number {
  return pxPerMm * INCH_MM;
}

function makePhysChunk(dpi: number): Uint8Array {
  const pxPerMetre = Math.max(1, Math.round((dpi / INCH_MM) * 1000));
  const data = new Uint8Array(9);
  writeU32BE(data, 0, pxPerMetre);
  writeU32BE(data, 4, pxPerMetre);
  data[8] = 1; // unit: metre
  return makePngChunk('pHYs', data);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** Scanlines with filter type 0 (None): what the stored writer puts in the file. */
function buildPlainScanlines(
  rgba: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
): Uint8Array {
  const rowBytes = 1 + w * 4;
  const raw = new Uint8Array(h * rowBytes);
  for (let y = 0; y < h; y++) {
    const dstRow = y * rowBytes;
    const srcStart = y * w * 4;
    const srcEnd = Math.min(rgba.length, srcStart + w * 4);
    if (srcEnd > srcStart) {
      raw.set(rgba.subarray(srcStart, srcEnd), dstRow + 1);
    }
  }
  return raw;
}

/**
 * Scanlines with the cheapest of the None / Sub / Up filters per row (smallest sum of
 * absolute residuals): flat paper and soft washes become long runs of zeros, which is
 * what makes the compressed file small.
 */
function buildFilteredScanlines(
  rgba: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
): Uint8Array {
  const stride = w * 4;
  const rowBytes = 1 + stride;
  const raw = new Uint8Array(h * rowBytes);
  const sub = new Uint8Array(stride);
  const up = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  const prev = new Uint8Array(stride);

  for (let y = 0; y < h; y++) {
    const srcStart = y * stride;
    cur.fill(0);
    const srcEnd = Math.min(rgba.length, srcStart + stride);
    if (srcEnd > srcStart) cur.set(rgba.subarray(srcStart, srcEnd));

    let sumNone = 0;
    let sumSub = 0;
    let sumUp = 0;
    for (let i = 0; i < stride; i++) {
      const v = cur[i];
      const left = i >= 4 ? cur[i - 4] : 0;
      const s = (v - left) & 0xff;
      const u = (v - prev[i]) & 0xff;
      sub[i] = s;
      up[i] = u;
      sumNone += v < 128 ? v : 256 - v;
      sumSub += s < 128 ? s : 256 - s;
      sumUp += u < 128 ? u : 256 - u;
    }

    const dstRow = y * rowBytes;
    if (sumUp <= sumSub && sumUp < sumNone) {
      raw[dstRow] = 2;
      raw.set(up, dstRow + 1);
    } else if (sumSub < sumNone) {
      raw[dstRow] = 1;
      raw.set(sub, dstRow + 1);
    } else {
      raw[dstRow] = 0;
      raw.set(cur, dstRow + 1);
    }
    prev.set(cur);
  }
  return raw;
}

/** zlib stream made of stored (uncompressed) deflate blocks. */
function zlibStore(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const zlib = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;

  let zPos = 2;
  let rPos = 0;
  do {
    const chunkLen = Math.min(maxBlock, raw.length - rPos);
    const isFinal = rPos + chunkLen >= raw.length ? 1 : 0;
    zlib[zPos++] = isFinal;
    zlib[zPos++] = chunkLen & 0xff;
    zlib[zPos++] = (chunkLen >>> 8) & 0xff;
    const nlen = ~chunkLen & 0xffff;
    zlib[zPos++] = nlen & 0xff;
    zlib[zPos++] = (nlen >>> 8) & 0xff;
    zlib.set(raw.subarray(rPos, rPos + chunkLen), zPos);
    zPos += chunkLen;
    rPos += chunkLen;
  } while (rPos < raw.length);
  writeU32BE(zlib, zPos, adler32(raw));
  return zlib;
}

function assemblePng(w: number, h: number, zlib: Uint8Array, dpi?: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, w);
  writeU32BE(ihdr, 4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const parts = [PNG_SIGNATURE, makePngChunk('IHDR', ihdr)];
  if (dpi !== undefined && Number.isFinite(dpi) && dpi > 0) {
    parts.push(makePhysChunk(dpi));
  }
  parts.push(makePngChunk('IDAT', zlib), makePngChunk('IEND', new Uint8Array(0)));
  return concatBytes(parts);
}

export interface PngEncodeOptions {
  /** Physical resolution written into the file (`pHYs`). Left out when undefined. */
  dpi?: number;
}

/** Synchronous PNG with uncompressed pixels. Always available. */
export function encodeRgbaPng(
  rgba: Uint8Array | Uint8ClampedArray,
  widthPx: number,
  heightPx: number,
  options?: PngEncodeOptions,
): Uint8Array {
  const w = Math.max(1, widthPx | 0);
  const h = Math.max(1, heightPx | 0);
  return assemblePng(w, h, zlibStore(buildPlainScanlines(rgba, w, h)), options?.dpi);
}

export function canCompressPng(): boolean {
  return typeof CompressionStream === 'function' && typeof Response === 'function';
}

async function zlibDeflate(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * PNG with compressed pixels. Same picture as `encodeRgbaPng`, far fewer bytes.
 * Falls back to the stored writer where `CompressionStream` is missing.
 */
export async function encodeRgbaPngCompressed(
  rgba: Uint8Array | Uint8ClampedArray,
  widthPx: number,
  heightPx: number,
  options?: PngEncodeOptions,
): Promise<Uint8Array> {
  if (!canCompressPng()) return encodeRgbaPng(rgba, widthPx, heightPx, options);
  const w = Math.max(1, widthPx | 0);
  const h = Math.max(1, heightPx | 0);
  const zlib = await zlibDeflate(buildFilteredScanlines(rgba, w, h));
  return assemblePng(w, h, zlib, options?.dpi);
}

export interface PngInfo {
  widthPx: number;
  heightPx: number;
  /** Resolution written in the file, or undefined when the file does not say. */
  dpi?: number;
  chunkTypes: string[];
}

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length + 25) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/** Reads size, resolution and chunk order of a PNG (used by tests and by the export report). */
export function readPngInfo(bytes: Uint8Array): PngInfo {
  if (!isPng(bytes)) throw new Error('Not a PNG file');
  const info: PngInfo = { widthPx: 0, heightPx: 0, chunkTypes: [] };
  let pos = PNG_SIGNATURE.length;
  while (pos + 12 <= bytes.length) {
    const len = readU32BE(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    info.chunkTypes.push(type);
    const data = pos + 8;
    if (type === 'IHDR') {
      info.widthPx = readU32BE(bytes, data);
      info.heightPx = readU32BE(bytes, data + 4);
    } else if (type === 'pHYs' && bytes[data + 8] === 1) {
      info.dpi = (readU32BE(bytes, data) / 1000) * INCH_MM;
    }
    pos = data + len + 4;
    if (type === 'IEND') break;
  }
  return info;
}

/**
 * Returns the same PNG with its physical resolution set to `dpi` (replacing a
 * previous `pHYs` chunk if there is one). The pixels are not touched.
 */
export function setPngDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (!isPng(bytes) || !Number.isFinite(dpi) || dpi <= 0) return bytes;
  const parts: Uint8Array[] = [PNG_SIGNATURE];
  let pos = PNG_SIGNATURE.length;
  while (pos + 12 <= bytes.length) {
    const len = readU32BE(bytes, pos);
    const end = pos + 12 + len;
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    if (type !== 'pHYs') {
      parts.push(bytes.subarray(pos, end));
    }
    if (type === 'IHDR') {
      parts.push(makePhysChunk(dpi));
    }
    pos = end;
    if (type === 'IEND') break;
  }
  return concatBytes(parts);
}

export function bytesToBase64(bytes: Uint8Array): string {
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

export function pngBytesToDataUrl(bytes: Uint8Array): string {
  return `data:image/png;base64,${bytesToBase64(bytes)}`;
}
