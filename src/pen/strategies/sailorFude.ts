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
import { getEnvelopeAzimuthDeltaRad, hasTiltEnvelope } from '../dynamics';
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
 * Builds a smooth semi-elliptical bent-pad entry cap connecting `leftPt` and `rightPt`
 * around `center` along `-tangent` without stamping a harsh circular disc.
 */
function buildSmoothEntryPadCap(
  center: Vec2,
  leftPt: Vec2,
  rightPt: Vec2,
  tangent: Vec2,
  normal: Vec2,
  leftW: number,
  rightW: number,
  steps = 8
): Vec2[] {
  const backReach = clamp(0.5 * (leftW + rightW) * 0.72, 0.06, 1.35);
  const pts: Vec2[] = [leftPt];
  for (let s = 1; s < steps; s++) {
    const t = s / steps; // 0 = leftEdge, 1 = rightEdge
    const theta = t * Math.PI;
    const latFrac = Math.cos(theta); // +1 -> -1
    const backFrac = Math.sin(theta); // 0 -> 1 -> 0
    const latOffset = latFrac >= 0 ? latFrac * leftW : latFrac * rightW;
    const p = addVec(
      subVec(center, scaleVec(tangent, backReach * backFrac)),
      scaleVec(normal, latOffset)
    );
    pts.push(p);
  }
  pts.push(rightPt);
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
 *   lays the full bent underside pad flat on paper -> broad calligraphic swath (`maxWidthMm ~4.2 mm`).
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

  const minW = Math.max(0.08, params.minWidthMm || 0.26);
  const maxW = Math.max(minW * 4, params.maxWidthMm || 4.2);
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
  const fudeBendDeg = clamp(params.fudeBendDeg ?? 55, 20, 75);
  // Optimal flat-belly elevation is roughly (90° - bendAngle); upright pinpoint is ~40° steeper
  const flatElevDeg = clamp(90 - fudeBendDeg, 15, 65);
  const uprightElevDeg = Math.min(86, flatElevDeg + 40);
  const baseNibAngleRad = ((params.nibAngleDeg ?? 35) * Math.PI) / 180;
  const shadingIntensity = clamp(params.shadingIntensity ?? 0.82, 0, 1.5);
  const corrMm = Math.max(0.18, params.roughnessCorrMm || 0.55);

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

  // Compute raw elevation angle & bent-belly engagement along the stroke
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
      const microWrist = 1.8 * fbm1D(k.s * 0.14, baseSeed ^ 0x51a7c311, 2);
      effectiveElevDeg = clamp(tiltDeg + microWrist, 12, 88);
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
      const entryLift = smoothstep(0.09, 0.0, k.u);
      const exitLift = smoothstep(0.82, 1.0, k.u);
      const endLift = Math.max(entryLift * 0.92, exitLift);
      const wristNoise =
        0.09 * fbm1D(k.s * 0.11, baseSeed ^ 0x4b1d9e37, 2);

      // Combine into [0 = flat bent belly, 1 = steep upright pinpoint]
      const liftScore = clamp(
        0.46 -
          0.56 * downSweep -
          0.32 * pressDrop +
          0.46 * curvLift +
          0.28 * speedLift +
          0.52 * endLift +
          wristNoise,
        0,
        1
      );

      effectiveElevDeg = lerp(flatElevDeg, uprightElevDeg, liftScore);
    }

    // Nonlinear Fude contact snap: as elevation drops past the bend knee, the flat pad engages rapidly
    const flatEngage =
      1 - smoothstep(flatElevDeg + 3, uprightElevDeg - 4, effectiveElevDeg);
    const snappedBelly =
      0.35 * flatEngage + 0.65 * Math.pow(flatEngage, 1.45);

    // Mild chisel orientation modulation when bent belly is flat (round when upright pinpoint)
    const crossBlade = Math.abs(crossVec(nibAxis, k.tangent));
    const padDirectionality = lerp(1.0, 0.72 + 0.36 * crossBlade, snappedBelly);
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
    const wetScale = k.wetness !== undefined ? 0.55 + 0.9 * k.wetness : 1.0;
    rawPoolScores[i] = clamp(
      (Math.max(endMeniscus, slowBellyPool) + poolNoise) *
        shadingIntensity *
        wetScale,
      0,
      1
    );
  }

  // 5-tap binomial smooth on belly width + 9-tap smooth on pooling flow so shading ribbons stay sleek & continuous
  const smoothBelly = new Float64Array(n);
  const poolScores = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let wSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const wt = d === 0 ? 4 : Math.abs(d) === 1 ? 2 : 1;
      sum += rawBelly[idx] * wt;
      wSum += wt;
    }
    smoothBelly[i] = sum / wSum;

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
        ? clamp(k.widthScale, 0.2, 2.6)
        : 1;
    let w = lerp(minW, maxW, belly) * wScale;

    // Subtle fountain-pen ink flow swell on start dwell
    if (k.dwellStart > 0.25 && params.dwellPoolFactor > 0) {
      w *= 1 + 0.14 * k.dwellStart * params.dwellPoolFactor;
    }

    const roughScale = Math.min(1, w / Math.max(0.25, minW * 2));
    const lerL =
      params.edgeRoughnessMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x13572468, 2) *
          params.edgeRoughnessMm *
          roughScale
        : 0;
    const lerR =
      params.edgeRoughnessMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x86427531, 2) *
          params.edgeRoughnessMm *
          roughScale
        : 0;

    // Bent-pad slight asymmetry (nib belly leans slightly toward outer writing edge when flat)
    const nibAxis = rotVec(
      { x: 1, y: 0 },
      baseNibAngleRad + getEnvelopeAzimuthDeltaRad(k)
    );
    const asym = 0.08 * belly * dotVec(nibAxis, k.normal);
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

  // Expressive bent-nib entry pad & crisp tapered exit tip (zero circular disc stamps)
  const k0 = kinematics[0];
  const kEnd = kinematics[n - 1];
  const r0 = 0.5 * (leftWidths[0] + rightWidths[0]);
  const rEnd = 0.5 * (leftWidths[n - 1] + rightWidths[n - 1]);

  if (r0 > minW * 1.4) {
    bodyChunks.push(
      buildSmoothEntryPadCap(
        k0.pos,
        leftEdge[0],
        rightEdge[0],
        k0.tangent,
        k0.normal,
        leftWidths[0],
        rightWidths[0],
        8
      )
    );
  } else {
    const startTip = subVec(
      k0.pos,
      scaleVec(k0.tangent, clamp(r0 * 1.4, 0.06, 0.45))
    );
    bodyChunks.push(ensureWinding([leftEdge[0], rightEdge[0], startTip], true));
  }

  const endTip = addVec(
    kEnd.pos,
    scaleVec(kEnd.tangent, clamp(rEnd * 2.2, 0.12, 0.95))
  );
  bodyChunks.push(
    ensureWinding([rightEdge[n - 1], leftEdge[n - 1], endTip], true)
  );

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
    contours.push({
      rings: shadingRings,
      fill: inkColor,
      opacity: clamp(0.22 * clamp(shadingIntensity, 0.45, 1.3), 0.13, 0.3),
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

