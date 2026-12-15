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
  const spacing = Math.max(0.35, params.hatchSpacingMm || 1.15);
  const maxLen = Math.max(0.5, params.hatchLengthMm || 2.4);
  const lightDir = normVec({ x: -0.65, y: 0.76 }); // Top-left botanical studio lighting
  const totalLen = kinematics[kinematics.length - 1].s;

  const hatchRings: Vec2[][] = [];
  let nextHatchS = Math.min(totalLen * 0.12, spacing * 1.1);

  for (let i = 1; i < kinematics.length - 1; i++) {
    const k = kinematics[i];
    if (k.u < 0.05 || k.u > 0.94) continue;
    if (k.s < nextHatchS) continue;

    // Advance next station with slight organic rhythm variation
    const localCurv = Math.abs(k.curvature);
    const densityBoost = 1 / (1 + Math.min(1.2, localCurv * 0.45));
    nextHatchS = k.s + spacing * densityBoost * (0.82 + rng() * 0.36);

    // Pick shadow side: away from top-left light, or concave inside curve
    const leftLight = dotVec(k.normal, lightDir);
    const curvBias = k.curvature * 0.35;
    const shadowSign = leftLight - curvBias > 0 ? -1 : 1;
    const shadeNormal = scaleVec(k.normal, shadowSign);

    const shadeStrength = clamp(
      0.38 +
        Math.max(0, -leftLight * shadowSign) * 0.48 +
        Math.min(0.35, localCurv * 0.22),
      0.25,
      1.0
    );

    const strokeW = computeStrokeWidthMm(k, params);
    const startOffset = strokeW * 0.42;
    const tickLen = maxLen * (0.38 + 0.62 * shadeStrength) * (0.72 + rng() * 0.48);

    // Cross-contour tick leaves at ~62 deg relative to forward tangent
    const sweepSign = rng() > 0.15 ? 1 : -1;
    const tangentLean = 0.36 + (rng() - 0.5) * 0.18;
    const baseDir = normVec(
      addVec(
        scaleVec(shadeNormal, 0.9),
        scaleVec(k.tangent, sweepSign * tangentLean)
      )
    );
    const bendDir = perpLeft(baseDir);
    const curveBend = (rng() > 0.5 ? 1 : -1) * tickLen * 0.12;

    const tickBaseW = clamp(strokeW * 0.34, 0.045, 0.11);
    const tickOrigin = addVec(k.pos, scaleVec(shadeNormal, startOffset));

    // 4-step gently curved tapered hatch quill
    const steps = 4;
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    for (let st = 0; st <= steps; st++) {
      const t = st / steps;
      const spinePt = addVec(
        tickOrigin,
        addVec(
          scaleVec(baseDir, tickLen * t),
          scaleVec(bendDir, curveBend * t * t)
        )
      );
      const localTangent = normVec(
        addVec(
          scaleVec(baseDir, tickLen),
          scaleVec(bendDir, 2 * curveBend * t)
        )
      );
      const localNormal = perpLeft(localTangent);
      const halfThick = tickBaseW * (1 - 0.88 * Math.pow(t, 0.85));
      leftPts.push(addVec(spinePt, scaleVec(localNormal, halfThick)));
      rightPts.push(subVec(spinePt, scaleVec(localNormal, halfThick)));
    }

    const tipPt = addVec(
      tickOrigin,
      addVec(
        scaleVec(baseDir, tickLen * 1.06),
        scaleVec(bendDir, curveBend * 1.1)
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
      opacity: 0.78,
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
