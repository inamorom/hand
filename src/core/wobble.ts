import type { SpineSample, Vec2, WobbleConfig } from './types';
import {
  addVec,
  distVec,
  lenVec,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
} from './geometry';
import { fbm1D, hashSeed, valueNoise1D } from './prng';

export const DEFAULT_WOBBLE: WobbleConfig = {
  normalAmpMm: 0,
  normalFreq: 0.25,
  curvatureAmp: 0,
  curvatureFreq: 0.12,
  jagAmpMm: 0,
  jagDensity: 0.8,
  endpointWindowPower: 1.5,
};

function triangleWave(phase: number): number {
  const frac = phase - Math.floor(phase + 0.5);
  return 1 - 4 * Math.abs(frac);
}

function mengerCurvature(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = subVec(b, a);
  const bc = subVec(c, b);
  const ac = subVec(c, a);
  const la = lenVec(ab);
  const lb = lenVec(bc);
  const lc = lenVec(ac);
  const denom = la * lb * lc;
  if (!Number.isFinite(denom) || denom < 1e-12) return 0;
  const cross = ab.x * bc.y - ab.y * bc.x;
  const kappa = (2 * cross) / denom;
  return Number.isFinite(kappa) ? kappa : 0;
}

export function applyWobbleToSamples(
  samples: SpineSample[],
  wobble: Partial<WobbleConfig> | undefined,
  seed: number | string,
): SpineSample[] {
  const n = samples.length;
  if (n === 0) return [];
  if (n === 1) {
    const s = samples[0];
    return [
      {
        s: s.s,
        u: s.u,
        pos: { ...s.pos },
        tangent: { ...s.tangent },
        normal: { ...s.normal },
        curvature: s.curvature,
      },
    ];
  }

  const cfg: WobbleConfig = {
    ...DEFAULT_WOBBLE,
    ...(wobble ?? {}),
  };

  const hasNormal = Number.isFinite(cfg.normalAmpMm) && Math.abs(cfg.normalAmpMm) > 0;
  const hasCurvature =
    Number.isFinite(cfg.curvatureAmp) && Math.abs(cfg.curvatureAmp) > 0;
  const hasJag = Number.isFinite(cfg.jagAmpMm) && Math.abs(cfg.jagAmpMm) > 0;

  if (!hasNormal && !hasCurvature && !hasJag) {
    return samples.map((s) => ({
      s: s.s,
      u: s.u,
      pos: { x: s.pos.x, y: s.pos.y },
      tangent: { x: s.tangent.x, y: s.tangent.y },
      normal: { x: s.normal.x, y: s.normal.y },
      curvature: s.curvature,
    }));
  }

  const baseSeed = hashSeed(seed);
  const seedCurv = (baseSeed ^ 0x517cc1b7) >>> 0;
  const seedNorm = (baseSeed ^ 0x85ebca6b) >>> 0;
  const seedJag = (baseSeed ^ 0xc2b2ae35) >>> 0;

  const winPow = Number.isFinite(cfg.endpointWindowPower)
    ? Math.max(0.25, cfg.endpointWindowPower)
    : DEFAULT_WOBBLE.endpointWindowPower;

  const win: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.max(0, Math.min(1, samples[i].u));
    if (i === 0 || i === n - 1 || u <= 0 || u >= 1) {
      win[i] = 0;
    } else {
      win[i] = Math.pow(Math.max(0, Math.sin(Math.PI * u)), winPow);
    }
  }

  const pStart = samples[0].pos;
  const pEnd = samples[n - 1].pos;

  // Step 1: True integrated curvature-space organic sway along arc length s.
  // Sample zero-mean smooth curvature offset deltaKappa(s_i), subtract its length-weighted
  // mean so total turning drift stays bounded, integrate via trapezoidal quadrature to obtain
  // C^3-smooth heading perturbation theta(s_i) centered around its weighted mean, and
  // integrate forward along rotated step vectors with similarity alignment + endpoint closure.
  let basePositions: Vec2[];
  let baseNormals: Vec2[];

  if (hasCurvature) {
    const cFreq = Number.isFinite(cfg.curvatureFreq) ? cfg.curvatureFreq : 0.12;
    const stepLens: number[] = new Array(n).fill(0);
    const trapW: number[] = new Array(n).fill(0);
    let totalS = 0;

    for (let i = 1; i < n; i++) {
      const ds = samples[i].s - samples[i - 1].s;
      const chordLen = distVec(samples[i - 1].pos, samples[i].pos);
      const stepLen = ds > 1e-9 ? ds : chordLen;
      stepLens[i] = stepLen;
      trapW[i - 1] += 0.5 * stepLen;
      trapW[i] += 0.5 * stepLen;
      totalS += stepLen;
    }

    const dkScale = cfg.curvatureAmp / 10;
    const dKappa: number[] = new Array(n);
    let dkWeightedSum = 0;
    for (let i = 0; i < n; i++) {
      const raw = dkScale * win[i] * fbm1D(samples[i].s * cFreq, seedCurv, 3);
      dKappa[i] = raw;
      dkWeightedSum += trapW[i] * raw;
    }
    if (totalS > 1e-9) {
      const dkMean = dkWeightedSum / totalS;
      for (let i = 0; i < n; i++) {
        dKappa[i] -= dkMean;
      }
    }

    // Trapezoidal cumulative integral theta(s_i) = int_0^{s_i} deltaKappa(tau) dtau
    const theta: number[] = new Array(n);
    theta[0] = 0;
    let thetaWeightedSum = 0;
    for (let i = 1; i < n; i++) {
      theta[i] = theta[i - 1] + 0.5 * (dKappa[i - 1] + dKappa[i]) * stepLens[i];
    }
    if (totalS > 1e-9) {
      for (let i = 0; i < n; i++) {
        thetaWeightedSum += trapW[i] * theta[i];
      }
      const thetaMean = thetaWeightedSum / totalS;
      for (let i = 0; i < n; i++) {
        theta[i] -= thetaMean;
      }
    }

    const integrated: Vec2[] = new Array(n);
    integrated[0] = { x: pStart.x, y: pStart.y };
    for (let i = 1; i < n; i++) {
      const chord = subVec(samples[i].pos, samples[i - 1].pos);
      const chordLen = lenVec(chord);
      const stepLen = chordLen > 1e-9 ? chordLen : stepLens[i];
      const dir =
        chordLen > 1e-9
          ? normVec(chord)
          : normVec(addVec(samples[i - 1].tangent, samples[i].tangent));
      const avgAngle = 0.5 * (theta[i - 1] + theta[i]);
      const swayedDir = rotVec(dir, avgAngle);
      integrated[i] = addVec(integrated[i - 1], scaleVec(swayedDir, stepLen));
    }

    // Align integrated tip cleanly to pEnd using similarity transform when chord > 1e-3
    // and ratio is well-conditioned, plus linear residual closure so endpoints stay pinned < 1e-12 mm.
    const pureChord = subVec(pEnd, pStart);
    const intChord = subVec(integrated[n - 1], pStart);
    const pureLen = lenVec(pureChord);
    const intLen = lenVec(intChord);

    if (
      pureLen > 1e-3 &&
      intLen > 1e-3 &&
      intLen > pureLen * 0.25 &&
      intLen < pureLen * 4
    ) {
      const rotAngle =
        Math.atan2(pureChord.y, pureChord.x) - Math.atan2(intChord.y, intChord.x);
      const scaleRatio = pureLen / intLen;
      for (let i = 1; i < n; i++) {
        const rel = subVec(integrated[i], pStart);
        integrated[i] = addVec(pStart, scaleVec(rotVec(rel, rotAngle), scaleRatio));
      }
    }

    const endErr = subVec(integrated[n - 1], pEnd);
    let sAcc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) sAcc += stepLens[i];
      const uFrac = totalS > 1e-9 ? sAcc / totalS : i / (n - 1);
      integrated[i] = subVec(integrated[i], scaleVec(endErr, uFrac));
    }
    integrated[0] = { x: pStart.x, y: pStart.y };
    integrated[n - 1] = { x: pEnd.x, y: pEnd.y };

    basePositions = integrated;
    baseNormals = new Array(n);
    for (let i = 0; i < n; i++) {
      const d =
        i === 0
          ? subVec(basePositions[1], basePositions[0])
          : i === n - 1
            ? subVec(basePositions[n - 1], basePositions[n - 2])
            : subVec(basePositions[i + 1], basePositions[i - 1]);
      const t = lenVec(d) > 1e-9 ? normVec(d) : samples[i].tangent;
      baseNormals[i] = perpLeft(t);
    }
  } else {
    basePositions = samples.map((s) => ({ x: s.pos.x, y: s.pos.y }));
    baseNormals = samples.map((s) => ({ x: s.normal.x, y: s.normal.y }));
  }

  // Step 2: Normal-offset fBm displacement + sharp triangular jaggedness
  const nFreq = Number.isFinite(cfg.normalFreq) ? cfg.normalFreq : 0.25;
  const jDensity = Number.isFinite(cfg.jagDensity)
    ? Math.max(0.01, cfg.jagDensity)
    : 0.8;

  const deformedPos: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      deformedPos[i] = { x: pStart.x, y: pStart.y };
      continue;
    }
    if (i === n - 1) {
      deformedPos[i] = { x: pEnd.x, y: pEnd.y };
      continue;
    }

    let offsetMm = 0;
    const w = win[i];
    if (hasNormal) {
      offsetMm += cfg.normalAmpMm * w * fbm1D(samples[i].s * nFreq, seedNorm, 3);
    }
    if (hasJag) {
      const phase = samples[i].s * jDensity;
      const toothIndex = Math.floor(phase + 0.5);
      const jitter = 0.72 + 0.28 * valueNoise1D(toothIndex * 0.73, seedJag);
      offsetMm += cfg.jagAmpMm * w * jitter * triangleWave(phase);
    }
    deformedPos[i] = addVec(basePositions[i], scaleVec(baseNormals[i], offsetMm));
  }

  // Linear endpoint closure & exact endpoint pinning
  const residual = subVec(deformedPos[n - 1], pEnd);
  if (lenVec(residual) > 0) {
    for (let i = 1; i < n - 1; i++) {
      deformedPos[i] = subVec(deformedPos[i], scaleVec(residual, samples[i].u));
    }
  }
  deformedPos[0] = { x: pStart.x, y: pStart.y };
  deformedPos[n - 1] = { x: pEnd.x, y: pEnd.y };

  // Step 3: Recompute arc lengths, tangents, normals, and curvatures on deformed polyline
  const cumS: number[] = new Array(n);
  cumS[0] = 0;
  for (let i = 1; i < n; i++) {
    cumS[i] = cumS[i - 1] + distVec(deformedPos[i - 1], deformedPos[i]);
  }
  const totalLen = cumS[n - 1];

  const tangents: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const delta =
      i === 0
        ? subVec(deformedPos[1], deformedPos[0])
        : i === n - 1
          ? subVec(deformedPos[n - 1], deformedPos[n - 2])
          : subVec(deformedPos[i + 1], deformedPos[i - 1]);
    tangents[i] = lenVec(delta) > 1e-9 ? normVec(delta) : normVec(samples[i].tangent);
  }

  const curvatures: number[] = new Array(n).fill(0);
  if (n >= 3) {
    for (let i = 1; i < n - 1; i++) {
      curvatures[i] = mengerCurvature(
        deformedPos[i - 1],
        deformedPos[i],
        deformedPos[i + 1],
      );
    }
    curvatures[0] = curvatures[1];
    curvatures[n - 1] = curvatures[n - 2];
  }

  const out: SpineSample[] = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = {
      s: cumS[i],
      u: totalLen > 1e-9 ? cumS[i] / totalLen : i / (n - 1),
      pos: deformedPos[i],
      tangent: tangents[i],
      normal: perpLeft(tangents[i]),
      curvature: curvatures[i],
    };
  }
  return out;
}
