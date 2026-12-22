import type { PaperKind } from '../core/types';

export interface PaperField {
  kind: PaperKind;
  size: number;
  data: Float32Array;
  /**
   * How much each patch of the sheet differs from the next (0 = the one tile repeated
   * edge to edge, 1 = every patch shows a different part of the tile). Missing = 0.
   */
  variety?: number;
  /** Mean height of the tile, kept so blended patches stay as contrasted as the tile. */
  mean?: number;
}

/**
 * Default grain variety. With 0 the same blotches came back every tile period (2-4 cm),
 * and on a broad chalk or Woody line the eye saw the tile.
 */
export const DEFAULT_PAPER_GRAIN_VARIETY = 1;

/** Side of one patch of grain, as a fraction of the tile period. Not a round fraction on purpose. */
export const PAPER_PATCH_SIZE_IN_TILES = 0.618;

/** Part of each patch side (0..0.5) that shows the tile untouched before it starts mixing with its neighbour. */
export const PAPER_PATCH_PURE_FRACTION = 0.25;

/**
 * Papers with a ruled structure can only be shifted by whole steps of that structure,
 * otherwise the lines would break at every patch. Counts are per tile.
 */
const PAPER_SHIFT_LATTICE: Partial<
  Record<PaperKind, { u: number; v: number; sharedStructure: number }>
> = {
  // 5 chain lines across, 52 wire lines down (see generateLaid). The lines are the same in
  // every patch (measured likeness between shifted patches about 0.6), and the mix has to
  // know it or it would make the lines stronger where two patches meet.
  laid: { u: 5, v: 52, sharedStructure: 0.6 },
};

const PAPER_CACHE = new Map<string, PaperField>();

const KIND_SEEDS: Record<PaperKind, number> = {
  'cold-press': 0x434f4c44,
  laid: 0x4c414944,
  sketch: 0x534b4554,
  smooth: 0x534d4f4f,
  'raw-rice': 0x52494345,
};

export interface PaperPhysicalProps {
  label: string;
  defaultScaleMm: number;
  roughness: number;
  absorbency: number;
  anisotropy: number;
  fiberBiasDeg: number;
}

const PAPER_PHYSICAL_PROPS: Record<PaperKind, PaperPhysicalProps> = {
  'cold-press': {
    label: 'Cold-Press Cotton 300g',
    defaultScaleMm: 1.45,
    roughness: 0.84,
    absorbency: 0.68,
    anisotropy: 0.16,
    fiberBiasDeg: 12,
  },
  laid: {
    label: 'Laid Ingres Vergata',
    defaultScaleMm: 1.4,
    roughness: 0.68,
    absorbency: 0.56,
    anisotropy: 0.82,
    fiberBiasDeg: 0,
  },
  sketch: {
    label: 'Cartridge Sketch 160g',
    defaultScaleMm: 1.25,
    roughness: 0.58,
    absorbency: 0.48,
    anisotropy: 0.28,
    fiberBiasDeg: 18,
  },
  smooth: {
    label: 'Hot-Press Bristol Plate',
    defaultScaleMm: 1.1,
    roughness: 0.22,
    absorbency: 0.3,
    anisotropy: 0.12,
    fiberBiasDeg: 0,
  },
  'raw-rice': {
    label: 'Raw Xuan Mulberry Rice',
    defaultScaleMm: 1.65,
    roughness: 0.62,
    absorbency: 0.94,
    anisotropy: 0.72,
    fiberBiasDeg: 22,
  },
};

export function getPaperPhysicalProps(kind: PaperKind): PaperPhysicalProps {
  return PAPER_PHYSICAL_PROPS[kind] ?? PAPER_PHYSICAL_PROPS['cold-press'];
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function quintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ Math.imul(ix | 0, 0x27d4eb2d), 0x85ebca6b);
  h = Math.imul(h ^ Math.imul(iy | 0, 0x165667b1), 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967295;
}

function posMod(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

/**
 * Seamless toroidal value noise on [0, 1)^2 with integer period `freq`.
 */
function toroidalValueNoise(u: number, v: number, freq: number, seed: number): number {
  const fx = u * freq;
  const fy = v * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = quintic(fx - ix);
  const ty = quintic(fy - iy);

  const x0 = posMod(ix, freq);
  const y0 = posMod(iy, freq);
  const x1 = (x0 + 1) % freq;
  const y1 = (y0 + 1) % freq;

  const v00 = hash2D(x0, y0, seed);
  const v10 = hash2D(x1, y0, seed);
  const v01 = hash2D(x0, y1, seed);
  const v11 = hash2D(x1, y1, seed);

  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * ty;
}

/**
 * Seamless toroidal cellular/pebbled paper tooth (F1 dome & F2-F1 crevice).
 */
function toroidalVoronoi(
  u: number,
  v: number,
  freq: number,
  jitter: number,
  seed: number,
): { d1: number; d2: number } {
  const fx = u * freq;
  const fy = v * freq;
  const cx = Math.floor(fx);
  const cy = Math.floor(fy);

  let d1 = 1e9;
  let d2 = 1e9;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx;
      const gy = cy + dy;
      const wx = posMod(gx, freq);
      const wy = posMod(gy, freq);

      const rx = hash2D(wx, wy, seed);
      const ry = hash2D(wx, wy, seed ^ 0x9e3779b9);
      const px = gx + 0.5 + jitter * (rx - 0.5);
      const py = gy + 0.5 + jitter * (ry - 0.5);

      const distSq = (px - fx) * (px - fx) + (py - fy) * (py - fy);
      if (distSq < d1) {
        d2 = d1;
        d1 = distSq;
      } else if (distSq < d2) {
        d2 = distSq;
      }
    }
  }

  return { d1: Math.sqrt(d1), d2: Math.sqrt(d2) };
}

function toroidalFbm(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;

  for (let o = 0; o < octaves; o++) {
    sum += amp * toroidalValueNoise(u, v, freq, seed + o * 0x51f29a);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }

  return norm > 0 ? sum / norm : 0.5;
}

function normalizeField(data: Float32Array, clipFrac = 0.012): void {
  const n = data.length;
  if (n === 0) return;

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const val = data[i];
    if (val < min) min = val;
    if (val > max) max = val;
  }
  const span = max - min;
  if (span <= 1e-8) {
    data.fill(0.5);
    return;
  }

  // O(N) 1024-bin histogram quantile stretch so extreme 0.01% outliers do not flatten paper tooth
  const bins = 1024;
  const hist = new Uint32Array(bins);
  const invSpan = (bins - 1) / span;
  for (let i = 0; i < n; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((data[i] - min) * invSpan)));
    hist[b]++;
  }

  const targetLo = Math.floor(n * clipFrac);
  const targetHi = Math.floor(n * (1 - clipFrac));
  let cum = 0;
  let bLo = 0;
  let bHi = bins - 1;
  for (let b = 0; b < bins; b++) {
    cum += hist[b];
    if (cum >= targetLo) {
      bLo = b;
      break;
    }
  }
  cum = 0;
  for (let b = 0; b < bins; b++) {
    cum += hist[b];
    if (cum >= targetHi) {
      bHi = b;
      break;
    }
  }

  const qLo = min + (bLo / (bins - 1)) * span;
  const qHi = min + (bHi / (bins - 1)) * span;
  const qSpan = Math.max(1e-6, qHi - qLo);
  const invQ = 1 / qSpan;

  for (let i = 0; i < n; i++) {
    const t = (data[i] - qLo) * invQ;
    if (t <= 0) {
      // Soft knee preserving [0, 0.025] detail in deepest crevices
      const under = (data[i] - min) / Math.max(1e-6, qLo - min);
      data[i] = clamp01(under * 0.025);
    } else if (t >= 1) {
      // Soft knee preserving [0.975, 1.0] peak crests
      const over = (data[i] - qHi) / Math.max(1e-6, max - qHi);
      data[i] = clamp01(0.975 + over * 0.025);
    } else {
      data[i] = clamp01(0.025 + t * 0.95);
    }
  }
}

function generateColdPress(size: number, seed: number): Float32Array {
  const data = new Float32Array(size * size);
  const invSize = 1 / size;

  for (let py = 0; py < size; py++) {
    const v = py * invSize;
    for (let px = 0; px < size; px++) {
      const u = px * invSize;

      // Gentle toroidal domain warp so cotton felt grain feels organically pressed, never grid-aligned
      const wu = posMod(u + 0.012 * (toroidalValueNoise(u, v, 14, seed + 61) - 0.5), 1);
      const wv = posMod(v + 0.012 * (toroidalValueNoise(u, v, 14, seed + 137) - 0.5), 1);

      // Authentic Fabriano/Arches 300gsm cold-press cotton felt grain (~0.25-0.5mm organic mounds)
      const macroSheet = toroidalFbm(u, v, 8, 3, seed + 911);
      const primaryTooth = toroidalFbm(wu, wv, 36, 3, seed + 251);

      // Fine soft rounded cotton tufts (~46 cells across ~19mm tile -> ~0.4mm smooth domes, no sharp Voronoi seams)
      const tuft = toroidalVoronoi(wu, wv, 46, 0.88, seed + 17);
      const softDome = Math.exp(-tuft.d1 * tuft.d1 * 3.4);

      // Subtle woven wool-felt cross-screen + crisp micro-cotton fibers
      const feltWeave =
        0.5 +
        0.5 *
          Math.sin(
            Math.PI * 2 * (u * 52 + v * 26 + 0.45 * toroidalValueNoise(u, v, 18, seed + 409)),
          ) *
          Math.cos(
            Math.PI * 2 * (u * 24 - v * 48 + 0.45 * toroidalValueNoise(u, v, 18, seed + 733)),
          );
      const microGrain = toroidalFbm(u, v, 96, 2, seed + 1733);

      const height =
        0.42 * primaryTooth +
        0.24 * softDome +
        0.16 * microGrain +
        0.12 * macroSheet +
        0.06 * feltWeave;
      data[py * size + px] = height;
    }
  }

  normalizeField(data, 0.014);

  // Gentle tonal contrast keeping natural cotton valley depth and mean ~0.50
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const s = x * x * (3 - 2 * x);
    data[i] = clamp01(0.72 * x + 0.28 * s);
  }
  return data;
}

function generateLaid(size: number, seed: number): Float32Array {
  const data = new Float32Array(size * size);
  const invSize = 1 / size;

  const wireFreq = 52; // Horizontal vergelle ridges
  const chainFreq = 5; // Vertical catenelle indentations

  for (let py = 0; py < size; py++) {
    const v = py * invSize;
    for (let px = 0; px < size; px++) {
      const u = px * invSize;

      // Subtle organic warp so laid wire lines feel molded rather than mechanical
      const warp = 0.008 * (toroidalValueNoise(u, v, 10, seed + 31) - 0.5);
      const wirePhase = Math.PI * 2 * ((v + warp) * wireFreq);
      const wireWave = 0.5 + 0.5 * Math.cos(wirePhase);
      // Slightly sharper wire crest
      const wireRidge = Math.pow(wireWave, 0.72);

      // Vertical chain lines (pressed indentations every 1/chainFreq)
      const chainWarp = 0.015 * (toroidalValueNoise(u, v, 6, seed + 77) - 0.5);
      const cu = posMod((u + chainWarp) * chainFreq, 1);
      const distToChain = Math.min(cu, 1 - cu);
      const chainDip = Math.exp(-Math.pow(distToChain / 0.068, 2));

      // Directional horizontal cotton pulp + secondary tooth
      const pulpHoriz = toroidalValueNoise(u, posMod(v * 2, 1), 24, seed + 313);
      const pulpFine = toroidalFbm(u, v, 20, 3, seed + 617);
      const microTooth = toroidalFbm(u, v, 72, 2, seed + 991);

      const height =
        0.34 * wireRidge * (1 - 0.36 * chainDip) +
        0.26 * pulpHoriz +
        0.24 * pulpFine +
        0.16 * microTooth -
        0.14 * chainDip;

      data[py * size + px] = height;
    }
  }

  normalizeField(data);
  return data;
}

function generateSketch(size: number, seed: number): Float32Array {
  const data = new Float32Array(size * size);
  const invSize = 1 / size;

  for (let py = 0; py < size; py++) {
    const v = py * invSize;
    for (let px = 0; px < size; px++) {
      const u = px * invSize;

      // Authentic warm cartridge sketchbook grain (Fabriano Accademia / Canson XL):
      // organic domain-warped cellulose clusters + calendered micro-fibers + crisp matte tooth grit
      const wu = posMod(u + 0.011 * (toroidalValueNoise(u, v, 14, seed + 53) - 0.5), 1);
      const wv = posMod(v + 0.011 * (toroidalValueNoise(u, v, 14, seed + 127) - 0.5), 1);

      const macroSheet = toroidalFbm(u, v, 5, 2, seed + 71);
      const celluloseMed = toroidalFbm(wu, wv, 26, 3, seed + 211);
      const fineTooth = toroidalFbm(wu, wv, 68, 3, seed + 449);

      // Gentle calendered directional paper-mill fiber texture (~18 deg)
      const millA = toroidalValueNoise(
        posMod(u * 2 + v * 0.65, 1),
        posMod(v * 4, 1),
        32,
        seed + 643,
      );
      const millB = toroidalValueNoise(
        posMod(u * 4, 1),
        posMod(v * 2 - u * 0.5, 1),
        32,
        seed + 857,
      );
      // Very subtle organic irregular tooth tips (high-jitter soft mounds, zero cellular rings)
      const tip = toroidalVoronoi(wu, wv, 76, 0.96, seed + 389);
      const softTip = Math.exp(-tip.d1 * tip.d1 * 2.6);

      const height =
        0.34 * celluloseMed +
        0.26 * fineTooth +
        0.13 * millA +
        0.09 * millB +
        0.1 * softTip +
        0.08 * macroSheet;
      data[py * size + px] = height;
    }
  }

  normalizeField(data, 0.014);

  // Crisp subtle midtone shoulder for tactile graphite & chalk cartridge bite
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const s = x * x * (3 - 2 * x);
    data[i] = clamp01(0.74 * x + 0.26 * s);
  }
  return data;
}

function generateRawRice(size: number, seed: number): Float32Array {
  const n = size * size;
  const data = new Float32Array(n);
  const fiberLayer = new Float32Array(n);
  const invSize = 1 / size;

  // 1. Porous low-density translucent Xuan web + subtle organic thin-paper pores
  for (let py = 0; py < size; py++) {
    const v = py * invSize;
    const rowOff = py * size;
    for (let px = 0; px < size; px++) {
      const u = px * invSize;

      const sheetCloud = toroidalFbm(u, v, 6, 3, seed + 37);
      const webMesh = toroidalFbm(u, v, 28, 3, seed + 193);
      const pores = toroidalVoronoi(u, v, 54, 0.94, seed + 461);
      // Tiny pin-like pores where wet Xuan fiber web thins out
      const poreDip = Math.exp(-pores.d1 * pores.d1 * 7.5);
      // Fine cross-directional bast micro-mesh
      const fineMeshA = toroidalValueNoise(u, posMod(v * 3, 1), 32, seed + 701);
      const fineMeshB = toroidalValueNoise(posMod(u * 3, 1), v, 32, seed + 919);

      data[rowOff + px] =
        0.28 * sheetCloud +
        0.3 * webMesh +
        0.16 * fineMeshA +
        0.14 * fineMeshB -
        0.14 * poreDip;
    }
  }

  // 2. Stamp two tiers of entangled Xuan mulberry bast fibers seamlessly wrapped on [0, 1)^2:
  //    soft translucent embedded pulp fibers + longer proud kozo bark strands
  let state = (seed ^ 0x9e3779b9) >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const fiberCount = Math.max(140, Math.round((size / 512) * 380));
  const biasRad = (22 * Math.PI) / 180;

  for (let f = 0; f < fiberCount; f++) {
    const isEmbedded = f < fiberCount * 0.58;
    const u0 = rand();
    const v0 = rand();
    const isEntangledCross = rand() < (isEmbedded ? 0.52 : 0.42);
    const angle = isEntangledCross
      ? rand() * Math.PI * 2
      : biasRad + (rand() - 0.5) * 1.2 + (rand() < 0.5 ? 0 : Math.PI);
    const lengthPx = size * (isEmbedded ? 0.07 + rand() * 0.16 : 0.13 + rand() * 0.26);
    const bendAmp = (rand() - 0.5) * lengthPx * 0.14;
    const waveFreq = 0.6 + rand() * 1.4;
    const radiusPx = Math.max(
      0.55,
      (size / 512) * (isEmbedded ? 1.1 + rand() * 1.8 : 0.65 + rand() * 1.3),
    );
    const prominence = isEmbedded ? 0.12 + rand() * 0.18 : 0.22 + rand() * 0.34;

    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const normX = -dirY;
    const normY = dirX;

    const steps = Math.max(12, Math.ceil(lengthPx * 1.1));
    const radCeil = Math.ceil(radiusPx + 0.5);
    const xStart = u0 * size;
    const yStart = v0 * size;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const tipEnv = Math.sin(Math.PI * t);
      const localR = radiusPx * (0.38 + 0.62 * Math.sqrt(tipEnv));
      const sway = bendAmp * Math.sin(Math.PI * waveFreq * t);
      const cx = xStart + dirX * (t * lengthPx) + normX * sway;
      const cy = yStart + dirY * (t * lengthPx) + normY * sway;

      const icx = Math.floor(cx);
      const icy = Math.floor(cy);
      const rSqInv = 1 / Math.max(0.25, localR * localR);

      for (let dy = -radCeil; dy <= radCeil; dy++) {
        const py = posMod(icy + dy, size);
        const rowOff = py * size;
        const offY = icy + dy + 0.5 - cy;
        for (let dx = -radCeil; dx <= radCeil; dx++) {
          const offX = icx + dx + 0.5 - cx;
          const d2 = offX * offX + offY * offY;
          if (d2 >= localR * localR * 1.44) continue;
          const w = Math.exp(-d2 * rSqInv * 1.8) * prominence * (0.45 + 0.55 * tipEnv);
          const px = posMod(icx + dx, size);
          const idx = rowOff + px;
          fiberLayer[idx] = Math.min(1.25, fiberLayer[idx] + w * (1 - 0.38 * fiberLayer[idx]));
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    data[i] = data[i] * 0.66 + fiberLayer[i] * 0.48;
  }

  normalizeField(data, 0.016);
  return data;
}

function generateSmooth(size: number, seed: number): Float32Array {
  const data = new Float32Array(size * size);
  const invSize = 1 / size;

  for (let py = 0; py < size; py++) {
    const v = py * invSize;
    for (let px = 0; px < size; px++) {
      const u = px * invSize;

      // Fine hot-press cotton fibers with very gentle macro clouding
      const sheetCloud = toroidalFbm(u, v, 4, 2, seed + 41);
      const fiberA = toroidalValueNoise(u, posMod(v * 2, 1), 36, seed + 157);
      const fiberB = toroidalValueNoise(posMod(u * 2, 1), v, 36, seed + 433);
      const microPore = toroidalValueNoise(u, v, 128, seed + 887);

      const height = 0.28 * sheetCloud + 0.28 * fiberA + 0.28 * fiberB + 0.16 * microPore;
      data[py * size + px] = height;
    }
  }

  normalizeField(data);
  return data;
}

/**
 * Generates or retrieves a cached seamless periodic paper height-field tile in [0, 1].
 */
export function getPaperField(
  kind: PaperKind,
  size = 512,
  variety: number = DEFAULT_PAPER_GRAIN_VARIETY,
): PaperField {
  const clampedSize = Math.max(16, Math.round(size));
  const safeVariety = Number.isFinite(variety) ? Math.min(1, Math.max(0, variety)) : 0;
  const varietyKey = Math.round(safeVariety * 1000);
  const key = `${kind}:${clampedSize}:${varietyKey}`;
  const existing = PAPER_CACHE.get(key);
  if (existing) return existing;

  const tile = getPaperTile(kind, clampedSize);
  const field: PaperField = { ...tile, variety: varietyKey / 1000 };
  PAPER_CACHE.set(key, field);
  return field;
}

/** The bare seamless tile, generated once per paper and size. */
function getPaperTile(kind: PaperKind, clampedSize: number): PaperField {
  const key = `${kind}:${clampedSize}:tile`;
  const existing = PAPER_CACHE.get(key);
  if (existing) return existing;

  const seed = KIND_SEEDS[kind] ?? KIND_SEEDS['cold-press'];
  let data: Float32Array;
  switch (kind) {
    case 'laid':
      data = generateLaid(clampedSize, seed);
      break;
    case 'sketch':
      data = generateSketch(clampedSize, seed);
      break;
    case 'smooth':
      data = generateSmooth(clampedSize, seed);
      break;
    case 'raw-rice':
      data = generateRawRice(clampedSize, seed);
      break;
    case 'cold-press':
    default:
      data = generateColdPress(clampedSize, seed);
      break;
  }

  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i];
  const mean = data.length > 0 ? sum / data.length : 0.5;

  const field: PaperField = { kind, size: clampedSize, data, variety: 0, mean };
  PAPER_CACHE.set(key, field);
  return field;
}

/** Bilinear read of the tile at a position given in tile periods (any real number). */
function sampleTile(field: PaperField, uTiles: number, vTiles: number): number {
  const { size, data } = field;
  const fx = posMod(uTiles, 1) * size;
  const fy = posMod(vTiles, 1) * size;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);

  const x0 = posMod(ix, size);
  const y0 = posMod(iy, size);
  const x1 = (x0 + 1) % size;
  const y1 = (y0 + 1) % size;

  const tx = fx - ix;
  const ty = fy - iy;

  const row0 = y0 * size;
  const row1 = y1 * size;

  const h00 = data[row0 + x0];
  const h10 = data[row0 + x1];
  const h01 = data[row1 + x0];
  const h11 = data[row1 + x1];

  const top = h00 + (h10 - h00) * tx;
  const bot = h01 + (h11 - h01) * tx;
  return top + (bot - top) * ty;
}

/** Two repeatable numbers in [0, 1) for one corner of the patch grid. */
function patchCornerRandom(cx: number, cy: number, salt: number): number {
  let h = Math.imul(cx | 0, 0x27d4eb2d) ^ Math.imul(cy | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function patchShift(random01: number, variety: number, latticeCount: number | undefined): number {
  if (latticeCount && latticeCount > 0) {
    // Whole steps of the ruled structure only, so the lines stay lines.
    return Math.round(random01 * variety * latticeCount) / latticeCount;
  }
  return random01 * variety;
}

function patchBlend(t: number): number {
  const a = PAPER_PATCH_PURE_FRACTION;
  if (t <= a) return 0;
  if (t >= 1 - a) return 1;
  const k = (t - a) / (1 - 2 * a);
  return k * k * (3 - 2 * k);
}

/**
 * Bilinearly samples the paper height-field strictly in world/sheet coordinates (mm),
 * ensuring intersecting strokes share identical fixed paper tooth positions.
 *
 * With `field.variety` above 0 the sheet is not one tile repeated: it is a grid of patches,
 * each showing the tile shifted by its own amount, mixed softly where two patches meet.
 * The mix keeps the contrast of the tile, so the tooth looks the same but the same blotch
 * never comes back at a fixed distance. The answer depends only on the place on the sheet.
 */
export function samplePaperHeight(
  field: PaperField,
  xMm: number,
  yMm: number,
  scaleMm = 18,
): number {
  const { size, data } = field;
  if (size <= 0 || data.length === 0) return 0.5;

  const period = Math.max(0.25, scaleMm);
  const u = xMm / period;
  const v = yMm / period;

  const variety = field.variety ?? 0;
  if (!(variety > 0)) return clamp01(sampleTile(field, u, v));

  const gx = u / PAPER_PATCH_SIZE_IN_TILES;
  const gy = v / PAPER_PATCH_SIZE_IN_TILES;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  const bx = patchBlend(gx - cx);
  const by = patchBlend(gy - cy);

  const lattice = PAPER_SHIFT_LATTICE[field.kind];
  const mean = field.mean ?? 0.5;

  // A raster is read row by row, so nearly every sample falls in the same patch as the one
  // before it: the four corner shifts are remembered until the patch changes.
  if (lastPatchField !== field || lastPatchCx !== cx || lastPatchCy !== cy) {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const k = (j * 2 + i) * 2;
        lastPatchShifts[k] = patchShift(patchCornerRandom(cx + i, cy + j, 1), variety, lattice?.u);
        lastPatchShifts[k + 1] = patchShift(
          patchCornerRandom(cx + i, cy + j, 2),
          variety,
          lattice?.v,
        );
      }
    }
    lastPatchField = field;
    lastPatchCx = cx;
    lastPatchCy = cy;
  }

  let sum = 0;
  let weightSq = 0;
  for (let j = 0; j < 2; j++) {
    const wy = j === 0 ? 1 - by : by;
    if (wy <= 0) continue;
    for (let i = 0; i < 2; i++) {
      const wx = i === 0 ? 1 - bx : bx;
      if (wx <= 0) continue;
      const w = wx * wy;
      const k = (j * 2 + i) * 2;
      sum += w * (sampleTile(field, u + lastPatchShifts[k], v + lastPatchShifts[k + 1]) - mean);
      weightSq += w * w;
    }
  }
  if (weightSq <= 0) return clamp01(sampleTile(field, u, v));
  // Mixing unrelated grain flattens it, so the mix is brought back to the contrast of the tile.
  // The part two patches have in common (ruled lines) is not flattened and is left alone.
  const shared = lattice?.sharedStructure ?? 0;
  const spread = Math.sqrt(weightSq + shared * (1 - weightSq));
  return clamp01(mean + sum / spread);
}

let lastPatchField: PaperField | null = null;
let lastPatchCx = 0;
let lastPatchCy = 0;
const lastPatchShifts = new Float64Array(8);

/**
 * Estimates the world-space height gradient (dh/dx, dh/dy) of the paper tooth
 * using symmetric central differences in millimeters.
 */
export function samplePaperGradient(
  field: PaperField,
  xMm: number,
  yMm: number,
  scaleMm = 18,
  epsMm = 0.08,
): { gx: number; gy: number } {
  const e = Math.max(0.01, epsMm);
  const inv2e = 0.5 / e;
  const hx0 = samplePaperHeight(field, xMm - e, yMm, scaleMm);
  const hx1 = samplePaperHeight(field, xMm + e, yMm, scaleMm);
  const hy0 = samplePaperHeight(field, xMm, yMm - e, scaleMm);
  const hy1 = samplePaperHeight(field, xMm, yMm + e, scaleMm);
  return {
    gx: (hx1 - hx0) * inv2e,
    gy: (hy1 - hy0) * inv2e,
  };
}

