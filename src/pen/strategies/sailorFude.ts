import {
  addVec,
  crossVec,
  dotVec,
  ensureWinding,
  polygonSignedArea,
  rotVec,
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
import { getCuspLift, getEnvelopeAzimuthDeltaRad, hasTiltEnvelope } from '../dynamics';

/** How strongly a full lift at a sharp reversal pulls the wrist upright (1 = fully onto the hairline point). */
const SAILOR_CUSP_LIFT_GAIN = 1.4;
import {
  buildDiscPolygon,
  buildRibbonPolygonsFromEdges,
  cleanUnionPolygons,
  convexHullCCW,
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

function segmentsCross2D(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const ab = subVec(b, a);
  const cd = subVec(d, c);
  const c1 = crossVec(ab, subVec(c, a));
  const c2 = crossVec(ab, subVec(d, a));
  const c3 = crossVec(cd, subVec(a, c));
  const c4 = crossVec(cd, subVec(b, c));
  return c1 * c2 < -1e-9 && c3 * c4 < -1e-9;
}

/**
 * Builds a clean, disc-free continuous sub-ribbon from paired left/right rails
 * using simple quads (and 4-point convex-hull bridges strictly on folded hairpins),
 * guaranteeing zero discrete circular stamps inside fountain-pen shading pools.
 */
function buildContinuousShadingRibbonPolys(
  subL: Vec2[],
  subR: Vec2[],
  subCenters: Vec2[]
): Vec2[][] {
  const len = subL.length;
  if (len < 2) return [];

  const polys: Vec2[][] = [];
  for (let j = 0; j < len - 1; j++) {
    const l0 = subL[j];
    const l1 = subL[j + 1];
    const r0 = subR[j];
    const r1 = subR[j + 1];
    const chord = subVec(subCenters[j + 1], subCenters[j]);
    const chordLen = Math.hypot(chord.x, chord.y);

    const folded =
      segmentsCross2D(l0, l1, r0, r1) ||
      segmentsCross2D(l0, r0, l1, r1) ||
      (chordLen > 1e-5 &&
        (dotVec(subVec(l1, l0), chord) < -1e-5 * chordLen ||
          dotVec(subVec(r1, r0), chord) < -1e-5 * chordLen));

    if (folded) {
      const hull = convexHullCCW([l0, r0, l1, r1]);
      if (hull.length >= 3 && Math.abs(polygonSignedArea(hull)) > 1e-5) {
        polys.push(hull);
      }
    } else {
      const quad = [l0, l1, r1, r0];
      if (Math.abs(polygonSignedArea(quad)) > 1e-5) {
        polys.push(ensureWinding(quad, true));
      }
    }
  }
  return polys;
}

/**
 * Builds a crisp chiseled bent-plate cap connecting `leftPt` and `rightPt`
 * aligned with the Sailor Fude flat metal blade (`nibAxis`) instead of a round disc.
 */
function buildChiseledPlateCap(
  center: Vec2,
  leftPt: Vec2,
  rightPt: Vec2,
  tangent: Vec2,
  normal: Vec2,
  nibAxis: Vec2,
  leftW: number,
  rightW: number,
  outwardSign: 1 | -1
): Vec2[] {
  const avgW = 0.5 * (leftW + rightW);
  const reach = clamp(avgW * 0.44, 0.05, 1.8);
  // Crisp angled chisel slant along the bent metal blade edge
  const slantSign = dotVec(nibAxis, tangent) * dotVec(nibAxis, normal);
  const slant = clamp(slantSign * 0.55, -0.42, 0.42);
  const outDir = scaleVec(tangent, outwardSign);

  const cornerL = addVec(
    leftPt,
    scaleVec(outDir, reach * (0.72 + slant))
  );
  const cornerR = addVec(
    rightPt,
    scaleVec(outDir, reach * (0.72 - slant))
  );
  // Subtle micro-bevel apex along the chiseled steel lip so corners stay sharp yet clean
  const midLip = addVec(
    addVec(center, scaleVec(outDir, reach * 0.86)),
    scaleVec(normal, (leftW - rightW) * 0.35)
  );
  const pts =
    outwardSign < 0
      ? [leftPt, cornerL, midLip, cornerR, rightPt]
      : [rightPt, cornerR, midLip, cornerL, leftPt];
  return ensureWinding(pts, true);
}

/**
 * Sailor Fude De Mannen 55° Bent Nib Strategy (`s-sailor-fude`):
 * Stress-tests pen elevation / tilt -> instant 10× width contrast.
 *
 * A Fude fountain nib has its tip bent sharply upward at `fudeBendDeg` (default 55°):
 * - Upright touch (steep elevation on light turns, rising crests, fast flicks) contacts
 *   only the pinpoint tip -> crisp hairline (`minWidthMm ~0.26 mm`).
 * - Lower elevation (approaching `90° - fudeBendDeg` on sweeping downstrokes & bellies)
 *   snaps through a two-stage stepped knee onto the full bent underside plate -> broad
 *   chiseled calligraphic swath (`maxWidthMm ~4.2 mm`) with crisp angled corners.
 * - Includes smooth continuous longitudinal fountain-pen capillary pooling ribbons (`blendMode: 'multiply'`).
 */
export function generateSailorFudeStrategy(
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
    Number.isFinite(params.minWidthMm) && params.minWidthMm > 0 ? params.minWidthMm : 0.26,
    0.04,
    24
  );
  const maxW = clamp(
    Math.max(minW * 1.5, Number.isFinite(params.maxWidthMm) && params.maxWidthMm > 0 ? params.maxWidthMm : 4.2),
    minW * 1.5,
    48
  );
  const blendMode = params.blendMode ?? 'multiply';

  if (n === 1) {
    const r = Math.max(0.04, minW * 0.55);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r)],
          fill: inkColor,
          opacity: 0.84,
          blendMode,
          role: 'sailor-fude-base',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const fudeBendDeg = clamp(
    Number.isFinite(params.fudeBendDeg) ? params.fudeBendDeg! : 55,
    5,
    89
  );
  // Optimal flat-belly elevation is roughly (90° - bendAngle); upright pinpoint sits above the bend knee
  const flatElevDeg = clamp(90 - fudeBendDeg, 1, 84);
  const kneeSpan = clamp(Math.min(40, 88.5 - flatElevDeg), 4, 40);
  const uprightElevDeg = Math.min(89.5, flatElevDeg + kneeSpan);
  const baseNibAngleRad =
    ((Number.isFinite(params.nibAngleDeg) ? params.nibAngleDeg : 35) * Math.PI) / 180;
  const shadingIntensity = clamp(
    Number.isFinite(params.shadingIntensity) ? params.shadingIntensity! : 0.82,
    0,
    3.0
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.015,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.55,
    0.08,
    20
  );
  const dwellPoolFactor = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.28,
    0,
    4.0
  );

  // Detect whether caller supplied an explicit wide elevation/tilt sweep (> 18 deg span) or tilt envelope
  let minTilt = Infinity;
  let maxTilt = -Infinity;
  let explicitTiltEnv = false;
  for (let i = 0; i < n; i++) {
    const t = kinematics[i].tilt;
    if (t < minTilt) minTilt = t;
    if (t > maxTilt) maxTilt = t;
    if (hasTiltEnvelope(kinematics[i])) explicitTiltEnv = true;
  }
  const hasExplicitTiltSweep = explicitTiltEnv || maxTilt - minTilt > 0.32;

  // Compute raw elevation angle & stepped bent-belly engagement along the stroke
  const rawBelly = new Float64Array(n);
  const rawPoolScores = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const tiltDeg = (k.tilt * 180) / Math.PI;
    const nibAxis = rotVec(
      { x: 1, y: 0 },
      baseNibAngleRad + getEnvelopeAzimuthDeltaRad(k)
    );

    let effectiveElevDeg: number;
    if (hasExplicitTiltSweep) {
      // Honor explicit stylus/envelope/test elevation directly with mild organic gesture coupling
      const microWrist = 1.6 * fbm1D(k.s * 0.14, baseSeed ^ 0x51a7c311, 2);
      effectiveElevDeg = clamp(tiltDeg + microWrist, 1, 89.5);
    } else {
      // Synthesize authentic Fude wrist pitch from gesture:
      // - Sweeping downstrokes & expressive pressure bellies drop onto the bent flat pad
      // - Rising crests, tight turns, rapid flicks & delicate ends tilt upright to the hairline point
      const downSweep = clamp(
        -k.tangent.y * 0.78 +
          0.22 * (k.tangent.x * 0.45 - k.tangent.y * 0.55),
        -1,
        1
      );
      const pressDrop = clamp((k.pressure - 0.45) * 1.45, -0.6, 0.75);
      const curvLift = smoothstep(0.12, 0.62, Math.abs(k.curvature));
      const speedLift = smoothstep(0.95, 1.55, k.speed);
      const entryLift = smoothstep(0.08, 0.0, k.u);
      const exitLift = smoothstep(0.84, 1.0, k.u);
      const endLift = Math.max(entryLift * 0.9, exitLift);
      const wristNoise =
        0.08 * fbm1D(k.s * 0.11, baseSeed ^ 0x4b1d9e37, 2);

      // Combine into [0 = flat bent belly, 1 = steep upright pinpoint]
      const liftScore = clamp(
        0.46 -
          0.56 * downSweep -
          0.32 * pressDrop +
          0.46 * curvLift +
          0.28 * speedLift +
          0.52 * endLift +
          // At a sharp reversal the wrist tilts upright onto the hairline point (lista 105)
          SAILOR_CUSP_LIFT_GAIN * getCuspLift(k) +
          wristNoise,
        0,
        1
      );

      effectiveElevDeg = lerp(flatElevDeg, uprightElevDeg, liftScore);
    }

    // Two-stage stepped metal-bend engagement:
    // 1. Upright nose holds crisp hairline plateau until elevation drops into the bend shoulder.
    // 2. Partial elbow shoulder engages (~22% width step), followed by crisp full-plate slap-down
    //    onto the broad flat bent pad (~78% remaining step).
    const elevLo = flatElevDeg + Math.min(2.5, kneeSpan * 0.08);
    const elevHi = Math.max(elevLo + 2.5, uprightElevDeg - Math.min(3.5, kneeSpan * 0.12));
    const normDrop = 1 - clamp((effectiveElevDeg - elevLo) / (elevHi - elevLo), 0, 1);
    const elbowShoulder = 0.22 * smoothstep(0.09, 0.36, normDrop);
    const flatPlateSnap = 0.78 * smoothstep(0.38, 0.70, normDrop);
    const snappedBelly = elbowShoulder + flatPlateSnap;

    // Crisp chisel plate orientation modulation when bent belly is flat (round when upright pinpoint)
    const crossBlade = Math.abs(crossVec(nibAxis, k.tangent));
    const padDirectionality = lerp(1.0, 0.70 + 0.38 * crossBlade, snappedBelly);
    rawBelly[i] = clamp(snappedBelly * padDirectionality, 0, 1.08);

    // Fountain-pen ink pooling score along broad deceleration swaths & trailing meniscus
    const endMeniscus =
      smoothstep(0.66, 0.95, k.u) *
      (0.42 + 0.58 * clamp(1 - k.speed * 0.48 + k.dwellEnd * 0.5, 0, 1));
    const slowBellyPool =
      smoothstep(0.3, 0.78, snappedBelly) *
      smoothstep(1.12, 0.36, k.speed) *
      (0.56 + 0.44 * clamp(k.pressure, 0, 1));
    const poolNoise = 0.06 * fbm1D(k.s * 0.25, baseSeed ^ 0x91e10da5, 2);
    const wetScale = k.wetness !== undefined ? 0.55 + 0.9 * clamp(k.wetness, 0, 3) : 1.0;
    rawPoolScores[i] = clamp(
      (Math.max(endMeniscus, slowBellyPool) + poolNoise) *
        Math.min(1.5, shadingIntensity) *
        wetScale,
      0,
      1
    );
  }

  // Crisp 3-tap binomial smooth on belly width preserves stepped Fude knee while eliminating kinks;
  // 9-tap smooth on pooling flow keeps shading ribbons sleek & continuous
  const smoothBelly = new Float64Array(n);
  const poolScores = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prevB = rawBelly[Math.max(0, i - 1)];
    const currB = rawBelly[i];
    const nextB = rawBelly[Math.min(n - 1, i + 1)];
    smoothBelly[i] = (prevB + 4 * currB + nextB) / 6;

    let pSum = 0;
    let pWSum = 0;
    for (let d = -4; d <= 4; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = 5 - Math.abs(d);
      pSum += rawPoolScores[idx] * wt;
      pWSum += wt;
    }
    poolScores[i] = pSum / pWSum;
  }

  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);
  const leftWidths = new Float64Array(n);
  const rightWidths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    centers[i] = k.pos;
    tangents[i] = k.tangent;
    normals[i] = k.normal;

    const belly = clamp(smoothBelly[i], 0, 1);
    const wScale =
      k.widthScale !== undefined && Number.isFinite(k.widthScale)
        ? clamp(k.widthScale, 0.05, 8.0)
        : 1;
    let w = clamp(lerp(minW, maxW, belly) * wScale, 0.04, 56);

    // Subtle fountain-pen ink flow swell on start dwell
    if (k.dwellStart > 0.25 && dwellPoolFactor > 0) {
      w = Math.min(58, w * (1 + 0.14 * k.dwellStart * Math.min(dwellPoolFactor, 2.5)));
    }

    const roughScale =
      edgeRoughMm <= 0.4
        ? Math.min(1, w / Math.max(0.25, minW * 2))
        : clamp(w / Math.max(0.25, minW * 1.4), 0.35, 1.35);
    const lerL =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x13572468, 2) *
          edgeRoughMm *
          roughScale
        : 0;
    const lerR =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x86427531, 2) *
          edgeRoughMm *
          roughScale
        : 0;

    // Bent-pad chisel corner asymmetry (bent plate leans crisply toward outer writing facet when flat)
    const nibAxis = rotVec(
      { x: 1, y: 0 },
      baseNibAngleRad + getEnvelopeAzimuthDeltaRad(k)
    );
    const asym = 0.11 * belly * dotVec(nibAxis, k.normal);
    let leftW = Math.max(0.03, w * (0.5 + asym) + lerL);
    let rightW = Math.max(0.03, w * (0.5 - asym) + lerR);

    // Inner-evolute fold clamp
    if (k.curvature > 1e-5) {
      const maxIn = 0.9 / k.curvature;
      if (leftW > maxIn) {
        leftW = Math.max(0.02, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.9 / Math.abs(k.curvature);
      if (rightW > maxIn) {
        rightW = Math.max(0.02, maxIn);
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

  // Crisp chiseled bent-plate corners when flat belly is engaged; razor pinpoint when upright
  const k0 = kinematics[0];
  const kEnd = kinematics[n - 1];
  const r0 = 0.5 * (leftWidths[0] + rightWidths[0]);
  const rEnd = 0.5 * (leftWidths[n - 1] + rightWidths[n - 1]);
  const startNibAxis = rotVec({ x: 1, y: 0 }, baseNibAngleRad + getEnvelopeAzimuthDeltaRad(k0));
  const endNibAxis = rotVec({ x: 1, y: 0 }, baseNibAngleRad + getEnvelopeAzimuthDeltaRad(kEnd));

  if (smoothBelly[0] > 0.3 || r0 > minW * 1.45) {
    bodyChunks.push(
      buildChiseledPlateCap(
        k0.pos,
        leftEdge[0],
        rightEdge[0],
        k0.tangent,
        k0.normal,
        startNibAxis,
        leftWidths[0],
        rightWidths[0],
        -1
      )
    );
  } else {
    const startTip = subVec(
      k0.pos,
      scaleVec(k0.tangent, clamp(r0 * 1.35, 0.06, 0.45))
    );
    bodyChunks.push(ensureWinding([leftEdge[0], rightEdge[0], startTip], true));
  }

  if (smoothBelly[n - 1] > 0.34 && params.capStyle !== 'taper-flick') {
    bodyChunks.push(
      buildChiseledPlateCap(
        kEnd.pos,
        leftEdge[n - 1],
        rightEdge[n - 1],
        kEnd.tangent,
        kEnd.normal,
        endNibAxis,
        leftWidths[n - 1],
        rightWidths[n - 1],
        1
      )
    );
  } else {
    const endTip = addVec(
      kEnd.pos,
      scaleVec(kEnd.tangent, clamp(rEnd * 2.1, 0.12, 0.95))
    );
    bodyChunks.push(
      ensureWinding([rightEdge[n - 1], leftEdge[n - 1], endTip], true)
    );
  }

  const bodyRings = cleanUnionPolygons(bodyChunks);

  // Build smooth, elongated longitudinal capillary shading sub-ribbons (ZERO discrete circular stamps!)
  const shadingChunks: Vec2[][] = [];
  if (shadingIntensity > 0.05) {
    const poolThresh = 0.42;
    let runStart = -1;

    const flushPoolRun = (a: number, b: number) => {
      const len = b - a + 1;
      const isTrailingEnd = b >= n - 2;
      if (len < (isTrailingEnd ? 6 : 10)) return;

      const runArcMm = kinematics[b].s - kinematics[a].s;
      let peakWidth = 0;
      for (let idx = a; idx <= b; idx++) {
        const w = leftWidths[idx] + rightWidths[idx];
        if (w > peakWidth) peakWidth = w;
      }
      // Reject stubby short blips whose length is comparable to stroke width (prevents circular spot artifacts)
      const minElongatedArc = isTrailingEnd
        ? Math.max(2.4, peakWidth * 0.95)
        : Math.max(4.4, peakWidth * 1.55);
      if (runArcMm < minElongatedArc) return;

      const subCenters: Vec2[] = new Array(len);
      const subL: Vec2[] = new Array(len);
      const subR: Vec2[] = new Array(len);

      const rampInSamples = Math.max(3, Math.min(9, Math.floor(len * 0.32)));
      const rampOutSamples = isTrailingEnd
        ? Math.max(2, Math.min(4, Math.floor(len * 0.18)))
        : Math.max(3, Math.min(9, Math.floor(len * 0.32)));

      for (let j = 0; j < len; j++) {
        const idx = a + j;
        const tIn = smoothstep(0, rampInSamples, j);
        const tOut = isTrailingEnd
          ? lerp(0.55, 1.0, smoothstep(0, rampOutSamples, len - 1 - j))
          : smoothstep(0, rampOutSamples, len - 1 - j);
        const envTaper = Math.min(tIn, tOut);

        const score = clamp(
          (poolScores[idx] - poolThresh) / Math.max(1e-4, 1 - poolThresh),
          0,
          1
        );
        const inset = lerp(0.58, 0.84, Math.sqrt(score)) * envTaper;
        // Subtle fluid capillary drift toward one side of the bent nib belly
        const drift =
          0.07 *
          Math.min(leftWidths[idx], rightWidths[idx]) *
          fbm1D(kinematics[idx].s * 0.16, baseSeed ^ 0x3b7a11, 2) *
          envTaper;

        const cPt = addVec(centers[idx], scaleVec(normals[idx], drift));
        const subLW = Math.max(0.018, Math.min(leftWidths[idx] * 0.9 - Math.abs(drift), leftWidths[idx] * inset));
        const subRW = Math.max(0.018, Math.min(rightWidths[idx] * 0.9 - Math.abs(drift), rightWidths[idx] * inset));

        subCenters[j] = cPt;
        subL[j] = addVec(cPt, scaleVec(normals[idx], subLW));
        subR[j] = subVec(cPt, scaleVec(normals[idx], subRW));
      }

      const chunks = buildContinuousShadingRibbonPolys(subL, subR, subCenters);
      for (let c = 0; c < chunks.length; c++) {
        shadingChunks.push(chunks[c]);
      }
    };

    for (let i = 0; i <= n; i++) {
      const active = i < n && poolScores[i] > poolThresh;
      if (active && runStart === -1) {
        runStart = i;
      } else if (!active && runStart !== -1) {
        flushPoolRun(runStart, i - 1);
        runStart = -1;
      }
    }
  }

  const shadingRings = cleanUnionPolygons(shadingChunks);
  const contours: VectorContour[] = [];

  if (bodyRings.length > 0) {
    contours.push({
      rings: bodyRings,
      fill: inkColor,
      opacity: 0.93,
      blendMode,
      role: 'sailor-fude-base',
    });
  }

  if (shadingRings.length > 0) {
    const shadeOpacity =
      shadingIntensity <= 1.3
        ? clamp(0.22 * clamp(shadingIntensity, 0.45, 1.3), 0.13, 0.3)
        : clamp(0.3 + (shadingIntensity - 1.3) * 0.24, 0.3, 0.72);
    contours.push({
      rings: shadingRings,
      fill: inkColor,
      opacity: shadeOpacity,
      blendMode: 'multiply',
      role: 'shading',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}

