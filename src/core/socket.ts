import type {
  Continuity,
  CubicBezier,
  HeightClass,
  SocketFrame,
  Vec2,
} from './types';
import {
  addVec,
  crossVec,
  dotVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  hobbyVelocity,
  lenVec,
  lerpVec,
  normVec,
  perpLeft,
  scaleVec,
  subVec,
} from './geometry';

const INV_PHI = (Math.sqrt(5) - 1) / 2;
const INV_PHI2 = (3 - Math.sqrt(5)) / 2;

export function createSocket(
  pos: Vec2,
  tangent: Vec2,
  heightClass: HeightClass = 'free',
  continuity: Continuity = 'G1',
  curvature = 0,
): SocketFrame {
  return {
    pos: { x: pos.x, y: pos.y },
    tangent: normVec(tangent),
    curvature: Number.isFinite(curvature) ? curvature : 0,
    heightClass,
    continuity,
  };
}

export function connectSockets(
  exit: SocketFrame,
  entry: SocketFrame,
  continuity?: Continuity,
  archBiasMm = 0,
): CubicBezier {
  const level: Continuity =
    continuity ?? exit.continuity ?? entry.continuity ?? 'G1';

  const p0: Vec2 = { x: exit.pos.x, y: exit.pos.y };
  const p3: Vec2 = { x: entry.pos.x, y: entry.pos.y };
  const chord = subVec(p3, p0);
  const dist = lenVec(chord);
  const t0 = normVec(exit.tangent);
  const t1 = normVec(entry.tangent);
  const chordDir = dist > 1e-9 ? normVec(chord) : t0;
  const nChord = perpLeft(chordDir);
  const bias = Number.isFinite(archBiasMm) ? archBiasMm : 0;

  if (dist < 1e-7) {
    return { p0, p1: { ...p0 }, p2: { ...p3 }, p3 };
  }

  if (level === 'G0') {
    const p1 = addVec(lerpVec(p0, p3, 1 / 3), scaleVec(nChord, bias));
    const p2 = addVec(lerpVec(p0, p3, 2 / 3), scaleVec(nChord, bias));
    return { p0, p1, p2, p3 };
  }

  const baseH = Math.max(1e-3, dist * 0.38 + Math.max(0, bias) * 0.35);
  const p1 = addVec(p0, scaleVec(t0, baseH));

  if (level === 'G1' || level === 'C1') {
    const p2 = subVec(p3, scaleVec(t1, baseH));
    return { p0, p1, p2, p3 };
  }

  // 'G2': guarantee exact curvature match kappa(0) === exit.curvature at exit socket,
  // while simultaneously satisfying G1 entry tangent along t1 whenever geometry permits.
  const kappa0 = Number.isFinite(exit.curvature) ? exit.curvature : 0;
  const n0 = perpLeft(t0);
  const latTarget = 1.5 * kappa0 * baseH * baseH;
  const denom = dotVec(t1, n0);

  if (Math.abs(denom) > 0.15) {
    const h1 = (dotVec(subVec(p3, p0), n0) - latTarget) / denom;
    const maxRef = Math.max(dist, 1);
    if (h1 >= 0.05 * maxRef && h1 <= 1.5 * maxRef) {
      const p2 = subVec(p3, scaleVec(t1, h1));
      return { p0, p1, p2, p3 };
    }
  }

  // Fallback preserving forward projection toward nominal G1 entry handle while pinning exact G2 lateral offset
  const nominalP2 = subVec(p3, scaleVec(t1, baseH));
  const along = dotVec(subVec(nominalP2, p1), t0);
  const p2 = addVec(p1, addVec(scaleVec(t0, along), scaleVec(n0, latTarget)));
  return { p0, p1, p2, p3 };
}

/**
 * Discrete Minimum Variation Curve (MVC) energy approximating
 * int_0^L (kappa'(s))^2 ds = sum_i (kappa_{i+1} - kappa_i)^2 / ds_i,
 * augmented with smooth protection against degenerate cusps / looping blowups.
 */
function cubicFairingEnergy(
  seg: CubicBezier,
  chordDist: number,
  steps = 20,
): number {
  const dt = 1 / steps;
  let prevK = evalCubicCurvature(seg, 0);
  const d0 = evalCubicDeriv1(seg, 0);
  let prevSpd = lenVec(d0);
  if (!Number.isFinite(prevK) || !Number.isFinite(prevSpd)) return 1e18;

  let minSpd = prevSpd;
  let totalS = 0;
  let energy = 0;

  for (let i = 1; i <= steps; i++) {
    const t = i * dt;
    const k = evalCubicCurvature(seg, t);
    const d1 = evalCubicDeriv1(seg, t);
    const spd = lenVec(d1);
    if (!Number.isFinite(k) || !Number.isFinite(spd)) return 1e18;

    if (spd < minSpd) minSpd = spd;
    const ds = 0.5 * (prevSpd + spd) * dt;
    if (ds <= 1e-9) return 1e18;
    totalS += ds;

    const dk = k - prevK;
    energy += (dk * dk) / ds;

    prevK = k;
    prevSpd = spd;
  }

  const spdFloor = Math.max(1e-4, 0.08 * chordDist);
  if (minSpd < spdFloor) {
    const deficit = (spdFloor - minSpd) / spdFloor;
    energy += (1e4 * deficit * deficit) / Math.max(1e-3, chordDist);
  }
  const maxArc = Math.max(4 * chordDist, chordDist + 20);
  if (totalS > maxArc) {
    const excess = (totalS - maxArc) / Math.max(1, chordDist);
    energy += 1e3 * excess * excess;
  }

  return Number.isFinite(energy) ? energy : 1e18;
}

function goldenMinimize(
  fn: (x: number) => number,
  lo: number,
  hi: number,
  iters = 14,
): { x: number; val: number } {
  let a = lo;
  let b = hi;
  if (b <= a + 1e-9) {
    const mid = 0.5 * (a + b);
    return { x: mid, val: fn(mid) };
  }
  let x1 = a + INV_PHI2 * (b - a);
  let x2 = a + INV_PHI * (b - a);
  let f1 = fn(x1);
  let f2 = fn(x2);

  for (let i = 0; i < iters; i++) {
    if (f1 <= f2) {
      b = x2;
      x2 = x1;
      f2 = f1;
      x1 = a + INV_PHI2 * (b - a);
      f1 = fn(x1);
    } else {
      a = x1;
      x1 = x2;
      f1 = f2;
      x2 = a + INV_PHI * (b - a);
      f2 = fn(x2);
    }
  }
  return f1 <= f2 ? { x: x1, val: f1 } : { x: x2, val: f2 };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Connect two sockets with a fair minimal-energy cubic Bézier bridge:
 * tunes cubic handle fractions via Golden-section & coordinate minimization of
 * discrete integrated curvature-derivative energy `int (kappa'(s))^2 ds`
 * while strictly preserving exit/entry tangents and exact exit G2 curvature
 * when requested.
 */
export function connectSocketsFair(
  exit: SocketFrame,
  entry: SocketFrame,
  continuity?: Continuity,
  archBiasMm = 0,
): CubicBezier {
  const level: Continuity =
    continuity ?? exit.continuity ?? entry.continuity ?? 'G1';

  const p0: Vec2 = { x: exit.pos.x, y: exit.pos.y };
  const p3: Vec2 = { x: entry.pos.x, y: entry.pos.y };
  const chord = subVec(p3, p0);
  const dist = lenVec(chord);
  const bias = Number.isFinite(archBiasMm) ? archBiasMm : 0;

  if (dist < 1e-6 || level === 'G0') {
    return connectSockets(exit, entry, level, bias);
  }

  const t0 = normVec(exit.tangent);
  const t1 = normVec(entry.tangent);
  const baseline = connectSockets(exit, entry, level, bias);
  const baselineEnergy = cubicFairingEnergy(baseline, dist);

  const aMin =
    bias > 0 ? Math.min(0.55, 0.08 + (bias * 0.35) / dist) : 0.08;
  const baseFrac = Math.max(aMin, 0.38 + (Math.max(0, bias) * 0.35) / dist);
  const aMax = Math.max(1.2, baseFrac * 1.35);

  if (level === 'G1' || level === 'C1') {
    const makeG1 = (a: number, b: number): CubicBezier => ({
      p0,
      p1: addVec(p0, scaleVec(t0, a * dist)),
      p2: subVec(p3, scaleVec(t1, b * dist)),
      p3,
    });

    // Analytic Hobby velocity warm start alongside nominal seed
    const theta0 = Math.atan2(crossVec(chord, t0), dotVec(chord, t0));
    const phi1 = Math.atan2(crossVec(t1, chord), dotVec(t1, chord));
    const aHobby = clamp(hobbyVelocity(theta0, phi1), aMin, aMax);
    const bHobby = clamp(hobbyVelocity(phi1, theta0), aMin, aMax);

    const seeds: Array<[number, number]> = [
      [clamp(baseFrac, aMin, aMax), clamp(baseFrac, aMin, aMax)],
      [aHobby, bHobby],
      [clamp(0.33, aMin, aMax), clamp(0.33, aMin, aMax)],
      [clamp(0.55, aMin, aMax), clamp(0.55, aMin, aMax)],
    ];

    let bestA = seeds[0][0];
    let bestB = seeds[0][1];
    let bestVal = cubicFairingEnergy(makeG1(bestA, bestB), dist);
    for (let i = 1; i < seeds.length; i++) {
      const [sa, sb] = seeds[i];
      const val = cubicFairingEnergy(makeG1(sa, sb), dist);
      if (val < bestVal) {
        bestA = sa;
        bestB = sb;
        bestVal = val;
      }
    }

    // 3 cycles of alternating coordinate + diagonal Golden-section search
    for (let cycle = 0; cycle < 3; cycle++) {
      const optA = goldenMinimize(
        (a) => cubicFairingEnergy(makeG1(a, bestB), dist),
        aMin,
        aMax,
        14,
      );
      if (optA.val < bestVal) {
        bestA = optA.x;
        bestVal = optA.val;
      }

      const optB = goldenMinimize(
        (b) => cubicFairingEnergy(makeG1(bestA, b), dist),
        aMin,
        aMax,
        14,
      );
      if (optB.val < bestVal) {
        bestB = optB.x;
        bestVal = optB.val;
      }

      const optS = goldenMinimize(
        (s) =>
          cubicFairingEnergy(
            makeG1(clamp(bestA * s, aMin, aMax), clamp(bestB * s, aMin, aMax)),
            dist,
          ),
        0.5,
        1.8,
        12,
      );
      if (optS.val < bestVal) {
        bestA = clamp(bestA * optS.x, aMin, aMax);
        bestB = clamp(bestB * optS.x, aMin, aMax);
        bestVal = optS.val;
      }
    }

    return bestVal <= baselineEnergy ? makeG1(bestA, bestB) : baseline;
  }

  // 'G2': preserve exact exit G1 + exit G2 curvature, and exact entry G1 whenever geometry permits.
  const kappa0 = Number.isFinite(exit.curvature) ? exit.curvature : 0;
  const n0 = perpLeft(t0);
  const deltaN = dotVec(chord, n0);
  const denom = dotVec(t1, n0);
  const h1Min = 0.05 * dist;
  const h1Max = 1.5 * dist;

  // Regime A: Non-parallel entry tangent -> exact 1D manifold of exit-G2 + entry-G1 cubics
  if (Math.abs(denom) > 1e-6) {
    const loY = denom > 0 ? h1Min * denom : h1Max * denom;
    const hiY = denom > 0 ? h1Max * denom : h1Min * denom;
    let fLo = aMin;
    let fHi = aMax;
    let feasible = true;

    if (Math.abs(kappa0) < 1e-12) {
      feasible = deltaN >= loY && deltaN <= hiY;
    } else {
      const bound1 = (deltaN - hiY) / (1.5 * kappa0);
      const bound2 = (deltaN - loY) / (1.5 * kappa0);
      const sqMin = Math.min(bound1, bound2);
      const sqMax = Math.max(bound1, bound2);
      if (sqMax <= 0) {
        feasible = false;
      } else {
        const aLoRaw = sqMin > 0 ? Math.sqrt(sqMin) / dist : 0;
        const aHiRaw = Math.sqrt(sqMax) / dist;
        fLo = Math.max(aMin, aLoRaw);
        fHi = Math.min(aMax, aHiRaw);
        feasible = fHi >= fLo + 1e-6;
      }
    }

    if (feasible) {
      const makeG2Exact = (a: number): CubicBezier => {
        const h0 = a * dist;
        const h1 = (deltaN - 1.5 * kappa0 * h0 * h0) / denom;
        return {
          p0,
          p1: addVec(p0, scaleVec(t0, h0)),
          p2: subVec(p3, scaleVec(t1, h1)),
          p3,
        };
      };

      // Coarse scan across feasible interval (plus baseline aBase if feasible)
      const scanN = 16;
      let bestScanA = fLo;
      let bestScanVal = cubicFairingEnergy(makeG2Exact(fLo), dist);
      for (let i = 1; i <= scanN; i++) {
        const candA = fLo + ((fHi - fLo) * i) / scanN;
        const val = cubicFairingEnergy(makeG2Exact(candA), dist);
        if (val < bestScanVal) {
          bestScanVal = val;
          bestScanA = candA;
        }
      }
      if (baseFrac >= fLo && baseFrac <= fHi) {
        const val = cubicFairingEnergy(makeG2Exact(baseFrac), dist);
        if (val < bestScanVal) {
          bestScanVal = val;
          bestScanA = baseFrac;
        }
      }

      const step = (fHi - fLo) / scanN;
      const bLo = Math.max(fLo, bestScanA - step);
      const bHi = Math.min(fHi, bestScanA + step);
      const refined = goldenMinimize(
        (a) => cubicFairingEnergy(makeG2Exact(a), dist),
        bLo,
        bHi,
        16,
      );
      const fullOpt = goldenMinimize(
        (a) => cubicFairingEnergy(makeG2Exact(a), dist),
        fLo,
        fHi,
        16,
      );

      let chosenA = bestScanA;
      let chosenVal = bestScanVal;
      if (refined.val < chosenVal) {
        chosenA = refined.x;
        chosenVal = refined.val;
      }
      if (fullOpt.val < chosenVal) {
        chosenA = fullOpt.x;
        chosenVal = fullOpt.val;
      }
      return makeG2Exact(chosenA);
    }
  }

  // Regime B: Parallel tangents where exact exit-G2 + entry-G1 is achievable
  if (Math.abs(denom) <= 1e-6) {
    if (Math.abs(kappa0) <= 1e-12 && Math.abs(deltaN) <= 1e-6 * dist) {
      const straight: CubicBezier = {
        p0,
        p1: lerpVec(p0, p3, 1 / 3),
        p2: lerpVec(p0, p3, 2 / 3),
        p3,
      };
      return straight;
    }
    if (Math.abs(kappa0) > 1e-12) {
      const h0Sq = deltaN / (1.5 * kappa0);
      if (h0Sq > 0) {
        const h0Exact = Math.sqrt(h0Sq);
        if (h0Exact >= aMin * dist && h0Exact <= aMax * dist) {
          const p1Fixed = addVec(p0, scaleVec(t0, h0Exact));
          const makeParallelG2 = (b: number): CubicBezier => ({
            p0,
            p1: p1Fixed,
            p2: subVec(p3, scaleVec(t1, b * dist)),
            p3,
          });
          const optB = goldenMinimize(
            (b) => cubicFairingEnergy(makeParallelG2(b), dist),
            0.06,
            1.25,
            16,
          );
          return makeParallelG2(optB.x);
        }
      }
    }
  }

  // Regime C: no single cubic leaves with this curvature AND arrives in the entry direction.
  // The old fallback kept the curvature and gave up the direction of arrival without a word:
  // one bridge in four arrived with a visible corner. A corner is seen, a jump of curvature
  // hardly: so here the bridge goes back to G1 (both directions exact), and whoever needs to
  // know asks `achievedBridgeContinuity`.
  return connectSocketsFair(exit, entry, 'G1', archBiasMm);
}

/**
 * The continuity a bridge really has at its two ends, measured on the curve:
 * `G2` when it leaves in the exit direction with the exit curvature and arrives
 * in the entry direction, `G1` when only the two directions hold, `G0` when it
 * turns a corner at one end. For whoever asked for `G2` and wants to say what
 * was obtained instead of what was asked.
 */
export function achievedBridgeContinuity(
  curve: CubicBezier,
  exit: SocketFrame,
  entry: SocketFrame,
  angleTolRad = 1e-3,
  curvatureTol = 1e-4,
): 'G0' | 'G1' | 'G2' {
  const turn = (a: Vec2, b: Vec2): number => {
    if (lenVec(a) < 1e-12 || lenVec(b) < 1e-12) return 0;
    return Math.abs(Math.atan2(crossVec(a, b), dotVec(a, b)));
  };
  const leaves = lenVec(subVec(curve.p1, curve.p0)) > 1e-9 ? subVec(curve.p1, curve.p0) : subVec(curve.p2, curve.p0);
  const arrives = lenVec(subVec(curve.p3, curve.p2)) > 1e-9 ? subVec(curve.p3, curve.p2) : subVec(curve.p3, curve.p1);
  if (turn(leaves, exit.tangent) > angleTolRad || turn(arrives, entry.tangent) > angleTolRad) return 'G0';
  const h0 = lenVec(subVec(curve.p1, curve.p0));
  if (h0 < 1e-9) return 'G1';
  const kappa0 = ((2 / 3) * crossVec(subVec(curve.p1, curve.p0), subVec(curve.p2, curve.p1))) / (h0 * h0 * h0);
  const asked = Number.isFinite(exit.curvature) ? exit.curvature : 0;
  return Math.abs(kappa0 - asked) <= curvatureTol ? 'G2' : 'G1';
}
