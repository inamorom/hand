/**
 * Deterministic PRNG (FNV-1a + Mulberry32) and smooth value / fBm noise helpers.
 */

/** The state a seed hash starts from (FNV-1a). */
export const HASH_SEED_START = 0x811c9dc5;

/**
 * Carries a seed hash on over more text: `hashSeed(a + b)` is
 * `hashSeedContinue(hashSeedContinue(HASH_SEED_START, a), b) >>> 0`. For seeds that share a
 * long beginning (the path of a copy), which is then read once and not at every throw.
 */
export function hashSeedContinue(state: number, str: string): number {
  let hash = state;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    hash ^= code & 0xff;
    hash = Math.imul(hash, 0x01000193);
    if (code > 0xff) {
      hash ^= (code >>> 8) & 0xff;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return hash;
}

export function hashSeed(input: string | number): number {
  const str =
    typeof input === 'string'
      ? input
      : Object.is(input, -0)
        ? '0'
        : String(input);
  return hashSeedContinue(HASH_SEED_START, str) >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash1i(ix: number, seed: number): number {
  let h = (Math.imul(ix | 0, 0x27d4eb2d) ^ (seed | 0) ^ 0x9e3779b9) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function hash2i(ix: number, iy: number, seed: number): number {
  let h =
    (Math.imul(ix | 0, 0x27d4eb2d) ^
      Math.imul(iy | 0, 0x165667b1) ^
      (seed | 0) ^
      0x9e3779b9) |
    0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function hermite5(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function valueNoise1D(x: number, seed: number): number {
  if (!Number.isFinite(x)) return 0;
  const s = seed | 0;
  const i0 = Math.floor(x);
  const f = x - i0;
  const u = hermite5(f);
  const v0 = hash1i(i0, s);
  const v1 = hash1i(i0 + 1, s);
  const val = v0 + (v1 - v0) * u;
  return val < -1 ? -1 : val > 1 ? 1 : val;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const s = seed | 0;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = hermite5(fx);
  const uy = hermite5(fy);

  const v00 = hash2i(ix, iy, s);
  const v10 = hash2i(ix + 1, iy, s);
  const v01 = hash2i(ix, iy + 1, s);
  const v11 = hash2i(ix + 1, iy + 1, s);

  const nx0 = v00 + (v10 - v00) * ux;
  const nx1 = v01 + (v11 - v01) * ux;
  const val = nx0 + (nx1 - nx0) * uy;
  return val < -1 ? -1 : val > 1 ? 1 : val;
}

export function fbm1D(
  x: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5,
): number {
  if (!Number.isFinite(x)) return 0;
  const count = Math.max(1, Math.floor(octaves));
  const lac = Number.isFinite(lacunarity) && lacunarity > 0 ? lacunarity : 2.0;
  const g = Number.isFinite(gain) && gain > 0 ? gain : 0.5;
  const baseSeed = seed | 0;

  let sum = 0;
  let norm = 0;
  let freq = 1;
  let amp = 1;

  for (let o = 0; o < count; o++) {
    const octSeed = (baseSeed ^ Math.imul(o + 1, 0x9e3779b1)) | 0;
    sum += amp * valueNoise1D(x * freq, octSeed);
    norm += amp;
    freq *= lac;
    amp *= g;
  }

  if (norm <= 0) return 0;
  const result = sum / norm;
  return result < -1 ? -1 : result > 1 ? 1 : result;
}

export function fbm2D(
  x: number,
  y: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5,
): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const count = Math.max(1, Math.floor(octaves));
  const lac = Number.isFinite(lacunarity) && lacunarity > 0 ? lacunarity : 2.0;
  const g = Number.isFinite(gain) && gain > 0 ? gain : 0.5;
  const baseSeed = seed | 0;

  let sum = 0;
  let norm = 0;
  let freq = 1;
  let amp = 1;

  for (let o = 0; o < count; o++) {
    const octSeed = (baseSeed ^ Math.imul(o + 1, 0x9e3779b1)) | 0;
    sum += amp * valueNoise2D(x * freq, y * freq, octSeed);
    norm += amp;
    freq *= lac;
    amp *= g;
  }

  if (norm <= 0) return 0;
  const result = sum / norm;
  return result < -1 ? -1 : result > 1 ? 1 : result;
}
