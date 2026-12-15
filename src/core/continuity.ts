import type { Continuity, CubicBezier, SpineSample, Vec2 } from './types';
import {
  addVec,
  crossVec,
  distVec,
  dotVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  lenVec,
  lerpVec,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
} from './geometry';

const HANDLE_EPS = 1e-4;

function outgoingTangent(seg: CubicBezier): Vec2 {
  const d1 = subVec(seg.p3, seg.p2);
  if (lenVec(d1) > 1e-9) return normVec(d1);
  const dEnd = evalCubicDeriv1(seg, 0.999);
  if (lenVec(dEnd) > 1e-9) return normVec(dEnd);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-9) return normVec(chord);
  return { x: 1, y: 0 };
}

function incomingTangent(seg: CubicBezier): Vec2 {
  const d1 = subVec(seg.p1, seg.p0);
  if (lenVec(d1) > 1e-9) return normVec(d1);
  const dStart = evalCubicDeriv1(seg, 0.001);
  if (lenVec(dStart) > 1e-9) return normVec(dStart);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-9) return normVec(chord);
  return { x: 1, y: 0 };
}

function cloneSeg(seg: CubicBezier): CubicBezier {
  return {
    p0: { x: seg.p0.x, y: seg.p0.y },
    p1: { x: seg.p1.x, y: seg.p1.y },
    p2: { x: seg.p2.x, y: seg.p2.y },
    p3: { x: seg.p3.x, y: seg.p3.y },
  };
}

export function enforceChainContinuity(
  prev: CubicBezier,
  next: CubicBezier,
  level: Continuity,
  handleRatio?: number,
): CubicBezier {
  const out = cloneSeg(next);
  out.p0 = { x: prev.p3.x, y: prev.p3.y };

  if (level === 'G0') {
    return out;
  }

  const tOut = outgoingTangent(prev);
  const prevHandleLen = distVec(prev.p3, prev.p2);
  const nextChordLen = distVec(next.p3, prev.p3);
  const nextOrigHandleLen = distVec(next.p1, next.p0);
  const nextEndHandleLen = distVec(next.p2, next.p3);
  const isCollapsedNext =
    nextChordLen < 1e-7 && nextOrigHandleLen < 1e-7 && nextEndHandleLen < 1e-7;

  const fallbackLen = Math.max(
    HANDLE_EPS,
    nextOrigHandleLen > 1e-6
      ? nextOrigHandleLen
      : nextChordLen > 1e-6
        ? nextChordLen / 3
        : prevHandleLen > 1e-6
          ? prevHandleLen
          : 1,
  );

  if (level === 'C1') {
    const velVec = subVec(prev.p3, prev.p2);
    if (lenVec(velVec) > 1e-9) {
      out.p1 = addVec(prev.p3, velVec);
    } else {
      out.p1 = addVec(prev.p3, scaleVec(tOut, HANDLE_EPS));
    }
    return out;
  }

  const hasExplicitRatio =
    handleRatio !== undefined && Number.isFinite(handleRatio);
  let len1 = hasExplicitRatio
    ? Math.max(
        HANDLE_EPS,
        (prevHandleLen > 1e-6 ? prevHandleLen : fallbackLen) *
          Math.max(1e-3, handleRatio),
      )
    : isCollapsedNext
      ? HANDLE_EPS
      : Math.max(
          HANDLE_EPS,
          nextOrigHandleLen > 1e-6 ? nextOrigHandleLen : fallbackLen,
        );

  out.p1 = addVec(out.p0, scaleVec(tOut, len1));

  if (level === 'G1') {
    return out;
  }

  // 'G2': match exact signed curvature kappa_next(0) === kappa_prev(1)
  // Using cubic endpoint formula:
  // kappa(0) = (2 / 3) * (d1 x (p2 - p1)) / |d1|^3
  // => lateral offset along perpLeft(tOut) = 1.5 * kappaPrev * |d1|^2
  const rawKappa = evalCubicCurvature(prev, 1);
  const kappaPrev = Number.isFinite(rawKappa) ? rawKappa : 0;
  const nOut = perpLeft(tOut);

  if (isCollapsedNext) {
    const safeLat = Math.max(
      -HANDLE_EPS,
      Math.min(HANDLE_EPS, 1.5 * kappaPrev * len1 * len1),
    );
    out.p2 = addVec(out.p1, scaleVec(nOut, Number.isFinite(safeLat) ? safeLat : 0));
    return out;
  }

  let lat = 1.5 * kappaPrev * len1 * len1;
  const refScale = Math.max(nextChordLen, len1, 1);
  const maxSafeLat = Math.max(1e4, 50 * refScale);

  // Only intervene on pathological singular-cusp curvatures or non-finite values,
  // preserving exact algebraic G2 curvature (|deltaKappa| < 1e-10) on all normal curves.
  if (!Number.isFinite(lat)) {
    lat = 0;
  } else if (Math.abs(lat) > maxSafeLat) {
    if (!hasExplicitRatio && Math.abs(kappaPrev) > 1e-12) {
      // Shrink len1 quadratically so exact G2 is still satisfied within safe bounds
      const maxLen1 = Math.sqrt(maxSafeLat / (1.5 * Math.abs(kappaPrev)));
      len1 = Math.max(HANDLE_EPS, Math.min(len1, maxLen1));
      out.p1 = addVec(out.p0, scaleVec(tOut, len1));
      lat = 1.5 * kappaPrev * len1 * len1;
    }
    if (Math.abs(lat) > maxSafeLat) {
      lat = Math.sign(lat) * maxSafeLat;
    }
  }

  const rawAlong = dotVec(subVec(next.p2, out.p1), tOut);
  const along = Number.isFinite(rawAlong) ? rawAlong : 0;
  out.p2 = addVec(out.p1, addVec(scaleVec(tOut, along), scaleVec(nOut, lat)));
  return out;
}

export function attachBranchFromStation(
  station: SpineSample,
  targetEnd: Vec2,
  level: Continuity,
  branchAngleRad?: number,
  handleScale = 0.38,
): CubicBezier {
  const p0: Vec2 = { x: station.pos.x, y: station.pos.y };
  const p3: Vec2 = { x: targetEnd.x, y: targetEnd.y };
  const chord = subVec(p3, p0);
  const dist = lenVec(chord);

  if (dist < 1e-7) {
    return { p0, p1: { ...p0 }, p2: { ...p3 }, p3 };
  }

  const hs = Number.isFinite(handleScale) ? Math.max(0.05, handleScale) : 0.38;
  const h = Math.max(HANDLE_EPS, dist * hs);
  const tStation = normVec(station.tangent);
  const chordDir = normVec(chord);

  if (level === 'G0') {
    const dir0 =
      branchAngleRad !== undefined && Number.isFinite(branchAngleRad)
        ? rotVec(tStation, branchAngleRad)
        : chordDir;
    const p1 = addVec(p0, scaleVec(dir0, h));
    const toEnd = subVec(p3, p1);
    const dirEnd = lenVec(toEnd) > 1e-9 ? normVec(toEnd) : chordDir;
    const p2 = subVec(p3, scaleVec(dirEnd, h));
    return { p0, p1, p2, p3 };
  }

  const p1 = addVec(p0, scaleVec(tStation, h));

  if (level === 'G1' || level === 'C1') {
    const blended = lerpVec(tStation, chordDir, 0.72);
    const dirEnd = lenVec(blended) > 1e-9 ? normVec(blended) : chordDir;
    const p2 = subVec(p3, scaleVec(dirEnd, h));
    return { p0, p1, p2, p3 };
  }

  // 'G2': depart with exact tangent tStation and exact curvature station.curvature
  const nStation = perpLeft(tStation);
  const kappa = Number.isFinite(station.curvature) ? station.curvature : 0;
  const projAlong = dotVec(subVec(p3, p1), tStation);
  const along = Math.max(h * 0.2, projAlong * 0.55);
  const lat = 1.5 * kappa * h * h;
  const p2 = addVec(p1, addVec(scaleVec(tStation, along), scaleVec(nStation, lat)));
  return { p0, p1, p2, p3 };
}

export function computeCurvatureComb(
  samples: SpineSample[],
  scaleMm = 8,
): Array<{ base: Vec2; tip: Vec2; kappa: number }> {
  const scale = Number.isFinite(scaleMm) ? scaleMm : 8;
  return samples.map((sample) => {
    const base = { x: sample.pos.x, y: sample.pos.y };
    const kappa = Number.isFinite(sample.curvature) ? sample.curvature : 0;
    const tip = addVec(base, scaleVec(sample.normal, -kappa * scale));
    return { base, tip, kappa };
  });
}

export function measureJoinDelta(
  prev: CubicBezier,
  next: CubicBezier,
): {
  posGapMm: number;
  tangentAngleDeg: number;
  kappaIn: number;
  kappaOut: number;
  deltaKappa: number;
} {
  const posGapMm = distVec(prev.p3, next.p0);
  const tIn = outgoingTangent(prev);
  const tOut = incomingTangent(next);
  const sinAngle = Math.abs(crossVec(tIn, tOut));
  const cosAngle = dotVec(tIn, tOut);
  const tangentAngleDeg = (Math.atan2(sinAngle, cosAngle) * 180) / Math.PI;
  const kappaIn = evalCubicCurvature(prev, 1);
  const kappaOut = evalCubicCurvature(next, 0);
  const deltaKappa = kappaOut - kappaIn;
  return {
    posGapMm,
    tangentAngleDeg,
    kappaIn,
    kappaOut,
    deltaKappa,
  };
}
