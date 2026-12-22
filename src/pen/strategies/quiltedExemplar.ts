import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed, mulberry32 } from '../../core/prng';
import { computeStrokeWidthMm, getEnvelopeTiltScale } from '../dynamics';
import { getPaperField, samplePaperHeight } from '../paper';
import { parseInkColorRgb, resolvePaperTileScaleMm } from './woodyWax';

export const EXEMPLAR_WIDTH = 256;
export const EXEMPLAR_HEIGHT = 96;
const PATCH_COLS = 52;
const OVERLAP_FRAC = 0.22;
const OVERLAP_COLS = Math.max(6, Math.round(PATCH_COLS * OVERLAP_FRAC));

export interface QuiltedExemplarBank {
  width: number;
  height: number;
  /** Physical dry-brush / heavy crayon ink coverage density in [0, 1] */
  density: Float32Array;
  /** Localized pigment clump / relief richness in [0, 1] */
  clump: Float32Array;
}

export interface QuiltPatchEntry {
  sStartMm: number;
  sEndMm: number;
  winStartCol: number;
  flipV: boolean;
  toneGain: number;
  /** DP minimum-error boundary cut column in [0, overlapCols - 1] per lateral row v (null for patch 0) */
  cutCol: Uint16Array | null;
  /** Total DP seam cost for diagnostics/testing */
  seamCost: number;
}

export interface QuiltPatchPlan {
  patchMm: number;
  overlapMm: number;
  strideMm: number;
  patchCols: number;
  overlapCols: number;
  patches: QuiltPatchEntry[];
}

let CACHED_EXEMPLAR: QuiltedExemplarBank | null = null;

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

/**
 * Generates and caches a high-detail 256x96 procedural dry-brush / heavy-crayon
 * physical exemplar strip in (u, v) space featuring torn irregular margins,
 * anisotropic fibrous streaks, grainy micro-holes, and varied pigment clumps.
 */
export function getQuiltedExemplarBank(): QuiltedExemplarBank {
  if (CACHED_EXEMPLAR) return CACHED_EXEMPLAR;

  const w = EXEMPLAR_WIDTH;
  const h = EXEMPLAR_HEIGHT;
  const density = new Float32Array(w * h);
  const clump = new Float32Array(w * h);

  const seedBase = 0x51a1b73;

  for (let iy = 0; iy < h; iy++) {
    const vNorm = ((iy + 0.5) / h) * 2 - 1; // [-1, +1]
    const rowOff = iy * w;

    for (let ix = 0; ix < w; ix++) {
      const u = ix / w; // [0, 1)

      // 2D organic ink-load variation (no vertical banding) so distinct windows genuinely differ
      const inkLoad =
        0.78 +
        0.24 * fbm2D(u * 5.8 + 0.18 * vNorm, vNorm * 1.4, seedBase + 11, 3);

      // Torn irregular deckle margins (top & bottom edges wander organically)
      const leftMargin =
        -0.8 +
        0.13 * fbm1D(u * 13.5, seedBase + 23, 4) +
        0.055 * fbm1D(u * 41.0, seedBase + 37, 2);
      const rightMargin =
        0.8 +
        0.13 * fbm1D(u * 13.5, seedBase + 53, 4) +
        0.055 * fbm1D(u * 41.0, seedBase + 67, 2);

      // Normalized position inside the irregular margins (-1 at leftMargin, +1 at rightMargin)
      const span = Math.max(0.45, rightMargin - leftMargin);
      const mid = 0.5 * (leftMargin + rightMargin);
      const vLocal = (vNorm - mid) / (0.5 * span);
      const absV = Math.abs(vLocal);

      // Anisotropic fibrous bristle/grain streaks elongated strongly along u
      const warpV = vNorm + 0.045 * fbm2D(u * 8.0, vNorm * 6.0, seedBase + 101, 2);
      const coarseFibers = 0.5 + 0.5 * fbm2D(u * 3.6, warpV * 13.5, seedBase + 131, 3);
      const fineFibers = 0.5 + 0.5 * fbm2D(u * 9.2, warpV * 31.0, seedBase + 173, 3);
      const microStreaks = 0.5 + 0.5 * fbm2D(u * 18.0, warpV * 54.0, seedBase + 211, 2);
      const fiberMix = 0.44 * coarseFibers + 0.36 * fineFibers + 0.2 * microStreaks;

      // Occasional crisp longitudinal dry-split channels inside bristle bundles
      const channelNoise = Math.abs(fbm2D(u * 4.2, warpV * 19.0, seedBase + 263, 2));
      const splitGap = 1 - smoothstep(0.03, 0.17, channelNoise);

      // Grainy micro-holes & paper-tooth pores
      const poreCoarse = 0.5 + 0.5 * fbm2D(u * 26.0, vNorm * 13.0, seedBase + 307, 3);
      const poreFine = 0.5 + 0.5 * fbm2D(u * 62.0, vNorm * 28.0, seedBase + 349, 2);
      const microHoles = 0.62 * poreCoarse + 0.38 * poreFine;

      // Core body envelope with fibrous tearing along outer margins
      const marginTear = (fiberMix - 0.5) * 0.36 + (microHoles - 0.5) * 0.14;
      const bodyMask = 1 - smoothstep(0.56, 1.04, absV - marginTear);

      // Sparse stray outer dry-bristle outlier filaments past the main margin
      let strayFilament = 0;
      if (absV > 0.78 && absV < 1.24) {
        const strayStreak = 0.5 + 0.5 * fbm2D(u * 6.0, warpV * 44.0, seedBase + 409, 2);
        const strayGate = smoothstep(0.68, 0.88, strayStreak) * (1 - smoothstep(0.9, 1.22, absV));
        strayFilament = strayGate * 0.72 * smoothstep(0.35, 0.75, poreCoarse);
      }

      // Combine fibrous streaks, dry splits, and grainy micro-holes
      const edgeDryness = smoothstep(0.28, 0.96, absV);
      const holeCut =
        (0.2 + 0.34 * edgeDryness) * (1 - microHoles) +
        (0.18 + 0.38 * edgeDryness) * splitGap;

      const rawDensity =
        bodyMask * (0.48 + 0.68 * fiberMix) * inkLoad - holeCut + strayFilament;
      const d = clamp01(smoothstep(0.04, 0.84, rawDensity));

      // Pigment clumps: rich impasto/crayon ridges near converging fiber crests and torn edge beads
      const clumpNoise = 0.5 + 0.5 * fbm2D(u * 15.0, vNorm * 10.5, seedBase + 521, 3);
      const edgeBead = smoothstep(0.58, 0.85, absV) * (1 - smoothstep(0.85, 1.08, absV));
      const c = clamp01(d * (0.45 * clumpNoise + 0.38 * fineFibers + 0.25 * edgeBead));

      density[rowOff + ix] = d;
      clump[rowOff + ix] = c;
    }
  }

  CACHED_EXEMPLAR = { width: w, height: h, density, clump };
  return CACHED_EXEMPLAR;
}

function readExemplar(
  bank: QuiltedExemplarBank,
  col: number,
  row: number,
  flipV: boolean,
): { d: number; c: number } {
  const cx = clamp(col, 0, bank.width - 1);
  const ry = flipV ? bank.height - 1 - clamp(row, 0, bank.height - 1) : clamp(row, 0, bank.height - 1);
  const idx = ry * bank.width + cx;
  return { d: bank.density[idx], c: bank.clump[idx] };
}

function sampleExemplarBilinear(
  bank: QuiltedExemplarBank,
  colF: number,
  rowF: number,
  flipV: boolean,
): { d: number; c: number } {
  const maxX = bank.width - 1;
  const maxY = bank.height - 1;
  const x = clamp(colF, 0, maxX);
  const y = flipV ? maxY - clamp(rowF, 0, maxY) : clamp(rowF, 0, maxY);

  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(maxX, x0 + 1);
  const y1 = Math.min(maxY, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;

  const r0 = y0 * bank.width;
  const r1 = y1 * bank.width;

  const d00 = bank.density[r0 + x0];
  const d10 = bank.density[r0 + x1];
  const d01 = bank.density[r1 + x0];
  const d11 = bank.density[r1 + x1];
  const dTop = d00 + (d10 - d00) * tx;
  const dBot = d01 + (d11 - d01) * tx;

  const c00 = bank.clump[r0 + x0];
  const c10 = bank.clump[r0 + x1];
  const c01 = bank.clump[r1 + x0];
  const c11 = bank.clump[r1 + x1];
  const cTop = c00 + (c10 - c00) * tx;
  const cBot = c01 + (c11 - c01) * tx;

  return {
    d: dTop + (dBot - dTop) * ty,
    c: cTop + (cBot - cTop) * ty,
  };
}

/**
 * Computes the Efros & Freeman (2001) dynamic-programming minimum-error boundary cut
 * across the overlap strip between `prevPatch` (right overlap) and a candidate patch (left overlap).
 */
function computeDpBoundaryCut(
  bank: QuiltedExemplarBank,
  prevWinStart: number,
  prevFlipV: boolean,
  candWinStart: number,
  candFlipV: boolean,
  patchCols: number,
  ovCols: number,
): { cutCol: Uint16Array; seamCost: number } {
  const h = bank.height;
  const prevOvStart = prevWinStart + (patchCols - ovCols);

  const err = new Float32Array(h * ovCols);
  for (let v = 0; v < h; v++) {
    const rowOff = v * ovCols;
    for (let x = 0; x < ovCols; x++) {
      const a = readExemplar(bank, prevOvStart + x, v, prevFlipV);
      const b = readExemplar(bank, candWinStart + x, v, candFlipV);
      const dd = a.d - b.d;
      const dc = a.c - b.c;
      err[rowOff + x] = dd * dd + 0.25 * dc * dc;
    }
  }

  // Forward cumulative DP table across v = 0 .. h - 1
  const dp = new Float32Array(h * ovCols);
  const parent = new Uint8Array(h * ovCols);

  for (let x = 0; x < ovCols; x++) {
    dp[x] = err[x];
    parent[x] = x;
  }

  for (let v = 1; v < h; v++) {
    const curOff = v * ovCols;
    const prevOff = (v - 1) * ovCols;
    for (let x = 0; x < ovCols; x++) {
      let bestX = x;
      let bestVal = dp[prevOff + x];
      if (x > 0 && dp[prevOff + x - 1] < bestVal) {
        bestVal = dp[prevOff + x - 1];
        bestX = x - 1;
      }
      if (x + 1 < ovCols && dp[prevOff + x + 1] < bestVal) {
        bestVal = dp[prevOff + x + 1];
        bestX = x + 1;
      }
      dp[curOff + x] = err[curOff + x] + bestVal;
      parent[curOff + x] = bestX;
    }
  }

  // Backtrack minimum-error cut path from bottom row v = h - 1 up to v = 0
  const lastOff = (h - 1) * ovCols;
  let endX = 0;
  let minCost = dp[lastOff];
  for (let x = 1; x < ovCols; x++) {
    if (dp[lastOff + x] < minCost) {
      minCost = dp[lastOff + x];
      endX = x;
    }
  }

  const cutCol = new Uint16Array(h);
  let curX = endX;
  for (let v = h - 1; v >= 0; v--) {
    cutCol[v] = curX;
    curX = parent[v * ovCols + curX];
  }

  return { cutCol, seamCost: minCost };
}

/**
 * Builds an Efros & Freeman / RealBrush non-periodic patch quilting plan along [0, totalLengthMm]
 * with ~22% overlap strips and DP minimum-error boundary cuts.
 */
export function buildQuiltedPatchPlan(
  totalLengthMm: number,
  quiltPatchMm: number,
  seedNum: number,
): QuiltPatchPlan {
  const bank = getQuiltedExemplarBank();
  const safeLen = Number.isFinite(totalLengthMm) && totalLengthMm > 0 ? totalLengthMm : 0.01;
  const patchMm = clamp(Number.isFinite(quiltPatchMm) && quiltPatchMm > 0 ? quiltPatchMm : 9.5, 1.5, 40.0);
  const overlapMm = patchMm * OVERLAP_FRAC;
  const strideMm = Math.max(0.5, patchMm - overlapMm);
  const maxWinStart = Math.max(0, bank.width - PATCH_COLS);

  const patchCount = clamp(
    Math.ceil(Math.max(0.01, safeLen - overlapMm) / strideMm) + 1,
    1,
    2000,
  );
  const rng = mulberry32(seedNum ^ 0x4b1d9c3);
  const patches: QuiltPatchEntry[] = [];

  for (let p = 0; p < patchCount; p++) {
    const sStartMm = p * strideMm;
    const sEndMm = sStartMm + patchMm;

    if (p === 0) {
      const winStartCol = Math.floor(rng() * (maxWinStart + 1));
      const flipV = rng() < 0.5;
      patches.push({
        sStartMm,
        sEndMm,
        winStartCol,
        flipV,
        toneGain: 0.96 + rng() * 0.08,
        cutCol: null,
        seamCost: 0,
      });
      continue;
    }

    const prev = patches[p - 1];
    const prev2 = p >= 2 ? patches[p - 2] : null;
    const linearNext = prev.winStartCol + (PATCH_COLS - OVERLAP_COLS);

    // Sample diverse non-consecutive exemplar windows and score by overlap L2 cost
    const candidates: Array<{ winStartCol: number; flipV: boolean; l2: number }> = [];
    const candidateCount = 16;
    const prevOvStart = prev.winStartCol + (PATCH_COLS - OVERLAP_COLS);

    for (let c = 0; c < candidateCount; c++) {
      let candStart = Math.floor(rng() * (maxWinStart + 1));
      const candFlipV = rng() < 0.5;

      // Reject consecutive continuation or exact repetition to prevent periodicity
      let tries = 0;
      while (
        tries < 10 &&
        (Math.abs(candStart - linearNext) < 16 ||
          Math.abs(candStart - prev.winStartCol) < 16 ||
          (prev2 && Math.abs(candStart - prev2.winStartCol) < 12 && candFlipV === prev2.flipV))
      ) {
        candStart = Math.floor(rng() * (maxWinStart + 1));
        tries++;
      }

      // Compute L2 overlap error across the overlap strip (stride 2 rows for fast ranking)
      let l2 = 0;
      for (let v = 0; v < bank.height; v += 2) {
        for (let x = 0; x < OVERLAP_COLS; x++) {
          const a = readExemplar(bank, prevOvStart + x, v, prev.flipV);
          const b = readExemplar(bank, candStart + x, v, candFlipV);
          const dd = a.d - b.d;
          const dc = a.c - b.c;
          l2 += dd * dd + 0.25 * dc * dc;
        }
      }
      candidates.push({ winStartCol: candStart, flipV: candFlipV, l2 });
    }

    candidates.sort((a, b) => a.l2 - b.l2);
    // Efros & Freeman tolerance band: choose deterministically among top 3 lowest-L2 matches
    const pickIdx = Math.min(candidates.length - 1, Math.floor(rng() * 3));
    const chosen = candidates[pickIdx];

    const { cutCol, seamCost } = computeDpBoundaryCut(
      bank,
      prev.winStartCol,
      prev.flipV,
      chosen.winStartCol,
      chosen.flipV,
      PATCH_COLS,
      OVERLAP_COLS,
    );

    patches.push({
      sStartMm,
      sEndMm,
      winStartCol: chosen.winStartCol,
      flipV: chosen.flipV,
      toneGain: 0.95 + rng() * 0.1,
      cutCol,
      seamCost,
    });
  }

  return {
    patchMm,
    overlapMm,
    strideMm,
    patchCols: PATCH_COLS,
    overlapCols: OVERLAP_COLS,
    patches,
  };
}

/**
 * Samples the seamlessly quilted exemplar density & pigment clump at arc-length `sMm`
 * and normalized cross-section coordinate `latNorm in [-1, 1]`.
 */
export function sampleQuiltedStrip(
  plan: QuiltPatchPlan,
  sMm: number,
  latNorm: number,
): { density: number; clump: number } {
  const bank = getQuiltedExemplarBank();
  const patches = plan.patches;
  if (patches.length === 0) return { density: 0, clump: 0 };

  const clampedS = Math.max(0, sMm);
  const vF = clamp((latNorm * 0.5 + 0.5) * (bank.height - 1), 0, bank.height - 1);
  const vRow = clamp(Math.round(vF), 0, bank.height - 1);

  const pIdx = clamp(Math.floor(clampedS / plan.strideMm), 0, patches.length - 1);
  const cur = patches[pIdx];

  // Check if sMm sits inside the overlap zone with the preceding patch (pIdx - 1)
  if (pIdx > 0 && cur.cutCol && clampedS < cur.sStartMm + plan.overlapMm) {
    const prev = patches[pIdx - 1];
    const ox = clamp(
      ((clampedS - cur.sStartMm) / Math.max(1e-5, plan.overlapMm)) * (plan.overlapCols - 1),
      0,
      plan.overlapCols - 1,
    );

    // Anti-aliased ~1.2-column transition strictly centered on the DP minimum-error cut contour
    const cut = cur.cutCol[vRow];
    const blend = smoothstep(cut - 0.65, cut + 0.65, ox);

    const prevCol =
      prev.winStartCol +
      clamp((clampedS - prev.sStartMm) / plan.patchMm, 0, 1) * (plan.patchCols - 1);
    const curCol =
      cur.winStartCol +
      clamp((clampedS - cur.sStartMm) / plan.patchMm, 0, 1) * (plan.patchCols - 1);

    const sA = sampleExemplarBilinear(bank, prevCol, vF, prev.flipV);
    const sB = sampleExemplarBilinear(bank, curCol, vF, cur.flipV);
    const dA = clamp01(sA.d * prev.toneGain);
    const dB = clamp01(sB.d * cur.toneGain);

    return {
      density: dA + (dB - dA) * blend,
      clump: sA.c + (sB.c - sA.c) * blend,
    };
  }

  const localCol =
    cur.winStartCol +
    clamp((clampedS - cur.sStartMm) / plan.patchMm, 0, 1) * (plan.patchCols - 1);
  const s = sampleExemplarBilinear(bank, localCol, vF, cur.flipV);
  return {
    density: clamp01(s.d * cur.toneGain),
    clump: s.c,
  };
}

function normalizeSignedAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Simplified RealBrush (Lu et al. 2013) + Efros & Freeman (2001) Image Quilting stroke strategy:
 * stitches non-periodic dry-brush exemplar patches via DP minimum-error boundary cuts,
 * warps them cleanly into world coordinates with strict inner curvature clamping
 * (`w_eff <= 0.82 / max(|kappa|, 1e-4)`) and radial miter distance so tight S-curve bends
 * compress smoothly without self-crossing into slivers.
 */
export function generateQuiltedExemplarStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
  pxPerMm = 14,
): {
  rasterLayers: RasterStampLayer[];
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  if (kinematics.length === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const seedNum = hashSeed(seed);
  const [baseR, baseG, baseB] = parseInkColorRgb(inkColor || params.defaultInkColor);
  const totalLenMm = kinematics[kinematics.length - 1].s;
  const plan = buildQuiltedPatchPlan(totalLenMm, params.quiltPatchMm ?? 9.5, seedNum);

  const n = kinematics.length;
  const kappaEff = new Float64Array(n);
  const rawLeftHw = new Float64Array(n);
  const rawRightHw = new Float64Array(n);
  const leftHw = new Float64Array(n);
  const rightHw = new Float64Array(n);
  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];
  const foldClamps: Vec2[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  // Pass 0: Combine analytical curvature and discrete local turn rate so tight inflections never slip past clamping
  for (let i = 0; i < n; i++) {
    let kVal = kinematics[i].curvature;
    if (i > 0 && i < n - 1) {
      const tPrev = kinematics[i - 1].tangent;
      const tNext = kinematics[i + 1].tangent;
      const dAng = normalizeSignedAngle(
        Math.atan2(tNext.y, tNext.x) - Math.atan2(tPrev.y, tPrev.x),
      );
      const ds = Math.max(1e-4, kinematics[i + 1].s - kinematics[i - 1].s);
      const kDisc = dAng / ds;
      if (Math.abs(kDisc) > Math.abs(kVal)) {
        kVal = kDisc;
      }
    }
    kappaEff[i] = kVal;

    const tiltScale = getEnvelopeTiltScale(kinematics[i], 1.1, 1.25);
    const hw = clamp(
      Math.max(0.18, 0.5 * finiteOr(computeStrokeWidthMm(kinematics[i], params), 3.4) * tiltScale),
      0.18,
      30,
    );
    if (hw > maxHalfW) maxHalfW = hw;

    // Strict inner curvature fold-clamping: w_eff <= 0.82 / max(|kappa|, 1e-4)
    let lR = hw;
    let rR = hw;
    const cap = 0.82 / Math.max(Math.abs(kVal), 1e-4);
    if (kVal > 1e-4 && cap < lR) {
      lR = Math.max(0.08, cap);
      foldClamps.push(addVec(kinematics[i].pos, scaleVec(kinematics[i].normal, lR)));
    } else if (kVal < -1e-4 && cap < rR) {
      rR = Math.max(0.08, cap);
      foldClamps.push(addVec(kinematics[i].pos, scaleVec(kinematics[i].normal, -rR)));
    }

    rawLeftHw[i] = lR;
    rawRightHw[i] = rR;
  }

  // Smooth clamped half-widths softly while strictly preserving the 0.82 / |kappa| inner cap
  for (let i = 0; i < n; i++) {
    const prev = Math.max(0, i - 1);
    const next = Math.min(n - 1, i + 1);
    let lR = 0.25 * rawLeftHw[prev] + 0.5 * rawLeftHw[i] + 0.25 * rawLeftHw[next];
    let rR = 0.25 * rawRightHw[prev] + 0.5 * rawRightHw[i] + 0.25 * rawRightHw[next];

    const kVal = kappaEff[i];
    const cap = 0.82 / Math.max(Math.abs(kVal), 1e-4);
    if (kVal > 1e-4) lR = Math.min(lR, Math.max(0.08, cap));
    else if (kVal < -1e-4) rR = Math.min(rR, Math.max(0.08, cap));

    leftHw[i] = lR;
    rightHw[i] = rR;

    const k = kinematics[i];
    const lPt = addVec(k.pos, scaleVec(k.normal, lR));
    const rPt = addVec(k.pos, scaleVec(k.normal, -rR));
    leftEdge.push(lPt);
    rightEdge.push(rPt);

    const reach = Math.max(lR, rR) * 1.12;
    if (k.pos.x - reach < minX) minX = k.pos.x - reach;
    if (k.pos.y - reach < minY) minY = k.pos.y - reach;
    if (k.pos.x + reach > maxX) maxX = k.pos.x + reach;
    if (k.pos.y + reach > maxY) maxY = k.pos.y + reach;
  }

  const padMm = clamp(Math.max(1.2, maxHalfW * 0.35 + 0.8), 1.2, 26);
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(finiteOr(pxPerMm, 14), 4, 32);
  const maxDimPx = 2200;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm),
    );
    effPxPerMm = Math.max(0.5, effPxPerMm * scaleDown);
  }

  const widthPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawWidth * effPxPerMm)));
  const heightPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawHeight * effPxPerMm)));
  const invPxPerMm = 1 / effPxPerMm;

  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };

  const nPx = widthPx * heightPx;
  const bestDistMetric = new Float32Array(nPx);
  bestDistMetric.fill(10);
  const bestS = new Float32Array(nPx);
  const bestLatNorm = new Float32Array(nPx);
  const bestU = new Float32Array(nPx);
  const bestPressure = new Float32Array(nPx);
  const bestSpeed = new Float32Array(nPx);

  // Track second-pass self-crossings cleanly (long arc-length separation prevents tight-bend false overlap)
  const pass1Arc = new Float32Array(nPx);
  pass1Arc.fill(-1e9);
  const pass2Dist = new Float32Array(nPx);
  pass2Dist.fill(10);
  const pass2S = new Float32Array(nPx);
  const pass2LatNorm = new Float32Array(nPx);
  const pass2Pressure = new Float32Array(nPx);

  const segCount = Math.max(1, n - 1);
  const outerReach = 1.08;
  const topMm = boundsMm.y + boundsMm.height;
  const sepThreshold = Math.max(8.5, maxHalfW * 2.8);

  for (let i = 0; i < segCount; i++) {
    const i1 = Math.min(i + 1, n - 1);
    const k0 = kinematics[i];
    const k1 = kinematics[i1];
    const l0 = leftHw[i];
    const l1 = leftHw[i1];
    const r0 = rightHw[i];
    const r1 = rightHw[i1];
    const kap0 = kappaEff[i];
    const kap1 = kappaEff[i1];
    const segMaxR = Math.max(l0, l1, r0, r1) * outerReach + 0.2;

    const segMinX = Math.min(k0.pos.x, k1.pos.x) - segMaxR;
    const segMaxX = Math.max(k0.pos.x, k1.pos.x) + segMaxR;
    const segMinY = Math.min(k0.pos.y, k1.pos.y) - segMaxR;
    const segMaxY = Math.max(k0.pos.y, k1.pos.y) + segMaxR;

    const px0 = clamp(Math.floor((segMinX - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const px1 = clamp(Math.ceil((segMaxX - boundsMm.x) * effPxPerMm), 0, widthPx - 1);
    const py0 = clamp(Math.floor((topMm - segMaxY) * effPxPerMm), 0, heightPx - 1);
    const py1 = clamp(Math.ceil((topMm - segMinY) * effPxPerMm), 0, heightPx - 1);

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOffset = py * widthPx;

      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
            : 0;

        const cx = k0.pos.x + t * dx;
        const cy = k0.pos.y + t * dy;
        const ox = xMm - cx;
        const oy = yMm - cy;

        let nx = k0.normal.x + (k1.normal.x - k0.normal.x) * t;
        let ny = k0.normal.y + (k1.normal.y - k0.normal.y) * t;
        const nLen = Math.hypot(nx, ny);
        if (nLen > 1e-6) {
          nx /= nLen;
          ny /= nLen;
        } else {
          nx = 0;
          ny = 1;
        }
        const tx = ny;
        const ty = -nx;

        const latSigned = ox * nx + oy * ny;
        const alongSigned = ox * tx + oy * ty;

        // Clamp warped patch half-width against local curvature radius (w_eff <= 0.82 / max(|kappa|, 1e-4))
        const localKappa = kap0 + (kap1 - kap0) * t;
        let sideHw = Math.max(0.06, latSigned >= 0 ? l0 + (l1 - l0) * t : r0 + (r1 - r0) * t);
        const isInnerSide =
          (localKappa > 1e-4 && latSigned > 0) || (localKappa < -1e-4 && latSigned < 0);
        if (isInnerSide) {
          const curvCap = Math.max(0.06, 0.82 / Math.max(Math.abs(localKappa), 1e-4));
          if (sideHw > curvCap) sideHw = curvCap;
        }

        // True radial Euclidean metric prevents interior bend overshoots from projecting slivers past corners
        const radialDist = Math.hypot(ox, oy);
        const distMetric = radialDist / sideHw;
        if (distMetric > outerReach) continue;

        let latNorm = clamp(latSigned / sideHw, -1, 1);
        const isStartCap = i === 0 && t <= 1e-5 && alongSigned < 0;
        const isEndCap = i === segCount - 1 && t >= 1 - 1e-5 && alongSigned > 0;
        if (!isStartCap && !isEndCap && Math.abs(alongSigned) > sideHw * 0.08) {
          // Smoothly bend cross-section coordinate v around outer curve miters without tearing
          const miterBlend = smoothstep(0.08, 0.5, Math.abs(alongSigned) / sideHw);
          const signLat = latSigned >= 0 ? 1 : -1;
          const radialLat = clamp(signLat * distMetric, -1, 1);
          latNorm = latNorm + (radialLat - latNorm) * miterBlend;
        }

        const sCurr = clamp(
          k0.s + (k1.s - k0.s) * t + (isStartCap || isEndCap ? alongSigned * 0.35 : 0),
          0,
          Math.max(0.01, totalLenMm),
        );
        const uCurr = k0.u + (k1.u - k0.u) * t;
        const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
        const speed = k0.speed + (k1.speed - k0.speed) * t;

        const idx = rowOffset + px;

        if (pass1Arc[idx] < -1e8 || Math.abs(sCurr - pass1Arc[idx]) <= sepThreshold) {
          if (distMetric < bestDistMetric[idx]) {
            bestDistMetric[idx] = distMetric;
            bestS[idx] = sCurr;
            bestLatNorm[idx] = latNorm;
            bestU[idx] = uCurr;
            bestPressure[idx] = pressure;
            bestSpeed[idx] = speed;
            pass1Arc[idx] = sCurr;
          }
        } else if (distMetric < pass2Dist[idx]) {
          pass2Dist[idx] = distMetric;
          pass2S[idx] = sCurr;
          pass2LatNorm[idx] = latNorm;
          pass2Pressure[idx] = pressure;
        }
      }
    }
  }

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const rawGrainContrast = clamp(finiteOr(params.grainContrast, 0.72), 0, 3.5);
  const effectiveContrast =
    params.paperKind === 'smooth' ? rawGrainContrast * 0.42 : rawGrainContrast;
  const pressureFill = clamp(finiteOr(params.pressureFill, 0.72), 0, 2.5);
  const toothFillMod = Math.max(0.02, 1.12 - 0.52 * Math.min(pressureFill, 2.0));
  const fillDriveBoost = 1 + Math.max(0, pressureFill - 1.0) * 0.42;
  const isFlick = params.capStyle === 'taper-flick';

  const rgba = new Uint8ClampedArray(nPx * 4);

  const evalPass = (
    sVal: number,
    latVal: number,
    distMetric: number,
    pressure: number,
    speed: number,
    uVal: number,
    hVal: number,
  ): { alpha: number; clump: number } => {
    const q = sampleQuiltedStrip(plan, sVal, latVal);
    if (q.density <= 0.005) return { alpha: 0, clump: 0 };

    // Subtle dry-brush taper at stroke attack/exit
    let endMask = 1;
    if (isFlick) {
      const startRamp = smoothstep(0, 0.045, uVal);
      const endFade = 1 - smoothstep(0.82, 1.0, uVal);
      endMask = 0.25 + 0.75 * startRamp * (0.2 + 0.8 * endFade);
    }
    const capFade = 1 - smoothstep(0.9, outerReach, distMetric);

    // Modulate exemplar density by pressure, speed, and fixed world paper tooth height
    const speedDry = clamp(1.08 - 0.14 * speed, 0.74, 1.18);
    const drive = q.density * (0.58 + 0.62 * pressure) * speedDry * endMask * fillDriveBoost;
    const toothCut =
      Math.pow(Math.max(0, 1 - hVal), 1.1) *
      (0.14 + 0.4 * effectiveContrast) *
      toothFillMod;
    const alpha = clamp01(smoothstep(-0.02, 0.56, drive - toothCut) * capFade * 0.97);
    return { alpha, clump: q.clump };
  };

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOffset = py * widthPx;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOffset + px;
      const d1 = bestDistMetric[idx];
      if (d1 > outerReach) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);

      const p1 = evalPass(
        bestS[idx],
        bestLatNorm[idx],
        d1,
        bestPressure[idx],
        bestSpeed[idx],
        bestU[idx],
        h,
      );

      let alpha = p1.alpha;
      let clumpVal = p1.clump;

      // Composite genuine second-pass crossing if present
      if (pass2Dist[idx] <= outerReach) {
        const p2 = evalPass(
          pass2S[idx],
          pass2LatNorm[idx],
          pass2Dist[idx],
          pass2Pressure[idx],
          1.0,
          0.5,
          h,
        );
        alpha = clamp01(alpha + p2.alpha * (1 - alpha * 0.72));
        clumpVal = Math.max(clumpVal, p2.clump * 0.9 + 0.12);
      }

      if (alpha <= 0.004) continue;

      // Subtle dry-media tonal richness: deeper dense ink clumps, chalkier dry crest grazing
      const deepen = clamp01(clumpVal * 0.75 + Math.max(0, alpha - 0.6) * 0.6);
      const lift = clamp01((1 - alpha) * 0.55 + Math.max(0, h - 0.6) * 0.3);

      const r = baseR * (1 - 0.24 * deepen) + (232 - baseR) * 0.14 * lift;
      const g = baseG * (1 - 0.22 * deepen) + (234 - baseG) * 0.14 * lift;
      const b = baseB * (1 - 0.16 * deepen) + (242 - baseB) * 0.12 * lift;

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(r), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(g), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(b), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(clamp01(alpha) * 255), 0, 255);
    }
  }

  return {
    rasterLayers: [
      {
        boundsMm,
        widthPx,
        heightPx,
        pxPerMm: effPxPerMm,
        rgba,
        kind: 'quilted-exemplar',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
