import {
  addVec,
  ensureWinding,
  lerpVec,
  polygonSignedArea,
  scaleVec,
  subVec,
} from '../../core/geometry';
import { fbm1D, hashSeed } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  Vec2,
  VectorContour,
} from '../../core/types';
import { computeStrokeWidthMm } from '../dynamics';
import {
  buildDiscPolygon,
  buildRibbonPolygonsFromEdges,
  cleanDifferencePolygons,
  cleanUnionPolygons,
} from './ribbon';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeSignedAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function totalSignedArea(rings: Vec2[][]): number {
  let sum = 0;
  for (let i = 0; i < rings.length; i++) {
    sum += polygonSignedArea(rings[i]);
  }
  return sum;
}

/**
 * Builds a clean, organic felt-tip semicircular cap connecting `fromPt` to `toPt`
 * around `center` along `outDir`, with optional subtle paper-fiber micro-wiggle
 * and restrained tip-dwell fullness (never oversized circular blobs).
 */
function buildOrganicCapPolygon(
  center: Vec2,
  fromPt: Vec2,
  toPt: Vec2,
  outDir: Vec2,
  dwellStretch: number,
  fiberNoiseAmp: number,
  seed: number,
  steps = 8
): Vec2[] {
  const baseRadius = Math.max(
    0.015,
    0.5 *
      (Math.hypot(fromPt.x - center.x, fromPt.y - center.y) +
        Math.hypot(toPt.x - center.x, toPt.y - center.y))
  );
  const a0 = Math.atan2(fromPt.y - center.y, fromPt.x - center.x);
  const a1 = Math.atan2(toPt.y - center.y, toPt.x - center.x);
  const midTestAngle = a0 + normalizeSignedAngle(a1 - a0) * 0.5;
  const dotOut =
    Math.cos(midTestAngle) * outDir.x + Math.sin(midTestAngle) * outDir.y;

  let delta = normalizeSignedAngle(a1 - a0);
  if (dotOut < 0) {
    delta = delta > 0 ? delta - Math.PI * 2 : delta + Math.PI * 2;
  }

  const pts: Vec2[] = [toPt, fromPt];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const ang = a0 + delta * t;
    const capEnv = Math.sin(Math.PI * t);
    const fiber =
      fiberNoiseAmp > 0
        ? fbm1D(t * 5.2, seed, 2) * fiberNoiseAmp * capEnv
        : 0;
    const r = baseRadius * (1 + dwellStretch * capEnv) + fiber;
    pts.push({
      x: center.x + Math.cos(ang) * r,
      y: center.y + Math.sin(ang) * r,
    });
  }
  return ensureWinding(pts, true);
}

/**
 * Builds delicate, intermittent longitudinal felt-nib fiber micro-channels
 * inside the inner capillary layer so the alcohol-dye stroke exhibits subtle
 * organic felt-fiber density nuance under multiply compositing without leaving
 * white gaps in the solid marker core.
 */
function buildFeltFiberMicroChannels(
  kinematics: KinematicsSample[],
  leftWidths: Float64Array,
  rightWidths: Float64Array,
  baseSeed: number
): Vec2[][] {
  const n = kinematics.length;
  if (n < 12) return [];

  const slitPolys: Vec2[][] = [];
  const trackSpecs = [
    { latFrac: -0.26, seedOff: 0x31a7f1, phase: 0.7 },
    { latFrac: 0.29, seedOff: 0x67c3b5, phase: 2.3 },
  ];

  for (let tr = 0; tr < trackSpecs.length; tr++) {
    const spec = trackSpecs[tr];
    let runStart = -1;

    const flushTrack = (a: number, b: number) => {
      const len = b - a + 1;
      if (len < 6) return;
      const runArc = kinematics[b].s - kinematics[a].s;
      if (runArc < 1.8) return;

      const leftPts: Vec2[] = [];
      const rightPts: Vec2[] = [];
      for (let j = 0; j < len; j++) {
        const idx = a + j;
        const k = kinematics[idx];
        const minHw = Math.min(leftWidths[idx], rightWidths[idx]);
        const frac = j / (len - 1);
        const taper = Math.sin(Math.PI * frac);
        const drift = 0.06 * fbm1D(k.s * 0.45 + spec.phase, baseSeed ^ spec.seedOff, 2);
        const offset = (spec.latFrac + drift) * minHw;
        const slitHw = clamp(minHw * 0.055 * taper, 0.008, 0.045);
        const cPt = addVec(k.pos, scaleVec(k.normal, offset));
        leftPts.push(addVec(cPt, scaleVec(k.normal, slitHw)));
        rightPts.push(subVec(cPt, scaleVec(k.normal, slitHw)));
      }

      const ring: Vec2[] = [...leftPts, ...rightPts.reverse()];
      if (ring.length >= 6 && Math.abs(polygonSignedArea(ring)) > 1e-4) {
        slitPolys.push(ensureWinding(ring, true));
      }
    };

    for (let i = 0; i <= n; i++) {
      let active = false;
      if (i >= 2 && i < n - 2) {
        const k = kinematics[i];
        const minHw = Math.min(leftWidths[i], rightWidths[i]);
        const gate = fbm1D(k.s * 0.34 + spec.phase, baseSeed ^ (spec.seedOff + 17), 2);
        // Appear subtly on brisker, un-clamped mid-stroke stretches where felt fibers drag
        active =
          minHw >= 0.22 &&
          k.speed > 0.62 &&
          Math.abs(k.curvature) < 0.38 &&
          k.dwellStart < 0.35 &&
          k.dwellEnd < 0.35 &&
          gate > 0.08;
      }
      if (active && runStart === -1) {
        runStart = i;
      } else if (!active && runStart !== -1) {
        flushTrack(runStart, i - 1);
        runStart = -1;
      }
    }
  }

  return slitPolys;
}

/**
 * S1-Lumocolor Halo Strategy (STAEDTLER Lumocolor F 318):
 * Models a genuine 0.6 mm permanent alcohol felt-tip marker:
 * 1. Tight, softly broken capillary paper-fiber bleed (`role: 'halo-outer'`, ~1.07x-1.12x, opacity ~0.105, multiply)
 * 2. Hugged inner alcohol capillary meniscus + subtle felt-fiber micro-striation (`role: 'halo'`, ~1.04x-1.06x, opacity ~0.24, multiply)
 * 3. Rich translucent alcohol-dye core (`role: 'core'`, opacity 0.90, multiply) with restrained entry/exit tip dwell.
 */
export function generateMarkerHaloStrategy(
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

  const baseSeed = hashSeed(seed);
  const blendMode = params.blendMode ?? 'multiply';
  const rawHaloMul = Math.max(1.01, params.haloWidthMul || 1.7);
  // Keep tight alcohol felt-tip bleed at calibrated default (~1.04x-1.12x), while expanding dramatically in Break mode (> 2.0)
  const extraBleedFrac =
    rawHaloMul <= 2.0
      ? clamp((rawHaloMul - 1) * 0.145, 0.005, 0.16)
      : clamp(0.145 + (rawHaloMul - 2.0) * 0.45, 0.145, 3.2);
  const rawHaloAlpha =
    params.haloAlpha !== undefined && Number.isFinite(params.haloAlpha)
      ? params.haloAlpha
      : 0.22;
  const innerAlpha = clamp(rawHaloAlpha, 0.01, 1.0);
  const outerAlpha = clamp(innerAlpha * 0.44, 0.01, 0.95);

  if (n === 1) {
    const k0 = kinematics[0];
    const rCore = Math.max(0.02, computeStrokeWidthMm(k0, params) * 0.5);
    const rInner = rCore * (1 + extraBleedFrac * 0.48);
    const rOuter = rCore * (1 + extraBleedFrac);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(k0.pos, rOuter, 14)],
          fill: inkColor,
          opacity: outerAlpha,
          blendMode,
          role: 'halo-outer',
        },
        {
          rings: [buildDiscPolygon(k0.pos, rInner, 14)],
          fill: inkColor,
          opacity: innerAlpha,
          blendMode,
          role: 'halo',
        },
        {
          rings: [buildDiscPolygon(k0.pos, rCore, 14)],
          fill: inkColor,
          opacity: 0.9,
          blendMode,
          role: 'core',
        },
      ],
      leftEdge: [addVec(k0.pos, scaleVec(k0.normal, rCore))],
      rightEdge: [subVec(k0.pos, scaleVec(k0.normal, rCore))],
      foldClamps: [],
    };
  }

  const corrMm = Math.max(0.05, params.roughnessCorrMm || 0.55);
  const dwellAmt = clamp(params.dwellPoolFactor ?? 0.32, 0, 4.0);
  // Restrained width params at default (prevent excessive endpoint bloating while amplifying when dwellAmt > 1)
  const coreWidthParams: PenParams = {
    ...params,
    dwellPoolFactor: dwellAmt * 0.26,
    capStyle: params.capStyle === 'flat' || params.capStyle === 'taper-flick' ? params.capStyle : 'round',
    blendMode,
  };

  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);

  const coreLW = new Float64Array(n);
  const coreRW = new Float64Array(n);
  const innerLW = new Float64Array(n);
  const innerRW = new Float64Array(n);
  const outerLW = new Float64Array(n);
  const outerRW = new Float64Array(n);

  const coreLeftEdge: Vec2[] = new Array(n);
  const coreRightEdge: Vec2[] = new Array(n);
  const innerLeftEdge: Vec2[] = new Array(n);
  const innerRightEdge: Vec2[] = new Array(n);
  const outerLeftEdge: Vec2[] = new Array(n);
  const outerRightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    centers[i] = k.pos;
    tangents[i] = k.tangent;
    normals[i] = k.normal;

    const baseHalfW = Math.max(0.02, computeStrokeWidthMm(k, coreWidthParams) * 0.5);
    // Gentle, natural tip dwell fullness on start/end rests (restrained, never circular blobs)
    const dwellRest = Math.max(k.dwellStart, k.dwellEnd);
    const dwellSwell = 1 + 0.085 * dwellRest * dwellAmt;
    const hw = baseHalfW * dwellSwell;

    // Subtle capillary soak factor: slow sweeps, dwell rests, and tight turns drink slightly deeper into paper fibers
    const slowSoak = clamp((0.85 - k.speed) * 0.65, 0, 0.55);
    const turnSoak = clamp(Math.abs(k.curvature) * 0.24, 0, 0.3);
    const soak = clamp(slowSoak + turnSoak + dwellRest * 0.38, 0, 0.85);

    const roughScale = Math.min(1, hw / Math.max(0.08, params.baseWidthMm * 0.25));
    const coreEdgeR = Math.max(params.edgeRoughnessMm, 0.014);
    const lerCoreL =
      fbm1D(k.s / corrMm, baseSeed ^ 0x13579bdf, 3) * coreEdgeR * roughScale;
    const lerCoreR =
      fbm1D(k.s / corrMm, baseSeed ^ 0x2468ace1, 3) * coreEdgeR * roughScale;

    // High-frequency organic paper-fiber micro-wicks breaking the capillary edge irregularly
    const fiberL1 = 0.5 + 0.5 * fbm1D(k.s * 3.1, baseSeed ^ 0x4b1d9c37, 3);
    const fiberR1 = 0.5 + 0.5 * fbm1D(k.s * 3.1, baseSeed ^ 0x71e3a429, 3);
    const fiberL2 = 0.5 + 0.5 * fbm1D(k.s * 7.8, baseSeed ^ 0x91e10da5, 2);
    const fiberR2 = 0.5 + 0.5 * fbm1D(k.s * 7.8, baseSeed ^ 0x5c2b8f13, 2);

    const fiberMixL = 0.62 * fiberL1 + 0.38 * fiberL2;
    const fiberMixR = 0.62 * fiberR1 + 0.38 * fiberR2;

    // Tight inner capillary meniscus (~1.032x .. 1.068x of core)
    const innerPadBase = hw * extraBleedFrac * 0.42;
    const innerPadL =
      innerPadBase * (0.68 + 0.64 * fiberMixL + 0.28 * soak) + 0.004;
    const innerPadR =
      innerPadBase * (0.68 + 0.64 * fiberMixR + 0.28 * soak) + 0.004;

    // Delicate outer capillary fiber feather (~1.065x .. 1.13x of core, broken irregularly by paper fibers)
    const outerExtraBase = hw * extraBleedFrac * 0.58;
    const outerPadL =
      outerExtraBase * (0.48 + 1.02 * fiberMixL + 0.42 * soak) + 0.005;
    const outerPadR =
      outerExtraBase * (0.48 + 1.02 * fiberMixR + 0.42 * soak) + 0.005;

    let cL = Math.max(0.015, hw + lerCoreL);
    let cR = Math.max(0.015, hw + lerCoreR);
    let iL = cL + innerPadL;
    let iR = cR + innerPadR;
    let oL = iL + outerPadL;
    let oR = iR + outerPadR;

    // Inner-evolute curvature clamp combining analytical kappa and discrete local turn rate
    let kappaEff = k.curvature;
    if (i > 0 && i < n - 1) {
      const tPrev = kinematics[i - 1].tangent;
      const tNext = kinematics[i + 1].tangent;
      const dAng = normalizeSignedAngle(
        Math.atan2(tNext.y, tNext.x) - Math.atan2(tPrev.y, tPrev.x)
      );
      const ds = Math.max(1e-4, kinematics[i + 1].s - kinematics[i - 1].s);
      const kDisc = dAng / ds;
      if (Math.abs(kDisc) > Math.abs(kappaEff)) {
        kappaEff = kDisc;
      }
    }

    if (kappaEff > 1e-5) {
      const maxIn = 0.9 / kappaEff;
      if (cL > maxIn) {
        cL = Math.max(0.01, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
      iL = Math.min(iL, Math.max(cL + 0.004, maxIn * 1.02));
      oL = Math.min(oL, Math.max(iL + 0.004, maxIn * 1.04));
    } else if (kappaEff < -1e-5) {
      const maxIn = 0.9 / Math.abs(kappaEff);
      if (cR > maxIn) {
        cR = Math.max(0.01, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
      iR = Math.min(iR, Math.max(cR + 0.004, maxIn * 1.02));
      oR = Math.min(oR, Math.max(iR + 0.004, maxIn * 1.04));
    }

    coreLW[i] = cL;
    coreRW[i] = cR;
    innerLW[i] = iL;
    innerRW[i] = iR;
    outerLW[i] = oL;
    outerRW[i] = oR;

    coreLeftEdge[i] = addVec(k.pos, scaleVec(k.normal, cL));
    coreRightEdge[i] = subVec(k.pos, scaleVec(k.normal, cR));
    innerLeftEdge[i] = addVec(k.pos, scaleVec(k.normal, iL));
    innerRightEdge[i] = subVec(k.pos, scaleVec(k.normal, iR));
    outerLeftEdge[i] = addVec(k.pos, scaleVec(k.normal, oL));
    outerRightEdge[i] = subVec(k.pos, scaleVec(k.normal, oR));
  }

  const k0 = kinematics[0];
  const kEnd = kinematics[n - 1];
  const startDwell = clamp(k0.dwellStart * dwellAmt, 0, 1);
  const endDwell = clamp(kEnd.dwellEnd * dwellAmt, 0, 1);

  const buildLayerRings = (
    lEdge: Vec2[],
    rEdge: Vec2[],
    lW: Float64Array,
    rW: Float64Array,
    dwellStretchScale: number,
    capFiberAmp: number,
    capSeed: number
  ): Vec2[][] => {
    const chunks = buildRibbonPolygonsFromEdges(
      centers,
      tangents,
      normals,
      lEdge,
      rEdge,
      lW,
      rW
    );
    const startCenter = lerpVec(lEdge[0], rEdge[0], 0.5);
    const endCenter = lerpVec(lEdge[n - 1], rEdge[n - 1], 0.5);

    chunks.push(
      buildOrganicCapPolygon(
        startCenter,
        rEdge[0],
        lEdge[0],
        scaleVec(k0.tangent, -1),
        dwellStretchScale * startDwell,
        capFiberAmp,
        capSeed ^ 0x1010101,
        8
      )
    );
    chunks.push(
      buildOrganicCapPolygon(
        endCenter,
        lEdge[n - 1],
        rEdge[n - 1],
        kEnd.tangent,
        dwellStretchScale * endDwell * 1.1,
        capFiberAmp,
        capSeed ^ 0x2020202,
        8
      )
    );
    return cleanUnionPolygons(chunks);
  };

  const coreRings = buildLayerRings(
    coreLeftEdge,
    coreRightEdge,
    coreLW,
    coreRW,
    0.06,
    Math.min(0.015, params.edgeRoughnessMm * 0.5),
    baseSeed ^ 0x1111111
  );

  const rawInnerRings = buildLayerRings(
    innerLeftEdge,
    innerRightEdge,
    innerLW,
    innerRW,
    0.1,
    Math.max(0.012, params.baseWidthMm * 0.022),
    baseSeed ^ 0x4b1d9c37
  );

  const outerRings = buildLayerRings(
    outerLeftEdge,
    outerRightEdge,
    outerLW,
    outerRW,
    0.15,
    Math.max(0.02, params.baseWidthMm * 0.036),
    baseSeed ^ 0x91e10da5
  );

  // Subtle longitudinal felt-nib fiber micro-striation inside the multiply capillary underlay
  const coreArea = totalSignedArea(coreRings);
  const outerArea = totalSignedArea(outerRings);
  let innerRings = rawInnerRings;
  const fiberSlits = buildFeltFiberMicroChannels(
    kinematics,
    coreLW,
    coreRW,
    baseSeed
  );
  if (fiberSlits.length > 0 && rawInnerRings.length > 0) {
    const carved = cleanDifferencePolygons(rawInnerRings, fiberSlits);
    const carvedArea = totalSignedArea(carved);
    if (carved.length > 0 && carvedArea > coreArea * 1.015 && carvedArea < outerArea) {
      innerRings = carved;
    }
  }

  const contours: VectorContour[] = [
    {
      rings: outerRings.length > 0 ? outerRings : coreRings,
      fill: inkColor,
      opacity: outerAlpha,
      blendMode,
      role: 'halo-outer',
    },
    {
      rings: innerRings.length > 0 ? innerRings : coreRings,
      fill: inkColor,
      opacity: innerAlpha,
      blendMode,
      role: 'halo',
    },
    {
      rings: coreRings,
      fill: inkColor,
      opacity: 0.9,
      blendMode,
      role: 'core',
    },
  ];

  return {
    contours,
    leftEdge: coreLeftEdge,
    rightEdge: coreRightEdge,
    foldClamps,
  };
}

