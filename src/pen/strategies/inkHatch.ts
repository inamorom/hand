import {
  addVec,
  dotVec,
  ensureWinding,
  normVec,
  perpLeft,
  polygonSignedArea,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { hashSeed, mulberry32 } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { computeStrokeWidthMm } from '../dynamics';
import { generateRibbonStrategy } from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * S-Ink Hatch Strategy:
 * Pairs a crisp botanical ink contour with directional cross-contour micro-hatching
 * ticks biased toward shadowed sides and concave bends.
 */
export function generateInkHatchStrategy(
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
  const baseResult = generateRibbonStrategy(
    kinematics,
    params,
    inkColor,
    baseSeed
  );

  const contours: VectorContour[] = baseResult.contours.map((c) => ({
    ...c,
    role: 'contour',
  }));

  if (kinematics.length < 4) {
    return {
      contours,
      leftEdge: baseResult.leftEdge,
      rightEdge: baseResult.rightEdge,
      foldClamps: baseResult.foldClamps,
    };
  }

  const rng = mulberry32(baseSeed ^ 0x6c8e9cf5);
  const spacing = clamp(
    Number.isFinite(params.hatchSpacingMm) && params.hatchSpacingMm > 0
      ? params.hatchSpacingMm
      : 1.15,
    0.15,
    12.0
  );
  const maxLen = clamp(
    Number.isFinite(params.hatchLengthMm) && params.hatchLengthMm > 0
      ? params.hatchLengthMm
      : 2.4,
    0.2,
    24.0
  );
  const lightDir = normVec({ x: -0.65, y: 0.76 }); // Top-left botanical studio lighting
  const totalLen = kinematics[kinematics.length - 1].s;

  const hatchRings: Vec2[][] = [];
  const MAX_HATCH_TICKS = 900;
  let nextHatchS = Math.min(totalLen * 0.1, spacing * 0.9);
  let tickIndex = 0;

  for (let i = 1; i < kinematics.length - 1 && hatchRings.length < MAX_HATCH_TICKS; i++) {
    const k = kinematics[i];
    if (k.u < 0.04 || k.u > 0.95) continue;
    if (k.s < nextHatchS) continue;

    // Advance next station with rhythmic botanical spacing tightening into concave curves
    const localCurv = Math.abs(k.curvature);
    const densityBoost = 1 / (1 + Math.min(1.25, localCurv * 0.45));
    nextHatchS = k.s + spacing * densityBoost * (0.86 + rng() * 0.28);

    // Pick shadow side: away from top-left light, or concave inside curve
    const leftLight = dotVec(k.normal, lightDir);
    const curvBias = k.curvature * 0.35;
    const shadowSign = leftLight - curvBias > 0 ? -1 : 1;
    const shadeNormal = scaleVec(k.normal, shadowSign);

    const shadeStrength = clamp(
      0.4 +
        Math.max(0, -leftLight * shadowSign) * 0.46 +
        Math.min(0.32, localCurv * 0.22),
      0.26,
      1.0
    );

    const strokeW = computeStrokeWidthMm(k, params);
    const startOffset = strokeW * 0.38;
    // Rhythmic alternating primary + shorter intercalated secondary botanical shading ticks
    const isPrimary = tickIndex % 2 === 0;
    tickIndex++;
    const rhythmMul = isPrimary ? 0.88 + rng() * 0.24 : 0.54 + rng() * 0.22;
    const tickLen = maxLen * (0.42 + 0.58 * shadeStrength) * rhythmMul;

    // Coherent form-hugging cross-contour orientation: sweeps gracefully in stroke flow
    // and arches around the cylindrical cross-section instead of randomly flipping direction.
    const tangentLean = 0.42 + (rng() - 0.5) * 0.1;
    const baseDir = normVec(
      addVec(scaleVec(shadeNormal, 0.88), scaleVec(k.tangent, tangentLean))
    );
    // Arch bends coherently back along the tubular form (-k.tangent / wrapping toward shadow)
    const perp = perpLeft(baseDir);
    const wrapSign = dotVec(perp, k.tangent) <= 0 ? 1 : -1;
    const curvArchBoost = 1 + clamp(localCurv * 0.35, 0, 0.45);
    const curveBend =
      wrapSign * tickLen * (0.24 + rng() * 0.08) * curvArchBoost;

    const tickBaseW = clamp(strokeW * (isPrimary ? 0.36 : 0.28), 0.042, 0.14);
    const tickOrigin = addVec(k.pos, scaleVec(shadeNormal, startOffset));

    // 6-step smoothly curved form-hugging tapered botanical quill
    const steps = 6;
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    for (let st = 0; st <= steps; st++) {
      const t = st / steps;
      // Smooth cylindrical arch: rises quickly off contour then hugs form smoothly to fine tip
      const arch = t * t * (1.2 - 0.2 * t);
      const dArch = t * (2.4 - 0.6 * t);
      const spinePt = addVec(
        tickOrigin,
        addVec(
          scaleVec(baseDir, tickLen * t),
          scaleVec(perp, curveBend * arch)
        )
      );
      const localTangent = normVec(
        addVec(
          scaleVec(baseDir, tickLen),
          scaleVec(perp, curveBend * dArch)
        )
      );
      const localNormal = perpLeft(localTangent);
      const halfThick = tickBaseW * (1 - 0.91 * Math.pow(t, 0.82));
      leftPts.push(addVec(spinePt, scaleVec(localNormal, halfThick)));
      rightPts.push(subVec(spinePt, scaleVec(localNormal, halfThick)));
    }

    const tipPt = addVec(
      tickOrigin,
      addVec(
        scaleVec(baseDir, tickLen * 1.05),
        scaleVec(perp, curveBend * 1.08)
      )
    );
    const tickRing = ensureWinding(
      [...leftPts, tipPt, ...rightPts.reverse()],
      true
    );
    if (tickRing.length >= 3 && Math.abs(polygonSignedArea(tickRing)) >= 1e-5) {
      hatchRings.push(tickRing);
    }
  }

  if (hatchRings.length > 0) {
    contours.push({
      rings: hatchRings,
      fill: inkColor,
      opacity: 0.82,
      blendMode: params.blendMode,
      role: 'hatch',
    });
  }

  return {
    contours,
    leftEdge: baseResult.leftEdge,
    rightEdge: baseResult.rightEdge,
    foldClamps: baseResult.foldClamps,
  };
}
