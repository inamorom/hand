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

/**
 * Builds an elongated teardrop/elliptical ink splash bead aligned along `throwDir`,
 * starting from `buildDiscPolygon` and warping into a ballistic droplet silhouette.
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
    // Slight ballistic teardrop: fuller leading nose (+dir), tapered trailing tail (-dir)
    const along = ux >= 0 ? ux * rx * 1.08 : ux * rx * 0.94;
    const widthScale = 1 + 0.22 * ux;
    const across = uy * ry * clamp(widthScale, 0.55, 1.28);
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
 * - Textured dry serrated edge chatter along brass scrape margins.
 * - Deterministic tangential velocity ink spatter (teardrop splash beads flung
 *   outside high-curvature flicks when `speed * |curvature| > spatterThreshold`).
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

  const minW = Math.max(0.06, params.minWidthMm || 0.18);
  const maxW = Math.max(minW * 2.2, params.maxWidthMm || 4.5);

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
  const bladeAngleRad = ((params.nibAngleDeg ?? 28) * Math.PI) / 180;
  const corrMm = Math.max(0.14, params.roughnessCorrMm || 0.42);
  const roughAmp = Math.max(0.02, params.edgeRoughnessMm || 0.085);
  const spatterThreshold = Math.max(0.05, params.spatterThreshold ?? 0.22);
  const spatterDensity = clamp(params.spatterDensity ?? 0.78, 0, 2.5);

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
      (k.pressure - 0.46) * 0.48 * clamp(params.pressureSensitivity, 0, 1);

    rawFlip[i] = clamp(
      edgeCross * 0.68 + curvRock * 0.46 + pressContrib + bladeRollNoise,
      0,
      1
    );
  }

  // Light 3-tap smoothing on flip factor to avoid 1-sample kinks while keeping dramatic snap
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
      w *= clamp(k.widthScale, 0.2, 2.6);
    }

    const halfW = Math.max(0.03, w * 0.5);
    const widthRoughScale = clamp(w / 1.25, 0.16, 2.35);

    // Textured dry serrated edge chatter (asymmetric: outer scraping jaw chatters harder)
    const baseNoiseL = fbm1D(k.s / corrMm, baseSeed ^ 0x13572468, 3);
    const baseNoiseR = fbm1D(k.s / corrMm, baseSeed ^ 0x86427531, 3);
    const serrFreq = 2.8 + 0.8 * clamp(k.speed, 0.3, 1.8);
    const chatterL =
      fbm1D(k.s * serrFreq, baseSeed ^ 0x31415926, 2) * 0.65 +
      0.35 * Math.sin(k.s * 9.2 + baseNoiseL * 3.1);
    const chatterR =
      fbm1D(k.s * serrFreq, baseSeed ^ 0x27182818, 2) * 0.65 +
      0.35 * Math.cos(k.s * 8.7 + baseNoiseR * 2.9);

    const jagL = (baseNoiseL * 0.55 + chatterL * 0.75) * roughAmp * widthRoughScale;
    const jagR = (baseNoiseR * 0.55 + chatterR * 0.95) * roughAmp * widthRoughScale;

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

  // Deterministic tangential velocity ink spatter flung outside high-curvature flicks
  const spatterRings: Vec2[][] = [];
  if (spatterDensity > 0.02) {
    const minSpacingMm = Math.max(1.1, 2.2 / Math.max(0.4, spatterDensity));
    let lastSpatterS = -999;

    for (let i = 1; i < n; i++) {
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
      const count = clamp(
        Math.round(
          (1.25 + Math.min(2.4, excess * 3.8)) *
            spatterDensity *
            (0.7 + rng() * 0.6)
        ),
        1,
        4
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

      for (let d = 0; d < count; d++) {
        // Throw mostly along forward velocity tangent with outward centrifugal spray
        const tangWeight = 0.72 + rng() * 0.42;
        const outWeight = 0.28 + d * 0.22 + rng() * 0.34;
        const throwDir = normVec(
          addVec(scaleVec(k.tangent, tangWeight), scaleVec(outNormal, outWeight))
        );

        // Smaller micro-droplets carry farther along distinct ballistic trajectories
        const sizeRoll = clamp((d + rng()) / Math.max(1, count), 0, 1);
        const radiusMm = lerp(0.09, 0.28, 1 - sizeRoll * 0.68);
        const flightDist =
          outerHalfW +
          0.52 +
          d * 0.72 +
          sizeRoll * (1.35 + Math.min(3.2, centrifugal * 1.4));
        const dropCenter = addVec(k.pos, scaleVec(throwDir, flightDist));
        const elongation = 1.4 + rng() * 0.95;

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
