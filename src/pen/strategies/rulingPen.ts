import {
  addVec,
  crossVec,
  ensureWinding,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { fbm1D, hashSeed, mulberry32 } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { getEnvelopeAzimuthDeltaRad } from '../dynamics';
import {
  buildDiscPolygon,
  buildRibbonPolygonsFromEdges,
  cleanUnionPolygons,
} from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalizeSignedAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function sawtoothWave(phase: number): number {
  const f = phase - Math.floor(phase); // [0, 1)
  // Asymmetric sawtooth: steady climb then sharp brass-scrape drop-off
  return (f < 0.76 ? f / 0.76 : (1 - f) / 0.24) * 2 - 1;
}

/**
 * Builds an elongated teardrop/elliptical ink splash droplet aligned along `throwDir`,
 * starting from `buildDiscPolygon` and warping into a crisp ballistic droplet silhouette.
 */
function buildSpatterTeardrop(
  center: Vec2,
  throwDir: Vec2,
  radiusMm: number,
  elongation: number
): Vec2[] {
  const unitDisc = buildDiscPolygon({ x: 0, y: 0 }, 1, 10);
  const dir = normVec(throwDir);
  const perp = perpLeft(dir);
  const rx = Math.max(0.035, radiusMm * elongation);
  const ry = Math.max(0.025, radiusMm);

  const pts: Vec2[] = new Array(unitDisc.length);
  for (let i = 0; i < unitDisc.length; i++) {
    const ux = unitDisc[i].x;
    const uy = unitDisc[i].y;
    // Ballistic teardrop: fuller leading nose (+dir), tapered trailing tail (-dir)
    const along = ux >= 0 ? ux * rx * 1.08 : ux * rx * 0.94;
    const widthScale = 1 + 0.26 * ux;
    const across = uy * ry * clamp(widthScale, 0.5, 1.32);
    pts[i] = {
      x: center.x + dir.x * along + perp.x * across,
      y: center.y + dir.y * along + perp.y * across,
    };
  }
  return ensureWinding(pts, true);
}

/**
 * Builds a near-stroke organic pooled splash blob (Regime A) detached off the
 * folded brass belly during a flick or tight snap turn.
 */
function buildPooledSplashBlob(
  center: Vec2,
  throwDir: Vec2,
  radiusMm: number,
  elongation: number,
  phaseA: number,
  phaseB: number
): Vec2[] {
  const segments = 12;
  const dir = normVec(throwDir);
  const perp = perpLeft(dir);
  const rx = Math.max(0.06, radiusMm * elongation);
  const ry = Math.max(0.055, radiusMm);
  const pts: Vec2[] = new Array(segments);
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const lobe =
      1 +
      0.14 * Math.cos(3 * theta + phaseA) +
      0.08 * Math.sin(4 * theta + phaseB);
    const along = Math.cos(theta) * rx * lobe;
    const across = Math.sin(theta) * ry * lobe;
    pts[i] = {
      x: center.x + dir.x * along + perp.x * across,
      y: center.y + dir.y * along + perp.y * across,
    };
  }
  return ensureWinding(pts, true);
}

/**
 * S-Ruling Pen (Folded-Brass Ruling / Kola Pen) Strategy:
 * - Dramatic cutting-edge (~minWidthMm) to broad-belly (~maxWidthMm) blade flips
 *   driven by stroke orientation, local curvature rock, and velocity shifts.
 * - Sharp asymmetric sawtooth dry chatter along brass scrape margins.
 * - Two deterministic tangential splatter regimes on curved flicks:
 *   (A) organic near-stroke pooled impact blobs, and
 *   (B) far-thrown pinpoint & elongated directional ballistic droplets.
 */
export function generateRulingPenStrategy(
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
  const n = kinematics.length;
  if (n === 0) {
    return { contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const minW = clamp(
    Number.isFinite(params.minWidthMm) && params.minWidthMm > 0 ? params.minWidthMm : 0.18,
    0.04,
    24
  );
  const maxW = clamp(
    Math.max(minW * 1.5, Number.isFinite(params.maxWidthMm) && params.maxWidthMm > 0 ? params.maxWidthMm : 4.5),
    minW * 1.5,
    48
  );

  if (n === 1) {
    const disc = buildDiscPolygon(kinematics[0].pos, Math.max(0.04, minW * 0.6));
    return {
      contours: [
        {
          rings: [disc],
          fill: inkColor,
          opacity: 1,
          blendMode: params.blendMode,
          role: 'ruling-pen',
        },
      ],
      leftEdge: [
        addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, minW * 0.6)),
      ],
      rightEdge: [
        subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, minW * 0.6)),
      ],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const bladeAngleRad =
    ((Number.isFinite(params.nibAngleDeg) ? params.nibAngleDeg : 28) * Math.PI) / 180;
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.42,
    0.08,
    20
  );
  const roughAmp = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.085,
    0,
    4.0
  );
  const spatterThreshold = clamp(
    Number.isFinite(params.spatterThreshold) ? params.spatterThreshold! : 0.22,
    0.01,
    4.0
  );
  const spatterDensity = clamp(
    Number.isFinite(params.spatterDensity) ? params.spatterDensity! : 0.78,
    0,
    5.0
  );
  const rawPressSens = Number.isFinite(params.pressureSensitivity)
    ? clamp(params.pressureSensitivity, 0, 4.0)
    : 0.68;

  // Precompute smoothed blade-flip drive along the stroke so flips snap dramatically yet cleanly
  const rawFlip = new Float64Array(n);
  const discCurv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const bladeDir = rotVec(
      { x: 1, y: 0 },
      bladeAngleRad + getEnvelopeAzimuthDeltaRad(k)
    );
    let kEff = k.curvature;
    if (i > 0 && i < n - 1) {
      const tPrev = kinematics[i - 1].tangent;
      const tNext = kinematics[i + 1].tangent;
      const dAng = normalizeSignedAngle(
        Math.atan2(tNext.y, tNext.x) - Math.atan2(tPrev.y, tPrev.x)
      );
      const ds = Math.max(1e-4, kinematics[i + 1].s - kinematics[i - 1].s);
      const kD = dAng / ds;
      if (Math.abs(kD) > Math.abs(kEff)) kEff = kD;
    }
    discCurv[i] = kEff;

    // Cross-product with cutting edge: 0 = razor cut along blade, 1 = broad lateral swoop
    const edgeCross = Math.abs(crossVec(bladeDir, k.tangent));
    // High curvature + velocity rocks the folded brass onto its broad ink-laden belly
    const curvRock = smoothstep(
      0.08,
      0.85,
      Math.abs(kEff) * (0.65 + 0.55 * k.speed)
    );
    const bladeRollNoise =
      0.16 * fbm1D(k.s * 0.14, baseSeed ^ 0x44556677, 2) * (0.65 + 0.35 * k.speed);
    const pressContrib =
      (k.pressure - 0.46) * 0.48 * Math.min(rawPressSens, 2.2);

    rawFlip[i] = clamp(
      edgeCross * 0.68 + curvRock * 0.46 + pressContrib + bladeRollNoise,
      0,
      1
    );
  }

  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const leftWidths = new Float64Array(n);
  const rightWidths = new Float64Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    centers[i] = k.pos;
    tangents[i] = k.tangent;
    normals[i] = k.normal;

    let flipSmooth = 0;
    let flipW = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      flipSmooth += rawFlip[idx] * wt;
      flipW += wt;
    }
    flipSmooth /= flipW;

    // Sharp snap from cutting edge (minW) to expressive broad blade slash (maxW)
    const snap = Math.pow(smoothstep(0.14, 0.84, flipSmooth), 0.92);
    let w = lerp(minW, maxW, snap);

    // Subtle sharp attack and cutting-edge flick exit
    if (k.u < 0.045) {
      w = lerp(minW * 0.95, w, smoothstep(0, 0.045, k.u));
    }
    if (params.capStyle === 'taper-flick' && k.u > 0.84) {
      w = lerp(w, minW * 0.72, smoothstep(0.84, 1.0, k.u));
    }

    if (k.widthScale !== undefined && Number.isFinite(k.widthScale)) {
      w *= clamp(k.widthScale, 0.05, 8.0);
    }
    w = clamp(w, 0.04, 56);

    const halfW = Math.max(0.03, w * 0.5);
    const widthRoughScale =
      roughAmp <= 0.45
        ? clamp(w / 1.25, 0.14, 2.35)
        : clamp(w / 1.1, 0.35, 2.6);

    // Asymmetric serrated sawtooth chatter: folded brass jaw skips sharply across paper tooth
    // when sweeping broadly or briskly, while slow razor cuts stay crisp.
    const baseNoiseL = fbm1D(k.s / corrMm, baseSeed ^ 0x13572468, 3);
    const baseNoiseR = fbm1D(k.s / corrMm, baseSeed ^ 0x86427531, 3);
    const speedFactor = 0.55 + 0.55 * clamp(k.speed, 0.25, 2.2);
    const chatterEngage = 0.25 + 0.75 * snap;
    const sawFreqL = 1.65 + 0.55 * clamp(k.speed, 0.3, 1.8);
    const sawFreqR = 1.92 + 0.62 * clamp(k.speed, 0.3, 1.8);
    const sawL = sawtoothWave(k.s * sawFreqL + baseNoiseL * 0.52);
    const sawR = sawtoothWave(k.s * sawFreqR + baseNoiseR * 0.58 + 0.37);
    const microL = fbm1D(k.s * (sawFreqL * 1.9), baseSeed ^ 0x31415926, 2);
    const microR = fbm1D(k.s * (sawFreqR * 1.9), baseSeed ^ 0x27182818, 2);

    // Trailing scraping edge (R) bites harder with crisp sawtooth notches
    const chatterL = (sawL * 0.58 + microL * 0.42) * chatterEngage * speedFactor;
    const chatterR = (sawR * 0.68 + microR * 0.32) * chatterEngage * speedFactor;

    const jagL = (baseNoiseL * 0.45 + chatterL * 0.85) * roughAmp * widthRoughScale;
    const jagR = (baseNoiseR * 0.45 + chatterR * 1.1) * roughAmp * widthRoughScale;

    let leftW = Math.max(0.025, halfW + jagL);
    let rightW = Math.max(0.025, halfW + jagR);

    // Strict evolute fold clamp
    const kappaEff = discCurv[i];
    if (kappaEff > 1e-5) {
      const maxIn = 0.92 / kappaEff;
      if (leftW > maxIn) {
        leftW = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (kappaEff < -1e-5) {
      const maxIn = 0.92 / Math.abs(kappaEff);
      if (rightW > maxIn) {
        rightW = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }

    leftWidths[i] = leftW;
    rightWidths[i] = rightW;
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, leftW));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rightW));
  }

  const bodyChunks = buildRibbonPolygonsFromEdges(
    centers,
    tangents,
    normals,
    leftEdge,
    rightEdge,
    leftWidths,
    rightWidths
  );

  // Crisp angled folded-brass entry & flick tips
  const k0 = kinematics[0];
  const kEnd = kinematics[n - 1];
  const startTip = subVec(
    k0.pos,
    scaleVec(k0.tangent, clamp(0.5 * (leftWidths[0] + rightWidths[0]) * 1.1, 0.08, 0.55))
  );
  bodyChunks.push(ensureWinding([leftEdge[0], rightEdge[0], startTip], true));

  const endTip = addVec(
    kEnd.pos,
    scaleVec(
      kEnd.tangent,
      clamp(0.5 * (leftWidths[n - 1] + rightWidths[n - 1]) * 2.6, 0.16, 1.15)
    )
  );
  bodyChunks.push(
    ensureWinding([rightEdge[n - 1], leftEdge[n - 1], endTip], true)
  );

  const bodyRings = cleanUnionPolygons(bodyChunks);

  // Deterministic two-regime tangential velocity splatter flung outside high-curvature flicks:
  // Regime A: organic near-stroke pooled impact blobs
  // Regime B: far-thrown pinpoint micro-dots + elongated directional ballistic streaks
  const spatterRings: Vec2[][] = [];
  const MAX_SPATTER_RINGS = 160;
  if (spatterDensity > 0.02) {
    const minSpacingMm = clamp(2.15 / Math.max(0.4, spatterDensity), 0.55, 4.5);
    let lastSpatterS = -999;

    for (let i = 1; i < n && spatterRings.length < MAX_SPATTER_RINGS; i++) {
      const k = kinematics[i];
      if (k.s - lastSpatterS < minSpacingMm) continue;

      const absCurv = Math.max(Math.abs(k.curvature), Math.abs(discCurv[i]));
      const centrifugal = k.speed * absCurv;
      const isFlickExit =
        k.u > 0.86 && k.speed > 1.1 && absCurv > spatterThreshold * 0.35;

      if (centrifugal <= spatterThreshold && !isFlickExit) continue;

      lastSpatterS = k.s;
      const rng = mulberry32(baseSeed ^ ((i + 1) * 0x9e3779b1));
      const excess = Math.max(0.08, centrifugal - spatterThreshold);
      const maxBurst = spatterDensity <= 1.8 ? 5 : 10;
      const count = clamp(
        Math.round(
          (1.4 + Math.min(2.6, excess * 3.8)) *
            spatterDensity *
            (0.7 + rng() * 0.6)
        ),
        1,
        maxBurst
      );

      // Centrifugal outward normal: turning left (kappa > 0) flings to the right (-normal)
      const curvSign =
        Math.abs(discCurv[i]) > 1e-4
          ? Math.sign(discCurv[i])
          : k.curvature >= 0
            ? 1
            : -1;
      const outNormal = scaleVec(k.normal, -curvSign);
      const outerHalfW = curvSign > 0 ? rightWidths[i] : leftWidths[i];

      for (let d = 0; d < count && spatterRings.length < MAX_SPATTER_RINGS; d++) {
        const isPooledBlob = d === 0 && rng() < 0.68;

        if (isPooledBlob) {
          // Regime A: organic pooled impact blob landing close to the brass release edge
          const tangW = 0.58 + rng() * 0.36;
          const outW = 0.42 + rng() * 0.44;
          const throwDir = normVec(
            addVec(scaleVec(k.tangent, tangW), scaleVec(outNormal, outW))
          );
          const blobRadius = lerp(0.16, 0.34, rng()) * clamp(0.85 + 0.14 * Math.min(spatterDensity, 3), 0.8, 1.35);
          const blobDist = outerHalfW + 0.28 + rng() * 0.92;
          const blobCenter = addVec(k.pos, scaleVec(throwDir, blobDist));
          const blob = buildPooledSplashBlob(
            blobCenter,
            throwDir,
            blobRadius,
            1.08 + rng() * 0.3,
            rng() * Math.PI * 2,
            rng() * Math.PI * 2
          );
          if (blob.length >= 3) {
            spatterRings.push(blob);
          }
        } else {
          // Regime B: pinpoint micro-dots & elongated directional ballistic droplets
          const tangWeight = 0.78 + rng() * 0.46;
          const outWeight = 0.24 + d * 0.18 + rng() * 0.36;
          const throwDir = normVec(
            addVec(scaleVec(k.tangent, tangWeight), scaleVec(outNormal, outWeight))
          );

          const isElongatedStreak = rng() < 0.56;
          const sizeRoll = clamp((d + rng()) / Math.max(1, count), 0, 1);
          const radiusMm = isElongatedStreak
            ? lerp(0.055, 0.125, 1 - sizeRoll * 0.65)
            : lerp(0.045, 0.098, 1 - sizeRoll * 0.55);
          const elongation = isElongatedStreak
            ? 2.0 + rng() * 1.65
            : 1.05 + rng() * 0.4;
          const flightDist =
            outerHalfW +
            0.72 +
            d * 0.66 +
            sizeRoll * (1.6 + Math.min(4.2, centrifugal * 1.55));
          const dropCenter = addVec(k.pos, scaleVec(throwDir, flightDist));

          const bead = buildSpatterTeardrop(
            dropCenter,
            throwDir,
            radiusMm,
            elongation
          );
          if (bead.length >= 3) {
            spatterRings.push(bead);
          }
        }
      }
    }
  }

  const contours: VectorContour[] = [];
  if (bodyRings.length > 0) {
    contours.push({
      rings: bodyRings,
      fill: inkColor,
      opacity: 1,
      blendMode: params.blendMode,
      role: 'ruling-pen',
    });
  }

  if (spatterRings.length > 0) {
    const cleanSpatter = cleanUnionPolygons(spatterRings);
    if (cleanSpatter.length > 0) {
      contours.push({
        rings: cleanSpatter,
        fill: inkColor,
        opacity: 0.94,
        blendMode: params.blendMode,
        role: 'spatter',
      });
    }
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
