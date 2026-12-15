import { addVec, normVec, perpLeft, scaleVec, subVec } from '../../core/geometry';
import { fbm1D, hashSeed, mulberry32 } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { generateRibbonStrategy } from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function buildPerturbedPassKinematics(
  base: KinematicsSample[],
  jitterMm: number,
  passSeed: number,
  isPrimary: boolean
): KinematicsSample[] {
  const n = base.length;
  if (n === 0) return [];
  if (isPrimary) {
    return base.map((k) => ({ ...k }));
  }

  const rng = mulberry32(passSeed);
  const safeJitter = clamp(Number.isFinite(jitterMm) ? jitterMm : 0.48, 0, 6.0);
  const freqScale = 0.065 + rng() * 0.055;
  const globalBias = (rng() - 0.5) * safeJitter * 0.45;
  const overshootStart = clamp((rng() - 0.25) * safeJitter * 1.4, -2, 6.5);
  const overshootEnd = clamp((rng() - 0.25) * safeJitter * 1.4, -2, 6.5);
  const phaseShift = rng() * 17;

  const displacedPos: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = base[i];
    if (safeJitter <= 1e-6) {
      displacedPos[i] = { x: k.pos.x, y: k.pos.y };
      continue;
    }
    const u = k.u;
    const env = 0.3 + 0.7 * Math.sin(u * Math.PI);
    const wave =
      fbm1D(k.s * freqScale + phaseShift, passSeed ^ 0x41c64e6d, 2) *
      safeJitter *
      1.15;
    const offset = (globalBias + wave) * env;

    // Subtle longitudinal gesture overshoot near start & exit
    const tangentShift =
      (1 - u) * -Math.max(0, overshootStart) + u * Math.max(0, overshootEnd);

    displacedPos[i] = addVec(
      addVec(k.pos, scaleVec(k.normal, offset)),
      scaleVec(k.tangent, tangentShift * 0.45)
    );
  }

  const out: KinematicsSample[] = new Array(n);
  const speedMul = 0.88 + rng() * 0.32;
  const pressMul = 0.65 + rng() * 0.35;

  for (let i = 0; i < n; i++) {
    const prev = displacedPos[Math.max(0, i - 1)];
    const next = displacedPos[Math.min(n - 1, i + 1)];
    const diff = subVec(next, prev);
    const tangent =
      Math.hypot(diff.x, diff.y) > 1e-6 ? normVec(diff) : base[i].tangent;
    const normal = perpLeft(tangent);

    out[i] = {
      ...base[i],
      pos: displacedPos[i],
      tangent,
      normal,
      speed: clamp(base[i].speed * speedMul, 0.15, 2.0),
      pressure: clamp(base[i].pressure * pressMul, 0.06, 1.0),
    };
  }

  return out;
}

/**
 * S-Sketchy Multipass Strategy:
 * Layers multiple exploratory drafting passes with smooth low-frequency
 * wander, light pencil/pen opacity layering, and subtle gesture overshoots.
 */
export function generateSketchyMultipassStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string
): {
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  if (kinematics.length === 0) {
    return { contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const baseSeed = hashSeed(seed);
  const passCount = clamp(
    Math.round(Number.isFinite(params.passCount) ? params.passCount : 4),
    1,
    16
  );
  const jitterMm = clamp(
    Number.isFinite(params.passJitterMm) ? params.passJitterMm : 0.48,
    0,
    6.0
  );

  const contours: VectorContour[] = [];
  let primaryLeft: Vec2[] = [];
  let primaryRight: Vec2[] = [];
  const allFoldClamps: Vec2[] = [];

  for (let p = 0; p < passCount; p++) {
    const passSeed = baseSeed ^ ((p + 1) * 0x9e3779b1);
    const isPrimary = p === 0;
    const passKinematics = buildPerturbedPassKinematics(
      kinematics,
      jitterMm,
      passSeed,
      isPrimary
    );

    const widthScale = isPrimary
      ? 1.0
      : clamp(0.84 - Math.min(p, 8) * 0.05, 0.42, 0.88);
    const passParams: PenParams = {
      ...params,
      baseWidthMm: params.baseWidthMm * widthScale,
      minWidthMm: params.minWidthMm * widthScale,
      maxWidthMm: params.maxWidthMm * widthScale,
      capStyle: isPrimary ? params.capStyle : 'taper-flick',
    };

    const res = generateRibbonStrategy(
      passKinematics,
      passParams,
      inkColor,
      passSeed
    );

    if (isPrimary) {
      primaryLeft = res.leftEdge;
      primaryRight = res.rightEdge;
    }
    allFoldClamps.push(...res.foldClamps);

    const opacity = isPrimary
      ? 0.88
      : clamp(0.48 - Math.min(p - 1, 8) * 0.04, 0.16, 0.56);
    for (const c of res.contours) {
      contours.push({
        ...c,
        opacity,
        role: `pass-${p}`,
      });
    }
  }

  return {
    contours,
    leftEdge: primaryLeft,
    rightEdge: primaryRight,
    foldClamps: allFoldClamps,
  };
}
